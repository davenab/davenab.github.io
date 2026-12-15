# Grammar Self-Correction Trainer

A practice app for EAP students at about CEFR B2. The app shows where an error is and what type it is (with a correction code). The student does the fixing. Hints step up only when the student asks for one.

Live address (after the pull request is merged): https://davenab.com/grammar-self-correction/

Plain HTML, CSS and JavaScript. No framework, no build step, no server, no sign-in, no tracking. Progress is kept only in the student's browser (localStorage). The app still works if the browser blocks storage; progress just isn't saved.

## Files

| File | What it is | Edit it? |
|---|---|---|
| `index.html` | The page | Rarely |
| `style.css` | All styling. Colours and fonts are tokens at the top (`:root`) | Yes, to restyle |
| `app.js` | How the app works | Only if you are changing behaviour |
| `config.js` | Settings, including the Mode 2 on/off switch | Yes |
| `ai.js` | Mode 2 connector (`requestFeedback`) and the preview's sample data | When you connect an AI service |
| `data/codes.json` | The correction codes: name, meaning, examples, rule | Yes |
| `data/links.json` | Study links for each code | Yes |
| `texts/index.json` | The list of practice text files | Yes, when you add a text |
| `texts/p01.json` … `p22.json` | One practice paragraph per file (p01–p18 B2, p19–p22 C1) | Yes |
| `data/warmup.json` | Sentences for the two-minute warm-up (one error each) | Yes |
| `vendor/jspdf.umd.min.js` | jsPDF 4.2.1 (MIT licence, see `vendor/jspdf-LICENSE.txt`), used only to make the teacher pack PDF on the device | No |

Pages inside the app: start page `#/`, practice `#/setup`, two-minute warm-up `#/warmup`, profile `#/profile`, code key `#/codes`, about `#/about`.

## Features

- **Focused practice (Dec 2026):** each text has only about one error of each type, so choosing one or two codes no longer picks a text. It builds a set of 8 sentences (`SET_SIZE`, `buildSet()` in app.js): sentences cut from the practice texts that contain that code (other errors in those sentences are shown corrected; level-matched texts first), then warm-up sentences, then other levels. Two codes take turns. All three help levels work on the set; it shows one sentence per line. Mixed practice still uses a whole paragraph.
- **Practice session (Dec 2026):** no "I have read it" step; the student goes straight to the errors (Guide me) or the hunt. Each marked error shows its code from the start, as on a teacher's script. Hints: 1 the rule, 2 an example, 3 the answer. A first wrong try gets a specific line (not changed yet, very close, something extra, something missing, or a tip for the code, in `CODE_TIP` in app.js). Answers the student marks as right themselves are counted separately, not as "no hint". At the end, codes that needed an example, a self-mark or the answer come back once in new sentences from `data/warmup.json` ("One more try", up to 3), before the summary. Results since this change are saved with `v: 2` (hints used: 0 = code only ... 3 = answer shown); older results keep the old scale. My own writing (AI) keeps the older ladder (code as hint 1).

- **Practice texts:** 22 paragraphs (18 B2, 4 C1). Students choose a focus (one or two codes, or mixed), a level (B2, C1 or any) and how much help they want:
  - **Guide me:** the errors are marked from the start.
  - **Show me the sentence:** the sentences with errors are marked, with the number of errors. The student taps the wrong words, then sees what they found and missed.
  - **Let me hunt:** nothing is marked. The student taps the words they think are wrong.
- **Two-minute warm-up:** 5 single sentences, one error each, on the student's weakest code (or a code they choose, or mixed). The error and its code are shown. Hints: the rule, then the answer. When time is up, the student finishes the sentence they are on, then sees a summary. Results count in the profile; help is counted from the code, because the code is already shown.
- **Error profile:** the codes that needed most help, the top three to work on, saved rules and study links, plus **progress over time**: a chart of average help per error for the last 12 sessions (with a table view), and "earlier → recent" for each code with 4 or more errors.
- **Teacher pack (PDF):** the student types their name and downloads a one-to-two page PDF: overview, top areas, help by code with trends, recent sessions and their rules. It is made on the device; nothing is uploaded. The PDF font covers English and Western European letters only, so other characters (e.g. Chinese in a saved rule) show as "?". Teacher-only pages that students don't see linked: `#/teacher` (checks the texts) and `?preview=1#/mine` (Mode 2 demo).

