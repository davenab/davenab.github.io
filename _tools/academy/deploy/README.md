# Staging bundle

`staging-worker.js` is the built staging Worker (`node scripts/build-staging.mjs`), committed so a staging
upload can fetch the exact bytes at a pinned commit and check their SHA-256. It holds no secrets: every secret
is a Worker secret in Cloudflare. Not used in production. Rebuild and recommit whenever `src/` changes.
