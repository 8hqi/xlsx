import { fetchPublic } from "../ssrf";
import { createSender } from "./send";

jest.mock("../ssrf", () => ({ fetchPublic: jest.fn() }));

const url = "https://mcp.example.com/mcp";
const sender = (options) => createSender({ signal: new AbortController().signal, ...options });
const reply = (body, type = "application/json") => fetchPublic.mockImplementation(async () => new Response(body, { headers: { "Content-Type": type } }));
const ask = (s) => s.send({ url, headers: {}, message: { jsonrpc: "2.0", id: 7, method: "x" } });

test("reads a JSON reply, and leaves a stream once the reply is there", async () => {
	reply('{"jsonrpc":"2.0","id":7,"result":{}}');
	expect(await ask(sender())).toMatchObject({ status: 200, truncated: false, reply: { id: 7 } });
	const cancel = jest.fn();
	const parts = ['data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\n', 'data: {"jsonrpc":"2.0","id":7,"re', 'sult":{"é":1}}\n\n'];
	reply(new ReadableStream({ start: (c) => parts.forEach((p) => c.enqueue(new TextEncoder().encode(p))), cancel }), "text/event-stream");
	expect((await ask(sender())).reply.result).toEqual({ é: 1 });
	expect(cancel).toHaveBeenCalled();
});

test("a reply too big is not read, nor too much in one run", async () => {
	reply(`{"jsonrpc":"2.0","id":7,"result":"${"x".repeat(100)}"}`);
	expect(await ask(sender({ maxReply: 50 }))).toMatchObject({ truncated: true, reply: null });
	const run = sender({ maxTotal: 250 });
	await ask(run);
	await expect(ask(run)).rejects.toMatchObject({ code: "tooMuchData" });
});

test("time limits: of one request, and of the whole run", async () => {
	fetchPublic.mockImplementation((_url, { signal }) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); }));
	await expect(ask(sender({ timeoutMs: 20 }))).rejects.toMatchObject({ code: "timeout" });
	await expect(ask(sender({ signal: AbortSignal.timeout(20) }))).rejects.toMatchObject({ code: "aborted" });
});

test("an address that is not public, or not of the web, is named as such", async () => {
	fetchPublic.mockRejectedValue(Object.assign(new Error(), { code: "privateAddress" }));
	await expect(ask(sender())).rejects.toMatchObject({ code: "privateAddress" });
	fetchPublic.mockRejectedValue(new TypeError("fetch failed"));
	await expect(ask(sender())).rejects.toMatchObject({ code: "unreachable" });
	await expect(sender().send({ url: "file:///etc/passwd", headers: {}, message: {} })).rejects.toMatchObject({ code: "invalidUrl" });
});
