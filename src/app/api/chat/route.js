import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { answer, siteAi } from "@/lib/ai";
import { recordUsage } from "@/lib/ai/usage";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";
import { CHAT_ERRORS } from "@/utils/ai/providers";

// The chat of /mcp: one answer of an AI service, paid by the site. Signed in users only.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 130;

const TIMEOUT_MS = 120_000;
const MAX_BODY = 400 * 1024; // the site pays for what is read

const fail = (code, status) => NextResponse.json({ error: code }, { status });

// GET -> the name of the AI, or null when the chat is off
export const GET = () => NextResponse.json({ ai: siteAi()?.name ?? null });

export async function POST(request) {
	const user = await getCurrentUser();
	if (!user) return fail("signedOut", 401);
	if (!hit(`chat:${user.id}`, LIMITS.chat).ok) return fail("tooManyRequests", 429);

	let input;
	try {
		input = await readJson(request, MAX_BODY);
	} catch (e) {
		return e.code === "tooLarge" ? fail("tooLong", 413) : fail("invalidData", 400);
	}
	if (!hit(`chatDay:${user.id}`, LIMITS.chatDay).ok || !hit("chatAll", LIMITS.chatAll).ok) return fail("tooManyRequests", 429);
	// written once the answer is sent: nobody waits for it
	const record = ({ provider, usage }) => usage?.length && after(() => recordUsage({ userId: user.id, provider, usage }));
	try {
		const given = await answer(input, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]), timeout: TIMEOUT_MS });
		record(given);
		const { raw, text, calls } = given;
		return NextResponse.json({ raw, text, calls });
	} catch (e) {
		record(e);
		if (e.code === "aborted") return fail("timeout", 504);
		if (!CHAT_ERRORS.includes(e.code)) {
			console.error("chat:", e.name);
			return fail("provider", 502);
		}
		return fail(e.code, e.code === "invalidData" ? 400 : 502);
	}
}
