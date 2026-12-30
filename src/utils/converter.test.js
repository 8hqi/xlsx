import * as XLSX from "xlsx";
import {
	buildJson,
	columnNames,
	concatNodes,
	concatValues,
	splitConcat,
	updateConcat,
	fieldsBySource,
	groupNodes,
	initialShape,
	isSpreadsheetFile,
	moveNode,
	moveOut,
	readWorkbook,
	renameNode,
	sheetView,
	convertValue,
	typeIssues,
	setFieldType,
	mappingData,
	applyMapping,
	guessHeaderRow,
	matchHeaderRow,
	mappingColumns,
	setIncluded,
	ungroupNode,
	convertRows,
	hasList,
	identityInfo,
	isValidShape,
	mergeReport,
	setIdentify,
	setList,
} from "./converter";

const columns = [{ name: "name" }, { name: "city" }, { name: "zip" }];
const rows = [
	["Amina", "Rabat", 10000],
	["Louis", null, 69001],
];

describe("reading", () => {
	test("blank and duplicate headers get unique names", () => {
		expect(columnNames(["id", "", "id", null, "id"], ["A", "B", "C", "D", "E"])).toEqual([
			"id",
			"Column B",
			"id_2",
			"Column D",
			"id_3",
		]);
	});

	test("keeps every column, even when the first rows are empty there", () => {
		const ws = XLSX.utils.aoa_to_sheet([
			["name", "note", "date"],
			["Amina", null, new Date(2024, 2, 1)],
			[null, null, null],
			["Louis", "vip", null],
		]);
		const wb = XLSX.utils.book_new();
		XLSX.utils.book_append_sheet(wb, ws, "People");
		XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), "Empty");
		const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });

		const [rawPeople, rawEmpty] = readWorkbook(buffer);
		const people = sheetView(rawPeople);
		const empty = sheetView(rawEmpty);
		expect(people.name).toBe("People");
		expect(people.columns.map((c) => c.name)).toEqual(["name", "note", "date"]);
		expect(people.columns.map((c) => c.letter)).toEqual(["A", "B", "C"]);
		// blank row dropped, dates as yyyy-mm-dd
		expect(people.rows).toEqual([
			["Amina", null, "2024-03-01"],
			["Louis", "vip", null],
		]);
		expect(empty.rows).toEqual([]);
	});

	test("file extensions", () => {
		expect(isSpreadsheetFile("Data.XLSX")).toBe(true);
		expect(isSpreadsheetFile("data.csv")).toBe(true);
		expect(isSpreadsheetFile("data.json")).toBe(false);
	});
});

