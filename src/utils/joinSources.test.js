import {
	MAX_FIELDS, MAX_ROWS, applyJoins, fileRows, joinFields, joinRows, joinSize, matchRows, nameProblems, proposeNames, suggestJoin, takenNames, toRows, typedName,
} from "./joinSources";
import { autoTable } from "./structure";
import { buildTables } from "./dbMapping";
import { readTableFile } from "./tableFile";

const clients = [
	{ id: 1, name: "Ada", address: { city: "Fès" } },
	{ id: 2, name: "Bob", address: { city: "Rabat" } },
	{ id: 3, name: "Cat", address: null },
	{ id: null, name: "Dan" },
];
const invoices = [
	{ id: 1, client: { ref: " 1 " }, total: 10 },
	{ id: 2, client: { ref: "1" }, total: 20 },
	{ id: 3, client: { ref: "2" }, total: 30 },
	{ id: 4, client: { ref: "9" }, total: 40 },
	{ id: 5, client: { ref: "" }, total: 50 },
];
const found = matchRows(clients, invoices, ["id"], ["client", "ref"]);
const columns = [{ path: ["total"], name: "total" }];

describe("matching", () => {
	test("counts what matches and what doesn't", () => {
		expect(found.report).toEqual({ matched: 2, several: 1, unmatched: 1, blank: 1, unused: 2, pairs: 3, examples: ["3"] });
	});

	test("case and spaces don't matter, the zeros of a code do", () => {
		const { report } = matchRows([{ k: "ab-1" }, { k: "007" }], [{ k: " AB-1 " }, { k: 7 }], ["k"], ["k"]);
		expect(report).toMatchObject({ matched: 1, examples: ["007"] });
	});

	test("objects and lists are not keys", () => {
		expect(matchRows([{ k: { a: 1 } }, { k: [1] }], [{ k: { b: 2 } }, { k: [1] }], ["k"], ["k"]).report).toMatchObject({ matched: 0, blank: 2 });
	});

	test("the examples are different and short", () => {
		const { report } = matchRows([{ k: "x".repeat(5000) }, { k: "a" }, { k: "A" }], [], ["k"], ["k"]);
		expect(report.unmatched).toBe(3);
		expect(report.examples).toEqual([`${"x".repeat(60)}…`, "a"]);
	});
});

describe("joining", () => {
	const join = (options) => joinRows(clients, found, { columns, keep: true, several: "first", ...options });

	test("the first match, and empty values without one", () => {
		expect(join().map((r) => r.total)).toEqual([10, 30, null, null]);
		expect(clients[0]).not.toHaveProperty("total");
	});
	test("one row per match", () => {
		expect(join({ several: "rows" }).map((r) => [r.name, r.total])).toEqual([["Ada", 10], ["Ada", 20], ["Bob", 30], ["Cat", null], ["Dan", null]]);
	});
	test("the matches as a list, that the structure reads", () => {
		const rows = join({ several: "list", listName: "invoices" });
		expect(rows[0].invoices).toEqual([{ total: 10 }, { total: 20 }]);
		const table = autoTable(rows, "clients");
		expect(table.columns.filter((c) => c.name.startsWith("inv")).map((c) => [c.name, c.type])).toEqual([["invoices", "json"]]);
		expect(buildTables(rows, { tables: [{ ...table, rowsFrom: "invoices", columns: [{ name: "t", type: "integer", source: { kind: "field", path: "total" } }] }] })[0].rows).toEqual([[10], [20], [30]]);
	});
	test("without the rows that match nothing", () => {
		expect(join({ keep: false }).map((r) => r.name)).toEqual(["Ada", "Bob"]);
	});

	test("too many rows are refused before they are made", () => {
		const many = Array.from({ length: 1000 }, () => ({ k: 1 }));
		const all = matchRows(many, many, ["k"], ["k"]);
		expect(joinSize(all.report, { several: "rows", keep: true })).toEqual({ rows: 1_000_000, over: "rows" });
		expect(joinSize(all.report, { several: "first", keep: true })).toEqual({ rows: 1000, over: null });
		expect(() => joinRows(many, all, { columns: [], several: "rows", keep: true })).toThrow("tooMany");
		expect(joinSize({ matched: 2000, unmatched: 0, blank: 0, pairs: 4_000_000 }, { several: "list", keep: true }).over).toBe("list");
		expect(joinSize({ matched: MAX_ROWS, unmatched: 1, blank: 0, pairs: MAX_ROWS }, { several: "rows", keep: false }).over).toBeNull();
	});

	test("__proto__ is a name like another", () => {
		const left = JSON.parse('[{"id":1,"__proto__":{"admin":true}}]');
		const right = JSON.parse('[{"id":1,"__proto__":{"evil":1},"constructor":"c"}]');
		const fields = joinFields(right);
		expect(fields.map((f) => f.path.join("."))).toEqual(["id", "__proto__.evil", "constructor"]);
		const [row] = joinRows(left, matchRows(left, right, ["id"], ["id"]), { several: "first", keep: true, columns: [{ path: ["__proto__", "evil"], name: "__proto__" }] });
		expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
		expect(Object.getOwnPropertyDescriptor(row, "__proto__").value).toBe(1);
		expect({}.evil).toBeUndefined();
		// a key that only the prototype has
		expect(matchRows([{ a: 1 }], [{ a: 1 }], ["constructor"], ["constructor"]).report.blank).toBe(1);
	});

	test("50 000 rows with 50 000 rows", () => {
		const left = Array.from({ length: 50_000 }, (_, i) => ({ id: i, name: `n${i}`, address: { city: "Fès" } }));
		const right = Array.from({ length: 50_000 }, (_, i) => ({ ref: String(49_999 - i), a: i, b: "b", c: { d: i } }));
		const start = performance.now();
		expect(suggestJoin(left, right)).not.toBeNull();
		const names = proposeNames([["a"], ["b"], ["c", "d"]], { taken: takenNames(left), source: "s" });
		const [last] = applyJoins(left, [{ right, leftKey: ["id"], rightKey: ["ref"], several: "rows", keep: true, columns: [["a"], ["b"], ["c", "d"]].map((path, i) => ({ path, name: names[i] })) }]).rows;
		expect(last).toMatchObject({ id: 0, a: 49_999, c_d: 49_999 });
		expect(performance.now() - start).toBeLessThan(5000);
	});
});

