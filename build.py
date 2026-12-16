"""Builds the website into the _site folder.

You normally never run this yourself: GitHub runs it automatically every time
you change something (see .github/workflows/deploy.yml).

To preview on your own computer:
    pip install -r requirements.txt
    python build.py
    python -m http.server 8000 --directory _site      (then open http://localhost:8000)

Content stays where it always was:
    _publications/   papers, theses, op-eds        (one .md file each)
    _talks/          talks and posters
    _posts/          essays / blog posts
    _teaching/       teaching
    _data/awards.yml grants and awards
    _data/site.yml   name, tagline, links, research themes, journey
    _data/gallery.yml  photo albums
    _data/places.yml   map coordinates for talk locations
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import shutil
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.parse import quote

import markdown
import yaml
from jinja2 import Environment, FileSystemLoader, select_autoescape

sys.path.insert(0, str(Path(__file__).parent / "site"))
from share_image import ShareImages  # noqa: E402  (draws the link-preview pictures)

ROOT = Path(__file__).parent
OUT = ROOT / "_site"
CACHE = ROOT / ".cache" / "images"
THEME = ROOT / "site"
# Where the site lives. "" for a root address (yourname.github.io or a custom domain),
# "/website" for a project address like yourname.github.io/website/. GitHub fills this in automatically.
BASE = os.environ.get("SITE_BASE", "").rstrip("/")
MAX_IMAGE = 2000      # longest side of photos on the site, in pixels
THUMB = 720           # gallery thumbnails

# ---------------------------------------------------------------------------
# Reading content
# ---------------------------------------------------------------------------
FRONT = re.compile(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", re.S)


def read_doc(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    m = FRONT.match(text)
    meta, body = ({}, text) if not m else (yaml.safe_load(m.group(1)) or {}, m.group(2))
    meta["_body"] = body
    meta["_path"] = path
    return meta


def as_date(value) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return date(1900, 1, 1)


def clean_url(value) -> str:
    """Accept plain URLs and '[text](url)' markdown links; fix a common DOI typo."""
    v = str(value or "").strip()
    m = re.search(r"\((https?://[^)\s]+)\)", v)
    if m:
        v = m.group(1)
    v = v.strip("[]() ")
    v = v.replace("doi.org/10.101016/", "doi.org/10.1016/")
    return v if v.startswith(("http://", "https://", "/")) else ""


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:80]


def encode_path(p: str) -> str:
    """URL-encode a site path (spaces in folder names etc.)."""
    return quote(p, safe="/:%#?=&")


MD = markdown.Markdown(extensions=["extra", "sane_lists", "smarty"])
LIQUID = re.compile(r"{%.*?%}|{{.*?}}", re.S)


def md_to_html(text: str) -> str:
    text = LIQUID.sub("", text)
    MD.reset()
    out = MD.convert(text)
    # local images: encode the path and let the gallery viewer open them full screen
    def fix(m):
        return f'src="{encode_path(m.group(1))}" loading="lazy" data-zoom'
    out = re.sub(r'src="(/images/[^"]+)"', fix, out)
    out = re.sub(r'\swidth="\d+%"', "", out)
    return out


def plain(text: str, limit: int = 220) -> str:
    t = re.sub(r"<[^>]+>", " ", md_to_html(text))
    t = html.unescape(re.sub(r"\s+", " ", t)).strip()
    return t if len(t) <= limit else t[: limit].rsplit(" ", 1)[0] + "…"


def load_collection(folder: str, default_prefix: str) -> list[dict]:
    items = []
    for path in sorted((ROOT / folder).glob("*.md")):
        d = read_doc(path)
        if d.get("published") is False:
            continue
        d["date"] = as_date(d.get("date") or path.name[:10])
        slug = slugify(re.sub(r"^\d{4}-\d{2}-\d{2}-", "", path.stem))
        url = d.get("permalink") or f"/{default_prefix}/{path.stem}/"
        d["url"] = "/" + url.strip("/") + "/"
        d["slug"] = slug
        d["html"] = md_to_html(d["_body"])
        d["link"] = clean_url(d.get("paperurl") or d.get("link"))
        d["summary"] = (d.get("excerpt") and plain(str(d["excerpt"]), 260)) or plain(d["_body"], 260)
        d["venue"] = re.sub(r"\.$", "", str(d.get("venue") or "").strip())
        # "image:" = a photo for an essay or op-ed; "figure:" = a chart or map for a paper
        for key in ("image", "figure"):
            if d.get(key):
                d[key] = "/" + str(d[key]).strip().lstrip("/")
                if not (ROOT / d[key].lstrip("/")).exists():
                    print(f"  ! {path.name}: {key} not found: {d[key]}")
                    d[key] = None
        items.append(d)
    return sorted(items, key=lambda x: x["date"], reverse=True)


DOI = re.compile(r"10\.\d{4,9}/[^\s?#]+")


def long_date(iso) -> str:
    """2026-12-16 -> December 16, 2026"""
    try:
        d = date.fromisoformat(str(iso))
    except ValueError:
        return ""
    return f"{d:%B} {d.day}, {d.year}"


def scholar_profile(site: dict) -> dict:
    """Total citations and h-index from the public Google Scholar profile linked in site.yml.

    One polite request per build (Scholar's robots.txt allows /citations?user=...). When Google does not
    answer, the last saved numbers in _data/scholar.json stay on the site together with their own date.
    """
    import urllib.request
    store = ROOT / "_data" / "scholar.json"
    old = json.loads(store.read_text()) if store.exists() else {}
    link = next((l["url"] for l in site.get("links", []) if "scholar.google" in l["url"]), "")
    if not link or os.environ.get("SITE_OFFLINE") == "1":
        return old
    try:
        user = re.search(r"user=([\w-]+)", link).group(1)
        req = urllib.request.Request(f"https://scholar.google.com/citations?user={user}&hl=en",
                                     headers={"User-Agent": f"Mozilla/5.0 (compatible; personal-website-build; mailto:{site.get('email', '')})", "Accept-Language": "en"})
        with urllib.request.urlopen(req, timeout=20) as r:
            page = r.read().decode("utf-8", "replace")
        cells = [int(n) for n in re.findall(r'class="gsc_rsb_std">(\d+)<', page)]      # all, since; three rows
        if len(cells) < 6 or site["name"].split()[-1] not in page:
            raise ValueError("the profile page did not show the numbers")
        new = {"citations": cells[0], "h_index": cells[2], "i10_index": cells[4], "checked": date.today().isoformat()}
        if new["citations"] < old.get("citations", 0) * 0.7:
            raise ValueError(f"{new['citations']} looks too low next to {old['citations']}")
    except Exception as exc:  # noqa: BLE001 - keep the last numbers
        print(f"  ! Google Scholar: {exc.__class__.__name__}: {exc}; keeping {old.get('citations')} from {old.get('checked')}")
        return old
    print(f"  Google Scholar: {new['citations']} citations, h-index {new['h_index']}")
    days = (date.today() - date.fromisoformat(old["checked"])).days if old.get("checked") else 99
    if days > 6 or any(new[k] != old.get(k) for k in ("citations", "h_index", "i10_index")):
        store.write_text(json.dumps(new, indent=1) + "\n")       # the workflow commits this file when it changes
    return new


def add_citations(pubs: list[dict], email: str) -> None:
    """Adds "cited_by" (a number) to papers with a DOI, using OpenAlex (free, no account needed).

    The numbers are saved in .cache/citations.json. If OpenAlex can't be reached, the last saved
    numbers are used, so the site still builds. Set SITE_OFFLINE=1 to skip looking them up.
    """
    import urllib.request
    store = ROOT / ".cache" / "citations.json"
    saved = json.loads(store.read_text()) if store.exists() else {}
    offline = os.environ.get("SITE_OFFLINE") == "1"
    for p in pubs:
        m = DOI.search(p.get("link") or "")
        if not m or p.get("kind") not in ("article", "chapter", "preprint", "contribution"):
            continue
        doi = m.group(0).rstrip(".").lower()
        p["doi"] = doi
        if not offline:
            try:
                req = urllib.request.Request(
                    f"https://api.openalex.org/works/doi:{doi}?select=id,cited_by_count&mailto={quote(email)}",
                    headers={"User-Agent": f"personal-website-build (mailto:{email})"})
                with urllib.request.urlopen(req, timeout=12) as r:
                    work = json.load(r)
                saved[doi] = {"n": int(work.get("cited_by_count") or 0), "id": work.get("id", ""),
                              "checked": date.today().isoformat()}
            except Exception as exc:  # noqa: BLE001 - keep the old number
                print(f"  ! citations: could not check {doi} ({exc.__class__.__name__}); using the last saved number")
        if doi in saved:
            p["cited_by"] = saved[doi]["n"]
            p["openalex"] = saved[doi].get("id", "")
            p["cited_on"] = long_date(saved[doi].get("checked"))
    store.parent.mkdir(parents=True, exist_ok=True)
    store.write_text(json.dumps(saved, indent=1))


def outlet_name(venue: str) -> str:
    """'The Oregonian/OregonLive (Portland Oregon)' -> 'The Oregonian'."""
    v = re.sub(r"\s*\(.*?\)", "", venue)
    v = v.split("/")[0].strip()
    return v


# ---------------------------------------------------------------------------
# Images: shrink big photos, keep the same file names so every old link works
# ---------------------------------------------------------------------------
RASTER = {".jpg", ".jpeg", ".png", ".webp"}


def small_portrait(path: str) -> str:
    """The home-page portrait at the size it is shown (sharp on high-resolution screens), as WebP."""
    from PIL import Image, ImageOps
    src = ROOT / path.lstrip("/")
    if not path or not src.exists():
        return ""
    rel = "/images/_thumbs/portrait-1040.webp"
    dest = OUT / rel.lstrip("/")
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1040, 1300))
            im.save(dest, "WEBP", quality=74, method=6)
        return rel
    except Exception as exc:  # noqa: BLE001 - fall back to the original photo
        print(f"  ! portrait: {exc}")
        return ""


def optimize_images() -> dict[str, str]:
    """Copy images/ to _site/images/, shrinking photos. Returns {path: thumb_path}."""
    from PIL import Image, ImageOps
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    thumbs = {}
    src_root = ROOT / "images"
    for src in sorted(src_root.rglob("*")):
        if not src.is_file():
            continue
        rel = src.relative_to(src_root).as_posix()
        dest = OUT / "images" / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if src.suffix.lower() not in RASTER:
            shutil.copy2(src, dest)
            continue
        stat = src.stat()
        key = hashlib.sha1(f"{rel}|{stat.st_size}|{int(stat.st_mtime)}|{MAX_IMAGE}|{THUMB}".encode()).hexdigest()
        cached, cached_thumb = CACHE / f"{key}{src.suffix.lower()}", CACHE / f"{key}.thumb.webp"
        if not cached.exists() or not cached_thumb.exists():
            CACHE.mkdir(parents=True, exist_ok=True)
            try:
                with Image.open(src) as im:
                    im = ImageOps.exif_transpose(im)
                    big = im.copy()
                    big.thumbnail((MAX_IMAGE, MAX_IMAGE))
                    if src.suffix.lower() in (".jpg", ".jpeg"):
                        big.convert("RGB").save(cached, "JPEG", quality=82, optimize=True, progressive=True)
                    elif src.suffix.lower() == ".png":
                        big.save(cached, "PNG", optimize=True)
                    else:
                        big.save(cached, quality=82)
                    if cached.stat().st_size > stat.st_size:  # never make a file bigger
                        shutil.copy2(src, cached)
                    small = im.convert("RGB")
                    small.thumbnail((THUMB, THUMB))
                    small.save(cached_thumb, "WEBP", quality=78)
            except Exception as exc:  # noqa: BLE001 - a broken image should not stop the build
                print(f"  ! could not process {rel}: {exc}")
                shutil.copy2(src, dest)
                continue
        shutil.copy2(cached, dest)
        tdest = OUT / "images" / "_thumbs" / (rel + ".webp")
        tdest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(cached_thumb, tdest)
        thumbs["/images/" + rel] = "/images/_thumbs/" + rel + ".webp"
    return thumbs


def _ld(data: dict) -> str:
    """JSON-LD for a <script> tag (safe against a stray </script> in the text)."""
    return json.dumps(data, ensure_ascii=False, indent=1).replace("</", "<\\/")


def person_jsonld(site: dict, people: dict | None) -> str:
    """Tells Google who the site is about (name, job, university, profiles)."""
    return _ld({
        "@context": "https://schema.org", "@type": "Person",
        "name": site["name"], "url": site["url"] + BASE + "/", "image": site["url"] + BASE + encode_path(site["portrait"]),
        "jobTitle": site.get("role", ""), "description": site.get("description", ""), "email": "mailto:" + site.get("email", ""),
        "affiliation": {"@type": "CollegeOrUniversity", "name": "University of Maine", "department": "School of Forest Resources"},
        "alumniOf": [{"@type": "CollegeOrUniversity", "name": n} for n in
                     ["University of Maine", "Purbanchal University"]],
        "knowsAbout": ["Airborne laser scanning", "LiDAR", "Forest aboveground biomass", "Forest carbon", "Machine learning",
                       "Forest inventory", "Remote sensing", "Crop protection"],
        "sameAs": [l["url"] for l in site.get("links", [])],
    })


AUTHOR = re.compile(r"([A-Z][A-Za-z'\-]+), ((?:[A-Z]\.\s?)+)")


def work_jsonld(item: dict, site: dict, url: str) -> str | None:
    """Tells Google about one paper, thesis, op-ed or essay, with its authors."""
    kind = item.get("kind")
    if kind not in ("article", "chapter", "preprint", "thesis", "oped", "essay"):
        return None   # talks, teaching and "acknowledged contributor" items get none
    me = {"@type": "Person", "name": site["name"], "url": site["url"] + BASE + "/"}
    authors = [me]
    cite = re.sub(r"<[^>]+>", "", str(item.get("citation") or ""))
    found = AUTHOR.findall(cite.split("(")[0])
    if found:
        authors = [me if last == site.get("surname") else {"@type": "Person", "name": f"{first.strip()} {last}"}
                   for last, first in found]
    data = {
        "@context": "https://schema.org",
        "@type": {"article": "ScholarlyArticle", "chapter": "Chapter", "preprint": "ScholarlyArticle", "thesis": "Thesis", "oped": "OpinionNewsArticle", "essay": "BlogPosting"}[kind],
        "headline": item["title"][:110], "name": item["title"], "datePublished": item["date"].isoformat(),
        "author": authors, "url": site["url"] + BASE + url, "description": item.get("summary", ""),
    }
    if item.get("venue"):
        data["publisher" if kind == "oped" else "isPartOf"] = (
            {"@type": "Organization", "name": item.get("outlet") or item["venue"]} if kind == "oped"
            else {"@type": "CollegeOrUniversity" if kind == "thesis" else ("Book" if kind == "chapter" else "Periodical"), "name": item["venue"]})
    if item.get("link"):
        data["sameAs"] = item["link"]
    return _ld(data)


def build_news(pubs: list[dict], posts: list[dict], talks: list[dict]) -> list[dict]:
    """One timeline of papers, op-eds, essays, theses and talks, plus extra items from _data/news.yml."""
    news = []
    labels = {"article": ("paper", "New paper"), "chapter": ("paper", "Book chapter"), "preprint": ("paper", "Preprint"), "dataset": ("paper", "Dataset"), "conference": ("paper", "Conference paper"),
              "oped": ("oped", "Op-ed"), "thesis": ("paper", "Thesis")}
    for p in pubs:
        if p["kind"] in labels:
            kind, label = labels[p["kind"]]
            where = p.get("outlet") if p["kind"] == "oped" else p.get("venue")
            news.append({"date": p["date"], "kind": kind, "label": label, "where": where, "text": p["title"].replace("Opinion: ", ""), "url": p["url"]})
    for p in posts:
        news.append({"date": p["date"], "kind": "essay", "label": "Essay", "where": "", "text": p["title"], "url": p["url"]})
    for t in talks:
        if t["format"] == "Thesis defense":   # announced in news.yml instead
            continue
        news.append({"date": t["date"], "kind": "talk", "label": t["format"], "where": t.get("venue", ""), "text": t["short_title"], "url": t["url"]})
    path = ROOT / "_data" / "news.yml"
    extra = (yaml.safe_load(path.read_text(encoding="utf-8")) or {}).get("items") or [] if path.exists() else []
    names = {"award": "Award", "media": "In the media", "news": "News"}
    for x in extra:
        kind = str(x.get("kind") or "news").lower()
        news.append({"date": as_date(x.get("date")), "kind": "news" if kind not in names else kind,
                     "label": names.get(kind, "News"), "where": x.get("where", ""), "text": str(x.get("text", "")),
                     "url": clean_url(x.get("url")), "external": str(x.get("url") or "").startswith("http")})
    return sorted(news, key=lambda n: n["date"], reverse=True)


def load_awards() -> list[dict]:
    """Grants and awards from _data/awards.yml (the Awards page)."""
    path = ROOT / "_data" / "awards.yml"
    rows = (yaml.safe_load(path.read_text(encoding="utf-8")) or []) if path.exists() else []
    return [{"year": str(a.get("year", "")), "title": a.get("title", ""), "org": a.get("org", ""),
             "amount": a.get("amount", ""), "kind": a.get("kind", "Award")} for a in rows]


def load_people() -> dict | None:
    """Mentors and collaborators from _data/people.yml (the People page)."""
    path = ROOT / "_data" / "people.yml"
    if not path.exists():
        return None
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    data.setdefault("chapters", [])
    data["collaborators"] = data.get("collaborators") or []
    data["fieldwork"] = data.get("fieldwork") or []
    accents = ["forest", "sap", "sky"]
    everyone = []
    for i, chapter in enumerate(data["chapters"]):
        chapter["people"] = chapter.get("people") or []
        for p in chapter["people"]:
            p["accent"] = accents[i % 3]
            everyone.append(p)
    for p in data["collaborators"] + data["fieldwork"]:
        p["accent"] = "sap"
        everyone.append(p)
    for p in everyone:
        words = [w for w in re.split(r"[\s\-]+", str(p.get("name", ""))) if w]
        p["initials"] = (words[0][0] + (words[-1][0] if len(words) > 1 else "")).upper() if words else "?"
        if not p.get("photo"):   # a photo named after the person is found by itself
            for ext in (".jpg", ".jpeg", ".png", ".webp"):
                guess = f"/images/people/{slugify(str(p.get('name', '')))}{ext}"
                if (ROOT / guess.lstrip("/")).exists():
                    p["photo"] = guess
                    break
        photo = p.get("photo")
        if photo and not str(photo).startswith("https://") and not (ROOT / str(photo).lstrip("/")).exists():
            print(f"  ! people.yml: photo not found for {p.get('name')}: {photo}")
            p["photo"] = None
    data["all"] = everyone
    data["mentor_count"] = sum(len(c["people"]) for c in data["chapters"])
    return data if everyone else None


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------
LOCAL_LINK = re.compile(r'((?:href|src|content|action)=")/(?!/)|(url=)/(?!/)')


def with_base(page: str) -> str:
    """Prefix every site-internal link with BASE, so the site works at a sub-address too."""
    if not BASE:
        return page
    return LOCAL_LINK.sub(lambda m: (m.group(1) or m.group(2)) + BASE + "/", page)

def main() -> None:
    started = datetime.now()
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    site = yaml.safe_load((ROOT / "_data" / "site.yml").read_text(encoding="utf-8"))
    gallery = yaml.safe_load((ROOT / "_data" / "gallery.yml").read_text(encoding="utf-8"))
    places = yaml.safe_load((ROOT / "_data" / "places.yml").read_text(encoding="utf-8"))
    people = load_people()
    li_file = ROOT / "_data" / "linkedin.yml"
    linkedin = yaml.safe_load(li_file.read_text(encoding="utf-8")) if li_file.exists() else {}
    # Bluesky account id (never changes, unlike the handle). Read from .well-known/atproto-did
    # so the Bluesky page keeps working even if Bluesky briefly cannot verify the handle.
    did_file = ROOT / ".well-known" / "atproto-did"
    if site.get("bluesky") and not site.get("bluesky_did") and did_file.exists():
        site["bluesky_did"] = did_file.read_text(encoding="utf-8").strip()

    print("Optimizing images…")
    thumbs = optimize_images()

    pubs = load_collection("_publications", "publication")
    talks = load_collection("_talks", "talks")
    posts = load_collection("_posts", "posts")
    teaching = load_collection("_teaching", "teaching")
    for p in posts:
        p["type"] = "Essay"
        p["kind"] = "essay"
        p["minutes"] = max(1, round(len(re.findall(r"\w+", p["_body"])) / 230))
    for p in pubs:
        p["kind"] = {"Journal Article": "article", "Thesis": "thesis", "OpEd": "oped", "Book Chapter": "chapter",
                     "Preprint": "preprint", "Dataset": "dataset", "Conference Paper": "conference", "Acknowledged Contributor": "contribution"}.get(p.get("type"), "article")
        p["first"] = bool(p.get("first_author"))
        if p["kind"] == "oped":
            p["outlet"] = outlet_name(p["venue"])

    add_citations(pubs, site.get("email", ""))
    articles = [p for p in pubs if p["kind"] == "article"]
    scholarly = [p for p in pubs if p["kind"] in ("article", "chapter", "preprint", "conference")]
    total_citations = sum(p.get("cited_by", 0) for p in scholarly)
    scholar = scholar_profile(site)
    checked = [p["cited_on"] for p in scholarly if p.get("cited_on")]
    cited_on = max(set(checked), key=checked.count) if checked else ""      # the day the numbers were fetched
    # journals and publishers my work appears in, with how many pieces each (home page + research page)
    journals = {}
    for p in scholarly:
        j = journals.setdefault(p["venue"], {"name": p["venue"], "n": 0, "latest": p})
        j["n"] += 1
        if p["date"] > j["latest"]["date"]:
            j["latest"] = p
    journals = sorted(journals.values(), key=lambda j: (-j["n"], -j["latest"]["date"].toordinal()))
    coauthors = set()
    for p in scholarly:
        cite = re.sub(r"<[^>]+>", "", str(p.get("citation") or "")).split(" (")[0]
        for last, first in AUTHOR.findall(cite):
            if last != site.get("surname"):
                coauthors.add((last, first.strip()[0]))
    opeds = [p for p in pubs if p["kind"] == "oped"]
    writing = sorted(pubs + posts, key=lambda x: x["date"], reverse=True)

    # one entry per newspaper for the "In print" band (newest article from each)
    outlets, seen = [], set()
    for p in sorted(opeds, key=lambda x: x["date"], reverse=True):
        if p["outlet"] not in seen:
            seen.add(p["outlet"])
            outlets.append(p)

    for theme in site.get("themes", []):
        # one-line version for the home page cards ("short:" in site.yml overrides it)
        theme["short"] = theme.get("short") or re.split(r"(?<=[.?!])\s", str(theme.get("text", "")).strip())[0]
        theme["items"] = []
    placed = set()
    for theme in site.get("themes", []):
        for p in pubs:
            if p["kind"] in ("thesis", "oped", "essay") or id(p) in placed:
                continue
            if any(k.lower() in p["title"].lower() for k in theme.get("papers", [])):
                theme["items"].append(p)
                p["theme"] = site["themes"].index(theme) + 1
                placed.add(id(p))
        # the three papers shown on the Research page: the most cited ones, newest first
        theme["key"] = sorted(sorted(theme["items"], key=lambda p: (p.get("cited_by", 0), p["date"]), reverse=True)[:3], key=lambda p: p["date"], reverse=True)

    # Map points: talks grouped by place + extra places + study places
    points = {}
    for t in talks:
        loc = str(t.get("location") or "")
        if loc in places:
            pt = points.setdefault(loc, {"name": loc, "latlng": places[loc], "kind": "Talk", "items": []})
            pt["items"].append({"title": re.sub(r"^(Oral|Poster) Presentation:\s*", "", t["title"]),
                                "url": t["url"], "year": t["date"].year, "venue": t["venue"]})
    route = []
    for stop in places.get("route", []):
        name = stop.get("place")
        latlng = places.get(name) if isinstance(places.get(name), list) else next(
            (e["latlng"] for e in places.get("extra", []) if e.get("name") == name), None)
        if latlng:
            route.append({"name": name, "latlng": latlng, "label": stop.get("label", name)})
        else:
            print(f"  ! places.yml route: no coordinates for {name}")
    for extra in places.get("extra", []):
        points[extra["name"]] = {**extra, "items": []}
    for t in teaching:
        loc = str(t.get("location") or "")
        if loc in places and loc not in points:
            points[loc] = {"name": loc, "latlng": places[loc], "kind": "Study", "items": [],
                           "text": t["venue"]}
    map_points = list(points.values())

    for t in talks:
        t["short_title"] = re.sub(r"^(Oral|Poster) Presentation:\s*", "", t["title"])
        t["format"] = "Poster" if "Poster" in str(t.get("type")) else {"Flash Talk": "Flash talk", "Thesis Defense": "Thesis defense", "Thesis Presentation": "Thesis presentation"}.get(str(t.get("type")), "Talk")
    talk_years = {}
    for t in talks:
        talk_years.setdefault(t["date"].year, []).append(t)

    # Gallery: add thumbnails and encoded URLs, and set the photos of each album in even rows
    def photo_rows(items: list[dict]) -> list[list[dict]]:
        """Split an album into rows that fill the page width at about the same height, without reordering."""
        best, n = None, len(items)
        for cut in range(2 ** max(0, n - 1)):
            rows, row = [], []
            for i, it in enumerate(items):
                row.append(it)
                if i == n - 1 or cut >> i & 1:
                    rows.append(row); row = []
            heights = [(1150 - 12 * (len(r) - 1)) / sum(x["ratio"] for x in r) for r in rows]
            cost = sum((h - 310) ** 2 for h in heights) / len(heights)
            if best is None or cost < best[0]:
                best = (cost, rows)
        return best[1] if best else []
    from PIL import Image
    photo_count = 0
    for g in gallery["groups"]:
        for a in g["albums"]:
            a["html"] = md_to_html(a.get("text", ""))
            a["slug"] = slugify(a["title"])
            a["items"] = []
            for ph in a["photos"]:
                if ph not in thumbs:
                    print(f"  ! gallery photo not found: {ph}")
                    continue
                a["items"].append({"full": encode_path(ph), "thumb": encode_path(thumbs[ph]), "pos": (gallery.get("positions") or {}).get(ph, "")})
                with Image.open(OUT / thumbs[ph].lstrip("/")) as im:
                    a["items"][-1]["ratio"] = round(im.width / im.height, 3)
                photo_count += 1
            a["rows"] = photo_rows(a["items"])
            cover = a.get("cover") if a.get("cover") in thumbs else next((ph for ph in a["photos"] if ph in thumbs), "")
            a["cover_thumb"] = encode_path(thumbs[cover]) if cover else ""
    album_of = {ph: a["title"].replace(" - ", ", ") for g in gallery["groups"] for a in g["albums"] for ph in a["photos"]}
    strip = []
    for want in (site.get("strip") or [ph for g in gallery["groups"] for a in g["albums"] for ph in a["photos"]])[:12]:
        if want in thumbs:
            strip.append({"full": encode_path(want), "thumb": encode_path(thumbs[want]), "cap": album_of.get(want, "")})
    portrait_small = small_portrait(site.get("home_photo") or site.get("portrait", ""))

    news = build_news(pubs, posts, talks)
    awards = load_awards()

    # Menu choices with "needs:" appear only when there is something to show.
    have = {"awards": bool(awards), "photos": bool(photo_count), "talks": bool(talks), "teaching": bool(teaching),
            "people": bool(people), "linkedin": bool(linkedin.get("posts")), "visitors_api": bool(site.get("visitors_api")), "bluesky": bool(site.get("bluesky"))}
    nav = []
    for item in site.get("nav", []):
        if item.get("needs") and not have.get(item["needs"], site.get(item["needs"])):
            continue
        if item.get("children"):
            item["children"] = [c for c in item["children"] if not c.get("needs") or have.get(c["needs"], site.get(c["needs"]))]
            for c in item["children"]:
                c["path"] = c["url"].split("?")[0].split("#")[0]
        nav.append(item)
    site["nav"] = nav

    env = Environment(loader=FileSystemLoader(THEME / "templates"), autoescape=select_autoescape(["html"]),
                      trim_blocks=True, lstrip_blocks=True)
    env.filters["enc"] = encode_path
    env.filters["month"] = lambda d: d.strftime("%B %Y")
    env.filters["nice"] = lambda d: d.strftime("%b %-d, %Y")
    env.globals.update(site=site, year=date.today().year, thumbs=thumbs, base=BASE, people=people, linkedin=linkedin,
                       asset_version=hashlib.sha1(b"".join(p.read_bytes() for p in sorted((THEME / "static").glob("*.*")) if p.is_file())).hexdigest()[:8])

    shares = ShareImages(THEME, ROOT / ".cache" / "og", ROOT / str(site.get("portrait", "")).lstrip("/"),
                         re.sub(r"^https?://", "", site["url"]).rstrip("/") + BASE,
                         site.get("initials", ""), site["name"], site.get("role", ""))
    kind_label = {"article": "Peer-reviewed article", "chapter": "Book chapter", "preprint": "Preprint", "dataset": "Dataset", "conference": "Conference paper", "thesis": "Thesis",
                  "oped": "Op-ed", "essay": "Essay", "contribution": "Contribution"}

    def page_meta(url: str, ctx: dict) -> dict:
        """Share image and Google structured data for one page."""
        item = ctx.get("item")
        if url == "/404.html":
            return {}
        if url == "/":
            img = shares.make(OUT / "assets" / "og", "home", site["name"], site.get("role", "") + " · University of Maine",
                              site.get("tagline", "").split(". ", 1)[-1], portrait=True)
            own = ROOT / "images" / "share-home.jpg"   # a ready-made 1200 x 630 picture wins
            if own.exists():
                img = f"home-{hashlib.sha1(own.read_bytes()).hexdigest()[:8]}.jpg"
                shutil.copy(own, OUT / "assets" / "og" / img)
            return {"og_image": img, "jsonld": person_jsonld(site, people)}
        if item:
            kind = kind_label.get(item.get("kind")) or item.get("format") or str(item.get("type") or "")
            where = item.get("outlet") or item.get("venue") or ""
            kicker = " · ".join(x for x in [kind, where, str(item["date"].year)] if x)
            photo = ROOT / item["image"].lstrip("/") if item.get("image") else None
            img = shares.make(OUT / "assets" / "og", slugify(url) or "item", ctx.get("title") or item["title"], kicker,
                              photo=photo)
            return {"og_image": img, "og_type": "article", "jsonld": work_jsonld(item, site, url)}
        img = shares.make(OUT / "assets" / "og", slugify(url) or "page", ctx.get("title") or site["title"], "",
                          ctx.get("description") or "", portrait=True)
        return {"og_image": img}

    def render(template: str, url: str, **ctx) -> None:
        dest = OUT / url.strip("/") / "index.html" if url not in ("/404.html",) else OUT / "404.html"
        dest.parent.mkdir(parents=True, exist_ok=True)
        if template != "redirect.html":
            ctx = {**page_meta(url, ctx), **ctx}
        dest.write_text(with_base(env.get_template(template).render(page_url=url, **ctx)), encoding="utf-8")
        if template != "redirect.html":   # moved-page notes don't belong in the sitemap
            pages.append(url)

    pages: list[str] = []
    chapters = [p for p in pubs if p["kind"] == "chapter"]
    first_author = [p for p in scholarly if p.get("first")]
    counts = dict(papers=len(articles), chapters=len(chapters), first=len(first_author), talks=len(talks),
                  awards=len(awards), citations=scholar.get("citations") or total_citations, cited_on=long_date(scholar.get("checked")) if scholar.get("citations") else cited_on,
                  h_index=scholar.get("h_index"), from_scholar=bool(scholar.get("citations")), paper_counts_on=cited_on, journals=len(journals), coauthors=len(coauthors),
                  scholarly=len(scholarly))
    render("home.html", "/", themes=site.get("themes", []), articles=articles, journals=journals[:8],
           recent=[w for w in writing if w["kind"] in ("article", "chapter", "preprint", "conference")][:5], strip=strip,
           portrait_small=portrait_small, latest=news[:3], counts=counts)
    render("research.html", "/publications/", title="Research", pubs=pubs, total_citations=total_citations,
           description="Airborne LiDAR and machine learning for forest biomass and carbon in Maine, and earlier field research on crop protection, soils and horticulture in Nepal.",
           themes=site.get("themes", []), articles=scholarly, counts=counts)
    render("writing.html", "/writing/", title="Publications", writing=writing, counts=counts, themes=site.get("themes", []),
           description=f"{len(scholarly)} publications: peer-reviewed papers, book chapters and preprints on forest remote sensing, crop protection, soils and horticulture.")
    render("redirect.html", "/year-archive/", target="/writing/")
    if talks:
        render("talks.html", "/talks/", title="Talks", talk_years=talk_years,
               description="Talks at scientific meetings and thesis defenses, in Maine and Nepal.", talks=talks, map_points=json.dumps(map_points))
    if teaching:
        render("teaching.html", "/teaching/", title="Teaching", teaching=teaching,
               description="Teaching assistant at the University of Maine.")
    if photo_count:
        render("gallery.html", "/photographs/", title="Gallery", gallery=gallery, photo_count=photo_count,
               description=f"{photo_count} photos from forests in Maine, fields in Nepal, the lab, conferences and days outside.")
    for p in pubs:
        render("item.html", p["url"], title=p["title"], item=p, section=("Publications", "/writing/"), share=True)
    for t in talks:
        render("item.html", t["url"], title=t["short_title"], item=t, section=("Talks", "/talks/"))
    for t in teaching:
        render("item.html", t["url"], title=t["title"], item=t, section=("Teaching", "/teaching/"))
    for p in posts:
        render("item.html", p["url"], title=p["title"], item=p, section=("Notes", "/writing/"), essay=True, share=True)
    if site.get("visitors_api"):
        render("visitors.html", "/visitors/", title="Visitors around the world",
               description="Where visitors to this site come from: countries, cities and a live globe.")
    render("journey.html", "/journey/", title="The road so far", map_points=json.dumps(map_points), map_route=json.dumps(route, ensure_ascii=False),
           description="Study, work, service and conferences, from Nepal to Maine, year by year, with a map.")
    render("explore.html", "/explore/", title="Explore LiDAR",
           description="How a laser sees a forest, with pictures and a biomass guessing game.")
    render("news.html", "/news/", title="News", news=news,
           description="New papers, chapters, talks and other news, newest first.")
    if awards:
        render("awards.html", "/awards/", title="Awards", awards=awards,
               description="Grants, selections and honors.")
    if site.get("bluesky"):
        render("bluesky.html", "/bluesky/", title="Bluesky",
               description="Short notes, live from Bluesky.")
    if linkedin.get("posts"):
        render("linkedin.html", "/linkedin/", title="LinkedIn",
               description="Drones, LiDAR point clouds, field plots and teaching: posts from LinkedIn.")
    if people:
        render("people.html", "/people/", title="People",
               description="Mentors and collaborators: advisors at the University of Maine and Purbanchal University, and colleagues in Nepal.")
    # old addresses of pages that moved ("redirect_from:" in a file's front matter) keep working
    for item in pubs + talks + teaching + posts:
        olds = item.get("redirect_from") or []
        for old in [olds] if isinstance(olds, str) else olds:
            render("redirect.html", "/" + str(old).strip("/") + "/", target=item["url"])
    render("404.html", "/404.html", title="Page not found")

    # static files
    shutil.copytree(THEME / "static", OUT / "assets", dirs_exist_ok=True)
    if (ROOT / "files").exists():
        shutil.copytree(ROOT / "files", OUT / "files")
    for extra in ROOT.glob("google*.html"):
        shutil.copy2(extra, OUT / extra.name)
    # .well-known/atproto-did proves to Bluesky that a custom-domain handle belongs to this account (only if you add one).
    # Without it on the live site, Bluesky marks the handle invalid and the Bluesky page breaks.
    if (ROOT / ".well-known").exists():
        shutil.copytree(ROOT / ".well-known", OUT / ".well-known")
    (OUT / ".nojekyll").write_text("")
    # search index for the Ctrl+K palette
    kinds = kind_label
    index = [{"title": w["title"], "url": w["url"], "kind": kinds[w["kind"]], "year": w["date"].year,
              "text": " ".join([w["title"], w.get("venue", ""), w.get("outlet", ""), w["summary"], kinds[w["kind"]]]).lower()}
             for w in writing]
    index += [{"title": t["short_title"], "url": t["url"], "kind": t["format"], "year": t["date"].year,
               "text": " ".join([t["title"], t["venue"], str(t.get("location", ""))]).lower()} for t in talks]
    index += [{"title": t["title"], "url": t["url"], "kind": "Teaching", "year": t["date"].year,
               "text": " ".join([t["title"], t["venue"]]).lower()} for t in teaching]
    index += [{"title": label, "url": url, "kind": "Page", "year": "", "text": label.lower()} for label, url in
              [("Research", "/publications/"), ("Publications", "/writing/"),
               ("Can you beat the Random Forest? (game)", "/explore/#biomass-game"), ("Explore LiDAR", "/explore/"), ("The road so far (timeline and map)", "/journey/")]
              + ([("Talks", "/talks/")] if talks else []) + ([("Teaching", "/teaching/")] if teaching else [])
              + ([("Gallery", "/photographs/")] if photo_count else [])
              + ([("Visitors around the world", "/visitors/")] if site.get("visitors_api") else [])
              + ([("LinkedIn posts", "/linkedin/")] if linkedin.get("posts") else [])
              + ([("People: mentors and collaborators", "/people/")] if people else [])
              + ([("Bluesky posts", "/bluesky/")] if site.get("bluesky") else [])
              + [("News", "/news/")] + ([("Awards", "/awards/")] if awards else [])]
    if people:
        index += [{"title": p["name"], "url": "/people/", "kind": "Person", "year": "",
                   "text": " ".join([p["name"], p.get("title", ""), p.get("text", "")]).lower()} for p in people["all"]]
    (OUT / "search.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {site['url']}{BASE}/sitemap.xml\n")
    urls = "".join(f"<url><loc>{site['url']}{BASE}{encode_path(u)}</loc></url>" for u in pages if u != "/404.html")
    (OUT / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>')
    print(f"Site address prefix: '{BASE or '/'}'")
    print(f"Built {len(pages)} pages and {len(thumbs)} images in {(datetime.now() - started).seconds}s -> {OUT}")


if __name__ == "__main__":
    sys.exit(main())
