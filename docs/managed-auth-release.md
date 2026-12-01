# Homepage, parity backend and managed sign-in release

Use the existing Vercel and Google projects and Neon production branch. The build needs Node 24. This runbook assumes Bash and the owner's authenticated local tools. Production promotion requires service access. The code and local fixture results alone do not establish that provider consent, SMTP or production migrations have passed.

## Source and production baseline

Fetch both branches before choosing an immutable release. Use the tested application commit from the release report. Build from a clean detached worktree. If the branch has advanced, preserve the new commits and verify the combined build before promotion.

```bash
git fetch origin codex/build-dockiln codex/brand-release
git worktree add --detach ../dockiln-release "$RELEASE_SHA"
cd ../dockiln-release
test "$(git rev-parse HEAD)" = "$RELEASE_SHA"
export PROJECT=dockiln-ayuse-20261201 REGION=europe-west2
export BUCKET=dockiln-848369635236-outputs-europe-west2
export APP_ORIGIN=https://dockiln.vercel.app
export DOCKILN_API_ORIGIN=https://dockiln-api-byomjs5bua-nw.a.run.app
export REV="$(git rev-parse HEAD)" SHORT="$(git rev-parse --short=9 HEAD)"
export REGISTRY="$REGION-docker.pkg.dev/$PROJECT/dockiln"
run=(gcloud run services --project="$PROJECT" --region="$REGION")
queue=(gcloud tasks queues --project="$PROJECT" --location="$REGION")
scheduler=(gcloud scheduler jobs --project="$PROJECT" --location="$REGION")
```

The known branding-only release is `672480f`, Vercel `dpl_3a237H1p2a7qijeK5UUrLZsoEofK`. Verify the current alias and capture the **actual** deployment URL and each service's traffic before cutover. Use an operator-owned encrypted location outside Git for the backup and metadata. Service exports can contain sensitive environment values.

```bash
set -euo pipefail
umask 077
: "${BACKUP_DIR:?Select a private directory on encrypted storage}"
mkdir -p "$BACKUP_DIR"
vercel inspect "$APP_ORIGIN" --scope ayuses-projects > "$BACKUP_DIR/vercel-before.txt"
for name in api worker renderer; do
  "${run[@]}" describe "dockiln-$name" --format=json > "$BACKUP_DIR/$name.json"
  jq -er '[.status.traffic[] | select(.percent == 100) | .revisionName] | select(length == 1) | .[0]' "$BACKUP_DIR/$name.json" > "$BACKUP_DIR/$name.before"
done
"${queue[@]}" describe dockiln-render --format=json > "$BACKUP_DIR/queue.json"
"${scheduler[@]}" describe dockiln-recover --format=json > "$BACKUP_DIR/scheduler.json"
```

If traffic is split, retain the existing percentages and prepare explicit rollback selectors for **all** serving revisions. Record revision image digests and pinned secret version references privately. Confirm zero minimum instances, service accounts, private worker and renderer, CPU/memory/concurrency limits, queue settings and the existing monthly budget. Preserve the database, encryption and gateway secrets. The API and worker must use the same existing encryption key.

## Configure Neon once through the owner's consoles

Select project `small-sunset-51983397`, branch `br-super-firefly-bjqdik8o`, database `dockiln`. In **Settings → Better Auth**, inspect the current provider. Enable Managed Better Auth on the intended branch. Stop if another auth provider is already active and needs a separate migration. Copy the exact branch Auth URL into the server-side operator variable `NEON_AUTH_BASE_URL`. Branch endpoints are part of the identity mapping. Keep the production issuer stable.

