import { readWorkbook, sheetView } from "./converter";
import { presetFields } from "./fakeData";
import { buildFile } from "./fakeFile";

const settings = { rows: 20, seed: 3, region: "ar", listMin: 1, listMax: 3 };

test("the three files hold the same data", () => {
	const fields = presetFields("customers");
	const items = JSON.parse(buildFile(fields, settings, "json"));
	expect(items).toHaveLength(20);
	const excel = sheetView(readWorkbook(buildFile(fields, settings, "xlsx"))[0]);
	const csv = sheetView(readWorkbook(new Uint8Array(Buffer.from(buildFile(fields, settings, "csv"))).buffer)[0]);
	expect(excel.columns.map((c) => c.name)).toEqual(fields.map((f) => f.key));
	expect(excel.rows.map((r) => [r[1], r[6], r[7]])).toEqual(items.map((i) => [i.firstName, i.address.city, i.address.zip]));
	// a CSV file does not say that 20250 is a text
	const asText = (rows) => rows.map((row) => row.map(String));
	expect(asText(csv.rows)).toEqual(asText(excel.rows));
});
