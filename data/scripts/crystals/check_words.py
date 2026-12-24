"""Words the crystal pages must not use (brief section 8.6, ADR 0007), in the interface strings, the data texts and, when
given a build folder, the finished pages.
  .venv/Scripts/python.exe data/scripts/crystals/check_words.py [app/dist]
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
ANY = [r"\b23[78]\b"]  # no age for the crystals: only the lava is dated
BANNED = {
    "en": [r"probabilit", r"\bchances?\b", r"\blikelihood", r"you will find", r"validat", r"\baccura", r"best spots?"],
    "de": [r"wahrscheinlichkeit", r"fundchance", r"\bchancen?\b", r"validier", r"genauigkeit", r"beste (fund)?(stellen|orte|plätze)"],
    "it": [r"probabilità", r"possibilità di trovare", r"validat", r"accurat", r"precisione", r"(migliori|posti) (posti|migliori)"],
}


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, (dict, list)):
        for v in x.values() if isinstance(x, dict) else x:
            yield from strings(v)


def by_language(x, lang):
    """Texts of one language out of {en, de, it} objects."""
    if isinstance(x, dict):
        for k, v in x.items():
            if k == lang and isinstance(v, str):
                yield v
            else:
                yield from by_language(v, lang)
    elif isinstance(x, list):
        for v in x:
            yield from by_language(v, lang)


bad, seen = [], 0
load = lambda p: json.loads((ROOT / p).read_text("utf-8"))
for lang, words in BANNED.items():
    texts = [("content/ui/crystals", t) for t in strings(load(f"content/ui/crystals/{lang}.json"))]
    for f in ("finds.json", "minerals.json", "documented.json", "finder.json", "places.geojson"):
        texts += [(f, t) for t in by_language(load(f"app/public/data/crystals/{f}"), lang)]
    if len(sys.argv) > 1:
        page = (Path(sys.argv[1]) / lang / "crystals/index.html").read_text("utf-8")
        page = html.unescape(re.sub(r"<style.*?</style>|<script.*?</script>", " ", page, flags=re.S))
        texts.append((f"{lang}/crystals/index.html", page))
    seen += len(texts)
    for where, t in texts:
        for w in words + (ANY if where != f"{lang}/crystals/index.html" else []):
            if m := re.search(w, t, re.I):
                bad.append(f"{lang} {where}: '{m.group(0)}' in: {t[max(0, m.start() - 40):m.end() + 40]!r}")
print("\n".join(bad) or f"no banned word in {seen} texts, three languages")
sys.exit(bool(bad))
