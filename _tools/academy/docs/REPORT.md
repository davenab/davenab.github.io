# Consolidated report (owner's brief, section 26) — 20 Dec 2026

Legend: **Implemented + tested** (automated test passes) · **Implemented** (code done, checked by smoke test or review only) ·
**Partial** · **Proposed** · **Blocked** (needs the owner).

## What existed before
davenab.com is a static GitHub Pages site with free, sign-in-free apps; a Cloudflare Worker (`davenab-api`) with an
anonymous D1 for app feedback; PayPal links for paid files. No accounts, no LMS, no Stripe on davenab.com.
The "MB LMS / stage-6a-lms" project was **not found** in any repository, Cloudflare resource, project file or past
session this cloud session can reach (it may be on your Mac). Details: docs/AUDIT.md.

## What was built (branch `academy-dev`, folder `_tools/academy/`)
| Area | Status |
|---|---|
| Registration, email verification, login/logout, forgotten/reset password | Implemented + tested |
| Sessions, secure cookies, CSRF defence, rate limiting, no account enumeration | Implemented + tested |
| Change email, change password, account deletion request, data export, preferences, terms acceptance | Implemented + tested (email change: implemented) |
| Roles and permissions (student, admin; editor/teacher ready) enforced on the server | Implemented + tested |
| Entitlements: free, preview, course, product/bundle, academy-wide, manual, complimentary, promotional, time-limited | Implemented + tested (bundle/academy via products: implemented) |
| Course → module → lesson → activity, ordering, draft/published/archived, free previews, versioning by slug | Implemented + tested |
| Student dashboard (continue learning, my courses, real stats, week chart, recent activity, next lesson) | Implemented (smoke-tested) |
| Navigation, catalogue, course overview, responsive layout and mobile menu | Implemented (smoke-tested, not seen in a browser) |
| Lesson player: intro/main/outro videos, slides + narration, audio, text, image, PDF, link, captions, transcript, speed, resume, auto-save, prev/next, completion | Implemented; resume + progress tested |
| Split-screen reading with resizable panes, #FFFF00 highlights tied to passage version, mobile tabs | Implemented; highlights tested via API |
| Questions: MCQ, T/F/NG, Y/N/NG, matching, gap-fill, short answer; saved answers; server grading with explanations | Implemented + tested |
| Notes (private, edit, delete, search, filter, video timestamps) and bookmarks | Implemented + tested |
| Resource library with private R2 storage, access checks, PDF watermark with student email | Implemented + tested (watermark works locally) |
| Onboarding (optional, skippable) | Implemented + tested |
| Admin: overview metrics, student search/detail, grant/revoke, disable, course/module/lesson/activity editing, reorder, uploads, audit log, outbox, deletion requests | Implemented; grant/revoke/create/edit tested |
| Content import with validation, dry run, safe re-import, never auto-publishes | Implemented + tested |
| Stripe test mode: Checkout, Billing Portal, verified idempotent webhooks, subscription → access, expiry keeps history | Webhooks tested; Checkout/Portal **blocked** (need your Stripe test keys) |
| Demo course (2 modules, 4 lessons + 1 draft, sample video/captions/slides/PDFs) and 5 demo personas | Implemented + tested |
| Docs: README, architecture, migrations, environment, deploy/rollback, content import guide, security, accessibility, costs, handover | Done |

## Reused
davenab.com colour tokens, fonts, DN logo and tone; Cloudflare account (free plan) and its workers.dev subdomain;
existing approach of plain-JS apps. Nothing reused from ByDave (`nab-studio` only read to confirm it's ByDave's).

## Tested successfully
17/17 automated tests (acceptance items 1–17 and 19, plus security and account tests) and a page-by-page UI smoke
test. Item 20 (davenab.com unaffected): no file outside `_tools/academy/` changed; `main` untouched.
Item 18 (mobile layouts) is **not tested**: no browser was available. Results: test-run-local.txt in the project files.

## Remaining work
1. Deploy staging and click through it on a phone and a computer (needs your step, below).
2. Real email delivery (Resend or Cloudflare Email Service) — required before real students.
3. Screen-reader and keyboard pass; contrast check in a browser; screenshots for the review.
4. Turnstile widget on sign-up/reset forms; admin two-factor sign-in.
5. Terms of use and privacy policy (legal review); final prices and Stripe products.
6. Check PBKDF2 CPU time on the free plan (may need Workers Paid, US$5/month).
7. Admin UI for products/prices and for editing resources' details (API exists for status/access).

## Risks and limitations
Free-plan CPU limit (above); video via plain MP4 has no adaptive quality; highlights hide (not move) when a passage is
edited; rate limits are per database; legal compliance not reviewed; the portal hasn't been seen in a real browser.

## Decisions made without you
Own Worker + D1 + R2 (not shared with davenab-api or ByDave); code in your davenab.github.io repo on a branch (the repo
is public, so code is visible but holds no secrets or course content — course files stay out of Git); vanilla JS;
PBKDF2 passwords; email optional with an outbox; demo personas without passwords on dev/staging; matching questions as
dropdowns; course completion and lesson completion rules (docs/ARCHITECTURE.md); staging created as free-tier
`davenab-academy-staging` D1 + R2; staging deploy left to your Mac to avoid sending the program through the chat.

## Costs
Now A$0. Projected platform A$0 to about A$8/month up to 1,000 students; video A$0–15 on R2 or A$8–380 on Stream
(docs/COSTS.md; prices not re-checked today).

## Your steps
1. On your Mac: `npx wrangler login`, then the four commands in docs/DEPLOY.md (staging deploy + seed).
2. Send Stripe **test** keys (as Wrangler secrets, not in chat) when you want to try Checkout.
3. Choose an email service for verification and reset emails.
4. Tell us where the old MB LMS / stage-6a-lms lives if it should be compared.

## Readiness
- **IELTS Reading import:** ready — manifest format and guide in docs/CONTENT_IMPORT.md; upload media first.
- **Codex review:** ready — docs/HANDOVER.md (no screenshots).
- **Production:** **not ready** — staging, real email, legal pages, browser/accessibility testing and live billing approval are outstanding.
