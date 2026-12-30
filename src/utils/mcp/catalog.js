// Official online MCP servers whose tools give lists worth putting in a table.
// Each address comes from the documentation of its service (docs) and was checked with
//   node scripts/check-mcp-catalog.mjs --docs
// which says what no longer matches: run it from time to time, then change the entries and CHECKED_ON.
//
// signIn: "none"; "oauth"; "key" when the service only gives access to a key made in its settings, or signs in
//         only from sites that it, or an administrator, has approved
// via:    "browser", or "server" when the service refuses requests from web pages: an MCP Data Kit account is then needed
// ownApp: the user must create an OAuth application in the service first
// region: another address of the same service, for accounts kept there
// Descriptions: mcp.catalog.about.<service> in the locales.

export const CHECKED_ON = "2026-12-30";

export const CATEGORIES = ["projects", "content", "customers", "money", "analytics", "development"];

const entry = (category, service, name, url, docs, { signIn = "oauth", via = "browser", region, ...rest } = {}) => ({
	id: region ? `${service}-${region}` : service,
	service, name, url, docs, category, signIn, via, ...(region && { region }), ...rest, checkedOn: CHECKED_ON,
});

const AMPLITUDE = "https://amplitude.com/docs/amplitude-ai/amplitude-mcp";
const MIXPANEL = "https://docs.mixpanel.com/docs/mcp";
const INTERCOM = "https://developers.intercom.com/docs/guides/mcp";

export const CATALOG = [
	entry("projects", "linear", "Linear", "https://mcp.linear.app/mcp", "https://linear.app/docs/mcp"),
	entry("projects", "asana", "Asana", "https://mcp.asana.com/v2/mcp", "https://developers.asana.com/docs/integrating-with-asanas-mcp-server", { via: "server", ownApp: true }),
	entry("projects", "monday", "monday.com", "https://mcp.monday.com/mcp", "https://developer.monday.com/api-reference/docs/integrate-with-monday-mcp", { via: "server" }),
	entry("projects", "clickup", "ClickUp", "https://mcp.clickup.com/mcp", "https://developer.clickup.com/docs/connect-an-ai-assistant-to-clickups-mcp-server"),
	// without tools=all, the server only shows two tools that find and run the others
	entry("projects", "atlassian", "Jira, Confluence", "https://mcp.atlassian.com/v2/mcp?tools=all", "https://support.atlassian.com/atlassian-ai-gateway/docs/get-started-with-the-atlassian-remote-mcp-server/", { signIn: "key", via: "server" }),
	entry("projects", "todoist", "Todoist", "https://ai.todoist.net/mcp", "https://developer.todoist.com/api/v1/", { via: "server" }),

	entry("content", "notion", "Notion", "https://mcp.notion.com/mcp", "https://developers.notion.com/guides/mcp/get-started-with-mcp"),
	// its sign in may refuse the client document that oauth.js prefers (support.airtable.com, "invalid client_id")
	entry("content", "airtable", "Airtable", "https://mcp.airtable.com/mcp", "https://airtable.com/developers/agents/mcp/getting-started", { signIn: "key", via: "server" }),
	entry("content", "webflow", "Webflow", "https://mcp.webflow.com/mcp", "https://developers.webflow.com/mcp/reference/getting-started", { via: "server" }),
	entry("content", "mslearn", "Microsoft Learn", "https://learn.microsoft.com/api/mcp", "https://learn.microsoft.com/en-us/training/support/mcp", { signIn: "none" }),

	entry("customers", "hubspot", "HubSpot", "https://mcp.hubspot.com", "https://developers.hubspot.com/docs/apps/developer-platform/build-apps/integrate-with-the-remote-hubspot-mcp-server", { via: "server", ownApp: true }),
	entry("customers", "attio", "Attio", "https://mcp.attio.com/mcp", "https://docs.attio.com/mcp/overview"),
	entry("customers", "close", "Close", "https://mcp.close.com/mcp", "https://developer.close.com/mcp", { via: "server" }),
	entry("customers", "intercom", "Intercom", "https://mcp.intercom.com/mcp", INTERCOM, { signIn: "key" }),
	entry("customers", "intercom", "Intercom", "https://mcp.eu.intercom.com/mcp", INTERCOM, { signIn: "key", region: "eu" }),
	entry("customers", "klaviyo", "Klaviyo", "https://mcp.klaviyo.com/mcp", "https://developers.klaviyo.com/en/docs/connect_to_the_klaviyo_mcp_server"),
	entry("customers", "brevo", "Brevo", "https://mcp.brevo.com/v1/brevo/mcp", "https://developers.brevo.com/docs/mcp-protocol", { via: "server" }),
	entry("customers", "calendly", "Calendly", "https://mcp.calendly.com", "https://developer.calendly.com/docs/mcp/calendly-mcp-server", { via: "server" }),

	entry("money", "stripe", "Stripe", "https://mcp.stripe.com", "https://docs.stripe.com/mcp", { via: "server" }),
	entry("money", "mercury", "Mercury", "https://mcp.mercury.com/mcp", "https://docs.mercury.com/docs/connecting-mercury-mcp"),

	entry("analytics", "posthog", "PostHog", "https://mcp.posthog.com/mcp", "https://posthog.com/docs/model-context-protocol", { via: "server" }),
	entry("analytics", "amplitude", "Amplitude", "https://mcp.amplitude.com/mcp", AMPLITUDE),
	entry("analytics", "amplitude", "Amplitude", "https://mcp.eu.amplitude.com/mcp", AMPLITUDE, { region: "eu" }),
	entry("analytics", "mixpanel", "Mixpanel", "https://mcp.mixpanel.com/mcp", MIXPANEL),
	entry("analytics", "mixpanel", "Mixpanel", "https://mcp-eu.mixpanel.com/mcp", MIXPANEL, { region: "eu" }),

	entry("development", "github", "GitHub", "https://api.githubcopilot.com/mcp/", "https://github.com/github/github-mcp-server", { signIn: "key" }),
	entry("development", "gitlab", "GitLab", "https://gitlab.com/api/v4/mcp", "https://docs.gitlab.com/user/model_context_protocol/mcp_server/", { via: "server" }),
	entry("development", "sentry", "Sentry", "https://mcp.sentry.dev/mcp", "https://mcp.sentry.dev/", { via: "server" }),
	entry("development", "supabase", "Supabase", "https://mcp.supabase.com/mcp", "https://supabase.com/docs/guides/ai-tools/mcp", { via: "server" }),
	entry("development", "neon", "Neon", "https://mcp.neon.tech/mcp", "https://neon.com/docs/ai/neon-mcp-server", { via: "server" }),
	entry("development", "planetscale", "PlanetScale", "https://mcp.pscale.dev/mcp/planetscale", "https://planetscale.com/docs/mcp-server", { via: "server" }),
];

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/**
 * The entries whose name or description holds every word of the search, by category.
 * @param {(entry) => string} about the description, in the language of the page
 * @returns {{ category: string, entries: object[] }[]} without the empty ones
 */
export function searchCatalog(search, about) {
	const words = plain(search).split(/\s+/).filter(Boolean);
	const found = CATALOG.filter((e) => {
		const text = plain(`${e.name} ${about(e)}`);
		return words.every((word) => text.includes(word));
	});
	return CATEGORIES.map((category) => ({ category, entries: found.filter((e) => e.category === category) })).filter(({ entries }) => entries.length);
}