describe("shape", () => {
	const shape = initialShape(columns);

	test("default output mirrors the sheet", () => {
		expect(buildJson(rows, shape)).toEqual([
			{ name: "Amina", city: "Rabat", zip: 10000 },
			{ name: "Louis", city: null, zip: 69001 },
		]);
	});

	test("empty cells can be omitted or empty strings", () => {
		expect(buildJson(rows, shape, { emptyCells: "omit" })[1]).toEqual({ name: "Louis", zip: 69001 });
		expect(buildJson(rows, shape, { emptyCells: "empty" })[1].city).toBe("");
	});

	test("group, rename inside the group, then ungroup", () => {
		const grouped = groupNodes(shape, ["c1", "c2"], "address").nodes;
		expect(buildJson(rows, grouped)[0]).toEqual({ name: "Amina", address: { city: "Rabat", zip: 10000 } });
		expect(fieldsBySource(grouped).get(2).path).toEqual(["address", "zip"]);

		const renamed = renameNode(grouped, "c1", "town").nodes;
		expect(buildJson(rows, renamed)[0].address).toEqual({ town: "Rabat", zip: 10000 });
		// the sheet column is untouched
		expect(rows[0][1]).toBe("Rabat");

		const flat = ungroupNode(renamed, grouped[1].id).nodes;
		expect(buildJson(rows, flat)[0]).toEqual({ name: "Amina", town: "Rabat", zip: 10000 });
	});

	test("the group takes the place of the first grouped column", () => {
		const grouped = groupNodes(shape, ["c2", "c0"], "who").nodes;
		expect(Object.keys(buildJson(rows, grouped)[0])).toEqual(["who", "city"]);
	});

	test("key validation", () => {
		expect(groupNodes(shape, ["c1"], " ").error).toBe("emptyKey");
		expect(groupNodes(shape, ["c1"], "name").error).toBe("keyTaken");
		expect(groupNodes(shape, [], "x").error).toBe("selectColumn");
		expect(renameNode(shape, "c0", "city").error).toBe("keyTaken");
		// a selected column may give its own name to the group
		expect(groupNodes(shape, ["c1", "c2"], "city").nodes).toBeDefined();
	});

	test("grouping needs keys of the same level", () => {
		const grouped = groupNodes(shape, ["c1", "c2"], "address").nodes;
		expect(groupNodes(grouped, ["c0", "c1"], "x").error).toBe("sameLevel");
	});

	test("move out of a group removes the emptied group", () => {
		const grouped = groupNodes(shape, ["c1"], "address").nodes;
		const out = moveOut(grouped, "c1").nodes;
		expect(buildJson(rows, out)[0]).toEqual({ name: "Amina", city: "Rabat", zip: 10000 });
	});

	test("exclude and reorder", () => {
		const hidden = setIncluded(shape, ["c0"], false);
		expect(buildJson(rows, hidden)[0]).toEqual({ city: "Rabat", zip: 10000 });
		const moved = moveNode(shape, "c2", -1).nodes;
		expect(Object.keys(buildJson(rows, moved)[0])).toEqual(["name", "zip", "city"]);
	});

	test("a group whose fields are all excluded disappears", () => {
		const grouped = groupNodes(shape, ["c1", "c2"], "address").nodes;
		expect(buildJson(rows, setIncluded(grouped, ["c1", "c2"], false))[0]).toEqual({ name: "Amina" });
	});
});

describe("concatenation", () => {
	const cols = [{ name: "first" }, { name: "last" }, { name: "city" }, { name: "zip" }];
	const people = [
		["Amina", "Benali", "Rabat", 10000],
		["Louis", null, "Lyon", 69001],
		[null, null, null, null],
	];
	const shape = initialShape(cols);

	test("joins values in the chosen order, with the separator", () => {
		const r = concatNodes(shape, ["c1", "c0"], { key: "fullName", separator: ", " });
		expect(buildJson(people, r.nodes)[0]).toEqual({ fullName: "Benali, Amina", city: "Rabat", zip: 10000 });
		// the combined key takes the place of the first part
		expect(Object.keys(buildJson(people, r.nodes)[0])[0]).toBe("fullName");
	});

	test("empty values are skipped, or kept to keep positions", () => {
		const skip = concatNodes(shape, ["c0", "c1"], { key: "name", separator: " " }).nodes;
		expect(buildJson(people, skip)[1].name).toBe("Louis");
		const keep = concatNodes(shape, ["c0", "c1"], { key: "name", separator: "|", skipEmpty: false }).nodes;
		expect(buildJson(people, keep)[1].name).toBe("Louis|");
		// nothing at all -> treated like an empty cell
		expect(buildJson(people, skip)[2].name).toBeNull();
		expect(buildJson(people, skip, { emptyCells: "omit" })[2]).toEqual({});
	});

	test("numbers become text", () => {
		const r = concatNodes(shape, ["c3", "c2"], { key: "place", separator: " " }).nodes;
		expect(buildJson(people, r)[0].place).toBe("10000 Rabat");
	});

	test("edit order, separator and key; then split back", () => {
		const made = concatNodes(shape, ["c0", "c1"], { key: "name", separator: " " }).nodes;
		const id = made[0].id;
		const edited = updateConcat(made, id, { key: "full", separator: "-", order: ["c1", "c0"] }).nodes;
		expect(buildJson(people, edited)[0].full).toBe("Benali-Amina");
		expect(updateConcat(made, id, { key: "city" }).error).toBe("keyTaken");

		const split = splitConcat(edited, id).nodes;
		expect(buildJson(people, split)[0]).toEqual({ last: "Benali", first: "Amina", city: "Rabat", zip: 10000 });
	});

	test("validation", () => {
		expect(concatNodes(shape, ["c0"], { key: "x" }).error).toBe("concatTwo");
		expect(concatNodes(shape, ["c0", "c1"], { key: "city" }).error).toBe("keyTaken");
		const grouped = groupNodes(shape, ["c2", "c3"], "address").nodes;
		expect(concatNodes(grouped, ["c0", grouped[2].id], { key: "x" }).error).toBe("concatFields");
		expect(concatNodes(grouped, ["c0", "c2"], { key: "x" }).error).toBe("sameLevel");
	});

	test("the sheet shows the combined key on each part's column, and it can be left out", () => {
		const made = concatNodes(shape, ["c0", "c1"], { key: "name" }).nodes;
		expect(fieldsBySource(made).get(1)).toMatchObject({ id: made[0].id, path: ["name"], concat: true });
		expect(buildJson(people, setIncluded(made, [made[0].id], false))[0]).toEqual({ city: "Rabat", zip: 10000 });
	});

	test("values of any kind", () => {
		expect(concatValues(["a", 1, true, ["x", "y"]], { separator: " / " })).toBe("a / 1 / true / x, y");
		expect(concatValues(["", "  ", null])).toBeNull();
	});
});

