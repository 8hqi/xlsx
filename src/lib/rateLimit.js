// Fixed window rate limiting kept in memory: enough for one server process.
// With several instances, each one counts on its own (use a shared store such as Redis then).

const buckets = new Map();
let lastSweep = 0;

/**
 * Counts one attempt for `key` (or `cost` of them; 0 only asks) and tells whether it is allowed.
 * @returns {{ ok: boolean, retryAfter: number }} retryAfter in seconds when refused
 */
export function hit(key, { limit, windowMs }, now = Date.now(), cost = 1) {
	if (now - lastSweep > 60_000) {
		for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
		lastSweep = now;
	}
	let bucket = buckets.get(key);
	if (!bucket || bucket.reset <= now) {
		bucket = { count: 0, reset: now + windowMs };
		buckets.set(key, bucket);
	}
	bucket.count += cost;
	if (bucket.count > limit) return { ok: false, retryAfter: Math.ceil((bucket.reset - now) / 1000) };
	return { ok: true, retryAfter: 0 };
}

/** Forgets the attempts of a key, e.g. after a successful sign in. */
export const reset = (key) => buckets.delete(key);

export const LIMITS = {
	login: { limit: 8, windowMs: 15 * 60_000 },
	// per account, whatever address the attempts claim to come from
	loginAccount: { limit: 20, windowMs: 15 * 60_000 },
	register: { limit: 5, windowMs: 60 * 60_000 },
	contact: { limit: 5, windowMs: 60 * 60_000 },
	// e-mails about new messages, for the whole site
	contactEmail: { limit: 30, windowMs: 60 * 60_000 },
	proxy: { limit: 120, windowMs: 60_000 },
	password: { limit: 8, windowMs: 15 * 60_000 },
	// public links of shared structures: colleagues may share one office address
	shared: { limit: 60, windowMs: 60_000 },
	// assistants using the tools (api/mcp): many people may share the address of one assistant; slow calls count more
	mcp: { limit: 120, windowMs: 60_000 },
	// milliseconds of work for all of them together, whatever address they claim: the rest of the site has to stay quick
	mcpWork: { limit: 20_000, windowMs: 60_000 },
	// connections to the databases of the users
	database: { limit: 40, windowMs: 10 * 60_000 },
	googleSheets: { limit: 30, windowMs: 10 * 60_000 },
	// automatic updates: connections to a server to check an access, runs asked for by hand, links to confirm an address
	automationCheck: { limit: 20, windowMs: 15 * 60_000 },
	automationRun: { limit: 5, windowMs: 60 * 60_000 },
	// the chat of /mcp, paid by the site: per user, then for everyone together. A question takes a few requests
	chat: { limit: 60, windowMs: 60 * 60_000 },
	chatDay: { limit: 200, windowMs: 24 * 60 * 60_000 },
	chatAll: { limit: 2000, windowMs: 24 * 60 * 60_000 },
	confirmEmail: { limit: 5, windowMs: 24 * 60 * 60_000 },
	automationLink: { limit: 60, windowMs: 60_000 },
};
