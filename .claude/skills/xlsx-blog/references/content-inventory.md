# Content inventory (generated, do not edit)

Regenerate with `python3 .claude/skills/xlsx-blog/scripts/list_content.py [--live <origin>]`.
Sources: `content/blog/*.json`, `prisma/migrations/*_blog_*/migration.sql`, `src/app/sitemap.js` (PAGES), `src/landing/locales.js` (TOOL_PATHS, LOCALIZED_PATHS).

## Tool and site pages (internal link targets)

Localized copies exist for: `/ar/…`, `/fr/…`. Link the reader's language: `/fr/<tool>` from French, `/ar/<tool>` from Arabic, the bare path from English (the validator refuses a bare tool path in a French or Arabic article).

| Path | Kind | Landing keyword en / fr / ar (the blog must not target these) | Blog articles linking it |
|---|---|---|---|
| `/` | site | - | 0 |
| `/excel-to-json` | tool | excel to json converter / convertir excel en json / تحويل excel إلى json | 36 |
| `/json-structure` | tool | rename json keys / modifier la structure d’un json / تعديل بنية JSON | 3 |
| `/test-api` | tool | online api tester / tester une api en ligne / اختبار API اونلاين | 21 |
| `/fake-data` | tool | fake data generator / générateur de données fictives / مولد بيانات وهمية | 6 |
| `/combine` | tool | combine excel files / fusionner des fichiers excel / دمج ملفات excel | 9 |
| `/compare` | tool | compare two excel files / comparer deux fichiers excel / مقارنة ملفين excel | 9 |
| `/api-to-excel` | tool | api to excel / api vers excel / تحويل API إلى Excel | 6 |
| `/mcp` | tool | export mcp data to excel / exporter des données MCP vers Excel / تصدير بيانات MCP إلى Excel | 12 |
| `/excel-to-mcp` | tool | excel to mcp server / Excel vers un serveur MCP / من Excel إلى خادم MCP | 9 |
| `/mcp-server` | tool | excel mcp server for claude / serveur MCP Excel pour Claude / خادم MCP لـ Excel في Claude | 6 |
| `/visualizer` | tool | json visualizer / visualiser un json / عارض JSON | 12 |
| `/blog` | site | - | 0 |
| `/support` | site | - | 0 |

## Articles by topic

Link each article at the address of its language: `/blog/<slug>` (en), `/fr/blog/<slug>`, `/ar/blog/<slug>` (the Address column). The rows of a topic share `translation_key` = the topic: each page names the others with hreflang, and the sitemap lists them as alternates.

### call-mcp-tool-for-each-row

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| call-mcp-tool-for-each-excel-row | en | `/blog/call-mcp-tool-for-each-excel-row` | call an mcp tool for each row | 1 | yes | ? |
| appeler-un-outil-mcp-pour-chaque-ligne | fr | `/fr/blog/appeler-un-outil-mcp-pour-chaque-ligne` | appeler un outil MCP pour chaque ligne | 1 | yes | ? |
| call-mcp-tool-for-each-excel-row-ar | ar | `/ar/blog/call-mcp-tool-for-each-excel-row-ar` | تشغيل أداة MCP لكل صف | 1 | yes | ? |

### cors-error-api-test

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| cors-error-api-test | en | `/blog/cors-error-api-test` | cors error | 3 | yes | ? |
| erreur-cors-api | fr | `/fr/blog/erreur-cors-api` | erreur cors | 3 | yes | ? |
| cors-error-api-test-ar | ar | `/ar/blog/cors-error-api-test-ar` | خطأ CORS | 3 | yes | ? |

### excel-date-to-json

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-dates-become-numbers-json | en | `/blog/excel-dates-become-numbers-json` | excel date to json | 11 | yes | ? |
| dates-excel-en-nombres-json | fr | `/fr/blog/dates-excel-en-nombres-json` | date excel devient un nombre | 11 | yes | ? |
| excel-dates-become-numbers-json-ar | ar | `/ar/blog/excel-dates-become-numbers-json-ar` | التاريخ في Excel يظهر رقما | 11 | yes | ? |

