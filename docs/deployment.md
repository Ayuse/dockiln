# Operating a private instance

Run Docker Compose on one Linux host with local persistent volumes. The web and worker processes share a SQLite WAL database with transactional queue admission, atomic quota reservations and expiring job leases. Keep this database on a local filesystem with reliable locking. For multi-host operation use PostgreSQL, a private bucket and authenticated task dispatch as described in [the London cloud deployment guide](cloud-deployment.md). Each accepted generation records its published layout and data snapshot, output format, tenant, and destination. A worker claims one job at a time. Stale running leases become eligible after 90 seconds. Renderer connectivity failures have bounded retries. A terminal transition and its outgoing webhook event commit together.

Terminate HTTPS at an authenticated ingress appropriate to the installation, bind the app privately, set APP_ORIGIN and COOKIE_SECURE=true. Do not expose the renderer. Its Unix socket is its only interface. The non-root container runs read-only with no external network, dropped capabilities, a bounded tmpfs, 768 MiB memory, 1.5 CPU and 128 PIDs. Chromium uses a fresh browser for each job. A process-group watchdog bounds processing to 12 seconds. The container is the outer sandbox for Chromium. Keep host kernel and images current. URL import performs public DNS validation and pins the socket address, revalidating redirects. All browser subrequests are denied except embedded data resources allowed by CSP. Scripts and local files are blocked. A mandatory enterprise outbound proxy requires a separately reviewed public-fetch gateway; bypassing DNS pinning is unsupported.

## Files and recovery

Back up the DB via SQLite’s online backup interface and snapshot document files together. Back up the encryption key separately with tightly restricted access. Before restoring, stop web/worker, restore both persistent stores and the matching key, and start the stack. Never copy only the live WAL database file. Account history currently retains snapshots and outputs until operator removal. Establish an operator retention policy before accepting sensitive documents. The public demo stores aggregate hourly counters and its render inputs have no persistent history. The contact inbox is local. Inspect it with a read-only SQLite connection to the data volume. For example, use the Node SQLite API from a trusted operator shell to query migration_requests ordered by created. It sends no outbound emails.

## Customer S3

In Settings configure a bucket, region, optional slash-terminated key prefix and dedicated customer access key pair. Use AWS Block Public Access, bucket-owner-enforced ownership, and the bucket's default encryption. Give the principal only s3:PutObject and s3:GetObject on arn:aws:s3:::BUCKET/PREFIX/WORKSPACE-ID/* (use the account ID returned by GET /v1/account). No ACL or bucket-wide listing permission is requested. The service generates the remaining key from tenant and job UUID. Never use root credentials. Config and job snapshots encrypt the keys with AES-256-GCM under WEBHOOK_ENCRYPTION_KEY. Read responses show bucket, region and prefix only. Disconnect stops future jobs using that config. Retained encrypted snapshots allow old files to be downloaded until AWS credentials are revoked. Rotate AWS credentials and the host encryption key under an explicit backup/migration plan. A different encryption key cannot read older ciphertext.

Select object delivery on generation, poll the job, and download with the usual workspace credential. GET /v1/documents/{id}/link issues a signed GET URL valid for 300 seconds. Treat it as a bearer secret. S3_ENDPOINT is an operator-only setting for trusted compatible storage. API clients cannot choose network endpoints. Fixture coverage uses a local S3-compatible server with signed requests, failed bucket lookup and presigned downloads. Live AWS access depends on customer credentials.

## Webhook receiver

For each attempt read x-dockiln-timestamp, x-dockiln-event and x-dockiln-signature. Reject timestamps older than five minutes or too far in the future. Compute HMAC-SHA256 over decimal timestamp + "." + exact raw body and compare "v1="+hex with a constant-time comparison of equal-length values. Parse after verification. Deduplicate the event ID transactionally with the receiver's side effect before acknowledging 2xx. A retry has the same event ID and payload and a fresh timestamp. Keep delivered IDs beyond the retry horizon. Configure a public HTTPS URL on the default port. Redirects are never followed for deliveries. Four retry delays are 5 s, 30 s, 2 min and 10 min. The fifth failure is terminal.

## Optional credentials

* Webhooks and per-workspace S3 require a fresh 32-byte hex WEBHOOK_ENCRYPTION_KEY. Keep one stable copy for web and worker.
* Stripe accepts only sk_test_ credentials, an active test price and trusted APP_ORIGIN. The checkout session is checked for livemode=false. Returning from checkout does not grant quota or a paid entitlement.
* AI template generation needs OPENAI_API_KEY and a model supporting JSON-object Chat Completions in OPENAI_MODEL. The user-entered prompt is sent only when explicitly requested. Invalid provider layouts are rejected before saving.
* MCP uses a normal workspace API key. Launch node /absolute/path/to/mcp.mjs with DOCKILN_URL and DOCKILN_API_KEY in the host's stdio server configuration. It supports list_templates, generate_pdf and document_status.
* n8n and SMTP require credentials in n8n. No customer keys, analytics IDs, SMTP credentials, payment configuration or live-provider verification ship with this repository.

## CI activation

The checked-in workflow listens for pushes and pull requests. Its hosted runner job starts when the repository variable DOCKILN_CI_ENABLED equals true. Confirm your included runner minutes or spending controls before enabling it in a private repository. The same acceptance commands were run in Codex Cloud. Browser screenshots are generated on demand. No hosted runner or paid provider is required for local verification.

The development-only S3rver dependency is used on loopback for tests. npm audit reported advisories in its older upload/XML dependency chain. The production image prunes dev dependencies; npm audit --omit=dev reported zero findings in this build. Keep the test fixture private.
