// "Match a format": from an example of the JSON an API expects, find which column fills each key.
// Everything is computed here, in the browser: names are compared by rules, nothing is sent anywhere.
//
//   readTarget(example)  -> the keys to fill (targets)
//   matchColumns(...)    -> a proposed column per target, the doubtful ones marked
//   shapeFromMatches(...) -> the converter shape (see converter.js)
import { convertValue, newId } from "./converter";
import { isPlainObject } from "./jsonGraph";
import { isBlank, uniqueName } from "./table";

// ------------------------------------------------------------------ reading the example

const EXAMPLES = 100; // records of the example that are read: enough to find its keys

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_DATETIME = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[T ]\d{2}:\d{2}/;

// Keys that come with a list in an API answer rather than in a business object
const ENVELOPE = new Set([
	"total", "totalcount", "totalpages", "count", "page", "pages", "perpage", "pagesize", "limit", "offset", "cursor",
	"next", "previous", "prev", "hasmore", "success", "status", "code", "message", "error", "errors",
	"meta", "metadata", "links", "version", "timestamp", "requestid",
]);
const isEnvelopeKey = (key) => ENVELOPE.has(key.toLowerCase().replace(/[^a-z]/g, ""));

const isObjectList = (v) => Array.isArray(v) && v.length > 0 && v.every(isPlainObject);

/**
 * Type of an example value.
 * - "007" is text: only a JSON number asks for a number
 * - 12 asks for a number, not an integer: 12.5 may well be accepted
 * - a date with a time stays "auto", because the "date" type would cut the time off
 */
function exampleType(v) {
	if (typeof v === "number") return "number";
	if (typeof v === "boolean") return "boolean";
	const text = String(v).trim();
	if (ISO_DATE.test(text)) return "date";
	return ISO_DATETIME.test(text) ? "auto" : "text";
}

const mergeTypes = (a, b) => {
	if (a === undefined || a === b) return b;
	const dateLike = (x) => x === "date" || x === "auto";
	if ((a === "text" && dateLike(b)) || (b === "text" && dateLike(a))) return "text";
	return "auto";
};

/**
 * Example JSON -> the keys to fill.
 *
 * { "customers": [{...}] } can be a wrapper around the records, or one record holding a list.
 * Rule: an object with exactly one list of objects is a wrapper when it has no other key, or when all its
 * other keys are the usual ones around a list (total, page, status, meta...). Otherwise it is one record.
 * Pass `wrapper: true | false` to decide otherwise; `wrapper` in the result says what can be switched.
 *
 * @returns {{
 *   targets: { path: string[], type: string, inList: boolean, listDepth: number }[],
 *   root: "array"|"object", rootKey?: string,
 *   single: boolean,                               // the example is one record
 *   wrapper: { key: string, on: boolean } | null,
 *   unsupported: { path: string[], reason: string }[],
 *   error?: "notObjects"|"noKeys"
 * }}
 * listDepth: number of keys leading to the list (["items", "sku"] -> 1), 0 outside lists.
 * reason: nestedList | valueList | emptyList | emptyObject | mixed | emptyKey | outside
 */
export function readTarget(example, { wrapper: forced } = {}) {
	const unsupported = [];
	const result = { targets: [], root: "array", single: false, wrapper: null, unsupported };

	let records;
	if (Array.isArray(example)) {
		if (!isObjectList(example)) return { ...result, error: example.length === 0 ? "noKeys" : "notObjects" };
		records = example;
	} else if (isPlainObject(example)) {
		const entries = Object.entries(example);
		const lists = entries.filter(([key, v]) => key.trim() !== "" && isObjectList(v));
		if (lists.length === 1) {
			const [key, list] = lists[0];
			const others = entries.filter(([k]) => k !== key);
			const on = forced ?? others.every(([k]) => isEnvelopeKey(k));
			result.wrapper = { key, on };
			if (on) {
				records = list;
				result.root = "object";
				result.rootKey = key;
				// the converter writes { key: [...] } only
				others.forEach(([k]) => unsupported.push({ path: [k], reason: "outside" }));
			}
		}
		if (!records) {
			records = [example];
			result.single = true;
		}
	} else {
		return { ...result, error: "notObjects" };
	}

	const { targets } = result;
	const visit = (objects, prefix, listDepth) => {
		const values = new Map(); // key -> its non null values, in order of first appearance
		for (const obj of objects) {
			for (const [key, v] of Object.entries(obj)) {
				if (!values.has(key)) values.set(key, []);
				if (v !== null) values.get(key).push(v);
			}
		}
		for (const [key, list] of values) {
			const path = [...prefix, key];
			const skip = (reason) => unsupported.push({ path, reason });
			if (key.trim() === "") {
				skip("emptyKey");
				continue;
			}
			const arrays = list.filter(Array.isArray);
			const plain = list.filter(isPlainObject);
			if (arrays.length > 0) {
				const elements = arrays.flat();
				if (arrays.length < list.length) skip("mixed");
				else if (elements.length === 0) skip("emptyList");
				else if (elements.some(Array.isArray)) skip("nestedList");
				else if (!elements.some(isPlainObject)) skip("valueList");
				else if (!elements.every(isPlainObject)) skip("mixed");
				else if (listDepth > 0) skip("nestedList");
				else if (elements.every((e) => Object.keys(e).length === 0)) skip("emptyObject");
				else visit(elements.slice(0, EXAMPLES), path, path.length);
			} else if (plain.length > 0) {
				if (plain.length < list.length) skip("mixed");
				else if (plain.every((o) => Object.keys(o).length === 0)) skip("emptyObject");
				else visit(plain, path, listDepth);
			} else {
				const type = list.map(exampleType).reduce(mergeTypes, undefined) ?? "auto";
				targets.push({ path, type, inList: listDepth > 0, listDepth });
			}
		}
	};
	visit(records.slice(0, EXAMPLES), [], 0);
	if (targets.length === 0) result.error = "noKeys";
	return result;
}

