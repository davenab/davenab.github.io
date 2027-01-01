#!/usr/bin/env python3
"""Turn the approved content package into one JSON file for the mail engine.

  python3 -I import_content.py <unzipped package folder> out.json

Upload: choose the file under "Import the emails" on https://news.davenab.com/admin.
The postal address is typed on that page and filled in when each email is sent.
Only reads the package; runs none of its code. Standard library only.
"""
import argparse, json, pathlib, re, sys

PREF = "https://news.davenab.com/preferences?t={{ contact.DN_TOKEN }}"


# Academic Writing Task 1 opened after the package was written (Academy catalogue, 2 Jan 2027).
COURSE = "https://learn.davenab.com/"


def current(text, intro=True):
    """Bring the package's course statements up to date. The introduction must match exactly."""
    # Owner: no "why you are receiving this" line in any email.
    text = re.sub(r"You(?:'|\u2019|&#39;|&#x27;|&rsquo;)re receiving this because [^<\n]*?davenab\.com\.[ \t]*", "", text)
    text = text.replace("Grammar for IELTS and Vocabulary for IELTS are open now",
                        "Grammar for IELTS, Vocabulary for IELTS and Academic Writing Task 1 are open now")
    text = text.replace("Listening, Writing and Speaking courses are in develop",
                        "Listening, Speaking and further Writing courses are in develop")
    if not intro:
        return text
    text, n = re.subn(r"Writing Task 1 \(Academic\), ", "", text)
    assert n == 1, "upcoming list not found in the introduction email"
    # Copy the bundle entry's two paragraphs for the new course.
    m = re.search(r'(<p class="t"[^>]*>)(<a href="https://davenab\.com/academy/bundle/"[^>]*>)Grammar and Vocabulary Bundle</a></p>(<p class="m"[^>]*>).*?</p>', text)
    assert m, "bundle entry not found in the introduction email"
    link = m[2].replace("https://davenab.com/academy/bundle/", COURSE)
    entry = (m[1] + link + "Academic Writing Task 1</a></p>" + m[3]
             + "48 lessons and Writing Studio \u00b7 A$49, one payment, lifetime access \u00b7 Personal Writing Correction sold separately</p>")
    return text[:m.start()] + entry + text[m.start():]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("package")
    ap.add_argument("out")
    a = ap.parse_args(argv)
    root = pathlib.Path(a.package)
    cfg = json.loads((root / "10-Technical-Handover/config.json").read_text())

    def read(rel, prefs=PREF):
        p = root / rel
        if not p.exists():
            sys.exit(f"missing file: {rel}")
        s = p.read_text()
        return s.replace("{{ update_profile }}", prefs) if prefs else s

    meta = lambda rel: json.loads((root / rel).read_text())
    m = meta("02-Introductory-Campaign/intro-campaign-metadata.json")
    # Owner, 2 Jan 2027: no "why you are receiving this" line in the emails.
    intro, n = re.subn(r"<p [^>]*>You're receiving this one-off email because .*?</p>\s*", "", read("02-Introductory-Campaign/brevo/intro-campaign.brevo.html"))
    assert n == 1, "consent line not found in the introduction email"
    intro = current(intro)
    campaigns = [{"id": "intro-2027", "kind": "intro", "subject": m["subject_primary"], "preview": m["preview_text"],
                  "html": intro}]
    editions = meta("10-Technical-Handover/newsletter-manifest.json")
    for e in editions:
        campaigns.append({"id": e["edition_id"].lower(), "kind": "news", "week": e["week_number"], "send_date": e["suggested_send_date"],
                          "subject": e["subject_line"], "preview": e["preview_text"], "topic": e["topic"],
                          "interests": e["interest_categories"], "block": e["course_recommendation_block"] or "none",
                          "html": current(read(e["brevo_html_filename"]), False)})
    templates = {}
    for key, name in (("confirm", "double-opt-in-confirmation"), ("welcome", "welcome-email")):
        d = "05-Welcome-and-Confirmation/"
        templates[key] = {"subject": meta(f"{d}{name}-metadata.json")["subject"],
                          "html": current(read(f"{d}brevo/{name}.brevo.html", None), False), "text": current(read(f"{d}brevo/{name}.brevo.txt", None), False)}

    ids = [c["id"] for c in campaigns]
    dates = [c["send_date"] for c in campaigns if c["kind"] == "news"]
    assert len(editions) == 52, f"expected 52 editions, found {len(editions)}"
    assert len(set(ids)) == len(ids) and len(set(dates)) == 52, "duplicate edition id or date"
    pathlib.Path(a.out).write_text(json.dumps({"campaigns": campaigns, "templates": templates}, ensure_ascii=False))
    print(f"{len(campaigns) - 1} editions ({dates[0]} to {dates[-1]}), 1 introduction, {len(templates)} system emails")


if __name__ == "__main__":
    main()
