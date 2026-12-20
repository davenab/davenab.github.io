# Handover for independent review (Codex)

- **Repository:** `davenab/davenab.github.io` (public) · **branch:** `academy-dev` · **base:** `main` at `76182fc` (untouched)
- **Commits:** `8f26f2b` (platform, tests), `9c78ef9` (UI smoke test, staging config, docs), plus the docs commit that adds this file.
- **Changed files:** only under `_tools/academy/` (46+ files). `git diff --name-only 76182fc academy-dev | grep -v ^_tools/academy/` prints nothing.
- **Architecture:** docs/ARCHITECTURE.md. **Migrations:** `migrations/0001_init.sql`, docs/MIGRATIONS.md.

## Reproduce
```bash
git clone -b academy-dev https://github.com/davenab/davenab.github.io && cd davenab.github.io/_tools/academy
npm install            # wrangler 3, pdf-lib, jsdom (dev)
npm test               # 17 API acceptance tests + UI smoke test against a fresh local D1/R2
npm run dev & npm run seed   # manual testing at http://127.0.0.1:8787 with demo personas
```
Last result (20 Dec 2026): 17/17 tests pass; UI smoke test opens 37 pages as visitor, subscribed, free and admin with no errors.

## Please look hardest at (security-sensitive)
1. `src/lib/auth.js` — password hashing, session cookies, CSRF check, role permissions.
2. `src/lib/access.js` + every `lessonById`/`activityCtx` call in `src/routes/learn.js` — entitlement checks.
3. `src/lib/content.js` `publicActivity()` — answer keys must never leave the server.
4. `src/lib/billing.js` — Stripe signature verification, idempotency, entitlement sync; live-mode guards.
5. `src/routes/admin.js` — permission per route, audit logging, deletion cascade.
6. `public/app.js` `html`/`md` helpers — output escaping; highlight offset mapping (`offsetIn`, `passageHtml`).
7. `src/routes/account.js` `demoLogin` and `src/routes/dev.js` — must be impossible in production.

## Known limitations / unresolved
See docs/REPORT.md "Remaining work" and docs/SECURITY.md "Known gaps". Not tested in a real browser or with a screen
reader; staging not deployed; no screenshots (no browser was available in the build environment).

## Proposed deployment
docs/DEPLOY.md. No credentials are included anywhere in this package.
