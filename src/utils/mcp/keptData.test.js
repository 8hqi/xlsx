// What was read must reach its destination: nothing twice, nothing lost, nothing changed without a word.
import initSqlJs from "sql.js";
import { autoMapping, buildTables, columnValue, fieldPaths, getPath } from "../dbMapping";
import { readSqlite, writeSqlite } from "../sqliteFile";
import { autoTable, tableFor } from "../structure";
import { newTableFile, readTableFile, writeTableFile } from "../tableFile";
import { resultData, toolPages } from "./extract";
import { fetchAll } from "../fetchPages";
import { savedDestination } from "./replay";
import { replyFromBody } from "./sse";
import { fileColumns, planWriting } from "./writePlan";

const bytesOf = (text) => new TextEncoder().encode(text);
const textOf = (bytes) => new TextDecoder().decode(bytes);
const rowsOf = (items, table) => buildTables(items, { tables: [table] })[0].rows;

describe("new rows only, run again with the same data", () => {
	const again = async (name, bytes, type, values) => {
		const file = readTableFile(name, bytes);
		const columns = file.columns.map((c, i) => ({ ...c, type: i ? c.type : type, key: i === 0, source: { kind: "field" } }));
		const rows = values.map((v, i) => [v, i]);
		const plan = await planWriting({ kind: "file", target: { name, bytes, info: file, format: file.format }, bytes, table: { columns }, rows, mode: "new" });
		const done = writeTableFile({ bytes, file, rows, columns, mode: "new" });
		expect(plan.added).toBe(done.added);
		return done;
	};
	const twice = async (name, type, values, start) => {
		const first = await again(name, start, type, values);
		expect(first.added).toBe(values.length);
		expect((await again(name, first.bytes, type, values)).added).toBe(0);
	};

	test("dates with a time in Excel, whatever the way they are written", async () => {
		const { bytes } = newTableFile("xlsx", { columns: [{ name: "at", type: "datetime" }, { name: "n", type: "integer" }], rows: [["2020-01-01T08:15:00", 0]] });
		await twice("a.xlsx", "datetime", ["2024-03-01T10:30:00Z", "2024-03-02T10:30:00.123Z", "2024-03-03T10:30:00+02:00", "2024-03-04 10:30:00", "2024-03-05"], bytes);
	});
	test("texts that look like formulas in a CSV", () => twice("a.csv", "string", ["@john", "=A1", "+33 (0)6 12", "-x", "plain"], bytesOf("who,n\r\nzoe,1\r\n")));
	test("one that was typed by hand, without the quote put before it", async () => {
		expect((await again("a.csv", bytesOf("who,n\n@john,1\n"), "string", ["@john"])).added).toBe(0);
	});
	test("decimal commas", () => twice("a.csv", "float", [1.5, 2.25, 3], bytesOf("size;n\r\n0,5;1\r\n")));
	test("two rows of the same second are both written", async () => {
		const { bytes } = newTableFile("xlsx", { columns: [{ name: "at", type: "datetime" }, { name: "n", type: "integer" }], rows: [["2020-01-01T08:15:00", 0]] });
		expect((await again("a.xlsx", bytes, "datetime", ["2024-03-01T10:30:00.100Z", "2024-03-01T10:30:00.200Z"])).added).toBe(2);
	});
});

describe("fields with a dot in their name", () => {
	const items = [{ id: 1, "Approx. cost": 12, "N.o": "a", in: { "x.y": { z: 3 } }, plain: { deep: 4 } }];
	test("their values are found", () => {
		expect(rowsOf(items, autoTable(items, "t"))).toEqual([[1, 12, "a", 3, 4]]);
		expect(getPath(items[0], "in.x.y.z")).toBe(3);
		expect(getPath(items[0], "in.x")).toBeUndefined();
		expect(getPath({}, "constructor")).toBeUndefined();
	});
	test("a list too", () => {
		const orders = [{ id: 1, "my.lines": [] }, { id: 2, "my.lines": [{ sku: "a" }] }];
		const [, lines] = buildTables(orders, autoMapping(orders));
		expect(lines.rows.map((r) => r.at(-1))).toEqual(["a"]);
	});
	test("a JSON file keeps its own way of writing them", () => {
		const add = (text) => {
			const file = readTableFile("a.json", bytesOf(text));
			const { bytes } = writeTableFile({ bytes: bytesOf(text), file, rows: [[2]], columns: file.columns, mode: "append" });
			return JSON.parse(textOf(bytes));
		};
		expect(add('[{"a.b":1}]')).toEqual([{ "a.b": 1 }, { "a.b": 2 }]);
		expect(add('[{"a":{"b":1}}]')).toEqual([{ a: { b: 1 } }, { a: { b: 2 } }]);
	});
});

