import { GET, POST } from "./route";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

jest.mock("@/lib/prisma", () => ({ prisma: { mapping: { findUnique: jest.fn(), findMany: jest.fn(async () => []), count: jest.fn(async () => 0), upsert: jest.fn() } } }));
jest.mock("@/lib/auth", () => ({
	getCurrentUser: jest.fn(),
	unauthorized: () => Response.json({ code: "unauthorized" }, { status: 401 }),
	badRequest: (code = "invalidData") => Response.json({ code }, { status: 400 }),
}));

const RECIPE = {
	version: 1, url: "https://mcp.example.com/mcp", source: { kind: "tool", name: "list" }, args: {}, paging: { type: "none" }, maxPages: 1, list: { path: [] },
	table: { name: "data", rowsFrom: "", columns: [{ name: "id", type: "integer", key: true, source: { kind: "field", path: "id" } }] },
	destination: { kind: "file", mode: "new", name: "a.csv" },
};
const post = async (body) => {
	const reply = await POST(new Request("http://localhost/api/mappings", { method: "POST", body: JSON.stringify(body) }));
	return { status: reply.status, body: await reply.json() };
};

beforeEach(() => {
	jest.clearAllMocks();
	getCurrentUser.mockResolvedValue({ id: 7 });
	prisma.mapping.findUnique.mockResolvedValue(null);
	prisma.mapping.upsert.mockImplementation(async ({ create }) => ({ id: 1, ...create }));
});

test("a recipe is stored clean, for its owner", async () => {
	const { status } = await post({ kind: "recipe", name: "Clients", data: { ...RECIPE, headers: { Authorization: "Bearer x" }, userId: 8 } });
	expect(status).toBe(201);
	const { create, update } = prisma.mapping.upsert.mock.calls[0][0];
	expect(create).toEqual({ userId: 7, kind: "recipe", name: "Clients", data: RECIPE });
	expect(update).toEqual({ data: RECIPE });
});

test("a recipe with a key, or made by hand, is refused", async () => {
	for (const data of [{}, { ...RECIPE, url: "https://a.example/mcp?key=1" }, { ...RECIPE, url: "http://10.0.0.1/mcp" }, { ...RECIPE, args: { password: "x" } }, { ...RECIPE, table: null }]) {
		expect((await post({ kind: "recipe", name: "Clients", data })).status).toBe(400);
	}
	expect(prisma.mapping.upsert).not.toHaveBeenCalled();
});

test("a taken name is asked about; another kind is stored as it was, an unknown one is not", async () => {
	expect((await post({ kind: "json", name: "a", data: { any: 1 } })).body.mapping.data).toEqual({ any: 1 });
	prisma.mapping.findUnique.mockResolvedValue({ id: 1 });
	expect((await post({ kind: "recipe", name: "Clients", data: RECIPE })).status).toBe(409);
	expect((await post({ kind: "recipe", name: "Clients", data: RECIPE, overwrite: true })).status).toBe(200);
	expect((await post({ kind: "other", name: "a", data: {} })).status).toBe(400);
});

test("signed out, nothing is read or stored; signed in, only one's own", async () => {
	await GET(new Request("http://localhost/api/mappings?kind=recipe"));
	expect(prisma.mapping.findMany.mock.calls[0][0].where).toEqual({ userId: 7, kind: "recipe" });
	getCurrentUser.mockResolvedValue(null);
	expect((await GET(new Request("http://localhost/api/mappings?kind=recipe"))).status).toBe(401);
	expect((await post({ kind: "recipe", name: "Clients", data: RECIPE })).status).toBe(401);
});
