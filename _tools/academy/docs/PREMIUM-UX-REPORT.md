# DaveNab Academy: premium student experience (20 Dec 2026)

Branch `academy-premium-ux`, made from `academy-audit` at 532f3b3 (application 321ab32). Not merged, not deployed.

## 1. Visual improvements
- New design system (docs/DESIGN-SYSTEM.md) on the davenab.com brand: warm paper background, beige sidebar, white
  cards, navy actions, amber progress, restrained shadows, 16–22px corners, one icon set, light and dark themes.
- Taken from the owner's references: dashboard layout (welcome with avatar, progress ring, weekly task bars, course
  cards), lesson player (curriculum sidebar, large teaching area, tabs underneath, Mark complete), question review
  with green and red answers, a weekly planner grid, and skill-level performance bars. No brands, photos or text
  were copied.
- Editorial SVG course covers for 8 skills (placeholders, tagged outside production).

## 2. Pages
| Area | What changed |
|---|---|
| Navigation | Grouped sidebar (Learning, Practice and revision, My library, Account, Admin for staff), collapsible to icons with tooltips (remembered), mistake count badge; phone bottom bar (Overview, Courses, Review, Words, More) with the full menu in a drawer; search in the top bar. |
| Overview | Welcome with initials avatar and a natural next step; Continue learning (cover, module, lesson, resume point, % and lessons, minutes left); Learning progress ring with lessons, practice accuracy, practice count, study time this week and a 7-day chart; 5 weekly tasks from fixed rules; My courses; this week's study goals; recent notes and bookmarks; announcements (only outside production). |
| Explore courses | Search, skill chips, access filter, cover cards with skill, duration, lesson count, access badge and progress. Only published courses; nothing invented. |
| Course page | Hero with skill, facts (modules, lessons, time, level, free previews), Start/Continue and Watch a free preview; What you'll learn (from a "What you'll learn" list in the description, if present); About; expandable curriculum with done/in progress/locked marks; Your teacher. |
| Lesson player | Curriculum sidebar (expandable modules, current and completed marks, minutes, hide/show); the three recordings shown as Part 1/2/3 of one lesson (auto-advance, `[`/`]` keys); speed (shared and saved), captions toggle, full screen, bookmark and note at a moment; resume; Focus mode (Esc); previous/next; tabs that appear only with content: Overview, Practice, Key takeaways, Transcript, Resources, My notes (notes, bookmarks, save a word). |
| Reading | Passage left, questions right, resizable (drag, arrow keys, Home/End), panes scroll separately, serif reading type, A−/A+ text size (saved), selection bar with Highlight and Save word, #FFFF00 highlights removed by selecting them, question navigator (answered, then right/wrong after marking), "Answers saved" indicator, sticky Check my answers, explanations after marking, full-screen focus. Phones: Passage/Questions tabs, answers kept when switching. Marking logic unchanged. |
| Account | Profile (initials avatar), learning preferences (text size, speed, weekly target, reminder choice stored only, captions, reduce motion), sign-in and security (password, email, two-step sign-in), subscription summary, privacy, data export and account closing. |
| Subscription | Plain status ("Free account", "Full academy access"), access table with plain sources, cancel wording, payment history. Live billing still off. No upgrade prompts added. |
| Help | Getting started, FAQ (incl. keyboard keys), video troubleshooting, account guidance, Report a problem (linked to the lesson when opened from a lesson), contact. |

## 3. New functionality (priority order)
1. **Mistake review** (`#/mistakes`): wrong answers from the latest submitted attempt per activity: question, student's answer, correct answer, explanation, lesson link, question type, Try again, To review / Reviewed / Mastered; filters by course, module, type and status.
2. **Study planner** (`#/planner`): study days, weekly time, optional exam date and target band, own goals; lessons spread over the weeks by a fixed rule; this-week grid, coming weeks, countdown, finish date, warning when it won't fit before the exam; no band promise.
3. **Question-type performance** (`#/practice`): 8 IELTS categories with answers marked and % correct; under 5 answers shows "Not enough practice yet"; links back to lessons; no band estimates.
4. **Vocabulary notebook** (`#/vocab`): add by hand or from a reading selection or lesson; meaning, example, note, source lesson, search, New/Learning/Known.
5. **Learning search** (`#/search`): courses, modules and lessons (published only; premium lessons marked locked without summaries), own notes, bookmarks, vocabulary, resources.
6. **Preferences**: reading size, speed, weekly target, reminders (stored, no emails), captions, reduce motion.
Plus lesson issue reports with a staff list (`#/admin/reports`) and a design reference page (`#/design`, not in production).

