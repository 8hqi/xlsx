import { columnLetters, createSheetsClient, tabName, toCells } from "./googleSheets";

/** A spreadsheet as the Sheets API shows it. Only the documented behaviour that the client uses; it is not Google. */
function fakeGoogle({ grid = [], rows = 1000, columns = 3, name = "Data's" } = {}) {
	const book = { grid: grid.map((r) => [...r]), rows, columns, name };
	const log = [];
	const troubles = []; // (call) => a response, "drop" (done, but no answer), "lose" (not done, no answer), or undefined
	const blank = (v) => v === undefined || v === null || v === "";
	const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
	const cells = (range) => {
		const [, a, r1, b, r2] = /^'(?:[^']|'')+'!([A-Z]*)(\d*):([A-Z]*)(\d*)$/.exec(range);
		const col = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
		return { left: a ? col(a) - 1 : 0, right: b ? col(b) : Infinity, top: r1 ? r1 - 1 : 0, bottom: r2 ? Number(r2) : Infinity };
	};
	const put = (top, left, values) => values.forEach((row, i) => {
		if (top + i >= book.rows) throw Error("exceeds grid limits");
		const line = (book.grid[top + i] ??= []);
		row.forEach((v, j) => { if (v !== null) line[left + j] = v; });
	});
	const act = (method, url, body) => {
		const { pathname, searchParams } = new URL(url);
		if (pathname === "/v4/spreadsheets") {
			Object.assign(book, { name: body.sheets[0].properties.title, rows: 2, columns: body.sheets[0].properties.gridProperties.columnCount, grid: [], made: body.properties.title });
			return { spreadsheetId: "new-id", sheets: [{ properties: { title: book.name } }] };
		}
		const [, action] = /:(append|clear|batchUpdate)$/.exec(pathname) ?? [];
		if (action === "batchUpdate") { book.rows += body.requests[0].appendDimension.length; return {}; }
		if (!pathname.includes("/values/")) return { properties: { title: "Book" }, sheets: [{ properties: { sheetId: 7, title: book.name, sheetType: "GRID", gridProperties: { rowCount: book.rows, columnCount: book.columns } } }] };
		const range = decodeURIComponent(pathname.split("/values/")[1]).replace(/:(append|clear)$/, "");
		expect(range.startsWith(`'${book.name.replace(/'/g, "''")}'!`)).toBe(true);
		const box = cells(range);
		if (method !== "GET" && action !== "clear") expect(searchParams.get("valueInputOption")).toBe("RAW");
		if (action === "append") {
			let end = Math.min(book.grid.length, box.bottom);
			while (end > 0 && (book.grid[end - 1] ?? []).every(blank)) end--;
			while (end < book.grid.length && !(book.grid[end] ?? []).every(blank)) end++;
			book.grid.splice(end, 0, ...body.values.map(() => []));
			book.rows += body.values.length;
			put(end, 0, body.values);
			return { updates: { updatedRange: `'x'!A${end + 1}:C${end + body.values.length}` } };
		}
		if (action === "clear") {
			for (let i = box.top; i < Math.min(box.bottom, book.grid.length); i++) book.grid[i] = (book.grid[i] ?? []).map((v, j) => (j >= box.left && j < box.right ? "" : v));
			return {};
		}
		if (method === "PUT") { put(box.top, box.left, body.values); return {}; }
		const values = book.grid.slice(box.top, box.bottom).map((r) => {
			const row = Array.from(r ?? [], (v) => v ?? "").slice(box.left, box.right);
			while (row.length && blank(row.at(-1))) row.pop();
			return row;
		});
		while (values.length && !values.at(-1).length) values.pop();
		return values.length ? { values } : {};
	};
	const fetch = async (url, { method, body, headers }) => {
		const call = { method, url, body: body && JSON.parse(body), kind: /:(append|clear|batchUpdate)/.exec(url)?.[1] ?? method, headers };
		log.push(call);
		const trouble = troubles[0]?.(call);
		if (trouble) troubles.shift();
		if (trouble === "lose") throw new TypeError("Failed to fetch");
		if (trouble && trouble !== "drop") return trouble;
		const reply = act(method, url, call.body);
		if (trouble === "drop") throw new TypeError("Failed to fetch");
		return json(200, reply);
	};
	const waits = [];
	const client = createSheetsClient({ getToken: () => "t0ken", fetch, wait: async (ms) => { waits.push(ms); } });
	return { book, log, troubles, waits, client, json, filled: () => book.grid.map((r) => Array.from(r, (v) => v ?? "")).filter((r) => !r.every(blank)) };
}
const HEADER = ["id", "name", "n"];
const write = (g, options) => g.client.write({ id: "a/b", tab: g.book.name, columns: HEADER, mode: "append", progress: { written: 0 }, ...options });
const on = (kind, answer) => (call) => (call.kind === kind ? answer : undefined);

