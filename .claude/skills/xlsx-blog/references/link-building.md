# Links: internal rules and backlink plan

## Part 1: internal links (every article)

The blog exists to send readers to the tools. Internal links tell Google which page owns which
query: the **tool landing owns the head term** ("excel to json converter"), the articles own the
questions around it and point at the tool.

**Every internal link uses the language address of the article it sits in** (the validator checks):

| In a… | Articles | Tools | Home, blog list |
|---|---|---|---|
| English article | `/blog/<slug>` | `/excel-to-json` | `/`, `/blog` |
| French article | `/fr/blog/<slug>` | `/fr/excel-to-json` | `/fr`, `/fr/blog` |
| Arabic article | `/ar/blog/<slug>` | `/ar/excel-to-json` | `/ar`, `/ar/blog` |

A wrong address still works (it redirects 308), but it's a wasted hop for crawlers and an internal
link to a redirect: the validator makes it an ERROR (a bare tool path in a FR/AR article, an article
at another language's address, a slug that doesn't exist).

### Out of the new article
| Link | Count | Rule |
|---|---|---|
| Main tool (`bundle.tool`) | 1 in the first paragraph, 1 in the closing CTA | At the reader's language address: `/fr/excel-to-json`, `/ar/excel-to-json`; anchor = what the tool does ("convertir un fichier Excel en JSON"), not "MCP Data Kit" |
| Related tools | 1–2 | Where the reader needs them (`/visualizer` after the JSON, `/test-api` before an API), language-prefixed like the main tool |
| Articles | 3–8 distinct, same language | Once 3 exist in that language, at their address (`/fr/blog/<slug>` from French). Spread across sections |
| "Also in" line | optional, 1 per other language | A reader convenience only: hreflang already ties the versions (shared `translation_key`). When present, each at its own address: `[Français](/fr/blog/<fr-slug>) · [العربية](/ar/blog/<ar-slug>)` |
| External sources | as needed | Primary sources (Microsoft Support, RFCs, MDN, the MCP spec, API docs); they open in a new tab by themselves |

### Into the new article
- `inbound_links` (1–2): a one-sentence "next step" paragraph appended to older articles in the
  same language whose readers would want this page, linking the new article at that language's
  address (`/fr/blog/<new-fr-slug>` into a French article). The migration appends it once.
- Tool landings can't receive links from a migration (they're code: `src/landing/content/<tool>.json`).
  When a pillar has 3+ articles, suggest to the user a "Guides" list on the tool landing; it's an
  app change, not part of `write`.
- The lists `/blog`, `/fr/blog`, `/ar/blog` link every published article (that language's first).

### Anchors
- Describe the target in the reader's language: "flatten nested JSON into Excel columns",
  « aplatir un JSON imbriqué en colonnes Excel », «تحويل JSON متداخل إلى أعمدة في Excel».
- Vary the anchors pointing at the same page across articles.
- Never "click here", « ici », «هنا», "this article", or a bare URL.
- Don't link an article in another language from the body (except the optional "Also in" line).

### Hygiene (`audit`)
- Every article has ≥ 2 in-text inbound links within 90 days (add them through refreshes).
- Every tool is linked by at least one article per language once its pillar has articles.
- A pillar with fewer than 3 articles is a priority for `plan`.

## Part 2: backlinks (off-site)

Developer tools earn links when they're useful and cited where developers ask questions. Relevance
over volume. Use `seo-backlinks` (free sources: Moz, Bing Webmaster Tools, Common Crawl) to measure
the profile and find gaps; **ask the user before any paid tool**.

Every target below is a candidate: check it's active, relevant and free (or approved) first, and
record results in the tracker.

### Tier 1: listings (one-time)
- Tool directories: AlternativeTo (as an alternative to online Excel-to-JSON converters, Postman
  for quick tests, Mockaroo for fake data), Product Hunt (plan a launch day), SaaSHub,
  There's An AI For That / MCP directories for the MCP server (glama.ai, mcp.so, the official
  MCP servers list if it accepts community entries).
- GitHub "awesome" lists where a free browser tool fits (awesome-json, awesome-mcp-servers); read
  each list's contribution rules.

### Tier 2: answers and communities (weekly, small)
- Stack Overflow / Super User, Reddit (r/excel, r/dataengineering, r/learnprogramming), and
  Arabic/French developer communities: answer the question fully in the post; link the tool or
  article only when it is the answer. No link-only answers.
- Dev.to / Hashnode / Medium cross-posts of the best tutorials, with a canonical link to the
  original article.

### Tier 3: linkable assets
| Asset | Pillar | Why it earns links |
|---|---|---|
| Sample files pack (messy Excel, nested JSON, CSV with leading zeros) with the expected output | Excel ↔ JSON | Tutorials and courses need test files |
| "Excel date serial numbers to ISO dates" reference table and explainer | Excel ↔ JSON | Cited in Stack Overflow answers |
| Public test APIs list, checked monthly, with CORS behaviour | APIs | Developers bookmark and share it |
| MCP for spreadsheets: what an assistant can and can't do with your files (method shown) | MCP | Little neutral content on MCP and Excel |
| Arabic glossary of data terms (JSON, API, schema…) | all | Few Arabic references exist; teachers link them |

Rules: data must be real with its method shown; downloadable files must exist (`public/`).

### Etiquette
- No paid links, no link exchanges at scale, no PBNs (Google spam policies).
- Max ~10 outreach messages a week; personalize each; follow up once.

### Tracker

| Date | Target | Type | Asset/page | Status | Link live? |
|---|---|---|---|---|---|
| — | — | — | — | — | — |
