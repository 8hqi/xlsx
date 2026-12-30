// The work of the converter page, from the file to the keys:
//   sheet of the file -> cleaning steps (clean.js) -> checks (checks.js) and shape (converter.js)
//
// work = {
//   fileName, sheets, active,
//   shapes: { [sheet index]: shape },            // sources are positions in the cleaned columns
//   prep: { [sheet index]: { steps, checks, off } },  // off: the keys before a "split" step was turned off
//   emptyCells, output,
// }
// Cells corrected by the user are written in the sheet itself, before the cleaning steps: a step added
// later (hiding e-mails for example) applies to them too.
import { columnIds, columnsBefore, newStep } from "./clean";
import {
	applyMapping,
	convertValue,
	findNode,
	initialShape,
	mappingColumns,
	matchHeaderRow,
	renameNode,
	sheetView,
	walk,
} from "./converter";
import { tableToSheet, uniqueName } from "./table";

export const DEFAULT_OUTPUT = { root: "array", rootKey: "data" };
const NO_PREP = { steps: [], checks: [] };

export const prepOf = (work, sheet = work.active) => work.prep?.[sheet] ?? NO_PREP;

/** Newly read sheets -> the work, on the first sheet that holds rows. */
export function startWork(fileName, sheets) {
	const views = sheets.map(sheetView);
	return {
		fileName,
		sheets,
		active: Math.max(0, views.findIndex((v) => v.rowCount > 0)),
		shapes: Object.fromEntries(views.map((v, i) => [i, initialShape(v.columns)])),
		prep: {},
		emptyCells: "null",
		output: DEFAULT_OUTPUT,
	};
}

/** Columns of a sheet after its steps, each with what it is (see columnIds). No row is read. */
const columnsAfter = (base, steps) => {
	const ids = columnIds(base.columns, steps);
	return columnsBefore(base.columns, steps).map((c, i) => ({ ...c, id: ids[i] }));
};

// children of the group `parentId` (null: top level) with one more node
const append = (nodes, parentId, node) =>
	parentId === null
		? [...nodes, node]
		: nodes.map((n) => (n.kind !== "group" ? n : { ...n, children: append(n.children, n.id === parentId ? null : parentId, node) }));

/**
 * The shape after the cleaned columns changed (a step was added, edited, moved or removed).
 * A key stays on its column wherever that column went, and follows its name unless the user chose another one.
 * Keys of columns that are gone are dropped, new columns get one at the end.
 * before, after: columns with an id. known: shape and columns where a column that comes back had a key.
 */
export function syncShape(shape, before, after, known = null) {
	const idOf = (c, i) => c.id ?? String(i);
	if (before.length === after.length && before.every((c, i) => c.name === after[i].name && idOf(c, i) === idOf(after[i], i))) return shape;
	const position = new Map(after.map((c, i) => [idOf(c, i), i]));
	const used = new Set();
	const renamed = [];
	const place = (node) => {
		if (node.kind === "group") {
			const children = node.children.map(place).filter(Boolean);
			return children.length > 0 ? { ...node, children } : null;
		}
		if (node.kind === "concat") {
			const parts = node.parts.map(place).filter(Boolean);
			if (parts.length > 1) return { ...node, parts };
			return parts.length === 0 ? null : { ...parts[0], key: node.key, include: node.include, identify: Boolean(node.identify) };
		}
		const from = before[node.source];
		const source = from && position.get(idOf(from, node.source));
		if (source === undefined) return null;
		used.add(source);
		const moved = { ...node, id: `c${source}`, source };
		if (node.key === from.name && from.name !== after[source].name) renamed.push([moved.id, after[source].name]);
		return moved;
	};
	let next = shape.map(place).filter(Boolean);
	// a refused rename (the key is taken) leaves the key as it is
	for (const [id, name] of renamed) next = renameNode(next, id, name).nodes ?? next;

	const remembered = new Map();
	if (known) {
		const remember = (node, parentId, include = true) => {
			if (node.kind === "group") node.children.forEach((n) => remember(n, node.id));
			else if (node.kind === "concat") node.parts.forEach((n) => remember(n, parentId, node.include));
			else if (known.columns[node.source]) {
				remembered.set(idOf(known.columns[node.source], node.source), { node: { ...node, include: include && node.include }, parentId });
			}
		};
		known.shape.forEach((n) => remember(n, null));
	}
	after.forEach((column, source) => {
		if (used.has(source)) return;
		const old = remembered.get(idOf(column, source));
		const parent = old?.parentId ? findNode(next, old.parentId)?.node : null;
		const taken = (parent?.children ?? next).map((n) => n.key);
		const node = { kind: "field", include: true, type: "auto", ...old?.node, id: `c${source}`, source };
		next = append(next, parent?.id ?? null, { ...node, key: uniqueName(old?.node.key ?? column.name, taken) });
	});
	return next;
}

const patchSheet = (work, patch) => ({
	...work,
	sheets: work.sheets.map((s, i) => (i === work.active ? patch(s) : s)),
});

