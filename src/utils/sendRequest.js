import { readBody } from "./http";

const failure = (code) => Object.assign(new Error(code), { code });

/**
 * Sends one request from the browser or through the MCP Data Kit server.
 * redirect: "error" refuses redirections, which would take custom headers (an API key) to another site.
 * The browser drops Authorization itself, and the server never follows any.
 * credentials: "omit" leaves the cookies of this site out, when the address comes from someone else.
 * @returns {Promise<object>} { status, statusText, headers, body: { json } | { text }, size, ms, truncated? }
 * @throws {{ code }} when there is no response (network, aborted, timeout, privateAddress, unauthorized...)
 */
export async function performRequest({ method, url, headers, body, via, signal, redirect = "follow", credentials = "same-origin" }) {
	const started = performance.now();
	try {
		if (via === "server") {
			const r = await fetch("/api/proxy", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ method, url, headers, body }),
				signal,
			});
			const data = await r.json().catch(() => ({ error: "unreachable" }));
			if (r.status === 401) throw failure("unauthorized");
			if (data.error) throw failure(data.error);
			const contentType = data.headers.find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
			return { ...data, body: readBody(data.body, contentType) };
		}
		const r = await fetch(url, { method, headers, body, signal, redirect, credentials });
		const raw = await r.text();
		return {
			status: r.status,
			statusText: r.statusText,
			headers: [...r.headers.entries()],
			body: readBody(raw, r.headers.get("content-type") ?? ""),
			size: new TextEncoder().encode(raw).length,
			ms: performance.now() - started,
		};
	} catch (e) {
		// a DOMException has a numeric code of its own
		if (typeof e.code === "string") throw e;
		throw failure(e.name === "AbortError" ? "aborted" : "network");
	}
}
