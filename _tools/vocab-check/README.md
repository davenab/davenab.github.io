# Vocabulary Level Check (live since 16 Dec 2026)

A quick (about 5 minutes) vocabulary level estimate at `/level-check/vocabulary/`. Built as a hidden draft on 16 Dec 2026 and made public the same day (Dave: "go public"): Apps menu, /apps/, student and teacher resources, sitemap, appbar. The words are still `verified: no` until Dave checks them at `#/check`; no "Draft" label is shown. Dave asked for a short test (5-7 minutes, "an estimate only"); the research and design are in the Claude Doc "Vocabulary Level Check: research and proposal".

## Design
- **Part 1, Word or not? (60 items):** 40 real words (8 from each group: 2k = ranks 1,001-2,000, 3k, 4k, 5k, and 8 academic words) and 20 made-up words, one at a time. The student taps Yes (I know this word) or No. Score 0-100 = the average of % real words marked Yes and % made-up words marked No (LexTALE's main score; saying Yes to everything gives 50).
- **Part 2, Meaning check (up to 10 items):** four-option meaning questions on real words the student marked Yes (2 per group where possible). Wrong options are meanings of other words with the same part of speech. It flags possible guessing and adds missed words to the study list. It does **not** change the score yet: the pilot decides.
- **Level:** `CUTS` in `build.py` (B2 from 60, C1 from 80; below 60 = "B1 or below"). Placeholders taken from LexTALE's rough bands (Lemhofer and Broersma 2012), which used other words: the pilot replaces them.
- **Guessing flag:** 5+ of the 20 made-up words marked Yes, or 4+ meanings wrong (`FLAG_PSEUDO_YES`, `FLAG_MC_WRONG`). Also placeholders.
- **Pilot version** (`#/pilot-form`): all 70 real words and 30 made-up words (100 items) + 10 meaning questions, so the pilot can keep the best 40 + 20.

## Word sources (all CC BY-SA 4.0, so `vq.json` is shared under CC BY-SA 4.0; credited on the About page and in LICENSE.md)
- Ranks 1-2,809: New General Service List 1.2 (Browne, Culligan and Phillips).
- Ranks after 2,809: approximate, from wordfreq 3.1.1 (Speer), counting only base forms that are in a British English word list and not in the NGSL or NAWL. Names and inflected forms were removed, but the counts are rough, so 4k and 5k bands are approximate.
- Academic words: New Academic Word List 1.2 (Browne, Culligan and Phillips). Its US spellings (e.g. behavioral, fiber) were avoided.
- Meanings and made-up words were written for this test and are `verified: no` until Dave checks them at `#/check` (not linked).

## Pilot plan
1. Dave checks the words, meanings and made-up words at `#/check`.
2. A dry run with a few students: time it (target 5-7 minutes for the 60-item test).
3. Students whose level is known take the pilot version (aim for about 30 per level, B1/B2/C1) and send their codes.
4. Paste `name, known level, code` lines into `#/pilot`: agreement with known levels, suggested cut-offs (contrasting groups; A1-B1 grouped as "B1 or below"), KR-20 reliability and flagged words (made-up words that 20%+ accept; real words that almost everyone or no one knows, or that C1 students know less often than B1 students). Download the CSV for a fuller analysis.
5. Keep the best 40 real and 20 made-up words (`live` column), set `CUTS`, decide whether Part 2 counts, bump `VERSION`, rebuild, and set `verified` to true (in `build.py`) once Dave has checked the words.

## Build
`python3 _tools/vocab-check/build.py` writes `level-check/vocabulary/data/vq.json` and prints every word. It fails on a wrong group mix (each group needs 8 live words: 4 nouns, 2 verbs, 2 adjectives), a duplicate, or US spelling in a meaning. If a system word list is installed (`/usr/share/dict/british-english`), it also refuses a made-up word that is a real word or one letter away from one. Never edit `vq.json` by hand. Bump `VERSION` when an item changes.

Result code: `VQ1.<level B1|B2|C1>.<score>.<form L|P>.W<real words marked Yes, hex, word-list order>.N<made-up words marked Yes, hex>.M<meanings right>-<asked>.<minutes>`. Answers only, no name. B1 means "B1 or below".
