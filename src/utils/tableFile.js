// A file that receives rows: reading its structure, adding rows to it or replacing them, and making a new one.
// Everything works on bytes: choosing the file and writing it on the disk is in pickFile.js.
import * as XLSX from "xlsx";
import { readSheet, readWorkbook, sheetView } from "./converter";
import { fieldPaths, getPath, namesOf } from "./dbMapping";
import { findLists } from "./fetchPages";
import { isPlainObject } from "./jsonGraph";
import { inferValueType, mergeTypes } from "./schemaInference";
import { runAll } from "./steps";
import { csvCell } from "./table";
import { MAX_CHARS, excelSerial, patchXlsx } from "./xlsxPatch";

const failure = (code) => Object.assign(new Error(code), { code });

/** Formats rows can be added to. The other spreadsheets can only be read. */
export const FORMATS = { xlsx: "xlsx", xlsm: "xlsx", csv: "csv", json: "json", jsonl: "jsonl", ndjson: "jsonl" };
export const formatOf = (name) => FORMATS[/\.([^.]+)$/.exec(name ?? "")?.[1].toLowerCase()] ?? null;

/** Type of the values of a column (see schemaInference), "string" when there are none. */
const typeOf = (values) => {
	let type = null;
	for (const v of values) if (v !== null && v !== undefined) type = mergeTypes(type, inferValueType(v));
	return type ?? "string";
};
const SAMPLE = 500;

// ------------------------------------------------------------------ text

function decode(bytes) {
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes), utf8: false };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder("utf-16be").decode(bytes), utf8: false };
	try {
		const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
		return { text: text.replace(/^\ufeff/, ""), utf8: true, mark: text.startsWith("\ufeff") };
	} catch {
		return { text: new TextDecoder("windows-1252").decode(bytes), utf8: false };
	}
}
const encode = (text, mark) => new TextEncoder().encode((mark ? "\ufeff" : "") + text);

const firstNewline = (text) => /\r\n|\n|\r/.exec(text)?.[0];

/** The first record of a CSV: quoted cells may hold line breaks. */
function firstRecord(text) {
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		// a quote in the middle of a cell is only a character (see parseCsv)
		if (text[i] === '"') quoted = quoted ? false : i === 0 || /[",;\t|]/.test(text[i - 1]);
		else if (!quoted && (text[i] === "\n" || text[i] === "\r")) return text.slice(0, i);
	}
	return text;
}

const delimiterOf = (text) => {
	const outside = firstRecord(text).replace(/"[^"]*"/g, "");
	const counts = [";", ",", "\t", "|"].map((d) => [d, outside.split(d).length - 1]);
	const [best, count] = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
	return count > 0 ? best : ",";
};

/** Every record of a CSV, as written: the cells are texts. */
function parseCsv(text, delimiter) {
	const records = [];
	let record = [];
	let cell = "";
	let quoted = false;
	const endRecord = () => {
		record.push(cell);
		cell = "";
		if (record.length > 1 || record[0] !== "") records.push(record);
		record = [];
	};
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c !== '"') cell += c;
			else if (text[i + 1] === '"') cell += text[++i];
			else quoted = false;
		} else if (c === '"' && cell === "") quoted = true;
		else if (c === delimiter) {
			record.push(cell);
			cell = "";
		} else if (c === "\n" || c === "\r") {
			if (c === "\r" && text[i + 1] === "\n") i++;
			endRecord();
		} else cell += c;
	}
	if (cell !== "" || record.length) endRecord();
	return records;
}

/** JSON.parse would change the last digits of these, and the file would be written back with them. */
const holdsLongNumbers = (text) =>
	(text.match(/"(?:\\.|[^"\\])*"|-?\d[\d.eE+-]*/g) ?? []).some((token) => token[0] !== '"' && token.replace(/\D/g, "").length > 15 && String(Number(token)) !== token);

// ------------------------------------------------------------------ reading

