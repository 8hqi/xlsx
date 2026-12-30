import * as XLSX from "xlsx";
import { strToU8, unzipSync, zipSync } from "fflate";
import initSqlJs from "sql.js";
import { MAX_CELLS, MAX_FILE, MAX_ROWS } from "./limits";
import { schemaError } from "./schema";
import { TOOLS, runTool, toolList } from "./tools";

const toolOf = (name) => TOOLS.find((t) => t.name === name);
const call = (name, args) => {
	const result = runTool(toolOf(name), args);
	// what the protocol promises: the structured result follows the schema, once sent
	if (!result.isError) expect(schemaError(JSON.parse(JSON.stringify(result.structuredContent)), toolOf(name).outputSchema, "result")).toBeNull();
	return result;
};
const data = (name, args) => {
	const result = call(name, args);
	expect(result.isError ? result.content[0].text : null).toBeNull();
	return result.structuredContent;
};
const refusal = (name, args) => {
	const result = call(name, args);
	expect(result.isError).toBe(true);
	expect(result.structuredContent).toBeUndefined();
	return result.content[0].text;
};

const workbook = (sheets, options = {}) => {
	const wb = XLSX.utils.book_new();
	for (const [name, aoa, at] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { origin: at ?? "A1", cellDates: true }), name);
	return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx", ...options }));
};
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
/** The same workbook with some of its parts changed. */
const patched = (bytes, change, options) => {
	const files = unzipSync(bytes);
	change(files);
	return b64(zipSync(files, options));
};
const SHEET = "xl/worksheets/sheet1.xml";
const edit = (files, path, fn) => { files[path] = strToU8(fn(Buffer.from(files[path]).toString("utf8"))); };

