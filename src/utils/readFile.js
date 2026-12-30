import { isSpreadsheetFile, readWorkbook } from "./converter";

const failure = (code) => Object.assign(new Error(code), { code });

function readInWorker(buffer) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL("../workers/workbook.worker.js", import.meta.url));
		worker.onmessage = ({ data }) => {
			worker.terminate();
			if (data.error) reject(failure("unreadable"));
			else resolve(data.sheets);
		};
		// the worker itself could not start or crashed
		worker.onerror = () => {
			worker.terminate();
			reject(failure("worker"));
		};
		// the buffer is copied, not transferred: it is read here again if the worker fails
		worker.postMessage(buffer);
	});
}

/**
 * File chosen by the user -> every sheet of its workbook (see readSheet in converter.js).
 * @throws {{ code: "notSpreadsheet"|"unreadable" }}
 */
export async function readSpreadsheet(file) {
	if (!isSpreadsheetFile(file.name)) throw failure("notSpreadsheet");
	let sheets;
	try {
		const buffer = await file.arrayBuffer();
		try {
			sheets = await readInWorker(buffer);
		} catch (e) {
			if (e.code === "unreadable") throw e;
			sheets = readWorkbook(buffer);
		}
	} catch {
		throw failure("unreadable");
	}
	if (sheets.length === 0) throw failure("unreadable");
	return sheets;
}
