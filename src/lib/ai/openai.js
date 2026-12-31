import { failure, sendJson } from "./http";

const URL = "https://api.openai.com/v1/responses";

const toInput = (messages) => messages.flatMap((m) => {
	if (m.role === "user") return [{ role: "user", content: m.text }];
	// everything the model gave, its encrypted reasoning included
	if (m.role === "assistant") return m.raw;
	return m.results.map(({ id, text, error }) => ({ type: "function_call_output", call_id: id, output: error ? `Error: ${text}` : text }));
});

const errorCode = ({ status, body }) => {
	const code = body?.error?.code;
	if (code === "insufficient_quota") return "noCredit";
	if (code === "model_not_found") return "model";
	if (code === "context_length_exceeded") return "tooLong";
	return null;
};

// input_tokens holds the cached ones too, output_tokens the reasoning
const toUsage = (model, u) => {
	if (!u) return [];
	const { cached_tokens: cacheRead = 0, cache_write_tokens: cacheWrite = 0 } = u.input_tokens_details ?? {};
	return [{ model, input: u.input_tokens - cacheRead - cacheWrite, cacheRead, cacheWrite, output: u.output_tokens }];
};

/** One answer of an OpenAI model, with the Responses API. Nothing is stored there. */
export async function askOpenai({ key, model, system, messages, tools, signal }) {
	const body = await sendJson(URL, {
		headers: { Authorization: `Bearer ${key}` }, signal, errorCode,
		body: {
			model, instructions: system, input: toInput(messages), store: false, max_output_tokens: 16000,
			// the schemas come from MCP servers: few follow the rules of the strict mode
			tools: tools.map(({ name, description, schema }) => ({ type: "function", name, description, parameters: schema, strict: false })),
		},
	});
	const usage = toUsage(model, body.usage);
	if (body.status === "incomplete") throw failure(body.incomplete_details?.reason === "content_filter" ? "refused" : "answerCut", { usage });
	if (body.status === "failed") throw failure("provider", { message: body.error?.message ?? "", usage });
	const raw = Array.isArray(body.output) ? body.output : [];
	const parts = raw.filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
	const refusal = parts.find((p) => p.type === "refusal");
	if (refusal) throw failure("refused", { message: refusal.refusal, usage });
	const calls = raw.filter((item) => item.type === "function_call").map((item) => {
		let args;
		try {
			args = JSON.parse(item.arguments || "{}");
		} catch {
			// left out: the page tells the model
		}
		return { id: item.call_id, name: item.name, args };
	});
	return { raw, calls, usage, text: parts.filter((p) => p.type === "output_text").map((p) => p.text).join("\n") };
}
