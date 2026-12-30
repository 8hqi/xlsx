import ToolLanding, { toolMetadata } from "@/landing/ToolLanding";

export const generateMetadata = () => toolMetadata("/excel-to-json");

// the tool, then what it does, for the visitors who arrive from a search (src/landing)
export default function Layout({ children }) {
	return (
		<>
			{children}
			<ToolLanding path="/excel-to-json" />
		</>
	);
}
