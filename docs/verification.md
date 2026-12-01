# Verification in Codex Cloud

The verification target was the private Ayuse/dockiln checkout on Linux, Node 24, using the checked-in migrations, real Rust/Typst, real Chromium, and Poppler text and page inspection.

| Check | Result |
| --- | --- |
| Migrations, ESLint, TypeScript, production Vite build | Passed |
| Node test runner | 15 tests passed, 0 failed, 0 skipped |
| Browser PDF viewer | Chromium rendered WASM-generated PDF bytes through PDF.js onto a canvas; asserted non-background ink and page pixels |
| Responsive UI | 30 screenshots from 5 pages × 3 widths × 2 themes; no horizontal viewport overflow |
| Contrast | 12 token-pair checks passed. Lowest text ratio 5.80:1; lowest control boundary 3.78:1 |
| Compose | Built web, worker and renderer; ran the stack. Inspected renderer network mode none, read-only root, 768 MiB cap and PID limit 128 |
| File verification | Decoded PNG, JPEG and WebP dimensions; extracted text and page counts from multi-page PDFs; checked repeated headers and final line item |
| Public URL | Fetched HTML over real HTTP from an isolated local fixture with a public-range IP, rendered and extracted its text. Direct HTTPS from this Cloud host to example.org was refused by its egress environment. No unrestricted Internet smoke claim |
| Compression | Ran qpdf for a queued document and anonymous upload. Verified readable output at or below input size |
| S3 | Signed local S3-compatible requests, encrypted settings, five-minute signed URL, downloaded bytes, missing-bucket failure and blocked foreign access |
| Next.js, Node, Python, PHP | Next.js 16.4.6 App Router returned HTTP 200 for the sample route; Poppler found the fictional customer. Node SDK-style helper and Python CSV script ran against DocKiln. PHP 8.4 CLI produced a real PDF against Compose |
| n8n | n8n 1.123.17 CLI imported the inactive workflow. Executed its queue, poll, download and email nodes using an injected manual form sample and private local credentials. SMTP sink confirmed a PDF attachment. No email went to an external recipient |
| Providers | Stripe price and test-session contract, live-key rejection, AI draft schema and missing-configuration paths exercised using fixtures. No external OpenAI, Stripe or AWS operation was verified |
| Dependencies | Production-only npm audit reported zero vulnerabilities. Development-only S3 fixture advisories documented in deployment.md |

## Repeat the checks

```sh
npm ci
npm run migrate
npm run lint
npm run typecheck
npm run build
CAPTURE_DESIGN=1 npm test
node scripts/contrast.mjs
docker compose config --quiet
DOCKILN_PORT=3100 docker compose up --build -d
PHP_IMAGE=php:8.4-cli-alpine node scripts/compose-smoke.mjs
python3 scripts/n8n-smoke.py
```

For the URL fixture, set FIXTURE_URL to a controlled host on the standard HTTP/HTTPS port that resolves to a public address. The fixture must return HTML containing “Public fixture”. Cloud verification used an isolated internal Docker network with a fixture assigned 93.184.216.4 and no outbound route. The application used its normal resolution and pinning logic. For a build behind a TLS-inspecting proxy, mount the operator’s trusted CA bundle as the BuildKit secret build_ca on each Compose build. TLS verification stays enabled.

The n8n smoke requires the default project service names and a disposable local instance. Its test SMTP sink operates on the Docker network. The Next.js smoke used the route and helper files in examples as documented in the public tutorial. The complete matrix maps the checks to the product requirements in [acceptance.md](acceptance.md).

## London deployment verification, 1 December 2026

* `npm run test:cloud` — 4 passed, 0 failed, 0 skipped with real PostgreSQL 18, a real Chromium process and a local GCS-compatible emulator. The Cloud Tasks SDK transport and credentials are fixtures. Checks include API restart with empty disk, failed handoff/reconciliation, duplicate delivery, OIDC request construction, tenant restrictions, real multipage PDF, OG PNG dimensions, quota, expired lease recovery and offline SQLite import.
* `npm run lint`, `npm run typecheck`, `APP_ORIGIN=https://web.example.invalid DOCKILN_API_ORIGIN=https://api.example.invalid npm run build:vercel`, `docker compose config --quiet` and Bash syntax checks for both cloud scripts. Vercel configuration passed validation against the official JSON schema.
* Built the Linux/amd64 `cloud-renderer` image and started its HTTP entry point as a non-root user in a memory-limited local container. Poppler extracted the test document text and Sharp decoded the expected 1200 × 630 WebP.
* Use the account-side instructions in [cloud-deployment.md](cloud-deployment.md) for managed migrations, deployment and verification. A local artifact or a fixture result does not establish a working public deployment.
