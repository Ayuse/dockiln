# Security policy

## Supported code

Security fixes target the current `main` branch. Older snapshots do not have a separate maintenance or backport commitment. Hosted infrastructure is operated separately from community installations; self-hosting operators are responsible for applying updates.

## Report privately

Do not put exploit details, credentials or customer documents in a public issue or pull request. Use GitHub's **Security → Report a vulnerability** for this repository when that option is available:

https://github.com/Ayuse/dockiln/security/advisories/new

If private reporting is unavailable, use the contact form on the official [DocKiln site](https://dockiln.vercel.app/contact) to request a private security channel. Send only your reply address and a general description at that stage; wait for a private channel before sharing a proof of concept. No response-time SLA or bug bounty is promised.

A useful private report includes the affected commit, deployment mode, prerequisites, expected and observed behavior, impact, and minimal reproduction using synthetic data. Coordinate public disclosure with the maintainer after a fix is available.

## Deployment boundaries

Keep the renderer isolated, with no unrestricted outbound networking, read-only filesystem and bounded resources. Never expose the worker or renderer as an unauthenticated public service. Keep secrets outside Git, use HTTPS and secure cookies for production, and back up data together with the matching encryption key. See [deployment guidance](docs/deployment.md).
