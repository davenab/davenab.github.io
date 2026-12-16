# Register Swapper (hidden test copy, Dec 2026)

Make everyday English sound academic. A short lesson card for each swap, then quick practice, two sentence rewrites and one paragraph in each 12-item session (about 7 minutes). For B1–C1 EAP and IELTS students.

**Status:** hidden test copy, built on Dave's "Build test copy" (17 Dec 2026). `noindex`, not linked from the site, not in the sitemap or the appbar's app list, no analytics (`DN_NO_BEACON`). All content is `"verified": false` and shows a Draft label until Dave checks it.

Address: https://davenab.com/register-swapper/ · teacher check page: `#/check`

## The swaps (codes)
CT contractions · AM vague amounts · PV phrasal verbs · VN vague nouns · WV weak verbs · VR very/really/fillers · YM you and me · QX questions and ! · SO And/But/So at the start · NE negatives and etc. · TM too much (over-formal English)

## Files
| File | What it is |
|---|---|
| `index.html` | Page shell. |
| `style.css` | All styling (based on the Nominalisation and Hedging Trainer). |
| `app.js` | How the app works. Settings at the top (session plan, review boxes, AI checks per hour). |
| `data/lessons.json` | The 11 lesson cards: why, how, 3 examples, watch out. |
| `data/items.json` | 110 items: `spot`, `choose`, `gap`, `rewrite` (10 per swap). |
| `data/paragraphs.json` | 10 spoken paragraphs for the paragraph step, with models and ideas to keep. |
| `data/scan.json` | The word scan: patterns, codes, the question shown, and `definite` or `check` (shown as "maybe"). |

## Item fields
- All: `id`, `type`, `swap`, `level` (B1/B2/C1), `topic` (a Vocabulary Hub topic), `hint` (rule, example), `verified`.
- `spot`: `prompt` with the tappable chunks in [square brackets] (targets and a few distractors), `targets` (`t` exactly as in a chunk, `code`, `fix`), `model`.
- `choose`: `prompt` (the highlighted part in [[double brackets]]), optional `question`, `options` (`t`, `ok: true` on exactly one, `why` on every option).
- `gap`: `prompt`, `original`, `frame` with `___`, `accepted`, `near` (answer → [status, reason]; status `ok_rare` counts as right; `informal`, `too_formal`, `wrong_meaning`, `grammar` ask for another try), `why`.
- `rewrite`: `prompt`, `models` (2), `points` (ideas the rewrite must keep; the AI checks meaning against these), `why`.

About → Content check lists any item that could not load and why.

## How answers are checked
1. Fixed answers for spot, choose and gap (with near-miss reasons).
2. A gap answer the data does not know goes to the AI (`/register`, mode `word`), or to a self-check if AI is off.
3. Rewrites and the paragraph: the word scan in the browser, then up to 3 checks with AI (`/register`, mode `rewrite`): check 1 underlines with codes, check 2 adds question hints, the meaning and one grammar point, check 3 shows good answers and the self-check. "Show me good answers" works at any time.
4. Check my own writing (`#/xray`): the scan, then "Deeper check with AI" (mode `xray`) with a meter for each sentence.

The Worker never returns a rewritten sentence: hints that copy a model answer, or quote a word only the models use, are replaced by a general question for that code. Daily cap `CAP_REGISTER` (120), 20 AI checks per hour per device.

## Data kept
localStorage key `rs-v1`: level, review boxes, results by swap, My swaps list, session history. "Clear my data" on My progress. Text is never stored; it goes to the AI only when the student presses a check button.

## Before it goes live
Dave checks the items (`#/check`), then: add it to `LIVE`/`LAUNCHED` in `_tools/build.py`, `APPS` in `assets/appbar.js`, the sitemap, remove `noindex` and `DN_NO_BEACON`, and update the planned Apps card text.
