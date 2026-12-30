#!/usr/bin/env python3
"""Assemble content/blog/<topic>.json from files written in the scratchpad, then validate it.

Writing long Markdown inside JSON strings is where quotes and newlines go wrong, so write each
language as a plain .md file and let this script do the escaping.

Usage:
  build_bundle.py --meta <scratch>/meta.json --md en=<scratch>/en.md fr=<scratch>/fr.md ar=<scratch>/ar.md \
                  [--picks <scratch>/picks.json] [--update]

meta.json holds every bundle field except each post's "content" (and "cover" when --picks is given):
  {"topic", "pillar", "tool", "updated", "sources": [...], "inbound_links": [...],
   "posts": {"en": {"slug", "title", "excerpt", "focus_keyword", "secondary_keywords": [...]}, ...}}
--picks is the output of unsplash_pick.py pick: its first entry becomes every language's cover.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _repo import content_dir, load_json  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--meta", required=True)
    ap.add_argument("--md", nargs="+", required=True, metavar="LANG=FILE")
    ap.add_argument("--picks")
    ap.add_argument("--update", action="store_true", help="passed to the validator (refresh)")
    args = ap.parse_args()

    b = load_json(Path(args.meta))
    posts = b.setdefault("posts", {})
    for item in args.md:
        lang, _, file = item.partition("=")
        if lang not in posts:
            raise SystemExit(f"meta.json has no posts.{lang}")
        text = Path(file).read_text(encoding="utf-8").replace("\r\n", "\n").strip() + "\n"
        posts[lang]["content"] = text
    if args.picks:
        cover = next((p["cover"] for p in load_json(Path(args.picks)) if p.get("cover")), None)
        if not cover:
            raise SystemExit("picks.json has no cover entry (the first id given to `pick`)")
        for p in posts.values():
            p.setdefault("cover", cover)

    order = ["topic", "pillar", "tool", "locales", "updated", "sources", "posts", "inbound_links"]
    b = {k: b[k] for k in order if k in b} | {k: v for k, v in b.items() if k not in order}
    out = content_dir() / f"{b['topic']}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(b, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {out}")
    cmd = [sys.executable, str(Path(__file__).with_name("validate_bundle.py")), str(out)] + (["--update"] if args.update else [])
    sys.exit(subprocess.call(cmd))


if __name__ == "__main__":
    main()
