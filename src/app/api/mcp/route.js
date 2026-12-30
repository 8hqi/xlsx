import { clientIp } from "@/lib/auth";
import { LIMITS, hit } from "@/lib/rateLimit";
import { MAX_BODY } from "@/lib/mcpServer/limits";
import { originAllowed } from "@/lib/mcpServer/origin";
import { answer, errorBody } from "@/lib/mcpServer/protocol";
import { failed, runTool } from "@/lib/mcpServer/tools";

// The tools of the site for assistants: an MCP server, public like the pages (see /mcp-server).
// Cookies are never read, so a page on another site gets nothing more than anyone.
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Expose-Headers": "Retry-After",
};
const HEADERS = { ...CORS, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

const reply = (status, body, headers = {}) =>
	(body === null ? new Response(null, { status, headers: { ...HEADERS, ...headers } }) : Response.json(body, { status, headers: { ...HEADERS, ...headers } }));
// no JSON-RPC code exists for these: the one of HTTP is used, outside of the reserved numbers
const refused = (status, message, headers) => reply(status, errorBody({ code: status, message }), headers);

/** The body as text, or null as soon as it is over the limit, whatever Content-Length says. */
async function readBody(request) {
	if (Number(request.headers.get("content-length")) > MAX_BODY) return null;
	const chunks = [];
	let size = 0;
	const reader = request.body?.getReader();
	for (;;) {
		const { done, value } = (await reader?.read()) ?? { done: true };
		if (done) return Buffer.concat(chunks).toString("utf8");
		size += value.length;
		if (size > MAX_BODY) {
			reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
}

const SLOW = 100; // ms of work that count as one more request

export async function POST(request) {
	if (!originAllowed(request.headers)) return refused(403, "This page may not use this server");
	const key = `mcp:${clientIp(request)}`;
	const limit = hit(key, LIMITS.mcp);
	if (!limit.ok) return refused(429, `Too many requests: wait ${limit.retryAfter} seconds`, { "Retry-After": String(limit.retryAfter) });
	const work = hit("mcpWork", LIMITS.mcpWork, Date.now(), 0);
	if (!work.ok) return refused(503, `The server is busy: wait ${work.retryAfter} seconds`, { "Retry-After": String(work.retryAfter) });
	if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return refused(415, "The Content-Type must be application/json");
	const accept = request.headers.get("accept");
	if (accept && !/(application\/(json|\*)|\*\/\*)/i.test(accept)) return refused(406, "The Accept header must list application/json and text/event-stream");

	let text;
	try {
		text = await readBody(request);
	} catch {
		return refused(400, "The body could not be read");
	}
	if (text === null) return refused(413, `The request is too large: ${MAX_BODY / 1024 / 1024} MB at most, files included`);

	let calls = 0;
	const run = (tool, args) => {
		// the messages of a batch count one by one
		const again = calls++ ? hit(key, LIMITS.mcp) : { ok: true };
		if (!again.ok) return failed(`Too many requests: wait ${again.retryAfter} seconds.`);
		const start = performance.now();
		const result = runTool(tool, args);
		for (let ms = performance.now() - start; ms >= SLOW; ms -= SLOW) hit(key, LIMITS.mcp);
		return result;
	};
	const began = performance.now();
	const { status, body } = await answer(text, request.headers, run);
	hit("mcpWork", LIMITS.mcpWork, Date.now(), performance.now() - began);
	return reply(status, body);
}

// before a browser sends its request
export const OPTIONS = () => new Response(null, {
	status: 204,
	headers: {
		...CORS,
		"Access-Control-Allow-Methods": "POST, OPTIONS",
		// "*" does not cover Authorization, which some clients always send; it is not read
		"Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID, *",
		"Access-Control-Max-Age": "86400",
	},
});

// no stream of events and no session: the protocol asks for this answer
const notAllowed = () => refused(405, "Send JSON-RPC messages with POST", { Allow: "POST, OPTIONS" });
export const GET = notAllowed;
export const DELETE = notAllowed;
