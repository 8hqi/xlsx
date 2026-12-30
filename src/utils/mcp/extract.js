// From an MCP tool to rows: the form of its arguments, the data in its result, reading it page after page.
import { isPlainObject } from "../jsonGraph";
import { detectPaging, findLists, valueAt } from "../fetchPages";
import { readWorkbook, sheetView } from "../converter";
import { parseExact } from "./exactJson";

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });

// ------------------------------------------------------------------ arguments

/** "#/$defs/x" inside a schema; anything else is left as it is. */
function resolve(schema, root, depth = 0) {
	const ref = schema?.$ref;
	if (typeof ref !== "string" || !ref.startsWith("#/") || depth > 5) return schema;
	const found = valueAt(root, ref.slice(2).split("/").map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~")));
	return isPlainObject(found) ? resolve({ ...found, ...schema, $ref: found.$ref }, root, depth + 1) : schema;
}

/** The schema of a value that may be null, without the null. */
function withoutNull(schema, root) {
	const choices = schema.anyOf ?? schema.oneOf;
	if (Array.isArray(choices)) {
		const real = choices.map((c) => resolve(c, root)).filter((c) => isPlainObject(c) && c.type !== "null");
		if (real.length === 1) return { ...real[0], ...schema, type: real[0].type, enum: real[0].enum ?? schema.enum };
	}
	if (Array.isArray(schema.type)) {
		const types = schema.type.filter((type) => type !== "null");
		return { ...schema, type: types.length === 1 ? types[0] : undefined };
	}
	return schema;
}

const isSimple = (v) => ["string", "number", "boolean"].includes(typeof v);

/**
 * The arguments of a tool as form fields: { name, kind, required, description, initial, options? }.
 * kind: text | number | integer | boolean | choice | json (lists, objects, and what can't be told)
 */
export function argumentFields(tool) {
	const root = tool?.inputSchema;
	if (!isPlainObject(root?.properties)) return [];
	const required = new Set(Array.isArray(root.required) ? root.required : []);
	const fields = Object.entries(root.properties).map(([name, given]) => {
		const schema = isPlainObject(given) ? withoutNull(resolve(given, root), root) : {};
		const options = Array.isArray(schema.enum) ? schema.enum.filter(isSimple) : [];
		const kind = options.length ? "choice" : { string: "text", number: "number", integer: "integer", boolean: "boolean" }[schema.type] ?? "json";
		const start = schema.default;
		return {
			name,
			kind,
			required: required.has(name),
			description: typeof schema.description === "string" ? schema.description : "",
			// a choice is kept as JSON: 1 and "1" are not the same value
			initial: start === undefined || start === null ? "" : kind === "json" || kind === "choice" ? JSON.stringify(start) : String(start),
			...(options.length && { options }),
		};
	});
	return [...fields.filter((f) => f.required), ...fields.filter((f) => !f.required)];
}

/**
 * What was typed -> the arguments. Empty fields are left out.
 * @returns {{ args: object, errors: { [name]: "required"|"number"|"integer"|"json" } }}
 */
export function buildArguments(fields, values) {
	const args = {};
	const errors = {};
	for (const { name, kind, required } of fields) {
		const text = String(values[name] ?? "");
		if (text.trim() === "") {
			if (required) errors[name] = "required";
			continue;
		}
		if (kind === "text") args[name] = text;
		else if (kind === "boolean") args[name] = text === "true";
		else if (kind === "number" || kind === "integer") {
			const n = Number(text);
			if (!Number.isFinite(n) || (kind === "integer" && !Number.isInteger(n))) errors[name] = kind;
			else args[name] = n;
		} else {
			try {
				args[name] = JSON.parse(text);
			} catch {
				errors[name] = "json";
			}
		}
	}
	return { args, errors };
}

/** Only what the server says itself: without a word from it, a tool may change data. */
export const isReadOnly = (tool) => tool?.annotations?.readOnlyHint === true;

// ------------------------------------------------------------------ data of a result

const tryJson = (text) => {
	try {
		return parseExact(text);
	} catch {
		return undefined;
	}
};
const isData = (v) => v !== null && typeof v === "object";

/** | a | b | lines -> objects, or null */
function markdownTable(text) {
	const lines = text.split(/\r?\n/).map((l) => l.trim());
	const cells = (line) => line.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
	const at = lines.findIndex((line, i) => line.includes("|") && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?$/.test(lines[i + 1] ?? ""));
	if (at === -1) return null;
	const names = cells(lines[at]).map((name, i) => name || `column_${i + 1}`);
	const rows = [];
	for (let i = at + 2; i < lines.length && lines[i].includes("|"); i++) {
		const row = cells(lines[i]);
		rows.push(Object.fromEntries(names.map((name, c) => [name, row[c] === undefined || row[c] === "" ? null : row[c]])));
	}
	return rows;
}

/** Data written in a text: JSON, a ```json block, JSON after a sentence, one object per line, or a Markdown table. */
export function dataInText(text) {
	const source = String(text ?? "").trim();
	if (!source) return undefined;
	const whole = tryJson(source);
	if (isData(whole)) return whole;
	// JSON written twice
	if (typeof whole === "string") return dataInText(whole);

	const lines = source.split(/\r?\n/).filter((l) => l.trim());
	if (lines.length > 1) {
		const objects = lines.map(tryJson);
		if (objects.every(isPlainObject)) return objects;
	}
	for (const [, block] of source.matchAll(/```[\w-]*\r?\n([\s\S]*?)```/g)) {
		const value = tryJson(block);
		if (isData(value)) return value;
	}
	const start = source.search(/[[{]/);
	if (start !== -1) {
		const value = tryJson(source.slice(start, Math.max(source.lastIndexOf("}"), source.lastIndexOf("]")) + 1));
		if (isData(value) && (isPlainObject(value) || value.some(isData))) return value;
	}
	return markdownTable(source) ?? undefined;
}

function csvItems(text) {
	const [sheet] = readWorkbook(new TextEncoder().encode(text).buffer);
	const { columns, rows } = sheetView(sheet);
	return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c.name, row[i]])));
}