1. Set the application name to DocKiln. Add exactly `https://dockiln.vercel.app` as the production trusted origin and disable localhost. Use a separate test branch and test origins for staging.
2. Enable email/password, required verification with **links**, and session revocation on password reset. Configure the already authorized SMTP sender with its verified sending domain and TLS. Send verification, resend and reset messages to an operator-owned inbox. Confirm their delivery, sender, links and expiry.
3. In Google Cloud Console, select the DocKiln-owned web OAuth client, configure its consent screen for production and register `$NEON_AUTH_BASE_URL/callback/google`. In the DocKiln-owned GitHub OAuth app, register `$NEON_AUTH_BASE_URL/callback/github`. Set the app homepage to the production site. Configure both client IDs and secrets **in Neon**. Keep verification of provider email ownership enabled. Use only the identity/email scopes needed to sign in.
4. The provider returns to Neon. Neon then returns the browser to `https://dockiln.vercel.app/auth/callback`. Verification uses the same application route, and password reset returns to `https://dockiln.vercel.app/reset-password`. Verify each provider independently before listing it in `NEON_AUTH_PROVIDERS`. Shared Google credentials are for development.
5. Bind a private random cookie-signing secret of at least 32 characters to the API service only. Use a versioned Secret Manager reference; for example, `NEON_COOKIE_REF=dockiln-neon-auth-cookie:1`. Add secret-level access for the existing API service identity only if a new secret is needed. Keep OAuth secrets and SMTP credentials in Neon. Never put these values in a Vite variable, deployment log, or Git.

The Neon pricing page reviewed for this build lists 60,000 monthly active users per Free project. Confirm the existing project's plan, remaining quotas, SMTP allowance, registry/storage and build costs before starting. Keep the existing USD 10/month target. A billing alert is a notification and actual spend depends on usage. No plan change is required by this code. [Neon pricing](https://neon.com/pricing) · [Managed Auth](https://neon.com/docs/auth/overview) · [OAuth setup](https://neon.com/docs/auth/guides/setup-oauth) · [Production checklist](https://neon.com/docs/auth/production-checklist)

### Existing accounts

Migration 007 adds only `managed_identities`, keyed by the Neon branch URL and verified subject, with one binding per tenant. The authenticated API checks the provider's current server-side session on each managed request. Email collisions require the original workspace password. Mapping, provisioning and invalidation of previous DocKiln sessions occur in a single transaction. Keys retain their IDs and hashes. Unlinked users can use `/legacy-login`. New signups use Managed Better Auth once enabled.

The legacy Node scrypt hashes and Better Auth hashes have different parameters and normalization. The Neon create-user API reviewed for this build exposes email and name with no hash-import field. Do not copy hashes or insert directly into the managed schema. An existing user who has lost the legacy password needs operator-assisted ownership verification. Email access or an API key alone is insufficient to reclaim that tenant. After any account has been linked, keep its managed sign-in operational through later releases.

## Build both release targets before maintenance

```bash
npm ci
npm run lint
npm run typecheck
npm run build:vercel
npm test
npm run test:cloud
node scripts/contrast.mjs
bash scripts/cloud-run.sh images
for name in api worker renderer; do
  digest=$(gcloud artifacts docker images describe "$REGISTRY/$name:$REV" --project="$PROJECT" --format='value(image_summary.digest)')
  [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
  echo "$REGISTRY/$name@$digest" > "$BACKUP_DIR/$name.candidate"
done
vercel link --yes --project dockiln --scope ayuses-projects
vercel deploy --prod --skip-domain --scope ayuses-projects
```

Record the new Vercel deployment URL and ID as `UI_CANDIDATE`. Inspect it with `vercel inspect "$UI_CANDIDATE" --scope ayuses-projects`. Confirm the production secret bindings are already present. Keep the canonical alias on the current build during staging. Use the full gateway from this revision. The new backend emits `brandHead` itself. The separate brand-release response injection is obsolete with this candidate.

## Quiesce and capture consistent backups

The new maintenance entry point returns HTTP 503 with Retry-After. It opens no database connection. The service update commands preserve existing IAM, scaling, service accounts, env and secret bindings. The original provisioning and full-service deployment commands replace some configuration and should not be used for this update.

