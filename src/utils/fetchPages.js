// Reading every page of a list from an API, and turning its items into a table.
// Nothing here sends a request itself: `send` is given by the caller (performRequest in sendRequest.js).
//
// A path is a list of keys: ["data", "items"]. "-1" is the last entry of a list: ["data", "-1", "id"].
// Paging is one of:
//   { type: "none" }
//   { type: "page", param, start }     ?page=1, ?page=2...
//   { type: "offset", param, start }   ?offset=0, then + the number of items received
//   { type: "cursor", param, path }    the value found at path in the reply is sent back in param
//   { type: "link", path }             the reply gives the next URL at path, or in its Link header (path null)

import { isPlainObject } from "./jsonGraph";
import { makeColumns } from "./table";

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** Value at a path, undefined when there is none. */
export function valueAt(value, path) {
	let v = value;
	for (const key of path) {
		if (Array.isArray(v)) v = key === "-1" ? v[v.length - 1] : /^\d+$/.test(key) ? v[Number(key)] : undefined;
		else if (isPlainObject(v) && has(v, key)) v = v[key];
		else return undefined;
	}
	return v;
}

/** ["meta", "a.b"] -> "meta.a\.b": a dot inside a key is escaped */
export const formatPath = (path) => path.map((key) => key.replace(/[\\.]/g, "\\$&")).join(".");

/** The opposite of formatPath; "" -> [] */
export function parsePath(text) {
	const source = String(text ?? "").trim();
	if (!source) return [];
	const path = [""];
	for (let i = 0; i < source.length; i++) {
		if (source[i] === "\\" && i + 1 < source.length) path[path.length - 1] += source[++i];
		else if (source[i] === ".") path.push("");
		else path[path.length - 1] += source[i];
	}
	return path;
}

// ------------------------------------------------------------------ finding the list

const LIST_NAMES = new Set([
	"data", "items", "results", "result", "records", "rows", "entries", "list", "content", "value", "values",
	"hits", "docs", "documents", "features", "objects", "elements", "edges", "nodes",
]);
// lists that come next to the real one
const SIDE_NAMES = new Set([
	"links", "_links", "errors", "warnings", "messages", "included", "includes", "facets", "aggregations", "filters", "sort", "sorts",
]);
const LIST_DEPTH = 4;

/**
 * Lists of objects in a reply, the most likely first.
 * An empty list is a candidate too when its name is a usual one (or when it is the whole reply).
 * @returns {{ path: string[], count: number }[]}
 */
export function findLists(json) {
	if (Array.isArray(json)) return [{ path: [], count: json.length }];
	const found = [];
	const visit = (obj, path) => {
		for (const [key, value] of Object.entries(obj)) {
			const here = [...path, key];
			if (Array.isArray(value)) {
				if (value.some(isPlainObject) || (value.length === 0 && LIST_NAMES.has(key))) {
					let score = Math.min(20, 3 * Math.log2(value.length + 1)) - 15 * here.length;
					if (LIST_NAMES.has(key)) score += 30;
					if (here.some((k) => SIDE_NAMES.has(k))) score -= 100;
					if (value.length === 0) score -= 50;
					found.push({ path: here, count: value.length, score });
				}
			} else if (isPlainObject(value) && here.length < LIST_DEPTH) {
				visit(value, here);
			}
		}
	};
	if (isPlainObject(json)) visit(json, []);
	return found.sort((a, b) => b.score - a.score).map(({ path, count }) => ({ path, count }));
}

// ------------------------------------------------------------------ reading what a reply says about paging

// where APIs put the paging information, next to the list or above it
const PLACES = [
	"meta", "metadata", "_metadata", "pagination", "paging", "pager", "pageInfo", "page_info", "page", "info",
	"links", "_links", "cursor", "cursors", "response_metadata",
];

