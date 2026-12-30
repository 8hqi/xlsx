---
name: xlsx-blog
description: Plans, writes and ships the MCP Data Kit web app's multilingual SEO blog articles (English, French, Arabic) end to end. It picks a topic with search demand that doesn't compete with existing articles or the tool landing pages, writes all three languages natively with sourced facts, adds Unsplash images and internal links to the tools (Excel to JSON, test API, combine, compare, MCP...), builds the JSON bundle in content/blog/, generates the Prisma migration that publishes it and its Jest test, and runs the indexing sprint after deploy. It also owns the blog strategy (pillar map, cadence, refreshes, Arabic SEO, backlinks). Use it whenever the user wants a blog post or article for the MCP Data Kit site, more organic traffic or SEO content, the next topic, a refresh of an article, internal links, getting pages indexed, or the content plan, even if they only say "write me a blog", "an article like the others", "bring traffic" or "what should we publish next".
---

# MCP Data Kit blog

MCP Data Kit is a set of free browser tools for spreadsheets, JSON, APIs and MCP (Excel to JSON, JSON
structure, test API, API to Excel, combine, compare, fake data, visualizer, MCP to file, Excel to
MCP, MCP Data Kit as an MCP server, automatic updates), in English, French and Arabic. Files are read in the
browser and never uploaded; that privacy line is part of every pitch.

Each article is **one row of the `posts` table per language**, each with its own slug, served at
the address of its language: `/blog/<slug>` in English, `/fr/blog/<slug>`, `/ar/blog/<slug>`
(`postPath` in `src/utils/blog.js`). The rows of one article share `translation_key` = the bundle's
topic, so each page names the others with hreflang (plus `x-default` = the English one), the sitemap
lists them as alternates, and a wrong-language address redirects (308) to the right one. The list is
at `/blog`, `/fr/blog`, `/ar/blog`, and `<html lang>` follows the address. Articles ship as data:
a bundle `content/blog/<topic>.json`, a generated migration
`prisma/migrations/<timestamp>_blog_<topic>/migration.sql` that upserts the rows, and a generated
test `src/content/blog/<topic>.test.js`. The migration reaches production through
`prisma migrate deploy`, which the Docker image runs at start-up. Don't write articles in the admin
screen (`/admin/blog`): the next refresh migration would overwrite what was typed there.

## Commands

| Command | What it does |
|---|---|
| `plan` | Proposes the next 4–8 articles from the strategy, plus any refreshes due first |
| `write <topic or "next">` | The full article workflow below, ending with tested files that are not committed |
| `refresh <topic>` | Improves an existing article; ships as a new `_update` migration |
| `index-sprint <topic>` | Post-deploy indexing checklist and submissions |
| `audit` | Scorecard: articles without inbound links, missing languages, tools no article links, images |

If the user just says "write a blog" or "bring traffic", run `plan` briefly, recommend the top
item, and continue with `write` unless they want to choose.

## Always start here

1. `python3 .claude/skills/xlsx-blog/scripts/list_content.py --live <origin>` (or with `APP_URL`
   set, just `--live`) regenerates `references/content-inventory.md`: every article with its
   language, slug and focus keyword, the tool pages and **their own landing keywords** (the blog
   must not target those), used photos, and what's live. Articles written in the admin screen exist
   only in the database, so they show up only with `--live`. Never rely on memory for slugs.
