// Asks for the access to Google Sheets in a small window. The answer comes back through signInWindow.js, on this site only;
// the server exchanges it for a token, which stays in the memory of the page.
import { awaitReply } from "./signInWindow";

const failure = (code) => Object.assign(new Error(code), { code });

async function post(path, body, signal) {
	let response;
	try {
		response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
	} catch (e) {
		throw signal.aborted ? failure("aborted") : failure("network");
	}
	const reply = await response.json().catch(() => ({}));
	if (!response.ok) throw failure(["scope", "tooManyRequests"].includes(reply.code) ? reply.code : "signIn");
	return reply;
}

/**
 * To be called during a click, or the browser blocks the window.
 * @param {{ signal: AbortSignal, onUrl: (url: string) => void }} options onUrl: the address to offer when the window was blocked
 * @returns {Promise<{ token: string, until: number }>} until: when it stops working, in ms
 * @throws {{ code: "aborted"|"cancelled"|"network"|"scope"|"signIn"|"tooManyRequests" }}
 */
export async function googleSignIn({ signal, onUrl }) {
	const popup = window.open("", "", "popup,width=520,height=720");
	if (popup) popup.opener = null;
	try {
		const { url, state } = await post("/api/online/google", {}, signal);
		if (new URL(url).origin !== "https://accounts.google.com") throw failure("signIn");
		const reply = awaitReply(state, signal);
		if (popup && !popup.closed) popup.location.replace(url);
		onUrl(url);
		const { code, error } = await reply;
		if (error === "access_denied") throw failure("cancelled");
		if (!code) throw failure("signIn");
		const { token, expiresIn } = await post("/api/online/google/token", { code, state }, signal);
		return { token, until: Date.now() + expiresIn * 1000 };
	} catch (e) {
		popup?.close();
		throw e;
	}
}
