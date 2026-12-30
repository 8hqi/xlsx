import Link from "next/link";
import { headers } from "next/headers";
import { siteOrigin } from "@/lib/origin";
import { createI18n } from "@/i18n";
import { CONTENT } from "./content";
import { localeAlternates, localePath } from "./locales";
import { addressLanguage, pageLanguage } from "./pageLanguage";
import { TOOLS, toolName } from "./tools";
import "./landing.css";

const OG_LOCALES = { en: "en_US", fr: "fr_FR", ar: "ar_AR" };

const textsFor = (path, lang) => CONTENT[path]?.[lang] ?? CONTENT[path].en;

/** The title, description and addresses of a tool page, in its language. */
export async function toolMetadata(path) {
	const page = await pageLanguage();
	const c = textsFor(path, page.lang);
	const address = addressLanguage(page);
	return {
		title: { absolute: c.title },
		description: c.description,
		alternates: localeAlternates(path, address),
		openGraph: { title: c.title, description: c.description, url: localePath(path, address), locale: OG_LOCALES[page.lang] },
	};
}

// what search engines read about the tool: a free web application, and where it sits in the site
const structuredData = (path, lang, c, t, home, origin) => ({
	"@context": "https://schema.org",
	"@graph": [
		{
			"@type": "WebApplication",
			name: t(TOOLS[path].key),
			description: c.description,
			url: origin + localePath(path, lang),
			applicationCategory: "DeveloperApplication",
			operatingSystem: "Any (web browser)",
			browserRequirements: "Requires JavaScript",
			inLanguage: lang,
			isAccessibleForFree: true,
			offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
		},
		{
			"@type": "BreadcrumbList",
			itemListElement: [
				{ "@type": "ListItem", position: 1, name: home, item: origin + localePath("/", lang) },
				{ "@type": "ListItem", position: 2, name: t(TOOLS[path].key), item: origin + localePath(path, lang) },
			],
		},
	],
});

const Glyph = ({ parts }) => (
	<span className="landing__glyph" aria-hidden="true" dir="ltr">
		{parts.map((part, i) => <span key={i} className={i === 1 ? "landing__glyph-op" : "landing__glyph-cell"}>{part}</span>)}
	</span>
);

/** Under the tool: what it does, how to use it, examples, questions and the tools next to it. Rendered on the server. */
export default async function ToolLanding({ path }) {
	const page = await pageLanguage();
	const lang = page.lang;
	const address = addressLanguage(page);
	const i18n = createI18n(lang);
	const t = i18n.t.bind(i18n);
	const c = textsFor(path, lang);
	const json = structuredData(path, address, c, t, t("nav.home"), siteOrigin(await headers()));

	return (
		<section className="landing" aria-labelledby="landing-title">
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(json).replace(/</g, "\\u003c") }} />

			<div className="landing__head">
				<Glyph parts={TOOLS[path].glyph} />
				<h2 id="landing-title" className="landing__title">{c.heading}</h2>
				{c.intro.map((p, i) => <p key={i} className="landing__intro">{p}</p>)}
				<a href="#" className="landing__open">{t("landing.open")}</a>
			</div>

			<section className="landing__block" aria-labelledby="landing-steps">
				<h3 id="landing-steps" className="landing__label">{t("landing.steps")}</h3>
				<ol className="landing__steps">
					{c.steps.map((s, i) => (
						<li key={i}>
							<span className="landing__step-n" aria-hidden="true">{i + 1}</span>
							<h4>{s.title}</h4>
							<p>{s.text}</p>
						</li>
					))}
				</ol>
			</section>

			<section className="landing__block" aria-labelledby="landing-features">
				<h3 id="landing-features" className="landing__label">{t("landing.features")}</h3>
				<ul className="landing__features">
					{c.features.map((f, i) => <li key={i}><h4>{f.title}</h4><p>{f.text}</p></li>)}
				</ul>
			</section>

			<section className="landing__block" aria-labelledby="landing-uses">
				<h3 id="landing-uses" className="landing__label">{t("landing.uses")}</h3>
				<ul className="landing__uses">
					{c.uses.map((u, i) => <li key={i}><h4>{u.title}</h4><p>{u.text}</p></li>)}
				</ul>
			</section>

			<section className="landing__block" aria-labelledby="landing-questions">
				<h3 id="landing-questions" className="landing__label">{t("landing.questions")}</h3>
				<div className="landing__questions">
					{c.questions.map((q, i) => <div key={i}><h4>{q.q}</h4><p>{q.a}</p></div>)}
				</div>
			</section>

			<nav className="landing__block" aria-labelledby="landing-related">
				<h3 id="landing-related" className="landing__label">{t("landing.related")}</h3>
				<ul className="landing__related">
					{TOOLS[path].related.map((to) => (
						<li key={to}>
							<Link href={localePath(to, address)} className="landing__card">
								<Glyph parts={TOOLS[to].glyph} />
								<span className="landing__card-title">{t(TOOLS[to].key)}</span>
								<span className="landing__card-text">{t(`nav.desc.${toolName(TOOLS[to].key)}`)}</span>
							</Link>
						</li>
					))}
				</ul>
			</nav>
		</section>
	);
}
