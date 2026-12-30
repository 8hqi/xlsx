// Rows of texts -> CSV and JSON. The first row holds the names of the columns.

const quote = (v) => (/[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export const toCsv = (rows) => rows.map((row) => row.map(quote).join(",")).join("\r\n");

// "=1+1" copied from a site must not run when the file is opened in a spreadsheet (numbers and phones are left alone)
const inert = (v) => (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^[+-]?[\d\s().,/%-]+$/.test(v) && !/^- /.test(v)) ? `'${v}` : v);

export const toSafeCsv = (rows) => toCsv(rows.map((row) => row.map(inert)));

export function toJson(rows) {
	const used = new Set();
	const names = rows[0].map((text, i) => {
		const base = text.trim() || `column${i + 1}`;
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
		used.add(name);
		return name;
	});
	// the values stay as the page shows them: "007" and "1,234" are not guessed to be numbers
	return JSON.stringify(rows.slice(1).map((row) => Object.fromEntries(names.map((name, i) => [name, row[i] === "" ? null : row[i]]))), null, 2);
}

export const fileName = (name) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/^\.+/, "") || "table";
