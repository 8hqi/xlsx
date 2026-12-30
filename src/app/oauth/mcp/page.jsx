import OauthReturn from "@/Components/Mcp/OauthReturn";

// Where the sign in page of an MCP server comes back, in its own window.
export const metadata = { robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
	return <OauthReturn />;
}
