"use client";

import dynamic from "next/dynamic";
// with the route, so the header and the field show before the page loads
import "@/Components/field.css";

// client only: the page reads everything from the API, and needs the time zone of the browser
const Automations = dynamic(() => import("@/Components/Automations/Automations"), { ssr: false });

export default function Page() {
	return <Automations />;
}
