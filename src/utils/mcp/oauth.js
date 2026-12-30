// Signing in to an MCP server with OAuth 2.1, from the page: a public client with PKCE.
// Tokens are only returned to the caller, which keeps them in memory: never in the browser's storage, never in the database.
// `send` is given by the caller (performRequest in sendRequest.js, from the browser or through the MCP Data Kit server).

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const isLoopback = (host) => /^(localhost|127(\.\d+){3}|\[::1\])$/i.test(host);

/** An address credentials may be sent to: https, or this computer. Also keeps "javascript:" out of the sign in window. */
export function isSafeUrl(value) {
	try {
		const url = new URL(value);
		return !url.username && !url.password && (url.protocol === "https:" || (url.protocol === "http:" && isLoopback(url.hostname)));
	} catch {
		return false;
	}
}

/** The address that names the server when a token is asked for: no fragment, no slash at the end. */
export function canonicalResource(serverUrl) {
	const url = new URL(serverUrl);
	url.hash = "";
	url.search = "";
	return url.toString().replace(/\/+$/, "");
}

const wellKnown = (url, name) => {
	const { origin, pathname } = new URL(url);
	const path = pathname.replace(/\/+$/, "");
	return { origin, path, inserted: `${origin}/.well-known/${name}${path}` };
};

/** Where a server may describe who protects it, in the order to try. */
export function resourceMetadataUrls(serverUrl) {
	const { origin, path, inserted } = wellKnown(serverUrl, "oauth-protected-resource");
	return path ? [inserted, `${origin}/.well-known/oauth-protected-resource`] : [inserted];
}

/** Where an authorization server may describe itself, in the order to try. */
export function serverMetadataUrls(issuer) {
	const { origin, path, inserted } = wellKnown(issuer, "oauth-authorization-server");
	return path
		? [inserted, `${origin}/.well-known/openid-configuration${path}`, `${origin}${path}/.well-known/openid-configuration`]
		: [inserted, `${origin}/.well-known/openid-configuration`];
}

/** First of the addresses that answers with a JSON object, null when none does. */
async function firstObject(urls, send) {
	let refused = null;
	for (const url of urls) {
		try {
			const { status, body } = await send({ method: "GET", url, headers: { Accept: "application/json" } });
			if (status === 200 && isObject(body.json)) return body.json;
		} catch (e) {
			// a missing page is often sent without the headers a browser needs, and then looks like a network error
			if (e.code !== "network") throw e;
			refused = e;
		}
	}
	if (refused) throw refused;
	return null;
}

const covers = (resource, serverUrl) => {
	try {
		const a = new URL(resource);
		const b = new URL(serverUrl);
		const base = a.pathname.replace(/\/+$/, "");
		return a.origin === b.origin && (b.pathname === base || b.pathname.startsWith(`${base}/`));
	} catch {
		return false;
	}
};

/** a.example.com and b.example.com. Two sites under a shared suffix look alike too: this is one protection among others. */
const sameSite = (a, b) => {
	const [x, y] = [a, b].map((url) => new URL(url).hostname);
	const site = (host) => host.split(".").slice(-2).join(".");
	return x === y || (!isLoopback(x) && !isLoopback(y) && site(x) === site(y));
};

const sameIssuer = (a, b) => typeof a === "string" && a.replace(/\/$/, "") === b.replace(/\/$/, "");

/**
 * Finds where to sign in to a server.
 * @param {{ url, challenge?: { resource_metadata?, scope? }, send }} options challenge: what came with the 401
 * @returns {Promise<{ resource, issuer, authorize, token, register: string|null, documents: boolean, issInReply: boolean, scope: string }>}
 * @throws {{ code: "noOauth"|"noPkce"|"wrongResource"|"wrongIssuer"|"unsafe"|… }}
 */
export async function discoverOauth({ url, challenge = {}, send }) {
	// an online server has no reason to send anyone to a program of this computer
	const local = isLoopback(new URL(url).hostname);
	const allowed = (address) => isSafeUrl(address) && (local || !isLoopback(new URL(address).hostname));
	const given = challenge.resource_metadata;
	if (given && !allowed(given)) throw failure("unsafe");
	const protectedBy = await firstObject(given ? [given] : resourceMetadataUrls(url), send).catch((e) => {
		if (given || e.code !== "network") throw e;
		return null;
	});
	// a page describing another server must not get a token for this one
	if (protectedBy?.resource !== undefined && !covers(protectedBy.resource, url)) throw failure("wrongResource");

	const listed = protectedBy?.authorization_servers;
	// servers of the first version (2025-03-26) say nothing: they sign in themselves
	const issuer = Array.isArray(listed) && listed.length ? listed[0] : new URL(url).origin;
	if (!allowed(issuer)) throw failure("unsafe");
	const found = await firstObject(serverMetadataUrls(issuer), send);
	if (!found) throw failure("noOauth");
	if (!sameIssuer(found.issuer, issuer)) throw failure("wrongIssuer");
	const { authorization_endpoint: authorize, token_endpoint: token, registration_endpoint: register = null } = found;
	if (!authorize || !token) throw failure("noOauth");
	if (![authorize, token, ...(register ? [register] : [])].every(allowed)) throw failure("unsafe");
	const issInReply = found.authorization_response_iss_parameter_supported === true;
	// the page of an honest service, with the token address of someone else, would give them the code.
	// A reply that names its issuer is checked in finishSignIn; without it, both must be on the same site
	if (!issInReply && !sameSite(authorize, issuer)) throw failure("foreignSignIn");
	if (!found.code_challenge_methods_supported?.includes?.("S256")) throw failure("noPkce");

	return {
		resource: protectedBy?.resource ?? canonicalResource(url),
		issuer: found.issuer,
		authorize,
		token,
		register,
		documents: found.client_id_metadata_document_supported === true,
		issInReply,
		scope: challenge.scope ?? (Array.isArray(protectedBy?.scopes_supported) ? protectedBy.scopes_supported.join(" ") : ""),
	};
}