```bash
"${run[@]}" update dockiln-api --image="$(cat "$BACKUP_DIR/api.candidate")" \
  --command=node --args=scripts/maintenance-api.mjs --revision-suffix="hold-$SHORT" --no-traffic
"${run[@]}" update-traffic dockiln-api --to-revisions="dockiln-api-hold-$SHORT=100"
curl -sS -o /dev/null -w '%{http_code}\n' "$APP_ORIGIN/health"
```

Require 503 at the gateway. Let in-flight admissions exit and keep the old worker/renderer available while queued document jobs finish. Inspect `SELECT status,count(*) FROM jobs GROUP BY status` using the existing owner connection. Resolve remaining queued/running jobs or record and rehearse their recovery. Pause the hourly scheduler and queue, allow in-flight dispatches to finish, and verify writes have stopped. Preserve pending webhook deliveries, leases and queued task payloads for resumption.

```bash
"${scheduler[@]}" pause dockiln-recover
"${queue[@]}" pause dockiln-render
: "${PGSERVICE:?Select the secure existing owner connection to dockiln}"
pg_dump --format=custom --schema=public --no-owner --file="$BACKUP_DIR/application.dump"
pg_restore --list "$BACKUP_DIR/application.dump" > "$BACKUP_DIR/archive.list"
gcloud storage rsync "gs://$BUCKET" "$BACKUP_DIR/objects" --recursive
gcloud storage ls --recursive --long "gs://$BUCKET" > "$BACKUP_DIR/object-inventory.txt"
psql -XAtc 'select name from migrations order by name' > "$BACKUP_DIR/migrations.before"
```

Record tenant/key/template/version/job counts, enabled-key state where available, usage groupings and restore timestamp. Compare the object inventory with the backup, including sizes and checksums. Rehearse restoring the dump to an **empty isolated** PostgreSQL database on authorized encrypted storage and verify representative records and file checksums. Confirm the tested restore target, previous service revisions, credentials, and object recovery path before changing production. Keep managed provider configuration and the `neon_auth` schema separate from this application restore. Respect any customer retention requirements for backup handling.

## Apply and inspect migrations

`DATABASE_URL` in this step must be the direct owner connection to the **same database** selected via `PGSERVICE`; obtain it from the existing secure operator environment. Cloud Run keeps its pinned, restricted runtime URL and `DB_AUTO_MIGRATE=false`.

```bash
: "${DATABASE_URL:?Bind the direct migration credential in the secure operator environment}"
DB_AUTO_MIGRATE=true npm run migrate
psql -X -v ON_ERROR_STOP=1 <<'SQL'
SELECT name FROM migrations ORDER BY name;
GRANT SELECT, INSERT, UPDATE, DELETE ON request_logs, billing_customers, staged_outputs TO dockiln_runtime;
GRANT SELECT, INSERT ON managed_identities TO dockiln_runtime;
SELECT has_table_privilege('dockiln_runtime','migrations','INSERT') AS unexpected_migration_write;
SQL
```

Require migrations 001–007 and false for `unexpected_migration_write`. Check the new key enabled default, tenant/template/job counts, original quota accounting and that installed credentials can still access existing files. The new table grants are limited to the application schema. No writes to Neon-managed identity tables are required.

## Stage all three Cloud Run revisions

```bash
: "${NEON_COOKIE_REF:?Select a numeric Secret Manager version for the API cookie key}"
: "${NEON_AUTH_BASE_URL:?Copy the verified production branch auth URL}"
: "${NEON_AUTH_PROVIDERS:?Use the comma-separated owned providers verified in rehearsal}"
"${run[@]}" update dockiln-renderer --image="$(cat "$BACKUP_DIR/renderer.candidate")" \
  --revision-suffix="r$SHORT" --no-traffic
"${run[@]}" update dockiln-worker --image="$(cat "$BACKUP_DIR/worker.candidate")" \
  --command=node --args=cloud/task-worker.mjs --revision-suffix="r$SHORT" --no-traffic
"${run[@]}" update dockiln-api --image="$(cat "$BACKUP_DIR/api.candidate")" \
  --command=node --args=server.mjs --revision-suffix="r$SHORT" --no-traffic --tag="check-$SHORT" \
  --update-env-vars="^|^NEON_AUTH_BASE_URL=$NEON_AUTH_BASE_URL|NEON_AUTH_PROVIDERS=$NEON_AUTH_PROVIDERS" \
  --update-secrets="NEON_AUTH_COOKIE_SECRET=$NEON_COOKIE_REF"
```

