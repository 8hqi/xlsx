import fs from "fs";
import path from "path";
import en from "./locales/en.json";
import fr from "./locales/fr.json";
import ar from "./locales/ar.json";
import { CASES, DATE_ORDERS, MASKS, STEP_TYPES } from "../utils/clean";
import { CHECK_TYPES } from "../utils/checks";
import { TEMPLATES } from "../utils/templates";
import { MCP_CODES } from "../Components/Mcp/Failure";
import { CATALOG, CATEGORIES } from "../utils/mcp/catalog";
import { CHAT_ERRORS } from "../utils/ai/providers";
import { AUTOMATION_ERRORS } from "../utils/automationErrors";
import { FIELD_TYPES, PRESET_IDS, REGION_IDS, TYPE_GROUPS } from "../utils/fakeData";

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const PLURAL_FORMS = {
	en: ["one", "other"],
	fr: ["one", "other"],
	ar: ["zero", "one", "two", "few", "many", "other"],
};
const locales = { en, fr, ar };

const flatten = (obj, prefix = "") =>
	Object.entries(obj).flatMap(([key, value]) =>
		typeof value === "object"
			? flatten(value, `${prefix}${key}.`)
			: [[`${prefix}${key}`, value]]
	);

// "graph.nodes_one" -> "graph.nodes"
const baseKeys = (locale) =>
	new Set(flatten(locale).map(([key]) => key.replace(PLURAL_SUFFIX, "")));

const pluralBases = (locale) =>
	new Set(
		flatten(locale)
			.map(([key]) => key)
			.filter((key) => PLURAL_SUFFIX.test(key))
			.map((key) => key.replace(PLURAL_SUFFIX, ""))
	);

const sourceFiles = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(full);
		return /\.(js|jsx)$/.test(entry.name) && !/\.test\.js$/.test(entry.name) ? [full] : [];
	});

