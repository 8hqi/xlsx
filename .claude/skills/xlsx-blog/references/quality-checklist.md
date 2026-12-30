# Definition of done for an article

Run `scripts/validate_bundle.py content/blog/<topic>.json --live`; it checks the items marked
✓auto (E = error, W = warning). Check the rest yourself before reporting.

## Topic and keywords
- [ ] No article in the same language answers the same intent (`list_content.py --find`) ✓auto E for an exact focus-keyword clash
- [ ] The focus keyword isn't a tool landing's keyword (`src/landing/content/<tool>.json`) ✓auto E exact, W overlap
- [ ] Demand checked on a live SERP in EN, FR and AR; you can name what the top results miss
- [ ] `focus_keyword` is the real query in each language, not a translation
- [ ] Bundle `pillar` and `tool` set; `tool` is a real page ✓auto E

## Facts and honesty
- [ ] Every number or third-party behaviour has a source in `sources`, fetched this session ✓auto W when `sources` is empty
- [ ] MCP Data Kit claims match `README.md` / `src/landing/content/*.json`, including limits
- [ ] Sample data is invented and looks it (example.com e-mails, no real people's data)
- [ ] No promise the tool doesn't keep (no "AI", no "anonymization", no "unlimited" unless the code says so)

## Writing
- [ ] Each language reads as written for its reader
- [ ] Focus keyword in the title and the first paragraph ✓auto E if in neither, W if in one
- [ ] One H2 starts with (or contains) the focus keyword ✓auto W
- [ ] The answer comes in the first paragraph (GEO)
- [ ] 6–9 question-style `##` sections, a table, a worked example, steps, mistakes ✓auto W (H2 count, table)
- [ ] `## FAQ` with 4–6 questions, answers 40–60 words ✓auto W (section present)
- [ ] "Last updated" line ✓auto W
- [ ] 1,000–2,000 words (Arabic 800–1,600) ✓auto E under 500, W under the floor
- [ ] No `#` H1 in the body, no raw HTML, one paragraph per line ✓auto (W, E)
- [ ] Title ≤ 53 characters (≤ 60 with " | MCP Data Kit"), excerpt 120–160 ✓auto W; app limits 150/300 ✓auto E

## Links
- [ ] At least one tool page, at the reader's language address (`/fr/<tool>`, `/ar/<tool>`, bare in English) ✓auto E none, E bare tool path in FR/AR
- [ ] The bundle's main tool is linked ✓auto W
- [ ] 3–8 distinct same-language article links once 3 such articles exist ✓auto E none, W fewer than 3
- [ ] Every article link is at its language address (`/blog/<en>`, `/fr/blog/<fr>`, `/ar/blog/<ar>`) and its slug exists; every site link exists ✓auto E
- [ ] Optional "Also in" line: if present, each version at its own address ✓auto E wrong address (hreflang ties the versions; the line isn't required)
- [ ] Anchors describe the target page (no "click here", "ici", "هنا") ✓auto W
- [ ] 1–2 `inbound_links` from older articles once they exist ✓auto E if malformed
- [ ] External sources are https and primary (docs, specs, official help) ✓auto W for http

## Images
- [ ] A cover, plus 1–2 inline images or tool screenshots ✓auto W no cover
- [ ] Unsplash photos not used before ✓auto E
- [ ] Every image has alt text in the article's language ✓auto E
- [ ] Every Unsplash image is followed by its credit line; the cover's credit ends the article ✓auto E
- [ ] `download_location` pinged (`unsplash_pick.py pick` does it)
- [ ] Screenshots exist under `public/` ✓auto E, under ~150 KB

## Shipping
- [ ] Bundle built with `build_bundle.py`; 0 errors
- [ ] Migration and test scaffolded, never hand-edited; `npx jest src/content/blog/<topic>.test.js` passes
- [ ] `npx prisma migrate deploy` run locally, or reported as not run
- [ ] Nothing committed or pushed unless asked
- [ ] `strategy.md` backlog and log updated
- [ ] Post-deploy `index-sprint` steps given to the user
