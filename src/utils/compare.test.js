import { changedTable, changesTable, compareTables, pairColumns, rowsTable, sameValue, suggestKey, uncertainTable } from "./compare";
import { makeColumns } from "./table";

const table = (names, ...rows) => ({ columns: makeColumns(names), rows });
const freeze = (t) => {
	t.rows.forEach(Object.freeze);
	Object.freeze(t.rows);
	t.columns.forEach(Object.freeze);
	Object.freeze(t.columns);
	return Object.freeze(t);
};

describe("sameValue", () => {
	test.each([
		[1, "1"],
		[null, ""],
		[undefined, null],
		["  ", null],
		[0.1 + 0.2, 0.3],
		[String(0.1 + 0.2), 0.1 + 0.2],
		[" Paris ", "Paris"],
		["Paris\u00a0", "Paris"],
		["\u00e9", "e\u0301"],
		[true, "TRUE"],
		[-0, 0],
	])("%p equals %p", (a, b) => {
		expect(sameValue(a, b)).toBe(true);
		expect(sameValue(b, a)).toBe(true);
	});

	test.each([
		["007", 7],
		["007", "7"],
		["1.0", 1],
		[0, null],
		[false, null],
		[1, true],
		["Paris", "paris"],
		["Fes", "Fès"],
		["New York", "NewYork"],
		["12345678901234567890", "12345678901234567891"],
		[9007199254740991, 9007199254740990],
		["0.12345678901234561", "0.12345678901234562"],
	])("%p differs from %p", (a, b) => {
		expect(sameValue(a, b)).toBe(false);
		expect(sameValue(b, a)).toBe(false);
	});

	test("options", () => {
		expect(sameValue("Paris", "PARIS", { ignoreCase: true })).toBe(true);
		expect(sameValue(" a", "a", { ignoreSpaces: false })).toBe(false);
	});
});

describe("pairColumns", () => {
	test("ignores case, accents, spaces and order", () => {
		const r = pairColumns(table(["Prénom", " ID ", "old"]), table(["id", "new", "PRENOM"]));
		expect(r).toEqual({ shared: [{ before: 1, after: 0 }, { before: 0, after: 2 }], added: [1], removed: [2] });
	});

	test("never collapses two columns, the exact name wins", () => {
		const r = pairColumns(table(["Email", "email"]), table(["email", "EMAIL"]));
		expect(r.shared).toEqual([{ before: 1, after: 0 }, { before: 0, after: 1 }]);
		expect(pairColumns(table(["email"]), table(["Email", "EMAIL"])).added).toEqual([1]);
	});

	test("names of Object.prototype", () => {
		expect(pairColumns(table(["id"]), table(["__proto__", "constructor", "id"])).added).toEqual([0, 1]);
		expect(pairColumns(table(["constructor", "__proto__"]), table(["__proto__", "constructor"])).shared).toHaveLength(2);
	});
});

