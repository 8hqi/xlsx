import { headers } from "next/headers";
import { publishedPosts, isAdmin } from "@/lib/blog";
import { getCurrentUser } from "@/lib/auth";
import { siteOrigin } from "@/lib/origin";
import SiteHeader from "@/Components/SiteHeader";
import PostList from "@/Components/Blog/PostList";

export async function generateMetadata() {
	const origin = siteOrigin(await headers());
	return { title: "Blog | XLSX", description: "Excel, JSON, APIs: guides and news.", metadataBase: new URL(origin), alternates: { canonical: "/blog" } };
}

export default async function Page() {
	const [posts, user] = await Promise.all([publishedPosts(), getCurrentUser()]);
	return (
		<>
			<SiteHeader onField />
			<PostList posts={posts.map((p) => ({ ...p, publishedAt: p.publishedAt?.toISOString() }))} admin={isAdmin(user)} />
		</>
	);
}
