// Excel to JSON converter: reading a workbook and turning its rows into JSON through a "shape".
//
// The shape is a tree describing the output object, built from the sheet columns:
//   { id, kind: "field", source: <column index>, key, include }
//   { id, kind: "group", key, children: [...] }
//   { id, kind: "concat", key, include, separator, skipEmpty, parts: [field, ...] }
//     one text value joining the values of its parts, in order
// Several rows can make one object (an order written on three rows): see "rows merged into lists" below.
//   a group with `list: true` becomes an array, to which every row of the object adds one entry
//   a field or a concat with `identify: true` tells which rows are the same object
// The rows themselves are never modified: renaming, grouping or excluding only edits the shape,
// so every change can be undone and the original sheet stays visible.
import * as XLSX from "xlsx";
import { isIsoDate } from "./clean";

export const EXCEL_EXTENSIONS = [".xlsx", ".xlsm", ".xlsb", ".xls", ".xlam", ".csv", ".ods"];

export const isSpreadsheetFile = (name = "") =>
	EXCEL_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

const pad = (n) => String(n).padStart(2, "0");

// Dates without a time become "2024-03-01", others an ISO-like local timestamp
export const formatDate = (d) => {
	const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) return date;
	return `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const cellValue = (v) => {
	if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : formatDate(v);
	if (typeof v === "string" && v.trim() === "") return null;
	return v ?? null;
};

/** Header cells -> unique, non empty column names ("Column C" for a blank header). */
export function columnNames(headerRow, letters) {
	const used = new Map();
	return letters.map((letter, i) => {
		const raw = headerRow[i];
		let name = raw === null || raw === undefined || String(raw).trim() === ""
			? `Column ${letter}`
			: String(raw instanceof Date ? formatDate(raw) : raw).trim();
		const seen = used.get(name) ?? 0;
		used.set(name, seen + 1);
		if (seen > 0) {
			let n = seen + 1;
			while (used.has(`${name}_${n}`)) n++;
			name = `${name}_${n}`;
			used.set(name, 1);
		}
		return name;
	});
}

/**
 * One worksheet -> { name, letters, matrix, headerRow }: every non blank row, cells already cleaned.
 * The headers are in matrix[headerRow] (the first row unless the user picks another one).
 */
export function readSheet(ws, name) {
	const ref = ws?.["!ref"];
	if (!ref) return { name, letters: [], matrix: [], headerRow: 0 };
	const range = XLSX.utils.decode_range(ref);
	const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false, raw: true });
	if (raw.length === 0) return { name, letters: [], matrix: [], headerRow: 0 };

	const width = raw.reduce((max, r) => Math.max(max, r.length), 0);
	const letters = Array.from({ length: width }, (_, i) => XLSX.utils.encode_col(range.s.c + i));
	const matrix = raw
		.map((r) => letters.map((_, i) => cellValue(r[i])))
		.filter((r) => r.some((v) => v !== null));
	return { name, letters, matrix, headerRow: guessHeaderRow(matrix) };
}

const isLabel = (v) => typeof v === "string" && v.trim() !== "";

/**
 * Row that most likely holds the headers: the first of the first 10 rows where most cells are text,
 * which skips titles and notes written above a table. 0 when nothing looks better.
 */
export function guessHeaderRow(matrix) {
	if (matrix.length < 2) return 0;
	const width = matrix.reduce((max, r) => Math.max(max, r.filter((v) => v !== null).length), 0);
	if (width < 2) return 0;
	const limit = Math.min(10, matrix.length - 1);
	for (let i = 0; i < limit; i++) {
		const labels = matrix[i].filter(isLabel).length;
		if (labels >= 2 && labels >= Math.ceil(width * 0.6)) return i;
	}
	return 0;
}

/** Row whose cells match the most of the given column names (for a saved structure), or null. */
export function matchHeaderRow(sheet, names) {
	if (!sheet.matrix) return null;
	const wanted = new Set(names);
	let best = null;
	let bestScore = 0;
	sheet.matrix.slice(0, 20).forEach((row, i) => {
		const score = columnNames(row, sheet.letters).filter((n) => wanted.has(n)).length;
		if (score > bestScore) {
			best = i;
			bestScore = score;
		}
	});
	return best;
}

/** Column names referenced by a saved structure. */
export function mappingColumns(data) {
	const names = [];
	const visit = (node) => {
		if (node.kind === "group") node.children.forEach(visit);
		else if (node.kind === "concat") node.parts.forEach(visit);
		else if (node.column !== undefined) names.push(node.column);
	};
	data.shape.forEach(visit);
	return names;
}

/** Stored sheet -> { name, columns: [{ name, letter }], rows, headerRow, rowCount } using its header row. */
export function sheetView(sheet) {
	// sheets stored before the header row could be chosen
	if (!sheet.matrix) return { ...sheet, headerRow: 0, rowCount: sheet.rows.length };
	const { name, letters, matrix, headerRow = 0 } = sheet;
	if (matrix.length === 0) return { name, columns: [], rows: [], headerRow: 0, rowCount: 0 };
	const header = Math.min(headerRow, matrix.length - 1);
	const names = columnNames(matrix[header], letters);
	return {
		name,
		headerRow: header,
		columns: names.map((n, i) => ({ name: n, letter: letters[i] })),
		rows: matrix.slice(header + 1),
		rowCount: matrix.length - header - 1,
	};
}

/**
 * Text of a CSV (or other delimited) file, null for any other format. Files saved without a byte order mark
 * are UTF-8 when they can be read as such, else in the Windows encoding of older Excel versions.
 */
function readText(buffer) {
	const bytes = new Uint8Array(buffer);
	const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
	// workbooks are binary; a zero byte is never found in delimited text (UTF-16 aside)
	if (utf16 || (bytes[0] === 0x50 && bytes[1] === 0x4b) || bytes.includes(0)) return null;
	let text;
	try {
		text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		text = new TextDecoder("windows-1252").decode(bytes);
	}
	// .xls files are sometimes web pages, XML, SYLK, DIF or RTF
	if (/^\s*(<(\?xml|!|(html|head|body|table|meta|style|div)\b|\w+:)|\{\\rtf)/i.test(text)) return null;
	if ((/^ID;P[^\r\n]*\r?\n[A-Z]{1,2};/.test(text) && /\nE\s*$/.test(text)) || /^TABLE\r?\n0,1\r?\n/.test(text)) return null;
	// the library would take a table whose first header starts like this for one of those formats, unless it is quoted
	return text
		.replace(/^\s+(?=<)/, "")
		.replace(/^(<|ID|TABL)[^\r\n,;\t|]*/, (first) => `"${first.replace(/"/g, '""')}"`);
}

