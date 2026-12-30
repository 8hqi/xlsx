// Made-up data that follows a structure written by the user.
//
// A structure is a list of fields { id, key, type, ...options, empty }. Options are kept as typed (texts).
// The key says where the value goes in the JSON:
//   "email"          { "email": ... }
//   "address.city"   { "address": { "city": ... } }
//   "items[].sku"    { "items": [{ "sku": ... }, ...] }
//   "tags[]"         { "tags": [..., ...] }
// In a table (Excel, CSV) an item with a list takes one row per element, the other values being repeated:
// the converter reads such rows back as a list.
//
// The same seed always gives the same data, and a value only depends on the seed, its row and its field:
// the preview shows the first rows of the file, and changing a field leaves the other ones as they are.
import { LOREM, REGIONS, WORDS } from "./fakePeople";
import { isPlainObject } from "./jsonGraph";
import { makeColumns, uniqueName } from "./table";

export const MAX_ROWS = 50_000;
export const MAX_ITEMS = 10;
export const MAX_FIELDS = 100;
export const REGION_IDS = Object.keys(REGIONS);

export const TYPE_GROUPS = {
	person: ["firstName", "lastName", "fullName", "email", "username", "phone", "jobTitle", "department"],
	place: ["street", "city", "zip", "country", "countryCode"],
	business: ["company", "product", "currency", "url", "image"],
	numbers: ["integer", "decimal", "boolean", "date", "datetime"],
	codes: ["id", "uuid", "pattern"],
	text: ["oneOf", "constant", "word", "sentence", "paragraph", "color"],
};
export const FIELD_TYPES = Object.values(TYPE_GROUPS).flat();

const isoDay = (date) => date.toISOString().slice(0, 10);
const DAY = 86_400_000;

/** What a field needs besides its type, with the first values shown. */
export function defaultOptions(type) {
	switch (type) {
		case "id": return { prefix: "", start: "1" };
		case "pattern": return { pattern: "REF-####" };
		case "integer": return { min: "1", max: "100" };
		case "decimal": return { min: "5", max: "500" };
		case "date":
		case "datetime": return { min: isoDay(new Date(Date.now() - 730 * DAY)), max: isoDay(new Date()) };
		case "oneOf": return { values: "" };
		case "constant": return { value: "" };
		default: return {};
	}
}

let counter = 0;
export const newField = (key = "", type = "word", options = {}) => ({
	id: `k${Date.now().toString(36)}${(counter++).toString(36)}`,
	key, type, ...defaultOptions(type), empty: "0", ...options,
});

const KEYS = {
	integer: "quantity", decimal: "amount", boolean: "active", datetime: "createdAt", pattern: "reference", oneOf: "status",
	constant: "value", image: "imageUrl", sentence: "note", paragraph: "description",
};

/** A key for a field of this type, not used by the others yet: "email", then "email2". */
export function keyFor(type, fields) {
	const base = KEYS[type] ?? type;
	const used = new Set(fields.map(({ key }) => key.trim()));
	let key = base;
	for (let n = 2; used.has(key); n++) key = `${base}${n}`;
	return key;
}

/** Another type for a field: its key and its share of empty values stay. */
export const changeType = ({ id, key, empty }, type) => ({ id, key, type, ...defaultOptions(type), empty });

export const listValues = (text = "") => String(text).split(/[,;\n،]/).map((v) => v.trim()).filter(Boolean);

/* ------------------------------------------------------------ structure */

/** "items[].sku" -> [{ name: "items", list: true }, { name: "sku", list: false }], or null */
export function parseKey(key) {
	const parts = key.trim().split(".").map((part) => {
		const list = /\[\s*\]$/.test(part.trim());
		return { name: part.trim().replace(/\s*\[\s*\]$/, ""), list };
	});
	return parts.every(({ name }) => name) && parts.length <= 10 ? parts : null;
}

/** Fields -> nodes { key, list, field } or { key, list, children }, and the keys that cannot live together. */
function buildTree(fields) {
	const tree = [];
	const errors = {};
	for (const field of fields) {
		const parts = parseKey(field.key);
		if (!parts) {
			errors[field.id] = "key";
			continue;
		}
		let nodes = tree;
		for (const [i, { name, list }] of parts.entries()) {
			const last = i === parts.length - 1;
			const found = nodes.find((n) => n.key === name);
			if (found && (last || found.field || found.list !== list)) {
				errors[field.id] = last && found.field && found.list === list ? "duplicate" : "conflict";
				break;
			}
			if (last) nodes.push({ key: name, list, field });
			else if (found) nodes = found.children;
			else {
				const node = { key: name, list, children: [] };
				nodes.push(node);
				nodes = node.children;
			}
		}
	}
	return { tree, errors };
}

