import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { badRequest } from "@/lib/auth";
import { readPost, slugify } from "@/utils/blog";

const taken = () => NextResponse.json({ code: "invalidData", errors: { slug: "taken" } }, { status: 409 });

// POST { title, lang, status, slug?, excerpt?, content?, coverUrl? } -> a new article
export async function POST(request) {
	const { user, refused } = await adminOnly();
	if (refused) return refused;
	const body = await request.json().catch(() => null);
	const { data, errors } = readPost(body);
	if (errors) return badRequest("invalidData", { errors });

	const chosen = Boolean(slugify(body.slug ?? ""));
	// an address made from the title gets a number when it exists; one that was typed is not changed silently
	for (let n = 1; n <= 20; n++) {
		const slug = n === 1 ? data.slug : `${data.slug.slice(0, 96)}-${n}`;
		try {
			const post = await prisma.post.create({
				data: { ...data, slug, authorId: user.id, publishedAt: data.status === "published" ? new Date() : null },
			});
			return NextResponse.json({ post }, { status: 201 });
		} catch (e) {
			if (e.code !== "P2002") throw e;
			if (chosen) return taken();
		}
	}
	return taken();
}
