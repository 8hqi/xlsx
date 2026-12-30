import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { appOrigin, googleEnabled, openCookie } from "@/lib/google";
import { SHEETS_COOKIE, clearedSheetsCookie, fetchSheetsToken } from "@/lib/googleSheets";
import { LIMITS, hit } from "@/lib/rateLimit";
import { readJson } from "@/lib/readJson";

const answer = (body, status = 200) => {
	const response = NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
	response.cookies.set(clearedSheetsCookie()); // used once
	return response;
};

// POST { code, state } -> { token, expiresIn }: given to the page, stored nowhere
export async function POST(request) {
	if (!googleEnabled()) return answer({ code: "off" }, 404);
	if (!hit(`googleSheets:${clientIp(request)}`, LIMITS.googleSheets).ok) return answer({ code: "tooManyRequests" }, 429);
	const body = await readJson(request, 10_000).catch(() => null);
	const flow = await openCookie(request, SHEETS_COOKIE);
	// the answer must belong to a consent started in this browser
	if (!flow || typeof body?.code !== "string" || !body.code || body.state !== flow.state) return answer({ code: "google" }, 400);
	try {
		return answer(await fetchSheetsToken({ code: body.code, origin: appOrigin(request), flow }));
	} catch (e) {
		if (e.code === "scope") return answer({ code: "scope" }, 403);
		console.error("Google Sheets access failed:", e.message);
		return answer({ code: "google" }, 502);
	}
}
