// Writing rows in the PostgreSQL database of a user. The connection is given with each request: it is never kept, logged,
// or repeated in an error. The host is reached under the rules of ssrf.js, always encrypted.
// The modes and the errors are those of utils/sqliteFile.js.
import net from "node:net";
import { X509Certificate } from "node:crypto";
import pg from "pg";
import { COLUMN_TYPES } from "../utils/dbMapping";
import { MODES, sqlScript } from "../utils/dbTargets";
import { PG_MAX_ROWS, PG_NAME_BYTES, connectionProblem } from "../utils/mcp/postgres";
import { mapSqlType } from "../utils/sqlParser";
import { checkedLookup, publicAddresses } from "./ssrf";

const CONNECT_MS = 10_000;
const STATEMENT_MS = 30_000;
const LOCK_MS = 10_000;
const LIST_MS = 25_000;
const WRITE_MS = 90_000;
const MAX_READ = 20 * 1024 * 1024; // what a server may answer
const MAX_TABLES = 500;
const MAX_COLUMNS = 500;
const BATCH = 500;
const MAX_PARAMS = 65_535; // of one statement

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
const TLS_CODES = /^(CERT_|ERR_TLS|ERR_SSL|ERR_OSSL|EPROTO|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|HOSTNAME_)/;
const isRefusal = (e) => e instanceof pg.DatabaseError;

/** What went wrong, in words that hold nothing of the connection but its answer. */
function explain(e, { password }, connected) {
	if (isRefusal(e)) {
		let said = [e.message, e.detail].filter(Boolean).join("\n").slice(0, 2000);
		if (password.length > 5) said = said.split(password).join("•••");
		const code = { "28P01": "login", 28000: "login", "3D000": "noDatabase", 57014: "timeout", "55P03": "tableBusy" }[e.code] ?? "sql";
		return failure(code, { message: said, ...(e.row && { row: e.row }) });
	}
	if (["privateAddress", "dnsFailed", "timeout", "unknown", "tooOld", "tableTaken", "tableGone", "noTls"].includes(e.code)) return e;
	if (/does not support SSL/.test(e.message)) return failure("noTls");
	if (TLS_CODES.test(e.code ?? "")) return failure("certificate");
	return failure(connected ? "lost" : "unreachable");
}

/**
 * Connects, does the work in one transaction, and always closes. work(query) gets a function that runs one statement.
 * checkHost, lookup: only changed by the tests, which use a database on this machine
 */
async function withDatabase(connection, { ms, readOnly = false, checkHost = publicAddresses, lookup = checkedLookup }, work) {
	const wrong = connectionProblem(connection);
	if (wrong) throw failure("connection", { field: wrong });
	const { user, password, database, ca = "", verify } = connection;
	const host = connection.host.replace(/^\[|\]$/g, "");
	if (ca.trim()) {
		try {
			new X509Certificate(ca);
		} catch {
			throw failure("connection", { field: "ca" });
		}
	}

	let socket;
	const client = new pg.Client({
		host, port: Number(connection.port), user, password, database,
		ssl: verify === false ? { rejectUnauthorized: false } : { rejectUnauthorized: true, ...(ca.trim() && { ca }) },
		connectionTimeoutMillis: CONNECT_MS,
		// said here, or pg would read the variables of this server
		sslnegotiation: "postgres", application_name: "MCP Data Kit", client_encoding: "UTF8",
		stream: () => {
			socket = new net.Socket();
			const connect = socket.connect.bind(socket);
			// the address that is checked is the one connected to
			socket.connect = (port, name) => connect({ port, host: name, lookup, autoSelectFamily: true });
			return socket;
		},
	});
	client.connectionParameters.options = undefined; // PGOPTIONS
	client.connectionParameters.replication = undefined; // PGREPLICATION
	client.on("error", () => {}); // a lost connection is seen by the statement that is running

	let connected = false;
	let stopped = null;
	const stop = (code) => {
		stopped ??= failure(code);
		client.connection.stream.destroy();
		socket.destroy();
	};
	const started = Date.now();
	const watch = setInterval(() => {
		if (Date.now() - started > ms) stop("timeout");
		else if (socket.bytesRead > MAX_READ) stop("lost");
	}, 200);
	let committing = false;
	try {
		await checkHost(host); // an address written as numbers is connected to without a lookup
		await client.connect();
		connected = true;
		const query = (text, values) => client.query(text, values);
		await query("BEGIN");
		await query(`SET LOCAL statement_timeout = ${STATEMENT_MS}; SET LOCAL lock_timeout = ${LOCK_MS}; SET LOCAL idle_in_transaction_session_timeout = ${STATEMENT_MS}`);
		if (readOnly) await query("SET TRANSACTION READ ONLY");
		const result = await work(query);
		if (!readOnly) await query("SET CONSTRAINTS ALL IMMEDIATE"); // refusals come before the end
		committing = true;
		const { command } = await query("COMMIT");
		if (command !== "COMMIT") throw failure("lost");
		return result;
	} catch (e) {
		// the end was asked for and no answer came: nobody can tell from here
		if (committing && !readOnly && !isRefusal(e) && e.code !== "lost") throw failure("unknown");
		throw explain(stopped ?? e, connection, connected);
	} finally {
		clearInterval(watch);
		// closing without COMMIT undoes everything
		let timer;
		await Promise.race([client.end().catch(() => {}), new Promise((done) => { timer = setTimeout(done, 1000); })]);
		clearTimeout(timer);
		client.connection.stream.destroy();
		socket?.destroy();
	}
}

