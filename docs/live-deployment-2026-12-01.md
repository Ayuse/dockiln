# Live deployment — 1 December 2026

DocKiln is deployed at https://dockiln.vercel.app from application commit `f667c7f` on `codex/build-dockiln`. Vercel deployment: `dpl_9JtcFNDPpR1GnB5F9HwFyt3jkeLX`. Google Cloud Build `03181404-b7cc-4634-a33b-15808cd53358` successfully built and published all three images. The first build exposed a missing CA bundle in the slim image; the committed Dockerfile now bootstraps HTTPS from Node's bundled Mozilla roots before installing the maintained distribution certificates, keeping TLS verification enabled.

## Infrastructure

- Dedicated Google project `dockiln-ayuse-20261201`, region `europe-west2`.
- Cloud Run API, IAM-private task worker and IAM-private renderer. Each has request-based CPU, zero minimum instances and a two-instance maximum. API concurrency 8; worker and renderer concurrency 1. Memory: API 512 MiB, worker 768 MiB, renderer 1 GiB.
- Private bucket `dockiln-848369635236-outputs-europe-west2`, uniform bucket-level access and public-access prevention enforced.
- Queue `dockiln-render`: two concurrent dispatches, two dispatches/second, bounded retries. Hourly OIDC-authenticated recovery scheduler `dockiln-recover`.
- Neon project `small-sunset-51983397`, London, PostgreSQL 18, database `dockiln`. All four application migrations applied. Runtime login is a plain dedicated role with application table DML, no schema creation and no migration writes. Runtime database secret version 2 is pinned; the earlier owner-credential version 1 is disabled. Secrets are not in the repository.
- Vercel production environment holds the canonical app origin, API origin and gateway secret. The worker/renderer are not publicly invokable. The API rejects calls without the gateway secret.
- Project-scoped USD10/month billing budget with actual-spend notifications at 50%, 80% and 100%, plus a 100% forecast threshold. Budget alerts are not a hard spending cap. Vercel and Neon plans are separate from this Google budget.

## Checks observed on the live deployment

- Unauthenticated renderer and worker requests: HTTP403. Direct API health without gateway credential: HTTP403.
- Public gateway health: HTTP200.
- Two disposable synthetic workspaces registered through the public API. Temporary workspace API key created and revoked after testing.
- Real two-page HTML-to-PDF output downloaded through Vercel; Poppler verified page count and unique text.
- Real WebP social image downloaded and decoded at 1200 x 630.
- Repeated idempotent requests returned the same job ID.
- Stored template created and published; Typst PDF completed and downloaded from private GCS storage.
- Second workspace denied access to first workspace's template, document status and document download (HTTP404).
- Cloud Run request logs recorded successful authenticated task dispatches and a successful manually triggered recovery invocation (HTTP204).
- Browser sign-in, workspace history with all three completed documents, and WebAssembly live PDF preview verified. Browser test session signed out.
- Local lint and TypeScript passed; production-only dependency audit reported zero vulnerabilities. Two focused network/provider safeguard tests passed. See `verification.md` for the larger cloud fixture suites run before deployment.

No real customer data was used. Synthetic test workspaces/documents remain identifiable by `release-...@example.test` email addresses; do not count them as customers. No emails or external customer webhooks were sent. Customer S3, external webhook receivers and OpenAI were not live-provider verified. AI requires an operator-supplied key; billing currently supports test mode only and does not grant paid entitlements. This deployment verifies core document workflows, not a completed paid-commercial launch.
