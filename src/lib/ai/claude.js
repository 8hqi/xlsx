import Anthropic from "@anthropic-ai/sdk";
import { failure, statusCode } from "./http";

// Haiku has no model to fall back on when it declines, and does well with little thinking
const SETTINGS = {
	"claude-haiku-5-5": {},
	default: { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" },
};

const toMessages = (messages) => messages.map((m) => {
	if (m.role === "user") return { role: "user", content: m.text };
	// as it was given: the thinking blocks are checked
	if (m.role === "assistant") return { role: "assistant", content: m.raw };
	return { role: "user", content: m.results.map(({ id, text, error }) => ({ type: "tool_result", tool_use_id: id, content: text, ...(error && { is_error: true }) })) };
});

function translate(e) {
	if (e instanceof Anthropic.APIUserAbortError) return failure("aborted");
	if (e instanceof Anthropic.APIConnectionTimeoutError) return failure("timeout");
	if (e instanceof Anthropic.APIConnectionError) return failure("provider");
	if (!(e instanceof Anthropic.APIError)) return e;
	const message = String(e.error?.error?.message ?? "");
	// the service has no code of its own for these two
	if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(message)) return failure("noCredit", { message });
	if (e instanceof Anthropic.BadRequestError && /prompt is too long/i.test(message)) return failure("tooLong", { message });
	return failure(statusCode(e.status), { message });
}

// When a model declines and another one answers, each is paid at its own price, and `usage` itself only holds the last.
// The cached tokens are not in input_tokens.
const toUsage = (model, u) => {
	if (!u) return [];
	const attempts = (u.iterations ?? []).filter((i) => ["message", "fallback_message"].includes(i.type));
	return (attempts.length ? attempts : [u]).map((i) => ({
		model: i.model ?? model, input: i.input_tokens, cacheRead: i.cache_read_input_tokens ?? 0, cacheWrite: i.cache_creation_input_tokens ?? 0, output: i.output_tokens,
	}));
};

/** One answer of a Claude model. */
export async function askClaude({ key, model, system, messages, tools, signal, timeout }) {
	// authToken: only the key given here may be used, whatever the environment holds
	const client = new Anthropic({ apiKey: key, authToken: null, maxRetries: 0, timeout });
	let response;
	try {
		response = await client.beta.messages.create({
			model, max_tokens: 16000, system, messages: toMessages(messages),
			tools: tools.map(({ name, description, schema }) => ({ name, description, input_schema: schema })),
			output_config: { effort: "medium" },
			// the tools and the conversation so far are read again at each step
			cache_control: { type: "ephemeral" },
			...(SETTINGS[model] ?? SETTINGS.default),
		}, { signal });
	} catch (e) {
		throw translate(e);
	}
	const usage = toUsage(model, response.usage);
	if (response.stop_reason === "refusal") throw failure("refused", { usage });
	if (response.stop_reason === "max_tokens") throw failure("answerCut", { usage });
	return {
		usage,
		raw: response.content,
		calls: response.content.filter((b) => b.type === "tool_use").map(({ id, name, input }) => ({ id, name, args: input })),
		text: response.content.filter((b) => b.type === "text").map((b) => b.text).join(""),
	};
}
