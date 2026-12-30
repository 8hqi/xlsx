// The tools of the site as an assistant sees them: names, texts and schemas are written for a model, in English.
// They only wrap the functions of src/utils. Nothing is stored and no address is ever fetched.
import { convertRows, initialShape } from "@/utils/converter";
import { compareTables, pairColumns, suggestKey } from "@/utils/compare";
import { FIELD_TYPES, PRESET_IDS, REGION_IDS, fieldErrors, generateItems, hasLists, newField, presetFields } from "@/utils/fakeData";
import { generateSql } from "@/utils/sqlGenerator";
import { inferSchema } from "@/utils/schemaInference";
import { isBlank } from "@/utils/table";
import { newTableFile } from "@/utils/tableFile";
import {
	MAX_CELLS, MAX_COLUMNS, MAX_FAKE_ROWS, MAX_FAKE_VALUES, MAX_FILE, MAX_OUTPUT, MAX_ROWS,
} from "./limits";
import { readTable } from "./readFile";
import { refuse } from "./refuse";
import { checkRows, columnType, rowsToTable, toObject } from "./rows";
import { schemaError } from "./schema";

const ROWS = {
	type: "array", maxItems: MAX_ROWS, items: { type: "object" },
};
const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const count = (description) => ({ type: "integer", minimum: 0, description });
const names = (description) => ({ type: "array", items: { type: "string" }, description });
const rowList = (description) => ({ type: "array", items: { type: "object" }, description });

/** The first items whose JSON fits in what is left of the reply. */
function fitting(items, room) {
	const kept = [];
	for (const item of items) {
		room.left -= JSON.stringify(item).length + 1;
		if (room.left < 0) break;
		kept.push(item);
	}
	return kept;
}
// some room for the names of the columns and the counts around the rows
const newRoom = () => ({ left: MAX_OUTPUT - 100_000 });

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ------------------------------------------------------------------ files made

const MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv" };

const fileNameFor = (name, format) => {
	const base = name.replace(/\.(xlsx|csv)$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, "_").replace(/^[.\s]+|[.\s]+$/g, "");
	return `${base || "data"}.${format}`;
};

function jsonToExcel({ rows, columns: wanted, format = "xlsx", fileName = "data", sheetName = "Sheet1" }) {
	const table = rowsToTable(rows, "arguments.rows", wanted);
	if (table.columns.length === 0) throw refuse("There is no column: give rows with at least one key, or the names of the columns in arguments.columns.");
	const columns = table.columns.map((c, i) => ({ name: c.name, type: columnType(table.rows, i) ?? "string" }));
	const { bytes, cut } = newTableFile(format, { name: sheetName.replace(/[\u0000-\u001f\u007f]+/g, " ").trim() || "Sheet1", columns, rows: table.rows });
	const name = fileNameFor(fileName, format);
	const base64 = format === "xlsx";
	const data = base64 ? Buffer.from(bytes).toString("base64") : new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
	if (data.length > MAX_OUTPUT) throw refuse(`The file would be too large to send (${MAX_OUTPUT} characters at most). Send fewer rows, in several calls.`);
	const result = {
		fileName: name, mimeType: MIME[format], size: bytes.length, rowCount: rows.length, columns: columns.map((c) => c.name),
		shortenedTexts: cut, encoding: base64 ? "base64" : "utf-8", data,
	};
	return {
		result,
		// the file is not repeated in the text
		text: `${name}: ${plural(rows.length, "row")}, ${plural(columns.length, "column")}, ${plural(bytes.length, "byte")}. ${base64 ? "Decode the base64 data" : "Write the text data in UTF-8"} to save it.${cut ? ` ${plural(cut, "text")} cut to the 32767 characters an Excel cell can hold.` : ""}`,
		resource: { uri: `file:///${encodeURIComponent(name)}`, mimeType: MIME[format], ...(base64 ? { blob: data } : { text: data }) },
	};
}

// ------------------------------------------------------------------ files read

function excelToJson({ file, sheet, headerRow, startRow = 1, maxRows = 100 }) {
	const table = readTable(file, { sheet, headerRow });
	const picked = table.rows.slice(startRow - 1, startRow - 1 + maxRows);
	const rows = fitting(convertRows(picked, initialShape(table.columns)).json, newRoom());
	if (picked.length && rows.length === 0) throw refuse(`Row ${startRow} alone is too large to send.`);
	const next = startRow + rows.length;
	return {
		result: {
			sheets: table.sheets, sheet: table.sheet, headerRow: table.headerRow, rowCount: table.rows.length,
			columns: table.columns.map((c, i) => ({
				name: c.name, type: columnType(table.rows, i) ?? "empty", emptyCells: table.rows.filter((row) => isBlank(row[i])).length,
			})),
			startRow, rows, nextRow: next <= table.rows.length ? next : null,
		},
	};
}