## How to verify each practice text (and set "verified": true)

All 22 texts have been checked by the teacher and are set to `"verified": true`. Students never see a "draft" label. The teacher page shows **not verified yet** for any new text that is still `false`, so you can keep track of what you still need to check.

1. Open https://davenab.com/grammar-self-correction/#/teacher (or the same address on your preview).
2. For each text, the page shows: the paragraph with each error numbered and coded, the corrected paragraph, and a table of accepted answers, rule reminders and explanations. A red **Problems** line appears if a position, code or word count is wrong.
3. Check that:
   - the **corrected** paragraph is fully correct (read it twice);
   - each planted error is a real error, at one place, with one clear problem;
   - the code matches your college's meaning of that code;
   - the accepted answers include every correct fix a student might type (add more if needed);
   - the rule reminder and explanation are right and easy to read.
4. At the end of the page, check the warm-up sentences in the same way (each has one error and its accepted answers). Warm-up sentences have no verified flag.
5. To mark a text as checked: on GitHub, open `grammar-self-correction/texts/p01.json`, click the pencil icon (Edit), change `"verified": false` to `"verified": true`, and click **Commit changes**. The teacher page then shows it as verified.

## How to add a practice text

You don't need to be a programmer. You only edit text files on GitHub.

1. On GitHub, open the folder `grammar-self-correction/texts/`.
2. Open an existing file (for example `p01.json`), click the **copy** icon to copy everything, then go back to the folder.
3. Click **Add file → Create new file**. Name it `p13.json` (the next number). Paste.
4. Change the parts inside the quotation marks:
   - `"id"`: the same as the file name without `.json`, e.g. `"p13"`.
   - `"title"`, `"topic"`: what students see.
   - `"level"`: `"B2"` or `"C1"` (students filter by this).
   - `"verified"`: leave it as `false` until you have checked it.
   - `"text"`: the paragraph **with** the errors in it, on one line.
5. For each error, there is one block inside `"errors"`:
   ```json
   {
     "wrong": "has became",
     "code": "vf",
     "acceptedAnswers": ["has become"],
     "ruleReminder": "After has or have, use the past participle.",
     "explanation": "Become is irregular: become, became, become."
   }
   ```
   - `"wrong"` must be copied **exactly** from the paragraph (same spelling, capitals and punctuation).
   - `"start"` and `"end"` (the character positions) are optional. **You can leave them out.** The app finds the wrong words by itself, in order. If the same words appear twice in the paragraph, list the errors in the order they appear.
   - `"acceptedAnswers"`: the correct replacement for the **whole** `"wrong"` part. You can list several, separated by commas: `["a recording", "the recording"]`. Capital letters and extra spaces are ignored when checking.
   - `"code"` must be one of the codes in `data/codes.json` (for example `T`, `art`, `^`, `/`).
   - Separate the blocks with a comma. Don't put a comma after the last one.
6. Click **Commit changes**.
7. Open `texts/index.json`, click Edit, and add your file name to the list: `"p12.json", "p13.json"`. Commit.
8. Open `#/teacher` to check it. If the JSON has a mistake (a missing comma or quotation mark), the page tells you that the file could not be read.

Tips for good errors: 6 to 8 errors per paragraph, 80 to 120 words, one clear problem per error, no two errors in the same word, no errors that depend on style or opinion. For a missing word (`^`) or a missing article, mark the word next to the gap (e.g. wrong `"been"`, answer `"have been"`). For an unnecessary word (`/`, omit), mark it together with its neighbour (e.g. wrong `"discuss about"`, answer `"discuss"`).

