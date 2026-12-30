import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { badRequest } from "@/lib/auth";
import { idParam } from "@/lib/validate";
import { readPost } from "@/utils/blog";

const notFound = () => NextResponse.json({ code: "notFound" }, { status: 404 });

// PUT { ...article, updatedAt } -> the article; 409 "changed" when someone else saved it since updatedAt
export async function PUT(request, { params }) {
	const { refused } = await adminOnly();
	if (refused) return refused;
	const id = idParam((await params).id);
	const current = id && (await prisma.post.findUnique({ where: { id }, select: { publishedAt: true } }));
	if (!current) return notFound();
	const body = await request.json().catch(() => null);
	const { data, errors } = readPost(body);
	if (errors) return badRequest("invalidData", { errors });
	const seen = new Date(body.updatedAt);
	if (Number.isNaN(seen.getTime())) return badRequest();

	try {
		const { count } = await prisma.post.updateMany({
			where: { id, updatedAt: seen },
			// the date of the first publication stays
			data: { ...data, publishedAt: current.publishedAt ?? (data.status === "published" ? new Date() : null) },
		});
		if (count === 0) return NextResponse.json({ code: "changed" }, { status: 409 });
	} catch (e) {
		if (e.code !== "P2002") throw e;
		return NextResponse.json({ code: "invalidData", errors: { slug: "taken" } }, { status: 409 });
	}
	const post = await prisma.post.findUnique({ where: { id } });
	return post ? NextResponse.json({ post }) : notFound();
}

// DELETE -> removes the article
export async function DELETE(_request, { params }) {
	const { refused } = await adminOnly();
	if (refused) return refused;
	const id = idParam((await params).id);
	const { count } = id ? await prisma.post.deleteMany({ where: { id } }) : { count: 0 };
	return count ? NextResponse.json({ deleted: true }) : notFound();
}
