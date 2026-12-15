#!/usr/bin/env python3
"""Build level-check/data/ctest.json from texts.txt and the main Level Check items.

C-texts: rule of two. The first sentence stays whole. From the second word of the second
sentence, every second word loses its second half (keep len//2 letters, so the larger half
goes when the length is odd). One-letter words are skipped and not counted. Stops at GAPS gaps.

Study-list questions: DIAG ids are copied from level-check/v1/data/test.json (the earlier test) (they do not count
towards the level).

Run from the repo root: python3 _tools/level-check-pilot/build.py
Prints every gap so Dave can check it. Fails if a text has fewer than GAPS gaps.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "_tools/level-check-pilot/texts.txt"
OUT = ROOT / "level-check/data/ctest.json"
MAIN = ROOT / "level-check/v1/data/test.json"
GAPS = 20
VERSION = "LP2"
# 12 study-list questions from the main test: 4 per level, each linked to a Grammar or Vocabulary Hub unit.
DIAG = ["g01", "g08", "v26", "v28", "g11", "g12", "g14", "v32", "g17", "g19", "g22", "v35"]
# Provisional cut-off scores on the 60 C-test gaps. Placeholders only: replace them with the
# cut-offs from the pilot (contrasting groups, see the Pilot sheet in the app).
CUTS = {"B1": 21, "B2": 33, "C1": 45}

WORD = re.compile(r"[A-Za-z]+(?:[-’'][A-Za-z]+)*")


def parse(src):
    blocks, cur = [], None
    for line in src.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        k, _, v = line.partition(":")
        k, v = k.strip(), v.strip()
        if k == "id":
            cur = {"id": v, "alt": {}}
            blocks.append(cur)
        elif k == "alt":
            w, _, others = v.partition("=")
            cur["alt"][w.strip().lower()] = [o.strip() for o in others.split(",") if o.strip()]
        else:
            cur[k] = v
    return blocks


def split_first_sentence(text):
    m = re.search(r"[.!?](\s+)", text)
    if not m:
        sys.exit("A text needs at least two sentences.")
    return text[: m.end()], text[m.end():]


def gap_text(t):
    first, rest = split_first_sentence(t["text"])
    parts = [{"t": first}]
    count, n, pos, used = 0, 0, 0, set()
    for m in WORD.finditer(rest):
        w = m.group(0)
        if count >= GAPS:
            break
        if len(w) < 2 or "-" in w or "’" in w or "'" in w:
            continue  # skipped and not counted
        n += 1
        if n % 2:
            continue
        keep = len(w) // 2
        parts.append({"t": rest[pos: m.start()]})  # the stem is shown by the gap itself
        alts = t["alt"].get(w.lower(), [])
        parts.append({"gap": count + 1, "stem": w[:keep], "a": [w] + alts})
        used.add(w.lower())
        pos = m.end()
        count += 1
    parts.append({"t": rest[pos:]})
    if count < GAPS:
        sys.exit(f"{t['id']}: only {count} gaps, needs {GAPS}. Make the text longer.")
    unused = set(t["alt"]) - used
    if unused:
        sys.exit(f"{t['id']}: alt words that are not gaps: {sorted(unused)}")
    # merge text runs
    out = []
    for p in parts:
        if "t" in p and out and "t" in out[-1]:
            out[-1]["t"] += p["t"]
        elif "t" in p and not p["t"]:
            continue
        else:
            out.append(p)
    return out


def main():
    texts = parse(SRC)
    main_items = {it["id"]: it for it in json.loads(MAIN.read_text(encoding="utf-8"))["items"]}
    diag = []
    for i in DIAG:
        it = dict(main_items[i])
        diag.append({k: it[k] for k in ("id", "level", "q", "o", "a", "unit") if k in it})
    data = {
        "_help": "Built by _tools/level-check-pilot/build.py from texts.txt. Do not edit by hand. verified=false until Dave has checked the texts and the pilot has set the cut-offs.",
        "version": VERSION,
        "verified": False,
        "gapsPerText": GAPS,
        "cuts": CUTS,
        "cutsProvisional": True,
        "texts": [{"id": t["id"], "title": t["title"], "aim": t["aim"], "parts": gap_text(t)} for t in texts],
        "diag": diag,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for t in data["texts"]:
        print(f"\n{t['id']} ({t['aim']}): {t['title']}")
        print("".join(p["t"] if "t" in p else "[" + p["stem"] + "_" * (len(p["a"][0]) - len(p["stem"])) + "]" for p in t["parts"]))
        print("  " + "  ".join(f"{p['gap']}:{'/'.join(p['a'])}" for p in t["parts"] if "gap" in p))
    print(f"\nWrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
