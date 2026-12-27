#!/usr/bin/env bash
# Rebuild the blog on the newest main and push it. Used by both blog workflows.
#   publish_posts.sh "<commit message>" [new-post-file.md]
# Retries when main moved in the meantime (the daily agent and Dave can publish at the same moment).
set -euo pipefail
MSG="$1"; NEW="${2:-}"
TMP=$(mktemp -d)
if [ -n "$NEW" ]; then cp "$NEW" "$TMP/post.md"; fi
git config user.name "Blog agent"
git config user.email "blog-agent@users.noreply.github.com"
for try in 1 2 3 4; do
  git fetch --quiet --depth=1 origin main
  git reset --quiet --hard FETCH_HEAD
  git clean -fdq _tools/blog/posts blog
  if [ -n "$NEW" ]; then cp "$TMP/post.md" "$NEW"; fi
  python3 _tools/build.py .
  git add -A _tools/blog/posts blog sitemap.xml index.html assets/img/blog
  if git diff --cached --quiet; then echo "Nothing new to publish."; exit 0; fi
  git commit --quiet -m "$MSG"
  if git push --quiet origin HEAD:main; then echo "Published."; exit 0; fi
  echo "main moved; trying again ($try)"; sleep $((try * 3))
done
echo "::error::Could not push to main after 4 tries."; exit 1
