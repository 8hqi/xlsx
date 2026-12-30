import * as XLSX from "xlsx";
import { CHECK_TYPES, MAX_NOTES, isEmail, isPhone, isValidChecks, newCheck, problemsTable, runChecks, suggestChecks } from "./checks";
import { tablesToWorkbook } from "./excelExport";
import { makeColumns } from "./table";

const table = (names, rows) => ({ columns: makeColumns(names), rows });
const check = (type, column, options) => ({ ...newCheck(type, column), ...options });

/** Indexes of the values that fail one check. */
const failing = (values, type, options) => {
	const rows = Object.freeze(values.map((v) => Object.freeze([v])));
	return [...runChecks(table(["a"], rows), [check(type, "a", options)]).badRows];
};

test("blank cells only fail required", () => {
	for (const type of CHECK_TYPES) {
		expect(failing([null, "", "  ", undefined], type, type === "oneOf" ? { values: ["x"] } : {})).toEqual(type === "required" ? [0, 1, 2, 3] : []);
	}
	expect(failing([0, false], "required")).toEqual([]);
});

test("unique: every copy, 1 is not \"1\", case only when asked", () => {
	expect(failing([1, "1", "007", 7, 1], "unique")).toEqual([0, 4]);
	expect(failing(["A@x.ma", "a@x.ma "], "unique")).toEqual([]);
	expect(failing(["A@x.ma", "a@x.ma "], "unique", { loose: true })).toEqual([0, 1]);
	expect(failing(["__proto__", "constructor", "__proto__"], "unique")).toEqual([0, 2]);
});

test("email", () => {
	for (const ok of ["a@b.co", "amina.benali+x@mail.atlas.ma", "o'brien@x.ie", "é@exemple.fr"]) expect(isEmail(ok)).toBe(true);
	for (const bad of ["a@b", "a b@c.fr", "a@b.c", "a@@b.fr", "a@b..fr", ".a@b.fr", "a..b@c.fr", "a@b.fr, c@d.fr", "a@b.fr ", 5, `${"a".repeat(250)}@b.fr`]) {
		expect(isEmail(bad)).toBe(false);
	}
	const start = Date.now();
	isEmail(`a@${"a.".repeat(120)}`);
	expect(Date.now() - start).toBeLessThan(100);
});

test("phone", () => {
	expect(["+212612345678", "06 12 34 56 78", 612345678, "(212) 555-0123"].every(isPhone)).toBe(true);
	expect(["123", "call me", "+", "1".repeat(16), true].some(isPhone)).toBe(false);
});

test("number, with limits", () => {
	expect(failing([1, "12", "1 234,5", "abc", true, "2024-01-01"], "number")).toEqual([3, 4, 5]);
	expect(failing([-1, 0, 10, 11, "11"], "number", { min: 0, max: 10 })).toEqual([0, 3, 4]);
	expect(failing([-1, 0], "number", { min: 0 })).toEqual([0]);
});

test("date: a day that exists, limits included", () => {
	expect(failing(["2024-02-31", "31/12/2024", "2024-03-01", 45352], "date")).toEqual([0, 1, 3]);
	expect(failing(["2023-12-31", "2024-01-01", "2024-12-31T10:00:00", "2025-01-01"], "date", { from: "2024-01-01", to: "2024-12-31" })).toEqual([0, 3]);
});

test("oneOf and length", () => {
	expect(failing(["Pro", "pro", "Free", 1], "oneOf", { values: ["Pro", "1"] })).toEqual([1, 2]);
	expect(failing(["Pro", " pro"], "oneOf", { values: ["Pro"], loose: true })).toEqual([]);
	expect(failing(["Pro"], "oneOf")).toEqual([]); // no list yet
	expect(failing(["ab", "abc", "👍👍👍", 12345], "length", { min: 3, max: 4 })).toEqual([0, 3]);
	expect(failing(["ab"], "length")).toEqual([]);
});

test("runChecks: several checks on a cell, counts, off, missing columns", () => {
	const t = table(["constructor", "b"], [["x", 1], ["x", null]]);
	const checks = [
		check("unique", "constructor"), check("email", "constructor"), check("required", "b"),
		check("number", "b"), check("required", "__proto__"), check("email", "b", { on: false }), check("email", ""),
	];
	const out = runChecks(t, checks);
	expect(out.issues.get("0:0")).toEqual([checks[0], checks[1]]);
	expect([...out.issues.keys()].sort()).toEqual(["0:0", "1:0", "1:1"]);
	expect([...out.counts]).toEqual([[checks[0].id, 2], [checks[1].id, 2], [checks[2].id, 1], [checks[3].id, 0]]);
	expect(out.missing).toEqual([checks[4]]);
	expect([...out.badRows].sort()).toEqual([0, 1]);
});