/** Objects that may hold paging information: [{ path, value }] */
function pagingPlaces(json, listPath) {
	const places = [];
	for (let depth = 0; depth <= listPath.length; depth++) {
		const path = listPath.slice(0, depth);
		const here = valueAt(json, path);
		if (!isPlainObject(here)) continue;
		places.push({ path, value: here });
		for (const name of PLACES) {
			if (!has(here, name) || !isPlainObject(here[name])) continue;
			places.push({ path: [...path, name], value: here[name] });
			for (const inner of PLACES) {
				const deeper = here[name];
				if (has(deeper, inner) && isPlainObject(deeper[inner])) places.push({ path: [...path, name, inner], value: deeper[inner] });
			}
		}
	}
	return places;
}

/** First key of `keys` whose value passes `accept`: { path, key, value, place } */
function findKey(places, keys, accept) {
	for (const { path, value: place } of places) {
		for (const key of keys) {
			if (has(place, key) && accept(place[key], place)) return { path: [...path, key], key, value: place[key], place };
		}
	}
	return null;
}

const headerOf = (response, name) => {
	const values = (response.headers ?? []).filter(([k]) => k.toLowerCase() === name).map(([, v]) => v);
	return values.length ? values.join(", ") : null;
};

/** Link header -> the URL of rel="next", or null */
export function nextFromHeader(header) {
	for (const [, url, params] of String(header ?? "").matchAll(/<([^>]*)>([^<]*)/g)) {
		const rel = /;\s*rel\s*=\s*(?:"([^"]*)"|([^\s;,"]+))/i.exec(params);
		if (rel && (rel[1] ?? rel[2]).toLowerCase().split(/\s+/).includes("next")) return url;
	}
	return null;
}

const NEXT_URL_KEYS = [
	"next", "next_page_url", "nextPageUrl", "next_url", "nextUrl", "nextLink", "next_link", "@odata.nextLink", "odata.nextLink", "next_page", "nextPage",
];
const looksLikeUrl = (v) => typeof v === "string" && /^(https?:\/\/|\/|\?)/i.test(v);

// name in the reply -> name of the parameter it is usually sent back in
const CURSOR_KEYS = new Map([
	["next_cursor", "cursor"], ["nextCursor", "cursor"], ["next_page_token", "page_token"], ["nextPageToken", "pageToken"],
	["next_token", "next_token"], ["nextToken", "nextToken"], ["continuation_token", "continuation_token"],
	["continuationToken", "continuationToken"], ["continue", "continue"], ["endCursor", "after"], ["end_cursor", "after"],
	["after", "after"], ["next", "cursor"], ["next_page", "page"], ["nextPage", "page"], ["offset", "offset"], ["cursor", "cursor"],
]);
const CURSOR_PARAMS = new Set([
	"cursor", "after", "page_token", "pageToken", "next_token", "nextToken", "pagination_token", "start_cursor", "starting_after",
	"continuation_token", "continuationToken", "continue",
]);

const PAGE_PARAMS = new Set([
	"page", "_page", "p", "paged", "pageNumber", "page_number", "pageNo", "page_no", "pageno", "pageIndex", "page_index", "currentPage",
	"current_page", "page[number]",
]);
const OFFSET_PARAMS = new Set(["offset", "_offset", "skip", "$skip", "start", "_start", "startAt", "startIndex", "from", "page[offset]"]);
// size parameter -> paging parameter that usually goes with it
const SIZE_PARAMS = new Map([
	["_limit", ["page", "_page"]], ["per_page", ["page", "page"]], ["perPage", ["page", "page"]], ["page_size", ["page", "page"]],
	["pageSize", ["page", "page"]], ["size", ["page", "page"]], ["page[size]", ["page", "page[number]"]],
	["limit", ["offset", "offset"]], ["take", ["offset", "skip"]], ["$top", ["offset", "$skip"]], ["maxResults", ["offset", "startAt"]],
]);

