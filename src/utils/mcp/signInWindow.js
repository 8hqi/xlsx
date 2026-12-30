// The sign in window and the page that opened it talk through a channel of the site: the sites visited in between may cut
// the usual link between two windows.
const CHANNEL = "xlsx-mcp-oauth";

/** Called by the page of the window: gives its parameters to the tab that waits for them. */
export function sendBack(search) {
	const channel = new BroadcastChannel(CHANNEL);
	channel.postMessage(Object.fromEntries(new URLSearchParams(search)));
	channel.close();
}

/**
 * Waits for the reply with this `state`; those of other tabs are left alone.
 * @returns {Promise<object>} rejects with { code: "aborted" }
 */
export function awaitReply(state, signal) {
	return new Promise((resolve, reject) => {
		const channel = new BroadcastChannel(CHANNEL);
		const stop = () => {
			channel.close();
			signal.removeEventListener("abort", onAbort);
		};
		const onAbort = () => {
			stop();
			reject(Object.assign(new Error("aborted"), { code: "aborted" }));
		};
		channel.onmessage = ({ data }) => {
			if (data?.state !== state) return;
			stop();
			resolve(data);
		};
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort);
	});
}
