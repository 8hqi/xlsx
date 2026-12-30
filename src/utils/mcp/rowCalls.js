// Rows of a file -> calls of an MCP tool, one per row. The calls change real data on someone's service:
// a row that can't be converted is left out whole, and a row that may have been received is never sent again here.
// A browser may still repeat a request by itself when a connection it reuses is cut before any answer (Chrome does, even
// for a POST) and nothing tells the page: the page says so, and sending through the MCP Data Kit server avoids it.
import { convertValue } from "../converter";
import { findLists, valueAt } from "../fetchPages";
import { isPlainObject } from "../jsonGraph";
import { matchColumns } from "../matchColumns";
import { isBlank, makeColumns, tableToSheet, uniqueName } from "../table";
import { argumentFields, resultData } from "./extract";

export const MAX_ROWS = 5000;
/** Failures in a row before stopping: the next ones would most likely fail too. */
export const MAX_FAILURES = 5;
export const MAX_UNCERTAIN = 2;
const MAX_WAITS = 5;
const MAX_WAIT = 120_000;
// the MCP Data Kit server counts requests per minute
const SERVER_LIMIT_WAIT = 21_000;
const CALL_TIMEOUT = 120_000;
// when stopping, the call being made is left this long to answer
const GRACE = 10_000;
const MESSAGE_CHARS = 1000;
const MAX_IDS = 10;

const failure = (code) => Object.assign(new Error(code), { code });
const tryJson = (text) => {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

// ------------------------------------------------------------------ a JSON file as sheets

const NESTED = 4;

/** One row per item. An object gives its JSON and, next to it, its own keys as "parent.child". */
function itemsTable(items) {
	const columns = new Map(); // path as JSON -> { index, name }
	const used = new Set();
	const put = (row, path, value) => {
		const id = JSON.stringify(path);
		if (!columns.has(id)) {
			const name = uniqueName(path.join(".").trim() || "column", used);
			used.add(name);
			columns.set(id, { index: columns.size, name });
		}
		const isText = value !== null && typeof value === "object";
		row[columns.get(id).index] = isText ? JSON.stringify(value) : value;
		if (isPlainObject(value) && path.length < NESTED) for (const [key, inner] of Object.entries(value)) put(row, [...path, key], inner);
	};
	const rows = items.map((item) => {
		const row = [];
		for (const [key, value] of Object.entries(item)) put(row, [key], value);
		return row;
	});
	const all = [...columns.values()];
	return { columns: makeColumns(all.map(({ name }) => name)), rows: rows.map((row) => all.map(({ index }) => row[index] ?? null)) };
}

/**
 * JSON or JSON Lines -> its lists of objects, as sheets of a file (see TableSource).
 * @throws {{ code: "badJson"|"noList"|"longNumbers" }}
 */
export function jsonSheets(text) {
	const source = text.replace(/^\ufeff/, "").trim();
	const read = (part) => {
		try {
			return JSON.parse(part, (_, value) => {
				// its last digits are lost already: another record would be changed
				if (Number.isInteger(value) && !Number.isSafeInteger(value)) throw failure("longNumbers");
				return value;
			});
		} catch (e) {
			if (e.code) throw e;
			return undefined;
		}
	};
	let json = read(source);
	if (json === undefined) {
		json = source.split(/\r?\n/).filter((line) => line.trim()).map(read);
		if (json.length === 0 || json.includes(undefined)) throw failure("badJson");
	}
	if (Array.isArray(json) && !json.every(isPlainObject)) throw failure("noList");
	const lists = findLists(json).map(({ path }) => ({ path, items: valueAt(json, path) })).filter(({ items }) => items.length > 0 && items.every(isPlainObject));
	if (lists.length === 0) throw failure("noList");
	return lists.map(({ path, items }) => tableToSheet(itemsTable(items), path.join(".") || "data"));
}

// ------------------------------------------------------------------ arguments

/** The part of a schema that is a list or an object, behind "$ref" and "or null". */
function container(schema, root, depth = 0) {
	if (!isPlainObject(schema) || depth > 5) return null;
	const types = [schema.type].flat();
	if (types.includes("array") || isPlainObject(schema.items)) return { shape: "list", items: schema.items };
	if (types.includes("object") || isPlainObject(schema.properties)) return { shape: "object" };
	if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/")) {
		return container(valueAt(root, schema.$ref.slice(2).split("/")), root, depth + 1);
	}
	const real = [schema.anyOf ?? schema.oneOf ?? []].flat().filter((c) => isPlainObject(c) && c.type !== "null");
	return real.length === 1 ? container(real[0], root, depth + 1) : null;
}

/**
 * The arguments of a tool, as argumentFields gives them; those of kind "json" also say what they hold:
 * shape: "list" | "object" | "any", and item: the field of the values of a simple list.
 */
