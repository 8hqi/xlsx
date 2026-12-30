// Rows given by an assistant: a list of JSON objects.
import { flattenObject } from "@/utils/excelExport";
import { inferValueType, mergeTypes } from "@/utils/schemaInference";
import { makeColumns } from "@/utils/table";
import { MAX_CELLS, MAX_COLUMNS, MAX_DEPTH } from "./limits";
import { refuse } from "./refuse";

const newNode = () => ({ count: 0, keys: new Map(), items: null });

/**
 * Refuses the rows that would take too long: too deep, too many different names, or too many values once in a table
 * (a name used by one row only is still a column for all of them).
 */
export function checkRows(rows, name) {
	const root = newNode();
	let names = 0;
	let values = 0;
	const stack = rows.map((row) => [row, root, 1]);
	while (stack.length) {
		const [value, node, depth] = stack.pop();
		if (++values > MAX_CELLS * 2) throw refuse(`${name} holds too many values: ${MAX_CELLS} at most. Send fewer rows, in several calls.`);
		if (value === null || typeof value !== "object") continue;
		if (depth > MAX_DEPTH) throw refuse(`${name} has objects or lists nested more than ${MAX_DEPTH} levels deep. Flatten them first.`);
		if (Array.isArray(value)) {
			node.items ??= newNode();
			for (const item of value) stack.push([item, node.items, depth + 1]);
			continue;
		}
		node.count++;
		for (const key of Object.keys(value)) {
			if (key === "__proto__") throw refuse(`${name} has a key named "__proto__", which is not allowed. Rename it.`);
			if (key.length > 255) throw refuse(`${name} has a key longer than 255 characters. Shorten it.`);
			let child = node.keys.get(key);
			if (!child) {
				if (++names > MAX_COLUMNS) throw refuse(`${name} has more than ${MAX_COLUMNS} different column names. Values used as names (dates, ids) belong in a column of their own.`);
				node.keys.set(key, child = newNode());
			}
			stack.push([value[key], child, depth + 1]);
		}
	}
	// a child is only reached through its parent: the depth is bounded above
	const cells = (node) => node.count * node.keys.size + [...node.keys.values(), ...(node.items ? [node.items] : [])].reduce((n, child) => n + cells(child), 0);
	if (cells(root) > MAX_CELLS) throw refuse(`${name} makes a table of more than ${MAX_CELLS} cells, empty ones included. Send fewer rows, in several calls.`);
}

/**
 * Objects -> a table (see utils/table.js), nested objects becoming "parent.child" columns.
 * @param {string[]} [wanted] the columns to keep, in this order
 */
export function rowsToTable(rows, name, wanted) {
	checkRows(rows, name);
	const flat = rows.map((row) => flattenObject(row));
	const names = new Set(flat.flatMap((row) => Object.keys(row)));
	if (flat.length * names.size > MAX_CELLS) throw refuse(`${name} makes a table of more than ${MAX_CELLS} cells, empty ones included. Send fewer rows, in several calls.`);
	if (wanted) {
		const unknown = rows.length ? wanted.find((c) => !names.has(c)) : undefined;
		if (unknown !== undefined) throw refuse(`No row has a column ${JSON.stringify(unknown)}. The columns are: ${[...names].slice(0, 100).map((n) => JSON.stringify(n)).join(", ")}.`);
		if (new Set(wanted).size !== wanted.length) throw refuse("arguments.columns names the same column twice.");
	}
	const columns = makeColumns(wanted ?? [...names]);
	return { columns, rows: flat.map((row) => columns.map((c) => (Object.hasOwn(row, c.name) ? row[c.name] : null))) };
}

/** Type of the values of a column, null when they are all empty. */
export const columnType = (rows, index) => rows.reduce((type, row) => mergeTypes(type, inferValueType(row[index])), null);

/** Row of a table -> object with the names of its columns. */
export const toObject = ({ columns }, row) => Object.fromEntries(columns.map((c, i) => [c.name, row[i] ?? null]));
