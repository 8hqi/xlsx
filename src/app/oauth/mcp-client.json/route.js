import { NextResponse } from "next/server";
import { siteOrigin } from "@/lib/origin";
import { clientDocument } from "@/utils/mcp/oauth";

// What this site says about itself to the authorization servers of MCP servers ("Client ID Metadata Document"):
// its name, and the only page they may send a code to. Its own address is the client id.
// Not cached: it is made from the headers of the request when APP_URL is not set.
export const dynamic = "force-dynamic";

export function GET(request) {
	return NextResponse.json(clientDocument(siteOrigin(request.headers)), { headers: { "Cache-Control": "no-store" } });
}
