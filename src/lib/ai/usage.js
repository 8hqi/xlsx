import { prisma } from "@/lib/prisma";
import { currentPrices, priceOf } from "./prices";

const tokens = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
const utcDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** Writes what an answer cost, at the prices of now. Never throws: the answer was given. */
export async function recordUsage({ userId, provider, usage }) {
	const createdAt = new Date(); // before the prices are read, which may take a while
	try {
		const list = await currentPrices();
		await prisma.aiUsage.createMany({
			data: usage.map(({ model, ...given }) => {
				const used = Object.fromEntries(["input", "cacheRead", "cacheWrite", "output"].map((kind) => [kind, tokens(given[kind])]));
				const cost = list?.prices[provider]?.[model];
				if (!cost) console.error(`usage: no price for ${model}`);
				return { userId, provider, model, day: utcDay(createdAt), createdAt, ...used, ...(cost && { ...priceOf(cost, used), priceReadAt: list.readAt }) };
			}),
		});
	} catch (e) {
		console.error("usage: not saved:", e.code ?? e.name);
	}
}

const SUMS = { input: true, cacheRead: true, cacheWrite: true, output: true, cost: true };
const number = (v) => (v === null ? null : Number(v));
const sums = ({ _sum, _count }) => ({ ...Object.fromEntries(Object.keys(SUMS).map((k) => [k, number(_sum[k]) ?? (k === "cost" ? null : 0)])), answers: _count._all });

/** What was spent from a day to another, which is not included. */
export async function usageBetween(from, to) {
	const where = { day: { gte: from, lt: to } };
	const [total, unpriced, days, users, list] = await Promise.all([
		prisma.aiUsage.aggregate({ where, _sum: SUMS, _count: { _all: true } }),
		prisma.aiUsage.count({ where: { ...where, cost: null } }),
		// a price that changes during a day makes two lines
		prisma.aiUsage.groupBy({ by: ["day", "model", "priceInput", "priceOutput"], where, _sum: SUMS, _count: { _all: true }, orderBy: [{ day: "desc" }, { model: "asc" }, { priceInput: "asc" }] }),
		// without a cost they would come first
		prisma.aiUsage.groupBy({ by: ["userId"], where: { ...where, cost: { not: null } }, _sum: SUMS, _count: { _all: true }, orderBy: { _sum: { cost: "desc" } }, take: 20 }),
		prisma.aiPrices.findUnique({ where: { id: 1 }, select: { readAt: true } }),
	]);
	const names = await prisma.user.findMany({ where: { id: { in: users.map((u) => u.userId).filter(Boolean) } }, select: { id: true, username: true, email: true } });
	return {
		total: sums(total),
		unpriced,
		days: days.map((d) => ({ ...sums(d), day: d.day.toISOString().slice(0, 10), model: d.model, priceInput: number(d.priceInput), priceOutput: number(d.priceOutput) })),
		users: users.map((u) => ({ ...sums(u), user: names.find((n) => n.id === u.userId) ?? null })),
		pricesReadAt: list?.readAt.toISOString() ?? null,
	};
}
