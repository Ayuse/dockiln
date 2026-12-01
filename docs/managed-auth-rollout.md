# Activate Managed Better Auth on the existing DocKiln infrastructure

Auth configuration is scoped to the selected Neon branch. Keep the Managed Better Auth variables unset on production until acceptance on a disposable environment and verification of the existing project’s plan. Neon documents Managed Better Auth on its Free plan. Confirm that the existing project is eligible and that the existing SMTP service can send verification and reset emails before enabling it.

## Configure the provider

1. In Neon project `small-sunset-51983397`, select the intended branch. Enable Managed Better Auth, copy its Auth Base URL, and set the app name to DocKiln. Add `https://dockiln.vercel.app` as a trusted origin for production. Disable localhost on the production branch.
2. Enable email and password, require email verification by **link**, and enable **revoke sessions on password reset**. Set custom SMTP using the existing approved transport and a verified DocKiln sender. Enter SMTP credentials directly in Neon and test delivery.
3. Register DocKiln-owned Google and GitHub OAuth apps. Copy the exact callback values from Neon for each provider. They follow `{NEON_AUTH_BASE_URL}/callback/google` and `{NEON_AUTH_BASE_URL}/callback/github`. Use the app origin for Google’s authorized JavaScript origin if requested. Configure OAuth credentials directly in Neon. Replace Google shared credentials before enabling Google on DocKiln.
4. Set the exact branch URL as `NEON_AUTH_BASE_URL` on Cloud Run API and configure a random 32-byte-or-longer `NEON_AUTH_COOKIE_SECRET` via a pinned Secret Manager version attached to the existing API identity. Set `NEON_AUTH_PROVIDERS=google,github` only for providers that have passed consent and callback checks. The worker, renderer and Vercel do not need these settings. Use an HTTPS deployment for the Secure cookies.

See the [Neon production checklist](https://neon.com/docs/auth/production-checklist), [OAuth setup](https://neon.com/docs/auth/guides/setup-oauth) and [email verification](https://neon.com/docs/auth/guides/email-verification).

## Database and existing accounts

Take an application PostgreSQL and document storage recovery checkpoint as described in [parity operations](parity-operations.md). Apply migrations 005–007 once as a migration-capable role, with service auto-migration disabled. Grant the existing application runtime role DML on the new application tables only. It does not need write access to the `neon_auth` schema.

Existing users can continue using the original DocKiln login until they link. A matching verified Neon email triggers an explicit ownership challenge with the original DocKiln password. A unique branch/subject mapping points to the existing tenant. The link revokes that workspace’s legacy sessions without rotating any API keys. Legacy passwords are retained for rollback and are never sent to Neon or imported as hashes. For a forgotten original password, use an operator-assisted ownership review. A Neon password reset alone cannot claim an existing DocKiln workspace.

For an auth incident, first roll back to the same application and schema with Managed Better Auth configuration disabled. Unlinked users and original passwords work in that mode. Neon-only users temporarily need the managed service restored and cannot use the old login. Keep the mappings and use the same Neon branch when re-enabling. For a cross-version rollback to the pre-parity API, follow the coordinated database and object recovery plan. Reconcile jobs, newly created identities and writes made after the recovery checkpoint before returning traffic.

## Acceptance before promotion

Exercise signup, verification delivery and resend, successful and failed login, OAuth consent and denial per provider, password reset with a valid, replayed and expired link, explicit workspace linking, account and tenant isolation, logout, existing API keys and expired sessions across tabs. Confirm that Cloud Run request and application logging policies do not retain sensitive callback URLs. Verify the visible theme, links, workspace preview and downloads through the Vercel origin. Keep the original production deployment serving while the new auth integration is unverified.
