#!/usr/bin/env bash
# Fresh local database, seed, run every test, stop the dev server.
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
rm -rf .wrangler/state
# The webhook test needs the local test secret inside the Worker too (a clean checkout has no .dev.vars).
[ -f .dev.vars ] || printf 'STRIPE_WEBHOOK_SECRET=whsec_local_test_only\n' > .dev.vars
# The spaced-repetition tests move the clock with a request header, which only local development honours.
grep -q '^TEST_CLOCK=' .dev.vars || printf 'TEST_CLOCK=on\n' >> .dev.vars
node scripts/build-assets.mjs
npx wrangler d1 migrations apply davenab-academy-dev --local >/dev/null
setsid npx wrangler dev --local --port 8787 > /tmp/academy-dev.log 2>&1 &
PID=$!
# Stop the whole process group (wrangler starts workerd as a child that a plain kill leaves running on :8787).
cleanup() { set +e; kill -- -"$PID" 2>/dev/null; kill "$PID" 2>/dev/null; pkill -f "node_modules/@cloudflare/workerd-linux-64/bin/workerd serve" 2>/dev/null; return 0; }
trap cleanup EXIT
for i in $(seq 1 40); do curl -sf http://127.0.0.1:8787/api/me >/dev/null && break; sleep 0.5; done
node scripts/seed.mjs http://127.0.0.1:8787 >/dev/null
BASE=http://127.0.0.1:8787 STRIPE_WEBHOOK_SECRET=whsec_local_test_only node --test --test-concurrency=1 tests/*.test.mjs
BASE=http://127.0.0.1:8787 node tests/ui-smoke.mjs
exit 0
