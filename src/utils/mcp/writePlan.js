// What a writing will change, worked out before it is done.
//
// plan = {
//   before     rows there now
//   added, changed, removed
//   unchanged  rows already there and written again with the same values
//   left       rows of the data left out: already there, or twice in the data
//   repeated   rows of the data that only write again over a row of the same data
//   reordered  the same rows, in another order
//   emptied    names of the columns that lose their values
//   columns: { name, key }[]
//   samples: { added: any[][], changed: { before, after, cells: number[] }[], removed: any[][] }   the first ones
// }
import { previewSqlite } from "../sqliteFile";
import { runAll, runSteps } from "../steps";
import { cellRules, checkColumns, keyReader, newRowsSteps, readTableFile } from "../tableFile";

export const SAMPLE_ROWS = 50;
const EMPTY = { before: 0, added: 0, changed: 0, unchanged: 0, repeated: 0, left: 0, removed: 0, reordered: false, emptied: [] };

/** Replacing: the old and the new rows are paired by key, or by their whole content without one. */
function* replaceSteps(file, rows, columns) {
	const { stored, compared } = cellRules(file);
	const hasKeys = columns.some((c) => c.key && !c.skip);
	const keyIn = keyReader(file, columns);
	const texts = (row) => columns.map((c, i) => compared(row[i], c));
	const nameOf = (row, content) => (hasKeys ? keyIn(row) : null) ?? `=${content.join()}`;

	const waiting = new Map(); // key -> indexes of the old rows
	for (let i = 0; i < file.rows.length; i++) {
		if (i % 100 === 99) yield;
		const name = nameOf(file.rows[i], texts(file.rows[i]));
		if (waiting.has(name)) waiting.get(name).push(i);
		else waiting.set(name, [i]);
	}
	const plan = { ...EMPTY, before: file.rows.length, samples: { added: [], changed: [], removed: [] } };
	const paired = new Uint8Array(file.rows.length);
	for (let i = 0; i < rows.length; i++) {
		if (i % 100 === 99) yield;
		const after = columns.map((c, n) => stored(rows[i][n], c));
		const content = texts(after);
		const list = waiting.get(nameOf(after, content));
		const at = list?.length ? list[0] : undefined;
		if (at === undefined) {
			plan.added++;
			if (plan.samples.added.length < SAMPLE_ROWS) plan.samples.added.push(after);
			continue;
		}
		list.shift();
		paired[at] = 1;
		if (at !== i) plan.reordered = true;
		const before = file.rows[at];
		const was = texts(before);
		const cells = content.flatMap((text, n) => (text === was[n] ? [] : [n]));
		if (cells.length === 0) plan.unchanged++;
		else {
			plan.changed++;
			if (plan.samples.changed.length < SAMPLE_ROWS) plan.samples.changed.push({ before, after, cells });
		}
	}
	for (let i = 0; i < file.rows.length; i++) {
		if (paired[i]) continue;
		plan.removed++;
		if (plan.samples.removed.length < SAMPLE_ROWS) plan.samples.removed.push(file.rows[i]);
	}
	yield;
	plan.emptied = columns.filter((c, i) => c.skip && file.rows.some((row) => compared(row[i], c) !== compared(null, c))).map((c) => c.name);
	return plan;
}

/** What writeTableFile would do, with the same options (file null: a new file). A generator, see steps.js. */
export function* fileSteps({ file, format, rows, columns, mode }) {
	const shape = columns.map(({ name, key }) => ({ name, key: Boolean(key) }));
	if (file) checkColumns(file, columns);
	if (file?.columns.length && mode === "replace") return { ...(yield* replaceSteps(file, rows, columns)), columns: shape };
	const keys = columns.flatMap((c, i) => (c.key ? [i] : []));
	const old = file?.rows ?? [];
	const added = mode === "new" && keys.length ? yield* newRowsSteps(old, rows, keys, file && keyReader(file, columns)) : rows;
	const { stored } = cellRules(file ?? { format });
	return {
		...EMPTY, before: old.length, added: added.length, left: rows.length - added.length, columns: shape,
		samples: { added: added.slice(0, SAMPLE_ROWS).map((row) => columns.map((c, i) => stored(row[i], c))), changed: [], removed: [] },
	};
}
export const planFile = (options) => runAll(fileSteps(options));

/** What writeSqlite would do, with the same options. */
export function* sqliteSteps(SQL, bytes, options) {
	return { ...EMPTY, ...(yield* previewSqlite(SQL, bytes, options, SAMPLE_ROWS)) };
}
export const planSqlite = (SQL, bytes, options) => runAll(sqliteSteps(SQL, bytes, options));

// a file read again after it changed: long for a big workbook, and the same until its next change
const readings = new WeakMap();
function readNow({ name, bytes: chosen, info }, bytes) {
	if (bytes === chosen) return info;
	const kept = readings.get(bytes);
	if (kept && kept.asked === info.sheet) return kept.file;
	const file = readTableFile(name, bytes, { sheet: info.sheet });
	if (file.sheet !== info.sheet) throw Object.assign(new Error("changed"), { code: "changed" });
	readings.set(bytes, { asked: info.sheet, file });
	return file;
}

/** The columns as writeTableFile wants them. */
export const fileColumns = (table) => table.columns.map((c) => ({ ...c, skip: c.source.kind === "none" }));

/**
 * The plan for a destination (see Destination.jsx), without holding the page.
 * @param {{ kind: "file"|"sqlite", target, bytes, table, rows, mode, create, loadSqlite }} input bytes: the file as it is now
 * @throws as the writing would
 */
export async function planWriting({ kind, target, bytes, table, rows, mode, create, loadSqlite }, signal) {
	if (kind === "sqlite") return runSteps(sqliteSteps(await loadSqlite(), target.isNew ? new Uint8Array() : bytes, { table, rows, mode, create }), signal);
	const file = target.isNew ? null : readNow(target, bytes);
	return runSteps(fileSteps({ file, format: target.format, rows, mode, columns: fileColumns(table) }), signal);
}

export const changesNothing = (plan) => plan.added + plan.changed + plan.removed === 0 && !plan.reordered;

/** Share (0 to 100) of the rows already there that will be changed or removed, when it is large enough to be told; else 0. */
export function heavyShare({ before, changed, removed }) {
	const share = before ? (changed + removed) / before : 0;
	return changed + removed >= 3 && share >= 0.5 ? Math.floor(share * 100) : 0;
}
