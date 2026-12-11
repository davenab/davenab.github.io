#!/usr/bin/env python3
"""Build vocabulary-hub/data/topics.json from the topic sources in _tools/vocab-topics/*.txt.

Run from the repository root:  python3 _tools/vocab_topics.py
It checks every topic (see check() below) and stops with a list of problems instead of writing a
broken file. The Vocabulary Hub page (vocabulary-hub/app.js) builds the exercises from this data.

Source format (one file per topic, numbered so the files sort in topic order):

  id: education                      short id, used in the address (#/t/education)
  title: Education: schools and teaching
  short: Education                   short name for cards and the word bank filter
  sub: Curriculum, exams, ...        one line under the title
  star: yes                          one of the most common topics (shown first)
  unit: problems-solutions           optional: a related Essay language unit

  Q agree: ...  Q discuss: ...  Q problem: ...   three Task 2 questions (one of each type)

  # Group name                       four groups of about 6 items, one item per line:
  word partner | pattern | meaning | example | level | watch out (optional)
      The example marks the word partner with [[ ]] and, inside it, the word the student types
      in the gap exercise with { }. Alternatives go in the braces with /: {place/put}.

  UP: band 6 sentence => band 7 sentence          three upgrades
  MQ: model paragraph question
  MODEL: paragraph with [[word partners]] marked  ([[text=word partner]] when the words differ)
  IDEA+: / IDEA-:                                  ideas bank, for and against
  X: sentence with one {wrong} word => right | why  common mistakes (also used in Exercise 3)
  EDIT: paragraph with {weak words|topic language}  Exercise 3 paragraph
  verified: no                       optional header: shows "Draft content" until Dave checks it

A word partner is always two words or more (a collocation, not a single word), so the gap hint
never gives the answer away and the Collocations section can sort it.

types.tsv gives every word partner its collocation type (topic id | word partner | type):
  V verb + noun, A adjective + noun, N noun + noun or noun + of, D adverb + adjective or verb,
  P with a preposition or particle, F fixed phrase or sentence starter.
When you add or rename a word partner, add or change its line there too.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "_tools", "vocab-topics")
OUT = os.path.join(ROOT, "vocabulary-hub", "data", "topics.json")
QTYPES = {"agree": "Agree or disagree", "discuss": "Discuss both views", "problem": "Problem and solution"}
US = r"\b(color|colors|favor|favorite|honor|labor|behavior|neighbor|center|centered|theater|meter|organize[sd]?|organizing|organization|realize[sd]?|recognize[sd]?|analyze[sd]?|criticize[sd]?|prioritize[sd]?|emphasize[sd]?|minimize[sd]?|maximize[sd]?|utilize[sd]?|apologize|summarize|specialize[sd]?|urbanization|globalization|modernization|license|defense|offense|traveling|traveled|enrollment|fulfill|judgment|aging|tire|mold|gray)\b"

def words(s):
    return re.findall(r"[a-z]+", s.lower())

def stem(w):
    for suf in ("ing", "ies", "ed", "es", "s"):
        if len(w) > len(suf) + 2 and w.endswith(suf):
            return w[: -len(suf)]
    return w

def match_item(chunk, items):
    """Find the item a [[chunk]] in the model paragraph belongs to."""
    if "=" in chunk:
        text, head = chunk.split("=", 1)
        for n, it in enumerate(items):
            if it["w"].lower() == head.strip().lower():
                return text, n
        return text, None
    cw = set(stem(w) for w in words(chunk))
    best = None
    for n, it in enumerate(items):
        key = [stem(w) for w in words(it["w"]) if len(w) > 3]
        if key and all(k in cw for k in key):
            if best is None or len(key) > best[1]:
                best = (n, len(key))
    return chunk, (best[0] if best else None)

def parse(path):
    t = {"questions": [], "groups": [], "upgrades": [], "ideas": {"for": [], "against": []}, "mistakes": [], "file": os.path.basename(path)}
    group = None
    for raw in open(path, encoding="utf-8"):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("# "):
            group = {"name": line[2:].strip(), "items": []}
            t["groups"].append(group)
            continue
        m = re.match(r"^(id|title|short|sub|star|unit|next):\s*(.*)$", line)
        if m:
            t[m.group(1)] = m.group(2).strip()
            continue
        m = re.match(r"^Q (agree|discuss|problem):\s*(.+)$", line)
        if m:
            t["questions"].append({"type": m.group(1), "label": QTYPES[m.group(1)], "q": m.group(2)})
            continue
        if line.startswith("UP:"):
            a, _, b = line[3:].partition("=>")
            t["upgrades"].append({"b6": a.strip(), "b7": b.strip()})
            continue
        if line.startswith("MQ:"):
            t["mq"] = line[3:].strip(); continue
        if line.startswith("MODEL:"):
            t["model_raw"] = line[6:].strip(); continue
        if line.startswith("IDEA+:"):
            t["ideas"]["for"].append(line[6:].strip()); continue
        if line.startswith("IDEA-:"):
            t["ideas"]["against"].append(line[6:].strip()); continue
        if line.startswith("X:"):
            a, _, b = line[2:].partition("=>")
            right, _, why = b.partition("|")
            t["mistakes"].append({"s": a.strip(), "c": right.strip(), "why": why.strip()})
            continue
        if line.startswith("EDIT:"):
            t["edit"] = line[5:].strip(); continue
        if group is not None and line.count("|") >= 4:
            p = [x.strip() for x in line.split("|")]
            while len(p) < 6:
                p.append("")
            group["items"].append({"w": p[0], "p": p[1], "m": p[2], "ex": p[3], "lvl": p[4], "watch": p[5]})
            continue
        raise SystemExit("%s: can't read this line:\n  %s" % (path, line))
    return t

def check(t, problems):
    name = t.get("file")
    def bad(msg):
        problems.append("%s: %s" % (name, msg))
    for k in ("id", "title", "short", "sub", "mq", "model_raw", "edit"):
        if not t.get(k):
            bad("missing " + k)
    if sorted(q["type"] for q in t["questions"]) != ["agree", "discuss", "problem"]:
        bad("needs one question of each type (agree, discuss, problem)")
    if len(t["groups"]) != 4:
        bad("needs 4 groups, has %d" % len(t["groups"]))
    items = [it for g in t["groups"] for it in g["items"]]
    if not 22 <= len(items) <= 26:
        bad("needs about 24 word partners, has %d" % len(items))
    seen = set()
    for g in t["groups"]:
        if len(g["items"]) < 5:
            bad("group '%s' has only %d items" % (g["name"], len(g["items"])))
        for it in g["items"]:
            w = it["w"]
            if w.lower() in seen:
                bad("word partner listed twice: " + w)
            seen.add(w.lower())
            if len(re.findall(r"[A-Za-z'-]+", w)) < 2:
                bad("%s: a word partner needs two words or more (write the collocation, e.g. 'rapid urbanisation')" % w)
            if it["lvl"] not in ("B1", "B2", "C1"):
                bad("%s: level must be B1, B2 or C1" % w)
            if not it["m"] or not it["p"]:
                bad("%s: needs a pattern and a meaning" % w)
            ch = re.findall(r"\[\[(.+?)\]\]", it["ex"])
            if len(ch) != 1:
                bad("%s: example needs exactly one [[word partner]]" % w)
                continue
            gaps = re.findall(r"\{(.+?)\}", ch[0])
            if len(gaps) != 1 or it["ex"].count("{") != 1:
                bad("%s: the [[word partner]] needs exactly one {gap word}" % w)
            elif not any(re.search(r"\b%s\b" % re.escape(a), w, re.I) for a in gaps[0].split("/")) and \
                    not any(x[:4].lower() == gaps[0].split("/")[0][:4].lower() for x in w.split()):
                bad("%s: the gap word {%s} isn't in the headword, so the hint would give it away" % (w, gaps[0]))
            if not it["ex"].rstrip().endswith((".", "?", "!")):
                bad("%s: example should end with a full stop" % w)
    if len(t["upgrades"]) != 3:
        bad("needs 3 upgrades (UP:), has %d" % len(t["upgrades"]))
    chunks = re.findall(r"\[\[(.+?)\]\]", t.get("model_raw", ""))
    if len(chunks) < 4:
        bad("model paragraph needs at least 4 [[word partners]]")
    for c in chunks:
        _, n = match_item(c, items)
        if n is None:
            bad("model chunk doesn't match a word partner: [[%s]] (write [[text=word partner]])" % c)
    if len(t["ideas"]["for"]) < 2 or len(t["ideas"]["against"]) < 2:
        bad("ideas bank needs at least 2 ideas on each side")
    if not 3 <= len(t["mistakes"]) <= 5:
        bad("needs 3 to 5 common mistakes (X:)")
    for x in t["mistakes"]:
        toks = [w for w in x["s"].split() if "{" in w]
        if len(toks) != 1 or not x["c"] or not x["why"]:
            bad("mistake needs one {wrong} word, the right form and a reason: " + x["s"])
    swaps = re.findall(r"\{([^}|]+)\|([^}]+)\}", t.get("edit", ""))
    if len(swaps) < 4:
        bad("edit paragraph needs at least 4 {weak|strong} swaps")
    t2 = dict(t, mistakes=[dict(x, s=re.sub(r"\{[^}]+\}", "", x["s"])) for x in t["mistakes"]])  # a wrong word on purpose is fine
    text = re.sub(r"\bnot \w+", "", json.dumps(t2, ensure_ascii=False))  # "centred, not centered" is fine
    for m in re.finditer(US, text, flags=re.I):
        bad("US spelling? '%s' (use Australian English)" % m.group(0))

CTYPES = {"V": "verb-noun", "A": "adj-noun", "N": "noun-noun", "D": "adverb", "P": "prep", "F": "phrase"}

def load_types():
    out = {}
    path = os.path.join(SRC, "types.tsv")
    if not os.path.exists(path):
        return out
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = [x.strip() for x in line.split("|")]
        if len(parts) == 3:
            out[(parts[0], parts[1].lower())] = parts[2]
    return out

def build(t):
    items = [it for g in t["groups"] for it in g["items"]]
    model = t["model_raw"]
    def rep(m):
        text, n = match_item(m.group(1), items)
        return "[[%s|%d]]" % (text, n)
    model = re.sub(r"\[\[(.+?)\]\]", rep, model)
    out = {
        "id": t["id"], "title": t["title"], "short": t["short"], "sub": t["sub"],
        "star": t.get("star", "").lower() in ("yes", "y", "1", "true"),
        "level": "B2", "range": "B2–C1", "minutes": 25,
        "verified": t.get("verified", "yes").lower() not in ("no", "n", "0", "false"),
        "questions": t["questions"],
        "groups": [{"name": g["name"], "items": g["items"]} for g in t["groups"]],
        "upgrades": t["upgrades"],
        "model": {"q": t["mq"], "text": model},
        "ideas": t["ideas"], "mistakes": t["mistakes"], "edit": t["edit"],
    }
    if t.get("unit"):
        out["unit"] = t["unit"]
    return out

def main():
    files = sorted(glob.glob(os.path.join(SRC, "*.txt")))
    problems, topics, ids = [], [], set()
    for f in files:
        t = parse(f)
        check(t, problems)
        if t.get("id") in ids:
            problems.append("%s: id used twice: %s" % (t["file"], t.get("id")))
        ids.add(t.get("id"))
        topics.append(t)
    types = load_types()
    for t in topics:
        for g in t["groups"]:
            for it in g["items"]:
                k = types.get((t.get("id"), it["w"].lower()))
                if k not in CTYPES:
                    problems.append("%s: %s: no collocation type in types.tsv (V, A, N, D, P or F)" % (t["file"], it["w"]))
                else:
                    it["c"] = CTYPES[k]
    units = json.load(open(os.path.join(ROOT, "vocabulary-hub", "data", "units.json"), encoding="utf-8"))
    unit_ids = {u["id"] for u in units["units"]}
    for t in topics:
        if t.get("unit") and t["unit"] not in unit_ids:
            problems.append("%s: unknown unit %s" % (t["file"], t["unit"]))
        if t.get("id") in unit_ids:
            problems.append("%s: topic id clashes with a unit id" % t["file"])
    if problems:
        print("Not written. Fix these first:\n- " + "\n- ".join(problems))
        sys.exit(1)
    data = {"topics": [build(t) for t in topics]}
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    n = sum(len(g["items"]) for t in data["topics"] for g in t["groups"])
    print("Wrote %s: %d topics, %d word partners." % (os.path.relpath(OUT, ROOT), len(data["topics"]), n))

if __name__ == "__main__":
    main()
