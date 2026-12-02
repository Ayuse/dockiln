---
title: Open source and hosting
description: Self-host DocKiln, contribute to the project, or use its hosted workspace and API.
---

DocKiln is open-source document generation software under **AGPL-3.0-only**. The application, worker, renderer, template editor and documentation live in the [GitHub repository](https://github.com/Ayuse/dockiln).

## Choose how to run it

| Self-host | Use DocKiln hosting |
| --- | --- |
| Run Docker Compose on your infrastructure | Use the hosted workspace and API |
| Manage your own updates, backups and availability | Infrastructure is managed by the operator |
| No software license fee; infrastructure costs still apply | Paid hosting is planned; billing remains in test mode |
| Configure your own instance's quotas | Follow the hosted workspace's usage limits |

Start with the [self-hosting guide](/docs/deployment/) or try the [workspace](/app). A self-hosted installation does not require a DocKiln subscription or license key. Optional integrations need your own provider credentials and may incur provider charges.

## What the license means

You can use DocKiln commercially, inspect it and modify it under AGPL-3.0. If you modify it and let users interact with that version over a network, you must prominently offer those users the corresponding source of that version under AGPL-3.0. Keep a source link available to your users and update it to your fork when running a modified version.

Calling the HTTP API does not by itself make your application or document content AGPL-licensed. Redistribution and modification have additional conditions: read the [full license](https://github.com/Ayuse/dockiln/blob/main/LICENSE), which governs. The software is supplied without warranty. Dependencies retain their own licenses, and the [DocKiln name](https://github.com/Ayuse/dockiln/blob/main/TRADEMARKS.md) must not be used to imply endorsement of independent services.

## Contribute

Start with [CONTRIBUTING.md](https://github.com/Ayuse/dockiln/blob/main/CONTRIBUTING.md). Focused bug fixes, documentation, accessibility improvements and reproducible reports are welcome. Contributors retain copyright and contribute under the same license. There is no copyright assignment or separate CLA.

Use [issues](https://github.com/Ayuse/dockiln/issues) for bugs and feature requests. Report vulnerabilities through the private process in [SECURITY.md](https://github.com/Ayuse/dockiln/blob/main/SECURITY.md), not a public issue.
