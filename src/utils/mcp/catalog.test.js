import { holdsSecret } from "./recipe";
import { isSafeUrl } from "./oauth";
import { CATALOG, CATEGORIES, searchCatalog } from "./catalog";

const LOCALES = ["en", "fr", "ar"].map((lang) => [lang, require(`../../i18n/locales/${lang}.json`).mcp.catalog]);
const about = ({ service }) => LOCALES[0][1].about[service];

test("ids and addresses are unique", () => {
	for (const key of ["id", "url"]) expect(new Set(CATALOG.map((e) => e[key])).size).toBe(CATALOG.length);
});

test.each(CATALOG.map((e) => [e.id, e]))("%s", (_, e) => {
	for (const address of [e.url, e.docs]) {
		expect(address).toMatch(/^https:\/\//);
		expect(isSafeUrl(address)).toBe(true);
	}
	// or useMcpServer would not remember it
	expect(holdsSecret(e.url)).toBe(false);
	expect(e.name).toBeTruthy();
	expect(CATEGORIES).toContain(e.category);
	expect(["none", "oauth", "key"]).toContain(e.signIn);
	expect(["browser", "server"]).toContain(e.via);
	expect([undefined, true]).toContain(e.ownApp);
	if (e.ownApp) expect(e.signIn).toBe("oauth");
	expect(e.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test.each(LOCALES)("every text exists, and none is left over: %s", (_, texts) => {
	expect(Object.keys(texts.about).sort()).toEqual([...new Set(CATALOG.map((e) => e.service))].sort());
	expect(Object.keys(texts.categories)).toEqual(CATEGORIES);
	for (const { region } of CATALOG) if (region) expect(texts.region[region]).toBeTruthy();
});

test("no category is empty", () => {
	expect(searchCatalog("", about).map(({ category }) => category)).toEqual(CATEGORIES);
	expect(searchCatalog(" ", about).flatMap(({ entries }) => entries)).toHaveLength(CATALOG.length);
});

test("search in the names and the descriptions, without accents or order", () => {
	const ids = (search, describe = about) => searchCatalog(search, describe).flatMap(({ entries }) => entries.map(({ id }) => id));
	expect(ids("NOTION")).toEqual(["notion"]);
	expect(ids("payments stripe")).toEqual(["stripe"]);
	expect(ids("evenement", ({ service }) => (service === "mixpanel" ? "Événements" : ""))).toEqual(["mixpanel", "mixpanel-eu"]);
	expect(searchCatalog("nothing like this", about)).toEqual([]);
});
