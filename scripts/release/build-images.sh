#!/usr/bin/env bash
set -euo pipefail
context=$(mktemp -d)
export DOCKILN_PORT=3198 SMOKE_ORIGIN=http://127.0.0.1:3198
# Build from tracked bytes only. Runner state and cloud credentials stay outside.
git archive "$GITHUB_SHA" | tar -x -C "$context"
for pair in api:base worker:worker renderer:cloud-renderer; do
  docker buildx build --platform linux/amd64 --target "${pair#*:}" --load --tag "dockiln-${pair%:*}:tested" "$context"
done
cat > "$context/images.yml" <<'YAML'
services:
  web:
    image: dockiln-api:tested
  worker:
    image: dockiln-worker:tested
  renderer:
    image: dockiln-renderer:tested
YAML
compose=(docker compose -p dockiln-release-test -f compose.yaml -f "$context/images.yml")
trap '"${compose[@]}" down --volumes; rm -rf "$context"' EXIT
"${compose[@]}" up --no-build --pull never -d
curl -fsS --retry 30 --retry-all-errors --retry-delay 1 "$SMOKE_ORIGIN/health"
node scripts/compose-smoke.mjs
