import { NextRequest } from "next/server";
import { POST as start } from "./route";
import { POST as finish } from "./token/route";

// a signature is not what is tested here
jest.mock("jose", () => ({
	SignJWT: class {
		constructor(data) { this.data = data; }
		setProtectedHeader() { return this; }
		setExpirationTime() { return this; }
		async sign() { return Buffer.from(JSON.stringify(this.data)).toString("base64url"); }
	},
	jwtVerify: async (value) => ({ payload: JSON.parse(Buffer.from(value, "base64url").toString()) }),
	createRemoteJWKSet: () => null,
}));
jest.mock("@/lib/auth", () => ({ clientIp: (request) => request.headers.get("x-real-ip") }));

const SCOPE = "https://www.googleapis.com/auth/drive.file";
let visitor = 0;
const post = (path, body, cookie) => new NextRequest(`http://localhost:3000${path}`, {
	method: "POST", body: JSON.stringify(body), headers: { host: "localhost:3000", "x-real-ip": `v${visitor}`, ...(cookie && { cookie }) },
});
const begin = async () => {
	const response = await start(post("/api/online/google", {}));
	const [cookie] = response.headers.getSetCookie();
	return { ...(await response.json()), cookie };
};
const google = (status, body) => { globalThis.fetch = jest.fn(async () => Response.json(body, { status })); };

beforeEach(() => {
	visitor++;
	Object.assign(process.env, { GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "s3cret", JWT_SECRET: "k" });
	delete process.env.APP_URL;
	jest.spyOn(console, "error").mockImplementation(() => {});
});

test("asks for the files of this app only, without a lasting access", async () => {
	const { url, state, cookie } = await begin();
	const params = new URL(url).searchParams;
	expect(new URL(url).origin).toBe("https://accounts.google.com");
	expect(Object.fromEntries(params)).toMatchObject({ scope: SCOPE, access_type: "online", state, code_challenge_method: "S256", redirect_uri: "http://localhost:3000/oauth/google" });
	expect(url).not.toContain("s3cret");
	expect(cookie).toMatch(/HttpOnly/i);
	expect(cookie).toContain("Path=/api/online/google");
});

test("the code becomes a token, once, with the proof kept in the cookie", async () => {
	const { state, cookie } = await begin();
	google(200, { access_token: "ya29", expires_in: 3599, scope: SCOPE, refresh_token: "never" });
	const response = await finish(post("/api/online/google/token", { code: "c", state }, cookie.split(";")[0]));
	expect(await response.json()).toEqual({ token: "ya29", expiresIn: 3599 });
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(response.headers.getSetCookie()[0]).toContain("Max-Age=0");
	const sent = fetch.mock.calls[0][1].body;
	expect(sent.get("code_verifier").length).toBeGreaterThan(42);
	expect(sent.get("redirect_uri")).toBe("http://localhost:3000/oauth/google");
});

test("an answer that wasn't asked for never reaches Google", async () => {
	const { state, cookie } = await begin();
	google(200, {});
	for (const [body, sent] of [[{ code: "c", state: "x" }, cookie], [{ code: "c", state }, null], [{ state }, cookie], [null, cookie]]) {
		expect((await finish(post("/api/online/google/token", body, sent?.split(";")[0]))).status).toBe(400);
	}
	expect(fetch).not.toHaveBeenCalled();
});

test("refused by Google, or without the access to files", async () => {
	const { state, cookie } = await begin();
	const ask = async () => (await finish(post("/api/online/google/token", { code: "c", state }, cookie.split(";")[0]))).json();
	google(200, { access_token: "ya29", scope: "openid" });
	expect(await ask()).toEqual({ code: "scope" });
	google(400, { error: "invalid_grant" });
	expect(await ask()).toEqual({ code: "google" });
});

test("off without the settings of Google, and limited", async () => {
	delete process.env.GOOGLE_CLIENT_SECRET;
	expect((await start(post("/api/online/google", {}))).status).toBe(404);
	process.env.GOOGLE_CLIENT_SECRET = "s3cret";
	let last;
	for (let i = 0; i < 31; i++) last = await start(post("/api/online/google", {}));
	expect(last.status).toBe(429);
});
