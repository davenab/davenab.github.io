#!/usr/bin/env bash
# Fresh local database, seed, run every test, stop the dev server.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
rm -rf .wrangler/state
node scripts/build-assets.mjs
npx wrangler d1 migrations apply davenab-academy-dev --local >/dev/null
npx wrangler dev --local --port 8787 > /tmp/academy-dev.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8787/api/me >/dev/null && break; sleep 0.5; done
node scripts/seed.mjs http://127.0.0.1:8787 >/dev/null
BASE=http://127.0.0.1:8787 STRIPE_WEBHOOK_SECRET=whsec_local_test_only node --test --test-concurrency=1 tests/*.test.mjs
BASE=http://127.0.0.1:8787 node tests/ui-smoke.mjs
