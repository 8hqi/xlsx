export const failure = (code, extra) => Object.assign(new Error(code), { code, message: "", ...extra });

/** The code for the status of a refused request, the same for every service. */
export const statusCode = (status) => {
	if (status === 401 || status === 403) return "badKey";
	if (status === 402) return "noCredit";
	if (status === 404) return "model";
	if (status === 413) return "tooLong";
	if (status === 429 || status === 503 || status === 529) return "busy";
	return status >= 500 ? "provider" : "rejected";
};

/** Posts JSON to a service. errorCode({ status, body }): a more precise code, or null. @throws {{ code, message }} */
export async function sendJson(url, { headers, body, signal, errorCode }) {
	let response;
	let read;
	try {
		response = await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body), signal, redirect: "error" });
		read = await response.json().catch((e) => { if (e.name === "SyntaxError") return null; throw e; });
	} catch (e) {
		throw failure(e.name === "TimeoutError" ? "timeout" : e.name === "AbortError" ? "aborted" : "provider");
	}
	if (!response.ok) {
		const { status } = response;
		throw failure(errorCode({ status, body: read }) ?? statusCode(status), { message: String(read?.error?.message ?? "") });
	}
	if (!read) throw failure("provider");
	return read;
}
