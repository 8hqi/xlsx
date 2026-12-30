// Compares two tables (see table.js): rows added, removed and changed between "before" and "after".
//
// When are two values the same?
//   - null, undefined and "" are the same: an empty cell.
//   - 1 and "1" are the same (Excel stores both), true and "TRUE" too. "007" and 7 are not, nor "1.0" and 1:
//     a text is only equal to a number when it is written exactly like that number.
//   - Decimal numbers are compared on 15 significant digits, the precision of Excel: 0.30000000000000004 is 0.3.
//     Whole numbers and texts are never rounded: two long identifiers stay different.
//   - Spaces around a text do not count (ignoreSpaces), case counts unless ignoreCase, accents always count.
//     "é" typed as one or as two characters is the same letter.
//
// Which rows are the same record? Those with the same values in the key columns.
//   - A key found several times in a file: rows with the same content are paired first, then the others in their
//     order. What is left over is added or removed. All of them are listed in `duplicates`.
//   - A key whose columns are all empty identifies nothing: such rows are paired only with a row of the same
//     content, else they are added or removed. All of them are listed in `blankKeys`.
// So each row of `after` is either added, changed or unchanged, and each row of `before` removed, changed or unchanged.
import { isBlank, makeColumns, uniqueName } from "./table";

const failure = (code) => Object.assign(new Error(code), { code });

const numberText = (n) => String(Number.isInteger(n) ? n : Number(n.toPrecision(15)));

function valueText(v, { ignoreCase = false, ignoreSpaces = true } = {}) {
	if (v === null || v === undefined) return "";
	if (typeof v === "number") return numberText(v);
	let text = String(v).normalize("NFC");
	if (ignoreSpaces) text = text.trim();
	return ignoreCase ? text.toLowerCase() : text;
}

/** Same value for the comparison, by the rules at the top of this file. */
export function sameValue(a, b, options) {
	if (a === b) return true;
	const x = valueText(a, options);
	const y = valueText(b, options);
	if (x === y) return true;
	if (typeof a === typeof b) return false;
	// "0.30000000000000004" written as text in one file, the number in the other
	if (typeof a === "number" && typeof b === "string") return String(a) === y;
	if (typeof b === "number" && typeof a === "string") return String(b) === x;
	// TRUE written as text
	if (typeof a === "boolean" && typeof b === "string") return x === y.toLowerCase();
	if (typeof b === "boolean" && typeof a === "string") return y === x.toLowerCase();
	return false;
}

// only the accents of Latin, Greek and Cyrillic letters: the marks of other scripts make other words
const looseName = (name) => String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * Pairs the columns by name: the exact name first, then without case, accents and surrounding spaces.
 * A column is used once: "Email" and "email" in the same file stay two columns.
 * @returns {{ shared: { before: number, after: number }[], added: number[], removed: number[] }} column indexes,
 *   shared and added in the order of after
 */
export function pairColumns(before, after) {
	const pairOf = new Array(after.columns.length).fill(-1);
	const taken = new Set();
	for (const nameOf of [String, looseName]) {
		const free = new Map();
		before.columns.forEach((c, i) => {
			if (taken.has(i)) return;
			const name = nameOf(c.name);
			if (free.has(name)) free.get(name).push(i);
			else free.set(name, [i]);
		});
		after.columns.forEach((c, i) => {
			if (pairOf[i] !== -1) return;
			const match = free.get(nameOf(c.name))?.shift();
			if (match === undefined) return;
			pairOf[i] = match;
			taken.add(match);
		});
	}
	const shared = [];
	const added = [];
	pairOf.forEach((match, i) => (match === -1 ? added.push(i) : shared.push({ before: match, after: i })));
	return { shared, added, removed: before.columns.map((_, i) => i).filter((i) => !taken.has(i)) };
}

// one part alone needs no JSON; several are written as JSON so that "a|b","c" and "a","b|c" stay different
const joined = (parts) => (parts.length === 1 ? parts[0] : JSON.stringify(parts));

const rowText = (row, indexes, options) => joined(indexes.map((i) => valueText(row[i], options)));

/** Key -> row indexes, and the rows whose key is empty. */
function rowsByKey(rows, indexes, options) {
	const byKey = new Map();
	const blank = [];
	rows.forEach((row, r) => {
		if (indexes.every((i) => isBlank(row[i]))) {
			blank.push(r);
			return;
		}
		const key = rowText(row, indexes, options);
		const same = byKey.get(key);
		if (same) same.push(r);
		else byKey.set(key, [r]);
	});
	return { byKey, blank };
}

