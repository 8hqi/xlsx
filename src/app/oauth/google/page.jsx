import OauthReturn from "@/Components/Mcp/OauthReturn";

// Where the consent page of Google comes back, in its own window (Google Sheets, on /mcp).
export const metadata = { robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
	return <OauthReturn />;
}
