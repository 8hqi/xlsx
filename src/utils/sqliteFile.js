// A SQLite database file: its tables, and adding rows to one of them.
// `SQL` is the library (sql.js, SQLite compiled to WebAssembly), given by the caller: see loadSqlite in pickFile.js.
// The whole file is read in memory, changed there, and given back as bytes: a failure never leaves it half written.
import { sqlScript } from "./dbTargets";
import { mapSqlType } from "./sqlParser";
import { runAll } from "./steps";

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;
const MAGIC = "SQLite format 3\u0000";

/**
 * What keeps a file from being changed here, or null.
 * wal: the database keeps its last changes in a second file (-wal) that the page can't see: they would be lost.
 */
export function sqliteProblem(bytes) {
	if (bytes.length === 0) return null; // a new database
	if (new TextDecoder("latin1").decode(bytes.subarray(0, 16)) !== MAGIC) return "notSqlite"; // or an encrypted one
	return bytes[18] === 2 || bytes[19] === 2 ? "wal" : null;
}

function open(SQL, bytes) {
	const problem = sqliteProblem(bytes);
	if (problem) throw failure(problem);
	const db = bytes.length ? new SQL.Database(bytes) : new SQL.Database();
	try {
		db.exec("SELECT count(*) FROM sqlite_master");
	} catch {
		db.close();
		throw failure("notSqlite");
	}
	return db;
}

const all = (db, sql, params) => {
	const statement = db.prepare(sql, params);
	const rows = [];
	try {
		while (statement.step()) rows.push(statement.getAsObject());
	} finally {
		statement.free();
	}
	return rows;
};

function describe(db, name) {
	// hidden: 1 for the columns of virtual tables, 2 and 3 for computed ones
	const info = all(db, `PRAGMA table_xinfo(${quote(name)})`).filter((c) => c.hidden === 0);
	const primary = info.filter((c) => c.pk > 0).map((c) => c.name);
	const unique = primary.length ? null : all(db, `PRAGMA index_list(${quote(name)})`).filter((i) => i.unique && !i.partial)
		.map((i) => all(db, `PRAGMA index_info(${quote(i.name)})`).map((c) => c.name))
		.find((names) => names.length && names.every((n) => n !== null));
	const keys = new Set(primary.length ? primary : unique);
	return {
		name,
		count: all(db, `SELECT count(*) AS n FROM ${quote(name)}`)[0].n,
		columns: info.map((c) => ({
			name: c.name,
			type: c.type ? mapSqlType(c.type).type : "string",
			key: keys.has(c.name),
			// SQLite numbers the rows itself
			automatic: primary.length === 1 && c.pk === 1 && /^integer$/i.test(c.type),
			required: c.notnull === 1 && c.dflt_value === null,
		})),
	};
}

