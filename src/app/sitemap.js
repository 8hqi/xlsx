import { headers } from "next/headers";
import { publishedPosts } from "@/lib/blog";
import { siteOrigin } from "@/lib/origin";
import { postPath } from "@/utils/blog";

const PAGES = ["/", "/excel-to-json", "/json-structure", "/test-api", "/visualizer", "/combine", "/compare", "/api-to-excel", "/mcp", "/excel-to-mcp", "/mcp-server", "/fake-data", "/blog", "/support"];

// /sitemap.xml, for search engines
export default async function sitemap() {
	const origin = siteOrigin(await headers());
	const posts = await publishedPosts();
	return [
		...PAGES.map((path) => ({ url: `${origin}${path}` })),
		...posts.map((post) => ({ url: `${origin}${postPath(post.slug)}`, lastModified: post.publishedAt })),
	];
}
