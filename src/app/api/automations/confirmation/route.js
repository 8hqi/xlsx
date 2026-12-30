import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { isAvailable, siteUrl } from "@/lib/automations/config";
import { confirmEmail } from "@/lib/automations/emails";
import { cleanLanguage, notAvailable, tooMany } from "@/lib/automations/input";
import { isConfirmed } from "@/lib/automations/store";
import { confirmToken } from "@/lib/automations/tokens";
import { sendToUser } from "@/lib/mail";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";

export const runtime = "nodejs";

const MAX_BODY = 64 * 1024;

// POST { language } -> sends the link that confirms the address of the account
export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return unauthorized();
	if (!isAvailable()) return notAvailable();
	if (isConfirmed(user)) return NextResponse.json({ confirmed: true });
	// per account, and per address: a new account for the same address changes nothing
	for (const key of [user.id, user.email]) {
		const limit = hit(`confirmEmail:${key}`, LIMITS.confirmEmail);
		if (!limit.ok) return tooMany(limit);
	}
	const language = cleanLanguage((await readJson(request, MAX_BODY).catch(() => null))?.language);
	const link = `${siteUrl()}/api/automations/confirm?token=${confirmToken({ user, language })}`;
	try {
		await sendToUser({ to: user.email, ...confirmEmail({ language, link }) });
	} catch {
		return NextResponse.json({ code: "mailFailed" }, { status: 502 });
	}
	return NextResponse.json({ sent: true });
}
