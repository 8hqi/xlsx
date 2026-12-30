import { createEventReader, replyFromBody } from "./sse";
import { createMcpClient, headerValue, LEGACY, MODERN, parseChallenge } from "./client";
import { argumentFields, buildArguments, dataInText, detectToolPaging, isReadOnly, resultData, rowSources, toolPages } from "./extract";
import { fetchAll } from "../fetchPages";

const URL_ = "https://mcp.test/mcp";
const reply = (message, result, headers = []) => ({ status: 200, headers, text: "", reply: { jsonrpc: "2.0", id: message.id, result } });
const refuse = (message, status, code, text = "no", data) =>
	({ status, headers: [], text: "", reply: { jsonrpc: "2.0", id: message?.id, error: { code, message: text, data } } });
const http = (status, headers = []) => ({ status, headers, text: "", reply: null });

describe("event stream", () => {
	test("events cut anywhere, comments and Windows lines", () => {
		const text = ": hello\r\nevent: message\r\ndata: {\"a\":\r\ndata: 1}\r\n\r\ndata: 2\n\ndata: 3";
		for (const size of [1, 2, 3, 7, 1000]) {
			const reader = createEventReader();
			const out = [];
			for (let i = 0; i < text.length; i += size) out.push(...reader.push(text.slice(i, i + size)));
			expect([...out, ...reader.end()]).toEqual(["{\"a\":\n1}", "2", "3"]);
		}
	});
	test("the reply is found among notifications, by its id", () => {
		const body = 'data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: {"jsonrpc":"2.0","id":4,"result":{}}\n\ndata: {"jsonrpc":"2.0","id":5,"result":{"ok":1}}\n\n';
		expect(replyFromBody(body, "text/event-stream; charset=utf-8", 5).result).toEqual({ ok: 1 });
		expect(replyFromBody(body, "text/event-stream", 6)).toBeNull();
		expect(replyFromBody('[{"id":1,"result":{"a":1}},{"id":2,"result":{}}]', "application/json", 1).result).toEqual({ a: 1 });
		expect(replyFromBody("<html>", "text/html", 1)).toBeNull();
	});
});

