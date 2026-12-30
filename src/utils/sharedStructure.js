// Structures opened from a link. They were written by a stranger, or by hand: everything is checked
// here before it reaches the converter, and only the parts it knows are kept.
import { VALUE_TYPES } from "./converter";
import { isPlainObject } from "./jsonGraph";
import { isShareToken } from "./shareToken";

/** Page that opens each kind of structure. */
const PAGES = { sheet: "/excel-to-json", json: "/json-structure", fake: "/fake-data", table: "/mcp" };

export const SHARE_PARAM = "structure";

export const shareLink = (origin, kind, token) => `${origin}${PAGES[kind]}?${SHARE_PARAM}=${token}`;

// far deeper than any real structure, far shallower than what exhausts the call stack
const MAX_DEPTH = 100;
const MAX_NAME = 80;
const MAX_NODES = 2000;

const tooDeep = (value, left = MAX_DEPTH) =>
	value !== null && typeof value === "object" && (left === 0 || Object.values(value).some((v) => tooDeep(v, left - 1)));

const isPath = (value) => Array.isArray(value) && value.length > 0 && value.every((k) => typeof k === "string");

/** Copy of a "json" shape with its known properties only, or null when anything in it is wrong. */
function cleanJsonShape(shape) {
	const ids = new Set(); // the page finds, moves and renames nodes by id
	const nodeBase = (node, kind) => {
		if (!isPlainObject(node) || node.kind !== kind) return null;
		if (ids.size >= MAX_NODES || typeof node.id !== "string" || !node.id || ids.has(node.id) || typeof node.key !== "string") return null;
		ids.add(node.id);
		return { id: node.id, kind, key: node.key };
	};
	const field = (node) => {
		const base = nodeBase(node, "field");
		if (!base || !isPath(node.source) || typeof node.include !== "boolean") return null;
		if (node.type !== undefined && !VALUE_TYPES.includes(node.type)) return null;
		return { ...base, source: [...node.source], include: node.include, ...(node.type && { type: node.type }) };
	};
	const group = (node) => {
		const base = nodeBase(node, "group");
		const children = base && list(node.children);
		if (!children || (node.origin !== undefined && !isPath(node.origin))) return null;
		return { ...base, ...(node.origin && { origin: [...node.origin] }), children };
	};
	const concat = (node) => {
		const base = nodeBase(node, "concat");
		if (!base || typeof node.include !== "boolean" || typeof node.separator !== "string" || typeof node.skipEmpty !== "boolean") return null;
		if (!Array.isArray(node.parts) || node.parts.length === 0) return null;
		const parts = node.parts.map(field);
		if (parts.includes(null)) return null;
		return { ...base, include: node.include, separator: node.separator, skipEmpty: node.skipEmpty, parts };
	};
	const cleaners = new Map([["field", field], ["group", group], ["concat", concat]]);
	const list = (nodes) => {
		if (!Array.isArray(nodes)) return null;
		const clean = nodes.map((node) => cleaners.get(node?.kind)?.(node) ?? null);
		// two keys of the same name at one level: one would silently replace the other
		if (clean.includes(null) || new Set(clean.map((n) => n.key)).size !== clean.length) return null;
		return clean;
	};
	const clean = list(shape);
	return clean?.length ? clean : null;
}

/** Every field of a "sheet" shape names its column: that is how it finds it in another file. */
const namesColumns = (nodes) => Array.isArray(nodes) && nodes.every((node) => {
	if (node?.kind === "group") return namesColumns(node.children);
	if (node?.kind === "concat") return namesColumns(node.parts);
	return typeof node?.column === "string";
});

const cleanOutput = (output) =>
	isPlainObject(output) && ["array", "object"].includes(output.root) && ["string", "undefined"].includes(typeof output.rootKey)
		? { root: output.root, rootKey: output.rootKey ?? "" }
		: null;

/**
 * Checks the data of a shared structure.
 * @param {"sheet"|"json"|"fake"|"table"} kind the page that will use it
 * @param {{ isValidShape?, isValidSteps?, isValidChecks?, cleanFake?, cleanTable? }} validators for the parts of a "sheet" structure;
 *   a part that has no validator is refused rather than trusted
 * @returns {{ shape, options } | null} a clean copy, null when it can't be used. Unknown options are left out.
 */
export function validateStructure(kind, data, { isValidShape, isValidSteps, isValidChecks, cleanFake, cleanTable } = {}) {
	if (!isPlainObject(data) || tooDeep(data)) return null;
	if (kind === "fake") return cleanFake?.(data) ?? null;
	if (kind === "table") return cleanTable?.(data) ?? null;
	const given = data.options ?? {};
	if (!isPlainObject(given)) return null;
	const options = {};

	if (given.output !== undefined) {
		options.output = cleanOutput(given.output);
		if (!options.output) return null;
	}

	if (kind === "json") {
		if (given.missing !== undefined) {
			if (!["omit", "null"].includes(given.missing)) return null;
			options.missing = given.missing;
		}
		const shape = cleanJsonShape(data.shape);
		return shape && { shape, options };
	}

	if (kind !== "sheet") return null;
	if (given.emptyCells !== undefined) {
		if (!["null", "omit", "empty"].includes(given.emptyCells)) return null;
		options.emptyCells = given.emptyCells;
	}
	for (const [name, isValid] of [["steps", isValidSteps], ["checks", isValidChecks]]) {
		if (given[name] === undefined) continue;
		if (!isValid?.(given[name])) return null;
		options[name] = given[name];
	}
	if (!isValidShape?.(data.shape) || !namesColumns(data.shape)) return null;
	return { shape: data.shape, options };
}

/**
 * Reads a shared structure.
 * @returns {Promise<{ name, data } | { error: "gone"|"busy"|"invalid"|"load" }>} rejects only when aborted
 */
export async function fetchStructure(kind, token, validators, { signal } = {}) {
	// a malformed token never makes a request: it could point to another address
	if (!isShareToken(token)) return { error: "gone" };
	let body;
	try {
		const r = await fetch(`/api/shared/${token}`, { signal, cache: "no-store" });
		if (r.status === 404) return { error: "gone" };
		if (r.status === 429) return { error: "busy" };
		if (!r.ok) return { error: "load" };
		body = await r.json();
	} catch (e) {
		if (signal?.aborted) throw e;
		return { error: "load" };
	}
	const data = body?.kind === kind && typeof body.name === "string" ? validateStructure(kind, body.data, validators) : null;
	return data ? { name: body.name.slice(0, MAX_NAME), data } : { error: "invalid" };
}

// ------------------------------------------------------------------ token of the tab

const storageKey = (kind) => `shared:${kind}`;

/** Token of the address, else the one this tab already opened. fresh: it comes from the address. */
export function readToken(kind) {
	const fromUrl = new URLSearchParams(window.location.search).get(SHARE_PARAM);
	if (fromUrl !== null) return { token: fromUrl, fresh: true };
	try {
		return { token: sessionStorage.getItem(storageKey(kind)), fresh: false };
	} catch {
		return { token: null, fresh: false };
	}
}

/** Remembers the token for this tab (null forgets it) and takes it out of the address bar. */
export function keepToken(kind, token) {
	try {
		if (token) sessionStorage.setItem(storageKey(kind), token);
		else sessionStorage.removeItem(storageKey(kind));
	} catch {
		// storage unavailable: a reload forgets the structure
	}
	const url = new URL(window.location.href);
	if (!url.searchParams.has(SHARE_PARAM)) return;
	url.searchParams.delete(SHARE_PARAM);
	window.history.replaceState(null, "", url);
}
