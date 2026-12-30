/** @jest-environment jsdom */
import { fetchStructure, keepToken, readToken, shareLink, validateStructure } from "./sharedStructure";
import { concatNodes, groupNodes, initialShape, isValidShape, mappingData, setFieldType } from "./converter";
import { isValidSteps } from "./clean";
import { isValidChecks } from "./checks";
import { inferShape } from "./reshape";
import { cleanFake, newField } from "./fakeData";

const TOKEN = "A".repeat(43);
const field = (id, key = id, extra = {}) => ({ id, kind: "field", source: [key], key, include: true, ...extra });
const json = (shape, options) => validateStructure("json", { shape, options });

describe("a JSON structure", () => {
	test("made by the page is accepted as it is", () => {
		let shape = inferShape([{ id: 1, first: "A", last: "B", address: { city: "Fès", "": 1 } }]);
		shape = concatNodes(shape, [shape[1].id, shape[2].id], { key: "name", separator: ", " }).nodes;
		shape = setFieldType(shape, shape[0].id, "text").nodes;
		shape = groupNodes(shape, [shape[0].id], "ref").nodes;
		const data = JSON.parse(JSON.stringify({ shape, options: { missing: "null", output: { root: "object", rootKey: "orders" } } }));
		expect(validateStructure("json", data)).toEqual(data);
	});

	test("keeps only the known properties and does not touch the input", () => {
		const data = { shape: [field("a", "a", { onClick: "x" })], options: { missing: "omit", surprise: 1 }, more: true };
		const before = JSON.stringify(data);
		expect(validateStructure("json", data)).toEqual({ shape: [field("a")], options: { missing: "omit" } });
		expect(JSON.stringify(data)).toBe(before);
	});

	test.each([
		["no shape", undefined],
		["an empty shape", []],
		["not a list", { 0: field("a") }],
		["a null node", [null]],
		["an unknown kind", [{ ...field("a"), kind: "script" }]],
		["a kind named like a property of every object", [{ ...field("a"), kind: "constructor" }]],
		["a column position instead of a path", [field("a", "a", { source: 0 })]],
		["a path with a number", [field("a", "a", { source: ["a", 1] })]],
		["a key that is not text", [field("a", "a", { key: 5 })]],
		["an unknown type", [field("a", "a", { type: "code" })]],
		["include missing", [field("a", "a", { include: undefined })]],
		["the same id twice", [field("a"), field("a", "b")]],
		["the same key twice", [field("a"), field("b", "a")]],
		["a group without children", [{ id: "g", kind: "group", key: "g" }]],
		["a bad node deep inside", [{ id: "g", kind: "group", key: "g", children: [field("a"), 3] }]],
		["a combination of nothing", [{ id: "k", kind: "concat", key: "k", include: true, separator: " ", skipEmpty: true, parts: [] }]],
		["a combination of groups", [{ id: "k", kind: "concat", key: "k", include: true, separator: " ", skipEmpty: true, parts: [{ id: "g", kind: "group", key: "g", children: [] }] }]],
	])("with %s is refused", (_, shape) => expect(json(shape)).toBeNull());

	test("with wrong options is refused", () => {
		const shape = [field("a")];
		expect(json(shape)).not.toBeNull();
		for (const options of [[], "x", { missing: "all" }, { output: null }, { output: { root: "xml" } }, { output: { root: "object", rootKey: {} } }]) {
			expect(json(shape, options)).toBeNull();
		}
	});

	test("nested far too deep is refused instead of crashing", () => {
		const depth = 50_000;
		const text = '{"id":"g","kind":"group","key":"g","children":['.repeat(depth) + "]}".repeat(depth);
		let deep = [];
		for (let i = 0; i < depth; i++) deep = [{ id: `g${i}`, kind: "group", key: "g", children: deep }];
		expect(text.length).toBeGreaterThan(depth);
		expect(json(deep)).toBeNull();
	});
});

