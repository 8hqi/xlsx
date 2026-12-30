// A table is { columns: [{ name, letter }], rows: any[][] }, as sheetView (converter.js) returns it.
// Cells are string | number | boolean | null; dates are text such as "2024-03-01".

/** 0 -> "A", 25 -> "Z", 26 -> "AA" */
export function columnLetter(index) {
	let out = "";
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
	return out;
}

export const isBlank = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

/** Names -> columns with their letters. */
export const makeColumns = (names) => names.map((name, i) => ({ name, letter: columnLetter(i) }));

/** `base`, or `base_2`, `base_3`... when it is already in `taken` (a Set or an array). */
export function uniqueName(base, taken) {
	const used = new Set(taken);
	if (!used.has(base)) return base;
	let n = 2;
	while (used.has(`${base}_${n}`)) n++;
	return `${base}_${n}`;
}

/** Table -> a sheet as the converter stores it: the headers are the first row of the matrix. */
export const tableToSheet = ({ columns, rows }, name) => ({
	name,
	letters: columns.map((_, i) => columnLetter(i)),
	matrix: [columns.map((c) => c.name), ...rows],
	headerRow: 0,
});

export const csvCell = (v) => {
	if (v === null || v === undefined) return "";
	if (typeof v === "boolean") return v ? "TRUE" : "FALSE"; // as Excel writes them
	let text = String(v);
	// Excel runs a cell starting like this as a formula, even one that came from an API or a shared structure
	if (typeof v === "string" && /^\s*([=@]|[-+][\s\S]*[(|!])/.test(text)) text = `'${text}`;
	return /[",;\r\n\t]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * Table -> CSV. Written here and not by the Excel library, which writes 1234567890123 as 1.23457E+12.
 */
export function tableToCsv({ columns, rows }, newline = "\r\n") {
	const line = (cells) => {
		const text = cells.map(csvCell).join(",");
		// an empty line would be skipped when the file is read
		return text === "" ? '""' : text;
	};
	return [line(columns.map((c) => c.name)), ...rows.map(line)].join(newline) + newline;
}