describe("header row", () => {
	const sheet = {
		name: "Report",
		letters: ["A", "B"],
		matrix: [["Sales report 2024", null], ["name", "total"], ["Amina", 10], ["Louis", 20]],
		headerRow: 0,
	};

	test("the first row by default, any row when chosen", () => {
		expect(sheetView(sheet).columns.map((c) => c.name)).toEqual(["Sales report 2024", "Column B"]);
		const view = sheetView({ ...sheet, headerRow: 1 });
		expect(view.columns.map((c) => c.name)).toEqual(["name", "total"]);
		expect(view.rows).toEqual([["Amina", 10], ["Louis", 20]]);
		expect(view.rowCount).toBe(2);
	});

	test("sheets saved before this option still open", () => {
		const old = { name: "x", columns: [{ name: "a", letter: "A" }], rows: [[1]] };
		expect(sheetView(old)).toMatchObject({ columns: old.columns, rows: old.rows, headerRow: 0 });
	});
});

describe("value types", () => {
	test.each([
		["number", "1 234,5", 1234.5],
		["number", "1,234.5", 1234.5],
		["number", "1.234,5", 1234.5],
		["number", " 42 ", 42],
		["integer", "7", 7],
		["text", 20250, "20250"],
		["boolean", "Oui", true],
		["boolean", "no", false],
		["boolean", 1, true],
		["date", "31/12/2024", "2024-12-31"],
		["date", "2024-03-01T10:00:00", "2024-03-01"],
		["date", 45292, "2024-01-01"],
		["auto", "20250", "20250"],
	])("%s: %p -> %p", (type, input, expected) => {
		expect(convertValue(input, type)).toEqual({ value: expected, ok: true });
	});

	test.each([
		["number", "abc"],
		["integer", "1.5"],
		["boolean", "maybe"],
		["date", "13/13/2024"],
	])("%s: %p cannot be converted and becomes null", (type, input) => {
		expect(convertValue(input, type)).toEqual({ value: null, ok: false });
	});

	test("empty cells stay empty whatever the type", () => {
		expect(convertValue(null, "number")).toEqual({ value: null, ok: true });
	});

	test("typed keys in the output, and the values that failed", () => {
		const cols = [{ name: "zip" }, { name: "active" }];
		const rows = [[10000, "yes"], ["n/a", "no"]];
		let shape = initialShape(cols);
		shape = setFieldType(shape, "c0", "text").nodes;
		shape = setFieldType(shape, "c1", "boolean").nodes;
		expect(buildJson(rows, shape)).toEqual([{ zip: "10000", active: true }, { zip: "n/a", active: false }]);

		shape = setFieldType(shape, "c0", "integer").nodes;
		expect(buildJson(rows, shape)[1].zip).toBeNull();
		const issues = typeIssues((field) => rows.map((r) => r[field.source]), shape);
		expect([...issues]).toEqual([["c0", 1]]);
	});
});

