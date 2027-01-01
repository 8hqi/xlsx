# Indexation sprint (`index-sprint <topic>`)

Run it the day the article is deployed. A new page gets discovered faster when it's in the sitemap,
linked from pages already indexed (the inbound links and the blog list do that), and submitted
directly. Do every check with real requests, and report what you saw, not what should be true.

## URLs

The production origin is `APP_URL` (ask the user if it isn't set; don't guess). Each language is its
own slug at its own address (`postPath` in `src/utils/blog.js`):

```
<origin>/blog/<en-slug>
<origin>/fr/blog/<fr-slug>
<origin>/ar/blog/<ar-slug>
```
Also resubmit the articles that got an `inbound_links` paragraph (their content changed), at their
language address, and the lists `<origin>/blog`, `<origin>/fr/blog`, `<origin>/ar/blog`.

## 1. Live and correct (curl)

```bash
O=https://<origin>
for u in /blog/<en-slug> /fr/blog/<fr-slug> /ar/blog/<ar-slug>; do
  curl -s -o /tmp/p.html -w "$u %{http_code}\n" "$O$u"
  grep -o '<html[^>]*>' /tmp/p.html               # lang and dir of the page
  grep -o '<link rel="canonical"[^>]*>' /tmp/p.html
  grep -io '<link rel="alternate" hreflang="[^"]*"[^>]*>' /tmp/p.html   # Next.js writes hrefLang
  grep -o '<meta name="robots"[^>]*>' /tmp/p.html
  grep -o '<title>[^<]*</title>' /tmp/p.html
  grep -o '<meta name="description"[^>]*>' /tmp/p.html
  grep -o '<article[^>]*>' /tmp/p.html            # lang and dir of the article
done
```
Expect, for each URL:
- HTTP 200 (not a redirect: the URL is the article's own address);
- `<html lang="fr">` on `/fr/blog/…`, `<html lang="ar" dir="rtl">` on `/ar/blog/…` (from the address);
- canonical = its own address on the origin (`<origin>/fr/blog/<fr-slug>`, never the English one);
- hreflang: when all three languages are published, **3 links + `x-default`**: `en` →
  `/blog/<en-slug>`, `fr` → `/fr/blog/<fr-slug>`, `ar` → `/ar/blog/<ar-slug>`, `x-default` → the
  English one, the same set on all three pages. Fewer means a row is missing, not published, or has
  another `translation_key` (the scaffold sets it to the topic); a single-language article has none;
- no `noindex` (a draft gets one: the migration didn't run, or `status` isn't `published`);
- `<title>` = the title + " | MCP Data Kit", once; the description = the excerpt;
- `<article lang="ar" dir="rtl">` for Arabic.

Old and wrong-language addresses redirect permanently (308):
```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$O/blog/<fr-slug>"      # 308 -> $O/fr/blog/<fr-slug>
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$O/blog/<ar-slug>"      # 308 -> $O/ar/blog/<ar-slug>
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$O/fr/blog/<en-slug>"   # 308 -> $O/fr/blog/<fr-slug>
```
The tool pages linked from the article have hreflang too (`localeAlternates` in
`src/landing/locales.js`); check one the article links:
```bash
curl -s "$O/fr/excel-to-json" | grep -io '<link rel="alternate" hreflang="[^"]*"[^>]*>'
```
Expect `en`, `fr`, `ar` and `x-default`, each pointing at an existing URL. Use `seo-hreflang` when
something looks off (missing return links, a version pointing at a redirect).

## 2. Sitemap and robots

```bash
curl -s "$O/sitemap.xml" | grep -c -e "/blog/<en-slug></loc>" -e "/fr/blog/<fr-slug></loc>" -e "/ar/blog/<ar-slug></loc>"
curl -s "$O/sitemap.xml" | grep -A6 "/fr/blog/<fr-slug></loc>"     # its alternates and lastmod
curl -s "$O/robots.txt"
```
Expect 3 (one `<loc>` per language, each at its language address, none at `/blog/<fr-slug>`), each
entry with `xhtml:link` alternates for en/fr/ar + `x-default`, and `/blog`, `/fr/blog`, `/ar/blog`
not disallowed. `src/app/sitemap.js` sets `lastModified` = `updated_at`, so a refresh migration
moves it. A missing entry means the migration didn't run in production (check the container log for
`prisma migrate deploy`) or the post isn't published.

## 3. Google: URL Inspection

There's no public API to request indexing; it's manual. Give the user a numbered list, articles
first:
```
Search Console → property <origin> → URL Inspection → paste → "Request indexing"
1. <origin>/blog/<en-slug>
2. <origin>/fr/blog/<fr-slug>
3. <origin>/ar/blog/<ar-slug>
4. <origin>/<lang>/blog/<inbound-slug>   (one per inbound_links entry, at its language address)
```
Quota is about 10–12 requests a day, so most important first. In the inspection result, check that
"User-declared canonical" and "Google-selected canonical" are both the inspected URL. Also submit
`<origin>/sitemap.xml` under Sitemaps once (it's already referenced by `robots.txt`). With
`seo-google` configured, read each URL's index status (the URL Inspection API reads but can't submit).

## 4. Bing, Yandex and others: IndexNow (`seo-bing`)

IndexNow needs a key file at `<origin>/<key>.txt` containing the key. **Status (2027-01-01): key
`a5b192d1ef8be0371492fdc7fc444d63`, file `public/a5b192d1ef8be0371492fdc7fc444d63.txt`** (created
with the user's approval). Reuse it; never create a second one. Check it's live
(`curl <origin>/<key>.txt` returns the key), then:

```bash
curl -s -X POST https://api.indexnow.org/indexnow -H "Content-Type: application/json" -d '{
  "host": "<host>", "key": "<key>", "keyLocation": "https://<host>/<key>.txt",
  "urlList": ["https://<host>/blog/<en-slug>", "https://<host>/fr/blog/<fr-slug>", "https://<host>/ar/blog/<ar-slug>"]
}'
```
Expect 200 or 202. 403 means the key file isn't reachable.

## 5. Follow-up (put it in the report)

- Day 3–7: is each language indexed at its own address (URL Inspection, or `site:<host>/fr/blog/<fr-slug>`)?
  If not, look for a canonical, hreflang, robots or internal-link problem before resubmitting.
- Day 28: first KPI read per language (impressions, position, clicks); see `strategy.md` §6.
- At positions 5–15 after 4–6 weeks: on the refresh list.

## Report template

```
Index sprint: <topic> (<date>)
Live:       /blog/<en> 200 · /fr/blog/<fr> 200 · /ar/blog/<ar> 200   html lang OK · canonical = own address · no noindex · titles OK
hreflang:   en/fr/ar + x-default on all three, same set
Redirects:  /blog/<fr-slug> 308 → /fr/blog/<fr-slug> · /blog/<ar-slug> 308 → /ar/blog/<ar-slug>
Sitemap:    3/3 URLs at their language address, with alternates · robots allows /blog
Tool pages: /fr/<tool> hreflang en/fr/ar/x-default OK
Google:     submit manually, in this order: …
IndexNow:   submitted 202 (or: not set up, needs a key file)
Next check: <date + 7 days>
```
