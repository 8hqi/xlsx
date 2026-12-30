import { DELETE, GET, OPTIONS, POST } from "./route";
import { LIMITS, hit, reset } from "@/lib/rateLimit";
import { MAX_BODY } from "@/lib/mcpServer/limits";
import { createMcpClient } from "@/utils/mcp/client";
import { sendMessage } from "@/utils/mcp/send";

jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("@/lib/session", () => ({ SESSION_COOKIE: "token", verifyToken: jest.fn() }));

const SITE = "https://tools.example.com/api/mcp";
const V = "io.modelcontextprotocol/protocolVersion";
const CAPS = "io.modelcontextprotocol/clientCapabilities";
const { APP_URL } = process.env;
let client = 0; // the limit is counted per address: each test has its own
beforeEach(() => { client++; delete process.env.APP_URL; });
afterAll(() => { if (APP_URL !== undefined) process.env.APP_URL = APP_URL; });

const post = async (body, headers = {}) => {
	const response = await POST(new Request(SITE, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": `10.1.0.${client}`, host: "tools.example.com", ...headers },
		body: typeof body === "string" ? body : JSON.stringify(body),
	}));
	const text = await response.text();
	return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
};
const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, ...(params && { params }) });
const modern = (method, params = {}, headers = {}, meta = {}) => post(
	rpc(method, { ...params, _meta: { [V]: "2026-07-28", [CAPS]: {}, ...meta } }),
	{ "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(params.name && { "mcp-name": params.name }), ...headers });

describe("2026-07-28", () => {
	test("server/discover, tools/list and tools/call", async () => {
		const found = await modern("server/discover");
		expect(found.status).toBe(200);
		expect(found.headers.get("content-type")).toMatch(/^application\/json/);
		expect(found.body.result).toMatchObject({
			resultType: "complete", supportedVersions: ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"], capabilities: { tools: {} }, cacheScope: "public",
			_meta: { "io.modelcontextprotocol/serverInfo": { name: "mcp-data-kit" } },
		});
		const list = (await modern("tools/list")).body.result;
		expect(list.tools).toHaveLength(5);
		expect(list.ttlMs).toBeGreaterThan(0);
		const done = (await modern("tools/call", { name: "fake_data", arguments: { preset: "products", rowCount: 2 } })).body.result;
		expect(done.resultType).toBe("complete");
		expect(JSON.parse(done.content[0].text)).toEqual(done.structuredContent);
	});

	test("the headers must say the same as the body", async () => {
		const error = async (promise) => { const { status, body } = await promise; return [status, body.error.code, body.id]; };
		const mismatch = [400, -32020, 1];
		expect(await error(modern("tools/list", {}, { "mcp-method": "tools/call" }))).toEqual(mismatch);
		expect(await error(post(rpc("tools/list", { _meta: { [V]: "2026-07-28", [CAPS]: {} } })))).toEqual(mismatch);
		expect(await error(modern("tools/list", {}, { "mcp-protocol-version": "2025-11-25" }))).toEqual(mismatch);
		expect(await error(modern("tools/call", { name: "fake_data" }, { "mcp-name": "sql_script" }))).toEqual(mismatch);
		expect(await error(modern("tools/call", { name: "fake_data" }, { "mcp-name": "=?base64?/w==?=" }))).toEqual(mismatch);
		expect((await modern("tools/call", { name: "fake_data", arguments: { preset: "products" } }, { "mcp-name": `=?base64?${btoa("fake_data")}?=` })).status).toBe(200);
	});

	test("missing fields, unknown versions, methods and tools", async () => {
		expect(await modern("tools/list", {}, {}, { [CAPS]: undefined })).toMatchObject({ status: 400, body: { error: { code: -32602 } } });
		expect(await post(rpc("tools/list"), { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" })).toMatchObject({ status: 400, body: { error: { code: -32602 } } });
		expect(await modern("tools/list", {}, { "mcp-protocol-version": "2099-01-01" }, { [V]: "2099-01-01" })).toMatchObject({
			status: 400, body: { id: 1, error: { code: -32022, data: { requested: "2099-01-01", supported: expect.arrayContaining(["2026-07-28"]) } } },
		});
		for (const method of ["ping", "initialize", "subscriptions/listen", "resources/list"]) expect(await modern(method)).toMatchObject({ status: 404, body: { error: { code: -32601 } } });
		expect((await modern("tools/call", { name: "nope" })).body.error).toMatchObject({ code: -32602, message: "Unknown tool: nope" });
		expect((await modern("tools/call", { name: "fake_data", arguments: [] })).body.error.code).toBe(-32602);
	});

	test("notifications are accepted, batches and responses are not", async () => {
		const headers = { "mcp-protocol-version": "2026-07-28" };
		expect(await post({ jsonrpc: "2.0", method: "notifications/cancelled" }, headers)).toMatchObject({ status: 202, body: null });
		expect(await post([rpc("tools/list")], headers)).toMatchObject({ status: 400, body: { error: { code: -32600 } } });
		expect((await post({ jsonrpc: "2.0", id: 1, result: {} }, headers)).status).toBe(400);
	});
});

describe("the versions before", () => {
	test("initialize gives the version asked for, or the latest one", async () => {
		const start = async (protocolVersion) => (await post(rpc("initialize", { protocolVersion, capabilities: {}, clientInfo: {} }))).body.result;
		expect(await start("2025-06-18")).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "mcp-data-kit" }, capabilities: { tools: {} } });
		expect((await start("1999-01-01")).protocolVersion).toBe("2025-11-25");
		expect((await start("2025-06-18")).resultType).toBeUndefined();
	});

	test("no session: each request is answered alone", async () => {
		const headers = { "mcp-protocol-version": "2025-11-25", "mcp-session-id": "whatever" };
		expect(await post({ jsonrpc: "2.0", method: "notifications/initialized" }, headers)).toMatchObject({ status: 202, body: null });
		const list = await post(rpc("tools/list"), headers);
		expect(list.body.result.tools).toHaveLength(5);
		expect(list.headers.get("mcp-session-id")).toBeNull();
		expect((await post(rpc("ping", undefined, "a"), headers)).body).toEqual({ jsonrpc: "2.0", id: "a", result: {} });
		expect(await post(rpc("nope"), headers)).toMatchObject({ status: 200, body: { id: 1, error: { code: -32601 } } });
		expect((await post(rpc("tools/list"), { "mcp-protocol-version": "2020-01-01" })).status).toBe(400);
		expect((await post({ jsonrpc: "2.0", id: 5, result: {} }, headers)).status).toBe(202);
	});

	test("batches, for 2025-03-26 only", async () => {
		const batch = [rpc("ping", undefined, 1), { jsonrpc: "2.0", method: "notifications/initialized" }, 7, rpc("tools/call", { name: "fake_data", arguments: { preset: "orders", rowCount: 1 } }, 2)];
		const { status, body } = await post(batch);
		expect(status).toBe(200);
		expect(body.map((r) => r.id ?? r.error.code)).toEqual([1, -32600, 2]);
		expect((await post(batch, { "mcp-protocol-version": "2025-06-18" })).status).toBe(400);
		expect((await post([])).status).toBe(400);
		expect((await post([{ jsonrpc: "2.0", method: "x" }])).status).toBe(202);
		expect((await post(Array(11).fill(rpc("ping")))).status).toBe(400);
		expect((await post([rpc("initialize", { protocolVersion: "2025-03-26" })])).body[0].error.code).toBe(-32600);
	});
});

describe("HTTP", () => {
	test("bodies that can't be read", async () => {
		const wrong = await post("{oops");
		expect(wrong).toMatchObject({ status: 400, body: { jsonrpc: "2.0", error: { code: -32700 } } });
		expect("id" in wrong.body).toBe(false);
		for (const body of [null, 1, "x", {}, { jsonrpc: "1.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: null, method: "ping" }, { jsonrpc: "2.0", id: 1.5, method: "ping" }, { jsonrpc: "2.0", id: 1, method: 3 }, { jsonrpc: "2.0", id: 1, method: "ping", params: [] }]) {
			expect(await post(JSON.stringify(body))).toMatchObject({ status: 400, body: { error: { code: -32600 } } });
		}
		expect((await post("[".repeat(1e6))).status).toBe(400);
		expect((await post(rpc("ping"), { "content-type": "text/plain" })).status).toBe(415);
		expect((await post(rpc("ping"), { accept: "text/html" })).status).toBe(406);
	});

	test("a body over the limit is left while it is read", async () => {
		let sent = 0;
		const stream = new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536).fill(32)); } });
		const response = await POST(new Request(SITE, { method: "POST", body: stream, duplex: "half", headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" } }));
		expect(response.status).toBe(413);
		expect(sent).toBeLessThan(MAX_BODY + 1e6);
		expect((await post("{}", { "content-length": String(MAX_BODY + 1) })).status).toBe(413);
	});

	test("GET and DELETE are not allowed", async () => {
		for (const method of [GET, DELETE]) {
			const response = await method();
			expect(response.status).toBe(405);
			expect(response.headers.get("allow")).toBe("POST, OPTIONS");
		}
	});

	test("any site may call it, never with cookies", async () => {
		const preflight = OPTIONS();
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
		expect(preflight.headers.get("access-control-allow-headers")).toMatch(/Mcp-Method/);
		const { status, headers } = await post(rpc("ping"), { origin: "https://claude.ai", cookie: "token=x" });
		expect([status, headers.get("access-control-allow-origin"), headers.get("access-control-allow-credentials")]).toEqual([200, "*", null]);
	});

	test("origins that hide or lie", async () => {
		const from = async (origin, headers) => (await post(rpc("ping"), { origin, ...headers })).status;
		expect(await from("null")).toBe(403);
		expect(await from("vscode-file://vscode-app")).toBe(200);
		// a site opened on this computer
		expect(await from("https://evil.example", { host: "localhost:3000" })).toBe(403);
		expect(await from("http://localhost:6274", { host: "localhost:3000" })).toBe(200);
		// a name that points to the site without being its own
		process.env.APP_URL = "https://tools.example.com";
		expect(await from("http://evil.example", { host: "evil.example" })).toBe(403);
		expect(await from("https://claude.ai")).toBe(200);
		expect(await from("https://tools.example.com")).toBe(200);
	});

	test("too many requests, alone or in a batch", async () => {
		const wrong = rpc("tools/call", { name: "nope" });
		for (let i = 0; i < LIMITS.mcp.limit - 1; i++) await post(wrong);
		const one = rpc("tools/call", { name: "fake_data", arguments: { preset: "orders", rowCount: 1 } });
		const { body } = await post([one, { ...one, id: 2 }]);
		expect(body.map((r) => Boolean(r.result.isError))).toEqual([false, true]);
		const refused = await post(wrong);
		expect(refused.status).toBe(429);
		expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
	});
});

describe("with the client of the site", () => {
	const real = global.fetch;
	let seen;
	beforeEach(() => {
		seen = [];
		global.fetch = async (url, options) => {
			const request = new Request(url, { ...options, headers: { ...options.headers, "x-forwarded-for": `10.2.0.${client}` } });
			seen.push([options.method, request.headers.get("mcp-protocol-version"), request.headers.get("mcp-method")]);
			return options.method === "DELETE" ? DELETE(request) : POST(request);
		};
	});
	afterEach(() => { global.fetch = real; });

	const drive = async (send) => {
		const mcp = createMcpClient({ url: SITE, via: "browser", send: (request) => sendMessage(request).then(send) });
		const server = await mcp.connect();
		const tools = await mcp.listTools();
		const tool = (name) => tools.find((t) => t.name === name);
		const { structuredContent: { rows } } = await mcp.callTool(tool("fake_data"), { preset: "customers", rowCount: 4 });
		const { structuredContent: file } = await mcp.callTool(tool("json_to_excel"), { rows });
		const { structuredContent: back } = await mcp.callTool(tool("excel_to_json"), { file: file.data });
		expect(back.rows.map((r) => r.email)).toEqual(rows.map((r) => r.email));
		await expect(mcp.callTool(tool("sql_script"), { rows })).rejects.toMatchObject({ code: "toolError", message: "arguments.database is required." });
		mcp.close();
		return server;
	};

	test("modern", async () => {
		expect(await drive((r) => r)).toEqual({ name: "MCP Data Kit", version: "2026-07-28", tools: true, resources: false });
		expect(seen.every(([, version]) => version === "2026-07-28")).toBe(true);
	});

	test("legacy", async () => {
		// as a server that does not know server/discover
		const old = (response) => (seen.at(-1)[2] === "server/discover" ? { ...response, status: 404, reply: null } : response);
		expect((await drive(old)).version).toBe("2025-11-25");
	});
});

test("too much work for everyone together: other addresses wait too", async () => {
	hit("mcpWork", LIMITS.mcpWork, Date.now(), LIMITS.mcpWork.limit + 1);
	const refused = await post(rpc("ping"));
	reset("mcpWork");
	expect(refused.status).toBe(503);
	expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
	expect((await post(rpc("ping"))).status).toBe(200);
});