describe("fields that only come late in the data", () => {
	const items = Array.from({ length: 700 }, (_, i) => ({ id: i, ...(i >= 600 && { phone: i === 600 ? 7 : 7.5, tags: [{ t: i }] }) }));
	test("they get a column, with a type that suits all their values", () => {
		const table = autoTable(items, "t");
		expect(table.columns.map((c) => [c.name, c.type])).toEqual([["id", "integer"], ["phone", "float"], ["tags", "json"]]);
		expect(rowsOf(items, table)[699]).toEqual([699, 7.5, [{ t: 699 }]]);
		expect(fieldPaths(items, "").find((f) => f.path === "phone").type).toBe("float");
		expect(autoMapping(items).tables[1].columns.some((c) => c.name === "t")).toBe(true);
	});
	test("they fill the columns of a file", () => {
		expect(tableFor([{ name: "id", type: "integer" }, { name: "phone", type: "string" }], items).columns[1].source).toEqual({ kind: "field", path: "phone" });
	});
});

describe("numbers too long for JavaScript", () => {
	const ids = ["1234567890123456789", "1234567890123456788"];
	const message = `{"jsonrpc":"2.0","id":1,"result":{"structuredContent":{"rows":[${ids.map((id) => `{"id":${id},"text":"n 1234567890123456789 \\" 1"}`)}]}}}`;
	test("they are kept as texts, exactly", () => {
		const { json } = resultData(replyFromBody(message, "application/json", 1).result);
		expect(json.rows.map((r) => r.id)).toEqual(ids);
		expect(json.rows[0].text).toBe('n 1234567890123456789 " 1');
		expect(resultData({ content: [{ type: "text", text: `[{"id":${ids[0]},"ok":9007199254740991,"f":0.12345678901234567}]` }] }).json)
			.toEqual([{ id: ids[0], ok: 9007199254740991, f: 0.12345678901234567 }]);
		expect(columnValue(ids[0], "bigint")).toEqual({ value: ids[0], ok: true });
	});
	test("a database gets the exact number", async () => {
		const SQL = await initSqlJs();
		const table = { name: "t", columns: [{ name: "id", type: "bigint", key: true }] };
		const { bytes } = writeSqlite(SQL, new Uint8Array(), { table, rows: ids.map((id) => [columnValue(id, "bigint").value]), mode: "insert", create: true });
		const db = new SQL.Database(bytes);
		expect(db.exec("SELECT CAST(id AS TEXT), typeof(id) FROM t ORDER BY id DESC")[0].values).toEqual(ids.map((id) => [id, "integer"]));
		db.close();
		expect(readSqlite(SQL, bytes)).toHaveLength(1);
	});
});

describe("a tool that refuses a page", () => {
	const fields = [{ name: "page", kind: "integer" }];
	const read = async (answers) => {
		const waits = [];
		let calls = 0;
		const call = async () => {
			const answer = answers[calls++];
			if (answer instanceof Error) throw answer;
			return { structuredContent: { rows: answer } };
		};
		const paging = { type: "page", param: "page", start: 1 };
		const done = await fetchAll({ paging, sleep: async (ms) => { waits.push(ms); }, ...toolPages({ call, args: {}, fields, paging, list: { path: ["rows"] } }) });
		return { stopped: done.stopped, code: done.error?.code, count: done.items.length, calls, waits: waits.filter(Boolean) };
	};
	const error = (code, extra) => Object.assign(new Error(code), { code, ...extra });
	const two = [{ id: 1 }, { id: 2 }];

	test("too many requests: it waits as long as asked, and goes on", async () => {
		expect(await read([two, error("status", { status: 429, retryAfter: 3000 }), [{ id: 3 }], []])).toEqual({ stopped: "end", code: undefined, count: 3, calls: 4, waits: [3000] });
	});
	test("a server error is not tried again: the tool may have run", async () => {
		expect(await read([two, error("status", { status: 503 })])).toMatchObject({ stopped: "error", code: "status", count: 2, calls: 2 });
	});
	test("an error after a short page is the end; after a full one it is an error", async () => {
		expect(await read([two, [{ id: 3 }], error("toolError")])).toMatchObject({ stopped: "end", count: 3 });
		expect(await read([two, error("toolError")])).toMatchObject({ stopped: "error", code: "toolError", count: 2 });
	});
});

test("a recipe goes back to what was made online for its data", () => {
	const table = { name: "clients", columns: [{ name: "id", key: true, source: { kind: "field", path: "id" } }] };
	const save = (kind, online) => savedDestination({ kind, online, dbMode: "insert" }, table, ["google", "postgres"]);
	const sheet = { id: "new", name: "Clients", isNew: true, mode: "append" };
	expect(save("google", sheet).id).toBeUndefined();
	expect(save("google", { ...sheet, made: { spreadsheet: "abc", tab: "Sheet1", mode: "replace" } })).toMatchObject({ id: "abc", sheet: "Sheet1", mode: "replace" });
	expect(save("postgres", { name: "db", schema: "public", isNew: true, mode: "insert" })).toMatchObject({ table: "clients", mode: "upsert" });
	expect(save("postgres", { name: "people", schema: "public", mode: "insert" })).toMatchObject({ table: "people", mode: "insert" });
});

test("a quote inside a heading of a CSV", () => {
	const bytes = bytesOf('id,size 5",n\n1,2,3\n');
	const file = readTableFile("a.csv", bytes);
	expect(textOf(writeTableFile({ bytes, file, rows: [[9, 9, 9]], columns: file.columns, mode: "replace" }).bytes)).toBe('id,size 5",n\n9,9,9\n');
	expect(fileColumns({ columns: [{ source: { kind: "none" } }] })[0].skip).toBe(true);
});
