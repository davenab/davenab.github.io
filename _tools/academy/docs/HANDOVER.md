# Handover for independent review (Codex)

- **Repository:** `davenab/davenab.github.io` (public) · **branch to review:** `academy-audit` (from `academy-dev`) · **base:** `main` at `76182fc` (untouched; do not merge)
- **History:** `academy-dev` = `8f26f2b` (platform, tests), `9c78ef9` (UI smoke test, staging config, docs), `dd245b5` (docs). `academy-audit` adds the audit fixes `da5eff9` to `5edc4e0`, `7b4077d` (placeholder test video for seeding) and this file.
- **Changed files:** only under `_tools/academy/`. Check with `git diff --name-only 76182fc academy-audit | grep -v ^_tools/academy/` (prints nothing).
- **Architecture:** docs/ARCHITECTURE.md. **Migrations:** `migrations/0001_init.sql`, `migrations/0002_audit_fixes.sql`, docs/MIGRATIONS.md.
- **Staging:** deployed from `5edc4e0` on 20 Dec 2026, behind Cloudflare Access and a server-side gate. Access details are kept outside this public repository.

## Reproduce
```bash
git clone -b academy-audit https://github.com/davenab/davenab.github.io && cd davenab.github.io/_tools/academy
npm ci                 # wrangler 3, pdf-lib, jsdom (dev); package-lock.json is committed
npm test               # 37 node tests + UI smoke test against a fresh local D1/R2
npm run dev & npm run seed   # manual testing at http://127.0.0.1:8787 with demo personas
node scripts/build-staging.mjs   # staging bundle (page files served from a pinned commit)
```
Last result (20 Dec 2026, commit 5edc4e0): 37/37 pass (17 original + 10 unit + 10 API), UI smoke test passes (35 pages).

## Please look hardest at (security-sensitive)
1. `src/index.js` `envGuard`: environment gate (production; development on the local machine only; staging needs Access or the staging secret).
2. `src/lib/access-jwt.js`: Access token verification (RS256, audience, issuer, expiry).
3. `src/lib/auth.js`: password hashing, session lifetime cap, CSRF check, staff roles locked until two-step sign-in.
4. `src/routes/account.js`: two-step sign-in, recovery codes, demo sign-in (never in production).
5. `src/lib/access.js` and `src/routes/learn.js`: entitlement and publish-state checks.
6. `src/lib/content.js` `publicActivity()`: allow-list; answer keys must never leave the server.
7. `src/lib/billing.js`: Stripe signature, idempotency, event ordering; live-mode guards.
8. `public/app.js` `html`/`md` helpers: output escaping; highlight offsets.

## Known limitations
- Not yet tested in a real browser or with a screen reader; phone widths not verified.
- Sign-in hashing cost may exceed the Workers Free CPU limit; owner decision pending (do not lower the iteration count).
- The session cap has no dedicated test.
- Course content in this repo is sample material only. Real course files stay outside Git.

## Not authorised without the owner
Production deployment, merging into `main`, repository creation or visibility changes, live billing, live email, DNS changes, paid plans. No credentials are included anywhere in this package.
