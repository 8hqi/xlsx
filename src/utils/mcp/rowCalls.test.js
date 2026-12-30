import {
	convertField, countRepeated, detectSeparator, idFields, jsonSheets, mappingErrors, outcomeOf, planRows, reportTable, rowFields, sendRows, statusOf, suggestMapping,
} from "./rowCalls";
import { sheetView } from "../converter";
import { makeColumns, tableToCsv } from "../table";

const TOOL = {
	name: "create_ticket",
	inputSchema: {
		type: "object",
		required: ["title"],
		$defs: { label: { type: "string", enum: ["bug", "idea"] }, labels: { type: "array", items: { $ref: "#/$defs/label" } } },
		properties: {
			title: { type: "string" },
			amount: { type: ["number", "null"] },
			count: { type: "integer" },
			urgent: { type: "boolean" },
			priority: { enum: ["Low", "High"] },
			labels: { anyOf: [{ $ref: "#/$defs/labels" }, { type: "null" }] },
			ids: { type: "array", items: { type: "integer" } },
			extra: { type: "object" },
			lines: { type: "array", items: { type: "object" } },
		},
	},
};
const fields = rowFields(TOOL);
const field = (name) => fields.find((f) => f.name === name);
const convert = (name, raw, options) => convertField(field(name), raw, options);

describe("values", () => {
	test("each type", () => {
		expect(convert("title", 12)).toEqual({ value: "12" });
		expect(convert("amount", "1 250,5")).toEqual({ value: 1250.5 });
		expect(convert("amount", "abc")).toEqual({ error: "number" });
		expect(convert("count", 1.5)).toEqual({ error: "integer" });
		expect(convert("count", "12345678901234567890")).toEqual({ error: "tooLong" });
		expect(convert("urgent", "Oui")).toEqual({ value: true });
		expect(convert("urgent", "maybe")).toEqual({ error: "boolean" });
		expect(convert("priority", " high ")).toEqual({ value: "High" });
		expect(convert("priority", "Medium")).toEqual({ error: "choice" });
	});

	test("a number that can be read in two ways isn't guessed", () => {
		expect(convert("amount", "1,234")).toEqual({ error: "ambiguous" });
		expect(convert("amount", "1,234.5")).toEqual({ value: 1234.5 });
	});

	test("lists and objects", () => {
		expect(field("labels").item.options).toEqual(["bug", "idea"]);
		expect(convert("labels", "Bug; idea ;", { separator: ";" })).toEqual({ value: ["bug", "idea"] });
		expect(convert("labels", "bug, other", { separator: "," })).toEqual({ error: "choice" });
		expect(convert("ids", 7)).toEqual({ value: [7] });
		expect(convert("ids", "[1,2]")).toEqual({ value: [1, 2] });
		expect(convert("ids", " , ")).toEqual({});
		expect(convert("extra", '{"a":1}')).toEqual({ value: { a: 1 } });
		expect(convert("extra", "a=1")).toEqual({ error: "object" });
		expect(convert("lines", "x")).toEqual({ error: "list" });
	});

	test("JSON files", () => {
		const [sheet] = jsonSheets('{"items":[{"id":1,"a":{"b":"x"}},{"id":2}],"total":2}');
		expect(sheetView(sheet)).toMatchObject({ name: "items", rows: [[1, '{"b":"x"}', "x"], [2, null, null]], columns: [{ name: "id" }, { name: "a" }, { name: "a.b" }] });
		expect(sheetView(jsonSheets('{"a":1}\n{"a":2}\n')[0]).rows).toEqual([[1], [2]]);
		expect(() => jsonSheets("nope")).toThrow("badJson");
		expect(() => jsonSheets("[1,2]")).toThrow("noList");
		expect(() => jsonSheets('[{"id":12345678901234567890}]')).toThrow("longNumbers");
	});
});

