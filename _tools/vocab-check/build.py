#!/usr/bin/env python3
"""Build the Vocabulary Level Check data file (draft, Dec 2026).

Reads words.txt (real words with meanings) and pseudo.txt (made-up words) from this folder and
writes level-check/vocabulary/data/vq.json. Standard library only. Never edit vq.json by hand.

  python3 _tools/vocab-check/build.py

If you change, add or remove a word, bump VERSION (old result codes no longer match the items).
"""
import json, os, random, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "level-check", "vocabulary", "data", "vq.json")

VERSION = "VQ1"
EXAMPLE_PSEUDO = "glemmet"  # made-up word used in the instructions (not tested)
EXAMPLE_REAL = "garden"  # real word used in the instructions (not tested)
# Provisional cut-offs on the 0-100 score (average of % real words marked Yes and % made-up words marked No).
# Taken from LexTALE's rough bands (Lemhofer and Broersma 2012: B2 60-80, C1-C2 80-100) until the pilot sets them.
CUTS = {"B2": 60, "C1": 80}
# A result is flagged as possible guessing when this many live made-up words are marked Yes,
# or this many of the meaning questions are wrong. Provisional: the pilot should check them.
FLAG_PSEUDO_YES = 5
FLAG_MC_WRONG = 4
GROUPS = [
    ("2k", "Common words (1,001-2,000)"),
    ("3k", "Common words (2,001-3,000)"),
    ("4k", "Less common words (3,001-4,000)"),
    ("5k", "Less common words (4,001-5,000)"),
    ("aw", "Academic words"),
]
# Meanings that are too close to be used as wrong options for each other.
TOO_CLOSE = [{"guilty", "ashamed"}, {"annoy", "frustrate"}, {"steal", "borrow"}, {"warn", "notify"},
             {"convey", "disclose"}, {"verify", "check"}, {"empty", "hollow"}, {"journey", "flee"},
             {"likelihood", "plausible"}]
US_SPELLING = re.compile(r"\b(color|favor|honor|labor|center|theater|organize|realize|analyze|program|behavior|neighbor)\b", re.I)


def fail(msg):
    sys.exit("BUILD FAILED: " + msg)


def read_lines(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return [l.rstrip("\n") for l in f if l.strip() and not l.lstrip().startswith("#")]


def main():
    groups = [g for g, _ in GROUPS]
    words = []
    for line in read_lines("words.txt"):
        p = [x.strip() for x in line.split("|")]
        if len(p) != 6:
            fail("words.txt needs 6 fields: " + line)
        g, w, pos, rank, live, m = p
        if g not in groups: fail("unknown group in: " + line)
        if pos not in ("n", "v", "adj"): fail("part of speech must be n, v or adj: " + line)
        if live not in ("yes", "no"): fail("live must be yes or no: " + line)
        if US_SPELLING.search(m): fail("US spelling in meaning: " + line)
        words.append({"w": w, "g": g, "pos": pos, "rank": int(rank), "live": live == "yes", "m": m})
    seen = set()
    for x in words:
        if x["w"] in seen: fail("word twice: " + x["w"])
        seen.add(x["w"])
    for g in groups:
        gw = [x for x in words if x["g"] == g]
        live = [x for x in gw if x["live"]]
        if len(live) != 8: fail("group %s needs 8 live words, has %d" % (g, len(live)))
        mix = {pos: len([x for x in live if x["pos"] == pos]) for pos in ("n", "v", "adj")}
        if mix != {"n": 4, "v": 2, "adj": 2}: fail("group %s live mix should be 4 n, 2 v, 2 adj: %s" % (g, mix))
    pseudo = []
    for line in read_lines("pseudo.txt"):
        p = [x.strip() for x in line.split("|")]
        if len(p) != 2 or p[1] not in ("yes", "no"): fail("pseudo.txt line: " + line)
        if p[0] in seen: fail("made-up word is also a real word: " + p[0])
        seen.add(p[0])
        pseudo.append({"w": p[0], "live": p[1] == "yes"})
    if len([x for x in pseudo if x["live"]]) != 20: fail("need 20 live made-up words")
    check_pseudo([x["w"] for x in pseudo] + [EXAMPLE_PSEUDO])

    # Wrong options for the meaning check: meanings of other words with the same part of speech.
    for x in words:
        rnd = random.Random("d:" + x["w"])
        pool = [y for y in words if y["pos"] == x["pos"] and y["w"] != x["w"] and {x["w"], y["w"]} not in TOO_CLOSE]
        x["d"] = [y["m"] for y in rnd.sample(pool, 3)]

    # Fixed item order (everyone sees the same order): shuffled, never more than 3 made-up words in a row.
    def order(live_only):
        items = ["w%d" % i for i, x in enumerate(words) if x["live"] or not live_only] + \
                ["p%d" % i for i, x in enumerate(pseudo) if x["live"] or not live_only]
        rnd = random.Random(VERSION + ("L" if live_only else "P"))
        while True:
            rnd.shuffle(items)
            run, ok = 0, True
            for it in items:
                run = run + 1 if it[0] == "p" else 0
                if run > 3: ok = False; break
            if ok and items[0][0] == "w": return items

    data = {
        "_help": "Built by _tools/vocab-check/build.py from words.txt and pseudo.txt. Do not edit by hand. "
                 "verified=false until Dave has checked the words and the pilot has set the cut-offs. "
                 "Word data is shared under CC BY-SA 4.0 (it is built from the NGSL, NAWL and wordfreq lists).",
        "version": VERSION, "verified": False, "example": {"real": EXAMPLE_REAL, "pseudo": EXAMPLE_PSEUDO}, "cuts": CUTS, "cutsProvisional": True,
        "flags": {"pseudoYes": FLAG_PSEUDO_YES, "mcWrong": FLAG_MC_WRONG},
        "groups": [{"id": g, "label": l} for g, l in GROUPS],
        "words": words, "pseudo": pseudo,
        "order": {"L": order(True), "P": order(False)},
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print("Wrote %s: %d real words (%d live), %d made-up words (%d live)." % (
        os.path.relpath(OUT, ROOT), len(words), len([x for x in words if x["live"]]),
        len(pseudo), len([x for x in pseudo if x["live"]])))
    for x in words:
        print("  %-3s %-11s %-3s %5s %-4s %s" % (x["g"], x["w"], x["pos"], x["rank"] or "-", "live" if x["live"] else "", x["m"]))


def check_pseudo(ws):
    """If a system word list is installed, make sure no made-up word is a real word or one letter away from one."""
    path = next((p for p in ("/usr/share/dict/british-english", "/usr/share/dict/words") if os.path.exists(p)), None)
    if not path:
        print("(No word list installed: made-up words not checked against a dictionary.)")
        return
    with open(path, encoding="utf-8", errors="ignore") as f:
        dic = set(l.strip().lower() for l in f)
    letters = "abcdefghijklmnopqrstuvwxyz"
    for w in ws:
        if w in dic: fail("made-up word is in the dictionary: " + w)
        near = set()
        for i in range(len(w) + 1):
            for c in letters:
                near.add(w[:i] + c + w[i:])
                if i < len(w): near.add(w[:i] + c + w[i + 1:])
            if i < len(w): near.add(w[:i] + w[i + 1:])
        hit = sorted((near - {w}) & dic)
        hit = [h for h in hit if len(h) >= 4]
        if hit: fail("made-up word %s is one letter from a real word: %s" % (w, ", ".join(hit[:5])))
    print("Made-up words checked against " + path + ".")


if __name__ == "__main__":
    main()
