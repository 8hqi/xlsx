import { canonicalResource, clientDocument, discoverOauth, finishSignIn, getClient, isSafeUrl, refreshTokens, resourceMetadataUrls, serverMetadataUrls, startSignIn } from "./oauth";

const URL_ = "https://mcp.test/v1/mcp";
const AS = "https://auth.test/t1";
const metadata = {
	issuer: AS, authorization_endpoint: `${AS}/authorize`, token_endpoint: `${AS}/token`, registration_endpoint: `${AS}/register`,
	code_challenge_methods_supported: ["S256"], authorization_response_iss_parameter_supported: true,
};
const web = (pages, log = []) => async (request) => {
	log.push(request);
	const page = pages[request.url];
	return page ? { status: 200, body: { json: typeof page === "function" ? page(request) : page } } : { status: 404, body: {} };
};
const pages = (as = metadata, prm = {}) => ({
	"https://mcp.test/.well-known/oauth-protected-resource/v1/mcp": { resource: URL_, authorization_servers: [AS], scopes_supported: ["read"], ...prm },
	"https://auth.test/.well-known/oauth-authorization-server/t1": as,
});

test("addresses", () => {
	expect(resourceMetadataUrls(URL_)).toEqual(["https://mcp.test/.well-known/oauth-protected-resource/v1/mcp", "https://mcp.test/.well-known/oauth-protected-resource"]);
	expect(serverMetadataUrls(AS)).toEqual([
		"https://auth.test/.well-known/oauth-authorization-server/t1", "https://auth.test/.well-known/openid-configuration/t1", "https://auth.test/t1/.well-known/openid-configuration",
	]);
	expect(serverMetadataUrls("https://auth.test/")).toHaveLength(2);
	expect(canonicalResource("https://MCP.test/mcp/#x")).toBe("https://mcp.test/mcp");
	expect(["https://a.test", "http://localhost:3", "http://127.0.0.1/x"].every(isSafeUrl)).toBe(true);
	expect(["http://a.test", "javascript:alert(1)", "https://u:p@a.test", "x"].some(isSafeUrl)).toBe(false);
});

describe("discovery", () => {
	test("the scope of the challenge comes before the one of the server", async () => {
		expect(await discoverOauth({ url: URL_, send: web(pages()) })).toMatchObject({ resource: URL_, issuer: AS, scope: "read", issInReply: true });
		expect((await discoverOauth({ url: URL_, challenge: { scope: "write" }, send: web(pages()) })).scope).toBe("write");
	});
	test.each([
		["another server", pages(metadata, { resource: "https://other.test" }), "wrongResource"],
		["another issuer", pages({ ...metadata, issuer: "https://honest.test" }), "wrongIssuer"],
		["no PKCE", pages({ ...metadata, code_challenge_methods_supported: undefined }), "noPkce"],
		["a script as the sign in page", pages({ ...metadata, authorization_endpoint: "javascript:alert(1)" }), "unsafe"],
		["tokens over http", pages({ ...metadata, token_endpoint: "http://auth.test/token" }), "unsafe"],
		["the sign in page of another site, when replies don't name their issuer", pages({ ...metadata, authorization_endpoint: "https://honest.example/authorize", authorization_response_iss_parameter_supported: undefined }), "foreignSignIn"],
		["a sign in page on this computer", pages({ ...metadata, authorization_endpoint: "http://localhost:8080/admin" }), "unsafe"],
		["nothing", {}, "noOauth"],
	])("%s is refused", async (_, given, code) => {
		await expect(discoverOauth({ url: URL_, send: web(given) })).rejects.toMatchObject({ code });
	});
	test("a first version server signs in itself", async () => {
		const own = { ...metadata, issuer: "https://mcp.test" };
		expect(await discoverOauth({ url: URL_, send: web({ "https://mcp.test/.well-known/oauth-authorization-server": own }) })).toMatchObject({ issuer: "https://mcp.test", resource: URL_ });
	});
});

