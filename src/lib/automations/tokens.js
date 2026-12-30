// The links of the e-mails: signed, so that they work without signing in and can't be made up.
import { createHmac, timingSafeEqual } from "node:crypto";

const CONFIRM_MS = 24 * 60 * 60_000;

// "automations:" in what is signed: a link can never be used as a session, nor the other way round
function signature(body) {
	if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
	return createHmac("sha256", process.env.JWT_SECRET).update(`automations:${body}`).digest();
}

const sign = (payload) => {
	const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
	return `${body}.${signature(body).toString("base64url")}`;
};

function open(token, use) {
	if (typeof token !== "string" || token.length > 2000) return null;
	const [body, given, ...more] = token.split(".");
	if (!given || more.length) return null;
	const sent = Buffer.from(given, "base64url");
	const expected = signature(body);
	if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) return null;
	const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
	return payload.use === use && !(payload.until <= Date.now()) ? payload : null;
}

/** Never expires: an old e-mail must still be able to stop the next ones. */
export const stopToken = ({ id, language }) => sign({ use: "stop", id, language });
export const openStop = (token) => open(token, "stop");

/** Proves that who opens it reads the mail of this address. Of no use once the account has another address. */
export const confirmToken = ({ user, language }) => sign({ use: "confirm", user: user.id, email: user.email, language, until: Date.now() + CONFIRM_MS });
export const openConfirm = (token) => open(token, "confirm");