// 1,234,567 or 1,234.50: these commas can only be between thousands. In "2500,50" and "1,234" they may be decimal marks.
const THOUSANDS = /^[-+]?\$?\d{1,3}((,\d{3}){2,}(\.\d+)?|,\d{3}\.\d+)$/;

// is the number the library read another one than the text, or the text of a code ("007", "12E5", "0x1F")?
const isOtherNumber = (typed) =>
	/^[-+]?0\d|^\+|[a-z]/i.test(typed)
	|| typed.replace(/\D/g, "").length > 15
	|| (typed.includes(",") && !THOUSANDS.test(typed));

/**
 * A CSV has no types: the library guesses them, and loses "007", "+212...", long ids, reads 2500,50 as 250050,
 * 03/04/2024 as March 4th and 2024-02-30 as March 1st. Those cells keep the text of the file (the number and date
 * types and the cleaning steps read decimal commas and day-first dates).
 */
function keepTyped(ws) {
	for (const address of Object.keys(ws)) {
		const cell = ws[address];
		if (address[0] === "!" || typeof cell.w !== "string") continue;
		const typed = cell.w.trim();
		const lost = cell.t === "n"
			? isOtherNumber(typed)
			: cell.t === "d" && !(/^[12]\d{3}-/.test(typed) && isIsoDate(typed.replace(" ", "T")));
		if (lost) ws[address] = { t: "s", v: typed };
	}
}

/** ArrayBuffer of an Excel / CSV / ODS file -> every sheet of the workbook. */
export function readWorkbook(buffer) {
	const text = readText(buffer);
	const wb = text === null
		? XLSX.read(buffer, { type: "array", cellDates: true })
		: XLSX.read(text, { type: "string", cellDates: true });
	if (text !== null) wb.SheetNames.forEach((name) => keepTyped(wb.Sheets[name]));
	return wb.SheetNames.map((name) => readSheet(wb.Sheets[name], name));
}

// ------------------------------------------------------------------ shape

let counter = 0;
export const newId = (prefix = "n") => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

/** The default shape: one key per column, in the sheet order. */
export const initialShape = (columns) =>
	columns.map((c, i) => ({ id: `c${i}`, kind: "field", source: i, key: c.name, include: true, type: "auto" }));