const TOTAL_KEYS = [
	"total", "total_count", "totalCount", "totalElements", "total_results", "totalResults", "total_items", "totalItems", "totalRecords", "@odata.count",
];
const MORE_KEYS = ["has_more", "hasMore", "has_next", "hasNext", "hasNextPage", "has_next_page"];

const isCount = (v) => Number.isInteger(v) && v >= 0;

/** Number of items the API announces for the whole list, or null. */
export function announcedTotal(response, listPath) {
	for (const name of ["x-total-count", "x-wp-total", "x-total"]) {
		const value = headerOf(response, name);
		if (value !== null && /^\d+$/.test(value.trim())) return Number(value);
	}
	const json = response.body?.json;
	const places = pagingPlaces(json, listPath);
	const found = findKey(places, TOTAL_KEYS, (v) => isCount(v) || (isPlainObject(v) && isCount(v.value)));
	if (found) return isCount(found.value) ? found.value : found.value.value;
	// "count" is the total for some APIs, the size of the page for others
	const list = valueAt(json, listPath);
	return findKey(places, ["count"], (v) => isCount(v) && Array.isArray(list) && v > list.length)?.value ?? null;
}

const decode = (text) => {
	try {
		return decodeURIComponent(text.replace(/\+/g, " "));
	} catch {
		return text;
	}
};

const queryOf = (url) => [...new URL(url).searchParams];

/** Sets one parameter and leaves the rest of the URL exactly as it was written. */
export function withParam(url, name, value) {
	const target = new URL(url);
	const pair = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
	const parts = target.search.slice(1).split("&").filter(Boolean);
	const out = [];
	let done = false;
	for (const part of parts) {
		if (decode(part.split("=")[0]) !== name) out.push(part);
		else if (!done) {
			out.push(pair);
			done = true;
		}
	}
	if (!done) out.push(pair);
	target.search = `?${out.join("&")}`;
	return target.toString();
}

/**
 * The next URL given by a reply. The headers hold credentials: they only go to the origin the user typed.
 * @returns {{ url: string } | { code: "badNextUrl" | "otherOrigin" }}
 */
export function resolveNext(next, currentUrl, firstUrl) {
	let target;
	try {
		target = new URL(next, currentUrl);
	} catch {
		return { code: "badNextUrl" };
	}
	if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) return { code: "badNextUrl" };
	if (target.origin !== new URL(firstUrl).origin) return { code: "otherOrigin" };
	target.hash = "";
	return { url: target.toString() };
}

// "next": "https://..." or "next": { "href": "https://..." }
const linkPath = (found) => (isPlainObject(found.value) ? [...found.path, looksLikeUrl(found.value.href) ? "href" : "url"] : found.path);
const holdsUrl = (v) => looksLikeUrl(v) || (isPlainObject(v) && (looksLikeUrl(v.href) || looksLikeUrl(v.url)));

/**
 * How the API seems to split its list, from its first reply. A suggestion: the user can change it.
 * `guess: true` when nothing in the reply or the URL names the parameter.
 */
