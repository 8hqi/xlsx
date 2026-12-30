// A recipe: everything needed to extract the same data again. It never holds a key, a token or a header.
import { isPlainObject } from "../jsonGraph";
import { cleanTable, structureData } from "../structure";
import { isSafeUrl } from "./oauth";

const PAGINGS = ["none", "page", "offset", "cursor"];
export const MAX_RECIPE_PAGES = 1000;

/** A key written in the address itself would be stored with it. */
export const holdsSecret = (url) => /\/\/[^/?#]*@|[?&][^=&]*(key|token|secret|pass|pwd|auth|sig|session)[^=&]*=/i.test(url);

const SECRET_NAME = /^(token|key|(access|auth|bearer|api|secret|client|private)[_-]?(token|key|secret)|secret|password|passwd|pwd|authorization|credentials?)$/i;

/** The name of an argument made to hold a key or a password, at any depth, or null. Its value must not be stored. */
export function secretArgument(value, depth = 0) {
	if (value === null || typeof value !== "object") return null;
	if (depth > 50) return "…"; // nobody typed that
	for (const [name, inner] of Object.entries(value)) {
		// "key" or "token" alone may be anything: only a long value looks like a secret
		const secret = SECRET_NAME.test(name) && inner !== null && inner !== "" && (!/^(key|token)$/i.test(name) || String(inner).length >= 20);
		if (secret && !Array.isArray(value)) return name;
		const found = secretArgument(inner, depth + 1);
		if (found) return found;
	}
	return null;
}

/**
 * @param {{ url, source, args, paging, maxPages, list, table, destination, via? }} setup source: of toSources; table: of structure.js
 *   destination: { kind, mode, … } without the data of the file, see cleanDestination
 *   via: "browser" | "server", how the page reached the server
 */
export const toRecipe = ({ url, source, args, paging, maxPages, list, table, destination, via }) => ({
	version: 1,
	url,
	source: { kind: source.kind, name: source.name },
	args,
	paging: { type: paging.type, ...(paging.param && { param: paging.param }), ...(paging.path && { path: paging.path }), ...(paging.start !== undefined && { start: paging.start }) },
	maxPages,
	list: { path: list.path, ...(list.single && { single: true }) },
	table: structureData(table),
	destination,
	...(via && { via }),
});

const isPath = (v) => Array.isArray(v) && v.length <= 50 && v.every((k) => typeof k === "string");
const short = (v, max = 300) => typeof v === "string" && v.length <= max;

function cleanPaging(p) {
	if (!isPlainObject(p) || !PAGINGS.includes(p.type)) return null;
	if (p.type === "none") return { type: "none" };
	if (!short(p.param) || !p.param) return null;
	if (p.type === "cursor") return isPath(p.path) ? { type: p.type, param: p.param, path: [...p.path] } : null;
	return Number.isInteger(p.start) && p.start >= 0 ? { type: p.type, param: p.param, start: p.start } : null;
}

/** Where the rows go: only what is known is kept, and only short texts. */
function cleanDestination(d) {
	if (!isPlainObject(d) || !short(d.kind, 20) || !d.kind) return null;
	const out = { kind: d.kind };
	for (const key of ["mode", "format", "name", "sheet", "table", "target", "id"]) if (short(d[key])) out[key] = d[key];
	if (typeof d.createTables === "boolean") out.createTables = d.createTables;
	return out;
}

/** A saved recipe -> a clean copy, or null when anything in it is wrong: it was written by hand, or by an older version. */
export function cleanRecipe(data) {
	if (!isPlainObject(data) || data.version !== 1 || !short(data.url, 2000) || !isSafeUrl(data.url) || holdsSecret(data.url)) return null;
	const { source, args, list, maxPages } = data;
	if (!isPlainObject(source) || !["tool", "resource"].includes(source.kind) || !short(source.name, 2000) || !source.name) return null;
	if (!isPlainObject(args) || secretArgument(args) || !isPlainObject(list) || !isPath(list.path)) return null;
	if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > MAX_RECIPE_PAGES) return null;
	const paging = cleanPaging(data.paging);
	const table = cleanTable(data.table);
	const destination = cleanDestination(data.destination);
	if (!paging || !table || !destination) return null;
	return {
		version: 1, url: data.url, source: { kind: source.kind, name: source.name }, args, paging, maxPages,
		list: { path: [...list.path], ...(list.single === true && { single: true }) }, table: structureData(table), destination,
		...(["browser", "server"].includes(data.via) && { via: data.via }),
	};
}
