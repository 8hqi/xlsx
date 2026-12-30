/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import ApiToExcel from "./ApiToExcel";
import { performRequest } from "../../utils/sendRequest";
import { downloadTables } from "../../utils/excelExport";

const mockIncoming = jest.fn();
const mockPush = jest.fn();
let mockSignedIn = false;
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key, o) => (o ? `${key} ${JSON.stringify(o)}` : key) }) }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/app/app-state", () => ({ useAppState: () => ({ setIncomingWorkbook: mockIncoming }) }));
jest.mock("../SignedIn", () => ({ useSignedIn: () => mockSignedIn, SignInLink: () => <a href="/login">sign in</a> }));
jest.mock("../../utils/sendRequest", () => ({ performRequest: jest.fn() }));
jest.mock("../../utils/excelExport", () => ({ downloadTables: jest.fn() }));

const URL_ = "https://api.test/list?page=1";
let root, box;
const ok = (json) => ({ status: 200, headers: [], body: { json } });
const button = (text) => [...box.querySelectorAll("button")].find((b) => b.textContent.includes(text));
const click = (el) => act(async () => { el.click(); });
const type = (el, value) => act(async () => {
	Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value);
	el.dispatchEvent(new Event("input", { bubbles: true }));
});
const until = async (test) => {
	for (let i = 0; i < 100 && !test(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
	expect(test()).toBeTruthy();
};

beforeEach(async () => {
	globalThis.IS_REACT_ACT_ENVIRONMENT = true;
	sessionStorage.clear();
	jest.clearAllMocks();
	mockSignedIn = false;
	box = document.body.appendChild(document.createElement("div"));
	root = createRoot(box);
	await act(async () => root.render(<ApiToExcel />));
});
afterEach(async () => {
	await act(async () => root.unmount());
	box.remove();
});

const readFirst = async () => {
	await type(box.querySelector("[type=text], .at-line__url"), URL_);
	await click(button("apiToExcel.readFirst"));
};

test("first page, everything, download, open in the converter; the token is sent but never stored", async () => {
	performRequest.mockImplementation(async ({ url }) => {
		const page = Number(new URL(url).searchParams.get("page"));
		return ok(page <= 2 ? [{ id: page, a: { b: "x" } }] : []);
	});
	await click(box.querySelectorAll("[type=radio][name$=auth]")[1]);
	await type(box.querySelector("[type=password]"), "s3cret");
	await readFirst();
	expect(box.querySelector('[data-field="param"]').value).toBe("page");
	await click(button("apiToExcel.fetchAll"));
	await until(() => button("apiToExcel.result.excel"));
	expect(performRequest.mock.calls.every(([r]) => r.headers.Authorization === "Bearer s3cret" && r.method === "GET" && r.via === "browser")).toBe(true);
	expect(JSON.stringify({ ...sessionStorage })).not.toContain("s3cret");
	expect(box.querySelectorAll("tbody tr")).toHaveLength(2);
	expect(box.querySelector(".ax-warn")).toBeNull();

	await click(button("apiToExcel.result.excel"));
	expect(downloadTables).toHaveBeenCalledWith([{ name: "data", columns: [{ name: "id", letter: "A" }, { name: "a.b", letter: "B" }], rows: [[1, "x"], [2, "x"]] }], "api.test-list.xlsx");
	await click(button("apiToExcel.result.json"));
	expect(mockIncoming.mock.calls[0][0].sheets[0].matrix).toEqual([["id", "a.b"], [1, "x"], [2, "x"]]);
	expect(mockPush).toHaveBeenCalledWith("/excel-to-json");
});

test("the limit of pages warns, then reading goes on from there", async () => {
	performRequest.mockImplementation(async ({ url }) => {
		const page = Number(new URL(url).searchParams.get("page"));
		return ok(page <= 2 ? [{ id: page }] : []);
	});
	await readFirst();
	await type(box.querySelector('[data-field="maxPages"]'), "0");
	await click(button("apiToExcel.fetchAll"));
	expect(box.textContent).toContain("apiToExcel.errors.maxPages");
	expect(performRequest).toHaveBeenCalledTimes(1);
	await type(box.querySelector('[data-field="maxPages"]'), "1");
	await click(button("apiToExcel.fetchAll"));
	await until(() => box.textContent.includes("apiToExcel.warnings.maxPages"));
	expect(box.querySelectorAll("tbody tr")).toHaveLength(1);
	await click(button("apiToExcel.resume"));
	await until(() => box.querySelectorAll("tbody tr").length === 2);
});

test("a page that fails keeps the others and can be read again", async () => {
	let down = true;
	performRequest.mockImplementation(async ({ url }) => {
		const page = Number(new URL(url).searchParams.get("page"));
		if (page === 2 && down) return { status: 403, headers: [], body: { text: "" } };
		return ok(page <= 2 ? [{ id: page }] : []);
	});
	await readFirst();
	await click(button("apiToExcel.fetchAll"));
	await until(() => box.textContent.includes("apiToExcel.failure.denied.title"));
	expect(box.querySelectorAll("tbody tr")).toHaveLength(1);
	down = false;
	await click(button("apiToExcel.resume"));
	await until(() => box.querySelectorAll("tbody tr").length === 2);
});

test("Stop, no answer, and a reply without a list", async () => {
	performRequest.mockImplementation(({ signal }) => new Promise((_, reject) => {
		signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { code: "aborted" })));
	}));
	await readFirst();
	await click(button("apiToExcel.stop"));
	expect(button("apiToExcel.stop")).toBeUndefined();
	performRequest.mockRejectedValue(Object.assign(new Error("network"), { code: "network" }));
	await click(button("apiToExcel.readFirst"));
	expect(box.querySelector("[role=alert]").textContent).toContain("apiTester.failure.network.title");
	performRequest.mockResolvedValue(ok({ name: "one" }));
	await click(button("apiToExcel.readFirst"));
	expect(box.querySelector("[role=alert]").textContent).toContain("apiToExcel.failure.noList.title");
});
