import { NextResponse } from "next/server";
import { badRequest, getCurrentUser, unauthorized } from "@/lib/auth";
import { accessData } from "@/lib/automations/access";
import { isAvailable } from "@/lib/automations/config";
import { cleanAccess, cleanFormat, cleanLanguage, cleanSchedule, notAvailable, notFound, tooMany, tryAccess } from "@/lib/automations/input";
import { nextRun } from "@/lib/automations/schedule";
import { publicAutomation } from "@/lib/automations/store";
import { prisma } from "@/lib/prisma";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";

export const runtime = "nodejs";

const MAX_BODY = 64 * 1024;

const idOf = async (params) => String((await params).id).slice(0, 100);

// PATCH { status: "active"|"paused" } and/or { hour, days, timeZone, format, language } and/or { access } -> { automation }
export async function PATCH(request, { params }) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const id = await idOf(params);
	const row = await prisma.automation.findFirst({ where: { id, userId: user.id } });
	if (!row) return notFound();
	const body = (await readJson(request, MAX_BODY).catch(() => null)) ?? {};
	const data = {};

	if (body.hour !== undefined || body.days !== undefined || body.timeZone !== undefined) {
		const schedule = cleanSchedule(body);
		if (!schedule) return badRequest();
		Object.assign(data, schedule);
	}
	if (body.format !== undefined && !(data.format = cleanFormat(body.format))) return badRequest();
	if (body.language !== undefined) data.language = cleanLanguage(body.language);
	if (body.status !== undefined) {
		if (!["active", "paused"].includes(body.status)) return badRequest();
		data.status = body.status;
		if (body.status === "active") Object.assign(data, { failures: 0, attempts: 0 });
	}
	// pausing always works
	if (!isAvailable() && data.status !== "paused") return notAvailable();
	if (body.access !== undefined) {
		const given = cleanAccess(body.access, row.recipe.url);
		if (!given) return badRequest("invalidAccess");
		const limit = hit(`automationCheck:${user.id}`, LIMITS.automationCheck);
		if (!limit.ok) return tooMany(limit);
		const { access, refused } = await tryAccess(row.recipe, given);
		if (refused) return refused;
		Object.assign(data, accessData(access, row), { failures: 0 });
	}
	// the runs missed while it was paused are not caught up
	if (data.hour !== undefined || data.status === "active") data.nextRunAt = nextRun({ ...row, ...data });

	const { count } = await prisma.automation.updateMany({ where: { id, userId: user.id }, data });
	const changed = count && (await prisma.automation.findFirst({ where: { id, userId: user.id } }));
	return changed ? NextResponse.json({ automation: publicAutomation(changed) }) : notFound();
}

// DELETE -> removes the update and the access that was given for it
export async function DELETE(_request, { params }) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const { count } = await prisma.automation.deleteMany({ where: { id: await idOf(params), userId: user.id } });
	return count ? NextResponse.json({ deleted: true }) : notFound();
}
