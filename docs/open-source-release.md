# Open-source release preparation

## Model and references

DocKiln uses AGPL-3.0-only for original application code, with paid managed hosting as the commercial model. There is no separate proprietary enterprise directory or license-key gate. Billing remains test-only; the website does not present paid plans as launched.

Patterns reviewed on 2 December 2026:

- [Gotenberg](https://github.com/gotenberg/gotenberg): clear Docker-based onboarding, a root license, contribution guidance and security reporting. Its MIT license differs from DocKiln's chosen copyleft license.
- [Documenso](https://github.com/documenso/documenso) and its [community edition policy](https://docs.documenso.com/docs/policies/community-edition): explicit AGPL community positioning and self-hosting alongside commercial offerings. DocKiln is adopting the clear hosting distinction, not importing an enterprise licensing model.
- [AGPL-3.0 explanation](https://choosealicense.com/licenses/agpl-3.0/): commercial use is allowed, with source obligations for modified network-served versions. Full unmodified license text was obtained from [SPDX](https://github.com/spdx/license-list-data/blob/main/text/AGPL-3.0-only.txt).

## Included

Root license and package metadata; contributor, security and community guidance; trademark clarification; bug/feature/PR templates; README onboarding and hosting comparison; searchable handbook article; homepage badge, section, FAQ and source links. CI runs by default on forks unless explicitly disabled with `DOCKILN_CI_ENABLED=false`. Deployment workflows remain separate from contributor PR checks.

## Publication checks

- Lint, type checking, and application/documentation builds passed locally.
- Desktop and 390px mobile browser review completed; screenshots are under `docs/screenshots/open-source/`.
- A local credential-pattern scan examined 502 historical Git blobs and found no matches for its configured token, private-key, credential-URL and literal-secret patterns. This was a bounded heuristic check, not a full security audit or proof that no secrets exist.
- Existing operational runbooks contain infrastructure identifiers; these are not credentials. Git history must be included in any later security review; deleting current files does not erase history.
- Repository visibility and production website deployment must be verified independently of merging the source changes. Keep private vulnerability reporting available before inviting public reports.
