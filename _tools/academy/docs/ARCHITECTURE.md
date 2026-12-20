# Architecture

```
Browser (vanilla JS SPA, hash routes)  ──same origin──>  Cloudflare Worker  ──>  D1 (SQLite)      accounts, content, progress, billing, audit
                                                          src/index.js     ──>  R2 (private)     videos, captions, slides, PDFs
                                                                           ──>  Stripe API       test-mode Checkout + Billing Portal (optional)
Stripe ──signed webhook──> /api/stripe/webhook                             ──>  Resend API       email (optional; otherwise outbox table)
```
One origin for portal and API: first-party cookies, no CORS, simple CSRF defence.

## Code map
| Path | Purpose |
|---|---|
| `src/index.js` | Router, static assets, CSP, error handling |
| `src/lib/core.js` | Responses, validation, ids, hashing, D1 rate limits, audit log |
| `src/lib/auth.js` | PBKDF2 passwords, sessions, CSRF check, roles → permissions (`ROLE_PERMS`) |
| `src/lib/access.js` | Entitlement checks for courses, lessons, resources |
| `src/lib/content.js` | Activity types, answer-key stripping, grading, manifest validation and import |
| `src/lib/billing.js` | Stripe Checkout/Portal, webhook signature check, idempotent event handling |
| `src/lib/email.js` | Outbox + optional Resend delivery, templates |
| `src/lib/practice.js` | Pure study rules: question-type categories, mistakes from a graded attempt, deterministic study planner |
| `src/routes/*.js` | account, learn, study (dashboard extras, mistake review, vocabulary, planner, preferences, search, lesson reports), billing, admin, dev (seed) |
| `public/` | `index.html`, `app.css` (design system, docs/DESIGN-SYSTEM.md), `app.js` (portal) → bundled by `scripts/build-assets.mjs` |
| `migrations/` | D1 schema |
| `seed/` | Sample course manifests and sample media (clearly marked as sample) |
| `tests/` | API acceptance tests (node:test) and jsdom UI smoke test |

## Decisions
- **Own Worker, own D1/R2.** Keeps student data apart from the anonymous `davenab-db` and from ByDave.
- **No framework.** Matches davenab.com's existing apps; nothing to upgrade; ~55 KB of front-end code.
- **Server-side permissions only.** Every route loads the user from the session and checks a permission or entitlement.
- **Roles are data.** `user_roles` + `ROLE_PERMS` (admin, editor, teacher, student). New roles need one line.
- **Slugs are stable identities.** Re-imports match by slug and update in place, so progress, notes and attempts survive.

## Rules that matter
- **Course completion** = completed published lessons ÷ all published lessons in the course (drafts don't count).
- **Lesson completion**: the student presses "Mark lesson complete"; the server refuses while any activity marked
  `required` is unfinished (questions: at least one submitted attempt; video/other: watched to the end or marked done).
- **Learning time**: `engaged_sec` is *recorded* engagement from player heartbeats (max 60 s per heartbeat, about
  every 20 s while playing, plus on pause/leave). `est_minutes` is the author's *estimate*. They are shown separately.
- **Progress writes**: one row per lesson (upsert), a heartbeat about every 20 s while playing; the daily
  `learning_events` row aggregates time for the weekly chart. No write per second.
- **Next lesson**: first unfinished, accessible, published lesson after the last opened one; otherwise the first unfinished one.
- **Highlights** store character offsets in the passage plus a hash of the passage text. If the passage is edited,
  old highlights are hidden (and counted) rather than shown in the wrong place.
- **Quiz attempts** store the activity version; results of attempts on an older version are not re-graded against new keys.
- **Billing ≠ learning.** Entitlements expire or are revoked; progress tables are never touched by billing code.
- **No band scores.** Practice shows "correct answers", never IELTS bands.

## Study tools (Dec 2026)
- `GET /api/home` dashboard extras in one request; `GET /api/practice` mistakes + question-type performance from the
  latest attempt per activity; `POST /api/mistakes/status`; `/api/vocab` CRUD; `GET|PUT /api/plan`;
  `GET|PUT /api/study/prefs`; `GET /api/search`; `POST /api/support/report`; staff `GET /api/admin/reports`.
- Answer keys: mistakes are computed only from attempts the student already submitted, on the current activity
  version, in lessons the student can still open (published + entitled). Nothing is revealed that the lesson page
  doesn't already show after submitting. Older or inaccessible attempts are counted as `skipped`, not shown.
- Search lists only published content; premium lesson titles (already public in outlines) are marked locked and
  their summaries are withheld.
- Weekly tasks and the study plan are deterministic rules on the student's own activity (no AI). Practice figures
  are never turned into IELTS band estimates; fewer than 5 marked answers shows "Not enough practice yet".

## Personalised learning (Dec 2026)

- `src/lib/roadmap.js`: learning profile validation, deterministic plan builder, plan tracking (STUDY-PLAN-ALGORITHM.md).
- `src/lib/srs.js`: spaced-repetition ladder, card status, cloze and answer normalising (SPACED-REPETITION-ALGORITHM.md).
- `src/routes/learning.js`: `/api/profile`, `/api/roadmap*`, Vocabulary Studio (`/api/vocab*`, capture, due, review,
  history, practice) and the dashboard summary merged into `/api/home`. Vocabulary handlers moved here from `study.js`.
- Frontend (`public/app.js`): `pageWelcome(edit)` (5-step profile, `#/welcome` and `#/profile`), `pagePlanner`
  (My IELTS Roadmap), `pageVocab` (Vocabulary Studio), `pageReview` (`#/vocab/review`), `pageVocabPractice`
  (`#/vocab/practice`). Reading passages save words through `saveWord({activity_id, start, end})`.