function readXlsx(bytes, wanted) {
	let wb;
	try {
		wb = XLSX.read(bytes, { type: "array", cellDates: true });
	} catch {
		throw failure("unreadable");
	}
	const sheets = wb.SheetNames.filter((name) => wb.Sheets[name]?.["!type"] !== "chart");
	if (sheets.length === 0) throw failure("unreadable");
	const name = sheets.includes(wanted) ? wanted : sheets.find((s) => wb.Sheets[s]["!ref"]) ?? sheets[0];
	const sheet = readSheet(wb.Sheets[name], name);
	const view = sheetView(sheet);
	// the reader leaves blank rows out: the number of the header row in the sheet has to be found again
	let headerRow = 0;
	if (view.columns.length) {
		const from = XLSX.utils.decode_range(wb.Sheets[name]["!ref"]).s.r;
		const all = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: null, blankrows: true, raw: true });
		let seen = -1;
		const at = all.findIndex((row) => row.some((v) => v !== null && !(typeof v === "string" && v.trim() === "")) && ++seen === view.headerRow);
		headerRow = from + at + 1;
	}
	return { sheets, sheet: name, headerRow, columns: view.columns.map((c, i) => ({ ...c, type: typeOf(view.rows.slice(0, SAMPLE).map((row) => row[i])) })), rows: view.rows };
}

function readCsv(bytes) {
	const { text, utf8, mark } = decode(bytes);
	const delimiter = delimiterOf(text);
	const [header, ...records] = parseCsv(text, delimiter);
	if (!header) return { text, delimiter, utf8, mark, columns: [], rows: [] };
	const used = new Set();
	const columns = header.map((raw, i) => {
		const base = raw.trim() || `column_${i + 1}`;
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
		used.add(name);
		return { name, type: "string" };
	});
	const rows = records.map((record) => columns.map((_, i) => (record[i] === undefined || record[i].trim() === "" ? null : record[i])));
	// 12,5 in the file: the new numbers are written the same way
	const comma = delimiter !== "," && rows.some((row) => row.some((v) => v !== null && /^-?\d+,\d+$/.test(v)));
	columns.forEach((column, i) => {
		const values = rows.slice(0, SAMPLE).map((row) => row[i]).filter((v) => v !== null);
		const all = (pattern) => values.length > 0 && values.every((v) => pattern.test(v.trim()));
		// "007" is a code, not a number
		if (all(/^-?(0|[1-9]\d{0,14})$/)) column.type = values.some((v) => Math.abs(Number(v)) > 2147483647) ? "bigint" : "integer";
		else if (all(comma ? /^-?(0|[1-9]\d*)(,\d+)?$/ : /^-?(0|[1-9]\d*)(\.\d+)?$/)) column.type = "float";
		else if (all(/^(true|false)$/i)) column.type = "boolean";
		else if (all(/^\d{4}-\d{2}-\d{2}$/)) column.type = "date";
		else if (all(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/)) column.type = "datetime";
	});
	return { text, delimiter, utf8, mark, comma, columns, rows };
}

function readJson(bytes, lines) {
	const { text } = decode(bytes);
	if (holdsLongNumbers(text)) throw failure("longNumbers");
	let value;
	let path = [];
	let items;
	try {
		if (lines) items = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
		else {
			value = text.trim() ? JSON.parse(text) : [];
			items = value;
			if (isPlainObject(value)) {
				const [list] = findLists(value);
				if (!list) throw failure("noList");
				path = list.path;
				items = path.reduce((v, key) => v[key], value);
			}
		}
	} catch (e) {
		throw e.code ? e : failure("unreadable");
	}
	if (!Array.isArray(items) || !items.every(isPlainObject)) throw failure("noList");
	const paths = fieldPaths(items, "");
	// an object is written through its fields
	const columns = paths.filter(({ path: p, type }) => type !== "json" || !paths.some((other) => other.path.startsWith(`${p}.`)))
		.map(({ path: p, type }) => ({ name: p, type }));
	return {
		text, value, path, items, columns,
		indent: /\n([ \t]+)\S/.exec(text)?.[1] ?? "",
		rows: items.map((item) => columns.map((c) => getPath(item, c.name) ?? null)),
	};
}

