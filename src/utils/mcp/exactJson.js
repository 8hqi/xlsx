// JSON.parse rounds the whole numbers of more than about 16 digits, such as the ids of many services: two ids could become one.

const TOKENS = /"(?:\\.|[^"\\])*"|-?\d[\d.eE+-]*/g;

/** JSON.parse, with the whole numbers it would change given as texts. */
export function parseExact(text) {
	if (!/\d{16}/.test(text)) return JSON.parse(text);
	JSON.parse(text); // what is not JSON must not become some
	return JSON.parse(text.replace(TOKENS, (token) => (/^-?\d{16,}$/.test(token) && !Number.isSafeInteger(Number(token)) ? `"${token}"` : token)));
}
