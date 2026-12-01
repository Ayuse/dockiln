# DocKiln

**Your data. Beautiful documents.** Create a reusable template, preview it with the browser’s Typst WASM compiler, publish a version, then generate a PDF through the workspace or REST API. Chromium handles static HTML, public URL snapshots and image output. This standalone project has no analytics SDK.

## Run locally

Requires Docker Engine with the Compose plugin. Copy the example environment and build the stack.

```sh
cp .env.example .env
docker compose up --build -d
curl --fail http://localhost:3000/health
```

Open **http://localhost:3000**. The default listener binds to loopback. Create a workspace at **/app**, choose a library starter, edit its fields and sample JSON, and publish. In **Generate** select a published template, paste your own data, and generate a document. Completed files appear in **Documents**. **Settings** manages keys, callbacks, storage and test checkout. For a no-signup sample use **/playground**. Page settings accept 8–35 mm margins; HTML running text supports `{page}` and `{pages}`.

Compose starts web, worker and an isolated renderer. SQLite migrations run transactionally at startup. Local documents and the database persist in the data volume. Set DOCKILN_PORT to change the loopback port. A fresh stable WEBHOOK_ENCRYPTION_KEY from `openssl rand -hex 32` enables callback and workspace S3 configuration. Insert it into the local environment file. Keep credentials out of Git.

## API quick start

Create a key in Settings and export it as DOCKILN_API_KEY. The workspace quota counts accepted jobs. Set an idempotency key for retries of the same body. A reused key with a different payload returns 409. Rate-limit responses include Retry-After. All job and file routes require a session or bearer key.

```sh
curl --fail-with-body http://localhost:3000/v1/documents \
  -H "Authorization: Bearer $DOCKILN_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: first-confirmation' \
  -d '{"html":"<h1>Order confirmed</h1>","page":{"format":"Letter","footer":"Page {page} of {pages}"}}'
```

Poll GET /v1/documents/{id}. Use the returned download path on completion. For an Open Graph graphic, send a published Social card template ID and JSON data with `"format":"png","controls":{"preset":"og","media":"screen"}`. JPEG and WebP are also supported. Full-page screenshots have fixed pixel and dimension caps. The public demo generates PDFs without adding workspace history.

[OpenAPI](docs/openapi.json) · [Node client](examples/client.mjs) · [Next.js invoice](content/guides-nextjs-invoice.md) · [CSV certificates](content/guides-csv-certificates.md) · [n8n workflow](examples/n8n-order-email.json) · [PHP example](examples/document.php)

## Development and verification

Use Node 24, Python 3, Chromium, Poppler utilities and qpdf. CHROMIUM_PATH can override /usr/bin/chromium. Native dependency targets in the lockfile support the tested Linux environment. The browser compiler and fonts are loaded from local assets when editing. From the repository root:

```sh
npm ci
npm run migrate
npm run lint
npm run typecheck
npm run build
npm test
node scripts/contrast.mjs
```

Set CAPTURE_DESIGN=1 for the browser test to regenerate the responsive screenshots. For manual development outside Docker, run npm run renderer, npm run worker and npm start in separate terminals with the same DATA_DIR and RENDER_SOCKET, and COOKIE_SECURE=false for local HTTP. Use Compose when handling untrusted documents so the renderer has a separate network namespace and resource limits. For configuration supplied by a .env file outside Compose, use Node’s --env-file option or export the variables in each process.

[Acceptance matrix](docs/acceptance.md) · [Deployment and credentials](docs/deployment.md) · [Design system](docs/design-system.md) · [Screenshots](docs/screenshots/final/) · [Research](docs/research/pdfshift.md) · [Go-to-market plan](docs/go-to-market.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## London cloud deployment

Use the [Vercel, Cloud Run and Neon runbook](docs/cloud-deployment.md) for the stateless deployment, credential boundaries, SQLite import, release probe and account-side commands. Run `npm run test:cloud` on Linux/amd64 with Docker, Chromium, gcc, Node 24 and Poppler to exercise local cloud fixtures.

## Documentation site

Open `/docs/` on a running instance. The handbook uses Astro Starlight at build time, with local Pagefind search and highlighted, copyable examples. Edit articles under `handbook/src/content/docs`. Run `npm run build` to build the application and handbook, or `npm run build:docs` to rebuild just the documentation in an existing build. Run `node --test test/docs.test.mjs` after building to verify search, mobile navigation and the copy-to-PDF quickstart against real local services.
