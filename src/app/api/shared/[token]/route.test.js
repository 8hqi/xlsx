import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { LIMITS } from "@/lib/rateLimit";

jest.mock("@/lib/prisma", () => ({ prisma: { mapping: { findUnique: jest.fn() } } }));
jest.mock("@/lib/session", () => ({ SESSION_COOKIE: "token", verifyToken: jest.fn() }));

const TOKEN = "a".repeat(43);
const data = { shape: [{ id: "c0", kind: "field", column: "City", key: "city", include: true }], options: {} };
let client = 0; // the limit is counted per address: each test has its own
const call = async (token, ip = `10.0.0.${client}`) => {
	const response = await GET(
		new Request("http://localhost", { headers: { "x-forwarded-for": ip } }),
		{ params: Promise.resolve({ token }) }
	);
	return { status: response.status, headers: response.headers, body: await response.json() };
};

beforeEach(() => {
	jest.clearAllMocks();
	client++;
	// a database that returns more than what was asked for
	prisma.mapping.findUnique.mockImplementation(async ({ where }) => (where.shareToken === TOKEN
		? { id: 3, userId: 7, name: "Orders", kind: "sheet", data, shareToken: TOKEN, createdAt: new Date(), user: { email: "amina@example.com" } }
		: null));
});

test("gives the structure without an account, nothing about its owner, never cached", async () => {
	const { status, headers, body } = await call(TOKEN);
	expect(status).toBe(200);
	expect(body).toEqual({ name: "Orders", kind: "sheet", data });
	expect(headers.get("cache-control")).toBe("no-store");
	expect(prisma.mapping.findUnique).toHaveBeenCalledWith({ where: { shareToken: TOKEN }, select: { name: true, kind: true, data: true } });
});

test("an unknown or revoked link is not found, and that is not cached either", async () => {
	const { status, headers, body } = await call("b".repeat(43));
	expect(status).toBe(404);
	expect(body).toEqual({ code: "notFound" });
	expect(headers.get("cache-control")).toBe("no-store");
});

test("a malformed token never reaches the database", async () => {
	for (const token of ["", "short", "a".repeat(44), "a".repeat(42) + "/", "a".repeat(43) + "\n", undefined]) {
		expect((await call(token)).status).toBe(404);
	}
	expect(prisma.mapping.findUnique).not.toHaveBeenCalled();
});

test("limits the requests of one address, not those of the others", async () => {
	for (let i = 0; i < LIMITS.shared.limit; i++) await call("wrong");
	const refused = await call(TOKEN);
	expect(refused.status).toBe(429);
	expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
	expect(refused.headers.get("cache-control")).toBe("no-store");
	expect(prisma.mapping.findUnique).not.toHaveBeenCalled();
	expect((await call(TOKEN, "10.9.9.9")).status).toBe(200);
});
