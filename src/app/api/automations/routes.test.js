import { createTransport } from "nodemailer";
import { getCurrentUser } from "@/lib/auth";
import { ENV, fakeServer, recipe } from "@/lib/automations/__fixtures__/fakes";
import { confirmToken, stopToken } from "@/lib/automations/tokens";
import { prisma } from "@/lib/prisma";
import { fetchPublic } from "@/lib/ssrf";
import { GET as list, POST as create } from "./route";
import { DELETE as remove, PATCH as change } from "./[id]/route";
import { POST as runNow } from "./[id]/run/route";
import { POST as cron } from "./run/route";
import { POST as sendLink } from "./confirmation/route";
import { GET as confirmPage, POST as confirm } from "./confirm/route";
import { GET as stopPage, POST as stop } from "./stop/route";

jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));
jest.mock("@/lib/prisma", () => ({ prisma: require("@/lib/automations/__fixtures__/fakes").fakePrisma() }));
jest.mock("@/lib/ssrf", () => ({ fetchPublic: jest.fn() }));
jest.mock("@/lib/session", () => ({ SESSION_COOKIE: "token", verifyToken: jest.fn() }));
jest.mock("@/lib/auth", () => ({ ...jest.requireActual("@/lib/auth"), getCurrentUser: jest.fn() }));
const mockLater = [];
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), after: (work) => mockLater.push(work) }));

const before = { ...process.env };
beforeAll(() => { Object.assign(process.env, ENV); });
afterAll(() => { process.env = before; });

const { db } = prisma;
const sendMail = jest.fn();
const SECRET = "secret-key-123";
const input = {
	recipeId: 7, format: "xlsx", hour: 8, days: [1, 4], timeZone: "Africa/Casablanca", language: "ar",
	access: { type: "headers", headers: { Authorization: `Bearer ${SECRET}` } },
};
let state;
let userId = 100; // the limits are counted per user: each test has its own

const request = (body, { url = "http://localhost/api", headers } = {}) =>
	new Request(url, { method: "POST", body: body && JSON.stringify(body), headers: { "x-forwarded-for": `10.0.0.${userId}`, ...headers } });
const read = async (response) => {
	const text = await response.text();
	// whatever the answer, the key is not in it
	expect(text).not.toContain(SECRET);
	return { status: response.status, body: JSON.parse(text) };
};
const as = (user) => getCurrentUser.mockImplementation(async () => (user ? { ...db.users.find((u) => u.id === user) } : null));
const params = (id) => ({ params: Promise.resolve({ id }) });
const make = async (more) => read(await create(request({ ...input, ...more })));
const linkTo = (path, token) => new Request(`https://x.test/api/automations/${path}?token=${token}`, { headers: { "x-forwarded-for": `10.1.0.${userId}` } });

beforeEach(() => {
	userId++;
	db.users = [
		{ id: userId, email: `u${userId}@example.com`, confirmedEmail: `u${userId}@example.com`, role: "user" },
		{ id: 2, email: "other@example.com", confirmedEmail: null, role: "admin" },
	];
	db.automations = [];
	db.mappings = [{ id: 7, userId, kind: "recipe", name: "Orders", data: recipe }, { id: 8, userId: 2, kind: "recipe", name: "Theirs", data: recipe }];
	state = { key: `Bearer ${SECRET}`, calls: [] };
	fetchPublic.mockReset().mockImplementation(fakeServer(state));
	sendMail.mockReset().mockResolvedValue({});
	createTransport.mockReturnValue({ sendMail });
	mockLater.length = 0;
	as(userId);
});

test("an update is made from a recipe of the user, its key encrypted and never given back", async () => {
	const { status, body } = await make();
	expect(status).toBe(201);
	expect(body.automation).toMatchObject({ name: "Orders", host: "mcp.example.com", access: "headers", status: "active", running: false, lastRunAt: null });
	const [row] = db.automations;
	expect(row).toMatchObject({ userId, language: "ar", recipe, days: [1, 4] });
	expect(row.secret).not.toContain(SECRET);
	expect(JSON.stringify(row)).not.toContain(SECRET);
	expect(state.calls).toEqual([]); // the tool was looked at, not run

	const { body: all } = await read(await list());
	expect(all).toMatchObject({ available: true, confirmed: true, recipes: [{ id: 7, name: "Orders" }] });
	expect(all.automations[0]).not.toHaveProperty("secret");
	expect(all).not.toHaveProperty("missing");
	expect(all.recipes).toHaveLength(1);
});

