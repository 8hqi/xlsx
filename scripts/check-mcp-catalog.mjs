// Checks the servers of src/utils/mcp/catalog.js as a browser and as the XLSX server would reach them, and says what
// no longer matches the list. Nothing is signed in to, registered or run: only what anyone may ask is asked.
//   node scripts/check-mcp-catalog.mjs                  every entry
//   node scripts/check-mcp-catalog.mjs notion stripe    some of them
//   node scripts/check-mcp-catalog.mjs https://…/mcp    a server that could be added
//   --docs                                              also looks for the address in the documentation of the service
//   --json                                              everything that was measured
import { CATALOG } from "../src/utils/mcp/catalog.js";
import { createMcpClient } from "../src/utils/mcp/client.js";
import { discoverOauth } from "../src/utils/mcp/oauth.js";

const ORIGIN = "https://example.com"; // any site but the service's own
const TIMEOUT = 15000;
const PARALLEL = 6;
// what the client sends once signed in (client.js); the headers of the newest protocol can be refused, not these
const LATER = ["authorization", "content-type", "mcp-protocol-version"];

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const words = (header) => (header ?? "").toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);

const request = (url, options) =>
	fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT) }).catch((e) => {
		throw failure("network", { message: e.cause?.code ?? e.cause?.message ?? e.name });
	});

const allowsOrigin = (response) => ["*", ORIGIN].includes(response.headers.get("access-control-allow-origin"));

/** Would a browser send this request? Asks as it does, with OPTIONS. */
async function preflight(url, names, method = "POST") {
	const response = await request(url, {
		method: "OPTIONS",
		redirect: "manual",
		headers: { Origin: ORIGIN, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": [...names].sort().join(",") },
	});
	const allowed = words(response.headers.get("access-control-allow-headers"));
	// "*" does not cover Authorization
	const refused = names.filter((name) => !allowed.includes(name) && !(allowed.includes("*") && name !== "authorization"));
	return { ok: response.ok && allowsOrigin(response) && refused.length === 0, refused };
}

const readable = (response) => {
	const exposed = words(response.headers.get("access-control-expose-headers"));
	const always = ["cache-control", "content-language", "content-length", "content-type", "expires", "last-modified", "pragma"];
	return [...response.headers].filter(([name]) => always.includes(name) || exposed.includes("*") || exposed.includes(name));
};

/** The first JSON-RPC message of a reply, sent whole or as events. */
const messageOf = (text) => {
	const data = text.trimStart().startsWith("{") ? [text] : text.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5));
	for (const part of data) {
		try {
			const json = JSON.parse(part);
			if (json.result || json.error) return json;
		} catch { /* not this one */ }
	}
	return null;
};

/** `send` of client.js and of oauth.js, with the rules of a browser or without. */
function sender(asBrowser, seen = {}) {
	return async ({ method = "POST", url, headers = {}, message, body }) => {
		const simple = method === "GET";
		if (asBrowser && !simple) {
			const { ok } = await preflight(url, Object.keys(headers).map((h) => h.toLowerCase()).filter((h) => h !== "accept"), method);
			if (!ok) throw failure("network", { message: "CORS" });
		}
		const response = await request(url, {
			method, redirect: simple ? "follow" : "manual", body: message ? JSON.stringify(message) : body,
			headers: { ...headers, ...(asBrowser && { Origin: ORIGIN }) },
		});
		if (asBrowser && !allowsOrigin(response)) {
			await response.body?.cancel();
			throw failure("network", { message: "CORS" });
		}
		if (message) seen.session = words(response.headers.get("access-control-expose-headers")).some((h) => h === "mcp-session-id" || h === "*");
		const text = await response.text();
		let json;
		try { json = JSON.parse(text); } catch { /* a page */ }
		return { status: response.status, headers: asBrowser ? readable(response) : [...response.headers], reply: messageOf(text), text, body: { json } };
	};
}

/**
 * @param wanted "key" for a service listed as such, whatever its sign in page says: its documentation decides
 * @returns {{ signIn, via, ownApp?, ...}} what the entry should say; error when it can't be used
 */
