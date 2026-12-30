import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { listTables } from "@/lib/pgWrite";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";
import { pgFailure } from "../failure";

export const runtime = "nodejs";

// POST { connection } -> { tables, schemas, cut }. The connection is used once and kept nowhere.
export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	if (!hit(`database:${user.id}`, LIMITS.database).ok) return NextResponse.json({ code: "tooManyRequests" }, { status: 429 });
	try {
		const body = await readJson(request, 100_000);
		return NextResponse.json(await listTables(body?.connection), { headers: { "Cache-Control": "no-store" } });
	} catch (e) {
		return pgFailure(e);
	}
}