// ------------------------------------------------------------------ names

// Words that carry no meaning in a column name
const STOP_WORDS = new Set(["de", "du", "des", "d", "la", "le", "les", "l", "of", "the", "في", "من"]);

/** Accents, Arabic vowels and letter variants removed; camelCase split; lower case. */
function words(name) {
	const text = String(name)
		.normalize("NFKD")
		.replace(/[\p{M}ـ]/gu, "")
		.replace(/œ/gi, "oe")
		.replace(/ß/g, "ss")
		.replace(/ى/g, "ي")
		.replace(/ة/g, "ه")
		.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
		.replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
		.replace(/(\p{L})(\p{N})/gu, "$1 $2")
		.replace(/(\p{N})(\p{L})/gu, "$1 $2")
		.toLowerCase();
	const all = (text.match(/\p{L}+|\p{N}+/gu) ?? []).map((w) => {
		if (/^ال\p{L}{2,}$/u.test(w)) return w.slice(2); // "the"
		return /^[a-z]{4,}$/.test(w) && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w; // plurals
	});
	const kept = all.filter((w) => !STOP_WORDS.has(w));
	return kept.length > 0 ? kept : all;
}

// Same meaning, in English, French and Arabic. Separators, accents, plurals and "ال" don't matter:
// "code postal" also finds "CodePostal" and "code_postal".
const SYNONYMS = {
	email: ["email", "e mail", "mail", "email address", "mail address", "courriel", "adresse email", "adresse e mail", "adresse mail", "adresse courriel", "adresse electronique", "البريد", "البريد الالكتروني", "ايميل", "عنوان البريد الالكتروني"],
	phone: ["phone", "tel", "telephone", "phone number", "telephone number", "numero de telephone", "num tel", "no tel", "tel number", "الهاتف", "رقم الهاتف", "تليفون", "تلفون"],
	mobile: ["mobile", "mobile phone", "mobile number", "cell", "cellphone", "cell phone", "gsm", "portable", "telephone portable", "telephone mobile", "tel portable", "tel mobile", "numero portable", "الجوال", "رقم الجوال", "موبايل", "المحمول", "الهاتف المحمول", "النقال", "الهاتف النقال"],
	firstName: ["first name", "fname", "given name", "forename", "prenom", "الاسم الاول", "الاسم الشخصي"],
	lastName: ["last name", "lname", "surname", "family name", "nom de famille", "اسم العائلة", "الاسم العائلي", "اللقب", "النسب"],
	fullName: ["full name", "nom complet", "nom prenom", "nom et prenom", "prenom nom", "الاسم الكامل"],
	name: ["name", "nom", "الاسم"],
	title: ["title", "titre", "العنوان الرئيسي"],
	zip: ["zip", "zip code", "postal code", "post code", "code postal", "cp", "plz", "الرمز البريدي"],
	city: ["city", "town", "ville", "المدينة"],
	country: ["country", "pays", "البلد", "الدولة"],
	state: ["state", "province", "region", "المنطقة", "الولاية", "الجهة"],
	address: ["address", "adress", "adresse", "العنوان"],
	street: ["street", "street address", "address line", "rue", "الشارع"],
	company: ["company", "company name", "organization", "organisation", "societe", "entreprise", "nom societe", "nom entreprise", "raison sociale", "الشركة", "اسم الشركة", "المؤسسة"],
	quantity: ["quantity", "qty", "qt", "quantite", "qte", "الكمية", "العدد"],
	unitPrice: ["unit price", "price per unit", "prix unitaire", "prix unit", "pu", "سعر الوحدة", "ثمن الوحدة"],
	price: ["price", "prix", "tarif", "السعر", "الثمن"],
	amount: ["amount", "montant", "المبلغ"],
	total: ["total", "grand total", "total amount", "amount total", "montant total", "المجموع", "الاجمالي", "المبلغ الاجمالي"],
	tax: ["tax", "vat", "taxe", "tva", "الضريبة"],
	discount: ["discount", "remise", "rabais", "الخصم"],
	date: ["date", "التاريخ"],
	birthDate: ["birth date", "date of birth", "dob", "birthday", "date de naissance", "naissance", "تاريخ الميلاد", "تاريخ الازدياد"],
	hireDate: ["hire date", "hired on", "hiring date", "date d'embauche", "embauche", "date de recrutement", "date d'entree", "تاريخ التوظيف", "تاريخ التعيين"],
	startDate: ["start date", "date de debut", "date debut", "تاريخ البدء", "تاريخ البداية"],
	dueDate: ["due date", "payment due", "date d'echeance", "echeance", "تاريخ الاستحقاق"],
	createdAt: ["created at", "created on", "creation date", "date created", "date de creation", "تاريخ الانشاء"],
	invoice: ["invoice", "facture", "الفاتورة"],
	order: ["order", "commande", "الطلب", "الطلبية"],
	customer: ["customer", "client", "العميل", "الزبون"],
	product: ["product", "produit", "article", "item", "المنتج"],
	line: ["line", "ligne", "البند"],
	employee: ["employee", "employe", "salarie", "الموظف"],
	number: ["number", "numero", "num", "no", "nr", "n", "رقم"],
	reference: ["reference", "ref", "المرجع"],
	id: ["id", "identifier", "identifiant", "uid", "المعرف"],
	sku: ["sku", "product code", "item code", "code article", "code produit", "ref article", "reference article", "reference produit", "رمز المنتج"],
	barcode: ["barcode", "bar code", "ean", "gtin", "upc", "code barre", "code a barre", "الباركود", "الرمز الشريطي"],
	description: ["description", "desc", "descriptif", "designation", "الوصف", "البيان"],
	jobTitle: ["job title", "job", "position", "poste", "fonction", "intitule du poste", "الوظيفة", "المسمى الوظيفي", "المنصب"],
	department: ["department", "dept", "departement", "service", "القسم"],
	salary: ["salary", "salaire", "remuneration", "الراتب", "الاجر"],
	status: ["status", "statut", "etat", "الحالة"],
	currency: ["currency", "devise", "monnaie", "العملة"],
	category: ["category", "categorie", "الفئة", "الصنف"],
	stock: ["stock", "inventory", "en stock", "المخزون"],
	note: ["note", "comment", "commentaire", "remarque", "observation", "الملاحظات", "ملاحظة"],
	website: ["website", "web site", "site web", "site internet", "الموقع", "الموقع الالكتروني"],
	gender: ["gender", "sex", "sexe", "genre", "الجنس"],
	vendor: ["vendor", "supplier", "fournisseur", "المورد"],
	brand: ["brand", "marque", "العلامة التجارية"],
	shipping: ["shipping", "delivery", "livraison", "الشحن", "التوصيل"],
	billing: ["billing", "facturation", "الفوترة"],
	color: ["color", "colour", "couleur", "اللون"],
	size: ["size", "taille", "المقاس"],
	weight: ["weight", "poids", "الوزن"],
	language: ["language", "langue", "اللغة"],
};

