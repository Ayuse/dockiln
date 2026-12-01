# DocKiln deployment access

The user approved the scoped deployment setup on December 1, 2026. The
production GitHub environment permits only the main branch. Google federation
is configured with short-lived credentials. Vercel's project-scoped token is
stored as the environment secret `VERCEL_TOKEN` and expires March 1, 2027.
No personal CLI credential or Google service-account key was copied to CI.

The access verification workflow is `.github/workflows/deployment-access.yml`,
dispatched on main. Credentials are available inside this GitHub Actions
production job, not directly inside an arbitrary Codex cloud terminal.

## Approved permission boundaries

1. Create a Vercel token scoped to project `prj_1EIsiTRU1HfkFqskGHSft4ZbdzdA`
   (DocKiln), expiring after 90 days. Store it directly in the `production`
   GitHub environment of private repository `Ayuse/dockiln` as `VERCEL_TOKEN`.
   Never copy the owner's existing personal token or print credential values.
2. Restrict that GitHub environment to workflows running from `main`. No fork
   pull-request, arbitrary-branch or pull_request_target deployment workflow.
   Release workflow must test an exact source commit before deployment; ordinary
   pushes to the development branch do not automatically release production.
3. Create `dockiln-deployer` in Google project `dockiln-ayuse-20261201` and a
   GitHub OIDC workload identity provider. Restrict trust to numeric repository
   ID `1478619972`, owner ID `33384123`, ref `refs/heads/main`, and the production
   environment subject. Grant workloadIdentityUser on this deployer only.
4. Give the deployer Cloud Run developer access to the existing DocKiln API,
   worker and renderer services, Artifact Registry writer on the `dockiln`
   repository, serviceAccountUser on those three runtime service accounts, and
   the project service-usage permission needed for API requests. No Owner,
   Editor, project IAM admin, service-account key, billing permission, public
   bucket, or public worker/renderer change.

This is persistent delegation to the repository, even though Google credentials
issued per run are short-lived. Trusted repository writers can request releases.
Revocation: delete the Vercel token/GitHub secret and remove the workload identity
binding. Token expiry requires renewal after 90 days.

## Verification and remaining release integration

The workflow tests real Cloud Run revisions with no traffic and a Vercel preview
deployment without promoting it to production. Run it successfully before reporting access fixed.
Then integrate the tested release workflow with the active cloud build's actual
migration/auth requirements, exact commit validation, rollback and smoke checks.
Do not blindly run the provisioning script or deploy unfinished code.

Neon Auth administration is separate from existing runtime database access.
The Cloud Run services already have the dedicated runtime database credential
through Secret Manager. Do not grant that role database-owner privileges.
Neon Auth provider configuration, OAuth apps, email sender, and any privileged
migration credential must be configured through authorized project-specific
access and verified separately before auth cutover. No provider credentials
should be pasted into chat or committed to Git.

GitHub uses immutable OIDC subjects. The required subject is
`repo:Ayuse@33384123/dockiln@1478619972:environment:production`.

## Verified December 1, 2026

GitHub Actions run [46647333532](https://github.com/Ayuse/dockiln/actions/runs/46647333532)
passed all steps at commit `3573be7`: Google federation, reading the existing
services/registry, deploying three no-traffic revisions, Vercel project access,
and creating a preview that reached READY. Original production traffic remained
on the original API/worker/renderer revisions. This is a deployment-permission
test, not acceptance or promotion of the new homepage/auth application.

Use the Vercel REST deployment API with the project-scoped token. CLI 54.18.0
attempts a user-profile lookup and fails with User not found for this identity;
do not expand token scope to work around that. The working request and readiness
poll are in the workflow. Neon, OAuth, SMTP and migrations remain separate
production release prerequisites.
