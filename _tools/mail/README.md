# davenab-mail: DaveNab's email engine

Code for the Cloudflare Worker `davenab-mail` (news.davenab.com) with its own private D1 database `davenab-mail`.
**This repository is public: no addresses, keys, mailing list or newsletter content ever go in it.**
ByDave is separate: this engine only reads the shared account's remaining credits and never touches ByDave's lists or contacts' data.

## Status (2 Jan 2027)
| | |
|---|---|
| Implemented | quota coordinator, introduction campaign, weekly newsletter, double opt-in, preferences, unsubscribe, webhooks, safety pauses, admin page, list and content import, report feed, sign-up forms |
| Tested | `node test.mjs` (65 checks, synthetic contacts, fake Brevo); the Worker also run locally in Cloudflare's runtime with all 52 editions |
| Not yet | deployed; connected to Brevo; domain authenticated; any real email sent; website change merged |
| Blocked | Dave Academy sign-up, account and checkout invitations (Academy source code is not available to these sessions) |

## Decisions
- One Worker, one D1, cron every 10 minutes. No queues, R2 or paid services. One step per run keeps inside the free plan's per-run limits.
- Batches are real Brevo **marketing campaigns** (one per stream per day, own list), so Brevo's unsubscribe, one-click header and reporting apply. Confirmations and welcomes are transactional sends.
- `sends` has a primary key (campaign, contact): a recipient cannot be planned twice. A campaign is looked up by name and status before creating or sending again.
- Interests are stored here, not as eight Brevo lists. Brevo gets three DaveNab lists (existing, weekly, customers) plus a list per batch.
- Own double opt-in (a button, so link scanners can't confirm). The form gives the same reply for every address.
- Admin uses its own password (secret `ADMIN_KEY`): the Academy's owner sign-in needs Academy code this work could not reach.
- The postal line is "Sydney, NSW, 2000" and the introduction email has no "why you're receiving this" line (owner, 2 Jan 2027).
- Quota day is the UTC date; Brevo's reported credits are the real limit. **Check after the first batch when Brevo resets.**

## Quota
DaveNab at most 200 a day. `available = min(200 - ours, account credits - unused part of ByDave's 100)`. Reservation is a single conditional UPDATE, so parallel runs cannot oversubscribe. Priority: confirmations/welcomes (10 held back), newsletter, course announcement, introduction.
ByDave's Gmail outreach tool counts its own sends against "300 combined"; those do not use Brevo credits.
Ramp by sending day: days 1-3: 25, 4-7: 50, 8-14: 100, 15-21: 150, then up to 190.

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

## Set-up, in order
1. On the Mac: `bash _tools/mail/deploy.sh` (asks for an admin password and the Brevo key).
2. Brevo: add and authenticate davenab.com; add sender Dave Nab <info@davenab.com>. Add only the records Brevo shows. **Do not change MX or the existing SPF record**; there must be one DMARC record (if one exists, keep it).
3. Admin page: Set up Brevo lists; import `content.json`; import the spreadsheet; Reconcile with Brevo; send a test and reply to it.
4. Merge the website pull request (sign-up forms), subscribe with your own address and test confirm, welcome, preferences, unsubscribe.
5. Owner approval, then Start introduction and Start newsletter.

Content: `python3 -I import_content.py <unzipped package> content.json`. Re-import is safe; sent editions are never changed.

## Pause, recover, roll back
- Pause one stream or "Emergency stop" on the admin page. Without the page: D1 console, `UPDATE settings SET value='off' WHERE key IN ('intro','news')`. Also suspend any queued campaign in Brevo.
- A batch not sent on its day is cancelled and its people stay eligible. Resume never repeats a sent batch.
- Roll back code: `npx wrangler rollback` (name davenab-mail). Remove entirely: delete the Worker's cron and custom domain. Revert the website pull request. Nothing else on davenab.com depends on it.
- Data removal: delete the row in `contacts` (the hashed suppression stays). Delete the uploaded spreadsheet from shared folders once imported.

## Reporting
`GET /report` with `Authorization: Bearer REPORT_TOKEN` returns totals only. website-intelligence-agent adds it to the daily email. Links carry `utm_source=email&utm_medium=email&utm_campaign=<id>`; the Academy stores that as `email/<id>` on accounts and payments (observed attribution, not estimated). Opens are not used.

## Course announcements
A newly opened course creates a draft only. Fill a Duet launch template, paste it on the admin page with a date; it goes to subscribers who ticked course news.

## Limits and follow-ups
- Brevo free plan: 300/day, "Sent with Brevo" footer, basic statistics, 2,000-contact automation cap (not used). Plain text of campaigns is generated by Brevo.
- More than about 190 newsletter subscribers means an edition goes out over several days. Options then: send over two days, or a paid plan (owner's decision).
- Turnstile is optional (secret `TURNSTILE_SECRET`, not wired into the page yet). Protection now: origin check, honeypot, 5 a minute per visitor, 30 confirmations a day, one per address per day.
- Unsubscribe "reason" survey from the copy pack is not built.
- Brevo's own unsubscribe link blocks the address across the whole Brevo account, ByDave included.

## Deferred (approved roadmap, do not build yet)
Free interactive lessons; grammar, vocabulary and IELTS readiness diagnostics; personalised recommendations; AI practice activities; behavioural marketing; referral programme.
