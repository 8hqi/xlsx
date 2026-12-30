// The signed in user, read from the session cookie and checked against the database
// (node runtime only: route handlers and server components, not the middleware).
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { SESSION_COOKIE, verifyToken } from "./session";

/** The user of the session, or null when signed out, deleted, or signed out by a password change. */
export async function getCurrentUser() {
	const session = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
	if (!session) return null;
	const user = await prisma.user.findUnique({ where: { id: Number(session.sub) } });
	if (!user || user.sessionVersion !== (session.v ?? 0)) return null;
	return user;
}

export const publicUser = (user) => ({
	id: user.id,
	username: user.username,
	email: user.email,
	createdAt: user.createdAt,
	role: user.role,
	hasPassword: Boolean(user.password), // false for an account created with Google
});

export const unauthorized = () => NextResponse.json({ code: "unauthorized" }, { status: 401 });

export const badRequest = (code = "invalidData", extra = {}) =>
	NextResponse.json({ code, ...extra }, { status: 400 });

/**
 * Client address, for rate limiting. Each proxy adds the address it sees at the end of X-Forwarded-For; what comes before
 * was written by the client. TRUSTED_PROXIES says how many proxies are in front of the site; without it the first address
 * is used, which a client can make up when the proxy doesn't replace the header.
 */
export function clientIp(request) {
	const chain = (request.headers.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
	const proxies = Number(process.env.TRUSTED_PROXIES);
	const at = Number.isInteger(proxies) && proxies > 0 ? Math.max(0, chain.length - proxies) : 0;
	return chain[at] || request.headers.get("x-real-ip") || "local";
}
