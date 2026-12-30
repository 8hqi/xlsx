// Adds rows to an existing .xlsx or .xlsm file without rewriting the rest of it: styles, formulas, charts, macros and the
// other sheets stay as they are. (The Excel library would drop most of them when it writes a file.)
//
// A workbook is a zip of XML files. Only these are changed: the sheet, the ranges of its tables, one date format in the
// styles, and what tells Excel to compute its formulas again.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const failure = (code) => Object.assign(new Error(code), { code });

// ------------------------------------------------------------------ small XML tools

const unescapeXml = (s) =>
	s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, name) =>
		name ? { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)));

const escapeXml = (s) =>
	s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
		// characters XML can't hold
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");

const attribute = (tag, name) => {
	const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
	return m ? unescapeXml(m[1] ?? m[2]) : null;
};
const setAttribute = (tag, name, value) => {
	const pattern = new RegExp(`(\\s${name}\\s*=\\s*)(?:"[^"]*"|'[^']*')`);
	return pattern.test(tag) ? tag.replace(pattern, (_, start) => `${start}"${value}"`) : tag.replace(/\s*\/?>$/, (end) => ` ${name}="${value}"${end}`);
};
// tags may carry a prefix: <x:row>
const tags = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])[^>]*>`, "g")) ?? [];

const columnIndex = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const columnName = (index) => {
	let out = "";
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
	return out;
};
const parseRange = (ref) => {
	const m = /^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(ref ?? "");
	if (!m) return null;
	const from = { c: columnIndex(m[1]), r: Number(m[2]) };
	return { from, to: m[3] ? { c: columnIndex(m[3]), r: Number(m[4]) } : { ...from } };
};
const formatRange = ({ from, to }) => `${columnName(from.c)}${from.r}:${columnName(to.c)}${to.r}`;

// ------------------------------------------------------------------ parts of the workbook

const joinPath = (base, target) => {
	if (target.startsWith("/")) return target.slice(1);
	const parts = base.split("/").slice(0, -1);
	for (const part of target.split("/")) {
		if (part === "..") parts.pop();
		else if (part !== ".") parts.push(part);
	}
	return parts.join("/");
};

const relationsOf = (path) => path.replace(/([^/]*)$/, "_rels/$1.rels");

function open(bytes) {
	let files;
	try {
		files = unzipSync(bytes);
	} catch {
		throw failure("unreadable"); // protected by a password, or not a workbook
	}
	const read = (path) => (files[path] ? strFromU8(files[path]).replace(/^\ufeff/, "") : null);
	const relations = (path) => tags(read(relationsOf(path)) ?? "", "Relationship").map((tag) => ({
		id: attribute(tag, "Id"),
		type: (attribute(tag, "Type") ?? "").split("/").pop(),
		path: joinPath(path, attribute(tag, "Target") ?? ""),
	}));
	const workbook = relations("").find((r) => r.type === "officeDocument")?.path ?? "xl/workbook.xml";
	if (!files[workbook]) throw failure("unreadable");
	return { files, read, relations, workbook, write: (path, xml) => { files[path] = strToU8(xml); } };
}

// ------------------------------------------------------------------ rows

const ROW = /<((?:\w+:)?)row(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/\1row>)/g;
const CELL = /<((?:\w+:)?)c(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g;

/** Rows of the sheet with their number, their text, and whether one of their cells holds something. */
function readRows(data) {
	const rows = [];
	let previous = 0;
	for (const [xml, , attributes, inner = ""] of data.matchAll(ROW)) {
		// the number may be left out: the row then follows the previous one
		const r = Number(attribute(` ${attributes}`, "r")) || previous + 1;
		previous = r;
		rows.push({ r, xml, inner, filled: /<(?:\w+:)?(v|f|is)(?=[\s/>])/.test(inner) });
	}
	return rows;
}

/** Column index -> { style, type } of the cells of a row that hold something, and the style of the others. */
function readCells(inner) {
	const cells = new Map();
	let next = 0;
	for (const [, , attributes, content = ""] of inner.matchAll(CELL)) {
		const at = /^([A-Z]+)\d+$/.exec(attribute(` ${attributes}`, "r") ?? "");
		const c = at ? columnIndex(at[1]) : next;
		next = c + 1;
		cells.set(c, { style: attribute(` ${attributes}`, "s"), type: attribute(` ${attributes}`, "t") ?? "n", filled: /<(?:\w+:)?v(?=[\s/>])/.test(content) || /<(?:\w+:)?is[\s>]/.test(content) });
	}
	return cells;
}

const DAY = 86_400_000;
/** "2024-03-01" or "2024-03-01T10:30:00" -> the number Excel keeps, or null. The clock time is kept as written. */
export function excelSerial(value, date1904 = false) {
	const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(String(value));
	if (!m) return null;
	const [, y, mo, d, h = 0, mi = 0, s = 0] = m.map((v) => (v === undefined ? undefined : Number(v)));
	const time = Date.UTC(y, mo - 1, d, h, mi, s);
	if (new Date(time).getUTCDate() !== d) return null;
	const serial = (time - Date.UTC(1899, 11, 30)) / DAY - (date1904 ? 1462 : 0);
	// before March 1900 Excel counts a day that never was
	return serial >= (date1904 ? 0 : 61) ? serial : null;
}

/** Index of a cell style showing dates, added to the styles of the workbook when asked for the first time. */
function dateStyles(book, relations) {
	const path = relations.find((r) => r.type === "styles")?.path;
	const made = new Map();
	return (withTime) => {
		const numFmtId = withTime ? 22 : 14; // built in: date, date and time, in the way of the user's country
		if (made.has(numFmtId)) return made.get(numFmtId);
		const xml = path ? book.read(path) : null;
		const m = xml && /<((?:\w+:)?)cellXfs(?=[\s>])[^>]*>[\s\S]*?<\/\1cellXfs>/.exec(xml);
		if (!m) return null;
		const count = tags(m[0].replace(/^<[^>]*>/, ""), "xf").length;
		const added = m[0]
			.replace(/^<[^>]*>/, (tag) => setAttribute(tag, "count", count + 1))
			.replace(/<\/(?:\w+:)?cellXfs>$/, (end) => `<${m[1]}xf numFmtId="${numFmtId}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${end}`);
		book.write(path, xml.replace(m[0], () => added));
		made.set(numFmtId, String(count));
		return String(count);
	};
}