describe("client", () => {
	const legacyServer = (log, { version = LEGACY[0], session = "s1" } = {}) => async ({ headers, message, method }) => {
		log.push({ method: message?.method ?? method, headers, params: message?.params });
		if (message.method === "server/discover") return http(400);
		if (message.method === "initialize") return reply(message, { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: "Shop" } }, session ? [["Mcp-Session-Id", session]] : []);
		if (message.method === "notifications/initialized") return http(202);
		if (message.method === "tools/list") return message.params.cursor
			? reply(message, { tools: [{ name: "b" }] })
			: reply(message, { tools: [{ name: "a" }], nextCursor: "2" });
		return reply(message, { content: [] });
	};

	test("a modern server gets no handshake, and the headers of the protocol", async () => {
		const log = [];
		const client = createMcpClient({ url: URL_, via: "browser", getHeaders: () => ({ Authorization: "Bearer x" }), send: async ({ headers, message }) => {
			log.push({ headers, message });
			if (message.method === "server/discover") {
				return reply(message, { resultType: "complete", supportedVersions: [MODERN], capabilities: { tools: {} }, _meta: { "io.modelcontextprotocol/serverInfo": { name: "New" } } });
			}
			if (message.method === "tools/list") {
				return reply(message, { tools: [
					{ name: "né", inputSchema: { properties: { region: { type: "string", "x-mcp-header": "Region" }, q: { type: "string" } } } },
					{ name: "bad", inputSchema: { properties: { q: { "x-mcp-header": "a b" } } } },
				] });
			}
			return reply(message, { resultType: "complete", content: [{ type: "text", text: "[]" }] });
		} });
		expect(await client.connect()).toEqual({ name: "New", version: MODERN, tools: true, resources: false });
		const tools = await client.listTools();
		expect(tools.map((t) => t.name)).toEqual(["né"]);
		await client.callTool(tools[0], { region: "eu", q: "z" });
		const { headers, message } = log.at(-1);
		expect(headers).toMatchObject({ Authorization: "Bearer x", "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/call", "Mcp-Param-Region": "eu" });
		expect(headers["Mcp-Name"]).toBe(`=?base64?${Buffer.from("né").toString("base64")}?=`);
		expect(message.params._meta["io.modelcontextprotocol/protocolVersion"]).toBe(MODERN);
		expect(log.some(({ message: m }) => m.method === "initialize")).toBe(false);
	});

	test("a legacy server: handshake, session, pages of tools", async () => {
		const log = [];
		const client = createMcpClient({ url: URL_, via: "browser", send: legacyServer(log) });
		expect(await client.connect()).toMatchObject({ name: "Shop", version: LEGACY[0] });
		expect((await client.listTools()).map((t) => t.name)).toEqual(["a", "b"]);
		expect(log.map((l) => l.method)).toEqual(["server/discover", "initialize", "notifications/initialized", "tools/list", "tools/list"]);
		const last = log.at(-1);
		expect(last.headers).toMatchObject({ "Mcp-Session-Id": "s1", "MCP-Protocol-Version": LEGACY[0] });
		expect(last.headers["Mcp-Method"]).toBeUndefined();
		expect(last.params._meta).toBeUndefined();
	});

	test("the version header is left out for servers that don't know it", async () => {
		const log = [];
		const client = createMcpClient({ url: URL_, via: "browser", send: legacyServer(log, { version: "2025-03-26" }) });
		await client.connect();
		await client.listTools();
		expect(log.at(-1).headers).not.toHaveProperty("MCP-Protocol-Version");
	});

	test("a session that ended is opened again, once", async () => {
		let sessions = 0;
		const send = async ({ headers, message }) => {
			if (message.method === "server/discover") return http(404);
			if (message.method === "initialize") return reply(message, { protocolVersion: LEGACY[0], capabilities: { tools: {} } }, [["mcp-session-id", `s${++sessions}`]]);
			if (message.method === "notifications/initialized") return http(202);
			return headers["Mcp-Session-Id"] === "s1" ? http(404) : reply(message, { tools: [{ name: "a" }] });
		};
		const client = createMcpClient({ url: URL_, via: "server", send });
		await client.connect();
		expect(await client.listTools()).toHaveLength(1);
		expect(sessions).toBe(2);
	});

	test("what goes wrong has a name", async () => {
		const connect = (send, via = "browser") => createMcpClient({ url: URL_, via, send }).connect();
		await expect(connect(async () => http(401, [["WWW-Authenticate", 'Bearer resource_metadata="https://a.test/x", scope="a b"']])))
			.rejects.toMatchObject({ code: "auth", challenge: { resource_metadata: "https://a.test/x", scope: "a b" } });
		await expect(connect(async () => http(403))).rejects.toMatchObject({ code: "forbidden" });
		await expect(connect(async () => http(404))).rejects.toMatchObject({ code: "status", status: 404 });
		await expect(connect(async () => http(200))).rejects.toMatchObject({ code: "notMcp" });
		await expect(connect(async ({ message }) => refuse(message, 400, -32022, "no", { supported: ["2030-01-01"] }))).rejects.toMatchObject({ code: "version" });
		await expect(connect(async ({ message }) => (message.method === "initialize" ? reply(message, { protocolVersion: "1999" }) : http(400)))).rejects.toMatchObject({ code: "version" });
		// refused by the first request already: no second try
		const send = jest.fn(async () => { throw Object.assign(new Error(), { code: "tooManyRequests" }); });
		await expect(connect(send, "server")).rejects.toMatchObject({ code: "tooManyRequests" });
		expect(send).toHaveBeenCalledTimes(1);
	});

	test("a session id the browser can't read", async () => {
		const send = async ({ message }) => {
			if (message.method === "server/discover") throw Object.assign(new Error(), { code: "network" });
			if (message.method === "initialize") return reply(message, { protocolVersion: LEGACY[0], capabilities: { tools: {} } });
			return http(400);
		};
		const client = createMcpClient({ url: URL_, via: "browser", send });
		await client.connect();
		await expect(client.listTools()).rejects.toMatchObject({ code: "sessionHidden" });
	});

	test("failures of a tool", async () => {
		const results = [{ isError: true, content: [{ type: "text", text: "bad id" }] }, { resultType: "input_required" }];
		const client = createMcpClient({ url: URL_, via: "server", send: async ({ message }) =>
			(message.method === "server/discover" ? reply(message, { supportedVersions: [MODERN], capabilities: {} }) : reply(message, results.shift())) });
		await client.connect();
		await expect(client.callTool({ name: "t" }, {})).rejects.toMatchObject({ code: "toolError", message: "bad id" });
		await expect(client.callTool({ name: "t" }, {})).rejects.toMatchObject({ code: "inputRequired" });
	});

	test("headers", () => {
		expect(parseChallenge('Bearer error="insufficient_scope", scope=files:read, error_description="a \\"b\\""')).toEqual({ error: "insufficient_scope", scope: "files:read", error_description: 'a "b"' });
		expect(headerValue("a b")).toBe("a b");
		expect(headerValue(42)).toBe("42");
		expect(headerValue("a\nb")).toMatch(/^=\?base64\?/);
	});
});

