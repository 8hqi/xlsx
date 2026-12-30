import { createTransport } from "nodemailer";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { fetchPublic } from "@/lib/ssrf";
import { ENV, fakeServer, recipe } from "./__fixtures__/fakes";
import { accessData, cleanAccess, readAccess } from "./access";
import { runAutomation, runDue } from "./run";
import { claimOne } from "./store";

jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));
jest.mock("@/lib/prisma", () => ({ prisma: require("./__fixtures__/fakes").fakePrisma() }));
jest.mock("@/lib/ssrf", () => ({ fetchPublic: jest.fn() }));

const before = { ...process.env };
beforeAll(() => { Object.assign(process.env, ENV); });
afterAll(() => { process.env = before; });

const KEY = { type: "headers", headers: { Authorization: "Bearer secret-key-123" } };
const TOKENS = { type: "oauth", access: "old-access", refresh: "r1", server: { token: "https://auth.example.com/token", resource: "https://mcp.example.com" }, client: { id: "c", method: "none" } };
const { db } = prisma;
const sendMail = jest.fn();
let state;
let row;

const add = async (access = KEY, more = {}) => {
	row = await prisma.automation.create({ data: {
		id: "a1", userId: 1, name: "Commandes", recipe, format: "xlsx", language: "fr", hour: 8, days: [0, 1, 2, 3, 4, 5, 6], timeZone: "Europe/Paris",
		nextRunAt: new Date(Date.now() - 3 * 24 * 3600_000), ...accessData(access, { id: "a1", userId: 1 }), ...more,
	} });
};
const run = async (options) => runAutomation(await claimOne("a1", 1), options);

beforeEach(async () => {
	db.users = [{ id: 1, email: "amina@example.com", confirmedEmail: "amina@example.com" }];
	db.automations = [];
	state = { key: "Bearer secret-key-123", calls: [] };
	fetchPublic.mockReset().mockImplementation(fakeServer(state));
	sendMail.mockReset().mockResolvedValue({});
	createTransport.mockReturnValue({ sendMail });
	await add();
});

test("reads every page, sends the file and plans the next run once", async () => {
	expect(await run()).toBe("sent");
	expect(state.calls).toEqual([{ city: "Fès" }, { city: "Fès", cursor: "2" }, { city: "Fès", cursor: "4" }]);
	expect(sendMail).toHaveBeenCalledTimes(1);
	const [mail] = sendMail.mock.calls[0];
	expect(mail.to).toEqual({ name: "", address: "amina@example.com" });
	expect(mail.text).toContain("5 lignes");
	const [file] = mail.attachments;
	expect(file.filename).toMatch(/^Commandes \d{4}-\d\d-\d\d\.xlsx$/);
	const sheet = Object.values(XLSX.read(file.content).Sheets)[0];
	expect(XLSX.utils.sheet_to_json(sheet)).toHaveLength(5);
	expect(XLSX.utils.sheet_to_json(sheet)[1]).toEqual({ id: 2, city: "Fès", total: 1.5 });
	// three days were missed: one run, and the next one is ahead
	expect(row.nextRunAt.getTime()).toBeGreaterThan(Date.now());
	expect(row).toMatchObject({ leaseId: null, leaseUntil: null, failures: 0, lastRows: 5, lastError: null });
});

test("a CSV, and a run without rows", async () => {
	row.format = "csv";
	await run();
	expect(sendMail.mock.calls[0][0].attachments[0].content.toString()).toContain("id,city,total\r\n1,Fès,0\r\n");
	state.count = 0;
	expect(await run()).toBe("sent");
	expect(sendMail.mock.calls[1][0].attachments).toBeUndefined();
	expect(sendMail.mock.calls[1][0].text).toContain("aucune ligne");
});

test("a tool that no longer says it only reads is not run", async () => {
	for (const [tool, code] of [[{ annotations: { readOnlyHint: false } }, "notReadOnly"], [{ annotations: undefined }, "notReadOnly"], [{ name: "other" }, "noTool"], [{ inputSchema: { type: "object", properties: { cursor: { type: "string" } } } }, "argsGone"]]) {
		state.tool = tool;
		expect(await run({ byHand: true })).toBe("failed");
		expect(row.lastError).toBe(code);
	}
	expect(state.calls).toEqual([]);
	expect(sendMail).not.toHaveBeenCalled();
});

test("a failure is told once, and the fifth in a row stops the updates", async () => {
	state.fail = "No shop for secret-key-123";
	for (let i = 1; i <= 5; i++) {
		expect(await run()).toBe("failed");
		expect(row.failures).toBe(i);
		expect(sendMail).toHaveBeenCalledTimes(i < 5 ? 1 : 2);
	}
	expect(row).toMatchObject({ status: "failed", lastError: "toolError", lastDetail: "No shop for ***" });
	const [first, last] = sendMail.mock.calls.map(([mail]) => mail);
	expect(first.text).toContain("No shop for ***");
	expect(first.attachments).toBeUndefined();
	expect(last.subject).toContain("arrêtées");
	// stopped: nothing is sent any more
	expect(await run()).toBe("dropped");
	expect(sendMail).toHaveBeenCalledTimes(2);
});

test("a success in between starts the count again", async () => {
	state.fail = "x";
	await run();
	delete state.fail;
	await run();
	expect(row.failures).toBe(0);
	state.fail = "x";
	await run();
	expect(sendMail).toHaveBeenCalledTimes(3);
});