test("what is wrong is refused before the server is called", async () => {
	for (const [more, code] of [
		[{ recipeId: 8 }, "noRecipe"], [{ recipeId: 99 }, "noRecipe"], [{ hour: 25 }, "invalidData"], [{ days: [] }, "invalidData"], [{ format: "exe" }, "invalidData"],
		[{ timeZone: "x" }, "invalidData"], [{ access: undefined }, "invalidAccess"], [{ access: { type: "headers", headers: { Host: "a" } } }, "invalidAccess"],
	]) expect(await make(more)).toEqual({ status: 400, body: { code } });
	expect(fetchPublic).not.toHaveBeenCalled();
	expect(db.automations).toEqual([]);
});

test("the access is tried first, and a tool that may write is refused", async () => {
	const wrong = await make({ access: { type: "none" } });
	expect(wrong).toEqual({ status: 422, body: { code: "refused", error: { code: "auth", detail: null }, challenge: { scope: "read" } } });
	state.tool = { annotations: {} };
	expect((await make()).body.error.code).toBe("notReadOnly");
	expect(db.automations).toEqual([]);
});

test("five updates at most", async () => {
	for (let i = 0; i < 5; i++) expect((await make()).status).toBe(201);
	expect(await make()).toEqual({ status: 400, body: { code: "tooMany" } });
});

test("someone else's update can't be read, changed, run or deleted", async () => {
	await make();
	const [{ id }] = db.automations;
	as(2);
	expect((await read(await list())).body.automations).toEqual([]);
	expect((await read(await change(request({ status: "paused" }), params(id)))).status).toBe(404);
	expect((await read(await runNow(request(), params(id)))).status).toBe(404);
	expect((await read(await remove(request(), params(id)))).status).toBe(404);
	as(null);
	for (const response of [await list(), await create(request(input)), await change(request({}), params(id)), await remove(request(), params(id)), await runNow(request(), params(id)), await sendLink(request())]) {
		expect(response.status).toBe(401);
	}
	expect(db.automations[0].status).toBe("active");
});

test("pausing, resuming, another schedule, another access, deleting", async () => {
	await make();
	const [row] = db.automations;
	const patch = async (body) => read(await change(request(body), params(row.id)));
	expect((await patch({ status: "paused" })).body.automation).toMatchObject({ status: "paused", nextRunAt: null });
	Object.assign(row, { nextRunAt: new Date(0), failures: 4 });
	await patch({ status: "active" });
	expect(row.failures).toBe(0);
	expect(row.nextRunAt.getTime()).toBeGreaterThan(Date.now());
	await patch({ hour: 9, days: [2], timeZone: "UTC", format: "csv" });
	expect(row).toMatchObject({ hour: 9, days: [2], format: "csv" });
	expect([row.nextRunAt.getUTCDay(), row.nextRunAt.getUTCHours()]).toEqual([2, 9]);
	const { secret } = row;
	expect((await patch({ access: { type: "headers", headers: { Authorization: "Bearer bad-key" } } })).status).toBe(422);
	expect(row.secret).toBe(secret);
	expect((await patch({ status: "gone" })).status).toBe(400);
	expect((await patch({ hour: 9 })).status).toBe(400);
	expect((await read(await remove(request(), params(row.id)))).status).toBe(200);
	expect(db.automations).toEqual([]);
});

test("run now: once at a time, only for a confirmed address, and not too often", async () => {
	await make();
	const [row] = db.automations;
	const now = async () => read(await runNow(request(), params(row.id)));
	expect((await now()).status).toBe(202);
	expect(await now()).toEqual({ status: 409, body: { code: "running" } });
	await mockLater[0]();
	expect(sendMail).toHaveBeenCalledTimes(1);
	expect(row).toMatchObject({ lastRows: 5, leaseId: null });
	for (let i = 0; i < 4; i++) await now();
	expect((await now()).status).toBe(429);
	db.users[0].confirmedEmail = null;
	expect(await now()).toEqual({ status: 409, body: { code: "notConfirmed" } });
});

