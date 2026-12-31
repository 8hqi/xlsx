import { answer, siteAi } from "./index";

const TOOL = { name: "list", description: "Lists", schema: { type: "object", properties: {} } };
const KEYS = { openai: "CHAT_OPENAI_KEY", claude: "CHAT_CLAUDE_KEY", gemini: "CHAT_GEMINI_KEY" };
const ENV = [...Object.values(KEYS), "CHAT_MODEL"];
const use = (env) => { ENV.forEach((name) => delete process.env[name]); Object.assign(process.env, env); };
const ask = (provider, messages, extra, model = "") => {
	use({ [KEYS[provider]]: "k", CHAT_MODEL: model });
	return answer({ messages, tools: [TOOL], ...extra }, { timeout: 1000 });
};
const USER = { role: "user", text: "hi" };
const RESULT = (id) => ({ role: "tool", results: [{ id, name: "list", text: "[1]" }, { id: "b", name: "list", text: "no", error: true }] });
const reply = (body, status = 200) => {
	global.fetch = jest.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
};
const sent = () => {
	const [url, init] = global.fetch.mock.calls[0];
	return { url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) };
};
const realFetch = global.fetch;
let log;
beforeEach(() => { log = jest.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { global.fetch = realFetch; use({}); log.mockRestore(); });

test("OpenAI: Luna by default, and what it gave goes back as it was", async () => {
	const output = [{ type: "reasoning", id: "rs", encrypted_content: "x" }, { type: "function_call", call_id: "c1", name: "list", arguments: '{"a":1}' }, { type: "function_call", call_id: "c2", name: "list", arguments: "{" }];
	reply({ status: "completed", output });
	const first = await ask("openai", [USER]);
	expect(sent().body).toMatchObject({ model: "gpt-6-luna", store: false, input: [{ role: "user", content: "hi" }], tools: [{ type: "function", name: "list", strict: false }] });
	expect(sent().headers.get("authorization")).toBe("Bearer k");
	expect(first.calls).toEqual([{ id: "c1", name: "list", args: { a: 1 } }, { id: "c2", name: "list", args: undefined }]);

	reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "done" }] }] });
	expect(await ask("openai", [USER, { role: "assistant", raw: first.raw }, RESULT("c1")])).toMatchObject({ text: "done", calls: [] });
	expect(sent().body.input.slice(1)).toEqual([...output, { type: "function_call_output", call_id: "c1", output: "[1]" }, { type: "function_call_output", call_id: "b", output: "Error: no" }]);
});

test("Gemini: calls without an id are answered without one", async () => {
	const content = { role: "model", parts: [{ functionCall: { name: "list", args: {} }, thoughtSignature: "s" }] };
	reply({ candidates: [{ content, finishReason: "STOP" }] });
	const first = await ask("gemini", [USER]);
	expect(sent().url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
	expect(sent().body.tools[0].functionDeclarations[0]).toEqual({ name: "list", description: "Lists", parametersJsonSchema: TOOL.schema });
	reply({ candidates: [{ content: { parts: [{ text: "secret", thought: true }, { text: "ok" }] }, finishReason: "STOP" }] });
	expect((await ask("gemini", [USER, { role: "assistant", raw: first.raw }, RESULT(first.calls[0].id)])).text).toBe("ok");
	expect(sent().body.contents.slice(1)).toEqual([content, {
		role: "user", parts: [{ functionResponse: { name: "list", response: { result: "[1]" } } }, { functionResponse: { id: "b", name: "list", response: { error: "no" } } }],
	}]);
});

test("Claude: tool calls and their results", async () => {
	const content = [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "t1", name: "list", input: { a: 1 } }];
	reply({ type: "message", role: "assistant", content, stop_reason: "tool_use", usage: {} });
	const first = await ask("claude", [USER]);
	expect(sent().body).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default", tools: [{ name: "list", input_schema: TOOL.schema }] });
	expect(sent().headers.get("authorization")).toBe("Bearer k");
	expect(first.calls).toEqual([{ id: "t1", name: "list", args: { a: 1 } }]);
	reply({ type: "message", role: "assistant", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: {} });
	expect((await ask("claude", [USER, { role: "assistant", raw: first.raw }, RESULT("t1")], {}, "claude-haiku-5-5")).text).toBe("ok");
	expect(sent().body.fallbacks).toBeUndefined();
	expect(sent().body.messages.slice(1)).toEqual([{ role: "assistant", content }, {
		role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "[1]" }, { type: "tool_result", tool_use_id: "b", content: "no", is_error: true }],
	}]);
});

test.each([
	["openai", 401, { error: { message: "Incorrect", code: "invalid_api_key" } }, "provider", "badKey"],
	["openai", 429, { error: { code: "insufficient_quota" } }, "provider", "noCredit"],
	["openai", 429, { error: { code: "rate_limit_exceeded" } }, "busy", null],
	["gemini", 400, { error: { message: "no", details: [{ reason: "API_KEY_INVALID" }] } }, "provider", "badKey"],
	["gemini", 400, { error: { message: "bad schema" } }, "rejected", "rejected"],
	["claude", 401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, "provider", "badKey"],
	["claude", 400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } }, "provider", "noCredit"],
	["claude", 529, { type: "error", error: { type: "overloaded_error", message: "x" } }, "busy", null],
])("%s: a refusal %i", async (provider, status, body, code, logged) => {
	reply(body, status);
	// the owner of the site reads more than the user
	await expect(ask(provider, [USER])).rejects.toMatchObject({ code, message: "" });
	expect(log.mock.calls.map(([line]) => line.split(": ").at(-1))).toEqual(logged ? [logged] : []);
});

