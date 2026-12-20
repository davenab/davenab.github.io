# Deployment and rollback

Nothing here has been run against production. Production needs the owner's explicit approval.

## Staging (free tier) — prepared, not yet deployed
Created 20 Dec 2026 and empty: D1 `davenab-academy-staging` (Oceania) and R2 `davenab-academy-staging-files`.
Deploying from Claude's cloud session would mean sending the whole program through the chat on every deploy, so it
is done from the owner's Mac (or CI) instead, which uses no Claude tokens:
```bash
cd _tools/academy && npm install
npx wrangler login                                  # once, opens the browser
npx wrangler secret put DEV_SEED_KEY --env staging  # any long random text
npm run deploy:staging                              # applies migrations, deploys davenab-academy-staging.<subdomain>.workers.dev
DEV_SEED_KEY=<same text> node scripts/seed.mjs https://davenab-academy-staging.davod-naserbakht.workers.dev
```
Optional for test-mode billing: `wrangler secret put STRIPE_SECRET_KEY --env staging` (sk_test_…) and
`STRIPE_WEBHOOK_SECRET`, create a test product + price in Stripe, then set `products.stripe_price_id` and
`status = 'active'` for the product (Admin API or D1 console).

## Production (proposed procedure, needs approval)
1. Decide the address (proposed `academy.davenab.com`, a Worker custom domain; it does not touch the apex/www records).
2. Add `[env.production]` to `wrangler.toml` with `ENVIRONMENT = "production"`, `DEMO_LOGIN = "off"`, new D1
   `davenab-academy` and R2 `davenab-academy-files`. Never reuse staging data.
3. Connect email (Resend or Cloudflare Email Service) so verification and reset emails are delivered.
4. Review and publish terms and privacy policy (legal review), then set `TERMS_VERSION` in `src/routes/account.js`.
5. `npm test` must pass; deploy; create the owner's admin account by signing up, then
   `INSERT INTO user_roles (user_id, role) VALUES ('<id>', 'admin')` in the D1 console.
6. Import the course, preview, publish. Billing stays test mode until the owner approves live prices.

## Rollback
- Code: `wrangler rollback --env <env>` returns to the previous Worker version (or redeploy an earlier commit).
- Data: export before migrations (`wrangler d1 export … --remote`). D1 Time Travel can restore a database to a point in the last 30 days (`wrangler d1 time-travel restore`).
- Whole project: the live site doesn't depend on any of this. Deleting the branch `academy-dev`, the Worker, the D1 database and the R2 bucket removes it completely.