export function detectPaging(response, url, listPath = []) {
	const json = response.body?.json;
	const places = pagingPlaces(json, listPath);
	const query = queryOf(url);
	const numbered = (names) => query.find(([k, v]) => names.has(k) && /^\d{1,9}$/.test(v));

	// 1. a next URL
	const links = [];
	const inBody = findKey(places, NEXT_URL_KEYS, holdsUrl);
	if (inBody) links.push({ type: "link", path: linkPath(inBody) });
	const inHeader = nextFromHeader(headerOf(response, "link"));
	if (inHeader) links.push({ type: "link", path: null });
	const usable = links.find(({ path }) => resolveNext(path ? valueAt(json, path) : inHeader, url, url).url);
	if (usable) return usable;

	// 2. a token to send back
	const cursor = findKey(places, [...CURSOR_KEYS.keys()], (v) => typeof v === "string" && v !== "" && !looksLikeUrl(v))
		?? findKey(places, ["next_cursor", "nextCursor"], (v) => typeof v === "number");
	if (cursor) {
		return { type: "cursor", param: query.find(([k]) => CURSOR_PARAMS.has(k))?.[0] ?? CURSOR_KEYS.get(cursor.key), path: cursor.path };
	}

	// 3. a number in the URL
	const page = numbered(PAGE_PARAMS);
	if (page) return { type: "page", param: page[0], start: Number(page[1]) };
	const offset = numbered(OFFSET_PARAMS);
	if (offset) return { type: "offset", param: offset[0], start: Number(offset[1]) };

	// 4. a number in the reply
	const current = findKey(places, ["current_page", "currentPage", "page", "pageNumber", "page_number"], isCount)
		?? findKey(places, ["number"], (v, place) => isCount(v) && (has(place, "totalPages") || has(place, "total_pages")));
	if (current) {
		return { type: "page", param: ["pageNumber", "page_number"].includes(current.key) ? current.key : "page", start: current.value };
	}
	const from = findKey(places, ["offset", "skip", "startAt"], isCount);
	if (from) return { type: "offset", param: from.key, start: from.value };

	// 5. Stripe: the id of the last item is the cursor
	const list = valueAt(json, listPath);
	const lastId = valueAt(list, ["-1", "id"]);
	if (isPlainObject(json) && json.object === "list" && json.has_more === true && typeof lastId === "string") {
		return { type: "cursor", param: "starting_after", path: [...listPath, "-1", "id"] };
	}

	// 6. a next URL that can't be followed: suggested all the same, so that the reason is shown
	if (links.length) return links[0];

	// 7. there is more, but nothing says how to ask for it
	const count = Array.isArray(list) ? list.length : 0;
	const size = query.find(([k]) => SIZE_PARAMS.has(k));
	const total = announcedTotal(response, listPath);
	const more = findKey(places, MORE_KEYS, (v) => v === true);
	if (count > 0 && (more || (total !== null ? total > count : size && Number(size[1]) === count))) {
		const [type, param] = SIZE_PARAMS.get(size?.[0]) ?? ["page", "page"];
		return { type, param, start: type === "page" ? 1 : 0, guess: true };
	}
	return { type: "none" };
}

// ------------------------------------------------------------------ fetching

const RETRIES = 3;
const MAX_WAIT = 120_000;
// the MCP Data Kit server counts requests per minute: three waits cover a whole minute
const SERVER_LIMIT_WAIT = 21_000;
// APIs with a cursor may send an empty page in the middle of a list, but not go on for ever
const EMPTY_PAGES = 3;

/** Resolves after `ms`, or as soon as the signal is aborted. */
const wait = (ms, signal) => new Promise((resolve) => {
	if (signal?.aborted || !(ms > 0)) return resolve();
	const finish = () => {
		clearTimeout(timer);
		signal?.removeEventListener("abort", finish);
		resolve();
	};
	const timer = setTimeout(finish, ms);
	signal?.addEventListener("abort", finish);
});

/** Retry-After (seconds or a date) -> milliseconds, or null */
export function retryAfterMs(value, now = Date.now()) {
	const text = String(value ?? "").trim();
	if (/^\d+$/.test(text)) return Number(text) * 1000;
	const date = text ? Date.parse(text) : NaN;
	return Number.isNaN(date) ? null : Math.max(0, date - now);
}

/** What keeps a reply from being read, or null: { code: "status" | "redirect" | "truncated" | "notJson", status } */
export function responseError(response) {
	const { status } = response;
	if (status >= 400) return { code: "status", status };
	if (status >= 300) return { code: "redirect", status };
	if (response.truncated) return { code: "truncated", status };
	if (status !== 204 && response.body?.json === undefined) return { code: "notJson", status };
	return null;
}

