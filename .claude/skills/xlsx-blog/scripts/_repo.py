"""Shared helpers for the xlsx-blog scripts: find the repo, load bundles, read what is already published.

Stdlib only. Every script imports this module from its own folder.
"""
from __future__ import annotations

import json
import os
import re
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

LOCALES = ("en", "fr", "ar")
# What src/utils/blog.js enforces (POST_LIMITS)
LIMITS = {"title": 150, "excerpt": 300, "content": 100_000, "slug": 100, "translationKey": 100}
# The page <title> is `${post.title} | MCP Data Kit` (src/app/blog/[slug]/page.jsx)
TITLE_SUFFIX = " | MCP Data Kit"
BUNDLE_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def repo_root() -> Path:
    """Walk up from this file (or the cwd) until prisma/schema.prisma and src/utils/blog.js exist."""
    for start in (Path(__file__).resolve(), Path.cwd().resolve()):
        for p in (start, *start.parents):
            if (p / "prisma" / "schema.prisma").is_file() and (p / "src" / "utils" / "blog.js").is_file():
                return p
    raise SystemExit("Cannot find the MCP Data Kit repo (prisma/schema.prisma + src/utils/blog.js). Run from inside it.")


def content_dir() -> Path:
    return repo_root() / "content" / "blog"


def migrations_dir() -> Path:
    return repo_root() / "prisma" / "migrations"


def load_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def slugify(text: str) -> str:
    """Python twin of slugify() in src/utils/blog.js: what the app would store for this text."""
    s = unicodedata.normalize("NFD", str(text))
    s = "".join(ch for ch in s if not unicodedata.category(ch).startswith("M"))
    s = unicodedata.normalize("NFC", s).lower()
    s = re.sub(r"[\W_]+", "-", s)  # \w is Unicode letters + digits (+ "_", removed here too)
    return s[: LIMITS["slug"]].strip("-")


def post_path(slug: str, lang: str = "en") -> str:
    """Python twin of postPath() in src/utils/blog.js: an article's address in its own language,
    /blog/<slug> in English, /fr/blog/<slug>, /ar/blog/<slug>."""
    prefix = f"/{lang}" if lang in LOCALES and lang != "en" else ""
    return f"{prefix}/blog/{urllib.parse.quote(slug, safe='')}"


BLOG_PATH = re.compile(r"^(?:/(fr|ar))?/blog/([^/?#]+)$")


def blog_target(path: str) -> tuple[str, str] | None:
    """/fr/blog/<slug> -> ("fr", "<slug>"), /blog/<slug> -> ("en", "<slug>"), decoded; None for anything else.
    The language is the one the address names (src/landing/locales.js hasLanguageAddress)."""
    m = BLOG_PATH.match(urllib.parse.unquote(path.split("#")[0].split("?")[0]).rstrip("/"))
    return (m.group(1) or "en", m.group(2)) if m else None


