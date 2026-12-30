import { GET } from "./route";
import { prisma } from "@/lib/prisma";
import { fetchGoogleProfile, openCookie } from "@/lib/google";

jest.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() } } }));
jest.mock("@/lib/session", () => ({
	createToken: async (user) => `session-of-${user.id}`,
	verifyToken: async () => ({ exp: Math.floor(Date.now() / 1000) + 3600 }),
	sessionCookie: (value, maxAge) => ({ name: "token", value, maxAge }),
}));
jest.mock("@/lib/google", () => ({
	FLOW_COOKIE: "google_flow",
	LINK_COOKIE: "google_link",
	googleEnabled: () => true,
	appOrigin: () => "http://localhost:3000",
	clearedCookie: (name) => ({ name, value: "", maxAge: 0 }),
	sealedCookie: async (name, data) => ({ name, value: JSON.stringify(data) }),
	openCookie: jest.fn(),
	fetchGoogleProfile: jest.fn(),
}));

const profile = { googleId: "g-1", email: "amina@example.com", name: "Amina" };
const call = async (query) => {
	const response = await GET({ nextUrl: new URL(`http://localhost:3000/api/auth/google/callback?${query}`) });
	const location = new URL(response.headers.get("location"));
	return { path: location.pathname, error: location.searchParams.get("error"), session: response.cookies.get("token")?.value, link: response.cookies.get("google_link")?.value };
};
// the accounts of the database
const accounts = (...users) => prisma.user.findUnique.mockImplementation(async ({ where }) =>
	users.find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null);

beforeEach(() => {
	jest.clearAllMocks();
	jest.spyOn(console, "error").mockImplementation(() => {});
	openCookie.mockResolvedValue({ state: "s", next: "/test-api" });
	fetchGoogleProfile.mockResolvedValue(profile);
	prisma.user.create.mockImplementation(async ({ data }) => ({ id: 9, ...data }));
	prisma.user.update.mockImplementation(async ({ where, data }) => ({ ...where, ...data }));
	accounts();
});

test("creates the account the first time and goes back to the page", async () => {
	expect(await call("state=s&code=c")).toMatchObject({ path: "/test-api", session: "session-of-9" });
	expect(prisma.user.create).toHaveBeenCalledWith({ data: { username: "Amina", email: profile.email, googleId: "g-1", confirmedEmail: profile.email } });
	expect(prisma.user.update).not.toHaveBeenCalled();
});

test("an account made before addresses were confirmed gets its address confirmed", async () => {
	accounts({ id: 4, email: profile.email, googleId: "g-1", password: null, confirmedEmail: null });
	expect(await call("state=s&code=c")).toMatchObject({ path: "/test-api", session: "session-of-4" });
	expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 4 }, data: { confirmedEmail: profile.email } });
});

test("finds the account by its Google id, even after its email changed", async () => {
	accounts({ id: 4, email: "other@example.com", googleId: "g-1", password: null });
	expect(await call("state=s&code=c")).toMatchObject({ path: "/test-api", session: "session-of-4" });
	expect(prisma.user.create).not.toHaveBeenCalled();
	expect(prisma.user.update).not.toHaveBeenCalled(); // Google says nothing about the new address
});

test("an account with a password is not opened by its email alone", async () => {
	accounts({ id: 5, email: profile.email, googleId: null, password: "hash" });
	const result = await call("state=s&code=c");
	expect(result).toMatchObject({ path: "/login", error: "googleLink", session: undefined });
	expect(JSON.parse(result.link)).toEqual({ googleId: "g-1", email: profile.email });
});

test("an email used by another Google account is refused", async () => {
	accounts({ id: 6, email: profile.email, googleId: "g-2", password: "hash" });
	expect(await call("state=s&code=c")).toMatchObject({ error: "googleEmailTaken", session: undefined, link: undefined });
});

test("a wrong state or a missing flow never reaches Google", async () => {
	expect(await call("state=x&code=c")).toMatchObject({ error: "googleFailed", session: undefined });
	openCookie.mockResolvedValue(null);
	expect(await call("code=c")).toMatchObject({ error: "googleFailed", session: undefined });
	expect(fetchGoogleProfile).not.toHaveBeenCalled();
});

test("cancelling shows no error, a refused token does", async () => {
	expect(await call("state=s&error=access_denied")).toMatchObject({ path: "/login", error: null });
	fetchGoogleProfile.mockRejectedValue(new Error("bad token"));
	expect(await call("state=s&code=c")).toMatchObject({ error: "googleFailed", session: undefined });
});
