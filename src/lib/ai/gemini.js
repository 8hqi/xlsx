import { failure, sendJson } from "./http";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
// some calls have no id: this one is only for the page
const LOCAL = "local:";
const REFUSED = ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"];

const toContents = (messages) => messages.map((m) => {
	if (m.role === "user") return { role: "user", parts: [{ text: m.text }] };
	// as it was given: it holds the signatures of the thoughts
	if (m.role === "assistant") return m.raw;
	return {
		role: "user",
		parts: m.results.map(({ id, name, text, error }) => ({
			functionResponse: { ...(!id.startsWith(LOCAL) && { id }), name, response: error ? { error: text } : { result: text } },
		})),
	};
});

const errorCode = ({ body }) => (body?.error?.details?.some?.((d) => d.reason === "API_KEY_INVALID") ? "badKey" : null);

// promptTokenCount holds the cached ones too; the thoughts are apart, and paid as output
const toUsage = (model, u) => {
	if (!u) return [];
	const { promptTokenCount = 0, toolUsePromptTokenCount = 0, cachedContentTokenCount: cacheRead = 0, candidatesTokenCount = 0, thoughtsTokenCount = 0 } = u;
	return [{ model, input: promptTokenCount + toolUsePromptTokenCount - cacheRead, cacheRead, cacheWrite: 0, output: candidatesTokenCount + thoughtsTokenCount }];
};

/** One answer of a Gemini model. */
export async function askGemini({ key, model, system, messages, tools, signal }) {
	const body = await sendJson(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
		headers: { "x-goog-api-key": key }, signal, errorCode,
		body: {
			systemInstruction: { parts: [{ text: system }] },
			contents: toContents(messages),
			tools: [{ functionDeclarations: tools.map(({ name, description, schema }) => ({ name, description, parametersJsonSchema: schema })) }],
			generationConfig: { maxOutputTokens: 16000 },
		},
	});
	const usage = toUsage(model, body.usageMetadata);
	if (body.promptFeedback?.blockReason) throw failure("refused", { usage });
	const [candidate] = body.candidates ?? [];
	if (REFUSED.includes(candidate?.finishReason)) throw failure("refused", { usage });
	if (candidate?.finishReason === "MAX_TOKENS") throw failure("answerCut", { usage });
	const parts = candidate?.content?.parts ?? [];
	return {
		usage,
		raw: { ...candidate?.content, role: "model", parts },
		calls: parts.filter((p) => p.functionCall).map(({ functionCall: { id, name, args } }, i) => ({ id: id || `${LOCAL}${i}`, name, args: args ?? {} })),
		text: parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join(""),
	};
}
