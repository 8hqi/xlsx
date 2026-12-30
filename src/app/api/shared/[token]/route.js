import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientIp } from "@/lib/auth";
import { LIMITS, hit } from "@/lib/rateLimit";
import { isShareToken } from "@/utils/shareToken";

// a revoked link must stop working at once, so nothing is cached, not even a 404
const reply = (body, status = 200, headers = {}) =>
	NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

// GET -> { name, kind, data } of a shared structure, without an account
export async function GET(request, { params }) {
	const limit = hit(`shared:${clientIp(request)}`, LIMITS.shared);
	if (!limit.ok) {
		return reply({ code: "tooManyAttempts", retryAfter: limit.retryAfter }, 429, { "Retry-After": String(limit.retryAfter) });
	}

	const { token } = await params;
	const mapping = isShareToken(token)
		? await prisma.mapping.findUnique({ where: { shareToken: token }, select: { name: true, kind: true, data: true } })
		: null;
	// malformed, unknown and revoked look the same
	if (!mapping) return reply({ code: "notFound" }, 404);
	// field by field: nothing about the owner can slip in
	return reply({ name: mapping.name, kind: mapping.kind, data: mapping.data });
}
