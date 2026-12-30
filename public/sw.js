// Offline copy of the installed app (registered by src/utils/pwa.js, only once the app is installed).
//
// - Pages come from the network; the copy is only used without a connection.
// - The copy of a page is the one of a visitor who is not signed in: nothing about the account is stored.
// - The API, the sign in and account pages are never stored. Files opened in the tools never come here.

const CACHE = "xlsx-offline-v1";
const META = "/__offline-meta";
const OFFLINE = "/offline";
const PAGES = ["/excel-to-json", "/combine", "/compare", "/json-structure", "/visualizer", "/test-api", "/api-to-excel", "/fake-data", OFFLINE];
const IMAGES = /^\/(images|icons)\//;
// style sheets, fonts and icons the pages load from other sites
const OTHER_SITES = ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "unpkg.com"];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => event.waitUntil((async () => {
	for (const name of await caches.keys()) if (name.startsWith("xlsx-offline-") && name !== CACHE) await caches.delete(name);
	await self.clients.claim();
})()));

/** Runs fn on every item, a few at a time. */
async function each(items, fn, size = 6) {
	const queue = [...items];
	await Promise.all(Array.from({ length: size }, async () => {
		while (queue.length > 0) await fn(queue.shift());
	}));
}

async function prepare({ lang, styles = [] }) {
	const reply = await fetch("/offline-files", { cache: "no-store", credentials: "omit" });
	if (!reply.ok) return;
	const { build, files } = await reply.json();
	const cache = await caches.open(CACHE);
	const done = await (await cache.match(META))?.json();
	if (done?.build === build && done.lang === lang) return;

	const get = async (url, options) => {
		const response = await fetch(url, options);
		// a missing file must not be stored as if it were there
		if (!response.ok && response.type !== "opaque") throw new Error(`${response.status} ${url}`);
		return response;
	};
	// these files never change under the same name
	await each(files, async (file) => {
		if (!(await cache.match(file))) await cache.put(file, await get(file, { credentials: "omit" }));
	});
	await each(PAGES, async (page) => {
		const response = await get(page, { cache: "no-store", credentials: "omit", headers: { "Accept-Language": lang } });
		if (!response.redirected) await cache.put(page, response);
	});
	await each(styles.filter(({ href }) => OTHER_SITES.includes(new URL(href).hostname)), async ({ href, cors }) => {
		await cache.put(href, await get(href, { mode: cors ? "cors" : "no-cors", credentials: "omit" }));
	});

	// the files of the previous version
	const kept = new Set(files);
	for (const request of await cache.keys()) {
		const { origin, pathname } = new URL(request.url);
		if (origin === self.location.origin && pathname.startsWith("/_next/static/") && !kept.has(pathname)) await cache.delete(request);
	}
	// last: a copy that was interrupted is started again the next time
	await cache.put(META, new Response(JSON.stringify({ build, lang })));
}

let preparing = Promise.resolve();
self.addEventListener("message", (event) => {
	if (event.data?.type !== "prepare") return;
	preparing = preparing.then(() => prepare(event.data)).catch(() => {}); // tried again at the next start
	event.waitUntil(preparing);
});

async function page(request) {
	try {
		return await fetch(request);
	} catch (error) {
		const cache = await caches.open(CACHE);
		const copy = (await cache.match(new URL(request.url).pathname)) ?? (await cache.match(OFFLINE));
		if (!copy) throw error;
		return copy;
	}
}

async function fromCopy(request) {
	const cache = await caches.open(CACHE);
	return (await cache.match(request.url)) ?? fetch(request);
}

/** The copy at once, brought up to date for the next time. */
async function copyThenUpdate(event) {
	const { request } = event;
	const cache = await caches.open(CACHE);
	const copy = await cache.match(request.url, { ignoreVary: true });
	const fresh = fetch(request).then(async (response) => {
		if (response.ok || response.type === "opaque") await cache.put(request.url, response.clone()).catch(() => {});
		return response;
	});
	if (!copy || (copy.type === "opaque" && request.mode === "cors")) return fresh;
	event.waitUntil(fresh.catch(() => {}));
	return copy;
}

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) {
		if (OTHER_SITES.includes(url.hostname)) event.respondWith(copyThenUpdate(event));
		return;
	}
	if (request.mode === "navigate") {
		if (!url.pathname.startsWith("/api/")) event.respondWith(page(request));
	} else if (url.pathname.startsWith("/_next/static/")) event.respondWith(fromCopy(request));
	else if (IMAGES.test(url.pathname)) event.respondWith(copyThenUpdate(event));
});