describe("compareTables", () => {
	const before = freeze(table(["id", "name", "city"], [1, "Ann", "Fes"], [2, "Bob", null], [3, "Cid", "Rabat"]));

	test("added, removed, changed, whatever the order", () => {
		const after = freeze(table(["City", "id", "Name"], ["Oran", "4", "Dan"], ["", "2", "Bob"], ["Lyon", "1", "Ann"]));
		expect(compareTables(before, after, { keys: ["id"] })).toEqual({
			added: [0],
			removed: [2],
			changed: [{ before: 0, after: 2, cells: [0] }],
			unchanged: 1,
			columnsAdded: [],
			columnsRemoved: [],
			duplicates: { before: [], after: [] },
			blankKeys: { before: [], after: [] },
		});
	});

	test("columns limits what is compared, new and old columns are reported", () => {
		const after = table(["id", "name", "phone"], [1, "Anna", 5], [2, "Bob", 6], [3, "Cid", 7]);
		const r = compareTables(before, after, { keys: ["id"] });
		expect(r.changed).toEqual([{ before: 0, after: 0, cells: [1] }]);
		expect([r.columnsAdded, r.columnsRemoved]).toEqual([["phone"], ["city"]]);
		expect(compareTables(before, after, { keys: ["id"], columns: [] }).unchanged).toBe(3);
	});

	test("007 is not 7", () => {
		const r = compareTables(table(["id"], ["007"]), table(["id"], [7]), { keys: ["id"] });
		expect([r.added, r.removed]).toEqual([[0], [0]]);
	});

	test("composite keys do not collide", () => {
		const r = compareTables(table(["x", "y"], ["a|b", "c"]), table(["x", "y"], ["a", "b|c"]), { keys: ["x", "y"] });
		expect([r.added, r.removed, r.unchanged]).toEqual([[0], [0], 0]);
		const quotes = compareTables(table(["x", "y"], ['a","b', "c"]), table(["x", "y"], ["a", 'b","c']), { keys: ["x", "y"] });
		expect(quotes.unchanged).toBe(0);
	});

	test("ignoreCase applies to the keys and the values", () => {
		const a = table(["mail", "v"], ["A@x.fr", "Pro"]);
		const b = table(["mail", "v"], ["a@x.fr", "PRO"]);
		expect(compareTables(a, b, { keys: ["mail"] }).added).toEqual([0]);
		expect(compareTables(a, b, { keys: ["mail"], ignoreCase: true }).unchanged).toBe(1);
	});

	test("duplicates: same content first, then in order, the rest is added or removed", () => {
		const a = table(["id", "v"], [1, "a"], [1, "b"], [1, "c"]);
		const b = table(["id", "v"], [1, "c"], [1, "x"], [1, "a"], [1, "y"], [1, "z"]);
		const r = compareTables(a, b, { keys: ["id"] });
		expect(r.unchanged).toBe(2);
		expect(r.changed).toEqual([{ before: 1, after: 1, cells: [1] }]);
		expect(r.added).toEqual([3, 4]);
		expect(r.removed).toEqual([]);
		expect(r.duplicates).toEqual({ before: [0, 1, 2], after: [0, 1, 2, 3, 4] });
	});

	test("blank keys: paired only with the same content", () => {
		const a = table(["id", "v"], [null, "a"], [" ", "b"]);
		const b = table(["id", "v"], ["", "b"], [null, "c"]);
		const r = compareTables(a, b, { keys: ["id"] });
		expect(r).toMatchObject({ added: [1], removed: [0], changed: [], unchanged: 1, blankKeys: { before: [0, 1], after: [0, 1] } });
		// nothing compared proves nothing: the ignored column decides
		expect(compareTables(a, b, { keys: ["id"], columns: [] })).toMatchObject({ added: [1], removed: [0], unchanged: 1 });
	});

	test("a key with one empty part still identifies a row", () => {
		const a = table(["x", "y", "v"], ["a", null, 1]);
		const b = table(["x", "y", "v"], ["a", "", 2]);
		const r = compareTables(a, b, { keys: ["x", "y"] });
		expect(r.changed).toHaveLength(1);
		expect(r.blankKeys.after).toEqual([]);
	});

	test("identical tables never differ, even with duplicate and blank keys", () => {
		const t = freeze(table(["id", "v"], [1, "a"], [1, "a"], [1, "b"], [null, "c"], [null, null], ["__proto__", 1]));
		expect(compareTables(t, t, { keys: ["id"] })).toMatchObject({ added: [], removed: [], changed: [], unchanged: 6 });
	});

	test("every row is counted once", () => {
		const pick = (n, seed) => Array.from({ length: n }, (_, i) => [(i * seed) % 17 || null, (i * 7) % 5]);
		const a = table(["id", "v"], ...pick(90, 5));
		const b = table(["id", "v"], ...pick(70, 3));
		const r = compareTables(a, b, { keys: ["id"] });
		expect(r.added.length + r.changed.length + r.unchanged).toBe(70);
		expect(r.removed.length + r.changed.length + r.unchanged).toBe(90);
	});

	test("errors", () => {
		const code = (options) => {
			try {
				compareTables(before, table(["id", "phone"]), options);
			} catch (e) {
				return e.code;
			}
		};
		expect(code({ keys: [] })).toBe("noKey");
		expect(code({ keys: ["phone"] })).toBe("keyNotShared");
	});

	test("100,000 rows, and one key repeated everywhere", () => {
		const rows = Array.from({ length: 100000 }, (_, i) => [i, "same", `n${i}`, i / 3]);
		const a = { columns: makeColumns(["id", "group", "name", "n"]), rows };
		const b = { ...a, rows: rows.map((r, i) => (i % 10 ? r : [r[0], r[1], "new", r[3]])).reverse() };
		const start = Date.now();
		expect(suggestKey(a, b)).toEqual(["id"]);
		expect(compareTables(a, b, { keys: ["id"] }).changed).toHaveLength(10000);
		expect(compareTables(a, b, { keys: ["group"] }).unchanged).toBe(90000);
		expect(Date.now() - start).toBeLessThan(8000);
	});
});

