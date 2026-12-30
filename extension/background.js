// Opens a table in the XLSX site. Done here and not in the popup, which closes as soon as the new tab shows.
import { getSite, isReady } from "./site.js";

// Runs in the XLSX page: gives it the table until it answers (the converter loads after the page).
function deliver(table) {
	return new Promise((resolve) => {
		const send = () => window.postMessage({ type: "xlsx-extension:table", ...table }, window.location.origin);
		const stop = (received) => {
			clearInterval(timer);
			clearTimeout(limit);
			window.removeEventListener("message", onMessage);
			resolve(received);
		};
		const onMessage = ({ source, data }) => {
			if (source === window && data?.type === "xlsx-extension:received") stop(true);
		};
		window.addEventListener("message", onMessage);
		const timer = setInterval(send, 400);
		const limit = setTimeout(() => stop(false), 20000);
		send();
	});
}

const loaded = (tabId) => new Promise((resolve, reject) => {
	const done = (fn) => {
		chrome.tabs.onUpdated.removeListener(onUpdated);
		chrome.tabs.onRemoved.removeListener(onRemoved);
		fn();
	};
	const onUpdated = (id, { status }) => { if (id === tabId && status === "complete") done(resolve); };
	const onRemoved = (id) => { if (id === tabId) done(() => reject(new Error("closed"))); };
	chrome.tabs.onUpdated.addListener(onUpdated);
	chrome.tabs.onRemoved.addListener(onRemoved);
});

async function open({ name, csv }) {
	const site = await getSite();
	if (!(await isReady(site))) {
		await chrome.runtime.openOptionsPage();
		return;
	}
	const tab = await chrome.tabs.create({ url: "about:blank" });
	const ready = loaded(tab.id);
	await chrome.tabs.update(tab.id, { url: `${site}/excel-to-json` });
	await ready;
	const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: deliver, args: [{ name, csv }] });
	if (!result) throw new Error("no answer");
}

chrome.runtime.onMessage.addListener((message, sender) => {
	if (sender.id !== chrome.runtime.id || message?.type !== "open") return;
	open(message).catch(async () => {
		await chrome.action.setBadgeBackgroundColor({ color: "#b42318" });
		await chrome.action.setBadgeText({ text: "!" });
		await chrome.storage.session.set({ failed: true });
	});
});
