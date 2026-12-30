// Cleaning steps, run in order on a table { columns: [{ name, letter }], rows: any[][] }.
//
//   step = { id, type, columns: string[], ...options, on: true }
//
// Steps are plain JSON: they are saved with a structure and run again on next month's file, so columns are
// referenced by NAME. The table received is never modified, and what could not be done is counted.
import { columnLetter, isBlank, uniqueName } from "./table";

export const STEP_TYPES = ["trim", "case", "replace", "fillDown", "date", "phone", "split", "dedupe", "mask"];
export const CASES = ["upper", "lower", "title"];
export const DATE_ORDERS = ["dmy", "mdy", "ymd"];
export const MASKS = ["name", "email", "phone", "full"];

/** Types where no column chosen means every column. The other ones do nothing until a column is chosen. */
export const EVERY_COLUMN_TYPES = ["trim", "replace", "dedupe"];

export const MAX_STEPS = 50;
export const MAX_TEXT = 500;
export const MAX_NAME = 1000;
export const MAX_PARTS = 20;
const MAX_COLUMNS = 2000;
const MAX_NEW_COLUMNS = 200;
// what an Excel cell can hold: a replacement never makes a longer text
const MAX_CELL = 32767;
// characters the "replace" steps may add to the whole sheet: a few of them could fill the memory of the browser
const MAX_GROWTH = 50_000_000;

const DEFAULTS = {
	trim: () => ({}),
	case: () => ({ to: "title" }),
	replace: () => ({ find: "", replace: "", matchCase: false, wholeCell: false }),
	fillDown: () => ({}),
	date: () => ({ order: "dmy" }),
	phone: () => ({ country: "212" }),
	split: () => ({ separator: " ", into: ["", ""] }),
	// loose: ignore the case and the spaces around the values
	dedupe: () => ({ loose: false }),
	mask: () => ({ style: "full" }),
};

let counter = 0;
const newId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const newStep = (type, columns = []) => ({
	id: newId(),
	type,
	columns: type === "split" ? columns.slice(0, 1) : [...columns],
	...DEFAULTS[type](),
	on: true,
});

// ------------------------------------------------------------------ text

// zero width space, word joiner, byte order mark, soft hyphen, direction marks
const INVISIBLE = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/g;
const JOINERS = /[\u200C\u200D]/g;
// joiners are part of the spelling in Persian or Hindi, and of many emojis
const NEEDS_JOINER = /[\u0600-\u1FFF\u2190-\uFFFF]/;
const TO_TRIM = /^\s|\s$|\s\s|[^\S \n]|[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD]/;

const removeInvisible = (text) =>
	text.replace(INVISIBLE, "").replace(JOINERS, (c, at, all) =>
		at > 0 && at < all.length - 1 && NEEDS_JOINER.test(all[at - 1]) && NEEDS_JOINER.test(all[at + 1]) ? c : "");

/** Spaces around removed, runs of spaces made one. Line breaks inside a cell are kept. */
export function trimText(text) {
	if (!TO_TRIM.test(text)) return text;
	return removeInvisible(text)
		.replace(/\r\n?/g, "\n")
		.replace(/[^\S\n]+/g, " ")
		.split("\n")
		.map((line) => line.trim())
		.join("\n")
		.trim();
}

const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;
const APOSTROPHES = "'\u2019\u02BC";

/** "JEAN-PIERRE o'brien" -> "Jean-Pierre O'Brien", but "don't" -> "Don't" and "1ER" -> "1er" */
export function titleCase(text) {
	let previous = "";
	let end = -2;
	return text.replace(WORD, (word, at) => {
		const afterApostrophe = end === at - 1 && APOSTROPHES.includes(text[end]);
		const capital = !afterApostrophe || word.length >= 3 || (word.length === 2 && /^[dlo]$/i.test(previous));
		previous = word;
		end = at + word.length;
		// toUpperCase, not toLocaleUpperCase: the result must not depend on the language of the browser
		const first = String.fromCodePoint(word.codePointAt(0));
		return (capital ? first.toUpperCase() : first.toLowerCase()) + word.slice(first.length).toLowerCase();
	});
}

const changeCase = (text, to) =>
	to === "upper" ? text.toUpperCase() : to === "lower" ? text.toLowerCase() : titleCase(text);

// characters with a meaning in a RegExp: the text to find is always literal
const escapeRegExp = (text) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

