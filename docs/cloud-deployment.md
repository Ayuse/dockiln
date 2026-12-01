# Vercel, Cloud Run and Neon

## Release status on 1 December 2026

The account owner created Neon Free project `small-sunset-51983397`, production branch `br-super-firefly-bjqdik8o`, database `dockiln`, PostgreSQL 18 in AWS London, and verified a connection. Codex tested the application on disposable PostgreSQL and a loopback Cloud Storage emulator. The owner confirmed Google project `dockiln-ayuse-20261201` (number `848369635236`), linked billing, enabled service APIs and created project-scoped monthly $10 budget alerts. Vercel project `ayuses-projects/dockiln` exists and the local checkout is linked. IAM, deployment, real OIDC delivery and Neon application schema checks remain account-side. The local and cloud profiles share the same application, schema semantics and API.

| Location | Responsibility | State / credentials |
| --- | --- | --- |
| Vercel | Static React, WASM, fonts, PDF.js, same-origin streaming Node gateway and public content routes | `APP_ORIGIN`, `DOCKILN_API_ORIGIN`, `GATEWAY_SECRET` server environment. Set the gateway region to London (`lhr1`) if available on the account. |
| Cloud Run europe-west2 | API, IAM-private HTTP task worker, IAM-private guarded renderer | Dedicated service identity for each. The API additionally checks the gateway secret before every route. |
| Neon London | Tenants, sessions, keys, layouts, versions, quota admission, jobs, webhook outbox, dispatch leases | Pooled TLS URL in Secret Manager. Four connections per process. Short transaction-level advisory locks serialize admission, claims and completion across replicas. |
| GCS europe-west2 | Authenticated document downloads, tenant and attempt-specific keys | Private dedicated bucket, uniform access, public access prevention. API reads, worker writes. No signed public GCS URLs. Customer S3 delivery remains separate. |
| Cloud Tasks / Scheduler europe-west2 | Immediate OIDC POST for committed work and scheduled webhook retries; hourly recovery of missed handoffs | One queue, max two concurrent dispatches. Scheduler recovers up to 100 due jobs and 100 events per run. A lost handoff can therefore wait an hour or longer under backlog. Each scheduler check wakes Neon briefly. |

Browser cookies stay on the Vercel hostname (Secure, HttpOnly, SameSite=Lax). The gateway forwards the bearer or cookie and Fetch Metadata to one configured API origin, strips client-supplied origin credentials, and streams downloads with private caching. No cross-site credentialed CORS is required. Keep preview and production environment variables and data separate. Never give a deployment built from untrusted code the production gateway secret.

## Account preparation

Use a dedicated Google project with billing approved, project ID, project number, a globally unique bucket name and operator access to deploy Cloud Run, create the listed resources, grant scoped roles and attach service accounts. Use the owner's local `gcloud` and Vercel CLI. Keep account credentials and secret values out of Git, chat and command-line arguments. These stages can incur charges.

