import * as XLSX from "xlsx";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { formatOf, newRowsOnly, newTableFile, readStructure, readTableFile, writeTableFile } from "./tableFile";
import { excelSerial, patchXlsx } from "./xlsxPatch";

const bytesOf = (text) => new TextEncoder().encode(text);
const textOf = (bytes) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
const write = (name, bytes, rows, mode = "append", patch = (c) => c, options) => {
	const file = readTableFile(name, bytes, options);
	return writeTableFile({ bytes, file, rows, mode, columns: file.columns.map(patch) });
};
const workbook = (sheets) => {
	const wb = XLSX.utils.book_new();
	for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
	return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
};
const cells = (bytes, sheet) => {
	const wb = XLSX.read(bytes, { type: "array" });
	return XLSX.utils.sheet_to_json(wb.Sheets[sheet ?? wb.SheetNames[0]], { header: 1, defval: null, blankrows: true });
};
const edit = (bytes, change) => {
	const files = unzipSync(bytes);
	change({ get: (path) => strFromU8(files[path]), set: (path, text) => { files[path] = strToU8(text); } });
	return zipSync(files);
};

test("formats", () => {
	expect(["a.xlsx", "A.XLSM", "b.csv", "c.jsonl", "d.xls", "e"].map(formatOf)).toEqual(["xlsx", "xlsx", "csv", "jsonl", null, null]);
	expect(() => readTableFile("a.xls", new Uint8Array(1))).toThrow("format");
});

