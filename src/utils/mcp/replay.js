// Running a saved recipe again: what of it still holds, now that the server, the data and the file may have changed.
import { MODES, TARGETS } from "../dbTargets";
import { expandRows, getPath } from "../dbMapping";
import { valueAt } from "../fetchPages";
import { loadSqlite } from "../pickFile";
import { readSqlite } from "../sqliteFile";
import { readTableFile } from "../tableFile";
import { buildArguments, isReadOnly, resultData, rowSources } from "./extract";
import { fieldsOf, runSource } from "./runSource";

const FILE_MODES = ["append", "new", "replace"];

// ------------------------------------------------------------------ destination

/**
 * The destination on screen (see Destination.jsx) as a recipe keeps it, or null when none is chosen.
 * online: the kinds written by OnlineWrite.jsx
 */
export function savedDestination({ kind, format, file, db, online: account, fileMode, dbMode, target, createTables }, table, online = []) {
	const written = table.columns.some((c) => c.key && c.source.kind !== "none");
	if (kind === "script") return { kind, mode: dbMode, target, createTables };
	if (kind === "file") {
		if (!file) return null;
		// a file made for this data is kept the same as the data: adding the rows each time would repeat them
		const mode = file.isNew ? "replace" : fileMode;
		return { kind, mode, format: (file.isNew && file.format) || format, name: file.name, ...(file.info?.sheet && { sheet: file.info.sheet }) };
	}
	if (kind === "sqlite") {
		if (!db) return null;
		const mode = db.table ? dbMode : written ? "upsert" : "insert";
		return { kind, mode, name: db.name, table: db.table || table.name };
	}
	if (!online.includes(kind) || !account) return null;
	// a Google sheet: its spreadsheet and tab; a database: its schema and table. The access itself is never kept
	// what was made for this data, once written: the next update goes there, and doesn't repeat the rows
	const { mode, name, spreadsheet, tab, schema, isNew } = account.made ? { ...account, ...account.made } : account;
	const texts = { name, id: spreadsheet, sheet: tab, target: schema, ...(schema !== undefined && { table: isNew ? table.name : name }) };
	const kept = isNew && schema !== undefined && written ? "upsert" : mode ?? dbMode;
	return { kind, mode: kept, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => typeof v === "string")) };
}

/**
 * What to change in the destination on screen to get the saved one; the file itself is given by openSaved.
 * An online destination gets `restore`: the saved one. null: this kind of destination is not known here.
 */
export function restoredDestination(saved, online = []) {
	const { kind, mode, format, target, createTables } = saved;
	if (kind === "file") {
		return { kind, file: null, ...(FILE_MODES.includes(mode) && { fileMode: mode }), ...(["xlsx", "csv", "json", "jsonl", "pdf"].includes(format) && { format }) };
	}
	const patch = { kind, ...(MODES.includes(mode) && { dbMode: mode }) };
	if (kind === "sqlite") return { ...patch, db: null };
	if (kind === "script") return { ...patch, ...(TARGETS[target]?.family === "sql" && { target }), ...(createTables !== undefined && { createTables }) };
	return online.includes(kind) ? { ...patch, online: null, restore: saved } : null;
}

let opened = 0;

/**
 * The file of a recipe, once opened -> { patch, note }: what to change in the destination, and what is not as before
 * ("sheetGone": another sheet is shown; "tableNew": the table will be created).
 * @param {{ name, bytes, handle, file? }} picked of openFile in pickFile.js
 * @throws the codes of readTableFile and readSqlite
 */
export async function openSaved(saved, picked) {
	const id = `r${++opened}`;
	if (saved.kind === "sqlite") {
		const tables = readSqlite(await loadSqlite(), picked.bytes);
		const known = tables.some((tb) => tb.name === saved.table);
		return { patch: { db: { ...picked, id, tables, table: known ? saved.table : "" } }, note: known ? null : "tableNew" };
	}
	// a PDF can't be read back: it is made again
	if (saved.format === "pdf") return { patch: { file: { ...picked, id, isNew: true, format: "pdf" } }, note: null };
	const info = readTableFile(picked.name, picked.bytes, { sheet: saved.sheet });
	return { patch: { file: { ...picked, id, info } }, note: saved.sheet && info.sheet && info.sheet !== saved.sheet ? "sheetGone" : null };
}

// ------------------------------------------------------------------ source

/** A saved argument as it is typed in its field, or null when the field no longer takes it. */
export function typed({ kind, options }, value) {
	if (kind === "choice") return options.includes(value) ? JSON.stringify(value) : null;
	if (kind === "json") return JSON.stringify(value);
	return value !== null && typeof value === "object" ? null : String(value);
}

