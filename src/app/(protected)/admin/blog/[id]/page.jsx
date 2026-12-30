import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { idParam } from "@/lib/validate";
import PostEditor from "@/Components/Blog/PostEditor";

export const metadata = { title: "Blog | MCP Data Kit", robots: { index: false } };

export default async function Page({ params }) {
	const { id: param } = await params;
	const id = idParam(param);
	await requireAdmin(`/admin/blog/${id ?? ""}`);
	const post = id && (await prisma.post.findUnique({ where: { id } }));
	if (!post) notFound();
	const { title, slug, lang, translationKey, status, excerpt, content, coverUrl, updatedAt } = post;
	return <PostEditor key={id} post={{ id, title, slug, lang, translationKey: translationKey ?? "", status, excerpt, content, coverUrl: coverUrl ?? "", updatedAt: updatedAt.toISOString() }} />;
}
