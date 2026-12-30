// The Model Context Protocol over HTTP ("Streamable HTTP"), without sessions: every message stands alone.
// Two generations are answered at the same address:
//   modern  2026-07-28: each request says its version, in its headers and in params._meta
//   legacy  2025-11-25 and before: "initialize" first; nothing has to be remembered from it here
// https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
import { LEGACY, MODERN } from "@/utils/mcp/client";
import { MAX_BATCH } from "./limits";
import { TOOLS, runTool, toolList } from "./tools";

export const SERVER = { name: "mcp-data-kit", title: "MCP Data Kit", version: "1.0.0" };
const INSTRUCTIONS = "Tools for spreadsheets and tables: read Excel and CSV files, make them, compare two lists, make up test data, and write SQL scripts. "
	+ "Files are sent in the call, in base64, and nothing is kept: a file that is returned must be saved at once.";
const VERSIONS = [MODERN, ...LEGACY];
const CAPABILITIES = { tools: {} };
const META = "io.modelcontextprotocol/";
const HOUR = 3_600_000;

const PARSE = -32700;
const INVALID_REQUEST = -32600;
const NO_METHOD = -32601;
const INVALID_PARAMS = -32602;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const failure = (code, message, { status = 400, data } = {}) => Object.assign(new Error(message), { rpc: { code, message, ...(data && { data }) }, status });
const validId = (id) => typeof id === "string" || Number.isSafeInteger(id);

/** A JSON-RPC error; without an id when the message could not be read. */
export const errorBody = (error, id) => ({ jsonrpc: "2.0", ...(validId(id) && { id }), error });

/** The value of a header that may be written in base64, null when it can't be read. */
function headerText(value) {
	const encoded = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value ?? "")?.[1];
	if (encoded === undefined) return value;
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(encoded, "base64"));
	} catch {
		return null;
	}
}

const NAMED = { "tools/call": "name", "prompts/get": "name", "resources/read": "uri" };

/** What the specification asks of the headers and of _meta: a proxy may have decided from the headers alone. */
function checkModern({ method, params }, headers) {
	const meta = isObject(params) && isObject(params._meta) ? params._meta : {};
	const version = meta[`${META}protocolVersion`];
	const announced = headers.get("mcp-protocol-version");
	const mismatch = (name, value, expected) => failure(HEADER_MISMATCH, value === null
		? `Header mismatch: the ${name} header is missing or can't be read`
		: `Header mismatch: ${name} is ${JSON.stringify(value.slice(0, 100))}, and the body says ${JSON.stringify(String(expected).slice(0, 100))}`);

	if (version !== undefined && announced !== version) throw mismatch("MCP-Protocol-Version", announced, version);
	if (!VERSIONS.includes(version ?? announced)) {
		throw failure(UNSUPPORTED_VERSION, "Unsupported protocol version", { data: { supported: VERSIONS, requested: String(version ?? announced).slice(0, 100) } });
	}
	if (version === undefined) throw failure(INVALID_PARAMS, `params._meta["${META}protocolVersion"] is required`);
	if (!isObject(meta[`${META}clientCapabilities`])) throw failure(INVALID_PARAMS, `params._meta["${META}clientCapabilities"] is required`);
	if (headers.get("mcp-method") !== method) throw mismatch("Mcp-Method", headers.get("mcp-method"), method);
	if (Object.hasOwn(NAMED, method)) {
		const name = headerText(headers.get("mcp-name"));
		if (name !== params[NAMED[method]]) throw mismatch("Mcp-Name", name, params[NAMED[method]]);
	}
}

function callTool(params, run) {
	if (!isObject(params) || typeof params.name !== "string") throw failure(INVALID_PARAMS, "params.name is required", { status: 200 });
	const tool = TOOLS.find((t) => t.name === params.name);
	if (!tool) throw failure(INVALID_PARAMS, `Unknown tool: ${params.name.slice(0, 100)}`, { status: 200 });
	const args = params.arguments ?? {};
	if (!isObject(args)) throw failure(INVALID_PARAMS, "params.arguments must be an object", { status: 200 });
	return run(tool, args);
}

function listTools(params) {
	if (isObject(params) && params.cursor !== undefined) throw failure(INVALID_PARAMS, "Unknown cursor: the list has one page", { status: 200 });
	return { tools: toolList };
}

const unknownMethod = (method, status) => failure(NO_METHOD, `Method not found: ${method.slice(0, 100)}`, { status });

