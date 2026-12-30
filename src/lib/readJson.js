/**
 * The JSON body of a request, never reading more than `max` bytes.
 * @throws {{ code: "tooLarge"|"invalidData" }}
 */
export async function readJson(request, max) {
	const fail = (code) => Object.assign(new Error(code), { code });
	if (Number(request.headers.get("content-length")) > max) throw fail("tooLarge");
	const reader = request.body?.getReader();
	if (!reader) throw fail("invalidData");
	const chunks = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) {
			await reader.cancel().catch(() => {});
			throw fail("tooLarge");
		}
		chunks.push(value);
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} catch {
		throw fail("invalidData");
	}
}
