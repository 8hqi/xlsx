// What the automatic updates need, and their limits.
import { hasSecretKey } from "../secretBox";

export const MAX_PER_USER = 5;
export const MAX_FAILURES = 5; // in a row, then the user has to start it again
export const MAX_ATTEMPTS = 3; // runs that never ended: the server stopped, or this very run stopped it
export const RUN_MS = 5 * 60_000;
// longer than a run and its e-mail: after that, the process that held it is gone
export const LEASE_MS = 15 * 60_000;
export const CHECK_MS = 30_000;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const LANGUAGES = ["en", "fr", "ar"];
export const FORMATS = ["xlsx", "csv"];

/** Public address of the site: the links of the e-mails can't be guessed when nobody is asking for a page. */
export function siteUrl(env = process.env) {
	try {
		const { origin, protocol } = new URL(env.APP_URL);
		return /^https?:$/.test(protocol) ? origin : null;
	} catch {
		return null;
	}
}

/** The settings that are missing. The feature is off until there are none: it has no weaker way to work. */
export const missingSettings = (env = process.env) => [
	!hasSecretKey(env) && "AUTOMATION_KEY",
	!env.SMTP_HOST && "SMTP_HOST",
	!env.SMTP_FROM && !env.SMTP_USER && "SMTP_FROM",
	!siteUrl(env) && "APP_URL",
	!env.JWT_SECRET && "JWT_SECRET",
].filter(Boolean);

export const isAvailable = (env = process.env) => missingSettings(env).length === 0;
