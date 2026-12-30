// The files the recipes write to, remembered on this device: a handle can only be kept in IndexedDB, and never leaves it.
// Everything here may fail (private window, other browser): the user is then asked to choose the file again.

const NAME = "xlsx-recipes";
const STORE = "files";

const open = () => new Promise((resolve, reject) => {
	const request = indexedDB.open(NAME, 1);
	request.onupgradeneeded = () => request.result.createObjectStore(STORE);
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
	request.onblocked = () => reject(new Error("blocked"));
});

async function run(mode, work) {
	const db = await open();
	try {
		return await new Promise((resolve, reject) => {
			const transaction = db.transaction(STORE, mode);
			const request = work(transaction.objectStore(STORE));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		db.close();
	}
}

/** Remembers the file of a recipe. name: the one written in the recipe. @returns whether it was kept */
export const keepHandle = (id, name, handle) => run("readwrite", (store) => store.put({ name, handle }, id)).then(() => true, () => false);

/** The file of a recipe, or null. When the recipe was given another file since, on another device, it isn't this one. */
export const findHandle = (id, name) => run("readonly", (store) => store.get(id)).then((kept) => (kept?.name === name ? kept.handle : null), () => null);

export const forgetHandle = (id) => run("readwrite", (store) => store.delete(id)).then(() => true, () => false);

/**
 * Asks for the right to use a file again. The browser only asks for a few seconds after a click.
 * Writing is asked for at once, or it would be a second question later: nothing is written here.
 */
export async function askAccess(handle) {
	const mode = { mode: "readwrite" };
	try {
		if (!handle.queryPermission || (await handle.queryPermission(mode)) === "granted") return true;
		return (await handle.requestPermission(mode)) === "granted";
	} catch {
		return false; // too long after the click
	}
}
