import { NextResponse } from "next/server";
import { adminOnly } from "@/lib/blog";
import { prisma } from "@/lib/prisma";
import { idParam } from "@/lib/validate";

// DELETE -> removes a contact message and its files
export async function DELETE(_request, { params }) {
	const { refused } = await adminOnly();
	if (refused) return refused;
	const id = idParam((await params).id);
	const { count } = id ? await prisma.contactMessage.deleteMany({ where: { id } }) : { count: 0 };
	return count ? NextResponse.json({ deleted: true }) : NextResponse.json({ code: "notFound" }, { status: 404 });
}
