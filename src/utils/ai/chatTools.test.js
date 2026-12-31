import { chatTools, resultForChat } from "./chatTools";

const source = (name, extra) => ({ kind: "tool", name, title: name, description: "", tool: { name, ...extra } });
const result = (data) => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data) }] });

test("every tool gets a name of its own that the services accept", () => {
	const { tools, sourceOf, left } = chatTools([source("a.b"), source("a/b"), source("1x"), source("choose_format"), { kind: "resource", name: "r" }]);
	expect(tools.map((t) => t.name)).toEqual(["a_b", "a_b_2", "_1x", "choose_format_2", "choose_format"]);
	expect(sourceOf.get("a_b_2").name).toBe("a/b");
	expect(tools[0].schema).toEqual({ type: "object", properties: {} });
	expect(left).toBe(0);
	const many = chatTools(Array.from({ length: 120 }, (_, i) => source(`t${i}`)));
	expect([many.tools.length, many.left]).toEqual([100, 21]);
});

test("a long result is shortened, and says so", () => {
	expect(JSON.parse(resultForChat(result([{ id: 1 }]), { morePages: true }))).toEqual({ more_pages: true, rows: 1, data: [{ id: 1 }] });
	const long = JSON.parse(resultForChat(result({ items: Array.from({ length: 500 }, (_, id) => ({ id, text: "x".repeat(100) })) })));
	expect(long.rows).toBe(500);
	expect(long.shown).toBe(long.data.length);
	expect(long.shown).toBeLessThan(150);
	expect(resultForChat(result("nothing found"))).toBe("nothing found");
});
