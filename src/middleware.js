import { NextResponse } from "next/server";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";
import { LOCALE_HEADER, hasLanguageAddress, splitLocale } from "@/landing/locales";

const LANG_COOKIE = "lang"; // same as src/i18n/settings.js, which the edge cannot import (locale files)
const PRIVATE = /^\/(account|automations|admin)(\/|$)/;

// /fr/... and /ar/...: the home page, the tools and the blog in that language, at their own address for search engines.
// Served by the same routes; the root layout reads the language from LOCALE_HEADER. The language is remembered,
// so the pages without a localized address (contact) stay in it.
function localized(request, lang, path) {
	const url = request.nextUrl.clone();
	url.pathname = path;
	const headers = new Headers(request.headers);
	headers.set(LOCALE_HEADER, lang);
	const response = NextResponse.rewrite(url, { request: { headers } });
	if (request.cookies.get(LANG_COOKIE)?.value !== lang) {
		response.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 31536000, sameSite: "lax" });
	}
	return response;
}

// Only the account, automatic updates and admin pages need a signed in user (the admin ones check the role: lib/blog.js); the tools are open to everyone.
// /login sends signed in users away itself: that needs the database (see app/login/page.jsx).
async function signedIn(request) {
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

export async function middleware(request) {
	const { pathname } = request.nextUrl;
	const { lang, path } = splitLocale(pathname);
	if (lang) return hasLanguageAddress(path) ? localized(request, lang, path) : NextResponse.next();
	if (PRIVATE.test(pathname)) return signedIn(request);
	return NextResponse.next();
}

export const config = {
	matcher: ["/account/:path*", "/automations/:path*", "/admin/:path*", "/fr", "/fr/:path*", "/ar", "/ar/:path*"],
};
