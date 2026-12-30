# Article bundle schema

File: `content/blog/<topic>.json`, one per article, holding every language. Build it with
`scripts/build_bundle.py` from `.md` files in the scratchpad, not by hand: Markdown inside JSON
strings is where quotes and newlines go wrong.

```jsonc
{
  "topic": "nested-json-to-excel",       // = file name; migration folder <ts>_blog_nested_json_to_excel;
                                          //   also every row's translation_key (ties the versions: hreflang)
  "pillar": "excel-json",                 // pillar id from strategy.md §3
  "tool": "/excel-to-json",               // the main tool page (validator: linked by every language)
  "locales": ["en", "fr", "ar"],          // optional; default all three. Fewer only with a reason
  "updated": "2027-01",                   // month of the "Last updated" line
  "sources": [                            // every number or third-party behaviour in the text
    {"url": "https://…", "publisher": "Microsoft", "date": "2026-11-04", "fact": "Excel row limit 1,048,576"}
  ],
  "posts": {
    "en": {
      "slug": "nested-json-to-excel",     // unique across ALL posts (any language); see "Slugs" below
      "title": "How to convert nested JSON to Excel",   // H1 and <title> ("<title> | MCP Data Kit"); ≤ 53 chars
      "excerpt": "…",                     // meta description and card text; 120–160 chars (app max 300)
      "focus_keyword": "convert nested json to excel",
      "secondary_keywords": ["flatten json to excel", "json to excel nested"],
      "cover": {
        "url": "https://images.unsplash.com/photo-…?ixid=…&w=1080",
        "unsplash_id": "AbC123",
        "credit": {"name": "Jane Doe", "url": "https://unsplash.com/@jane?utm_source=xlsx&utm_medium=referral"}
      },
      "content": "Markdown…"             // see "Markdown" below
    },
    "fr": { … }, "ar": { … }
  },
  "inbound_links": [                      // optional: one paragraph appended to an OLDER article
    {"slug": "older-article-slug", "markdown": "Next: [flatten nested JSON into a sheet](/blog/nested-json-to-excel)."}
    // into a French article: "… (/fr/blog/convertir-json-imbrique-en-excel)": the new article at the older one's language address
  ]
}
```

## What the app stores and shows (read from the code)

| Column (`posts`) | From | Shown as |
|---|---|---|
| `slug` | `posts.<lang>.slug` | the address `/blog/<slug>` (en), `/fr/blog/<slug>`, `/ar/blog/<slug>` (`postPath`), also the canonical (`src/app/blog/[slug]/page.jsx`) |
| `lang` | the key (`en`/`fr`/`ar`) | the address prefix, so `<html lang dir>` and the site header; `<article lang dir>`; the lists `/fr/blog`, `/ar/blog` put their language first |
| `translation_key` | the bundle's `topic` (slugified, ≤ 100) | `alternates.languages` (hreflang) to every published row with the same key, `x-default` = the English one; sitemap alternates; where a wrong-language address redirects |
| `title` | `title` | H1, and `<title>` = `title + " | MCP Data Kit"`, og:title |
| `excerpt` | `excerpt` | meta description, og:description, card text |
| `content` | `content` | Markdown rendered by `src/Components/Blog/Markdown.jsx` |
| `cover_url` | `cover.url` | cover image (with `alt=""`), card image, og:image |
| `status` | always `'published'` | drafts are `noindex` and visible to admins only |
| `published_at` | `CURRENT_TIMESTAMP` at deploy, kept on refresh | date shown |
| `updated_at` | `CURRENT_TIMESTAMP` on every run | sitemap `lastModified` (a refresh is signalled) |
| `author_id` | `NULL` (or `--author-email`) | not shown anywhere |

There is **no** SEO title, meta description, FAQ, tags or category field: the title is the
`<title>`, the excerpt is the description, the FAQ is a Markdown section. The translation field is
`translation_key`, set by the scaffold, never in the bundle.

