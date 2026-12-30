/** @jest-environment jsdom */
import fs from "fs";
import path from "path";
import { fileName, toJson, toSafeCsv } from "./formats";
import { permissionOf, siteOf } from "./site";

const read = (html) => {
	document.body.innerHTML = html;
	// as chrome.scripting.executeScript does: the value of the last expression
	return (0, eval)(fs.readFileSync(path.join(__dirname, "tables.js"), "utf8"));
};

test("reads a table with its title, without the columns that hold no text", () => {
	expect(read(`<h1>Shop</h1><h2>Orders</h2><table><thead><tr><th></th><th>Id</th><th>Name</th></tr></thead>
		<tbody><tr><td><input type="checkbox"></td><td>007</td><td> Amina&nbsp; B </td></tr></tbody></table><h2>After</h2>`))
		.toEqual([{ name: "Orders", rows: [["Id", "Name"], ["007", "Amina B"]], cut: false }]);
});

test("merged cells keep the other cells in their column", () => {
	const [{ rows }] = read(`<table><tr><th>A</th><th>B</th><th>C</th></tr>
		<tr><td rowspan="2">x</td><td colspan="2">wide</td></tr><tr><td>1</td><td>2</td></tr></table>`);
	expect(rows).toEqual([["A", "B", "C"], ["x", "wide", ""], ["", "1", "2"]]);
});

test("page layouts and tiny tables are skipped, the tables inside a layout are read", () => {
	const inner = "<table><caption>In</caption><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>";
	expect(read(`<table><tr><td>menu</td><td>${inner}</td></tr></table><table><tr><td>one</td></tr></table>`).map((t) => t.name)).toEqual(["In"]);
});

test("JSON has unique keys, and keeps the values as shown", () => {
	expect(JSON.parse(toJson([["id", "id", ""], ["007", "", "1,234"]]))).toEqual([{ id: "007", id_2: null, column3: "1,234" }]);
});

test("a saved CSV never starts a formula", () => {
	expect(toSafeCsv([["=1", "@x", "-5", "+212 6 12", "-1+cmd|x", "ok"]])).toBe("'=1,'@x,-5,+212 6 12,'-1+cmd|x,ok");
});

test("file names and addresses", () => {
	expect(fileName('a/b: "c"')).toBe("a b c");
	expect(fileName("///")).toBe("table");
	expect(siteOf("xlsx.example.com/x?y")).toBe("https://xlsx.example.com");
	expect(siteOf("localhost:3000")).toBe("http://localhost:3000");
	expect(["", "  ", "http://", "https://a:b@c.d", "not an address!!", "a%20b"].map(siteOf)).toEqual([null, null, null, null, null, null]);
	expect(siteOf("éxcel.fr")).toBe("https://xn--xcel-9oa.fr");
	expect(permissionOf("http://localhost:3000")).toEqual({ origins: ["http://localhost/*"] });
});

test("the texts of the extension exist in every language", () => {
	const load = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, "_locales", lang, "messages.json"), "utf8"));
	const keys = Object.keys(load("en")).sort();
	for (const lang of ["fr", "ar"]) expect(Object.keys(load(lang)).sort()).toEqual(keys);
	const used = ["popup.js", "options.js", "popup.html", "options.html", "manifest.json"].flatMap((file) =>
		[...fs.readFileSync(path.join(__dirname, file), "utf8").matchAll(/(?:text\(|say\(|button\(|data-text=|__MSG_)"?(\w+?)(?:"|__)/g)].map((m) => m[1]));
	expect(used.length).toBeGreaterThan(15);
	expect(used.filter((key) => !keys.includes(key))).toEqual([]);
});
