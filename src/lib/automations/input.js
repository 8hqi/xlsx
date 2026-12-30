// What the page sends about an automatic update, checked: used when one is made and when one is changed.
import { NextResponse } from "next/server";
import { cleanAccess } from "./access";
import { CHECK_MS, FORMATS, LANGUAGES } from "./config";
import { openRecipe } from "./extract";
import { describeError } from "./run";
import { cleanSchedule } from "./schedule";

export const cleanFormat = (format) => (FORMATS.includes(format) ? format : null);
export const cleanLanguage = (language) => (LANGUAGES.includes(language) ? language : "en");
export { cleanAccess, cleanSchedule };

export const notAvailable = () => NextResponse.json({ code: "notAvailable" }, { status: 503 });
export const notFound = () => NextResponse.json({ code: "notFound" }, { status: 404 });
export const tooMany = ({ retryAfter }) =>
	NextResponse.json({ code: "tooManyAttempts" }, { status: 429, headers: { "Retry-After": String(retryAfter) } });

/**
 * Tries an access before it is kept: the server answers, the tool is there and only reads.
 * @returns {Promise<{ access } | { refused: Response }>} access: it may have been renewed meanwhile
 */
export async function tryAccess(recipe, given) {
	let access = given;
	const accesses = [given];
	try {
		const { close } = await openRecipe({
			recipe, access, signal: AbortSignal.timeout(CHECK_MS),
			onTokens: async (next) => { access = next; accesses.push(next); },
		});
		close();
		return { access };
	} catch (e) {
		const { resource_metadata, scope } = e?.challenge ?? {};
		return { refused: NextResponse.json({
			code: "refused",
			error: describeError(e, ...accesses),
			// what the page needs to sign in
			...(e?.code === "auth" && { challenge: { ...(resource_metadata && { resource_metadata }), ...(scope && { scope }) } }),
		}, { status: 422 }) };
	}
}
