import { buildFile } from "../utils/fakeFile";

self.onmessage = ({ data: { fields, settings, format } }) => {
	try {
		self.postMessage({ content: buildFile(fields, settings, format) });
	} catch (e) {
		self.postMessage({ error: e.code === "excelRows" ? "excelRows" : "failed" });
	}
};
