import { exposedParts, newStep } from "./clean";
import { newCheck, runChecks } from "./checks";
import { buildJson, mappingData, readWorkbook, sheetView } from "./converter";
import { applySteps } from "./clean";
import { downloadFitted, tablesToWorkbook } from "./excelExport";
import fs from "fs";
import os from "os";
import path from "path";
import * as XLSX from "xlsx";
import {
	isStorable,
	parseCell,
	prepOf,
	startWork,
	syncShape,
	withCell,
	withHeaderRow,
	withSteps,
	withStructure,
	withTypeProblems,
} from "./prepare";
import { columnLetter, tableToCsv, tableToSheet, uniqueName, makeColumns } from "./table";

const table = {
	columns: makeColumns(["id", "full name", "email"]),
	rows: [
		[1, " Amina Benali ", "amina@atlas.ma"],
		[2, "Lucas Martin", "nope"],
		[2, "Lucas Martin", "nope"],
	],
};
const work = () => startWork("f.xlsx", [tableToSheet(table, "S")]);
const split = (into = ["first", "last"]) => ({ ...newStep("split", ["full name"]), separator: " ", into });
const cleanedOf = (w) => applySteps(sheetView(w.sheets[w.active]), prepOf(w).steps);
const jsonOf = (w) => buildJson(cleanedOf(w).rows, w.shapes[w.active]);
const keys = (w) => w.shapes[w.active].map((n) => n.key);

test("a split step adds its keys, renames them and removes them again", () => {
	const step = split();
	const one = withSteps(work(), [step]);
	expect(keys(one)).toEqual(["id", "full name", "email", "first", "last"]);
	const two = withSteps(one, [{ ...step, into: ["given", "last"] }]);
	expect(keys(two)).toEqual(["id", "full name", "email", "given", "last"]);
	expect(jsonOf(two)[1]).toMatchObject({ given: "Lucas", last: "Martin" });
	expect(keys(withSteps(two, []))).toEqual(["id", "full name", "email"]);
});

test("a key the user renamed keeps its name when the column is renamed", () => {
	const shape = [{ id: "c0", kind: "field", source: 0, key: "mine", include: true, type: "auto" }];
	expect(syncShape(shape, makeColumns(["a"]), makeColumns(["b"]))[0].key).toBe("mine");
});

test("a corrected cell goes to the right row after rows were removed, and is cleaned too", () => {
	const w = withSteps(work(), [newStep("dedupe", [])]);
	const { origins } = cleanedOf(w);
	expect(origins).toEqual([0, 1]);
	const edited = withCell(w, origins[1], 2, "lucas@lyon.fr");
	expect(sheetView(edited.sheets[0]).rows[1][2]).toBe("lucas@lyon.fr");
	expect(sheetView(w.sheets[0]).rows[1][2]).toBe("nope"); // the previous version is untouched
	const masked = withSteps(edited, [{ ...newStep("mask", ["email"]), style: "email" }]);
	expect(JSON.stringify(jsonOf(masked))).not.toContain("lucas@");
});

test("a structure saved with steps and checks is applied to another file", () => {
	const checks = [newCheck("email", "email")];
	const w = withSteps(work(), [split()]);
	const data = JSON.parse(JSON.stringify(
		mappingData(w.shapes[0], cleanedOf(w).columns, { emptyCells: "omit", steps: prepOf(w).steps, checks })
	));
	const next = { columns: makeColumns(["email", "extra", "full name", "id"]), rows: [["x@y.fr", 1, "Sara Alami", 9]] };
	const { work: out, missing, added } = withStructure(startWork("g.xlsx", [tableToSheet(next, "S")]), data);
	expect(missing).toEqual([]);
	expect(added).toEqual(["extra"]);
	expect(prepOf(out).checks).toEqual(checks);
	expect(jsonOf(out)).toEqual([{ id: 9, "full name": "Sara Alami", email: "x@y.fr", first: "Sara", last: "Alami", extra: 1 }]);
});

