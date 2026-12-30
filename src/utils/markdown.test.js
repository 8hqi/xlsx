import { parseInline, parseMarkdown, safeUrl } from "./markdown";

const types = (text) => parseMarkdown(text).map((b) => b.type);

test("blocks", () => {
	expect(parseMarkdown("# A\n#### B ##\n###### C")).toEqual([
		{ type: "heading", level: 2, children: ["A"] }, { type: "heading", level: 4, children: ["B"] }, { type: "heading", level: 4, children: ["C"] }]);
	expect(types("one\ntwo\n\nthree\n- a\n- b\n> q\n---\n```js\n# not a title\n```\n1. x")).toEqual(["paragraph", "paragraph", "list", "quote", "rule", "pre", "list"]);
	expect(parseMarkdown("```js\na\n\n  b\n```")).toEqual([{ type: "pre", lang: "js", text: "a\n\n  b" }]);
	expect(parseMarkdown("```\nnever closed")).toEqual([{ type: "pre", lang: "", text: "never closed" }]);
	expect(parseMarkdown("")).toEqual([]);
});

test("lists: numbers, blank lines, lists inside", () => {
	const [list, after] = parseMarkdown("3. a\n   - x\n   - y\n\n4. b\n\nafter");
	expect(list).toMatchObject({ ordered: true, start: 3 });
	expect(list.items.map((i) => i.map((b) => b.type))).toEqual([["paragraph", "list"], ["paragraph"]]);
	expect(list.items[0][1].items).toHaveLength(2);
	expect(after.type).toBe("paragraph");
	expect(types("- a\n1. b")).toEqual(["list", "list"]);
});

test("tables", () => {
	const [table] = parseMarkdown("| A | B |\n|---|:-:|\n| 1 | **2** | 3 |\n| x \\| y |");
	expect(table.head).toEqual([["A"], ["B"]]);
	expect(table.rows).toEqual([[["1"], [{ type: "strong", children: ["2"] }]], [["x ", "|", " y"], []]]);
	expect(types("a | b\nno table")).toEqual(["paragraph"]);
});

test("inline", () => {
	expect(parseInline("a **b *c*** `d*e*` ~~f~~ g_h_i \\*j\\*")).toEqual(["a ", { type: "strong", children: ["b ", { type: "em", children: ["c"] }] }, " ", { type: "code", text: "d*e*" }, " ", { type: "del", children: ["f"] }, " g_h_i ", "*", "j", "*"]);
	expect(parseInline("see https://a.com/x. [ok](/blog)")).toEqual(["see ", { type: "link", href: "https://a.com/x", children: ["https://a.com/x"] }, ". ", { type: "link", href: "/blog", children: ["ok"] }]);
	expect(parseMarkdown("![a](https://a.com/i.png)")).toEqual([{ type: "figure", src: "https://a.com/i.png", alt: "a" }]);
	expect(parseInline("2 * 3 * 4")).toEqual(["2 * 3 * 4"]);
});

test("dangerous addresses and HTML stay text", () => {
	for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert`1`", "data:text/html,x", "//evil.com", "/\\evil.com", "vbscript:x", "java\nscript:x"]) expect(safeUrl(url)).toBeNull();
	expect(["https://a.com", "/x", "#x", "mailto:a@b.c"].map((u) => safeUrl(u))).not.toContain(null);
	expect(safeUrl("mailto:a@b.c", { image: true })).toBeNull();
	expect(parseInline("[x](javascript:alert`1`)").some((n) => n.type === "link")).toBe(false);
	expect(parseMarkdown("<script>alert(1)</script>")).toEqual([{ type: "paragraph", children: ["<script>alert(1)</script>"] }]);
});

test("long and hostile texts are read quickly", () => {
	const start = Date.now();
	for (const piece of ["**a", "*a ", "[a](", "`a", "> ", "- ", "_a", "![", "| a ", "~~a", "  "]) parseMarkdown(piece.repeat(Math.floor(30_000 / piece.length)));
	parseMarkdown("- a\n\n".repeat(10_000));
	parseMarkdown("> ".repeat(500) + "x");
	expect(Date.now() - start).toBeLessThan(8000);
});
