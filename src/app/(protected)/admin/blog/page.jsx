import { requireAdmin } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import AdminPosts from "@/Components/Blog/AdminPosts";

export const metadata = { title: "Blog | MCP Data Kit", robots: { index: false } };

export default async function Page() {
	await requireAdmin("/admin/blog");
	const posts = await prisma.post.findMany({
		orderBy: { updatedAt: "desc" },
		select: { id: true, slug: true, lang: true, title: true, status: true, updatedAt: true },
	});
	return <AdminPosts posts={posts.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() }))} />;
}