describe("client", () => {
	const server = { documents: true, register: `${AS}/register` };
	test("typed, then the document of the site, then a registration", async () => {
		expect(await getClient({ server, origin: "https://xlsx.test", typed: { id: " me ", secret: "" } })).toEqual({ id: "me", method: "none" });
		expect(await getClient({ server, origin: "https://xlsx.test" })).toEqual({ id: "https://xlsx.test/oauth/mcp-client.json", method: "none" });
		const log = [];
		const send = web({ [server.register]: { client_id: "r1" } }, log);
		// an authorization server can't read a document on this computer
		expect(await getClient({ server, origin: "http://localhost:3000", send })).toEqual({ id: "r1", method: "none" });
		expect(JSON.parse(log[0].body)).toMatchObject({ redirect_uris: ["http://localhost:3000/oauth/mcp"], application_type: "native", token_endpoint_auth_method: "none" });
		await expect(getClient({ server: { register: null }, origin: "https://xlsx.test" })).rejects.toMatchObject({ code: "clientNeeded" });
	});
	test("the document names itself", () => {
		expect(clientDocument("https://xlsx.test")).toMatchObject({ client_id: "https://xlsx.test/oauth/mcp-client.json", redirect_uris: ["https://xlsx.test/oauth/mcp"] });
	});
});

describe("sign in", () => {
	const server = { resource: URL_, issuer: AS, authorize: `${AS}/authorize?x=1`, token: `${AS}/token`, scope: "read", issInReply: true };
	const start = () => startSignIn({ server, client: { id: "c", method: "none" }, origin: "https://xlsx.test" });

	test("the code is exchanged with the verifier of the challenge", async () => {
		const { url, flow } = await start();
		const asked = Object.fromEntries(new URL(url).searchParams);
		expect(asked).toMatchObject({ x: "1", response_type: "code", client_id: "c", code_challenge_method: "S256", resource: URL_, scope: "read", state: flow.state });
		const log = [];
		const tokens = await finishSignIn({ flow, params: { state: flow.state, iss: AS, code: "k" }, send: web({ [server.token]: { access_token: "A", refresh_token: "R", token_type: "bearer" } }, log) });
		expect(tokens).toMatchObject({ access: "A", refresh: "R" });
		const form = Object.fromEntries(new URLSearchParams(log[0].body));
		expect(form).toMatchObject({ grant_type: "authorization_code", code: "k", client_id: "c", resource: URL_, redirect_uri: "https://xlsx.test/oauth/mcp" });
		const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(form.code_verifier));
		expect(Buffer.from(digest).toString("base64url")).toBe(asked.code_challenge);

		const send = web({ [server.token]: { access_token: "B" } });
		expect(await refreshTokens(tokens, send)).toMatchObject({ access: "B", refresh: "R" });
	});
	test("replies that are not the awaited one", async () => {
		const { flow } = await start();
		const send = jest.fn();
		const finish = (params) => finishSignIn({ flow, params, send });
		await expect(finish({ state: "x", code: "k", iss: AS })).rejects.toMatchObject({ code: "wrongState" });
		await expect(finish({ state: flow.state, code: "k", iss: "https://evil.test" })).rejects.toMatchObject({ code: "wrongIssuer" });
		await expect(finish({ state: flow.state, code: "k" })).rejects.toMatchObject({ code: "wrongIssuer" });
		await expect(finish({ state: flow.state, iss: AS, error: "access_denied" })).rejects.toMatchObject({ code: "denied", message: "access_denied" });
		expect(send).not.toHaveBeenCalled();
	});
	test("a refused token", async () => {
		const { flow } = await start();
		await expect(finishSignIn({ flow, params: { state: flow.state, iss: AS, code: "k" }, send: async () => ({ status: 400, body: { json: { error: "invalid_grant" } } }) })).rejects.toMatchObject({ code: "tokenRefused", message: "invalid_grant" });
	});
});
