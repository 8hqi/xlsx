# Content inventory (generated, do not edit)

Regenerate with `python3 .claude/skills/xlsx-blog/scripts/list_content.py [--live <origin>]`.
Sources: `content/blog/*.json`, `prisma/migrations/*_blog_*/migration.sql`, `src/app/sitemap.js` (PAGES), `src/landing/locales.js` (TOOL_PATHS, LOCALIZED_PATHS).

## Tool and site pages (internal link targets)

Localized copies exist for: `/ar/…`, `/fr/…`. Link the reader's language: `/fr/<tool>` from French, `/ar/<tool>` from Arabic, the bare path from English (the validator refuses a bare tool path in a French or Arabic article).

| Path | Kind | Landing keyword en / fr / ar (the blog must not target these) | Blog articles linking it |
|---|---|---|---|
| `/` | site | - | 0 |
| `/excel-to-json` | tool | excel to json converter / convertir excel en json / تحويل excel إلى json | 0 |
| `/json-structure` | tool | rename json keys / modifier la structure d’un json / تعديل بنية JSON | 0 |
| `/test-api` | tool | online api tester / tester une api en ligne / اختبار API اونلاين | 0 |
| `/fake-data` | tool | fake data generator / générateur de données fictives / مولد بيانات وهمية | 0 |
| `/combine` | tool | combine excel files / fusionner des fichiers excel / دمج ملفات excel | 0 |
| `/compare` | tool | compare two excel files / comparer deux fichiers excel / مقارنة ملفين excel | 0 |
| `/api-to-excel` | tool | api to excel / api vers excel / تحويل API إلى Excel | 0 |
| `/mcp` | tool | export mcp data to excel / exporter des données MCP vers Excel / تصدير بيانات MCP إلى Excel | 0 |
| `/excel-to-mcp` | tool | excel to mcp server / Excel vers un serveur MCP / من Excel إلى خادم MCP | 0 |
| `/mcp-server` | tool | excel mcp server for claude / serveur MCP Excel pour Claude / خادم MCP لـ Excel في Claude | 0 |
| `/visualizer` | tool | json visualizer / visualiser un json / عارض JSON | 0 |
| `/blog` | site | - | 0 |
| `/support` | site | - | 0 |

## Articles by topic

Link each article at the address of its language: `/blog/<slug>` (en), `/fr/blog/<slug>`, `/ar/blog/<slug>` (the Address column). The rows of a topic share `translation_key` = the topic: each page names the others with hreflang, and the sitemap lists them as alternates.

No article yet. The first ones have no article link targets: the validator relaxes the 3-link rule until 3 other articles exist in the same language.

## Articles per language

en: 0, fr: 0, ar: 0

## Unsplash photos already used (0)

Never reuse one on a new article.

- none