### excel-differences-two-versions

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| find-changes-between-two-excel-files | en | `/blog/find-changes-between-two-excel-files` | find changes between two excel files | 4 | yes | ? |
| differences-entre-deux-fichiers-excel | fr | `/fr/blog/differences-entre-deux-fichiers-excel` | différences entre deux fichiers excel | 4 | yes | ? |
| find-changes-between-two-excel-files-ar | ar | `/ar/blog/find-changes-between-two-excel-files-ar` | إيجاد الفرق بين ملفين Excel | 4 | yes | ? |

### excel-to-nested-json

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-to-nested-json | en | `/blog/excel-to-nested-json` | excel to nested json | 11 | yes | ? |
| convertir-excel-en-json-imbrique | fr | `/fr/blog/convertir-excel-en-json-imbrique` | excel en json imbriqué | 11 | yes | ? |
| excel-to-nested-json-ar | ar | `/ar/blog/excel-to-nested-json-ar` | Excel إلى JSON متداخل | 11 | yes | ? |

### excel-to-sql

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| excel-to-sql-create-table-insert | en | `/blog/excel-to-sql-create-table-insert` | excel to sql | 10 | yes | ? |
| convertir-excel-en-sql | fr | `/fr/blog/convertir-excel-en-sql` | convertir excel en sql | 10 | yes | ? |
| excel-to-sql-create-table-insert-ar | ar | `/ar/blog/excel-to-sql-create-table-insert-ar` | تحويل ملف Excel إلى SQL | 10 | yes | ? |

### export-paginated-api-to-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| export-paginated-api-to-excel | en | `/blog/export-paginated-api-to-excel` | export paginated api data to excel | 8 | yes | ? |
| exporter-api-paginee-vers-excel | fr | `/fr/blog/exporter-api-paginee-vers-excel` | exporter une api paginée vers excel | 8 | yes | ? |
| export-paginated-api-to-excel-ar | ar | `/ar/blog/export-paginated-api-to-excel-ar` | جلب كل صفحات API | 8 | yes | ? |

### import-excel-into-postgresql

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| import-excel-into-postgresql | en | `/blog/import-excel-into-postgresql` | import excel into postgresql | 1 | yes | ? |
| importer-excel-dans-postgresql | fr | `/fr/blog/importer-excel-dans-postgresql` | importer un fichier excel dans postgresql | 1 | yes | ? |
| import-excel-into-postgresql-ar | ar | `/ar/blog/import-excel-into-postgresql-ar` | استيراد ملف Excel إلى PostgreSQL | 1 | yes | ? |

### json-vs-csv

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| json-vs-csv | en | `/blog/json-vs-csv` | json vs csv | 1 | yes | ? |
| json-ou-csv | fr | `/fr/blog/json-ou-csv` | json ou csv | 1 | yes | ? |
| json-vs-csv-ar | ar | `/ar/blog/json-vs-csv-ar` | الفرق بين JSON و CSV | 1 | yes | ? |

### keep-leading-zeros-csv-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| keep-leading-zeros-csv-excel | en | `/blog/keep-leading-zeros-csv-excel` | keep leading zeros in csv | 14 | yes | ? |
| garder-zeros-devant-csv-excel | fr | `/fr/blog/garder-zeros-devant-csv-excel` | garder les zéros devant dans excel | 14 | yes | ? |
| keep-leading-zeros-csv-excel-ar | ar | `/ar/blog/keep-leading-zeros-csv-excel-ar` | الحفاظ على الأصفار في بداية الرقم في Excel | 14 | yes | ? |

### merge-monthly-excel-files

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| merge-monthly-excel-files | en | `/blog/merge-monthly-excel-files` | merge monthly excel files | 4 | yes | ? |
| regrouper-fichiers-excel-mensuels | fr | `/fr/blog/regrouper-fichiers-excel-mensuels` | regrouper des fichiers excel mensuels | 4 | yes | ? |
| merge-monthly-excel-files-ar | ar | `/ar/blog/merge-monthly-excel-files-ar` | تجميع ملفات Excel الشهرية | 4 | yes | ? |

