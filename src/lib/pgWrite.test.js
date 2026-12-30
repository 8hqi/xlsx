import fs from "fs";
import net from "node:net";
import pg from "pg";
import { listTables, writePostgres, writingProblem } from "./pgWrite";
import { PG_MAX_ROWS, connectionProblem, parsePgUrl } from "../utils/mcp/postgres";

const CONNECTION = { host: "db.test", port: "5432", database: "d", user: "u", password: "p@ss" };
// localhost is refused in real life: the tests that need it leave the check out
const local = { checkHost: async () => {}, lookup: (h, o, done) => (o.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4)) };

test("a connection string is split into its fields", () => {
	expect(parsePgUrl(" postgresql://me:p%40ss@db.example.com:6543/shop?sslmode=disable ")).toEqual({ host: "db.example.com", port: "6543", database: "shop", user: "me", password: "p@ss" });
	expect(parsePgUrl("postgres://me:a@b/c#d@db.example.com/shop")).toMatchObject({ host: "db.example.com", port: "5432", password: "a@b/c#d", database: "shop" });
	expect(parsePgUrl("postgres://me@[2a00::1]:5433")).toMatchObject({ host: "[2a00::1]", port: "5433", database: "me", password: "" });
	expect(parsePgUrl("mysql://me:x@db/shop")).toBeNull();
	expect(parsePgUrl("db.example.com")).toBeNull();
});

test("fields that can't be used", () => {
	expect(connectionProblem(CONNECTION)).toBeNull();
	for (const host of ["", "/var/run/postgresql", "a b", "a,b", "a/b", "@x", 5]) expect(connectionProblem({ ...CONNECTION, host })).toBe("host");
	for (const port of ["", "0", "70000", "5432x"]) expect(connectionProblem({ ...CONNECTION, port })).toBe("port");
	expect(connectionProblem({ ...CONNECTION, password: "" })).toBe("password"); // or pg would look for one on the server
	expect(connectionProblem({ ...CONNECTION, ca: "hello" })).toBe("ca");
	expect(connectionProblem(undefined)).toBe("host");
});

test("a writing made by hand is refused", () => {
	const writing = { schema: "public", name: "t", columns: [{ name: "id", type: "integer", key: true }], rows: [[1]], mode: "insert", create: false };
	expect(writingProblem(writing)).toBeNull();
	for (const patch of [{ mode: "other" }, { rows: [[1, 2]] }, { rows: {} }, { columns: [] }, { columns: [{ name: "a", type: "x", key: false }] },
		{ columns: [writing.columns[0], writing.columns[0]], rows: [] }, { name: " " }, { create: "yes" }, { mode: "upsert", columns: [{ name: "a", type: "text", key: false }] }]) {
		expect(writingProblem({ ...writing, ...patch })).toBe("invalidData");
	}
	expect(writingProblem({ ...writing, rows: Array(PG_MAX_ROWS + 1).fill([1]) })).toBe("tooManyRows");
	expect(writingProblem({ ...writing, create: true, name: "é".repeat(32) })).toBe("nameTooLong");
	expect(writingProblem()).toBe("invalidData");
});

describe("what is reached", () => {
	let server, port, seen, sockets;
	beforeEach(async () => {
		seen = [];
		sockets = [];
		server = net.createServer((socket) => {
			socket.on("error", () => {});
			socket.on("data", (d) => { seen.push(d); socket.write("N"); });
		});
		server.on("connection", (socket) => sockets.push(socket));
		await new Promise((done) => server.listen(0, "127.0.0.1", done));
		port = server.address().port;
	});
	afterEach(() => new Promise((done) => {
		sockets.forEach((socket) => socket.destroy());
		server.close(done);
	}));

	test("this machine and private networks are refused, by name or by number", async () => {
		for (const host of ["localhost", "127.0.0.1", "[::1]", "10.0.0.5", "169.254.169.254", "::ffff:127.0.0.1"]) {
			await expect(listTables({ ...CONNECTION, host, port })).rejects.toMatchObject({ code: "privateAddress" });
		}
		expect(seen).toEqual([]);
	});

	test("a name that becomes private after the first check is not reached", async () => {
		// the check made by the connection itself is the real one
		await expect(listTables({ ...CONNECTION, host: "localhost", port }, { checkHost: async () => {} })).rejects.toMatchObject({ code: "privateAddress" });
		expect(seen).toEqual([]);
	});

	test("nothing is said to a server that doesn't encrypt, even without checking who it is", async () => {
		for (const verify of [true, false]) {
			await expect(listTables({ ...CONNECTION, port, verify }, local)).rejects.toMatchObject({ code: "noTls" });
		}
		expect(Buffer.concat(seen).length).toBe(16); // two requests for encryption: no name, no password
	});

	test("a server that never answers", async () => {
		server.removeAllListeners("connection");
		server.on("connection", (socket) => sockets.push(socket.on("error", () => {})));
		await expect(listTables({ ...CONNECTION, port }, { ...local, ms: 300 })).rejects.toMatchObject({ code: "timeout" });
	});
});

