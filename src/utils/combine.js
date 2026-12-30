// Combining tables (see table.js for their shape): several tables under one another, or the columns
// of a second table added to a first one through a shared column. The tables given are never modified.
import { isBlank, makeColumns, uniqueName } from "./table";

// "Prénom " and "prenom" are the same header. Only the accents of Latin, Greek and Cyrillic letters are
// ignored: in other scripts the combining marks are vowels, so removing them would merge different words.
const headerKey = (name) => String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

// takes a free name and marks it as used
const claimName = (name, used) => {
	const free = used.has(name) ? uniqueName(name, used) : name;
	used.add(free);
	return free;
};

/**
 * Index in `columns` of every column of a source; the unknown ones are added to `columns`.
 * A column of the result receives at most one column of the source, so "Name" and "name" of the same
 * file stay apart. The exact spelling is looked for first.
 */
function placeColumns(source, columns) {
	const taken = new Set();
	const targets = new Array(source.length).fill(-1);
	const byName = new Map();
	const byKey = new Map();
	columns.forEach((c, i) => {
		byName.set(c.name, i);
		if (!byKey.has(c.key)) byKey.set(c.key, []);
		byKey.get(c.key).push(i);
	});
	source.forEach(({ name }, i) => {
		const at = byName.get(name);
		if (at === undefined) return;
		targets[i] = at;
		taken.add(at);
	});
	source.forEach(({ name }, i) => {
		if (targets[i] !== -1) return;
		const key = headerKey(name);
		let at = byKey.get(key)?.find((n) => !taken.has(n));
		if (at === undefined) at = columns.push({ name, key, sources: 0 }) - 1;
		targets[i] = at;
		taken.add(at);
	});
	return targets;
}

/**
 * Puts tables under one another. Columns are matched by name, whatever their case, accents and
 * surrounding spaces; the first spelling is kept. The cells a source does not have are null.
 * @param {{ label: string, table: object }[]} sources
 * @param {{ addSource?: boolean, sourceColumn?: string }} options addSource: a first column holds the label
 * @returns {{ table, report: { rows: number, uneven: string[], sources: { label, rows, missing: string[], only: string[], respelled: { from, to }[] }[] } }}
 *   missing: columns of the result this source does not have; only: columns no other source has;
 *   uneven: every column that at least one source does not have.
 */
export function stackTables(sources, { addSource = false, sourceColumn = "Source" } = {}) {
	const columns = [];
	const placed = sources.map(({ table }) => {
		const targets = placeColumns(table.columns, columns);
		for (const at of targets) columns[at].sources++;
		return targets;
	});

	const offset = addSource ? 1 : 0;
	const width = columns.length + offset;
	const rows = [];
	const report = sources.map(({ label, table }, s) => {
		const targets = placed[s];
		for (const row of table.rows) {
			const out = new Array(width).fill(null);
			if (addSource) out[0] = label;
			for (let i = 0; i < targets.length; i++) out[targets[i] + offset] = row[i] ?? null;
			rows.push(out);
		}
		const has = new Set(targets);
		return {
			label,
			rows: table.rows.length,
			missing: columns.filter((_, i) => !has.has(i)).map((c) => c.name),
			only: sources.length > 1 ? columns.filter((c, i) => has.has(i) && c.sources === 1).map((c) => c.name) : [],
			respelled: table.columns
				.map((c, i) => ({ from: c.name, to: columns[targets[i]].name }))
				.filter(({ from, to }) => from !== to),
		};
	});

	const names = columns.map((c) => c.name);
	if (addSource) names.unshift(uniqueName(String(sourceColumn ?? "").trim() || "Source", names));
	return {
		table: { columns: makeColumns(names), rows },
		report: {
			rows: rows.length,
			uneven: columns.filter((c) => c.sources < sources.length).map((c) => c.name),
			sources: report,
		},
	};
}

/**
 * Cell -> the text compared by lookupTables, or null when it is blank. 1 and "1" are the same and the
 * surrounding spaces are ignored, but "007" is not 7: the zeros of a code are part of it.
 */
export function matchKey(value, ignoreCase = false) {
	if (isBlank(value)) return null;
	// the same letter can be stored in two ways ("é", or "e" and an accent)
	const text = String(value).trim().normalize("NFC");
	return ignoreCase ? text.toLowerCase() : text;
}

const columnIndex = (table, name) => {
	const index = table.columns.findIndex((c) => c.name === name);
	if (index === -1) throw new Error(`Unknown column: ${name}`);
	return index;
};

const SAMPLE_KEYS = 10;

