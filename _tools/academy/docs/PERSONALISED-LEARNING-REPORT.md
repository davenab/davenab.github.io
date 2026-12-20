# Personalised learning: report and handover

**Branch:** `academy-personalised-learning` (from `academy-premium-ux` at `06c6e17`). Not merged, not deployed.
No purchases, no paid APIs, no external AI, no live email, no billing changes. Commit SHA: see the end of this file and
`git log`.

## What was built

1. **Learning profile and onboarding** (`#/welcome` for new students, `#/profile` to edit). Five optional steps:
   test type; current overall and skill bands with an "I don't know yet" option and whether the scores are from a real
   test or an estimate; target overall and skill bands and an optional exam date; minutes per study day, study days and
   preferred time; priority skills and things the student finds hard. **Finish later** skips it. Unknown level shows that
   a diagnostic test isn't available yet, and no band is estimated. Saving keeps the older welcome record in step, so
   existing screens keep working.
2. **My IELTS Roadmap** (the Study Planner page, `#/planner`). A deterministic recommended plan from the profile,
   remaining accessible lessons, weak question types (only with 5 or more marked answers), open mistakes and the
   vocabulary workload. Preview with weekly workload by kind, the first study days, finish date, warnings and notes.
   **Confirm**, **Edit** (time, days, exam date, vocabulary share, new cards a day), **Make it again** or **Reject**. Only a
   confirmed plan is active. Missed lessons, profile changes and the end of a plan suggest a new plan, which the student
   confirms; history is kept. Reading-only content gives a "Reading study plan". No band guarantees, no hours-per-band
   formula, no timed tests (none exist yet, and the plan says so). See STUDY-PLAN-ALGORITHM.md.
3. **Vocabulary capture from passages.** Select up to six words, choose Save word. The server takes the word and its
   sentence from its own copy of the passage, adds the source course, module and lesson, applies a teacher definition if
   the manifest has one, and detects duplicates while allowing separate entries for different meanings. Words without a
   definition are saved and flagged. See VOCABULARY-STUDIO-SPEC.md.
4. **Flashcards with spaced repetition** (`#/vocab/review`). Word → definition, definition → word and sentence → word;
   tap, click, Space or Enter to show; 1, 2, 3 to rate Again, Hard, Good; progress during the session and a summary;
   course, module, due, difficult, new, learning and mastered filters; daily due count; difficult-word review; review
   history. Again 10 minutes, Hard 1 day, Good 3, 7, 14, 30 days; forgotten cards restart the ladder. Repeat and stale
   submissions can't advance a card. State is server-side, so it carries across devices. See SPACED-REPETITION-ALGORITHM.md.
5. **Planner integration.** Vocabulary review is a task on study days (about 15% of the day by default, more on the first
   day when many cards are overdue, new cards capped). Tasks are ticked from real reviews, lessons from real completion,
   mistake review from real marks. Empty vocabulary gets no vocabulary task and a note; when nothing is due the task
   offers in-context practice instead.
6. **Dashboard.** "My IELTS Roadmap" card (target band, exam countdown, today's or the next day's tasks, missed-lesson
   prompt) and a "Vocabulary Studio" card (saved, due now, mastered, Start review). The navigation shows the due count.
   The weekly task list uses the vocabulary review state.
7. **Practice modes** (`#/vocab/practice`). Multiple choice from the student's own definitions (needs four distinct
   definitions, never ambiguous, asks for more words when short) and words in context (cloze from the student's saved
   sentences, normalised answer checking, "My answer was also right" self-assessment). Practice never changes the schedule.

## Security and privacy

- Every new endpoint requires sign-in and reads or writes only the signed-in student's rows; another student's plan,
  word or card returns 404 (tested).
- Captured text comes from the server's copy of passages in lessons the student can open (published lesson and module,
  entitlement or preview, no demo content in production). Draft and premium-without-access lessons return 403 (tested).
