import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { badRequest } from "@/lib/auth";
import { imageMime } from "@/utils/blog";

const MAX_BYTES = 3 * 1024 * 1024;

// POST (the bytes of a PNG, JPEG, WebP or GIF picture) -> { url }
export async function POST(request) {
	const { refused } = await adminOnly();
	if (refused) return refused;
	if (Number(request.headers.get("content-length")) > MAX_BYTES) return badRequest("tooLarge");
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.length > MAX_BYTES) return badRequest("tooLarge");
	const mime = imageMime(bytes);
	if (!mime) return badRequest("notImage");
	const { id } = await prisma.blogImage.create({ data: { mime, bytes }, select: { id: true } });
	return NextResponse.json({ url: `/blog-images/${id}` }, { status: 201 });
}
