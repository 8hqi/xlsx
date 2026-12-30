import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { readablePost } from "@/lib/blog";
import { siteOrigin } from "@/lib/origin";
import { postPath } from "@/utils/blog";
import SiteHeader from "@/Components/SiteHeader";
import Article from "@/Components/Blog/Article";

export async function generateMetadata({ params }) {
	const post = await readablePost((await params).slug);
	if (!post) return { robots: { index: false } };
	const description = post.excerpt || undefined;
	return {
		metadataBase: new URL(siteOrigin(await headers())),
		title: `${post.title} | XLSX`,
		description,
		alternates: { canonical: postPath(post.slug) },
		openGraph: {
			type: "article", title: post.title, description, url: postPath(post.slug), locale: post.lang,
			publishedTime: post.publishedAt?.toISOString(), images: post.coverUrl ? [post.coverUrl] : undefined,
		},
		twitter: { card: post.coverUrl ? "summary_large_image" : "summary" },
		...(post.status !== "published" && { robots: { index: false } }),
	};
}

export default async function Page({ params }) {
	const post = await readablePost((await params).slug);
	if (!post) notFound();
	return (
		<>
			<SiteHeader onField />
			<Article post={{ ...post, publishedAt: post.publishedAt?.toISOString() ?? null, updatedAt: undefined }} />
		</>
	);
}
