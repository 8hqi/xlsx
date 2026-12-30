import { fetchPublic } from "@/lib/ssrf";
import { POST } from "./route";

jest.mock("@/lib/auth", () => ({ getCurrentUser: jest.fn(async () => ({ id: 1 })) }));
jest.mock("@/lib/rateLimit", () => ({ LIMITS: {}, hit: () => ({ ok: true }) }));
jest.mock("@/lib/ssrf", () => ({ fetchPublic: jest.fn() }));

const post = async (input) => {
	const reply = await POST(new Request("http://localhost/api/proxy", { method: "POST", body: JSON.stringify({ method: "POST", url: "https://mcp.example.com/mcp", headers: {}, body: "{}", ...input }) }));
	return { status: reply.status, body: await reply.json() };
};
const event = (message) => `data: ${JSON.stringify({ jsonrpc: "2.0", ...message })}\n\n`;
/** A stream the server never ends, as some MCP servers do. */
const openStream = (parts, type = "text/event-stream") => {
	const cancel = jest.fn();
	const body = new ReadableStream({ start: (c) => parts.forEach((p) => c.enqueue(new TextEncoder().encode(p))), cancel });
	fetchPublic.mockImplementation(async () => new Response(body, { headers: { "Content-Type": type } }));
	return cancel;
};

test("an event stream is read up to the awaited reply, then closed", async () => {
	const cancel = openStream([event({ method: "notifications/progress" }), event({ id: 7, result: { ok: true } })]);
	const { status, body } = await post({ replyTo: 7 });
	expect(status).toBe(200);
	expect(body.body).toContain('"ok":true');
	expect(body.truncated).toBe(false);
	expect(cancel).toHaveBeenCalled();
});

test("a body that fails while it is read is an answer, not a crash", async () => {
	for (const [name, code] of [["TimeoutError", "timeout"], ["TypeError", "unreachable"]]) {
		const body = new ReadableStream({ pull: (c) => c.error(Object.assign(new Error(), { name })) });
		fetchPublic.mockImplementation(async () => new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
		expect(await post({ replyTo: 7 })).toEqual({ status: 502, body: { error: code } });
	}
});

test("an address that must not be reached is named as such", async () => {
	for (const code of ["privateAddress", "dnsFailed"]) {
		fetchPublic.mockRejectedValue(Object.assign(new Error(), { code }));
		expect(await post({})).toEqual({ status: 400, body: { error: code } });
	}
});

test("a request that is too large is refused before it is read", async () => {
	fetchPublic.mockClear();
	expect(await post({ body: "x".repeat(10 * 1024 * 1024) })).toEqual({ status: 413, body: { error: "requestTooLarge" } });
	expect(fetchPublic).not.toHaveBeenCalled();
});
