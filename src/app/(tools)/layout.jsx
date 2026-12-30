import { getCurrentUser } from "@/lib/auth";
import Navbar from "@/Components/Navbar";
import { SignedInProvider } from "@/Components/SignedIn";

// The tools are open to everyone. An account is only needed to save structures and requests,
// and to send requests from the server; those API routes check the user themselves.
export default async function ToolsLayout({ children }) {
	const user = await getCurrentUser();

	return (
		<SignedInProvider value={Boolean(user)}>
			<Navbar username={user?.username} />
			{children}
		</SignedInProvider>
	);
}
