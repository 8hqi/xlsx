import SiteHeader from "@/Components/SiteHeader";
import Offline from "@/Components/Offline";

// shown by the installed app when a page that needs a connection is opened without one (public/sw.js)
export const metadata = { robots: { index: false } };

export default function Page() {
	return (
		<>
			<SiteHeader onField />
			<Offline />
		</>
	);
}
