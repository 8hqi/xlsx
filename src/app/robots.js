import { headers } from "next/headers";
import { siteOrigin } from "@/lib/origin";

// /robots.txt: everything public may be read; the accounts, the admin and the API may not
export default async function robots() {
	const origin = siteOrigin(await headers());
	return {
		rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/", "/account", "/automations", "/login", "/oauth/"] },
		sitemap: `${origin}/sitemap.xml`,
	};
}
