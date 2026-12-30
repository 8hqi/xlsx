import { siteOrigin } from "@/lib/origin";

const isLocal = (hostname) => /^(localhost|.+\.localhost|127(\.\d+){3}|\[::1\])$/i.test(hostname);

/**
 * May this page call the MCP server? Any site may: no cookie is read and nothing is private. The protocol asks to stop
 * "DNS rebinding", a page that reaches a server through a name of its own that suddenly points to it:
 *   - a site opened on this computer only answers pages of this computer
 *   - a page may not claim to be the site itself under another name than APP_URL
 */
export function originAllowed(headers) {
	const value = headers.get("origin");
	if (value === null) return true; // not a browser
	let origin;
	try {
		origin = new URL(value);
	} catch {
		return false; // "null": a page that hides where it comes from
	}
	// desktop applications and extensions; a page of the web can't have these
	if (!/^https?:$/.test(origin.protocol)) return true;
	const site = new URL(siteOrigin(headers));
	if (isLocal(site.hostname)) return isLocal(origin.hostname);
	const sameName = [headers.get("host"), headers.get("x-forwarded-host")].includes(origin.host);
	return !(process.env.APP_URL && sameName && origin.host !== site.host);
}
