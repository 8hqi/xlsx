import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createToken, sessionCookie, verifyToken } from "@/lib/session";
import { FLOW_COOKIE, LINK_COOKIE, appOrigin, clearedCookie, fetchGoogleProfile, googleEnabled, openCookie, sealedCookie } from "@/lib/google";
import { safeNext } from "@/lib/redirect";

// GET ?code=&state= -> Google sends the browser back here; signs in, creating the account the first time
export async function GET(request) {
	const origin = appOrigin(request);
	const params = request.nextUrl.searchParams;
	const flow = await openCookie(request, FLOW_COOKIE);
	const next = safeNext(flow?.next);

	const backToLogin = (error) => {
		const url = new URL(`/login?sign-in&next=${encodeURIComponent(next)}${error ? `&error=${error}` : ""}`, origin);
		const response = NextResponse.redirect(url);
		response.cookies.set(clearedCookie(FLOW_COOKIE));
		return response;
	};

	// the answer must belong to a sign in started in this browser
	if (!googleEnabled() || !flow || params.get("state") !== flow.state) return backToLogin("googleFailed");
	if (params.get("error") === "access_denied") return backToLogin(); // cancelled by the user
	const code = params.get("code");
	if (!code) return backToLogin("googleFailed");

	try {
		const { googleId, email, name } = await fetchGoogleProfile({ code, origin, flow });

		let user = await prisma.user.findUnique({ where: { googleId } });
		if (!user) {
			const sameEmail = await prisma.user.findUnique({ where: { email } });
			// Emails are not verified at sign up, so this account may belong to someone else:
			// Google is only connected once its password is given (see the login route).
			if (sameEmail?.password && !sameEmail.googleId) {
				const response = backToLogin("googleLink");
				response.cookies.set(await sealedCookie(LINK_COOKIE, { googleId, email }));
				return response;
			}
			if (sameEmail) return backToLogin("googleEmailTaken");
			user = await prisma.user.create({ data: { username: name, email, googleId, confirmedEmail: email } });
		}
		// Google vouches for this address, as long as the account still uses it
		if (user.email === email && user.confirmedEmail !== email) {
			user = await prisma.user.update({ where: { id: user.id }, data: { confirmedEmail: email } });
		}

		const token = await createToken(user);
		const { exp } = await verifyToken(token);
		const response = NextResponse.redirect(new URL(next, origin));
		response.cookies.set(sessionCookie(token, exp - Math.floor(Date.now() / 1000)));
		response.cookies.set(clearedCookie(FLOW_COOKIE));
		return response;
	} catch (e) {
		console.error("Google sign in failed:", e.message);
		return backToLogin("googleFailed");
	}
}
