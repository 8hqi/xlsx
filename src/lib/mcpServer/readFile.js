// A file sent in base64 -> one of its sheets as a table. The file is hostile: its sizes are checked before anything
// that grows with them.
import * as XLSX from "xlsx";
import { readSheet, readWorkbook, sheetView } from "@/utils/converter";
import { isBlank } from "@/utils/table";
import { MAX_COLUMNS, MAX_FILE, MAX_SHEET_CELLS } from "./limits";
import { refuse } from "./refuse";
import { openWorkbook } from "./unzip";

const MAX_CELL_CHARS = 32_767; // of Excel

/** @returns {Uint8Array} */
function decode(base64) {
	const text = base64.replace(/^data:[^,]{0,200},/, "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw refuse("arguments.file must be the content of the file in base64, not its path, its address or its text.");
	const bytes = Buffer.from(text, "base64");
	if (bytes.length > MAX_FILE) throw refuse(`The file is too large: ${Math.floor(MAX_FILE / 1e6)} MB at most.`);
	return new Uint8Array(bytes);
}

const checkArea = (rows, columns) => {
	if (columns > MAX_COLUMNS) throw refuse(`The sheet is too wide: ${columns} columns, ${MAX_COLUMNS} at most.`);
	if (rows * columns > MAX_SHEET_CELLS) throw refuse(`The sheet is too large: ${rows} rows of ${columns} columns, ${MAX_SHEET_CELLS} cells at most. Send a part of it.`);
};

function readXlsx(bytes, wanted) {
	const book = openWorkbook(bytes);
	let names;
	let ws;
	try {
		names = XLSX.read(book.list, { type: "array", bookSheets: true }).SheetNames;
	} catch {
		throw refuse("The workbook could not be read: its content is damaged.");
	}
	const index = wanted === undefined ? 0 : names.indexOf(wanted);
	if (index === -1) throw refuse(`There is no sheet ${JSON.stringify(wanted.slice(0, 60))}. The sheets are: ${names.slice(0, 50).map((n) => JSON.stringify(n)).join(", ")}.`);
	const cells = book.sheet(index);
	try {
		// formulas and formatted texts are not used, and formulas can be made very slow to read
		ws = XLSX.read(cells, { type: "array", cellDates: true, cellFormula: false, cellHTML: false, cellText: false, sheets: index }).Sheets[names[index]];
	} catch {
		ws = null;
	}
	if (!ws) throw refuse(`The sheet ${JSON.stringify(names[index])} could not be read: its content is damaged, or it is a chart.`);

	const range = { s: { r: Infinity, c: Infinity }, e: { r: -1, c: -1 } };
	const filled = new Set();
	for (const address of Object.keys(ws)) {
		if (address[0] === "!") continue;
		const { r, c } = XLSX.utils.decode_cell(address);
		range.s = { r: Math.min(range.s.r, r), c: Math.min(range.s.c, c) };
		range.e = { r: Math.max(range.e.r, r), c: Math.max(range.e.c, c) };
		if (!isBlank(ws[address].v)) filled.add(r);
	}
	if (range.e.r === -1) return { names, sheet: readSheet(null, names[index]), numbers: [] };
	checkArea(range.e.r - range.s.r + 1, range.e.c - range.s.c + 1);
	ws["!ref"] = XLSX.utils.encode_range(range);
	return { names, sheet: readSheet(ws, names[index]), numbers: [...filled].sort((a, b) => a - b).map((r) => r + 1) };
}

/** Rows and columns of a delimited text, counted as the library cuts it. */
function measure(text, separator) {
	let [rows, columns, column, start] = [0, 0, 1, 0];
	let quoted = false;
	for (let i = 0; i <= text.length; i++) {
		const c = text[i];
		if (c === '"') {
			if (text[start] === '"') quoted = !quoted;
			continue;
		}
		const newline = c === "\n" || c === "\r";
		if (i < text.length && (quoted || (!newline && c !== separator))) continue;
		if (i - start > MAX_CELL_CHARS) return { long: true };
		columns = Math.max(columns, column);
		if (c === separator) column++;
		else {
			if (c === "\r" && text[i + 1] === "\n") i++;
			column = 1;
			rows++;
		}
		start = i + 1;
	}
	return { rows, columns };
}

// other formats the library would recognise in a text: web pages, XML, SYLK, DIF, RTF, SocialCalc, dBase
const OTHER_TEXT = /^\s*(<|\{\\rtf|ID;P|TABLE\r?\n0,1|socialcalc:)|^[\uf000-\uffff\u0080-\u009f]|^[01][\s\S][\t\n][\t\n\r]/i;

function readCsv(bytes) {
	let text;
	try {
		text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		text = new TextDecoder("windows-1252").decode(bytes);
	}
	if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text) || OTHER_TEXT.test(text)) {
		throw refuse("The format of the file is not supported. Send an .xlsx file or a CSV file in UTF-8.");
	}
	if (text.trim() === "") return { names: ["Sheet1"], sheet: readSheet(null, "Sheet1") };
	const separators = [",", ";", "\t", "|", ...(text.startsWith("sep=") ? [text[4]] : [])];
	for (const separator of separators) {
		const { rows, columns, long } = measure(text, separator);
		if (long) throw refuse(`A cell of the file is longer than ${MAX_CELL_CHARS} characters. If the text is in quotes, one of them may not be closed.`);
		// the separator is guessed later: with the wrong one the table is only narrower
		checkArea(rows, columns);
	}
	const [sheet] = readWorkbook(bytes.buffer);
	return { names: [sheet.name], sheet };
}

/**
 * @param {string} base64 content of an .xlsx, .xlsm or CSV file
 * @param {{ sheet?: string, headerRow?: number }} options headerRow: its number in the sheet, from 1; found when it is not given
 * @returns {{ sheets: string[], sheet: string, headerRow: number|null, columns: { name }[], rows: any[][] }}
 */
export function readTable(base64, { sheet: wanted, headerRow } = {}) {
	const bytes = decode(base64);
	const starts = (...values) => values.every((v, i) => bytes[i] === v);
	if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw refuse("This is an old .xls file, or a workbook protected by a password. Save it as .xlsx without a password.");
	const zipped = starts(0x50, 0x4b);
	const { names, sheet, numbers } = zipped ? readXlsx(bytes, wanted) : readCsv(bytes);
	// blank rows are left out of the matrix
	const numberOf = (index) => numbers?.[index] ?? index + 1;
	if (headerRow !== undefined && sheet.matrix.length) {
		const index = sheet.matrix.findIndex((_, i) => numberOf(i) === headerRow);
		if (index === -1) throw refuse(`Row ${headerRow} of the sheet ${JSON.stringify(sheet.name)} is empty or does not exist. Leave headerRow out to have the headers found.`);
		sheet.headerRow = index;
	}
	const view = sheetView(sheet);
	return { sheets: names, sheet: sheet.name, headerRow: view.columns.length ? numberOf(view.headerRow) : null, columns: view.columns, rows: view.rows };
}
