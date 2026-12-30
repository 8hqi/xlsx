// Reads a workbook away from the page's main thread, so a large file does not freeze it.
// See utils/readFile.js, which starts this worker.
import { readWorkbook } from "../utils/converter";

self.onmessage = ({ data: buffer }) => {
	try {
		self.postMessage({ sheets: readWorkbook(buffer) });
	} catch (e) {
		self.postMessage({ error: String(e?.message ?? e) });
	}
};