// ------------------------------------------------------------------ comparison

function compare({ before, after, keys, ignoreCase = false, maxRows = 100 }) {
	const old = rowsToTable(before, "arguments.before");
	const next = rowsToTable(after, "arguments.after");
	const shared = pairColumns(old, next).shared;
	const sharedNames = shared.map((p) => next.columns[p.after].name);
	const used = keys ?? suggestKey(old, next);
	const listed = sharedNames.length ? `The columns in both lists are: ${sharedNames.map((n) => JSON.stringify(n)).join(", ")}.` : "The two lists have no column in common.";
	if (used.length === 0) throw refuse(`No column identifies the rows for sure. Name one or more in arguments.keys. ${listed}`);
	const missing = used.find((key) => !sharedNames.includes(key));
	if (missing !== undefined) throw refuse(`The key ${JSON.stringify(missing)} is not a column of both lists. ${listed}`);

	const found = compareTables(old, next, { keys: used, ignoreCase });
	const from = new Map(shared.map((p) => [p.after, p.before]));
	const keyAt = used.map((key) => next.columns.findIndex((c) => c.name === key));
	const room = newRoom();
	const take = (list, make) => fitting(list.slice(0, maxRows).map(make), room);
	const changed = take(found.changed, (c) => ({
		key: Object.fromEntries(keyAt.map((i) => [next.columns[i].name, next.rows[c.after][i] ?? null])),
		changes: c.cells.map((i) => ({ column: next.columns[i].name, before: old.rows[c.before][from.get(i)] ?? null, after: next.rows[c.after][i] ?? null })),
	}));
	const added = take(found.added, (r) => toObject(next, next.rows[r]));
	const removed = take(found.removed, (r) => toObject(old, old.rows[r]));
	return {
		result: {
			keys: used,
			counts: { added: found.added.length, removed: found.removed.length, changed: found.changed.length, unchanged: found.unchanged },
			columnsAdded: found.columnsAdded, columnsRemoved: found.columnsRemoved,
			uncertainRows: found.duplicates.before.length + found.duplicates.after.length + found.blankKeys.before.length + found.blankKeys.after.length,
			complete: changed.length + added.length + removed.length === found.changed.length + found.added.length + found.removed.length,
			changed, added, removed,
		},
	};
}

// ------------------------------------------------------------------ fake data

const FIELD_PROBLEMS = {
	key: "its key is not valid: write it like email, address.city, tags[] or items[].sku",
	duplicate: "another field has the same key",
	conflict: "its key is used as a value and as a group by two fields",
	empty: "emptyPercent must be between 0 and 100",
	number: "min and max must be numbers",
	range: "min must not be above max",
	date: "min and max must be dates like 2026-01-31",
	start: "start must be 1 to 12 digits",
	pattern: "pattern is required: # is a digit and ? a letter, as in REF-####",
	values: "values must list at least one value",
};

