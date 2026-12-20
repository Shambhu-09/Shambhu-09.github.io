"""Spanish, French and Nepali copies of the main pages.

How it works: build.py first builds the English site as usual. Then translate_site() opens the English
pages listed in PAGES, swaps every piece of text it knows for its translation, and writes the copy to
/es/, /fr/ and /ne/. The translations live in _data/i18n/translations.txt (four lines per entry:
English, Spanish, French, Nepali). Text that has no translation yet (a new news item, a paper title)
simply stays in English, so nothing ever breaks when you add something new.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

PAGES = ["/", "/journey/", "/publications/", "/teaching/"]
LANGS = [
    {"code": "en", "name": "English", "short": "EN"},
    {"code": "es", "name": "Español", "short": "ES"},
    {"code": "fr", "name": "Français", "short": "FR"},
    {"code": "ne", "name": "नेपाली", "short": "ने"},
]
CODES = ["es", "fr", "ne"]
LOCALE = {"es": "es_ES", "fr": "fr_FR", "ne": "ne_NP"}
ATTRS = ("alt", "title", "aria-label", "placeholder")
META = {"description", "og:description", "og:title", "og:image:alt", "twitter:title", "twitter:description"}

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
ABBR = [m[:3] for m in MONTHS]
M_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
M_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
M_NE = ["जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर"]
A_ES = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."]
A_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]
NE_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")

M = "(" + "|".join(MONTHS) + ")"
A = "(" + "|".join(ABBR) + ")"
D, Y = r"(\d{1,2})", r"(\d{4})"


def num(lang: str, s: str) -> str:
    return s.translate(NE_DIGITS) if lang == "ne" else s


def month(lang: str, name: str) -> str:
    i = MONTHS.index(name) if name in MONTHS else ABBR.index(name)
    return {"es": M_ES, "fr": M_FR, "ne": M_NE}[lang][i]


def day(lang: str, d: str) -> str:
    return "1er" if lang == "fr" and d == "1" else num(lang, d)


def date_phrase(lang: str, s: str) -> str | None:
    """Translate a whole date phrase such as 'February 17 to 19, 2023'. None if s is not one."""
    n = lambda v: num(lang, v)  # noqa: E731
    mo = lambda v: month(lang, v)  # noqa: E731
    dd = lambda v: day(lang, v)  # noqa: E731
    rules = [
        (rf"{Y}", lambda y: n(y)),
        (rf"{Y} to {Y}", lambda a, b: {"es": f"de {a} a {b}", "fr": f"de {a} à {b}", "ne": f"{n(a)} देखि {n(b)} सम्म"}[lang]),
        (rf"{M} {Y}", lambda m, y: {"es": f"{mo(m)} de {y}", "fr": f"{mo(m)} {y}", "ne": f"{mo(m)} {n(y)}"}[lang]),
        (rf"{A} {Y}", lambda m, y: {"es": f"{A_ES[ABBR.index(m)]} {y}", "fr": f"{A_FR[ABBR.index(m)]} {y}", "ne": f"{mo(m)} {n(y)}"}[lang]),
        (rf"{M} {Y} to {M} {Y}", lambda m1, y1, m2, y2: {"es": f"de {mo(m1)} de {y1} a {mo(m2)} de {y2}",
                                                         "fr": f"de {mo(m1)} {y1} à {mo(m2)} {y2}",
                                                         "ne": f"{mo(m1)} {n(y1)} देखि {mo(m2)} {n(y2)} सम्म"}[lang]),
        (rf"{M} to {M} {Y}", lambda m1, m2, y: {"es": f"de {mo(m1)} a {mo(m2)} de {y}", "fr": f"de {mo(m1)} à {mo(m2)} {y}",
                                                "ne": f"{mo(m1)} देखि {mo(m2)} {n(y)} सम्म"}[lang]),
        (rf"{M} {D}, {Y}", lambda m, d, y: {"es": f"{d} de {mo(m)} de {y}", "fr": f"{dd(d)} {mo(m)} {y}", "ne": f"{mo(m)} {n(d)}, {n(y)}"}[lang]),
        (rf"{M} {D} to {D}, {Y}", lambda m, a, b, y: {"es": f"del {a} al {b} de {mo(m)} de {y}", "fr": f"du {dd(a)} au {b} {mo(m)} {y}",
                                                      "ne": f"{mo(m)} {n(a)} देखि {n(b)}, {n(y)}"}[lang]),
        (rf"{M} {D} to {M} {D}, {Y}", lambda m1, a, m2, b, y: {"es": f"del {a} de {mo(m1)} al {b} de {mo(m2)} de {y}",
                                                               "fr": f"du {dd(a)} {mo(m1)} au {dd(b)} {mo(m2)} {y}",
                                                               "ne": f"{mo(m1)} {n(a)} देखि {mo(m2)} {n(b)}, {n(y)}"}[lang]),
        (rf"Since {M} {Y}", lambda m, y: {"es": f"desde {mo(m)} de {y}", "fr": f"depuis {mo(m)} {y}", "ne": f"{mo(m)} {n(y)} देखि"}[lang]),
        (rf"Summer {Y}", lambda y: {"es": f"verano de {y}", "fr": f"été {y}", "ne": f"{n(y)} को गर्मी"}[lang]),
    ]
    for pat, fn in rules:
        m = re.fullmatch(pat, s)
        if m:
            return fn(*m.groups())
    return None


DATE_RE = rf"(?:{M} {D} to {M} {D}, {Y}|{M} {D} to {D}, {Y}|{M} {D}, {Y}|{M} {Y}|{A} {Y})"


def load(path: Path) -> tuple[dict, list, dict]:
    """Returns exact[lang][en] = text, templates [(regex, {lang: text})], js[lang][en] = text."""
    exact = {c: {} for c in CODES}
    js = {c: {} for c in CODES}
    templates = []
    in_js = False
    block: list[str] = []
    lines = path.read_text(encoding="utf-8").splitlines() + [""]
    for raw in lines:
        line = raw.strip()
        if line.startswith("#"):
            continue
        if line == "[js]":
            in_js = True
            continue
        if line:
            block.append(line)
            continue
        if not block:
            continue
        if len(block) != 4:
            raise ValueError(f"translations.txt: an entry needs 4 lines (English, Spanish, French, Nepali): {block}")
        en, tr = block[0], dict(zip(CODES, block[1:]))
        block = []
        if in_js:
            for c in CODES:
                js[c][en] = tr[c]
        elif "{n}" in en or "{d}" in en:
            pat = re.escape(en).replace(r"\{n\}", r"(\d+(?:,\d{3})*)").replace(r"\{d\}", "(" + DATE_RE + ")")
            kinds = re.findall(r"\{([nd])\}", en)
            templates.append((re.compile(pat), kinds, tr))
        else:
            for c in CODES:
                exact[c][en] = tr[c]
    return exact, templates, js


class Translator:
    def __init__(self, lang: str, exact: dict, templates: list):
        self.lang, self.exact, self.templates = lang, exact[lang], templates
        self.missing: set[str] = set()

    def __call__(self, text: str, note_missing: bool = True) -> str:
        core = re.sub(r"\s+", " ", text).strip()
        if not core or not re.search(r"[A-Za-z]", core):
            return text
        out = self.exact.get(core)
        if out is None:
            out = self.template(core)
        if out is None:
            out = date_phrase(self.lang, core)
            if out and core[0].isupper():
                out = out[0].upper() + out[1:]
        if out is None:
            if note_missing:
                self.missing.add(core)
            return text
        lead = text[: len(text) - len(text.lstrip())]
        tail = text[len(text.rstrip()):]
        return lead + out + tail

    def template(self, core: str) -> str | None:
        for pat, kinds, tr in self.templates:
            m = pat.fullmatch(core)
            if not m:
                continue
            groups = [g for g in m.groups()]
            # the date pattern has inner groups; keep only the outer capture of each placeholder
            vals, i = [], 0
            for k in kinds:
                v = groups[i]
                if k == "n":
                    vals.append(num(self.lang, v)); i += 1
                else:
                    vals.append(date_phrase(self.lang, v) or v); i += 1 + re.compile(DATE_RE).groups
            out = tr[self.lang]
            for j, v in enumerate(vals, 1):
                out = out.replace("{" + str(j) + "}", v)
            return out
        return None


def local_url(lang: str, href: str) -> str | None:
    """The /es/... address of a translated page, or None for pages that only exist in English."""
    if not href.startswith("/") or href.startswith("//"):
        return None
    path, sep, frag = href.partition("#")
    path = path.split("?")[0]
    if path in PAGES:
        return f"/{lang}{path}" + (sep + frag if sep else "")
    return None


def translate_page(html: str, lang: str, page: str, t: Translator, js: dict, site_url: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    soup.html["lang"] = lang
    skip = {"script", "style", "noscript"}
    credits = soup.select_one(".scene-credits")
    for node in list(soup.find_all(string=True)):
        if isinstance(node, Comment) or node.parent is None or node.parent.name in skip:
            continue
        if credits is not None and credits in node.parents and node.parent.name != "summary":
            continue  # photo credits keep the original wording of each license
        new = t(str(node), note_missing=not any(p.get("class") and {"pubs-t", "paper-title", "entry-title", "pubs-v", "paper-venue", "entry-venue", "latest-text", "mail"} & set(p.get("class")) for p in node.parents if hasattr(p, "get")))
        if new != str(node):
            node.replace_with(NavigableString(new))
    for tag in soup.find_all(True):
        for a in ATTRS:
            if tag.get(a):
                tag[a] = t(tag[a])
    for meta in soup.find_all("meta"):
        key = meta.get("name") or meta.get("property")
        if key in META and meta.get("content"):
            meta["content"] = " | ".join(t(x) for x in meta["content"].split(" | "))
    if soup.title and soup.title.string:
        soup.title.string = " | ".join(t(x) for x in soup.title.string.split(" | "))
    # links to the other translated pages stay in this language
    for a in soup.find_all("a", href=True):
        if a.has_attr("data-lang"):
            continue
        new = local_url(lang, a["href"])
        if new:
            a["href"] = new
    own = f"{site_url}/{lang}{page}"
    for link in soup.find_all("link", rel="canonical"):
        link["href"] = own
    for meta in soup.find_all("meta", property="og:url"):
        meta["content"] = own
    og = soup.new_tag("meta", attrs={"property": "og:locale", "content": LOCALE[lang]})
    soup.head.find("meta", property="og:site_name").insert_after(og)
    # the language button
    name = next(x for x in LANGS if x["code"] == lang)
    btn = soup.select_one(".lang-btn")
    if btn:
        btn["aria-label"] = f'{js[lang].get("Language", "Language")}: {name["name"]}'
        btn.select_one(".lang-code").string = name["short"]
        for a in soup.select(".lang-menu a"):
            if a.get("aria-current"):
                del a["aria-current"]
            a["href"] = page if a["data-lang"] == "en" else f'/{a["data-lang"]}{page}'
            if a["data-lang"] == lang:
                a["aria-current"] = "true"
    # strings used by the scripts, and the map's pop-up notes
    words = soup.new_tag("script")
    words.string = "window.I18N=" + json.dumps(js[lang], ensure_ascii=False) + ";"
    soup.head.find("script").insert_before(words)
    for s in soup.find_all("script"):
        if s.string and "window.MAP_POINTS" in s.string:
            m = re.search(r"window\.MAP_POINTS = (.*?); window\.MAP_ROUTE", s.string, re.S)
            pts = json.loads(m.group(1))
            for p in pts:
                if p.get("text"):
                    p["text"] = t(p["text"])
            s.string = s.string.replace(m.group(1), json.dumps(pts, ensure_ascii=False))
    return str(soup)


def translate_site(out: Path, data_dir: Path, site_url: str) -> list[str]:
    """Writes /es/, /fr/ and /ne/ copies of PAGES. Returns their addresses for the sitemap."""
    exact, templates, js = load(data_dir / "translations.txt")
    made: list[str] = []
    for lang in CODES:
        t = Translator(lang, exact, templates)
        for page in PAGES:
            src = out / page.strip("/") / "index.html"
            if not src.exists():
                continue
            html = translate_page(src.read_text(encoding="utf-8"), lang, page, t, js, site_url)
            dest = out / lang / page.strip("/") / "index.html"
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(html, encoding="utf-8")
            made.append(f"/{lang}{page}")
        if t.missing:
            print(f"[{lang}] {len(t.missing)} pieces of text have no translation yet and stay in English:")
            for m in sorted(t.missing)[:12]:
                print("   ", m[:100])
    return made
