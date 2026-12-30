// The slowest calls the limits let through. The tools hold the process of the site while they run: each of these takes
// under a second on an ordinary computer; the bound is wide so that a busy one does not fail the test.
import * as XLSX from "xlsx";
import { strToU8, unzipSync, zipSync } from "fflate";
import { MAX_BODY, MAX_CELLS, MAX_FAKE_VALUES, MAX_ROWS, MAX_SHEET_CELLS, MAX_TAGS } from "./limits";
import { TOOLS, runTool } from "./tools";

const SLOWEST = 4000;
const timed = (name, args) => {
	expect(JSON.stringify(args).length).toBeLessThan(MAX_BODY); // else it is refused before
	const start = performance.now();
	const result = runTool(TOOLS.find((t) => t.name === name), args);
	const ms = performance.now() - start;
	if (process.env.SHOW_TIMES) process.stdout.write(`${Math.round(ms)} ms  ${expect.getState().currentTestName}  ${result.isError ? result.content[0].text.slice(0, 90) : "done"}\n`);
	expect(ms).toBeLessThan(SLOWEST);
	return result;
};
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const base = (() => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["a", "b"], ["x", 1]]), "A");
	return XLSX.write(wb, { type: "array", bookType: "xlsx", bookSST: true });
})();
const withParts = (parts) => b64(zipSync({ ...unzipSync(new Uint8Array(base)), ...Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])) }));
const SHEET = "xl/worksheets/sheet1.xml";
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const sheetXml = (rows) => `<worksheet ${NS}><sheetData>${rows}</sheetData></worksheet>`;
const table = (rows, columns, value) => Array.from({ length: rows }, (_, r) => Object.fromEntries(Array.from({ length: columns }, (_, c) => [`c${c}`, value(r, c)])));
const wide = [MAX_ROWS, MAX_CELLS / MAX_ROWS];
const square = [MAX_CELLS / 200, 200];

test("a full sheet", () => {
	const rows = Array.from({ length: MAX_SHEET_CELLS / 20 }, (_, r) => `<row r="${r + 1}">${Array.from({ length: 20 }, (_, c) => `<c r="${XLSX.utils.encode_col(c)}${r + 1}"><v>${r * c}.5</v></c>`).join("")}</row>`).join("");
	expect(timed("excel_to_json", { file: withParts({ [SHEET]: sheetXml(rows) }), maxRows: MAX_ROWS }).isError).toBeUndefined();
});
test("a full sheet of dates", () => {
	const rows = Array.from({ length: 4900 }, (_, r) => `<row>${`<c s="1"><v>4${r % 9}000.5</v></c>`.repeat(20)}</row>`).join("");
	const styles = `<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="200" formatCode="${"0".repeat(240)}yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="200"/></cellXfs></styleSheet>`;
	timed("excel_to_json", { file: withParts({ [SHEET]: sheetXml(rows), "xl/styles.xml": styles }), maxRows: MAX_ROWS });
});
test("a full CSV", () => {
	timed("excel_to_json", { file: b64(Buffer.from(`${Array(20).fill("h").join(",")}\n${`${Array(20).fill("12.5").join(",")}\n`.repeat(MAX_SHEET_CELLS / 20 - 2)}`)), maxRows: MAX_ROWS });
});
test("a CSV of texts that look like dates", () => {
	timed("excel_to_json", { file: b64(Buffer.from(`a,b\n${"12 March 2026 x,Mar 2026 y\n".repeat(49_000)}`)), maxRows: MAX_ROWS });
});
test("a CSV of long numbers", () => {
	timed("excel_to_json", { file: b64(Buffer.from(`a;b\n${`${"1,".repeat(16_000)};${"(".repeat(32_000)}\n`.repeat(40)}`)) });
});
describe("XML made to be slow", () => {
	const N = 9 * 1024 * 1024;
	// as much as is let through, in bytes or in tags
	const fill = (text) => text.repeat(Math.floor(Math.min(N / text.length, (MAX_TAGS - 5000) / (text.split("<").length - 1))));
	test.each([
		["empty rows", sheetXml(fill("<row/>"))],
		["closed rows", sheetXml(fill("<row></row>"))],
		["empty cells", sheetXml(`<row>${fill("<c/>")}</row>`)],
		["cells in one row", sheetXml(`<row>${fill("<c><v>1</v></c>")}</row>`)],
		["open cells", sheetXml(`<row>${fill("<c ")}</row>`)],
		["open values", sheetXml(`<row>${fill("<c><v>")}</row>`)],
		["one cell of open tags", sheetXml(`<row><c><v>1</v>${fill("<v ")}</c></row>`)],
		["attributes", sheetXml(`<row><c ${fill('a="1" ')}><v>1</v></c></row>`)],
		["less than", `<worksheet>${fill("<")}`],
		["sheetData", fill("<sheetData ")],
		["dimension", `<worksheet>${fill("<dimension ")}`],
		["letters", `<worksheet><${fill("a")}`],
		["merges", `<worksheet><sheetData/>${fill('<mergeCell ref="A1:B2"/>')}</worksheet>`],
		["links", `<worksheet><sheetData/>${fill('<hyperlink ref="A1:XFD1048576"/>')}</worksheet>`],
		["one large link", `<worksheet><sheetData/><hyperlinks><hyperlink ref="A1:XFD1048576" location="x"/></hyperlinks></worksheet>`],
		["legacy", `<worksheet><sheetData/>${fill("legacyDrawing r:id=\"")}</worksheet>`],
		["views", `<worksheet><sheetViews>${fill("<sheetView ")}`],
		["entities", sheetXml(`<row><c t="str"><v>${fill("&amp;")}</v></c></row>`)],
		["one long text", sheetXml(`<row><c t="str"><v>${fill("x")}</v></c></row>`)],
		["spaces", sheetXml(fill(" "))],
	])("sheet: %s", (_, xml) => { timed("excel_to_json", { file: withParts({ [SHEET]: xml }) }); });

	test.each([
		["open texts", `<sst>${fill("<si>")}</sst>`],
		["texts", `<sst>${fill("<si><t>a</t></si>")}</sst>`],
		["rich texts", `<sst>${fill("<si><r><rPr><b/></rPr><t>a</t></r></si>")}</sst>`],
		["one rich text", `<sst><si>${fill("<r><t>a</t></r>")}</si></sst>`],
		["open runs", `<sst><si>${fill("<r>")}</si></sst>`],
		["phonetics", `<sst><si>${fill("<rPh ")}</si></sst>`],
	])("texts: %s", (_, xml) => { timed("excel_to_json", { file: withParts({ "xl/sharedStrings.xml": xml }) }); });

	test.each([
		["xl/styles.xml", `<styleSheet><cellXfs>${fill('<xf numFmtId="1"/>')}</cellXfs></styleSheet>`],
		["xl/styles.xml", `<styleSheet>${fill("<fonts>")}`],
		["xl/styles.xml", `<styleSheet>${fill("<numFmts ")}`],
		["xl/workbook.xml", `<workbook>${fill('<sheet name="a" sheetId="1"/>')}</workbook>`],
		["xl/workbook.xml", `<workbook><definedNames>${fill('<definedName name="a">x</definedName>')}</definedNames></workbook>`],
		["xl/_rels/workbook.xml.rels", `<Relationships>${fill('<Relationship Id="a" Target="b"/>')}</Relationships>`],
		["[Content_Types].xml", `<Types>${fill('<Override PartName="/a" ContentType="b"/>')}</Types>`],
		["xl/theme/theme1.xml", `<a:theme>${fill("<a:clrScheme ")}`],
	])("%s %#", (path, xml) => { timed("excel_to_json", { file: withParts({ [path]: xml }) }); });
});

