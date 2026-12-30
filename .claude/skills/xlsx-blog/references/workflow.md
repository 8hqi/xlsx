# `write` runbook

SKILL.md lists the steps. This is the detailed version: exact commands, what each step produces,
and the gate to pass before moving on. Paths are from the repo root `/Users/abdelkarim/apps/xlsx`.
`K=.claude/skills/xlsx-blog/scripts`, `SCRATCH` = the session scratchpad. Keep working files (picks,
`.md` drafts, `meta.json`, notes) in `SCRATCH`, not in the repo.

## 0. Load context (every run)

```bash
python3 $K/list_content.py --live https://<origin>     # or set APP_URL and pass --live alone
```
Read `content-inventory.md`, `strategy.md`, `bundle-schema.md`, and the last bundle in
`content/blog/` for tone (none yet on the first run: use `voice.md`, or build it, see SKILL.md).
**Gate:** you can name the pillar, its main tool, that tool's landing keyword in each language,
and the same-language articles you may link, with their addresses (the inventory's Address column).

## 1. Topic and cannibalization

```bash
python3 $K/list_content.py --find "nested json"          # once per language phrase
python3 $K/list_content.py --find "json imbriqué"
python3 $K/list_content.py --find "JSON متداخل"
```
`--find` searches slugs, titles and focus keywords of articles, and the tool landings' keywords.
- Same intent as an article in the same language: stop, propose `refresh <topic>`.
- Hits a **tool landing keyword** ("excel to json converter", "convertir excel en json"): the tool
  page owns it. Take a question ("how to convert Excel to JSON with nested objects"), a problem
  ("Excel dates become numbers in JSON"), or a comparison, and link the tool. The validator refuses
  a focus keyword equal to a landing keyword.
- A narrower angle is fine only when its SERP differs (`seo-cluster`: 7–10 shared top-10 URLs means
  one page; 0–2 means separate pages).

Live SERP check (WebSearch) for the EN, FR and AR phrases. Record:
- the page types in the top 5 (`seo-sxo`: tutorial, tool page, Stack Overflow thread, docs, video);
  if the top 5 are all tools, a blog article won't rank: link the tool from an adjacent question instead;
- what they all cover (your floor) and what none covers (your angle: a sample file, nested objects,
  Arabic headers, a privacy point, the MCP angle);
- People Also Ask questions, which become FAQ candidates.

**Gate:** you can state the intent in one sentence, the page type you'll match, and the gap.

## 2. Keywords per language

One `focus_keyword` per language, the phrase people actually type (see `arabic-seo.md`), plus 2–3
`secondary_keywords` used naturally in an H2 and the FAQ. Different from every existing focus
keyword and every landing keyword in that language. One H2 per language starts with the focus
keyword; if the natural question doesn't contain it, prefix it ("Nested JSON to Excel: why do
the columns repeat?").

## 3. Facts

Before prose, list every fact in `meta.json` → `sources` (url, publisher, date, fact), fetched this
session. Typical sources: Microsoft Support (Excel limits, date system), RFC 8259 (JSON), MDN (CORS,
HTTP), the MCP specification (modelcontextprotocol.io), vendor docs for the APIs you name.

MCP Data Kit claims come only from `README.md`, `src/landing/content/<tool>.json` and the locale files.
Say what it does not do when it matters (no AI in "Suivre un format"; masking is not certified
anonymization; server send needs an account, 30 s, 5 MB, public addresses only; automatic updates
need an account). **Gate:** no number or product behaviour in the outline lacks a source.

## 4. Brief

`seo-content-brief` (optional for short topics). In `SCRATCH/brief.md`:
- 6–9 H2s as questions, ~120–200 words each;
- the table (columns decided), the worked example (a 3–5 row sample sheet with realistic but
  invented data, and the JSON it becomes), the steps in the tool as a numbered list, the mistakes;
- the FAQ (4–6 questions, from PAA and the gap);
- links, all at the reader's language address: the main tool (`/fr/<tool>`, `/ar/<tool>`, bare in
  English), 1–2 related tools, 3–8 same-language articles once 3 exist (`/fr/blog/<slug>` from
  French, `/ar/blog/<slug>` from Arabic, `/blog/<slug>` from English), 1–2 `inbound_links` (older
  articles whose readers want this next, linking the new article at their language's address).
  See `link-building.md` for anchors and the address table.

## 5. Images

```bash
python3 $K/unsplash_pick.py search "laptop spreadsheet" "code on screen json"
python3 $K/unsplash_pick.py pick <cover_id> <inline1_id> [<inline2_id>] > $SCRATCH/picks.json
```
`search` lists landscape photos and flags the used ones; `pick` refuses used ids, pings each
`download_location` and prints the URL, the credit and ready credit lines per language. Choose
photos that show the situation (a laptop with a sheet, code on a screen, a data team); avoid
handshakes and stock smiles. One cover plus 1–2 inline images; a screenshot of the tool beats a
second stock photo (`public/images/blog/<topic>/`, see `bundle-schema.md`). **Gate:**
`picks.json` has a cover entry.

## 6. Write and build

Write `SCRATCH/en.md`, `SCRATCH/fr.md`, `SCRATCH/ar.md` and `SCRATCH/meta.json` (every bundle field
but `content` and `cover`). Keep the structure parallel (same H2 set, same table, same sample): the
versions are declared translations of each other (hreflang), but write each language for its
reader: French readers use "tableur", "classeur", "RECHERCHEV"; Arabic readers search with
English product names inside Arabic sentences. One paragraph per line (a single newline renders as `<br>`).

```bash
python3 $K/build_bundle.py --meta $SCRATCH/meta.json \
  --md en=$SCRATCH/en.md fr=$SCRATCH/fr.md ar=$SCRATCH/ar.md --picks $SCRATCH/picks.json
```
It writes `content/blog/<topic>.json` and runs the validator.

## 7. Validate and review

```bash
python3 $K/validate_bundle.py content/blog/<topic>.json --live https://<origin>
```
Fix every ERROR. For each WARN, fix it or write down why not. Then `seo-content` on the EN or FR
version for E-E-A-T and thin-content signals. Check what the validator can't: no invented numbers,
MCP Data Kit claims match the sources in step 3, anchors describe their target, each language reads natively.

## 8. Ship

```bash
python3 $K/scaffold_migration.py content/blog/<topic>.json \
  --doc "Publishes the <topic> guide in EN/FR/AR, linked from <tool>."
npx jest src/content/blog/<topic>.test.js
```
The migration sets every row's `translation_key` to the topic: that is what makes the pages name
each other with hreflang. Add `--author-email <address>` only when the user asks for a byline
(it's not displayed today).
Several articles at once: scaffold one at a time (each takes the next free minute), then a
`--refresh` of the earlier ones to add links to the later ones once they exist.

Local check (optional, needs Docker):
```bash
pg_isready -h 127.0.0.1 -p 5432 || docker compose up -d db
npx prisma migrate deploy          # applies the new migration to the local database
npm run dev                        # then open /blog/<en>, /fr/blog/<fr>, /ar/blog/<ar>
```
If Postgres is down and can't be started, report "migration not applied locally". Never claim it
ran. In production, `prisma migrate deploy` runs when the container starts (Dockerfile `CMD`), so
deploying the commit publishes the article.

## 9. Update the strategy and report

- `strategy.md`: set the backlog row to `writing <date>` (`published` once live), add a Log line.
- Report: topic and why (score), keywords per language, word counts, images and credits, links out
  and in, validator output, test result, whether the migration was applied, the files created
  (bundle, migration, test, screenshots), and the `index-sprint` command for after the deploy.

## Failure handling

| Situation | Do |
|---|---|
| `UNSPLASH_ACCESS_KEY` missing, 401, or 403 (rate limit 50/h on demo keys) | Stop at step 5 and tell the user; don't hotlink photos found elsewhere |
| A source can't be fetched | Drop the fact, or use one you can fetch |
| `--live` can't read the sitemap | Run without it and say so; links to admin-written articles then fail validation |
| Slug or topic already published | It's a refresh: `--update` on the validator, `--refresh` on the scaffold |
| Slug live but no bundle (admin-written) | Never ship a bundle with that slug (the upsert would overwrite it); pick another, or ask the user before adopting it into a bundle |
| Postgres down | The Jest test still runs; report the migration as not applied |
| A migration is already applied and wrong | Never edit it: write the fix as a `--refresh` migration |
