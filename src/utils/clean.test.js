import {
	STEP_TYPES, applySteps, columnsBefore, isIsoDate, isValidSteps, maskValue, newStep, parseDate, parsePhone, titleCase, trimText, valueKey,
} from "./clean";
import { makeColumns } from "./table";

const table = (names, rows) => ({ columns: makeColumns(names), rows });
const step = (type, columns, options) => ({ ...newStep(type, columns), ...options });

const freeze = (t) => {
	t.rows.forEach(Object.freeze);
	Object.freeze(t.rows);
	t.columns.forEach(Object.freeze);
	Object.freeze(t.columns);
	return Object.freeze(t);
};

/** Runs one step on one column of values. */
const run = (values, type, options) => {
	const out = applySteps(freeze(table(["a"], values.map((v) => [v]))), [step(type, ["a"], options)]);
	return { values: out.rows.map((r) => r[0]), ...out.report[0], out };
};

describe("trim", () => {
	test("spaces, non breaking spaces and invisible characters", () => {
		expect(trimText("  Amina \u00A0  Benali\u200B ")).toBe("Amina Benali");
		expect(trimText("\uFEFFa\u202Fb\tc")).toBe("a b c");
		expect(trimText("12 Rue Allal \r\n  Casablanca")).toBe("12 Rue Allal\nCasablanca");
	});
	test("keeps the joiners that are part of a word or an emoji", () => {
		expect(trimText("می\u200Cخواهم")).toBe("می\u200Cخواهم");
		expect(trimText("👩\u200D💻")).toBe("👩\u200D💻");
		expect(trimText("a\u200Db")).toBe("ab");
	});
	test("a cell of spaces becomes blank, other types are left alone", () => {
		expect(run(["  ", 5, true, null, "x"], "trim")).toMatchObject({ values: [null, 5, true, null, "x"], changed: 1 });
	});
});

describe("case", () => {
	test("names", () => {
		expect(titleCase("JEAN-PIERRE o'brien")).toBe("Jean-Pierre O'Brien");
		expect(titleCase("élodie D’ANGELO")).toBe("Élodie D’Angelo");
		expect(titleCase("e\u0301LODIE")).toBe("E\u0301lodie");
		expect(titleCase("don't amina's 1ER étage")).toBe("Don't Amina's 1er Étage");
		expect(titleCase("İSTANBUL")).toBe("İstanbul");
		expect(titleCase("أمينة بنعلي")).toBe("أمينة بنعلي");
	});
	test("upper and lower", () => {
		expect(run(["été", 3], "case", { to: "upper" }).values).toEqual(["ÉTÉ", 3]);
		expect(run(["ÉTÉ", null], "case", { to: "lower" }).values).toEqual(["été", null]);
	});
});

describe("replace", () => {
	const replace = (values, options) => run(values, "replace", options);
	test("the text is literal, never a pattern", () => {
		expect(replace(["a.b", "axb"], { find: "a.b", replace: "$&" }).values).toEqual(["$&", "axb"]);
		expect(replace(["1+1 (x) [y]"], { find: "(X) [", replace: "" }).values).toEqual(["1+1 y]"]);
	});
	test("case and whole cell", () => {
		expect(replace(["Paris", "PARIS nord"], { find: "paris", replace: "Lyon" }).values).toEqual(["Lyon", "Lyon nord"]);
		expect(replace(["Paris", "paris"], { find: "paris", replace: "Lyon", matchCase: true }).values).toEqual(["Paris", "Lyon"]);
		expect(replace(["Paris", "Paris nord"], { find: "paris", replace: "Lyon", wholeCell: true }).values).toEqual(["Lyon", "Paris nord"]);
	});
	test("numbers stay numbers unless something would be lost", () => {
		expect(replace([12, 1007, 1], { find: "1", replace: "" }).values).toEqual([2, "007", null]);
		expect(replace([0, "0"], { find: "0", replace: "N/A" }).values).toEqual(["N/A", "N/A"]);
	});
	test("nothing to find: nothing changes; too long: counted", () => {
		const rows = [["a"]];
		expect(applySteps(table(["a"], rows), [step("replace", [], { replace: "x" })]).rows).toBe(rows);
		const long = "a".repeat(1000);
		expect(replace([long, "a"], { find: "a", replace: "b".repeat(100) })).toMatchObject({ changed: 1, failed: 1, values: [long, "b".repeat(100)] });
	});
});

test("fillDown takes the value above, column by column", () => {
	const t = freeze(table(["order", "client", "sku"], [[null, null, "z"], [1, "Ali", "a"], [null, " ", "b"], [2, null, null]]));
	const out = applySteps(t, [step("fillDown", ["order", "client"])]);
	expect(out.rows).toEqual([[null, null, "z"], [1, "Ali", "a"], [1, "Ali", "b"], [2, "Ali", null]]);
	expect(out.report[0].changed).toBe(3);
});

