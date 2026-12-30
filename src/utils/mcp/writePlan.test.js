import initSqlJs from "sql.js";
import * as XLSX from "xlsx";
import { buildTables } from "../dbMapping";
import { readSqlite, writeSqlite } from "../sqliteFile";
import { runSteps } from "../steps";
import { autoTable, tableFor } from "../structure";
import { cellRules, newTableFile, readTableFile, writeTableFile } from "../tableFile";
import { changesNothing, fileColumns, heavyShare, planFile, planSqlite, planWriting } from "./writePlan";

const text = (s) => new TextEncoder().encode(s);
const book = (rows) => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), "Data");
	return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
};
const counts = ({ before, added, changed, unchanged, repeated, left, removed }) => ({ before, added, changed, unchanged, repeated, left, removed });
const NONE = { before: 0, added: 0, changed: 0, unchanged: 0, repeated: 0, left: 0, removed: 0 };

describe("files: the plan is what the writing does", () => {
	const items = [
		{ id: 1, name: "Ann", since: "2024-03-01T00:00:00Z", total: 12.5 }, // there, the same
		{ id: "2", name: "Bo", since: "2024-03-02", total: 7 }, // there, another total
		{ id: 4, name: "=Di", since: "2024-03-04", total: null }, // new
		{ id: 4, name: "Di again", since: null, total: 1 }, // twice in the data
		{ id: null, name: "No key", since: null, total: null },
	];
	const files = {
		"a.xlsx": book([["id", "name", "since", "total"], [1, "Ann", new Date(2024, 2, 1), 12.5], [2, "Bo", new Date(2024, 2, 2), 6], [3, "Cy", null, 1]]),
		"a.csv": text("id;name;since;total\n1;Ann;2024-03-01;12,5\n2;Bo;2024-03-02;6\n3;Cy;;1\n"),
		"a.json": text(JSON.stringify([{ id: 1, name: "Ann", since: "2024-03-01", total: 12.5 }, { id: 2, name: "Bo", since: "2024-03-02", total: 6 }, { id: 3, name: "Cy", since: null, total: 1 }])),
		"a.jsonl": text('{"id":1,"name":"Ann","since":"2024-03-01","total":12.5}\n{"id":2,"name":"Bo","since":"2024-03-02","total":6}\n{"id":3,"name":"Cy","since":null,"total":1}\n'),
	};
	const prepare = (name, { data = items, key = "id", without = [] } = {}) => {
		const bytes = files[name];
		const file = readTableFile(name, bytes);
		const table = tableFor(file.columns, data, "x", { guessed: true });
		table.columns = table.columns.map((c) => ({ ...c, key: c.name === key, ...(without.includes(c.name) && { source: { kind: "none" } }) }));
		const { rows } = buildTables(data, { tables: [table] })[0];
		return { name, bytes, file, rows, columns: fileColumns(table) };
	};
	const both = ({ name, ...options }, mode) => {
		const done = writeTableFile({ ...options, mode });
		return { plan: planFile({ ...options, mode }), done, after: readTableFile(name, done.bytes), ...options };
	};
	// as the file is read again: the same texts
	const texts = (file, columns, rows) => rows.map((row) => columns.map((c, i) => cellRules(file).compared(row[i], c)));

	describe.each(Object.keys(files))("%s", (name) => {
		test("adding", () => {
			const { plan, done, after, columns } = both(prepare(name), "append");
			expect(counts(plan)).toEqual({ ...NONE, before: 3, added: 5 });
			expect(plan.added).toBe(done.added);
			expect(texts(after, columns, plan.samples.added)).toEqual(texts(after, columns, after.rows.slice(3)));
		});

		test("only the new ones: twice in the data, a text key for a number, an empty key", () => {
			const { plan, done, after, columns } = both(prepare(name), "new");
			expect(counts(plan)).toEqual({ ...NONE, before: 3, added: 2, left: 3 });
			expect(plan).toMatchObject({ added: done.added, left: done.left });
			expect(texts(after, columns, plan.samples.added)).toEqual(texts(after, columns, after.rows.slice(3)));
		});

		test("replacing, by key", () => {
			const { plan, done, after, columns, file } = both(prepare(name), "replace");
			expect(counts(plan)).toEqual({ ...NONE, before: 3, added: 3, changed: 1, unchanged: 1, removed: 1 });
			expect(plan.added + plan.changed + plan.unchanged).toBe(done.added);
			expect(plan.removed + plan.changed + plan.unchanged).toBe(done.removed);
			expect(after.rows).toHaveLength(5);
			expect(plan.samples.changed.map((c) => c.cells)).toEqual([[3]]);
			expect(plan.samples.changed[0].before).toEqual(file.rows[1]);
			expect(texts(after, columns, [plan.samples.changed[0].after])).toEqual(texts(after, columns, [after.rows[1]]));
			expect(plan.samples.removed).toEqual([file.rows[2]]);
			expect(plan.emptied).toEqual([]);
		});

		test("replacing without a key pairs the rows that are the same", () => {
			const { plan, done } = both(prepare(name, { key: null }), "replace");
			expect(counts(plan)).toEqual({ ...NONE, before: 3, added: 4, unchanged: 1, removed: 2 });
			expect(plan.removed + plan.unchanged).toBe(done.removed);
		});

		test("replacing empties the columns that get no value", () => {
			const { plan, after } = both(prepare(name, { without: ["total"] }), "replace");
			expect(plan.emptied).toEqual(["total"]);
			expect(plan).toMatchObject({ changed: 2, unchanged: 0 });
			const at = after.columns.findIndex((c) => c.name === "total");
			expect(after.rows.every((row) => at === -1 || row[at] === null)).toBe(true);
		});

		test("the same rows change nothing; in another order, it is said", () => {
			const same = [{ id: 1, name: "Ann", since: "2024-03-01", total: 12.5 }, { id: 2, name: "Bo", since: "2024-03-02", total: 6 }, { id: 3, name: "Cy", since: null, total: 1 }];
			const { plan, file, after, columns } = both(prepare(name, { data: same }), "replace");
			expect(counts(plan)).toEqual({ ...NONE, before: 3, unchanged: 3 });
			expect(changesNothing(plan)).toBe(true);
			expect(texts(after, columns, after.rows)).toEqual(texts(file, columns, file.rows));
			expect(changesNothing(both(prepare(name, { data: same }), "new").plan)).toBe(true);
			const turned = both(prepare(name, { data: [...same].reverse() }), "replace").plan;
			expect(turned).toMatchObject({ unchanged: 3, reordered: true });
			expect(changesNothing(turned)).toBe(false);
		});
	});

	test("the same key twice on both sides: each row has its own pair", () => {
		const bytes = text("id,v\n1,a\n1,b\n2,c\n");
		const file = readTableFile("a.csv", bytes);
		const columns = file.columns.map((c) => ({ ...c, key: c.name === "id" }));
		const plan = planFile({ file, columns, mode: "replace", rows: [[1, "a"], [1, "z"], [1, "new"]] });
		expect(counts(plan)).toEqual({ ...NONE, before: 3, added: 1, changed: 1, unchanged: 1, removed: 1 });
	});

	test("a new file, an empty one, and columns that are no longer those of the file", () => {
		const { rows, columns } = prepare("a.csv");
		expect(planFile({ file: null, format: "csv", rows, columns, mode: "append" })).toMatchObject({ before: 0, added: 5 });
		expect(readTableFile("n.csv", newTableFile("csv", { columns, rows }).bytes).rows).toHaveLength(5);
		expect(planFile({ file: readTableFile("a.json", text("[]")), rows, columns, mode: "append" })).toMatchObject({ before: 0, added: 5 });
		expect(() => planFile({ file: readTableFile("a.csv", text("id;other\n")), rows, columns, mode: "append" })).toThrow("changed");
	});
});

