#!/usr/bin/env python3
"""Validate an MCP Data Kit blog bundle (content/blog/<topic>.json) before generating its migration.

Usage:
  validate_bundle.py content/blog/<topic>.json [--update] [--live [ORIGIN]]

  --update  the slugs may exist already, in this topic's earlier bundle or migration (a refresh)
  --live    also accept links to articles that are only live (written in the admin screen), at their
            language address, and warn about linked articles that are not live yet. ORIGIN defaults to APP_URL.

Internal links use language addresses (src/utils/blog.js postPath, src/landing/locales.js): an English
article links /blog/<slug> and /<tool>, a French one /fr/blog/<slug> and /fr/<tool>, an Arabic one
/ar/blog/<slug> and /ar/<tool>. The versions of the bundle share translation_key = topic (hreflang).

ERROR = the migration would be wrong, or the page broken. WARN = SEO or quality advice: fix it, or
say why not. Exit code 1 when there is any ERROR.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
import urllib.parse
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _repo import (  # noqa: E402
    BUNDLE_RE, LIMITS, LOCALES, TITLE_SUFFIX, articles, base_path, blog_target, env_value, live_blog_pages,
    load_json, localized_prefixes, norm, post_path, repo_root, slugify, tool_pages, used_photos,
)

UTM_SOURCE = os.environ.get("UNSPLASH_UTM_SOURCE", "xlsx")
UPDATED = {"en": "Last updated", "fr": "Dernière mise à jour", "ar": "آخر تحديث"}
FAQ = {"en": ("faq", "frequently asked"), "fr": ("faq", "questions fréquentes"), "ar": ("الأسئلة الشائعة", "أسئلة شائعة")}
FLOOR = {"en": 1000, "fr": 1000, "ar": 800}
THIN = 500
LANG_NAMES = {"en": ("English",), "fr": ("Français", "French"), "ar": ("العربية", "Arabic")}

errors: list[str] = []
warns: list[str] = []


def err(msg: str) -> None:
    errors.append(msg)


def warn(msg: str) -> None:
    warns.append(msg)


# Markdown, read the way src/utils/markdown.js reads it
IMAGE = re.compile(r"!\[([^\]\n]*)\]\(([^()\s]+)\)")
LINK = re.compile(r"(?<!!)\[([^\]\n]+)\]\(([^()\s]+)\)")
BROKEN = re.compile(r"\]\(([^)\n]*\s[^)\n]*|[^)\n]*\([^)\n]*)\)")  # a space or "(" inside: not parsed as a link
LINK_URLS = re.compile(r"\]\((/[^)\s]+)\)")
HEADING = re.compile(r"^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$", re.M)
HTML_TAG = re.compile(r"<(/?)(p|div|span|a|img|br|h[1-6]|table|tr|td|th|ul|ol|li|strong|em|b|i|figure|figcaption|script|iframe|style)\b[^>]*>", re.I)


def safe_url(url: str, image: bool = False) -> bool:
    """safeUrl() of src/utils/markdown.js"""
    if re.search(r"[\s\\\x00-\x1f]", url):
        return False
    if re.match(r"^/(?!/)", url):
        return True
    if re.match(r"^https?://", url, re.I):
        return bool(urllib.parse.urlparse(url).netloc)
    return not image and (url.startswith("#") or bool(re.match(r"^mailto:[^\s@]+@[^\s@]+$", url, re.I)))


def is_cover(url: str) -> bool:
    """isCover() of src/utils/blog.js"""
    return bool(re.fullmatch(r"/blog-images/[\da-f-]{36}", url)) or bool(
        re.fullmatch(r"https://[^\s\"'<>\\]+", url) and urllib.parse.urlparse(url).netloc)


def strip_code(md: str) -> str:
    md = re.sub(r"^ {0,3}```.*?^ {0,3}```\s*$", "", md, flags=re.S | re.M)
    return re.sub(r"`[^`\n]+`", "", md)


def plain(md: str) -> str:
    t = IMAGE.sub("", md)
    t = LINK.sub(r"\1", t)
    t = re.sub(r"^ {0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+", "", t, flags=re.M)
    return re.sub(r"[*_~`|]", " ", t)


def words(md: str) -> int:
    return len(re.findall(r"[\w\u0600-\u06FF]+(?:['’][\w]+)?", plain(md)))


def first_paragraph(md: str) -> str:
    for block in re.split(r"\n\s*\n", md.strip()):
        b = block.strip()
        if b and not HEADING.match(b) and not IMAGE.fullmatch(b) and not b.startswith(("|", "```", "---")):
            return b
    return ""


def check_post(lang: str, p: dict, b: dict, ctx: dict) -> None:
    slug, title, excerpt, content = p.get("slug", ""), p.get("title", ""), p.get("excerpt", ""), p.get("content", "")
    fk = (p.get("focus_keyword") or "").strip()
    tag = f"[{lang}]"
    for field in ("slug", "title", "excerpt", "content", "focus_keyword"):
        if not str(p.get(field) or "").strip():
            err(f"{tag} empty {field}")

    # Slug: exactly what the app would store (src/utils/blog.js slugify), so its address resolves.
    if slug:
        if slugify(slug) != slug:
            err(f"{tag} slug '{slug}' is not in the app's form; slugify() gives '{slugify(slug)}'")
        elif not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
            warn(f"{tag} slug '{slug}' is not ASCII: allowed by the app, but the house rule is ASCII kebab (see arabic-seo.md)")
        if len(slug) > LIMITS["slug"]:
            err(f"{tag} slug longer than {LIMITS['slug']} characters")
        if len(slug) > 70:
            warn(f"{tag} slug {len(slug)} characters: keep it under ~70")
        other = ctx["arts"].get(slug)
        if other and other["topic"] != b.get("topic"):
            err(f"{tag} slug '{slug}' already belongs to {other['file']} (slugs are unique across all languages)")
        elif other and other["in_migration"] and not ctx["update"]:
            err(f"{tag} slug '{slug}' is already published by a migration: this is a refresh, pass --update"
                f" and scaffold with --refresh")
        if ctx["live"] is not None and slug in ctx["live"] and not other:
            err(f"{tag} slug '{slug}' is live but has no bundle (written in the admin screen): the upsert would overwrite it")

    # Lengths: app limits are errors, SEO targets are warnings.
    if len(title.strip()) > LIMITS["title"]:
        err(f"{tag} title {len(title)} characters (the app refuses over {LIMITS['title']})")
    elif len(title.strip() + TITLE_SUFFIX) > 60:
        warn(f"{tag} title + '{TITLE_SUFFIX}' = {len(title.strip() + TITLE_SUFFIX)} characters: Google cuts around 60;"
             f" the title is also the H1 and the only <title> source")
    if len(excerpt.strip()) > LIMITS["excerpt"]:
        err(f"{tag} excerpt {len(excerpt)} characters (the app refuses over {LIMITS['excerpt']})")
    elif excerpt and not 120 <= len(excerpt.strip()) <= 160:
        warn(f"{tag} excerpt {len(excerpt.strip())} characters: it is the meta description, aim for 120-160")
    if len(content) > LIMITS["content"]:
        err(f"{tag} content {len(content)} characters (the app refuses over {LIMITS['content']})")

    # Focus keyword: unique per language, in the title and the first paragraph.
    if fk:
        for s, a in ctx["arts"].items():
            if s != slug and a["lang"] == lang and a["topic"] != b.get("topic") and norm(a["focus_keyword"]) == norm(fk):
                err(f"{tag} focus keyword '{fk}' is already targeted by {post_path(s, a['lang'])}")
        for path, t in ctx["tools"].items():
            tk = norm((t.get("keywords") or {}).get(lang, ""))
            if tk and tk == norm(fk):
                err(f"{tag} focus keyword '{fk}' is the keyword of the tool landing {path}: the tool page owns it."
                    f" Target a question or a narrower intent, and link the tool")
            elif tk and (tk in norm(fk) or norm(fk) in tk):
                warn(f"{tag} focus keyword '{fk}' overlaps the {path} landing keyword '{tk}': check the SERPs differ")
        in_title, in_intro = norm(fk) in norm(title), norm(fk) in norm(plain(first_paragraph(content)))
        if not in_title and not in_intro:
            err(f"{tag} focus keyword '{fk}' is in neither the title nor the first paragraph")
        elif not in_title:
            warn(f"{tag} focus keyword '{fk}' not in the title")
        elif not in_intro:
            warn(f"{tag} focus keyword '{fk}' not in the first paragraph")

    body = strip_code(content)
    n = words(content)
    if n < THIN:
        err(f"{tag} {n} words: thin content (under {THIN})")
    elif n < FLOOR[lang]:
        warn(f"{tag} {n} words (floor {FLOOR[lang]})")
    elif n > 2600:
        warn(f"{tag} {n} words: long; check every section earns its place")

    heads = [(len(h), t) for h, t in HEADING.findall(body)]
    if any(level == 1 for level, _ in heads):
        warn(f"{tag} '# ' heading in the body: the page title is the H1, and the renderer turns it into an H2. Use '## '")
    h2 = [t for level, t in heads if level <= 2]
    if len(h2) < 5:
        warn(f"{tag} {len(h2)} H2 sections (aim for 6-9)")
    if fk and h2 and not any(norm(re.sub(r"^how to\s+", "", fk, flags=re.I)) in norm(t) for t in h2):
        warn(f"{tag} focus keyword in no H2: prefix one H2 with it")
    if not any(any(k in t.lower() for k in FAQ[lang]) for t in h2):
        warn(f"{tag} no FAQ section ('## {('FAQ', 'Questions fréquentes', 'الأسئلة الشائعة')[LOCALES.index(lang)]}')")
    if "|" not in body or not re.search(r"^\s*\|?\s*:?-{3,}", body, re.M):
        warn(f"{tag} no Markdown table")
    if UPDATED[lang] not in content:
        warn(f"{tag} no '{UPDATED[lang]}' line")
    for m in HTML_TAG.finditer(body):
        err(f"{tag} raw HTML {m.group(0)[:40]}: the renderer shows it as text. Use Markdown")
        break
    for m in BROKEN.finditer(body):
        err(f"{tag} link or image target with a space or parenthesis, which the renderer won't parse: ]({m.group(1)[:60]})")

    check_links(lang, slug, body, b, ctx)
    check_images(lang, p, content, ctx)


def check_links(lang: str, slug: str, body: str, b: dict, ctx: dict) -> None:
    tag = f"[{lang}]"
    links = [(t, u) for t, u in LINK.findall(body)]
    siblings = {p.get("slug"): l for l, p in (b.get("posts") or {}).items() if isinstance(p, dict)}
    blog, tools, external = set(), set(), []
    for text, url in links:
        if not safe_url(url):
            err(f"{tag} link '{url[:60]}' is dropped by the renderer (only /path, http(s), #, mailto)")
            continue
        host = ctx["own_host"]
        if host and urllib.parse.urlparse(url).netloc.lower() in (host, "www." + host):
            err(f"{tag} absolute link to our own site {url[:60]}: use the relative path")
            continue
        if url.startswith("#"):
            warn(f"{tag} anchor link {url}: headings have no id, so it goes nowhere")
            continue
        if re.match(r"^https?://", url, re.I):
            external.append(url)
            if url.startswith("http://"):
                warn(f"{tag} http:// link {url[:60]}: use https")
            continue
        if url.startswith("mailto:"):
            continue
        path = urllib.parse.unquote(url.split("#")[0].split("?")[0]).rstrip("/") or "/"
        if re.match(r"^/en(/|$)", path):
            err(f"{tag} links {path}: English pages have no /en prefix, link {base_path(path)}")
            continue
        bt = blog_target(path)
        if bt:
            check_blog_link(tag, lang, slug, path, bt, siblings, blog, ctx)
            continue
        bp = base_path(path)
        prefix = path[1:3] if bp != path else None
        if bp not in ctx["tools"]:
            err(f"{tag} links {path}, which is not a known page (src/app/sitemap.js, src/landing/locales.js)")
            continue
        page = ctx["tools"][bp]
        if prefix and prefix not in page["locales"]:
            err(f"{tag} links {path}, but {bp} has no /{prefix}/ address: link {bp}")
            continue
        if page["kind"] == "tool":
            tools.add(bp)
        if not prefix and lang != "en" and lang in page["locales"]:
            msg = f"{tag} links {bp}: a {lang} article links the {lang} address {post_path_of(bp, lang)}"
            if page["kind"] == "tool":
                err(msg)  # the tool pages have localized addresses with hreflang
            else:
                warn(msg)
        elif prefix and prefix != lang:
            warn(f"{tag} links {path}, the /{prefix}/ version, from a {lang} article: link {post_path_of(bp, lang)}")
    if not tools:
        err(f"{tag} no link to a tool page (one of {', '.join(p for p, t in ctx['tools'].items() if t['kind'] == 'tool')})")
    elif b.get("tool") and base_path(b["tool"]) not in tools:
        warn(f"{tag} never links the bundle's main tool {b['tool']}")
    available = sum(1 for s, a in ctx["arts"].items() if a["lang"] == lang and a["topic"] != b.get("topic"))
    blog_addr = "/blog/<slug>" if lang == "en" else f"/{lang}/blog/<slug>"
    if available >= 3 and not blog:
        err(f"{tag} no {blog_addr} link although {available} other {lang} articles exist (3+ expected)")
    elif available >= 3 and len(blog) < 3:
        warn(f"{tag} {len(blog)} distinct {blog_addr} links (3+ expected; {available} {lang} articles exist)")
    elif len(blog) > 8:
        warn(f"{tag} {len(blog)} distinct {blog_addr} links: keep it under 8")
    # No check that the "Also in" line is there: the pages name their versions with hreflang
    # (translation_key = topic). The line is optional; when present, check_blog_link checks its addresses.
    if not external and not b.get("sources"):
        warn(f"{tag} no external source linked and no bundle 'sources'")
    vague = [t for t, _ in links if norm(t) in ("here", "click here", "ici", "cliquez ici", "هنا", "this article", "cet article")]
    if vague:
        warn(f"{tag} vague anchor text {vague[:3]}: describe the target page")


def post_path_of(base: str, lang: str) -> str:
    """/excel-to-json in a language: /fr/excel-to-json; "/" -> /fr."""
    if lang == "en":
        return base
    return f"/{lang}" if base == "/" else f"/{lang}{base}"


def check_blog_link(tag: str, lang: str, slug: str, path: str, bt: tuple[str, str], siblings: dict, blog: set,
                    ctx: dict) -> None:
    """A link to an article: it must exist, at the address of its own language (/blog, /fr/blog, /ar/blog).
    The app would redirect a wrong one (308), but a link through a redirect is a wasted hop for crawlers."""
    addr_lang, target = bt
    if target == slug:
        if addr_lang != lang:
            err(f"{tag} links itself at {path}: its address is {post_path(slug, lang)}")
        return
    if target in siblings:  # the optional "Also in" line to its own translations
        own = post_path(target, siblings[target])
        if addr_lang != siblings[target]:
            err(f"{tag} links its {siblings[target]} translation at {path}: its address is {own}")
        return
    known = ctx["arts"].get(target)
    live_lang = (ctx["live"] or {}).get(target)
    target_lang = known["lang"] if known else live_lang
    if not target_lang:
        err(f"{tag} links {path}: no article has the slug '{target}'"
            + ("" if ctx["live"] is not None else " (run with --live if it was written in the admin screen)"))
        return
    own = post_path(target, target_lang)
    if addr_lang != target_lang:
        err(f"{tag} links {path}, but '{target}' is a {target_lang} article: its address is {own}")
        return
    if target_lang != lang:
        warn(f"{tag} links {own}, an article in '{target_lang}': link the {lang} one if it exists")
    else:
        blog.add(target)
    if known and ctx["live"] is not None and target not in ctx["live"]:
        warn(f"{tag} {own} is not live yet")


def check_images(lang: str, p: dict, content: str, ctx: dict) -> None:
    tag = f"[{lang}]"
    lines = content.split("\n")
    for i, line in enumerate(lines):
        for alt, url in IMAGE.findall(line):
            if not alt.strip():
                err(f"{tag} image without alt text: {url[:60]}")
            if not safe_url(url, image=True):
                err(f"{tag} image {url[:60]} is dropped by the renderer (https:// or /blog-images/<id> only)")
            if url.startswith("/") and not url.startswith("/blog-images/"):
                if not (repo_root() / "public" / url.lstrip("/").split("?")[0]).is_file():
                    err(f"{tag} image {url} is not a file in public/")
            if line.strip() != f"![{alt}]({url})":
                warn(f"{tag} image not alone on its line: it renders inline, not as a figure ({url[:50]})")
            if "images.unsplash.com" in url:
                after = "\n".join(lines[i + 1:i + 4])
                if not re.search(r"unsplash\.com/@[^)\s]+utm_source=" + re.escape(UTM_SOURCE), after) or "Unsplash" not in after:
                    err(f"{tag} Unsplash image without a credit line under it: "
                         f"*Photo: [Name](https://unsplash.com/@user?utm_source={UTM_SOURCE}&utm_medium=referral) on Unsplash*")
            check_reuse(tag, url, ctx)
    cover = p.get("cover") or {}
    url = cover.get("url", "")
    if not url:
        warn(f"{tag} no cover image (cards and social previews use it)")
        return
    if not is_cover(url):
        err(f"{tag} cover url refused by the app (https:// without quotes or spaces, or /blog-images/<uuid>)")
    if "images.unsplash.com" in url:
        cred = cover.get("credit") or {}
        if not cred.get("name") or f"utm_source={UTM_SOURCE}" not in cred.get("url", ""):
            err(f"{tag} cover credit needs name and url with utm_source={UTM_SOURCE}&utm_medium=referral")
        elif cred["url"] not in content:
            err(f"{tag} the cover's credit is not in the content: the page shows the cover without a caption,"
                f" so end the article with the 'Cover photo: …' line")
    check_reuse(tag, url, ctx)


def check_reuse(tag: str, url: str, ctx: dict) -> None:
    m = re.search(r"(photo-[A-Za-z0-9_-]+)", url)
    if m and m.group(1) in ctx["photos"]:
        err(f"{tag} photo {m.group(1)} is already used by {ctx['photos'][m.group(1)]}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("bundle")
    ap.add_argument("--update", action="store_true")
    ap.add_argument("--live", nargs="?", const="", metavar="ORIGIN")
    args = ap.parse_args()

    path = Path(args.bundle).resolve()
    b = load_json(path)
    live = None
    if args.live is not None:
        origin = args.live or env_value("APP_URL")
        live = live_blog_pages(origin) if origin else None
        if live is None:
            warn("--live: live sitemap not read; links checked against the repo only")
    app_url = env_value("APP_URL") or ""
    ctx = {
        "arts": articles(), "tools": tool_pages(), "prefixes": localized_prefixes(), "update": args.update,
        "live": live, "photos": used_photos(exclude_file=path.name),
        "own_host": urllib.parse.urlparse(app_url).netloc.lower().removeprefix("www.") if app_url else "",
    }

    topic = b.get("topic", "")
    if not BUNDLE_RE.fullmatch(topic or ""):
        err(f"topic '{topic}' must be lowercase ASCII kebab")
    elif path.stem != topic:
        err(f"file name {path.name} must be {topic}.json")
    elif slugify(topic) != topic or len(topic) > LIMITS["translationKey"]:
        err(f"topic '{topic}' is also every row's translation_key: it must be slugify()'s output, at most"
            f" {LIMITS['translationKey']} characters")
    for key in ("pillar", "tool", "posts"):
        if not b.get(key):
            err(f"bundle has no '{key}'")
    if b.get("tool") and base_path(b["tool"]) not in ctx["tools"]:
        err(f"tool '{b['tool']}' is not a page of src/app/sitemap.js")
    posts = b.get("posts") or {}
    wanted = b.get("locales") or list(LOCALES)
    for lang in wanted:
        if lang not in LOCALES:
            err(f"locale '{lang}' is not one of {LOCALES}")
        elif lang not in posts:
            err(f"no '{lang}' post (the bundle's locales are {wanted}; set \"locales\" to ship fewer)")
    for lang in posts:
        if lang not in wanted:
            err(f"post '{lang}' is not in the bundle's locales {wanted}")
    if b.get("locales") and sorted(b["locales"]) != sorted(LOCALES):
        warn(f"only {b['locales']}: say why in the report (all three is the default)")
    slugs = [p.get("slug") for p in posts.values() if isinstance(p, dict)]
    if len(slugs) != len(set(slugs)):
        err("two languages share a slug: each row needs its own (slugs are unique across the posts table)")
    if not b.get("sources"):
        warn("no 'sources': every number in the text needs one (url, publisher, date)")
    for i, s in enumerate(b.get("sources") or []):
        if not (s.get("url", "").startswith("https://") and s.get("publisher") and s.get("date")):
            warn(f"sources[{i}] needs https url, publisher and date")
    if errors:
        report(path)

    for lang in wanted:
        if isinstance(posts.get(lang), dict):
            check_post(lang, posts[lang], b, ctx)

    new_slugs = {p.get("slug"): l for l, p in posts.items() if isinstance(p, dict)}
    for i, link in enumerate(b.get("inbound_links") or []):
        target = ctx["arts"].get(link.get("slug", ""))
        if not target:
            err(f"inbound_links[{i}]: '{link.get('slug')}' has no bundle or migration (only those can be edited by SQL safely)")
            continue
        md = link.get("markdown", "")
        mine = [(bt, u) for u in LINK_URLS.findall(md) if (bt := blog_target(u)) and bt[1] in new_slugs]
        if not mine:
            err(f"inbound_links[{i}] doesn't link one of this bundle's slugs")
        for (addr_lang, s), u in mine:
            if new_slugs[s] != target["lang"]:
                err(f"inbound_links[{i}] links a {new_slugs[s]} post from a {target['lang']} article")
            elif addr_lang != new_slugs[s]:
                err(f"inbound_links[{i}] links {u}: the address of '{s}' is {post_path(s, new_slugs[s])}")
        if HTML_TAG.search(md) or "\n\n" in md.strip():
            err(f"inbound_links[{i}] must be one Markdown paragraph")
    report(path)


def report(path: Path) -> None:
    for w in warns:
        print(f"WARN  {w}")
    for e in errors:
        print(f"ERROR {e}")
    print(f"{path.name}: {len(errors)} error(s), {len(warns)} warning(s)")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
