import { getCurrentUser } from "@/lib/auth";
import { answer, siteAi } from "@/lib/ai";
import { recordUsage } from "@/lib/ai/usage";
import { hit } from "@/lib/rateLimit";
import { GET, POST } from "./route";

jest.mock("@/lib/auth", () => ({ getCurrentUser: jest.fn(async () => ({ id: 1 })) }));
jest.mock("@/lib/rateLimit", () => ({ LIMITS: {}, hit: jest.fn(() => ({ ok: true })) }));
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), after: (run) => run() }));
jest.mock("@/lib/ai/usage", () => ({ recordUsage: jest.fn() }));
jest.mock("@/lib/ai", () => ({ answer: jest.fn(), siteAi: jest.fn() }));

const post = async (input) => {
	const r = await POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify(input) }));
	return { status: r.status, body: await r.json() };
};
beforeEach(() => { hit.mockReset().mockReturnValue({ ok: true }); answer.mockReset().mockResolvedValue({ raw: [], text: "ok", calls: [] }); });

test("only signed in users spend the money of the site", async () => {
	getCurrentUser.mockResolvedValueOnce(null);
	expect((await post({})).status).toBe(401);
	expect(answer).not.toHaveBeenCalled();
	expect((await post({})).body.text).toBe("ok");
});

test("the page learns the name of the AI, never its key", async () => {
	siteAi.mockReturnValueOnce({ id: "openai", name: "OpenAI", model: "m", key: "secret" }).mockReturnValueOnce(null);
	expect(await (await GET()).json()).toEqual({ ai: "OpenAI" });
	expect(await (await GET()).json()).toEqual({ ai: null });
});

test.each(["chat:1", "chatDay:1", "chatAll"])("nothing is asked past the limit %s", async (limit) => {
	hit.mockImplementation((key) => ({ ok: key !== limit }));
	expect(await post({})).toEqual({ status: 429, body: { error: "tooManyRequests" } });
	expect(answer).not.toHaveBeenCalled();
});

test("what is paid is written down, also when the answer is of no use", async () => {
	const usage = [{ model: "m", input: 1, cacheRead: 0, cacheWrite: 0, output: 2 }];
	answer.mockResolvedValueOnce({ raw: [], text: "ok", calls: [], provider: "openai", usage });
	expect((await post({})).body).toEqual({ raw: [], text: "ok", calls: [] });
	answer.mockRejectedValueOnce(Object.assign(new Error(), { code: "answerCut", provider: "openai", usage }));
	await post({});
	answer.mockRejectedValueOnce(Object.assign(new Error(), { code: "busy", provider: "openai" }));
	await post({});
	expect(recordUsage.mock.calls).toEqual(Array(2).fill([{ userId: 1, provider: "openai", usage }]));
});

test("a long conversation is refused before it is paid", async () => {
	expect((await post({ messages: "x".repeat(500_000) })).body.error).toBe("tooLong");
	expect(answer).not.toHaveBeenCalled();
});

test("what goes wrong has a code, and an unknown error says nothing", async () => {
	answer.mockRejectedValueOnce(Object.assign(new Error(), { code: "busy", message: "no" }));
	expect(await post({})).toEqual({ status: 502, body: { error: "busy" } });
	const log = jest.spyOn(console, "error").mockImplementation(() => {});
	answer.mockRejectedValueOnce(new Error("secret"));
	expect((await post({})).body).toEqual({ error: "provider" });
	expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
	log.mockRestore();
});