describe("saved structures", () => {
	const cols = [{ name: "first" }, { name: "last" }, { name: "city" }, { name: "zip" }];

	test("applied by column name to a file with moved, missing and new columns", () => {
		let shape = initialShape(cols);
		shape = groupNodes(shape, ["c2", "c3"], "address").nodes;
		shape = concatNodes(shape, ["c0", "c1"], { key: "name", separator: " " }).nodes;
		shape = setFieldType(shape, "c3", "text").nodes;
		const data = JSON.parse(JSON.stringify(mappingData(shape, cols, { emptyCells: "omit" })));
		expect(data.options).toEqual({ emptyCells: "omit" });

		// new file: columns in another order, no "last", a new "email"
		const next = [{ name: "zip" }, { name: "email" }, { name: "first" }, { name: "city" }];
		const { nodes, missing, added } = applyMapping(data, next);
		expect(missing).toEqual(["last"]);
		expect(added).toEqual(["email"]);
		const rows = [[10000, "a@b.c", "Amina", "Rabat"]];
		expect(buildJson(rows, nodes)).toEqual([{ name: "Amina", address: { city: "Rabat", zip: "10000" }, email: "a@b.c" }]);
	});
});

describe("finding the header row", () => {
	test("skips a title and notes above the table", () => {
		expect(guessHeaderRow([["Orders report"], ["order", "customer", "zip"], [1, "Amina", 20250]])).toBe(1);
		expect(guessHeaderRow([["Exported 2025-01-31", null, null], ["Source: CRM", null, null], ["id", "name", "city"], [1, "a", "b"]])).toBe(2);
	});

	test("keeps the first row for a plain table", () => {
		expect(guessHeaderRow([["id", "name"], [1, "Amina"]])).toBe(0);
		expect(guessHeaderRow([[1, 2], [3, 4]])).toBe(0);
	});

	test("a saved structure finds the row with its column names", () => {
		const sheet = { letters: ["A", "B", "C"], matrix: [["Report", null, null], ["zip", "order", "email"], [1, 2, 3]] };
		expect(matchHeaderRow(sheet, ["order", "zip", "paid"])).toBe(1);
		expect(mappingColumns({ shape: [{ kind: "group", children: [{ kind: "field", column: "zip" }] }, { kind: "field", column: "order" }] })).toEqual(["zip", "order"]);
	});
});

