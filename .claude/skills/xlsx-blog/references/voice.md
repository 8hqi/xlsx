# House voice (MCP Data Kit)

Built on 2026-12-30 from `src/i18n/locales/{en,fr,ar}.json` (`home`, `nav.desc`) and
`src/landing/content/*.json`. Reuse it for every article; update it only from real site copy.

## What the copy does

- **Plain verbs, second person, imperative for actions.** "Drop an Excel file." "Tick a column
  header to move it into a nested object." "Send a request and read what comes back."
- **Concrete objects, not abstractions.** Rows, columns, keys, headers, a sheet, a request, a
  response, `adresse.ville`, `2024-03-01`, `007`, `+212…`. Show the value, don't describe it.
- **Short sentences, one idea each.** Average 12–18 words. No stacked clauses.
- **Says what it does and what it doesn't.** Limits are stated flatly: "signed-in users only, at
  most 30 s and 5 MB". Masking "hides values; it is not certified anonymization". No hedging,
  no hype.
- **Privacy line is factual:** "Your files are read in the browser, never uploaded." Repeat it
  once per article (the closing paragraph), not in every section.
- **No marketing adjectives.** Avoid: powerful, seamless, effortless, robust, cutting-edge,
  game-changer, unlock, leverage, supercharge, "in today's world", "let's dive in", "whether
  you're a… or a…". Avoid em-dash chains and rhetorical questions in body text.
- **Comparisons are honest.** "Most converters stop at a flat list of rows. Here you group
  columns…" Name what Excel, Power Query or a script does well before showing the tool.

## Per language

| | EN | FR | AR |
|---|---|---|---|
| Address | you | vous | أنت (masculine imperative, as the site: حوّل، أفلت، اجمع) |
| Product terms | spreadsheet, sheet, workbook, header, key, nested object | tableur, classeur, feuille, en-tête, clé, objet imbriqué, RECHERCHEV | جدول البيانات، ورقة، رأس العمود، مفتاح، كائن متداخل؛ keep Excel, JSON, API, CSV, SQL, MCP, Claude in Latin script |
| Tone | dry, exact | same register as the site: "Déposez un fichier", "Vérifiez le résultat" | MSA, simple; short sentences; Latin product names inside Arabic sentences; code and values in backticks (rendered LTR) |
| Typography | straight quotes in code | « guillemets » in prose; espace before `: ; ? !` | Arabic comma ، and question mark ؟ in prose |

## Tool names as the site writes them

EN: Excel to JSON, JSON structure, Test API, API to Excel, Combine, Compare, Fake data,
Visualizer, MCP to file, Excel to MCP, MCP server.
FR: Excel vers JSON, Structure JSON, Tester une API, API vers Excel, Combiner, Comparer,
Données fictives, Visualiseur.
AR: Excel إلى JSON، بنية JSON، اختبار API، API إلى Excel، العارض، بيانات وهمية.
