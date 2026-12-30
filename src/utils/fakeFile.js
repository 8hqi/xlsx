import * as XLSX from "xlsx";
import { tablesToWorkbook } from "./excelExport";
import { generateItems, itemsToRows } from "./fakeData";
import { tableToCsv } from "./table";

export const FORMATS = {
	json: "application/json",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	csv: "text/csv;charset=utf-8",
};
const EXCEL_ROWS = 1048575; // without the header

/**
 * The whole file: text for JSON and CSV, bytes for Excel.
 * @throws {{ code: "excelRows" }}
 */
export function buildFile(fields, settings, format) {
	const items = generateItems(fields, settings);
	if (format === "json") return JSON.stringify(items, null, 2);
	const table = itemsToRows(fields, items);
	// without the mark at the start, Excel shows the accents of a CSV file wrongly
	if (format === "csv") return `\ufeff${tableToCsv(table)}`;
	if (table.rows.length > EXCEL_ROWS) throw Object.assign(new Error("Too many rows"), { code: "excelRows" });
	return XLSX.write(tablesToWorkbook([{ name: "data", ...table }]), { type: "array", bookType: "xlsx", compression: true });
}

/** Same, out of the page so that it does not freeze. signal stops it. */
export function makeFile(fields, settings, format, signal) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL("../workers/fakeData.worker.js", import.meta.url));
		const end = (fn, value) => {
			worker.terminate();
			fn(value);
		};
		signal?.addEventListener("abort", () => end(reject, new DOMException("Stopped", "AbortError")), { once: true });
		worker.onmessage = ({ data }) => (data.error ? end(reject, Object.assign(new Error(data.error), { code: data.error })) : end(resolve, new Blob([data.content], { type: FORMATS[format] })));
		worker.onerror = () => end(reject, Object.assign(new Error("failed"), { code: "failed" }));
		worker.postMessage({ fields, settings, format });
	});
}