export function rowFields(tool) {
	const root = tool?.inputSchema;
	return argumentFields(tool).map((field) => {
		if (field.kind !== "json") return field;
		const { shape = "any", items } = container(root.properties[field.name], root) ?? {};
		const [item] = shape === "list" && isPlainObject(items) ? argumentFields({ inputSchema: { ...root, properties: { item: items }, required: [] } }) : [];
		return { ...field, shape, ...(item && item.kind !== "json" && { item }) };
	});
}

const convertChoice = (options, raw) => {
	const same = options.find((option) => option === raw) ?? options.find((option) => String(option) === String(raw).trim());
	if (same !== undefined) return { value: same };
	const fold = (v) => String(v).trim().toLowerCase();
	const close = options.filter((option) => fold(option) === fold(raw));
	return close.length === 1 ? { value: close[0] } : { error: "choice" };
};

function convertNumber(raw, kind) {
	if (typeof raw === "boolean") return { error: kind };
	// 1,234 is 1234 for some and 1.234 for others: not guessed, as it would go out unnoticed
	if (typeof raw === "string" && /^[-+]?\d{1,3},\d{3}$/.test(raw.trim())) return { error: "ambiguous" };
	const { value, ok } = convertValue(raw, kind);
	if (!ok || !Number.isFinite(value)) return { error: kind };
	return Number.isInteger(value) && !Number.isSafeInteger(value) ? { error: "tooLong" } : { value };
}

function convertList(field, raw, separator) {
	const text = typeof raw === "string" ? raw.trim() : raw;
	const json = typeof text === "string" && text.startsWith("[") ? tryJson(text) : undefined;
	if (Array.isArray(json)) return { value: json };
	if (!field.item || separator === "json") return { error: "list" };
	const value = [];
	for (const part of typeof text === "string" ? text.split(separator || ",") : [text]) {
		if (isBlank(part)) continue;
		const item = convertField(field.item, typeof part === "string" ? part.trim() : part);
		if (item.error) return { error: item.error };
		value.push(item.value);
	}
	return value.length ? { value } : {};
}

/**
 * A cell, or a fixed value as it was typed -> the value of an argument.
 * @returns {{ value } | { error: string } | {}} nothing for an empty cell: the argument is left out
 */