async function serverVersion(query) {
	const { rows: [{ version }] } = await query("SELECT current_setting('server_version_num')::int AS version");
	if (version < 100000) throw failure("tooOld");
	return version;
}

function typeOf({ type, category, kind }) {
	if (category === "A") return "json"; // a list
	if (kind !== "b" && kind !== "d") return "string";
	if (/^bit/.test(type)) return "string";
	if (/^interval/.test(type)) return "text";
	return mapSqlType(type).type;
}

/** The columns of some tables: oid -> columns. Computed ones, and those the user may not fill, are left out. */
async function readColumns(query, oids, version) {
	const { rows } = await query(`
		SELECT a.attrelid::text AS oid, a.attname::text AS name, t.typcategory::text AS category, t.typtype::text AS kind,
			pg_catalog.format_type(CASE WHEN t.typtype = 'd' THEN t.typbasetype ELSE a.atttypid END, NULL) AS type,
			a.attnotnull AS filled, a.atthasdef AS has_default, a.attidentity <> '' AS identity,
			COALESCE(pg_catalog.pg_get_expr(d.adbin, d.adrelid) LIKE 'nextval(%', false) AS numbered
		FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
		LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
		WHERE a.attrelid = ANY($1::oid[]) AND a.attnum > 0 AND NOT a.attisdropped
			${version >= 120000 ? "AND a.attgenerated = ''" : ""}
			AND pg_catalog.has_column_privilege(a.attrelid, a.attnum, 'INSERT')
		ORDER BY a.attrelid, a.attnum`, [oids]);
	// the primary key, or else the first unique constraint that ON CONFLICT can use
	const { rows: indexes } = await query(`
		SELECT i.indrelid::text AS oid, json_agg(a.attname::text ORDER BY k.n) AS names
		FROM pg_catalog.pg_index i
		CROSS JOIN LATERAL pg_catalog.unnest(pg_catalog.string_to_array(i.indkey::text, ' ')::int[]) WITH ORDINALITY AS k(attnum, n)
		JOIN pg_catalog.pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
		WHERE i.indrelid = ANY($1::oid[]) AND i.indisunique AND i.indisvalid AND i.indimmediate
			AND i.indpred IS NULL AND i.indexprs IS NULL AND k.n <= i.${version >= 110000 ? "indnkeyatts" : "indnatts"}
		GROUP BY i.indrelid, i.indexrelid, i.indisprimary
		ORDER BY i.indisprimary DESC, i.indexrelid`, [oids]);
	const keys = new Map();
	for (const { oid, names } of indexes) if (!keys.has(oid)) keys.set(oid, names);
	const tables = new Map(oids.map((oid) => [oid, []]));
	for (const c of rows) {
		tables.get(c.oid).push({
			name: c.name,
			type: typeOf(c),
			key: keys.get(c.oid)?.includes(c.name) ?? false,
			automatic: c.identity || c.numbered,
			required: c.filled && !c.has_default && !c.identity,
			sqlType: c.type,
			list: c.category === "A",
		});
	}
	return tables;
}