### mock-json-data-api-testing

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| mock-json-data-for-api-testing | en | `/blog/mock-json-data-for-api-testing` | mock json data for api testing | 2 | yes | ? |
| donnees-json-fictives-pour-tester-une-api | fr | `/fr/blog/donnees-json-fictives-pour-tester-une-api` | données json fictives | 2 | yes | ? |
| mock-json-data-for-api-testing-ar | ar | `/ar/blog/mock-json-data-for-api-testing-ar` | بيانات JSON وهمية لاختبار API | 2 | yes | ? |

### moroccan-test-data

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| moroccan-test-data-names-phones | en | `/blog/moroccan-test-data-names-phones` | moroccan test data | 1 | yes | ? |
| donnees-de-test-marocaines | fr | `/fr/blog/donnees-de-test-marocaines` | données de test marocaines | 1 | yes | ? |
| moroccan-test-data-names-phones-ar | ar | `/ar/blog/moroccan-test-data-names-phones-ar` | أسماء مغربية وهمية | 1 | yes | ? |

### remove-duplicates-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| remove-duplicate-rows-excel | en | `/blog/remove-duplicate-rows-excel` | remove duplicate rows in excel | 3 | yes | ? |
| supprimer-les-doublons-excel | fr | `/fr/blog/supprimer-les-doublons-excel` | supprimer les doublons dans excel | 3 | yes | ? |
| remove-duplicate-rows-excel-ar | ar | `/ar/blog/remove-duplicate-rows-excel-ar` | حذف التكرار في Excel | 3 | yes | ? |

### scheduled-excel-report-email

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| get-mcp-data-in-excel-by-email | en | `/blog/get-mcp-data-in-excel-by-email` | scheduled excel report by email | 1 | yes | ? |
| recevoir-un-fichier-excel-par-email | fr | `/fr/blog/recevoir-un-fichier-excel-par-email` | recevoir un fichier excel par email | 1 | yes | ? |
| get-mcp-data-in-excel-by-email-ar | ar | `/ar/blog/get-mcp-data-in-excel-by-email-ar` | إرسال تقرير Excel تلقائيا بالبريد | 1 | yes | ? |

### send-excel-data-to-api

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| send-excel-data-to-api | en | `/blog/send-excel-data-to-api` | send excel data to an api | 13 | yes | ? |
| envoyer-donnees-excel-vers-api | fr | `/fr/blog/envoyer-donnees-excel-vers-api` | envoyer des données excel vers une api | 13 | yes | ? |
| send-excel-data-to-api-ar | ar | `/ar/blog/send-excel-data-to-api-ar` | إرسال بيانات Excel إلى API | 13 | yes | ? |

### use-claude-with-excel

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| use-claude-with-excel | en | `/blog/use-claude-with-excel` | use claude with excel | 3 | yes | ? |
| utiliser-claude-avec-excel | fr | `/fr/blog/utiliser-claude-avec-excel` | utiliser Claude avec Excel | 3 | yes | ? |
| use-claude-with-excel-ar | ar | `/ar/blog/use-claude-with-excel-ar` | استخدام Claude مع Excel | 3 | yes | ? |

### validate-excel-data-before-import

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| validate-excel-data-before-import | en | `/blog/validate-excel-data-before-import` | validate excel data before import | 4 | yes | ? |
| verifier-donnees-excel-avant-import | fr | `/fr/blog/verifier-donnees-excel-avant-import` | vérifier les données excel avant import | 4 | yes | ? |
| validate-excel-data-before-import-ar | ar | `/ar/blog/validate-excel-data-before-import-ar` | التحقق من صحة بيانات Excel قبل الاستيراد | 4 | yes | ? |

### vlookup-without-formulas

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| vlookup-without-formulas | en | `/blog/vlookup-without-formulas` | vlookup without formulas | 7 | yes | ? |
| recherchev-sans-formule | fr | `/fr/blog/recherchev-sans-formule` | recherchev sans formule | 7 | yes | ? |
| vlookup-without-formulas-ar | ar | `/ar/blog/vlookup-without-formulas-ar` | بديل VLOOKUP | 7 | yes | ? |