/** What the site says about itself to authorization servers (served at /oauth/mcp-client.json, see its route). */
export const clientDocument = (origin) => ({
	client_id: `${origin}/oauth/mcp-client.json`,
	client_name: "MCP Data Kit",
	client_uri: origin,
	redirect_uris: [`${origin}/oauth/mcp`],
	grant_types: ["authorization_code", "refresh_token"],
	response_types: ["code"],
	token_endpoint_auth_method: "none",
	application_type: "web",
});

/**
 * Who this page is for the authorization server: the client typed by the user, the document of the site, or a new
 * registration. @returns {{ id, secret?, method }}  @throws {{ code: "clientNeeded" }} when the user must give one
 */
export async function getClient({ server, origin, typed, send }) {
	if (typed?.id?.trim()) {
		const secret = typed.secret?.trim();
		return { id: typed.id.trim(), ...(secret && { secret }), method: secret ? "client_secret_post" : "none" };
	}
	const site = new URL(origin);
	const document = clientDocument(origin);
	// the authorization server reads the document itself: it can't from a site that is only on this computer
	if (server.documents && site.protocol === "https:" && !isLoopback(site.hostname)) return { id: document.client_id, method: "none" };
	if (!server.register) throw failure("clientNeeded");
	const { client_id, ...registration } = document;
	const { status, body } = await send({
		method: "POST",
		url: server.register,
		headers: { "Content-Type": "application/json", Accept: "application/json" },
		body: JSON.stringify({ ...registration, application_type: isLoopback(site.hostname) ? "native" : "web" }),
	});
	const made = body.json;
	if (status >= 300 || typeof made?.client_id !== "string") throw failure("clientNeeded");
	const secret = typeof made.client_secret === "string" ? made.client_secret : undefined;
	return { id: made.client_id, ...(secret && { secret }), method: made.token_endpoint_auth_method ?? (secret ? "client_secret_basic" : "none") };
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** The address of the sign in page, and what must be remembered until it comes back. */
export async function startSignIn({ server, client, origin }) {
	const flow = { state: random(), verifier: random(), redirectUri: `${origin}/oauth/mcp`, server, client };
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(flow.verifier));
	const url = new URL(server.authorize);
	const params = {
		response_type: "code", client_id: client.id, redirect_uri: flow.redirectUri, state: flow.state,
		code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: "S256", resource: server.resource,
		...(server.scope && { scope: server.scope }),
	};
	for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
	return { url: url.toString(), flow };
}

async function askToken({ server, client, params, send }) {
	const headers = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
	const form = new URLSearchParams({ ...params, resource: server.resource });
	if (client.secret && client.method === "client_secret_basic") {
		headers.Authorization = `Basic ${btoa(`${encodeURIComponent(client.id)}:${encodeURIComponent(client.secret)}`)}`;
	} else {
		form.set("client_id", client.id);
		if (client.secret) form.set("client_secret", client.secret);
	}
	const { status, body } = await send({ method: "POST", url: server.token, headers, body: form.toString() });
	const given = body.json;
	if (status >= 300 || typeof given?.access_token !== "string") {
		throw failure("tokenRefused", { message: String(given?.error_description ?? given?.error ?? status) });
	}
	if (given.token_type && !/^bearer$/i.test(given.token_type)) throw failure("tokenRefused", { message: String(given.token_type) });
	return { access: given.access_token, refresh: given.refresh_token ?? null, server, client };
}

/**
 * What the sign in page sent back (the parameters of the callback) -> the tokens.
 * @throws {{ code: "wrongState"|"wrongIssuer"|"denied"|"tokenRefused" }}
 */
export async function finishSignIn({ flow, params, send }) {
	const { server, client } = flow;
	if (params.state !== flow.state) throw failure("wrongState");
	// checked before anything else is read: the reply could come from another server
	if (params.iss ? params.iss !== server.issuer : server.issInReply) throw failure("wrongIssuer");
	if (params.error || !params.code) throw failure("denied", { message: String(params.error_description || params.error || "") });
	return askToken({
		server, client, send,
		params: { grant_type: "authorization_code", code: params.code, redirect_uri: flow.redirectUri, code_verifier: flow.verifier },
	});
}

/** New tokens from the refresh token; the old refresh token is kept when no other is given. */
export async function refreshTokens(tokens, send) {
	const { server, client, refresh } = tokens;
	const next = await askToken({ server, client, send, params: { grant_type: "refresh_token", refresh_token: refresh } });
	return { ...next, refresh: next.refresh ?? refresh };
}
