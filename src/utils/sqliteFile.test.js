import initSqlJs from "sql.js";
import { readSqlite, sqliteProblem, writeSqlite } from "./sqliteFile";
import { autoTable, cleanTable, structureData, structureProblem, tableFor, takeSources } from "./structure";
import { buildTables } from "./dbMapping";

let SQL;
beforeAll(async () => { SQL = await initSqlJs(); });

const make = (sql) => {
	const db = new SQL.Database();
	db.exec(sql);
	const bytes = db.export();
	db.close();
	return bytes;
};
const query = (bytes, sql) => {
	const db = new SQL.Database(bytes);
	const [result] = db.exec(sql);
	db.close();
	return result?.values ?? [];
};
const SHOP = `CREATE TABLE city (id INTEGER PRIMARY KEY, name TEXT);
	CREATE TABLE client (id INTEGER PRIMARY KEY, code VARCHAR(10) NOT NULL UNIQUE, full_name TEXT, vip BOOLEAN DEFAULT 0, city_id INT REFERENCES city(id), up TEXT AS (upper(code)));
	CREATE TABLE tag (slug TEXT UNIQUE, n INT);
	INSERT INTO client (code, full_name) VALUES ('a', 'Ann');`;
const fill = (bytes, name, items) => {
	const found = readSqlite(SQL, bytes).find((t) => t.name === name);
	const table = tableFor(found.columns, items, name);
	return { table, rows: buildTables(items, { tables: [table] })[0].rows };
};

describe("SQLite file", () => {
	test("tables, types and keys; computed columns are left out", () => {
		const tables = readSqlite(SQL, make(SHOP));
		expect(tables.map((t) => [t.name, t.count])).toEqual([["city", 0], ["client", 1], ["tag", 0]]);
		expect(tables[1].columns.map((c) => [c.name, c.type, c.key, c.automatic, c.required])).toEqual([
			["id", "integer", true, true, false], ["code", "string", false, false, true], ["full_name", "text", false, false, false],
			["vip", "boolean", false, false, false], ["city_id", "integer", false, false, false],
		]);
		expect(tables[2].columns.map((c) => c.key)).toEqual([true, false]);
	});

	test("rows are added; the number and the default value come from the database", () => {
		const bytes = make(SHOP);
		const { table, rows } = fill(bytes, "client", [{ code: "b", fullName: "Bo'); --" }, { code: "c", fullName: null }]);
		const done = writeSqlite(SQL, bytes, { table, rows, mode: "insert", create: false });
		expect(done).toMatchObject({ added: 2, left: 0, updated: 0 });
		expect(query(done.bytes, "SELECT id, code, full_name, vip, up FROM client")).toEqual([[1, "a", "Ann", 0, "A"], [2, "b", "Bo'); --", 0, "B"], [3, "c", null, 0, "C"]]);
	});

	test("update and skip, by key", () => {
		const bytes = make("CREATE TABLE t (id INT PRIMARY KEY, v TEXT); INSERT INTO t VALUES (1, 'old')");
		const items = [{ id: 1, v: "new" }, { id: 2, v: "b" }];
		const { table, rows } = fill(bytes, "t", items);
		const upsert = writeSqlite(SQL, bytes, { table, rows, mode: "upsert", create: false });
		expect(upsert).toMatchObject({ added: 1, updated: 1, left: 0 });
		expect(query(upsert.bytes, "SELECT * FROM t ORDER BY id")).toEqual([[1, "new"], [2, "b"]]);
		const skip = writeSqlite(SQL, bytes, { table, rows, mode: "skip", create: false });
		expect(skip).toMatchObject({ added: 1, updated: 0, left: 1 });
		expect(query(skip.bytes, "SELECT v FROM t WHERE id = 1")).toEqual([["old"]]);
	});

	test("a refused row: its number, the reason, and nothing written", () => {
		const bytes = make(SHOP);
		const { table, rows } = fill(bytes, "client", [{ code: "b" }, { code: "a" }]);
		expect(() => writeSqlite(SQL, bytes, { table, rows, mode: "insert", create: false })).toThrow(expect.objectContaining({ code: "sql", row: 2, message: expect.stringContaining("UNIQUE") }));
		const linked = fill(bytes, "client", [{ code: "z", city_id: 99 }]);
		expect(() => writeSqlite(SQL, bytes, { ...linked, mode: "insert", create: false })).toThrow(/FOREIGN KEY/);
		expect(query(bytes, "SELECT count(*) FROM client")).toEqual([[1]]);
	});

	test("a new table in a new file, with lists and yes/no values", () => {
		const items = [{ id: 1, ok: true, address: { city: "Fes" }, lines: [{ sku: "x" }] }];
		const table = autoTable(items, "My orders");
		const { rows } = buildTables(items, { tables: [table] })[0];
		const done = writeSqlite(SQL, new Uint8Array(), { table, rows, mode: "insert", create: true });
		expect(query(done.bytes, "SELECT * FROM my_orders")).toEqual([[1, 1, "Fes", '[{"sku":"x"}]']]);
		expect(() => writeSqlite(SQL, done.bytes, { table, rows, mode: "insert", create: true })).toThrow("tableTaken");
		expect(() => writeSqlite(SQL, done.bytes, { table: { ...table, name: "x" }, rows, mode: "insert", create: false })).toThrow("tableGone");
	});

	test("files that must not be changed", () => {
		expect(sqliteProblem(new Uint8Array())).toBeNull();
		expect(sqliteProblem(new Uint8Array(200))).toBe("notSqlite");
		const wal = make(SHOP);
		wal[18] = wal[19] = 2;
		expect(() => readSqlite(SQL, wal)).toThrow("wal");
	});
});