## How to add warm-up sentences

Open `data/warmup.json` and copy one block:
```json
{ "id": "w91", "code": "T", "text": "Last week I go to the library.", "wrong": "go", "acceptedAnswers": ["went"], "explanation": "Last week is finished time, so use the past simple." }
```
`"wrong"` must appear exactly once in `"text"`. Keep at least 5 sentences for each code so a warm-up on one code has enough sentences.

## How to change the correction codes

Edit `data/codes.json` on GitHub. Each code has: `code`, `name`, `meaning` (one plain line), `wrong` and `right` (an example pair), and `rule` (a short reminder). Set `"fullHintEarly": true` for codes that aren't rule-based (ww and SS now). For those codes, hint 2 shows the code and the rule together.
If you rename a code, also change it in the practice texts, `data/warmup.json` and `data/links.json`.

The codes match the course **Correction code (2025)** document:

| Practised in the app | Meaning |
|---|---|
| `T` | wrong tense |
| `vf` | verb form error |
| `sv` | subject-verb agreement error |
| `art` | missing or incorrect article |
| `N` | number (singular / plural) |
| `uncn/cn` | uncountable / countable (warm-up sentences only so far) |
| `prep` | wrong preposition |
| `wf` | wrong form |
| `ww` | wrong word |
| `wo` | incorrect word order |
| `P` | wrong punctuation |
| `SS` | problems with sentence structure |
| `i.s.` | incomplete sentence |
| `^` | add something |
| `/` | omit |

The other course codes are about spelling, style and organisation, so they aren't practised. They're listed in `"otherCodes"` and appear on the Code key page under "Other codes your teacher uses": `sp`, `ref`, `linker`, `INF`, `logic`, `NP`, `m?`, `irr`, `ill.`, `ᴗ`.

## Study links

Links live in `data/links.json`. Each code can have one or two links:
```json
"art": [ { "title": "Using articles (Purdue OWL)", "url": "https://..." } ]
```
They show on the Code key page and next to the student's weak codes on the profile page.

These links were chosen by the teacher. They are free, public pages: no login needed. They couldn't be opened from the build environment, so test each one once in a browser.

| Code | Link |
|---|---|
| `vf` | Incorrect verb form (ProWritingAid): https://prowritingaid.com/grammar/1008109/Incorrect-verb-form |
| `sv` | Subject-verb agreement (UTS HELPS): https://www.uts.edu.au/for-students/current-students/support/helps/self-help-resources/grammar/subject-verb-agreement |
| `art` | Using articles (Purdue OWL): https://owl.purdue.edu/owl/general_writing/grammar/using_articles.html |
| `N` | Nouns: singular and plural (Cambridge Dictionary): https://dictionary.cambridge.org/grammar/british-grammar/nouns-singular-and-plural |
| `uncn/cn` | Countability (Griffith University): https://www.griffith.edu.au/international/englishhelp/countability |
| `prep` | Prepositions of time (British Council): https://learnenglishteens.britishcouncil.org/grammar/beginner-grammar/prepositions-time |
| `wf` | Choosing the correct word form (George Mason University): https://writingcenter.gmu.edu/guides/choosing-the-correct-word-form |
| `P` | Punctuation and spelling (Griffith University): https://www.griffith.edu.au/international/englishhelp/punctuation-and-spelling |
| `i.s.` | Sentence fragments (Grammarly): https://www.grammarly.com/blog/sentence-fragment/ |
| `sp` | Spelling (University of Toronto): https://advice.writing.utoronto.ca/revising/spelling/ |
| `INF` | Reducing informality (George Mason University): https://writingcenter.gmu.edu/guides/reducing-informality-in-academic-writing |
| `NP` | Writing clear paragraphs (Monash University): https://www.monash.edu/rlo/research-writing-assignments/writing/clear-communication/writing-clear-paragraphs |

No link yet: `T`, `ww`, `wo`, `SS`, `^`, `/`, `ref`, `linker`, `logic`.