/** Calls fn(node, parentId, index, siblings) for every node, depth first. */
export function walk(nodes, fn, parentId = null) {
	nodes.forEach((node, index) => {
		fn(node, parentId, index, nodes);
		if (node.kind === "group") walk(node.children, fn, node.id);
	});
}

export function findNode(nodes, id) {
	let found = null;
	walk(nodes, (node, parentId, index, siblings) => {
		if (node.id === id) found = { node, parentId, index, siblings };
	});
	return found;
}

/** Path of keys from the root to a node, e.g. ["address", "city"]. */
export function nodePath(nodes, id, prefix = []) {
	for (const node of nodes) {
		if (node.id === id) return [...prefix, node.key];
		if (node.kind === "group") {
			const path = nodePath(node.children, id, [...prefix, node.key]);
			if (path) return path;
		}
	}
	return null;
}

/**
 * column index -> { id, path, include, lists } of the field built from it.
 * `lists` holds the positions in `path` of the keys that are lists: ["items", "sku"] with [0] is items[].sku
 */
export function fieldsBySource(nodes) {
	const map = new Map();
	const visit = (list, prefix, parentIncluded, lists) => {
		for (const node of list) {
			const path = [...prefix, node.key];
			if (node.kind === "group") {
				// a list inside a list is a plain group
				visit(node.children, path, parentIncluded, isList(node) && lists.length === 0 ? [prefix.length] : lists);
			} else if (node.kind === "concat") {
				for (const part of node.parts) map.set(part.source, { id: node.id, path, include: parentIncluded && node.include, concat: true, lists });
			} else map.set(node.source, { id: node.id, path, include: parentIncluded && node.include, lists });
		}
	};
	visit(nodes, [], true, []);
	return map;
}

// Returns a copy of the tree where the children of `parentId` (null = top level) are replaced
const mapChildren = (nodes, parentId, fn) => {
	if (parentId === null) return fn(nodes);
	return nodes.map((node) => {
		if (node.kind !== "group") return node;
		if (node.id === parentId) return { ...node, children: fn(node.children) };
		return { ...node, children: mapChildren(node.children, parentId, fn) };
	});
};

const updateNode = (nodes, id, patch) =>
	nodes.map((node) => {
		if (node.id === id) return { ...node, ...patch };
		if (node.kind === "group") return { ...node, children: updateNode(node.children, id, patch) };
		return node;
	});

/** Error code for a key, or null when it can be used next to `siblings` (ignoring `selfId`). */
export function keyError(key, siblings, selfIds = []) {
	const k = String(key ?? "").trim();
	if (!k) return "emptyKey";
	if (siblings.some((s) => !selfIds.includes(s.id) && s.key === k)) return "keyTaken";
	return null;
}

const fail = (error) => ({ error });
const ok = (nodes) => ({ nodes });

export function renameNode(nodes, id, key) {
	const found = findNode(nodes, id);
	if (!found) return fail("notFound");
	const error = keyError(key, found.siblings, [id]);
	if (error) return fail(error);
	return ok(updateNode(nodes, id, { key: String(key).trim() }));
}

export function setIncluded(nodes, ids, include) {
	let next = nodes;
	for (const id of ids) {
		const found = findNode(next, id);
		if (found && found.node.kind !== "group") next = updateNode(next, id, { include });
	}
	return next;
}

/**
 * Moves the selected nodes into a new group, created where the first of them stood.
 * They must share the same parent.
 * @param {boolean} options.list the group is a list: one entry per row (see "rows merged into lists")
 */
export function groupNodes(nodes, ids, key, { list = false } = {}) {
	if (ids.length === 0) return fail("selectColumn");
	const found = ids.map((id) => findNode(nodes, id));
	if (found.some((f) => !f)) return fail("notFound");
	const parentId = found[0].parentId;
	if (found.some((f) => f.parentId !== parentId)) return fail("sameLevel");
	const siblings = found[0].siblings;
	const error = keyError(key, siblings, ids);
	if (error) return fail(error);
	if (list && (insideList(nodes, parentId) || found.some((f) => containsList([f.node])))) return fail("nestedList");

	const group = {
		id: newId("g"),
		kind: "group",
		key: String(key).trim(),
		children: siblings.filter((s) => ids.includes(s.id)),
	};
	if (list) group.list = true;
	const first = Math.min(...found.map((f) => f.index));
	return ok(
		mapChildren(nodes, parentId, (list) => {
			const rest = [];
			list.forEach((node, i) => {
				if (i === first) rest.push(group);
				if (!ids.includes(node.id)) rest.push(node);
			});
			return rest;
		})
	);
}

