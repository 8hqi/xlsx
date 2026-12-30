// What the page and the server both know about a PostgreSQL destination.
export const PG_MAX_ROWS = 20_000;
export const PG_MAX_BYTES = 8 * 1024 * 1024;
export const PG_NAME_BYTES = 63; // PostgreSQL cuts longer names without an error
const MAX_CA = 64 * 1024;

const decode = (text) => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text; // a "%" typed as it is
	}
};

/**
 * postgresql://user:password@host:port/database?… -> the fields, or null when it isn't one.
 * The last "@" ends the password: many are pasted without being encoded. The options (sslmode…) are left out: the
 * security of the connection is a choice of the page.
 */
export function parsePgUrl(text) {
	const match = /^postgres(?:ql)?:\/\/(?:(.*)@)?(\[[\da-f:.]+\]|[^:/?#@[\]]+)(?::(\d+))?(?:\/([^?#]*))?(?:[?#].*)?$/i.exec(text.trim());
	if (!match) return null;
	const [, who = "", host, port = "5432", database = ""] = match;
	const colon = who.indexOf(":");
	const user = decode(colon < 0 ? who : who.slice(0, colon));
	return { host, port, database: decode(database) || user, user, password: colon < 0 ? "" : decode(who.slice(colon + 1)) };
}

const short = (v) => typeof v === "string" && v.length > 0 && v.length <= 1000 && !v.includes("\0");

/** The first field that can't be used ("host"|"port"|"database"|"user"|"password"|"ca"), or null. */
export function connectionProblem(connection) {
	const { host, port, database, user, password, ca = "" } = connection ?? {};
	// a name or an address: never the path of a local socket
	if (!short(host) || host.length > 255 || !/^(\[[\da-f:.]+\]|[\da-f:]*:[\da-f:.]*|[\p{L}\p{N}._-]+)$/iu.test(host)) return "host";
	if (!/^\d{1,5}$/.test(String(port)) || Number(port) < 1 || Number(port) > 65535) return "port";
	if (!short(database)) return "database";
	if (!short(user)) return "user";
	if (!short(password)) return "password";
	if (typeof ca !== "string" || ca.length > MAX_CA || (ca.trim() && !ca.includes("-----BEGIN CERTIFICATE-----"))) return "ca";
	return null;
}