/**
 * The tables rows can be added to, and the schemas a table can be created in.
 * @returns {Promise<{ tables: { schema, name, columns: { name, type, key, automatic, required }[] }[], schemas: string[], cut: boolean }>}
 * @throws {{ code }} "connection" (with field), "privateAddress", "dnsFailed", "unreachable", "noTls", "certificate", "login",
 *   "noDatabase", "timeout", "lost", "tooOld", "sql" (with message)
 */
export const listTables = (connection, options) => withDatabase(connection, { ms: LIST_MS, readOnly: true, ...options }, async (query) => {
	const version = await serverVersion(query);
	const { rows: found } = await query(`
		SELECT c.oid::text AS oid, n.nspname::text AS schema, c.relname::text AS name
		FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'
			AND pg_catalog.has_schema_privilege(n.oid, 'USAGE') AND pg_catalog.has_any_column_privilege(c.oid, 'INSERT')
		ORDER BY n.nspname <> 'public', n.nspname, c.relname
		LIMIT ${MAX_TABLES + 1}`);
	const kept = found.slice(0, MAX_TABLES);
	const columns = await readColumns(query, kept.map((t) => t.oid), version);
	const { rows: schemas } = await query(`
		SELECT nspname::text AS name FROM pg_catalog.pg_namespace
		WHERE nspname <> 'information_schema' AND nspname NOT LIKE 'pg\\_%' AND pg_catalog.has_schema_privilege(oid, 'CREATE')
			AND pg_catalog.has_schema_privilege(oid, 'USAGE')
		ORDER BY nspname <> 'public', nspname LIMIT ${MAX_TABLES}`);
	return {
		tables: kept.map(({ oid, schema, name }) => ({ schema, name, columns: columns.get(oid).map(({ sqlType, list, ...c }) => c) })),
		schemas: schemas.map((s) => s.name),
		cut: found.length > MAX_TABLES,
	};
});

const isName = (v) => typeof v === "string" && v.trim() !== "" && !v.includes("\0");

/** What is wrong with a writing sent by the page: "invalidData"|"nameTooLong"|"tooManyRows", or null. */
export function writingProblem({ schema, name, columns, rows, mode, create } = {}) {
	if (!isName(schema) || !isName(name) || !MODES.includes(mode) || typeof create !== "boolean") return "invalidData";
	if (!Array.isArray(columns) || columns.length === 0 || columns.length > MAX_COLUMNS || !Array.isArray(rows)) return "invalidData";
	if (!columns.every((c) => isName(c?.name) && COLUMN_TYPES.includes(c.type) && typeof c.key === "boolean")) return "invalidData";
	if (new Set(columns.map((c) => c.name)).size < columns.length) return "invalidData";
	if (mode !== "insert" && !columns.some((c) => c.key)) return "invalidData";
	if (rows.length > PG_MAX_ROWS) return "tooManyRows";
	if (!rows.every((r) => Array.isArray(r) && r.length === columns.length)) return "invalidData";
	if (create && [name, ...columns.map((c) => c.name)].some((n) => Buffer.byteLength(n) > PG_NAME_BYTES)) return "nameTooLong";
	return null;
}