// Arabic and Persian digits -> 0-9
const plain = (v) =>
	removeInvisible(String(v))
		.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) & 15))
		.replace(/\s+/g, " ")
		.trim();

// ------------------------------------------------------------------ dates

const pad = (n) => String(n).padStart(2, "0");

export const isRealDay = (y, m, d) => {
	if (m < 1 || m > 12 || d < 1) return false;
	const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
	return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
};

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/** True for "2024-03-01" and "2024-03-01T10:20:30" when that day exists. */
export function isIsoDate(v) {
	const m = typeof v === "string" ? ISO.exec(v) : null;
	return Boolean(m) && isRealDay(+m[1], +m[2], +m[3]) && +(m[4] ?? 0) < 24 && +(m[5] ?? 0) < 60 && +(m[6] ?? 0) < 60;
}

const DATE = /^(\d{1,4})([/.\- ])(\d{1,2})\2(\d{1,4})(?:(?:T|,? )(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?: ?([ap])\.?m\.?)?)?$/i;

// same rule as Excel: 00-29 is 2000-2029, 30-99 is 1930-1999
const fullYear = (text) => (text.length === 4 ? Number(text) : text.length === 2 ? Number(text) + (Number(text) < 30 ? 2000 : 1900) : 0);

// A date Excel shows as a number: days since 1899-12-30. Limited to 1927-2118, so that a year (2024)
// or a small number is never taken for a date.
const fromSerial = (n) => {
	if (!(n >= 10000 && n < 80000)) return null;
	const iso = new Date(Math.round((n - 25569) * 86400) * 1000).toISOString();
	return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19);
};

