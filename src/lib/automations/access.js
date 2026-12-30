// The access to a server given for an automatic update: a key in headers, or an OAuth sign in. Encrypted in the database.
import { isPlainObject } from "@/utils/jsonGraph";
import { isSafeUrl } from "@/utils/mcp/oauth";
import { jsonSize } from "../validate";
import { seal, unseal } from "../secretBox";

const MAX_HEADERS = 10;
const MAX_BYTES = 32 * 1024;
// written by the client of the protocol, or meaningless once the request leaves this server
const RESERVED = /^(host|connection|content-length|content-type|accept|cookie|transfer-encoding|upgrade|te|trailer|keep-alive|expect|proxy-.*|mcp-.*)$/i;
const isText = (v, max = 8192) => typeof v === "string" && v.length > 0 && v.length <= max;

function cleanHeaders(headers) {
	if (!isPlainObject(headers)) return null;
	const entries = Object.entries(headers);
	if (entries.length === 0 || entries.length > MAX_HEADERS) return null;
	const ok = entries.every(([k, v]) => /^[\w!#$%&'*+.^`|~-]{1,100}$/.test(k) && !RESERVED.test(k) && isText(v) && /^[\t\x20-\x7e\x80-\xff]+$/.test(v));
	return ok ? { type: "headers", headers: Object.fromEntries(entries) } : null;
}

function cleanTokens({ access, refresh, server, client }, url) {
	if (!isText(access) || !isText(refresh) || !isPlainObject(server) || !isPlainObject(client)) return null;
	if (!isText(client.id, 2000) || (client.secret !== undefined && !isText(client.secret))) return null;
	if (!isText(server.token, 2000) || !isSafeUrl(server.token) || !isText(server.resource, 2000)) return null;
	// the token is for this server, not for another one
	try {
		if (new URL(server.resource).origin !== new URL(url).origin) return null;
	} catch {
		return null;
	}
	return {
		type: "oauth", access, refresh, server: { token: server.token, resource: server.resource },
		client: { id: client.id, ...(client.secret && { secret: client.secret }), method: String(client.method ?? "none").slice(0, 50) },
	};
}

/** What the page sent -> { type: "none" | "headers" | "oauth", … }, or null when anything in it is wrong. */
export function cleanAccess(input, url) {
	if (!isPlainObject(input) || jsonSize(input) > MAX_BYTES) return null;
	if (input.type === "none") return { type: "none" };
	if (input.type === "headers") return cleanHeaders(input.headers);
	return input.type === "oauth" ? cleanTokens(input, url) : null;
}

const owner = ({ id, userId }) => `automation:${id}:${userId}`;

/** The columns of the database for an access. record: { id, userId } */
export const accessData = (access, record, env = process.env) => ({
	accessType: access.type,
	secret: access.type === "none" ? null : seal(JSON.stringify(access), owner(record), env),
});

/** @throws {{ code: "sealed" }} */
export const readAccess = (record, env = process.env) =>
	(record.accessType === "none" ? { type: "none" } : JSON.parse(unseal(record.secret, owner(record), env)));

/** Takes the secrets out of a text: a server may repeat the key it refused. */
export function hideSecrets(text, access) {
	const secrets = access.type === "headers"
		// also the key alone, after "Bearer "
		? Object.values(access.headers).flatMap((v) => [v, ...v.split(/\s+/)])
		: [access.access, access.refresh, access.client?.secret];
	return secrets.filter((s) => s?.length >= 6).sort((a, b) => b.length - a.length).reduce((out, s) => out.replaceAll(s, "***"), text);
}
