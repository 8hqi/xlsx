const LUNA = { input: 0.1, output: 0.5, cache_read: 0.01, cache_write: 0.125, tiers: [{ input: 0.2, output: 0.75, cache_read: 0.02, cache_write: 0.25, tier: { type: "context", size: 272000 } }] };
const catalog = (luna) => ({ openai: { models: { "gpt-6-luna": { id: "gpt-6-luna", cost: luna }, free: { id: "free" } } }, anthropic: { models: { c: { id: "c", cost: { input: 4, output: 20 } } } }, google: { models: { g: { id: "g", cost: { input: 1, output: 2 } } } } });
const USED = { model: "gpt-6-luna", input: 1000, cacheRead: 2000, cacheWrite: 400, output: 100 };
const HOUR = 60 * 60_000;
const realFetch = global.fetch;
let saved, prisma, prices, usage, log;

// a restart of the server: nothing is left in memory, the database stays
function restart() {
	jest.resetModules();
	jest.doMock("@/lib/prisma", () => ({ prisma }));
	prices = require("./prices");
	usage = require("./usage");
}
const serve = (body, ok = true) => { global.fetch = jest.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body })); };
const record = () => usage.recordUsage({ userId: 1, provider: "openai", usage: [USED] });

beforeEach(() => {
	jest.useFakeTimers({ now: new Date("2027-01-10T23:30:00-05:00") });
	log = jest.spyOn(console, "error").mockImplementation(() => {});
	saved = { rows: [], list: null };
	prisma = {
		aiUsage: { createMany: jest.fn(async ({ data }) => { saved.rows.push(...data); }) },
		aiPrices: { findUnique: jest.fn(async () => saved.list), upsert: jest.fn(async ({ update }) => { saved.list = update; }) },
	};
	restart();
});
afterEach(() => { jest.useRealTimers(); log.mockRestore(); global.fetch = realFetch; });

test("each kind of token has its price, and a long prompt its own prices for the whole request", () => {
	expect(prices.priceOf(LUNA, USED)).toEqual({ priceInput: 0.1, priceCacheRead: 0.01, priceCacheWrite: 0.125, priceOutput: 0.5, cost: "0.000220000000" });
	const long = { input: 72001, cacheRead: 200000, cacheWrite: 0, output: 1000 };
	expect(prices.priceOf(LUNA, long)).toMatchObject({ priceInput: 0.2, cost: "0.019150200000" });
	expect(prices.priceOf(LUNA, { ...long, input: 72000 }).priceInput).toBe(0.1);
	// without a price for the cache, its tokens are ordinary ones
	expect(prices.priceOf({ input: 1, output: 2 }, USED)).toMatchObject({ priceCacheRead: 1, priceCacheWrite: 1 });
});

test("a new price is for the answers that follow, never for those already given", async () => {
	serve(catalog(LUNA));
	await record();
	jest.setSystemTime(Date.now() + HOUR);
	await record();
	expect(global.fetch).toHaveBeenCalledTimes(1);

	jest.setSystemTime(Date.now() + 6 * HOUR);
	serve(catalog({ ...LUNA, input: 10 }));
	await record();
	expect(saved.rows.map((r) => [r.day.toISOString().slice(0, 10), r.priceInput, r.cost])).toEqual([
		["2027-01-11", 0.1, "0.000220000000"], ["2027-01-11", 0.1, "0.000220000000"], ["2027-01-11", 10, "0.010120000000"],
	]);
});

test("when models.dev is down, the last prices are used, after a restart too", async () => {
	serve(catalog(LUNA));
	await record();
	const { readAt } = saved.list;
	restart();
	jest.setSystemTime(Date.now() + 24 * HOUR);
	serve({}, false);
	await record();
	await record();
	expect(global.fetch).toHaveBeenCalledTimes(1); // not at each answer
	expect(saved.rows.at(-1)).toMatchObject({ priceInput: 0.1, priceReadAt: readAt });
});

test("an unknown price is not a price of zero, and nothing is thrown", async () => {
	serve({ openai: {} });
	await record();
	expect(saved.rows[0]).toMatchObject({ input: 1000, output: 100 });
	expect(saved.rows[0]).not.toHaveProperty("cost");
	prisma.aiUsage.createMany.mockRejectedValueOnce(new Error("down"));
	await expect(record()).resolves.toBeUndefined();
});

test("answers given together read the prices once", async () => {
	serve(catalog(LUNA));
	await Promise.all([record(), record(), record()]);
	expect(global.fetch).toHaveBeenCalledTimes(1);
	expect(saved.rows).toHaveLength(3);
});