// Close, but not the same: worth proposing, never as certain
const RELATED_PAIRS = [
	["phone", "mobile"], ["name", "fullName"], ["name", "lastName"], ["name", "title"], ["price", "unitPrice"],
	["price", "amount"], ["amount", "total"], ["number", "reference"], ["number", "id"], ["reference", "id"], ["reference", "sku"],
	["address", "street"], ["hireDate", "startDate"], ["quantity", "stock"], ["vendor", "brand"], ["line", "product"],
	["date", "createdAt"],
];
const RELATED = new Set(RELATED_PAIRS.flatMap(([a, b]) => [`#${a}|#${b}`, `#${b}|#${a}`]));

// joined words -> concept, e.g. "codepostal" -> "#zip"
const CONCEPTS = new Map();
for (const [concept, names] of Object.entries(SYNONYMS)) {
	for (const name of names) CONCEPTS.set(words(name).join(""), `#${concept}`);
}
const LONGEST = 4; // words in the longest synonym

/** Words with the known ones replaced by their concept: ["code", "postal", "client"] -> ["#zip", "#customer"] */
function concepts(list) {
	const out = [];
	for (let i = 0; i < list.length; ) {
		let size = Math.min(LONGEST, list.length - i);
		let found;
		for (; size > 0; size--) {
			found = CONCEPTS.get(list.slice(i, i + size).join(""));
			if (found) break;
		}
		out.push(found ?? list[i]);
		i += found ? size : 1;
	}
	return out;
}

