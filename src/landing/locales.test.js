import { hasLanguageAddress, isLocalized, localeAlternates, localePath, splitLocale, TOOL_PATHS } from "./locales";
import { TOOLS } from "./tools";
import { CONTENT } from "./content";

describe("addresses per language", () => {
	test("splits the language off the address", () => {
		expect(splitLocale("/fr/compare")).toEqual({ lang: "fr", path: "/compare" });
		expect(splitLocale("/ar")).toEqual({ lang: "ar", path: "/" });
		expect(splitLocale("/compare")).toEqual({ lang: null, path: "/compare" });
		expect(splitLocale("/french-fries")).toEqual({ lang: null, path: "/french-fries" });
		expect(splitLocale("/frx/compare")).toEqual({ lang: null, path: "/frx/compare" });
	});

	test("prefixes only the localized pages, and never English", () => {
		expect(localePath("/compare", "fr")).toBe("/fr/compare");
		expect(localePath("/", "ar")).toBe("/ar");
		expect(localePath("/compare", "en")).toBe("/compare");
		expect(localePath("/blog", "fr")).toBe("/fr/blog");
		expect(localePath("/support", "fr")).toBe("/support");
		expect(isLocalized("/support")).toBe(false);
	});

	test("serves the articles under the language too, and nothing deeper", () => {
		expect(hasLanguageAddress("/blog/creer-un-json")).toBe(true);
		expect(hasLanguageAddress("/blog")).toBe(true);
		expect(hasLanguageAddress("/blog/a/b")).toBe(false);
		expect(hasLanguageAddress("/support")).toBe(false);
	});

	test("names every language and English as the default", () => {
		expect(localeAlternates("/mcp", "fr")).toEqual({
			canonical: "/fr/mcp",
			languages: { en: "/mcp", fr: "/fr/mcp", ar: "/ar/mcp", "x-default": "/mcp" },
		});
	});
});

describe("landing sections", () => {
	test.each(TOOL_PATHS)("%s is a tool with texts in every language", (path) => {
		expect(TOOLS[path]).toBeDefined();
		for (const related of TOOLS[path].related) expect(TOOLS[related]).toBeDefined();
		for (const lang of ["en", "fr", "ar"]) {
			const c = CONTENT[path][lang];
			expect(c).toBeDefined();
			expect(c.title.length).toBeLessThanOrEqual(65);
			expect(c.description.length).toBeLessThanOrEqual(160);
			expect(c.intro.length).toBeGreaterThan(0);
			expect(c.steps).toHaveLength(3);
			expect(c.features.length).toBeGreaterThanOrEqual(4);
			expect(c.uses.length).toBeGreaterThan(0);
			expect(c.questions.length).toBeGreaterThanOrEqual(4);
		}
	});
});
