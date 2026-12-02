# Contributing to DocKiln

Bug reports, documentation fixes, accessibility improvements and focused code changes are welcome. For substantial features or architecture changes, open an issue describing the problem and intended approach before investing in implementation. Maintainers review contributions; submitting a proposal does not guarantee acceptance or a response deadline.

## Local development

1. Fork the repository and create a branch from `main`.
2. Follow the Docker quickstart in [README.md](README.md), or install Node 24, Python 3, Chromium, Poppler and qpdf for native development. Set `CHROMIUM_PATH` if Chromium is installed somewhere else.
3. Copy `.env.example` to `.env` for local configuration. Never commit credentials, real customer documents, database dumps or generated private files.
4. Run `npm ci`, `npm run migrate` and `npm run build`. For native development, run the server, worker and renderer as described in the README; use isolated Docker rendering for untrusted input.

## Before opening a pull request

Run the checks relevant to your changes:

```sh
npm run lint
npm run typecheck
npm run build
npm test
node scripts/contrast.mjs
```

The default test command runs test files sequentially so browser-heavy fixtures do not compete for startup resources on small runners. Renderer limits remain unchanged.

The full CI workflow also builds Docker images, imports the n8n example, tests a real PDF through Compose, and runs Linux cloud fixtures. These tests use disposable local services, not production credentials. UI changes should include desktop and mobile evidence. Behavior changes should include a meaningful regression test. Documentation-only changes need a successful documentation build and checked links.

Explain the problem, resulting behavior, and validation in the PR. Keep unrelated refactors out of a focused fix. Update the handbook when the public API or setup process changes. Do not edit generated `dist/` output or weaken renderer isolation to make a test pass.

## Licensing contributions

By submitting a contribution, you confirm you have the right to submit it under the project's AGPL-3.0-only license. You retain copyright in your contributions. No copyright assignment or separate contributor license agreement is required. Preserve third-party notices and identify the source and license of any material you add. This contribution policy does not grant maintainers a special right to relicense your work under a proprietary license.

## Reporting problems

Use the issue templates for bugs and feature requests. Follow [SECURITY.md](SECURITY.md) for vulnerabilities and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations. Please use synthetic or redacted examples.
