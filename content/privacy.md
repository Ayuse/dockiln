This page describes how DocKiln processes information in the hosted document service.

## Accounts and workspace data

DocKiln uses your email address to identify your account. Your workspace stores template drafts and published versions, generation history and API key metadata. Keys are shown when issued and stored as hashes. Keep credentials in your server or automation tool's credential store.

When Managed Better Auth is enabled, Neon manages sign-in sessions and sends account emails through the configured email provider. If you choose social sign-in, the selected provider handles its consent and sign-in screens.

## Document input and output

Generation processes the source you submit. Public URL generation requests the page from its hosting service. Hosted workspace outputs use private storage by default and require workspace authentication to download. If you configure customer storage or a webhook, DocKiln sends the file or the configured event to that destination.

Use an output expiry when you only need a temporary download. Availability from DocKiln stops at expiry and a background job handles storage cleanup. External storage settings and any copies you download or email have their own retention.

## Playground and support

Use fictional data in public generators. Playground output is processed in memory or temporary files. Demo and contact endpoints apply request limits. If you request migration assistance, DocKiln stores your reply address and the description you submit so the operator can respond. Avoid including document contents, API keys or customer credentials in a support request.

[Contact DocKiln](/contact) with data handling questions.
