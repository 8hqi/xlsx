// The AI services the chat of /mcp can use, with a key of the site. The first model of each is the default.
export const PROVIDERS = [
	{ id: "openai", name: "OpenAI", models: ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.1-sol"] },
	{ id: "claude", name: "Claude", models: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] },
	{ id: "gemini", name: "Gemini", models: ["gemini-3.8-flash", "gemini-3.5-flash-lite"] },
];

/** What can go wrong with an answer: codes of /api/chat, and "network" when it can't be reached. */
export const CHAT_ERRORS = [
	"signedOut", "tooManyRequests", "tooLong", "invalidData", "busy", "rejected", "refused",
	"answerCut", "empty", "timeout", "provider", "network",
];