def norm(text: str) -> str:
    """Lowercase, no accents, no Arabic diacritics, one alef/yeh/teh-marbuta form, single spaces.
    Used to find a keyword in a title or paragraph."""
    s = unicodedata.normalize("NFD", str(text).lower())
    s = "".join(ch for ch in s if not unicodedata.category(ch).startswith("M"))
    s = s.translate(str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه", "ـ": ""}))
    s = re.sub(r"[*_`~\[\]()\"'«»“”’،؛؟?!.,:;|-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


# --- Tool pages (internal link targets) ---------------------------------------------------------
# Read from the code, never hard-coded: src/app/sitemap.js (PAGES: single-language pages),
# src/landing/locales.js (TOOL_PATHS, PREFIXED_LOCALES: tools served at /fr/... and /ar/... too),
# src/landing/content/<tool>.json (each tool landing's own keyword per language), and as a fallback the
# folders of src/app/(tools).

def _js_array(src: str, name: str) -> list[str] | None:
    m = re.search(rf"(?:const|let)\s+{name}\s*=\s*\[(.*?)\]", src, re.S)
    return re.findall(r"[\"'](/?[^\"']*)[\"']", m.group(1)) if m else None


def sitemap_pages() -> list[str]:
    """The PAGES array of src/app/sitemap.js."""
    f = repo_root() / "src" / "app" / "sitemap.js"
    return (_js_array(f.read_text(encoding="utf-8"), "PAGES") or []) if f.exists() else []


def _landing_locales() -> str:
    f = repo_root() / "src" / "landing" / "locales.js"
    return f.read_text(encoding="utf-8") if f.exists() else ""


def localized_prefixes() -> list[str]:
    """Languages whose tool pages have their own address (/fr/excel-to-json). Empty until src/landing/locales.js exists."""
    return sorted(_js_array(_landing_locales(), "PREFIXED_LOCALES") or [])


def tool_keywords(path: str) -> dict[str, str]:
    """The landing's own focus keyword per language (src/landing/content/<tool>.json), {} if none."""
    f = repo_root() / "src" / "landing" / "content" / f"{path.strip('/') or 'index'}.json"
    if not f.exists():
        return {}
    try:
        data = load_json(f)
    except json.JSONDecodeError:
        return {}
    return {lang: (v or {}).get("keyword", "") for lang, v in data.items() if isinstance(v, dict)}


def tool_pages() -> dict[str, dict]:
    """path -> {"kind": "tool"|"site", "locales": [...], "keywords": {lang: kw}}.
    "locales" lists the languages with their own address (/fr/<tool>): every tool, plus the site pages of
    LOCALIZED_PATHS in src/landing/locales.js ("/", "/blog")."""
    prefixes = localized_prefixes()
    localized = _js_array(_landing_locales(), "LOCALIZED_PATHS") or []
    tools = _js_array(_landing_locales(), "TOOL_PATHS")
    if not tools:
        tools = [p for p in sitemap_pages() if p not in ("/", "/blog", "/support")]
    if not tools:
        app = repo_root() / "src" / "app" / "(tools)"
        tools = sorted(f"/{d.name}" for d in app.iterdir() if (d / "page.jsx").exists() or (d / "page.js").exists())
    out: dict[str, dict] = {"/": {"kind": "site", "locales": ["en", *prefixes], "keywords": {}}}
    for path in tools:
        out[path] = {"kind": "tool", "locales": ["en", *prefixes], "keywords": tool_keywords(path)}
    for path in localized:  # "...TOOL_PATHS" is not a quoted string, so only "/" and "/blog" come out here
        out.setdefault(path, {"kind": "site", "locales": ["en", *prefixes], "keywords": {}})
    for path in sitemap_pages():
        out.setdefault(path, {"kind": "site", "locales": ["en"], "keywords": {}})
    return out


def base_path(path: str) -> str:
    """/fr/excel-to-json -> /excel-to-json"""
    m = re.fullmatch(r"/(?:fr|ar|en)(/.*)?", path)
    return (m.group(1) or "/") if m else path


# --- Articles ------------------------------------------------------------------------------------

def iter_bundles():
    """(path, bundle) for every content/blog/*.json."""
    d = content_dir()
    if not d.is_dir():
        return
    for f in sorted(d.glob("*.json")):
        try:
            yield f, load_json(f)
        except json.JSONDecodeError as e:
            raise SystemExit(f"{f}: invalid JSON ({e})")


DOLLAR = r"\$(?P<tag>[A-Za-z_0-9]*)\$(?P<text>.*?)\$(?P=tag)\$"
# slug and lang are plain-quoted (slugify output never holds a quote); the texts are dollar-quoted
ROW_RE = re.compile(r"INSERT INTO \"posts\".*?VALUES\s*\(\s*'([^']+)'\s*,\s*'([a-z]{2})'\s*,\s*" + DOLLAR, re.S)


def migration_rows() -> dict[str, dict]:
    """slug -> {lang, title, migration} for every post INSERTed by a prisma/migrations/*_blog_*/migration.sql
    written by scaffold_migration.py (columns: slug, lang, title, ...)."""
    out: dict[str, dict] = {}
    for f in sorted(migrations_dir().glob("*_blog_*/migration.sql")):
        sql = f.read_text(encoding="utf-8")
        for m in ROW_RE.finditer(sql):
            slug, lang, title = m.group(1), m.group(2), m.group("text")
            out[slug] = {"lang": lang, "title": title, "migration": f.parent.name}
    return out


def articles() -> dict[str, dict]:
    """slug -> {lang, title, focus_keyword, topic, file, links, images, in_migration}.

    Bundles are the source of truth; migrations add rows whose bundle was removed (rare)."""
    arts: dict[str, dict] = {}
    for path, b in iter_bundles():
        for lang, p in (b.get("posts") or {}).items():
            if not isinstance(p, dict) or not p.get("slug"):
                continue
            content = p.get("content") or ""
            arts[p["slug"]] = {
                "lang": lang,
                "title": p.get("title", ""),
                "focus_keyword": p.get("focus_keyword", ""),
                "topic": b.get("topic") or path.stem,
                "pillar": b.get("pillar", ""),
                "file": path.name,
                "links": sorted(set(re.findall(r"\]\((/[^)\s#?]*)", content))),
                "images": photo_ids(json.dumps(p)),
                "in_migration": False,
            }
    for slug, row in migration_rows().items():
        if slug in arts:
            arts[slug]["in_migration"] = True
        else:
            arts[slug] = {"lang": row["lang"], "title": row["title"], "focus_keyword": "", "topic": "", "pillar": "",
                          "file": f"(migration {row['migration']})", "links": [], "images": [], "in_migration": True}
    return arts


def photo_ids(text: str) -> list[str]:
    return sorted(set(re.findall(r"images\.unsplash\.com/(photo-[A-Za-z0-9_-]+)", text)))


def used_photos(exclude_file: str | None = None) -> dict[str, str]:
    """Unsplash photo id -> file that uses it (bundles and blog migrations)."""
    used: dict[str, str] = {}
    for path, b in iter_bundles():
        if path.name == exclude_file:
            continue
        for pid in photo_ids(json.dumps(b)):
            used.setdefault(pid, path.name)
    for f in migrations_dir().glob("*_blog_*/migration.sql"):
        if exclude_file and f"_blog_{Path(exclude_file).stem.replace('-', '_')}" in f.parent.name:
            continue
        for pid in photo_ids(f.read_text(encoding="utf-8")):
            used.setdefault(pid, f.parent.name)
    return used


def live_blog_pages(origin: str) -> dict[str, str] | None:
    """slug -> lang of every article in <origin>/sitemap.xml, read from its address (/blog/<slug> = en,
    /fr/blog/<slug>, /ar/blog/<slug>), decoded (Arabic slugs come percent-encoded); None on failure.
    Only <loc> entries count: the hreflang alternates name the same pages again."""
    url = origin.rstrip("/") + "/sitemap.xml"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "xlsx-blog-skill"})
        xml = urllib.request.urlopen(req, timeout=15).read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        print(f"(could not read {url}: {e})")
        return None
    return {urllib.parse.unquote(s): lang or "en" for lang, s in re.findall(r"(?:/(fr|ar))?/blog/([^<\s/]+?)</loc>", xml)}


def live_blog_slugs(origin: str) -> set[str] | None:
    """The slugs of live_blog_pages(), any language."""
    pages = live_blog_pages(origin)
    return None if pages is None else set(pages)


def env_value(key: str) -> str | None:
    """From the environment, else from the repo's .env (gitignored). Never print the value."""
    if os.environ.get(key):
        return os.environ[key]
    for name in (".env", ".env.local"):
        env = repo_root() / name
        if env.exists():
            for line in env.read_text(encoding="utf-8").splitlines():
                if line.startswith(f"{key}="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'") or None
    return None
