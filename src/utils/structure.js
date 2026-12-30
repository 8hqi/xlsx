// The structure given to extracted data: one table of dbMapping.js, with a source for each of its columns.
import { COLUMN_TYPES, SOURCE_KINDS, autoMapping, columnValue, fieldPaths, getPath, newColumn, newTable, splitPath } from "./dbMapping";
import { isPlainObject } from "./jsonGraph";
import { matchColumns } from "./matchColumns";
import { inferValueType, mergeTypes } from "./schemaInference";

const SAMPLE = 200;
const MAX_COLUMNS = 500;
const VALUE_TYPE = { integer: "integer", bigint: "integer", float: "number", decimal: "number", boolean: "boolean", date: "date" };

/** A structure made from the data: nested objects become columns, lists stay together as JSON. */
export function autoTable(items, name) {
	const { tables: [main, ...others] } = autoMapping(items, { rootName: name });
	// a number made here (1, 2, 3…) would be the same the next time, and hide the new rows
	// a list that is missing in some rows is seen as a value too: it only gets the column made below
	const lists = new Set(others.map((o) => o.rowsFrom));
	const columns = main.columns.filter((c) => c.source.kind !== "row" && !(c.source.kind === "field" && lists.has(c.source.path)));
	const names = new Set(columns.map((c) => c.name));
	for (const { rowsFrom } of others) {
		if (others.some((o) => rowsFrom.startsWith(`${o.rowsFrom}.`))) continue; // inside another list
		const base = rowsFrom.replace(/[^A-Za-z0-9_]+/g, "_").toLowerCase() || "list";
		let column = base;
		for (let n = 2; names.has(column); n++) column = `${base}_${n}`;
		names.add(column);
		columns.push({ ...newColumn(column), type: "json", source: { kind: "field", path: rowsFrom } });
	}
	return { ...main, columns };
}

/** The type, made wider when a value doesn't fit in it: 10 in a sheet doesn't mean that 1.5 is wrong there. */
function widened(type, items, path) {
	let wide = type;
	for (const item of items) {
		const raw = getPath(item, path);
		if (raw === null || raw === undefined || columnValue(raw, wide).ok) continue;
		const merged = mergeTypes(wide, inferValueType(raw));
		wide = columnValue(raw, merged).ok ? merged : "string";
		if (wide === "string") break;
	}
	return wide;
}

/**
 * A structure with these very columns, each one matched to the data by its name.
 * @param {{ name, type, key?, automatic? }[]} columns automatic: the database numbers the rows itself
 * @param {{ guessed?: boolean }} [options] guessed: the types come from the values of a file, nobody declared them
 * @returns a table; `unsure: true` on a column whose match has to be checked
 */
export function tableFor(columns, items, name = "data", { guessed = false } = {}) {
	const all = fieldPaths(items, "");
	const fields = all.filter(({ path, type }) => type !== "json" || !all.some((other) => other.path.startsWith(`${path}.`)));
	const rows = items.slice(0, SAMPLE).map((item) => fields.map((f) => getPath(item, f.path) ?? null));
	const matches = matchColumns(
		columns.map((c) => ({ path: splitPath(c.name), type: VALUE_TYPE[c.type] ?? "text" })),
		{ columns: fields.map((f) => ({ name: f.path })), rows });
	return {
		...newTable(name),
		columns: columns.map((c, i) => {
			const { column, sure } = matches[i];
			const use = column !== null && (sure || !c.automatic);
			const type = COLUMN_TYPES.includes(c.type) ? c.type : "string";
			return {
				...newColumn(c.name),
				type: guessed && use ? widened(type, items, fields[column].path) : type,
				key: Boolean(c.key),
				...(use && { source: { kind: "field", path: fields[column].path } }),
				...(use && !sure && { unsure: true }),
			};
		}),
	};
}

/** What is kept of a structure in the account: no data, no server. */
export const structureData = ({ name, rowsFrom, columns }) => ({
	name, rowsFrom, columns: columns.map((c) => ({ name: c.name, type: c.type, key: c.key, source: c.source })),
});

/** A saved or shared structure -> a table, or null when anything in it is wrong. Unknown properties are left out. */
export function cleanTable(data) {
	if (!isPlainObject(data) || typeof data.name !== "string" || typeof data.rowsFrom !== "string") return null;
	if (!Array.isArray(data.columns) || data.columns.length === 0 || data.columns.length > MAX_COLUMNS) return null;
	const columns = data.columns.map((c) => {
		if (!isPlainObject(c) || typeof c.name !== "string" || !COLUMN_TYPES.includes(c.type) || typeof c.key !== "boolean") return null;
		const { kind, path, value } = isPlainObject(c.source) ? c.source : {};
		if (!SOURCE_KINDS.includes(kind)) return null;
		const source = { kind };
		if (["field", "parent", "root"].includes(kind)) {
			if (typeof path !== "string") return null;
			source.path = path;
		}
		if (kind === "const") {
			if (typeof value !== "string") return null;
			source.value = value;
		}
		return { ...newColumn(c.name), type: c.type, key: c.key, source };
	});
	return columns.includes(null) ? null : { ...newTable(data.name.replace(/[\u0000-\u001f\u007f]+/g, " ")), rowsFrom: data.rowsFrom, columns };
}

/** A saved structure used for a file or a table whose columns can't change: only the sources are taken. */
export const takeSources = (table, saved) => ({
	...table,
	rowsFrom: saved.rowsFrom,
	columns: table.columns.map(({ unsure, ...column }) => {
		const same = saved.columns.find((c) => c.name === column.name);
		return same ? { ...column, source: same.source } : { ...column, ...(unsure && { unsure }) };
	}),
});

/** What keeps a structure from being used: { code: "empty"|"blank"|"repeated", name? }, or null. */
export function structureProblem(table) {
	if (table.columns.length === 0) return { code: "empty" };
	const seen = new Set();
	for (const { name } of table.columns) {
		if (!name.trim()) return { code: "blank" };
		if (seen.has(name.toLowerCase())) return { code: "repeated", name };
		seen.add(name.toLowerCase());
	}
	return null;
}
