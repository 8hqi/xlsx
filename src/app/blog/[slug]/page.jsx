import { notFound, permanentRedirect } from "next/navigation";
import { readablePost, translationsOf } from "@/lib/blog";
import { postPath } from "@/utils/blog";
import { pageLanguage } from "@/landing/pageLanguage";
import SiteHeader from "@/Components/SiteHeader";
import Article from "@/Components/Blog/Article";

// also served at /fr/blog/<slug> and /ar/blog/<slug> (src/middleware.js); an article lives at the address of its language

/** Each version of the article, by language, the article itself included: { en: "/blog/…", fr: "/fr/blog/…" } */
async function versions(post) {
	const all = [{ lang: post.lang, slug: post.slug }, ...(await translationsOf(post))];
	return Object.fromEntries(all.map(({ lang, slug }) => [lang, postPath(slug, lang)]));
}

/**
 * The address an article should be read at, when it is not the one asked for:
 * /fr/blog/<english slug> goes to the French version if there is one, otherwise to the article's own address;
 * /blog/<french slug> (the addresses before the languages had their own) goes to /fr/blog/<french slug>.
 */
async function rightAddress(post) {
	const page = await pageLanguage();
	const asked = page.fromAddress ? page.lang : "en";
	if (asked === post.lang) return null;
	if (page.fromAddress) {
		const other = (await versions(post))[asked];
		if (other) return other;
	}
	return postPath(post.slug, post.lang);
}

export async function generateMetadata({ params }) {
	const post = await readablePost((await params).slug);
	if (!post) return { robots: { index: false } };
	const description = post.excerpt || undefined;
	const own = postPath(post.slug, post.lang);
	const languages = await versions(post);
	const multilingual = Object.keys(languages).length > 1;
	return {
		title: `${post.title} | MCP Data Kit`,
		description,
		alternates: {
			canonical: own,
			// the English version stands for the others when there is one
			...(multilingual && { languages: { ...languages, "x-default": languages.en ?? own } }),
		},
		openGraph: {
			type: "article", title: post.title, description, url: own, locale: post.lang,
			publishedTime: post.publishedAt?.toISOString(), images: post.coverUrl ? [post.coverUrl] : undefined,
		},
		twitter: { card: post.coverUrl ? "summary_large_image" : "summary" },
		...(post.status !== "published" && { robots: { index: false } }),
	};
}

export default async function Page({ params }) {
	const post = await readablePost((await params).slug);
	if (!post) notFound();
	const elsewhere = await rightAddress(post);
	if (elsewhere) permanentRedirect(elsewhere);
	return (
		<>
			<SiteHeader onField />
			<Article post={{ ...post, publishedAt: post.publishedAt?.toISOString() ?? null, updatedAt: undefined }} />
		</>
	);
}
