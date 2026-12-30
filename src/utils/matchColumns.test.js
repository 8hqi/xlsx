import { matchColumns, readTarget, shapeFromMatches, valuesFit } from "./matchColumns";
import { buildJson, initialShape } from "./converter";
import { makeColumns } from "./table";

const table = (names, rows = []) => ({ columns: makeColumns(names), rows });
const target = (path, type = "auto", listDepth = 0) => ({ path: path.split("."), type, inList: listDepth > 0, listDepth });
// { "customer.city": "Ville" } for the proposed columns
const found = (targets, t) =>
	Object.fromEntries(matchColumns(targets, t).map((m, i) => [targets[i].path.join("."), m.column === null ? null : t.columns[m.column].name]));

describe("readTarget", () => {
	const types = (example) => Object.fromEntries(readTarget(example).targets.map((t) => [t.path.join("."), t.type]));

	test("types come from the example without over-reading it", () => {
		expect(types({ code: "007", n: 12, price: 1.5, ok: true, day: "2024-03-01", at: "2024-03-01T10:20:30Z", none: null, text: "", bad: "2024-13-45" }))
			.toEqual({ code: "text", n: "number", price: "number", ok: "boolean", day: "date", at: "auto", none: "auto", text: "text", bad: "text" });
	});

	test("a list of records gives the union of their keys", () => {
		const r = readTarget([{ a: 1 }, { a: null, b: { c: "x" } }, { a: "x", d: null }]);
		expect(r.targets.map((t) => [t.path.join("."), t.type])).toEqual([["a", "auto"], ["b.c", "text"], ["d", "auto"]]);
		expect(r).toMatchObject({ root: "array", single: false, wrapper: null });
	});

	test("a lone list of objects is a wrapper, and can be read as one record", () => {
		const example = { customers: [{ name: "A" }] };
		expect(readTarget(example)).toMatchObject({ root: "object", rootKey: "customers", wrapper: { key: "customers", on: true }, targets: [{ path: ["name"], inList: false }] });
		expect(readTarget(example, { wrapper: false })).toMatchObject({ root: "array", single: true, wrapper: { on: false }, targets: [{ path: ["customers", "name"], inList: true, listDepth: 1 }] });
	});

	test("usual keys around a list keep it a wrapper and are reported", () => {
		const r = readTarget({ total: 2, per_page: 10, data: [{ id: 1 }] });
		expect(r.rootKey).toBe("data");
		expect(r.unsupported).toEqual([{ path: ["total"], reason: "outside" }, { path: ["per_page"], reason: "outside" }]);
	});

	test("an order with its items is one record", () => {
		const r = readTarget({ id: 1, customer: { name: "A" }, items: [{ sku: "x", product: { name: "y" } }] });
		expect(r).toMatchObject({ root: "array", single: true, wrapper: { key: "items", on: false } });
		expect(r.targets.map((t) => [t.path.join("."), t.listDepth])).toEqual([["id", 0], ["customer.name", 0], ["items.sku", 1], ["items.product.name", 1]]);
	});

	test("two lists of objects are never a wrapper", () => {
		expect(readTarget({ a: [{ x: 1 }], b: [{ y: 1 }] })).toMatchObject({ wrapper: null, single: true });
	});

	test("what the shape can't hold is reported", () => {
		const r = readTarget([{
			id: 1, tags: ["a"], none: [], empty: {}, matrix: [[1]], half: [{ a: 1 }, 2], " ": 1,
			lines: [{ sku: "a", taxes: [{ rate: 1 }] }],
		}, { id: 2, mix: 1 }, { id: 3, mix: { a: 1 } }]);
		expect(r.targets.map((t) => t.path.join("."))).toEqual(["id", "lines.sku"]);
		expect(Object.fromEntries(r.unsupported.map((u) => [u.path.join("."), u.reason]))).toEqual({
			tags: "valueList", none: "emptyList", empty: "emptyObject", matrix: "nestedList", half: "mixed", " ": "emptyKey", "lines.taxes": "nestedList", mix: "mixed",
		});
	});

	test("errors", () => {
		for (const v of ["x", 3, null, undefined, [1, 2], [{ a: 1 }, 2]]) expect(readTarget(v).error).toBe("notObjects");
		for (const v of [[], {}, [{}], { data: [{}] }]) expect(readTarget(v).error).toBe("noKeys");
	});

	test("__proto__ and constructor are keys like the others", () => {
		const r = readTarget(JSON.parse('{"__proto__": "a", "constructor": {"name": "b"}}'));
		expect(r.targets.map((t) => t.path)).toEqual([["__proto__"], ["constructor", "name"]]);
	});
});

