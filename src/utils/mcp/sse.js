// Replies of an MCP server: one JSON object, or a stream of events (text/event-stream) holding several.
// Used by the page and by /api/proxy, which stops reading a stream once the awaited reply is there.

import { parseExact } from "./exactJson";

/** Reads the text of an event stream as it comes: push(text) returns the data of the events that are complete. */
export function createEventReader() {
	let rest = "";
	let data = [];
	const take = (out) => {
		if (data.length) out.push(data.join("\n"));
		data = [];
	};
	const readLine = (line, out) => {
		if (line === "") take(out);
		else if (line.startsWith("data:")) data.push(line.slice(line[5] === " " ? 6 : 5));
		// "event", "id", "retry" and comments (":") say nothing about the reply
	};
	return {
		push(text) {
			const out = [];
			rest += text;
			for (;;) {
				const at = rest.search(/[\r\n]/);
				// a "\r" at the very end may be the first half of "\r\n"
				if (at === -1 || (rest[at] === "\r" && at === rest.length - 1)) return out;
				const line = rest.slice(0, at);
				rest = rest.slice(at + (rest[at] === "\r" && rest[at + 1] === "\n" ? 2 : 1));
				readLine(line, out);
			}
		},
		/** The last event, for servers that close without the blank line that ends it. */
		end() {
			const out = [];
			const line = rest.replace(/\r$/, "");
			rest = "";
			if (line) readLine(line, out);
			take(out);
			return out;
		},
	};
}

const isReply = (message, id) =>
	message !== null && typeof message === "object" && message.id === id && ("result" in message || "error" in message);

/** The JSON-RPC reply to the request `id` in a JSON text, or null. Old servers may send a list of messages. */
export function findReply(text, id) {
	let value;
	try {
		value = parseExact(text);
	} catch {
		return null;
	}
	if (Array.isArray(value)) return value.find((m) => isReply(m, id)) ?? null;
	if (isReply(value, id)) return value;
	// an error found before the id could be read
	return value?.jsonrpc === "2.0" && value.error && (value.id === null || value.id === undefined) ? value : null;
}

export const isEventStream = (contentType) => /^\s*text\/event-stream\b/i.test(contentType ?? "");

/** The reply to `id` in a whole body, or null. */
export function replyFromBody(text, contentType, id) {
	if (!isEventStream(contentType)) return findReply(text, id);
	const reader = createEventReader();
	for (const data of [...reader.push(text), ...reader.end()]) {
		const reply = findReply(data, id);
		if (reply) return reply;
	}
	return null;
}
