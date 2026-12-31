# Content inventory (generated, do not edit)

Regenerate with `python3 .claude/skills/xlsx-blog/scripts/list_content.py [--live <origin>]`.
Sources: `content/blog/*.json`, `prisma/migrations/*_blog_*/migration.sql`, `src/app/sitemap.js` (PAGES), `src/landing/locales.js` (TOOL_PATHS, LOCALIZED_PATHS).

## Tool and site pages (internal link targets)

Localized copies exist for: `/ar/…`, `/fr/…`. Link the reader's language: `/fr/<tool>` from French, `/ar/<tool>` from Arabic, the bare path from English (the validator refuses a bare tool path in a French or Arabic article).

| Path | Kind | Landing keyword en / fr / ar (the blog must not target these) | Blog articles linking it |
|---|---|---|---|
| `/` | site | - | 0 |
| `/excel-to-json` | tool | excel to json converter / convertir excel en json / تحويل excel إلى json | 15 |
| `/json-structure` | tool | rename json keys / modifier la structure d’un json / تعديل بنية JSON | 3 |
| `/test-api` | tool | online api tester / tester une api en ligne / اختبار API اونلاين | 12 |
| `/fake-data` | tool | fake data generator / générateur de données fictives / مولد بيانات وهمية | 0 |
| `/combine` | tool | combine excel files / fusionner des fichiers excel / دمج ملفات excel | 3 |
| `/compare` | tool | compare two excel files / comparer deux fichiers excel / مقارنة ملفين excel | 3 |
| `/api-to-excel` | tool | api to excel / api vers excel / تحويل API إلى Excel | 6 |
| `/mcp` | tool | export mcp data to excel / exporter des données MCP vers Excel / تصدير بيانات MCP إلى Excel | 3 |
| `/excel-to-mcp` | tool | excel to mcp server / Excel vers un serveur MCP / من Excel إلى خادم MCP | 6 |
| `/mcp-server` | tool | excel mcp server for claude / serveur MCP Excel pour Claude / خادم MCP لـ Excel في Claude | 6 |
| `/visualizer` | tool | json visualizer / visualiser un json / عارض JSON | 6 |
| `/blog` | site | - | 0 |
| `/support` | site | - | 0 |

## Articles by topic

Link each article at the address of its language: `/blog/<slug>` (en), `/fr/blog/<slug>`, `/ar/blog/<slug>` (the Address column). The rows of a topic share `translation_key` = the topic: each page names the others with hreflang, and the sitemap lists them as alternates.

### cors-error-api-test

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| cors-error-api-test | en | `/blog/cors-error-api-test` | cors error | 2 | yes | ? |
| erreur-cors-api | fr | `/fr/blog/erreur-cors-api` | erreur cors | 2 | yes | ? |
| cors-error-api-test-ar | ar | `/ar/blog/cors-error-api-test-ar` | خطأ CORS | 2 | yes | ? |

### excel-date-to-json

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-dates-become-numbers-json | en | `/blog/excel-dates-become-numbers-json` | excel date to json | 5 | yes | ? |
| dates-excel-en-nombres-json | fr | `/fr/blog/dates-excel-en-nombres-json` | date excel devient un nombre | 5 | yes | ? |
| excel-dates-become-numbers-json-ar | ar | `/ar/blog/excel-dates-become-numbers-json-ar` | التاريخ في Excel يظهر رقما | 5 | yes | ? |

### excel-to-nested-json

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-to-nested-json | en | `/blog/excel-to-nested-json` | excel to nested json | 7 | yes | ? |
| convertir-excel-en-json-imbrique | fr | `/fr/blog/convertir-excel-en-json-imbrique` | excel en json imbriqué | 7 | yes | ? |
| excel-to-nested-json-ar | ar | `/ar/blog/excel-to-nested-json-ar` | Excel إلى JSON متداخل | 7 | yes | ? |

### excel-to-sql

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-to-sql-create-table-insert | en | `/blog/excel-to-sql-create-table-insert` | excel to sql | 7 | yes | ? |
| convertir-excel-en-sql | fr | `/fr/blog/convertir-excel-en-sql` | convertir excel en sql | 7 | yes | ? |
| excel-to-sql-create-table-insert-ar | ar | `/ar/blog/excel-to-sql-create-table-insert-ar` | تحويل ملف Excel إلى SQL | 7 | yes | ? |