test("a structure saved before steps and checks existed still applies", () => {
	const { work: out } = withStructure(work(), mappingData(work().shapes[0], table.columns));
	expect(prepOf(out)).toEqual({ steps: [], checks: [] });
});

test("another header row restarts the keys", () => {
	expect(keys(withHeaderRow(work(), 1))).toEqual(["1", "Amina Benali", "amina@atlas.ma"]);
});

test("values a type cannot convert are problems too", () => {
	const shape = work().shapes[0].map((n) => (n.key === "email" ? { ...n, type: "number" } : n));
	const checked = runChecks(table, [newCheck("email", "email")]);
	const result = withTypeProblems(checked, shape, table.rows);
	expect([...result.badRows].sort()).toEqual([0, 1, 2]);
	expect(result.issues.get("1:2")).toHaveLength(2);
	expect(checked.issues.get("1:2")).toHaveLength(1);
});

test.each([
	["", 5, null], ["12", 5, 12], ["12", null, 12], ["007", null, "007"], ["1.50", 1, "1.50"],
	["0612345678", null, "0612345678"], ["12", "a", "12"], ["12345678901234567890", null, "12345678901234567890"], ["true", false, true],
])("parseCell(%j, %j) -> %j", (text, previous, value) => expect(parseCell(text, previous)).toBe(value));

test("large work is not written in the storage", () => {
	expect(isStorable(null)).toBe(true);
	expect(isStorable(work())).toBe(true);
	expect(isStorable({ sheets: [{ letters: Array(10), matrix: Array(40_000) }] })).toBe(false);
});

