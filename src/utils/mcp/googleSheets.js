// Writing rows in a Google spreadsheet from the page, with the Sheets API. The token only opens the files this app made
// (scope drive.file) and is kept in memory by the caller.
import { inferValueType, mergeTypes } from "../schemaInference";

const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
export const MAX_CELLS = 10_000_000; // of one spreadsheet
export const MAX_CELL_CHARS = 50_000;
const BATCH_ROWS = 2000;
const BATCH_CHARS = 1_000_000; // Google advises requests under 2 MB
const SAMPLE_ROWS = 200;
const TRIES = 7; // the waits add up to a minute, after which Google allows more requests
const TIMEOUT_MS = 185_000; // Google gives up after 180 s

const failure = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const blank = (v) => v === null || v === undefined || v === "";
export const sheetUrl = (id) => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit`;

/** 1 -> "A", 27 -> "AA" */
export function columnLetters(n) {
	let out = "";
	for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
	return out;
}
const rangeOf = (tab, cells) => `'${tab.replace(/'/g, "''")}'!${cells}`;

/** A name Google accepts for a tab. */
export const tabName = (name) => name.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 100) || "Data";

/** Rows as cells: lists and objects become JSON, empty rows are left out (Google would end the table there). */
export function toCells(rows) {
	let cut = 0;
	const cells = rows.map((row) => row.map((v) => {
		if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return null;
		if (typeof v === "number" || typeof v === "boolean") return v;
		const text = typeof v === "object" ? JSON.stringify(v) : String(v);
		if (text.length <= MAX_CELL_CHARS) return text;
		cut++;
		return text.slice(0, MAX_CELL_CHARS);
	})).filter((row) => !row.every(blank));
	return { cells, cut, empty: rows.length - cells.length };
}

function* batches(cells, from) {
	let start = from;
	let size = 0;
	for (let i = from; i < cells.length; i++) {
		const length = JSON.stringify(cells[i]).length;
		if (i > start && (i - start >= BATCH_ROWS || size + length > BATCH_CHARS)) {
			yield cells.slice(start, i);
			start = i;
			size = 0;
		}
		size += length;
	}
	if (start < cells.length) yield cells.slice(start);
}

const sameRow = (sent, read = []) => sent.every((v, i) => (blank(v) ? blank(read[i]) : v === read[i])) && read.slice(sent.length).every(blank);

/**
 * @param {{ getToken: () => string, fetch?, wait? }} options wait(ms): replaced in the tests
 * Every function throws {{ code }}: "expired" (sign in again), "apiOff", "refused", "gone", "network", "google" (with message),
 * "busy" (too many requests), "unsure" (no answer to a request that must not be sent twice)
 */