describe("rows merged into lists", () => {
	const cols = ["order_id", "customer", "city", "product", "qty"].map((name) => ({ name }));
	const base = initialShape(cols);
	const withItems = groupNodes(base, ["c3", "c4"], "items", { list: true }).nodes;
	const itemsId = withItems[3].id;
	const byOrder = setIdentify(withItems, "c0", true).nodes;
	const orders = [
		[1001, "Amina", "Rabat", "Pen", 2],
		[1002, "Louis", "Lyon", "Cup", 1],
		[1001, "Amina", "Rabat", "Ink", 1],
		[1001, "Amina", "Rabat", "Pad", 5],
	];

	test("three rows of an order become one order with three items, even when they are not adjacent", () => {
		const expected = [
			{ order_id: 1001, customer: "Amina", city: "Rabat", items: [{ product: "Pen", qty: 2 }, { product: "Ink", qty: 1 }, { product: "Pad", qty: 5 }] },
			{ order_id: 1002, customer: "Louis", city: "Lyon", items: [{ product: "Cup", qty: 1 }] },
		];
		expect(buildJson(orders, byOrder)).toEqual(expected);
		// nothing marked: all the keys outside the list together
		expect(buildJson(orders, withItems)).toEqual(expected);
		expect(mergeReport(orders, byOrder)).toEqual({ objects: 2, rows: 4, conflicts: new Map(), blank: 0 });
	});

	test("nothing marked: rows that differ anywhere outside the list are different objects", () => {
		const rows = [[1, "Amina", "Rabat", "Pen", 1], [1, "Amina", "Fes", "Ink", 1]];
		expect(buildJson(rows, withItems)).toHaveLength(2);
		// a key left out of the JSON no longer counts
		expect(buildJson(rows, setIncluded(withItems, ["c2"], false))).toEqual([
			{ order_id: 1, customer: "Amina", items: [{ product: "Pen", qty: 1 }, { product: "Ink", qty: 1 }] },
		]);
	});

	test("the first non empty value is kept, and objects whose rows disagree are counted once per key", () => {
		const rows = [
			[1, null, "Rabat", "a", 1],
			[1, "Amina", "Fes", "b", 1],
			[1, "Amina B.", "Agadir", "c", 1],
			[1, "Amina C.", null, "d", 1],
			[2, "Louis", "Lyon", "e", 1],
			[2, "Louis", "Paris", "f", 1],
		];
		const { json, merge } = convertRows(rows, byOrder);
		expect(json[0]).toMatchObject({ customer: "Amina", city: "Rabat" });
		expect(json[0].items).toHaveLength(4);
		expect([...merge.conflicts].sort()).toEqual([["c1", 1], ["c2", 2]]);
		expect(mergeReport(rows, byOrder)).toEqual(merge);
		// what is not in the JSON is not a dropped value
		expect([...mergeReport(rows, setIncluded(byOrder, ["c2"], false)).conflicts.keys()]).toEqual(["c1"]);
	});

	test("1001 and \"1001\" are the same order; 007 and 7, or A1 and a1, are not", () => {
		const count = (...ids) => buildJson(ids.map((id) => [id, "x", "y", "p", 1]), byOrder).length;
		expect(count(1001, "1001", " 1001 ")).toBe(1);
		expect(count("007", 7)).toBe(2);
		expect(count("A1", "a1")).toBe(2);
		// compared after the conversion to the type of the key
		const typed = setFieldType(byOrder, "c0", "integer").nodes;
		expect(buildJson([["007", "x", "y", "p", 1], [7, "x", "y", "q", 1]], typed)).toEqual([
			{ order_id: 7, customer: "x", city: "y", items: [{ product: "p", qty: 1 }, { product: "q", qty: 1 }] },
		]);
	});

	test("neighbouring values are not mixed up, nor an empty cell with a text", () => {
		const rows = [["ab", "c", null, "p", 1], ["a", "bc", null, "q", 1], ["a", "bc", "-", "r", 1], ["1:a", null, null, "s", 1]];
		expect(buildJson(rows, withItems)).toHaveLength(4);
	});

	test("rows without any identifying value are never merged, and are counted", () => {
		const rows = [[null, "Amina", null, "Pen", 1], [" ", "Amina", null, "Ink", 1], [1, "Louis", null, "Cup", 1]];
		expect(buildJson(rows, byOrder)).toHaveLength(3);
		expect(mergeReport(rows, byOrder)).toMatchObject({ objects: 3, blank: 2 });
		// a value that cannot be converted is empty too
		const typed = setFieldType(byOrder, "c0", "integer").nodes;
		expect(buildJson([["n/a", "x", null, "p", 1], ["n/a", "x", null, "q", 1]], typed)).toHaveLength(2);
	});

	test("the identifying key can be left out of the JSON", () => {
		const shape = setIncluded(byOrder, ["c0", "c1", "c2"], false);
		expect(buildJson(orders, shape)).toEqual([
			{ items: [{ product: "Pen", qty: 2 }, { product: "Ink", qty: 1 }, { product: "Pad", qty: 5 }] },
			{ items: [{ product: "Cup", qty: 1 }] },
		]);
	});

	test("empty entries are skipped, and empty cells follow the option", () => {
		const rows = [[1, "Amina", null, "Pen", null], [1, null, null, null, " "], [2, null, null, null, null]];
		expect(buildJson(rows, byOrder)).toEqual([
			{ order_id: 1, customer: "Amina", city: null, items: [{ product: "Pen", qty: null }] },
			{ order_id: 2, customer: null, city: null, items: [] },
		]);
		expect(buildJson(rows, byOrder, { emptyCells: "omit" })).toEqual([
			{ order_id: 1, customer: "Amina", items: [{ product: "Pen" }] },
			{ order_id: 2, items: [] },
		]);
		expect(buildJson(rows, byOrder, { emptyCells: "empty" })[0]).toEqual({ order_id: 1, customer: "Amina", city: "", items: [{ product: "Pen", qty: "" }] });
	});

	test("excluded fields of a list do not make an entry; a list with nothing in the JSON is left out", () => {
		const noProduct = setIncluded(byOrder, ["c3"], false);
		expect(buildJson([[1, "x", "y", "Pen", null], [1, "x", "y", "Ink", 0]], noProduct)[0].items).toEqual([{ qty: 0 }]);
		const none = setIncluded(byOrder, ["c3", "c4"], false);
		expect(buildJson(orders, none)).toEqual([{ order_id: 1001, customer: "Amina", city: "Rabat" }, { order_id: 1002, customer: "Louis", city: "Lyon" }]);
	});

	test("every key in a list: each row stays its own object", () => {
		const all = groupNodes(base, base.map((n) => n.id), "lines", { list: true }).nodes;
		const out = buildJson(orders, all);
		expect(out).toHaveLength(4);
		expect(out[0]).toEqual({ lines: [{ order_id: 1001, customer: "Amina", city: "Rabat", product: "Pen", qty: 2 }] });
		expect(identityInfo(all)).toEqual({ paths: [], marked: false });
	});

	test("a list in a group, a group in a list, and two lists side by side", () => {
		let shape = groupNodes(byOrder, ["c1", itemsId], "customer").nodes;
		expect(buildJson(orders, shape, { emptyCells: "omit" })[1]).toEqual({ order_id: 1002, customer: { customer: "Louis", items: [{ product: "Cup", qty: 1 }] }, city: "Lyon" });
		expect(fieldsBySource(shape).get(3)).toMatchObject({ path: ["customer", "items", "product"], lists: [1] });
		expect(fieldsBySource(shape).get(0).lists).toEqual([]);

		shape = groupNodes(byOrder, ["c4"], "detail").nodes;
		expect(buildJson(orders, shape)[1].items).toEqual([{ product: "Cup", detail: { qty: 1 } }]);

		shape = setIdentify(initialShape(cols), "c0", true).nodes;
		shape = groupNodes(shape, ["c3"], "products", { list: true }).nodes;
		shape = groupNodes(shape, ["c4"], "quantities", { list: true }).nodes;
		expect(buildJson([[1, null, null, "a", null], [1, null, null, "b", 3]], shape)[0]).toMatchObject({
			products: [{ product: "a" }, { product: "b" }],
			quantities: [{ qty: 3 }],
		});
	});

	test("typed fields and concatenations in and out of the list", () => {
		let shape = setFieldType(byOrder, "c4", "text").nodes;
		shape = concatNodes(shape, ["c1", "c2"], { key: "who", separator: ", " }).nodes;
		expect(buildJson(orders, shape)[1]).toEqual({ order_id: 1002, who: "Louis, Lyon", items: [{ product: "Cup", qty: "1" }] });
		const rows = [[1, "Amina", null, "a", 1], [1, "Amina", "Rabat", "b", 1]];
		expect([...mergeReport(rows, shape).conflicts]).toEqual([[shape[1].id, 1]]);
		const joined = concatNodes(byOrder, ["c3", "c4"], { key: "line", separator: " x" }).nodes;
		expect(buildJson(orders, joined)[1].items).toEqual([{ line: "Cup x1" }]);
	});

	test("a combined key takes over what identified its parts, and gives it back", () => {
		const made = concatNodes(byOrder, ["c0", "c2"], { key: "ref" }).nodes;
		expect(made[0].identify).toBe(true);
		expect(identityInfo(made)).toEqual({ paths: [["ref"]], marked: true });
		expect(splitConcat(made, made[0].id).nodes.map((n) => Boolean(n.identify))).toEqual([true, false, false, false]);
		const off = setIdentify(made, made[0].id, false).nodes;
		expect(identityInfo(splitConcat(off, made[0].id).nodes).marked).toBe(false);
		// marked once combined: all of its parts together say the same
		const later = concatNodes(withItems, ["c0", "c2"], { key: "ref" }).nodes;
		const marked = setIdentify(later, later[0].id, true).nodes;
		expect(identityInfo(splitConcat(marked, marked[0].id).nodes).paths).toEqual([["order_id"], ["city"]]);
	});

	test("a list inside a list is refused", () => {
		expect(groupNodes(withItems, ["c3"], "x", { list: true }).error).toBe("nestedList");
		expect(groupNodes(withItems, ["c0", itemsId], "x", { list: true }).error).toBe("nestedList");
		const outer = groupNodes(withItems, ["c0", itemsId], "outer").nodes;
		expect(setList(outer, outer[0].id, true).error).toBe("nestedList");
		const inner = groupNodes(withItems, ["c3"], "x").nodes;
		expect(setList(inner, inner[3].children[0].id, true).error).toBe("nestedList");
		// deeper, through a plain group
		const deep = groupNodes(inner, ["c3"], "y").nodes;
		expect(setList(deep, deep[3].children[0].children[0].id, true).error).toBe("nestedList");
	});

	test("moving out of a list, ungrouping it, and turning it back into a plain group", () => {
		const out = moveOut(byOrder, "c4").nodes;
		expect(buildJson(orders, out)[1]).toEqual({ order_id: 1002, customer: "Louis", city: "Lyon", items: [{ product: "Cup" }], qty: 1 });
		expect(hasList(ungroupNode(byOrder, itemsId).nodes)).toBe(false);
		const plain = setList(byOrder, itemsId, false).nodes;
		expect(buildJson(orders, plain)).toHaveLength(4);
		expect(convertRows(orders, plain).merge).toBeNull();
		expect(mergeReport(orders, plain)).toEqual({ objects: 4, rows: 4, conflicts: new Map(), blank: 0 });
	});

	test("setList and setIdentify check the node and do not change their input", () => {
		const before = JSON.stringify(withItems);
		expect(setList(withItems, "c0", true).error).toBe("notFound");
		expect(setIdentify(withItems, itemsId, true).error).toBe("notFound");
		expect(setIdentify(withItems, "c3", true).error).toBe("identifyInList");
		expect(setIdentify(withItems, "nope", true).error).toBe("notFound");
		setIdentify(withItems, "c0", true);
		setList(withItems, itemsId, false);
		buildJson(orders, withItems);
		expect(JSON.stringify(withItems)).toBe(before);
		expect(identityInfo(base)).toBeNull();
	});

	test("a column called __proto__ is a key like another, as a value, a group or a list", () => {
		const rows = [["__proto__", "x"], ["__proto__", "y"]];
		const shape = initialShape([{ name: "__proto__" }, { name: "constructor" }]);
		expect(JSON.stringify(buildJson(rows, shape)[0])).toBe('{"__proto__":"__proto__","constructor":"x"}');
		const list = groupNodes(shape, ["c0"], "id").nodes;
		const made = groupNodes(list, ["c1"], "__proto__", { list: true }).nodes;
		const out = buildJson(rows, made);
		expect(JSON.stringify(out)).toBe('[{"id":{"__proto__":"__proto__"},"__proto__":[{"constructor":"x"},{"constructor":"y"}]}]');
		expect(Object.getPrototypeOf(out[0])).toBe(Object.prototype);
	});

	test("saved and applied to a file with its columns in another order", () => {
		const shape = concatNodes(byOrder, ["c0", "c1"], { key: "ref", separator: "-" }).nodes;
		const data = JSON.parse(JSON.stringify(mappingData(shape, cols)));
		expect(isValidShape(data.shape)).toBe(true);
		const order = [4, 3, 2, 1, 0];
		const { nodes, missing } = applyMapping(data, order.map((i) => cols[i]));
		expect(missing).toEqual([]);
		expect(nodes[0].parts[0].identify).toBe(true);
		expect(buildJson(orders.map((r) => order.map((i) => r[i])), nodes)).toEqual(buildJson(orders, shape));

		// one part left: the plain key still tells the objects apart
		const less = applyMapping(data, [cols[1], cols[2], cols[3], cols[4]]).nodes;
		expect(less[0]).toMatchObject({ kind: "field", key: "ref", identify: true });
	});

	test("a loaded list inside a list becomes a plain group", () => {
		const field = (column, extra) => ({ id: `f${column}`, kind: "field", key: column, column, include: true, type: "auto", ...extra });
		const shape = [field("order_id"), { id: "a", kind: "group", key: "items", list: true, children: [field("product"), { id: "b", kind: "group", key: "more", list: true, children: [field("qty")] }] }];
		expect(isValidShape(shape)).toBe(true);
		const { nodes } = applyMapping({ shape }, [cols[0], cols[3], cols[4]]);
		expect(nodes[1].children[1].list).toBeUndefined();
		const expected = [{ order_id: 1, items: [{ product: "Pen", more: { qty: 2 } }] }];
		expect(buildJson([[1, "Pen", 2]], nodes)).toEqual(expected);
		// used as it is, the same
		const raw = initialShape([cols[0], cols[3], cols[4]]);
		const nested = [raw[0], { id: "a", kind: "group", key: "items", list: true, children: [raw[1], { id: "b", kind: "group", key: "more", list: true, children: [raw[2]] }] }];
		expect(buildJson([[1, "Pen", 2]], nested)).toEqual(expected);
		expect(fieldsBySource(nested).get(2).lists).toEqual([0]);
	});

	test("100,000 rows into 30,000 objects stay fast", () => {
		const rows = Array.from({ length: 100000 }, (_, i) => [`ORD-${i % 30000}`, `Customer ${i % 30000}`, i % 3 ? "Rabat" : "Lyon", `P${i}`, i]);
		for (const shape of [withItems, byOrder]) {
			const start = performance.now();
			const { json } = convertRows(rows, shape);
			expect(performance.now() - start).toBeLessThan(2000);
			expect(json).toHaveLength(30000);
			expect(json.reduce((n, o) => n + o.items.length, 0)).toBe(100000);
			expect(json[0].items.map((x) => x.qty)).toEqual([0, 30000, 60000, 90000]);
		}
	});
});