2. Read `references/strategy.md` (what to publish and why) and `references/bundle-schema.md` (the
   bundle, and what the Markdown renderer does and doesn't support).
3. Product claims come from the code and copy, not from memory: `README.md` (feature list),
   `src/landing/content/<tool>.json` (each tool's landing text per language) and
   `src/i18n/locales/*.json`. Commit or push only when the user asks.

There's no house voice file yet. On the first `write`, build `references/voice.md` once with
`ecc:brand-voice` from `src/i18n/locales/{en,fr,ar}.json` (the `home`, `nav.desc` and tool
sections) and `src/landing/content/*.json`, then reuse it.

## `write`: the workflow

Each step names the skill to lean on; load it when the step needs it. Exact commands, gates and
failure handling are in `references/workflow.md`: read it on the first `write` of a session.

1. **Choose the topic** (`seo-cluster` SERP-overlap rule, `seo-sxo` to read SERPs backwards). For
   `next`, take the first `queued` row of the backlog in `strategy.md`, otherwise the top `plan`
   item, or check the user's topic. Run `list_content.py --find "<term>"` for each language's
   phrase. A hit on an article with the same intent means refresh instead. A hit on a **tool
   landing** means the tool page owns the head term: the article takes a question or a narrower
   intent ("how to convert nested JSON to Excel") and links the tool. Check demand with live
   searches (WebSearch). Note what the top 5 cover and what they miss.
2. **Set keywords per language** (`references/arabic-seo.md`): the phrase people really type,
   which is often not a translation. Arabic tech queries mix Arabic and Latin words ("تحويل ملف
   Excel إلى JSON"). Pick the pillar and the main tool from the strategy.
3. **Gather facts** before prose. Every number or behaviour of another product (Excel limits, an
   API spec, the MCP spec) gets a source URL, publisher and date, fetched this session. MCP Data Kit claims
   only from the files in "Always start here" step 3, including limits (for example: the server
   send in Test API is for signed-in users only, at most 30 s and 5 MB).
4. **Write a brief** (`seo-content-brief`): 6–9 H2s as questions, a table, a worked example with a
   small sample sheet, the steps in the tool, mistakes, a FAQ of 4–6 questions, and the links: the
   main tool, 1–2 other tools, and 3+ articles in the same language once they exist, every one at
   its language address (`/fr/blog/<slug>` and `/fr/<tool>` from French, `/ar/…` from Arabic,
   unprefixed from English; the validator refuses a bare tool path or a wrong-language article address).
5. **Pick images**: `scripts/unsplash_pick.py search "<q1>" "<q2>"`, then
   `pick <cover> <inline1> [<inline2>]` and save the JSON to the scratchpad. `pick` pings
   `download_location` (Unsplash API terms) and refuses photos already used. Screenshots of the
   tool are better than stock photos when they show the steps; see `bundle-schema.md` for how a
   screenshot gets in (no upload from a migration).
6. **Write each language as a `.md` file** in the scratchpad, natively for its reader (FR first is
   not required; EN is the biggest market for these queries, AR the least contested), plus a
   `meta.json`. Then `scripts/build_bundle.py --meta … --md en=… fr=… ar=… --picks …` writes
   `content/blog/<topic>.json` and runs the validator.
7. **Validate**: `scripts/validate_bundle.py content/blog/<topic>.json --live`. Fix every ERROR.
   Fix WARNs or state why not. Then a `seo-content` pass on one language.
8. **Ship**: `scripts/scaffold_migration.py content/blog/<topic>.json --doc "<one sentence>"`
   writes the migration and the test (never by hand). Run `npx jest src/content/blog/<topic>.test.js`.
   If the local Postgres is up (`docker compose up -d db`, port 5432), apply it with
   `npx prisma migrate deploy` and open each language at its address (`/blog/<en>`, `/fr/blog/<fr>`,
   `/ar/blog/<ar>`); if it's down, say so and leave it for deploy. Never claim it ran.
9. **Report**: topic and why, keywords per language, word counts, images and credits, links in and
   out, validator output, test result, whether the migration was applied, the files, and the
   `index-sprint` steps for after the deploy.

## `plan`

Read `strategy.md` and the inventory. Refreshes first: with Search Console data (from the user or
`seo-google`), list pages at positions 5–15. Then score candidates with the strategy's formula,
check the top ones with live searches (backlog rows are `unvalidated` until you do), and present
4–8 rows: topic, pillar and tool, keywords EN/FR/AR, intent, score, why now, link targets. Update
the backlog in `strategy.md` with what you learned.

## `refresh <topic>`

Edit `content/blog/<topic>.json` (answer the query in the first paragraph, update facts and the
"Last updated" line, add sections the top results cover, add links from newer articles, add a
missing language), then `validate_bundle.py --update` and
`scaffold_migration.py … --refresh`, which writes a new `<timestamp>_blog_<topic>_update`
migration. Never edit an applied migration: Prisma checks its checksum and the deploy fails. Keep
the slugs: changing one loses its rankings, and the app only redirects between language addresses of
the same slug (`/blog/<fr-slug>` → `/fr/blog/<fr-slug>`), never from an old slug to a new one.

## `index-sprint <topic>`

Follow `references/indexation-sprint.md`: each language live at its address (200, canonical = own
address, hreflang to the other versions + `x-default`, no `noindex`), old `/blog/<fr-slug>` links
redirecting 308, every version in `/sitemap.xml` with its alternates, inbound pages resubmitted; URL Inspection list for Search Console; IndexNow
(`seo-bing`) once a key file exists. Ask before creating the key file.

## `audit`

Run `list_content.py --live` and `validate_bundle.py` on every `content/blog/*.json`. Report
articles with no inbound link, topics missing a language, tools that no article links, pillars with
fewer than 3 articles, and live articles without a bundle. Suggest fixes in priority order.

## Skill map

| Need | Skill |
|---|---|
| Topic clusters, link matrix | `seo-cluster` |
| Strategy, roadmap | `seo-plan` |
| Brief with section word counts | `seo-content-brief` |
| E-E-A-T and thin-content check | `seo-content` |
| Why a page doesn't rank, page-type mismatch | `seo-sxo` |
| "X vs Y" and alternatives pages | `seo-competitor-pages` |
| AI Overviews / ChatGPT citation readiness | `seo-geo` |
| Backlink gaps and outreach | `seo-backlinks` |
| Search Console, GA4 | `seo-google` |
| IndexNow, Bing | `seo-bing` |
| Sitemap, hreflang | `seo-sitemap`, `seo-hreflang` |
| House voice (one time, then `references/voice.md`) | `ecc:brand-voice` |
| Live volumes (paid; ask the user first) | `seo-dataforseo` |

## Reference files

- `references/workflow.md`: the `write` runbook with commands, gates and failure handling.
- `references/content-inventory.md`: generated; current slugs, keywords, tools. Read it first.
- `references/strategy.md`: pillar map, scoring, cadence, KPIs, backlog.
- `references/bundle-schema.md`: every bundle field, the Markdown the renderer supports, images, SQL.
- `references/quality-checklist.md`: what "done" means.
- `references/arabic-seo.md`: Arabic tech queries, MSA, slugs, RTL Markdown.
- `references/indexation-sprint.md`: post-deploy steps.
- `references/link-building.md`: internal-link rules and the backlink plan.
- `references/voice.md`: house voice per language (created on first use with `ecc:brand-voice`).
