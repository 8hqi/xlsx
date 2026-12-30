// The installed app (PWA): whether it can be installed, and its offline copy (public/sw.js).

let prompt = null; // the event kept until the user asks to install
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export const isInstalled = () =>
	window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

// iPadOS says it is a Mac, but Macs have no touch screen
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export const subscribeInstall = (fn) => {
	listeners.add(fn);
	return () => listeners.delete(fn);
};

/** How the app can be installed here: "prompt", "ios" (by hand), or null. */
export const getInstall = () => (isInstalled() ? null : prompt ? "prompt" : isIos() ? "ios" : null);

export async function install() {
	const event = prompt;
	if (!event) return;
	prompt = null; // it can only be used once; the browser sends another one when it can be asked again
	notify();
	await event.prompt();
}

/** Asks the service worker to bring its offline copy up to date. */
async function updateOffline() {
	try {
		await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
		const { active } = await navigator.serviceWorker.ready;
		active.postMessage({
			type: "prepare",
			lang: document.documentElement.lang,
			// the style sheets of other sites, and whether they are loaded with CORS
			styles: [...document.querySelectorAll('link[rel="stylesheet"]')]
				.filter((link) => new URL(link.href).origin !== window.location.origin)
				.map((link) => ({ href: link.href, cors: link.crossOrigin !== null })),
		});
	} catch {
		// private window, storage disabled...: the app works, online only
	}
}

/**
 * The service worker is only used by the installed app: visitors of the site never get files from a copy.
 * In development it is removed, as it would keep old versions of the files being edited.
 * @returns {() => void} stops listening
 */
export function startPwa(i18n) {
	const onPrompt = (e) => {
		e.preventDefault(); // offered in the menu, not by a banner over the page
		prompt = e;
		notify();
	};
	const onInstalled = () => {
		prompt = null;
		notify();
		if (canCopy) updateOffline();
	};
	const onLanguage = () => { if (canCopy && isInstalled()) updateOffline(); };
	const canCopy = process.env.NODE_ENV === "production" && "serviceWorker" in navigator;

	window.addEventListener("beforeinstallprompt", onPrompt);
	window.addEventListener("appinstalled", onInstalled);
	i18n.on("languageChanged", onLanguage);
	if (canCopy && isInstalled()) updateOffline();
	if (process.env.NODE_ENV === "development") {
		navigator.serviceWorker?.getRegistrations().then((all) => all.forEach((r) => r.unregister())).catch(() => {});
	}
	return () => {
		window.removeEventListener("beforeinstallprompt", onPrompt);
		window.removeEventListener("appinstalled", onInstalled);
		i18n.off("languageChanged", onLanguage);
	};
}