/**
 * The structure of a file, and what it already holds.
 * @param {string} name
 * @param {Uint8Array} bytes
 * @param {{ sheet?: string }} options the sheet of a workbook, the first one that holds something by default
 * @returns {{ format, columns: { name, type }[], rows: any[][], sheets?, sheet?, … }} rows: in the order of the columns
 * @throws {{ code: "format"|"unreadable"|"noList"|"longNumbers" }}
 */
export function readTableFile(name, bytes, { sheet } = {}) {
	const format = formatOf(name);
	if (!format) throw failure("format");
	// a file just created, still empty
	if (bytes.length === 0) return { format, columns: [], rows: [], empty: true };
	if (format === "xlsx") return { format, ...readXlsx(bytes, sheet) };
	if (format === "csv") return { format, ...readCsv(bytes) };
	return { format, ...readJson(bytes, format === "jsonl") };
}

/** Structure of any file the site can read, to imitate it: also .xls, .ods… @returns {{ columns: { name, type }[] }} */
export function readStructure(name, bytes) {
	if (formatOf(name)) return readTableFile(name, bytes);
	let sheets;
	try {
		sheets = readWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).map(sheetView);
	} catch {
		throw failure("unreadable");
	}
	const view = sheets.find((s) => s.columns.length);
	if (!view) throw failure("noColumns");
	return { columns: view.columns.map((c, i) => ({ name: c.name, type: typeOf(view.rows.slice(0, SAMPLE).map((row) => row[i])) })) };
}

// ------------------------------------------------------------------ writing

const cellText = (v, comma) => {
	if (v !== null && typeof v === "object") return JSON.stringify(v);
	return comma && typeof v === "number" ? String(v).replace(".", ",") : v;
};
// csvCell knows about commas, semicolons and tabs
const quoteFor = (delimiter, text) => (text.includes(delimiter) && !text.startsWith('"') ? `"${text}"` : text);
const csvLines = (rows, { delimiter = ",", comma = false, newline = "\r\n" } = {}) =>
	rows.map((row) => {
		const line = row.map((v) => quoteFor(delimiter, csvCell(cellText(v, comma)))).join(delimiter);
		return `${line === "" ? '""' : line}${newline}`;
	}).join("");

const setOwn = (object, key, value) => Object.defineProperty(object, key, { value, enumerable: true, configurable: true, writable: true });

/**
 * Rows -> objects; "address.city" goes into the object "address", unless the items already there have a field with a dot
 * in its name. Columns that are not filled are left out.
 */
function toObjects(columns, rows, items = []) {
	const paths = columns.map(({ name }) => namesOf(items, name));
	return rows.map((row) => toObject(columns, paths, row));
}
function toObject(columns, paths, row) {
	const out = {};
	columns.forEach(({ skip }, i) => {
		if (skip) return;
		const path = paths[i].length ? paths[i] : [""];
		let at = out;
		for (const key of path.slice(0, -1)) {
			// "__proto__" is a name like another, not the prototype
			if (!Object.hasOwn(at, key) || !isPlainObject(at[key])) setOwn(at, key, {});
			at = Object.getOwnPropertyDescriptor(at, key).value;
		}
		setOwn(at, path[path.length - 1], row[i] ?? null);
	});
	return out;
}

// the same value may be a number in the data and a text in the file, and a date have a time or not
const keyPart = (v) => {
	if (v === null || v === undefined) return "";
	if (typeof v === "object") return JSON.stringify(v);
	const text = String(v).trim();
	return /^\d{4}-\d{2}-\d{2}[T ]00:00(:00(\.0+)?)?Z?$/.test(text) ? text.slice(0, 10) : text;
};
/** What identifies a row, by its key columns (indexes), or null when they are all empty. */
export const keyOf = (row, keys) => (keys.every((i) => keyPart(row[i]) === "") ? null : JSON.stringify(keys.map((i) => keyPart(row[i]))));

