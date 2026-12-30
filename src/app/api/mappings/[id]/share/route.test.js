import { DELETE, POST } from "./route";
import { GET as LIST } from "../../route";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isShareToken } from "@/utils/shareToken";

jest.mock("@/lib/prisma", () => ({ prisma: { mapping: { findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() } } }));
jest.mock("@/lib/auth", () => ({
	getCurrentUser: jest.fn(),
	unauthorized: () => Response.json({ code: "unauthorized" }, { status: 401 }),
	badRequest: () => Response.json({ code: "invalidData" }, { status: 400 }),
}));

const SAVED = new Date("2026-03-01T10:00:00Z");
let rows;
const matches = (row, where) => Object.entries(where).every(([k, v]) => row[k] === v);
const call = async (method, id) => {
	const response = await method(new Request("http://localhost"), { params: Promise.resolve({ id: String(id) }) });
	return { status: response.status, body: await response.json() };
};

beforeEach(() => {
	jest.clearAllMocks();
	rows = [
		{ id: 1, userId: 7, kind: "sheet", shareToken: null, updatedAt: SAVED },
		{ id: 2, userId: 8, kind: "sheet", shareToken: "someone-else", updatedAt: SAVED },
	];
	getCurrentUser.mockResolvedValue({ id: 7 });
	prisma.mapping.findFirst.mockImplementation(async ({ where }) => {
		const row = rows.find((r) => matches(r, where));
		return row ? { ...row } : null;
	});
	prisma.mapping.updateMany.mockImplementation(async ({ where, data }) => {
		const found = rows.filter((r) => matches(r, where));
		found.forEach((r) => Object.assign(r, data));
		return { count: found.length };
	});
	prisma.mapping.findMany.mockImplementation(async ({ where }) => rows.filter((r) => matches(r, where)));
});

test("signed out, nothing is shared or revoked", async () => {
	getCurrentUser.mockResolvedValue(null);
	expect((await call(POST, 1)).status).toBe(401);
	expect((await call(DELETE, 1)).status).toBe(401);
	expect(prisma.mapping.findFirst).not.toHaveBeenCalled();
	expect(prisma.mapping.updateMany).not.toHaveBeenCalled();
});

test("another user's structure is not found, and its link is not told", async () => {
	expect(await call(POST, 2)).toEqual({ status: 404, body: { code: "notFound" } });
	expect(await call(DELETE, 2)).toEqual({ status: 404, body: { code: "notFound" } });
	expect(rows[1].shareToken).toBe("someone-else");
	expect((await call(POST, "abc")).status).toBe(404);
});

test("sharing twice gives the same link, and does not change the date of the last save", async () => {
	const first = await call(POST, 1);
	expect(first.status).toBe(201);
	expect(isShareToken(first.body.shareToken)).toBe(true);
	expect(await call(POST, 1)).toEqual({ status: 200, body: first.body });
	expect(rows[0].updatedAt).toEqual(SAVED);
});

test("two requests at once end up with one link", async () => {
	const [a, b] = await Promise.all([call(POST, 1), call(POST, 1)]);
	expect(a.body.shareToken).toBe(b.body.shareToken);
	expect(rows[0].shareToken).toBe(a.body.shareToken);
});

test("revoking removes the link; sharing again makes another one", async () => {
	const { body } = await call(POST, 1);
	expect((await call(DELETE, 1)).status).toBe(200);
	expect(rows[0]).toMatchObject({ shareToken: null, updatedAt: SAVED });
	expect((await call(DELETE, 1)).status).toBe(200); // already done
	expect((await call(POST, 1)).body.shareToken).not.toBe(body.shareToken);
});

test("the list gives its owner the token, and asks only for their structures", async () => {
	const { shareToken } = (await call(POST, 1)).body;
	const response = await LIST(new Request("http://localhost/api/mappings?kind=sheet"));
	const { mappings } = await response.json();
	expect(mappings.map((m) => m.shareToken)).toEqual([shareToken]);
	expect(prisma.mapping.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: 7 }, select: { shareToken: true } });
});

test("a recipe is never shared", async () => {
	rows.push({ id: 3, userId: 7, kind: "recipe", shareToken: null, updatedAt: SAVED });
	expect(await call(POST, 3)).toEqual({ status: 403, body: { code: "notShareable" } });
	expect(rows[2].shareToken).toBeNull();
	expect(prisma.mapping.updateMany).not.toHaveBeenCalled();
});
