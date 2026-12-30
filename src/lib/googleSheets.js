// Access to Google Sheets for the page /mcp. Apart from the sign in (google.js): another consent, for the files made by
// this app only. The access token is given to the page and kept nowhere here; no refresh token is asked for.
import { createHash, randomBytes } from "crypto";
import { AUTH_URL, TIMEOUT_MS, TOKEN_URL, clearedCookie, sealedCookie } from "./google";

export const SHEETS_COOKIE = "google_sheets"; // a consent on its way: { state, verifier }
export const SHEETS_SCOPE = "https://www.googleapis.com/auth/drive.file";
const COOKIE_PATH = "/api/online/google";

const redirectUri = (origin) => `${origin}/oauth/google`;

export const sheetsCookie = async (flow) => ({ ...await sealedCookie(SHEETS_COOKIE, flow), path: COOKIE_PATH });
export const clearedSheetsCookie = () => ({ ...clearedCookie(SHEETS_COOKIE), path: COOKIE_PATH });

/** Address of the consent page, and what is needed to check its answer. */
export const startSheets = (origin) => {
	const token = () => randomBytes(32).toString("base64url");
	const flow = { state: token(), verifier: token() };
	const url = new URL(AUTH_URL);
	url.search = new URLSearchParams({
		client_id: process.env.GOOGLE_CLIENT_ID,
		redirect_uri: redirectUri(origin),
		response_type: "code",
		scope: SHEETS_SCOPE,
		access_type: "online",
		state: flow.state,
		code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
		code_challenge_method: "S256",
		prompt: "select_account",
	}).toString();
	return { url: url.toString(), flow };
};

/**
 * Exchanges the code for an access token.
 * @returns {Promise<{ token: string, expiresIn: number }>} seconds
 * @throws {{ code: "scope"|"google" }} scope: the user left the box of the files unticked
 */
export const fetchSheetsToken = async ({ code, origin, flow }) => {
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
	const given = await response.json().catch(() => ({}));
	if (!response.ok || typeof given.access_token !== "string") {
		throw Object.assign(new Error(`Google token exchange failed: ${response.status} ${given.error ?? ""}`), { code: "google" });
	}
	if (!(given.scope ?? "").split(" ").includes(SHEETS_SCOPE)) throw Object.assign(new Error("scope"), { code: "scope" });
	return { token: given.access_token, expiresIn: Number(given.expires_in) || 3600 };
};