describe("columns", () => {
	test("nested ones, in any row, lists being values", () => {
		expect(joinFields([{ a: null, tags: ["x"] }, { a: { b: 1, c: {} }, late: true }])).toEqual([
			{ path: ["a", "b"], keyable: true }, { path: ["tags"], keyable: false }, { path: ["late"], keyable: true },
		]);
	});
	test("a new name in every row doesn't fill the memory", () => {
		expect(joinFields(Array.from({ length: 1000 }, (_, i) => ({ [`k${i}`]: i })))).toHaveLength(MAX_FIELDS);
	});
	test("rows that are plain values", () => {
		expect(toRows(["a", { b: 1 }, null])).toEqual([{ value: "a" }, { b: 1 }, { value: null }]);
	});

	test("a taken name gets the source in front, whatever its case", () => {
		const taken = takenNames(clients);
		expect(taken.has("address_city")).toBe(true);
		expect(proposeNames([["ID"], ["address", "city"], ["total"], ["a.b"], [""]], { taken, source: "Mes factures.csv" }))
			.toEqual(["Mes_factures_csv_ID", "Mes_factures_csv_address_city", "total", "a_b", "column"]);
		expect(proposeNames([["x"], ["X"], ["x"]], { source: "s" })).toEqual(["x", "s_X", "s_x_2"]);
	});
	test("names typed by the user", () => {
		expect(typedName("a.b ")).toBe("a_b ");
		expect(nameProblems(["ok", " ", "ID", "OK"], new Set(["id"]))).toEqual({ 1: "blank", 2: "taken", 3: "taken" });
	});
});

describe("suggested key", () => {
	test("the values decide", () => {
		expect(suggestJoin([{ code: "A1", n: 5 }, { code: "B2", n: 6 }], [{ x: 1, sku: "b2" }, { x: 2, sku: "a1" }])).toEqual({ leftKey: ["code"], rightKey: ["sku"] });
	});
	test("client_id, not the invoice's own id, which looks the same", () => {
		const bills = [1, 2, 3].map((id) => ({ id, clientId: 4 - id }));
		const people = [1, 2, 3].map((id) => ({ id }));
		expect(suggestJoin(people, bills, { leftName: "List clients", rightName: "invoices" })).toEqual({ leftKey: ["id"], rightKey: ["clientId"] });
		expect(suggestJoin(bills, people, { leftName: "invoices", rightName: "get_clients" })).toEqual({ leftKey: ["clientId"], rightKey: ["id"] });
	});
	test("none when nothing looks alike", () => {
		expect(suggestJoin([{ a: 1 }], [{ b: "z" }])).toBeNull();
		expect(suggestJoin([{ a: 1 }], [])).toBeNull();
	});
});

describe("several joins", () => {
	const bills = { id: 1, name: "invoices", right: invoices, leftKey: ["id"], rightKey: ["client", "ref"], several: "first", keep: true, columns: [{ path: ["id"], name: "invoice_id" }] };
	const payments = { id: 2, name: "payments", right: [{ bill: 3, paid: true }], leftKey: ["invoice_id"], rightKey: ["bill"], several: "first", keep: true, columns: [{ path: ["paid"], name: "paid" }] };

	test("one on the result of the other", () => {
		const { rows, joins, dropped } = applyJoins(clients, [bills, payments]);
		expect(rows.map((r) => r.paid)).toEqual([null, true, null, null]);
		expect(joins.map((j) => j.report.matched)).toEqual([2, 1]);
		expect(dropped).toEqual([]);
	});
	test("one that used the columns of a removed one goes too", () => {
		expect(applyJoins(clients, [payments])).toEqual({ rows: clients, joins: [], dropped: [payments] });
	});
});

test("rows of a file", () => {
	const read = (name, text) => fileRows(readTableFile(name, new TextEncoder().encode(text)));
	expect(read("a.csv", "code;unit.price;name\n007;2,5;\n008;3;x\n;;\n")).toEqual([{ code: "007", "unit.price": 2.5, name: null }, { code: "008", "unit.price": 3, name: "x" }]);
	expect(read("a.json", '{"list":[{"a":{"b":1}}]}')).toEqual([{ a: { b: 1 } }]);
});
