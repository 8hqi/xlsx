import { changeType, cleanFake, fieldSamples, keyFor, defaultOptions, fieldErrors, fieldsFromJson, fieldsFromTable, FIELD_TYPES, generateItems, itemsToRows, newField, PRESET_IDS, presetFields, REGION_IDS } from "./fakeData";
import { REGIONS } from "./fakePeople";
import { makeColumns } from "./table";

const settings = { rows: 200, seed: 7, region: "ma", listMin: 1, listMax: 3 };
const make = (list, more) => generateItems(list.map((f) => newField(...f)), { ...settings, ...more });

test("the same seed gives the same data, and a preview is the start of the file", () => {
	for (const id of PRESET_IDS) {
		const fields = presetFields(id);
		expect(fieldErrors(fields)).toEqual({});
		const all = generateItems(fields, settings);
		expect(all).toHaveLength(200);
		expect(generateItems(fields, { ...settings, rows: 10 })).toEqual(all.slice(0, 10));
		expect(generateItems(fields, { ...settings, seed: 8 })).not.toEqual(all);
	}
});

test("every type gives a value in every region", () => {
	for (const region of REGION_IDS) for (const type of FIELD_TYPES) {
		const options = { ...defaultOptions(type), ...(type === "oneOf" && { values: "a, b" }), ...(type === "constant" && { value: "x" }) };
		for (const { v } of make([["v", type, options]], { region, rows: 30 })) {
			expect(v === null || v === undefined || v === "" || Number.isNaN(v)).toBe(false);
			expect(String(v)).not.toMatch(/undefined|NaN|#/);
		}
	}
});

test("changing a field leaves the others as they are", () => {
	const fields = presetFields("customers");
	const before = generateItems(fields, settings);
	const after = generateItems(fields.map((f) => (f.key === "phone" ? changeType(f, "word") : f)), settings);
	expect(after.map(({ phone, ...rest }) => rest)).toEqual(before.map(({ phone, ...rest }) => rest));
});

test("the values of a person and of a place go together", () => {
	for (const row of make([["f", "firstName"], ["l", "lastName"], ["n", "fullName"], ["e", "email"], ["c", "city"], ["a.z", "zip"]])) {
		expect(row.n).toBe(`${row.f} ${row.l}`);
		expect(row.e).toMatch(new RegExp(`^${row.f.toLowerCase()}\\.${row.l.toLowerCase()}\\d*@example\\.com$`));
		expect(REGIONS.ma.cities).toContainEqual([row.c, row.a.z]);
	}
});

test("addresses and logins are never repeated, and are plain letters", () => {
	for (const region of REGION_IDS) {
		const emails = make([["e", "email"]], { region, rows: 5000 }).map(({ e }) => e);
		expect(new Set(emails).size).toBe(5000);
		expect(emails.every((e) => /^[a-z]+\.[a-z]+\d*@example\.com$/.test(e))).toBe(true);
	}
});

test("limits are respected", () => {
	const rows = make([["i", "integer", { min: "3", max: "5" }], ["d", "decimal", { min: "0.001", max: "0.004" }],
		["day", "date", { min: "2024-02-28", max: "2024-03-01" }], ["at", "datetime", { min: "2024-02-29", max: "2024-02-29" }]], { rows: 500 });
	expect(new Set(rows.map((r) => r.i))).toEqual(new Set([3, 4, 5]));
	expect(rows.every((r) => r.d >= 0.001 && r.d <= 0.004)).toBe(true);
	expect(new Set(rows.map((r) => r.day))).toEqual(new Set(["2024-02-28", "2024-02-29", "2024-03-01"]));
	expect(rows.every((r) => /^2024-02-29T\d\d:\d\d:\d\dZ$/.test(r.at))).toBe(true);
});

test("ids follow each other and keep their zeros", () => {
	const rows = make([["a", "id"], ["b", "id", { prefix: "F-", start: "0098" }], ["c", "id", { start: "007" }]], { rows: 3 });
	expect(rows).toEqual([{ a: 1, b: "F-0098", c: "007" }, { a: 2, b: "F-0099", c: "008" }, { a: 3, b: "F-0100", c: "009" }]);
});

test("empty values", () => {
	const rows = make([["a", "word", { empty: "100" }], ["b", "word", { empty: "30" }], ["c", "word"]], { rows: 2000 });
	expect(rows.every((r) => r.a === null && r.c !== null)).toBe(true);
	const share = rows.filter((r) => r.b === null).length / 2000;
	expect(share).toBeGreaterThan(0.25);
	expect(share).toBeLessThan(0.35);
});

test("groups and lists, in JSON and in a table", () => {
	const fields = [newField("n", "id"), newField("items[].sku", "id"), newField("items[].tags[]", "constant", { value: "t" }), newField("notes[].text", "constant", { value: "x" }), newField("a.b", "constant", { value: "5" })];
	const items = generateItems(fields, { ...settings, rows: 40 });
	const { columns, rows } = itemsToRows(fields, items);
	expect(columns.map((c) => c.name)).toEqual(["n", "items.sku", "items.tags", "notes.text", "a.b"]);
	expect(items.every((i) => i.items.length >= 1 && i.items.length <= 3 && i.a.b === 5)).toBe(true);
	for (const item of items) {
		const mine = rows.filter((r) => r[0] === item.n);
		expect(mine).toHaveLength(Math.max(item.items.length, item.notes.length));
		expect(mine.map((r) => r[1]).filter((v) => v !== null)).toEqual(item.items.map((i) => i.sku));
		expect(mine.map((r) => r[3]).filter(Boolean)).toHaveLength(item.notes.length);
		expect(mine[0][2]).toBe(item.items[0].tags.join(", "));
		expect(mine.every((r) => r.length === 5 && r[4] === 5)).toBe(true);
	}
	const none = generateItems(fields, { ...settings, rows: 2, listMin: 0, listMax: 0 });
	expect(itemsToRows(fields, none).rows).toEqual([[1, null, null, null, 5], [2, null, null, null, 5]]);
});

test("a key named like a part of every object is a plain key", () => {
	const [item] = make([["__proto__.x", "constant", { value: "1" }]], { rows: 1 });
	expect(JSON.stringify(item)).toBe('{"__proto__":{"x":1}}');
	expect({}.x).toBeUndefined();
});

test("what is wrong with a structure", () => {
	const code = (...list) => {
		const fields = list.map((f) => newField(...f));
		const errors = fieldErrors(fields);
		return fields.map((f) => errors[f.id] ?? null);
	};
	expect(code(["", "word"], ["a..b", "word"], ["[]", "word"])).toEqual(["key", "key", "key"]);
	expect(code(["a", "word"], ["a", "city"], ["a.b", "word"], ["a[]", "word"])).toEqual([null, "duplicate", "conflict", "conflict"]);
	expect(code(["a.b", "word"], ["a", "word"], ["a[].c", "word"])).toEqual([null, "conflict", "conflict"]);
	expect(code(["a", "integer", { min: "5", max: "1" }], ["b", "integer", { min: "x" }], ["c", "integer", { min: "1.2", max: "1.8" }])).toEqual(["range", "number", "range"]);
	expect(code(["a", "date", { min: "2024-02-30" }], ["b", "oneOf"], ["c", "id", { start: "a" }], ["d", "word", { empty: "101" }], ["e", "pattern", { pattern: " " }]))
		.toEqual(["date", "values", "start", "empty", "pattern"]);
});

describe("structure of a file", () => {
	const rows = Array.from({ length: 12 }, (_, i) => [i + 1, "Ali", `a${i}@b.ma`, i % 2 ? "paid" : "new", `INV-00${10 + i}`, 10 + i / 2, i % 4 ? "2024-01-05" : null, i % 2 === 0, `X${i % 10}k`]);
	const { fields } = fieldsFromTable({ columns: makeColumns(["id", "Prénom", "contact", "Statut", "Invoice number", "Prix", "créé", "actif", "zz"]), rows });

	test("types come from the values, then from the names", () => {
		expect(fields.map((f) => f.type)).toEqual(["id", "firstName", "email", "oneOf", "id", "decimal", "date", "boolean", "pattern"]);
		expect(fields[3].values).toBe("new, paid");
		expect(fields[4]).toMatchObject({ prefix: "INV-", start: "0010" });
		expect(fields[5]).toMatchObject({ min: "10", max: "15.5" });
		expect(fields[6].empty).toBe("25");
		expect(fields[8].pattern).toBe("X#k");
		expect(fieldErrors(fields)).toEqual({});
	});

	test("a name next to a first name is a last name", () => {
		const types = (...names) => fieldsFromTable({ columns: makeColumns(names), rows: [] }).fields.map((f) => f.type);
		expect(types("Nom", "Prénom")).toEqual(["lastName", "firstName"]);
		expect(types("Nom", "Ville")).toEqual(["fullName", "city"]);
	});

	test("JSON gives the same structure back", () => {
		for (const id of PRESET_IDS) {
			const items = generateItems(presetFields(id), settings);
			for (const input of [items, { data: items }]) {
				const { fields: found } = fieldsFromJson(input);
				expect(found.map((f) => f.key)).toEqual(presetFields(id).map((f) => f.key));
				expect(fieldErrors(found)).toEqual({});
			}
		}
	});

	test("any file gives a structure that works", () => {
		const { fields: odd, left } = fieldsFromJson([{ "a.b": 1, "c[]": "x", tags: ["x", "y"], none: null, o: {}, l: [], n: -5, big: 1e15, d: "2024-99-99", "": 2 }]);
		expect(left).toBe(0);
		const errors = fieldErrors(odd);
		expect(Object.values(errors).filter((e) => e !== "number")).toEqual([]);
		expect(odd.map((f) => f.key)).toEqual(["a_b", "c_", "tags[]", "none", "o", "l[]", "n", "big", "d", "_"]);
		const { fields: repeated } = fieldsFromTable({ columns: makeColumns(["a", "a", "a.b"]), rows: [] });
		expect(repeated.map((f) => f.key)).toEqual(["a", "a_2", "a.b"]);
		expect([fieldsFromJson(5), fieldsFromJson([]), fieldsFromJson([1, 2])]).toEqual([null, null, null]);
		expect(fieldsFromTable({ columns: makeColumns(Array.from({ length: 130 }, (_, i) => `c${i}`)), rows: [] })).toMatchObject({ left: 30 });
	});
});

test("a saved structure gives the same data back, and only known parts are kept", () => {
	const fields = presetFields("orders");
	const saved = JSON.parse(JSON.stringify({ fields: fields.map((f) => ({ ...f, extra: 1 })), settings: { rows: "5", region: "fr", seed: "1", listMin: "0" }, other: 1 }));
	const clean = cleanFake(saved);
	expect(clean.settings).toEqual({ rows: "5", region: "fr", listMin: "0" });
	expect(Object.keys(clean)).toEqual(["fields", "settings"]);
	expect(clean.fields[0]).not.toHaveProperty("extra");
	expect(generateItems(clean.fields, settings)).toEqual(generateItems(fields, settings));
	const [one] = fields;
	for (const bad of [null, {}, { fields: [] }, { fields: [null] }, { fields: [{ ...one, type: "constructor" }] }, { fields: [{ ...one, start: 1 }] }, { fields: [{ ...one, key: {} }] }, { fields: Array(101).fill(one) }]) expect(cleanFake(bad)).toBeNull();
	expect(cleanFake({ fields: [one], settings: { region: "toString" } }).settings).toEqual({});
});

test("a key is proposed for a type, once", () => {
	expect(keyFor("email", [])).toBe("email");
	expect(keyFor("email", [newField("email"), newField(" email2 ")])).toBe("email3");
	expect(keyFor("decimal", [newField("")])).toBe("amount");
});

test("each field has an example, also inside groups and lists, and when the first value is empty", () => {
	const fields = [newField("a.city", "constant", { value: "Fès" }), newField("items[].n", "constant", { value: "7" }), newField("none", "word", { empty: "100" })];
	const samples = fieldSamples(fields, itemsToRows(fields, generateItems(fields, settings)));
	expect(Object.values(samples)).toEqual(["Fès", "7", ""]);
	const late = newField("x");
	expect(fieldSamples([late], { columns: [{ name: "x" }], rows: [[null], [0]] })).toEqual({ [late.id]: "0" });
});

test("50,000 rows are made quickly", () => {
	const start = Date.now();
	const fields = presetFields("orders");
	const items = generateItems(fields, { ...settings, rows: 50_000 });
	itemsToRows(fields, items);
	expect(Date.now() - start).toBeLessThan(10_000);
});