test("each token is counted once, whatever the service puts together", async () => {
	reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }], usage: { input_tokens: 100, input_tokens_details: { cached_tokens: 60, cache_write_tokens: 30 }, output_tokens: 7, output_tokens_details: { reasoning_tokens: 5 } } });
	expect(await ask("openai", [USER])).toMatchObject({ provider: "openai", usage: [{ model: "gpt-6-luna", input: 10, cacheRead: 60, cacheWrite: 30, output: 7 }] });
	reply({ candidates: [{ content: { parts: [{ text: "ok" }] } }], usageMetadata: { promptTokenCount: 100, cachedContentTokenCount: 60, candidatesTokenCount: 4, thoughtsTokenCount: 3 } });
	expect((await ask("gemini", [USER])).usage).toEqual([{ model: "gemini-3.8-flash", input: 40, cacheRead: 60, cacheWrite: 0, output: 7 }]);
	const claude = { type: "message", role: "assistant", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" };
	reply({ ...claude, usage: { input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 30, output_tokens: 7, iterations: null } });
	expect((await ask("claude", [USER])).usage).toEqual([{ model: "claude-opus-5-6", input: 10, cacheRead: 60, cacheWrite: 30, output: 7 }]);
	// two models worked: both are paid
	reply({ ...claude, usage: { input_tokens: 412, output_tokens: 264, iterations: [{ type: "message", model: "claude-opus-5-6", input_tokens: 535, output_tokens: 0 }, { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 412, output_tokens: 264 }] } });
	expect((await ask("claude", [USER])).usage.map((u) => [u.model, u.input, u.output])).toEqual([["claude-opus-5-6", 535, 0], ["claude-opus-4-8", 412, 264]]);
});

test("an answer that was cut is paid too", async () => {
	reply({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [], usage: { input_tokens: 5, output_tokens: 16000 } });
	await expect(ask("openai", [USER])).rejects.toMatchObject({ code: "answerCut", provider: "openai", usage: [{ input: 5, output: 16000 }] });
});

test("the AI is chosen by the site", () => {
	use({});
	expect(siteAi()).toBeNull();
	use({ CHAT_CLAUDE_KEY: "c" });
	expect(siteAi()).toMatchObject({ id: "claude", model: "claude-opus-5-6", key: "c" });
	use({ CHAT_CLAUDE_KEY: "c", CHAT_OPENAI_KEY: "o" });
	expect(siteAi()).toMatchObject({ id: "openai", model: "gpt-6-luna", key: "o" });
	use({ CHAT_CLAUDE_KEY: "c", CHAT_OPENAI_KEY: "o", CHAT_MODEL: "claude-haiku-5-5" });
	expect(siteAi()).toMatchObject({ id: "claude", model: "claude-haiku-5-5", key: "c" });
	expect(log).not.toHaveBeenCalled();
	use({ CHAT_OPENAI_KEY: "o", CHAT_MODEL: "claude-haiku-5-5" });
	expect(siteAi()).toBeNull();
	use({ CHAT_OPENAI_KEY: "o", CHAT_MODEL: "luna" });
	expect(siteAi()).toBeNull();
	expect(log).toHaveBeenCalledTimes(2);
});

test("the page can't choose the model or the key", async () => {
	reply({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] });
	await ask("openai", [USER], { provider: "claude", key: "mine", model: "gpt-6.1-sol" });
	expect(sent().body.model).toBe("gpt-6-luna");
	expect(sent().headers.get("authorization")).toBe("Bearer k");
});

test.each([
	["openai", [{ type: "message", role: "system", content: [{ type: "output_text", text: "x" }] }]],
	["openai", [{ type: "message", role: "assistant", content: [{ type: "input_file", file_id: "f" }] }]],
	["openai", [{ type: "item_reference", id: "x" }]],
	["claude", [{ type: "document", source: { type: "file", file_id: "f" } }]],
	["gemini", { role: "model", parts: [{ fileData: { fileUri: "x" } }] }],
	["gemini", { role: "user", parts: [] }],
])("%s: only what a model gives can come back as its answer", async (provider, raw) => {
	reply({});
	await expect(ask(provider, [USER, { role: "assistant", raw }])).rejects.toMatchObject({ code: "invalidData" });
	expect(global.fetch).not.toHaveBeenCalled();
});

test("anything else than what the page sends is refused", async () => {
	for (const extra of [{ messages: [] }, { messages: [{ role: "system", text: "x" }] }, { tools: [{ ...TOOL, name: "a b" }] }]) {
		await expect(ask("openai", [USER], extra)).rejects.toMatchObject({ code: "invalidData" });
	}
});
