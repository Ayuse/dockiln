# Reviewing the parity build

Review in an isolated environment before promotion. Keep the homepage and the public production service on their current releases. The rollout requires synchronized API, worker and renderer images. Default behavior keeps scripts and remote resources disabled.

## Migrate and verify

Back up database and document storage together. Stop independent SQLite writers before copying a local database. Use the same encryption key as the previous release. Secret rotation requires re-encrypting pending jobs, destination snapshots and webhook deliveries first.

```sh
npm ci
npm run migrate
npm run lint
npm run typecheck
npm run build
npm test
npm run test:cloud
docker compose config --quiet
```

Set `DATABASE_URL` to the isolated Postgres database for the migration job. Omit it to use SQLite with `DATA_DIR`. Migration 006 records private staging objects for customer delivery. A lost upload or transient provider error can resume with identical bytes and a stable customer key. Reconciliation removes the staging object after completion or failure. Migration 005 adds default-enabled keys, optional slugs/expiry, a sandbox discriminator, request logs and linked test customers. Existing jobs and templates remain readable. Run migrations once before starting services with `DB_AUTO_MIGRATE=false`. The previously shipped binary uses positional inserts into the old schema. For rollback, stop admissions and workers and restore the pre-migration backup together with matching object state. Do not roll the old API forward against the upgraded database.

## Renderer configuration

Leave `ENABLE_DYNAMIC_RENDERING=false` in production pending review. For local isolated review, set it on the API and renderer, rebuild, then start Compose. The renderer must successfully install the inherited Linux network filter; Compose retains its networkless namespace. The child receives only a short environment allowlist and an anonymous Chromium profile. No service token, cookies, OAuth key or database URL is passed to it. For Cloud Run retain dedicated IAM-restricted services, a roleless renderer identity, bounded instances and Tasks dispatch. No cloud permission change is required for the new rendering options. Complete a separate container/security review before enabling them.

The worker resolves public DNS and pins the connect address per redirect. The job's HTML can declare up to 16 resources. External resources must be HTTPS, must have a supported MIME type, and have a combined 768 KiB budget and 10.5 second fetch deadline. CSS and markup discovery is bounded. For JS-computed URLs, give exact absolute asset URLs in the request. Chromium receives only the frozen responses. Live sockets, frames, service workers, arbitrary navigation and uncatalogued fetches cannot reach external hosts. Readiness failures end the job. The renderer retains its 12-second kill deadline and 16 MiB output cap. The Debian Chromium package is pinned in Dockerfile. Archive tested image digests to reproduce releases after OS mirrors retire a package.

## Storage and secrets

Configure `WEBHOOK_ENCRYPTION_KEY` as a 64-hex-character secret shared by API/worker. Customer configuration, sensitive queued input, source credentials, callback secrets and PDF passwords use AES-GCM envelopes. Downloads always require the workspace identity unless the owner explicitly requests a short-lived provider URL. Output data is private to the workspace; filesystem encryption, bucket defaults, backups and provider object versioning are operator responsibilities.

* **S3** uses an IAM identity restricted to PutObject/GetObject on the chosen bucket prefix. Add DeleteObject when using expiry. Disable public access at the bucket.
* **R2** uses a bucket-scoped object read/write token and the 32-character account ID. The adapter derives the Cloudflare S3 endpoint; region is `auto`. Keep public bucket access disabled.
* **Customer GCS** uses a dedicated RSA service account and a private bucket, preferably with uniform bucket access and public access prevention. Scope create/get/delete permissions to that bucket/prefix. Signing uses the supplied private key locally. This is distinct from the backend's application bucket and service identity.

A saved destination change affects future jobs. A terminal job keeps the encrypted destination needed for reading or deleting its output. Provider links last 300 seconds and cannot be issued with less than 300 seconds of remaining retention. On expired-object deletion failure the worker retries during reconciliation. Revoke the customer credential only after outstanding retained files have been handled. Keep scheduler reconciliation enabled for expiry and recovery in scale-to-zero deployments.

Stripe checks require a test key, active test price and `APP_ORIGIN`; checkout links the provider customer to the signed-in workspace and enables invoicing for one-time test payments. Tests use provider fixtures. Validate customer IAM, billing and real-host resource catalogs separately with authorized test accounts before rollout.

Cloud deployment remains a separate operator action. The application branch carries the approved shared orange SVG assets and a Vercel-compatible static build. The public documentation branch can publish its migration guide independently of the application. Enabling scripts and remote assets in any hosted environment requires the explicit renderer opt-in described above.
