import { cookies, headers } from "next/headers";
import { siteOrigin } from "@/lib/origin";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";
import { createI18n } from "@/i18n";
import Home from "@/home/Home";
import { localeAlternates, localePath } from "@/landing/locales";
import { addressLanguage, pageLanguage } from "@/landing/pageLanguage";

// also served at /fr and /ar (src/middleware.js)
export async function generateMetadata() {
	const page = await pageLanguage();
	const i18n = createI18n(page.lang);
	const title = i18n.t("home.meta.title");
	const description = i18n.t("home.meta.description");
	return {
		title: { absolute: title },
		description,
		alternates: localeAlternates("/", addressLanguage(page)),
		openGraph: { title, description, url: localePath("/", addressLanguage(page)) },
	};
}

// who publishes the site, and the site itself, for search engines and assistants
const structuredData = (lang, description, origin) => ({
	"@context": "https://schema.org",
	"@graph": [
		{ "@type": "Organization", "@id": `${origin}/#organization`, name: "MCP Data Kit", url: `${origin}/`, logo: `${origin}/images/brand/mascot-logo.webp` },
		{ "@type": "WebSite", "@id": `${origin}/#website`, name: "MCP Data Kit", url: origin + localePath("/", lang), inLanguage: lang, description, publisher: { "@id": `${origin}/#organization` } },
	],
});

export default async function Page() {
	const session = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
	const page = await pageLanguage();
	const json = structuredData(addressLanguage(page), createI18n(page.lang).t("home.meta.description"), siteOrigin(await headers()));
	return (
		<>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(json).replace(/</g, "\\u003c") }} />
			<Home signedIn={Boolean(session)} username={session?.username} />
		</>
	);
}