describe("date", () => {
	test.each([
		["31/12/2024", "dmy", "2024-12-31"],
		["31/02/2024", "dmy", null],
		["29/02/2023", "dmy", null],
		["29.2.2024", "dmy", "2024-02-29"],
		["03/04/2024", "dmy", "2024-04-03"],
		["03/04/2024", "mdy", "2024-03-04"],
		["31/12/2024", "mdy", null],
		["2024/3/1", "dmy", "2024-03-01"],
		["24-03-01", "ymd", "2024-03-01"],
		["01/03/2024", "ymd", null],
		["1/3/85", "dmy", "1985-03-01"],
		["1/3/29", "dmy", "2029-03-01"],
		["1/3/024", "dmy", null],
		["1/3-2024", "dmy", null],
		["31/12/2024 9:05", "dmy", "2024-12-31T09:05:00"],
		["12/31/2024, 12:05:09 AM", "mdy", "2024-12-31T00:05:09"],
		["31/12/2024 25:00", "dmy", null],
		["2024-03-01 10:20", "dmy", "2024-03-01T10:20:00"],
		["2024-03-01T10:20:30", "dmy", "2024-03-01T10:20:30"],
		["2024-02-31", "dmy", null],
		["٣١/١٢/٢٠٢٤", "dmy", "2024-12-31"],
		[45352, "dmy", "2024-03-01"],
		[45352.5, "dmy", "2024-03-01T12:00:00"],
		[2024, "dmy", null],
		["soon", "dmy", null],
		[true, "dmy", null],
	])("%s (%s) -> %s", (text, order, expected) => expect(parseDate(text, order)).toBe(expected));

	test("what is not understood stays and is counted", () => {
		expect(run(["31/02/2024", "1/2/2024", null, "2024-01-01"], "date"))
			.toMatchObject({ values: ["31/02/2024", "2024-02-01", null, "2024-01-01"], changed: 1, failed: 1 });
	});
	test("isIsoDate", () => {
		expect([isIsoDate("2024-02-29"), isIsoDate("2023-02-29"), isIsoDate("2024-01-01T24:00:00"), isIsoDate(20240101)]).toEqual([true, false, false, false]);
	});
});

describe("phone", () => {
	test.each([
		["0612345678", "212", "+212612345678"],
		["06 12-34.56 78", "33", "+33612345678"],
		["00212 6 12 34 56 78", "33", "+212612345678"],
		["+33 (0)6 12 34 56 78", "212", "+33612345678"],
		["(+33) 612345678", "212", "+33612345678"],
		["212612345678", "212", "+212612345678"],
		[612345678, "212", "+212612345678"],
		["٠٦١٢٣٤٥٦٧٨", "212", "+212612345678"],
		["\u202A+212 612345678\u202C", "212", "+212612345678"],
		["06 1234 5678", "39", "+390612345678"],
		["+39 06 1234 5678", "212", "+390612345678"],
		["0707070707", "225", "+2250707070707"],
		["(212) 555-0123", "1", "+12125550123"],
		["0412345678", "212", null],
		["061234567", "212", null],
		["0612345678", "34", null],
		["0522123456 / 0522654321", "212", null],
		["0612345678 ext 3", "212", null],
		["49301234567", "49", null], // with or without the country code: both are possible
		["+0612345678", "212", null],
		["06+12345678", "212", null],
		[-612345678, "212", null],
		[6.5, "212", null],
		["-", "212", null],
	])("%s (%s) -> %s", (text, country, expected) => expect(parsePhone(text, country)).toBe(expected));

	test("counts", () => {
		expect(run(["+212612345678", "0612345678", "none", null], "phone"))
			.toMatchObject({ values: ["+212612345678", "+212612345678", "none", null], changed: 1, failed: 1 });
	});
});

describe("split", () => {
	test("the last column takes the rest, missing parts are blank, the original is kept", () => {
		const t = freeze(table(["name", "age"], [["Ali  Ben Salah", 1], ["Madonna", 2], [null, 3], [" Sara Idrissi ", 4]]));
		const out = applySteps(t, [step("split", ["name"], { into: ["first", "last"] })]);
		expect(out.columns).toEqual(makeColumns(["name", "age", "first", "last"]));
		expect(out.rows).toEqual([
			["Ali  Ben Salah", 1, "Ali", "Ben Salah"], ["Madonna", 2, "Madonna", null], [null, 3, null, null], [" Sara Idrissi ", 4, "Sara", "Idrissi"],
		]);
		expect(out.report[0]).toMatchObject({ changed: 2, failed: 1 });
	});
	test("names already used or left empty, short rows, letters of a sheet not starting in A", () => {
		const t = { columns: [{ name: "a", letter: "Y" }, { name: "b", letter: "Z" }], rows: [["1;;2"]] };
		const out = applySteps(t, [step("split", ["a"], { separator: ";", into: ["b", "", "b"] })]);
		expect(out.columns.map((c) => `${c.letter} ${c.name}`)).toEqual(["Y a", "Z b", "AA b_2", "AB a 2", "AC b_3"]);
		expect(out.rows).toEqual([["1;;2", null, "1", null, "2"]]);
	});
});

