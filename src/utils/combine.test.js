import * as XLSX from "xlsx";
import { lookupTables, matchKey, stackTables, suggestKeys } from "./combine";
import { tableToCsv } from "./table";
import { makeColumns } from "./table";

const table = (names, ...rows) => ({ columns: makeColumns(names), rows });
const names = (t) => t.columns.map((c) => c.name);

const deepFreeze = (o) => {
	if (o && typeof o === "object") {
		Object.values(o).forEach(deepFreeze);
		Object.freeze(o);
	}
	return o;
};

describe("stackTables", () => {
	test("matches the columns by name whatever case, accents, spaces and order", () => {
		const { table: out, report } = stackTables([
			{ label: "a", table: table(["Prénom", "Ville"], ["Amina", "Fès"]) },
			{ label: "b", table: table(["VILLE", " prenom "], ["Lyon", "Lucas"]) },
		]);
		expect(names(out)).toEqual(["Prénom", "Ville"]);
		expect(out.rows).toEqual([["Amina", "Fès"], ["Lucas", "Lyon"]]);
		expect(report.uneven).toEqual([]);
		expect(report.sources[1].respelled).toEqual([{ from: "VILLE", to: "Ville" }, { from: " prenom ", to: "Prénom" }]);
	});

	test("keeps the union of the columns and reports a renamed header", () => {
		const { table: out, report } = stackTables([
			{ label: "jan", table: table(["id", "city"], [1, "Lyon"]) },
			{ label: "feb", table: table(["id", "city"], [2, "Fès"]) },
			{ label: "mar", table: table(["id", "town"], [3, "Agadir"]) },
		]);
		expect(names(out)).toEqual(["id", "city", "town"]);
		expect(out.rows).toEqual([[1, "Lyon", null], [2, "Fès", null], [3, null, "Agadir"]]);
		expect(report.rows).toBe(3);
		expect(report.uneven).toEqual(["city", "town"]);
		expect(report.sources[0]).toMatchObject({ label: "jan", rows: 1, missing: ["town"], only: [] });
		expect(report.sources[2]).toMatchObject({ label: "mar", rows: 1, missing: ["city"], only: ["town"] });
	});

	test("never merges two columns of the same file", () => {
		const first = stackTables([
			{ label: "a", table: table(["Name", "name"], ["x", "y"]) },
			{ label: "b", table: table(["name", "Name"], ["1", "2"]) },
			{ label: "c", table: table(["NAME"], ["z"]) },
		]).table;
		expect(names(first)).toEqual(["Name", "name"]);
		expect(first.rows).toEqual([["x", "y"], ["2", "1"], ["z", null]]);

		const second = stackTables([
			{ label: "a", table: table(["name"], ["x"]) },
			{ label: "b", table: table(["Name", "name"], ["1", "2"]) },
		]).table;
		expect(names(second)).toEqual(["name", "Name"]);
		expect(second.rows).toEqual([["x", null], ["2", "1"]]);
	});

	test("does not merge words that differ by their marks in other scripts", () => {
		const { table: out } = stackTables([
			{ label: "a", table: table(["की"], [1]) },
			{ label: "b", table: table(["कु"], [2]) },
		]);
		expect(out.columns).toHaveLength(2);
	});

	test("adds the source in a first column with a free name", () => {
		const { table: out } = stackTables(
			[{ label: "jan.xlsx", table: table(["Source", "id"], ["web", 1]) }],
			{ addSource: true, sourceColumn: "Source" }
		);
		expect(names(out)).toEqual(["Source_2", "Source", "id"]);
		expect(out.columns.map((c) => c.letter)).toEqual(["A", "B", "C"]);
		expect(out.rows).toEqual([["jan.xlsx", "web", 1]]);
		expect(names(stackTables([], { addSource: true, sourceColumn: " " }).table)).toEqual(["Source"]);
	});

	test("keeps values as they are, with columns named like object internals", () => {
		const source = deepFreeze(table(["__proto__", "constructor"], ["007", false], [0, undefined]));
		const { table: out } = stackTables([{ label: "a", table: source }, { label: "b", table: source }]);
		expect(names(out)).toEqual(["__proto__", "constructor"]);
		expect(out.rows).toEqual([["007", false], [0, null], ["007", false], [0, null]]);
	});
});

