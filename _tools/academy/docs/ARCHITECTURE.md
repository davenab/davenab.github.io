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
| `src/routes/*.js` | account, learn, billing, admin, dev (seed) |
| `public/` | `index.html`, `app.css` (davenab.com tokens), `app.js` (portal) → bundled by `scripts/build-assets.mjs` |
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
