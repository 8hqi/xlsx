#!/usr/bin/env python3
"""Search and pick Unsplash photos for an MCP Data Kit blog article, following the Unsplash API terms.

Usage:
  unsplash_pick.py search "spreadsheet laptop" ["json code screen" ...] [--per-page 6]
  unsplash_pick.py pick <cover_id> <inline_id> [<inline_id> ...]

`search` lists landscape candidates and flags photos already used by a bundle or a blog migration.
`pick` refuses used photos, fetches each one, pings its download_location (required by the API terms
whenever a photo is used), and prints JSON to save in the scratchpad: the hotlink URL (w=1080, as the
terms require hotlinking the returned URL), a ready Markdown credit line, and the cover object for the
bundle. The first id is the cover.

Needs UNSPLASH_ACCESS_KEY in the environment (or the repo's .env, which is gitignored). The key is
never printed. UNSPLASH_UTM_SOURCE sets the utm_source of credit links (default "xlsx"; use the
application name registered on unsplash.com/oauth/applications if it differs).
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in the skill folder
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _repo import env_value, used_photos  # noqa: E402

API = "https://api.unsplash.com"
UTM = f"utm_source={os.environ.get('UNSPLASH_UTM_SOURCE', 'xlsx')}&utm_medium=referral"
CREDIT = {
    "en": ("Photo", "on Unsplash"),
    "fr": ("Photo", "sur Unsplash"),
    "ar": ("الصورة", "على Unsplash"),
}


def call(path: str, params: dict | None = None) -> dict:
    key = env_value("UNSPLASH_ACCESS_KEY")
    if not key:
        raise SystemExit("UNSPLASH_ACCESS_KEY is not set (environment or .env). Stop at the images step and tell the user.")
    url = f"{API}{path}" + (f"?{urllib.parse.urlencode(params)}" if params else "")
    req = urllib.request.Request(url, headers={"Authorization": f"Client-ID {key}", "Accept-Version": "v1"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        # the message never contains the key; the URL has no key either (it's in a header)
        raise SystemExit(f"Unsplash answered {e.code} for {path} (403 = rate limit, 50 requests/hour on demo keys; 401 = bad key)")


def photo_id(url: str) -> str:
    return urllib.parse.urlparse(url).path.lstrip("/")  # "photo-1234-abcd"


def search(queries: list[str], per_page: int) -> None:
    used = used_photos()
    for q in queries:
        print(f"== {q}")
        res = call("/search/photos", {"query": q, "per_page": per_page, "orientation": "landscape", "content_filter": "high"})
        for p in res.get("results", []):
            pid = photo_id(p["urls"]["regular"])
            flag = f"  USED in {used[pid]}" if pid in used else ""
            alt = (p.get("alt_description") or "")[:70]
            print(f"  {p['id']:<12} {p['width']}x{p['height']}  {p['user']['name']} (@{p['user']['username']})  {alt}{flag}")


def pick(ids: list[str]) -> None:
    used = used_photos()
    out = []
    for n, pid in enumerate(ids):
        p = call(f"/photos/{pid}")
        path = photo_id(p["urls"]["regular"])
        if path in used:
            raise SystemExit(f"{pid} ({path}) is already used by {used[path]}: pick another photo")
        dl = urllib.parse.urlparse(p["links"]["download_location"])
        call(dl.path, dict(urllib.parse.parse_qsl(dl.query)))  # required by the API guidelines
        url = p["urls"]["regular"]
        if "w=1080" not in url:
            url += ("&" if "?" in url else "?") + "w=1080"
        credit = {"name": p["user"]["name"], "url": f"https://unsplash.com/@{p['user']['username']}?{UTM}"}
        out.append({
            "role": "cover" if n == 0 else f"inline{n}",
            "id": pid,
            "url": url,
            "alt_hint": p.get("alt_description") or "",
            "credit": credit,
            "credit_line": {lang: f"*{a}: [{credit['name']}]({credit['url']}) {b}*" for lang, (a, b) in CREDIT.items()},
            "cover": {"url": url, "unsplash_id": pid, "credit": credit} if n == 0 else None,
        })
    print(json.dumps(out, ensure_ascii=False, indent=2))


def main() -> None:
    if len(sys.argv) < 3 or sys.argv[1] not in ("search", "pick"):
        print(__doc__)
        sys.exit(2)
    args = sys.argv[2:]
    if sys.argv[1] == "search":
        per_page = 6
        if "--per-page" in args:
            i = args.index("--per-page")
            per_page = int(args[i + 1])
            del args[i:i + 2]
        search(args, per_page)
    else:
        pick(args)


if __name__ == "__main__":
    main()
