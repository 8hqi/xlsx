// Completing rows with the columns of another source, by a common key. Rows are objects that may hold others: a column
// is a path, as a list of keys ("a.b" can be the name of a CSV column). The rows given are never modified.
import { matchKey, suggestKeys } from "./combine";
import { valueAt } from "./fetchPages";
import { isPlainObject } from "./jsonGraph";
import { uniqueName } from "./table";

/** Most rows a join may give. */
export const MAX_ROWS = 100_000;
/** Most rows kept in the lists of a join (several: "list"), all together. */
export const MAX_LISTED = 1_000_000;
/** Most columns read in a source: a hostile one could give a new name in every row. */
export const MAX_FIELDS = 300;
/** first: the first row that matches; rows: one row per match; list: the matches together, in one column. */
export const SEVERAL = ["first", "rows", "list"];

const MAX_DEPTH = 6;
const MAX_NAME = 100;
const EXAMPLES = 5;
const EXAMPLE_LENGTH = 60;

const isNested = (v) => v !== null && typeof v === "object";
/** Objects and lists are not keys: they would all be "[object Object]". */
const keyOf = (row, path) => {
	const value = valueAt(row, path);
	return isNested(value) ? null : matchKey(value, true);
};

/** Rows that are plain values become objects, so that columns can be added to them. */
export const toRows = (items) => (items.every(isPlainObject) ? items : items.map((v) => (isPlainObject(v) ? v : { value: v })));

const NUMBERS = ["integer", "bigint", "float"];

/** The rows of a file read by readTableFile. The cells of a CSV are texts: those of a column of numbers become numbers. */
export function fileRows({ format, items, columns, rows }) {
	if (items) return items;
	const numbers = columns.map((c) => format === "csv" && NUMBERS.includes(c.type));
	const read = (v, i) => {
		if (!numbers[i] || typeof v !== "string" || v.replace(/\D/g, "").length > 15) return v;
		const n = Number(v.trim().replace(",", "."));
		return Number.isFinite(n) ? n : v;
	};
	return rows.filter((row) => row.some((v) => v !== null && v !== undefined))
		.map((row) => Object.fromEntries(columns.map((c, i) => [c.name, read(row[i], i) ?? null])));
}

/**
 * The columns of rows, in all of them: { path: string[], keyable }. Objects are walked into, lists are values.
 * keyable: it holds simple values, which can be compared
 */
export function joinFields(rows) {
	const root = { children: new Map() };
	let count = 0;
	const visit = (value, node, depth) => {
		for (const key of Object.keys(value)) {
			const v = value[key];
			let child = node.children.get(key);
			if (!child) {
				if (count >= MAX_FIELDS) continue;
				count++;
				child = { children: new Map(), leaf: false, keyable: false };
				node.children.set(key, child);
			}
			if (isPlainObject(v) && depth < MAX_DEPTH) visit(v, child, depth + 1);
			else {
				child.leaf = true;
				if (!isNested(v) && v !== null && v !== undefined) child.keyable = true;
			}
		}
	};
	for (const row of rows) visit(row, root, 1);
	const fields = [];
	const collect = (node, path) => {
		for (const [key, child] of node.children) {
			const at = [...path, key];
			// null in one row and an object in another: its own columns say it all
			if (child.leaf && (child.keyable || child.children.size === 0)) fields.push({ path: at, keyable: child.keyable });
			collect(child, at);
		}
	};
	collect(root, []);
	return fields;
}

// ------------------------------------------------------------------ keys

const spread = (rows, size) => {
	const step = Math.max(1, rows.length / size);
	const out = [];
	for (let at = 0; at < rows.length; at += step) out.push(rows[Math.floor(at)]);
	return out;
};

