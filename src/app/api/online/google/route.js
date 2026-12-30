import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { appOrigin, googleEnabled } from "@/lib/google";
import { sheetsCookie, startSheets } from "@/lib/googleSheets";
import { LIMITS, hit } from "@/lib/rateLimit";

// POST -> { url, state }: the page of Google that asks for the consent; no account of this site is needed
export async function POST(request) {
	if (!googleEnabled()) return NextResponse.json({ code: "off" }, { status: 404 });
	if (!hit(`googleSheets:${clientIp(request)}`, LIMITS.googleSheets).ok) return NextResponse.json({ code: "tooManyRequests" }, { status: 429 });
	const { url, flow } = startSheets(appOrigin(request));
	const response = NextResponse.json({ url, state: flow.state }, { headers: { "Cache-Control": "no-store" } });
	response.cookies.set(await sheetsCookie(flow));
	return response;
}
