// Server side of the blog: what visitors may read, and who may write.
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized } from "./auth";
import { prisma } from "./prisma";

export const isAdmin = (user) => user?.role === "admin";

/** For the pages of /admin: every one calls it, a layout is not run again when moving between pages. */
export async function requireAdmin(path) {
	const user = await getCurrentUser();
	if (!user) redirect(`/login?sign-in&next=${encodeURIComponent(path)}`);
	if (!isAdmin(user)) notFound();
	return user;
}

/** For the API: { user }, or { refused: response } */
export async function adminOnly() {
	const user = await getCurrentUser();
	if (!user) return { refused: unauthorized() };
	return isAdmin(user) ? { user } : { refused: NextResponse.json({ code: "forbidden" }, { status: 403 }) };
}

const SUMMARY = { slug: true, lang: true, title: true, excerpt: true, coverUrl: true, publishedAt: true, translationKey: true };

/** The published articles, newest first, without their text. */
export const publishedPosts = () => prisma.post.findMany({
	where: { status: "published" },
	orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
	take: 500,
	select: { ...SUMMARY, updatedAt: true },
});

/** The published versions of an article in other languages: [{ lang, slug }] (one per language). */
export const translationsOf = cache(async (post) => {
	if (!post?.translationKey) return [];
	const rows = await prisma.post.findMany({
		where: { translationKey: post.translationKey, status: "published", NOT: { slug: post.slug } },
		orderBy: { publishedAt: "asc" },
		select: { lang: true, slug: true },
	});
	const seen = new Set([post.lang]);
	return rows.filter((row) => !seen.has(row.lang) && seen.add(row.lang));
});

/** One article. A draft is only given to an admin, to be read before it is published. Once per request. */
export const readablePost = cache(async (param) => {
	let slug;
	try {
		slug = decodeURIComponent(param).normalize("NFC");
	} catch {
		return null;
	}
	const post = await prisma.post.findUnique({ where: { slug }, select: { ...SUMMARY, id: true, content: true, status: true, updatedAt: true } });
	if (!post) return null;
	const admin = isAdmin(await getCurrentUser());
	return post.status === "published" || admin ? { ...post, canEdit: admin } : null;
});