- The teacher vocabulary list is never sent to the lesson page; it's applied only when a student saves that word (tested).
- When access ends, course-derived sentences and teacher definitions are hidden; the student's own fields and history
  stay. Practice can't show locked sentences. The export leaves out passage sentences (tested).
- Account deletion cascades to `learning_profiles`, `study_plans` and `vocab_reviews`; export includes the profile, all
  plans, vocabulary with schedule fields and the review history (tested).
- Rate limits on every write; all queries are bounded; HTML is escaped by the existing `html` template helper.
- The test clock header is honoured only in local development with `TEST_CLOCK=on`.
- Existing protections (entitlements, draft protection, sessions, admin two-factor, private media, PDF watermarking,
  staging protection, answer-key protection) are untouched. No billing or email code changed.

## Database

`migrations/0004_personalised_learning.sql`, additive only. Renumber if the integration branch already has a 0004.
Backup and recovery notes are in MIGRATIONS.md.

## Tests

`npm test`: **74 of 74 pass** (54 earlier tests plus 20 new), and the jsdom UI smoke check passes, including the
profile wizard, plan preview, Edit and Confirm, the dashboard, a flashcard review, all three card directions, both
practice modes and the filtered word lists, for a subscribed and a free student. Full output:
`davenab-academy/personalised-learning/TEST-RESULTS.txt` in the project files.

New tests cover profile validation, unknown level, plan generation and confirmation, edit, reject, supersede, impossible
deadlines, missing content (no lessons, no vocabulary, draft lessons), missed days, profile changes, vocabulary capture,
teacher definitions, editing, duplicates, the SRS ladder with a controllable clock, repeated and stale submissions,
cross-device persistence, isolation, subscription expiry, deletion of history, export, new-card caps, planner
integration from real reviews, practice modes and the sample manifest's dry-run import.

## Not tested

- **No real browser.** The cloud computer can't download a browser and can't open claude.ai. Desktop, tablet, mobile,
  light and dark were not seen on a screen. Layout uses the existing responsive grid and tokens; the jsdom check runs the
  real code but doesn't render CSS. The interactive preview below is the way to look.
- Screen readers and keyboard-only use were reasoned about in the code (buttons, labels, `aria-current`, live region on
  the flashcard, keys 1–3) but not tested with assistive technology.

## Interactive preview

https://claude.ai/artifact/CtcEQ3zuSv8mesqHa5ooAJ (private to the owner). Recorded from the local server with demo
data. Try the dashboard, My IELTS Roadmap (choose "Make a new plan" to see the confirmation preview), Vocabulary Studio,
Start review, Multiple choice, Words in context and Edit learning profile. Changes aren't saved in the preview.

## Decisions made without owner approval

1. Vocabulary share default 15%, adjustable 10–30%; about 30 seconds a card; 10 new cards a day by default.
2. The ladder is fixed (no ease factor), so it's easy to explain. "Mastered" = reached the 30-day step.
3. "Difficult" = forgotten twice, or the latest rating was Again or Hard.
4. Mistake review on the first study day of each week; targeted practice on the second, only with real data.
5. Plans stop at 26 weeks or the exam date; after lessons run out, revision days fill the time before an exam.
6. Undecided drafts are replaced when a new draft is made (they aren't history); rejected, superseded and active plans are kept.
7. Captured passage sentences aren't editable and aren't in the export; student-typed sentences are both.
8. When access ends, teacher definitions are hidden as course content, but a definition the student wrote stays.
9. Up to six words per capture; sentences cut to 300 characters.
10. The stage 1 `/api/plan` endpoints stay for compatibility; the page now uses the roadmap.

## Limitations

- No diagnostic test or timed assessment exists, so neither is planned or estimated.
- Plans use lesson time estimates; lessons with no time count as 15 minutes.
- The plan uses the student's local date sent by the app; a device with a wrong clock is limited to one day either side.
- Practice modes are client-checked and unscored on the server (they don't affect anything).

## Commit

See `git log academy-personalised-learning`. Head at the time of writing is recorded in the handover message.