/** Other cleaning steps for the active sheet; its keys follow. */
export function withSteps(work, steps) {
	const base = sheetView(work.sheets[work.active]);
	const prep = prepOf(work);
	const before = columnsAfter(base, prep.steps);
	const after = columnsAfter(base, steps);
	const shape = work.shapes[work.active];
	const wasOn = new Map(prep.steps.map((s) => [s.id, s.on]));
	const splits = steps.filter((s) => s.type === "split" && wasOn.has(s.id));

	const back = splits.find((s) => s.on && !wasOn.get(s.id));
	const known = back && prep.off?.[back.id];
	// nothing changed since the step was turned off: the keys are as they were, groups and combinations included
	const next = known && JSON.stringify(known.left) === JSON.stringify(shape)
		? syncShape(known.shape, known.columns, after)
		: syncShape(shape, before, after, known);

	const off = Object.fromEntries(splits.filter((s) => !s.on).map((s) => [
		s.id,
		wasOn.get(s.id) ? { shape, columns: before, left: next } : prep.off?.[s.id],
	]).filter(([, kept]) => kept));
	const { off: _, ...rest } = prep;
	return {
		...work,
		prep: { ...work.prep, [work.active]: { ...rest, steps, ...(Object.keys(off).length > 0 && { off }) } },
		shapes: { ...work.shapes, [work.active]: next },
	};
}

/** The headers are in another row: the columns change, so the keys start again from them. */
export function withHeaderRow(work, headerRow) {
	const next = patchSheet(work, (s) => ({ ...s, headerRow }));
	const columns = columnsBefore(sheetView(next.sheets[next.active]).columns, prepOf(work).steps);
	return { ...next, shapes: { ...work.shapes, [work.active]: initialShape(columns) } };
}

/** One corrected cell of the active sheet. row: index in the rows of the sheet, before any cleaning. */
export function withCell(work, row, column, value) {
	return patchSheet(work, (stored) => {
		const sheet = stored.matrix ? stored : tableToSheet(stored, stored.name);
		const at = (sheet.headerRow ?? 0) + 1 + row;
		return {
			...sheet,
			matrix: sheet.matrix.map((cells, i) => (i === at ? cells.map((c, j) => (j === column ? value : c)) : cells)),
		};
	});
}

/**
 * Applies a saved structure (keys, types, cleaning steps, checks and options) to the active sheet.
 * @returns {{ work, missing: string[], added: string[] }}
 */
export function withStructure(work, data) {
	const stored = work.sheets[work.active];
	const wanted = data.options?.steps ?? [];
	// data hidden by the user stays hidden: a structure that does not mention it must not bring it back
	const covered = new Set(wanted.filter((s) => s.on && s.type === "mask").flatMap((s) => s.columns));
	const ids = new Set(wanted.map((s) => s.id));
	const kept = prepOf(work).steps
		.filter((s) => s.on && s.type === "mask")
		.map((s) => ({ ...s, id: ids.has(s.id) ? newStep("mask").id : s.id, columns: s.columns.filter((c) => !covered.has(c)) }))
		.filter((s) => s.columns.length > 0);
	const steps = [...wanted, ...kept];
	const checks = data.options?.checks ?? [];
	// the file may have its headers in another row than the one shown: use the row that matches best
	const row = matchHeaderRow(stored, mappingColumns(data));
	const next = row === null ? work : patchSheet(work, (s) => ({ ...s, headerRow: row }));
	const columns = columnsBefore(sheetView(next.sheets[next.active]).columns, steps);
	const { nodes, missing, added } = applyMapping(data, columns);
	return {
		work: {
			...next,
			shapes: { ...work.shapes, [work.active]: nodes },
			prep: { ...work.prep, [work.active]: { steps, checks } },
			emptyCells: data.options?.emptyCells ?? work.emptyCells,
			output: data.options?.output ?? work.output,
		},
		missing: [...new Set(missing)],
		added,
	};
}

/** The result of the checks, with the values the chosen types cannot convert added to it. */
export function withTypeProblems(result, shape, rows) {
	const typed = [];
	walk(shape, (node) => {
		if (node.kind === "field" && node.include && node.type && node.type !== "auto") typed.push(node);
	});
	if (typed.length === 0) return result;
	const issues = new Map(result.issues);
	const badRows = new Set(result.badRows);
	for (const { source, type } of typed) {
		const problem = { id: `type:${source}`, type: "valueType", valueType: type };
		for (let r = 0; r < rows.length; r++) {
			if (convertValue(rows[r][source], type).ok) continue;
			const at = `${r}:${source}`;
			issues.set(at, [...(issues.get(at) ?? []), problem]);
			badRows.add(r);
		}
	}
	return { ...result, issues, badRows };
}

/**
 * Text typed in a cell -> its value. A number stays a number only when nothing is lost by it
 * ("007" and "1.50" stay text), and a cell that held text keeps holding text.
 */
export function parseCell(text, previous) {
	if (text.trim() === "") return null;
	if (typeof previous === "boolean" && /^(true|false)$/i.test(text.trim())) return /^true$/i.test(text.trim());
	if (typeof previous === "string") return text;
	const n = Number(text);
	return Number.isFinite(n) && String(n) === text.trim() ? n : text;
}

const CELLS_KEPT = 300_000;

/** Whether the work is small enough to be written in sessionStorage at every change. */
export const isStorable = (work) =>
	!work || work.sheets.reduce((n, s) => n + (s.matrix ?? s.rows).length * (s.letters ?? s.columns).length, 0) <= CELLS_KEPT;