test("the largest workbook written", () => {
	timed("json_to_excel", { rows: table(...wide, (r, c) => `text ${r} ${c} & more, for the length`.slice(0, 40)) });
	timed("json_to_excel", { rows: table(...square, () => "2026-03-01T10:00:00") });
	timed("json_to_excel", { rows: table(MAX_ROWS, 1, (r) => `${r} ${"&<>\"".repeat(150)}`), format: "csv" });
});
test("the largest lists compared", () => {
	const old = table(...wide, () => "same");
	expect(timed("compare_tables", { before: old, after: old, keys: ["c0"] }).isError).toBeUndefined();
	timed("compare_tables", { before: old, after: old });
	timed("compare_tables", { before: table(...square, (r, c) => (c ? r % 7 : null)), after: table(...square, (r, c) => (c ? r % 5 : null)), maxRows: MAX_ROWS });
	timed("compare_tables", { before: table(...wide, (r, c) => `${r}${c}`), after: table(...wide, (r, c) => (c ? `${c}${r}` : `${r}0`)), maxRows: MAX_ROWS });
});
test("the most fake values", () => {
	const fields = (type) => Array.from({ length: 20 }, (_, i) => ({ key: `f${i}`, type }));
	timed("fake_data", { fields: fields("email"), rowCount: MAX_FAKE_VALUES / 20 });
	timed("fake_data", { fields: fields("paragraph"), rowCount: MAX_FAKE_VALUES / 20 });
	timed("fake_data", { fields: Array.from({ length: 20 }, (_, i) => ({ key: `f${i}`, type: "oneOf", values: Array(100).fill("a".repeat(90)) })), rowCount: 1000 });
});
test("the longest scripts", () => {
	expect(timed("sql_script", { rows: table(...wide, () => "it's"), database: "sqlserver" }).isError).toBeUndefined();
	timed("sql_script", { rows: table(...square, () => 1), database: "mysql" });
	timed("sql_script", { rows: Array.from({ length: 200 }, (_, i) => ({ [`a${"-".repeat(i)}`]: [{}] })), database: "postgresql" });
	timed("sql_script", { rows: Array.from({ length: MAX_ROWS }, () => ({ a: [[1], [2]], b: { c: { d: [{ e: 1 }] } } })), database: "postgresql" });
});