// A real server, made for the test, with a certificate for db.test: PG_TEST_PORT, PG_TEST_PASSWORD, PG_TEST_CA (a file).
// Everything in its public schema is erased.
const real = process.env.PG_TEST_PORT ? describe : describe.skip;
real("PostgreSQL", () => {
	const ca = process.env.PG_TEST_CA ? fs.readFileSync(process.env.PG_TEST_CA, "utf8") : "";
	const connection = { host: "db.test", port: process.env.PG_TEST_PORT, database: "postgres", user: "postgres", password: process.env.PG_TEST_PASSWORD, ca };
	const col = (name, type = "integer", key = false) => ({ name, type, key });
	const write = (writing, options) => writePostgres(connection, { schema: "public", mode: "insert", create: false, ...writing }, { ...local, ...options });
	let admin;
	const sql = async (text, values) => (await admin.query(text, values)).rows;
	beforeAll(async () => {
		admin = new pg.Client({ host: "127.0.0.1", port: connection.port, user: "postgres", password: connection.password, database: "postgres" });
		await admin.connect();
	});
	beforeEach(() => admin.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS "My ""shop" CASCADE; CREATE SCHEMA "My ""shop";
		CREATE TABLE client (id serial PRIMARY KEY, name varchar(10) NOT NULL, email text UNIQUE, tags text[], extra jsonb, seen timestamptz, shout text GENERATED ALWAYS AS (upper(name)) STORED);
		CREATE TABLE "My ""shop"."Odd "" table" ("a "" b" int, UNIQUE ("a "" b"));
		CREATE VIEW v AS SELECT 1 AS x`));
	afterAll(() => admin?.end());
	const closed = async () => {
		for (let i = 0; i < 20; i++) {
			if ((await sql("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = 'MCP Data Kit'"))[0].n === 0) return true;
			await new Promise((done) => setTimeout(done, 50));
		}
		return false;
	};

	test("the tables with their columns", async () => {
		const { tables, schemas, cut } = await listTables(connection, local);
		expect(tables.map((t) => [t.schema, t.name])).toEqual([["public", "client"], ['My "shop', 'Odd " table']]);
		expect(tables[0].columns).toEqual([
			{ name: "id", type: "integer", key: true, automatic: true, required: false },
			{ name: "name", type: "string", key: false, automatic: false, required: true },
			{ name: "email", type: "text", key: false, automatic: false, required: false },
			{ name: "tags", type: "json", key: false, automatic: false, required: false },
			{ name: "extra", type: "json", key: false, automatic: false, required: false },
			{ name: "seen", type: "datetime", key: false, automatic: false, required: false },
		]);
		expect(tables[1].columns[0]).toMatchObject({ name: 'a " b', key: true });
		expect(schemas).toEqual(["public", 'My "shop']);
		expect(cut).toBe(false);
		expect(await closed()).toBe(true);
	});

	test("the certificate, the password, the database", async () => {
		await expect(listTables({ ...connection, ca: "" }, local)).rejects.toMatchObject({ code: "certificate" });
		await expect(listTables({ ...connection, host: "other.test" }, local)).rejects.toMatchObject({ code: "certificate" });
		expect((await listTables({ ...connection, ca: "", verify: false }, local)).tables).toHaveLength(2);
		const wrong = await listTables({ ...connection, password: "not-this-one" }, local).catch((e) => e);
		expect(wrong.code).toBe("login");
		expect(JSON.stringify([wrong.message, wrong])).not.toContain("not-this-one");
		await expect(listTables({ ...connection, database: "nope" }, local)).rejects.toMatchObject({ code: "noDatabase" });
	});

	test("the settings of this server are not read", async () => {
		const before = { ...process.env };
		Object.assign(process.env, { PGOPTIONS: "-c search_path=nowhere -c nonsense=1", PGSSLMODE: "disable", PGPASSWORD: "wrong", PGHOST: "nowhere", PGAPPNAME: "leak", PGREPLICATION: "database" });
		try {
			expect((await listTables(connection, local)).tables).toHaveLength(2);
		} finally {
			process.env = before;
		}
	});

	test("rows are added, others are updated or left", async () => {
		const columns = [col("id", "integer", true), col("name", "string"), col("tags", "json"), col("extra", "json")];
		const rows = [[1, "O'Hara", ["a", 'b "c"'], ["x", 1]], [2, "=1+1", [], "text"], [3, "z", null, '{"k":1}']];
		expect(await write({ name: "client", columns, rows })).toEqual({ added: 3, updated: 0, either: 0, left: 0 });
		expect(await sql("SELECT id, name, tags, extra FROM client ORDER BY id")).toEqual([
			{ id: 1, name: "O'Hara", tags: ["a", 'b "c"'], extra: ["x", 1] }, { id: 2, name: "=1+1", tags: [], extra: "text" }, { id: 3, name: "z", tags: null, extra: { k: 1 } },
		]);
		const next = [[3, "new", null, null], [4, "one", null, null], [4, "two", null, null]];
		expect(await write({ name: "client", columns, rows: next, mode: "skip" })).toEqual({ added: 1, updated: 0, either: 0, left: 2 });
		expect(await write({ name: "client", columns, rows: [...next, [5, "five", null, null]], mode: "upsert" })).toEqual({ added: 1, updated: 3, either: 0, left: 0 });
		expect(await sql("SELECT name FROM client ORDER BY id")).toEqual(["O'Hara", "=1+1", "new", "two", "five"].map((name) => ({ name })));
	});

	test("the database numbers the rows, and fills what is left out", async () => {
		expect(await write({ name: "client", columns: [col("name", "string")], rows: [["a"], ["b"]] })).toMatchObject({ added: 2 });
		expect(await sql("SELECT id, name FROM client ORDER BY id")).toEqual([{ id: 1, name: "a" }, { id: 2, name: "b" }]);
	});

	test("one wrong row and nothing is written; its number is told", async () => {
		const columns = [col("id", "integer", true), col("name", "string")];
		const rows = Array.from({ length: 1300 }, (_, i) => [i + 1, "ok"]);
		rows[1207] = [1208, "much too long for it"];
		await expect(write({ name: "client", columns, rows })).rejects.toMatchObject({ code: "sql", row: 1208, message: expect.stringContaining("too long") });
		rows[1207] = [3, "again"];
		await expect(write({ name: "client", columns, rows })).rejects.toMatchObject({ code: "sql", row: 1208, message: expect.stringContaining("(id)=(3)") });
		expect(await sql("SELECT count(*)::int AS n FROM client")).toEqual([{ n: 0 }]);
		expect(await closed()).toBe(true);
	});

	test("a new table, with names that try to leave their quotes", async () => {
		const name = 'x"; DELETE FROM client; --$&';
		const columns = [col('id"', "bigint", true), col("txt", "string"), col("list", "json"), col("d", "date")];
		const rows = [["9007199254740993", "short", [1, { a: 2 }], "2024-02-29"], [2, "é".repeat(400), null, null]];
		expect(await write({ schema: 'My "shop', name, columns, rows, create: true })).toEqual({ added: 2, updated: 0, either: 0, left: 0 });
		const { tables } = await listTables(connection, local);
		expect(tables).toHaveLength(3);
		const made = tables.find((t) => t.name === name);
		expect(made.schema).toBe('My "shop');
		expect(made.columns.map((c) => [c.name, c.type, c.key])).toEqual([['id"', "bigint", true], ["txt", "text", false], ["list", "json", false], ["d", "date", false]]);
		expect(await sql(`SELECT "id""" AS id, list FROM "My ""shop"."${name.replace(/"/g, '""')}" ORDER BY d NULLS LAST`)).toEqual([{ id: "9007199254740993", list: [1, { a: 2 }] }, { id: "2", list: null }]);
	});

	test("a new table is not left behind by a refused row, and never takes the place of another", async () => {
		await expect(write({ name: "fresh", columns: [col("id", "integer", true)], rows: [[1], [1]], create: true })).rejects.toMatchObject({ code: "sql", row: 2 });
		expect(await sql("SELECT to_regclass('public.fresh') AS t")).toEqual([{ t: null }]);
		await expect(write({ name: "client", columns: [col("id")], rows: [], create: true })).rejects.toMatchObject({ code: "tableTaken" });
		await expect(write({ name: "gone", columns: [col("id")], rows: [[1]] })).rejects.toMatchObject({ code: "tableGone" });
		await expect(write({ name: "client", columns: [col("nope")], rows: [[1]] })).rejects.toMatchObject({ code: "tableGone" });
		await expect(write({ name: "v", columns: [col("x")], rows: [[1]] })).rejects.toMatchObject({ code: "tableGone" });
	});

	test("a rule checked at the end undoes everything too", async () => {
		await sql("CREATE TABLE child (id int PRIMARY KEY, client_id int REFERENCES client DEFERRABLE INITIALLY DEFERRED)");
		await expect(write({ name: "child", columns: [col("id", "integer", true), col("client_id")], rows: [[1, 99]] })).rejects.toMatchObject({ code: "sql" });
		expect(await sql("SELECT * FROM child")).toEqual([]);
	});

	test("a partitioned table, and more values than one statement takes", async () => {
		await admin.query("CREATE TABLE part (id int PRIMARY KEY, n int) PARTITION BY RANGE (id); CREATE TABLE part_1 PARTITION OF part DEFAULT");
		const rows = Array.from({ length: 1200 }, (_, i) => [i, 1]);
		expect(await write({ name: "part", columns: [col("id", "integer", true), col("n")], rows, mode: "upsert" })).toEqual({ added: 0, updated: 0, either: 1200, left: 0 });
		expect(await write({ name: "part", columns: [col("id", "integer", true), col("n")], rows, mode: "skip" })).toMatchObject({ added: 0, left: 1200 });
		const columns = Array.from({ length: 200 }, (_, i) => col(`c${i}`));
		expect(await write({ name: "wide", columns, rows: Array.from({ length: 600 }, () => columns.map((_, i) => i)), create: true })).toMatchObject({ added: 600 });
	});

	test("too slow: nothing is written", async () => {
		await admin.query("CREATE FUNCTION wait() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(2); RETURN NEW; END $$; CREATE TRIGGER w BEFORE INSERT ON client FOR EACH ROW EXECUTE FUNCTION wait()");
		await expect(write({ name: "client", columns: [col("name", "string")], rows: [["a"]] }, { ms: 600 })).rejects.toMatchObject({ code: "timeout" });
		await new Promise((done) => setTimeout(done, 2000));
		expect(await sql("SELECT count(*)::int AS n FROM client")).toEqual([{ n: 0 }]);
	});

	test("a user who may only fill one column of one table", async () => {
		await admin.query("DROP ROLE IF EXISTS guest; CREATE ROLE guest LOGIN PASSWORD 'g'; GRANT USAGE ON SCHEMA public TO guest; GRANT INSERT (name) ON client TO guest");
		const guest = { ...connection, user: "guest", password: "g" };
		const { tables, schemas } = await listTables(guest, local);
		expect(tables.map((t) => [t.name, t.columns.map((c) => c.name)])).toEqual([["client", ["name"]]]);
		expect(schemas).toEqual([]);
		await expect(writePostgres(guest, { schema: "public", name: "client", columns: [col("name", "string")], rows: [["a"]], mode: "insert", create: false }, local))
			.rejects.toMatchObject({ code: "sql", message: expect.stringContaining("client_id_seq") });
	});
});