describe("dedupe", () => {
	const dedupe = (rows, columns, options) => applySteps(freeze(table(["a", "b"], rows)), [step("dedupe", columns, options)]);
	test("keeps the first and tells where the rows come from", () => {
		const out = dedupe([[1, "x"], [1, "x"], [2, "x"], [1, "x"], [1, "y"]], []);
		expect(out.rows).toEqual([[1, "x"], [2, "x"], [1, "y"]]);
		expect(out.origins).toEqual([0, 2, 4]);
		expect(out.report[0].removed).toBe(2);
	});
	test("1 is not \"1\", 7 is not \"007\", values do not run into each other", () => {
		expect(dedupe([[1, 0], ["1", 0], [7, 0], ["007", 0], ["7", 0]], ["a"]).rows).toHaveLength(5);
		expect(dedupe([["ab", "c"], ["a", "bc"]], []).rows).toHaveLength(2);
	});
	test("blanks: equal to each other, but rows with nothing to compare are all kept", () => {
		expect(dedupe([["x", null], ["x", ""], ["x", "y"]], []).rows).toHaveLength(2);
		expect(dedupe([[null, 1], [null, 2], [" ", 3]], ["a"]).rows).toHaveLength(3);
	});
	test("case and spaces only when asked, accents always count", () => {
		const rows = [["Été", 1], [" été ", 2], ["e\u0301te\u0301", 3], ["ete", 4]];
		expect(dedupe(rows, ["a"]).rows).toHaveLength(4);
		expect(dedupe(rows, ["a"], { loose: true }).origins).toEqual([0, 3]);
	});
	test("a column that is not there: nothing is removed", () => {
		const out = dedupe([[1, 1], [1, 2]], ["a", "gone"]);
		expect(out.rows).toHaveLength(2);
		expect(out.report[0]).toMatchObject({ removed: 0, missing: ["gone"] });
	});
	test("valueKey", () => expect(valueKey(true)).not.toBe(valueKey("true")));
});

describe("mask", () => {
	test.each([
		["Amina El-Idrissi", "name", "A. E. I."],
		["Sean O'Brien", "name", "S. O."],
		["أمينة بنعلي", "name", "أ. ب."],
		["12345", "name", "***"],
		["amina@atlas.ma", "email", "a***@atlas.ma"],
		["amina at atlas", "email", "***"],
		["+212 612 345 678", "phone", "***78"],
		[612345678, "phone", "***78"],
		[1234, "phone", "***"],
		[1500.5, "full", "***"],
		[true, "full", "***"],
	])("%s (%s) -> %s", (v, style, expected) => expect(maskValue(v, style).value).toBe(expected));
	test("nothing stays visible, unexpected formats are hidden and counted", () => {
		expect(run([612345678, "no phone", null], "mask", { style: "phone" })).toMatchObject({ values: ["***78", "***", null], changed: 2, failed: 1 });
	});
});