test("a mail server that is down doesn't stop the updates", async () => {
	const log = jest.spyOn(console, "error").mockImplementation(() => {});
	sendMail.mockRejectedValue(new Error("535 bad password for bot"));
	for (let i = 0; i < 6; i++) await run();
	expect(row).toMatchObject({ status: "active", failures: 0, lastError: "mailFailed", lastDetail: null });
	log.mockRestore();
});

test("nothing is sent to an address that was changed, or for an update paused or deleted meanwhile", async () => {
	db.users[0].email = "new@example.com";
	expect(await run()).toBe("dropped");
	db.users[0].email = "amina@example.com";
	const server = fakeServer(state);
	const during = (act) => fetchPublic.mockImplementation(async (...given) => { act(); return server(...given); });
	during(() => { row.status = "paused"; });
	expect(await run()).toBe("dropped");
	expect(row.leaseId).toBeNull();
	row.status = "active";
	during(() => { db.automations = []; });
	expect(await run()).toBe("dropped");
	expect(sendMail).not.toHaveBeenCalled();
});

test("a run whose time is over sends nothing: another process may have taken it", async () => {
	const held = await claimOne("a1", 1);
	expect(await claimOne("a1", 1)).toBeNull();
	row.leaseUntil = new Date(Date.now() - 1);
	const other = await claimOne("a1", 1);
	expect(other).not.toBeNull();
	expect(await runAutomation(held)).toBe("dropped");
	expect(row.leaseId).toBe(other.leaseId);
	expect(await runAutomation(other)).toBe("sent");
	expect(sendMail).toHaveBeenCalledTimes(1);
	expect(await claimOne("a1", 2)).toBeNull();
});

test("a run that never ended several times is given up without trying again", async () => {
	row.attempts = 4;
	expect(await run()).toBe("failed");
	expect(row).toMatchObject({ lastError: "crashed", attempts: 0 });
	expect(fetchPublic).not.toHaveBeenCalled();
});

test("a sign in is renewed, and the new one is kept before anything else is asked", async () => {
	db.automations = [];
	await add(TOKENS);
	state.refresh = "r1";
	state.key = "Bearer something-else";
	expect(await run()).toBe("sent");
	expect(state.calls[0]).toBe("refresh r1");
	expect(readAccess(row)).toMatchObject({ access: "r1+-access", refresh: "r1+" });
	expect(row.secret).not.toContain("r1+");
	// refused for good
	state.key = "Bearer x";
	state.refresh = "gone";
	expect(await run()).toBe("failed");
	expect(row.lastError).toBe("signInAgain");
});

test("an access changed by the user during the run is not overwritten", async () => {
	db.automations = [];
	await add(TOKENS);
	state.refresh = "r1";
	state.key = "Bearer something-else";
	const server = fakeServer(state);
	fetchPublic.mockImplementation(async (url, options) => {
		if (String(url).endsWith("/token")) Object.assign(row, accessData(KEY, row));
		return server(url, options);
	});
	await run();
	expect(readAccess(row)).toEqual(KEY);
});

test("an access copied to another update opens nothing", async () => {
	const { secret } = row;
	db.automations = [];
	await prisma.automation.create({ data: { ...row, id: "a2", userId: 2, secret } });
	db.users.push({ id: 2, email: "b@example.com", confirmedEmail: "b@example.com" });
	expect(await runAutomation(await claimOne("a2", 2), { byHand: true })).toBe("failed");
	expect(db.automations[0].lastError).toBe("sealed");
	expect(fetchPublic).not.toHaveBeenCalled();
});

test("nothing runs while a setting is missing", async () => {
	const claims = jest.spyOn(prisma, "$queryRaw");
	delete process.env.AUTOMATION_KEY;
	expect(await runDue()).toBe(0);
	expect(claims).not.toHaveBeenCalled();
	process.env.AUTOMATION_KEY = ENV.AUTOMATION_KEY;
	claims.mockResolvedValueOnce([{ id: "a1" }]).mockResolvedValue([]);
	expect(await runDue()).toBe(1);
	claims.mockRestore();
});

test("only a usable access is accepted", () => {
	const url = recipe.url;
	expect(cleanAccess({ type: "none", more: 1 }, url)).toEqual({ type: "none" });
	expect(cleanAccess({ type: "headers", headers: { "X-Api-Key": "k" } }, url)).toEqual({ type: "headers", headers: { "X-Api-Key": "k" } });
	expect(cleanAccess(TOKENS, url)).toEqual(TOKENS);
	for (const wrong of [
		null, {}, { type: "headers" }, { type: "headers", headers: {} }, { type: "headers", headers: { Host: "x" } }, { type: "headers", headers: { "Mcp-Session-Id": "x" } },
		{ type: "headers", headers: { "X-A": "a\r\nX-B: b" } }, { type: "headers", headers: { "X A": "a" } }, { type: "headers", headers: { "X-A": "a".repeat(9000) } },
		{ ...TOKENS, refresh: null }, { ...TOKENS, server: { ...TOKENS.server, token: "http://auth.example.com/token" } },
		{ ...TOKENS, server: { ...TOKENS.server, resource: "https://other.example.com" } },
	]) expect(cleanAccess(wrong, url)).toBeNull();
});

test("a format changed during the run: the file keeps the name of what it holds", async () => {
	const answer = fetchPublic.getMockImplementation();
	fetchPublic.mockImplementation(async (...given) => {
		db.automations[0] = Object.assign(row, { format: "csv" });
		return answer(...given);
	});
	expect(await run()).toBe("sent");
	const [file] = sendMail.mock.calls[0][0].attachments;
	expect(file.filename).toMatch(/\.xlsx$/);
	expect(file.content.subarray(0, 2).toString()).toBe("PK");
});
