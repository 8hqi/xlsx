/** Public address of the site: APP_URL, or the one the browser used. */
export function siteOrigin(headers) {
	if (process.env.APP_URL) return new URL(process.env.APP_URL).origin;
	const first = (name) => headers.get(name)?.split(",")[0].trim();
	const host = first("x-forwarded-host") || first("host") || "localhost:3000";
	const proto = first("x-forwarded-proto") || (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
	try {
		return new URL(`${proto}://${host}`).origin;
	} catch {
		return "http://localhost:3000"; // a made-up Host header
	}
}