describe("plan", () => {
	const table = {
		columns: makeColumns(["Titre", "Montant", "Etiquettes"]),
		rows: [["A", 10, "bug;idea"], ["B", null, null], [null, 5, null], ["C", "x", null], [null, null, null], ["B", null, null]],
	};
	const mapping = { title: { from: "column", column: 0 }, amount: { from: "column", column: 1 }, priority: { from: "fixed", value: "Low" } };

	test("columns are proposed by their names", () => {
		const found = suggestMapping(rowFields({ inputSchema: { properties: { title: { type: "string" }, amount: { type: "number" }, zzz: {} } } }), table);
		expect(found).toMatchObject({ title: { from: "column", column: 0 }, amount: { from: "column", column: 1 }, zzz: { from: "none" } });
		expect(detectSeparator(table.rows, 2)).toBe(";");
	});

	test("empty cells are omitted, and a row with a problem has nothing to send", () => {
		const plan = planRows(fields, mapping, table.rows);
		expect(plan[0]).toEqual({ index: 0, args: { title: "A", amount: 10, priority: "Low" } });
		expect(plan[1].args).toEqual({ title: "B", priority: "Low" });
		expect(plan[2]).toEqual({ index: 2, problems: [{ name: "title", code: "required" }] });
		expect(plan[3]).toEqual({ index: 3, problems: [{ name: "amount", code: "number", value: "x" }] });
		expect(plan[4]).toEqual({ index: 4, problems: [{ code: "empty" }] });
		expect(countRepeated(plan)).toBe(1);
	});

	test("what the matching lacks", () => {
		expect(mappingErrors(fields, {})).toEqual({ title: "required" });
		expect(mappingErrors(fields, { title: { from: "fixed", value: " " }, count: { from: "fixed", value: "a" } })).toEqual({ title: "required", count: "integer" });
		expect(mappingErrors(fields, mapping)).toEqual({});
	});

	test("an argument called __proto__ stays an argument", () => {
		const odd = rowFields({ inputSchema: JSON.parse('{"properties":{"__proto__":{"type":"string"}}}') });
		const [row] = planRows(odd, JSON.parse('{"__proto__":{"from":"column","column":0}}'), [["x"]]);
		expect(JSON.stringify(row.args)).toBe('{"__proto__":"x"}');
	});
});

const error = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const plan = (n) => Array.from({ length: n }, (_, index) => ({ index, args: { n: index } }));
const ok = { content: [{ type: "text", text: '{"ticket":{"id":7,"title":"A"}}' }] };

/** Runs with a call that answers by row: a result, an error to throw, or a list of them. */
const run = async (n, answers = {}, options = {}) => {
	const sent = options.sent ?? new Map();
	const calls = [];
	const waits = [];
	const call = jest.fn(async ({ n: row }, signal) => {
		calls.push(row);
		let answer = answers[row] ?? ok;
		if (Array.isArray(answer)) answer = answer.length > 1 ? answer.shift() : answer[0];
		if (typeof answer === "function") answer = await answer(signal);
		if (answer instanceof Error) throw answer;
		return answer;
	});
	const done = await sendRows({ plan: plan(n), sent, call, sleep: async (ms) => { waits.push(ms); }, delayMs: 100, ...options });
	return { done, sent, calls, waits };
};