const isDay = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && isoDay(new Date(text)) === text;
const isNumber = (text) => String(text).trim() !== "" && Number.isFinite(Number(text));

const optionError = (field) => {
	const { type, min, max } = field;
	if (!isNumber(field.empty) || Number(field.empty) < 0 || Number(field.empty) > 100) return "empty";
	if (type === "integer" || type === "decimal") {
		if (!isNumber(min) || !isNumber(max) || Math.abs(min) > 1e12 || Math.abs(max) > 1e12) return "number";
		if (type === "integer" && Math.ceil(min) > Math.floor(max)) return "range";
		return Number(min) > Number(max) ? "range" : null;
	}
	if (type === "date" || type === "datetime") {
		if (!isDay(min) || !isDay(max)) return "date";
		return min > max ? "range" : null;
	}
	if (type === "id") return /^\d{1,12}$/.test(String(field.start).trim()) ? null : "start";
	if (type === "pattern") return String(field.pattern).trim() ? null : "pattern";
	if (type === "oneOf") return listValues(field.values).length ? null : "values";
	return null;
};

/** Field id -> code of what is wrong with it; {} when the data can be generated. */
export function fieldErrors(fields) {
	const errors = {};
	for (const field of fields) {
		const error = optionError(field);
		if (error) errors[field.id] = error;
	}
	return { ...errors, ...buildTree(fields).errors };
}

/** An example of the values of each field, { id: text }, from the first rows of the table. */
export function fieldSamples(fields, { columns, rows }) {
	const at = new Map(columns.map(({ name }, i) => [name, i]));
	return Object.fromEntries(fields.map(({ id, key }) => {
		const index = at.get(parseKey(key)?.map(({ name }) => name).join("."));
		const row = rows.find((r) => r[index] !== null && r[index] !== undefined);
		return [id, row ? String(row[index]).slice(0, 120) : ""];
	}));
}

export const hasLists = (fields) => fields.some(({ key }) => parseKey(key)?.some(({ list }) => list));

/** Settings of the page that go with a structure. */
export const SETTINGS = ["rows", "region", "listMin", "listMax"];

/**
 * A structure saved in an account or opened from a link -> a copy with its known parts only, and new ids; null when it cannot be used.
 * Values out of range are kept: the page tells what to correct.
 */
export function cleanFake(data) {
	const isText = (v, max) => typeof v === "string" && v.length <= max;
	if (!isPlainObject(data) || !Array.isArray(data.fields) || data.fields.length === 0 || data.fields.length > MAX_FIELDS) return null;
	const fields = [];
	for (const field of data.fields) {
		if (!isPlainObject(field) || !isText(field.key, 1000) || !FIELD_TYPES.includes(field.type)) return null;
		const options = {};
		for (const name of [...Object.keys(defaultOptions(field.type)), "empty"]) {
			if (!isText(field[name], 5000)) return null;
			options[name] = field[name];
		}
		fields.push(newField(field.key, field.type, options));
	}
	const settings = {};
	for (const name of SETTINGS) {
		if (isText(data.settings?.[name], 20) && (name !== "region" || REGION_IDS.includes(data.settings[name]))) settings[name] = data.settings[name];
	}
	return { fields, settings };
}

/* ------------------------------------------------------------ values */

// FNV-1a, then mulberry32: small, fast, and the same in every browser
const hash = (text) => {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
	return h >>> 0;
};

function randomOf(text) {
	let a = hash(text);
	const next = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const int = (min, max) => min + Math.floor(next() * (max - min + 1));
	return { next, int, pick: (list) => list[int(0, list.length - 1)] };
}

