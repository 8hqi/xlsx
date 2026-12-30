import { badLinkPage, busyPage, isFlood, linkPage, tokenOf } from "@/lib/automations/linkPage";
import { openStop } from "@/lib/automations/tokens";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

// GET ?token= -> a page with a button
export async function GET(request) {
	if (isFlood(request)) return busyPage(request);
	const link = openStop(tokenOf(request));
	if (!link) return badLinkPage(request);
	const row = await prisma.automation.findUnique({ where: { id: String(link.id) }, select: { name: true, status: true } });
	return row?.status === "active"
		? linkPage({ language: link.language, key: "stop", values: { name: row.name }, button: true })
		: linkPage({ language: link.language, key: "stopped" });
}

// POST ?token= -> pauses the update. Sent by the page above, or by a mail program (List-Unsubscribe-Post)
export async function POST(request) {
	if (isFlood(request)) return busyPage(request);
	const link = openStop(tokenOf(request));
	if (!link) return badLinkPage(request);
	await prisma.automation.updateMany({ where: { id: String(link.id), status: "active" }, data: { status: "paused" } });
	return linkPage({ language: link.language, key: "stopped" });
}
