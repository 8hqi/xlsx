// The public pages that exist in every language at their own address, for search engines:
// English at /excel-to-json, French at /fr/excel-to-json, Arabic at /ar/excel-to-json.
// The middleware serves /fr/... and /ar/... from the same routes (src/middleware.js).
// Kept free of imports: the middleware runs on the edge.

export const DEFAULT_LOCALE = "en";
export const PREFIXED_LOCALES = ["fr", "ar"];
export const ALL_LOCALES = [DEFAULT_LOCALE, ...PREFIXED_LOCALES];

// the header the middleware sets on the request when the address names the language
export const LOCALE_HEADER = "x-page-lang";

export const TOOL_PATHS = [
	"/excel-to-json",
	"/json-structure",
	"/test-api",
	"/fake-data",
	"/combine",
	"/compare",
	"/api-to-excel",
	"/mcp",
	"/excel-to-mcp",
	"/mcp-server",
	"/visualizer",
];

// the list of the blog too; an article has the address of its own language (src/utils/blog.js postPath)
export const LOCALIZED_PATHS = ["/", ...TOOL_PATHS, "/blog"];

export const isLocalized = (path) => LOCALIZED_PATHS.includes(path);

/** Served under /fr and /ar: the localized pages and the articles. */
export const hasLanguageAddress = (path) => isLocalized(path) || /^\/blog\/[^/]+$/.test(path);

/** "/fr/compare" -> { lang: "fr", path: "/compare" }; "/compare" -> { lang: null, path: "/compare" } */
export function splitLocale(pathname = "/") {
	const match = /^\/(fr|ar)(\/.*)?$/.exec(pathname ?? "/");
	if (!match) return { lang: null, path: pathname ?? "/" };
	return { lang: match[1], path: match[2] || "/" };
}

/** The address of a page in a language: only the localized pages get a prefix. */
export function localePath(path, lang) {
	if (!PREFIXED_LOCALES.includes(lang) || !isLocalized(path)) return path;
	return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

/** For the metadata of a localized page: its own address, and the address in every language. */
export function localeAlternates(path, lang) {
	const languages = Object.fromEntries(ALL_LOCALES.map((code) => [code, localePath(path, code)]));
	return { canonical: localePath(path, lang), languages: { ...languages, "x-default": path } };
}