test("names and values", () => {
	expect([1, 26, 27, 703].map(columnLetters)).toEqual(["A", "Z", "AA", "AAA"]);
	expect(tabName(" a\nb ")).toBe("a b");
	expect(tabName(" ")).toBe("Data");
	expect(toCells([[1, null, { a: 1 }], [null, "", undefined], ["x".repeat(50_001), NaN, true]]))
		.toEqual({ cells: [[1, null, '{"a":1}'], ["x".repeat(50_000), null, true]], cut: 1, empty: 1 });
});

test("a new spreadsheet: header, then rows, and the token only in a header", async () => {
	const g = fakeGoogle();
	const made = await g.client.create("My list", "Clients", 3);
	expect(made).toEqual({ id: "new-id", tab: "Clients" });
	await write(g, { cells: [[1, "=1+1", null], [2, null, 5]] });
	expect(g.filled()).toEqual([HEADER, [1, "=1+1"], [2, "", 5]]);
	expect(g.log.every((c) => c.headers.Authorization === "Bearer t0ken" && !c.url.includes("t0ken"))).toBe(true);
});

test("the columns of a tab and their types", async () => {
	const g = fakeGoogle({ grid: [["id", "when", 2024], [1, "2024-01-02", ""], [1.5, "", true]] });
	expect(await g.client.readColumns("x", g.book.name)).toEqual([{ name: "id", type: "float" }, { name: "when", type: "date" }, { name: "2024", type: "boolean" }]);
	expect(await fakeGoogle().client.readColumns("x", "Data's")).toEqual([]);
});

test("rows are added under the others, in several requests", async () => {
	const g = fakeGoogle({ grid: [HEADER, [0, "old", 0]] });
	const cells = Array.from({ length: 4500 }, (_, i) => [i + 1, "a", i]);
	const seen = [];
	await write(g, { cells, onProgress: (n) => seen.push(n) });
	expect(g.filled()).toEqual([HEADER, [0, "old", 0], ...cells]);
	expect(seen).toEqual([2000, 4000, 4500]);
});

test("changed columns, a full spreadsheet, a table that isn't ours: nothing is sent", async () => {
	for (const [grid, code, size] of [[[["id", "other", "n"]], "changed"], [[[], ["x"]], "changed"], [[HEADER], "sheetFull", { rows: 3_333_334 }], [[HEADER, [1], [], ["", "note"]], "layout"]]) {
		const g = fakeGoogle({ grid, ...size });
		await expect(write(g, { cells: [[1, "a", 2]] })).rejects.toMatchObject({ code });
		expect(g.log.every((c) => c.method === "GET")).toBe(true);
	}
});

test("too many requests: waits, then goes on", async () => {
	const g = fakeGoogle({ grid: [HEADER] });
	g.troubles.push(on("append", g.json(429, {})), on("append", g.json(429, {})));
	await write(g, { cells: [[1, "a", 2]] });
	expect(g.filled()).toEqual([HEADER, [1, "a", 2]]);
	expect(g.waits[1]).toBeGreaterThanOrEqual(2000);
});