describe("arguments", () => {
	const tool = { name: "t", inputSchema: {
		$defs: { Status: { type: "string", enum: ["open", "closed"] } },
		required: ["q"],
		properties: {
			limit: { type: "integer", default: 10 }, status: { $ref: "#/$defs/Status" }, q: { type: "string", description: "Text" },
			max: { anyOf: [{ type: "number" }, { type: "null" }] }, on: { type: ["boolean", "null"] }, tags: { type: "array" }, any: true,
		},
	} };
	test("fields: the required ones first", () => {
		expect(argumentFields(tool).map((f) => [f.name, f.kind, f.initial])).toEqual([
			["q", "text", ""], ["limit", "integer", "10"], ["status", "choice", ""], ["max", "number", ""], ["on", "boolean", ""], ["tags", "json", ""], ["any", "json", ""],
		]);
		expect(argumentFields({ name: "x" })).toEqual([]);
	});
	test("values", () => {
		const fields = argumentFields(tool);
		expect(buildArguments(fields, { q: " a ", limit: "5", status: '"open"', on: "false", tags: "[1]" })).toEqual({ args: { q: " a ", limit: 5, status: "open", on: false, tags: [1] }, errors: {} });
		expect(buildArguments(fields, { limit: "1.5", max: "x", tags: "[" }).errors).toEqual({ q: "required", limit: "integer", max: "number", tags: "json" });
	});
	test("only the server can say that a tool changes nothing", () => {
		expect(isReadOnly({ annotations: { readOnlyHint: true } })).toBe(true);
		expect(isReadOnly({ name: "list_things" })).toBe(false);
	});
});

