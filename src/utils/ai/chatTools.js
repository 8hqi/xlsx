// What the AI of the chat gets from an MCP server: its tools under names every service accepts, and results made short.
import { valueAt } from "../fetchPages";
import { isPlainObject } from "../jsonGraph";
import { resultData, rowSources } from "../mcp/extract";

export const FORMAT_TOOL = "choose_format";
export const CHAT_FORMATS = ["xlsx", "csv", "json", "jsonl", "pdf"];
/** The services take no more than about a hundred tools: the first ones of the server are given. */
export const MAX_SERVER_TOOLS = 99;
const MAX_TEXT = 12_000;

const formatTool = {
	name: FORMAT_TOOL,
	description: "Chooses the format of the file for the rows that are on the page. The person then clicks to save it.",
	schema: { type: "object", properties: { format: { type: "string", enum: CHAT_FORMATS } }, required: ["format"], additionalProperties: false },
};

/**
 * @param {object[]} sources of toSources (runSource.js)
 * @returns {{ tools: { name, description, schema }[], sourceOf: Map<string, object>, left: number }}
 *   sourceOf: the source behind each name; left: tools of the server that were not given
 */
export function chatTools(sources) {
	const all = sources.filter((s) => s.kind === "tool");
	const sourceOf = new Map();
	const tools = all.slice(0, MAX_SERVER_TOOLS).map((source) => {
		const plain = source.name.replace(/[^\w-]/g, "_").replace(/^(?![A-Za-z_])/, "_").slice(0, 56);
		let name = plain;
		for (let n = 2; sourceOf.has(name) || name === FORMAT_TOOL; n++) name = `${plain}_${n}`;
		sourceOf.set(name, source);
		const given = source.tool.inputSchema;
		return {
			name,
			description: (source.description || source.title).slice(0, 2000),
			schema: { ...(isPlainObject(given) && given), type: "object", properties: isPlainObject(given?.properties) ? given.properties : {} },
		};
	});
	return { tools: [...tools, formatTool], sourceOf, left: all.length - tools.length };
}

const cut = (text) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (cut)` : text);

/**
 * The result of a tool, short enough for the AI. The page keeps all of it.
 * @param {{ morePages?: boolean|"maybe" }} options the list goes on after this page
 */
export function resultForChat(result, { morePages = false } = {}) {
	const { json, text } = resultData(result);
	if (json === undefined) return cut(text) || "(empty)";
	const more = morePages ? { more_pages: morePages } : {};
	const [list] = rowSources(json);
	const whole = JSON.stringify(json);
	if (whole.length <= MAX_TEXT) return JSON.stringify({ ...more, ...(list && !list.single && { rows: list.count }), data: json });
	const rows = list && !list.single ? valueAt(json, list.path) : null;
	if (!Array.isArray(rows)) return cut(whole);
	const first = [];
	let size = 0;
	for (const row of rows) {
		size += JSON.stringify(row).length + 1;
		if (size > MAX_TEXT) break;
		first.push(row);
	}
	if (first.length === 0) return JSON.stringify({ ...more, rows: rows.length, shown: 0, start_of_first_row: JSON.stringify(rows[0]).slice(0, MAX_TEXT) });
	return JSON.stringify({ ...more, rows: rows.length, shown: first.length, data: first });
}
