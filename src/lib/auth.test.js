import { clientIp } from "./auth";

jest.mock("next/headers", () => ({ cookies: jest.fn() }));
jest.mock("./prisma", () => ({ prisma: {} }));
jest.mock("./session", () => ({ SESSION_COOKIE: "token", verifyToken: jest.fn() }));

const from = (chain, proxies) => {
	if (proxies === undefined) delete process.env.TRUSTED_PROXIES;
	else process.env.TRUSTED_PROXIES = proxies;
	return clientIp(new Request("http://x.test", { headers: chain ? { "x-forwarded-for": chain } : {} }));
};
afterAll(() => { delete process.env.TRUSTED_PROXIES });

test("the address seen by the trusted proxy, not the one the visitor claims", () => {
	expect(from("6.6.6.6, 1.2.3.4", "1")).toBe("1.2.3.4");
	expect(from("6.6.6.6, 1.2.3.4, 10.0.0.1", "2")).toBe("1.2.3.4");
	expect(from("1.2.3.4", "2")).toBe("1.2.3.4");
});
test("without the setting, the first address as before", () => {
	for (const wrong of [undefined, "", "x", "-1", "0"]) expect(from("1.2.3.4, 10.0.0.1", wrong)).toBe("1.2.3.4");
	expect(from("", "1")).toBe("local");
});