function answerModern({ method, params }, run) {
	const result = (more) => ({ resultType: "complete", _meta: { [`${META}serverInfo`]: SERVER }, ...more });
	// the tools only change with a new version of the site
	const cached = (more) => result({ ...more, ttlMs: HOUR, cacheScope: "public" });
	switch (method) {
		case "server/discover": return cached({ supportedVersions: VERSIONS, capabilities: CAPABILITIES, instructions: INSTRUCTIONS });
		case "tools/list": return cached(listTools(params));
		case "tools/call": return result(callTool(params, run));
		default: throw unknownMethod(method, 404);
	}
}

function answerLegacy({ method, params }, run) {
	switch (method) {
		case "initialize": {
			const wanted = isObject(params) ? params.protocolVersion : undefined;
			if (typeof wanted !== "string") throw failure(INVALID_PARAMS, "params.protocolVersion is required", { status: 200 });
			// another version: the latest one known, the client decides
			return { protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0], capabilities: CAPABILITIES, serverInfo: SERVER, instructions: INSTRUCTIONS };
		}
		case "ping": return {};
		case "tools/list": return listTools(params);
		case "tools/call": return callTool(params, run);
		default: throw unknownMethod(method, 200);
	}
}

/** @returns {{ status: number, body: object|null }} body null when no reply is expected */
function answerOne(message, headers, run, { batch = false } = {}) {
	try {
		if (!isObject(message) || message.jsonrpc !== "2.0") throw failure(INVALID_REQUEST, "The body must be one JSON-RPC 2.0 message");
		const { method, params } = message;
		const announced = headers.get("mcp-protocol-version");
		const own = isObject(params) && isObject(params._meta) ? params._meta[`${META}protocolVersion`] : undefined;
		const legacy = method === "initialize" ? own === undefined : own === undefined && (announced === null || LEGACY.includes(announced));

		if (method === undefined && (Object.hasOwn(message, "result") || Object.hasOwn(message, "error"))) {
			// the answer to a question that was never asked
			if (legacy) return { status: 202, body: null };
			throw failure(INVALID_REQUEST, "This server sends no request, so it takes no response");
		}
		if (typeof method !== "string") throw failure(INVALID_REQUEST, "method must be a string");
		if (params !== undefined && !isObject(params)) throw failure(INVALID_REQUEST, "params must be an object");
		if (!Object.hasOwn(message, "id")) {
			// nothing depends on a notification here, whatever it says
			if (!legacy && own === undefined && !VERSIONS.includes(announced)) checkModern(message, headers);
			return { status: 202, body: null };
		}
		if (!validId(message.id)) throw failure(INVALID_REQUEST, "id must be a string or an integer");
		if (batch && method === "initialize") throw failure(INVALID_REQUEST, "initialize can't be part of a batch");
		if (!legacy) checkModern(message, headers);
		// a version of the first generation, said as in the second one
		const result = legacy || LEGACY.includes(own) ? answerLegacy(message, run) : answerModern(message, run);
		return { status: 200, body: { jsonrpc: "2.0", id: message.id, result } };
	} catch (e) {
		if (!e.rpc) throw e;
		return { status: e.status, body: errorBody(e.rpc, message?.id) };
	}
}

/**
 * Answers the body of a POST.
 * @param {string} text
 * @param {Headers} headers
 * @param {(tool, args) => object} [run] runs a tool, runTool by default
 * @returns {Promise<{ status: number, body: object|object[]|null }>}
 */
export async function answer(text, headers, run = runTool) {
	let message;
	try {
		message = JSON.parse(text);
	} catch {
		return { status: 400, body: errorBody({ code: PARSE, message: "The body is not valid JSON" }) };
	}
	if (!Array.isArray(message)) return answerOne(message, headers, run);

	const refused = (reason) => ({ status: 400, body: errorBody({ code: INVALID_REQUEST, message: reason }) });
	// no header: 2025-03-26, the only version with batches
	if ((headers.get("mcp-protocol-version") ?? "2025-03-26") !== "2025-03-26") return refused("Batches are not part of this version of the protocol: send one message per request");
	if (message.length === 0) return refused("The batch is empty");
	if (message.length > MAX_BATCH) return refused(`A batch holds ${MAX_BATCH} messages at most`);
	const replies = [];
	for (const one of message) {
		const { body } = answerOne(one, headers, run, { batch: true });
		if (body) replies.push(body);
		// other visitors are served between two tools
		await new Promise((resolve) => setImmediate(resolve));
	}
	return replies.length ? { status: 200, body: replies } : { status: 202, body: null };
}
