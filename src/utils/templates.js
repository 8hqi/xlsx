// Ready-made formats for "Match a format": an example of the JSON to produce, and the checks worth running.
// A check names its key by path; checksFor() turns it into the column chosen for that key.
// Names shown to the user are in the translations: templates.<id>.name and templates.<id>.text.
import { newCheck } from "./checks";

export const TEMPLATES = [
	{
		id: "contacts",
		target: [{
			firstName: "Amina",
			lastName: "Benali",
			email: "amina@example.com",
			phone: "+212600000000",
			company: "Atlas",
			address: { street: "12 Rue Allal", city: "Casablanca", zip: "20250", country: "MA" },
		}],
		checks: [
			{ type: "required", path: ["email"] },
			{ type: "email", path: ["email"] },
			{ type: "unique", path: ["email"], loose: true },
			{ type: "phone", path: ["phone"] },
		],
	},
	{
		// Shopify product CSV, column names, accepted values and lengths read on 2026-12-30 in
		// https://help.shopify.com/en/manual/products/import-export/using-csv
		// Title is not checked as required: Shopify leaves it empty on the extra rows of a product (variants, images).
		id: "shopifyProducts",
		target: [{
			Title: "Cotton T-shirt",
			"URL handle": "cotton-t-shirt",
			Description: "Soft organic cotton",
			Vendor: "Atlas",
			"Product category": "Apparel & Accessories > Clothing",
			Type: "T-shirt",
			Tags: "cotton, summer",
			"Published on online store": true,
			Status: "active",
			SKU: "TS-001-M",
			Barcodes: "012345678905",
			"Option1 name": "Size",
			"Option1 value": "M",
			Price: 19.9,
			"Compare-at price": 24.9,
			"Cost per item": 8.5,
			"Inventory quantity": 40,
			"Weight value (grams)": 180,
			"Product image URL": "https://example.com/t-shirt.jpg",
			"SEO title": "Cotton T-shirt",
			"SEO description": "Soft organic cotton T-shirt",
		}],
		checks: [
			{ type: "required", path: ["URL handle"] },
			{ type: "oneOf", path: ["Status"], values: ["active", "draft", "archived"] },
			{ type: "number", path: ["Price"], min: 0 },
			{ type: "number", path: ["Compare-at price"], min: 0 },
			{ type: "number", path: ["Cost per item"], min: 0 },
			{ type: "number", path: ["Inventory quantity"] },
			{ type: "number", path: ["Weight value (grams)"], min: 0 },
			{ type: "length", path: ["SEO title"], max: 70 },
			{ type: "length", path: ["SEO description"], max: 320 },
		],
	},
	{
		// one row per line: the invoice number repeats, so it is not checked as unique
		id: "invoices",
		target: [{
			invoiceNumber: "INV-2024-001",
			invoiceDate: "2024-03-01",
			dueDate: "2024-03-31",
			currency: "EUR",
			customer: { name: "Atlas", email: "billing@example.com" },
			lines: [{ description: "Consulting", quantity: 2, unitPrice: 450.5, taxRate: 20 }],
		}],
		checks: [
			{ type: "required", path: ["invoiceNumber"] },
			{ type: "required", path: ["invoiceDate"] },
			{ type: "date", path: ["invoiceDate"] },
			{ type: "date", path: ["dueDate"] },
			{ type: "email", path: ["customer", "email"] },
			{ type: "required", path: ["lines", "description"] },
			{ type: "number", path: ["lines", "quantity"] },
			{ type: "number", path: ["lines", "unitPrice"] },
			{ type: "number", path: ["lines", "taxRate"], min: 0, max: 100 },
		],
	},
	{
		id: "orders",
		target: [{
			orderNumber: "1001",
			orderDate: "2024-03-01",
			status: "paid",
			customer: { name: "Amina Benali", email: "amina@example.com" },
			items: [{ sku: "TS-001-M", name: "Cotton T-shirt", quantity: 2, unitPrice: 19.9 }],
		}],
		checks: [
			{ type: "required", path: ["orderNumber"] },
			{ type: "date", path: ["orderDate"] },
			{ type: "email", path: ["customer", "email"] },
			{ type: "required", path: ["items", "sku"] },
			{ type: "required", path: ["items", "quantity"] },
			{ type: "number", path: ["items", "quantity"], min: 0 },
			{ type: "number", path: ["items", "unitPrice"], min: 0 },
		],
	},
	{
		id: "employees",
		target: [{
			employeeId: "E-014",
			firstName: "Youssef",
			lastName: "Amrani",
			email: "youssef@example.com",
			phone: "+212600000000",
			jobTitle: "Accountant",
			department: "Finance",
			hireDate: "2022-09-01",
			salary: 32000,
		}],
		checks: [
			{ type: "required", path: ["employeeId"] },
			{ type: "unique", path: ["employeeId"] },
			{ type: "required", path: ["lastName"] },
			{ type: "email", path: ["email"] },
			{ type: "phone", path: ["phone"] },
			{ type: "date", path: ["hireDate"] },
			{ type: "number", path: ["salary"], min: 0 },
		],
	},
];

/**
 * Checks of a template -> checks on columns (see checks.js).
 * A check whose key has no column is left out: there is nothing to check.
 */
export function checksFor(template, targets, matches, columns) {
	const byPath = new Map(targets.map((target, i) => [JSON.stringify(target.path), matches[i]?.column ?? null]));
	return template.checks.flatMap(({ path, type, ...limits }) => {
		const column = columns[byPath.get(JSON.stringify(path)) ?? -1];
		return column ? [{ ...newCheck(type, column.name), ...limits }] : [];
	});
}