### export-paginated-api-to-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| export-paginated-api-to-excel | en | `/blog/export-paginated-api-to-excel` | export paginated api data to excel | 5 | yes | ? |
| exporter-api-paginee-vers-excel | fr | `/fr/blog/exporter-api-paginee-vers-excel` | exporter une api paginée vers excel | 5 | yes | ? |
| export-paginated-api-to-excel-ar | ar | `/ar/blog/export-paginated-api-to-excel-ar` | جلب كل صفحات API | 5 | yes | ? |

### keep-leading-zeros-csv-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| keep-leading-zeros-csv-excel | en | `/blog/keep-leading-zeros-csv-excel` | keep leading zeros in csv | 6 | yes | ? |
| garder-zeros-devant-csv-excel | fr | `/fr/blog/garder-zeros-devant-csv-excel` | garder les zéros devant dans excel | 6 | yes | ? |
| keep-leading-zeros-csv-excel-ar | ar | `/ar/blog/keep-leading-zeros-csv-excel-ar` | الحفاظ على الأصفار في بداية الرقم في Excel | 6 | yes | ? |

### send-excel-data-to-api

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| send-excel-data-to-api | en | `/blog/send-excel-data-to-api` | send excel data to an api | 7 | yes | ? |
| envoyer-donnees-excel-vers-api | fr | `/fr/blog/envoyer-donnees-excel-vers-api` | envoyer des données excel vers une api | 7 | yes | ? |
| send-excel-data-to-api-ar | ar | `/ar/blog/send-excel-data-to-api-ar` | إرسال بيانات Excel إلى API | 7 | yes | ? |

### use-claude-with-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| use-claude-with-excel | en | `/blog/use-claude-with-excel` | use claude with excel | 1 | yes | ? |
| utiliser-claude-avec-excel | fr | `/fr/blog/utiliser-claude-avec-excel` | utiliser Claude avec Excel | 1 | yes | ? |
| use-claude-with-excel-ar | ar | `/ar/blog/use-claude-with-excel-ar` | استخدام Claude مع Excel | 1 | yes | ? |

### vlookup-without-formulas

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| vlookup-without-formulas | en | `/blog/vlookup-without-formulas` | vlookup without formulas | 4 | yes | ? |
| recherchev-sans-formule | fr | `/fr/blog/recherchev-sans-formule` | recherchev sans formule | 4 | yes | ? |
| vlookup-without-formulas-ar | ar | `/ar/blog/vlookup-without-formulas-ar` | بديل VLOOKUP | 4 | yes | ? |

### what-is-mcp

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| what-is-mcp-model-context-protocol | en | `/blog/what-is-mcp-model-context-protocol` | what is mcp | 1 | yes | ? |
| protocole-mcp-explique | fr | `/fr/blog/protocole-mcp-explique` | protocole MCP | 1 | yes | ? |
| what-is-mcp-model-context-protocol-ar | ar | `/ar/blog/what-is-mcp-model-context-protocol-ar` | ما هو MCP | 1 | yes | ? |

## Articles per language

en: 10, fr: 10, ar: 10

## Unsplash photos already used (20)

Never reuse one on a new article.

- photo-1435527173128-983b87201f4d (excel-date-to-json.json)
- photo-1460925895917-afdab827c52f (export-paginated-api-to-excel.json)
- photo-1504868584819-f8e8b4b6d7e3 (vlookup-without-formulas.json)
- photo-1515879218367-8466d910aaa4 (cors-error-api-test.json)
- photo-1516259762381-22954d7d3ad2 (send-excel-data-to-api.json)
- photo-1551288049-bebda4e38f71 (export-paginated-api-to-excel.json)
- photo-1577394732330-38cef75bc388 (excel-date-to-json.json)
- photo-1607799279861-4dd421887fb3 (excel-to-sql.json)
- photo-1619410283995-43d9134e7656 (excel-to-nested-json.json)
- photo-1662974770404-468fd9660389 (use-claude-with-excel.json)
- photo-1680992044138-ce4864c2b962 (excel-to-sql.json)
- photo-1686061594225-3e92c0cd51b0 (keep-leading-zeros-csv-excel.json)
- photo-1691435828932-911a7801adfb (cors-error-api-test.json)
- photo-1694903089438-bf28d4697d9a (use-claude-with-excel.json)
- photo-1709120395858-92f1c7c577f5 (what-is-mcp.json)
- photo-1744868562210-fffb7fa882d9 (what-is-mcp.json)
- photo-1748609160056-7b95f30041f0 (vlookup-without-formulas.json)
- photo-1783113938335-ba83ccde7f5f (excel-to-nested-json.json)
- photo-1783115259399-3a5a3e0e4592 (keep-leading-zeros-csv-excel.json)
- photo-1784334312040-5b3d4cf78b88 (send-excel-data-to-api.json)