let errors;
beforeEach(() => { errors = jest.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => {
	expect(errors.mock.calls).toEqual([]);
	errors.mockRestore();
});

describe("the list", () => {
	test("every tool is described, read only, and its schemas are strict", () => {
		expect(toolList.map((t) => t.name)).toEqual(["excel_to_json", "json_to_excel", "compare_tables", "fake_data", "sql_script"]);
		for (const tool of toolList) {
			expect(tool.run).toBeUndefined();
			expect(tool.title && tool.description.length > 80).toBeTruthy();
			expect(tool.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
			for (const schema of [tool.inputSchema, tool.outputSchema]) {
				expect(schema.type).toBe("object");
				expect(schema.additionalProperties).toBe(false);
			}
			for (const p of Object.values(tool.inputSchema.properties)) expect(p.description).toBeTruthy();
		}
	});

	test("unknown, missing and wrong arguments are explained", () => {
		expect(refusal("excel_to_json", {})).toBe("arguments.file is required.");
		expect(refusal("excel_to_json", { file: "x", tab: 1 })).toMatch(/no property "tab".*file, sheet/);
		expect(refusal("json_to_excel", { rows: "[]" })).toMatch(/arguments.rows must be of type array, not string/);
		expect(refusal("json_to_excel", { rows: [1] })).toMatch(/arguments.rows\[0\] must be of type object, not number/);
		expect(refusal("json_to_excel", { rows: [], format: "pdf" })).toMatch(/"xlsx", "csv"/);
		expect(refusal("fake_data", { preset: "orders", rowCount: 1.5 })).toMatch(/integer/);
		expect(refusal("json_to_excel", JSON.parse('{"rows":[],"__proto__":{"format":"csv"}}'))).toMatch(/no property "__proto__"/);
	});
});

describe("excel_to_json", () => {
	const file = b64(workbook([
		["Notes", [["Orders of March"], [], ["Ref", "Date", "Total", "Paid", "Note"], ["A-1", new Date(2026, 2, 1), 12.5, true, null], [], ["A-2", new Date(2026, 2, 2), 7, false, " "]], "B3"],
		["Other", [["x"], [1]]],
		["Empty", []],
	]));

	test("rows, columns and sheets, with the row numbers of Excel", () => {
		expect(data("excel_to_json", { file })).toEqual({
			sheets: ["Notes", "Other", "Empty"], sheet: "Notes", headerRow: 5, rowCount: 2,
			columns: [
				{ name: "Ref", type: "string", emptyCells: 0 }, { name: "Date", type: "date", emptyCells: 0 }, { name: "Total", type: "float", emptyCells: 0 },
				{ name: "Paid", type: "boolean", emptyCells: 0 }, { name: "Note", type: "empty", emptyCells: 2 },
			],
			startRow: 1, nextRow: null,
			rows: [
				{ Ref: "A-1", Date: "2026-03-01", Total: 12.5, Paid: true, Note: null },
				{ Ref: "A-2", Date: "2026-03-02", Total: 7, Paid: false, Note: null },
			],
		});
	});

	test("a sheet, a header row and pages", () => {
		expect(data("excel_to_json", { file, sheet: "Other" }).rows).toEqual([{ x: 1 }]);
		expect(data("excel_to_json", { file, sheet: "Empty" })).toMatchObject({ headerRow: null, rowCount: 0, columns: [], rows: [], nextRow: null });
		expect(data("excel_to_json", { file, headerRow: 6 }).rows).toHaveLength(1);
		expect(data("excel_to_json", { file, maxRows: 1 })).toMatchObject({ nextRow: 2, rowCount: 2 });
		expect(data("excel_to_json", { file, maxRows: 1, startRow: 2 })).toMatchObject({ nextRow: null, rows: [{ Ref: "A-2" }] });
		expect(data("excel_to_json", { file, startRow: 9 })).toMatchObject({ nextRow: null, rows: [] });
		expect(refusal("excel_to_json", { file, headerRow: 4 })).toMatch(/Row 4 .* is empty/);
		expect(refusal("excel_to_json", { file, sheet: "Nope" })).toMatch(/"Notes", "Other", "Empty"/);
	});

	test("CSV keeps codes as texts", () => {
		const csv = b64(Buffer.from("\ufeffID;Ville;Total\n007;Fès;\"a;b\"\n008;Rabat;3\n"));
		expect(data("excel_to_json", { file: csv }).rows).toEqual([{ ID: "007", Ville: "Fès", Total: "a;b" }, { ID: "008", Ville: "Rabat", Total: 3 }]);
		expect(data("excel_to_json", { file: `data:text/csv;base64,${csv}` }).rowCount).toBe(2);
		expect(data("excel_to_json", { file: b64(Buffer.from("\n\na,b\n1,2\n")) }).rows).toEqual([{ a: 1, b: 2 }]);
		expect(data("excel_to_json", { file: b64(Buffer.from(" \n")) }).rowCount).toBe(0);
	});

	test("a header named __proto__ is a name like another", () => {
		const { rows } = data("excel_to_json", { file: b64(Buffer.from("__proto__,constructor\n1,2\n")) });
		expect(JSON.stringify(rows)).toBe('[{"__proto__":1,"constructor":2}]');
	});

	test("what is not a file it reads is refused with a way out", () => {
		expect(refusal("excel_to_json", { file: "C:\\orders.xlsx" })).toMatch(/base64/);
		expect(refusal("excel_to_json", { file: b64([0xd0, 0xcf, 0x11, 0xe0, 1]) })).toMatch(/Save it as .xlsx/);
		expect(refusal("excel_to_json", { file: b64(workbook([["A", [["x"]]]]).slice(0, 900)) })).toMatch(/not a complete/);
		expect(refusal("excel_to_json", { file: b64(zipSync({ "a.xml": strToU8("<a/>") })) })).toMatch(/not an Excel workbook/);
		for (const text of ["<table><tr><td>1", "ID;PWXL\nC;Y9999999;X9999;K1\nE", "{\\rtf1 x", "socialcalc:version:1.0\ncell:ZZ999999:v:1", "1\r\n\r\n99999999,1", "a\u0000b"]) {
			expect(refusal("excel_to_json", { file: b64(Buffer.from(text)) })).toMatch(/not supported/);
		}
	});

	test("the sizes are checked before the work", () => {
		expect(refusal("excel_to_json", { file: b64(new Uint8Array(MAX_FILE + 1)) })).toMatch(/too large/);
		// a bomb: 60 MB of spaces in 60 KB, honest or not about its size
		const bomb = zipSync({ ...unzipSync(workbook([["A", [["x"]]]])), [SHEET]: new Uint8Array(60e6).fill(32) });
		expect(bomb.length).toBeLessThan(100_000);
		expect(refusal("excel_to_json", { file: b64(bomb) })).toMatch(/too large once opened/);
		const view = new DataView(bomb.buffer, bomb.byteOffset);
		for (let i = 0; i < bomb.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true);
		expect(refusal("excel_to_json", { file: b64(bomb) })).toMatch(/too large once opened/);
		// two cells at the corners of the sheet, or a size that is only claimed
		const small = workbook([["A", [["x", "y"], [1, 2]]]]);
		const far = patched(small, (f) => edit(f, SHEET, (x) => x.replace('r="B2"', 'r="XFD1048576"')));
		expect(refusal("excel_to_json", { file: far })).toMatch(/too wide/);
		const claimed = patched(small, (f) => edit(f, SHEET, (x) => x.replace('ref="A1:B2"', 'ref="A1:XFD1048576"')));
		expect(data("excel_to_json", { file: claimed }).rows).toEqual([{ x: 1, y: 2 }]);
		// a CSV with one long line and many short ones
		const csv = (text) => refusal("excel_to_json", { file: b64(Buffer.from(text)) });
		expect(csv(`${"a,".repeat(150)}\n${"1\n".repeat(20_000)}`)).toMatch(/too large/);
		expect(csv("a,".repeat(20_000))).toMatch(/too wide/);
		expect(csv(`sep=x\n${"ax".repeat(9000)}`)).toMatch(/too wide/);
		expect(csv(`a\n"${"b\n".repeat(30_000)}`)).toMatch(/quotes/);
	});

	test("only what is needed is opened: images, macros and charts are left aside", () => {
		const file2 = patched(workbook([["A", [["x"], [1]]]]), (f) => {
			f["xl/media/image1.png"] = new Uint8Array(20e6);
			f["xl/vbaProject.bin"] = new Uint8Array(20e6);
			f["xl/drawings/drawing1.xml"] = new Uint8Array(20e6);
		});
		expect(data("excel_to_json", { file: file2 }).rows).toEqual([{ x: 1 }]);
	});

	test("one text used by many cells does not make an endless reply", () => {
		const long = "é".repeat(30_000);
		const rows = Array.from({ length: 3000 }, () => [long, long]);
		const reply = data("excel_to_json", { file: b64(workbook([["A", [["a", "b"], ...rows]]], { bookSST: true, compression: true })), maxRows: 3000 });
		expect(reply.rowCount).toBe(3000);
		expect(reply.rows.length).toBeGreaterThan(5);
		expect(reply.nextRow).toBe(reply.rows.length + 1);
		expect(JSON.stringify(reply).length).toBeLessThan(1_000_000);
	});
});

describe("json_to_excel", () => {
	const rows = [{ id: 1, day: "2026-03-01", address: { city: "Fès" }, tags: ["a", "b"] }, { id: 2, note: "=1+1" }];

	test("a workbook that Excel reads, in both forms", () => {
		const result = call("json_to_excel", { rows, fileName: "../my orders.xlsx", sheetName: "It's [1]" });
		const { data: base64, ...summary } = result.structuredContent;
		expect(summary).toMatchObject({ fileName: "_my orders.xlsx", rowCount: 2, columns: ["id", "day", "address.city", "tags", "note"], encoding: "base64", shortenedTexts: 0 });
		expect(result.content[0].text).toMatch(/2 rows, 5 columns/);
		expect(result.content[1]).toEqual({ type: "resource", resource: { uri: "file:///_my%20orders.xlsx", mimeType: summary.mimeType, blob: base64 } });
		const wb = XLSX.read(base64, { type: "base64", cellDates: true });
		const ws = wb.Sheets[wb.SheetNames[0]];
		expect(ws.B2.t).toBe("d");
		expect(ws.E3).toMatchObject({ t: "s", v: "=1+1" });
		expect(data("excel_to_json", { file: base64 }).rows[0]).toEqual({ id: 1, day: "2026-03-01", "address.city": "Fès", tags: "a, b", note: null });
	});

	test("chosen columns, CSV, headers alone", () => {
		const csv = data("json_to_excel", { rows, columns: ["note", "id"], format: "csv" });
		expect(csv).toMatchObject({ fileName: "data.csv", encoding: "utf-8", data: "\ufeffnote,id\r\n,1\r\n'=1+1,2\r\n" });
		expect(data("json_to_excel", { rows: [], columns: ["a"], format: "csv" }).data).toBe("\ufeffa\r\n");
		expect(refusal("json_to_excel", { rows, columns: ["ID"] })).toMatch(/No row has a column "ID".*"id", "day"/);
		expect(refusal("json_to_excel", { rows, columns: ["id", "id"] })).toMatch(/twice/);
		expect(refusal("json_to_excel", { rows: [] })).toMatch(/no column/);
		expect(data("json_to_excel", { rows: [{ a: "x".repeat(40_000) }] }).shortenedTexts).toBe(1);
	});

	test("rows that are hostile or too large", () => {
		expect(refusal("json_to_excel", { rows: JSON.parse('[{"a":{"__proto__":{"x":1}}}]') })).toMatch(/__proto__/);
		let deep = {};
		for (let i = 0; i < 5000; i++) deep = { a: deep };
		expect(refusal("json_to_excel", { rows: [deep] })).toMatch(/levels deep/);
		expect(refusal("json_to_excel", { rows: Array.from({ length: 300 }, (_, i) => ({ [`c${i}`]: 1 })) })).toMatch(/200 different column names/);
		expect(refusal("json_to_excel", { rows: Array.from({ length: 1000 }, (_, i) => ({ [`c${i % 100}`]: 1 })) })).toMatch(new RegExp(`more than ${MAX_CELLS} cells`));
		expect(refusal("json_to_excel", { rows: Array.from({ length: MAX_ROWS + 1 }, () => ({})) })).toMatch(/several times/);
		expect(refusal("json_to_excel", { rows: [{ a: Array(200_000).fill(1) }] })).toMatch(/too many values/);
	});
});

describe("compare_tables", () => {
	const before = [{ id: 1, city: "Fès", n: 1 }, { id: 2, city: "Rabat", n: 2 }, { id: 3, city: "Agadir", n: 3 }];
	const after = [{ id: "2", city: "Rabat", n: 5, x: 1 }, { id: 1, city: " Fès ", n: 1 }, { id: 4, city: "Oujda", n: 4 }];

	test("added, removed and changed rows; the key is found", () => {
		expect(data("compare_tables", { before, after })).toEqual({
			keys: ["id"], counts: { added: 1, removed: 1, changed: 1, unchanged: 1 }, columnsAdded: ["x"], columnsRemoved: [], uncertainRows: 0, complete: true,
			changed: [{ key: { id: "2" }, changes: [{ column: "n", before: 2, after: 5 }] }],
			added: [{ id: 4, city: "Oujda", n: 4, x: null }], removed: [{ id: 3, city: "Agadir", n: 3 }],
		});
	});

	test("wrong keys name the possible ones; short lists say so", () => {
		expect(refusal("compare_tables", { before, after, keys: ["x"] })).toMatch(/"x" is not a column of both lists.*"id", "city", "n"/);
		expect(refusal("compare_tables", { before, after: [{ z: 1 }] })).toMatch(/no column in common/);
		const many = Array.from({ length: 200 }, (_, i) => ({ id: i }));
		expect(data("compare_tables", { before: [{ id: -1 }], after: many, keys: ["id"], maxRows: 10 })).toMatchObject({ complete: false, counts: { added: 200 } });
	});
});

describe("fake_data", () => {
	test("the same seed gives the same rows", () => {
		const first = data("fake_data", { preset: "customers", rowCount: 3, region: "fr" });
		expect(first.rows).toHaveLength(3);
		expect(first.rows[0].email).toMatch(/@example\.com$/);
		expect(data("fake_data", { preset: "customers", rowCount: 3, region: "fr", seed: first.seed })).toEqual(first);
	});

	test("fields with their options", () => {
		const { rows } = data("fake_data", {
			rowCount: 30, seed: 1, maxListItems: 2,
			fields: [
				{ key: "ref", type: "id", prefix: "R-", start: "001" }, { key: "status", type: "oneOf", values: ["new", "paid"] },
				{ key: "n", type: "integer", min: 5, max: 6 }, { key: "day", type: "date", min: "2026-01-01", max: "2026-01-02" },
				{ key: "items[].sku", type: "pattern", pattern: "?#" }, { key: "none", type: "word", emptyPercent: 100 },
			],
		});
		expect(rows[1].ref).toBe("R-002");
		for (const row of rows) {
			expect(["new", "paid"]).toContain(row.status);
			expect([5, 6]).toContain(row.n);
			expect(row.day).toMatch(/^2026-01-0[12]$/);
			expect(row.items.every((item) => /^[A-Z]\d$/.test(item.sku))).toBe(true);
			expect(row.none).toBeNull();
		}
	});

	test("what is wrong with a field is said", () => {
		const one = (field) => refusal("fake_data", { fields: [{ key: "a", type: "word" }, field] });
		expect(refusal("fake_data", {})).toMatch(/either/);
		expect(refusal("fake_data", { preset: "orders", fields: [{ key: "a", type: "word" }] })).toMatch(/not both/);
		expect(one({ key: "a", type: "word" })).toMatch(/fields\[1\] \("a"\): another field/);
		expect(one({ key: "a.b", type: "word" })).toMatch(/group/);
		expect(one({ key: "n", type: "integer", min: 5, max: 1 })).toMatch(/min must not/);
		expect(one({ key: "n", type: "date", min: "01/02/2026" })).toMatch(/dates like/);
		expect(one({ key: "n", type: "oneOf" })).toMatch(/at least one value/);
		expect(one({ key: "n", type: "oneOf", values: ["a, b"] })).toMatch(/comma/);
		expect(one({ key: "x.__proto__.y", type: "word" })).toMatch(/__proto__/);
		expect(one({ key: "n", type: "name" })).toMatch(/"firstName", "lastName"/);
		expect(refusal("fake_data", { rowCount: 1000, maxListItems: 10, fields: [{ key: "a[]", type: "word" }, { key: "b[]", type: "word" }, { key: "c[]", type: "word" }] })).toMatch(/up to 30000 values/);
	});
});

describe("sql_script", () => {
	const rows = [{ id: 1, name: "O'Neil", lines: [{ sku: "a" }, { sku: "b" }] }, { id: 2, name: "x'); DROP TABLE t; --", constructor: "c" }];

	test("the script runs, and nothing in the data escapes", async () => {
		const { sql, tables } = data("sql_script", { rows, database: "sqlite", tableName: "My Orders" });
		expect(tables.map((t) => [t.name, t.rowCount])).toEqual([["my_orders", 2], ["lines", 2]]);
		expect(tables[1].columns).toContainEqual({ name: "my_orders_id", type: "integer", primaryKey: false, nullable: false, references: "my_orders.id" });
		const SQL = await initSqlJs();
		const db = new SQL.Database();
		db.run(sql);
		expect(db.exec("SELECT name, constructor FROM my_orders ORDER BY id")[0].values).toEqual([["O'Neil", null], ["x'); DROP TABLE t; --", "c"]]);
		db.close();
	});

	test("the four databases, with or without the rows", () => {
		for (const database of ["postgresql", "mysql", "sqlite", "sqlserver"]) expect(data("sql_script", { rows, database }).sql).toMatch(/CREATE TABLE[\s\S]*INSERT INTO/);
		expect(data("sql_script", { rows, database: "mysql", includeRows: false }).sql).not.toMatch(/INSERT/);
		expect(refusal("sql_script", { rows, database: "oracle" })).toMatch(/"postgresql"/);
		expect(refusal("sql_script", { rows: [], database: "mysql" })).toMatch(/at least 1/);
	});
});

test("an unexpected failure says nothing about the inside, and logs no data", () => {
	const result = runTool({ ...toolOf("sql_script"), run: () => { throw new TypeError("secret of the user"); } }, { rows: [{ a: 1 }], database: "mysql" });
	expect(result).toEqual({ isError: true, content: [{ type: "text", text: expect.stringMatching(/could not handle/) }] });
	expect(JSON.stringify(errors.mock.calls)).toMatch(/TypeError/);
	expect(JSON.stringify(errors.mock.calls)).not.toMatch(/secret/);
	errors.mockClear();
});
