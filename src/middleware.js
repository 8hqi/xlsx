import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";

// Only the account, automatic updates and admin pages need a signed in user (the admin ones check the role: lib/blog.js); the tools are open to everyone.
// /login sends signed in users away itself: that needs the database (see app/login/page.jsx).
export async function middleware(request) {
	const { pathname, search } = request.nextUrl;
	if (await verifyToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

	// remember the page so the user lands back on it after signing in
	const login = new URL("/login", request.url);
	login.search = `?sign-in&next=${encodeURIComponent(pathname + search)}`;
	const response = NextResponse.redirect(login);
	// an expired or forged token is dropped
	if (request.cookies.has(SESSION_COOKIE)) response.cookies.delete(SESSION_COOKIE);
	return response;
}

export const config = {
	matcher: ["/account/:path*", "/automations/:path*", "/admin/:path*"],
};
