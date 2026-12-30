// For the tests: a database in memory for the calls these files make, and an MCP server behind fetchPublic.

const matches = (row, where) => Object.entries(where).every(([key, wanted]) => {
	if (key === "OR") return wanted.some((w) => matches(row, w));
	const value = row[key];
	if (wanted === null || typeof wanted !== "object" || wanted instanceof Date) return (value ?? null) === wanted;
	return (!("lt" in wanted) || (value !== null && value < wanted.lt)) && (!("gt" in wanted) || (value !== null && value > wanted.gt));
});

export function fakePrisma() {
	const db = { users: [], automations: [], mappings: [] };
	const table = (name) => ({
		findFirst: async ({ where, include }) => {
			const row = db[name].find((r) => matches(r, where));
			return row ? { ...row, ...(include?.user && { user: { ...db.users.find((u) => u.id === row.userId) } }) } : null;
		},
		findUnique: async ({ where }) => db[name].find((r) => matches(r, where)) ?? null,
		findMany: async ({ where }) => db[name].filter((r) => matches(r, where)),
		count: async ({ where }) => db[name].filter((r) => matches(r, where)).length,
		create: async ({ data }) => {
			const row = {
				status: "active", leaseId: null, leaseUntil: null, attempts: 0, failures: 0,
				lastRunAt: null, lastRows: null, lastError: null, lastDetail: null, ...data,
			};
			db[name].push(row);
			return row;
		},
		updateMany: async ({ where, data }) => {
			const rows = db[name].filter((r) => matches(r, where));
			rows.forEach((r) => Object.assign(r, data));
			return { count: rows.length };
		},
		deleteMany: async ({ where }) => {
			const before = db[name].length;
			db[name] = db[name].filter((r) => !matches(r, where));
			return { count: before - db[name].length };
		},
	});
	const prisma = { db, user: table("users"), automation: table("automations"), mapping: table("mappings"), $queryRaw: async () => [] };
	prisma.$transaction = (work) => work(prisma);
	return prisma;
}

const json = (status, value, headers = {}) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json", ...headers } });

/**
 * An MCP server of the 2025-06-18 kind, with one tool that reads pages of 2 orders.
 * state: { key, token?, refresh?, tool: changes to the tool, count, calls, fail }: what it accepts, and what it was asked
 */
export function fakeServer(state) {
	const tool = () => ({
		name: "list_orders", annotations: { readOnlyHint: true },
		inputSchema: { type: "object", properties: { city: { type: "string" }, cursor: { type: "string" } } }, ...state.tool,
	});
	return async (url, { method, headers, body }) => {
		if (String(url) === "https://auth.example.com/token") {
			const form = new URLSearchParams(body);
			state.calls.push(`refresh ${form.get("refresh_token")}`);
			if (form.get("refresh_token") !== state.refresh) return json(400, { error: "invalid_grant" });
			state.refresh = `${state.refresh}+`;
			state.key = `Bearer ${state.refresh}-access`;
			return json(200, { access_token: `${state.refresh}-access`, refresh_token: state.refresh, token_type: "Bearer" });
		}
		if (method === "DELETE") return new Response(null, { status: 204 });
		const message = JSON.parse(body);
		if (state.key && headers.Authorization !== state.key) return json(401, {}, { "WWW-Authenticate": 'Bearer scope="read"' });
		if (message.method === "server/discover") return json(404, { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "no" } });
		if (message.method === "initialize") {
			return json(200, { jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "Shop" } } });
		}
		if (message.id === undefined) return new Response(null, { status: 202 });
		if (message.method === "tools/list") return json(200, { jsonrpc: "2.0", id: message.id, result: { tools: [tool()] } });
		state.calls.push(message.params.arguments);
		if (state.fail) return json(200, { jsonrpc: "2.0", id: message.id, result: { isError: true, content: [{ type: "text", text: state.fail }] } });
		const from = Number(message.params.arguments.cursor ?? 0);
		const orders = Array.from({ length: state.count ?? 5 }, (_, i) => ({ id: i + 1, city: "Fès", total: i * 1.5 }));
		const page = { orders: orders.slice(from, from + 2), ...(from + 2 < orders.length && { nextCursor: String(from + 2) }) };
		// the reply comes as an event stream that the server never ends
		const text = `data: ${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify(page) }] } })}\n\n`;
		return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(text)) }), { headers: { "Content-Type": "text/event-stream" } });
	};
}

export const recipe = {
	version: 1, url: "https://mcp.example.com/mcp", source: { kind: "tool", name: "list_orders" }, args: { city: "Fès" },
	paging: { type: "cursor", param: "cursor", path: ["nextCursor"] }, maxPages: 50, list: { path: ["orders"] },
	table: { name: "orders", rowsFrom: "", columns: [["id", "integer"], ["city", "string"], ["total", "float"]].map(([name, type]) => ({ name, type, key: name === "id", source: { kind: "field", path: name } })) },
	destination: { kind: "file", mode: "replace", format: "xlsx", name: "orders.xlsx" },
};

export const ENV = {
	AUTOMATION_KEY: "ab".repeat(32), SMTP_HOST: "smtp.test", SMTP_FROM: "XLSX <bot@example.com>", APP_URL: "https://x.test", JWT_SECRET: "test-secret", CRON_SECRET: "a-long-enough-cron-secret",
};
