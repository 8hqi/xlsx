// The work of an automatic update: reading the rows of a recipe, then making the file. Nothing here knows the database.
import { buildTables, expandRows } from "@/utils/dbMapping";
import { createMcpClient } from "@/utils/mcp/client";
import { isReadOnly } from "@/utils/mcp/extract";
import { refreshTokens } from "@/utils/mcp/oauth";
import { callSource, fieldsOf, runSource, toSources } from "@/utils/mcp/runSource";
import { structureProblem } from "@/utils/structure";
import { newTableFile } from "@/utils/tableFile";
import { MAX_FILE_BYTES } from "./config";
import { createSender } from "./send";

const MAX_PAGES = 200;
const MAX_ROWS = 50_000;
const MAX_CELLS = 2_000_000;
const PAGE_DELAY_MS = 250;

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });

/**
 * Connects to the server of a recipe and finds what the recipe reads.
 * onTokens(access): the sign in was renewed; the refresh token before it may be dead already, so it must be kept at once.
 * @returns {Promise<{ source, call, close }>}
 * @throws the codes of client.js, and "noTool", "notReadOnly", "argsGone", "signInAgain"
 */
export async function openRecipe({ recipe, access: given, signal, onTokens = async () => {}, sender = createSender({ signal }) }) {
	let access = given;
	const client = createMcpClient({
		url: recipe.url, via: "server", send: sender.send,
		getHeaders: () => (access.type === "headers" ? access.headers : access.type === "oauth" ? { Authorization: `Bearer ${access.access}` } : {}),
	});

	/** Runs a request; an expired sign in is renewed once. A 401 means that nothing was run. */
	const withAccess = async (work) => {
		try {
			return await work();
		} catch (e) {
			if (e.code !== "auth" || access.type !== "oauth") throw e;
			if (e.status !== 401) throw failure("signInAgain");
			try {
				access = { type: "oauth", ...await refreshTokens(access, sender.request) };
			} catch (refused) {
				// a sign in service that is down (its message is then the status) says nothing about the access
				if (refused.code !== "tokenRefused" || /^(408|429|5\d\d)$/.test(refused.message)) throw failure("unreachable");
				throw failure("signInAgain");
			}
			await onTokens(access);
			return work();
		}
	};

	const { kind, name } = recipe.source;
	try {
		await withAccess(() => client.connect({ signal }));
		let source = { kind, uri: name, name };
		if (kind === "tool") {
			source = toSources(await withAccess(() => client.listTools({ signal })), []).find((s) => s.name === name);
			if (!source) throw failure("noTool", { message: name });
			// nothing that may change data runs while nobody is looking
			if (!isReadOnly(source.tool)) throw failure("notReadOnly", { message: name });
			// without a filter it no longer knows, the tool could give everything
			const known = fieldsOf(source).map((f) => f.name);
			const gone = [...Object.keys(recipe.args), recipe.paging.param].filter((n) => n && !known.includes(n));
			if (gone.length) throw failure("argsGone", { message: [...new Set(gone)].join(", ") });
		}
		return { source, call: (s, args, inner) => withAccess(() => callSource(client, s, args, inner)), close: () => client.close() };
	} catch (e) {
		client.close();
		throw e;
	}
}

/** The rows of a recipe -> { bytes, count, unread, cut }: unread: values that don't fit their column; cut: texts too long for Excel */
export function makeFile({ items, recipe, format, name }) {
	const { table } = recipe;
	if (structureProblem(table)) throw failure("structure");
	const count = expandRows(items, table.rowsFrom).length;
	if (count > MAX_ROWS || count * table.columns.length > MAX_CELLS) throw failure("tooMuchData");
	const [{ rows, issues }] = buildTables(items, { tables: [table] });
	const { bytes, cut } = newTableFile(format, { name, columns: table.columns, rows });
	if (bytes.length > MAX_FILE_BYTES) throw failure("fileTooBig");
	return { bytes, count, cut, unread: [...issues.values()].reduce((sum, n) => sum + n, 0) };
}

/**
 * Runs a recipe from start to end.
 * @returns {Promise<{ bytes, count, cut, unread, partial: boolean }>} partial: the list goes on after the limit
 */
export async function extract({ recipe, access, format, name, signal, onTokens, delayMs = PAGE_DELAY_MS }) {
	const { source, call, close } = await openRecipe({ recipe, access, signal, onTokens });
	try {
		const done = await runSource({
			call, source, args: recipe.args, paging: recipe.paging, list: recipe.list, signal, delayMs,
			maxPages: Math.min(recipe.maxPages, MAX_PAGES), maxItems: MAX_ROWS,
		});
		if (done.stopped === "aborted") throw failure("aborted");
		// half a list would look like the whole one
		if (done.error) throw done.error;
		return { ...makeFile({ items: done.items, recipe, format, name }), partial: ["maxPages", "maxItems"].includes(done.stopped) };
	} finally {
		close();
	}
}
