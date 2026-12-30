#!/usr/bin/env python3
"""Turn a validated bundle into the Prisma migration that publishes it, plus its Jest test.

Usage:
  scaffold_migration.py content/blog/<topic>.json --doc "One sentence: what this publishes and why."
                        [--refresh] [--author-email someone@example.com] [--root DIR] [--dry-run]

Writes (never overwrites):
  prisma/migrations/<YYYYMMDDHHMMSS>_blog_<topic>/migration.sql          (first publication)
  prisma/migrations/<YYYYMMDDHHMMSS>_blog_<topic>_update/migration.sql   (--refresh)
  src/content/blog/<topic>.test.js                                       (first publication only; it always
                                                                          checks the topic's latest migration)

The SQL upserts one "posts" row per language by slug: status 'published', translation_key = the topic (the
versions share it, so the pages and the sitemap name each other with hreflang), published_at kept when the
row already has one, every text dollar-quoted with a tag the text doesn't contain. The timestamp sorts after
every existing migration, even ones dated in the future.

--author-email  byline from that account (SELECT by e-mail; NULL when it doesn't exist there). Default: NULL.
--root DIR      read the bundle and write the files under DIR instead of the repo (to try the scaffold on
                a sample: the existing migrations of the repo still set the timestamp floor).
"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _repo import LIMITS, LOCALES, blog_target, load_json, migrations_dir, post_path, repo_root, slugify  # noqa: E402

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "article.test.js.tmpl"
TS_FORMAT = "%Y%m%d%H%M%S"


def dollar(text: str, tag: str) -> str:
    return f"${tag}${text}${tag}$"


def pick_tag(texts: list[str]) -> str:
    """A dollar-quote tag that appears in none of the texts, so nothing in the Markdown can close the string."""
    joined = "\n".join(texts)
    tag, n = "xlsx_blog", 0
    while f"${tag}$" in joined:
        n += 1
        tag = f"xlsx_blog_{n}"
    return tag


def next_timestamp(*dirs: Path) -> str:
    """Now (UTC), or one minute after the latest existing migration if that is later."""
    stamps = []
    for d in dirs:
        if d.is_dir():
            stamps += [p.name[:14] for p in d.iterdir() if p.is_dir() and re.match(r"^\d{14}_", p.name)]
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None, microsecond=0)
    if stamps:
        latest = dt.datetime.strptime(max(stamps), TS_FORMAT) + dt.timedelta(minutes=1)
        now = max(now, latest.replace(second=0))
    return now.strftime(TS_FORMAT)


def translation_key(topic: str) -> str:
    """What readPost() in src/utils/blog.js stores for this key: slugify(topic). Plain-quoted in the SQL."""
    key = slugify(topic)
    if not key or len(key) > LIMITS["translationKey"] or not re.fullmatch(r"[^'\s\\]+", key):
        raise SystemExit(f"topic '{topic}' doesn't make a translation key: run validate_bundle.py first")
    return key


def inbound_address(b: dict, link: dict) -> tuple[str, str]:
    """(the link as written, the article it is appended to's address) for an inbound_links entry. The link must
    be the new article's address in the language of the article it goes into (/fr/blog/<fr-slug> for French)."""
    by_slug = {p["slug"]: lang for lang, p in b["posts"].items()}
    for url in re.findall(r"\]\((/[^)\s#?]+)\)", link["markdown"]):
        bt = blog_target(url)
        if bt and bt[1] in by_slug:
            lang = by_slug[bt[1]]
            if bt[0] != lang:
                raise SystemExit(f"inbound link to {url}: its address is {post_path(bt[1], lang)} (run validate_bundle.py)")
            return url, post_path(link["slug"], lang)
    raise SystemExit(f"inbound link into '{link['slug']}' doesn't link this bundle (run validate_bundle.py)")


def build_sql(b: dict, doc: str, author_email: str | None, refresh: bool) -> str:
    langs = b.get("locales") or list(LOCALES)
    posts = [(lang, b["posts"][lang]) for lang in langs]
    key = translation_key(b["topic"])
    texts = [str(v) for _, p in posts for v in (p["title"], p["excerpt"], p["content"], (p.get("cover") or {}).get("url", ""))]
    texts += [l.get("markdown", "") for l in b.get("inbound_links") or []]
    tag = pick_tag(texts)
    if author_email:
        if not re.fullmatch(r"[^\s'\"\\@]+@[^\s'\"\\@]+", author_email):
            raise SystemExit("--author-email looks wrong")
        author = f"(SELECT \"id\" FROM \"users\" WHERE \"email\" = '{author_email.lower()}')"
    else:
        author = "NULL"

    out = [
        f"-- Blog: {'refresh of' if refresh else 'publishes'} \"{b['topic']}\" ({', '.join(langs)}), from content/blog/{b['topic']}.json.",
        f"-- {doc.strip()}",
        "-- Generated by .claude/skills/xlsx-blog/scripts/scaffold_migration.py. Never edit it once applied:",
        "-- Prisma checks its checksum. Change the bundle and generate a new migration with --refresh.",
        "-- One row per language, upserted by slug. A refresh keeps the first published_at and the byline.",
        f"-- The rows share translation_key '{key}' (the topic): hreflang between the versions.",
        "",
    ]
    for lang, p in posts:
        cover = (p.get("cover") or {}).get("url") or None
        values = ", ".join([
            f"'{p['slug']}'", f"'{lang}'", dollar(p["title"].strip(), tag), dollar(p["excerpt"].strip(), tag),
            dollar(p["content"], tag), dollar(cover, tag) if cover else "NULL", f"'{key}'",
            "'published'", "CURRENT_TIMESTAMP", author, "CURRENT_TIMESTAMP",
        ])
        out += [
            f"-- {lang}: {post_path(p['slug'], lang)}",
            'INSERT INTO "posts" ("slug", "lang", "title", "excerpt", "content", "cover_url", "translation_key", "status", "published_at", "author_id", "updated_at")',
            f"VALUES ({values})",
            'ON CONFLICT ("slug") DO UPDATE SET',
            '    "lang" = EXCLUDED."lang",',
            '    "title" = EXCLUDED."title",',
            '    "excerpt" = EXCLUDED."excerpt",',
            '    "content" = EXCLUDED."content",',
            '    "cover_url" = EXCLUDED."cover_url",',
            '    "translation_key" = EXCLUDED."translation_key",',
            "    \"status\" = 'published',",
            '    "published_at" = COALESCE("posts"."published_at", EXCLUDED."published_at"),',
            '    "author_id" = COALESCE("posts"."author_id", EXCLUDED."author_id"),',
            '    "updated_at" = CURRENT_TIMESTAMP;',
            "",
        ]
    for link in b.get("inbound_links") or []:
        new, into = inbound_address(b, link)
        out += [
            f"-- inbound link: {into} -> {new} (appended once)",
            f"UPDATE \"posts\" SET \"content\" = \"content\" || E'\\n\\n' || {dollar(link['markdown'].strip(), tag)}, \"updated_at\" = CURRENT_TIMESTAMP",
            f"WHERE \"slug\" = '{link['slug']}' AND position({dollar('](' + new + ')', tag)} in \"content\") = 0;",
            "",
        ]
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("bundle")
    ap.add_argument("--doc", required=True)
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--author-email")
    ap.add_argument("--root")
    ap.add_argument("--dry-run", action="store_true", help="print the SQL, write nothing")
    args = ap.parse_args()

    root = Path(args.root).resolve() if args.root else repo_root()
    bundle_path = Path(args.bundle).resolve()
    if bundle_path.parent != root / "content" / "blog":
        raise SystemExit(f"The bundle must be in {root / 'content' / 'blog'}")
    b = load_json(bundle_path)
    topic = b.get("topic", "")
    if bundle_path.stem != topic:
        raise SystemExit("Run validate_bundle.py first: the file name must be <topic>.json")
    for lang in b.get("locales") or LOCALES:
        p = (b.get("posts") or {}).get(lang) or {}
        if not re.fullmatch(r"[^'\s/\\]+", p.get("slug", "")):
            raise SystemExit(f"[{lang}] missing or unsafe slug: run validate_bundle.py first")

    us = topic.replace("-", "_")
    mig_root = root / "prisma" / "migrations"
    existing = sorted(p.name for p in mig_root.glob(f"*_blog_{us}*") if re.fullmatch(rf"\d{{14}}_blog_{us}(_update)?", p.name)) if mig_root.is_dir() else []
    if args.refresh and not existing:
        raise SystemExit(f"No migration publishes '{topic}' yet: drop --refresh")
    if not args.refresh and existing:
        raise SystemExit(f"'{topic}' is already published by {existing[0]}: use --refresh (a new migration; never edit an applied one)")

    sql = build_sql(b, args.doc, args.author_email, args.refresh)
    if args.dry_run:
        print(sql)
        return
    ts = next_timestamp(migrations_dir(), mig_root)
    mig = mig_root / f"{ts}_blog_{us}{'_update' if args.refresh else ''}" / "migration.sql"
    mig.parent.mkdir(parents=True)
    mig.write_text(sql, encoding="utf-8")
    print(f"wrote {mig.relative_to(root)}")

    test = root / "src" / "content" / "blog" / f"{topic}.test.js"
    if test.exists():
        print(f"kept {test.relative_to(root)} (it checks the latest migration of the topic)")
    else:
        test.parent.mkdir(parents=True, exist_ok=True)
        text = TEMPLATE.read_text(encoding="utf-8")
        text = text.replace("{{TOPIC}}", topic).replace("{{ROOT_REL}}", os.path.relpath(root, test.parent))
        test.write_text(text, encoding="utf-8")
        print(f"wrote {test.relative_to(root)}")
    print(f"next: npx jest {test.relative_to(root)}" if not args.root else
          f"next (from the repo): npx jest --roots \"{root / 'src'}\" --testPathPattern {topic}")


if __name__ == "__main__":
    main()