## Slugs

- The app keeps what `slugify()` (`src/utils/blog.js`) returns: lowercase, accents removed, Arabic
  letters kept, runs of anything else become `-`, at most 100 characters. The validator requires
  `slugify(slug) == slug`, so the URL resolves exactly.
- `posts.slug` is unique across every language: each language needs its own.
- House rule: **ASCII kebab in all three languages**, built from the language's own keyword for
  EN and FR (`nested-json-to-excel`, `convertir-json-imbrique-en-excel`), and for Arabic the
  English slug plus `-ar` (`nested-json-to-excel-ar`). Arabic-script slugs work but become
  `%D8%AA%D8%AD…` when copied into chats, docs and backlinks, and a typo is invisible. The
  validator only warns on non-ASCII.
- Never change a published slug: the app only redirects between the language addresses of one slug
  (`/blog/<fr-slug>` → `/fr/blog/<fr-slug>`), never from an old slug to a new one.

## Markdown (what `src/utils/markdown.js` understands)

Nothing is read as HTML: a `<div>` shows as text (validator ERROR).

| Write | Renders | Notes |
|---|---|---|
| `## Question?` | `<h2>` | `#` also becomes h2 (the page title is the only h1); levels clamp to 2–4. Headings have no `id`, so `#anchor` links go nowhere |
| `**bold**`, `*italic*`, `~~struck~~`, `` `code` `` | inline | code is `dir="ltr"`, good for Arabic |
| ```` ``` ```` fences | `<pre dir="ltr">` | for JSON samples |
| `- item`, `1. item` | lists | |
| `> quote` | blockquote | |
| `\| a \| b \|` + `\|---\|---\|` | table | scrollable wrapper |
| `---` | `<hr>` | |
| `[text](/fr/excel-to-json)` | `<a href>` | relative paths, `https://`, `#`, `mailto:` only. No space or `(` in the URL. Internal links at the article's language address (`link-building.md`) |
| `[text](https://…)` | `<a target="_blank" rel="noopener noreferrer">` | external links open a new tab by themselves |
| `![alt](https://…)` alone on its line | `<figure><img loading="lazy">` | no caption element: the credit is the next paragraph |
| a single newline inside a paragraph | `<br>` | **write each paragraph on one line** |

## Images: how they get in

Checked in the code on 2026-12-30:
- `cover_url` accepts any `https://` URL without quotes, spaces or backslashes, or
  `/blog-images/<uuid>` (`isCover` in `src/utils/blog.js`). Inline images accept `https://` or
  a site path (`safeUrl` in `src/utils/markdown.js`).
- They're plain `<img>` tags (no `next/image`, so no `remotePatterns`), and no Content Security
  Policy restricts `img-src` on blog pages (`src/middleware.js`, `next.config.mjs`). So
  **`images.unsplash.com` hotlinks work** for the cover and inline images, and Unsplash's API terms
  require hotlinking the returned URL anyway.
- `/blog-images/<uuid>` serves pictures uploaded in the admin editor, stored as bytes in
  `blog_images`. A migration can't sensibly carry them, so **screenshots of the tool** go in
  through `public/images/blog/<topic>/<name>.webp` (a committed file, linked as
  `/images/blog/<topic>/<name>.webp`), compressed under ~150 KB. That's a file outside the
  bundle: list it in the report. The cover only accepts `https://` or `/blog-images/<uuid>`, so a
  screenshot used as the cover needs its absolute address (`https://<origin>/images/blog/…`), which
  only works once deployed: prefer an Unsplash cover and screenshots inline.