const parse = (name) => {
	const w = words(name);
	return { loose: w.join(""), tokens: concepts(w) };
};

const similar = (a, b) => (a === b ? 1 : RELATED.has(`${a}|${b}`) ? 0.7 : 0);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** Share of the words found on both sides, 0 to 1. */
function overlap(a, b) {
	let common = 0;
	const free = [...b];
	for (const x of a) {
		let best = -1;
		let bestScore = 0;
		free.forEach((y, i) => {
			const s = similar(x, y);
			if (s > bestScore) {
				best = i;
				bestScore = s;
			}
		});
		if (best >= 0) {
			common += bestScore;
			free.splice(best, 1);
		}
	}
	return (2 * common) / (a.length + b.length);
}

// ------------------------------------------------------------------ values

const SAMPLE = 200; // values looked at to check a type

/** First `SAMPLE` filled values of a column, among its first rows. */
function sampleValues(rows, column) {
	const out = [];
	const limit = Math.min(rows.length, SAMPLE * 10);
	for (let i = 0; i < limit && out.length < SAMPLE; i++) if (!isBlank(rows[i][column])) out.push(rows[i][column]);
	return out;
}

// Any number can be read as an Excel date: only those after 1927 are taken for one
const fits = (v, type) => convertValue(v, type).ok && !(type === "date" && typeof v === "number" && v < 10000);

/** Do most of the values of a column (on a sample) convert to `type`? True when there is nothing to judge. */
export function valuesFit(rows, column, type) {
	if (type === "auto" || type === "text") return true;
	const values = sampleValues(rows, column);
	return values.length === 0 || values.filter((v) => fits(v, type)).length * 2 >= values.length;
}

const looksLikeEmails = (values) =>
	values.length > 0 && values.filter((v) => /^\S+@\S+\.\S+$/.test(String(v).trim())).length >= values.length * 0.8;

// ------------------------------------------------------------------ matching

export const MIN_SCORE = 0.4; // below, no column is proposed
export const SURE_SCORE = 0.75; // below, the match is marked as doubtful

const NAME_KEYS = new Set(["#name", "#fullName"]);

/**
 * How well a column name fits a key.
 * @param target { own, full, parent, repeated } parsed names; repeated: other targets have the same key
 */
function nameScore(target, column) {
	const { own, full, parent, repeated } = target;
	if (column.loose === "") return { score: 0, reason: "close" };
	if (column.loose === full.loose) return { score: 1, reason: "name" };
	if (sameSet(column.tokens, full.tokens)) return { score: 0.95, reason: "synonym" };
	// The key without its parents. Alone, "name" can't tell customer.name from product.name.
	const nested = parent.length > 0;
	const alone = (score, reason) => (repeated ? { score: 0.55, reason: "shared" } : { score, reason });
	if (column.loose === own.loose) return alone(nested ? 0.9 : 1, "name");
	if (sameSet(column.tokens, own.tokens)) return alone(nested ? 0.85 : 0.9, "synonym");

	// "Client" alone usually holds the name of the customer
	if (nested && NAME_KEYS.has(own.tokens.join(" ")) && sameSet(column.tokens, parent)) return { score: 0.6, reason: "close" };

	const inOwn = (t) => own.tokens.some((o) => similar(o, t) > 0);
	if (!column.tokens.some(inOwn)) return { score: 0, reason: "close" }; // only the parent is alike
	const best = Math.max(overlap(own.tokens, column.tokens), overlap(full.tokens, column.tokens));
	let score = best * 0.7;
	// "customer name" for product.name: the other words name something else
	const extra = column.tokens.filter((t) => !inOwn(t));
	if (nested && extra.length > 0 && !extra.some((t) => parent.some((p) => similar(p, t) > 0))) score *= 0.6;
	if (repeated && extra.length === 0) score = Math.min(score, 0.5);
	return { score, reason: "close" };
}