describe("translations", () => {
	test.each(["fr", "ar"])("%s has the same keys as en", (code) => {
		expect([...baseKeys(locales[code])].sort()).toEqual([...baseKeys(en)].sort());
	});

	test.each(Object.keys(locales))("%s has every plural form of its language", (code) => {
		const keys = new Set(flatten(locales[code]).map(([key]) => key));
		for (const base of pluralBases(en)) {
			for (const form of PLURAL_FORMS[code]) {
				expect(keys).toContain(`${base}_${form}`);
			}
		}
	});

	test.each(Object.keys(locales))("%s keeps the interpolation variables", (code) => {
		const enValues = new Map(flatten(en).map(([k, v]) => [k.replace(PLURAL_SUFFIX, ""), v]));
		for (const [key, value] of flatten(locales[code])) {
			const base = key.replace(PLURAL_SUFFIX, "");
			const vars = (s) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).filter((v) => v !== "count");
			expect({ key, vars: vars(value).sort() }).toEqual({ key, vars: vars(enValues.get(base)).sort() });
		}
	});

	test("every key used in the code exists", () => {
		const known = baseKeys(en);
		const used = new Set();
		for (const file of sourceFiles(path.join(__dirname, ".."))) {
			const code = fs.readFileSync(file, "utf8");
			for (const m of code.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)) used.add(m[1]);
			for (const m of code.matchAll(/i18nKey="([\w.]+)"/g)) used.add(m[1]);
		}
		// keys built at runtime
		["graph", "schema", "export"].forEach((tab) => used.add(`visualizer.tabs.${tab}`));
		["missingParenthesis", "duplicateTable", "referencedTableNotFound", "noCreateTable"].forEach(
			(code) => used.add(`schema.parseErrors.${code}`)
		);
		// converter
		["emptyKey", "keyTaken", "sameLevel", "selectColumn", "notFound", "concatTwo", "concatFields", "nestedList", "identifyInList", "notSpreadsheet", "unreadable"].forEach((code) => used.add(`converter.errors.${code}`));
		["space", "comma", "dash", "slash", "underscore", "none"].forEach((name) => used.add(`converter.concat.separators.${name}`));
		["auto", "text", "number", "integer", "boolean", "date"].forEach((type) => used.add(`converter.types.${type}`));
		["sheet", "json"].forEach((kind) => used.add(`mappings.help.${kind}`));
		["load", "name", "save", "delete", "tooLarge", "tooMany"].forEach((code) => used.add(`mappings.errors.${code}`));
		["load", "name", "save", "delete", "tooLarge", "tooMany"].forEach((code) => used.add(`savedRequests.errors.${code}`));
		["failed", "invalidUsername", "invalidEmail", "emailTaken", "wrongPassword", "weakPassword", "tooManyAttempts"].forEach((code) => used.add(`account.errors.${code}`));
		["question", "bug", "idea", "account", "other"].forEach((topic) => used.add(`contact.topics.${topic}`));
		["required", "invalidEmail", "messageLength", "tooMany", "failed", "fileCount", "fileType", "fileRead", "videoSize", "imageSize", "totalSize", "storage"].forEach((code) => used.add(`contact.errors.${code}`));
		["googleFailed", "googleLink", "googleEmailTaken"].forEach((code) => used.add(`login.errors.${code}`));
		["text", "noneText", "save", "add", "changed", "added"].forEach((key) => used.add(`account.password.${key}`));
		["weak", "fair", "good", "strong"].forEach((level) => used.add(`login.strength.${level}`));
		["network", "aborted", "timeout", "privateAddress", "dnsFailed", "unreachable", "invalidUrl", "invalidRequest", "requestTooLarge", "tooManyRequests", "unauthorized"].forEach(
			(code) => used.add(`apiTester.batch.errors.${code}`)
		);
		["json", "graph", "tables"].forEach((tab) => used.add(`converter.preview.tabs.${tab}`));
		// JSON structure
		["result", "original", "graph", "tables"].forEach((view) => used.add(`reshape.views.${view}`));
		// load into a database
		["sql", "nosql"].forEach((g) => used.add(`dbLoad.groups.${g}`));
		["load", "diagram", "insert", "upsert", "skip"].forEach((m) => used.add(`dbLoad.modes.${m}`));
		["integer", "bigint", "float", "decimal", "boolean", "date", "datetime", "string", "text", "json"].forEach((type) => used.add(`dbLoad.types.${type}`));
		["schema", "database", "keyspace"].forEach((n) => used.add(`dbLoad.namespace.${n}`));
		["sql", "mongo", "cql", "es"].forEach((family) => {
			used.add(`dbLoad.output.${family}.script`);
			used.add(`dbLoad.output.${family}.scriptHint`);
		});
		["sql", "mongo", "cql"].forEach((family) => {
			used.add(`dbLoad.output.${family}.files`);
			used.add(`dbLoad.output.${family}.filesHint`);
		});
		["emptyArray", "notObjects"].forEach((code) => used.add(`reshape.errors.${code}`));
		["expand", "collapse"].forEach((action) => used.add(`converter.keys.${action}`));
		// API tester
		["browser", "server"].forEach((via) => {
			used.add(`apiTester.via.${via}`);
			used.add(`apiTester.via.${via}Title`);
			used.add(`apiTester.response.via.${via}`);
		});
		["none", "bearer", "basic"].forEach((type) => used.add(`apiTester.auth.${type}`));
		["array", "object", "value"].forEach((kind) => used.add(`apiTester.body.${kind}`));
		["emptyUrl", "invalidUrl", "invalidBody"].forEach((code) => used.add(`apiTester.errors.${code}`));
		["network", "aborted", "timeout", "privateAddress", "dnsFailed", "unreachable", "invalidUrl", "invalidRequest", "requestTooLarge", "unauthorized", "tooManyRequests"].forEach(
			(code) => {
				used.add(`apiTester.failure.${code}.title`);
				used.add(`apiTester.failure.${code}.text`);
			}
		);

		// cleaning steps and checks
		STEP_TYPES.forEach((type) => used.add(`clean.types.${type}.title`).add(`clean.types.${type}.hint`));
		CASES.forEach((c) => used.add(`clean.case.${c}`));
		DATE_ORDERS.forEach((o) => used.add(`clean.date.${o}`));
		MASKS.forEach((m) => used.add(`clean.mask.${m}`));
		["date", "phone", "replace", "split", "mask"].forEach((type) => used.add(`clean.failed.${type}`));
		CHECK_TYPES.forEach((type) => used.add(`checks.types.${type}.title`).add(`checks.types.${type}.hint`).add(`checks.problem.${type}`));
		["number", "date", "length"].forEach((type) =>
			["Min", "Max", "Range"].forEach((bounds) => used.add(`checks.problem.${type}${bounds}`))
		);
		// match a format
		["notObjects", "noKeys"].forEach((code) => used.add(`match.errors.${code}`));
		["close", "shared", "tie", "type", "values"].forEach((reason) => used.add(`match.reasons.${reason}`));
		["nestedList", "valueList", "emptyList", "emptyObject", "mixed", "emptyKey", "outside"].forEach((r) => used.add(`match.unsupported.${r}`));
		TEMPLATES.forEach(({ id }) => used.add(`templates.${id}.name`).add(`templates.${id}.text`));
		["gone", "busy", "invalid", "load"].forEach((code) => used.add(`share.errors.${code}`));
		// blog
		["draft", "published"].forEach((status) => used.add(`blog.status.${status}`));
		["title", "bold", "italic", "list", "numbers", "quote", "code", "link", "image"].forEach((tool) => used.add(`blog.editor.tools.${tool}`));
		["fields", "changed", "signedOut", "forbidden", "notFound", "failed", "tooLarge", "notImage", "upload"].forEach((code) => used.add(`blog.editor.errors.${code}`));
		["required", "tooLong", "invalid", "taken"].forEach((code) => used.add(`blog.editor.fieldErrors.${code}`));
		used.add("mappings.help.fake").add("mappings.help.table");
		// catalogue of MCP servers
		CATEGORIES.forEach((category) => used.add(`mcp.catalog.categories.${category}`));
		CATALOG.forEach(({ service, region }) => {
			used.add(`mcp.catalog.about.${service}`);
			if (region) used.add(`mcp.catalog.region.${region}`);
		});
		["none", "oauth", "key", "ownApp"].forEach((need) => used.add(`mcp.catalog.needs.${need}`));
		// MCP servers
		MCP_CODES.forEach((code) => used.add(`mcp.failure.${code}.title`).add(`mcp.failure.${code}.text`));
		["ask", "running", "failed", "refused"].forEach((state) => used.add(`mcp.chat.states.${state}`));
		[...CHAT_ERRORS, "tooManySteps"].forEach((code) => used.add(`mcp.chat.errors.${code}`));
		["askWrites", "askUnknown"].forEach((key) => used.add(`mcp.chat.${key}`));
		["connect", "signIn", "run", "pages", "chat"].forEach((what) => used.add(`mcp.busy.${what}`));
		["server", "data", "place", "structure"].forEach((step) => used.add(`mcp.empty.${step}`));
		["true", "false", "errors.required", "errors.number", "errors.integer", "errors.json"].forEach((key) => used.add(`mcp.args.${key}`));
		["file", "sqlite", "script"].forEach((kind) => used.add(`mcp.dest.${kind}`).add(`mcp.dest.${kind}Hint`));
		["pick.file", "pick.sqlite", "make.file", "make.sqlite", "formats.xlsx", "formats.csv", "formats.json", "formats.jsonl", "formats.pdf", "modes.append", "modes.new", "modes.replace"].forEach((key) => used.add(`mcp.dest.${key}`));
		["append", "new", "replace", "newFile", "create", "insert", "upsert", "skip"].forEach((action) => used.add(`mcp.write.actions.${action}`));
		["noTarget", "empty", "blank", "repeated", "tableName", "noSource", "noKey"].forEach((code) => used.add(`mcp.write.problems.${code}`));
		["format", "unreadable", "noList", "longNumbers", "noSheet", "layout", "excelRows", "changed", "notSqlite", "wal", "tableTaken", "tableGone", "sql", "denied", "locked", "full", "gone", "library", "changedSince", "noColumns", "pdfRows", "pdfLibrary", "failed"].forEach(
			(code) => used.add(`mcp.write.errors.${code}`)
		);
		["input", "cacheRead", "cacheWrite", "output"].forEach((kind) => used.add(`aiUsage.${kind}`));
		// MCP: join another source
		["same", "other", "file"].forEach((from) => used.add(`mcp.join.from.${from}`).add(`mcp.join.from.${from}Hint`));
		["several.first", "several.rows", "several.list", "names.blank", "names.taken", "over.rows", "over.list"].forEach((key) => used.add(`mcp.join.${key}`));
		// saved MCP recipes
		["steps.open", "steps.choose", "notes.sheetGone", "notes.tableNew", "notes.kindGone", "notes.partial", "notes.partialReplace", "errors.save", "errors.tooLarge", "errors.tooMany"].forEach((key) => used.add(`mcp.recipes.${key}`));
		["toolGone", "argsGone", "argsRefused", "listGone", "damaged"].forEach((code) => used.add(`mcp.recipes.problems.${code}`));
		["joined", "secretUrl", "secretValue", "noTarget", "invalid"].forEach((code) => used.add(`mcp.recipes.obstacles.${code}`));
		// MCP: preview of the changes
		["added", "changed", "removed", "unchanged", "left", "repeated", "refused", "refusedTable"].forEach((key) => used.add(`mcp.preview.${key}`));
		["all", "added", "changed", "removed"].forEach((kind) => used.add(`mcp.preview.show.${kind}`));
		["added", "changed", "removed"].forEach((kind) => used.add(`mcp.preview.tags.${kind}`));
		// the site as an MCP server
		["excel_to_json", "json_to_excel", "compare_tables", "fake_data", "sql_script"].forEach(
			(name) => ["title", "text", "ask"].forEach((part) => used.add(`mcpServer.tools.${name}.${part}`))
		);
		// Excel to MCP
		["server", "file", "match", "try"].forEach((step) => used.add(`excelToMcp.empty.${step}`));
		["badJson", "noList", "longNumbers"].forEach((code) => used.add(`excelToMcp.file.errors.${code}`));
		["comma", "semicolon", "line", "bar", "json"].forEach((separator) => used.add(`excelToMcp.separators.${separator}`));
		["text", "number", "integer", "boolean", "choice", "list", "object", "any"].forEach((kind) => used.add(`excelToMcp.kinds.${kind}`));
		["required", "empty", "number", "integer", "boolean", "choice", "ambiguous", "tooLong", "list", "object"].forEach((code) => used.add(`excelToMcp.problems.${code}`));
		["noRow", "nothing", "left", "already"].forEach((why) => used.add(`excelToMcp.try.${why}`));
		["stopped", "failures", "slowDown"].forEach((why) => used.add(`excelToMcp.stopped.${why}`));
		["said", "status", "inputRequired", "server", "unreadable", "lost"].forEach((reason) => used.add(`excelToMcp.reasons.${reason}`));
		["all", "done", "refused", "uncertain", "left", "waiting"].forEach((status) => used.add(`excelToMcp.status.${status}`));
		// online destinations
		["google", "postgres"].forEach((kind) => used.add(`mcp.dest.${kind}`).add(`mcp.dest.${kind}Hint`));
		["cancelled", "scope", "signIn", "network", "tooManyRequests", "expired", "apiOff", "refused", "gone", "google", "busy", "unsure", "unsureCreate", "changed", "sheetFull", "layout",
			"privateAddress", "dnsFailed", "unreachable", "noTls", "certificate", "login", "noDatabase", "timeout", "lost", "tooOld", "sql", "tableTaken", "tableGone", "tableBusy", "unknown",
			"invalidData", "nameTooLong", "tooManyRows", "tooLarge", "unauthorized", "noTables", "failed"].forEach((code) => used.add(`mcp.online.errors.${code}`));
		["host", "port", "database", "user", "password", "ca"].forEach((field) => used.add(`mcp.online.fields.${field}`).add(`mcp.online.pg.${field}`));
		["verify", "ca", "none"].forEach((s) => used.add(`mcp.online.pg.securities.${s}`).add(`mcp.online.pg.securityHints.${s}`));
		["google.modes.append", "google.modes.replace", "google.continue", "google.signInWrite", "google.half", "google.halfReplaced", "sent", "pg.urlHint", "pg.notUrl"].forEach((key) => used.add(`mcp.online.${key}`));
		// fake data
		FIELD_TYPES.forEach((type) => used.add(`fakeData.types.${type}`));
		Object.keys(TYPE_GROUPS).forEach((group) => used.add(`fakeData.groups.${group}`));
		PRESET_IDS.forEach((preset) => used.add(`fakeData.presets.${preset}`));
		REGION_IDS.forEach((region) => used.add(`fakeData.regions.${region}`));
		["min", "max", "from", "to", "prefix", "start", "pattern", "values", "value", "empty"].forEach((option) => used.add(`fakeData.options.${option}`));
		["key", "duplicate", "conflict", "empty", "number", "range", "date", "start", "pattern", "values"].forEach((code) => used.add(`fakeData.errors.${code}`));
		["excelRows", "failed"].forEach((code) => used.add(`fakeData.result.${code}`));
		// automatic updates
		AUTOMATION_ERRORS.forEach((code) => used.add(`automations.errors.${code}`));
		["invalidData", "invalidAccess", "noRecipe", "tooMany", "tooManyAttempts", "notAvailable", "notFound", "running", "notConfirmed", "mailFailed"].forEach(
			(code) => used.add(`automations.problems.${code}`)
		);
		["keep", "none", "key", "header", "signIn"].forEach((type) => used.add(`automations.access.${type}`));
		["stop", "stopped", "confirm", "confirmed", "invalid", "busy"].forEach((page) => used.add(`automations.links.${page}.title`).add(`automations.links.${page}.text`));
		["stop", "confirm"].forEach((page) => used.add(`automations.links.${page}.button`));
		// API to Excel
		["none", "page", "offset", "cursor", "link"].forEach((type) => used.add(`apiToExcel.paging.types.${type}`).add(`apiToExcel.paging.help.${type}`));
		["param", "start", "path", "maxPages"].forEach((code) => used.add(`apiToExcel.errors.${code}`));
		["denied", "notFound", "tooMany", "server", "status", "redirect", "truncated", "notJson", "noList", "otherOrigin", "badNextUrl", "badCursor"].forEach(
			(code) => used.add(`apiToExcel.failure.${code}.title`).add(`apiToExcel.failure.${code}.text`)
		);

		expect(used.size).toBeGreaterThan(100);
		expect([...used].filter((key) => !known.has(key))).toEqual([]);
	});
});
