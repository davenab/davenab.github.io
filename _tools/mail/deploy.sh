#!/usr/bin/env bash
# Deploys davenab-mail to Cloudflare from Dave's Mac. Safe to run again. Nothing is sent: both campaigns start off.
set -euo pipefail
cd "$(dirname "$0")"
CFG=.wrangler.deploy.toml
trap 'rm -f "$CFG"' EXIT
wr() { npx --yes wrangler@4 "$@"; }
[ -z "$(git status --porcelain)" ] || { echo "Stopped: there are uncommitted changes in this folder. Commit or move them first."; exit 1; }
git fetch -q origin main
git merge-base --is-ancestor origin/main HEAD || { echo "Stopped: this branch is behind main. Run: git merge origin/main"; exit 1; }
dbid() { wr d1 list --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).find(x=>x.name==="davenab-mail")||{}).uuid||""))'; }

wr whoami >/dev/null 2>&1 || wr login
node test.mjs
ID=$(dbid)
[ -n "$ID" ] || { wr d1 create davenab-mail --location oc; ID=$(dbid); }
sed "s/REPLACE_WITH_D1_ID/$ID/" wrangler.toml > "$CFG"
wr d1 execute davenab-mail --remote --yes -c "$CFG" --file=schema.sql
wr deploy -c "$CFG"

have() { wr secret list -c "$CFG" | grep -q "\"$1\""; }
have TOKEN_SECRET || openssl rand -hex 32 | wr secret put TOKEN_SECRET -c "$CFG"
if ! have REPORT_TOKEN; then
  T=$(openssl rand -hex 32); printf %s "$T" | wr secret put REPORT_TOKEN -c "$CFG"
  if command -v gh >/dev/null && printf %s "$T" | gh secret set MAIL_REPORT_TOKEN -R davenab/website-intelligence-agent; then echo "Report token stored in GitHub"; else echo "Add MAIL_REPORT_TOKEN to website-intelligence-agent by hand (delete REPORT_TOKEN in Cloudflare and re-run)"; fi
fi
have TURNSTILE_SITEKEY || { echo "Paste the Turnstile SITE key (Cloudflare > Turnstile)"; wr secret put TURNSTILE_SITEKEY -c "$CFG"; }
have TURNSTILE_SECRET || { echo "Paste the Turnstile SECRET key"; wr secret put TURNSTILE_SECRET -c "$CFG"; }
have ADMIN_KEY || { echo "Choose an admin password (12+ characters). You will type it at https://news.davenab.com/admin"; wr secret put ADMIN_KEY -c "$CFG"; }
have BREVO_API_KEY || { echo "Paste the Brevo API key (Brevo > SMTP & API > API keys). It goes straight to Cloudflare."; wr secret put BREVO_API_KEY -c "$CFG"; }
echo "Done: https://news.davenab.com/admin (user name: dave)"
