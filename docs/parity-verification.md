# Parity and identity review evidence

December 1, 2026. These results describe the private review branch. The application was exercised against disposable local services. The public documentation was separately validated, pushed and read back from its hosted URL.

| Check | Result |
| --- | --- |
| Node 24.22.3 product, renderer, browser, security and example tests | **30 passed, 0 failed, 0 skipped, 0 cancelled** |
| PostgreSQL 18, GCS emulator, task and migration integration | **5 passed, 0 failed, 0 skipped, 0 cancelled** |
| ESLint, TypeScript, Vite/Vercel production build and static handbook | Passed, nine handbook pages generated |
| SQLite migrations 001–006, Compose configuration, Cloud Run renderer Dockerfile build check | Passed. Dockerfile check reported no warnings. Fresh production container images were not built or released during this check. |
| Theme contrast | All 12 token pairs passed. Primary action text measured 6.08:1 dark and 6.25:1 light. Focus on canvas measured 10.38:1 dark and 6.03:1 light. |
| Mintlify 4.3.114 validation/build and broken links | Passed with zero broken links. The CLI cache directory was redirected to temporary workspace storage. The production docs manifest preserved the owner's logo paths, favicon and colors. |
| Shared assets | All 14 files in `public/brand` byte-compared against the public source at `9d17c66`. Browser tests also verified HTTP requests, SVG variant selection, ICO sizes, PNG dimensions, Apple icon, manifest and social metadata. |
| Published documentation | Public docs commit `7ebc439`. The [hosted migration guide](https://doc-kiln.mintlify.site/pdfshift-migration) returned HTTP 200 with its title and example. Public and private OpenAPI documents match across 30 paths and 40 operations apart from deployment server information. |

## Reproduce

Use qpdf, Poppler, a C compiler, Chromium and Node 24. The cloud suite starts disposable local PostgreSQL and fake-gcs-server containers. During this run the host used Chromium 156.0.8078.79 and qpdf 11.3.0 from the local worker image. The placeholder API origin in the build check validates configuration without contacting a deployed service.

```sh
npm run lint
npm run typecheck
APP_ORIGIN=https://dockiln.vercel.app DOCKILN_API_ORIGIN=https://api.example.invalid npm run build:vercel
DATA_DIR="$(mktemp -d)" npm run migrate
docker compose config --quiet
docker buildx build --check --target cloud-renderer .
node scripts/contrast.mjs
CAPTURE_AUTH=1 CAPTURE_BRAND=1 npm test
npm run test:cloud
```

From the public documentation source, the matching checks were `mint validate` and `mint broken-links`. The migration guide’s Node example was extracted, executed against a disposable workspace and checked with Poppler.

## What the tests inspected

* **Document contents.** Real PDF page counts, repeated table headings, selected source pages, independent margins, 4 × 6 inch geometry, first-page header suppression, bounded automatic height, preserved text, PDF metadata, password rejection and permissions. A rasterized page contained the expected red image watermark. JPEG quality changed encoded length. PNG/WebP alpha survived clipped 2× output at 240 × 180 pixels.
* **Dynamic execution.** The inherited Linux network filter ran before Chromium. A controlled catalogue supplied CSS, an embedded font source, a script, JSON and a lazy image. The test inspected PDF text, embedded font identity and image pixels. Other suites exercised URL and redirect restrictions, blocked frames/subresources, scoped credentials, timeouts and recovery.
* **Workspace and delivery.** Tests used separate tenants, real SQLite/Postgres records, expired/revoked credentials, key enable/disable, immutable templates, escaped HTML rows, concurrent idempotency, separate sandbox accounting, redacted request IDs, encrypted sensitive snapshots and failed callbacks. The storage retry test closed the renderer after the first upload failed, then compared the second upload with the first byte for byte at the same key.
* **Providers.** S3/R2-compatible storage and customer GCS used separate fixtures. Internal GCS, PostgreSQL recovery, duplicate task dispatch and offline migration were also exercised. Stripe tests cover customer linkage, test checkout and tenant-scoped invoice listing. These checks make no claim about a live customer account or billing settlement.
* **Interface.** Actual Chromium captures include [desktop sign-in](screenshots/auth/login-1440-light.png), [mobile sign-in](screenshots/auth/login-390-dark.png), [homepage](screenshots/brand/home-1440-light.webp), [workspace](screenshots/brand/workspace-1440-dark.webp) and [editor](screenshots/brand/editor-1440-light.webp). Auth was checked at 390, 768 and 1440px in both themes. The flow retained the email after failed login, toggled password visibility, submitted from the keyboard and stayed on the same-origin workspace. Both an edited Typst PDF page and a populated HTML template preview were visible in the browser.

See the [feature and parameter matrix](pdfshift-parity.md) for deliberate contract differences, and [operator notes](parity-operations.md) for staged rollout, credential setup and rollback.
