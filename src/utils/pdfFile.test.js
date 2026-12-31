import fs from "fs";
import { PDF_MAX_ROWS, newPdfFile } from "./pdfFile";

const read = (style) => fs.readFileSync(require.resolve(`dejavu-fonts-ttf/ttf/DejaVuSans${style}.ttf`)).toString("base64");
const fonts = { normal: read(""), bold: read("-Bold") };
const columns = [{ name: "id", type: "integer" }, { name: "الاسم", type: "string" }, { name: "note", type: "json" }];
const make = (rows, extra) => newPdfFile({ name: "Clients", columns, rows, ...extra }, fonts);
const pagesOf = (bytes) => Buffer.from(bytes).toString("latin1").match(/\/Type \/Page\b(?!s)/g).length;

test("the rows go into a PDF, on as many pages as needed", async () => {
	const few = await make([[1, "سلمى", { a: 1 }], [2, "Élodie", null]]);
	expect(Buffer.from(few.bytes).subarray(0, 5).toString()).toBe("%PDF-");
	expect(few).toMatchObject({ cut: 0, unknown: 0 });
	expect(pagesOf(few.bytes)).toBe(1);
	if (process.env.PDF_OUT) fs.writeFileSync(process.env.PDF_OUT, few.bytes);
	expect(pagesOf((await make(Array.from({ length: 120 }, (_, i) => [i, "x", null]))).bytes)).toBeGreaterThan(1);
});

test("what can't be shown is counted, not lost in silence", async () => {
	expect(await make([[1, "日本", null], [2, "x".repeat(2000), null], [3, "ok 😀", null]])).toMatchObject({ cut: 1, unknown: 2 });
});

test("too many rows are refused", async () => {
	await expect(make(Array.from({ length: PDF_MAX_ROWS + 1 }, () => [1, "", null]))).rejects.toMatchObject({ code: "pdfRows" });
});
