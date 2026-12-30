import { NextResponse, after } from "next/server";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { isAvailable } from "@/lib/automations/config";
import { notAvailable, notFound, tooMany } from "@/lib/automations/input";
import { runAutomation } from "@/lib/automations/run";
import { claimOne, isConfirmed } from "@/lib/automations/store";
import { prisma } from "@/lib/prisma";
import { LIMITS, hit } from "@/lib/rateLimit";

export const runtime = "nodejs";

// POST -> runs the update now, also a paused one. The page reads the list again to see the end of it.
export async function POST(_request, { params }) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	if (!isAvailable()) return notAvailable();
	const id = String((await params).id).slice(0, 100);
	if (!(await prisma.automation.count({ where: { id, userId: user.id } }))) return notFound();
	if (!isConfirmed(user)) return NextResponse.json({ code: "notConfirmed" }, { status: 409 });
	const limit = hit(`automationRun:${user.id}`, LIMITS.automationRun);
	if (!limit.ok) return tooMany(limit);
	const held = await claimOne(id, user.id);
	if (!held) return NextResponse.json({ code: "running" }, { status: 409 });
	after(() => runAutomation(held, { byHand: true }).catch((e) => console.error(`Automatic update ${id} broke:`, e?.name, e?.code ?? "")));
	return NextResponse.json({ started: true }, { status: 202 });
}
