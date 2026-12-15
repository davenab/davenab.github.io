# Level Check (C-test version, live 15 Dec 2026)

The Level Check at `/level-check/` (about 18 minutes). The earlier 51-question test is kept at `/level-check/v1/` (noindex), and `/level-check/pilot/` redirects to `/level-check/`.

## Design
- **Part 1, the level (about 12 min):** three short academic C-texts (`texts.txt`), pitched roughly at B1, B2 and C1, with 20 gaps each. Rule of two: the first sentence is whole; after that, every second word loses its second half (the larger half when the length is odd; one-letter words are skipped). Students type the missing letters. 1 point per correct word (spelling counts; extra correct words on `alt:` lines are accepted). Score out of 60.
- **Part 2, the study list (about 6 min):** 12 multiple-choice questions copied from the main test (`DIAG` in `build.py`), 4 per level, each linked to a Grammar Hub or Vocabulary Hub unit. They do not count towards the level.
- **Level:** `CUTS` in `build.py` (B1 21, B2 33, C1 45 out of 60). These are **placeholders**: the pilot replaces them.

Why C-texts: research reports very high reliability (person separation .94 to .98 for a calibrated C-test bank, Eckes 2011) and strong links with reading and listening (r about .73 and .76, Harsch and Hartig 2016). They are hard to guess, unlike four-option questions.

## Pilot plan
1. Dave checks the texts and accepted answers at `/level-check/#/check` (not linked from student pages).
2. Students whose level is already known take the test (aim for about 30 per level) and send their result codes.
3. Paste `name, known level, code` lines into `/level-check/#/pilot`. It shows agreement with the known levels, suggests cut-offs (contrasting groups, as in the Council of Europe's 2009 manual on relating exams to the CEFR) and flags gaps that almost everyone or no one gets right, or that don't separate stronger and weaker students. Download the CSV for a fuller analysis (for example Rasch).
4. Rewrite flagged gaps, set `CUTS` to the pilot's cut-offs, bump `VERSION`, rebuild, and set `verified` to true.

## Build
`python3 _tools/level-check-pilot/build.py` writes `level-check/data/ctest.json` and prints every gap. Never edit `ctest.json` by hand. If you change a text or a gap, bump `VERSION` (old in-progress tests restart, and old result codes no longer match the gaps).

Result code: `LP2.<level>.<text1>-<text2>-<text3>.D<12 study-list answers as hex>.G<60 gaps as hex>.<minutes>` (A2 = below B1). Scores only, no name.
