"""Saves a copy of every person's photo into images/people/, so the People page never depends on
another website being up. Runs in the GitHub build (which has internet) before build.py.

For each person in _data/people.yml whose photo is a web address and who has no saved copy yet,
it tries "photo:" and then "photo_backup:". Once a copy is saved (images/people/<name>.jpg),
build.py uses it instead of the web address. If every address fails today, it simply tries again
on the next build.
"""
from __future__ import annotations

import io
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

import yaml
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "images" / "people"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def people(data: dict):
    for ch in data.get("chapters") or []:
        yield from ch.get("people") or []
    yield from data.get("collaborators") or []
    yield from data.get("fieldwork") or []


def grab(url: str) -> Image.Image | None:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/*"})
        with urllib.request.urlopen(req, timeout=30) as r:
            if not r.headers.get("Content-Type", "").startswith("image/"):
                return None
            img = Image.open(io.BytesIO(r.read()))
            img.load()
            return img
    except Exception as exc:  # noqa: BLE001 - any failure: try the next address
        print(f"    could not get {url[:80]}: {exc}")
        return None


def main() -> int:
    data = yaml.safe_load((ROOT / "_data" / "people.yml").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    saved = 0
    for p in people(data):
        backups = p.get("photo_backup") or []
        backups = backups if isinstance(backups, list) else [backups]
        urls = [u for u in [p.get("photo"), *backups] if u and str(u).startswith("http")]
        if not urls:
            continue
        slug = slugify(str(p.get("name", "")))
        if any((OUT / f"{slug}{ext}").exists() for ext in (".jpg", ".jpeg", ".png", ".webp")):
            continue
        for u in urls:
            img = grab(str(u))
            if img is None:
                continue
            img = img.convert("RGB")
            img.thumbnail((800, 800))
            img.save(OUT / f"{slug}.jpg", "JPEG", quality=86, optimize=True)
            print(f"  saved photo of {p.get('name')} from {u[:60]}")
            saved += 1
            break
        else:
            print(f"  ! no photo saved yet for {p.get('name')} (will try again next build)")
    print(f"{saved} new photo(s) saved")
    return 0


if __name__ == "__main__":
    sys.exit(main())
