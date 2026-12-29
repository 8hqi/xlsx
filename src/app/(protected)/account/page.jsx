"use client";

import dynamic from "next/dynamic";
// with the route, so the header and the field show before the page loads
import "@/Components/field.css";

// client only: the page reads the account from the API
const Account = dynamic(() => import("@/Components/Account/Account"), { ssr: false });

export default function Page() {
	return <Account />;
}
