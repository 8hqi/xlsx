import { NextResponse } from "next/server";
import { FLOW_COOKIE, appOrigin, googleEnabled, sealedCookie, startGoogle } from "@/lib/google";
import { safeNext } from "@/lib/redirect";

// GET ?next= -> sends the browser to the Google sign in page
export async function GET(request) {
	const origin = appOrigin(request);
	if (!googleEnabled()) return NextResponse.redirect(new URL("/login?sign-in&error=googleFailed", origin));

	const { url, flow } = startGoogle(origin);
	const response = NextResponse.redirect(url);
	response.cookies.set(await sealedCookie(FLOW_COOKIE, { ...flow, next: safeNext(request.nextUrl.searchParams.get("next")) }));
	return response;
}