async function reach(url, via, wanted) {
	const asBrowser = via === "browser";
	const seen = {};
	const send = sender(asBrowser, seen);
	const client = createMcpClient({ url, via, send });
	try {
		const { version } = await client.connect();
		const tools = await client.listTools();
		client.close();
		return { signIn: "none", via, version, tools: tools.length };
	} catch (e) {
		if (e.code !== "auth") return { via, error: [e.code, e.status, e.message !== e.code && e.message].filter(Boolean).join(" ") };
		if (asBrowser) {
			const later = await preflight(url, LATER);
			if (!later.ok) return { via, error: `CORS refuses ${later.refused.join(", ")}` };
		}
		// false: if the server gives a session id, a page can't read it and the client says so (sessionHidden)
		const session = asBrowser ? { session: seen.session } : {};
		if (wanted === "key") return { signIn: "key", via, ...session };
		try {
			const found = await discoverOauth({ url, challenge: e.challenge, send });
			const automatic = found.documents ? "document" : found.register ? "registration" : null;
			if (asBrowser) {
				// asking for a token needs no preflight, but its answer can't be seen without signing in: this is the nearest sign
				for (const address of [found.token, ...(automatic === "registration" ? [found.register] : [])]) {
					if (!(await preflight(address, ["content-type"])).ok) return { via, error: `CORS ${new URL(address).pathname}` };
				}
			}
			return { signIn: "oauth", via, ...(!automatic && { ownApp: true }), client: automatic ?? "none", issuer: found.issuer, ...session };
		} catch (reason) {
			// a server that only takes keys has no sign in page: the credentials form is used
			return { signIn: "key", via, oauth: reason.code, ...session };
		}
	}
}

/** Is the address still in the documentation? */
async function documented({ docs, url }) {
	const response = await request(docs, { headers: { Accept: "text/html" } }).catch(() => null);
	if (!response?.ok) return `no page (${response?.status ?? "network"})`;
	const { host, pathname } = new URL(url);
	const page = await response.text();
	// apart: "https://<your host>/api/v4/mcp" is a way to write it
	return page.includes(host) && page.includes(pathname.replace(/\/$/, "")) ? "yes" : "not found";
}

async function check({ id, url, signIn }) {
	const attempt = (via) => reach(url, via, signIn).catch((e) => ({ via, error: e.message }));
	const direct = await attempt("browser");
	if (!direct.error && !direct.ownApp && !direct.oauth) return { id, url, ...direct };
	const server = await attempt("server");
	// the XLSX server is only worth an account when it brings something
	if (!direct.error && (server.error || server.ownApp || server.oauth)) return { id, url, ...direct };
	return { id, url, ...server, refused: direct.error ?? direct.oauth ?? "own app needed" };
}

const options = process.argv.slice(2).filter((a) => a.startsWith("--"));
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const wanted = args.length
	? args.map((a) => (a.startsWith("https://") ? { id: new URL(a).host, url: a } : CATALOG.find(({ id }) => id === a) ?? { id: a, error: "not in the list" }))
	: CATALOG;
const results = new Array(wanted.length);
let next = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => {
	while (next < wanted.length) {
		const i = next++;
		const found = wanted[i].url ? await check(wanted[i]) : wanted[i];
		if (options.includes("--docs") && wanted[i].docs) found.docs = await documented(wanted[i]);
		const listed = CATALOG.find((entry) => entry.url === wanted[i].url);
		const wrong = found.error ? ["unusable"] : !listed ? ["new"]
			: ["signIn", "via", "ownApp"].filter((key) => listed[key] !== found[key]);
		if (found.docs && found.docs !== "yes") wrong.push("docs");
		results[i] = { ...found, list: wrong.length ? wrong.join(", ") : "ok" };
	}
}));

if (options.includes("--json")) console.log(JSON.stringify(results, null, 2));
else {
	console.table(Object.fromEntries(results.map(({ id, signIn, via, client, version, tools, oauth, refused, error, session, docs, list }) =>
		[id, { signIn, via, client: client ?? "", protocol: version ? `${version}, ${tools} tools` : "", browser: refused ?? "", session: session ?? "", problem: error ?? oauth ?? "", ...(docs && { docs }), list }])));
}
process.exitCode = results.some(({ list }) => !["ok", "new"].includes(list)) ? 1 : 0;
