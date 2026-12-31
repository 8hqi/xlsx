// The prices of the AI models, from models.dev. It has no history: what an answer cost is written down with it (usage.js).
import { prisma } from "@/lib/prisma";
import { isPlainObject } from "@/utils/jsonGraph";

const URL = "https://models.dev/api.json";
const NAMES = { openai: "openai", claude: "anthropic", gemini: "google" }; // there
const FRESH_MS = 6 * 60 * 60_000;
const RETRY_MS = 10 * 60_000;

let list = null; // { prices: { [provider]: { [model]: cost } }, readAt: Date }
let loading = null;
let failedAt = 0;

const isPrice = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isFresh = () => list !== null && Date.now() - list.readAt.getTime() < FRESH_MS;

async function download() {
	const response = await fetch(URL, { signal: AbortSignal.timeout(30_000), cache: "no-store" });
	if (!response.ok) throw new Error(`status ${response.status}`);
	const all = await response.json();
	const prices = {};
	for (const [id, name] of Object.entries(NAMES)) {
		const models = Object.values(all?.[name]?.models ?? {}).filter(({ cost }) => isPrice(cost?.input) && isPrice(cost?.output));
		if (models.length === 0) throw new Error(`no price for ${name}`);
		prices[id] = Object.fromEntries(models.map(({ id: model, cost }) => [model, cost]));
	}
	return { prices, readAt: new Date() };
}

async function load() {
	// after a restart, or when models.dev can't be reached
	list ??= await prisma.aiPrices.findUnique({ where: { id: 1 }, select: { prices: true, readAt: true } }).catch(() => null);
	if (isFresh() || Date.now() - failedAt < RETRY_MS) return;
	try {
		list = await download();
	} catch (e) {
		failedAt = Date.now();
		console.error("prices: models.dev could not be read:", e.message);
		return;
	}
	await prisma.aiPrices.upsert({ where: { id: 1 }, create: { id: 1, ...list }, update: list }).catch((e) => console.error("prices: not saved:", e.code ?? e.name));
}

/** The prices, at most 6 hours old unless models.dev can't be reached. @returns {Promise<{ prices, readAt: Date } | null>} */
export async function currentPrices() {
	if (!isFresh()) await (loading ??= load().finally(() => { loading = null; }));
	return list;
}

/**
 * What some tokens cost, in dollars, with the prices for a million of each kind.
 * @param cost of models.dev  @param usage { input, cacheRead, cacheWrite, output }
 */
export function priceOf(cost, { input, cacheRead, cacheWrite, output }) {
	// past a size, the whole request has another price, cached tokens counted
	const size = input + cacheRead + cacheWrite;
	const [long] = (Array.isArray(cost.tiers) ? cost.tiers : [])
		.filter((t) => isPlainObject(t) && t.tier?.type === "context" && size > t.tier.size)
		.sort((a, b) => b.tier.size - a.tier.size);
	const of = { ...cost, ...long };
	const priceInput = of.input;
	const priceCacheRead = isPrice(of.cache_read) ? of.cache_read : priceInput;
	const priceCacheWrite = isPrice(of.cache_write) ? of.cache_write : priceInput;
	const priceOutput = of.output;
	const total = (input * priceInput + cacheRead * priceCacheRead + cacheWrite * priceCacheWrite + output * priceOutput) / 1e6;
	return { priceInput, priceCacheRead, priceCacheWrite, priceOutput, cost: total.toFixed(12) };
}
