import {
	EXCEL_MAX_CHARS, announcedTotal, countRepeatedIds, detectPaging, fetchAll, findLists, fitExcel, formatPath, itemsToTable, nextFromHeader,
	parsePath, resolveNext, responseError, retryAfterMs, valueAt, withParam,
} from "./fetchPages";
import { tablesToWorkbook } from "./excelExport";
import * as XLSX from "xlsx";

const URL_ = "https://api.test/list";
const reply = (json, { status = 200, headers = [], ...rest } = {}) => ({ status, headers, body: { json }, ...rest });
const ids = (from, count) => Array.from({ length: count }, (_, i) => ({ id: from + i }));

/** A fake API: handler(URL) -> response, or an Error to throw. Waits are recorded, not slept. */
const run = (handler, options = {}) => {
	const calls = [];
	const waits = [];
	const send = async (request) => {
		calls.push(request);
		const r = await handler(new URL(request.url), calls.length, request);
		if (r instanceof Error) throw r;
		return r;
	};
	const sleep = async (ms) => { if (ms) waits.push(ms); };
	return fetchAll({ url: URL_, send, sleep, ...options }).then((result) => ({ ...result, calls, waits, urls: calls.map((c) => c.url) }));
};
const failure = (code) => Object.assign(new Error(code), { code });
const byPage = (total, size) => (url) => {
	const page = Number(url.searchParams.get("page"));
	return reply(ids((page - 1) * size, Math.max(0, Math.min(size, total - (page - 1) * size))));
};
const PAGE = { type: "page", param: "page", start: 1 };

describe("paths", () => {
	test("keys with dots survive", () => {
		const path = ["meta", "@odata.nextLink", "a\\b"];
		expect(parsePath(formatPath(path))).toEqual(path);
		expect(parsePath("")).toEqual([]);
	});
	test("reads own keys only, and the last entry of a list", () => {
		expect(valueAt({ data: [{ id: 1 }, { id: 2 }] }, ["data", "-1", "id"])).toBe(2);
		expect(valueAt({}, ["constructor"])).toBeUndefined();
		expect(valueAt({}, ["__proto__"])).toBeUndefined();
	});
});

describe("findLists", () => {
	const paths = (json) => findLists(json).map((l) => formatPath(l.path));
	test("root, usual names and nested lists", () => {
		expect(findLists([{ a: 1 }])).toEqual([{ path: [], count: 1 }]);
		expect(paths({ total: 2, results: [{}, {}] })).toEqual(["results"]);
		expect(paths({ data: { items: [{ a: 1 }] } })).toEqual(["data.items"]);
	});
	test("the paging links of Laravel don't win over the data", () => {
		expect(paths({ data: [{ id: 1 }], meta: { links: [{}, {}, {}, {}, {}] } })[0]).toBe("data");
		expect(paths({ products: [{ id: 1 }], links: [{}, {}, {}] })[0]).toBe("products");
	});
	test("lists of simple values and replies without a list", () => {
		expect(paths({ tags: ["a"], name: "x" })).toEqual([]);
		expect(paths("text")).toEqual([]);
		expect(paths({ data: [] })).toEqual(["data"]);
	});
});