/** Replaces a group by its children. */
export function ungroupNode(nodes, id) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind !== "group") return fail("notFound");
	const others = found.siblings.filter((s) => s.id !== id);
	const clash = found.node.children.find((c) => others.some((o) => o.key === c.key));
	if (clash) return fail("keyTaken");
	return ok(
		mapChildren(nodes, found.parentId, (list) =>
			list.flatMap((node) => (node.id === id ? node.children : [node]))
		)
	);
}

/** Moves a node out of its group, right after that group. Empty groups are removed. */
export function moveOut(nodes, id) {
	const found = findNode(nodes, id);
	if (!found || found.parentId === null) return fail("notFound");
	const parent = findNode(nodes, found.parentId);
	if (parent.siblings.some((s) => s.key === found.node.key)) return fail("keyTaken");

	let next = mapChildren(nodes, found.parentId, (list) => list.filter((n) => n.id !== id));
	const emptied = findNode(next, found.parentId).node.children.length === 0;
	next = mapChildren(next, parent.parentId, (list) =>
		list.flatMap((n) => {
			if (n.id !== found.parentId) return [n];
			return emptied ? [found.node] : [n, found.node];
		})
	);
	return ok(next);
}

/** Moves a node one place up (-1) or down (+1) among its siblings. */
export function moveNode(nodes, id, step) {
	const found = findNode(nodes, id);
	if (!found) return fail("notFound");
	const target = found.index + step;
	if (target < 0 || target >= found.siblings.length) return ok(nodes);
	return ok(
		mapChildren(nodes, found.parentId, (list) => {
			const copy = [...list];
			[copy[found.index], copy[target]] = [copy[target], copy[found.index]];
			return copy;
		})
	);
}

// ------------------------------------------------------------------ output

/**
 * Builds one JSON object per row, or one per group of rows when the shape has a list.
 * @param {"null"|"omit"|"empty"} options.emptyCells what an empty cell becomes
 */
export const buildJson = (rows, shape, options) => convertRows(rows, shape, options).json;

/**
 * buildJson and mergeReport in one pass over the rows.
 * @returns {{ json: object[], merge: object | null }} merge is null when the shape has no list
 */
export function convertRows(rows, shape, { emptyCells = "null" } = {}) {
	const make = objectMaker(shape, emptyCells);
	const plan = listPlan(shape);
	if (plan.lists.length === 0) return { json: rows.map((row) => make(shape, (node) => readValue(row, node))), merge: null };

	const { objects, report } = mergeRows(rows, plan);
	const slots = new Map(plan.own.map((node, i) => [node, i]));
	const json = objects.map(({ values, entries }) => {
		const lists = new Map(plan.lists.map((list, i) => [
			list,
			entries[i].map((row) => make(list.children, (node) => readValue(row, node))),
		]));
		return make(shape, (node) => values[slots.get(node)], lists);
	});
	return { json, merge: report };
}

const readValue = (row, node) =>
	node.kind === "concat"
		? concatValues(node.parts.map((p) => row[p.source]), node)
		: convertValue(row[node.source] ?? null, node.type).value;

// obj["__proto__"] = value would change the prototype instead of adding the key
const put = (obj, key, value) => {
	if (key === "__proto__") Object.defineProperty(obj, key, { value, enumerable: true, configurable: true, writable: true });
	else obj[key] = value;
};

// make(nodes, read, lists): the object described by nodes; read(node) gives the value of a field,
// lists the entries of each list group. Without `lists`, every group is a plain one.
function objectMaker(shape, emptyCells) {
	// a group whose fields are all excluded is left out
	const hidden = new Set();
	walk(shape, (node) => {
		if (node.kind === "group" && includedCount(node.children) === 0) hidden.add(node);
	});
	const make = (nodes, read, lists = null) => {
		const obj = {};
		for (const node of nodes) {
			if (node.kind === "group") {
				if (hidden.has(node)) continue;
				if (lists?.has(node)) {
					put(obj, node.key, lists.get(node));
					continue;
				}
				const child = make(node.children, read, lists);
				if (Object.keys(child).length > 0 || emptyCells !== "omit") put(obj, node.key, child);
				continue;
			}
			if (!node.include) continue;
			const value = read(node);
			if (value !== null) put(obj, node.key, value);
			else if (emptyCells !== "omit") put(obj, node.key, emptyCells === "empty" ? "" : null);
		}
		return obj;
	};
	return make;
}

/** Number of fields that end up in the output. */
export const includedCount = (shape) => {
	let n = 0;
	walk(shape, (node) => {
		if (node.kind !== "group" && node.include) n++;
	});
	return n;
};

