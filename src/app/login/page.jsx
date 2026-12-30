import { Suspense } from "react";
import { redirect } from "next/navigation";
import Login from "@/Components/Login/Login";
import { getCurrentUser } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";
import { safeNext } from "@/lib/redirect";

export default async function Page({ searchParams }) {
	// already signed in: go straight to the page that was asked for (or the app).
	// Checked against the database, so a session that is no longer accepted can sign in again.
	if (await getCurrentUser()) redirect(safeNext((await searchParams).next));

	return (
		// Login reads ?sign-in / ?sign-up
		<Suspense>
			<Login google={googleEnabled()} />
		</Suspense>
	);
}