const plain = (s) => String(s).slice(0, 200).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const singular = (word) => word.replace(/ies$/, "y").replace(/s$/, "");
const wordsOf = (name) => new Set(plain(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(singular));
const looseLabel = (path) => plain(path.join(" ")).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** clients.id and invoices.client_id: both have an "id" of their own, which suggestKeys would take. */
function linkedKeys(lefts, rights, { leftName, rightName }) {
	const own = (fields) => fields.find((f) => looseLabel(f.path) === "id");
	const linkTo = (fields, name) => {
		const words = wordsOf(name);
		return fields.find((f) => {
			const [, stem] = /^(.+)id$/.exec(looseLabel(f.path)) ?? [];
			return stem && words.has(singular(stem));
		});
	};
	return [
		[own(lefts), linkTo(rights, leftName)],
		[linkTo(lefts, rightName), own(rights)],
	].filter(([l, r]) => l && r);
}

/**
 * The columns that most likely hold the same key in both sources, or null.
 * @param {{ leftName?: string, rightName?: string }} names of the sources: "clients" points to "client_id"
 * @returns {{ leftKey: string[], rightKey: string[] } | null}
 */
export function suggestJoin(left, right, { leftName = "", rightName = "" } = {}) {
	const lefts = joinFields(left).filter((f) => f.keyable);
	const rights = joinFields(right).filter((f) => f.keyable);
	const sample = spread(left, 200);
	for (const [l, r] of linkedKeys(lefts, rights, { leftName, rightName })) {
		const known = new Set(right.map((row) => keyOf(row, r.path)));
		known.delete(null);
		if (sample.some((row) => known.has(keyOf(row, l.path)))) return { leftKey: l.path, rightKey: r.path };
	}
	const table = (rows, fields) => ({
		columns: fields.map((f) => ({ name: JSON.stringify(f.path) })),
		rows: rows.map((row) => fields.map((f) => keyOf(row, f.path))),
	});
	const found = suggestKeys(table(sample, lefts), table(spread(right, 2000), rights));
	return found && { leftKey: JSON.parse(found.leftKey), rightKey: JSON.parse(found.rightKey) };
}

// ------------------------------------------------------------------ names

/** A name the rest of the page can read as a path: no dot, not empty. */
const readable = (text) => String(text).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\./g, "_").trim().slice(0, MAX_NAME);

/** The names already used in rows, in lower case: the keys, and the columns made from the objects (address_city). */
export function takenNames(rows) {
	const taken = new Set();
	for (const row of rows) for (const key of Object.keys(row)) taken.add(key.toLowerCase());
	for (const { path } of joinFields(rows)) taken.add(readable(path.join("_")).toLowerCase());
	return taken;
}

/**
 * A free name for each column to add; one already taken gets the name of its source in front.
 * @param {string[][]} paths
 * @param {{ taken?: Set<string>, source: string }} options
 * @returns {string[]}
 */
export function proposeNames(paths, { taken = new Set(), source }) {
	const used = new Set(taken);
	const prefix = readable(source).slice(0, 40).replace(/\s+/g, "_") || "source";
	return paths.map((path) => {
		const base = readable(path.join("_")) || "column";
		const wanted = used.has(base.toLowerCase()) ? `${prefix}_${base}` : base;
		// uniqueName compares as written: what it adds after the name has no case
		const low = uniqueName(wanted.toLowerCase(), used);
		used.add(low);
		return wanted + low.slice(wanted.toLowerCase().length);
	});
}

/** What the user types as a name, made readable without moving the cursor at each space. */
export const typedName = (text) => text.replace(/\./g, "_").slice(0, MAX_NAME);

/** What is wrong with the names of added columns: { [index]: "blank"|"taken" } */
export function nameProblems(names, taken) {
	const used = new Set(taken);
	const problems = {};
	names.forEach((name, i) => {
		const low = name.trim().toLowerCase();
		if (!low) problems[i] = "blank";
		else if (used.has(low)) problems[i] = "taken";
		used.add(low);
	});
	return problems;
}

// ------------------------------------------------------------------ joining

const example = (value) => {
	const text = String(value).trim();
	return text.length > EXAMPLE_LENGTH ? `${text.slice(0, EXAMPLE_LENGTH)}…` : text;
};

