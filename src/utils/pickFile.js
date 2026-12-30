// Files the user lets the page change (File System Access API: Chrome and Edge on a computer).
// Elsewhere a file is only read, and the changed copy is downloaded.

const failure = (code) => Object.assign(new Error(code), { code });

export const canWriteFiles = () => typeof window !== "undefined" && typeof window.showOpenFilePicker === "function";

const cancelled = (e) => e.name === "AbortError";

/**
 * Opens a file. accept: { "type/subtype": [".ext"] }. Without the API, `fallback` (a function that shows a file input
 * and resolves to a File or null) is used. @returns {Promise<{ name, bytes, handle: object|null } | null>} null: cancelled
 */
export async function openFile(accept, fallback) {
	let handle = null;
	let file;
	if (canWriteFiles()) {
		try {
			[handle] = await window.showOpenFilePicker({ types: [{ accept }] });
		} catch (e) {
			if (cancelled(e)) return null;
			throw failure("unreadable");
		}
	} else {
		file = await fallback();
		if (!file) return null;
	}
	const target = { name: handle?.name ?? file.name, handle, file };
	return { ...target, bytes: await readAgain(target) };
}

/** Where to save a new file. handle null without the API: it will be downloaded. */
export async function newFile(name, accept) {
	if (!canWriteFiles()) return { name, handle: null, bytes: new Uint8Array() };
	try {
		const handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ accept }] });
		return { name: handle.name, handle, bytes: new Uint8Array() };
	} catch (e) {
		if (cancelled(e)) return null;
		throw failure("denied");
	}
}

/** The content of the file now: it may have changed since it was opened. */
export async function readAgain({ handle, file }) {
	try {
		return new Uint8Array(await (handle ? await handle.getFile() : file).arrayBuffer());
	} catch {
		throw failure("gone");
	}
}

/** Asks for the right to write, which the browser only allows right after a click. */
export async function allowWriting({ handle }) {
	if (!handle?.requestPermission) return;
	if ((await handle.requestPermission({ mode: "readwrite" })) !== "granted") throw failure("denied");
}

/** Replaces the content of the file, all at once. Without a handle, the copy is downloaded under the same name. */
export async function saveBytes({ handle, name }, bytes) {
	if (!handle) {
		const url = URL.createObjectURL(new Blob([bytes]));
		const a = document.createElement("a");
		a.href = url;
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		return;
	}
	let stream;
	try {
		stream = await handle.createWritable();
		await stream.write(bytes);
		await stream.close();
	} catch (e) {
		stream?.abort().catch(() => {});
		throw failure(e.name === "NotAllowedError" ? "denied" : e.name === "QuotaExceededError" ? "full" : "locked");
	}
}

let library;
/** SQLite, loaded the first time it is needed. */
export function loadSqlite() {
	library ??= import("sql.js")
		.then(({ default: init }) => init({ locateFile: () => new URL("sql.js/dist/sql-wasm-browser.wasm", import.meta.url).toString() }))
		.catch(() => {
			library = undefined; // tried again the next time
			throw failure("library");
		});
	return library;
}
