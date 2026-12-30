import { TEMPLATES, checksFor } from "./templates";
import { matchColumns, readTarget, shapeFromMatches } from "./matchColumns";
import { isValidChecks, runChecks } from "./checks";
import { buildJson } from "./converter";
import { makeColumns } from "./table";

const byId = (id) => TEMPLATES.find((t) => t.id === id);
const run = (id, names) => {
	const template = byId(id);
	const { targets } = readTarget(template.target);
	const columns = makeColumns(names);
	const matches = matchColumns(targets, { columns, rows: [] });
	const chosen = Object.fromEntries(targets.map((t, i) => [t.path.join("."), matches[i].column === null ? null : names[matches[i].column]]));
	return { chosen, checks: checksFor(template, targets, matches, columns), matches };
};

describe("templates", () => {
	test.each(TEMPLATES.map((t) => [t.id, t]))("%s can be read entirely, and its checks name its keys", (_, template) => {
		const r = readTarget(template.target);
		expect(r).toMatchObject({ unsupported: [], root: "array" });
		const paths = new Set(r.targets.map((t) => JSON.stringify(t.path)));
		template.checks.forEach((c) => expect(paths).toContain(JSON.stringify(c.path)));
	});

	test.each(TEMPLATES.map((t) => [t.id, t]))("%s matches columns that have its own names", (id, template) => {
		const names = readTarget(template.target).targets.map((t) => t.path.join(" "));
		expect(Object.values(run(id, names).chosen)).toEqual(names);
	});

	test("a French invoice file", () => {
		const { chosen } = run("invoices", ["N° facture", "Date facture", "Échéance", "Devise", "Client", "Email client", "Désignation", "Qté", "PU", "TVA"]);
		expect(chosen).toEqual({
			invoiceNumber: "N° facture", invoiceDate: "Date facture", dueDate: "Échéance", currency: "Devise",
			"customer.name": "Client", "customer.email": "Email client",
			"lines.description": "Désignation", "lines.quantity": "Qté", "lines.unitPrice": "PU", "lines.taxRate": "TVA",
		});
	});

	test("checks take the name of the column, and leave out the keys without one", () => {
		const { checks } = run("contacts", ["Courriel", "Nom"]);
		expect(checks).toMatchObject(["required", "email", "unique"].map((type) => ({ type, column: "Courriel", on: true })));
		expect(new Set(checks.map((c) => c.id)).size).toBe(3);
		expect(run("shopifyProducts", ["Status"]).checks[0]).toMatchObject({ type: "oneOf", column: "Status", values: ["active", "draft", "archived"] });
	});

	// the example itself, as rows, must give back the example and pass every check
	test.each(TEMPLATES.map((t) => [t.id, t]))("%s: its example is rebuilt and passes its checks", (_, template) => {
		const { targets } = readTarget(template.target);
		const value = ({ path }) => path.reduce((v, key) => (Array.isArray(v[key]) ? v[key][0] : v[key]), template.target[0]);
		const table = { columns: makeColumns(targets.map((t) => t.path.join(" "))), rows: [targets.map(value)] };
		const matches = matchColumns(targets, table);
		const checks = checksFor(template, targets, matches, table.columns);
		expect(buildJson(table.rows, shapeFromMatches(targets, matches, table.columns))).toEqual(template.target);
		expect(checks).toHaveLength(template.checks.length);
		expect(isValidChecks(checks)).toBe(true);
		const { badRows, missing } = runChecks(table, checks);
		expect([badRows.size, missing]).toEqual([0, []]);
	});
});
