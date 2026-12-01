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

## Release from the protected GitHub environment

The **Release DocKiln** workflow is manually dispatched on `main`. The requested full SHA must equal the actual dispatch commit. The access-check workflow and release workflow share a concurrency group. Vercel Git deployments from main are disabled in `vercel.json`. The approved project API handles preview creation and canonical promotion. The token expiry is March 1, 2027.

```bash
git fetch origin main
release_sha=$(git rev-parse origin/main)
gh workflow run release.yml -R Ayuse/dockiln --ref main -f release_sha="$release_sha" -f phase=prepare
gh run list -R Ayuse/dockiln -w release.yml --commit "$release_sha"
```

**Prepare** runs lint, typecheck, the public build, application/browser tests, PostgreSQL/cloud fixtures and contrast checks without production secrets. It passes the tested static build to a fresh runner, builds the three Linux images from a Git archive of the same SHA, and exercises the images together through Compose. The project API receives the tested frontend files, the matching gateway and route configuration. Preview runtime settings must be isolated from production data. Dynamic preview features require a configured preview backend. The job publishes the same tested images to the existing Google registry. Its `release-receipt` artifact contains the immutable image digests, preview deployment ID, previous canonical deployment ID and service traffic allocations. It expires after 14 days. Prepare leaves Cloud Run revisions, the production alias, Neon and live sign-in alone.

Subsequent dispatches require the same SHA and the successful **prepare** run ID. The workflow verifies the repository run, event, branch, workflow path, success and artifact identity. If main advances before cutover, prepare the new main SHA. Capture and archive the receipt with the operator's backup before its artifact expires. To dispatch a phase after its prerequisites are satisfied:

```bash
gh workflow run release.yml -R Ayuse/dockiln --ref main \
  -f release_sha="$release_sha" -f candidate_run="$prepare_run_id" -f phase="$phase"
```

| Phase | When the operator runs it | Effect |
| --- | --- | --- |
| `hold` | The maintenance window is open, live traffic still matches the receipt, and the authorized database, storage, Tasks and Scheduler operators are ready. | Provisions the candidate's maintenance-only API revision and returns 503 to new API requests. Drain accepted work, pause dispatch, and capture consistent backups. |
| `stage` | The owner has restored a rehearsal copy, applied production migrations 001–007 under the migration role, verified existing data and runtime grants, and completed the auth provider/sender rehearsal below. | Updates only the three existing Cloud Run services using receipt digests and zero traffic. API and worker have auto-migration disabled. The API remains in maintenance. |
| `promote` | Inspect the staged revisions, pinned bindings, provider settings, previous traffic and backup; coordinate queue/scheduler resumption and canonical OAuth verification with the operator. | Builds the production deployment from the recorded Vercel preview with production environment settings. Checks the canonical alias, then routes renderer, worker and API in that order. New writes can resume when API traffic opens. |
| `verify` | After dispatch resumes. Bind an authorized disposable workspace key as production environment secret `DOCKILN_VERIFY_KEY`, then revoke it after the check. | Checks health, managed sign-in configuration, login route, idempotent jobs, GCS-backed PDF content and image dimensions. A local authorized operator can alternatively run `scripts/check-release.mjs`. Complete real inbox and OAuth acceptance in a browser. |
| `restore` | Before reopening writes, with the API on the captured maintenance revision and the pre-migration data/object pair already restored and checked. | Returns Vercel and Cloud Run to the receipt's exact deployments and percentages. After customer writes, reconcile them and use the forward-recovery instructions first. |

**External prerequisites** belong to the existing authorized operators. The deployment identity has no migration-owner, bucket-backup, Tasks/Scheduler administration or Neon control-plane credentials. It does not create roles, IAM bindings, secrets, OAuth clients or subscriptions.

- Use the protected owner connection to the existing Neon project and branch. Back up the application schema and matching private GCS objects; rehearse restoration. Apply migrations 005–007 if 001–004 are already present. Compare workspace, key, usage and document state, verify the new table grants, and retain the restricted runtime role.
- Enable Managed Better Auth for the intended production branch. Verify the exact trusted origin, required email verification with links, reset-session revocation, disabled production localhost access, and a working DocKiln-owned SMTP sender. Verify delivered verification, resend and reset messages in the authorized inbox.
- Configure and rehearse DocKiln-owned Google and GitHub apps, their branch-specific Neon callback URLs, consent, cancellation, verified identity and existing-workspace ownership proof. Keep legacy login available for unlinked users. Recheck on the canonical site after opening.
- Supply production environment **variables** `NEON_AUTH_BASE_URL`, `NEON_AUTH_PROVIDERS` (the verified providers), and `NEON_AUTH_COOKIE_SECRET_VERSION` (numeric version of `dockiln-neon-auth-cookie`). Verify the existing API runtime identity can read that specific version. Keep its value in Secret Manager. After checking the backup, schema, runtime and auth evidence, set `DOCKILN_SCHEMA_AUTH_READY_SHA` to the exact release SHA. Clear it when the window closes. For a pre-open restore only, set `DOCKILN_RESTORED_SHA` after verifying the matched restored data and closed admissions.
- The receipt and readiness markers do not grant database or provider access. A stage startup failure keeps normal admissions closed. A partial promotion can be retried with the same receipt if state still matches the expected baseline or the selected candidate. Record actual state first. Avoid a database rewind after new work is admitted.

Use the schema, backup, preservation, budget and acceptance details in the [managed auth release runbook](managed-auth-release.md). For this credential route, dispatch the workflow phases in place of the local Vercel/Cloud Run mutation commands in that document.
