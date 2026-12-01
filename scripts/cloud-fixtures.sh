#!/usr/bin/env bash
# Disposable loopback-only persistence fixtures. No cloud credentials required.
set -euo pipefail
prefix="dockiln-check-$$"
workdir=$(mktemp -d)
cleanup() {
  docker rm -f "$prefix-pg" "$prefix-gcs" >/dev/null 2>&1 || true
  rm -rf "$workdir"
}
trap cleanup EXIT
docker run --rm -d --name "$prefix-pg" -p 127.0.0.1::5432 -e POSTGRES_DB=dockiln -e POSTGRES_PASSWORD=fixture postgres:18-alpine >/dev/null
docker run --rm -d --name "$prefix-gcs" -p 127.0.0.1::4443 fsouza/fake-gcs-server:1.54.0 -scheme http -backend memory >/dev/null
pg_port=$(docker port "$prefix-pg" 5432/tcp)
gcs_port=$(docker port "$prefix-gcs" 4443/tcp)
export DATABASE_URL="postgresql://postgres:fixture@$pg_port/dockiln"
export DOCKILN_LOCAL_GCS="http://$gcs_port"
export GCS_BUCKET=dockiln-fixtures RENDER_GUARD="$workdir/no-network"
for _ in {1..60}; do
  if docker exec "$prefix-pg" pg_isready -h 127.0.0.1 -U postgres -q && curl -fsS "$DOCKILN_LOCAL_GCS/storage/v1/b" >/dev/null; then break; fi
  sleep 1
done
curl -fsS -X POST -H 'Content-Type: application/json' -d '{"name":"dockiln-fixtures"}' "$DOCKILN_LOCAL_GCS/storage/v1/b?project=dockiln-fixture" >/dev/null
cc -Wall -Werror -O2 -static cloud/no-network.c -o "$RENDER_GUARD"
"$RENDER_GUARD" --check
node --test scripts/cloud-acceptance.mjs
# Run the identity migration and browser callback suite on a separate empty database.
docker exec "$prefix-pg" createdb -U postgres dockiln_auth_fixture
DOCKILN_AUTH_TEST_DATABASE_URL="postgresql://postgres:fixture@$pg_port/dockiln_auth_fixture" node --test test/managed-auth.test.mjs