// ------------------------------------------------------------------ rows merged into lists
//
// With a list in the shape, the rows of the same object are merged, wherever they are in the sheet;
// the objects come in the order of their first row.
// - Same object: the rows have the same identifying values. Those are the keys marked `identify`, even
//   left out of the JSON; when none is marked, every key of the JSON outside the lists.
// - Two values are the same when their text, once converted to the type of the key, is the same, spaces
//   around it aside: 1001 and "1001" are one order, "007" and 7 are two, and so are "A1" and "a1".
// - A row whose identifying values are all empty is never merged. So when every key is in a list,
//   nothing tells the rows apart and each one stays its own object, with a list of one entry.
// - The first non empty value of a key outside the lists is kept. Rows that say something else are
//   counted (mergeReport), by the same rule of comparison.
// - Every row adds one entry to each list, unless all the fields of the entry are empty.
// - A list has no list inside it: if a structure says so, the inner one is a plain group.

const isList = (node) => node.kind === "group" && node.list === true;

const containsList = (nodes) => nodes.some((n) => n.kind === "group" && (isList(n) || containsList(n.children)));

/** True when the shape turns several rows into one object. */
export const hasList = (shape) => containsList(shape);

// is the node `id` a list, or anywhere inside one?
const insideList = (nodes, id) => {
	for (let at = id === null ? null : findNode(nodes, id); at; at = at.parentId === null ? null : findNode(nodes, at.parentId)) {
		if (isList(at.node)) return true;
	}
	return false;
};

// lists: the list groups; own: keys of the JSON outside of them; identifying: what makes the same object
function listPlan(shape) {
	const values = [];
	const lists = [];
	const visit = (nodes) => {
		for (const node of nodes) {
			if (isList(node)) lists.push(node);
			else if (node.kind === "group") visit(node.children);
			else values.push(node);
		}
	};
	visit(shape);
	const own = values.filter((n) => n.include);
	const marked = values.filter((n) => n.identify);
	return { lists, own, marked, identifying: marked.length > 0 ? marked : own };
}

/**
 * What makes rows the same object, to explain it, or null without a list.
 * @returns {{ paths: string[][], marked: boolean } | null} marked: chosen by the user, not all the keys by default
 */
export function identityInfo(shape) {
	const { lists, marked, identifying } = listPlan(shape);
	if (lists.length === 0) return null;
	return { paths: identifying.map((n) => nodePath(shape, n.id)), marked: marked.length > 0 };
}

const comparable = (v) => (isEmpty(v) ? null : asText(v).trim());

const hasValue = (row, nodes) =>
	nodes.some((n) => (n.kind === "group" ? hasValue(row, n.children) : n.include && !isEmpty(readValue(row, n))));

// The rows of each object: its values outside the lists, and the rows giving an entry to each list
function mergeRows(rows, { lists, own, identifying }) {
	const known = new Set(identifying);
	// the identifying values are equal in all the rows of an object: only the others can differ
	const others = own.map((node, slot) => ({ node, slot })).filter(({ node }) => !known.has(node));
	const byIdentity = new Map();
	const objects = [];
	const conflicts = new Map();
	let blank = 0;

	for (const row of rows) {
		let identity = "";
		let identified = false;
		for (const node of identifying) {
			const text = comparable(readValue(row, node));
			// with its length, a value cannot be taken for the end of the previous one
			if (text === null) identity += "-";
			else {
				identity += `${text.length}:${text}`;
				identified = true;
			}
		}
		if (!identified) blank++;

		let object = identified ? byIdentity.get(identity) : undefined;
		if (!object) {
			object = { values: own.map((node) => readValue(row, node)), entries: lists.map(() => []), disputed: null };
			objects.push(object);
			if (identified) byIdentity.set(identity, object);
		} else {
			for (const { node, slot } of others) {
				const value = readValue(row, node);
				const text = comparable(value);
				if (text === null) continue;
				const kept = comparable(object.values[slot]);
				if (kept === null) object.values[slot] = value;
				else if (kept !== text && !object.disputed?.has(node.id)) {
					(object.disputed ??= new Set()).add(node.id);
					conflicts.set(node.id, (conflicts.get(node.id) ?? 0) + 1);
				}
			}
		}
		lists.forEach((list, i) => {
			if (hasValue(row, list.children)) object.entries[i].push(row);
		});
	}
	return { objects, report: { objects: objects.length, rows: rows.length, conflicts, blank } };
}

