import { getSite, permissionOf, siteOf } from "./site.js";
import { text } from "./texts.js";

const input = document.getElementById("site");
const status = document.getElementById("status");
const say = (key, bad = false) => {
	status.textContent = text(key);
	status.className = bad ? "bad" : "";
};

getSite().then((site) => { if (site && !input.value) input.value = site; });

document.getElementById("form").addEventListener("submit", async (e) => {
	e.preventDefault();
	const site = siteOf(input.value);
	if (!site) return say("siteInvalid", true);
	// must come first: Chrome only accepts to ask right after a click
	const allowed = await chrome.permissions.request(permissionOf(site));
	if (!allowed) return say("siteRefused", true);
	const before = await getSite();
	await chrome.storage.local.set({ site });
	// the access to the previous site is given back
	if (before && permissionOf(before).origins[0] !== permissionOf(site).origins[0]) await chrome.permissions.remove(permissionOf(before));
	input.value = site;
	say("saved");
});
