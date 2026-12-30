import { badLinkPage, busyPage, isFlood, linkPage, tokenOf } from "@/lib/automations/linkPage";
import { openConfirm } from "@/lib/automations/tokens";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

// GET ?token= -> a page with a button
export async function GET(request) {
	if (isFlood(request)) return busyPage(request);
	const link = openConfirm(tokenOf(request));
	return link ? linkPage({ language: link.language, key: "confirm", values: { email: link.email }, button: true }) : badLinkPage(request);
}

// POST ?token= -> the address is confirmed, if it is still the one of the account
export async function POST(request) {
	if (isFlood(request)) return busyPage(request);
	const link = openConfirm(tokenOf(request));
	if (!link) return badLinkPage(request);
	const { count } = await prisma.user.updateMany({ where: { id: Number(link.user), email: String(link.email) }, data: { confirmedEmail: String(link.email) } });
	return count ? linkPage({ language: link.language, key: "confirmed" }) : badLinkPage(request);
}
