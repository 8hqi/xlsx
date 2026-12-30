// Runs a tool (or reads a resource) and gives its rows, all the pages included. Used by the page, by saved recipes and
// by the updates the server runs on its own: nothing here needs a browser.
import { fetchAll } from "../fetchPages";
import { argumentFields, toolPages } from "./extract";

export const MAX_ITEMS = 100_000;
/** Pause between two pages: the MCP Data Kit server takes 120 requests per minute from a user. */
export const PAGE_DELAY = { server: 600, browser: 100 };

// the server may send anything: only a text can be shown
const firstText = (...values) => values.find((v) => typeof v === "string" && v) ?? "";

/**
 * What a server offers, as one list.
 * @returns {{ id, kind: "tool"|"resource", name, title, description, tool?, uri? }[]}
 */
export const toSources = (tools, resources) => [
	...tools.map((tool) => ({
		id: `t:${tool.name}`, kind: "tool", tool, name: tool.name,
		title: firstText(tool.title, tool.annotations?.title, tool.name), description: firstText(tool.description),
	})),
	...resources.map((r) => ({ id: `r:${r.uri}`, kind: "resource", uri: r.uri, name: r.uri, title: firstText(r.title, r.name, r.uri), description: firstText(r.description) })),
];

export const fieldsOf = (source) => (source?.kind === "tool" ? argumentFields(source.tool) : []);

/** Runs a source once with a client of client.js. @returns the raw result (see resultData) */
export const callSource = (client, source, args, signal) =>
	source.kind === "tool" ? client.callTool(source.tool, args, { signal }) : client.readResource(source.uri, { signal });

/**
 * Reads the rows of a source, page after page.
 * @param {{ call, source, args, paging, list, maxPages?, maxItems?, delayMs?, signal?, onProgress?, first? }} options
 *   call(source, args, signal): runs it once, e.g. with callSource
 *   paging: of fetchPages.js ({ type: "none" } reads one page); list: { path: string[], single?: true }
 *   first: the result of the first page, when it is known already
 * @returns {Promise<{ items, pages, stopped, error? }>} error: the one thrown, with what it knows. Items read before it are kept.
 */
export async function runSource({ call, source, args, paging, list, maxPages = 50, maxItems = MAX_ITEMS, delayMs = PAGE_DELAY.browser, signal, onProgress = () => {}, first = null }) {
	let thrown = null;
	let known = first;
	const done = await fetchAll({
		paging, maxPages, maxItems, delayMs, signal, onProgress,
		...toolPages({
			args, fields: fieldsOf(source), paging, list,
			onError: (e) => { thrown = e; },
			call: (given, s) => {
				const ready = known && JSON.stringify(given) === JSON.stringify(args) ? known : null;
				known = null;
				return ready ?? call(source, given, s);
			},
		}),
	});
	return done.error ? { ...done, error: thrown && done.error.code !== "lost" ? thrown : done.error } : done;
}