const MAX_ROW = 1_048_576;
export const MAX_CHARS = 32_767;

/**
 * Writes rows under the last filled row of a sheet, or in the place of the rows under its headers.
 * @param {Uint8Array} bytes the file
 * @param {{ sheet: string, columns: { letter: string, type?: string }[], rows: any[][], headerRow: number, replace?: boolean }} options
 *   type "date" or "datetime": the ISO text becomes a date of Excel, unless the column holds texts so far
 *   headerRow: its number in the sheet (from 1). replace: all the rows under it are removed first
 * @returns {{ bytes: Uint8Array, firstRow: number, cut: number }} cut: texts shortened to what a cell can hold
 * @throws {{ code: "unreadable"|"noSheet"|"layout"|"excelRows" }}
 */
export function patchXlsx(bytes, { sheet, columns, rows, headerRow, replace: replacing = false }) {
	const book = open(bytes);
	const workbookXml = book.read(book.workbook);
	const bookRelations = book.relations(book.workbook);
	const entry = tags(workbookXml, "sheet").find((tag) => attribute(tag, "name") === sheet);
	const path = entry && bookRelations.find((r) => r.id === attribute(entry, "\\w+:id"))?.path;
	let xml = path ? book.read(path) : null;
	if (!xml) throw failure("noSheet");

	const block = /<((?:\w+:)?)sheetData(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/\1sheetData>)/.exec(xml);
	if (!block) throw failure("noSheet");
	const p = block[1];
	const existing = readRows(block[2] ?? "");
	const lastFilled = existing.reduce((n, row) => (row.filled ? Math.max(n, row.r) : n), 0);
	const start = (replacing ? headerRow : lastFilled) + 1;
	const end = start + rows.length - 1;
	if (end > MAX_ROW) throw failure("excelRows");

	const tables = book.relations(path).filter((r) => r.type === "table").map(({ path: at }) => {
		const text = book.read(at) ?? "";
		const tag = tags(text, "table")[0] ?? "";
		return { path: at, text, tag, range: parseRange(attribute(tag, "ref")), totals: Number(attribute(tag, "totalsRowCount") ?? 0) > 0 };
	}).filter((table) => table.range);
	const touched = tables.filter(({ range }) => range.from.r < start && range.to.r >= start - 1);
	// a total under the rows would end up in the middle of them, and a second table lower down would lose its headers
	if (touched.some((table) => table.totals) || (replacing && tables.some(({ range }) => range.from.r >= start))) throw failure("layout");

	// ---- the new rows, looking like the last one
	const model = replacing ? existing.find((row) => row.filled && row.r > headerRow) : existing.findLast((row) => row.filled);
	// under the headers alone there is nothing to look like
	const isHeader = !model || model.r <= headerRow;
	const likes = isHeader ? new Map() : readCells(model.inner);
	const date1904 = /^(1|true)$/.test(attribute(tags(workbookXml, "workbookPr")[0] ?? "", "date1904") ?? "");
	const dateStyle = dateStyles(book, bookRelations);
	let cut = 0;

	const cell = (value, column, c, r) => {
		const like = likes.get(c);
		const at = `${columnName(c)}${r}`;
		const tag = (style, rest) => `<${p}c r="${at}"${style ? ` s="${escapeXml(style)}"` : ""}${rest}`;
		if (value === null || value === undefined || value === "") return like?.style ? tag(like.style, "/>") : "";
		if ((column.type === "date" || column.type === "datetime") && !(like?.filled && like.type !== "n" && like.type !== "d")) {
			const serial = excelSerial(value, date1904);
			if (serial !== null) return tag(like?.filled ? like.style : dateStyle(!Number.isInteger(serial)), `><${p}v>${serial}</${p}v></${p}c>`);
		}
		if (typeof value === "boolean") return tag(like?.style, ` t="b"><${p}v>${value ? 1 : 0}</${p}v></${p}c>`);
		if (typeof value === "number" && Number.isFinite(value)) return tag(like?.style, `><${p}v>${value}</${p}v></${p}c>`);
		let text = typeof value === "object" ? JSON.stringify(value) : String(value);
		if (text.length > MAX_CHARS) {
			cut++;
			text = text.slice(0, MAX_CHARS);
		}
		return tag(like?.style, ` t="inlineStr"><${p}is><${p}t xml:space="preserve">${escapeXml(text)}</${p}t></${p}is></${p}c>`);
	};
	const order = columns.map((column, i) => ({ column, i, c: columnIndex(column.letter) })).sort((a, b) => a.c - b.c);
	const added = rows.map((row, n) => {
		const r = start + n;
		return `<${p}row r="${r}">${order.map(({ column, i, c }) => cell(row[i], column, c, r)).join("")}</${p}row>`;
	});

	// rows without content that only carry a format may be in the way
	const before = existing.filter((row) => row.r < start).map((row) => row.xml);
	const after = replacing ? [] : existing.filter((row) => row.r > end).map((row) => row.xml);
	const removed = replacing ? existing.filter((row) => row.r >= start) : [];
	xml = xml.replace(block[0], () => `<${p}sheetData>${[...before, ...added, ...after].join("")}</${p}sheetData>`);

	// ---- the ranges
	const lastRow = Math.max(end, replacing ? headerRow : lastFilled);
	const extend = (tag, last) => {
		const range = parseRange(attribute(tag, "ref"));
		return range ? setAttribute(tag, "ref", formatRange({ from: range.from, to: { c: range.to.c, r: last } })) : tag;
	};
	const [dimension] = tags(xml, "dimension");
	const size = parseRange(attribute(dimension ?? "", "ref"));
	if (size && order.length) {
		const to = { c: Math.max(size.to.c, order.at(-1).c), r: replacing ? lastRow : Math.max(size.to.r, lastRow) };
		xml = xml.replace(dimension, () => setAttribute(dimension, "ref", formatRange({ from: { c: Math.min(size.from.c, order[0].c), r: size.from.r }, to })));
	}
	const [filter] = tags(xml, "autoFilter");
	const filtered = parseRange(attribute(filter ?? "", "ref"));
	if (filtered && filtered.from.r < start && filtered.to.r >= start - 1) {
		xml = xml.replace(filter, () => extend(filter, replacing ? lastRow : Math.max(filtered.to.r, lastRow)));
	}
	for (const table of touched) {
		// a table keeps one row under its headers, even an empty one
		const last = Math.max(replacing ? lastRow : Math.max(table.range.to.r, lastRow), table.range.from.r + 1);
		let text = table.text.replace(table.tag, () => extend(table.tag, last));
		const [own] = tags(text, "autoFilter");
		if (own) text = text.replace(own, () => extend(own, last));
		book.write(table.path, text);
	}
	if (removed.length) {
		// merged cells and links of the removed rows
		for (const [list, item] of [["mergeCells", "mergeCell"], ["hyperlinks", "hyperlink"]]) {
			const m = new RegExp(`<((?:\\w+:)?)${list}(?=[\\s>])[^>]*>[\\s\\S]*?</\\1${list}>`).exec(xml);
			if (!m) continue;
			const kept = (m[0].match(new RegExp(`<(?:\\w+:)?${item}(?=[\\s/>])[^>]*?(?:/>|>[^<]*</(?:\\w+:)?${item}>)`, "g")) ?? [])
				.filter((tag) => (parseRange(attribute(tag, "ref"))?.to.r ?? 0) < start);
			xml = xml.replace(m[0], () => (kept.length ? `<${m[1]}${list}${list === "mergeCells" ? ` count="${kept.length}"` : ""}>${kept.join("")}</${m[1]}${list}>` : ""));
		}
	}
	book.write(path, xml);

	// ---- the formulas: their order (it may name removed cells, Excel makes it again) and their values
	const chain = bookRelations.find((r) => r.type === "calcChain");
	if (chain && removed.some((row) => /<(?:\w+:)?f(?=[\s/>])/.test(row.inner))) {
		delete book.files[chain.path];
		const list = relationsOf(book.workbook);
		book.write(list, tags(book.read(list), "Relationship").reduce((text, tag) => (attribute(tag, "Id") === chain.id ? text.replace(tag, "") : text), book.read(list)));
		const types = "[Content_Types].xml";
		book.write(types, tags(book.read(types), "Override").reduce((text, tag) => (attribute(tag, "PartName") === `/${chain.path}` ? text.replace(tag, "") : text), book.read(types)));
	}
	const [calc] = tags(workbookXml, "calcPr");
	if (calc) book.write(book.workbook, workbookXml.replace(calc, () => setAttribute(calc, "fullCalcOnLoad", "1")));

	return { bytes: zipSync(book.files, { level: 6 }), firstRow: start, cut };
}