/**
 * keyOf for the rows of a file and for those to write in it, which don't look the same: a file loses the time zone of a
 * date, or puts a quote before a text that looks like a formula.
 */
export function keyReader(file, columns) {
	const keys = columns.flatMap((c, i) => (c.key && !c.skip ? [i] : []));
	const { stored } = cellRules(file);
	const read = (v, { type }) => {
		if (v === null || v === undefined || !["csv", "xlsx"].includes(file.format)) return v;
		const there = stored(v);
		if (file.format === "csv") return file.comma && /^\s*-?\d+\.\d+\s*$/.test(there) ? there.replace(".", ",") : there;
		const serial = typeof there === "string" && (type === "date" || type === "datetime") ? excelSerial(there) : null;
		return serial === null ? there : `@${serial}`;
	};
	return (row) => keyOf(keys.map((i) => read(row[i], columns[i])), keys.map((_, n) => n));
}

/**
 * Leaves out the rows already in the file, or twice in the data, judging by the key columns.
 * A row without any key can't be recognized: it is kept.
 * @param {(row) => string|null} [inFile] what identifies a row once it is in the file (see keyReader)
 */
export const newRowsOnly = (existing, rows, keys, inFile) => runAll(newRowsSteps(existing, rows, keys, inFile));

/** The same, as a generator (see steps.js). */
export function* newRowsSteps(existing, rows, keys, inFile = (row) => keyOf(row, keys)) {
	const there = new Set();
	const seen = new Set();
	const kept = [];
	for (let i = 0; i < existing.length; i++) {
		if (i % 500 === 499) yield;
		const key = inFile(existing[i]);
		if (key !== null) there.add(key);
	}
	for (let i = 0; i < rows.length; i++) {
		if (i % 500 === 499) yield;
		const key = keyOf(rows[i], keys);
		if (key !== null && (seen.has(key) || there.has(inFile(rows[i])))) continue;
		if (key !== null) seen.add(key);
		kept.push(rows[i]);
	}
	return kept;
}

/** Rows can only be written under the columns they were made for. A file without columns takes any. */
export function checkColumns(file, columns) {
	if (file.columns.length && (columns.length !== file.columns.length || columns.some((c, i) => c.name !== file.columns[i].name))) throw failure("changed");
}

/**
 * How values end up in a file, without writing it.
 * @returns {{ stored: (v, column) => any, compared: (v, column) => string }}
 *   stored: a new value as the file will give it back. compared: the same text for two values (stored, or read from the
 *   file) means that the cell doesn't change
 */
export function cellRules(file) {
	const plain = (v) => JSON.stringify(v === undefined || (typeof v === "string" && v.trim() === "") ? null : v);
	if (file.format === "csv") {
		const { delimiter = ",", comma = false } = file;
		return {
			stored: (v) => {
				const text = quoteFor(delimiter, csvCell(cellText(v, comma)));
				const read = text.startsWith('"') ? parseCsv(text, delimiter)[0]?.[0] ?? "" : text;
				return read.trim() === "" ? null : read;
			},
			compared: plain,
		};
	}
	if (file.format === "xlsx") {
		return {
			stored: (v) => {
				if (v === null || v === undefined || typeof v === "number" || typeof v === "boolean") return v ?? null;
				const text = typeof v === "object" ? JSON.stringify(v) : String(v);
				return text.trim() === "" ? null : text.slice(0, MAX_CHARS);
			},
			// a date is a number in Excel, whatever the way it is written here
			compared: (v, { type }) => (typeof v === "string" && (type === "date" || type === "datetime") ? `@${excelSerial(v) ?? plain(v)}` : plain(v)),
		};
	}
	return { stored: (v) => v ?? null, compared: (v) => JSON.stringify(v ?? null) };
}

/**
 * Writes rows in a file read by readTableFile. They must have the columns of the file, in its order; a file without any
 * (an empty sheet, an empty list) gets the ones given.
 * @param {{ bytes, file, rows, columns: { name, type, key?, skip? }[], mode: "append"|"new"|"replace" }} options
 *   new: only the rows whose key is not in the file. skip: a column nothing fills.
 * @returns {{ bytes: Uint8Array, added: number, left: number, removed: number, cut: number, converted: boolean }}
 *   left: rows left out; removed: rows replaced; cut: texts too long for Excel; converted: the CSV is now in UTF-8
 */
