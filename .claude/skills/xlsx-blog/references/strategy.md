# MCP Data Kit blog strategy

Read this before `plan` and `write`. Update the **Backlog** and **Log** whenever you validate,
publish or drop a topic, so the next session starts from current facts. Current slugs live in
`content-inventory.md` (regenerate it first).

## 1. Goal and theory

Organic visitors who open a tool. The tools are free and need no account, so the conversion is
**a tool used** (then an account, for saved structures, requests and automatic updates). A topic is
worth writing when:

1. **People search it**, checked on a live SERP, not guessed.
2. **An MCP Data Kit tool is the natural next step** for the reader, in the first paragraph.
3. **It doesn't compete with the tool landing.** Each tool page has its own landing text and
   keyword per language (`src/landing/content/<tool>.json`). The landing owns the head term; the
   blog owns the questions, problems, comparisons and how-tos around it, and links the landing.
4. **It strengthens a pillar**: 4–8 interlinked articles around one tool family beat isolated posts.

### Where the site stands (2026-12-30)

No article yet. The tool pages have landing sections and `/fr/…` `/ar/…` addresses with hreflang,
and so does the blog: articles at `/blog/<en>`, `/fr/blog/<fr>`, `/ar/blog/<ar>`, tied by
`translation_key` (hreflang + `x-default`, sitemap alternates), the list at `/blog`, `/fr/blog`,
`/ar/blog`, `<html lang>` from the address (built on 2026-12-30, uncommitted that day: check it is
deployed before an index sprint). No Search Console data in this skill yet. So:
1. First articles go to the pillars whose tools have the most search demand and the weakest
   competition in FR/AR (check live): Excel ↔ JSON and APIs.
2. Every article links its tool and the other articles at the reader's language address.
3. Measure before scaling: ask the user to connect Search Console (`seo-google`) after the first 3.

## 2. Markets and languages

| Language | Who | Notes |
|---|---|---|
| EN | Developers, analysts, no-code builders worldwide | Biggest demand, strongest competition (tool sites, Stack Overflow, vendor blogs). Win on precise how-tos and problems |
| FR | France, Belgium, Switzerland, Québec, Maghreb | Medium demand, weaker competition; vocabulary: tableur, classeur, RECHERCHEV, en-tête |
| AR | Maghreb, Egypt, Levant, Gulf | Weakest competition; mixed Arabic + Latin queries (see `arabic-seo.md`) |

Default: all three languages per topic. Ship fewer only for a topic with no demand in one
language (say so in the bundle `locales` and in the report).

## 3. Pillar map (pillar → tools → angles)

| Pillar id | Tools (link targets) | Landing keywords the blog must NOT target (EN) | Angles for articles |
|---|---|---|---|
| `excel-json` | `/excel-to-json`, `/json-structure`, `/visualizer` | excel to json converter, rename json keys, json visualizer | nested JSON, arrays from rows, dates and types, empty cells, CSV quirks, JSON vs CSV, JSON to Excel |
| `apis` | `/test-api`, `/api-to-excel` | online api tester, api to excel | send a sheet to an API row by row, pagination, CORS, auth headers, cURL, export API data for non-developers |
| `mcp-ai` | `/mcp`, `/excel-to-mcp`, `/mcp-server` | export mcp data to excel, excel to mcp server, excel mcp server for claude | what MCP is, Claude/ChatGPT with spreadsheets, privacy, MCP tools in bulk, automatic updates by e-mail |
| `data-cleaning` | `/combine`, `/compare`, `/excel-to-json` (clean, check) | combine excel files, compare two excel files | VLOOKUP without formulas, stacking monthly files, duplicates, leading zeros, phone formats, validation |
| `databases` | `/visualizer`, `/excel-to-json` (load into a database) | json visualizer | Excel to SQL, CREATE TABLE from a sheet, import into PostgreSQL/MySQL/SQLite, schema from JSON |
| `test-data` | `/fake-data` | fake data generator | test data for forms and APIs, Moroccan/French names and phones, nested fake JSON |

The landing keywords per language are in `content-inventory.md` (the "Tool and site pages" table).

## 4. Choosing what's next: scoring

`Score = Demand × Fit × Links ÷ Difficulty` (each 1–3; ≥ 6 is a good candidate)