/**
 * The data of a tool result (or of a resource).
 * @returns {{ json: any, text: string }} json: undefined when none was found; text: what the server wrote, to show it
 */
export function resultData(result) {
	const texts = [];
	const found = [];
	for (const part of Array.isArray(result?.content) ? result.content : []) {
		const text = part?.type === "text" ? part.text : part?.type === "resource" ? part.resource?.text : undefined;
		if (typeof text !== "string") continue;
		texts.push(text);
		const csv = part.type === "resource" && /^text\/csv\b/i.test(part.resource.mimeType ?? "");
		const data = csv ? csvItems(text) : dataInText(text);
		if (data !== undefined) found.push(data);
	}
	const text = texts.join("\n");

	let structured = result?.structuredContent;
	// some servers wrap the text of the reply: { "result": "[{…}]" }
	if (isPlainObject(structured) && Object.keys(structured).length === 1) {
		const [[key, inner]] = Object.entries(structured);
		if (typeof inner === "string") {
			const data = dataInText(inner);
			structured = data === undefined ? undefined : { [key]: data };
		}
	}
	if (isData(structured)) return { json: structured, text };
	if (found.length === 0) return { json: undefined, text };
	// one text per item
	return { json: found.length === 1 ? found[0] : found.flat(), text };
}

/**
 * What can be read as rows in some data: its lists, then the whole of it as one row.
 * @returns {{ path: string[], count: number, single?: true }[]}
 */
export function rowSources(json) {
	const lists = Array.isArray(json) ? [{ path: [], count: json.length }] : findLists(json);
	return isPlainObject(json) && Object.keys(json).length ? [...lists, { path: [], count: 1, single: true }] : lists;
}

// ------------------------------------------------------------------ page after page

// The pages of a tool are read by fetchAll (fetchPages.js), which works on URLs: the arguments that change from a page to
// the next are written in one that is never requested.
const TOOL_URL = "https://tool.invalid/";

const CURSOR_NAMES = /^(cursor|after|(next_?)?page_?token|(next_?|pagination_?|continuation_?)token|start_?cursor|starting_?after)$/i;
const PAGE_NAMES = /^(page|page_?(number|no|index)|current_?page|p)$/i;
const OFFSET_NAMES = /^(offset|skip|start|start_?(at|index)|from)$/i;

const isNumberField = (f) => f.kind === "number" || f.kind === "integer";

/** How the pages of a tool seem to follow each other: a paging of fetchPages.js. A suggestion, the user can change it. */
export function detectToolPaging({ json, fields, args, list }) {
	if (list.single) return { type: "none" };
	const url = new URL(TOOL_URL);
	for (const [name, value] of Object.entries(args)) if (isSimple(value)) url.searchParams.set(name, value);
	const found = detectPaging({ headers: [], body: { json } }, url.toString(), list.path);
	const named = (pattern, accept = () => true) => fields.find((f) => pattern.test(f.name) && accept(f))?.name;
	const known = (param) => fields.some((f) => f.name === param);

	if (found.type === "cursor") {
		const param = known(found.param) ? found.param : named(CURSOR_NAMES);
		return param ? { ...found, param } : { type: "none" };
	}
	for (const [type, pattern, first] of [["page", PAGE_NAMES, 1], ["offset", OFFSET_NAMES, 0]]) {
		const param = found.type === type && known(found.param) ? found.param : named(pattern, isNumberField);
		if (!param || (found.type !== type && found.type !== "none")) continue;
		const typed = args[param] ?? Number(fields.find((f) => f.name === param).initial || first);
		const start = Number.isInteger(typed) && typed >= 0 ? typed : first;
		return { type, param, start, ...(found.type === "none" && { guess: true }) };
	}
	return { type: "none" };
}

/**
 * The `url` and `send` to give to fetchAll for a tool.
 * call(args, signal) runs the tool. onError(e) gets the error as it was thrown: fetchAll only keeps its code.
 */
export function toolPages({ call, args, fields, paging, list, onError = () => {} }) {
	const field = fields.find((f) => f.name === paging.param);
	return {
		url: TOOL_URL,
		listPath: list.path,
		send: async ({ url, signal }) => {
			const value = paging.param ? new URL(url).searchParams.get(paging.param) : null;
			const typed = value !== null && field && isNumberField(field) ? Number(value) : value;
			try {
				const { json } = resultData(await call(value === null ? args : { ...args, [paging.param]: typed }, signal));
				if (json === undefined) throw failure("noData");
				return { status: 200, headers: [], body: { json: list.single ? [json] : json } };
			} catch (e) {
				onError(e);
				// fetchAll tries these again by itself: a tool that may have run must not be run twice.
				// After a 429 nothing was run.
				if (["network", "timeout", "unreachable"].includes(e.code)) throw failure("lost");
				throw e.status >= 500 ? failure(e.code) : e;
			}
		},
	};
}