/**
 * What merging the rows did.
 * conflicts: field id -> number of objects whose rows have different values there (only the first is kept).
 * blank: rows left alone because their identifying values are all empty.
 * @returns {{ objects: number, rows: number, conflicts: Map<string, number>, blank: number }}
 */
export function mergeReport(rows, shape) {
	const plan = listPlan(shape);
	if (plan.lists.length === 0) return { objects: rows.length, rows: rows.length, conflicts: new Map(), blank: 0 };
	return mergeRows(rows, plan).report;
}

/** Makes a group a list (one entry per row), or a plain group again. */
export function setList(nodes, id, list) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind !== "group") return fail("notFound");
	if (list && (insideList(nodes, found.parentId) || containsList(found.node.children))) return fail("nestedList");
	return ok(updateNode(nodes, id, { list: Boolean(list) }));
}

/** Marks a key outside the lists as telling which rows are the same object. */
export function setIdentify(nodes, id, identify) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind === "group") return fail("notFound");
	if (identify && insideList(nodes, found.parentId)) return fail("identifyInList");
	return ok(updateNode(nodes, id, { identify: Boolean(identify) }));
}

const withIdentify = (node, identify) => (Boolean(node.identify) === identify ? node : { ...node, identify });

// ------------------------------------------------------------------ concatenation

export const SEPARATORS = [" ", ", ", " - ", "/", "_", ""];

const isEmpty = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const asText = (v) => {
	if (Array.isArray(v)) return v.every((x) => x === null || typeof x !== "object") ? v.join(", ") : JSON.stringify(v);
	if (v !== null && typeof v === "object") return JSON.stringify(v);
	return String(v);
};

/** Values -> one text, or null when there is nothing to join. */
export function concatValues(values, { separator = " ", skipEmpty = true } = {}) {
	const kept = skipEmpty ? values.filter((v) => !isEmpty(v)) : values;
	if (kept.length === 0 || kept.every(isEmpty)) return null;
	return kept.map((v) => (isEmpty(v) ? "" : asText(v))).join(separator);
}

/** Default key of a combination: firstName + lastName -> "firstName_lastName" */
export const suggestConcatKey = (keys) => keys.join("_");

/**
 * Replaces the selected fields (same level) by one combined key, where the first of them stood.
 * `ids` is the order of the parts in the joined text.
 */
export function concatNodes(nodes, ids, { key, separator = " ", skipEmpty = true }) {
	if (ids.length < 2) return fail("concatTwo");
	const found = ids.map((id) => findNode(nodes, id));
	if (found.some((f) => !f)) return fail("notFound");
	if (found.some((f) => f.node.kind !== "field")) return fail("concatFields");
	const parentId = found[0].parentId;
	if (found.some((f) => f.parentId !== parentId)) return fail("sameLevel");
	const error = keyError(key, found[0].siblings, ids);
	if (error) return fail(error);

	const concat = {
		id: newId("k"),
		kind: "concat",
		key: String(key).trim(),
		include: true,
		separator,
		skipEmpty,
		parts: found.map((f) => f.node),
	};
	// the combined key takes over from a part that told the objects apart, or rows would merge differently
	if (concat.parts.some((p) => p.identify)) concat.identify = true;
	const first = Math.min(...found.map((f) => f.index));
	return ok(
		mapChildren(nodes, parentId, (list) => {
			const rest = [];
			list.forEach((node, i) => {
				if (i === first) rest.push(concat);
				if (!ids.includes(node.id)) rest.push(node);
			});
			return rest;
		})
	);
}

/** Changes the key, the separator, the option or the order of the parts of a combined key. */
export function updateConcat(nodes, id, { key, separator, skipEmpty, order }) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind !== "concat") return fail("notFound");
	const patch = {};
	if (key !== undefined) {
		const error = keyError(key, found.siblings, [id]);
		if (error) return fail(error);
		patch.key = String(key).trim();
	}
	if (separator !== undefined) patch.separator = separator;
	if (skipEmpty !== undefined) patch.skipEmpty = skipEmpty;
	if (order) {
		const byId = new Map(found.node.parts.map((p) => [p.id, p]));
		if (order.length !== byId.size || order.some((pid) => !byId.has(pid))) return fail("notFound");
		patch.parts = order.map((pid) => byId.get(pid));
	}
	return ok(updateNode(nodes, id, patch));
}