function toField({ key, type, emptyPercent = 0, values, ...options }, i) {
	if (/(^|\.)\s*__proto__\s*(\[|\.|$)/.test(key)) throw refuse(`arguments.fields[${i}]: the key "__proto__" is not allowed.`);
	const wrong = values?.find((v) => /[,;\n،]/.test(v));
	if (wrong !== undefined) throw refuse(`arguments.fields[${i}].values: ${JSON.stringify(wrong)} holds a comma, a semicolon or a line break, which is not possible.`);
	const texts = Object.fromEntries(Object.entries(options).map(([name, v]) => [name, String(v)]));
	return newField(key, type, { ...texts, ...(values && { values: values.join(",") }), empty: String(emptyPercent) });
}

function fakeData({ preset, fields: given, rowCount = 10, region = "us", seed, maxListItems = 3 }) {
	if (!preset === !given) throw refuse("Give either arguments.preset or arguments.fields, not both.");
	const fields = preset ? presetFields(preset) : given.map(toField);
	const [[id, code] = []] = Object.entries(fieldErrors(fields));
	if (id) {
		const i = fields.findIndex((f) => f.id === id);
		throw refuse(`arguments.fields[${i}] (${JSON.stringify(fields[i].key)}): ${FIELD_PROBLEMS[code] ?? "it is not valid"}.`);
	}
	const values = rowCount * fields.length * (hasLists(fields) ? maxListItems : 1);
	if (values > MAX_FAKE_VALUES) throw refuse(`This would make up to ${values} values, ${MAX_FAKE_VALUES} at most. Ask for fewer rows, fields or list items.`);
	const used = seed ?? Math.floor(Math.random() * 1e9);
	const rows = generateItems(fields, { rows: rowCount, seed: used, region, listMin: 1, listMax: maxListItems });
	const kept = fitting(rows, newRoom());
	if (kept.length < rows.length) throw refuse(`${rowCount} rows would be too large to send: about ${kept.length} rows fit. Ask for fewer rows, or shorter types than paragraph.`);
	return { result: { region, seed: used, rowCount: rows.length, rows } };
}

// ------------------------------------------------------------------ SQL

const DATABASES = { postgresql: "postgres", mysql: "mysql", sqlite: "sqlite", sqlserver: "sqlserver" };

function sqlScript({ rows, database, tableName = "data", includeRows = true }) {
	checkRows(rows, "arguments.rows");
	const schema = inferSchema(rows, { rootName: tableName });
	// a missing "constructor" must be NULL, not the function every object has
	for (const table of schema.tables) table.rows = table.rows.map((row) => Object.assign(Object.create(null), row));
	const dialect = DATABASES[database];
	const cells = schema.tables.reduce((n, table) => n + table.rows.length * table.columns.length, 0);
	if (includeRows && cells > MAX_CELLS * 2) throw refuse("The script would be too long. Send fewer rows, or set includeRows to false to get only the tables.");
	const sql = generateSql(schema, { dialect, includeData: includeRows });
	if (sql.length > MAX_OUTPUT) throw refuse(`The script would be too long (${MAX_OUTPUT} characters at most). Send fewer rows, or set includeRows to false to get only the tables.`);
	const nameOf = new Map(schema.tables.map((table) => [table.id, table.name]));
	const tables = schema.tables.map((table) => ({
		name: table.name, rowCount: table.rows.length,
		columns: table.columns.map((c) => ({
			name: c.name, type: c.type, primaryKey: c.pk, nullable: c.nullable,
			references: c.fk ? `${nameOf.get(c.fk.tableId)}.${c.fk.column}` : null,
		})),
	}));
	return {
		result: { database, tables, sql },
		text: `-- ${plural(tables.length, "table")}: ${tables.map((table) => `${table.name} (${plural(table.rowCount, "row")})`).join(", ")}\n${sql}`,
	};
}

// ------------------------------------------------------------------ the list

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

export const TOOLS = [
	{
		name: "excel_to_json",
		title: "Read an Excel or CSV file",
		description: "Reads one sheet of an Excel (.xlsx, .xlsm) or CSV file and returns its rows as JSON objects, one per row, with the headers as keys. "
			+ "Also returns the names of the sheets, and for each column its type and how many cells are empty: call it with maxRows 5 to learn what a file holds. "
			+ "Rows come in pages: when nextRow is not null, call again with startRow set to it. "
			+ "Dates are texts like 2026-03-01; the last computed value of formulas is given. .xls and .ods files are not read.",
		inputSchema: object({
			file: { type: "string", minLength: 1, description: `The content of the file in base64 (the file itself: ${Math.floor(MAX_FILE / 1e6)} MB at most). Not a path nor a URL.` },
			sheet: { type: "string", maxLength: 100, description: "Exact name of the sheet. The first one by default." },
			headerRow: { type: "integer", minimum: 1, maximum: 1_048_576, description: "Number of the row that holds the headers, as Excel shows it (in a CSV, blank lines do not count). Found automatically by default: titles above the table are skipped." },
			startRow: { type: "integer", minimum: 1, maximum: 1_048_576, description: "First data row to return, 1 being the first one under the headers. 1 by default." },
			maxRows: { type: "integer", minimum: 1, maximum: MAX_ROWS, description: "How many rows to return at most. 100 by default." },
		}, ["file"]),
		outputSchema: object({
			sheets: names("Every sheet of the file."),
			sheet: { type: "string", description: "The sheet that was read." },
			headerRow: { type: ["integer", "null"], description: "Number of the row used as headers, null when the sheet is empty." },
			rowCount: count("All the data rows of the sheet, not only those returned."),
			columns: {
				type: "array", items: object({
					name: { type: "string" },
					type: { type: "string", description: "integer, bigint, float, boolean, date, datetime, string, or empty." },
					emptyCells: count("Cells without a value in the whole column."),
				}),
			},
			startRow: { type: "integer" },
			rows: rowList("The rows asked for."),
			nextRow: { type: ["integer", "null"], description: "startRow of the next call, null when there are no more rows." },
		}),
		run: excelToJson,
	},
	{
		name: "json_to_excel",
		title: "Make an Excel or CSV file",
		description: "Makes an Excel (.xlsx) or CSV file from a list of JSON objects: one row per object, one column per key. "
			+ "Nested objects become columns like address.city, and lists of values are joined with commas. Texts like 2026-03-01 become real Excel dates. "
			+ "The file is returned in data (base64 for xlsx, text for csv) and as an embedded resource; it is not kept on the server, so save it or give it to the user.",
		inputSchema: object({
			rows: { ...ROWS, description: `The rows, as JSON objects: ${MAX_ROWS} at most, and ${MAX_CELLS} cells.` },
			columns: { type: "array", minItems: 1, maxItems: MAX_COLUMNS, items: { type: "string", minLength: 1, maxLength: 255 }, description: "Columns to write, in this order (address.city for a nested value). All of them by default." },
			format: { type: "string", enum: ["xlsx", "csv"], description: "xlsx by default." },
			fileName: { type: "string", minLength: 1, maxLength: 100, description: "Name of the file, with or without its extension. data by default." },
			sheetName: { type: "string", minLength: 1, maxLength: 31, description: "Name of the sheet, for xlsx. Sheet1 by default." },
		}, ["rows"]),
		outputSchema: object({
			fileName: { type: "string" }, mimeType: { type: "string" },
			size: count("Bytes of the file."), rowCount: count("Rows written, without the headers."), columns: names("The headers."),
			shortenedTexts: count("Texts cut because an Excel cell holds 32767 characters at most."),
			encoding: { type: "string", enum: ["base64", "utf-8"], description: "How data is written." },
			data: { type: "string", description: "The content of the file." },
		}),
		run: jsonToExcel,
	},
	{
		name: "compare_tables",
		title: "Compare two tables",
		description: "Compares two versions of a list, given as JSON objects, and returns the rows added, removed and changed, with the value of each changed cell before and after. "
			+ "Rows are paired by key columns, whatever their order. 1 and \"1\" are the same value, and so are an empty text and null; spaces around texts are ignored. "
			+ "To compare two files, read them first with excel_to_json. The counts cover all the rows even when the lists are shortened (complete is then false).",
		inputSchema: object({
			before: { ...ROWS, description: "The old rows." },
			after: { ...ROWS, description: "The new rows." },
			keys: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", minLength: 1, maxLength: 255 }, description: "Columns that identify a row in both lists, such as [\"id\"]. The best one is chosen when they are not given: check keys in the reply." },
			ignoreCase: { type: "boolean", description: "Treat upper and lower case as the same. false by default." },
			maxRows: { type: "integer", minimum: 1, maximum: MAX_ROWS, description: "How many rows to return at most in each list. 100 by default." },
		}, ["before", "after"]),
		outputSchema: object({
			keys: names("The columns used to pair the rows."),
			counts: object({ added: count("Rows only in after."), removed: count("Rows only in before."), changed: count("Rows in both, with other values."), unchanged: count("Rows that are the same.") }),
			columnsAdded: names("Columns only in after. Their values are not compared."),
			columnsRemoved: names("Columns only in before. Their values are not compared."),
			uncertainRows: count("Rows whose key is empty or found several times: they may be paired wrongly."),
			complete: { type: "boolean", description: "false when the lists below do not hold every row." },
			changed: {
				type: "array", items: object({
					key: { type: "object", description: "Values of the key columns." },
					changes: { type: "array", items: object({ column: { type: "string" }, before: { description: "Old value." }, after: { description: "New value." } }) },
				}),
			},
			added: rowList("Rows only in after."),
			removed: rowList("Rows only in before."),
		}),
		run: compare,
	},
	{
		name: "fake_data",
		title: "Make up test data",
		description: "Makes up realistic test data as JSON objects: people, addresses, products, orders, dates, codes. Nothing is real, and every e-mail address is on example.com. "
			+ "Give a preset, or describe the fields. In the same row, the e-mail follows the name and the zip code follows the city. The same seed gives the same data again. "
			+ "Pass the rows to json_to_excel to get a file, or to sql_script to fill a database.",
		inputSchema: object({
			preset: { type: "string", enum: PRESET_IDS, description: "A ready-made structure, instead of fields." },
			fields: {
				type: "array", minItems: 1, maxItems: 50, description: "The fields of each row, instead of preset.",
				items: object({
					key: { type: "string", minLength: 1, maxLength: 200, description: "Name of the field. address.city makes an object, tags[] a list, items[].sku a list of objects." },
					type: { type: "string", enum: FIELD_TYPES, description: "What the value is." },
					min: { type: ["number", "string"], maxLength: 20, description: "For integer and decimal: the lowest number. For date and datetime: the first day, like 2026-01-31." },
					max: { type: ["number", "string"], maxLength: 20, description: "For integer and decimal: the highest number. For date and datetime: the last day." },
					values: { type: "array", minItems: 1, maxItems: 100, items: { type: "string", minLength: 1, maxLength: 100 }, description: "For oneOf: the values to choose from." },
					value: { type: "string", maxLength: 500, description: "For constant: the value of every row." },
					pattern: { type: "string", maxLength: 100, description: "For pattern: # is a digit and ? a letter, as in REF-####." },
					prefix: { type: "string", maxLength: 50, description: "For id: text before the number." },
					start: { type: ["integer", "string"], maxLength: 12, description: "For id: the first number. \"001\" keeps its zeros." },
					emptyPercent: { type: "number", minimum: 0, maximum: 100, description: "How many values are left empty, out of 100. 0 by default." },
				}, ["key", "type"]),
			},
			rowCount: { type: "integer", minimum: 1, maximum: MAX_FAKE_ROWS, description: "How many rows. 10 by default." },
			region: { type: "string", enum: REGION_IDS, description: "Where the names, cities and phone numbers come from. us by default." },
			seed: { type: "integer", minimum: 0, maximum: 1e9, description: "The seed of an earlier reply, to get the same data again." },
			maxListItems: { type: "integer", minimum: 1, maximum: 10, description: "Longest list, for the keys with []. 3 by default." },
		}, []),
		outputSchema: object({ region: { type: "string" }, seed: { type: "integer" }, rowCount: count("Rows made."), rows: rowList("The rows.") }),
		run: fakeData,
	},
	{
		name: "sql_script",
		title: "Turn rows into SQL tables",
		description: "Designs database tables for a list of JSON objects and returns the SQL script that creates them and inserts the rows. The script is not run. "
			+ "Column types come from the values. Nested objects and lists become tables of their own, linked by foreign keys; a primary key is added when there is no unique id column. "
			+ "Names are written in lower case with underscores: check them in tables. Also useful to describe the structure of some data, with includeRows false.",
		inputSchema: object({
			rows: { ...ROWS, minItems: 1, description: `The rows, as JSON objects: ${MAX_ROWS} at most.` },
			database: { type: "string", enum: Object.keys(DATABASES), description: "The database that will run the script. mysql is also for MariaDB." },
			tableName: { type: "string", minLength: 1, maxLength: 60, description: "Name of the main table. data by default." },
			includeRows: { type: "boolean", description: "false returns only the CREATE TABLE statements. true by default." },
		}, ["rows", "database"]),
		outputSchema: object({
			database: { type: "string" },
			tables: {
				type: "array", items: object({
					name: { type: "string" }, rowCount: count("Rows of the table."),
					columns: {
						type: "array", items: object({
							name: { type: "string" }, type: { type: "string", description: "Generic type; the script has the one of the database." },
							primaryKey: { type: "boolean" }, nullable: { type: "boolean" },
							references: { type: ["string", "null"], description: "table.column for a foreign key." },
						}),
					},
				}),
			},
			sql: { type: "string", description: "The script." },
		}),
		run: sqlScript,
	},
];

/** What tools/list gives. */
export const toolList = TOOLS.map(({ run, ...tool }) => ({ ...tool, annotations: { title: tool.title, ...READ_ONLY } }));

/**
 * Runs a tool. A call that can't be done is a result too: the assistant reads why, and corrects it.
 * @returns {{ content: object[], structuredContent?: object, isError?: true }}
 */
export function runTool(tool, args) {
	try {
		const error = schemaError(args, tool.inputSchema);
		if (error) throw refuse(error);
		const { result, text, resource } = tool.run(args);
		return {
			content: [{ type: "text", text: text ?? JSON.stringify(result) }, ...(resource ? [{ type: "resource", resource }] : [])],
			structuredContent: result,
		};
	} catch (e) {
		// the message may quote the data of the user: only the place is logged
		if (e.code !== "refused") console.error(`MCP tool ${tool.name}: ${e.name}`, String(e.stack).split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 5).join("\n"));
		return failed(e.code === "refused" ? e.message : "The tool could not handle this data. Check the arguments, or try with fewer rows.");
	}
}

export const failed = (message) => ({ content: [{ type: "text", text: message }], isError: true });
