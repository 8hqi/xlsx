import { fileName, toCsv, toJson, toSafeCsv } from "./formats.js";
import { getSite, isReady } from "./site.js";
import { text } from "./texts.js";

const message = document.getElementById("message");
const list = document.getElementById("tables");

const say = (key, ...values) => {
	message.hidden = !key;
	message.textContent = key ? text(key, ...values) : "";
};

const button = (key, onClick, className) => {
	const el = document.createElement("button");
	el.type = "button";
	el.textContent = text(key);
	if (className) el.className = className;
	el.addEventListener("click", () => onClick(el));
	return el;
};

function save(name, content) {
	const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
	const link = Object.assign(document.createElement("a"), { href: url, download: name });
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function item({ name, rows, cut }) {
	const li = document.createElement("li");
	const title = document.createElement("h2");
	title.textContent = name;
	title.dir = "auto";
	const size = document.createElement("p");
	size.textContent = text("size", rows.length - 1, rows[0].length) + (cut ? ` ${text("cut")}` : "");
	const columns = document.createElement("p");
	columns.className = "columns";
	columns.dir = "auto";
	columns.textContent = rows[0].filter(Boolean).slice(0, 8).join(", ");

	const actions = document.createElement("div");
	actions.append(
		button("open", async () => {
			await chrome.runtime.sendMessage({ type: "open", name: fileName(name), csv: toCsv(rows) }).catch(() => {});
			window.close();
		}, "main"),
		button("copyJson", async (el) => {
			try {
				await navigator.clipboard.writeText(toJson(rows));
				el.textContent = text("copied");
			} catch {
				el.textContent = text("copyFailed");
			}
			setTimeout(() => { el.textContent = text("copyJson"); }, 1500);
		}),
		// the mark at the start tells Excel the accents are in UTF-8
		button("csv", () => save(`${fileName(name)}.csv`, `\ufeff${toSafeCsv(rows)}`)),
	);
	li.append(title, size, columns, actions);
	return li;
}

async function start() {
	document.getElementById("options").addEventListener("click", () => chrome.runtime.openOptionsPage());
	const { failed } = await chrome.storage.session.get("failed");
	if (failed) {
		await chrome.storage.session.remove("failed");
		await chrome.action.setBadgeText({ text: "" });
	}

	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	let tables;
	try {
		const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["tables.js"] });
		tables = frames.flatMap(({ result }) => result ?? []);
	} catch {
		say("notAllowed"); // settings of Chrome, the web store, a PDF...
		return;
	}
	list.append(...tables.map(item));
	if (failed) say("failed", (await getSite()) ?? "");
	else if (tables.length === 0) say("none");
	else if (!(await isReady(await getSite()))) say("setUp");
	else say(null);
}

start();
