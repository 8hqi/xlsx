import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isAvailable } from "@/lib/automations/config";
import { runDue } from "@/lib/automations/run";

export const runtime = "nodejs";
export const maxDuration = 300;

const digest = (text) => createHash("sha256").update(text).digest();

// POST with "Authorization: Bearer <CRON_SECRET>" -> { ran }: runs what is due, for hosts that stop the site when nobody
// visits it. Call it every few minutes; calling it twice at once is harmless.
export async function POST(request) {
	const secret = process.env.CRON_SECRET;
	// too short to be a secret counts as none
	if (!secret || secret.length < 16) return NextResponse.json({ code: "notAvailable" }, { status: 503 });
	const given = request.headers.get("authorization") ?? "";
	if (!timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
	if (!isAvailable()) return NextResponse.json({ code: "notAvailable" }, { status: 503 });
	return NextResponse.json({ ran: await runDue({ timeMs: 60_000 }) });
}