/** Milliseconds before trying again, or null when it is no use. */
function retryDelay(error, response, attempt, started) {
	const backoff = 1000 * 2 ** attempt;
	if (error.code === "tooManyRequests") return SERVER_LIMIT_WAIT;
	// the first request fails this way when the URL is wrong or the API refuses browsers: say so at once
	if (["network", "timeout", "unreachable"].includes(error.code)) return started ? backoff : null;
	if (error.code !== "status" || !(error.status === 429 || error.status >= 500)) return null;
	const asked = error.retryAfter ?? retryAfterMs(headerOf(response, "retry-after"));
	if (asked === null) return backoff;
	return asked <= MAX_WAIT ? Math.max(asked, 250) : null;
}

const firstRequest = (url, paging) =>
	paging.type === "page" || paging.type === "offset"
		? { url: withParam(url, paging.param, paging.start), value: paging.start }
		: { url };

/** The request after this one: { url, value? }, null when the list is over, or { code } */
function nextRequest({ paging, at, response, count, firstUrl }) {
	const json = response.body?.json;
	if (paging.type === "page" || paging.type === "offset") {
		const value = at.value + (paging.type === "page" ? 1 : count);
		return { url: withParam(firstUrl, paging.param, value), value };
	}
	if (paging.type === "cursor") {
		const token = valueAt(json, paging.path);
		if (token === undefined || token === null || token === "" || token === false) return null;
		if (typeof token === "object" || token === true) return { code: "badCursor" };
		return { url: withParam(firstUrl, paging.param, token) };
	}
	if (paging.type === "link") {
		const next = paging.path?.length ? valueAt(json, paging.path) : nextFromHeader(headerOf(response, "link"));
		if (next === undefined || next === null || next === "" || next === false) return null;
		return typeof next === "string" ? resolveNext(next, at.url, firstUrl) : { code: "badNextUrl" };
	}
	return null;
}

/**
 * Reads the pages one after the other.
 * send({ method, url, headers, signal }) resolves to a response of performRequest or throws { code }.
 * onProgress({ pages, items, total, waiting? }): waiting is the time in ms before a request is tried again.
 * resume: the `resume` of a previous result, to go on from the page that was not read (maxPages counts all the pages).
 *
 * stopped:
 *   end        the list is complete as far as the API says
 *   repeated   the API sent the same page again (it ignores the parameter); the copy is not kept
 *   maxPages, maxItems (dropped: items of the last page left out), aborted
 *   error      error: { code, status?, page, retryAfter? }; the pages read before are kept
 * @returns {Promise<{ items: any[], pages: number, total: number|null, stopped: string, error?: object, dropped?: number, resume?: object }>}
 */
