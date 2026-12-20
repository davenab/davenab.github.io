# Environment configuration

| Name | Kind | Where | Meaning |
|---|---|---|---|
| `ENVIRONMENT` | var | wrangler.toml | `development`, `staging` or `production`. Production disables seed, demo sign-in, outbox and demo content. |
| `DEMO_LOGIN` | var | wrangler.toml | `on` shows passwordless demo personas (never works in production or for non-demo accounts). |
| `EMAIL_PROVIDER` | var | wrangler.toml | `none` (outbox only) or `resend`. |
| `EMAIL_FROM` | var | wrangler.toml | e.g. `DaveNab Academy <academy@davenab.com>` (domain must be verified with the provider). |
| `PBKDF2_ITERATIONS` | var | optional | default 100000 (Workers maximum). |
| `ASSET_BASE` | var | staging only | Serve portal files from a pinned commit instead of bundling (ignored in production). |
| `BILLING_LIVE` | var | production only | must be `approved` before live Stripe keys or live events are accepted. |
| `DB` | D1 binding | wrangler.toml | database |
| `FILES` | R2 binding | wrangler.toml | private files |
| `DEV_SEED_KEY` | secret | staging | required to run the seed on staging |
| `STRIPE_SECRET_KEY` | secret | staging/prod | `sk_test_…` until live billing is approved |
| `STRIPE_WEBHOOK_SECRET` | secret | staging/prod | `whsec_…` of the webhook endpoint `/api/stripe/webhook` |
| `RESEND_API_KEY` | secret | optional | email delivery |
| `TURNSTILE_SECRET` | secret | optional | bot check on sign-up and reset (front end widget still to be added; see REPORT) |

Local development: put secrets in `.dev.vars` (git-ignored). Never commit secrets.
Stripe webhook events to enable: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`.