| Factor | 1 | 2 | 3 |
|---|---|---|---|
| Demand (live SERP) | forums only, few results | tutorials and Q&A, some PAA | many guides, PAA, tools competing |
| Fit (an MCP Data Kit tool is the next step) | tangential | helpful context | the reader opens the tool to do it |
| Links (internal) | pillar has < 2 articles | 2–4 | 5+ and a tool that needs supporting articles |
| Difficulty | thin results, forums, machine-translated | mid (vendor blogs, Medium) | Microsoft, MDN, Stack Overflow top answer, big SaaS |

**Gates before scoring** (any "no" stops the topic):
- Demand ≥ 2 in at least one language.
- No article in that language on the intent, and not a tool landing's head term (`list_content.py --find`).
- The product claim is true today (`README.md`, landing content).

Tie-breakers: a pillar with fewer articles, then the Arabic opportunity, then a tool that no
article links yet.

## 5. Cadence and weekly loop

- **1 article a week** (three languages), more only if each gets its links and its index sprint.
- **Settling window: 28 days.** Don't judge or refresh a page within 28 days of publishing it.
- **Monday: refresh first** once Search Console data exists: pages at positions 5–20 with 20+
  impressions in 28 days, outside the settling window.
- **Mid-week:** write the top backlog item. **After deploy:** `index-sprint` the same day.
- **Monthly:** `audit`, re-score the backlog, one outreach asset (`link-building.md`).

## 6. KPIs per article (monthly)

| KPI | Source | Good at 90 days |
|---|---|---|
| Impressions per language | Search Console | growing month over month |
| Position of the focus keyword | Search Console | ≤ 15, then refresh to reach the top 5 |
| CTR | Search Console | ≥ 2% at positions 5–10, otherwise rewrite the title and excerpt |
| Clicks from the article to a tool | Analytics, if the user sets one up (none in the app on 2026-12-30) | any; compare pillars |
| Inbound in-text links | `audit` | ≥ 2 |
| Referring domains | `seo-backlinks` | ≥ 1 for pillar articles |

## 7. GEO (AI Overviews, ChatGPT, Perplexity)

- One-sentence answer in the first paragraph; self-contained H2 answers.
- Attribute facts in the sentence ("According to Microsoft's Excel specifications…").
- FAQ answers 40–60 words. The blog renders no JSON-LD (no Article or FAQPage schema): the FAQ
  is for readers and AI answers. Adding Article schema to `src/app/blog/[slug]/page.jsx` is an
  app change to suggest, not to do from this skill.

## 8. App gaps that limit the blog (check again before each `plan`)

| Gap | Effect | Fix (app change, ask the user) |
|---|---|---|
| No SEO title or meta description field | The H1 is the `<title>`; the excerpt is the description | Optional `seo_title` column, or keep titles ≤ 53 characters |
| No JSON-LD | No Article rich data | Article schema from title, dates, cover |
| No author shown | No E-E-A-T byline | An author name on the page, then `--author-email` |
| Renderer limits (`src/utils/markdown.js`) | No raw HTML, headings have no `id` (no `#anchor` links, no table of contents), no image caption element | Heading ids and a caption syntax in the renderer |
| No analytics | Can't measure clicks to tools | Ask the user |