describe("SQLite: the plan is what the writing does", () => {
	let SQL;
	beforeAll(async () => { SQL = await initSqlJs(); });
	const make = (sql) => { const db = new SQL.Database(); db.exec(sql); const bytes = db.export(); db.close(); return bytes; };
	const read = (bytes, sql) => { const db = new SQL.Database(bytes); const [r] = db.exec(sql); db.close(); return r?.values ?? []; };
	const both = (bytes, name, items, mode, without = []) => {
		const found = readSqlite(SQL, bytes).find((t) => t.name === name);
		const table = tableFor(found.columns, items, name);
		table.columns = table.columns.map((c) => (without.includes(c.name) ? { ...c, source: { kind: "none" } } : c));
		const options = { table, rows: buildTables(items, { tables: [table] })[0].rows, mode, create: false };
		const plan = planSqlite(SQL, bytes, options);
		const done = writeSqlite(SQL, bytes, options);
		// true for every mode
		expect(plan.added).toBe(done.added);
		expect(plan.changed + plan.unchanged + plan.repeated).toBe(done.updated);
		expect(plan.left).toBe(done.left);
		return { plan, done };
	};
	const T = `CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT COLLATE NOCASE, day DATE, note TEXT DEFAULT 'none');
		INSERT INTO t VALUES (1, 'Ann', '2024-03-01', 'keep'), (2, 'bo', '2024-03-02', 'keep'), (3, 'Cy', NULL, NULL), (9, 'Zed', NULL, NULL)`;
	const items = [
		{ id: "1", name: "Ann", day: "2024-03-01" }, // the same, its key as a text
		{ id: 2, name: "Bo", day: "2024-03-02" }, // only the case
		{ id: 3, name: "Cy", day: "2024-03-03" }, { id: 3, name: "Cyd", day: "2024-03-03" }, // twice
		{ id: 5, name: "Eve", day: null }, { id: 5, name: "Eva", day: null }, // new, twice
	];

	test("add or update: changed, unchanged and repeated are told apart; a column without a source is kept", () => {
		const { plan, done } = both(make(T), "t", items, "upsert", ["note"]);
		expect(counts(plan)).toEqual({ ...NONE, before: 4, added: 1, changed: 2, unchanged: 1, repeated: 2 });
		expect(plan.samples.changed).toEqual([
			{ before: [2, "bo", "2024-03-02", "keep"], after: [2, "Bo", "2024-03-02", "keep"], cells: [1] },
			{ before: [3, "Cy", null, null], after: [3, "Cyd", "2024-03-03", null], cells: [1, 2] },
		]);
		// the default value comes from the database
		expect(plan.samples.added).toEqual([[5, "Eva", null, "none"]]);
		expect(read(done.bytes, "SELECT * FROM t WHERE id IN (2, 3, 5)")).toEqual([...plan.samples.changed.map((c) => c.after), ...plan.samples.added]);
		expect(plan.columns.filter((c) => c.key).map((c) => c.name)).toEqual(["id"]);
	});

	test("only the new ones, and all of them", () => {
		expect(counts(both(make(T), "t", items, "skip", ["note"]).plan)).toEqual({ ...NONE, before: 4, added: 1, left: 5 });
		const { plan } = both(make(T), "t", [{ id: 6, name: "F" }, { name: "numbered" }], "insert");
		expect(counts(plan)).toEqual({ ...NONE, before: 4, added: 2 });
		expect(plan.samples.added.map((r) => r[0])).toEqual([6, 10]);
	});

	test("nothing changes", () => {
		const { plan, done } = both(make(T), "t", items.slice(0, 1), "upsert", ["note"]);
		expect(changesNothing(plan)).toBe(true);
		expect(plan.unchanged).toBe(1);
		expect(read(done.bytes, "SELECT * FROM t")).toEqual(read(make(T), "SELECT * FROM t"));
	});

	test("empty keys, keys of several columns, tables without row numbers, a column called rowid", () => {
		const loose = make("CREATE TABLE t (code TEXT UNIQUE, v INT); INSERT INTO t VALUES (NULL, 1), ('a', 1)");
		expect(counts(both(loose, "t", [{ code: null, v: 1 }, { code: null, v: 2 }, { code: "a", v: 1 }], "upsert").plan)).toEqual({ ...NONE, before: 2, added: 2, unchanged: 1 });
		const pair = make("CREATE TABLE t (a TEXT, b INT, v REAL, PRIMARY KEY (a, b)) WITHOUT ROWID; INSERT INTO t VALUES ('x', 1, 1.0), ('x', 2, 2.5)");
		const { plan } = both(pair, "t", [{ a: "x", b: 1, v: 1 }, { a: "x", b: 2, v: 3 }, { a: "y", b: 1, v: 0 }], "upsert");
		expect(counts(plan)).toEqual({ ...NONE, before: 2, added: 1, changed: 1, unchanged: 1 });
		const named = make("CREATE TABLE t (rowid TEXT PRIMARY KEY, v INT); INSERT INTO t VALUES ('k', 1), ('l', 1)");
		expect(both(named, "t", [{ rowid: "l", v: 2 }], "upsert").plan.samples.changed).toEqual([{ before: ["l", 1], after: ["l", 2], cells: [1] }]);
	});

	test("the triggers of the database are seen too, and long numbers keep their digits", () => {
		const bytes = make(`CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT, stamp TEXT);
			INSERT INTO t VALUES (9007199254740995, 'old', 'before');
			CREATE TRIGGER s AFTER UPDATE OF v ON t BEGIN UPDATE t SET stamp = 'after' WHERE id = new.id; END`);
		const { plan } = both(bytes, "t", [{ id: "9007199254740995", v: "new" }], "upsert", ["stamp"]);
		// the number of the data loses its last digit when it is read as a number: another row
		expect(plan.changed + plan.added).toBe(1);
		const small = make("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT, big INT, stamp TEXT); INSERT INTO t VALUES (1, 'old', 9007199254740995, 'b'); CREATE TRIGGER s AFTER UPDATE OF v ON t BEGIN UPDATE t SET stamp = 'after' WHERE id = new.id; END");
		expect(both(small, "t", [{ id: 1, v: "new" }], "upsert", ["big", "stamp"]).plan.samples.changed)
			.toEqual([{ before: [1, "old", "9007199254740995", "b"], after: [1, "new", "9007199254740995", "after"], cells: [1, 3] }]);
	});

	test("a refusal is known before writing, with its row; the file is left as it is", () => {
		const bytes = make(T);
		const copy = bytes.slice();
		const table = tableFor(readSqlite(SQL, bytes)[0].columns, items, "t");
		const { rows } = buildTables(items, { tables: [table] })[0];
		expect(() => planSqlite(SQL, bytes, { table, rows, mode: "insert", create: false })).toThrow(expect.objectContaining({ code: "sql", row: 1 }));
		expect(() => planSqlite(SQL, bytes, { table: { ...table, name: "gone" }, rows, mode: "insert", create: false })).toThrow("tableGone");
		expect(() => planSqlite(SQL, bytes, { table, rows, mode: "insert", create: true })).toThrow("tableTaken");
		expect(bytes).toEqual(copy);
	});

	test("a new table", () => {
		const data = [{ id: 1, ok: true }, { id: 2, ok: false }];
		const table = autoTable(data, "fresh");
		const options = { table, rows: buildTables(data, { tables: [table] })[0].rows, mode: "insert", create: true };
		const plan = planSqlite(SQL, new Uint8Array(), options);
		expect(counts(plan)).toEqual({ ...NONE, added: writeSqlite(SQL, new Uint8Array(), options).added });
		expect(plan.samples.added).toEqual([[1, 1], [2, 0]]);
	});

	test("by pieces: the same result, the page answers in between, and it can be stopped", async () => {
		const data = Array.from({ length: 20000 }, (_, i) => ({ id: i, name: `n${i}`, day: null }));
		const bytes = make("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, day DATE)");
		const table = tableFor(readSqlite(SQL, bytes)[0].columns, data, "t");
		const input = { kind: "sqlite", target: {}, bytes, table, rows: buildTables(data, { tables: [table] })[0].rows, mode: "upsert", create: false, loadSqlite: async () => SQL };
		let ticks = 0;
		const timer = setInterval(() => ticks++, 0);
		expect(await planWriting(input)).toMatchObject({ added: 20000, changed: 0 });
		clearInterval(timer);
		expect(ticks).toBeGreaterThan(2);
		const controller = new AbortController();
		const stopped = planWriting(input, controller.signal);
		controller.abort();
		await expect(stopped).rejects.toMatchObject({ code: "aborted" });
	});
});

test("stopping frees what is held", async () => {
	let freed = false;
	const steps = (function* () { try { for (;;) yield; } finally { freed = true; } })();
	const controller = new AbortController();
	const work = runSteps(steps, controller.signal);
	controller.abort();
	await expect(work).rejects.toMatchObject({ code: "aborted" });
	expect(freed).toBe(true);
});

test("a large share of the rows is told", () => {
	expect(heavyShare({ before: 10, changed: 3, removed: 3 })).toBe(60);
	expect(heavyShare({ before: 10, changed: 1, removed: 3 })).toBe(0);
	expect(heavyShare({ before: 1, changed: 1, removed: 0 })).toBe(0);
	expect(heavyShare({ before: 0, changed: 0, removed: 0 })).toBe(0);
});