/**
 * Finds the tool of a recipe among those of the server, and fills its form.
 * @returns {{ source?, values?, errors?, args?, careful?, problem? }}
 *   careful: the tool may change data, the user has to agree each time
 *   problem: { code: "toolGone"|"argsGone"|"argsRefused", names } what is no longer there; nothing must be run then
 */
export function prepareRun(recipe, sources) {
	const source = sources.find((s) => s.kind === recipe.source.kind && s.name === recipe.source.name);
	if (!source) return { problem: { code: "toolGone", names: [recipe.source.name] } };
	const fields = fieldsOf(source);
	const field = (name) => fields.find((f) => f.name === name);
	const wanted = [...new Set([...Object.keys(recipe.args), ...(recipe.paging.param ? [recipe.paging.param] : [])])];
	const texts = Object.entries(recipe.args).flatMap(([name, value]) => (field(name) ? [[name, typed(field(name), value)]] : []));
	const values = { ...Object.fromEntries(fields.map((f) => [f.name, ""])), ...Object.fromEntries(texts.filter(([, v]) => v !== null)) };
	const { args, errors } = buildArguments(fields, values);
	const found = { source, values, errors, args, careful: source.kind === "tool" && !isReadOnly(source.tool) };

	const gone = wanted.filter((name) => !field(name));
	if (gone.length) return { ...found, problem: { code: "argsGone", names: gone } };
	const refused = [...new Set([...texts.filter(([, v]) => v === null).map(([name]) => name), ...Object.keys(errors)])];
	return refused.length ? { ...found, problem: { code: "argsRefused", names: refused } } : found;
}

/**
 * Reads all the pages of a prepared recipe.
 * @returns {Promise<{ done, run: { sources, source, json, args, fields, first, paging } | null, listGone: boolean }>}
 *   done: of runSource; run: as the page keeps it, null when no data came back; listGone: the list isn't in the reply any more
 */
export async function readRecipe({ recipe, prepared, call, ...options }) {
	const { list, paging, maxPages } = recipe;
	let first = null;
	const done = await runSource({
		...options, source: prepared.source, args: prepared.args, paging, list, maxPages,
		call: async (...given) => {
			const result = await call(...given);
			first ??= result;
			return result;
		},
	});
	const { json } = first ? resultData(first) : {};
	if (json === undefined) return { done, run: null, listGone: false };
	const at = valueAt(json, list.path);
	const sources = rowSources(json);
	const same = sources.find((s) => Boolean(s.single) === Boolean(list.single) && JSON.stringify(s.path) === JSON.stringify(list.path));
	const source = same ?? { ...list, count: Array.isArray(at) ? at.length : 0 };
	return {
		done,
		run: {
			sources: same ? sources : [source, ...sources], source, json, args: prepared.args, fields: fieldsOf(prepared.source), paging,
			// kept only when it answers these very arguments: a numbered page adds its number to them
			first: ["page", "offset"].includes(paging.type) ? null : first,
		},
		listGone: !list.single && at !== null && !Array.isArray(at),
	};
}

// ------------------------------------------------------------------ structure

/** The columns whose value is found in no row: [{ column, path }]. */
export function missingSources(table, items) {
	const rows = expandRows(items, table.rowsFrom);
	if (items.length && rows.length === 0 && table.rowsFrom) return [{ column: table.name, path: table.rowsFrom }];
	const read = {
		field: (row, path) => getPath(row.value, path),
		root: (row, path) => getPath(row.root, path),
		parent: (row, path) => (row.parent ? getPath(row.parent.base, path) : undefined),
	};
	return table.columns.flatMap(({ name, source: { kind, path } }) =>
		(read[kind] && rows.length && !rows.some((row) => read[kind](row, path) !== undefined) ? [{ column: name, path }] : []));
}

const sameName = (a) => (b) => a.name.toLowerCase() === b.name.toLowerCase();

/**
 * What of the saved structure could not be put on the one on screen, whose columns may be those of a file.
 * @returns {{ gone: string[], keys: string[] | null }} gone: saved columns that got a value and are not there any more;
 *   keys: the columns that recognized the rows, when others do now
 */
export function lostColumns(saved, table) {
	const there = (c) => table.columns.some(sameName(c));
	const gone = saved.columns.filter((c) => c.source.kind !== "none" && !there(c)).map((c) => c.name);
	const names = (list) => list.map((c) => c.name.toLowerCase()).sort().join("\n");
	const keys = saved.columns.filter((c) => c.key && there(c));
	return { gone, keys: keys.length && names(keys) !== names(table.columns.filter((c) => c.key)) ? keys.map((c) => c.name) : null };
}
