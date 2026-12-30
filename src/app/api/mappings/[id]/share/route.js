import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { idParam } from "@/lib/validate";

const notFound = () => NextResponse.json({ code: "notFound" }, { status: 404 });

// scoped to the user: another user's id simply matches nothing
const findOwn = async (params, user) => {
	const id = idParam((await params).id);
	return id
		? prisma.mapping.findFirst({ where: { id, userId: user.id }, select: { id: true, kind: true, shareToken: true, updatedAt: true } })
		: null;
};

// POST -> { shareToken } of the structure, created the first time
export async function POST(_request, { params }) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const mapping = await findOwn(params, user);
	if (!mapping) return notFound();
	// the address of a server and the values given to its tools are private
	if (mapping.kind === "recipe") return NextResponse.json({ code: "notShareable" }, { status: 403 });
	if (mapping.shareToken) return NextResponse.json({ shareToken: mapping.shareToken });

	const shareToken = randomBytes(32).toString("base64url");
	const { count } = await prisma.mapping.updateMany({
		// only when still unshared: two requests at once must not replace each other's link
		where: { id: mapping.id, userId: user.id, shareToken: null },
		// sharing is not an edit: the date of the last save stays
		data: { shareToken, updatedAt: mapping.updatedAt },
	});
	if (count > 0) return NextResponse.json({ shareToken }, { status: 201 });

	const current = await findOwn(params, user);
	return current?.shareToken ? NextResponse.json({ shareToken: current.shareToken }) : notFound();
}

// DELETE -> stops sharing: the link is dead, sharing again makes another one
export async function DELETE(_request, { params }) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const mapping = await findOwn(params, user);
	if (!mapping) return notFound();
	await prisma.mapping.updateMany({
		where: { id: mapping.id, userId: user.id },
		data: { shareToken: null, updatedAt: mapping.updatedAt },
	});
	return NextResponse.json({ shared: false });
}