### what-is-mcp

| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |
|---|---|---|---|---|---|---|
| what-is-mcp-model-context-protocol | en | `/blog/what-is-mcp-model-context-protocol` | what is mcp | 3 | yes | ? |
| protocole-mcp-explique | fr | `/fr/blog/protocole-mcp-explique` | protocole MCP | 3 | yes | ? |
| what-is-mcp-model-context-protocol-ar | ar | `/ar/blog/what-is-mcp-model-context-protocol-ar` | ما هو MCP | 3 | yes | ? |

## Articles per language

en: 20, fr: 20, ar: 20

## Unsplash photos already used (40)

Never reuse one on a new article.

- photo-1435527173128-983b87201f4d (excel-date-to-json.json)
- photo-1460925895917-afdab827c52f (export-paginated-api-to-excel.json)
- photo-1468779036391-52341f60b55d (remove-duplicates-excel.json)
- photo-1504868584819-f8e8b4b6d7e3 (vlookup-without-formulas.json)
- photo-1506784983877-45594efa4cbe (scheduled-excel-report-email.json)
- photo-1515879218367-8466d910aaa4 (cors-error-api-test.json)
- photo-1516259762381-22954d7d3ad2 (send-excel-data-to-api.json)
- photo-1516409590654-e8d51fc2d25c (json-vs-csv.json)
- photo-1534972195531-d756b9bfa9f2 (import-excel-into-postgresql.json)
- photo-1542831371-29b0f74f9713 (json-vs-csv.json)
- photo-1551288049-bebda4e38f71 (export-paginated-api-to-excel.json)
- photo-1555066931-4365d14bab8c (mock-json-data-api-testing.json)
- photo-1560221328-12fe60f83ab8 (excel-differences-two-versions.json)
- photo-1577394732330-38cef75bc388 (excel-date-to-json.json)
- photo-1583521214690-73421a1829a9 (merge-monthly-excel-files.json)
- photo-1607706189992-eae578626c86 (mock-json-data-api-testing.json)
- photo-1607799279861-4dd421887fb3 (excel-to-sql.json)
- photo-1619410283995-43d9134e7656 (excel-to-nested-json.json)
- photo-1624802336302-ec559a62a9d0 (moroccan-test-data.json)
- photo-1625296276703-3fbc924f07b5 (remove-duplicates-excel.json)
- photo-1662974770404-468fd9660389 (use-claude-with-excel.json)
- photo-1680992044138-ce4864c2b962 (excel-to-sql.json)
- photo-1680992046626-418f7e910589 (import-excel-into-postgresql.json)
- photo-1683117927786-f146451082fb (scheduled-excel-report-email.json)
- photo-1684369175809-f9642140a1bd (call-mcp-tool-for-each-row.json)
- photo-1686061594225-3e92c0cd51b0 (keep-leading-zeros-csv-excel.json)
- photo-1691435828932-911a7801adfb (cors-error-api-test.json)
- photo-1694903089438-bf28d4697d9a (use-claude-with-excel.json)
- photo-1709120395858-92f1c7c577f5 (what-is-mcp.json)
- photo-1744868562210-fffb7fa882d9 (what-is-mcp.json)
- photo-1748609160056-7b95f30041f0 (vlookup-without-formulas.json)
- photo-1754548930574-6a995e5eb5a7 (validate-excel-data-before-import.json)
- photo-1762341104168-63ddb56e9805 (validate-excel-data-before-import.json)
- photo-1762538190267-61dfadd163c3 (moroccan-test-data.json)
- photo-1770250959829-de36726e99c4 (merge-monthly-excel-files.json)
- photo-1771173479042-810085465e49 (excel-differences-two-versions.json)
- photo-1782094673136-5198a372980c (call-mcp-tool-for-each-row.json)
- photo-1783113938335-ba83ccde7f5f (excel-to-nested-json.json)
- photo-1783115259399-3a5a3e0e4592 (keep-leading-zeros-csv-excel.json)
- photo-1784334312040-5b3d4cf78b88 (send-excel-data-to-api.json)
