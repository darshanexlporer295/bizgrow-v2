#!/usr/bin/env bash
# One build command for the BizGrow repo: regenerates the generated files, rebuilds the single-file demo
# bundle, then runs the offline tests. No deploy, no network calls, no secrets needed.
# Usage (from the repo root):  bash scripts/build.sh     or     npm run build
# Needs: Node.js 20 or newer (tested on Node 22). Git is optional; it is only used to report drift at the end.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Node.js 20 or newer is needed (found $(node -v))." >&2
  exit 1
fi

echo "== 1/4 Generate public pages, sitemap, robots.txt, llms.txt, facts.txt (scripts/seo)"
node scripts/seo/build-seo.mjs

echo "== 2/4 Rebuild the single-file demo bundle v2/dist/bizgrow-v2.html"
node scripts/build-dist.cjs v2 v2/dist/bizgrow-v2.html

echo "== 3/4 SEO tests (tests/seo)"
node --test tests/seo/seo.test.mjs

echo "== 4/4 Public routes smoke test (tests/public-routes-smoke.mjs)"
node tests/public-routes-smoke.mjs

if git -C "$ROOT" rev-parse --git-dir >/dev/null 2>&1; then
  DRIFT="$(git -C "$ROOT" status --porcelain -- v2 | grep -E 'llms.txt|facts.txt|sitemap.xml|robots.txt|404.html|index.html|dist/' || true)"
  if [ -n "$DRIFT" ]; then
    echo "Generated files changed by this build (commit them if the change is intended):"
    echo "$DRIFT"
  else
    echo "Generated files match the committed copies."
  fi
fi
echo "BUILD OK"