const repeated = (byKey) => {
	const rows = [];
	for (const same of byKey.values()) if (same.length > 1) for (const r of same) rows.push(r);
	return rows.sort((a, b) => a - b);
};

/**
 * Compares two tables. The order of the rows and of the columns does not matter.
 * @param {object} options
 *   keys: names, in `after`, of the columns that identify a row
 *   columns: names, in `after`, of the columns to compare (all the shared ones by default)
 *   ignoreCase (false), ignoreSpaces (true): see the rules at the top of this file
 * @returns added: rows of after; removed: rows of before; changed: { before, after, cells: columns of after };
 *   unchanged: a number; columnsAdded, columnsRemoved: names, never compared;
 *   duplicates and blankKeys: { before, after }, the rows that could not be identified for sure
 * @throws {{ code: "noKey"|"keyNotShared" }}
 */
export function compareTables(before, after, { keys = [], columns, ignoreCase = false, ignoreSpaces = true } = {}) {
	const options = { ignoreCase, ignoreSpaces };
	const { shared, added: newColumns, removed: oldColumns } = pairColumns(before, after);
	const nameOf = (pair) => after.columns[pair.after].name;
	if (keys.length === 0) throw failure("noKey");
	const wantedKeys = new Set(keys);
	const keyPairs = shared.filter((p) => wantedKeys.has(nameOf(p)));
	if (keyPairs.length !== wantedKeys.size) throw failure("keyNotShared");
	const wanted = columns && new Set(columns);
	const compared = wanted ? shared.filter((p) => wanted.has(nameOf(p))) : shared;

	const old = rowsByKey(before.rows, keyPairs.map((p) => p.before), options);
	const next = rowsByKey(after.rows, keyPairs.map((p) => p.after), options);

	const matchOf = new Array(after.rows.length).fill(-1); // row of after -> row of before
	const matched = new Uint8Array(before.rows.length);
	const match = (b, a) => {
		matchOf[a] = b;
		matched[b] = 1;
	};

	// pairs the rows that have the same content, returns the others
	const matchSame = (oldRows, newRows, contentOf) => {
		const byContent = new Map();
		// from the last one: pop() then gives them back in their order
		for (let i = oldRows.length - 1; i >= 0; i--) {
			const content = contentOf(before.rows[oldRows[i]], "before");
			if (byContent.has(content)) byContent.get(content).push(oldRows[i]);
			else byContent.set(content, [oldRows[i]]);
		}
		const left = newRows.filter((a) => {
			const b = byContent.get(contentOf(after.rows[a], "after"))?.pop();
			if (b === undefined) return true;
			match(b, a);
			return false;
		});
		return [oldRows.filter((b) => !matched[b]), left];
	};

	const sides = (pairs) => ({ before: pairs.map((p) => p.before), after: pairs.map((p) => p.after) });
	const comparedAt = sides(compared);
	const sharedAt = sides(shared);
	const content = (row, side) => rowText(row, comparedAt[side], options);
	// without a key, empty compared cells prove nothing: the ignored columns must be the same too
	const contentWithoutKey = (row, side) =>
		comparedAt[side].every((i) => isBlank(row[i]))
			? `all ${rowText(row, sharedAt[side], options)}`
			: `compared ${content(row, side)}`;

	for (const [key, newRows] of next.byKey) {
		const oldRows = old.byKey.get(key);
		if (!oldRows) continue;
		const single = oldRows.length === 1 && newRows.length === 1;
		const [leftOld, leftNew] = single ? [oldRows, newRows] : matchSame(oldRows, newRows, content);
		for (let i = 0; i < Math.min(leftOld.length, leftNew.length); i++) match(leftOld[i], leftNew[i]);
	}
	matchSame(old.blank, next.blank, contentWithoutKey);

	const added = [];
	const changed = [];
	let unchanged = 0;
	matchOf.forEach((b, a) => {
		if (b === -1) {
			added.push(a);
			return;
		}
		const cells = [];
		for (const p of compared) {
			if (!sameValue(before.rows[b][p.before], after.rows[a][p.after], options)) cells.push(p.after);
		}
		if (cells.length > 0) changed.push({ before: b, after: a, cells });
		else unchanged++;
	});
	const removed = [];
	matched.forEach((done, b) => {
		if (!done) removed.push(b);
	});

	return {
		added,
		removed,
		changed,
		unchanged,
		columnsAdded: newColumns.map((i) => after.columns[i].name),
		columnsRemoved: oldColumns.map((i) => before.columns[i].name),
		duplicates: { before: repeated(old.byKey), after: repeated(next.byKey) },
		blankKeys: { before: old.blank, after: next.blank },
	};
}