describe("Excel", () => {
	const book = workbook({ Notes: [["keep me"]], Clients: [["My clients"], [], ["Id", "Name", "Since"], [1, "Ann", new Date(2024, 2, 1)]] });

	test("the structure of a sheet, whose headers are lower down", () => {
		const file = readTableFile("a.xlsx", book, { sheet: "Clients" });
		expect(file).toMatchObject({ sheets: ["Notes", "Clients"], sheet: "Clients", headerRow: 3 });
		expect(file.columns.map((c) => [c.name, c.type])).toEqual([["Id", "integer"], ["Name", "string"], ["Since", "date"]]);
	});

	test("rows are added under the last one, dates as dates, the rest untouched", () => {
		const { bytes, added } = write("a.xlsx", book, [[2, "Zoé <&> \"x\"\u0001", "2024-04-02"], [3, null, null]], "append", undefined, { sheet: "Clients" });
		expect(added).toBe(2);
		const rows = cells(bytes, "Clients");
		expect(rows.slice(3)).toEqual([[1, "Ann", excelSerial("2024-03-01")], [2, 'Zoé <&> "x"', excelSerial("2024-04-02")], [3, null, null]]);
		expect(cells(bytes, "Notes")).toEqual([["keep me"]]);
		expect(unzipSync(bytes)["xl/worksheets/sheet1.xml"]).toEqual(unzipSync(book)["xl/worksheets/sheet1.xml"]);
		// read again, the new date is one like the others
		expect(readTableFile("a.xlsx", bytes, { sheet: "Clients" }).rows.map((r) => r[2])).toEqual(["2024-03-01", "2024-04-02", null]);
	});

	test("replacing keeps what is above the rows", () => {
		const { bytes, removed } = write("a.xlsx", book, [[9, "New", null]], "replace", undefined, { sheet: "Clients" });
		expect(removed).toBe(1);
		expect(cells(bytes, "Clients").filter((r) => r.some((v) => v !== null))).toEqual([["My clients", null, null], ["Id", "Name", "Since"], [9, "New", null]]);
	});

	test("only the rows whose key is new", () => {
		const key = (c) => ({ ...c, key: c.name === "Id" });
		const done = write("a.xlsx", book, [["1", "Again", null], [2, "Bo", null], [2, "Bo", null], [null, "No key", null]], "new", key, { sheet: "Clients" });
		expect(done).toMatchObject({ added: 2, left: 2 });
		expect(cells(done.bytes, "Clients").slice(4).map((r) => r[1])).toEqual(["Bo", "No key"]);
	});

	test("styles, tables, filters, formulas, and rows that only hold a format", () => {
		const styled = edit(workbook({ S: [["Id", "Total"], [1, 5]] }), ({ get, set }) => {
			const sheet = "xl/worksheets/sheet1.xml";
			set(sheet, get(sheet).replace(/<dimension[^>]*>/, '<dimension ref="A1:B2"/>')
				.replace(/<sheetData>[\s\S]*<\/sheetData>/, '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Id</t></is></c><c r="B1" t="inlineStr"><is><t>Total</t></is></c></row>'
					+ '<row r="2"><c r="A2" s="0"><v>1</v></c><c r="B2" s="1"><f>A2*5</f><v>5</v></c></row><row r="3" ht="30"><c r="A3" s="1"/></row><row r="9"><c r="A9" s="1"/></row></sheetData><autoFilter ref="A1:B2"/>'
					+ '<mergeCells count="1"><mergeCell ref="A2:A3"/></mergeCells>'));
			set("xl/worksheets/_rels/sheet1.xml.rels", '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/></Relationships>');
			set("xl/tables/table1.xml", '<table id="1" name="T" ref="A1:B2"><autoFilter ref="A1:B2"/><tableColumns count="2"/></table>');
			set("xl/calcChain.xml", '<calcChain><c r="B2"/></calcChain>');
			set("xl/_rels/workbook.xml.rels", get("xl/_rels/workbook.xml.rels").replace("</Relationships>", '<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>'));
			set("[Content_Types].xml", get("[Content_Types].xml").replace("</Types>", '<Override PartName="/xl/calcChain.xml" ContentType="x"/></Types>'));
			set("xl/workbook.xml", get("xl/workbook.xml").replace("</workbook>", '<calcPr calcId="1"/></workbook>'));
		});
		const read = (bytes) => { const f = unzipSync(bytes); return (p) => (f[p] ? strFromU8(f[p]) : null); };

		const added = read(write("a.xlsx", styled, [[2, 10], [3, 15]]).bytes);
		const xml = added("xl/worksheets/sheet1.xml");
		expect(xml).toContain('<c r="B2" s="1"><f>A2*5</f><v>5</v></c>');
		expect(xml).toContain('<row r="3"><c r="A3" s="0"><v>2</v></c><c r="B3" s="1"><v>10</v></c></row>');
		expect(xml.match(/<row /g)).toHaveLength(5); // row 3 was only a format, row 9 is kept
		expect(xml).toMatch(/<dimension ref="A1:B4"\/>/);
		expect(xml).toContain('<autoFilter ref="A1:B4"/>');
		expect(added("xl/tables/table1.xml")).toBe('<table id="1" name="T" ref="A1:B4"><autoFilter ref="A1:B4"/><tableColumns count="2"/></table>');
		expect(added("xl/workbook.xml")).toContain('fullCalcOnLoad="1"');
		expect(added("xl/calcChain.xml")).not.toBeNull();

		const replaced = read(write("a.xlsx", styled, [], "replace").bytes);
		expect(replaced("xl/worksheets/sheet1.xml")).not.toMatch(/mergeCell|<f>/);
		expect(replaced("xl/tables/table1.xml")).toContain('ref="A1:B2"');
		expect(replaced("xl/calcChain.xml")).toBeNull();
		expect(replaced("[Content_Types].xml") + replaced("xl/_rels/workbook.xml.rels")).not.toContain("calcChain");

		const totals = edit(styled, ({ get, set }) => set("xl/tables/table1.xml", get("xl/tables/table1.xml").replace("<table ", '<table totalsRowCount="1" ')));
		expect(() => write("a.xlsx", totals, [[1, 1]])).toThrow("layout");
	});

	test("prefixed tags", () => {
		const prefixed = edit(workbook({ S: [["A"], [1]] }), ({ set }) => set("xl/worksheets/sheet1.xml",
			'<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>A</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2"><x:v>1</x:v></x:c></x:row></x:sheetData></x:worksheet>'));
		const { bytes } = patchXlsx(prefixed, { sheet: "S", headerRow: 1, columns: [{ letter: "A" }], rows: [["b"]] });
		expect(strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"])).toContain('<x:row r="3"><x:c r="A3" t="inlineStr"><x:is><x:t xml:space="preserve">b</x:t></x:is></x:c></x:row>');
	});

	test("an empty sheet gets the headers, and a new file", () => {
		const blank = workbook({ Empty: [], Other: [["x"]] });
		const file = readTableFile("a.xlsx", blank, { sheet: "Empty" });
		const columns = [{ name: "id", type: "integer" }, { name: "at", type: "datetime" }];
		const { bytes } = writeTableFile({ bytes: blank, file, columns, rows: [[1, "2024-03-01T12:00:00Z"]], mode: "append" });
		expect(cells(bytes, "Empty")).toEqual([["id", "at"], [1, excelSerial("2024-03-01T12:00:00")]]);
		expect(cells(bytes, "Other")).toEqual([["x"]]);
		const made = newTableFile("xlsx", { name: "a/b", columns, rows: [[7, "2024-03-01T12:00:00"]] });
		expect(readTableFile("n.xlsx", made.bytes)).toMatchObject({ sheet: "a_b", rows: [[7, "2024-03-01T12:00:00"]] });
	});

	test("dates Excel can't hold stay texts, and long texts are cut", () => {
		expect([excelSerial("1850-01-01"), excelSerial("2024-02-30"), excelSerial("soon")]).toEqual([null, null, null]);
		expect(excelSerial("2024-03-01")).toBe(45352);
		const made = newTableFile("xlsx", { columns: [{ name: "a", type: "date" }], rows: [["1850-01-01"], ["x".repeat(40000)]] });
		expect(made.cut).toBe(1);
		expect(cells(made.bytes)[1]).toEqual(["1850-01-01"]);
	});

	test("a file that isn't one", () => {
		expect(() => readTableFile("a.xlsx", bytesOf("PK\u0003\u0004nope"))).toThrow("unreadable");
	});
});

describe("CSV", () => {
	test("the separator, the line ends and the decimal comma of the file are kept", () => {
		const done = write("a.csv", bytesOf("id;name;price\r\n007;A;1,5\r\n008;\"B;b\";2"), [["009", "C;c", 3.25], ["010", null, 4]]);
		expect(textOf(done.bytes)).toBe('id;name;price\r\n007;A;1,5\r\n008;"B;b";2\r\n009;"C;c";"3,25"\r\n010;;4\r\n');
		expect(done.converted).toBe(false);
		expect(readTableFile("a.csv", done.bytes).columns.map((c) => c.type)).toEqual(["string", "string", "float"]);
	});
	test("replace, headers with line breaks, repeated names, the mark at the start", () => {
		const bytes = bytesOf('\ufeff"a\nb",x,x\n1,2,3\n');
		expect(readTableFile("a.csv", bytes).columns.map((c) => c.name)).toEqual(["a\nb", "x", "x_2"]);
		expect(textOf(write("a.csv", bytes, [[4, 5, 6]], "replace").bytes)).toBe('\ufeff"a\nb",x,x\n4,5,6\n');
	});
	test("an old Windows file is converted, and it says so", () => {
		const done = write("a.csv", new Uint8Array([0x6e, 0x0a, 0xe9, 0x0a]), [["ع"]]);
		expect(done.converted).toBe(true);
		expect(textOf(done.bytes)).toBe("\ufeffn\né\nع\n");
	});
	test("a value that holds the separator |", () => {
		const done = write("a.csv", bytesOf("a|b\n1|2\n"), [["x|y", 'say "z|"']]);
		expect(textOf(done.bytes)).toBe('a|b\n1|2\n"x|y"|"say ""z|"""\n');
	});
	test("formulas from a server stay texts", () => {
		expect(textOf(write("a.csv", bytesOf("a\nx\n"), [["=1+1"]]).bytes)).toBe("a\nx\n'=1+1\n");
	});
	test("columns that changed meanwhile", () => {
		const bytes = bytesOf("a,b\n1,2\n");
		const file = readTableFile("a.csv", bytes);
		expect(() => writeTableFile({ bytes, file, rows: [], mode: "append", columns: [{ name: "a" }, { name: "c" }] })).toThrow("changed");
	});
});

describe("JSON", () => {
	test("a list under a key: the rest of the file and its indentation stay", () => {
		const bytes = bytesOf('{\n\t"total": 1,\n\t"clients": [\n\t\t{\n\t\t\t"id": 1,\n\t\t\t"address": {\n\t\t\t\t"city": "Fes"\n\t\t\t}\n\t\t}\n\t]\n}\n');
		const file = readTableFile("a.json", bytes);
		expect(file.columns.map((c) => c.name)).toEqual(["id", "address.city"]);
		const text = textOf(writeTableFile({ bytes, file, columns: file.columns, rows: [[2, "Rabat"]], mode: "append" }).bytes);
		expect(JSON.parse(text)).toEqual({ total: 1, clients: [{ id: 1, address: { city: "Fes" } }, { id: 2, address: { city: "Rabat" } }] });
		expect(text).toMatch(/^\{\n\t"total"[\s\S]*\}\n$/);
	});
	test("a column can't reach the prototype of objects", () => {
		const columns = [{ name: "__proto__.polluted" }, { name: "a.b" }];
		const text = textOf(newTableFile("json", { name: "x", columns, rows: [["yes", 1]] }).bytes);
		expect({}.polluted).toBeUndefined();
		expect(text).toContain('"__proto__"');
		expect(JSON.parse(text)[0].a).toEqual({ b: 1 });
	});
	test("one object per line, and a column nothing fills", () => {
		const done = write("a.jsonl", bytesOf('{"a":1,"b":2}'), [[3, null]], "append", (c) => ({ ...c, skip: c.name === "b" }));
		expect(textOf(done.bytes)).toBe('{"a":1,"b":2}\n{"a":3}\n');
	});
	test("an empty list takes the columns given", () => {
		const bytes = bytesOf("[]");
		const file = readTableFile("a.json", bytes);
		expect(JSON.parse(textOf(writeTableFile({ bytes, file, columns: [{ name: "a", type: "integer" }], rows: [[1]], mode: "append" }).bytes))).toEqual([{ a: 1 }]);
	});
	test.each([['{"a":12345678901234567890}', "longNumbers"], ['"x"', "noList"], ["[1]", "noList"], ["{", "unreadable"]])("%s is refused", (text, code) => {
		expect(() => readTableFile("a.json", bytesOf(text))).toThrow(code);
	});
	test("long digits inside a text are no problem", () => {
		expect(readTableFile("a.json", bytesOf('[{"id":"12345678901234567890"}]')).rows).toEqual([["12345678901234567890"]]);
	});
});

test("structure of a file that can only be read", () => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Id", "Name"], [1, "A"]]), "S");
	expect(readStructure("a.xls", new Uint8Array(XLSX.write(wb, { type: "array", bookType: "biff8" }))).columns).toEqual([{ name: "Id", type: "integer" }, { name: "Name", type: "string" }]);
});

test("keys are compared by what they say", () => {
	expect(newRowsOnly([["1", "2024-01-01"]], [[1, "2024-01-01T00:00:00Z"], [1, "2024-01-02"]], [0, 1])).toEqual([[1, "2024-01-02"]]);
});