/** Any cell -> "2024-03-01" (or "2024-03-01T10:20:30"), or null when it is not a date in this order. */
export function parseDate(v, order = "dmy") {
	if (typeof v === "number") return fromSerial(v);
	if (typeof v !== "string") return null;
	const text = plain(v);
	if (isIsoDate(text)) return text;
	const m = DATE.exec(text);
	if (!m) return null;
	const [, a, , b, c, hours, minutes, seconds = "00", half] = m;
	// a year of 4 digits written first leaves no doubt, whatever the order
	const [y, mo, d] = a.length === 4 || order === "ymd" ? [a, b, c] : order === "mdy" ? [c, a, b] : [c, b, a];
	if (mo.length > 2 || d.length > 2) return null;
	const year = fullYear(y);
	if (year < 1000 || !isRealDay(year, Number(mo), Number(d))) return null;
	const day = `${year}-${pad(Number(mo))}-${pad(Number(d))}`;
	if (hours === undefined) return day;
	let h = Number(hours);
	if (half) {
		if (h < 1 || h > 12) return null;
		h = (h % 12) + (half.toLowerCase() === "p" ? 12 : 0);
	}
	if (h > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
	return `${day}T${pad(h)}:${minutes}:${seconds}`;
}

// ------------------------------------------------------------------ phone numbers

// [calling code, region, national number without its prefix, prefix dialed inside the country]
// Simple shapes, not a numbering plan. Where a leading 0 belongs to the number (Italy, Ivory Coast, Benin,
// Burkina Faso) there is no prefix to remove.
const PHONES = [
	["212", "MA", /^[5-8]\d{8}$/, "0"],
	["33", "FR", /^[1-9]\d{8}$/, "0"],
	["213", "DZ", /^[1-9]\d{7,8}$/, "0"],
	["216", "TN", /^[2-9]\d{7}$/, ""],
	["218", "LY", /^[2-9]\d{7,8}$/, "0"],
	["222", "MR", /^[2-4]\d{7}$/, ""],
	["20", "EG", /^[1-9]\d{7,9}$/, "0"],
	["221", "SN", /^[3-9]\d{8}$/, ""],
	["223", "ML", /^[2-9]\d{7}$/, ""],
	["225", "CI", /^[02]\d{9}$/, ""],
	["226", "BF", /^[0-7]\d{7}$/, ""],
	["229", "BJ", /^01\d{8}$/, ""],
	["237", "CM", /^[26]\d{8}$/, ""],
	["32", "BE", /^[1-9]\d{7,8}$/, "0"],
	["41", "CH", /^[1-9]\d{8}$/, "0"],
	["352", "LU", /^[2-9]\d{3,10}$/, ""],
	["34", "ES", /^[5-9]\d{8}$/, ""],
	["351", "PT", /^[2-9]\d{8}$/, ""],
	["39", "IT", /^(?:0\d{5,10}|3\d{8,9})$/, ""],
	["49", "DE", /^[1-9]\d{5,10}$/, "0"],
	["31", "NL", /^[1-9]\d{8}$/, "0"],
	["44", "GB", /^[1-9]\d{8,9}$/, "0"],
	["353", "IE", /^[1-9]\d{6,8}$/, "0"],
	["45", "DK", /^[2-9]\d{7}$/, ""],
	["46", "SE", /^[1-9]\d{6,8}$/, "0"],
	["47", "NO", /^[2-9]\d{7}$/, ""],
	["48", "PL", /^[1-9]\d{8}$/, ""],
	["40", "RO", /^[2-9]\d{8}$/, "0"],
	["90", "TR", /^[2-9]\d{9}$/, "0"],
	["1", "US", /^[2-9]\d{2}[2-9]\d{6}$/, "1"],
	["52", "MX", /^[1-9]\d{9}$/, ""],
	["55", "BR", /^[1-9]\d{9,10}$/, "0"],
	["91", "IN", /^[1-9]\d{9}$/, "0"],
	["61", "AU", /^[1-8]\d{8}$/, "0"],
	["966", "SA", /^[1-9]\d{8}$/, "0"],
	["971", "AE", /^[2-9]\d{7,8}$/, "0"],
	["974", "QA", /^[2-8]\d{7}$/, ""],
	["965", "KW", /^[1-9]\d{7}$/, ""],
	["973", "BH", /^[1-9]\d{7}$/, ""],
	["968", "OM", /^[2-9]\d{7}$/, ""],
	["962", "JO", /^[2-9]\d{7,8}$/, "0"],
	["961", "LB", /^[1-9]\d{6,7}$/, "0"],
	["964", "IQ", /^[1-9]\d{7,9}$/, "0"],
];

export const PHONE_COUNTRIES = PHONES.map(([code, region]) => ({ code, region }));

const PHONE_RULES = new Map(PHONES.map(([code, , shape, prefix]) => [code, { shape, prefix }]));
const OTHER_COUNTRY = { shape: /^[1-9]\d{5,11}$/, prefix: "0" };

/** National part without its prefix, or null when it does not look like a number of that country. */
const nationalPart = (digits, { shape, prefix }) => {
	if (shape.test(digits)) return digits;
	if (prefix && digits.startsWith(prefix) && shape.test(digits.slice(prefix.length))) return digits.slice(prefix.length);
	return null;
};

/** "06 12-34.56 78" and "212" -> "+212612345678", or null when it is not a plausible number. */
export function parsePhone(v, country = "212") {
	if (typeof v !== "string" && !(typeof v === "number" && Number.isSafeInteger(v) && v > 0)) return null;
	let text = plain(v);
	if (!/^\(?\s*\+?[\d\s().\-/\u2010-\u2015]+$/.test(text)) return null;
	const international = /^\(?\s*(?:\+|00)/.test(text);
	// "+33 (0)6...": this 0 is only dialed inside the country. The rule of the country decides below.
	text = text.replace(/\(\s*0\s*\)/, "0");
	let digits = text.replace(/\D/g, "");

	if (international) {
		if (!text.includes("+")) digits = digits.slice(2);
		for (let n = 1; n <= 3; n++) {
			const rule = PHONE_RULES.get(digits.slice(0, n));
			if (!rule) continue;
			const rest = nationalPart(digits.slice(n), rule);
			return rest && `+${digits.slice(0, n)}${rest}`;
		}
		return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
	}

	const rule = PHONE_RULES.get(country) ?? OTHER_COUNTRY;
	const local = nationalPart(digits, rule);
	// the country code written without its "+": 212612345678
	const coded = digits.startsWith(country) ? nationalPart(digits.slice(country.length), rule) : null;
	// both readings are possible: do not guess
	if (local && coded && local !== coded) return null;
	const rest = local ?? coded;
	return rest && `+${country}${rest}`;
}

// ------------------------------------------------------------------ masks

const HIDDEN = "***";

/** @returns {{ value: string, ok: boolean }} ok is false when the value has not the expected format: all of it is hidden */
export function maskValue(v, style = "full") {
	const text = plain(v);
	if (style === "name" && typeof v === "string") {
		const words = text.match(/\p{L}[\p{L}\p{M}\p{N}'\u2019]*/gu);
		if (words) return { value: words.map((w) => `${String.fromCodePoint(w.codePointAt(0)).toUpperCase()}.`).join(" "), ok: true };
	}
	if (style === "email") {
		const m = /^([^\s@])[^\s@]*@([^\s@]+)$/u.exec(text);
		if (m) return { value: `${m[1]}${HIDDEN}@${m[2]}`, ok: true };
	}
	if (style === "phone") {
		const digits = text.replace(/\D/g, "");
		// two digits out of a very short number would tell too much
		if (digits.length >= 6) return { value: `${HIDDEN}${digits.slice(-2)}`, ok: true };
	}
	return { value: HIDDEN, ok: style === "full" };
}

// ------------------------------------------------------------------ comparing

/**
 * Text that is equal for two equal cells. The number 1 and the text "1" are different, "007" is not 7.
 * Every blank cell is the same. loose: ignore the case and the spaces around.
 */
export function valueKey(v, loose = false) {
	if (isBlank(v)) return "";
	if (typeof v !== "string") return `${typeof v}:${v}`;
	// an accent can be written as one or two characters: same text
	const text = v.normalize("NFC");
	return `text:${loose ? text.trim().toLowerCase() : text}`;
}

// ------------------------------------------------------------------ steps

/** cell(value, row) for the cells of these columns: only the rows that change are copied. */
const mapCells = (rows, at, cell) => {
	let changed = 0;
	let next = null;
	for (let r = 0; r < rows.length; r++) {
		const row = rows[r];
		let copy = null;
		for (const c of at) {
			const before = row[c] ?? null;
			const after = cell(before, c);
			if (after === before) continue;
			copy ??= row.slice();
			copy[c] = after;
			changed++;
		}
		if (copy) {
			next ??= rows.slice();
			next[r] = copy;
		}
	}
	return { rows: next ?? rows, changed };
};

/** Same, for a conversion returning null when the cell is not understood: it stays as it is and is counted. */
const convertCells = (rows, at, convert) => {
	let failed = 0;
	const result = mapCells(rows, at, (v) => {
		if (isBlank(v)) return v;
		const value = convert(v);
		if (value === null) failed++;
		return value ?? v;
	});
	return { ...result, failed };
};

/** value -> new value, or null when the result would be too long for a cell. */
const replaceIn = (step) => {
	const { find, replace, matchCase, wholeCell } = step;
	const pattern = matchCase && !wholeCell
		? find
		: new RegExp(wholeCell ? `^${escapeRegExp(find)}$` : escapeRegExp(find), matchCase ? "u" : "iu");
	return (v) => {
		const text = String(v);
		const parts = text.split(pattern);
		if (parts.length === 1) return v;
		const kept = parts.reduce((n, p) => n + p.length, 0);
		if (kept + (parts.length - 1) * replace.length > MAX_CELL) return null;
		const out = parts.join(replace);
		if (out === text) return v;
		// a number stays a number, unless that would lose something ("007")
		return typeof v === "number" && String(Number(out)) === out ? Number(out) : out;
	};
};

const splitText = (text, separator, count) => {
	const parts = [];
	let rest = text;
	// a separator made of spaces: several of them count as one
	const spaces = separator.trim() === "";
	if (spaces) rest = rest.trim();
	while (parts.length < count - 1) {
		const at = rest.indexOf(separator);
		if (at === -1) break;
		parts.push(rest.slice(0, at));
		rest = rest.slice(at + separator.length);
		if (spaces) rest = rest.trimStart();
	}
	parts.push(rest);
	return parts.map((p) => p.trim() || null);
};

const letterIndex = (letter) => {
	let n = 0;
	for (const c of letter) n = n * 26 + c.charCodeAt(0) - 64;
	return n - 1;
};

/** Columns after a step: only "split" adds some, always at the end so that the indexes stay the same. */
const nextColumns = (columns, step) => {
	if (step.type !== "split" || !columns.some((c) => c.name === step.columns[0])) return columns;
	const taken = new Set(columns.map((c) => c.name));
	const last = columns[columns.length - 1];
	let letter = last.letter ? letterIndex(last.letter) : columns.length - 1;
	return [...columns, ...step.into.map((wanted, i) => {
		const name = uniqueName(wanted.trim() || `${step.columns[0]} ${i + 1}`, taken);
		taken.add(name);
		return { name, letter: columnLetter(++letter) };
	})];
};

/** Columns a step can use: those of the file and those made by the steps before it. No id: after every step. */
export function columnsBefore(baseColumns, steps, stepId) {
	let columns = baseColumns;
	for (const step of steps) {
		if (step.id === stepId) break;
		if (step.on) columns = nextColumns(columns, step);
	}
	return columns;
}

/**
 * What each column after the steps is, whatever its name or place: its position in the file, or the part of the
 * "split" step that makes it. Same order as columnsBefore(baseColumns, steps).
 */
export function columnIds(baseColumns, steps) {
	const ids = baseColumns.map((_, i) => String(i));
	let columns = baseColumns;
	for (const step of steps) {
		if (!step.on) continue;
		const next = nextColumns(columns, step);
		for (let i = columns.length; i < next.length; i++) ids.push(`${step.id}:${i - columns.length}`);
		columns = next;
	}
	return ids;
}

// (rows, column indexes, step, columns after the step) -> { rows, changed?, failed?, kept? }
const RUN = {
	trim: (rows, at) => mapCells(rows, at, (v) => (typeof v === "string" ? trimText(v) || null : v)),
	case: (rows, at, step) => mapCells(rows, at, (v) => (typeof v === "string" ? changeCase(v, step.to) : v)),
	replace: (rows, at, step, _columns, budget) => {
		if (step.find === "") return { rows };
		const replaceCell = replaceIn(step);
		let failed = 0;
		const result = mapCells(rows, at, (v) => {
			if (isBlank(v)) return v;
			let value = replaceCell(v);
			if (value !== null) {
				const growth = String(value).length - String(v).length;
				if (growth > budget.left) value = null;
				else if (growth > 0) budget.left -= growth;
			}
			if (value === null) failed++;
			// nothing left in a cell: it is blank, as everywhere else
			return value === "" ? null : value ?? v;
		});
		return { ...result, failed };
	},
	fillDown: (rows, at) => {
		const above = new Map();
		return mapCells(rows, at, (v, c) => {
			if (isBlank(v)) return above.has(c) ? above.get(c) : v;
			above.set(c, v);
			return v;
		});
	},
	date: (rows, at, step) => convertCells(rows, at, (v) => parseDate(v, step.order)),
	phone: (rows, at, step) => convertCells(rows, at, (v) => parsePhone(v, step.country)),
	mask: (rows, at, step) => {
		let failed = 0;
		const result = mapCells(rows, at, (v) => {
			if (isBlank(v)) return v;
			const { value, ok } = maskValue(v, step.style);
			if (!ok) failed++;
			return value;
		});
		return { ...result, failed };
	},
	split: (rows, [at], step, columns) => {
		const width = columns.length - step.into.length;
		// no separator typed yet: the new columns are there, empty, so that their keys are not lost meanwhile
		if (step.separator === "") return { rows: rows.map((row) => [...row, ...step.into.map(() => null)]) };
		let changed = 0;
		let failed = 0;
		const next = rows.map((row) => {
			const copy = Array.from({ length: columns.length }, (_, i) => (i < width ? row[i] ?? null : null));
			if (!isBlank(row[at])) {
				const text = String(row[at]);
				const parts = splitText(text, step.separator, step.into.length);
				parts.forEach((p, i) => { copy[width + i] = p; });
				if ((step.separator.trim() ? text : text.trim()).includes(step.separator)) changed++;
				else failed++;
			}
			return copy;
		});
		return { rows: next, changed, failed };
	},
	dedupe: (rows, at, step) => {
		const seen = new Set();
		const kept = [];
		for (let r = 0; r < rows.length; r++) {
			let key = "";
			let blank = true;
			for (const c of at) {
				const k = valueKey(rows[r][c], step.loose);
				if (k !== "") blank = false;
				key += `${k.length}:${k}`;
			}
			// rows with nothing to compare are not duplicates of each other
			if (!blank && seen.has(key)) continue;
			seen.add(key);
			kept.push(r);
		}
		return kept.length === rows.length ? { rows } : { rows: kept.map((r) => rows[r]), kept };
	},
};

/**
 * Runs the steps in order.
 * @returns {{ columns, rows, origins: number[], report: { id, changed, removed, failed, missing: string[] }[] }}
 *   origins: index in the rows received of every row returned. The report has one entry per step that is on.
 */
export function applySteps(table, steps = []) {
	let { columns, rows } = table;
	let origins = Array.from({ length: rows.length }, (_, i) => i);
	const report = [];
	const budget = { left: MAX_GROWTH };

	for (const step of steps) {
		if (!step.on || !STEP_TYPES.includes(step.type)) continue;
		const index = new Map(columns.map((c, i) => [c.name, i]));
		const wanted = [...new Set(step.columns)];
		const missing = wanted.filter((name) => !index.has(name));
		const every = wanted.length === 0 && EVERY_COLUMN_TYPES.includes(step.type);
		const at = every ? columns.map((_, i) => i) : wanted.filter((name) => index.has(name)).map((name) => index.get(name));
		const entry = { id: step.id, changed: 0, removed: 0, failed: 0, missing };
		report.push(entry);
		// comparing fewer columns than asked would remove rows that are different
		if (at.length === 0 || (step.type === "dedupe" && missing.length > 0)) continue;

		const next = nextColumns(columns, step);
		const result = RUN[step.type](rows, at, step, next, budget);
		entry.changed = result.changed ?? 0;
		entry.failed = result.failed ?? 0;
		entry.removed = rows.length - result.rows.length;
		if (result.kept) {
			const before = origins;
			origins = result.kept.map((r) => before[r]);
		}
		rows = result.rows;
		columns = next;
	}
	return { columns, rows, origins, report };
}

/** Columns cut from a column that a "mask" step hides, and not hidden themselves: they still show its data. */
export function exposedParts(baseColumns, steps) {
	const on = steps.filter((s) => s.on);
	const masked = new Set(on.filter((s) => s.type === "mask").flatMap((s) => s.columns));
	const exposed = [];
	on.forEach((step, i) => {
		if (step.type !== "split" || !masked.has(step.columns[0])) return;
		// cut after the column was hidden: nothing left to show
		if (on.slice(0, i).some((s) => s.type === "mask" && s.columns.includes(step.columns[0]))) return;
		const before = columnsBefore(baseColumns, on, step.id).length;
		const after = columnsBefore(baseColumns, on, on[i + 1]?.id);
		exposed.push(...after.slice(before).map((c) => c.name).filter((name) => !masked.has(name)));
	});
	return exposed;
}

// ------------------------------------------------------------------ steps written by other people

const isText = (v, max) => typeof v === "string" && v.length <= max;
const isBool = (v) => typeof v === "boolean";

const OPTIONS = {
	trim: {},
	case: { to: (v) => CASES.includes(v) },
	replace: { find: (v) => isText(v, MAX_TEXT), replace: (v) => isText(v, MAX_TEXT), matchCase: isBool, wholeCell: isBool },
	fillDown: {},
	date: { order: (v) => DATE_ORDERS.includes(v) },
	phone: { country: (v) => typeof v === "string" && /^[1-9]\d{0,2}$/.test(v) },
	split: {
		separator: (v) => isText(v, MAX_TEXT),
		into: (v) => Array.isArray(v) && v.length >= 2 && v.length <= MAX_PARTS && v.every((n) => isText(n, MAX_NAME)),
	},
	dedupe: { loose: isBool },
	mask: { style: (v) => MASKS.includes(v) },
};

/** Exactly the fields of `rules`, each one accepted by its rule, on a plain object. Shared with checks.js. */
export function hasShape(value, rules) {
	if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
	const names = Object.keys(rules);
	return Object.keys(value).length === names.length && names.every((n) => Object.hasOwn(value, n) && rules[n](value[n]));
}

export const isId = (v) => isText(v, 64) && v !== "";

export function isValidSteps(value) {
	if (!Array.isArray(value) || value.length > MAX_STEPS) return false;
	const ids = new Set();
	let added = 0;
	for (const step of value) {
		const type = step?.type;
		if (typeof type !== "string" || !STEP_TYPES.includes(type)) return false;
		const valid = hasShape(step, {
			id: isId,
			type: () => true,
			on: isBool,
			columns: (v) => Array.isArray(v) && v.length <= (type === "split" ? 1 : MAX_COLUMNS) && v.every((n) => isText(n, MAX_NAME)),
			...OPTIONS[type],
		});
		if (!valid || ids.has(step.id)) return false;
		ids.add(step.id);
		if (type === "split") added += step.into.length;
	}
	return added <= MAX_NEW_COLUMNS;
}
