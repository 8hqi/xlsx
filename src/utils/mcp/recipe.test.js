import { cleanRecipe, holdsSecret, secretArgument, toRecipe } from "./recipe";
import { askAccess } from "./fileHandles";
import { lostColumns, missingSources, openSaved, prepareRun, readRecipe, restoredDestination, savedDestination } from "./replay";
import { toSources } from "./runSource";

const column = (name, path = name, key = false) => ({ name, type: "string", key, source: { kind: "field", path } });
const table = (...columns) => ({ name: "clients", rowsFrom: "", columns });
const LIST = {
	name: "list", annotations: { readOnlyHint: true },
	inputSchema: { properties: { city: { type: "string" }, size: { type: "integer" }, sort: { enum: ["name", "date"] }, cursor: { type: "string" } } },
};
const sources = (tool = {}) => toSources([{ ...LIST, ...tool }], []);
const recipe = (extra = {}) => ({
	...toRecipe({
		url: "https://mcp.example.com/mcp", source: sources()[0], args: { city: "Fès", size: 2, sort: "date" }, via: "server",
		paging: { type: "cursor", param: "cursor", path: ["next"], guess: true }, maxPages: 9, list: { path: ["rows"], count: 3 },
		table: table(column("id", "id", true)), destination: { kind: "file", mode: "new", name: "book.csv" },
	}),
	...extra,
});

describe("a recipe", () => {
	test("is stored and read back unchanged, without anything else", () => {
		const saved = JSON.parse(JSON.stringify(recipe()));
		expect(cleanRecipe(saved)).toEqual(saved);
		expect(cleanRecipe({ ...saved, headers: { Authorization: "x" }, destination: { ...saved.destination, bytes: "x" } })).toEqual(saved);
		expect(cleanRecipe({ ...saved, via: "elsewhere" })).not.toHaveProperty("via");
	});

	test("never holds a key", () => {
		expect(holdsSecret("https://a.example/mcp?api_key=1")).toBe(true);
		expect(cleanRecipe(recipe({ url: "https://a.example/mcp?token=1" }))).toBeNull();
		for (const name of ["api_key", "apiKey", "access_token", "Password", "client-secret"]) expect(secretArgument({ [name]: "x" })).toBe(name);
		expect(secretArgument({ login: { password: "x" } })).toBe("password");
		expect(secretArgument({ key: "name", page_token: "abc", password: "", list: [{ id: 1 }] })).toBeNull();
		expect(secretArgument({ key: "k".repeat(30) })).toBe("key");
		expect(cleanRecipe(recipe({ args: { api_key: "x" } }))).toBeNull();
	});

	test("written by hand is refused", () => {
		const wrong = [
			null, [], {}, { version: 2 }, { url: "http://a.example/mcp" }, { url: "javascript:alert(1)" }, { source: { kind: "shell", name: "x" } }, { args: [] },
			{ maxPages: 0 }, { maxPages: 1e6 }, { paging: { type: "link" } }, { paging: { type: "page", param: "p", start: -1 } }, { list: { path: [1] } }, { table: {} }, { destination: {} },
		];
		for (const patch of wrong) expect(cleanRecipe(patch && Object.keys(patch).length ? recipe(patch) : patch)).toBeNull();
	});
});

describe("the destination of a recipe", () => {
	const value = { fileMode: "append", dbMode: "skip", format: "xlsx", target: "mysql", createTables: false };

	test("nothing chosen", () => {
		expect(savedDestination({ ...value, kind: "file" }, table(column("id")))).toBeNull();
		expect(savedDestination({ ...value, kind: "sheets" }, table(column("id")))).toBeNull();
	});

	test("a file made for the data is kept the same as the data, not added to each time", () => {
		const made = savedDestination({ ...value, kind: "file", file: { name: "a.xlsx", isNew: true, bytes: new Uint8Array() } }, table(column("id")));
		expect(made).toEqual({ kind: "file", mode: "replace", format: "xlsx", name: "a.xlsx" });
		const db = { name: "a.sqlite", isNew: true, tables: [], table: "" };
		expect(savedDestination({ ...value, kind: "sqlite", db }, table(column("id", "id", true)))).toEqual({ kind: "sqlite", mode: "upsert", name: "a.sqlite", table: "clients" });
		expect(savedDestination({ ...value, kind: "sqlite", db }, table(column("id"))).mode).toBe("insert");
	});

	test("an online place is named, and its access is left out", () => {
		const session = { auth: { token: "secret" } };
		const save = (kind, online) => savedDestination({ ...value, kind, online: { ...online, session } }, table(column("id")), ["google", "postgres"]);
		expect(save("google", { id: "3", name: "Shop", spreadsheet: "abc", tab: "May", mode: "new" })).toEqual({ kind: "google", mode: "new", name: "Shop", id: "abc", sheet: "May" });
		expect(save("postgres", { id: "1|public.orders", name: "orders", schema: "public", mode: "upsert" })).toEqual({ kind: "postgres", mode: "upsert", name: "orders", target: "public", table: "orders" });
	});

	test("goes back to the form; what is not known is left as it is", () => {
		expect(restoredDestination(savedDestination({ ...value, kind: "script" }, table()))).toEqual({ kind: "script", dbMode: "skip", target: "mysql", createTables: false });
		expect(restoredDestination({ kind: "file", mode: "erase", format: "exe" })).toEqual({ kind: "file", file: null });
		expect(restoredDestination({ kind: "script", target: "constructor" })).toEqual({ kind: "script" });
		expect(restoredDestination({ kind: "sheets" })).toBeNull();
		expect(restoredDestination({ kind: "sheets", id: "1" }, ["sheets"])).toEqual({ kind: "sheets", online: null, restore: { kind: "sheets", id: "1" } });
	});

	test("a file opened again", async () => {
		const { patch, note } = await openSaved({ kind: "file" }, { name: "a.csv", bytes: new TextEncoder().encode("id\n1\n"), handle: {} });
		expect(patch.file.info.columns.map((c) => c.name)).toEqual(["id"]);
		expect(note).toBeNull();
		await expect(openSaved({ kind: "file" }, { name: "a.pdf", bytes: new Uint8Array(1) })).rejects.toMatchObject({ code: "format" });
	});
});