/**
 * Proposes a column for each target. Pairs are taken from the best score down, each column being used once.
 * @returns {{ column: number|null, score: number, reason: string|null, sure: boolean }[]} one per target
 * reason: name | synonym | close (part of the name) | shared (several keys have this name) |
 *         tie (another column fits as well) | type (the values don't look like the expected type) |
 *         values (found by its values) | null (no column)
 */
export function matchColumns(targets, { columns, rows }) {
	const keyCount = new Map();
	const parsed = targets.map((target) => {
		const own = parse(target.path[target.path.length - 1]);
		const parent = target.path.slice(0, -1).flatMap((key) => parse(key).tokens);
		const signature = [...own.tokens].sort().join(" ");
		keyCount.set(signature, (keyCount.get(signature) ?? 0) + 1);
		return { own, parent, full: parse(target.path.join(" ")), signature };
	});
	parsed.forEach((p) => { p.repeated = keyCount.get(p.signature) > 1; });
	const names = columns.map((c) => parse(c.name));

	const cache = new Map();
	const once = (key, fn) => {
		if (!cache.has(key)) cache.set(key, fn());
		return cache.get(key);
	};
	const emails = (c) => once(`emails ${c}`, () => looksLikeEmails(sampleValues(rows, c)));
	const hasValues = (c) => once(`filled ${c}`, () => sampleValues(rows, c).length > 0);
	const fit = (c, type) => once(`${type} ${c}`, () => valuesFit(rows, c, type));

	const pairs = [];
	parsed.forEach((p, t) => {
		const isEmail = p.own.tokens.length === 1 && p.own.tokens[0] === "#email";
		names.forEach((name, c) => {
			let { score, reason } = nameScore(p, name);
			if (isEmail && score < 0.5 && emails(c)) {
				score = 0.5;
				reason = "values";
			} else if (score >= MIN_SCORE && (!fit(c, targets[t].type) || (isEmail && hasValues(c) && !emails(c)))) {
				// still proposed when the name is right, since the values may need fixing
				score *= 0.6;
				reason = "type";
			}
			if (score >= MIN_SCORE) pairs.push({ t, c, score, reason });
		});
	});
	pairs.sort((a, b) => b.score - a.score || a.t - b.t || a.c - b.c);

	const matches = targets.map(() => ({ column: null, score: 0, reason: null, sure: false }));
	const used = new Set();
	for (const { t, c, score, reason } of pairs) {
		if (matches[t].column !== null || used.has(c)) continue;
		matches[t] = { column: c, score, reason, sure: score >= SURE_SCORE };
		used.add(c);
	}
	// an unused column that fits as well: the choice was arbitrary
	for (const { t, c, score } of pairs) {
		if (matches[t].sure && !used.has(c) && score >= matches[t].score) {
			matches[t] = { ...matches[t], reason: "tie", sure: false };
		}
	}
	return matches;
}

// ------------------------------------------------------------------ building the shape

/**
 * Targets and their columns -> the nodes of the converter shape. Keys without a column are left out.
 * With keepOthers, the unused columns follow, switched off, so that none is lost.
 */
export function shapeFromMatches(targets, matches, columns, { keepOthers = true } = {}) {
	const nodes = [];
	const groups = new Map(); // path as JSON -> children of that group
	const used = new Set();

	const childrenOf = (path, listDepth) => {
		if (path.length === 0) return nodes;
		const id = JSON.stringify(path);
		if (!groups.has(id)) {
			const group = { id: newId("g"), kind: "group", key: path[path.length - 1], children: [] };
			if (path.length === listDepth) group.list = true;
			childrenOf(path.slice(0, -1), listDepth).push(group);
			groups.set(id, group.children);
		}
		return groups.get(id);
	};

	targets.forEach((target, i) => {
		const source = matches[i]?.column ?? null;
		// a column has one place in the shape
		if (source === null || !columns[source] || used.has(source)) return;
		used.add(source);
		childrenOf(target.path.slice(0, -1), target.listDepth)
			.push({ id: `c${source}`, kind: "field", source, key: target.path[target.path.length - 1], include: true, type: target.type });
	});

	if (keepOthers) {
		const taken = new Set(nodes.map((n) => n.key));
		columns.forEach((column, source) => {
			if (used.has(source)) return;
			const key = taken.has(column.name) ? uniqueName(column.name, taken) : column.name;
			taken.add(key);
			nodes.push({ id: `c${source}`, kind: "field", source, key, include: false, type: "auto" });
		});
	}
	return nodes;
}