const isJsonText = (text) => {
	if (!/^\s*[[{]/.test(text)) return false;
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
};

/** A value as pg sends it: it makes a list of PostgreSQL out of an array, which is only right for a column of that type. */
function bind(value, column) {
	if (value === null || value === undefined) return null;
	if (column.list) return Array.isArray(value) ? value : typeof value === "string" ? value : [value];
	if (/^jsonb?$/.test(column.sqlType)) return typeof value === "string" && isJsonText(value) ? value : JSON.stringify(value);
	return typeof value === "object" ? JSON.stringify(value) : value;
}

// refusals that come from the values of a row, and not from the statement
const ABOUT_A_ROW = /^(2[0-3]|44|P0)/;

/**
 * Adds rows to a table, all of them or none.
 * @param {{ schema, name, columns: { name, type, key }[], rows: any[][], mode: "insert"|"upsert"|"skip", create: boolean }} writing
 *   checked with writingProblem. columns: those that are written, the others get their default value
 * @returns {Promise<{ added: number, left: number, updated: number, either: number }>} either: added or updated, in a partitioned
 *   table: PostgreSQL doesn't tell which there
 * @throws {{ code }} those of listTables, or "sql" (with message, and the row from 1), "tableTaken", "tableGone", "tableBusy";
 *   "unknown" when the connection was lost at the very end. Nothing is kept with any other code.
 */
export const writePostgres = (connection, { schema, name, columns, rows, mode, create }, options) => withDatabase(connection, { ms: WRITE_MS, ...options }, async (query) => {
	const version = await serverVersion(query);
	const find = async () => (await query(
		"SELECT c.oid::text AS oid, c.relkind::text AS kind FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = $2",
		[schema, name])).rows[0];
	const target = `${quote(schema)}.${quote(name)}`;
	const before = await find();
	if (create) {
		if (before) throw failure("tableTaken");
		// VARCHAR(255) comes from the first rows: a longer text further down has its place too
		const wide = columns.map((c, i) => (c.type === "string" && rows.some((r) => String(r[i] ?? "").length > 255) ? { ...c, type: "text" } : c));
		const script = sqlScript([{ table: { name, columns: wide, rowsFrom: "" }, rows: [] }], "postgres", { transaction: false });
		// sqlScript trims the schema it is given, and names may have spaces
		await query(script.replace(`CREATE TABLE IF NOT EXISTS ${quote(name)}`, () => `CREATE TABLE ${target}`));
	} else if (!before || !["r", "p"].includes(before.kind)) throw failure("tableGone");

	const { oid } = create ? await find() : before;
	const known = new Map((await readColumns(query, [oid], version)).get(oid).map((c) => [c.name, c]));
	if (columns.some((c) => !known.has(c.name))) throw failure("tableGone");
	const real = columns.map((c) => known.get(c.name));

	const keys = columns.map((c, i) => (c.key ? i : -1)).filter((i) => i >= 0);
	const others = columns.filter((c) => !c.key);
	const updates = mode === "upsert" && others.length > 0;
	const tells = updates && before?.kind !== "p";
	const conflict = mode === "insert" ? "" : ` ON CONFLICT (${keys.map((i) => quote(columns[i].name)).join(", ")}) DO ${updates
		// xmax: 0 on a row that was not there
		? `UPDATE SET ${others.map((c) => `${quote(c.name)} = excluded.${quote(c.name)}`).join(", ")}${tells ? " RETURNING (xmax = 0) AS added" : ""}`
		: "NOTHING"}`;
	const into = `INSERT INTO ${target} (${columns.map((c) => quote(c.name)).join(", ")}) VALUES `;
	let added = 0;
	let updated = 0;
	let either = 0;

	const send = async (batch, first) => {
		await query("SAVEPOINT xlsx_rows");
		let n = 0;
		const places = batch.map((row) => `(${row.map(() => `$${++n}`).join(", ")})`).join(", ");
		let done;
		try {
			done = await query(into + places + conflict, batch.flatMap((row) => row.map((v, i) => bind(v, real[i]))));
		} catch (e) {
			if (!isRefusal(e) || !ABOUT_A_ROW.test(e.code)) throw e;
			if (batch.length === 1) throw Object.assign(e, { row: first });
			// which row? those before it are sent again, then the half that holds it
			await query("ROLLBACK TO SAVEPOINT xlsx_rows; RELEASE SAVEPOINT xlsx_rows");
			const half = batch.length >> 1;
			await send(batch.slice(0, half), first);
			await send(batch.slice(half), first + half);
			return;
		}
		await query("RELEASE SAVEPOINT xlsx_rows");
		if (updates && !tells) {
			either += done.rowCount;
			return;
		}
		const fresh = tells ? done.rows.filter((r) => r.added).length : done.rowCount;
		added += fresh;
		updated += done.rowCount - fresh;
	};

	const size = Math.min(BATCH, Math.floor(MAX_PARAMS / columns.length));
	let batch = [];
	let seen = new Set();
	let first = 1;
	for (const row of rows) {
		// one statement can't change a row twice: the last one wins, as if they came one by one
		const key = updates ? JSON.stringify(keys.map((i) => row[i])) : null;
		if (batch.length === size || (key !== null && seen.has(key))) {
			await send(batch, first);
			first += batch.length;
			batch = [];
			seen = new Set();
		}
		batch.push(row);
		if (key !== null) seen.add(key);
	}
	if (batch.length) await send(batch, first);
	return { added, updated, either, left: rows.length - added - updated - either };
});