1. Choose the actual Vercel project origin on team `ayuses-projects`. Create/link the empty project on the owner's account, with the repository root as root directory, Node 24.x and the checked-in configuration. Use an empty project until the real API origin and secrets are configured. Verify plan suitability for the intended commercial use. Set the working shell variables below. `APP_ORIGIN` is the actual frontend origin without a path or trailing slash.
2. Verify the selected billing account, budget alerts, eligible Vercel plan, quotas and location. Google billing budgets alert on spend and do not cap it. All three Run services request CPU only during requests and can scale to zero. Startup, task retries, builds, image storage, Secret Manager, private object storage and cross-provider transfers can incur charges. London bucket storage is outside the US-region Always Free storage allowance. Neon Free currently lists 1 GB/project and 100 CU-hours/project/month. Cloud SQL offers a time-limited trial. Firestore has an ongoing free quota with a document data model. Neither requires switching DocKiln away from PostgreSQL. [Neon pricing](https://neon.com/pricing) · [Cloud SQL trial](https://cloud.google.com/sql/docs/postgres/free-trial) · [Firestore pricing](https://cloud.google.com/firestore/pricing) · [Cloud Run pricing](https://cloud.google.com/run/pricing) · [Cloud Storage pricing](https://cloud.google.com/storage/pricing)
3. Check the queue and Scheduler allowances across the billing account. Tasks lists its first million operations/month free and Scheduler lists three jobs/month per billing account. The script creates one scheduled job. Max instances, dispatch rate and application quotas bound work, but actual costs depend on traffic and retained files. [Tasks pricing](https://cloud.google.com/tasks/pricing) · [Scheduler pricing](https://cloud.google.com/scheduler/pricing)

```sh
export PROJECT='dockiln-ayuse-20261201'
export REGION=europe-west2
export BUCKET='dockiln-848369635236-outputs-europe-west2'
export APP_ORIGIN='https://YOUR_ACTUAL_VERCEL_HOST'
bash scripts/cloud-run.sh plan
# After account approval, enable APIs, prepare registry, queue, identities,
# private bucket, scoped IAM and empty secret resources. No containers deployed here.
bash scripts/cloud-run.sh provision
```

## Secrets and migrations

The owner is storing the Neon connection in `dockiln-database-url`. Reuse its enabled version. Skip the runtime URL upload below if it already contains the intended runtime credential. Use a fresh database or back up an existing one before cutover. From a trusted workstation with Node 24, run `npm ci`. Use the direct Neon owner URL for migrations (the URL is entered silently in Bash). In the Neon SQL editor as database owner, create a plain dedicated LOGIN role. For example, in an owner psql session run `CREATE ROLE dockiln_runtime LOGIN;` followed by `\password dockiln_runtime` to set its password without putting it in the SQL history. Give this role access only to the DocKiln database and its application schema. Keep migrations on the owner role. Example grants after migrating, for a role named `dockiln_runtime`:

```sql
GRANT CONNECT ON DATABASE dockiln TO dockiln_runtime;
GRANT USAGE ON SCHEMA public TO dockiln_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dockiln_runtime;
REVOKE INSERT, UPDATE, DELETE ON migrations FROM dockiln_runtime;
```

Repeat grants for newly created application tables after future migrations. Avoid granting ownership, DDL, administrator role membership or other database access to the runtime role. In particular, a Neon console-created role may inherit elevated privileges; inspect its memberships or create a plain PostgreSQL LOGIN role in the SQL editor. Do not grant access to roles with broader inherited privileges.

```bash
read -rsp 'Direct Neon migration URL: ' DATABASE_URL; echo
export DATABASE_URL
DB_AUTO_MIGRATE=true npm run migrate
unset DATABASE_URL
# Enter the pooled runtime URL for dockiln (not the migration credential).
read -rsp 'Pooled Neon runtime URL: ' runtime_url; echo
printf '%s' "$runtime_url" | gcloud secrets versions add dockiln-database-url --project="$PROJECT" --data-file=-
unset runtime_url
# Fresh instance only. For an existing installation, use the existing encryption key.
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add dockiln-encryption --project="$PROJECT" --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add dockiln-gateway --project="$PROJECT" --data-file=-
```

Pin the actual enabled numeric secret versions reported by Secret Manager. The API and worker receive the database URL and AES key. Only the API and Vercel gateway share the gateway secret. The renderer receives no DocKiln secrets, database credentials or bucket role. Never set frontend `VITE_*` variables for secrets. Optional test Stripe, AI and customer S3 configuration is described in [deployment.md](deployment.md).

**Existing SQLite data.** Stop all writers, back up the whole data volume (including SQLite WAL and the documents directory), and retain the matching encryption key. For a dedicated empty target, run `DATABASE_URL` with migration privileges, set `GCS_BUCKET`, `WEBHOOK_ENCRYPTION_KEY`, and authenticate locally with an operator identity having object create/read on that bucket. Run `node scripts/import-sqlite.mjs /absolute/path/to/stopped/data`. It checks encrypted hook/destination snapshots and verifies every copied local artifact byte-for-byte. The SQL import commits once, refuses nonempty target tables and preserves IDs, password hashes, publications and usage. A failed import can leave private objects ready for a retry; it never overwrites a conflicting object. Existing S3 outputs retain their encrypted destination snapshots. Stop traffic during import. Keep the original volume read-only for rollback.

## Build and deploy on the owner account

```sh
export DB_SECRET_VERSION=1 KEY_SECRET_VERSION=1 GATE_SECRET_VERSION=1  # replace with actual versions
bash scripts/cloud-run.sh images
bash scripts/cloud-run.sh services
```

The first command builds three Linux/amd64 targets from a clean checkout and pushes commit-tagged images to the regional Artifact Registry. The second deploys the renderer and task worker with Cloud Run Invoker IAM, grants invoker only to their named callers, deploys the gateway-protected API, creates or updates the recovery schedule and prints the API origin. The standard Google Cloud Tasks and Scheduler service agents must retain their documented service-agent roles to mint OIDC tokens. The request audience is the target service's canonical URL. Verify effective IAM includes no inherited public invoker on worker/renderer and no project-wide data privileges for the renderer identity. [Cloud Tasks authentication](https://docs.cloud.google.com/tasks/docs/creating-http-target-tasks#use_http_target_tasks_with_authentication_tokens) · [Run service authentication](https://docs.cloud.google.com/run/docs/authenticating/service-to-service) · [Service URLs](https://docs.cloud.google.com/run/docs/triggering/https-request)

Set the following variables on the Vercel **Production** environment before running the build. In a fresh linked checkout the following commands keep secret material in the pipe:

```bash
export DOCKILN_API_ORIGIN="$(gcloud run services describe dockiln-api --project="$PROJECT" --region="$REGION" --format='value(status.url)')"
printf '%s' "$APP_ORIGIN" | vercel env add APP_ORIGIN production --scope ayuses-projects
printf '%s' "$DOCKILN_API_ORIGIN" | vercel env add DOCKILN_API_ORIGIN production --scope ayuses-projects
gcloud secrets versions access "$GATE_SECRET_VERSION" --secret=dockiln-gateway --project="$PROJECT" | vercel env add GATEWAY_SECRET production --sensitive --scope ayuses-projects
vercel pull --yes --environment=production --scope ayuses-projects
vercel build --prod --scope ayuses-projects
vercel deploy --prebuilt --prod --scope ayuses-projects
```

Use `vercel env update` for existing variables. Sensitive variables may be unavailable in local pulls. The static build needs only the two origins. The gateway reads and checks its secret at request time. No secret is written to generated assets. Vercel's default 4.5 MB request limit exceeds DocKiln's bounded inputs. Responses stream through the Node function, including artifacts above Vercel's buffered-response limit. [Node runtime](https://vercel.com/docs/functions/runtimes/node-js) · [Function limits](https://vercel.com/docs/functions/limitations)

## Release checks

1. Request the worker and renderer directly without identity; both must reject unauthenticated requests. The direct API `/health` must give 403 without the gateway secret. The Vercel `/health` must return 200. The renderer's startup test must pass in the actual gen2 revision. If the platform disallows the syscall filter, the renderer fails startup. Keep traffic off and use the isolated Docker host until an equivalent renderer is available.
2. On the actual Vercel origin, sign up, open a template, verify PDF preview, publish, generate and download. In a second workspace verify the first document is inaccessible. In the first workspace create a disposable API key. Run the release probe below. It consumes two generation units, checks a completed two-page PDF, decoded 1200×630 WEBP and repeated idempotent admission. Revoke the temporary key. Use a test workspace with unused quota.
3. Inspect queue execution and delivery logs for successful authenticated requests, verify private object keys, poll after new revisions and run the scheduler recovery job once. Test an HTTPS webhook receiver with signature verification. Confirm the monitored billing account and retention policy before enabling public traffic or paid usage.

```bash
read -rsp 'Temporary workspace API key: ' DOCKILN_VERIFY_KEY; echo
export DOCKILN_VERIFY_KEY
node scripts/check-release.mjs
unset DOCKILN_VERIFY_KEY
```

## Isolation and portability

Cloud Run local disk is disposable and consumes instance memory. Browser content runs in a separate, fresh process group behind a non-root HTTP parent. The x86-64 Linux launcher installs an inherited no-new-privileges/seccomp filter before any job code, denying IP sockets, io_uring setup and cross-process inspection syscalls. Renderer startup probes IPv4, IPv6 and packet sockets. Chromium uses a DevTools pipe, disables document JavaScript, applies CSP and rejects navigation/subresource requests. The worker or API makes the one top-level public URL fetch with pinned DNS and redirect validation. The renderer account has no application privileges. IAM protects inbound requests; network syscall restrictions protect the document process, including against metadata access. The watchdog kills the group after 12 seconds and caps output at 16 MiB. For added network-layer policy, an existing approved VPC may also route renderer egress through a deny policy. VPC policy alone does not cover link-local metadata. Live platform enforcement needs a successful gen2 test. [Container contract](https://docs.cloud.google.com/run/docs/container-contract) · [Cloud Run security](https://docs.cloud.google.com/run/docs/securing/security) · [Direct VPC egress](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)

Single-host Docker retains its no-network Unix-socket renderer, polling worker and persistent local volumes. A VPS can run the same containers with local SQLite or PostgreSQL, encrypted customer S3 delivery and local or GCS primary storage. Cloud Tasks dispatch is selected by configuration. Keep one authoritative worker dispatch mode during cutover. For rollback, retain the prior Cloud Run revisions, Vercel deployment, DB backup and encryption key. Stop admissions before switching a database or storage backend, drain or recover unfinished work and reconcile accepted jobs. Point-in-time rollback across two databases requires an explicit data reconciliation.

Vercel Services support container services and private service bindings. Bindings cover inbound service calls; they do not establish a renderer egress sandbox. Drives mount in sandboxes with one writable mount at a time. Read-only snapshots do not supply a shared SQLite WAL for the API and worker. Daemons have plan limits and continuous provisioned memory usage; a 2 GiB instance exhausts 420 GB-hours in about nine days. This deployment uses Vercel for the web gateway and keeps shared state external. [Services](https://vercel.com/docs/services) · [Bindings](https://vercel.com/docs/services/bindings) · [Drives](https://vercel.com/docs/drives) · [Daemon limits](https://vercel.com/docs/daemons/limits) · [Services pricing](https://vercel.com/docs/services/pricing)

**Future document import.** Docling could extract text, tables and reading order from an uploaded PDF to propose a draft template. A separate bounded worker would handle OCR, upload limits and temporary storage. A human would review layout and field mapping before publishing. This is outside the generation runtime and launch dependencies. [Docling](https://www.docling.ai/)

## Upgrade the existing production deployment

Use the existing project, queue, IAM policies and private bucket described in [the live deployment record](live-deployment-2026-12-01.md). For this release use the cutover and rollback steps in [parity operations](parity-operations.md) and the separate [Managed Better Auth activation](managed-auth-rollout.md). Do not rerun provisioning for an existing release.

Before migrating, inventory the current Vercel deployment, the three serving Cloud Run revisions and their environment and secret references. Build all three images from the same commit and record their digests. Test those images with disposable Postgres, storage and task fixtures. Take a coordinated recovery checkpoint, stop admissions, pause task delivery and the recovery scheduler, then drain in-flight requests. Apply application migrations 005–007 as the migration owner, and grant the existing runtime role access to the new application tables. The old binary must not receive requests against the migrated schema.

Stage each existing Cloud Run service with the corresponding new image digest using an image-only service update and `--no-traffic`. Verify the candidate revisions, including renderer startup and the gateway rejection without credentials. Preserve instance, concurrency, CPU, timeout, service account, secret version and queue settings. Keep dynamic rendering disabled on the API and renderer. Switch renderer, worker and API traffic during the maintenance window, then resume task delivery and the scheduler. Promote the matching Vercel build and run the live release probe. Use the previous deployment and recovery checkpoint if verification fails before reopening traffic.

Managed Better Auth can stay disabled for the application upgrade. Activation is a separate API configuration change after provider, email and migration acceptance. Check the Google Cloud budget and service limits again after promotion.
