// The small pages behind the links of the e-mails. They work without signing in and without JavaScript.
// Opening one changes nothing: mail programs open the links by themselves. Only its button does.
import { randomUUID } from "node:crypto";
import { createI18n } from "@/i18n";
import { languageDir, resolveLanguage } from "@/i18n/settings";
import { clientIp } from "../auth";
import { LIMITS, hit } from "../rateLimit";
import { cleanLanguage } from "./input";

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `
body{margin:0;min-height:100vh;display:grid;place-items:center;font:1.0625rem/1.55 "IBM Plex Sans","IBM Plex Sans Arabic",system-ui,sans-serif;color:#172036;background:#b7c4ff}
main{box-sizing:border-box;width:min(100% - 2rem,34rem);padding:2rem;background:#fff;border-radius:1.25rem;box-shadow:0 8px 0 #8294ec}
h1{margin:0 0 .75rem;font-size:1.625rem;line-height:1.25}p{margin:0 0 1.25rem;overflow-wrap:anywhere}
button{min-height:2.75rem;padding:0 1.25rem;font:inherit;font-weight:600;color:#fff;background:#2f45d8;border:0;border-radius:.625rem;box-shadow:0 4px 0 #1b2a8a;cursor:pointer}
button:hover{background:#2536b8}a{color:#1b2a8a}:focus-visible{outline:3px solid #1b2a8a;outline-offset:3px}`;

/**
 * @param {{ language, key: string, values?: object, button?: boolean, status?: number }} page
 *   key: its texts are automations.links.<key>.title, .text and, with a button, .button. The button sends the same address with POST.
 */
export function linkPage({ language, key, values = {}, button = false, status = 200 }) {
	const lang = cleanLanguage(language);
	const t = createI18n(lang).getFixedT(lang);
	const say = (name) => escapeHtml(t(`automations.links.${key}.${name}`, values));
	const nonce = randomUUID();
	const html = `<!doctype html>
<html lang="${lang}" dir="${languageDir(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${say("title")}</title><style nonce="${nonce}">${STYLE}</style></head>
<body><main><h1>${say("title")}</h1><p>${say("text")}</p>${button
	? `<form method="post"><button type="submit">${say("button")}</button></form>`
	: `<a href="/automations">${escapeHtml(t("automations.links.back"))}</a>`}</main></body></html>`;
	return new Response(html, {
		status,
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
			"Cache-Control": "no-store",
			// the address of the page holds the token
			"Referrer-Policy": "no-referrer",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

export const tokenOf = (request) => new URL(request.url).searchParams.get("token");

/** true when this visitor opened too many links */
export const isFlood = (request) => !hit(`automationLink:${clientIp(request)}`, LIMITS.automationLink).ok;

// nothing says which language the link was sent in
const asked = (request) => resolveLanguage(null, request.headers.get("accept-language") ?? "");
export const busyPage = (request) => linkPage({ language: asked(request), key: "busy", status: 429 });
export const badLinkPage = (request) => linkPage({ language: asked(request), key: "invalid", status: 400 });