describe("applySteps", () => {
	test("same references when nothing changes, and for the rows that do not change", () => {
		const t = freeze(table(["a", "b"], [["x", 1], [" y", 2]]));
		const same = applySteps(t, [step("case", ["a"], { to: "lower" }), step("fillDown", ["b"]), step("dedupe", [])]);
		expect(same.rows).toBe(t.rows);
		expect(same.columns).toBe(t.columns);
		const out = applySteps(t, [step("trim", [])]);
		expect(out.rows[0]).toBe(t.rows[0]);
		expect(out.rows[1]).toEqual(["y", 2]);
		expect(applySteps(t).origins).toEqual([0, 1]);
	});
	test("chained: a later step uses a column made by split, origins go through two dedupes", () => {
		const t = freeze(table(["name", "tel"], [["ali ben", 1], ["ALI ben", 2], ["sara id", 3], ["ali x", 3]]));
		const out = applySteps(t, [
			step("split", ["name"], { into: ["first", "last"] }),
			step("case", ["first"], { to: "title" }),
			step("dedupe", ["first", "last"]),
			step("dedupe", ["tel"]),
			step("mask", ["name"], { style: "name" }),
		]);
		expect(out.rows).toEqual([["A. B.", 1, "Ali", "ben"], ["S. I.", 3, "Sara", "id"]]);
		expect(out.origins).toEqual([0, 2]);
		expect(out.report).toHaveLength(5);
	});
	test("columns not in the file never turn into every column", () => {
		const t = freeze(table(["a"], [[" x"]]));
		const out = applySteps(t, [step("trim", ["gone"]), step("split", ["gone"], { into: ["p", "q"] }), step("mask", [])]);
		expect(out.rows).toBe(t.rows);
		expect(out.columns).toBe(t.columns);
		expect(out.report.map((r) => r.missing)).toEqual([["gone"], ["gone"], []]);
	});
	test("steps that are off", () => {
		const t = table(["a"], [[" x"]]);
		expect(applySteps(t, [step("trim", [], { on: false })])).toMatchObject({ rows: [[" x"]], report: [] });
	});
	test("names of Object.prototype", () => {
		const t = freeze(table(["__proto__", "constructor", "toString"], [[" a", " b", "c d"]]));
		const out = applySteps(t, [step("trim", ["__proto__"]), step("split", ["toString"], { into: ["hasOwnProperty", "__proto__"] })]);
		expect(out.rows).toEqual([["a", " b", "c d", "c", "d"]]);
		expect(out.columns.map((c) => c.name)).toEqual(["__proto__", "constructor", "toString", "hasOwnProperty", "__proto___2"]);
		expect(applySteps(t, [step("trim", ["valueOf"])]).report[0].missing).toEqual(["valueOf"]);
	});
	test("columnsBefore", () => {
		const base = makeColumns(["n"]);
		const steps = [step("split", ["n"], { into: ["a", "b"] }), step("split", ["a"], { into: ["c", "d"] }), step("trim", [])];
		const names = (id) => columnsBefore(base, steps, id).map((c) => c.name);
		expect(names(steps[0].id)).toEqual(["n"]);
		expect(names(steps[1].id)).toEqual(["n", "a", "b"]);
		expect(names()).toEqual(["n", "a", "b", "c", "d"]);
		expect(columnsBefore(base, steps)).toEqual(applySteps({ columns: base, rows: [] }, steps).columns);
	});
	test("100,000 rows", () => {
		const rows = Array.from({ length: 100000 }, (_, i) => [
			` Client  ${i % 90000}`, i % 3 ? null : `C${i}`, "31/12/2024", "06 12 34 56 78", `a${i}@x.ma`, i,
		]);
		const start = Date.now();
		const out = applySteps(table(["n", "c", "d", "t", "e", "i"], rows), [
			step("trim", []), step("case", ["n"], { to: "upper" }), step("replace", [], { find: "CLIENT", replace: "K" }), step("fillDown", ["c"]),
			step("date", ["d"]), step("phone", ["t"]), step("split", ["n"], { into: ["k", "v"] }), step("dedupe", ["n"]), step("mask", ["e"], { style: "email" }),
		]);
		expect(out.rows).toHaveLength(90000);
		expect(out.rows[1]).toEqual(["K 1", "C0", "2024-12-31", "+212612345678", "a***@x.ma", 1, "K", "1"]);
		expect(rows[1][0]).toBe(" Client  1");
		expect(Date.now() - start).toBeLessThan(8000);
	});
});

describe("isValidSteps", () => {
	const valid = STEP_TYPES.map((type) => newStep(type, ["a"]));
	test("what newStep makes, also after a trip through JSON", () => {
		expect(isValidSteps(valid)).toBe(true);
		expect(isValidSteps(JSON.parse(JSON.stringify(valid)))).toBe(true);
		expect(isValidSteps([])).toBe(true);
	});
	const trim = newStep("trim", []);
	test.each([
		["not a list", {}],
		["null step", [null]],
		["unknown type", [{ ...trim, type: "constructor" }]],
		["type in a list", [{ ...trim, type: ["trim"] }]],
		["extra field", [{ ...trim, extra: 1 }]],
		["__proto__ field", [JSON.parse(JSON.stringify(trim).replace("{", '{"__proto__":{"x":1},'))]],
		["missing field", [{ id: "a", type: "trim", columns: [] }]],
		["columns as text", [{ ...trim, columns: "a" }]],
		["column not a text", [{ ...trim, columns: [1] }]],
		["long column", [{ ...trim, columns: ["x".repeat(1001)] }]],
		["same id twice", [trim, trim]],
		["too many", Array.from({ length: 51 }, () => newStep("trim", []))],
		["long text", [step("replace", [], { find: "x".repeat(501) })]],
		["bad order", [step("date", ["a"], { order: "toString" })]],
		["bad country", [step("phone", ["a"], { country: "+212" })]],
		["two columns to split", [step("split", [], { columns: ["a", "b"] })]],
		["one part", [step("split", ["a"], { into: ["x"] })]],
		["too many new columns", Array.from({ length: 11 }, () => step("split", ["a"], { into: Array(20).fill("") }))],
		["on as a number", [{ ...trim, on: 1 }]],
	])("refuses: %s", (_, value) => expect(isValidSteps(value)).toBe(false));
});