## Mode 2: "My own writing" (built, switched off)

Students paste a paragraph (max 150 words). An AI service marks possible errors with codes, and the same graduated hints are used. The app never shows a rewritten paragraph. A suggestion for one error appears only after the student has tried to fix it.

- **Off by default.** `config.js` → `aiEnabled: false`. While it is off, students can't see or reach this mode.
- **Teacher preview:** add `?preview=1` to the address, e.g. `https://davenab.com/grammar-self-correction/?preview=1#/mine`. It uses sample data and shows a **"Demo only, not real feedback"** banner.
- **Built-in rules:** results are labelled "AI suggestions. They can be wrong or miss errors."; the app never says a text is error-free; each mark has an "I think this is correct" button; the pasted text is kept only in memory and is gone when the student leaves the page; the page shows "Check your course rules before using AI tools on assessed work." before pasting.

### Connecting a real AI service later

Never put an API key in this repository or in the page (the repository is public).

1. Set up a small **server-side proxy** (for example a Cloudflare Worker) that holds the API key, receives the student's text, asks the AI service for codes only, and returns the format below.
2. In `config.js` set `aiProxyUrl` to the proxy's address and `aiEnabled: true`.
3. The only function that talks to the service is `GSC_AI.requestFeedback(text, codes)` in `ai.js`.

The browser sends (POST, JSON):
```json
{ "text": "the student's paragraph", "codes": ["T","vf","sv","art","N","uncn/cn","prep","wf","ww","wo","P","SS","i.s.","^","/"] }
```
The proxy must return:
```json
{ "errors": [
  { "start": 15, "end": 21, "code": "sv",
    "ruleReminder": "A plural subject takes a plural verb.",
    "suggestion": "think",
    "explanation": "Students is plural." }
] }
```
- `start`/`end`: character positions in the student's text (0 = first character; `end` is just after the error), so `text.slice(start, end)` is the wrong words.
- `code`: one of the allowed codes. `ruleReminder`: short (max 200 characters).
- `suggestion` and `explanation` are optional and apply to that one span only.
- **No full rewrite.** Any other fields (e.g. a corrected paragraph) are ignored. Overlapping spans, unknown codes and positions outside the text are dropped by `GSC_AI.validate`.

## Privacy and responsible AI

- Mode 1 makes no AI calls. Apart from the app's own files, it makes no network requests (no web fonts, no analytics). Nothing leaves the device.
- Stored in the browser only: session results (codes and the help level used), saved rules. Students can delete them with **Clear my data** on the profile page.
- The About page tells students that the practice texts were drafted with AI and checked by the teacher, why the app gives hints instead of corrections, and what is stored where.

## Testing done

Automated browser tests (Chromium, Playwright) at 360 px (phone) and 1280 px (desktop):
- Guide me (focus T + art, phone), Let me hunt (mixed, desktop) and Show me the sentence (both widths): full flow from setup → read → hunt → found/missed → fixing with every hint path (correct answer, hint then correct, two wrong tries then "Yes, mine works", two wrong tries then "No, mine was wrong", answer revealed) → summary → rule → profile → "Practise my weak areas".
- No horizontal scrolling on any page; buttons, links and error marks are at least 44 px tall.
- Correction boxes have autocorrect, autocapitalise and spellcheck turned off.
- Mode 2 is hidden and its address redirects while off; the preview shows the banner, warning, "I think this is correct" and the locked suggestion; the pasted text is not stored.
- B2/C1 filter (18 and 4 texts). Two-minute warm-up: timer, correct answer, time-up message, "not reached" count (clock fast-forwarded in the test). Progress chart. Teacher pack PDF downloads and opens; the student's name is remembered.
- Dark mode, and storage blocked, still work. No external network requests.
- The teacher page reports no position problems in any of the 12 texts.

Not tested: real iOS Safari or Android devices, screen readers (VoiceOver, TalkBack, NVDA), printing on paper, and a real AI proxy (none exists yet).