/**
 * Adds columns of `right` to the rows of `left` that have the same key, like VLOOKUP with an exact match.
 * A row of `left` gives at most one row: when a key is several times in `right`, its first row is used.
 * @param {{ leftKey: string, rightKey: string, columns: string[], keep?: "all"|"matched", ignoreCase?: boolean }} options
 *   leftKey, rightKey, columns: names of columns; keep "matched" leaves out the rows without a match
 * @returns {{ table, report }} report:
 *   matched + unmatched + blankKeys = rows of left; dropped: those left out of the result;
 *   unmatchedKeys: the first different keys without a match; duplicateKeys: [{ key, count }] of right;
 *   unusedRight: rows of right whose key is blank or not in left; renamed: [{ from, to }] added columns
 */
export function lookupTables(left, right, { leftKey, rightKey, columns, keep = "all", ignoreCase = false }) {
	const leftIndex = columnIndex(left, leftKey);
	const rightIndex = columnIndex(right, rightKey);
	const picked = columns.map((name) => columnIndex(right, name));

	const index = new Map(); // key -> { row, count, used, key as written }
	let blankRight = 0;
	for (const row of right.rows) {
		const key = matchKey(row[rightIndex], ignoreCase);
		if (key === null) {
			blankRight++;
			continue;
		}
		const entry = index.get(key);
		if (entry) entry.count++;
		else index.set(key, { row, count: 1, used: false, key: String(row[rightIndex]).trim() });
	}

	const rows = [];
	const unmatchedKeys = new Set();
	const width = left.columns.length;
	let matched = 0;
	let unmatched = 0;
	let blankKeys = 0;
	for (const row of left.rows) {
		const key = matchKey(row[leftIndex], ignoreCase);
		const entry = key === null ? undefined : index.get(key);
		if (entry) {
			matched++;
			entry.used = true;
		} else if (key === null) blankKeys++;
		else {
			unmatched++;
			if (unmatchedKeys.size < SAMPLE_KEYS) unmatchedKeys.add(String(row[leftIndex]).trim());
		}
		if (!entry && keep === "matched") continue;
		const out = new Array(width + picked.length).fill(null);
		for (let i = 0; i < width; i++) out[i] = row[i] ?? null;
		if (entry) for (let i = 0; i < picked.length; i++) out[width + i] = entry.row[picked[i]] ?? null;
		rows.push(out);
	}

	const duplicateKeys = [];
	let unusedRight = blankRight;
	for (const { key, count, used } of index.values()) {
		if (count > 1) duplicateKeys.push({ key, count });
		if (!used) unusedRight += count;
	}

	const names = left.columns.map((c) => c.name);
	const used = new Set(names);
	const renamed = [];
	for (const from of columns) {
		const to = claimName(from, used);
		if (to !== from) renamed.push({ from, to });
		names.push(to);
	}
	return {
		table: { columns: makeColumns(names), rows },
		report: {
			matched,
			unmatched,
			blankKeys,
			dropped: left.rows.length - rows.length,
			unmatchedKeys: [...unmatchedKeys],
			duplicateKeys,
			unusedRight,
			renamed,
		},
	};
}

const MAX_COLUMNS = 100;

// different keys of every column, read on rows spread over the whole table
const sampleColumns = (table, size) => {
	const step = Math.max(1, table.rows.length / size);
	const rows = [];
	for (let at = 0; at < table.rows.length; at += step) rows.push(table.rows[Math.floor(at)]);
	return table.columns.slice(0, MAX_COLUMNS).map(({ name }, i) => {
		const values = new Set();
		let filled = 0;
		for (const row of rows) {
			const key = matchKey(row[i], true);
			if (key === null) continue;
			filled++;
			values.add(key);
		}
		// "Customer ID", "customer_id" and "customerId" are close enough for a suggestion
		return { name, label: headerKey(name).replace(/[^\p{L}\p{N}]/gu, ""), values, distinct: filled ? values.size / filled : 0 };
	});
};

const nameScore = (a, b) => {
	if (!a || !b) return 0;
	if (a === b) return 1;
	// "customerid" and "id"
	return a.endsWith(b) || b.endsWith(a) ? 0.4 : 0;
};

/**
 * The columns that most likely identify the same things in both tables, or null.
 * Judged on their names, on the values they share and on how few values repeat in `right`.
 * @returns {{ leftKey: string, rightKey: string } | null}
 */
export function suggestKeys(left, right) {
	const lefts = sampleColumns(left, 200);
	const rights = sampleColumns(right, 2000);
	let best = null;
	let bestScore = 0;
	for (const l of lefts) {
		for (const r of rights) {
			let shared = 0;
			for (const v of l.values) if (r.values.has(v)) shared++;
			const overlap = l.values.size ? shared / l.values.size : 0;
			const score = r.distinct * (overlap + 0.6 * nameScore(l.label, r.label));
			if (score > bestScore) {
				bestScore = score;
				best = { leftKey: l.name, rightKey: r.name };
			}
		}
	}
	return bestScore >= 0.2 ? best : null;
}
