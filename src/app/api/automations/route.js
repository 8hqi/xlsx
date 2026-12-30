import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { badRequest, getCurrentUser, unauthorized } from "@/lib/auth";
import { accessData } from "@/lib/automations/access";
import { MAX_PER_USER, isAvailable, missingSettings } from "@/lib/automations/config";
import { cleanAccess, cleanFormat, cleanLanguage, cleanSchedule, notAvailable, tooMany, tryAccess } from "@/lib/automations/input";
import { nextRun } from "@/lib/automations/schedule";
import { isConfirmed, publicAutomation } from "@/lib/automations/store";
import { prisma } from "@/lib/prisma";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";
import { idParam, text } from "@/lib/validate";
import { cleanRecipe } from "@/utils/mcp/recipe";

export const runtime = "nodejs";

const MAX_BODY = 64 * 1024;

// GET -> { available, email, confirmed, max, automations, recipes: the saved ones an update can be made from }
export async function GET() {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	const missing = missingSettings();
	const [automations, saved] = await Promise.all([
		prisma.automation.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
		prisma.mapping.findMany({ where: { userId: user.id, kind: "recipe" }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true, data: true } }),
	]);
	return NextResponse.json({
		available: missing.length === 0,
		// who installs the site learns what to set; the others only that it is off
		...(user.role === "admin" && missing.length > 0 && { missing }),
		email: user.email,
		confirmed: isConfirmed(user),
		max: MAX_PER_USER,
		automations: automations.map(publicAutomation),
		recipes: saved.flatMap(({ id, name, data }) => {
			const recipe = cleanRecipe(data);
			return recipe ? [{ id, name, url: recipe.url, source: recipe.source.name }] : [];
		}),
	});
}

// POST { recipeId, name?, format, hour, days, timeZone, language, access } -> { automation }
// 422 { code: "refused", error, challenge? } when the server of the recipe says no
export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	if (!isAvailable()) return notAvailable();
	const body = (await readJson(request, MAX_BODY).catch(() => null)) ?? {};
	const schedule = cleanSchedule(body);
	const format = cleanFormat(body.format);
	const recipeId = idParam(body.recipeId);
	if (!schedule || !format || !recipeId) return badRequest();

	const saved = await prisma.mapping.findFirst({ where: { id: recipeId, userId: user.id, kind: "recipe" } });
	const recipe = saved && cleanRecipe(saved.data);
	if (!recipe) return badRequest("noRecipe");
	const given = cleanAccess(body.access, recipe.url);
	if (!given) return badRequest("invalidAccess");
	const limit = hit(`automationCheck:${user.id}`, LIMITS.automationCheck);
	if (!limit.ok) return tooMany(limit);
	const { access, refused } = await tryAccess(recipe, given);
	if (refused) return refused;

	const id = randomUUID();
	const automation = await prisma.$transaction(async (tx) => {
		// two requests at once must not go over the limit
		await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR UPDATE`;
		if ((await tx.automation.count({ where: { userId: user.id } })) >= MAX_PER_USER) return null;
		return tx.automation.create({
			data: {
				id, userId: user.id, name: text(body.name, { max: 80 }) ?? saved.name, recipe, format, language: cleanLanguage(body.language),
				...schedule, nextRunAt: nextRun(schedule), ...accessData(access, { id, userId: user.id }),
			},
		});
	});
	if (!automation) return badRequest("tooMany");
	return NextResponse.json({ automation: publicAutomation(automation) }, { status: 201 });
}