/** The tables of a database, with their columns. @throws {{ code: "notSqlite"|"wal" }} */
export function readSqlite(SQL, bytes) {
	const db = open(SQL, bytes);
	try {
		return all(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND sql NOT LIKE 'CREATE VIRTUAL%' ORDER BY name")
			.map(({ name }) => describe(db, name));
	} finally {
		db.close();
	}
}

const bind = (v) => {
	if (v === undefined || v === null) return null;
	if (typeof v === "boolean") return v ? 1 : 0;
	if (typeof v === "object") return JSON.stringify(v);
	return v;
};

/**
 * Adds rows to a table.
 * @param SQL sql.js
 * @param {Uint8Array} bytes the database; empty for a new one
 * @param {{ table: { name, columns }, rows: any[][], mode: "insert"|"upsert"|"skip", create: boolean }} options
 *   table: as in dbMapping.js. A column whose source is "none" is not written: its default value or its number applies.
 *   create: the table is made first; it must not be there yet
 * @returns {{ bytes: Uint8Array, added: number, left: number, updated: number }}
 * @throws {{ code: "sql", message, row? }} what SQLite refused, and the row (from 1). Nothing is kept then.
 *   or {{ code: "tableTaken"|"tableGone"|"notSqlite"|"wal" }}
 */
export function writeSqlite(SQL, bytes, options) {
	const db = open(SQL, bytes);
	try {
		const done = runAll(insertRows(db, options));
		return { ...done, bytes: db.export() };
	} finally {
		db.close();
	}
}

/** The writing itself, in an open database. A generator (see steps.js), so that the preview does the very same thing. */
function* insertRows(db, { table, rows, mode, create }) {
	const exists = all(db, "SELECT 1 FROM sqlite_master WHERE type IN ('table', 'view') AND lower(name) = lower(?)", [table.name]).length > 0;
	if (create && exists) throw failure("tableTaken");
	if (!create && !exists) throw failure("tableGone");
	let row = 0;
	try {
		db.run("PRAGMA foreign_keys = ON");
		db.run("BEGIN");
		if (create) db.run(sqlScript([{ table, rows: [] }], "sqlite", { transaction: false }));
		const count = () => all(db, `SELECT count(*) AS n FROM ${quote(table.name)}`)[0].n;
		const before = count();

		const written = table.columns.map((column, i) => ({ ...column, i })).filter((c) => create || c.source.kind !== "none");
		const keys = written.filter((c) => c.key);
		const others = written.filter((c) => !c.key);
		let conflict = "";
		if (mode !== "insert" && keys.length) {
			conflict = ` ON CONFLICT (${keys.map((c) => quote(c.name)).join(", ")}) DO ${mode === "upsert" && others.length
				? `UPDATE SET ${others.map((c) => `${quote(c.name)} = excluded.${quote(c.name)}`).join(", ")}`
				: "NOTHING"}`;
		}
		const statement = db.prepare(
			`INSERT INTO ${quote(table.name)} (${written.map((c) => quote(c.name)).join(", ")}) VALUES (${written.map(() => "?").join(", ")})${conflict}`);
		let changed = 0;
		try {
			for (const values of rows) {
				row++;
				if (row % 100 === 0) yield;
				statement.run(written.map((c) => bind(values[c.i])));
				changed += db.getRowsModified();
			}
		} finally {
			statement.free();
		}
		const added = count() - before;
		db.run("COMMIT");
		return { added, updated: mode === "upsert" ? changed - added : 0, left: rows.length - changed };
	} catch (e) {
		throw failure("sql", { message: String(e.message ?? e), ...(row > 0 && { row }) });
	}
}

// what the preview notes, in tables of its own that disappear with the copy of the database
const FRESH = "xlsx_plan_fresh";
const TOUCHED = "xlsx_plan_touched";

const arrays = (db, sql) => {
	const statement = db.prepare(sql);
	const rows = [];
	try {
		while (statement.step()) rows.push(statement.get());
	} finally {
		statement.free();
	}
	return rows;
};

/** SQL giving a value as it can be shown: JavaScript would round the long whole numbers. */
const shown = (sql) =>
	`CASE typeof(${sql}) WHEN 'blob' THEN '0x' || hex(substr(${sql}, 1, 8)) WHEN 'integer' THEN CASE WHEN ${sql} BETWEEN -9007199254740991 AND 9007199254740991 THEN ${sql} ELSE CAST(${sql} AS TEXT) END ELSE ${sql} END`;

/** What tells the rows of a table apart: the number SQLite gives them, or their primary key. As SQL names. */
function identity(db, name, columns) {
	const taken = new Set(columns.map((c) => c.name.toLowerCase()));
	const id = ["rowid", "_rowid_", "oid"].find((word) => !taken.has(word));
	try {
		db.exec(`SELECT ${id} FROM ${quote(name)} LIMIT 0`);
		if (id) return [id];
	} catch {
		// WITHOUT ROWID
	}
	return columns.filter((c) => c.key).map((c) => quote(c.name));
}

/**
 * What writeSqlite would change. The rows are really written, in a copy in memory: the types, the keys, the default values
 * and the refusals are those of SQLite. A generator, see steps.js.
 * @returns {{ before, added, changed, unchanged, repeated, left, removed: 0, columns: { name, key }[], samples }} see writePlan.js
 * @throws as writeSqlite
 */
export function* previewSqlite(SQL, bytes, options, limit) {
	const { table, mode, create } = options;
	const db = open(SQL, bytes);
	try {
		const name = quote(table.name);
		const watched = !create && all(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND lower(name) = lower(?)", [table.name]).length > 0;
		const { columns, count } = watched ? describe(db, table.name) : { columns: table.columns, count: 0 };
		const ids = watched ? identity(db, table.name, columns) : [];
		const same = (alias) => ids.map((id, i) => `t.${id} = +${alias}.k${i}`).join(" AND ");
		if (watched) {
			const keys = ids.map((_, i) => `k${i}`).join(", ");
			// + : compared as they are, which also lets the index be used
			const known = (list, row) => `EXISTS (SELECT 1 FROM ${list} WHERE ${ids.map((id, i) => `k${i} = +${row}.${id}`).join(" AND ")})`;
			db.run(`CREATE TEMP TABLE ${FRESH} (${keys}, PRIMARY KEY (${keys}))`);
			db.run(`CREATE TEMP TABLE ${TOUCHED} (${keys}, ${columns.map((_, i) => `c${i}`).join(", ")}, PRIMARY KEY (${keys}))`);
			db.run(`CREATE TEMP TRIGGER xlsx_plan_added AFTER INSERT ON main.${name} WHEN NOT ${known(FRESH, "new")}
				BEGIN INSERT INTO ${FRESH} VALUES (${ids.map((id) => `new.${id}`).join(", ")}); END`);
			// the values from before the first change; a row added a moment ago had none
			db.run(`CREATE TEMP TRIGGER xlsx_plan_updated AFTER UPDATE ON main.${name} WHEN NOT ${known(FRESH, "old")} AND NOT ${known(TOUCHED, "old")}
				BEGIN INSERT INTO ${TOUCHED} VALUES (${[...ids, ...columns.map((c) => quote(c.name))].map((c) => `old.${c}`).join(", ")}); END`);
		}
		const done = yield* insertRows(db, options);
		yield;

		const now = columns.map((c) => `t.${quote(c.name)}`);
		const added = arrays(db, watched
			? `SELECT ${now.map(shown).join(", ")} FROM ${FRESH} f CROSS JOIN main.${name} t ON ${same("f")} ORDER BY f.rowid LIMIT ${limit}`
			: `SELECT ${now.map(shown).join(", ")} FROM main.${name} t LIMIT ${limit}`);
		let changed = 0;
		let touched = 0;
		let sample = [];
		if (watched && mode === "upsert") {
			const old = columns.map((_, i) => `o.c${i}`);
			[[touched]] = arrays(db, `SELECT count(*) FROM ${TOUCHED}`);
			yield;
			// the old value on the left: "a" and "A" differ even in a column that ignores case
			const from = `FROM ${TOUCHED} o CROSS JOIN main.${name} t ON ${same("o")} WHERE (${old.join(", ")}) IS NOT (${now.join(", ")})`;
			[[changed]] = arrays(db, `SELECT count(*) ${from}`);
			yield;
			const n = columns.length;
			sample = arrays(db, `SELECT ${[...old.map(shown), ...now.map(shown), ...old.map((c, i) => `${c} IS NOT ${now[i]}`)].join(", ")} ${from} ORDER BY o.rowid LIMIT ${limit}`)
				.map((row) => ({ before: row.slice(0, n), after: row.slice(n, 2 * n), cells: columns.flatMap((_, i) => (row[2 * n + i] ? [i] : [])) }));
		}
		return {
			before: count, added: done.added, changed, unchanged: touched - changed, repeated: Math.max(0, done.updated - touched), left: done.left, removed: 0,
			columns: columns.map(({ name: column, key }) => ({ name: column, key: Boolean(key) })),
			samples: { added, changed: sample, removed: [] },
		};
	} finally {
		db.close();
	}
}