describe("detectPaging", () => {
	const detect = (json, url = URL_, listPath = [], headers = []) => detectPaging(reply(json, { headers }), url, listPath);
	test("next URL in the body or in the Link header", () => {
		expect(detect({ next: `${URL_}?page=2`, results: ids(0, 1) }, URL_, ["results"])).toEqual({ type: "link", path: ["next"] });
		expect(detect({ _links: { next: { href: "/list?page=2" } } })).toEqual({ type: "link", path: ["_links", "next", "href"] });
		expect(detect(ids(0, 1), URL_, [], [["Link", `<${URL_}?page=2>; rel="next"`]])).toEqual({ type: "link", path: null });
	});
	test("a next URL on another origin is not chosen when the URL has a page number", () => {
		const headers = [["link", '<http://api.test/list?_page=2>; rel="next"']];
		expect(detect(ids(0, 1), `${URL_}?_page=1&_limit=1`, [], headers)).toEqual({ type: "page", param: "_page", start: 1 });
		expect(detect(ids(0, 1), URL_, [], headers)).toEqual({ type: "link", path: null });
	});
	test("cursors", () => {
		expect(detect({ items: [], nextPageToken: "x" }, URL_, ["items"])).toEqual({ type: "cursor", param: "pageToken", path: ["nextPageToken"] });
		expect(detect({ response_metadata: { next_cursor: "x" } })).toEqual({ type: "cursor", param: "cursor", path: ["response_metadata", "next_cursor"] });
		expect(detect({ object: "list", has_more: true, data: [{ id: "c_1" }] }, URL_, ["data"]))
			.toEqual({ type: "cursor", param: "starting_after", path: ["data", "-1", "id"] });
	});
	test("numbers in the URL, then in the reply", () => {
		expect(detect([], `${URL_}?limit=5&offset=10`)).toEqual({ type: "offset", param: "offset", start: 10 });
		expect(detect({ data: [], meta: { current_page: 1 } }, URL_, ["data"])).toEqual({ type: "page", param: "page", start: 1 });
		expect(detect({ products: [], skip: 0, limit: 30 }, URL_, ["products"])).toEqual({ type: "offset", param: "skip", start: 0 });
		expect(detect({ content: [], number: 0, totalPages: 3 }, URL_, ["content"])).toEqual({ type: "page", param: "page", start: 0 });
		// a date is not an offset
		expect(detect([], `${URL_}?from=2024-01-01`)).toEqual({ type: "none" });
	});
	test("a guess is marked, no sign of paging is none", () => {
		expect(detect({ data: ids(0, 2), total: 9 }, URL_, ["data"])).toEqual({ type: "page", param: "page", start: 1, guess: true });
		expect(detect(ids(0, 2))).toEqual({ type: "none" });
	});
});

describe("small readers", () => {
	test("Link header", () => {
		expect(nextFromHeader('<https://a.b/?x=1,2>; rel="prev", <https://a.b/?x=3,4>; title="t"; rel=next')).toBe("https://a.b/?x=3,4");
		expect(nextFromHeader('<https://a.b/>; rel="last"')).toBeNull();
		expect(nextFromHeader(null)).toBeNull();
	});
	test("withParam only touches its parameter", () => {
		expect(withParam(`${URL_}?$filter=a%20b,c&page=1&x`, "page", 2)).toBe(`${URL_}?$filter=a%20b,c&page=2&x`);
		expect(new URL(withParam(URL_, "cursor", "a+b/=&")).searchParams.get("cursor")).toBe("a+b/=&");
		expect(new URL(withParam(`${URL_}?page%5Bnumber%5D=1`, "page[number]", 2)).searchParams.getAll("page[number]")).toEqual(["2"]);
	});
	test("resolveNext refuses other origins, protocols and credentials", () => {
		expect(resolveNext("?page=2", URL_, URL_)).toEqual({ url: `${URL_}?page=2` });
		for (const other of ["https://evil.test/", "//evil.test/x", "http://api.test/list", "https://api.test:8443/list", "https://api.test.evil.test/"]) {
			expect(resolveNext(other, URL_, URL_)).toEqual({ code: "otherOrigin" });
		}
		for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "https://u:p@api.test/list", "http://"]) {
			expect(resolveNext(bad, URL_, URL_)).toEqual({ code: "badNextUrl" });
		}
	});
	test("Retry-After, totals", () => {
		expect(retryAfterMs("3")).toBe(3000);
		expect(retryAfterMs("Thu, 01 Jan 1970 00:00:10 GMT", 4000)).toBe(6000);
		expect(retryAfterMs(undefined)).toBeNull();
		expect(announcedTotal(reply([], { headers: [["X-Total-Count", "12"]] }), [])).toBe(12);
		expect(announcedTotal(reply({ hits: { total: { value: 5 }, hits: [] } }), ["hits", "hits"])).toBe(5);
		expect(announcedTotal(reply({ count: 2, data: [1, 2] }), ["data"])).toBeNull();
	});
	test("responseError", () => {
		expect(responseError(reply([]))).toBeNull();
		expect(responseError({ status: 200, body: { text: "<html>" } }).code).toBe("notJson");
		expect(responseError(reply([], { truncated: true })).code).toBe("truncated");
		expect(responseError(reply([], { status: 302 })).code).toBe("redirect");
	});
});

