#!/usr/bin/env python3
"""Inventory of the MCP Data Kit blog: articles (from content/blog/*.json and the blog migrations), the tool
pages they can link to, and the Unsplash photos already used.

Usage:
  list_content.py                          # rewrite references/content-inventory.md, print a summary
  list_content.py --live https://<origin>  # also read <origin>/sitemap.xml: what is live, and
                                           # articles written in the admin screen (no bundle)
  list_content.py --find "excel to json"   # cannibalization search over slugs, titles, focus keywords
  list_content.py --json                   # the whole inventory as JSON

The origin can also come from APP_URL (environment or .env).
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _repo import (  # noqa: E402
    LOCALES, articles, base_path, blog_target, env_value, live_blog_pages, localized_prefixes, norm, post_path, tool_pages,
    used_photos,
)

OUT = Path(__file__).resolve().parent.parent / "references" / "content-inventory.md"


def cell(v: str) -> str:
    return (v or "").replace("|", "/")


def find(arts: dict, tools: dict, needle: str) -> None:
    n = norm(needle)
    hits = 0
    for slug, a in sorted(arts.items()):
        if any(n in norm(f) for f in (slug.replace("-", " "), a["title"], a["focus_keyword"])):
            hits += 1
            print(f"- {post_path(slug, a['lang'])} [{a['lang']}] {a['title']}  (fk: {a['focus_keyword'] or '-'}; topic {a['topic'] or '-'})")
    for path, t in tools.items():
        if n in norm(path.replace("-", " ")) or any(n in norm(k) or (norm(k) and norm(k) in n) for k in (t.get("keywords") or {}).values()):
            hits += 1
            kws = " | ".join(f"{l}: {k}" for l, k in (t.get("keywords") or {}).items())
            print(f"- TOOL {path}  ({kws or 'no landing keyword'}) : the tool page owns this intent; link it, don't compete")
    print(f"{hits} match(es) for '{needle}'. A hit with the same intent in the same language = cannibalization:"
          " refresh it instead of writing a second page.")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", nargs="?", const="", metavar="ORIGIN")
    ap.add_argument("--find")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    arts = articles()
    tools = tool_pages()
    if args.find:
        find(arts, tools, args.find)
        return

    live = None
    origin = None
    if args.live is not None:
        origin = args.live or env_value("APP_URL")
        if not origin:
            raise SystemExit("--live needs an origin (https://...) or APP_URL")
        live = live_blog_pages(origin)

    photos = used_photos()
    if args.json:
        print(json.dumps({"articles": arts, "tools": tools, "photos": photos,
                          "live": {s: post_path(s, l) for s, l in sorted(live.items())} if live is not None else None}, ensure_ascii=False, indent=2))
        return

    by_lang: dict[str, list[str]] = defaultdict(list)
    for slug, a in arts.items():
        by_lang[a["lang"]].append(slug)
    by_topic: dict[str, list[str]] = defaultdict(list)
    for slug, a in arts.items():
        by_topic[a["topic"] or "(no bundle)"].append(slug)
    inbound: dict[str, int] = defaultdict(int)
    for a in arts.values():
        for link in a["links"]:
            bt = blog_target(link)
            if bt:
                inbound[bt[1]] += 1

    prefixes = localized_prefixes()
    lines = [
        "# Content inventory (generated, do not edit)",
        "",
        "Regenerate with `python3 .claude/skills/xlsx-blog/scripts/list_content.py [--live <origin>]`.",
        "Sources: `content/blog/*.json`, `prisma/migrations/*_blog_*/migration.sql`, `src/app/sitemap.js` (PAGES), `src/landing/locales.js` (TOOL_PATHS, LOCALIZED_PATHS)"
        + (f", live sitemap of {origin}" if origin else "") + ".",
        "",
        "## Tool and site pages (internal link targets)",
        "",
        ("Localized copies exist for: " + ", ".join(f"`/{p}/…`" for p in prefixes) + ". Link the reader's language:"
         " `/fr/<tool>` from French, `/ar/<tool>` from Arabic, the bare path from English (the validator refuses a"
         " bare tool path in a French or Arabic article)."
         if prefixes else "No `/fr/…` or `/ar/…` tool pages yet: link the bare path (`/excel-to-json`) from every language."),
        "",
        "| Path | Kind | Landing keyword en / fr / ar (the blog must not target these) | Blog articles linking it |",
        "|---|---|---|---|",
    ]
    for path, t in tools.items():
        n = sum(1 for a in arts.values() if any(base_path(l) == path for l in a["links"]))
        kw = " / ".join(cell((t.get("keywords") or {}).get(l, "")) or "-" for l in LOCALES) if t.get("keywords") else "-"
        lines.append(f"| `{path}` | {t['kind']} | {kw} | {n} |")

    lines += ["", "## Articles by topic", "",
              "Link each article at the address of its language: `/blog/<slug>` (en), `/fr/blog/<slug>`, `/ar/blog/<slug>`"
              " (the Address column). The rows of a topic share `translation_key` = the topic: each page names the"
              " others with hreflang, and the sitemap lists them as alternates.", ""]
    if not arts:
        lines += ["No article yet. The first ones have no article link targets: the validator relaxes the"
                  " 3-link rule until 3 other articles exist in the same language.", ""]
    for topic in sorted(by_topic):
        lines += [f"### {topic}", "", "| Slug | Lang | Address | Focus keyword | Inbound links | Migration | Live |",
                  "|---|---|---|---|---|---|---|"]
        for slug in sorted(by_topic[topic], key=lambda s: LOCALES.index(arts[s]["lang"]) if arts[s]["lang"] in LOCALES else 9):
            a = arts[slug]
            lv = "?" if live is None else ("yes" if slug in live else "NO")
            lines.append(f"| {slug} | {a['lang']} | `{post_path(slug, a['lang'])}` | {cell(a['focus_keyword'])} | {inbound.get(slug, 0)} | "
                         f"{'yes' if a['in_migration'] else 'not yet'} | {lv} |")
        lines.append("")

    if live is not None:
        admin_only = sorted(set(live) - set(arts))
        lines += ["## Live but not in a bundle (written in the admin screen)", ""]
        lines += [f"- {post_path(s, live[s])}" for s in admin_only] or ["- none"]
        lines += ["", "These exist only in the database: their language comes from their address, their keyword and"
                  " translation key are unknown here. Linking them at that address is fine (the validator accepts live"
                  " slugs with `--live`). Never ship a bundle with the same slug: the migration's upsert would"
                  " overwrite the admin's text.", ""]

    lines += ["## Articles per language", "", ", ".join(f"{l}: {len(by_lang.get(l, []))}" for l in LOCALES), ""]
    lines += [f"## Unsplash photos already used ({len(photos)})", "", "Never reuse one on a new article.", ""]
    lines += [f"- {pid} ({f})" for pid, f in sorted(photos.items())] or ["- none"]

    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(arts)} articles ({', '.join(f'{l} {len(by_lang.get(l, []))}' for l in LOCALES)}), "
          f"{sum(1 for t in tools.values() if t['kind'] == 'tool')} tool pages, {len(photos)} photos used -> {OUT}")
    if live is not None:
        missing = sorted(s for s in arts if s not in live)
        print(f"Live sitemap: {len(live)} blog slugs. In the repo but not live: {missing or 'none'}. "
              f"Live without a bundle: {sorted(set(live) - set(arts)) or 'none'}")


if __name__ == "__main__":
    main()