// ------------------------------------------------------------------ key suggestion

const ID_WORDS = new Set(["id", "ids", "uuid", "guid", "identifiant", "identifier", "معرف", "المعرف"]);
const CODE_WORDS = new Set([
	"ref", "reference", "code", "sku", "ean", "isbn", "key", "cle", "matricule", "number", "numero", "num", "no",
	"رقم", "الرقم", "رمز", "الرمز", "مرجع", "المرجع",
]);
const MAIL_WORDS = new Set(["email", "mail", "courriel", "البريد"]);
// "code postal", "phone number": several rows can share them
const SHARED_WORDS = new Set(["postal", "postcode", "zip", "country", "pays", "city", "ville", "phone", "telephone", "tel"]);

/** How much a column name looks like an identifier: 4 "id", 3 "customer_id", 2 "sku", 1 "email", 0 the others. */
function nameScore(name) {
	const words = looseName(String(name).replace(/([a-z\d])([A-Z])/g, "$1 $2")).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
	const has = (set) => words.some((w) => set.has(w));
	if (has(SHARED_WORDS)) return 0;
	if (has(ID_WORDS)) return words.length === 1 ? 4 : 3;
	if (has(CODE_WORDS)) return 2;
	return has(MAIL_WORDS) || words.join(" ").includes("e mail") ? 1 : 0;
}

// distinct keys of the rows, or null once more than `allowed` rows are empty or repeated
function distinctKeys(rows, indexes, allowed = 0) {
	const seen = new Set();
	let bad = 0;
	for (const row of rows) {
		let key = null;
		if (!indexes.some((i) => isBlank(row[i]))) key = rowText(row, indexes);
		if (key === null || seen.has(key)) {
			if (++bad > allowed) return null;
		} else seen.add(key);
	}
	return { seen, bad };
}

// up to this share of empty or repeated values, a column named like an identifier is still the best key
const TOLERATED = 0.1;
const PAIR_COLUMNS = 8;

/**
 * The column(s) that identify a row best, as names in `after`; [] when nothing does.
 * In this order: a column named like an identifier (id, ref, code, email...) without empty or repeated value,
 * the same with a few of them, any other unique column, two columns together.
 */
export function suggestKey(before, after) {
	const { shared } = pairColumns(before, after);
	const names = (pairs) => pairs.map((p) => after.columns[p.after].name);
	const scored = shared
		.map((p) => ({ p, score: nameScore(after.columns[p.after].name) }))
		.sort((x, y) => y.score - x.score || x.p.after - y.p.after);

	const test = (pairs, share = 0) => {
		const a = distinctKeys(after.rows, pairs.map((p) => p.after), Math.floor(after.rows.length * share));
		const b = a && distinctKeys(before.rows, pairs.map((p) => p.before), Math.floor(before.rows.length * share));
		if (!b) return null;
		let common = 0;
		for (const key of b.seen) if (a.seen.has(key)) common++;
		// a unique column with no value in common (a line number, a new timestamp) pairs nothing
		return { exact: a.bad + b.bad === 0, common };
	};
	const best = (candidates) =>
		candidates.reduce((top, c) => {
			if (!top) return c;
			if ((c.common > 0) !== (top.common > 0)) return c.common > 0 ? c : top;
			if (c.exact !== top.exact) return c.exact ? c : top;
			if (c.score !== top.score) return c.score > top.score ? c : top;
			return c.common > top.common ? c : top;
		}, null);

	const evaluate = (list, share) =>
		list.map(({ p, score }) => ({ ...test([p], share), p, score })).filter((c) => c.exact !== undefined);

	const named = best(evaluate(scored.filter((c) => c.score > 0), TOLERATED));
	if (named?.common > 0) return names([named.p]);
	const other = best(evaluate(scored.filter((c) => c.score === 0), 0));
	if (other?.common > 0) return names([other.p]);

	const candidates = scored.slice(0, PAIR_COLUMNS);
	for (let i = 0; i < candidates.length; i++) {
		for (let j = i + 1; j < candidates.length; j++) {
			const pair = [candidates[i].p, candidates[j].p];
			if (test(pair)?.common > 0) return names(pair.sort((x, y) => x.after - y.after));
		}
	}
	// nothing in common at all (a file with no row, two unrelated files)
	const fallback = named ?? other;
	return fallback ? names([fallback.p]) : [];
}