describe("fetchAll", () => {
	test("page numbers until an empty page; the headers go with every request", async () => {
		const headers = { Authorization: "Bearer x" };
		const r = await run(byPage(20, 10), { paging: PAGE, headers });
		expect(r).toMatchObject({ stopped: "end", pages: 2 });
		expect(r.items).toEqual(ids(0, 20));
		expect(r.urls).toEqual([1, 2, 3].map((n) => `${URL_}?page=${n}`));
		expect(r.calls.every((c) => c.headers === headers && c.method === "GET")).toBe(true);
	});
	test("a short page is not taken for the last one", async () => {
		const pages = [ids(0, 10), ids(10, 7), ids(17, 10), []];
		const r = await run((url, n) => reply(pages[n - 1]), { paging: PAGE });
		expect(r.items).toHaveLength(27);
		expect(r.stopped).toBe("end");
	});
	test("an API that refuses the page after the last one", async () => {
		const r = await run((url, n) => (n < 3 ? reply(ids(n * 10, 10)) : reply({}, { status: 404 })), { paging: PAGE });
		expect(r).toMatchObject({ stopped: "end", pages: 2 });
		const refused = await run((url, n) => (n < 3 ? reply(ids(n * 10, 10)) : reply({}, { status: 400 })), { paging: PAGE });
		expect(refused).toMatchObject({ stopped: "error", error: { code: "status", status: 400, page: 3 } });
	});
	test("offset moves by what was received, not by what was asked", async () => {
		const r = await run((url) => {
			const from = Number(url.searchParams.get("offset"));
			return reply({ data: ids(from, Math.max(0, Math.min(4, 10 - from))) });
		}, { url: `${URL_}?limit=100&offset=0`, paging: { type: "offset", param: "offset", start: 0 }, listPath: ["data"] });
		expect(r.items).toEqual(ids(0, 10));
		expect(r.stopped).toBe("end");
	});
	test("cursor: an empty page in the middle is not the end", async () => {
		const pages = { "": [ids(0, 2), "a/+"], "a/+": [[], "b"], b: [ids(2, 1), null] };
		const r = await run((url) => {
			const [data, next] = pages[url.searchParams.get("cursor") ?? ""];
			return reply({ data, next });
		}, { paging: { type: "cursor", param: "cursor", path: ["next"] }, listPath: ["data"] });
		expect(r).toMatchObject({ stopped: "end", pages: 3 });
		expect(r.items).toEqual(ids(0, 3));
	});
	test("cursor: empty pages for ever, and the same token again", async () => {
		const paging = { type: "cursor", param: "cursor", path: ["next"] };
		const forever = await run((url, n) => reply({ data: [], next: `t${n}` }), { paging, listPath: ["data"] });
		expect(forever.calls).toHaveLength(3);
		const same = await run((url, n) => reply({ data: ids(n, 1), next: "t" }), { paging, listPath: ["data"] });
		expect(same).toMatchObject({ stopped: "repeated", pages: 2 });
	});
	test("link in the header, relative or absolute", async () => {
		const r = await run((url, n) => reply(ids(n, 1), { headers: n < 3 ? [["link", `<${n === 1 ? "?p=2" : `${URL_}?p=3`}>; rel="next"`]] : [] }), { paging: { type: "link", path: null } });
		expect(r.urls).toEqual([URL_, `${URL_}?p=2`, `${URL_}?p=3`]);
		expect(r.stopped).toBe("end");
	});
	test("the credentials never go to another origin", async () => {
		const r = await run(() => reply({ data: ids(0, 1), next: "https://evil.test/list" }), {
			headers: { Authorization: "secret" }, paging: { type: "link", path: ["next"] }, listPath: ["data"],
		});
		expect(r.urls).toEqual([URL_]);
		expect(r).toMatchObject({ stopped: "error", error: { code: "otherOrigin" }, items: ids(0, 1) });
	});
	test("an API that ignores the parameter", async () => {
		const r = await run(() => reply(ids(0, 5)), { paging: PAGE });
		expect(r).toMatchObject({ stopped: "repeated", pages: 1 });
		expect(r.items).toHaveLength(5);
	});
	test("maxPages, then going on", async () => {
		const first = await run(byPage(30, 10), { paging: PAGE, maxPages: 2 });
		expect(first).toMatchObject({ stopped: "maxPages", pages: 2 });
		const rest = await run(byPage(30, 10), { paging: PAGE, maxPages: 9, resume: first.resume });
		expect(rest).toMatchObject({ stopped: "end", pages: 3 });
		expect(rest.items).toEqual(ids(0, 30));
		expect(first.items).toHaveLength(20);
	});
	test("maxPages on the real last page is not a cut", async () => {
		const r = await run((url, n) => reply({ total: 4, data: ids(n * 2, 2) }), { paging: PAGE, listPath: ["data"], maxPages: 2 });
		expect(r).toMatchObject({ stopped: "end", total: 4 });
	});
	test("maxItems counts what it leaves out", async () => {
		expect(await run(byPage(30, 10), { paging: PAGE, maxItems: 15 })).toMatchObject({ stopped: "maxItems", dropped: 5 });
		expect(await run(byPage(30, 10), { paging: PAGE, maxItems: 20 })).toMatchObject({ stopped: "maxItems", dropped: 0 });
	});
	test("429 and 5xx are tried again", async () => {
		const answers = [reply({}, { status: 429, headers: [["Retry-After", "7"]] }), reply({}, { status: 503 }), reply(ids(0, 1))];
		const progress = [];
		const r = await run((url, n) => answers[n - 1], { onProgress: (p) => progress.push(p) });
		expect(r).toMatchObject({ stopped: "end", waits: [7000, 2000] });
		expect(progress.map((p) => p.waiting)).toEqual([7000, 2000, undefined]);
	});
	test("after three retries the pages read are kept, and the failed one can be read again", async () => {
		const down = await run((url, n) => (n === 1 ? byPage(20, 10)(url) : reply({}, { status: 500 })), { paging: PAGE });
		expect(down).toMatchObject({ stopped: "error", pages: 1, error: { code: "status", status: 500, page: 2 } });
		expect(down.calls).toHaveLength(5);
		const again = await run(byPage(20, 10), { paging: PAGE, resume: down.resume });
		expect(again.urls[0]).toBe(`${URL_}?page=2`);
		expect(again.items).toEqual(ids(0, 20));
	});
	test("a long Retry-After is reported, not waited for", async () => {
		const r = await run(() => reply({}, { status: 429, headers: [["retry-after", "3600"]] }));
		expect(r).toMatchObject({ stopped: "error", waits: [], error: { status: 429, retryAfter: 3_600_000 } });
	});
	test("no answer: at once on the first page, retried later on", async () => {
		expect((await run(() => failure("network"))).calls).toHaveLength(1);
		const r = await run((url, n) => (n === 2 ? failure("timeout") : byPage(20, 10)(url)), { paging: PAGE });
		expect(r).toMatchObject({ stopped: "end", pages: 2 });
		expect((await run((url, n) => (n === 1 ? failure("tooManyRequests") : reply([])))).waits).toEqual([21_000]);
	});
	test("truncated, not JSON, redirect, no list: errors, never a silent end", async () => {
		const second = (response) => run((url, n) => (n === 1 ? reply({ data: ids(0, 2) }) : response), { paging: PAGE, listPath: ["data"] });
		for (const [code, response] of [
			["truncated", { status: 200, headers: [], truncated: true, body: { text: '{"data":[' } }],
			["notJson", { status: 200, headers: [], body: { text: "<html>" } }],
			["redirect", { status: 302, headers: [], body: { text: "" } }],
			["noList", reply({ error: "quota" })],
		]) {
			const r = await second(response);
			expect(r).toMatchObject({ stopped: "error", error: { code } });
			expect(r.items).toHaveLength(2);
		}
	});
	test("stop during a request, and during a real wait", async () => {
		const one = new AbortController();
		const r = await run((url, n) => {
			if (n === 2) { one.abort(); return failure("aborted"); }
			return byPage(30, 10)(url);
		}, { paging: PAGE, signal: one.signal });
		expect(r).toMatchObject({ stopped: "aborted", pages: 1 });

		const two = new AbortController();
		const started = Date.now();
		const waiting = run(() => reply({}, { status: 503, headers: [["retry-after", "60"]] }), {
			signal: two.signal, sleep: undefined, onProgress: () => setTimeout(() => two.abort(), 5),
		});
		expect((await waiting).stopped).toBe("aborted");
		expect(Date.now() - started).toBeLessThan(2000);
	});
	test("has_more: false saves the last request", async () => {
		const r = await run(() => reply({ data: ids(0, 2), has_more: false }), { paging: PAGE, listPath: ["data"] });
		expect(r).toMatchObject({ stopped: "end", pages: 1 });
		expect(r.calls).toHaveLength(1);
	});
	test("items read twice are counted", () => {
		expect(countRepeatedIds([{ id: 1 }, { id: "1" }, { id: 1 }, {}, null, { id: null }])).toBe(1);
	});
});