describe("suggestKey", () => {
	test("prefers the columns named like an identifier", () => {
		const names = ["name", "email", "Customer ID"];
		expect(suggestKey(table(names, ["a", "a@x", 1], ["b", "b@x", 2]), table(names, ["a", "a@x", 1], ["c", "c@x", 3]))).toEqual(["Customer ID"]);
	});

	test("skips a repeated or empty identifier, uses the names of after", () => {
		const a = table(["ID", "E-mail"], [1, "a"], [1, "b"], [2, "c"]);
		const b = table(["id", "e-mail"], [1, "a"], [null, "b"], [3, "c"]);
		expect(suggestKey(a, b)).toEqual(["e-mail"]);
	});

	test("a few repeated values do not disqualify an id", () => {
		const rows = Array.from({ length: 40 }, (_, i) => [i % 39, `v${i % 5}`]);
		expect(suggestKey(table(["id", "v"], ...rows), table(["id", "v"], ...rows))).toEqual(["id"]);
	});

	test("a unique column with nothing in common is not a key", () => {
		const a = table(["export id", "name"], [1, "a"], [2, "b"]);
		const b = table(["export id", "name"], [3, "a"], [4, "b"]);
		expect(suggestKey(a, b)).toEqual(["name"]);
	});

	test("two columns, or nothing", () => {
		const t = table(["qty", "line", "order_id"], [1, 1, "A"], [1, 2, "A"], [1, 1, "B"], [1, 2, "B"]);
		expect(suggestKey(t, t)).toEqual(["line", "order_id"]);
		const none = table(["a", "b"], [1, 1], [1, 1]);
		expect(suggestKey(none, none)).toEqual([]);
		expect(suggestKey(table(["a"]), table(["b"]))).toEqual([]);
		expect(suggestKey(table(["id"]), table(["id"], [1]))).toEqual(["id"]);
	});
});

describe("tables", () => {
	const before = freeze(table(["old", "ID", "price"], ["x", 1, 10], ["y", 2, 20], ["z", 3, 30]));
	const after = freeze(table(["id", "price", "new"], [4, 40, "n4"], [2, 25, "n2"], [1, 10, "n1"]));
	const result = compareTables(before, after, { keys: ["id"] });
	const labels = { changed: "Changed", before: (n) => `${n} (before)`, after: (n) => `${n} (after)` };

	test("changesTable", () => {
		expect(changesTable(result, before, after, { statusColumn: true })).toEqual({
			columns: makeColumns(["status", "id", "price", "new"]),
			rows: [["added", 4, 40, "n4"], ["changed", 2, 25, "n2"], ["removed", 3, 30, null]],
		});
		expect(changesTable(result, before, after, { include: ["changed"] }).rows).toEqual([[2, 25, "n2"]]);
		const named = table(["status"], [1]);
		const r = compareTables(named, named, { keys: ["status"] });
		expect(changesTable(r, named, named, { statusColumn: true }).columns[0].name).toBe("status_2");
	});

	test("rowsTable keeps the columns only before has", () => {
		expect(rowsTable(before, result.removed)).toEqual({ columns: makeColumns(["old", "ID", "price"]), rows: [["z", 3, 30]] });
	});

	test("changedTable", () => {
		expect(changedTable(result, before, after, { keys: ["id"], labels })).toEqual({
			columns: makeColumns(["Changed", "id", "price (before)", "price (after)"]),
			rows: [["price", 2, 20, 25]],
		});
	});

	test("uncertainTable", () => {
		const a = table(["id", "old"], [1, "a"], [1, "b"]);
		const b = table(["id", "file"], [null, "c"]);
		const r = compareTables(a, b, { keys: ["id"] });
		const names = { file: "file", reason: "reason", before: "B", after: "A", duplicate: "dup", blank: "blank" };
		expect(uncertainTable(r, a, b, names)).toEqual({
			columns: makeColumns(["file", "reason", "id", "file_2", "old"]),
			rows: [["B", "dup", 1, null, "a"], ["B", "dup", 1, null, "b"], ["A", "blank", null, "c", null]],
		});
	});
});