Solved on 2026-12-30 (don't list them as gaps again): the versions of an article are tied by
`posts.translation_key` (the scaffold sets it to the topic), with hreflang + `x-default` in the page
metadata and the sitemap; each article has its language address (`/fr/blog/…`, `/ar/blog/…`) and
`<html lang>` follows it; the sitemap's `lastModified` is `updated_at`, so a refresh is signalled.

## 9. Backlog

Status values: `unvalidated` (an idea; `plan` checks it live), `validated` (SERP checked, date),
`queued` (the user's priority, `write next` takes the first), `writing`, `published`, `dropped`.

Keywords are drafts: confirm each on a live SERP and against the landing keywords before writing.

| # | Topic | Pillar / tool | EN / FR / AR keyword (draft) | Why | Status |
|---|---|---|---|---|---|
| 1 | Excel to nested JSON (group columns into objects, rows into lists; direction flipped: JSON → Excel isn't a product feature) | excel-json / `/excel-to-json`, `/json-structure` | convert nested json to excel / convertir un json imbriqué en excel / تحويل JSON متداخل إلى Excel | Common pain; most tools flatten badly. Check that the product does JSON → Excel for this case before writing | published 2027-01-01 (`excel-to-nested-json`) |
| 2 | Excel dates become numbers in JSON (serial dates, 1900 vs 1904) | excel-json / `/excel-to-json` | excel date to json / dates excel en nombre json / التاريخ في Excel يتحول إلى رقم | Stack Overflow-heavy SERP; the converter outputs `2024-03-01` | published 2027-01-01 (`excel-date-to-json`) |
| 3 | JSON vs CSV: which format to export your data | excel-json / `/excel-to-json` | json vs csv / json ou csv / الفرق بين JSON و CSV | Informational, strong in FR/AR; links JSON Lines and CSV exports | writing 2027-01-01 (`json-vs-csv`; migrated locally, not deployed) |
| 4 | Keep leading zeros and long IDs in CSV and Excel | data-cleaning / `/excel-to-json` | csv leading zeros / garder les zéros devant excel csv / الأصفار في بداية الرقم Excel | The CSV reader keeps `007` and `+212…` | published 2027-01-01 (`keep-leading-zeros-csv-excel`) |
| 5 | Send Excel data to a REST API, one request per row | apis / `/test-api` | send excel data to api / envoyer des données excel vers une api / إرسال بيانات Excel إلى API | Direct use of "one request per item" | published 2027-01-01 (`send-excel-data-to-api`) |
| 6 | Export paginated API data to Excel without code | apis / `/api-to-excel` | export api data to excel / exporter les données d'une api vers excel / تصدير بيانات API إلى Excel | Close to the landing keyword "api to excel": take the pagination question | published 2027-01-01 (`export-paginated-api-to-excel`) |
| 7 | CORS error when testing an API: what it means and how to get around it | apis / `/test-api` | cors error api test / erreur cors api / خطأ CORS | High demand; fit 2 (server send needs an account) | published 2027-01-01 (`cors-error-api-test`) |
| 8 | What is MCP (Model Context Protocol), explained with a spreadsheet | mcp-ai / `/mcp-server` | what is mcp / c'est quoi le protocole mcp / ما هو MCP | Fast-growing query; little FR/AR content | published 2027-01-01 (`what-is-mcp`) |
| 9 | Let Claude read and create Excel files with an MCP server | mcp-ai / `/mcp-server` | claude excel / utiliser claude avec excel / استخدام Claude مع Excel | Next to the landing "excel mcp server for claude": take the how-to | published 2027-01-01 (`use-claude-with-excel`) |
| 10 | VLOOKUP without formulas: join two sheets by a common column | data-cleaning / `/combine` | vlookup alternative / recherchev sans formule / بديل VLOOKUP | "Rapprocher" in combine; big FR demand for RECHERCHEV | published 2027-01-01 (`vlookup-without-formulas`) |
| 11 | Merge 12 monthly Excel files into one table | data-cleaning / `/combine` | merge multiple excel files into one / regrouper plusieurs fichiers excel en un seul / دمج عدة ملفات Excel في ملف واحد | Close to "combine excel files": check the SERP differs, otherwise drop | writing 2027-01-01 (`merge-monthly-excel-files`; migrated locally, not deployed) |
| 12 | Excel to SQL: generate CREATE TABLE and INSERT from a sheet | databases / `/visualizer`, `/excel-to-json` | excel to sql / convertir excel en sql / تحويل Excel إلى SQL | SQL generation for 4 databases | published 2027-01-01 (`excel-to-sql`) |
| 13 | Import an Excel file into PostgreSQL | databases / `/excel-to-json` | import excel into postgresql / importer un fichier excel dans postgresql / استيراد Excel إلى PostgreSQL | Check the "load into a database" claim in the converter first | writing 2027-01-01 (`import-excel-into-postgresql`; migrated locally, not deployed) |
| 14 | Test data with Moroccan and French names, phones and cities | test-data / `/fake-data` | fake moroccan data / générer des données de test / بيانات وهمية للاختبار بالعربية | Unique angle (Arabic and Moroccan data) | writing 2027-01-01 (`moroccan-test-data`; migrated locally, not deployed) |
| 15 | Find what changed between two versions of a spreadsheet | data-cleaning / `/compare` | find differences between two excel sheets / trouver les différences entre deux fichiers excel / إيجاد الفرق بين ملفين Excel | Close to "compare two excel files": check the SERP | writing 2027-01-01 (`excel-differences-two-versions`; migrated locally, not deployed) |
| 16 | Remove duplicate rows (whole row or chosen columns, case and spaces) | data-cleaning / `/excel-to-json` | remove duplicate rows in excel / supprimer les doublons dans excel / حذف التكرار في Excel | Microsoft-heavy EN SERP, weak AR | writing 2027-01-01 (`remove-duplicates-excel`; migrated locally, not deployed) |
| 17 | Validate Excel data before an import or an API send | data-cleaning / `/excel-to-json` | validate excel data before import / vérifier les données excel avant import / التحقق من صحة بيانات Excel قبل الاستيراد | Checks step; weak AR | writing 2027-01-01 (`validate-excel-data-before-import`; migrated locally, not deployed) |
| 18 | Call an MCP tool for each row of a file | mcp-ai / `/excel-to-mcp` | call an mcp tool for each row / appeler un outil MCP pour chaque ligne / تشغيل أداة MCP لكل صف | Thin, new demand: a support page for the tool | writing 2027-01-01 (`call-mcp-tool-for-each-row`; migrated locally, not deployed) |
| 19 | Mock JSON data for API testing | test-data / `/fake-data`, `/test-api` | mock json data for api testing / données json fictives / بيانات JSON وهمية لاختبار API | Hosted mock APIs dominate; angle = your own shape sent to your endpoint | writing 2027-01-01 (`mock-json-data-api-testing`; migrated locally, not deployed) |
| 20 | Scheduled Excel report by email from an MCP server | mcp-ai / `/mcp` | scheduled excel report by email / recevoir un fichier excel par email / إرسال تقرير Excel تلقائيا بالبريد | BI vendors dominate; MCP angle unique. Needs SMTP configured in production | writing 2027-01-01 (`scheduled-excel-report-email`; migrated locally, not deployed) |

## 10. Log

- 2026-12-30: skill created. No article yet; no Search Console access; localized tool pages with
  hreflang in progress. Backlog rows are all unvalidated.
- 2026-12-30: the blog got language addresses (`/fr/blog/…`, `/ar/blog/…`), `translation_key` and
  hreflang; the scaffold sets the key to the topic, the validator requires language addresses in
  links, and the "Also in" line became optional.
- 2026-12-31: 10 articles written in parallel by 5 agents (backlog 1, 2, 4–10, 12), all three
  languages, SERPs checked live; bundles, migrations `20270101100100`–`20270101101000` and tests
  created and applied to the local database, not committed or deployed. They cross-link each other
  (3–5 same-language links each). Unsplash: demo key, 50 requests/hour; run searches and picks
  centrally (one broad search serves several topics), never from parallel agents. Python here
  needs `SSL_CERT_FILE=/etc/ssl/cert.pem`. Gap found: the Visualizer's own .xlsx reader takes the
  first sheet only and turns dates into serials (articles route through Excel to JSON instead).
  Next: deploy, `index-sprint` each, then Search Console before writing more.
- 2027-01-01: the 10 articles are live in production. Index sprint: 30/30 pages 200 with lang/dir,
  own canonical, hreflang en/fr/ar + x-default, no noindex, titles OK; 30/30 wrong-language
  addresses 308 to the right one; 30/30 in the sitemap with alternates; robots allows /blog. Google
  URL Inspection handed to the user (3 days of ~10); IndexNow not set up (no key file). This
  machine's DNS didn't resolve the domain: checks ran with `curl --resolve` to the Cloudflare IP.
  Next check 2027-01-08 (indexed per language), KPI read 2027-01-29.
- 2027-01-01: batch 2, 10 more articles by 5 agents (backlog 3, 11, 13–20), migrations
  `20270102090100`–`20270102091000`, 420 blog tests pass, applied locally (20 rows per language,
  30 inbound paragraphs appended once each into batch-1 articles). Local page check not done: the
  user's dev server started redirecting every blog page to /ar (production fine with the same code).
  Product gaps the writers found: Fake data has no "Send to Test API" button; Excel to JSON can't
  write to PostgreSQL directly (script or CSV only; the direct write is in MCP to file); Combine
  can't rename a column; the Visualizer's .xlsx reader (batch 1 note). Check SMTP/AUTOMATION_KEY
  are set in production before promoting the scheduled-report article.
