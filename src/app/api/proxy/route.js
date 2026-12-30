import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";
import { fetchPublic } from "@/lib/ssrf";
import { METHODS } from "@/utils/http";
import { createEventReader, findReply, isEventStream } from "@/utils/mcp/sse";

// Sends a request from the server for the API tester, for APIs that refuse calls from a browser (CORS).
// Signed in users only, public addresses only, no redirects followed, limited time and size.
export const runtime = "nodejs";

const TIMEOUT_MS = 30_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST = 10 * 1024 * 1024;
// set by fetch itself, or meaningless once the request leaves this server
const DROPPED_HEADERS = ["host", "connection", "content-length", "cookie", "transfer-encoding", "upgrade"];

const fail = (code, status = 400) => NextResponse.json({ error: code }, { status });

/**
 * replyTo: id of the JSON-RPC reply awaited in an event stream (MCP servers). Reading stops there, as some servers
 * never end the stream.
 */
async function readLimited(response, replyTo) {
	const reader = response.body?.getReader();
	if (!reader) return { text: "", size: 0, truncated: false };
	const events = replyTo !== undefined && isEventStream(response.headers.get("content-type")) ? createEventReader() : null;
	const decoder = new TextDecoder();
	const chunks = [];
	let size = 0;
	let truncated = false;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_BYTES) {
			truncated = true;
			await reader.cancel();
			break;
		}
		chunks.push(value);
		if (events?.push(decoder.decode(value, { stream: true })).some((data) => findReply(data, replyTo))) {
			await reader.cancel();
			break;
		}
	}
	return { text: Buffer.concat(chunks).toString("utf8"), size: Math.min(size, MAX_BYTES), truncated };
}

export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return fail("unauthorized", 401);
	if (!hit(`proxy:${user.id}`, LIMITS.proxy).ok) return fail("tooManyRequests", 429);

	let input;
	try {
		input = await readJson(request, MAX_REQUEST);
	} catch (e) {
		return e.code === "tooLarge" ? fail("requestTooLarge", 413) : fail("invalidRequest");
	}
	const { method, url, headers = {}, body, replyTo } = input ?? {};
	if (!METHODS.includes(method)) return fail("invalidRequest");

	let target;
	try {
		target = new URL(url);
	} catch {
		return fail("invalidUrl");
	}
	if (target.protocol !== "http:" && target.protocol !== "https:") return fail("invalidUrl");

	const outgoing = {};
	for (const [k, v] of Object.entries(headers)) {
		if (typeof v === "string" && !DROPPED_HEADERS.includes(k.toLowerCase())) outgoing[k] = v;
	}

	const started = performance.now();
	let response;
	let read;
	try {
		response = await fetchPublic(target, {
			method,
			headers: outgoing,
			body: method === "GET" || body === undefined ? undefined : body,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		read = await readLimited(response, replyTo);
	} catch (e) {
		if (e.code === "privateAddress" || e.code === "dnsFailed") return fail(e.code);
		return fail(e.name === "TimeoutError" ? "timeout" : "unreachable", 502);
	}
	const { text, size, truncated } = read;

	return NextResponse.json({
		status: response.status,
		statusText: response.statusText,
		headers: [...response.headers.entries()],
		body: text,
		size,
		truncated,
		ms: performance.now() - started,
	});
}