describe("a sheet structure", () => {
	const shape = [{ id: "c0", kind: "field", source: 0, column: "City", key: "city", include: true }];
	const all = { isValidShape: () => true, isValidSteps: () => true, isValidChecks: () => true };
	const sheet = (options, validators = all, nodes = shape) => validateStructure("sheet", { shape: nodes, options }, validators);

	test("goes through the validator of each part", () => {
		const options = { emptyCells: "omit", output: { root: "array", rootKey: "data" }, steps: [1], checks: [2] };
		expect(sheet(options)).toEqual({ shape, options });
		expect(sheet(options, { ...all, isValidShape: () => false })).toBeNull();
		expect(sheet(options, { ...all, isValidSteps: () => false })).toBeNull();
		expect(sheet(options, { ...all, isValidChecks: () => false })).toBeNull();
		expect(sheet({ emptyCells: "zero" })).toBeNull();
	});

	test("made by the page passes the real validators", () => {
		const columns = [{ name: "City" }, { name: "Zip" }];
		const saved = groupNodes(initialShape(columns), ["c0"], "address").nodes;
		const options = { emptyCells: "null", output: { root: "array", rootKey: "data" }, steps: [], checks: [] };
		const data = JSON.parse(JSON.stringify(mappingData(saved, columns, options)));
		expect(validateStructure("sheet", data, { isValidShape, isValidSteps, isValidChecks })).toEqual(data);
	});

	test("is refused when a part can't be checked", () => {
		expect(sheet({}, {})).toBeNull();
		expect(sheet({ steps: [] }, { isValidShape: all.isValidShape })).toBeNull();
		expect(sheet({}, { isValidShape: all.isValidShape })).not.toBeNull();
	});

	test("must name its columns, in groups and combinations too", () => {
		const { column, ...unnamed } = shape[0];
		expect(sheet({}, all, [unnamed])).toBeNull();
		expect(sheet({}, all, [{ kind: "group", children: [unnamed] }])).toBeNull();
		expect(sheet({}, all, [{ kind: "concat", parts: [shape[0], unnamed] }])).toBeNull();
	});
});

test("an unknown kind is refused", () => expect(validateStructure("toString", { shape: [field("a")] })).toBeNull());

describe("opening a link", () => {
	const answer = (status, body) => { global.fetch = jest.fn(async () => ({ status, ok: status < 400, json: async () => body })); };

	test("gives the name and the checked data", async () => {
		answer(200, { name: "Orders", kind: "json", data: { shape: [field("a")], extra: 1 } });
		expect(await fetchStructure("json", TOKEN)).toEqual({ name: "Orders", data: { shape: [field("a")], options: {} } });
		expect(fetch.mock.calls[0][0]).toBe(`/api/shared/${TOKEN}`);
	});

	test("says what went wrong", async () => {
		answer(404); expect(await fetchStructure("json", TOKEN)).toEqual({ error: "gone" });
		answer(429); expect(await fetchStructure("json", TOKEN)).toEqual({ error: "busy" });
		answer(500); expect(await fetchStructure("json", TOKEN)).toEqual({ error: "load" });
		answer(200, null); expect(await fetchStructure("json", TOKEN)).toEqual({ error: "invalid" });
		answer(200, { name: "Orders", kind: "sheet", data: { shape: [field("a")] } });
		expect(await fetchStructure("json", TOKEN)).toEqual({ error: "invalid" });
		global.fetch = jest.fn(async () => { throw new TypeError("offline"); });
		expect(await fetchStructure("json", TOKEN)).toEqual({ error: "load" });
	});

	test("a malformed token makes no request", async () => {
		answer(200, {});
		for (const token of ["", "..", "../mappings?kind=json"]) expect(await fetchStructure("json", token)).toEqual({ error: "gone" });
		expect(fetch).not.toHaveBeenCalled();
	});
});

test("the token leaves the address bar and stays with the tab until it is dismissed", () => {
	window.history.replaceState(null, "", `/json-structure?a=1&structure=${TOKEN}#x`);
	expect(readToken("json")).toEqual({ token: TOKEN, fresh: true });
	keepToken("json", TOKEN);
	expect(window.location.pathname + window.location.search + window.location.hash).toBe("/json-structure?a=1#x");
	expect(readToken("json")).toEqual({ token: TOKEN, fresh: false });
	expect(readToken("sheet").token).toBeNull();
	keepToken("json", null);
	expect(readToken("json").token).toBeNull();
});

test("each kind opens in its page", () => {
	expect(shareLink("https://x.test", "sheet", TOKEN)).toBe(`https://x.test/excel-to-json?structure=${TOKEN}`);
	expect(shareLink("https://x.test", "json", TOKEN)).toBe(`https://x.test/json-structure?structure=${TOKEN}`);
});

test("a fake data structure opens in its page, and only when the page can check it", () => {
	const data = { fields: [{ ...newField("id", "id"), extra: 1 }], settings: { rows: "5" } };
	expect(shareLink("https://x.test", "fake", TOKEN)).toBe(`https://x.test/fake-data?structure=${TOKEN}`);
	expect(validateStructure("fake", data)).toBeNull();
	expect(validateStructure("fake", { fields: [] }, { cleanFake })).toBeNull();
	expect(validateStructure("fake", data, { cleanFake }).fields[0]).not.toHaveProperty("extra");
});