describe("structures received through a link", () => {
	const field = (id, extra) => ({ id, kind: "field", key: id, column: id, include: true, type: "auto", ...extra });
	const group = (id, children, extra) => ({ id, kind: "group", key: id, children, ...extra });
	const concat = (id, extra) => ({ id, kind: "concat", key: id, include: true, separator: " ", skipEmpty: true, parts: [field(`${id}1`), field(`${id}2`)], ...extra });
	const nest = (depth) => (depth === 1 ? [field("leaf")] : [group(`g${depth}`, nest(depth - 1))]);

	test.each([
		["fields, groups, lists and concats", [field("a", { source: 3, identify: true }), group("g", [field("b")], { list: true }), concat("c", { identify: false })]],
		["a field without a type, saved before types", [field("a", { type: undefined })]],
		["8 levels", nest(8)],
		["2000 keys", Array.from({ length: 2000 }, (_, i) => field(`f${i}`))],
	])("accepted: %s", (_, shape) => expect(isValidShape(shape)).toBe(true));

	test.each([
		["not a list", { a: 1 }],
		["nothing", null],
		["no key at all", []],
		["9 levels", nest(9)],
		["2001 keys", Array.from({ length: 2001 }, (_, i) => field(`f${i}`))],
		["2001 keys counting the parts", [concat("c"), ...Array.from({ length: 1998 }, (_, i) => field(`f${i}`))]],
		["an unknown kind", [field("a", { kind: "script" })]],
		["a kind from the prototype", [field("a", { kind: "constructor" })]],
		["a node that is not an object", ["a"]],
		["an unknown property", [field("a", { html: "<b>" })]],
		["__proto__ as a property", JSON.parse('[{"id":"a","kind":"field","key":"a","column":"a","include":true,"__proto__":{}}]')],
		["a key that is not text", [field("a", { key: { a: 1 } })]],
		["a blank key", [field("a", { key: "  " })]],
		["a very long key", [field("a", { key: "x".repeat(1001) })]],
		["two keys with the same name", [field("a"), field("b", { key: "a" })]],
		["two nodes with the same id", [field("a"), field("a", { key: "b" })]],
		["no column", [field("a", { column: undefined })]],
		["a source path", [field("a", { source: ["a"] })]],
		["a negative source", [field("a", { source: -1 })]],
		["a source that is not whole", [field("a", { source: 1.5 })]],
		["an unknown type", [field("a", { type: "money" })]],
		["include that is not a boolean", [field("a", { include: "yes" })]],
		["identify that is not a boolean", [field("a", { identify: 1 })]],
		["list that is not a boolean", [group("g", [field("a")], { list: "yes" })]],
		["an empty group", [group("g", [])]],
		["a very long separator", [concat("c", { separator: "-".repeat(101) })]],
		["a concat of one part", [concat("c", { parts: [field("a")] })]],
		["a group in a concat", [concat("c", { parts: [field("a"), group("g", [field("b")])] })]],
	])("refused: %s", (_, shape) => expect(isValidShape(shape)).toBe(false));
});
