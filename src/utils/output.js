// Output formats shared by the converter and the JSON structure page
import { jsonToRows } from "./excelExport";
import { makeColumns, tableToCsv } from "./table";

/**
 * The JSON to deliver: the list itself, or the list under a key ({ "customers": [...] }).
 * @param {{ root: "array"|"object", rootKey: string }} output
 */
export function wrapOutput(items, output = {}) {
	if (output.root === "object" && String(output.rootKey ?? "").trim()) {
		return { [output.rootKey.trim()]: items };
	}
	return items;
}

/** One JSON object per line (JSON Lines / NDJSON), as bulk APIs and log tools expect. */
export const toJsonLines = (items) => items.map((item) => JSON.stringify(item)).join("\n") + (items.length ? "\n" : "");

/** CSV with nested keys flattened into "parent.child" columns. */
export function toCsv(items) {
	const rows = jsonToRows(items);
	const names = new Set();
	for (const row of rows) for (const name of Object.keys(row)) names.add(name);
	const header = [...names];
	const table = { columns: makeColumns(header), rows: rows.map((row) => header.map((name) => row[name] ?? null)) };
	return tableToCsv(table, "\n").slice(0, -1);
}
