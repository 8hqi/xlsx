import { cookies } from "next/headers";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";
import Navbar from "./Navbar";
import PublicHeader from "./PublicHeader";

// The app navbar for signed in users, a minimal header otherwise.
// onField: transparent, for the pages of field.css
export default async function SiteHeader({ onField = false }) {
	const session = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
	return session ? <Navbar username={session.username} onField={onField} /> : <PublicHeader onField={onField} />;
}
