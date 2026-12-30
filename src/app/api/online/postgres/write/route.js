import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { writePostgres, writingProblem } from "@/lib/pgWrite";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";
import { PG_MAX_BYTES } from "@/utils/mcp/postgres";
import { pgFailure } from "../failure";

export const runtime = "nodejs";

// POST { connection, schema, name, columns, rows, mode, create } -> { added, updated, left }: every row, or none
export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	if (!hit(`database:${user.id}`, LIMITS.database).ok) return NextResponse.json({ code: "tooManyRequests" }, { status: 429 });
	try {
		const { connection, ...writing } = (await readJson(request, PG_MAX_BYTES)) ?? {};
		const code = writingProblem(writing);
		if (code) return pgFailure({ code, message: code });
		return NextResponse.json(await writePostgres(connection, writing), { headers: { "Cache-Control": "no-store" } });
	} catch (e) {
		return pgFailure(e);
	}
}