describe("matchColumns", () => {
	test("case, accents, separators and camelCase don't matter", () => {
		const targets = [target("firstName"), target("cree_le"), target("HTMLUrl"), target("address1")];
		expect(found(targets, table(["Address 1", "html url", "Créé le", "FIRST-NAME"])))
			.toEqual({ firstName: "FIRST-NAME", cree_le: "Créé le", HTMLUrl: "html url", address1: "Address 1" });
		expect(matchColumns(targets, table(["Address 1", "html url", "Créé le", "FIRST-NAME"])).every((m) => m.sure)).toBe(true);
	});

	test.each([
		["French", ["Prénom", "Nom de famille", "Courriel", "Tél.", "Code postal", "Qté", "Prix", "Date de naissance"]],
		["Arabic", ["الاسم الأول", "اسم العائلة", "البريد الإلكتروني", "رقم الهاتف", "الرمز البريدي", "الكمية", "السعر", "تاريخ الميلاد"]],
		["English", ["Given name", "Surname", "E-mail address", "Phone number", "ZIP", "Quantity", "price", "DOB"]],
	])("synonyms in %s", (_, names) => {
		const keys = ["first_name", "lastName", "email", "phone", "postalCode", "qty", "Price", "birthDate"];
		const m = matchColumns(keys.map((k) => target(k)), table(names));
		expect(m.map((x) => x.column)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(m.every((x) => x.sure)).toBe(true);
	});

	test("two keys called name go to their own column", () => {
		const targets = [target("customer.name"), target("product.name")];
		expect(found(targets, table(["Product name", "Nom du client"]))).toEqual({ "customer.name": "Nom du client", "product.name": "Product name" });
	});

	test("a column that names only the key, asked by two keys, is doubtful", () => {
		const m = matchColumns([target("customer.name"), target("product.name")], table(["Name"]));
		expect(m[0]).toMatchObject({ column: 0, sure: false, reason: "shared" });
		expect(m[1]).toMatchObject({ column: null, reason: null });
	});

	test("a column naming another object is not proposed", () => {
		expect(found([target("product.name"), target("customer.city")], table(["Customer name", "Customer email"])))
			.toEqual({ "product.name": null, "customer.city": null });
	});

	test("the best pair wins, whatever the order", () => {
		expect(found([target("contact"), target("email")], table(["Contact email", "Email", "Contact"]))).toEqual({ contact: "Contact", email: "Email" });
		expect(found([target("mobile"), target("phone")], table(["Tel", "GSM"]))).toEqual({ mobile: "GSM", phone: "Tel" });
	});

	test("two columns that fit as well: doubtful", () => {
		expect(matchColumns([target("email")], table(["Courriel", "Mail"]))[0]).toMatchObject({ column: 0, sure: false, reason: "tie" });
	});

	test("close names are proposed as doubtful", () => {
		expect(matchColumns([target("phone")], table(["Mobile"]))[0]).toMatchObject({ column: 0, sure: false, reason: "close" });
		expect(matchColumns([target("orderDate")], table(["Order number"]))[0].column).toBeNull();
	});

	test("values of another type make a match doubtful", () => {
		const t = table(["Price", "Date"], [["cheap", 12], ["n/a", 13], [null, 14]]);
		const m = matchColumns([target("price", "number"), target("date", "date")], t);
		expect(m.map((x) => [x.column, x.sure, x.reason])).toEqual([[0, false, "type"], [1, false, "type"]]);
		expect(valuesFit([["1 234,50"], ["x"], [null]], 0, "number")).toBe(true);
	});

	test("emails are found by their values", () => {
		const m = matchColumns([target("email", "text")], table(["Contact", "Login"], [["Amina", "a@b.co"], ["Omar", "o@b.co"]]));
		expect(m[0]).toMatchObject({ column: 1, sure: false, reason: "values" });
	});

	test("columns called __proto__ or constructor, or without a letter", () => {
		expect(found([target("constructor"), target("__proto__")], table(["__proto__", "constructor", "%"]))).toEqual({ constructor: "constructor", ["__proto__"]: "__proto__" });
		expect(matchColumns([target("a")], table([]))[0].column).toBeNull();
	});

	test("each column is used once, and wide tables stay fast", () => {
		const names = Array.from({ length: 400 }, (_, i) => `Field number ${i}`);
		const start = Date.now();
		const m = matchColumns(names.map((n) => target(n)), table(names, Array(100000).fill(names.map(() => 1))));
		expect(new Set(m.map((x) => x.column)).size).toBe(400);
		expect(Date.now() - start).toBeLessThan(5000);
	});
});

describe("shapeFromMatches", () => {
	const columns = makeColumns(["Order", "City", "SKU", "Note", "id"]);

	test("groups, lists and the unused columns", () => {
		const { targets } = readTarget({ id: "1", customer: { city: "x", name: "y" }, items: [{ sku: "a", product: { label: "b" } }] });
		const matches = [0, 1, null, 2, null].map((column) => ({ column }));
		const nodes = shapeFromMatches(targets, matches, columns);
		expect(nodes).toMatchObject([
			{ id: "c0", kind: "field", source: 0, key: "id", include: true, type: "text" },
			{ kind: "group", key: "customer", children: [{ id: "c1", key: "city" }] },
			{ kind: "group", key: "items", list: true, children: [{ id: "c2", key: "sku" }] },
			{ id: "c3", key: "Note", include: false },
			{ id: "c4", key: "id_2", include: false }, // "id" is taken
		]);
		expect(nodes[1].list).toBeUndefined();
		expect(shapeFromMatches(targets, matches, columns, { keepOthers: false })).toHaveLength(3);
	});

	test("a column asked twice is placed once; ids are those of the default shape", () => {
		const nodes = shapeFromMatches([target("a"), target("b")], [{ column: 1 }, { column: 1 }], columns);
		expect(nodes.map((n) => n.id).sort()).toEqual(initialShape(columns).map((n) => n.id));
	});

	test("the result works in the converter", () => {
		const t = table(["Ville", "Prénom"], [["Lyon", "Lucas"]]);
		const { targets } = readTarget([{ firstName: "A", address: { city: "B" } }]);
		expect(buildJson(t.rows, shapeFromMatches(targets, matchColumns(targets, t), t.columns))).toEqual([{ firstName: "Lucas", address: { city: "Lyon" } }]);
	});
});