describe("lookupTables", () => {
	const orders = deepFreeze(table(["order", "customer"], [1, 1], [2, " 2 "], [3, "9"], [4, null], [5, 1]));
	const customers = deepFreeze(table(["id", "name", "order"], ["1", "Amina", "x"], [2, "Lucas", "y"], [2, "Lucas bis", "z"], [7, "Sara", "w"], [" ", "Nobody", "v"]));
	const options = { leftKey: "customer", rightKey: "id", columns: ["name", "order"] };

	test("adds the columns, one row per left row, with a complete report", () => {
		const { table: out, report } = lookupTables(orders, customers, options);
		expect(names(out)).toEqual(["order", "customer", "name", "order_2"]);
		expect(out.rows).toEqual([
			[1, 1, "Amina", "x"],
			[2, " 2 ", "Lucas", "y"],
			[3, "9", null, null],
			[4, null, null, null],
			[5, 1, "Amina", "x"],
		]);
		expect(report).toEqual({
			matched: 3,
			unmatched: 1,
			blankKeys: 1,
			dropped: 0,
			unmatchedKeys: ["9"],
			duplicateKeys: [{ key: "2", count: 2 }],
			unusedRight: 2,
			renamed: [{ from: "order", to: "order_2" }],
		});
	});

	test("can keep only the matched rows, and says how many are left out", () => {
		const { table: out, report } = lookupTables(orders, customers, { ...options, keep: "matched" });
		expect(out.rows.map((r) => r[0])).toEqual([1, 2, 5]);
		expect(report.dropped).toBe(2);
	});

	test("007 is not 7, and blank keys never match each other", () => {
		const left = table(["k"], ["007"], [""], [null]);
		const { report } = lookupTables(left, table(["k", "v"], [7, "a"], [null, "b"], ["  ", "c"]), { leftKey: "k", rightKey: "k", columns: ["v"] });
		expect(report).toMatchObject({ matched: 0, unmatched: 1, blankKeys: 2, unusedRight: 3 });
	});

	test("the case is ignored only when asked", () => {
		const left = table(["k"], ["AB-1"]);
		const right = table(["k", "v"], ["ab-1", "found"]);
		const o = { leftKey: "k", rightKey: "k", columns: ["v"] };
		expect(lookupTables(left, right, o).report.matched).toBe(0);
		expect(lookupTables(left, right, { ...o, ignoreCase: true }).table.rows).toEqual([["AB-1", "found"]]);
	});

	test("accepts keys and columns named like object internals", () => {
		const left = table(["__proto__"], ["constructor"], ["__proto__"]);
		const right = table(["__proto__", "toString"], ["__proto__", 1]);
		const { table: out } = lookupTables(left, right, { leftKey: "__proto__", rightKey: "__proto__", columns: ["toString"] });
		expect(out.rows).toEqual([["constructor", null], ["__proto__", 1]]);
	});

	test("refuses a column that does not exist", () => {
		expect(() => lookupTables(orders, customers, { ...options, leftKey: "nope" })).toThrow("nope");
	});
});

test("matchKey", () => {
	expect(matchKey(1)).toBe(matchKey(" 1 "));
	expect(matchKey("e\u0301")).toBe(matchKey("\u00e9"));
	expect(matchKey("007")).not.toBe(matchKey(7));
	expect(matchKey(0)).toBe("0");
	expect(matchKey("\u00a0")).toBeNull();
});

describe("suggestKeys", () => {
	test("finds the shared column by its values", () => {
		const left = table(["order", "ref", "city"], [101, "C1", "Lyon"], [102, "C2", "Lyon"], [103, "C2", "Fès"]);
		const right = table(["name", "code"], ["Amina", "c1"], ["Lucas", "c2"], ["Sara", "c3"]);
		expect(suggestKeys(left, right)).toEqual({ leftKey: "ref", rightKey: "code" });
	});

	test("the name decides between columns of small numbers", () => {
		const left = table(["quantity", "customer_id"], [1, 1], [2, 2], [3, 3]);
		const right = table(["rank", "Customer ID"], [1, 1], [2, 2], [3, 3]);
		expect(suggestKeys(left, right)).toEqual({ leftKey: "customer_id", rightKey: "Customer ID" });
	});

	test("nothing in common: no suggestion", () => {
		expect(suggestKeys(table(["a"], ["x"]), table(["b"], ["y"]))).toBeNull();
		expect(suggestKeys(table([]), table([]))).toBeNull();
	});
});

describe("tableToCsv", () => {
	const read = (csv) => XLSX.utils.sheet_to_json(XLSX.read(csv, { type: "string", raw: true }).Sheets.Sheet1, { header: 1 });

	test("keeps the order and the names of the columns, and long numbers", () => {
		const csv = tableToCsv(table(["name", "2024", "a.b", "__proto__"], ["x", 1234567890123, true, "007"]));
		expect(csv).toBe("name,2024,a.b,__proto__\r\nx,1234567890123,TRUE,007\r\n");
	});

	test("quotes what has to be", () => {
		const rows = [['say "hi"', "a,b"], ["line\nbreak", " x "]];
		expect(read(tableToCsv(table(["a", "b"], ...rows)))).toEqual([["a", "b"], ...rows]);
	});

	test("keeps the empty rows of a single column", () => {
		expect(tableToCsv(table(["a"], [null], [1]))).toBe('a\r\n""\r\n1\r\n');
	});
});

test("stays fast with 100,000 rows", () => {
	const big = (prefix) => ({
		columns: makeColumns(["id", "a", "b", "c", prefix]),
		rows: Array.from({ length: 100000 }, (_, i) => [i, `v${i}`, i % 7, null, prefix]),
	});
	const left = big("left");
	const right = big("right");
	const start = Date.now();
	expect(stackTables([{ label: "l", table: left }, { label: "r", table: right }], { addSource: true }).table.rows).toHaveLength(200000);
	expect(suggestKeys(left, right)).toEqual({ leftKey: "id", rightKey: "id" });
	expect(lookupTables(left, right, { leftKey: "id", rightKey: "id", columns: ["right"] }).report.matched).toBe(100000);
	tableToCsv(left);
	expect(Date.now() - start).toBeLessThan(5000);
});