Unsplash credits (the validator checks both):
```markdown
![A laptop showing a spreadsheet with nested columns](https://images.unsplash.com/photo-…&w=1080)

*Photo: [Jane Doe](https://unsplash.com/@jane?utm_source=xlsx&utm_medium=referral) on Unsplash*
```
French: `*Photo : [Name](…) sur Unsplash*`. Arabic: `*الصورة: [Name](…) على Unsplash*`.
The cover shows without a caption, so end each article with its credit:
`*Cover photo: [Name](…) on Unsplash.*` / `*Photo de couverture : … sur Unsplash.*` / `*صورة الغلاف: … على Unsplash.*`
`utm_source` must be the Unsplash application's name (default `xlsx`; set `UNSPLASH_UTM_SOURCE`
if the registered app has another name).

## Article skeleton (per language)

1. First paragraph: the answer in one or two sentences, the focus keyword in **bold**, and a link
   to the main tool in the reader's language (`/fr/excel-to-json` for French).
2. `*Last updated: January 2027.*` (`*Dernière mise à jour : janvier 2027.*`, `*آخر تحديث: يناير 2027.*`)
3. 6–9 `##` sections, phrased as questions where natural, one of them starting with the focus
   keyword. Include a table, a worked example with a small sample (a 3–5 row sheet and the JSON it
   becomes, in a code fence), the steps in the tool as a numbered list, and common mistakes.
4. `## FAQ` (`## Questions fréquentes`, `## الأسئلة الشائعة`) with 4–6 `### questions` and
   40–60-word answers.
5. A closing paragraph with the call to action: open the tool, no account needed, the file stays
   in the browser.
6. Optional: a translations line for readers, `Also in: [Français](/fr/blog/<fr-slug>) · [العربية](/ar/blog/<ar-slug>)`
   (each version at its own address). Search engines don't need it: hreflang ties the versions.
7. The cover credit line.

## Migration and test (generated by `scripts/scaffold_migration.py`)

- Folder `prisma/migrations/<YYYYMMDDHHMMSS>_blog_<topic>` (UTC, the Prisma format; one minute after
  the latest existing migration if that's later than now, since some are dated ahead). A refresh
  is `<ts>_blog_<topic>_update`.
- One `INSERT INTO "posts" … ON CONFLICT ("slug") DO UPDATE` per language: `status 'published'`,
  `translation_key = '<topic>'` (set and updated, so a refresh can tie a row that lacked it),
  `published_at = COALESCE(existing, now)`, `author_id = COALESCE(existing, new)`,
  `updated_at = CURRENT_TIMESTAMP` (the column has no database default: Prisma fills it, so the
  SQL must). Slug and lang are plain-quoted (slugify output can't contain a quote); every text is
  dollar-quoted with a tag (`$xlsx_blog$`, or `$xlsx_blog_N$`) that the text doesn't contain.
- `inbound_links`: `UPDATE … SET content = content || E'\n\n' || <paragraph> WHERE slug = … AND
  position('](<new address>)' in content) = 0` (`/fr/blog/<new>` in a French article), so a re-run
  never appends twice. The scaffold refuses a paragraph that links the new article at another
  language's address.
- **Author: `NULL` by default.** The byline isn't displayed anywhere, user ids differ between
  local and production, and "the first admin" depends on who seeded which database (the seed's
  `admin@xlsx.com` locally, a real person in production), so a migration that picks one is
  non-deterministic and could fail where no admin exists. `--author-email` sets
  `(SELECT id FROM users WHERE email = …)`, which is `NULL` where that account doesn't exist.
- The test `src/content/blog/<topic>.test.js` reads the bundle and the topic's **latest**
  migration and checks every language row: slug, exact texts (a dollar-quoting mistake would show
  here), `translation_key` = the topic, status, the upsert clauses, that `readPost()` accepts it as an admin would write it, and
  that `parseMarkdown()` leaves no unparsed `](` or `![`. A refresh keeps the same test.

Verified on 2026-12-30 on PostgreSQL 16: the generated SQL applied on top of every existing
migration, a re-run kept `published_at`, and the inbound paragraph was appended once. The
`translation_key` column came after that run: the new SQL is checked by the generated Jest test
only, not yet applied to a database (it needs `20270101100000_blog_translations` first, which sorts
before any new blog migration).
