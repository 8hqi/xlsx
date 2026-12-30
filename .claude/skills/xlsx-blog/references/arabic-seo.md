# Arabic SEO for MCP Data Kit

Arabic tech content is thin: most results for an Arabic Excel or API query are YouTube videos,
forum threads, Excel courses and machine-translated tool pages. A clear, complete Arabic article
can rank where the English one would sit on page 3. It only works when it matches how people search.

## 1. Find the real query

Arabic-speaking developers and analysts search in three ways, often mixed:
- **Arabic with the Latin product name**, the most common: «تحويل ملف Excel إلى JSON»،
  «اختبار API»، «دمج ملفات Excel»، «ما هو MCP».
- **Transliterated loanwords in Arabic script**: «اكسل»، «إكسيل»، «جيسون»، «اي بي آي»، «سيكوال».
  Both «اكسل» and «Excel» are typed; check both on a live SERP.
- **The English query**, typed by Arabic speakers too ("excel to json"): the EN article covers it.

For each topic, check 2–3 Arabic variants with WebSearch and pick as `focus_keyword` the one whose
results are closest to the intent. Use the others in the first paragraph, one H2 and the FAQ. The
tool landings already target the head terms (`تحويل excel إلى json`، `دمج ملفات excel`، `مقارنة
ملفين excel`، `اختبار API اونلاين`...): see `content-inventory.md`, and take a question or problem
instead («لماذا تظهر التواريخ أرقاما عند تحويل Excel إلى JSON؟»).

## 2. Register

- Clear Modern Standard Arabic (MSA), short sentences, for a reader across the Maghreb, Egypt,
  the Levant and the Gulf. No dialect, except a quoted example when the topic is dialect data.
- Keep technical names in Latin script: Excel, JSON, CSV, API, REST, MCP, Claude, ChatGPT,
  PostgreSQL, Google Sheets, MCP Data Kit, .xlsx. Give the Arabic term once where it helps: «واجهة برمجة
  التطبيقات (API)»، «بروتوكول سياق النموذج (MCP)». Don't transliterate brand names.
- Arabic terms that are standard: جدول بيانات (spreadsheet)، ورقة عمل (sheet)، عمود، صف، خلية،
  مفتاح (key)، قيمة، كائن (object)، مصفوفة (array)، طلب (request)، استجابة (response)، خادم (server).
- Arabic punctuation: ، ؛ ؟ and «guillemets».

## 3. Dates and numbers

- Months: يناير، فبراير، مارس، أبريل، مايو، يونيو، يوليو، أغسطس، سبتمبر، أكتوبر، نوفمبر، ديسمبر
  (the pan-Arab names; the audience isn't only Moroccan). "آخر تحديث: يناير 2027."
- Western digits (0–9), as typed in searches and shown in Excel.
- Sample data: Arabic names and cities are welcome (the fake data tool makes Moroccan names in
  Arabic); keep e-mails `@example.com` and keys in Latin (`name`, `city`): JSON keys are rarely Arabic.

## 4. Slugs

ASCII kebab, the English slug plus `-ar` (`nested-json-to-excel-ar`), served at
`/ar/blog/nested-json-to-excel-ar`: unique (the `posts.slug` column is shared by all languages) and
readable when shared. The app accepts Arabic-script slugs
(`slugify()` keeps Arabic letters) but they become long `%D8%…` strings in chats and backlinks; the
validator only warns. Never change a slug once published.

## 5. RTL in Markdown

The article element gets `dir="rtl"` from its `lang` (`src/Components/Blog/Article.jsx`). Inside it:
- Code spans and fences are `dir="ltr"` already: put JSON, formulas, URLs and file names in
  backticks so they don't reorder (`` `=VLOOKUP(A2,B:C,2,FALSE)` ``).
- Don't start a paragraph or a list item with a Latin word or a number: the bidi algorithm can
  flip the line's start. Write «ملف Excel يحتوي…», not «Excel ملف…».
- Tables: columns in reading order (the first column shows on the right). Keep cells short.
- Headings that mix scripts read better with the Latin term in the middle: «كيف أحول Excel إلى JSON؟».
- Don't hard-code `dir` (HTML isn't rendered anyway).

## 6. Arabic metadata

- `title`: ≤ 53 characters (the page adds " | MCP Data Kit"). Arabic titles run short; spend the room on
  the benefit ("بدون برمجة"، "مجانا"، "في المتصفح").
- `excerpt`: 120–160 characters; Arabic often lands at 110, so add a concrete detail, not padding.
- FAQ questions the way people ask: هل، كيف، ما، لماذا، كم. Answers 40–60 words.

## 7. Addresses and page language

An Arabic article lives at `/ar/blog/<slug>`. The middleware names the language from the address
(`src/middleware.js`, `src/landing/pageLanguage.js`), so the whole page is Arabic for a crawler
with no cookie: `<html lang="ar" dir="rtl">`, the Arabic site header, and `<article lang="ar"
dir="rtl">`. `/blog/<ar-slug>` (the old address) redirects (308) to it; `/fr/blog/<ar-slug>`
redirects to the French version when there is one, else to it. Its hreflang names the
EN and FR versions (shared `translation_key` = the bundle's topic) with `x-default` = the English one.

So inside an Arabic article, link `/ar/blog/<slug>` for other Arabic articles and `/ar/<tool>` for
the tools (`/ar/excel-to-json`): the validator refuses a bare `/excel-to-json` or a `/blog/…`
address for an Arabic article.
