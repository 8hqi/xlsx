import { getCurrentUser } from "@/lib/auth";
import { listTables, writePostgres } from "@/lib/pgWrite";
import { PG_MAX_BYTES } from "@/utils/mcp/postgres";
import { POST as tables } from "./tables/route";
import { POST as write } from "./write/route";

jest.mock("@/lib/auth", () => ({ getCurrentUser: jest.fn(), unauthorized: () => Response.json({ code: "unauthorized" }, { status: 401 }) }));
jest.mock("@/lib/pgWrite", () => ({ ...jest.requireActual("@/lib/pgWrite"), listTables: jest.fn(), writePostgres: jest.fn() }));

const connection = { host: "db.example.com", port: "5432", database: "d", user: "u", password: "hunter2-secret" };
const writing = { schema: "public", name: "t", columns: [{ name: "id", type: "integer", key: true }], rows: [[1]], mode: "insert", create: false };
const post = (body) => new Request("http://localhost/x", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
let id = 0;
let logged;
beforeEach(() => {
	jest.resetAllMocks();
	getCurrentUser.mockResolvedValue({ id: ++id });
	logged = jest.spyOn(console, "error").mockImplementation(() => {});
});

test("signed out: nothing is tried", async () => {
	getCurrentUser.mockResolvedValue(null);
	expect((await tables(post({ connection }))).status).toBe(401);
	expect((await write(post({ connection, ...writing }))).status).toBe(401);
	expect(listTables).not.toHaveBeenCalled();
	expect(writePostgres).not.toHaveBeenCalled();
});

test("writes what was checked", async () => {
	writePostgres.mockResolvedValue({ added: 1, updated: 0, left: 0, either: 0 });
	expect(await (await write(post({ connection, ...writing }))).json()).toMatchObject({ added: 1 });
	expect(writePostgres).toHaveBeenCalledWith(connection, writing);
});

test("a wrong or too large request", async () => {
	expect(await (await write(post("{"))).json()).toEqual({ code: "invalidData" });
	expect(await (await write(post("null"))).json()).toEqual({ code: "invalidData" });
	expect(await (await write(post({ connection, ...writing, mode: "x" }))).json()).toEqual({ code: "invalidData" });
	const big = await write(post(`"${"a".repeat(PG_MAX_BYTES)}"`));
	expect([big.status, await big.json()]).toEqual([413, { code: "tooLarge" }]);
	expect(writePostgres).not.toHaveBeenCalled();
});

test("errors: the words of the database are given, and nothing about the connection is logged", async () => {
	writePostgres.mockRejectedValueOnce(Object.assign(new Error("duplicate key"), { code: "sql", row: 3 }));
	expect(await (await write(post({ connection, ...writing }))).json()).toEqual({ code: "sql", row: 3, message: "duplicate key" });
	listTables.mockRejectedValueOnce(Object.assign(new Error("boom hunter2-secret"), { config: connection }));
	const response = await tables(post({ connection }));
	expect([response.status, await response.json()]).toEqual([500, { code: "failed" }]);
	expect(JSON.stringify(logged.mock.calls)).not.toContain("hunter2");
});

test("limited for each user", async () => {
	listTables.mockResolvedValue({ tables: [], schemas: [], cut: false });
	getCurrentUser.mockResolvedValue({ id: "one" });
	for (let i = 0; i < 40; i++) expect((await tables(post({ connection }))).status).toBe(200);
	expect((await tables(post({ connection }))).status).toBe(429);
});