const fill = (pattern, r) => pattern.replace(/[#?]/g, (c) => (c === "#" ? String(r.int(0, 9)) : String.fromCharCode(65 + r.int(0, 25))));
const latin = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const sentence = (r) => {
	const words = Array.from({ length: r.int(5, 11) }, () => r.pick(LOREM)).join(" ");
	return `${words[0].toUpperCase()}${words.slice(1)}.`;
};

/** "true" -> true, "12" -> 12, "007" and "+212..." stay texts */
const typed = (text) => {
	if (text === "true" || text === "false") return text === "true";
	return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text) ? Number(text) : text;
};

const hex = (r, length) => Array.from({ length }, () => r.int(0, 15).toString(16)).join("");

const personOf = (region, r) => {
	const [first, firstLatin = first] = [r.pick(region.first)].flat();
	const [last, lastLatin = last] = [r.pick(region.last)].flat();
	return { first, last, login: `${latin(firstLatin)}.${latin(lastLatin)}` };
};

/** One value. scope: the person and the place the fields around it share. */
function valueOf(field, { r, scope, state, region, regionId }) {
	const words = WORDS[regionId];
	// two people may have the same name, not the same address or login
	const unique = (login) => {
		const used = (state.used[field.id] ??= new Map());
		const n = (used.get(login) ?? 0) + 1;
		used.set(login, n);
		return n === 1 ? login : `${login}${n}`;
	};
	switch (field.type) {
		case "firstName": return scope.person().first;
		case "lastName": return scope.person().last;
		case "fullName": return `${scope.person().first} ${scope.person().last}`;
		case "email": return `${unique(scope.person().login)}@example.com`; // a domain nobody can own
		case "username": return unique(scope.person().login);
		case "phone": return fill(region.phone(scope.place()), r);
		case "jobTitle": return r.pick(words.jobs);
		case "department": return r.pick(words.departments);
		case "street": return regionId === "ar" ? `${r.pick(region.streets)}، ${r.int(1, 180)}` : `${r.int(1, 180)} ${r.pick(region.streets)}`;
		case "city": return scope.place()[0];
		case "zip": return scope.place()[1];
		case "country": return region.country[0];
		case "countryCode": return region.country[1];
		case "company": return `${r.pick(region.companies)} ${r.pick(region.suffixes)}`;
		case "product": return r.pick(words.products);
		case "currency": return region.currency;
		case "url": return `https://example.com/${r.pick(LOREM)}-${r.int(1, 999)}`;
		case "image": return `https://example.com/images/${r.int(1, 999)}.jpg`;
		case "integer": return r.int(Math.ceil(field.min), Math.floor(field.max));
		case "decimal": {
			const value = Number(field.min) + r.next() * (field.max - field.min);
			// rounding must not go past the limits
			return Math.min(Number(field.max), Math.max(Number(field.min), Math.round(value * 100) / 100));
		}
		case "boolean": return r.next() < 0.5;
		case "date": return isoDay(new Date(r.int(Date.parse(field.min) / DAY, Date.parse(field.max) / DAY) * DAY));
		case "datetime": return `${new Date(Date.parse(field.min) + r.int(0, (Date.parse(field.max) - Date.parse(field.min)) / 1000 + 86_399) * 1000).toISOString().slice(0, 19)}Z`;
		case "id": {
			const start = String(field.start).trim();
			const n = (state.count[field.id] ??= { next: Number(start) }).next++;
			// "001" keeps its zeros; a plain number stays a number
			return field.prefix || /^0\d/.test(start) ? `${field.prefix}${String(n).padStart(start.length, "0")}` : n;
		}
		case "uuid": return `${hex(r, 8)}-${hex(r, 4)}-4${hex(r, 3)}-${"89ab"[r.int(0, 3)]}${hex(r, 3)}-${hex(r, 12)}`;
		case "pattern": return fill(field.pattern.trim(), r);
		case "oneOf": return typed(r.pick(listValues(field.values)));
		case "constant": return typed(field.value);
		case "word": return r.pick(LOREM);
		case "sentence": return sentence(r);
		case "paragraph": return Array.from({ length: r.int(3, 5) }, () => sentence(r)).join(" ");
		case "color": return r.pick(words.colors);
		default: return null;
	}
}

/**
 * The items of a valid structure (see fieldErrors).
 * settings: { rows, seed, region, listMin, listMax }
 */
export function generateItems(fields, { rows, seed, region: regionId, listMin = 1, listMax = 3 }) {
	const { tree } = buildTree(fields);
	const region = REGIONS[regionId];
	const state = { used: {}, count: {} };

	const once = (make) => {
		let made;
		return () => (made ??= make());
	};
	const scopeAt = (at, place) => ({
		person: once(() => personOf(region, randomOf(`${seed}|${at}|person`))),
		place: place ?? once(() => randomOf(`${seed}|${at}|place`).pick(region.cities)),
	});

	const build = (nodes, at, scope) => Object.fromEntries(nodes.map((node) => {
		const path = `${at}/${node.key}`;
		const one = (where, inner) => {
			if (node.children) return build(node.children, where, inner);
			const r = randomOf(`${seed}|${where}|${node.field.type}`);
			// made even when it is left empty, so that ids and logins do not depend on it
			const value = valueOf(node.field, { r, scope: inner, state, region, regionId });
			return randomOf(`${seed}|${where}|empty`).next() * 100 < Number(node.field.empty) ? null : value;
		};
		if (!node.list) {
			// a group is about someone else ("seller.name"), who lives at the same place
			return [node.key, one(path, node.children ? scopeAt(path, scope.place) : scope)];
		}
		const length = randomOf(`${seed}|${path}|length`).int(listMin, listMax);
		return [node.key, Array.from({ length }, (_, i) => one(`${path}/${i}`, scopeAt(`${path}/${i}`)))];
	}));

	return Array.from({ length: rows }, (_, i) => build(tree, String(i), scopeAt(String(i))));
}

/** Items -> a table: one column per field, one row per element of the lists. */
export function itemsToRows(fields, items) {
	const { tree } = buildTree(fields);
	const names = [];
	const collect = (nodes, prefix) => nodes.forEach((node) => {
		if (node.children) collect(node.children, `${prefix}${node.key}.`);
		else names.push(`${prefix}${node.key}`);
	});
	collect(tree, "");

	const width = (node) => (node.children ? node.children.reduce((n, child) => n + width(child), 0) : 1);
	// the rows of an object: its lists go down side by side, its other values are repeated
	const expand = (nodes, object) => {
		const blocks = nodes.map((node) => {
			const value = object[node.key];
			if (!node.children) return { rows: [[node.list && value ? value.map((v) => v ?? "").join(", ") : value]], repeat: true };
			if (!node.list) {
				const rows = expand(node.children, value);
				return { rows, repeat: rows.length === 1 };
			}
			return { rows: value.flatMap((one) => expand(node.children, one)), repeat: false };
		});
		const height = Math.max(1, ...blocks.map(({ rows }) => rows.length));
		return Array.from({ length: height }, (_, y) =>
			blocks.flatMap(({ rows, repeat }, i) => (repeat ? rows[0] : rows[y] ?? Array(width(nodes[i])).fill(null))));
	};
	const rows = [];
	for (const item of items) for (const row of expand(tree, item)) rows.push(row);
	return { columns: makeColumns(names), rows };
}

/* ------------------------------------------------------------ structure of a file */

const KEY_TYPES = [
	["email", /\b(e ?mail|courriel)\b|بريد/],
	["firstName", /\b(first|given) ?name\b|\bprenom\b|الاسم الشخصي/],
	["lastName", /\b(last|family) ?name\b|\bsurname\b|\bnom de famille\b|النسب|الاسم العائلي/],
	["username", /\b(user ?name|login|pseudo)\b/],
	["phone", /\b(phone|tel|telephone|mobile|gsm|portable)\b|هاتف/],
	["company", /\b(company|societe|entreprise|organi[sz]ation|vendor|supplier|fournisseur)\b|شركة/],
	["jobTitle", /\b(job|job title|poste|fonction|profession)\b|وظيفة/],
	["department", /\b(department|departement)\b/],
	["countryCode", /\b(country code|code pays)\b/],
	["zip", /\b(zip|zip ?code|postal|postcode|postal ?code|cp)\b|الرمز البريدي/],
	["city", /\b(city|ville|town)\b|مدينة/],
	["country", /\b(country|pays)\b|بلد/],
	["street", /\b(street|rue|adresse|address)\b|عنوان/],
	["currency", /\b(currency|devise)\b|عملة/],
	["color", /\b(colou?r|couleur)\b|لون/],
	["image", /\b(image|photo|picture|avatar|logo)\b|صورة/],
	["url", /\b(url|link|lien|website|site web)\b|رابط/],
	["product", /\b(product|produit|article)( ?name)?$|\bdesignation\b|منتج/],
	["paragraph", /\b(description|comment|commentaire|note|notes|message)\b|وصف|ملاحظ/],
	["sentence", /\b(title|titre|subject|sujet)\b/],
	["fullName", /\b(name|nom|client|customer|contact)$|اسم/],
];

const wordsOf = (key) => key.replace(/([a-z\d])([A-Z])/g, "$1 $2").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
	.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// codes such as "INV-001": what never changes is kept, the rest becomes # (digit) or ? (letter)
function patternOf(texts) {
	const [first] = texts;
	if (first.length > 40 || !/\d/.test(first) || /[\s#?]/.test(first) || texts.some((v) => v.length !== first.length)) return null;
	let out = "";
	for (let i = 0; i < first.length; i++) {
		const chars = texts.map((v) => v[i]);
		if (chars.every((c) => /\d/.test(c))) out += "#";
		else if (chars.every((c) => c === chars[0])) out += chars[0];
		else if (chars.every((c) => /[A-Za-z]/.test(c))) out += "?";
		else return null;
	}
	return out;
}

/** The type that suits a key and the values it had. */
export function guessField(key, samples = [], parent = "") {
	const words = wordsOf(key);
	const values = samples.filter((v) => v !== null && v !== undefined && v !== "");
	const make = (type, options) => ({ type, ...options });
	const all = (test) => values.length > 0 && values.every(test);
	const isId = /\bid\b|\b(numero|number|num|no|ref|reference)$/.test(words);

	if (all((v) => typeof v === "boolean")) return make("boolean");
	if (all((v) => typeof v === "number")) {
		const byKey = KEY_TYPES.find(([type, test]) => ["phone", "zip"].includes(type) && test.test(words));
		if (byKey) return make(byKey[0]);
		const sorted = [...values].sort((a, b) => a - b);
		const [low, high] = [sorted[0], sorted.at(-1)];
		if (all((v) => Number.isInteger(v) && v >= 0 && v < 1e12) && isId) return make("id", { start: String(low) });
		const type = all(Number.isInteger) ? "integer" : "decimal";
		// one value says nothing about the limits
		const [min, max] = low === high ? [Math.min(0, low), Math.max(1, high * 2)] : [low, high];
		return make(type, { min: String(min), max: String(max) });
	}

	const texts = values.map(String);
	const every = (test) => texts.length > 0 && texts.every((v) => test.test(v));
	if (every(/^\d{4}-\d{2}-\d{2}/)) {
		const days = texts.map((v) => v.slice(0, 10)).filter(isDay).sort();
		if (days.length) {
			const range = days[0] === days.at(-1) ? {} : { min: days[0], max: days.at(-1) };
			return make(every(/^\d{4}-\d{2}-\d{2}$/) ? "date" : "datetime", range);
		}
	}
	if (every(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) return make("email");
	if (every(/^[\da-f]{8}-([\da-f]{4}-){3}[\da-f]{12}$/i)) return make("uuid");
	if (every(/^https?:\/\//i)) return make(every(/\.(jpe?g|png|webp|gif|svg)(\?|$)/i) ? "image" : "url");

	const byKey = KEY_TYPES.find(([, test]) => test.test(words))?.[0];
	if (byKey === "fullName" && /product|produit|item|article|ligne|line/.test(wordsOf(parent))) return make("product");
	if (byKey) return make(byKey);
	// a few values that come back: a status, a category...
	const different = [...new Set(texts)];
	if (different.length > 0 && different.length <= 12 && texts.length >= different.length * 2 && different.every((v) => v.length <= 40 && !/[,;\n،]/.test(v))) {
		return make("oneOf", { values: different.join(", ") });
	}
	const pattern = texts.length ? patternOf(texts) : null;
	const numbered = isId && pattern ? /^([^#?]*)(#{1,12})$/.exec(pattern) : null;
	if (numbered) return make("id", { prefix: numbered[1], start: [...texts].sort()[0].slice(numbered[1].length) });
	if (pattern) return make("pattern", { pattern });
	if (isId) return make("id");
	if (texts.length === 0 && /\b(date|day|jour)\b|\bat$|تاريخ/.test(words)) return make("date");
	if (texts.length === 0 && /\b(price|prix|amount|montant|total|salary|salaire|cost)\b|ثمن|سعر/.test(words)) return make("decimal");
	if (texts.length === 0 && /\b(quantity|quantite|qty|stock|age|count)\b|كمية/.test(words)) return make("integer");
	const longest = Math.max(0, ...texts.map((v) => v.length));
	return make(longest > 80 ? "paragraph" : /\s/.test(texts[0] ?? "") ? "sentence" : "word");
}

const SAMPLE = 500;
const cleanKey = (key) => String(key).replace(/[.[\]]+/g, "_").trim() || "_";

const finish = (found) => {
	const used = new Set();
	const fields = [];
	for (const { path, name, parent, samples } of found.slice(0, MAX_FIELDS)) {
		const key = uniqueName(path, used);
		used.add(key);
		const { type: guess, ...options } = guessField(name, samples, parent);
		// "Nom" next to "Prénom" is a last name
		const besideFirst = found.some((other) => other.parent === parent && KEY_TYPES[1][1].test(wordsOf(other.name)));
		const type = guess === "fullName" && besideFirst && /^(nom|name)$/.test(wordsOf(name)) ? "lastName" : guess;
		const blank = samples.filter((v) => v === null || v === undefined || v === "").length;
		// a column empty in the whole sample says nothing about how often it is
		const empty = blank < samples.length ? Math.round((blank / samples.length) * 100) : 0;
		fields.push(newField(key, type, { ...options, empty: String(empty) }));
	}
	return { fields, left: Math.max(0, found.length - MAX_FIELDS) };
};

/** Table -> { fields, left }: a structure like it. left: how many columns are over the limit. */
export function fieldsFromTable({ columns, rows }) {
	const sample = rows.slice(0, SAMPLE);
	return finish(columns.map(({ name }, i) => {
		// "address.city" is a key inside another one, as the files of the converter have
		const parts = String(name).split(".").map(cleanKey);
		return { path: parts.join("."), name: parts.at(-1), parent: parts.at(-2) ?? "", samples: sample.map((row) => row[i] ?? null) };
	}));
}

/** JSON (a list of objects, an object, or an object holding a list) -> { fields, left }, or null */
export function fieldsFromJson(value) {
	let items = value;
	if (isPlainObject(value)) {
		const entries = Object.values(value);
		// { "customers": [...] }: the list is what matters
		items = entries.length === 1 && Array.isArray(entries[0]) && entries[0].some(isPlainObject) ? entries[0] : [value];
	}
	if (!Array.isArray(items)) return null;
	const found = new Map();
	const visit = (objects, prefix, parent, depth) => {
		const keys = new Set(objects.flatMap((o) => Object.keys(o)));
		for (const key of keys) {
			const name = cleanKey(key);
			const path = `${prefix}${name}`;
			const values = objects.map((o) => (Object.hasOwn(o, key) ? o[key] : null));
			const nested = values.filter(isPlainObject);
			const lists = values.filter(Array.isArray);
			const inside = lists.flat().filter(isPlainObject);
			if (depth < 8 && nested.some((o) => Object.keys(o).length)) visit(nested, `${path}.`, name, depth + 1);
			else if (depth < 8 && inside.some((o) => Object.keys(o).length)) visit(inside.slice(0, SAMPLE), `${path}[].`, name, depth + 1);
			else {
				const list = lists.length > 0;
				const samples = (list ? lists.flat() : values).filter((v) => v === null || typeof v !== "object").slice(0, SAMPLE);
				found.set(path, { path: list ? `${path}[]` : path, name, parent, samples });
			}
		}
	};
	visit(items.filter(isPlainObject).slice(0, SAMPLE), "", "", 0);
	return found.size ? finish([...found.values()]) : null;
}

/* ------------------------------------------------------------ ready-made structures */

const PRESETS = {
	customers: [["id", "id"], ["firstName", "firstName"], ["lastName", "lastName"], ["email", "email"], ["phone", "phone"],
		["address.street", "street"], ["address.city", "city"], ["address.zip", "zip"], ["address.country", "country"], ["createdAt", "date"]],
	products: [["sku", "pattern", { pattern: "PRD-####" }], ["name", "product"], ["color", "color"], ["price", "decimal"],
		["stock", "integer", { min: "0", max: "200" }], ["active", "boolean"], ["description", "sentence"]],
	orders: [["orderNumber", "id", { prefix: "ORD-", start: "0001" }], ["orderDate", "date"], ["status", "oneOf", { values: "new, paid, shipped, cancelled" }],
		["customer.name", "fullName"], ["customer.email", "email"], ["items[].product", "product"],
		["items[].quantity", "integer", { min: "1", max: "5" }], ["items[].unitPrice", "decimal"]],
	employees: [["employeeId", "id", { prefix: "E-", start: "001" }], ["firstName", "firstName"], ["lastName", "lastName"], ["email", "email"],
		["jobTitle", "jobTitle"], ["department", "department"], ["hireDate", "date"], ["salary", "integer", { min: "4000", max: "30000" }]],
};
export const PRESET_IDS = Object.keys(PRESETS);
export const presetFields = (id) => PRESETS[id].map(([key, type, options]) => newField(key, type, options));