test("without its settings the feature says so, and stores nothing", async () => {
	for (const name of ["AUTOMATION_KEY", "SMTP_HOST", "APP_URL"]) {
		delete process.env[name];
		expect(await make()).toEqual({ status: 503, body: { code: "notAvailable" } });
		expect((await read(await list())).body).toMatchObject({ available: false });
		as(2);
		expect((await read(await list())).body.missing).toEqual([name]);
		as(userId);
		process.env[name] = ENV[name];
	}
	expect(db.automations).toEqual([]);
});

test("the address is confirmed by the button of the page, not by opening the link", async () => {
	db.users[0].confirmedEmail = null;
	expect((await read(await sendLink(request({ language: "fr" })))).body).toEqual({ sent: true });
	const [mail] = sendMail.mock.calls[0];
	expect(mail.to.address).toBe(db.users[0].email);
	const url = /https:\/\/x\.test\/api\/automations\/confirm\?token=\S+/.exec(mail.text)[0];
	const page = await confirmPage(new Request(url));
	expect(await page.text()).toContain('<form method="post">');
	expect(page.headers.get("cache-control")).toBe("no-store");
	expect(page.headers.get("referrer-policy")).toBe("no-referrer");
	expect(db.users[0].confirmedEmail).toBeNull();
	expect((await confirm(new Request(url, { method: "POST" }))).status).toBe(200);
	expect(db.users[0].confirmedEmail).toBe(db.users[0].email);
	expect((await read(await sendLink(request()))).body).toEqual({ confirmed: true });
});

test("a link for another address, too old, made up or of the other kind does nothing", async () => {
	const user = { ...db.users[0] };
	db.users[0].confirmedEmail = null;
	const good = confirmToken({ user, language: "en" });
	const later = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 25 * 3600_000);
	expect((await confirm(linkTo("confirm", good))).status).toBe(400);
	later.mockRestore();
	const [body, sign] = good.split(".");
	const forged = Buffer.from(JSON.stringify({ use: "confirm", user: 2, email: "other@example.com" })).toString("base64url");
	for (const token of ["", "x", body, `${body}.`, `${forged}.${sign}`, `${good}.x`, stopToken({ id: "1", language: "en" })]) {
		expect((await confirm(linkTo("confirm", token))).status).toBe(400);
	}
	db.users[0].email = "changed@example.com";
	expect((await confirm(linkTo("confirm", good))).status).toBe(400);
	expect(db.users.map((u) => u.confirmedEmail)).toEqual([null, null]);
});

test("at most five links a day", async () => {
	db.users[0].confirmedEmail = null;
	for (let i = 0; i < 5; i++) expect((await sendLink(request())).status).toBe(200);
	expect((await sendLink(request())).status).toBe(429);
	expect(sendMail).toHaveBeenCalledTimes(5);
});

test("the link of the e-mails stops the update without signing in", async () => {
	await make({ name: '<img src=x onerror="alert(1)">' });
	const [row] = db.automations;
	as(null);
	const token = stopToken(row);
	const page = await stopPage(linkTo("stop", token));
	const html = await page.text();
	expect(html).toContain('dir="rtl"');
	expect(html).not.toContain("<img");
	expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
	expect(row.status).toBe("active");
	// as a mail program does it: "List-Unsubscribe=One-Click"
	expect((await stop(linkTo("stop", token))).status).toBe(200);
	expect(row.status).toBe("paused");
	expect(await (await stopPage(linkTo("stop", token))).text()).not.toContain("<form");
	expect((await stop(linkTo("stop", confirmToken({ user: db.users[0], language: "en" })))).status).toBe(400);
});

test("the address for schedulers wants its secret", async () => {
	const call = async (authorization) => (await cron(request(undefined, { headers: authorization && { authorization } }))).status;
	expect(await call()).toBe(401);
	expect(await call("Bearer nope")).toBe(401);
	expect(await call(ENV.CRON_SECRET)).toBe(401);
	expect(await call(`Bearer ${ENV.CRON_SECRET}`)).toBe(200);
	for (const secret of ["", "short"]) {
		process.env.CRON_SECRET = secret;
		expect(await call(`Bearer ${secret}`)).toBe(503);
	}
	process.env.CRON_SECRET = ENV.CRON_SECRET;
});