export async function fetchAll({
	url, headers = {}, paging = { type: "none" }, listPath = [], maxPages = 50, maxItems = 100_000, delayMs = 0,
	signal, send, onProgress = () => {}, resume, sleep = wait,
}) {
	const items = resume ? [...resume.items] : [];
	const seen = new Set(resume?.seen);
	const numbered = paging.type === "page" || paging.type === "offset";
	let at = resume?.at ?? firstRequest(url, paging);
	let pages = resume?.pages ?? 0;
	let total = resume?.total ?? null;
	let firstCount = resume?.firstCount ?? null;
	let previous = resume?.previous ?? "";
	let short = resume?.short ?? false;
	let empty = resume?.empty ?? 0;

	const done = (stopped, extra) => ({ items, pages, total, stopped, ...extra });
	const toResume = () => ({ resume: { items, seen: [...seen], at, pages, total, firstCount, previous, short, empty } });
	const report = (extra) => onProgress({ pages, items: items.length, total, ...extra });

	const request = async () => {
		for (let attempt = 0; ; attempt++) {
			let response = null;
			let error;
			try {
				response = await send({ method: "GET", url: at.url, headers, signal });
				error = responseError(response);
			} catch (e) {
				error = {
					code: typeof e?.code === "string" ? e.code : e?.name === "AbortError" ? "aborted" : "network",
					...(Number.isInteger(e?.status) && { status: e.status }), ...(Number.isFinite(e?.retryAfter) && { retryAfter: e.retryAfter }),
				};
			}
			if (signal?.aborted) return { error: { code: "aborted" } };
			if (!error) return { response };
			const delay = attempt < RETRIES ? retryDelay(error, response, attempt, pages > 0) : null;
			if (delay === null) {
				const retryAfter = response ? retryAfterMs(headerOf(response, "retry-after")) : null;
				return { error: { ...error, page: pages + 1, ...(retryAfter !== null && { retryAfter }) } };
			}
			report({ waiting: delay });
			await sleep(delay, signal);
			if (signal?.aborted) return { error: { code: "aborted" } };
		}
	};

	for (;;) {
		if (signal?.aborted) return done("aborted", toResume());
		const { response, error } = await request();
		if (error?.code === "aborted") return done("aborted", toResume());
		if (error) {
			// some APIs refuse a page after the last one instead of sending an empty list
			const past = numbered && pages > 0 && ([404, 416].includes(error.status) || (short && ([400, 422].includes(error.status) || ["toolError", "rpc"].includes(error.code))));
			return past ? done("end") : done("error", { error, ...toResume() });
		}

		const found = response.status === 204 ? [] : valueAt(response.body.json, listPath);
		if (found !== null && !Array.isArray(found)) {
			return done("error", { error: { code: "noList", status: response.status, page: pages + 1 }, ...toResume() });
		}
		const page = found ?? [];
		total = announcedTotal(response, listPath) ?? total;
		if (page.length === 0 && (numbered || paging.type === "none")) {
			if (pages === 0) pages = 1;
			return done("end");
		}

		const text = page.length ? JSON.stringify(page) : "";
		if (text && text === previous) return done("repeated");
		previous = text;
		seen.add(at.url);
		pages++;
		firstCount ??= page.length;
		short = page.length < firstCount;
		empty = page.length ? 0 : empty + 1;

		const room = maxItems - items.length;
		for (let i = 0; i < page.length && i < room; i++) items.push(page[i]);
		report();
		if (page.length > room) return done("maxItems", { dropped: page.length - room });

		if (findKey(pagingPlaces(response.body?.json, listPath), MORE_KEYS, (v) => typeof v === "boolean")?.value === false) return done("end");
		const next = nextRequest({ paging, at, response, count: page.length, firstUrl: url });
		if (!next || empty >= EMPTY_PAGES) return done("end");
		if (next.code) return done("error", { error: { code: next.code, page: pages + 1 } });
		if (seen.has(next.url)) return done("repeated");
		at = next;
		const complete = total !== null && items.length >= total;
		if (items.length >= maxItems) return complete ? done("end") : done("maxItems", { dropped: 0 });
		if (pages >= maxPages) return complete ? done("end") : done("maxPages", toResume());
		await sleep(delayMs, signal);
	}
}

/** How many items have an id already seen before them: lists that change while they are read send some twice. */
export function countRepeatedIds(items) {
	const ids = new Set();
	let repeated = 0;
	for (const item of items) {
		const id = isPlainObject(item) && has(item, "id") ? item.id : undefined;
		if (typeof id !== "string" && typeof id !== "number") continue;
		if (ids.has(id)) repeated++;
		else ids.add(id);
	}
	return repeated;
}

// ------------------------------------------------------------------ items -> table

export const EXCEL_MAX_CHARS = 32_767;
export const EXCEL_MAX_ROWS = 1_048_575; // without the header
export const EXCEL_MAX_COLUMNS = 16_384;
const FLATTEN_DEPTH = 30;
// Excel keeps 15 digits
const MAX_NUMBER = 1e15;

const isSimple = (v) => v === null || typeof v !== "object";

