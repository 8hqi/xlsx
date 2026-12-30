import { toCsv } from "./formats";
import { readWorkbook } from "../src/utils/converter";

test("the CSV given to the site reads back as the table", () => {
	const rows = [["Code", "Note"], ["007", 'a "b", c'], ["=1+1", "two\nlines"]];
	const [sheet] = readWorkbook(new Uint8Array(Buffer.from(toCsv(rows))).buffer);
	expect(sheet.matrix).toEqual(rows);
});
