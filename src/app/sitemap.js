import { headers } from "next/headers";
import { publishedPosts } from "@/lib/blog";
import { siteOrigin } from "@/lib/origin";
import { postPath } from "@/utils/blog";
import { ALL_LOCALES, LOCALIZED_PATHS, localePath } from "@/landing/locales";

// in one language only
const PAGES = ["/support"];

// an article at its own address, naming its versions in the other languages (same translation key)
function articles(posts, origin) {
	const groups = new Map();
	for (const post of posts) {
		if (!post.translationKey) continue;
		const group = groups.get(post.translationKey) ?? {};
		group[post.lang] ??= `${origin}${postPath(post.slug, post.lang)}`;
		groups.set(post.translationKey, group);
	}
	return posts.map((post) => {
		const url = `${origin}${postPath(post.slug, post.lang)}`;
		const languages = groups.get(post.translationKey);
		const multilingual = languages && Object.keys(languages).length > 1;
		return {
			url,
			lastModified: post.updatedAt ?? post.publishedAt,
			...(multilingual && { alternates: { languages: { ...languages, "x-default": languages.en ?? url } } }),
		};
	});
}

// /sitemap.xml, for search engines. The home page and the tools are listed in every language,
// each entry naming the others (hreflang).
export default async function sitemap() {
	const origin = siteOrigin(await headers());
	const posts = await publishedPosts();
	const localized = LOCALIZED_PATHS.flatMap((path) => {
		const languages = Object.fromEntries(ALL_LOCALES.map((code) => [code, `${origin}${localePath(path, code)}`]));
		languages["x-default"] = `${origin}${path}`;
		return ALL_LOCALES.map((code) => ({ url: `${origin}${localePath(path, code)}`, alternates: { languages } }));
	});
	return [
		...localized,
		...PAGES.map((path) => ({ url: `${origin}${path}` })),
		...articles(posts, origin),
	];
}
