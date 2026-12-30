import { publishedPosts, isAdmin } from "@/lib/blog";
import { getCurrentUser } from "@/lib/auth";
import { createI18n } from "@/i18n";
import { localeAlternates, localePath } from "@/landing/locales";
import { addressLanguage, pageLanguage } from "@/landing/pageLanguage";
import SiteHeader from "@/Components/SiteHeader";
import PostList from "@/Components/Blog/PostList";

// also served at /fr/blog and /ar/blog (src/middleware.js): the articles of that language come first
export async function generateMetadata() {
	const page = await pageLanguage();
	const i18n = createI18n(page.lang);
	const title = `${i18n.t("blog.title")} | MCP Data Kit`;
	const description = i18n.t("blog.text");
	return {
		title: { absolute: title },
		description,
		alternates: localeAlternates("/blog", addressLanguage(page)),
		openGraph: { title, description, url: localePath("/blog", addressLanguage(page)) },
	};
}

export default async function Page() {
	const [posts, user, page] = await Promise.all([publishedPosts(), getCurrentUser(), pageLanguage()]);
	return (
		<>
			<SiteHeader onField />
			<PostList
				posts={posts.map((p) => ({ slug: p.slug, lang: p.lang, title: p.title, excerpt: p.excerpt, coverUrl: p.coverUrl, publishedAt: p.publishedAt?.toISOString() }))}
				admin={isAdmin(user)}
				lang={page.fromAddress ? page.lang : null}
			/>
		</>
	);
}