// ------------------------------------------------------------------ tables to export

/**
 * The rows that differ, in the columns of after: the added and changed ones in the order of after (with their
 * new values), then the removed ones. The columns that only `before` has are not in it: to keep every value of
 * the removed rows, use rowsTable(before, result.removed).
 * statusColumn adds a first column "status" with "added", "changed" or "removed".
 */
export function changesTable(result, before, after, { include = ["added", "changed", "removed"], statusColumn = false } = {}) {
	const wanted = new Set(include);
	const status = new Map();
	if (wanted.has("added")) for (const r of result.added) status.set(r, "added");
	if (wanted.has("changed")) for (const c of result.changed) status.set(c.after, "changed");

	const rows = [];
	const push = (kind, cells) => rows.push(statusColumn ? [kind, ...cells] : cells);
	after.rows.forEach((row, r) => {
		if (status.has(r)) push(status.get(r), after.columns.map((_, i) => row[i] ?? null));
	});
	if (wanted.has("removed")) {
		const from = new Map(pairColumns(before, after).shared.map((p) => [p.after, p.before]));
		for (const r of result.removed) {
			push("removed", after.columns.map((_, i) => (from.has(i) ? before.rows[r][from.get(i)] ?? null : null)));
		}
	}
	const names = after.columns.map((c) => c.name);
	return { columns: makeColumns(statusColumn ? [uniqueName("status", names), ...names] : names), rows };
}

/** Some rows of a table, with all its columns. */
export const rowsTable = (table, indexes) => ({
	columns: makeColumns(table.columns.map((c) => c.name)),
	rows: indexes.map((r) => table.columns.map((_, i) => table.rows[r][i] ?? null)),
});

/**
 * One line per changed row: the names of its changed columns, its key, then for each column changed somewhere
 * its value before and after.
 * @param {{ keys: string[], labels: { changed: string, before: (name) => string, after: (name) => string } }} options
 */
export function changedTable(result, before, after, { keys, labels }) {
	const from = new Map(pairColumns(before, after).shared.map((p) => [p.after, p.before]));
	const wantedKeys = new Set(keys);
	const touched = new Set();
	for (const c of result.changed) for (const i of c.cells) touched.add(i);
	const nameOf = (i) => after.columns[i].name;
	const all = after.columns.map((_, i) => i);
	const keyAt = all.filter((i) => wantedKeys.has(nameOf(i)));
	const changedAt = all.filter((i) => touched.has(i));

	const taken = new Set();
	const names = [labels.changed, ...keyAt.map(nameOf), ...changedAt.flatMap((i) => [labels.before(nameOf(i)), labels.after(nameOf(i))])]
		.map((name) => {
			const unique = uniqueName(name, taken);
			taken.add(unique);
			return unique;
		});
	return {
		columns: makeColumns(names),
		rows: result.changed.map((c) => {
			const oldRow = before.rows[c.before];
			const newRow = after.rows[c.after];
			return [
				c.cells.map(nameOf).join(", "),
				...keyAt.map((i) => newRow[i] ?? null),
				...changedAt.flatMap((i) => [oldRow[from.get(i)] ?? null, newRow[i] ?? null]),
			];
		}),
	};
}

/**
 * The rows that could not be identified for sure: file, reason, then the columns of after and those only before has.
 * @param {{ file: string, reason: string, before: string, after: string, duplicate: string, blank: string }} labels
 */
export function uncertainTable(result, before, after, labels) {
	const { shared, removed } = pairColumns(before, after);
	const from = new Map(shared.map((p) => [p.after, p.before]));
	const taken = new Set();
	const names = [labels.file, labels.reason, ...after.columns.map((c) => c.name), ...removed.map((i) => before.columns[i].name)]
		.map((name) => {
			const unique = uniqueName(name, taken);
			taken.add(unique);
			return unique;
		});
	const rows = [];
	for (const [list, reason] of [[result.duplicates, labels.duplicate], [result.blankKeys, labels.blank]]) {
		for (const r of list.before) {
			const row = before.rows[r];
			rows.push([
				labels.before, reason,
				...after.columns.map((_, i) => (from.has(i) ? row[from.get(i)] ?? null : null)),
				...removed.map((i) => row[i] ?? null),
			]);
		}
		for (const r of list.after) {
			rows.push([labels.after, reason, ...after.columns.map((_, i) => after.rows[r][i] ?? null), ...removed.map(() => null)]);
		}
	}
	return { columns: makeColumns(names), rows };
}
