# Handover for independent review (Codex)

- **Repository:** `davenab/davenab.github.io` (public) · **branch to review:** `academy-audit` (from `academy-dev`) · **base:** `main` at `76182fc` (untouched; do not merge)
- **History:** `academy-dev` = `8f26f2b` (platform, tests), `9c78ef9` (UI smoke test, staging config, docs), `dd245b5` (docs). `academy-audit` adds the audit fixes `da5eff9` to `5edc4e0`, `7b4077d` (placeholder test video for seeding), `a3406dd` (layout and usability), `21e56a5` (PDF library in the staging build) and `321ab32` (round 2 security and performance fixes), plus this file.
- **Changed files:** only under `_tools/academy/`. Check with `git diff --name-only 76182fc academy-audit | grep -v ^_tools/academy/` (prints nothing).
- **Architecture:** docs/ARCHITECTURE.md. **Migrations:** `migrations/0001_init.sql`, `migrations/0002_audit_fixes.sql`, docs/MIGRATIONS.md.
- **Staging:** deployed from `321ab32` on 20 Dec 2026 (bundle `deploy/staging-worker.js`, SHA-256 checked before upload), behind Cloudflare Access and a server-side gate. Access details are kept outside this public repository.

## Reproduce
```bash
git clone -b academy-audit https://github.com/davenab/davenab.github.io && cd davenab.github.io/_tools/academy
npm ci                 # wrangler 3, pdf-lib, jsdom (dev); package-lock.json is committed
npm test               # 41 node tests + UI smoke test against a fresh local D1/R2
npm run dev & npm run seed   # manual testing at http://127.0.0.1:8787 with demo personas
node scripts/build-staging.mjs   # staging bundle (page files served from a pinned commit)
```
Last result (20 Dec 2026, commit 321ab32): 41/41 pass (19 acceptance + 10 security API + 12 unit; 41 distinct test names), UI smoke test passes.

## Please look hardest at (security-sensitive)
1. `src/index.js` `envGuard`: environment gate (production; development on the local machine only; staging needs Access or the staging secret).
2. `src/lib/access-jwt.js`: Access token verification (RS256, audience, issuer, expiry).
3. `src/lib/auth.js`: password hashing, session lifetime cap, CSRF check, staff roles locked until two-step sign-in.
4. `src/routes/account.js`: two-step sign-in, recovery codes, demo sign-in (never in production).
5. `src/lib/access.js` and `src/routes/learn.js`: entitlement and publish-state checks, including `media()` (a student only gets files used by a published lesson in a published module) and `downloadResource()` (PDF watermark fails closed with a 503).
9. `src/routes/account.js` `confirmEmailChange`: signs out all sessions and cancels open links.
10. `src/index.js` tester entry (`/__staging`): key only in a POST body, cookie tied to the key.
6. `src/lib/content.js` `publicActivity()`: allow-list; answer keys must never leave the server.
7. `src/lib/billing.js`: Stripe signature, idempotency, event ordering; live-mode guards.
8. `public/app.js` `html`/`md` helpers: output escaping; highlight offsets.

## Known limitations
- Student flow tested in a real browser at 1440, 768 and 500 px (round 1); round 2 fixes not yet seen in a browser on staging. No screen-reader test; phone widths below 500 px not verified.
- Sign-in hashing, lesson pages (9 to 15 ms) and PDF watermarking (11 to 50 ms) exceed or sit at the Workers Free 10 ms CPU limit; Workers Paid recommended, owner decision pending (do not lower the iteration count).
- Admin pages and real password sign-in not browser-tested by the auditor (owner checklists in the staging notes).
- Course content in this repo is sample material only. Real course files stay outside Git.

## Not authorised without the owner
Production deployment, merging into `main`, repository creation or visibility changes, live billing, live email, DNS changes, paid plans. No credentials are included anywhere in this package.
