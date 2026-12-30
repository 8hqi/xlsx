// Sign in with Google: OpenID Connect authorization code flow, with state, nonce and PKCE.
// Off until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
import { createHash, randomBytes } from "crypto";
import { SignJWT, createRemoteJWKSet, jwtVerify } from "jose";
import { sessionCookie } from "./session";

export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
const KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export const TIMEOUT_MS = 10_000;

export const FLOW_COOKIE = "google_flow"; // a sign in on its way: { state, nonce, verifier, next }
export const LINK_COOKIE = "google_link"; // a Google account waiting for the password of its account: { googleId, email }
const COOKIE_SECONDS = 10 * 60;

export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** Public address of the app: APP_URL, or the one the browser used. */
export const appOrigin = (request) => {
	if (process.env.APP_URL) return new URL(process.env.APP_URL).origin;
	const first = (name) => request.headers.get(name)?.split(",")[0].trim();
	const url = new URL(request.url);
	return `${first("x-forwarded-proto") || url.protocol.slice(0, -1)}://${first("x-forwarded-host") || first("host") || url.host}`;
};

const redirectUri = (origin) => `${origin}/api/auth/google/callback`;

// not the key of the sessions: one of these cookies can never be used as a session
const sealKey = () => {
	if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
	return createHash("sha256").update(`google:${process.env.JWT_SECRET}`).digest();
};

/** Short-lived signed cookie, only sent to the sign in routes. */
export const sealedCookie = async (name, data) => {
	const value = await new SignJWT({ data, use: name })
		.setProtectedHeader({ alg: "HS256" })
		.setExpirationTime(`${COOKIE_SECONDS}s`)
		.sign(sealKey());
	return { ...sessionCookie(value, COOKIE_SECONDS), name, path: "/api/auth" };
};

export const clearedCookie = (name) => ({ ...sessionCookie("", 0), name, path: "/api/auth" });

/** The content of a sealed cookie, or null when it is missing, forged or expired. */
export const openCookie = async (request, name) => {
	const value = request.cookies.get(name)?.value;
	if (!value) return null;
	try {
		const { payload } = await jwtVerify(value, sealKey(), { algorithms: ["HS256"] });
		return payload.use === name ? payload.data : null;
	} catch {
		return null;
	}
};

/** Address of the Google sign in page, and what the callback needs to check the answer. */
export const startGoogle = (origin) => {
	const token = () => randomBytes(32).toString("base64url");
	const flow = { state: token(), nonce: token(), verifier: token() };
	const url = new URL(AUTH_URL);
	url.search = new URLSearchParams({
		client_id: process.env.GOOGLE_CLIENT_ID,
		redirect_uri: redirectUri(origin),
		response_type: "code",
		scope: "openid email profile",
		state: flow.state,
		nonce: flow.nonce,
		code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
		code_challenge_method: "S256",
		prompt: "select_account",
	}).toString();
	return { url: url.toString(), flow };
};

/** Exchanges the code for the verified profile. Throws when Google refuses or the token is not valid. */
export const fetchGoogleProfile = async ({ code, origin, flow }) => {
	const response = await fetch(TOKEN_URL, {
		method: "POST",
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code,
			client_id: process.env.GOOGLE_CLIENT_ID,
			client_secret: process.env.GOOGLE_CLIENT_SECRET,
			redirect_uri: redirectUri(origin),
			code_verifier: flow.verifier,
		}),
		cache: "no-store",
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	const tokens = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(`Google token exchange failed: ${response.status} ${tokens.error ?? ""}`);

	const { payload } = await jwtVerify(tokens.id_token, KEYS, {
		algorithms: ["RS256"],
		issuer: ["https://accounts.google.com", "accounts.google.com"],
		audience: process.env.GOOGLE_CLIENT_ID,
	});
	if (payload.nonce !== flow.nonce) throw new Error("Google sign in: wrong nonce");
	if (!payload.sub || !payload.email || payload.email_verified !== true) throw new Error("Google sign in: no verified email");

	const email = payload.email.trim().toLowerCase();
	return { googleId: payload.sub, email, name: (payload.name?.trim() || email.split("@")[0]).slice(0, 60) };
};