export function convertField(field, raw, { separator } = {}) {
	if (isBlank(raw)) return {};
	switch (field.kind) {
		case "text":
			return { value: String(raw) };
		case "number":
		case "integer":
			return convertNumber(raw, field.kind);
		case "boolean": {
			const { value, ok } = convertValue(raw, "boolean");
			return ok ? { value } : { error: "boolean" };
		}
		case "choice":
			return convertChoice(field.options, raw);
		default:
	}
	if (field.shape === "list") return convertList(field, raw, separator);
	const json = typeof raw === "string" && /^\s*[[{]/.test(raw) ? tryJson(raw) : undefined;
	if (field.shape === "object") return isPlainObject(json) ? { value: json } : { error: "object" };
	return { value: json ?? raw };
}

// ------------------------------------------------------------------ matching the arguments with the columns

const SAMPLE = 200;

/** How the lists of a column seem to be written. */
export function detectSeparator(rows, column) {
	const texts = rows.slice(0, SAMPLE).map((row) => row[column]).filter((v) => typeof v === "string");
	return ["\n", ";", "|"].find((separator) => texts.some((text) => text.includes(separator))) ?? ",";
}

/**
 * A first proposal, found by the names and the values.
 * @returns {{ [name]: { from: "none" } | { from: "fixed", value: string } | { from: "column", column: number, separator?, doubtful? } }}
 */
export function suggestMapping(fields, table) {
	const types = { number: "number", integer: "integer", boolean: "boolean", text: "text", choice: "text" };
	const matches = matchColumns(fields.map((f) => ({ path: [f.name], type: types[f.kind] ?? "auto", inList: false, listDepth: 0 })), table);
	return Object.fromEntries(fields.map((field, i) => {
		const { column, sure } = matches[i];
		if (column !== null) return [field.name, fromColumn(field, column, table, { doubtful: !sure })];
		return [field.name, field.required && field.initial ? { from: "fixed", value: fixedText(field) } : { from: "none" }];
	}));
}

// a choice is kept as JSON in a form of extract.js
const fixedText = ({ kind, initial }) => (kind === "choice" ? String(tryJson(initial) ?? "") : initial);

export const fromColumn = (field, column, { rows }, { doubtful = false } = {}) => ({
	from: "column", column, ...(field.item && { separator: detectSeparator(rows, column) }), ...(doubtful && { doubtful }),
});

/** What is wrong with the matching itself, whatever the row: { [name]: code } */
export function mappingErrors(fields, mapping) {
	const errors = {};
	for (const field of fields) {
		const given = mapping[field.name] ?? { from: "none" };
		if (given.from === "column") continue;
		const { value, error } = given.from === "fixed" ? convertField(field, given.value) : {};
		if (error) errors[field.name] = error;
		else if (value === undefined && field.required) errors[field.name] = "required";
	}
	return errors;
}

export const usesColumns = (mapping) => Object.values(mapping).some(({ from }) => from === "column");

/**
 * What each row would send.
 * @returns {({ index, args: object } | { index, problems: { name?, code, value? }[] })[]} never args with a value missing or wrong
 */
export function planRows(fields, mapping, rows) {
	const fixed = new Map(fields.filter((f) => mapping[f.name]?.from === "fixed").map((f) => [f.name, convertField(f, mapping[f.name].value)]));
	return rows.map((row, index) => {
		const args = [];
		const problems = [];
		let filled = false;
		for (const field of fields) {
			const { name, required } = field;
			const { from, column, separator } = mapping[name] ?? {};
			const raw = from === "column" ? row[column] : undefined;
			const { value, error } = fixed.get(name) ?? convertField(field, raw, { separator });
			if (error) problems.push({ name, code: error, ...(raw !== undefined && { value: String(raw).slice(0, 100) }) });
			else if (value !== undefined) {
				args.push([name, value]);
				if (from === "column") filled = true;
			} else if (required) problems.push({ name, code: "required" });
		}
		// only the fixed values are left: nothing of this row would be in the call
		if (!filled && problems.every(({ code }) => code === "required")) return { index, problems: [{ code: "empty" }] };
		return problems.length ? { index, problems } : { index, args: Object.fromEntries(args) };
	});
}

/** How many rows would send the same thing as a row above them. */
export function countRepeated(plan) {
	const seen = new Set();
	let count = 0;
	for (const { args } of plan) {
		if (!args) continue;
		const text = JSON.stringify(args);
		if (seen.has(text)) count++;
		seen.add(text);
	}
	return count;
}

// ------------------------------------------------------------------ sending

const ID_NAME = /^(_?id|uuid|guid|key|number|code|slug|ref|reference|(html_?)?url|(perma)?link)$|(_id|Id|_key|Key|_url|Url)$/;

/** What identifies the record in the answer of a tool, to find it again: { id: 12, "ticket.url": "…" } */
export function idFields(json) {
	const item = Array.isArray(json) && json.length === 1 ? json[0] : json;
	const out = [];
	const visit = (object, path) => {
		for (const [key, value] of Object.entries(object)) {
			if (isPlainObject(value) && path.length < 2) visit(value, [...path, key]);
			else if (["string", "number"].includes(typeof value) && ID_NAME.test(key)) out.push([[...path, key].join("."), value]);
		}
	};
	if (isPlainObject(item)) visit(item, []);
	return Object.fromEntries(out.slice(0, MAX_IDS));
}

function answerOf(result) {
	try {
		const { json, text } = resultData(result);
		return { text: (text || (json === undefined ? "" : JSON.stringify(json))).slice(0, 4 * MESSAGE_CHARS), ids: idFields(json) };
	} catch {
		return { text: "", ids: {} }; // it was done all the same
	}
}

// nothing reached the tool: the row can be sent later
const NOT_SENT = ["auth", "unauthorized", "sessionHidden", "privateAddress", "dnsFailed", "invalidUrl", "invalidRequest", "requestTooLarge"];
const RPC_TIMEOUT = -32001;

/**
 * What became of a row, from the error of its call. Anything that isn't known to be a refusal is uncertain.
 * @returns {{ status: "refused"|"uncertain", reason, message, http? } | { status: "unsent", wait?: (attempt) => number }}
 */
export function outcomeOf(error) {
	const { code, status, rpc, retryAfter } = error;
	const message = error.message && error.message !== code ? String(error.message).slice(0, MESSAGE_CHARS) : "";
	if (code === "tooManyRequests") return { status: "unsent", wait: () => SERVER_LIMIT_WAIT };
	if (status === 429) return { status: "unsent", wait: (attempt) => retryAfter ?? Math.min(60_000, 5000 * 2 ** attempt) };
	if (NOT_SENT.includes(code)) return { status: "unsent" };
	if (code === "toolError" || (code === "rpc" && rpc !== RPC_TIMEOUT)) return { status: "refused", reason: "said", message };
	if (code === "inputRequired") return { status: "refused", reason: "inputRequired", message: "" };
	if (code === "forbidden" || (code === "status" && status < 500 && status !== 408)) return { status: "refused", reason: "status", http: status, message: "" };
	if (code === "status") return { status: "uncertain", reason: "server", http: status, message: "" };
	return { status: "uncertain", reason: ["notMcp", "truncated"].includes(code) ? "unreadable" : "lost", message: code === "rpc" ? message : "" };
}

/** Resolves after `ms`, or as soon as the signal is aborted. */
const pause = (ms, signal) => new Promise((resolve) => {
	if (signal?.aborted || !(ms > 0)) return resolve();
	const finish = () => {
		clearTimeout(timer);
		signal?.removeEventListener("abort", finish);
		resolve();
	};
	const timer = setTimeout(finish, ms);
	signal?.addEventListener("abort", finish);
});

/** One call. Asking to stop doesn't cut it at once: its answer says what became of the row. */
async function callRow(call, args, signal, { timeout, grace }) {
	const cut = new AbortController();
	const timers = [setTimeout(() => cut.abort(), timeout)];
	const onStop = () => timers.push(setTimeout(() => cut.abort(), grace));
	signal?.addEventListener("abort", onStop, { once: true });
	try {
		return { status: "done", ...answerOf(await call(args, cut.signal)) };
	} catch (error) {
		return { ...outcomeOf(error), error };
	} finally {
		timers.forEach(clearTimeout);
		signal?.removeEventListener("abort", onStop);
	}
}

/**
 * Sends the rows of a plan one after the other. `sent` (row index -> outcome) is what stops a row from going out twice:
 * a row is written in it before its call, and one that is in it is never sent.
 * @param {{ plan, sent: Map, call: (args, signal) => Promise, delayMs?, signal?, onChange?: () => void, onWait?: (ms) => void }} options
 *   signal: asks to stop, once the call being made is over
 * @returns {Promise<{ stopped: "end"|"stopped"|"failures"|"slowDown"|"error", error? }>}
 *   slowDown: the server asks for a longer pause (error.retryAfter, in ms, if it said so)
 *   error: nothing can be sent for now, and the row was not
 */
export async function sendRows({ plan, sent, call, delayMs = 0, signal, onChange = () => {}, onWait = () => {}, sleep = pause, timeout = CALL_TIMEOUT, grace = GRACE }) {
	const rows = plan.filter(({ index, args }) => args && !sent.has(index));
	let refused = 0;
	let uncertain = 0;
	for (const [i, { index, args }] of rows.entries()) {
		if (i > 0) await sleep(delayMs, signal);
		for (let attempt = 0; ; attempt++) {
			if (signal?.aborted) return { stopped: "stopped" };
			if (sent.has(index)) break;
			sent.set(index, { status: "sending" });
			onChange();
			const { wait, error, ...outcome } = await callRow(call, args, signal, { timeout, grace });
			if (outcome.status !== "unsent") {
				sent.set(index, outcome);
				onChange();
				if (outcome.status === "done") refused = uncertain = 0;
				else if (outcome.status === "refused") refused++;
				else uncertain++;
				break;
			}
			sent.delete(index);
			onChange();
			const ms = wait?.(attempt);
			if (ms === undefined) return { stopped: "error", error };
			if (attempt === MAX_WAITS || ms > MAX_WAIT) return { stopped: "slowDown", error };
			onWait(ms);
			await sleep(ms, signal);
			onWait(0);
		}
		if ((refused + uncertain >= MAX_FAILURES || uncertain >= MAX_UNCERTAIN) && i < rows.length - 1) return { stopped: "failures" };
	}
	return { stopped: "end" };
}

// ------------------------------------------------------------------ report

export const STATUSES = ["done", "refused", "uncertain", "left", "waiting"];

export const statusOf = ({ index, args }, sent) => {
	const { status } = sent.get(index) ?? {};
	// its answer isn't known yet
	return status === "sending" ? "waiting" : status ?? (args ? "waiting" : "left");
};

/**
 * The columns of the file, then what became of each row.
 * @param labels { status, message, words: { [status]: string }, result: (name) => string, explain: (row, outcome) => string }
 */
export function reportTable({ table, plan, sent, labels }) {
	const ids = [...new Set([...sent.values()].flatMap((o) => Object.keys(o.ids ?? {})))].slice(0, 2 * MAX_IDS);
	const names = table.columns.map((c) => c.name);
	for (const name of [labels.status, labels.message, ...ids.map(labels.result)]) names.push(uniqueName(name, names));
	return {
		columns: makeColumns(names),
		rows: plan.map((row) => {
			const outcome = sent.get(row.index);
			return [
				...table.columns.map((_, i) => table.rows[row.index][i] ?? null),
				labels.words[statusOf(row, sent)], labels.explain(row, outcome),
				...ids.map((id) => {
					const value = outcome?.ids?.[id] ?? null;
					// Excel keeps 15 digits
					return typeof value === "number" && Math.abs(value) >= 1e15 ? String(value) : value;
				}),
			];
		}),
	};
}
