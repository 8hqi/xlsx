import { headers } from "next/headers";
import { siteOrigin } from "@/lib/origin";
import McpServer from "@/Components/McpServer/McpServer";

export default async function Page() {
	return <McpServer origin={siteOrigin(await headers())} />;
}
