import { cookies } from "next/headers";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";
import Navbar from "./Navbar";

// The app navbar for the pages outside the tools (support, not found).
// onField: transparent, for the pages of field.css
export default async function SiteHeader({ onField = false }) {
	const session = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
	return <Navbar username={session?.username} onField={onField} />;
}