describe("structure", () => {
	const items = [{ id: 5, customer: { name: "A", email: "a@b.co" }, createdAt: "2024-01-01", lines: [{ taxes: [{ v: 1 }] }] }];
	test("made from the data: no made-up number, lists as JSON", () => {
		expect(autoTable(items, "x").columns.map((c) => [c.name, c.type, c.source.path])).toEqual([
			["id", "integer", "id"], ["customer_name", "string", "customer.name"], ["customer_email", "string", "customer.email"], ["createdat", "date", "createdAt"], ["lines", "json", "lines"],
		]);
		expect(autoTable([{ a: 1 }], "x").columns.map((c) => c.name)).toEqual(["a"]);
	});
	test("a list that is empty or missing in some rows is one column", () => {
		const { columns } = autoTable([{ id: 1, tags: [{ a: 1 }] }, { id: 2, tags: null }, { id: 3, tags: [] }], "x");
		expect(columns.map((c) => [c.name, c.type])).toEqual([["id", "integer"], ["tags", "json"]]);
	});
	test("the columns of a file find their values; the others stay empty", () => {
		const table = tableFor([{ name: "Email", type: "string" }, { name: "Created at", type: "date" }, { name: "Weight", type: "float" }], items);
		expect(table.columns.map((c) => c.source)).toEqual([{ kind: "field", path: "customer.email" }, { kind: "field", path: "createdAt" }, { kind: "none" }]);
	});
	test("a type guessed from a file is made wider rather than losing values; a declared one is kept", () => {
		const data = [{ n: 1, big: 1, d: "2024-01-02", t: 5 }, { n: 1.5, big: 3_000_000_000, d: "2024-01-02", t: "N/A" }];
		const columns = [{ name: "n", type: "integer" }, { name: "big", type: "integer" }, { name: "d", type: "date" }, { name: "t", type: "integer" }];
		expect(tableFor(columns, data, "x", { guessed: true }).columns.map((c) => c.type)).toEqual(["float", "integer", "date", "string"]);
		expect(tableFor(columns, data).columns.map((c) => c.type)).toEqual(["integer", "integer", "date", "integer"]);
	});
	test("saved and read again, without its ids; anything odd is refused", () => {
		const table = autoTable(items, "x");
		const data = JSON.parse(JSON.stringify(structureData(table)));
		expect(structureData(cleanTable({ ...data, extra: 1 }))).toEqual(data);
		expect(cleanTable({ ...data, columns: [{ ...data.columns[0], type: "money" }] })).toBeNull();
		expect(cleanTable({ ...data, columns: [{ ...data.columns[0], source: { kind: "field", path: {} } }] })).toBeNull();
		expect(cleanTable(null)).toBeNull();
		const locked = tableFor([{ name: "id", type: "integer" }, { name: "other", type: "string" }], []);
		expect(takeSources(locked, table).columns.map((c) => c.source)).toEqual([{ kind: "field", path: "id" }, { kind: "none" }]);
	});
	test("problems", () => {
		const table = (...names) => ({ columns: names.map((name) => ({ name })) });
		expect([table(), table("a", " "), table("a", "A"), table("a", "b")].map((t) => structureProblem(t)?.code)).toEqual(["empty", "blank", "repeated", undefined]);
	});
});
