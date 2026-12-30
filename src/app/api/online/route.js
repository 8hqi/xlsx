import { NextResponse } from "next/server";
import { googleEnabled } from "@/lib/google";

export const dynamic = "force-dynamic";

// GET -> the online destinations this site is set up for
export function GET() {
	return NextResponse.json({ google: googleEnabled() });
}