test("table helpers", () => {
	expect([0, 25, 26, 701, 702].map(columnLetter)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
	expect(uniqueName("a", ["a", "a_2"])).toBe("a_3");
});

test("a workbook of tables reads back, with its comments", () => {
	const wb = tablesToWorkbook([{ name: "a/b", ...table, notes: new Map([["1:2", "Not an e-mail"]]) }]);
	const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
	expect(sheetView(readWorkbook(out)[0]).rows).toEqual(table.rows);
	expect(XLSX.read(out, { type: "array" }).Sheets.a_b.C3.c[0].t).toContain("Not an e-mail");
});

test("accents of a CSV file saved without a byte order mark", () => {
	const [sheet] = readWorkbook(new TextEncoder().encode("prénom,ville\nChloé,Fès\n").buffer);
	expect(sheet.matrix).toEqual([["prénom", "ville"], ["Chloé", "Fès"]]);
});

test("a CSV file keeps what was typed in it", () => {
	const typed = ["007", "0612345678", "+212612345678", "12345678901234567890", "03/04/2024", "31/12/2024", "10:30"];
	const [sheet] = readWorkbook(new TextEncoder().encode(["a", ...typed, "2024-03-01", "1.5", "42"].join("\n")).buffer);
	expect(sheet.matrix.map((r) => r[0])).toEqual(["a", ...typed, "2024-03-01", 1.5, 42]);
});

test("a CSV file saved by an older Excel (Windows encoding)", () => {
	const [sheet] = readWorkbook(new Uint8Array([0x6e, 0x3b, 0x76, 0x0a, 0xe9, 0x3b, 0x78]).buffer);
	expect(sheet.matrix).toEqual([["n", "v"], ["é", "x"]]);
});

test("dates of a workbook do not move with the time zone", () => {
	const ws = XLSX.utils.aoa_to_sheet([["d"], [45352], [45352.5]]);
	ws.A2.z = "yyyy-mm-dd";
	ws.A3.z = "yyyy-mm-dd hh:mm";
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, ws, "S");
	const [sheet] = readWorkbook(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
	expect(sheet.matrix.slice(1)).toEqual([["2024-03-01"], ["2024-03-01T12:00:00"]]);
});

test("a structure without cleaning steps does not bring hidden data back", () => {
	const mask = { ...newStep("mask", ["email"]), style: "email" };
	const plain = mappingData(work().shapes[0], table.columns, { steps: [], checks: [] });
	const { work: out } = withStructure(withSteps(work(), [mask]), plain);
	expect(prepOf(out).steps).toEqual([mask]);
	expect(JSON.stringify(jsonOf(out))).not.toContain("amina@");
	// one that hides it too does not do it twice
	const same = mappingData(work().shapes[0], table.columns, { steps: [mask], checks: [] });
	expect(prepOf(withStructure(withSteps(work(), [mask]), same).work).steps).toEqual([mask]);
});

test("parts cut from a column before it is hidden are reported", () => {
	const mask = newStep("mask", ["full name"]);
	expect(exposedParts(table.columns, [split(), mask])).toEqual(["first", "last"]);
	expect(exposedParts(table.columns, [mask, split()])).toEqual([]);
	expect(exposedParts(table.columns, [split(), newStep("mask", ["full name", "first", "last"])])).toEqual([]);
	expect(exposedParts(table.columns, [split()])).toEqual([]);
});

test("replace steps cannot fill the memory", () => {
	const grow = (find, replace) => ({ ...newStep("replace", []), find, replace });
	const rows = Array.from({ length: 5000 }, () => ["a"]);
	const { rows: out, report } = applySteps({ columns: makeColumns(["x"]), rows }, [grow("a", "b".repeat(170)), grow("b", "c".repeat(170))]);
	expect(out.reduce((n, [v]) => n + v.length, 0)).toBeLessThan(52_000_000);
	expect(report[1].failed).toBeGreaterThan(0);
});

test("a CSV cell never starts a formula, and other values are untouched", () => {
	const values = ["=1+1", "@SUM(A1)", "-2+3+cmd|' /C calc'!A0", "+212 6 12", "-5", "- note", "a=b", "+\nHYPERLINK(1)"];
	const lines = tableToCsv({ columns: makeColumns(["=x"]), rows: values.map((v) => [v]) }).trim().split("\r\n");
	expect(lines).toEqual(["'=x", "'=1+1", "'@SUM(A1)", "'-2+3+cmd|' /C calc'!A0", "+212 6 12", "-5", "- note", "a=b", "\"'+\nHYPERLINK(1)\""]);
});

const splitOf = (column, into) => ({ ...newStep("split", [column]), separator: " ", into });
const places = () => startWork("p.xlsx", [tableToSheet({
	columns: makeColumns(["name", "place"]), rows: [["Amina Benali", "Paris France"]],
}, "S")]);

test("the keys stay on their data when split steps are moved", () => {
	const a = splitOf("name", ["first", "last"]);
	const b = splitOf("place", ["city", "country"]);
	const w = withSteps(withSteps(places(), [a, b]), [b, a]);
	expect(jsonOf(w)[0]).toMatchObject({ first: "Amina", last: "Benali", city: "Paris", country: "France" });
	// same names asked by both steps: the names of the columns swap, not the data
	const c = splitOf("place", ["first", "last"]);
	const same = withSteps(places(), [a, c]);
	const { first, last } = jsonOf(same)[0];
	expect(jsonOf(withSteps(same, [c, a]))[0]).toMatchObject({ first, last });
});

test("removing the first of two split steps leaves the keys of the other one", () => {
	const a = splitOf("name", ["first", "last"]);
	const b = splitOf("place", ["city", "country"]);
	const w = withSteps(places(), [a, b]);
	const mine = { ...w, shapes: { 0: w.shapes[0].map((n) => (n.key === "city" ? { ...n, key: "town" } : n)) } };
	expect(jsonOf(withSteps(mine, [b]))).toEqual([{ name: "Amina Benali", place: "Paris France", town: "Paris", country: "France" }]);
});

describe("a split step turned off and on", () => {
	const step = splitOf("name", ["first", "last"]);
	const custom = () => {
		const w = withSteps(places(), [step]);
		return { ...w, shapes: { 0: w.shapes[0].map((n) => (n.key === "first" ? { ...n, key: "prenom" } : n.key === "last" ? { ...n, include: false } : n)) } };
	};
	const off = [{ ...step, on: false }];

	test("gives its keys back as they were", () => {
		const w = custom();
		const out = withSteps(w, off);
		expect(keys(out)).toEqual(["name", "place"]);
		expect(withSteps(out, [step]).shapes).toEqual(w.shapes);
	});

	test("gives back a group made of its keys", () => {
		const w = custom();
		const [name, place, ...parts] = w.shapes[0];
		const grouped = { ...w, shapes: { 0: [name, { id: "g1", kind: "group", key: "who", children: parts }, place] } };
		expect(withSteps(withSteps(grouped, off), [step]).shapes).toEqual(grouped.shapes);
	});

	test("keeps what was left out and what was changed meanwhile", () => {
		const out = withSteps(custom(), off);
		const edited = { ...out, shapes: { 0: out.shapes[0].map((n) => (n.key === "place" ? { ...n, key: "where" } : n)) } };
		expect(jsonOf(withSteps(edited, [step]))).toEqual([{ name: "Amina Benali", where: "Paris France", prenom: "Amina" }]);
	});

	test("choosing another separator does not lose them either", () => {
		const w = custom();
		const typing = withSteps(w, [{ ...step, separator: "" }]);
		expect(jsonOf(typing)[0].prenom).toBeNull();
		expect(withSteps(typing, [{ ...step, separator: "-" }]).shapes).toEqual(w.shapes);
	});
});

const csv = (text) => readWorkbook(new TextEncoder().encode(text).buffer)[0].matrix;

test("a CSV keeps decimal commas, codes and impossible dates as they are written", () => {
	const typed = ["2500,50", "1,5", "1.234,56", "1,234", "12E5", "0x1F", "2024-02-30", "0001-01-01"];
	expect(csv(`a;b\n${typed.map((v) => `${v};x`).join("\n")}`).slice(1).map((r) => r[0])).toEqual(typed);
	expect(csv('a;b\n1,234,567;x\n"1,234.50";x\n2024-03-01 10:20;x').slice(1).map((r) => r[0])).toEqual([1234567, 1234.5, "2024-03-01T10:20:00"]);
});

test.each(["ID;Nom", "ID;PRIX", "<a>;b", "TABLE;b", "ID"])("a CSV starting with %j is read as a CSV", (header) => {
	const more = header.includes(";") ? ";Éloïse" : "";
	expect(csv(`${header}\n0612${more}\n03/04/2024${more}`)).toEqual([header.split(";"), ["0612", "Éloïse"], ["03/04/2024", "Éloïse"]].map((r) => (more ? r : r.slice(0, 1))));
});

test.each(["sylk", "dif", "html", "xlml", "rtf"])("a %s file is still recognized", (bookType) => {
	const wb = tablesToWorkbook([{ name: "S", columns: makeColumns(["ID", "Nom"]), rows: [[1, "x"], [2, "y"]] }]);
	const text = XLSX.write(wb, { type: "string", bookType });
	expect(csv(text).map((r) => r.map(String))).toEqual([["ID", "Nom"], ["1", "x"], ["2", "y"]]);
});

test("a text too long for an Excel cell is cut in the file, and counted", () => {
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "xlsx-test-")), "f.xlsx");
	const cut = downloadFitted([{ name: "S", columns: makeColumns(["a"]), rows: [["x".repeat(33000)], ["y"]] }], file);
	const out = XLSX.read(fs.readFileSync(file)).Sheets.S;
	fs.rmSync(path.dirname(file), { recursive: true });
	expect(cut).toBe(1);
	expect([out.A2.v.length, out.A3.v]).toEqual([32767, "y"]);
});
