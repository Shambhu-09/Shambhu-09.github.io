"""Adds a Content-Security-Policy to every page.

The policy tells browsers to run only scripts that come from this site, plus the small scripts written
into each page (each one is allowed by its exact fingerprint, so injected code cannot run). It runs last
in build.py, after every page has been written.
"""
from __future__ import annotations

import base64
import hashlib
import re
from pathlib import Path

CONNECT = ["https://visitors.shambhu-katel.workers.dev", "https://public.api.bsky.app"]
SCRIPT_RE = re.compile(r"<script(?P<attrs>(?:\s[^>]*)?)>(?P<body>.*?)</script>", re.S | re.I)


def policy(hashes: list[str]) -> str:
    scripts = " ".join(["'self'"] + [f"'sha256-{h}'" for h in sorted(set(hashes))])
    return "; ".join([
        "default-src 'self'",
        f"script-src {scripts}",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self'",
        "connect-src 'self' " + " ".join(CONNECT),
        "media-src 'self' blob: data:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "upgrade-insecure-requests",
    ])


def protect(out: Path) -> int:
    n = 0
    for page in out.rglob("*.html"):
        html = page.read_text(encoding="utf-8")
        if "Content-Security-Policy" in html:
            continue
        hashes = []
        for m in SCRIPT_RE.finditer(html):
            attrs = m.group("attrs") or ""
            if "src=" in attrs or "application/ld+json" in attrs or "application/json" in attrs:
                continue
            hashes.append(base64.b64encode(hashlib.sha256(m.group("body").encode("utf-8")).digest()).decode())
        tag = f'<meta http-equiv="Content-Security-Policy" content="{policy(hashes)}">'
        new, k = re.subn(r"(<meta charset=[^>]*>)", lambda m: m.group(1) + "\n  " + tag, html, count=1, flags=re.I)
        if not k:
            new = re.sub(r"(<head[^>]*>)", lambda m: m.group(1) + tag, html, count=1, flags=re.I)
        page.write_text(new, encoding="utf-8")
        n += 1
    return n