test("isValidChecks", () => {
	const all = CHECK_TYPES.map((type) => newCheck(type, "a"));
	expect(isValidChecks(JSON.parse(JSON.stringify(all)))).toBe(true);
	const bad = (type, options) => expect(isValidChecks([check(type, "a", options)])).toBe(false);
	expect(isValidChecks(null)).toBe(false);
	expect(isValidChecks([null])).toBe(false);
	expect(isValidChecks([all[0], all[0]])).toBe(false);
	expect(isValidChecks(Array.from({ length: 51 }, () => newCheck("email", "a")))).toBe(false);
	bad("email", { type: "toString" });
	bad("email", { column: 1 });
	bad("email", { pattern: "(a+)+$" });
	bad("number", { min: "1" });
	bad("number", { min: Infinity });
	bad("date", { from: "2024-02-31" });
	bad("oneOf", { values: "abc" });
	bad("oneOf", { values: Array(501).fill("a") });
	bad("length", { min: -1 });
});

test("suggestChecks only proposes what nearly every value follows", () => {
	const rows = Array.from({ length: 20 }, (_, i) => [
		i, `a${i}@x.ma`, `061234567${i % 10}`, "2024-01-01", i === 3 ? "n/a" : i, i % 4, `text ${i}`, "0612345678", 1,
	]);
	rows[5][1] = "oops";
	const out = suggestChecks(table(["id", "contact", "Téléphone", "joined", "amount", "customer_id", "note", "code postal", "paid"], rows));
	expect(out.map((c) => `${c.type} ${c.column}`)).toEqual(["required id", "unique id", "email contact", "phone Téléphone", "date joined", "number amount"]);
	expect(isValidChecks(out)).toBe(true);
	expect(suggestChecks(table(["id"], [[1]]))).toEqual([]);
	expect(suggestChecks(table([], []))).toEqual([]);
});

describe("problemsTable", () => {
	const t = table(["Problems", "b"], [["x", 1], ["y", null], ["x", null]]);
	const result = runChecks(t, [check("required", "b"), check("unique", "Problems"), check("email", "Problems")]);
	const out = problemsTable(t, result, (c) => c.type);

	test("a first column and comments moved by one column", () => {
		expect(out.columns.map((c) => c.name)).toEqual(["Problems_2", "Problems", "b"]);
		expect(out.rows).toEqual([
			["Problems: unique email", "x", 1], ["Problems: email | b: required", "y", null], ["Problems: unique email | b: required", "x", null],
		]);
		expect(out.notes.get("1:2")).toBe("required");
		expect(out.notesLeft).toBe(0);
		expect(t.rows[0]).toEqual(["x", 1]);
	});
	test("the comments land on the right cells of the workbook", () => {
		const book = XLSX.read(XLSX.write(tablesToWorkbook([{ name: "p", ...out }]), { type: "buffer" }));
		const sheet = book.Sheets.p;
		expect(sheet.C3.c[0].t).toBe("required");
		expect(sheet.B2.c[0].t).toBe("unique email");
		expect(sheet.C2.c).toBeUndefined();
	});
	test("clean rows have nothing in the first column", () => {
		const fine = table(["a"], [["x"]]);
		expect(problemsTable(fine, runChecks(fine, [check("required", "a")]), () => "", "Problèmes").rows).toEqual([[null, "x"]]);
	});
});

test("100,000 rows", () => {
	const rows = Array.from({ length: 100000 }, (_, i) => [i, `a${i % 50000}@x.ma`, null, "bad"]);
	const t = table(["id", "email", "c", "d"], rows);
	const start = Date.now();
	const result = runChecks(t, [check("unique", "id"), check("unique", "email"), check("email", "email"), check("required", "c"), check("date", "d")]);
	expect(result.issues.size).toBe(300000);
	const out = problemsTable(t, result, (c) => c.type);
	expect(out.notes.size).toBe(MAX_NOTES);
	expect(out.notesLeft).toBe(300000 - MAX_NOTES);
	suggestChecks(t);
	expect(Date.now() - start).toBeLessThan(8000);
});