describe("itemsToTable", () => {
	const names = (t) => t.columns.map((c) => c.name);
	test("flattens, joins, keeps the order and does not touch its input", () => {
		const items = [{ id: 1, address: { city: "Fès" }, tags: ["a", "b"] }, { late: true, id: 2, lines: [{ q: 1 }], tags: [] }];
		const copy = structuredClone(items);
		const t = itemsToTable(items);
		expect(names(t)).toEqual(["id", "address.city", "tags", "late", "lines"]);
		expect(t.rows).toEqual([[1, "Fès", "a, b", null, null], [2, null, null, true, '[{"q":1}]']]);
		expect(items).toEqual(copy);
	});
	test("a missing parent object adds no column, a parent with values does", () => {
		expect(names(itemsToTable([{ a: null }, { a: { b: 1 } }, { a: {} }]))).toEqual(["a.b"]);
		expect(names(itemsToTable([{ a: "x" }, { a: { b: 1 } }]))).toEqual(["a", "a.b"]);
		expect(names(itemsToTable([{ n: null }]))).toEqual(["n"]);
	});
	test("names that collide and names of Object.prototype", () => {
		const t = itemsToTable([JSON.parse('{"a.b":1,"a":{"b":2},"__proto__":3,"constructor":4,"":5}')]);
		expect(names(t)).toEqual(["a.b", "a.b_2", "__proto__", "constructor", "column"]);
		expect(t.rows).toEqual([[1, 2, 3, 4, 5]]);
	});
	test("long numbers stay readable, lost digits are counted", () => {
		const t = itemsToTable([JSON.parse('{"text":"007","safe":1234567890123456,"lost":12345678901234567890,"n":-1.5}')]);
		expect(t.rows).toEqual([["007", "1234567890123456", "12345678901234567000", -1.5]]);
		expect(t.rounded).toBe(1);
	});
	test("values that are not objects", () => {
		const t = itemsToTable([1, null, "x", { id: 1 }]);
		expect(names(t)).toEqual(["value", "id"]);
		expect(t.rows).toEqual([[1, null], [null, null], ["x", null], [null, 1]]);
	});
	test("Excel's limit per cell: cut, counted, and the file can be written", () => {
		const t = itemsToTable([{ a: `${"x".repeat(EXCEL_MAX_CHARS - 1)}😀`, b: "ok" }]);
		const fit = fitExcel(t);
		expect(fit).toMatchObject({ cut: 1, rows: 0, columns: 0 });
		expect(fit.table.rows[0][0]).toHaveLength(EXCEL_MAX_CHARS - 1);
		expect(t.rows[0][0]).toHaveLength(EXCEL_MAX_CHARS + 1);
		expect(() => XLSX.write(tablesToWorkbook([{ name: "data", ...fit.table }]), { type: "buffer" })).not.toThrow();
	});
	test("100,000 items", () => {
		const items = Array.from({ length: 100_000 }, (_, i) => ({ id: i, name: `n${i}`, address: { city: "x", geo: { lat: i, lng: 2 } }, tags: ["a", "b"] }));
		const started = performance.now();
		expect(itemsToTable(items).rows).toHaveLength(100_000);
		expect(performance.now() - started).toBeLessThan(5000);
	});
});
