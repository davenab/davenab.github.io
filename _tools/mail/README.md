# davenab-mail: DaveNab's email engine

Code for the Cloudflare Worker `davenab-mail` (news.davenab.com) with its own private D1 database `davenab-mail`.
**This repository is public: no addresses, keys, mailing list or newsletter content ever go in it.**
ByDave is separate: this engine only reads the shared account's remaining credits and never touches ByDave's lists or contacts' data.

## Status (2 Jan 2027)
| | |
|---|---|
| Implemented | shared quota on every send, introduction campaign, weekly newsletter, double opt-in, Turnstile, preferences, unsubscribe, account-block protection, webhooks, daily reconciliation, safety pauses, admin page with lockout, data deletion, imports, report feed, sign-up forms |
| Tested | `node test.mjs` (97 checks, synthetic contacts, fake Brevo); dashboard buttons, forms, dialogs, imports and public pages clicked in Chromium against the bundled Worker, at 1280 px, 390 px and in dark mode |
| Live | Worker deployed, list and content imported, owner test emails and sign-up flow confirmed by the owner; website forms and `/newsletter/` published (2 Jan 2027) |
| Campaigns | both off until the owner approves |
| Dave Academy | sign-up invitations and attribution are handled in the academy repository |

## Decisions
- One Worker, one D1, cron every 10 minutes. No queues, R2 or paid services. One step per run keeps inside the free plan's per-run limits.
- Batches are real Brevo **marketing campaigns** (one per stream per day, own list), so Brevo's unsubscribe, one-click header and reporting apply. Confirmations and welcomes are transactional sends.
- `sends` has a primary key (campaign, contact): a recipient cannot be planned twice. A campaign is looked up by name and status before creating or sending again.
- Interests are stored here, not as eight Brevo lists. Brevo gets three DaveNab lists (existing, weekly, customers) plus a list per batch.
- Own double opt-in (a button, so link scanners can't confirm). The form gives the same reply for every address.
- `dashboard.js` draws the admin page; `worker.js` gathers its numbers. Buttons post the same actions as before.
- Brevo blocks are re-read within the hour before any batch is planned, so a blocked address is never imported.
- Admin uses its own password (secret `ADMIN_KEY`, use a long random one). Five wrong tries from one address lock it for 15 minutes. For a second lock, add a free Cloudflare Access application on `news.davenab.com/admin*` (Zero Trust, allow only the owner's email). `workers_dev` is off, so there is no way round it.
- The postal line is "Sydney, NSW, 2000" and the introduction email has no "why you're receiving this" line (owner, 2 Jan 2027).

## Quota
Every send (introduction, newsletter, announcements, confirmation, welcome, test, pause alert) is written to one ledger and checked against Brevo's live credit figure first.
- **Enforced here:** DaveNab never sends more than 200 in any 24 hours (one atomic insert, so parallel requests cannot pass it). `room = min(200 - ours, account credits - recipients not yet handed to Brevo - unused part of ByDave's 100)`.
- **Assumed, not enforced:** ByDave's jobs do not read this ledger. If ByDave sends between our check and our send, Brevo's own 300 is the only limit, and ByDave using more than 100 reduces what DaveNab can send. Two simultaneous DaveNab requests share the ledger; ByDave's do not.
- **Brevo:** the free plan gives 300 sends a day, unused ones do not carry over, and extra transactional emails wait in a queue of up to 1,000 ([help](https://help.brevo.com/hc/en-us/articles/208580669)). Brevo does not publish the reset time or say outright that campaigns and transactional share the 300; the engine assumes one shared figure, which is what `GET /account` reports. Counting over 24 hours makes the reset time irrelevant to our 200.
- **Reserve:** none while nobody is signing up. After that, twice the recent daily confirmations and welcomes (5 to 30) is kept back from batches. A sign-up that cannot be served waits in a queue (up to 3 days) instead of failing.
- ByDave's Gmail outreach tool counts its own sends against "300 combined"; those do not use Brevo credits.
- Ramp by sending day: days 1-3: 25, 4-7: 50, 8-14: 100, 15-21: 150, then up to 200.

## Unsubscribes across the two brands
- Unsubscribing on DaveNab's own page (`news.davenab.com`) affects DaveNab only, and a fresh double opt-in can undo it.
- **Limitation, not solved:** Brevo's campaign unsubscribe link and one-click header block the address in the whole account, ByDave included. Brevo's free plan has no per-brand unsubscribe.
- The engine never sends `emailBlacklisted` or `smsBlacklisted` to Brevo and never unblocks anyone. Blocks from webhooks and the daily reconciliation are stored as `provider`; confirming a sign-up for a blocked address is refused with a request to write in. Undoing one is a manual decision in Brevo, after checking which brand it came from.
- Bounces and complaints are never undone here.
- Brevo's documentation does not say that importing a contact keeps an existing block. The dashboard's **Blocklist protection check** proves it on the live account, and neither campaign can be started until it has passed.

## Bot protection
Turnstile (free) is required: without its two secrets, sign-ups are refused. The page loads it only when someone touches the form. Also: origin check, honeypot, 5 a minute per visitor, 30 confirmations in 24 hours, one per address per day and three unanswered in total, same reply for every address.

## Automatic pauses (all campaigns, until the owner presses Resume)
Brevo says it may suspend above 2% hard bounces, 1% unsubscribes or 0.2% complaints (help article 360020418259); Gmail asks senders to stay under 0.3% spam. Over the last 7 days:
| Figure | Pause at |
|---|---|
| Hard bounce | 1.5% and at least 3 |
| Complaint | 0.1%; also any complaint reported by webhook |
| Unsubscribe | 0.8% and at least 5 |
| Soft bounce | 5% and at least 10 |
Also: Brevo 401/402/403, five failed runs in a row (10, 20, 40... minute back-off), a suspended campaign, or a changed course list or price (introduction only).

## DNS before any change (checked 2 Jan 2027)
- MX: route1/2/3.mx.cloudflare.net (Email Routing). Keep.
- SPF: `v=spf1 include:_spf.mx.cloudflare.net ~all`. Keep as it is; never add a second SPF record.
- DMARC: exists, `p=none` with Cloudflare reports. Never add a second one; if Brevo asks for its report address, add it to the same record's `rua`, comma-separated.
- Cloudflare's own DKIM `cf2024-1._domainkey` exists. No Brevo DKIM records yet. `news.davenab.com` is free.

## Deploy or update (on the Mac)
```
cd davenab-mail && git switch main && git pull --ff-only && bash _tools/mail/deploy.sh
```
The database, secrets and Turnstile widget are kept. The script runs the tests first. It never turns a campaign on.

## Before activation
1. In Brevo, blocklist one address you own. On the dashboard, run **Blocklist protection check** with it.
2. "Before going live" on the dashboard shows "All checks pass".
3. Approve, then press Start introduction and Start newsletter.

First install only: create a Turnstile widget (davenab.com, www.davenab.com, news.davenab.com) and a Brevo API key, run deploy.sh and paste them when asked, then on the dashboard set up Brevo lists, import content and the spreadsheet, and reconcile.

Content: `python3 -I import_content.py <unzipped package> content.json` (it also brings the course statements up to date and removes the "why you're receiving this" lines). Re-import is safe; sent editions are never changed.

## Pause, recover, roll back
- Pause one stream or "Emergency stop" on the admin page. Without the page: D1 console, `UPDATE settings SET value='off' WHERE key IN ('intro','news')`. Also suspend any queued campaign in Brevo.
- A batch not sent on its day is cancelled and its people stay eligible. Resume never repeats a sent batch.
- Roll back code: `npx wrangler@4 rollback --name davenab-mail`. The database is separate and is not rolled back (`npx wrangler@4 d1 time-travel` can restore it). Remove entirely: delete the Worker and its custom domain. Revert the website pull request. Nothing else on davenab.com depends on it.
- Data removal: "Delete a person's data" on the admin page. A hashed suppression stays. Delete the uploaded spreadsheet from shared folders once imported.
- Never-confirmed sign-ups are removed after 30 days.

## Reporting
`GET /report` with `Authorization: Bearer REPORT_TOKEN` returns totals only. website-intelligence-agent adds it to the daily email. Links carry `utm_source=email&utm_medium=email&utm_campaign=<id>`; the Academy stores that as `email/<id>` on accounts and payments (observed attribution, not estimated). Opens are not used.

## Course announcements
A newly opened course creates a draft only. Fill a Duet launch template, paste it on the admin page with a date; it goes to subscribers who ticked course news.

## Limits and follow-ups
- Brevo free plan: 300/day, "Sent with Brevo" footer, basic statistics, 2,000-contact automation cap (not used). Plain text of campaigns is generated by Brevo.
- More than 200 newsletter subscribers means an edition goes out over several days. Options then: send over two days, or a paid plan (owner's decision).
- The website's Academy pages still list Academic Writing Task 1 as upcoming; emails link to learn.davenab.com for it.
- Unsubscribe "reason" survey from the copy pack is not built.

## Deferred (approved roadmap, do not build yet)
Free interactive lessons; grammar, vocabulary and IELTS readiness diagnostics; personalised recommendations; AI practice activities; behavioural marketing; referral programme.