/**
 * One row per item. Nested objects become "parent.child" columns, lists of simple values "a, b",
 * other lists their JSON text. Columns come in their order of appearance. Text is never turned into a number.
 * Numbers of more than 15 digits become text, as Excel would change them.
 * @returns {{ columns, rows, rounded: number }} rounded: numbers too long for JavaScript, whose last digits were
 *   already lost when the reply was read
 */
export function itemsToTable(items) {
	const columns = new Map(); // path as text -> { index, path, filled }
	const parents = new Set(); // paths that hold columns
	let rounded = 0;

	const cell = (value) => {
		if (typeof value === "number" && (Math.abs(value) >= MAX_NUMBER || !Number.isFinite(value))) {
			if (!Number.isSafeInteger(value)) rounded++;
			return String(value);
		}
		if (Array.isArray(value)) {
			if (value.length === 0) return null;
			return value.every(isSimple) ? value.map((v) => (v === null ? "" : String(cell(v)))).join(", ") : JSON.stringify(value);
		}
		if (isPlainObject(value)) return JSON.stringify(value);
		return value ?? null;
	};
	const put = (row, key, path, value) => {
		let column = columns.get(key);
		if (!column) {
			column = { index: columns.size, path, filled: false };
			columns.set(key, column);
		}
		const v = cell(value);
		if (v !== null && !column.filled) {
			column.filled = true;
			for (let i = 1; i < path.length; i++) parents.add(JSON.stringify(path.slice(0, i)));
		}
		row[column.index] = v;
	};
	// keys joined with a character JSON keys hardly hold, so that { "a.b": 1 } and { a: { b: 1 } } stay apart
	const flatten = (row, obj, prefix, path) => {
		for (const [key, value] of Object.entries(obj)) {
			const name = `${prefix}\u0000${key}`;
			const here = [...path, key];
			if (isPlainObject(value) && here.length < FLATTEN_DEPTH) {
				if (Object.keys(value).length) flatten(row, value, name, here);
				else put(row, name, here, null);
			} else put(row, name, here, value);
		}
	};

	const sparse = items.map((item) => {
		const row = [];
		if (isPlainObject(item)) flatten(row, item, "", []);
		else put(row, "", ["value"], item);
		return row;
	});

	// "address": null in one item and { city } in another: the empty "address" column says nothing
	const kept = [...columns.values()].filter((c) => c.filled || !parents.has(JSON.stringify(c.path)));
	const used = new Set();
	const names = kept.map(({ path }) => {
		const base = path.join(".").trim() === "" ? "column" : path.join(".");
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
		used.add(name);
		return name;
	});
	return {
		columns: makeColumns(names),
		rows: sparse.map((row) => kept.map((c) => row[c.index] ?? null)),
		rounded,
	};
}

/**
 * The part of a table an Excel sheet can hold, and what had to be left out.
 * @returns {{ table, cut: number, rows: number, columns: number }} cut: shortened texts; rows, columns: left out
 */
export function fitExcel(table) {
	let cut = 0;
	const shorten = (v) => {
		if (typeof v !== "string" || v.length <= EXCEL_MAX_CHARS) return v;
		cut++;
		// not in the middle of an emoji
		const code = v.charCodeAt(EXCEL_MAX_CHARS - 1);
		return v.slice(0, code >= 0xd800 && code <= 0xdbff ? EXCEL_MAX_CHARS - 1 : EXCEL_MAX_CHARS);
	};
	const columns = table.columns.slice(0, EXCEL_MAX_COLUMNS).map((c) => ({ ...c, name: shorten(c.name) }));
	const rows = table.rows.slice(0, EXCEL_MAX_ROWS).map((row) => row.slice(0, EXCEL_MAX_COLUMNS).map(shorten));
	return {
		table: { columns, rows },
		cut,
		rows: table.rows.length - rows.length,
		columns: table.columns.length - columns.length,
	};
}