describe("the tool of a recipe", () => {
	test("is found and its form filled", () => {
		const found = prepareRun(recipe(), sources());
		expect(found).toMatchObject({ values: { city: "Fès", size: "2", sort: '"date"', cursor: "" }, args: { city: "Fès", size: 2, sort: "date" }, careful: false });
		expect(found.problem).toBeUndefined();
	});

	test("may change data unless the server says that it only reads", () => {
		for (const annotations of [undefined, { readOnlyHint: false }]) expect(prepareRun(recipe(), sources({ annotations })).careful).toBe(true);
	});

	test("what is no longer there is named", () => {
		expect(prepareRun(recipe(), sources({ name: "other" })).problem).toEqual({ code: "toolGone", names: ["list"] });
		const { city, size, sort, cursor } = LIST.inputSchema.properties;
		const has = (properties, required) => prepareRun(recipe(), sources({ inputSchema: { properties, required } })).problem;
		expect(has({ size, sort, cursor })).toEqual({ code: "argsGone", names: ["city"] });
		expect(has({ city, size, sort })).toEqual({ code: "argsGone", names: ["cursor"] });
		expect(has({ city, size, sort: { enum: ["name"] }, cursor })).toEqual({ code: "argsRefused", names: ["sort"] });
		expect(has({ city: { type: "integer" }, size, sort, cursor, shop: { type: "string" } }, ["shop"])).toEqual({ code: "argsRefused", names: ["shop", "city"] });
	});
});

describe("reading a recipe", () => {
	const reply = (json) => ({ content: [{ type: "text", text: JSON.stringify(json) }] });
	const read = async (call, saved = recipe()) => readRecipe({ recipe: saved, prepared: prepareRun(saved, sources()), call, delayMs: 0 });

	test("reads every page, and runs the tool once for each", async () => {
		const pages = { undefined: { rows: [{ id: 1 }], next: "b" }, b: { rows: [{ id: 2 }] } };
		const call = jest.fn(async (_source, args) => reply(pages[args.cursor]));
		const { done, run, listGone } = await read(call);
		expect(done.items).toEqual([{ id: 1 }, { id: 2 }]);
		expect(call).toHaveBeenCalledTimes(2);
		expect(run.source).toMatchObject({ path: ["rows"] });
		expect(listGone).toBe(false);
	});

	test("an empty list is not a lost one", async () => {
		expect(await read(async () => reply({ rows: [] }))).toMatchObject({ listGone: false, done: { items: [] } });
		expect(await read(async () => reply({ clients: [{ id: 1 }] }))).toMatchObject({ listGone: true, done: { error: { code: "noList" } } });
	});

	test("an error is given as it was thrown", async () => {
		const { done, run } = await read(async () => { throw Object.assign(new Error("No"), { code: "toolError", text: "words" }); });
		expect(done.error).toMatchObject({ code: "toolError", text: "words" });
		expect(run).toBeNull();
	});
});

describe("the structure of a recipe", () => {
	test("columns that find nothing", () => {
		const items = [{ id: 1, city: null }, { id: 2, lines: [{ sku: "a" }] }];
		expect(missingSources(table(column("id"), column("city"), column("Town", "address.town"), { ...column("x"), source: { kind: "const", value: "1" } }), items))
			.toEqual([{ column: "Town", path: "address.town" }]);
		expect(missingSources({ ...table(column("sku"), { ...column("order"), source: { kind: "parent", path: "id" } }), rowsFrom: "lines" }, items)).toEqual([]);
		expect(missingSources({ ...table(column("sku")), rowsFrom: "gone" }, items)).toEqual([{ column: "clients", path: "gone" }]);
	});

	test("columns and keys the file does not have any more", () => {
		const saved = table(column("Email", "email", true), column("Total"));
		expect(lostColumns(saved, table(column("email", "email", true), column("Total")))).toEqual({ gone: [], keys: null });
		expect(lostColumns(saved, table(column("Email"), column("ID", "id", true)))).toEqual({ gone: ["Total"], keys: ["Email"] });
	});
});

test("access to a file is asked for only when it is not given yet", async () => {
	const handle = (now, then) => ({ queryPermission: async () => now, requestPermission: jest.fn(then) });
	const given = handle("granted");
	expect(await askAccess(given)).toBe(true);
	expect(given.requestPermission).not.toHaveBeenCalled();
	expect(await askAccess(handle("prompt", async () => "granted"))).toBe(true);
	expect(await askAccess(handle("prompt", async () => "denied"))).toBe(false);
	// the click was too long ago
	expect(await askAccess(handle("prompt", async () => { throw new DOMException("", "SecurityError"); }))).toBe(false);
});
