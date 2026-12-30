// Checks on the values of a table { columns: [{ name, letter }], rows: any[][] }.
//
//   check = { id, type, column, ...options, on: true }
//
// Like the cleaning steps (clean.js), they are plain JSON saved with a structure and the column is a NAME.
// Nothing is modified: the cells with a problem are listed. A blank cell only fails "required".
import { convertValue } from "./converter";
import { MAX_NAME, hasShape, isId, isIsoDate, valueKey } from "./clean";
import { isBlank, uniqueName } from "./table";

export const CHECK_TYPES = ["required", "unique", "email", "phone", "number", "date", "oneOf", "length"];

export const MAX_CHECKS = 50;
export const MAX_VALUES = 500;
export const MAX_VALUE = 500;
// a workbook with more comments than that is slow to open
export const MAX_NOTES = 5000;

const DEFAULTS = {
	required: () => ({}),
	// loose: ignore the case and the spaces around the values
	unique: () => ({ loose: false }),
	email: () => ({}),
	phone: () => ({}),
	number: () => ({ min: null, max: null }),
	date: () => ({ from: null, to: null }),
	oneOf: () => ({ values: [], loose: false }),
	length: () => ({ min: null, max: null }),
};

let counter = 0;
const newId = () => `v${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const newCheck = (type, column) => ({ id: newId(), type, column, ...DEFAULTS[type](), on: true });

// ------------------------------------------------------------------ tests on one value

const EMAIL = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\.]+(?:\.[^\s@<>(),;:"[\]\\.]+)+$/;

export function isEmail(v) {
	if (typeof v !== "string" || v.length > 254 || !EMAIL.test(v)) return false;
	const at = v.indexOf("@");
	const local = v.slice(0, at);
	return !local.startsWith(".") && !local.endsWith(".") && !local.includes("..") && v.length - v.lastIndexOf(".") > 2;
}

/** A phone number of any country: 8 to 15 digits, with the usual separators. */
export function isPhone(v) {
	if (typeof v !== "string" && typeof v !== "number") return false;
	const text = String(v).trim();
	if (!/^\+?[\d\s().\-/]+$/.test(text)) return false;
	const digits = text.replace(/\D/g, "").length;
	return digits >= 8 && digits <= 15;
}

/** Same rule as the "number" type of a JSON key. */
const numberOf = (v) => {
	if (typeof v === "number") return v;
	if (typeof v !== "string") return null;
	const { value, ok } = convertValue(v, "number");
	return ok ? value : null;
};

const within = (n, min, max) => (min === null || n >= min) && (max === null || n <= max);

/** check -> (value) => true when the value is fine. null: the check has nothing to test yet. */
const TEST = {
	email: () => isEmail,
	phone: () => isPhone,
	number: ({ min, max }) => (v) => {
		const n = numberOf(v);
		return n !== null && within(n, min, max);
	},
	// dates are texts "2024-03-01": the order of the texts is the order of the dates
	date: ({ from, to }) => (v) => isIsoDate(v) && within(v.slice(0, 10), from, to),
	oneOf: ({ values, loose }) => {
		// the list is typed as text: the number 1 is in the list "1"
		const allowed = new Set(values.map((v) => valueKey(v, loose)));
		return allowed.size === 0 ? null : (v) => allowed.has(valueKey(String(v), loose));
	},
	length: ({ min, max }) => (min === null && max === null ? null : (v) => within([...String(v)].length, min, max)),
};

/** Indexes of the rows that fail. */
function failingRows(rows, c, check) {
	const failing = [];
	if (check.type === "required") {
		for (let r = 0; r < rows.length; r++) if (isBlank(rows[r][c])) failing.push(r);
		return failing;
	}
	if (check.type === "unique") {
		const seen = new Map();
		const keys = rows.map((row) => valueKey(row[c], check.loose));
		for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1);
		// every copy is a problem, the first one too: we cannot tell which one is right
		for (let r = 0; r < keys.length; r++) if (keys[r] !== "" && seen.get(keys[r]) > 1) failing.push(r);
		return failing;
	}
	const test = TEST[check.type](check);
	if (test) for (let r = 0; r < rows.length; r++) if (!isBlank(rows[r][c]) && !test(rows[r][c])) failing.push(r);
	return failing;
}

/**
 * @returns {{ issues: Map<string, object[]>, badRows: Set<number>, counts: Map<string, number>, missing: object[] }}
 *   issues: "row:column" (indexes) -> the checks this cell fails; counts: check id -> cells that fail (0 when all is fine);
 *   missing: the checks whose column is not in the table, they were not run
 */
export function runChecks({ columns, rows }, checks = []) {
	const index = new Map(columns.map((c, i) => [c.name, i]));
	const issues = new Map();
	const badRows = new Set();
	const counts = new Map();
	const missing = [];
	for (const check of checks) {
		// a check just added has no column yet: it is not a missing one
		if (!check.on || check.column === "" || !CHECK_TYPES.includes(check.type)) continue;
		const c = index.get(check.column);
		if (c === undefined) {
			missing.push(check);
			continue;
		}
		const failing = failingRows(rows, c, check);
		counts.set(check.id, failing.length);
		for (const r of failing) {
			const at = `${r}:${c}`;
			const found = issues.get(at);
			if (found) found.push(check);
			else issues.set(at, [check]);
			badRows.add(r);
		}
	}
	return { issues, badRows, counts, missing };
}

// ------------------------------------------------------------------ checks written by other people

const isBool = (v) => typeof v === "boolean";
const isBound = (v) => v === null || (typeof v === "number" && Number.isFinite(v));
const isSize = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 1e6);
const isDay = (v) => v === null || (typeof v === "string" && v.length === 10 && isIsoDate(v));

const OPTIONS = {
	required: {},
	unique: { loose: isBool },
	email: {},
	phone: {},
	number: { min: isBound, max: isBound },
	date: { from: isDay, to: isDay },
	oneOf: {
		values: (v) => Array.isArray(v) && v.length <= MAX_VALUES && v.every((x) => typeof x === "string" && x.length <= MAX_VALUE),
		loose: isBool,
	},
	length: { min: isSize, max: isSize },
};

export function isValidChecks(value) {
	if (!Array.isArray(value) || value.length > MAX_CHECKS) return false;
	const ids = new Set();
	for (const check of value) {
		const type = check?.type;
		if (typeof type !== "string" || !CHECK_TYPES.includes(type)) return false;
		const valid = hasShape(check, {
			id: isId,
			type: () => true,
			on: isBool,
			column: (v) => typeof v === "string" && v.length <= MAX_NAME,
			...OPTIONS[type],
		});
		if (!valid || ids.has(check.id)) return false;
		ids.add(check.id);
	}
	return true;
}

// ------------------------------------------------------------------ suggestions

const SAMPLE = 1000;
const MAX_SUGGESTIONS = 8;
const MIN_VALUES = 3;

const ID_NAME = /^(?:id|uuid|sku|ref|réf|reference|référence|code|matricule|cin|ice|n°|رقم|المعرف|المعرّف)$|[\s_-]id$/i;
const CAMEL_ID = /[a-z]I[dD]$/; // customerId, but not "paid"
const PHONE_NAME = /phone|t[eé]l(?:[\s._-]|$)|mobile|gsm|portable|whatsapp|هاتف|جوال/i;

/**
 * Checks worth adding, from the names and the values: only when nearly every value already follows the rule,
 * so that the cells listed are likely to be mistakes.
 */
export function suggestChecks({ columns, rows }) {
	const found = [];
	columns.forEach(({ name }, c) => {
		const values = [];
		for (let r = 0; r < rows.length && r < SAMPLE; r++) if (!isBlank(rows[r][c])) values.push(rows[r][c]);
		if (values.length < MIN_VALUES) return;
		const share = (test) => values.filter(test).length / values.length;

		if (ID_NAME.test(name.trim()) || CAMEL_ID.test(name.trim())) {
			// an id repeated on purpose (the customer of an order) has far fewer different values
			const keys = new Set(values.map((v) => valueKey(v)));
			if (keys.size / values.length >= 0.95) found.push(newCheck("required", name), newCheck("unique", name));
			return;
		}
		if (share(isEmail) >= 0.8) found.push(newCheck("email", name));
		else if (PHONE_NAME.test(name) && share(isPhone) >= 0.8) found.push(newCheck("phone", name));
		else if (share(isIsoDate) >= 0.8) found.push(newCheck("date", name));
		else {
			// numbers with a few texts among them
			const numbers = share((v) => typeof v === "number");
			if (numbers >= 0.8 && numbers < 1) found.push(newCheck("number", name));
		}
	});
	return found.slice(0, MAX_SUGGESTIONS);
}

// ------------------------------------------------------------------ download

/**
 * The same rows with a first column listing the problems of each row, to filter on, and a comment on each cell.
 * describe(check) -> a sentence; title: name of the added column.
 * @returns {{ columns, rows, notes: Map<string, string>, notesLeft: number }} notesLeft: cells without a comment,
 *   over MAX_NOTES (the first column lists every problem anyway)
 */
export function problemsTable({ columns, rows }, result, describe, title = "Problems") {
	const texts = new Map(); // check id -> text
	const textOf = (check) => {
		if (!texts.has(check.id)) texts.set(check.id, describe(check));
		return texts.get(check.id);
	};
	const byRow = new Map();
	const notes = new Map();
	for (const [at, checks] of result.issues) {
		const [r, c] = at.split(":").map(Number);
		const text = checks.map(textOf).join(" ");
		if (!byRow.has(r)) byRow.set(r, []);
		byRow.get(r).push([c, `${columns[c].name}: ${text}`]);
		// one column more on the left
		if (notes.size < MAX_NOTES) notes.set(`${r}:${c + 1}`, text);
	}
	const problems = (r) => {
		const found = byRow.get(r);
		// 32,767 characters is the most a cell can hold
		return found ? found.sort((a, b) => a[0] - b[0]).map(([, text]) => text).join(" | ").slice(0, 32767) : null;
	};
	return {
		columns: [{ name: uniqueName(title, columns.map((c) => c.name)) }, ...columns],
		rows: rows.map((row, r) => [problems(r), ...row]),
		notes,
		notesLeft: result.issues.size - notes.size,
	};
}
