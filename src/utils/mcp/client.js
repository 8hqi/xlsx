// Client of an online MCP server ("Streamable HTTP"): its tools, its resources, calling and reading them.
// Two generations of the protocol are spoken:
//   modern  2026-07-28: every request stands alone and says its version, in its headers and in params._meta
//   legacy  2025-11-25 and before: "initialize" first, then often a session id in every request
// The modern one is tried first, as the specification asks, then the other.
// Nothing here sends a request itself: `send` is given by the caller (sendMessage in send.js).

import { retryAfterMs } from "../fetchPages";

export const MODERN = "2026-07-28";
export const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const CLIENT = { name: "MCP Data Kit", version: "1.0.0" };
const MAX_LIST_PAGES = 50;
const UNSUPPORTED_VERSION = -32022;
// no use trying the other generation: these come from the MCP Data Kit server or the user
const FINAL = ["aborted", "unauthorized", "tooManyRequests", "privateAddress", "dnsFailed", "invalidUrl", "invalidRequest", "requestTooLarge", "auth", "forbidden"];

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const headerOf = (headers, name) => headers.find(([k]) => k.toLowerCase() === name)?.[1] ?? null;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** `Bearer resource_metadata="https://…", scope="a b"` -> { resource_metadata, scope, error… } */
export function parseChallenge(header) {
	const out = {};
	for (const [, name, quoted, plain] of String(header ?? "").matchAll(/([\w-]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^\s,"]+))/g)) {
		out[name.toLowerCase()] ??= quoted !== undefined ? quoted.replace(/\\(.)/g, "$1") : plain;
	}
	return out;
}

/** A header value may only hold plain ASCII: anything else is sent in base64, as the protocol says. */
export function headerValue(value) {
	const text = String(value);
	if (/^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(text) && !/^=\?base64\?.*\?=$/.test(text)) return text;
	return `=?base64?${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}?=`;
}

// arguments a tool wants repeated in the headers: "x-mcp-header" in its input schema
const headerArguments = (tool) =>
	Object.entries(isObject(tool.inputSchema?.properties) ? tool.inputSchema.properties : {})
		.filter(([, schema]) => isObject(schema) && schema["x-mcp-header"] !== undefined)
		.map(([key, schema]) => [key, schema["x-mcp-header"]]);

const usableTool = (tool) =>
	isObject(tool) && typeof tool.name === "string" && headerArguments(tool).every(([, name]) => typeof name === "string" && /^[\w-]+$/.test(name));

const textOf = (content) => (Array.isArray(content) ? content.filter((c) => c?.type === "text").map((c) => c.text).join("\n") : "");

/**
 * @param {{ url: string, via: "browser"|"server", getHeaders: () => object, send: Function }} options
 *   getHeaders: the credentials, read at every request (a token can be renewed meanwhile)
 *
 * Every call may throw { code, status?, message?, challenge? }:
 *   auth           the server wants to know who asks (challenge: what it says about it)
 *   forbidden      refused with these credentials
 *   status         another HTTP error
 *   notMcp         the reply is not one of an MCP server
 *   version        no version of the protocol in common
 *   sessionHidden  the server gives a session id that a browser is not allowed to read
 *   rpc            the server refused the request (message)
 *   toolError      the tool ran and failed (message)
 *   inputRequired  the tool asks questions while it runs, which this page can't answer
 *   truncated      the reply is over the limit of the MCP Data Kit server
 *   and the codes of performRequest when there is no response
 */
export function createMcpClient({ url, via, getHeaders = () => ({}), send }) {
	let counter = 0;
	let version = null;
	let session = null;
	let hidden = false; // no session id seen from the browser: there may be one
	let capabilities = {};

	const isModern = () => version === MODERN;

	/** One request; the caller knows the version to announce. */
	async function exchange(method, params, { signal, protocol, sessionId = null, extra = {}, notify = false }) {
		const modern = protocol === MODERN;
		const message = {
			jsonrpc: "2.0",
			...(!notify && { id: ++counter }),
			method,
			params: modern
				? { ...params, _meta: {
					"io.modelcontextprotocol/protocolVersion": MODERN,
					"io.modelcontextprotocol/clientInfo": CLIENT,
					"io.modelcontextprotocol/clientCapabilities": {},
				} }
				: params,
		};
		const headers = {
			...getHeaders(),
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
			// unknown before 2025-06-18, where a browser would have it refused
			...(protocol && protocol >= "2025-06-18" && { "MCP-Protocol-Version": protocol }),
			...(modern && { "Mcp-Method": method }),
			...(sessionId && { "Mcp-Session-Id": sessionId }),
			...extra,
		};
		const response = await send({ url, headers, message, via, signal });
		const { status, reply } = response;
		const challenge = parseChallenge(headerOf(response.headers, "www-authenticate"));
		if (status === 401 || (status === 403 && challenge.error === "insufficient_scope")) throw failure("auth", { status, challenge });
		if (reply?.error) {
			throw failure("rpc", { status, rpc: reply.error.code, message: String(reply.error.message ?? ""), data: reply.error.data });
		}
		if (status === 403) throw failure("forbidden", { status });
		if (status >= 300) throw failure("status", { status, retryAfter: retryAfterMs(headerOf(response.headers, "retry-after")) ?? undefined });
		if (notify) return response;
		if (!reply) throw failure(response.truncated ? "truncated" : "notMcp", { status });
		if (!isObject(reply.result)) throw failure("notMcp", { status });
		return { ...response, result: reply.result };
	}

	async function initialize(signal) {
		const { result, headers } = await exchange("initialize", {
			protocolVersion: LEGACY[0], capabilities: {}, clientInfo: CLIENT,
		}, { signal, protocol: null });
		if (![...LEGACY, "2024-11-05"].includes(result.protocolVersion)) throw failure("version", { message: String(result.protocolVersion ?? "") });
		version = result.protocolVersion;
		session = headerOf(headers, "mcp-session-id");
		hidden = !session && via === "browser";
		capabilities = isObject(result.capabilities) ? result.capabilities : {};
		await exchange("notifications/initialized", {}, { signal, protocol: version, sessionId: session, notify: true }).catch((e) => {
			// what matters is whether the next request is answered
			if (FINAL.includes(e.code)) throw e;
		});
		return result.serverInfo;
	}

	/** Finds which protocol the server speaks. @returns {{ name, version, tools: boolean, resources: boolean }} */
	async function connect({ signal } = {}) {
		version = null;
		session = null;
		let info;
		let first;
		try {
			const { result } = await exchange("server/discover", {}, { signal, protocol: MODERN });
			const supported = Array.isArray(result.supportedVersions) ? result.supportedVersions : [];
			if (supported.includes(MODERN)) {
				version = MODERN;
				capabilities = isObject(result.capabilities) ? result.capabilities : {};
				info = result._meta?.["io.modelcontextprotocol/serverInfo"];
			} else if (!supported.some((v) => LEGACY.includes(v))) throw failure("version", { message: supported.join(", ") });
		} catch (e) {
			if (FINAL.includes(e.code) || e.code === "version") throw e;
			const supported = e.rpc === UNSUPPORTED_VERSION ? e.data?.supported : null;
			if (Array.isArray(supported) && !supported.some((v) => LEGACY.includes(v))) throw failure("version", { message: supported.join(", ") });
			first = e;
		}
		if (!version) {
			try {
				info = await initialize(signal);
			} catch (e) {
				// "not found" to both: what the server says of its own protocol is more useful
				throw e.code === "status" && first?.code === "rpc" && e.status === first.status ? first : e;
			}
		}
		return {
			name: String(info?.title || info?.name || new URL(url).host),
			version,
			tools: isObject(capabilities.tools),
			resources: isObject(capabilities.resources),
		};
	}

	async function request(method, params, { signal, extra } = {}) {
		const once = () => exchange(method, params, { signal, protocol: version, sessionId: session, extra: isModern() ? extra : undefined });
		try {
			return (await once()).result;
		} catch (e) {
			// the session has ended: nothing was run, a new one is opened
			if (session && e.status === 404) {
				await initialize(signal);
				return (await once()).result;
			}
			if (hidden && [400, 404].includes(e.status)) throw failure("sessionHidden", { status: e.status });
			throw e;
		}
	}

	async function listAll(method, key, signal) {
		const found = [];
		const seen = new Set();
		let cursor;
		for (let page = 0; page < MAX_LIST_PAGES; page++) {
			const result = await request(method, cursor === undefined ? {} : { cursor }, { signal });
			if (Array.isArray(result[key])) found.push(...result[key]);
			cursor = result.nextCursor;
			if (typeof cursor !== "string" || seen.has(cursor)) break;
			seen.add(cursor);
		}
		return found;
	}

	return {
		connect,
		listTools: async ({ signal } = {}) => (await listAll("tools/list", "tools", signal)).filter(usableTool),
		listResources: async ({ signal } = {}) =>
			(await listAll("resources/list", "resources", signal)).filter((r) => isObject(r) && typeof r.uri === "string"),

		/** Runs a tool (as listTools gave it). @returns its result: { content, structuredContent? } */
		async callTool(tool, args, { signal } = {}) {
			const extra = { "Mcp-Name": headerValue(tool.name) };
			for (const [key, name] of headerArguments(tool)) {
				if (args[key] !== undefined && args[key] !== null) extra[`Mcp-Param-${name}`] = headerValue(args[key]);
			}
			const result = await request("tools/call", { name: tool.name, arguments: args }, { signal, extra });
			if (result.resultType === "input_required") throw failure("inputRequired");
			if (result.isError) throw failure("toolError", { message: textOf(result.content) });
			return result;
		},

		/** @returns the same kind of result as a tool: its texts in `content` */
		async readResource(uri, { signal } = {}) {
			const result = await request("resources/read", { uri }, { signal, extra: { "Mcp-Name": headerValue(uri) } });
			if (result.resultType === "input_required") throw failure("inputRequired");
			return { content: (Array.isArray(result.contents) ? result.contents : []).map((resource) => ({ type: "resource", resource })) };
		},

		/** Tells the server that its session is over; nothing depends on the answer. */
		close() {
			if (!session) return;
			const headers = { ...getHeaders(), "Mcp-Session-Id": session, ...(version >= "2025-06-18" && { "MCP-Protocol-Version": version }) };
			session = null;
			Promise.resolve(send({ url, headers, method: "DELETE", via })).catch(() => {});
		},
	};
}