test("no answer to an append: it is looked for before being sent again", async () => {
	for (const trouble of ["drop", "lose"]) {
		const g = fakeGoogle({ grid: [HEADER, [0, "old", 0]] });
		const cells = Array.from({ length: 2500 }, (_, i) => [i + 1, null, i]);
		g.troubles.push(on("append", trouble));
		await write(g, { cells });
		expect(g.filled()).toHaveLength(2502);
		expect(g.log.filter((c) => c.kind === "append")).toHaveLength(trouble === "drop" ? 2 : 3);
	}
});

test("no answer, and no way to look: stopped, told honestly, and continued later without a double", async () => {
	const g = fakeGoogle({ grid: [HEADER] });
	const cells = Array.from({ length: 5000 }, (_, i) => [i + 1, "a", i]);
	const progress = { written: 0 };
	g.troubles.push((c) => (c.kind === "append" && c.body.values[0][0] === 2001 ? "drop" : undefined), ...Array(4).fill(on("GET", "lose")));
	await expect(write(g, { cells, progress })).rejects.toMatchObject({ code: "unsure" });
	expect(progress).toMatchObject({ written: 2000, doubt: true });
	await write(g, { cells, progress });
	expect(g.filled()).toEqual([HEADER, ...cells]);
});

test("someone else wrote where the rows were expected: never sent twice", async () => {
	const g = fakeGoogle({ grid: [HEADER] });
	g.troubles.push((c) => { if (c.kind !== "append") return undefined; g.book.grid.push([9, "other", 9]); return "lose"; });
	await expect(write(g, { cells: [[1, "a", 2]] })).rejects.toMatchObject({ code: "unsure" });
	expect(g.log.filter((c) => c.kind === "append")).toHaveLength(1);
});

test("the access ends in the middle: the rest is written after signing in again", async () => {
	const g = fakeGoogle({ grid: [HEADER] });
	const cells = Array.from({ length: 2500 }, (_, i) => [i + 1, "a", i]);
	const progress = { written: 0 };
	g.troubles.push((c) => (c.kind === "append" && c.body.values[0][0] === 2001 ? g.json(401, {}) : undefined));
	await expect(write(g, { cells, progress })).rejects.toMatchObject({ code: "expired" });
	expect(progress.written).toBe(2000);
	await write(g, { cells, progress });
	expect(g.filled()).toEqual([HEADER, ...cells]);
});

test("replacing: old values go, the grid grows when needed", async () => {
	const g = fakeGoogle({ grid: [HEADER, [1, "a", 1], [2, "b", 2], [3, "c", 3]], rows: 4 });
	await write(g, { mode: "replace", cells: [[8, null, 9]] });
	expect(g.filled()).toEqual([HEADER, [8, "", 9]]);
	const cells = Array.from({ length: 2100 }, (_, i) => [i + 1, "z", i]);
	g.troubles.push(on("batchUpdate", "drop"), on("PUT", "drop"));
	await write(g, { mode: "replace", cells });
	expect(g.filled()).toEqual([HEADER, ...cells]);
	expect(g.book.rows).toBe(2101);
});

test("what Google refuses", async () => {
	const g = fakeGoogle();
	for (const [status, error, code] of [[401, {}, "expired"], [403, { details: [{ reason: "SERVICE_DISABLED" }] }, "apiOff"], [403, {}, "refused"], [404, {}, "gone"], [400, { message: "Bad" }, "google"]]) {
		g.troubles.push(() => g.json(status, { error }));
		await expect(g.client.tabsOf("x")).rejects.toMatchObject({ code });
	}
	g.troubles.push(() => g.json(503, {}));
	await expect(g.client.create("a", "b", 1)).rejects.toMatchObject({ code: "unsure" });
	expect(g.book.made).toBeUndefined();
});
