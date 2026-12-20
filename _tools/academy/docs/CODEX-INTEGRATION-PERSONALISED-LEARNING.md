# Codex integration: personalised learning branch

For the reviewer integrating `academy-personalised-learning` into the release candidate. Nothing here has been merged
or deployed.

## Branch order

`academy-audit` → `academy-premium-ux` (stage 1 redesign) → `academy-personalised-learning` (this work).
This branch contains all of `academy-premium-ux`. If the release candidate already has stage 1, integrate only the
commits after `06c6e17`.

## Steps

1. **Migration number.** Check the integration branch's `_tools/academy/migrations/`. If `0004_*` exists, rename
   `0004_personalised_learning.sql` to the next free number. It must run after `0003_study_tools.sql`.
2. **Conflicts to expect.**
   - `src/index.js`: vocabulary routes now point to `learning.js`; new routes for `/api/profile`, `/api/roadmap*`,
     `/api/vocab/due|history|practice|:id/review`. Keep these and any routes the integration branch added.
   - `src/routes/study.js`: vocabulary handlers removed (moved to `learning.js`); `collectMistakes` and
     `remainingLessons` are now exported; `home` adds the personal summary.
   - `src/routes/account.js` `exportData`: four extra keys.
   - `public/app.js` / `public/app.css`: new pages and components; `src/assets.generated.js` is rebuilt by
     `node scripts/build-assets.mjs` (regenerate after resolving, don't hand-merge it).
   - `scripts/test-local.sh`: adds `TEST_CLOCK=on` to `.dev.vars` for local tests only.
3. **Run** `npm test` in `_tools/academy` (fresh local D1, all migrations). Expect 74 tests plus the UI smoke check.
4. **Review points**: `src/routes/learning.js` access checks (`lessonCtxForActivity`, `withAccess`), the review batch
   in `reviewCard`, `clock()` (must stay development-only), and the export changes.
5. **Staging** (only with the owner's approval): export the database, apply migrations, deploy, then check the owner
   checklist below on a real phone and desktop, light and dark.

## Owner checklist (real browser)

- New account → welcome steps → "Finish later" works; editing the profile later works.
- Recommend a plan → preview → Edit → Confirm; Reject leaves the active plan alone.
- Save a word from a reading passage (desktop selection and phone long-press); duplicate prompt; word with no definition.
- Flashcards: tap and keyboard (Space, 1, 2, 3); summary; card comes back after the interval.
- Dashboard roadmap and Vocabulary Studio cards; exam countdown.
- Remove access to a premium course and check its sentences disappear from Vocabulary Studio.

## Contract notes

- Academy Studio import contract unchanged. Optional `activity.data.vocabulary` list documented in
  VOCABULARY-STUDIO-SPEC.md; sample: `samples/vocabulary-manifest-sample.json` (synthetic, dry-run tested).
- No new environment variables in staging or production. `TEST_CLOCK` must never be set outside local development.
