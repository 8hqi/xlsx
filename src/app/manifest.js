const icon = (size, purpose) => ({ src: `/icons/${purpose}-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });

/** What a phone or a computer needs to install the site as an app. */
export default function manifest() {
	return {
		id: "/",
		name: "MCP Data Kit: Excel, JSON, API and MCP tools",
		short_name: "MCP Data Kit",
		description: "Convert, clean, check, combine and compare spreadsheets. Your files stay on your device.",
		start_url: "/excel-to-json",
		scope: "/",
		display: "standalone",
		background_color: "#b7c4ff",
		theme_color: "#b7c4ff",
		categories: ["productivity", "utilities"],
		icons: [icon(192, "any"), icon(512, "any"), icon(192, "maskable"), icon(512, "maskable")],
		shortcuts: [
			{ name: "Excel to JSON", url: "/excel-to-json" },
			{ name: "Combine files", url: "/combine" },
			{ name: "Compare files", url: "/compare" },
		],
	};
}
