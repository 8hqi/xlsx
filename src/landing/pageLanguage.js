import { cookies, headers } from "next/headers";
import { LANG_COOKIE, resolveLanguage } from "@/i18n/settings";
import { LOCALE_HEADER, PREFIXED_LOCALES } from "./locales";

/**
 * The language of the page being rendered, on the server.
 * fromAddress: the address named it (/fr/..., /ar/...), set by the middleware. Otherwise the visitor's choice
 * (cookie) or their browser's languages; the address of such a page is the English one.
 */
export async function pageLanguage() {
	const h = await headers();
	const named = h.get(LOCALE_HEADER);
	if (PREFIXED_LOCALES.includes(named)) return { lang: named, fromAddress: true };
	const lang = resolveLanguage((await cookies()).get(LANG_COOKIE)?.value, h.get("accept-language") ?? "");
	return { lang, fromAddress: false };
}

/** The language whose address a page has: the named one, or English. */
export const addressLanguage = ({ lang, fromAddress }) => (fromAddress ? lang : "en");