describe("sending", () => {
	test("one call per row, with a pause between them", async () => {
		const { done, sent, calls, waits } = await run(3);
		expect(done).toEqual({ stopped: "end" });
		expect(calls).toEqual([0, 1, 2]);
		expect(waits).toEqual([100, 100]);
		expect(sent.get(0)).toMatchObject({ status: "done", ids: { "ticket.id": 7 } });
	});

	test("a row is marked before its call, and never sent twice", async () => {
		const sent = new Map([[1, { status: "uncertain" }], [2, { status: "refused" }]]);
		const { calls } = await run(4, { 0: async () => { expect(sent.get(0)).toEqual({ status: "sending" }); return ok; } }, { sent });
		expect(calls).toEqual([0, 3]);
		// two runs at once share the same rows
		const both = new Map();
		const [a, b] = await Promise.all([run(5, {}, { sent: both }), run(5, {}, { sent: both })]);
		expect([...a.calls, ...b.calls].sort()).toEqual([0, 1, 2, 3, 4]);
	});

	test("a lost connection leaves the row uncertain and it isn't tried again", async () => {
		const { done, sent, calls } = await run(3, { 0: error("network") });
		expect(calls).toEqual([0, 1, 2]);
		expect(sent.get(0)).toMatchObject({ status: "uncertain", reason: "lost" });
		expect(done.stopped).toBe("end");
		expect((await run(5, { 1: error("network"), 2: error("status", { status: 502 }) })).calls).toEqual([0, 1, 2]);
	});

	test("what each error means", () => {
		const status = (...args) => outcomeOf(error(...args)).status;
		expect(outcomeOf(error("toolError", { message: "No such project" }))).toEqual({ status: "refused", reason: "said", message: "No such project" });
		expect(status("rpc", { rpc: -32602 })).toBe("refused");
		expect(status("rpc", { rpc: -32001 })).toBe("uncertain");
		expect(status("status", { status: 422 })).toBe("refused");
		expect(status("status", { status: 408 })).toBe("uncertain");
		for (const code of ["timeout", "unreachable", "aborted", "truncated", "notMcp", undefined]) expect(status(code)).toBe("uncertain");
		for (const code of ["auth", "unauthorized", "sessionHidden"]) expect(status(code)).toBe("unsent");
	});

	test("several failures in a row stop it, and going on skips the rows already sent", async () => {
		const refused = error("toolError", { message: "no" });
		const first = await run(9, { 1: refused, 2: refused, 3: refused, 4: refused, 5: refused });
		expect(first.done).toEqual({ stopped: "failures" });
		const next = await run(9, {}, { sent: first.sent });
		expect(next.calls).toEqual([6, 7, 8]);
	});

	test("a server that asks to slow down is waited for, then given the same row", async () => {
		const { calls, waits, done } = await run(2, { 0: [error("status", { status: 429, retryAfter: 7000 }), error("status", { status: 429 }), error("tooManyRequests"), ok] });
		expect(calls).toEqual([0, 0, 0, 0, 1]);
		expect(waits).toEqual([7000, 10_000, 21_000, 100]);
		expect(done.stopped).toBe("end");
		const long = await run(2, { 0: error("status", { status: 429, retryAfter: 3_600_000 }) });
		expect(long).toMatchObject({ calls: [0], waits: [], done: { stopped: "slowDown" } });
		expect(long.sent.size).toBe(0);
	});

	test("a refused sign in stops it, with the row still to send", async () => {
		const { done, sent, calls } = await run(3, { 1: error("auth", { status: 401 }) });
		expect(done).toMatchObject({ stopped: "error", error: { code: "auth" } });
		expect(calls).toEqual([0, 1]);
		expect([...sent.keys()]).toEqual([0]);
	});

	test("stopping lets the current row answer; without an answer it is uncertain", async () => {
		const controller = new AbortController();
		const { done, sent, calls } = await run(4, { 1: async () => { controller.abort(); return ok; } }, { signal: controller.signal });
		expect(done).toEqual({ stopped: "stopped" });
		expect(calls).toEqual([0, 1]);
		expect(sent.get(1).status).toBe("done");

		const again = new AbortController();
		const silent = (signal) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(error("aborted"))); again.abort(); });
		const cut = await run(3, { 0: silent }, { signal: again.signal, grace: 5 });
		expect(cut.calls).toEqual([0]);
		expect(cut.sent.get(0)).toMatchObject({ status: "uncertain" });
	});

	test("a server that never answers", async () => {
		const silent = (signal) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(error("aborted"))); });
		expect((await run(1, { 0: silent }, { timeout: 5 })).sent.get(0).status).toBe("uncertain");
	});
});

test("identifiers of an answer", () => {
	expect(idFields({ id: 4, name: "x", html_url: "u", data: { ticketId: 9 } })).toEqual({ id: 4, html_url: "u", "data.ticketId": 9 });
	expect(idFields([{ key: "A-1" }])).toEqual({ key: "A-1" });
	expect(idFields([{ id: 1 }, { id: 2 }])).toEqual({});
});

test("the report holds every row, and no formula in CSV", () => {
	const table = { columns: makeColumns(["Status", "T"]), rows: [["s", "a"], ["s", "b"], ["s", null]] };
	const rows = [{ index: 0, args: {} }, { index: 1, args: {} }, { index: 2, problems: [{ code: "empty" }] }];
	const sent = new Map([[0, { status: "done", text: "=1+1", ids: { id: 5 } }]]);
	const labels = { status: "Status", message: "Answer", words: { done: "Done", waiting: "Not sent", left: "Left out" }, result: (n) => `r ${n}`, explain: (_, o) => o?.text ?? "" };
	const report = reportTable({ table, plan: rows, sent, labels });
	expect(report.columns.map((c) => c.name)).toEqual(["Status", "T", "Status_2", "Answer", "r id"]);
	expect(report.rows).toEqual([["s", "a", "Done", "=1+1", 5], ["s", "b", "Not sent", "", null], ["s", null, "Left out", "", null]]);
	expect(tableToCsv(report)).toContain("'=1+1");
	expect(statusOf(rows[1], new Map([[1, { status: "sending" }]]))).toBe("waiting");
});