export function createSheetsClient({ getToken, fetch = (...args) => globalThis.fetch(...args), wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
	/** repeatable: sending it twice gives the same result as once */
	async function request(url, { method = "GET", body, repeatable = true } = {}) {
		for (let tried = 1; ; tried++) {
			let response;
			let reply;
			try {
				response = await fetch(url, {
					method,
					headers: { Authorization: `Bearer ${getToken()}`, ...(body && { "Content-Type": "application/json" }) },
					body: body && JSON.stringify(body),
					credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
					signal: AbortSignal.timeout(TIMEOUT_MS),
				});
				reply = await response.json();
			} catch {
				// a refusal is known by its number, even without its words
				if (!response || response.ok) {
					if (!repeatable) throw failure("unsure");
					if (tried >= 4) throw failure("network");
					await wait(1000 * 2 ** (tried - 1));
					continue;
				}
			}
			if (response.ok) return reply;
			const { status } = response;
			const { message = "", details = [], errors = [] } = reply?.error ?? {};
			const reasons = [...(Array.isArray(details) ? details : []), ...(Array.isArray(errors) ? errors : [])].map((d) => d?.reason);
			const limited = status === 429 || (status === 403 && reasons.some((r) => /rateLimitExceeded/i.test(r ?? "")));
			if (!limited && status >= 500 && !repeatable) throw failure("unsure");
			if (limited || status >= 500) {
				if (tried >= (limited ? TRIES : 4)) throw failure(limited ? "busy" : "network");
				await wait(1000 * 2 ** (tried - 1) + Math.random() * 1000);
				continue;
			}
			if (status === 401) throw failure("expired");
			if (status === 403) throw failure(reasons.some((r) => r === "SERVICE_DISABLED" || r === "accessNotConfigured") ? "apiOff" : "refused");
			if (status === 404) throw failure("gone");
			throw failure("google", { message: String(message).slice(0, 1000) });
		}
	}
	const at = (id, path = "", query) => `${SHEETS}/${encodeURIComponent(id)}${path}${query ? `?${new URLSearchParams(query)}` : ""}`;
	const valuesAt = (id, range, action = "", query) => at(id, `/values/${encodeURIComponent(range)}${action}`, query);
	const read = async (id, range) => (await request(valuesAt(id, range, "", { valueRenderOption: "UNFORMATTED_VALUE", majorDimension: "ROWS" }))).values ?? [];

	/** The spreadsheets this app may open: those it made. */
	const list = async () => {
		const { files = [] } = await request(`${DRIVE}?${new URLSearchParams({
			q: "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false",
			orderBy: "modifiedTime desc", pageSize: "100", fields: "files(id,name)",
		})}`);
		return files;
	};

	const tabsOf = async (id) => {
		const { properties, sheets } = await request(at(id, "", { fields: "properties.title,sheets.properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount))" }));
		return {
			name: properties.title,
			tabs: sheets.map((s) => s.properties).filter((p) => (p.sheetType ?? "GRID") === "GRID")
				.map((p) => ({ id: p.sheetId, name: p.title, rows: p.gridProperties.rowCount, columns: p.gridProperties.columnCount })),
		};
	};

	/** The columns of a tab: its first row, and the types of the values under it. */
	const readColumns = async (id, tab) => {
		const [header = [], ...rows] = await read(id, rangeOf(tab, `1:${SAMPLE_ROWS}`));
		return header.map((name, i) => ({
			name: String(name),
			type: rows.reduce((type, row) => (blank(row[i]) ? type : mergeTypes(type, inferValueType(row[i]))), null) ?? "string",
		}));
	};

	/** A new spreadsheet with one empty tab. */
	const create = async (name, tab, columnCount) => {
		const made = await request(SHEETS, {
			method: "POST", repeatable: false,
			body: { properties: { title: name }, sheets: [{ properties: { title: tab, gridProperties: { rowCount: 2, columnCount, frozenRowCount: 1 } } }] },
		});
		return { id: made.spreadsheetId, tab: made.sheets?.[0]?.properties?.title ?? tab };
	};

	/** Adds rows under the others. progress: { written, end?, doubt? } is kept up to date, and lets a stopped writing go on. */
	async function append(id, tab, cells, width, progress, onProgress) {
		const last = columnLetters(width);
		const landed = async (batch) => {
			const rows = await read(id, rangeOf(tab, `A${progress.end + 1}:${last}${progress.end + batch.length}`));
			if (rows.every((row) => row.every(blank))) return "no";
			return rows.length === batch.length && batch.every((row, i) => sameRow(row, rows[i])) ? "yes" : "other";
		};
		if (progress.end === undefined) {
			const rows = await read(id, rangeOf(tab, `A:${last}`));
			let end = rows.length;
			while (end > 0 && rows[end - 1].every(blank)) end--;
			// Google adds at the first column of the last table: it has to be ours
			let top = end;
			while (top > 0 && !rows[top - 1].every(blank)) top--;
			if (rows.slice(top, end).every((row) => blank(row[0]))) throw failure("layout");
			progress.end = end;
		}
		for (const batch of batches(cells, progress.written)) {
			for (let sent = 0; ; sent++) {
				if (progress.doubt) {
					// no answer to the last request: look before sending it again
					let state;
					try {
						for (const ms of [3000, 10_000]) {
							await wait(ms);
							state = await landed(batch);
							if (state !== "no") break;
						}
					} catch (e) {
						throw e.code === "expired" ? e : failure("unsure");
					}
					if (state === "other" || (state === "no" && sent > 2)) throw failure("unsure");
					progress.doubt = false;
					if (state === "yes") { progress.end += batch.length; break; }
				}
				try {
					const { updates } = await request(valuesAt(id, rangeOf(tab, `A1:${last}${progress.end}`), ":append", { valueInputOption: "RAW", insertDataOption: "INSERT_ROWS" }),
						{ method: "POST", repeatable: false, body: { majorDimension: "ROWS", values: batch } });
					// someone else may have added rows in the meantime
					const row = /!\$?[A-Z]+\$?(\d+)/.exec(updates?.updatedRange ?? "")?.[1];
					progress.end = (row ? Number(row) - 1 : progress.end) + batch.length;
					break;
				} catch (e) {
					if (e.code !== "unsure") throw e;
					progress.doubt = true;
				}
			}
			progress.written += batch.length;
			onProgress?.(progress.written);
		}
	}

	/** Writes the rows over the old ones, then empties what is left under them: at no time are all the rows gone. */
	async function replace(id, tab, cells, width, progress, onProgress) {
		const last = columnLetters(width);
		const needed = cells.length + 1;
		if (tab.rows < needed) {
			const grow = () => request(at(id, ":batchUpdate"), {
				method: "POST", repeatable: false, body: { requests: [{ appendDimension: { sheetId: tab.id, dimension: "ROWS", length: needed - tab.rows } }] },
			});
			await grow().catch(async (e) => {
				if (e.code !== "unsure") throw e;
				const now = (await tabsOf(id)).tabs.find((x) => x.id === tab.id);
				if (!now || now.rows < needed) throw failure("network"); // nothing was written yet
			});
		}
		progress.written = 0;
		for (const batch of batches(cells, 0)) {
			const first = progress.written + 2;
			// an empty text empties the cell; null would leave the old value there
			await request(valuesAt(id, rangeOf(tab.name, `A${first}:${last}${first + batch.length - 1}`), "", { valueInputOption: "RAW" }),
				{ method: "PUT", body: { majorDimension: "ROWS", values: batch.map((row) => row.map((v) => v ?? "")) } });
			progress.written += batch.length;
			onProgress?.(progress.written);
		}
		if (tab.rows > needed) await request(valuesAt(id, rangeOf(tab.name, `A${needed + 1}:${last}${tab.rows}`), ":clear"), { method: "POST", body: {} });
	}

	/**
	 * Writes rows in a tab whose first row holds the names of the columns (it is written when the tab is empty).
	 * @param {{ id, tab: string, columns: string[], cells: any[][], mode: "append"|"replace", progress: { written: number }, onProgress? }} options
	 *   progress: give the same object again to go on with a writing that was stopped
	 * @throws also "changed" (the columns are not those any more), "sheetFull", "layout"
	 */
	const write = async ({ id, tab: name, columns, cells, mode, progress, onProgress }) => {
		const { tabs } = await tabsOf(id);
		const tab = tabs.find((x) => x.name === name);
		if (!tab) throw failure("gone");
		const total = tabs.reduce((n, x) => n + x.rows * x.columns, 0);
		const left = cells.length - (mode === "append" ? progress.written : Math.max(0, tab.rows - 1));
		if (total + Math.max(0, left) * Math.max(tab.columns, columns.length) > MAX_CELLS) throw failure("sheetFull");

		const [header = []] = await read(id, rangeOf(name, "1:1"));
		if (header.every(blank)) {
			if ((await read(id, rangeOf(name, `A1:${columnLetters(tab.columns)}${SAMPLE_ROWS}`))).some((row) => !row.every(blank))) throw failure("changed");
			await request(valuesAt(id, rangeOf(name, `A1:${columnLetters(columns.length)}1`), "", { valueInputOption: "RAW" }), { method: "PUT", body: { values: [columns] } });
		} else if (header.length !== columns.length || columns.some((c, i) => c !== String(header[i]))) throw failure("changed");

		if (mode === "append") await append(id, name, cells, columns.length, progress, onProgress);
		else await replace(id, tab, cells, columns.length, progress, onProgress);
	};

	return { list, tabsOf, readColumns, create, write };
}
