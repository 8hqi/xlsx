import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, getCurrentUser, unauthorized } from "@/lib/auth";
import { readJson } from "@/lib/readJson";
import { jsonSize, text } from "@/lib/validate";
import { cleanRecipe } from "@/utils/mcp/recipe";

const KINDS = ["sheet", "json", "fake", "table", "recipe"];
const MAX_BYTES = 512 * 1024;
const MAX_PER_USER = 200;
// shareToken: the list is only ever sent to the owner, who needs it to show the link again
const SELECT = { id: true, name: true, data: true, updatedAt: true, shareToken: true };

// GET ?kind=sheet|json|fake|table|recipe -> the user's saved mappings of that kind, newest first
export async function GET(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const kind = new URL(request.url).searchParams.get("kind");
	if (!KINDS.includes(kind)) return badRequest();
	const mappings = await prisma.mapping.findMany({
		where: { userId: user.id, kind },
		orderBy: { updatedAt: "desc" },
		select: SELECT,
	});
	return NextResponse.json({ mappings });
}

// POST { kind, name, data, overwrite? } -> saved mapping; 409 when the name exists and overwrite is not set
export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	let body;
	try {
		body = (await readJson(request, 2 * MAX_BYTES)) ?? {};
	} catch (e) {
		return badRequest(e.code);
	}
	const name = text(body.name, { max: 80 });
	if (!KINDS.includes(body.kind) || !name || typeof body.data !== "object" || body.data === null) return badRequest();
	if (jsonSize(body.data) > MAX_BYTES) return badRequest("tooLarge");
	// a recipe is run again later, by the page and by the server: only what is known is kept, and never a key
	const data = body.kind === "recipe" ? cleanRecipe(body.data) : body.data;
	if (!data) return badRequest();

	const where = { userId_kind_name: { userId: user.id, kind: body.kind, name } };
	const existing = await prisma.mapping.findUnique({ where });
	if (existing && !body.overwrite) return NextResponse.json({ code: "nameTaken" }, { status: 409 });
	if (!existing && (await prisma.mapping.count({ where: { userId: user.id } })) >= MAX_PER_USER) {
		return badRequest("tooMany");
	}
	const mapping = await prisma.mapping.upsert({
		where,
		update: { data },
		create: { userId: user.id, kind: body.kind, name, data },
		select: SELECT,
	});
	return NextResponse.json({ mapping }, { status: existing ? 200 : 201 });
}