/** Puts the parts of a combined key back as separate keys. */
export function splitConcat(nodes, id) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind !== "concat") return fail("notFound");
	const others = found.siblings.filter((s) => s.id !== id);
	if (found.node.parts.some((p) => others.some((o) => o.key === p.key))) return fail("keyTaken");
	// the combined key has the last word on what tells the objects apart
	const { identify = false } = found.node;
	const marked = found.node.parts.some((p) => p.identify);
	const parts = found.node.parts.map((p) => withIdentify(p, identify && (!marked || Boolean(p.identify))));
	return ok(
		mapChildren(nodes, found.parentId, (list) =>
			list.flatMap((node) => (node.id === id ? parts : [node]))
		)
	);
}

// ------------------------------------------------------------------ value types

// "auto" keeps the value as read from the sheet (numbers stay numbers, text stays text)
export const VALUE_TYPES = ["auto", "text", "number", "integer", "boolean", "date"];

const TRUE_WORDS = ["true", "yes", "y", "oui", "o", "vrai", "1", "x", "on"];
const FALSE_WORDS = ["false", "no", "n", "non", "faux", "0", "off"];

const toNumber = (v) => {
	if (typeof v === "number") return v;
	if (typeof v === "boolean") return v ? 1 : 0;
	// the largest number has 309 digits; longer texts are only slow to read
	if (String(v).length > 400) return NaN;
	let text = String(v).trim().replace(/[\s  ]/g, "");
	// 1.234,56 or 1234,56: comma as the decimal mark
	if (/^-?[\d.]*,\d+$/.test(text)) text = text.replace(/\./g, "").replace(",", ".");
	// 1,234.56: comma between thousands
	else text = text.replace(/,(?=\d{3}(\D|$))/g, "");
	if (!/^[-+]?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/i.test(text)) return NaN;
	return Number(text);
};

