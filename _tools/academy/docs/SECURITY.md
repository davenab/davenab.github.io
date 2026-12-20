# Security review (self-review, 20 Dec 2026 — not an independent audit)

| Risk | Protection | Tested |
|---|---|---|
| Broken access control / IDOR | Every route checks session + permission/entitlement on the server; private rows are always filtered by `user_id`; other students' items return 404 | yes (tests 3, 4, 5, 16, 17) |
| Answer-key leakage | `publicActivity()` strips `answer`, `accept`, `explanation`, matching keys | yes (test 4) |
| XSS | Front end escapes every value (`html` template); Markdown renderer escapes first, allows https links only; CSP `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'` | escaping by design; CSP header tested |
| SQL injection | All SQL uses bound parameters; the one dynamic table name comes from a fixed map | by review |
| CSRF | SameSite=Lax cookies + required `X-DNA` header + Origin check on every state-changing request | yes |
| Session abuse | 256-bit random tokens, only SHA-256 stored, HttpOnly + Secure + `__Host-` prefix, 14-day sliding expiry, all sessions revoked on password reset/deletion, others on password change | partly (reset revokes) |
| Account enumeration | Same responses for register/forgot whether or not the email exists; dummy hash on unknown login | yes |
| Brute force | D1 fixed-window limits: login 8/15 min per email and 30 per IP; registration, reset, notes, answers, progress also limited; optional Turnstile | yes (login) |
| Passwords | PBKDF2-SHA256, 100k iterations, 16-byte salt; minimum 10 chars, common-password check | yes |
| Unauthorised downloads | Files only through the Worker after an access check; `private, no-store`; no public bucket URLs; optional PDF watermark with the student's email | yes |
| Webhook spoofing / replay | Stripe HMAC-SHA256 signature, 5-minute tolerance, timing-safe compare, idempotent by event id; live events ignored unless approved | yes (test 19) |
| Secrets | None in Git; `.dev.vars` ignored; secrets via `wrangler secret` | by review |
| Admin actions | Audit log for grants, revokes, status, content changes, imports, student views, deletions | yes (test 11) |
| IP privacy | Rate-limit keys use a hash of the IP; raw IPs are never stored; Worker logs off | by review |

## Known gaps
- PBKDF2 at 100k iterations may exceed the Workers **free** plan's 10 ms CPU limit per request at sign-up/sign-in
  (works locally; needs checking on staging). If it does, Workers Paid (US$5/month) removes the limit.
- `style-src 'unsafe-inline'` is allowed (progress bars and the split pane set inline styles).
- No multi-factor sign-in for admin accounts yet (recommended before production).
- Turnstile is checked on the server when configured, but the widget isn't added to the forms yet.
- Rate limits are per Worker database (fine for this scale; not a DDoS defence — Cloudflare's network handles that).
- Legal compliance (Australian Privacy Act, APPs, Spam Act) has **not** been reviewed. Data export and deletion exist to support it.
