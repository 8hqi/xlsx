// Address of the XLSX site the tables are opened in, chosen in the options.

/** "xlsx.example.com/page" -> "https://xlsx.example.com", or null when it is not an address. */
export function siteOf(text) {
	const typed = text.trim();
	if (!typed) return null;
	try {
		const url = new URL(/^https?:\/\//i.test(typed) ? typed : `${/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(typed) ? "http" : "https"}://${typed}`);
		// Chrome accepts spaces and signs in the name of a host, by encoding them
		const named = /^([a-z0-9_-]+\.)*[a-z0-9_-]+\.?$/i.test(url.hostname) || url.hostname.startsWith("[");
		return !named || url.username || url.password ? null : url.origin;
	} catch {
		return null;
	}
}

// a permission covers every port of a host
export const permissionOf = (site) => {
	const { protocol, hostname } = new URL(site);
	return { origins: [`${protocol}//${hostname}/*`] };
};

export const getSite = async () => (await chrome.storage.local.get("site")).site ?? null;

export const isReady = async (site) => Boolean(site) && chrome.permissions.contains(permissionOf(site));
