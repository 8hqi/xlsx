// Sends one JSON-RPC message to an MCP server, from the browser or through the MCP Data Kit server (/api/proxy).
import { createEventReader, findReply, isEventStream, replyFromBody } from "./sse";

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });

/** Body of a response -> the reply to `id`. A stream is left as soon as the reply is there: some servers never end it. */
async function readReply(response, id) {
	const type = response.headers.get("content-type") ?? "";
	if (!isEventStream(type) || !response.body) {
		const text = await response.text();
		return { reply: findReply(text, id), text };
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const events = createEventReader();
	for (;;) {
		const { done, value } = await reader.read();
		const found = done ? events.end() : events.push(decoder.decode(value, { stream: true }));
		for (const data of found) {
			const reply = findReply(data, id);
			if (!reply) continue;
			reader.cancel().catch(() => {});
			return { reply, text: "" };
		}
		if (done) return { reply: null, text: "" };
	}
}

/**
 * @param {{ url, headers, message, method?, via: "browser"|"server", signal? }} request
 *   message: the JSON-RPC message; none for a DELETE. Without an id (a notification), no reply is awaited.
 * @returns {Promise<{ status, headers: [string, string][], reply: object|null, text: string, truncated?: boolean }>}
 * @throws {{ code }} the codes of performRequest (sendRequest.js) when there is no response
 */
export async function sendMessage({ url, headers, message, method = "POST", via, signal }) {
	const body = message === undefined ? undefined : JSON.stringify(message);
	const id = message?.id;
	try {
		if (via === "server") {
			const r = await fetch("/api/proxy", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ method, url, headers, body, ...(id !== undefined && { replyTo: id }) }),
				signal,
			});
			const data = await r.json().catch(() => ({ error: "unreachable" }));
			if (r.status === 401) throw failure("unauthorized");
			if (data.error) throw failure(data.error);
			const type = data.headers.find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
			return {
				status: data.status, headers: data.headers, text: data.body, truncated: data.truncated,
				reply: id === undefined ? null : replyFromBody(data.body, type, id),
			};
		}
		// the credentials are in the headers: a redirection must not take them to another site
		const r = await fetch(url, { method, headers, body, signal, redirect: "error", credentials: "omit", cache: "no-store" });
		const { reply, text } = id === undefined ? { reply: null, text: "" } : await readReply(r, id);
		if (id === undefined) r.body?.cancel().catch(() => {});
		return { status: r.status, headers: [...r.headers.entries()], reply, text };
	} catch (e) {
		if (typeof e.code === "string") throw e;
		throw failure(e.name === "AbortError" ? "aborted" : "network");
	}
}
