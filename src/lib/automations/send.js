// Requests to the server of an automatic update. Same contract as sendMessage (src/utils/mcp/send.js), for createMcpClient,
// with the protections of /api/proxy: public addresses only, no redirection followed, limited time and size.
import { readBody } from "@/utils/http";
import { createEventReader, findReply, isEventStream } from "@/utils/mcp/sse";
import { fetchPublic } from "../ssrf";

const TIMEOUT_MS = 30_000;
const MAX_REPLY = 5 * 1024 * 1024;
const MAX_TOTAL = 50 * 1024 * 1024; // of a whole run: everything is in memory until the file is made

const failure = (code) => Object.assign(new Error(code), { code });

/**
 * @param {{ signal: AbortSignal }} options signal: ends the whole run
 * @returns {{ send: Function, request: Function }} send: for createMcpClient; request: for oauth.js
 */
export function createSender({ signal: whole, maxReply = MAX_REPLY, maxTotal = MAX_TOTAL, timeoutMs = TIMEOUT_MS }) {
	let total = 0;

	/** The body as text. With `id`, an event stream is left once it gave that reply: some servers never end it. */
	async function read(response, id) {
		const reader = response.body?.getReader();
		if (!reader) return { text: "", reply: null, truncated: false };
		const events = id !== undefined && isEventStream(response.headers.get("content-type")) ? createEventReader() : null;
		const decoder = new TextDecoder();
		const chunks = [];
		let size = 0;
		let reply = null;
		const look = (found) => { for (const data of found) reply ??= findReply(data, id); };
		for (;;) {
			const { done, value } = await reader.read();
			if (done) {
				if (events) look(events.end());
				break;
			}
			size += value.byteLength;
			total += value.byteLength;
			if (size > maxReply || total > maxTotal) {
				reader.cancel().catch(() => {});
				if (total > maxTotal) throw failure("tooMuchData");
				return { text: "", reply: null, truncated: true };
			}
			if (!events) {
				chunks.push(value);
				continue;
			}
			look(events.push(decoder.decode(value, { stream: true })));
			if (reply) {
				reader.cancel().catch(() => {});
				break;
			}
		}
		const text = Buffer.concat(chunks).toString("utf8");
		return { text, reply: events ? reply : id === undefined ? null : findReply(text, id), truncated: false };
	}

	async function exchange({ method, url, headers, body, id, signal }) {
		const { protocol } = new URL(url);
		if (protocol !== "https:" && protocol !== "http:") throw failure("invalidUrl");
		const ends = [whole, signal].filter(Boolean);
		try {
			const response = await fetchPublic(url, { method, headers, body, signal: AbortSignal.any([...ends, AbortSignal.timeout(timeoutMs)]) });
			return { status: response.status, headers: [...response.headers.entries()], ...await read(response, id) };
		} catch (e) {
			if (typeof e.code === "string" && ["privateAddress", "dnsFailed", "tooMuchData"].includes(e.code)) throw e;
			if (ends.some((s) => s.aborted)) throw failure("aborted");
			throw failure(e.name === "TimeoutError" ? "timeout" : "unreachable");
		}
	}

	return {
		send: ({ url, headers, message, method = "POST", signal }) =>
			exchange({ method, url, headers, body: message === undefined ? undefined : JSON.stringify(message), id: message?.id, signal }),
		async request({ method, url, headers, body, signal }) {
			const { text, ...response } = await exchange({ method, url, headers, body, signal });
			return { ...response, body: readBody(text) };
		},
	};
}