## 4. Database migration
`migrations/0003_study_tools.sql`, additive only: `mistake_status`, `vocab`, `study_settings`, `support_reports`.
All cascade on account deletion; data export includes them.

## 5. Tests
- `npm test`: **54 of 54 pass** (41 existing + 13 new in `tests/study-tools.test.mjs`) and the jsdom page check passes on
  50 page visits across visitor, subscribed student, free student and admin (new pages added to it).
- New tests cover: planner determinism and exam fit; category rules; "insufficient" never shown as weak; mistakes only after a
  submission and never from lessons the student can no longer open; one student can't see or mark another's mistakes or
  words; locked and draft lessons refused for vocabulary; search hides draft lessons and premium summaries; preference
  allow-list; lesson reports staff-only; sign-in required everywhere; export includes vocabulary.

## 6. Browser testing and screenshots
- **Not done in a real browser.** This cloud computer has no browser of its own, and its remote browser can't open
  claude.ai or the local server; no staging deploy was made (the brief and earlier instructions say no new deploys).
  So no viewport (1440, 1280, 768, 500, 390, 375) has been tested in a browser, and there are no after-screenshots.
- Instead there is a clickable **design preview** in the owner's claude.ai account ("DaveNab Academy: premium design
  preview"), built from this branch's real CSS and JS, answering requests from a recording of the local server with demo
  data. It can be opened on a laptop and a phone to check every page. Saving doesn't work in the preview.
- Before screenshots: the audit's round-1 screenshots (rev 5edc4e0) in handover/screenshots.

## 7. Accessibility
- Contrast checked by calculation for every token pair: all text at least 4.5:1 in both themes (four light tokens were
  darkened to get there).
- Keyboard: skip link, visible focus, WAI-ARIA tabs with arrow keys, resizable splitter, part switching keys, Esc for
  focus modes, dialogs with native `<dialog>`. Progress ring and charts have text alternatives. Reduced motion honoured.
- Not yet checked: screen readers, zoom to 200%, real touch devices.

## 8. Decisions made without owner input
- Teacher introduction text on course pages (`INSTRUCTOR` in app.js) written from Dave's profile; please check the wording.
- "What you'll learn" is read from a list under a heading containing "learn" in the course description, so no manifest change.
- Question categories come from the question type and wording, or an optional `category` field (additive).
- Performance uses the latest attempt per activity; a category needs 5 marked answers before a judgement.
- Lessons without a time count as 15 minutes in the planner (marked "estimate").
- Announcements only show a "test version" notice outside production; none in production.
- Reports are stored for staff; no email is sent. Reminder preferences are stored; no reminders are sent.
- No web fonts are downloaded (CSP `font-src 'self'`): Inter is used if installed, otherwise the system font.

## 9. Notes for Codex
- Backend changes are in new files (`src/routes/study.js`, `src/lib/practice.js`, migration 0003, tests) plus 15 route
  lines in `src/index.js` and 4 export lines in `src/routes/account.js`. No change to auth, access, content, billing,
  grading, import or the manifest contract.
- `public/app.js` and `public/app.css` were rewritten for student pages; admin page code is unchanged apart from styling.
- `deploy/staging-worker.js` (the deployed bundle) was not rebuilt.
- Before deploying this branch: apply migration 0003, rebuild the bundle, and run the owner browser checklist.

## 10. Remaining limitations
- No real-browser or device testing (section 6). Real course artwork and a real instructor photo are still needed.
- Retry in Mistake review opens the lesson; there is no single-question retry yet.
- Search covers titles and summaries, not lesson text or transcripts.
- Vocabulary has no spaced-repetition review yet.

## 11. Credits
I can't see the Claude Duet credit balance or usage from here. Nothing was bought and no paid service was added.