describe("data of a result", () => {
	const text = (...texts) => ({ content: texts.map((t) => ({ type: "text", text: t })) });
	test.each([
		["JSON", '[{"a":1}]', [{ a: 1 }]],
		["JSON twice", JSON.stringify('[{"a":1}]'), [{ a: 1 }]],
		["a block", 'Here:\n```json\n{"a":[{"b":1}]}\n```\nDone.', { a: [{ b: 1 }] }],
		["after a sentence", 'Found 1 item: [{"a":1}]. Bye', [{ a: 1 }]],
		["one per line", '{"a":1}\n{"a":2}', [{ a: 1 }, { a: 2 }]],
		["a Markdown table", "| Name | Age |\n|---|:-:|\n| A\\|B | 3 |\n| C | |", [{ Name: "A|B", Age: "3" }, { Name: "C", Age: null }]],
		["a sentence", "Nothing [1] found", undefined],
	])("%s", (_, given, expected) => expect(dataInText(given)).toEqual(expected));

	test("structured content first, one text per item, wrapped text, CSV", () => {
		expect(resultData({ structuredContent: { items: [{ a: 1 }] }, ...text("[]") }).json).toEqual({ items: [{ a: 1 }] });
		expect(resultData(text('{"a":1}', '{"a":2}')).json).toEqual([{ a: 1 }, { a: 2 }]);
		expect(resultData({ structuredContent: { result: '[{"a":1}]' } }).json).toEqual({ result: [{ a: 1 }] });
		expect(resultData(text("hello"))).toEqual({ json: undefined, text: "hello" });
		expect(resultData({ content: [{ type: "resource", resource: { mimeType: "text/csv", text: "id,name\n007,A\n008,B\n" } }] }).json).toEqual([{ id: "007", name: "A" }, { id: "008", name: "B" }]);
	});
	test("a reply can be one row", () => {
		expect(rowSources({ id: 1, name: "a" })).toEqual([{ path: [], count: 1, single: true }]);
		expect(rowSources({ items: [{ a: 1 }] })).toEqual([{ path: ["items"], count: 1 }, { path: [], count: 1, single: true }]);
		expect(rowSources("x")).toEqual([]);
	});
});

describe("pages of a tool", () => {
	const fields = argumentFields({ inputSchema: { properties: { page: { type: "integer" }, cursor: { type: "string" }, limit: { type: "integer" } } } });
	const list = { path: ["items"], count: 2 };
	test("found from the reply and the arguments of the tool", () => {
		expect(detectToolPaging({ json: { items: [{}], nextCursor: "x" }, fields, args: {}, list })).toEqual({ type: "cursor", param: "cursor", path: ["nextCursor"] });
		expect(detectToolPaging({ json: { items: [{}] }, fields, args: { page: 3 }, list })).toEqual({ type: "page", param: "page", start: 3 });
		expect(detectToolPaging({ json: { items: [{}] }, fields, args: {}, list })).toEqual({ type: "page", param: "page", start: 1, guess: true });
		// nothing to send the cursor in
		expect(detectToolPaging({ json: { items: [{}], nextCursor: "x" }, fields: [], args: {}, list })).toEqual({ type: "none" });
	});
	test("every page is read, the number sent as a number", async () => {
		const seen = [];
		const paging = { type: "page", param: "page", start: 1 };
		const done = await fetchAll({ paging, ...toolPages({ args: { limit: 2 }, fields, paging, list, call: async (args) => {
			seen.push(args);
			return { structuredContent: { items: args.page < 3 ? [{ n: args.page }] : [] } };
		} }) });
		expect(done).toMatchObject({ stopped: "end", items: [{ n: 1 }, { n: 2 }] });
		expect(seen).toEqual([{ limit: 2, page: 1 }, { limit: 2, page: 2 }, { limit: 2, page: 3 }]);
	});
	test("a lost reply doesn't run the tool again, and the pages read are kept", async () => {
		let calls = 0;
		const errors = [];
		const paging = { type: "cursor", param: "cursor", path: ["next"] };
		const done = await fetchAll({ paging, ...toolPages({ args: {}, fields, paging, list, onError: (e) => errors.push(e.code), call: async ({ cursor }) => {
			calls++;
			if (cursor) throw Object.assign(new Error("x"), { code: "network" });
			return { structuredContent: { items: [{ n: 1 }], next: "b" } };
		} }) });
		expect(done).toMatchObject({ stopped: "error", error: { code: "lost", page: 2 }, items: [{ n: 1 }] });
		expect([calls, errors]).toEqual([2, ["network"]]);
	});
	test("one object is one row", async () => {
		const single = { path: [], count: 1, single: true };
		const paging = { type: "none" };
		expect((await fetchAll({ paging, ...toolPages({ args: {}, fields, paging, list: single, call: async () => ({ structuredContent: { a: 1 } }) }) })).items).toEqual([{ a: 1 }]);
	});
});
