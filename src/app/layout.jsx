import { headers } from "next/headers";
import { BOOTSTRAP_CSS, languageDir } from "@/i18n/settings";
import { pageLanguage } from "@/landing/pageLanguage";
import { siteOrigin } from "@/lib/origin";
import Providers from "./providers";
import "./globals.css";

// the pages without their own (sign in, account, admin) keep these; the home page and the tools set theirs
export async function generateMetadata() {
	return {
		metadataBase: new URL(siteOrigin(await headers())),
		title: "MCP Data Kit: Excel, JSON, API and MCP tools",
		description: "Free tools to convert Excel to JSON, reshape JSON, test APIs, compare and combine spreadsheets, and connect them to MCP servers.",
		applicationName: "MCP Data Kit",
		appleWebApp: { capable: true, title: "MCP Data Kit" },
		openGraph: { siteName: "MCP Data Kit", type: "website" },
	};
}

// color of the bar of the phone around the page
export const viewport = { themeColor: "#b7c4ff" };

export default async function RootLayout({ children }) {
	// /fr/... and /ar/... name it (src/middleware.js); elsewhere the visitor's choice or their browser's languages
	const { lang } = await pageLanguage();
	const dir = languageDir(lang);

	return (
		// lang and dir are updated in the browser when the language changes
		<html lang={lang} dir={dir} suppressHydrationWarning>
			<head>
				<link rel="preconnect" href="https://fonts.googleapis.com" />
				<link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
				{/* eslint-disable-next-line @next/next/no-page-custom-font */}
				<link
					rel="stylesheet"
					href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap"
				/>
				{/* swapped for bootstrap.rtl.min.css by src/i18n for right-to-left languages */}
				<link
					id="bootstrap-css"
					rel="stylesheet"
					href={BOOTSTRAP_CSS[dir].href}
					integrity={BOOTSTRAP_CSS[dir].integrity}
					crossOrigin="anonymous"
				/>
				<script type="module" src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.esm.js" async />
				<script noModule src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.js" async />
			</head>
			<body>
				<Providers lang={lang}>{children}</Providers>
			</body>
		</html>
	);
}