Verify readiness, image digests, zero minimum, maximum two instances, private worker/renderer and unchanged service audiences. Keep dynamic rendering off. Compare the sanitized pre/post configuration and pinned existing database, encryption and gateway secret versions. Probe the tagged candidate API health with the existing gateway credential from the trusted operator client, without logging headers. Verify its auth configuration shows exactly the intended providers.

```bash
"${run[@]}" update-traffic dockiln-renderer --to-revisions="dockiln-renderer-r$SHORT=100"
"${run[@]}" update-traffic dockiln-worker --to-revisions="dockiln-worker-r$SHORT=100"
vercel promote "$UI_CANDIDATE" --scope ayuses-projects
"${run[@]}" update-traffic dockiln-api --to-revisions="dockiln-api-r$SHORT=100"
"${queue[@]}" resume dockiln-render
"${scheduler[@]}" resume dockiln-recover
```

Keep deployment records with the release SHA, Vercel ID, image digests, all serving revision names, migration set, gateway health and fixture job IDs. If the queue or scheduler was intentionally paused before this release, preserve that state and coordinate acceptance separately.

## Production acceptance and rollback

At the canonical hostname verify home, template/gallery links, the three copyable examples, limits, legal pages, docs, and light/dark/mobile layout. With authorized disposable accounts, complete real Google and GitHub consent and cancellation. Register, verify/resend, restore a session in a new tab, reset, reject a used link, and sign out. Connect a disposable legacy tenant with its old password. Compare its tenant ID, history, template versions and older API key before and after; reject a wrong proof and confirm an unrelated tenant cannot read it. Revoke the fixture key after acceptance.

For an authenticated generation smoke, bind the fixture key privately to `DOCKILN_VERIFY_KEY` and execute:

```bash
node scripts/check-release.mjs
```

This checks idempotent async admission, poll/download, GCS storage, a two-page PDF and its unique text, and a decoded 1200 × 630 WebP. Check authenticated task dispatch and recovery in Cloud Run logs. Direct API calls without the gateway credential must return 403. Unauthenticated worker/renderer calls must return 403. Exercise provider delivery only against an authorized test destination. Record pass/fail per check.

**Before reopening admissions**, a failed rehearsal can return to the captured frontend and services. Keep the maintenance API serving and the queue/scheduler paused while restoring the **matched pre-migration application schema and object state** using the rehearsed backup. Verify row counts, key hashes, and file checksums. Restore the original runtime database binding if a restored database was selected. Use the recorded revisions and the verified previous Vercel deployment URL:

```bash
for name in renderer worker api; do
  "${run[@]}" update-traffic "dockiln-$name" --to-revisions="$(cat "$BACKUP_DIR/$name.before")=100"
done
vercel rollback "$UI_PREVIOUS" --scope ayuses-projects
```

Restore the recorded queue/scheduler state and verify the public gateway, a pre-existing disposable account and its API key. Restore any tags and traffic splits recorded in the snapshot.

**After any real writes resume**, a database rewind would lose new documents, updated keys, usage and managed bindings. Return API traffic to the maintenance revision, drain/pause dispatch and take a fresh consistent backup first. Preserve accepted jobs, objects and provider identities. Prefer a forward fix on the migrated schema. Reopen only after reconciling new writes and verifying all migrated users retain access. Keep the previous binary off the new schema until its positional inserts have been verified compatible. Do not disable the managed issuer for workspaces whose only login uses it.