/**
 * Finds, for each row of `left`, the rows of `right` with the same key. Keys are compared by matchKey of combine.js.
 * @returns {{ matches: (object[]|null)[], report }} report: { matched, several, unmatched, blank, unused, pairs, examples }
 *   matched + unmatched + blank = rows of left; several: matched by more than one row; unused: rows of right that
 *   match nothing; pairs: matches in all; examples: the first keys without a match
 */
export function matchRows(left, right, leftKey, rightKey) {
	const index = new Map();
	for (const row of right) {
		const key = keyOf(row, rightKey);
		if (key === null) continue;
		const same = index.get(key);
		if (same) same.push(row);
		else index.set(key, [row]);
	}
	const report = { matched: 0, several: 0, unmatched: 0, blank: 0, unused: right.length, pairs: 0, examples: [] };
	const used = new Set();
	const examples = new Map();
	const matches = left.map((row) => {
		const key = keyOf(row, leftKey);
		if (key === null) {
			report.blank++;
			return null;
		}
		const found = index.get(key);
		if (!found) {
			report.unmatched++;
			if (examples.size < EXAMPLES && !examples.has(key)) examples.set(key, example(valueAt(row, leftKey)));
			return null;
		}
		report.matched++;
		if (found.length > 1) report.several++;
		report.pairs += found.length;
		if (!used.has(found)) {
			used.add(found);
			report.unused -= found.length;
		}
		return found;
	});
	report.examples = [...examples.values()];
	return { matches, report };
}

/** What a join would give, without doing it: { rows, over: null|"rows"|"list" }. over: more than the limits allow */
export function joinSize({ matched, unmatched, blank, pairs }, { several, keep }) {
	const rows = (several === "rows" ? pairs : matched) + (keep ? unmatched + blank : 0);
	return { rows, over: rows > MAX_ROWS ? "rows" : several === "list" && pairs > MAX_LISTED ? "list" : null };
}

/**
 * The rows of `left` with the columns of the rows found by matchRows.
 * @param {{ columns: { path: string[], name: string }[], several: "first"|"rows"|"list", keep: boolean, listName?: string }} options
 *   keep: also the rows without a match, with empty values; listName: the column of the lists (several: "list")
 * @throws {{ code: "tooMany" }}
 */
export function joinRows(left, { matches, report }, { columns, several, keep, listName }) {
	if (joinSize(report, { several, keep }).over) throw Object.assign(new Error("tooMany"), { code: "tooMany" });
	// fromEntries and the spread define "__proto__" as a property like another
	const pick = (row) => Object.fromEntries(columns.map(({ path, name }) => [name, valueAt(row, path) ?? null]));
	const nothing = several === "list" ? {} : Object.fromEntries(columns.map(({ name }) => [name, null]));
	const made = new Map(); // what a group of matches adds, made once
	const added = (found) => {
		let patches = made.get(found);
		if (!patches) {
			patches = several === "list" ? [Object.fromEntries([[listName, found.map(pick)]])] : (several === "first" ? found.slice(0, 1) : found).map(pick);
			made.set(found, patches);
		}
		return patches;
	};
	const rows = [];
	left.forEach((row, i) => {
		if (matches[i]) for (const patch of added(matches[i])) rows.push({ ...row, ...patch });
		else if (keep) rows.push({ ...row, ...nothing });
	});
	return rows;
}

/**
 * Joins one after the other, each on the result of the one before.
 * @param {any[]} items
 * @param {{ id, name, right: object[], leftKey, rightKey, columns, several, keep, listName? }[]} joins
 * @returns {{ rows: object[], joins: object[], dropped: object[] }} joins: with their `report`;
 *   dropped: those that can't be done any more, because they used a column of one that was removed or give too many rows
 */
export function applyJoins(items, joins) {
	let rows = toRows(items);
	const done = [];
	const dropped = [];
	for (const join of joins) {
		const found = rows.some((row) => valueAt(row, join.leftKey) !== undefined) && matchRows(rows, join.right, join.leftKey, join.rightKey);
		if (!found || joinSize(found.report, join).over) {
			dropped.push(join);
			continue;
		}
		rows = joinRows(rows, found, join);
		done.push({ ...join, report: found.report });
	}
	return { rows, joins: done, dropped };
}