// Excel stores dates as days since 1899-12-30
const fromSerial = (n) => {
	const d = new Date(Math.round((n - 25569) * 86400000));
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

const toDate = (v) => {
	if (typeof v === "number") return v > 0 && v < 2958466 ? fromSerial(v) : null;
	const text = String(v).trim();
	if (/^\d{4}-\d{2}-\d{2}([T ][\d:.]+Z?)?$/.test(text)) return text.slice(0, 10);
	// day first, as written in most countries: 31/12/2024, 31.12.2024, 31-12-2024
	const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
	if (m) {
		const [, d, mo, y] = m.map(Number);
		const year = y < 100 ? 2000 + y : y;
		if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${year}-${pad(mo)}-${pad(d)}`;
	}
	return null;
};

/**
 * Converts a cell to the chosen type.
 * @returns {{ value, ok: boolean }} ok is false when the value could not be converted (it becomes null)
 */
export function convertValue(v, type = "auto") {
	if (v === null || v === undefined || !type || type === "auto") return { value: v ?? null, ok: true };
	switch (type) {
		case "text":
			return { value: typeof v === "object" ? JSON.stringify(v) : String(v), ok: true };
		case "number":
		case "integer": {
			const n = toNumber(v);
			if (Number.isNaN(n) || (type === "integer" && !Number.isInteger(n))) return { value: null, ok: false };
			return { value: n, ok: true };
		}
		case "boolean": {
			if (typeof v === "boolean") return { value: v, ok: true };
			const word = String(v).trim().toLowerCase();
			if (TRUE_WORDS.includes(word)) return { value: true, ok: true };
			if (FALSE_WORDS.includes(word)) return { value: false, ok: true };
			return { value: null, ok: false };
		}
		case "date": {
			const d = toDate(v);
			return d ? { value: d, ok: true } : { value: null, ok: false };
		}
		default:
			return { value: v, ok: true };
	}
}

/** Sets the type of a field. */
export function setFieldType(nodes, id, type) {
	const found = findNode(nodes, id);
	if (!found || found.node.kind !== "field" || !VALUE_TYPES.includes(type)) return fail("notFound");
	return ok(updateNode(nodes, id, { type }));
}

/** Number of values each typed field could not convert, by field id. values(field) lists its values. */
export function typeIssues(values, shape) {
	const issues = new Map();
	walk(shape, (node) => {
		if (node.kind !== "field" || !node.type || node.type === "auto") return;
		let bad = 0;
		for (const v of values(node)) if (!convertValue(v, node.type).ok) bad++;
		if (bad > 0) issues.set(node.id, bad);
	});
	return issues;
}

// ------------------------------------------------------------------ saved structures

/** What is stored for a saved structure: the shape with column names instead of positions. */
export function mappingData(shape, columns, options = {}) {
	const named = (node) => {
		if (node.kind === "group") return { ...node, children: node.children.map(named) };
		if (node.kind === "concat") return { ...node, parts: node.parts.map(named) };
		return { ...node, column: columns[node.source]?.name };
	};
	return { shape: shape.map(named), options };
}

/**
 * Applies a saved structure to new columns, matching them by name.
 * Keys whose column is gone are dropped; new columns are added at the end.
 * A list inside a list becomes a plain group.
 * @returns {{ nodes, missing: string[], added: string[] }}
 */
export function applyMapping(data, columns) {
	const index = new Map(columns.map((c, i) => [c.name, i]));
	const used = new Set();
	const missing = [];
	const place = (node, inList) => {
		if (node.kind === "group") {
			const children = node.children.map((n) => place(n, inList || isList(node))).filter(Boolean);
			if (children.length === 0) return null;
			const group = { ...node, id: newId("g"), children };
			if (inList) delete group.list;
			return group;
		}
		if (node.kind === "concat") {
			const parts = node.parts.map((n) => place(n, inList)).filter(Boolean);
			if (parts.length === 0) return null;
			if (parts.length === 1) return { ...withIdentify(parts[0], Boolean(node.identify)), key: node.key };
			return { ...node, id: newId("k"), parts };
		}
		const source = index.get(node.column);
		if (source === undefined || used.has(source)) {
			missing.push(node.column);
			return null;
		}
		used.add(source);
		const { column, ...field } = node;
		return { ...field, id: `c${source}`, source };
	};
	const nodes = data.shape.map((n) => place(n, false)).filter(Boolean);
	const added = [];
	columns.forEach((c, i) => {
		if (used.has(i)) return;
		added.push(c.name);
		// a new column whose name is already a top level key gets a unique one
		let key = c.name;
		for (let n = 2; nodes.some((x) => x.key === key); n++) key = `${c.name}_${n}`;
		nodes.push({ id: `c${i}`, kind: "field", source: i, key, include: true, type: "auto" });
	});
	return { nodes, missing, added };
}

// ------------------------------------------------------------------ structures written by someone else

const SHAPE_LIMITS = { depth: 8, nodes: 2000, text: 1000, id: 100, separator: 100, source: 16383 };

const NODE_PROPS = {
	field: ["id", "kind", "key", "include", "source", "column", "type", "identify"],
	concat: ["id", "kind", "key", "include", "separator", "skipEmpty", "parts", "identify"],
	group: ["id", "kind", "key", "children", "list"],
};

const isText = (v, max) => typeof v === "string" && v.length <= max;
const isName = (v, max) => isText(v, max) && v.trim() !== "";
const isFlag = (v) => v === undefined || typeof v === "boolean";

/**
 * Is this the shape of a saved structure (mappingData)? For the ones received through a link:
 * anything unknown, oversized or incoherent is refused, so that the rest of the code can trust it.
 */
export function isValidShape(value) {
	const ids = new Set();
	let count = 0;

	const validNode = (node, depth, kinds) => {
		if (++count > SHAPE_LIMITS.nodes) return false;
		if (node === null || typeof node !== "object" || Array.isArray(node)) return false;
		if (!kinds.includes(node.kind)) return false;
		if (Object.keys(node).some((prop) => !NODE_PROPS[node.kind].includes(prop))) return false;
		if (!isName(node.id, SHAPE_LIMITS.id) || ids.has(node.id)) return false;
		ids.add(node.id);
		if (!isName(node.key, SHAPE_LIMITS.text)) return false;
		if (node.kind === "group") return isFlag(node.list) && validList(node.children, depth + 1);
		if (typeof node.include !== "boolean" || !isFlag(node.identify)) return false;
		if (node.kind === "concat") {
			return isText(node.separator, SHAPE_LIMITS.separator) && typeof node.skipEmpty === "boolean"
				&& Array.isArray(node.parts) && node.parts.length > 1
				&& node.parts.every((part) => validNode(part, depth, ["field"]));
		}
		const { source, column, type } = node;
		if (source === undefined && column === undefined) return false;
		if (source !== undefined && !(Number.isInteger(source) && source >= 0 && source <= SHAPE_LIMITS.source)) return false;
		if (column !== undefined && !isName(column, SHAPE_LIMITS.text)) return false;
		return type === undefined || VALUE_TYPES.includes(type);
	};

	const validList = (nodes, depth) => {
		if (!Array.isArray(nodes) || nodes.length === 0 || depth > SHAPE_LIMITS.depth) return false;
		const keys = new Set();
		return nodes.every((node) => {
			if (!validNode(node, depth, ["field", "concat", "group"]) || keys.has(node.key)) return false;
			keys.add(node.key);
			return true;
		});
	};

	return validList(value, 1);
}