export function writeTableFile({ bytes, file, rows, columns, mode }) {
	const blank = file.columns.length === 0;
	checkColumns(file, columns);
	const keys = columns.flatMap((c, i) => (c.key ? [i] : []));
	const added = mode === "new" && keys.length ? newRowsOnly(file.rows, rows, keys, keyReader(file, columns)) : rows;
	const replace = mode === "replace";
	const done = { added: added.length, left: rows.length - added.length, removed: replace ? file.rows.length : 0, cut: 0, converted: false };

	if (file.empty) {
		const { bytes: made, cut } = newTableFile(file.format, { columns, rows: added });
		return { ...done, bytes: made, cut };
	}
	const names = columns.map((c) => c.name);
	if (file.format === "xlsx") {
		const patched = patchXlsx(bytes, {
			sheet: file.sheet, headerRow: file.headerRow, replace: replace && !blank, rows: blank ? [names, ...added] : added,
			columns: columns.map((c, i) => ({ type: c.type, letter: file.columns[i]?.letter ?? XLSX.utils.encode_col(i) })),
		});
		return { ...done, bytes: patched.bytes, cut: patched.cut };
	}
	if (file.format === "csv") {
		const newline = firstNewline(file.text) ?? "\r\n";
		let text = replace ? firstRecord(file.text) : file.text;
		if (text && !/[\r\n]$/.test(text)) text += newline;
		return { ...done, bytes: encode(text + csvLines(blank ? [names, ...added] : added, { ...file, newline }), !file.utf8 || file.mark), converted: !file.utf8 };
	}
	const items = toObjects(columns, added, file.items);
	if (file.format === "jsonl") {
		let text = replace ? "" : file.text;
		if (text && !text.endsWith("\n")) text += "\n";
		return { ...done, bytes: encode(text + items.map((item) => `${JSON.stringify(item)}\n`).join("")) };
	}
	const all = replace ? items : [...file.items, ...items];
	let value = all;
	if (file.path.length) {
		value = structuredClone(file.value);
		file.path.slice(0, -1).reduce((v, key) => v[key], value)[file.path.at(-1)] = all;
	}
	return { ...done, bytes: encode(JSON.stringify(value, null, blank ? 2 : file.indent) + (/\n$/.test(file.text) ? "\n" : "")) };
}

/**
 * A new file holding the rows. Dates are real dates in Excel.
 * @returns {{ bytes: Uint8Array, cut: number }}
 */
export function newTableFile(format, { name = "data", columns, rows }) {
	if (format === "xlsx") {
		const wb = XLSX.utils.book_new();
		const sheet = XLSX.utils.aoa_to_sheet([columns.map((c) => c.name)]);
		sheet["!cols"] = columns.map((c, i) => ({
			wch: Math.min(40, Math.max(10, c.name.length + 2, ...rows.slice(0, 100).map((row) => String(row[i] ?? "").length + 1))),
		}));
		const title = name.replace(/[[\]:*?/\\]/g, "_").replace(/^'|'$/g, "").slice(0, 31) || "data";
		XLSX.utils.book_append_sheet(wb, sheet, title);
		const empty = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
		return patchXlsx(empty, { sheet: title, headerRow: 1, rows, columns: columns.map((c, i) => ({ type: c.type, letter: XLSX.utils.encode_col(i) })) });
	}
	// without the mark at the start, Excel shows the accents of a CSV file wrongly
	if (format === "csv") return { bytes: encode(csvLines([columns.map((c) => c.name), ...rows]), true), cut: 0 };
	const items = toObjects(columns, rows);
	return { bytes: encode(format === "jsonl" ? items.map((item) => `${JSON.stringify(item)}\n`).join("") : `${JSON.stringify(items, null, 2)}\n`), cut: 0 };
}
