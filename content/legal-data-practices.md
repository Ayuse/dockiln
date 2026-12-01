When you generate a document, DocKiln receives the content you submit, renders the file and makes the result available to your workspace.

## Accounts and workspaces

Your account email identifies your sign-in. Templates, published versions, jobs, API key records and usage belong to a workspace. DocKiln checks workspace access when you request job details or download a file. API keys let a server or automation act for the workspace that issued them. Manage those keys in [workspace settings](/app).

## Generation and storage

A request can include HTML, a public page URL, or a template and its JSON data. DocKiln queues the input for its rendering worker. A URL request fetches content from the supplied site. The hosted application uses Neon Postgres for workspace records and private Google Cloud Storage for managed output files.

If you configure a customer storage destination, the worker writes the result to that destination. Your bucket permissions and lifecycle settings apply to that copy. A file previously downloaded by your application or a recipient is under their control.

## Webhooks and downstream delivery

When you configure an HTTPS callback, DocKiln sends the endpoint a signed event with the document ID and status. A completed event includes the authenticated download path. Your application or automation can fetch the file and send an email or upload it elsewhere. The service you choose for that next step receives the data you pass to it.

## Browser and public tools

The browser uses session information for sign-in and saves your color theme preference in local storage. Public playground tools process demo input in memory or temporary files without adding a job to a workspace history. The service counts demo requests using a keyed hash of the request address to apply hourly limits. Use fictional data when exploring [the playground](/playground).

The [migration assistance form](/contact) stores the reply email and document description you submit so the operator can review your request. Keep passwords, API keys and customer records out of the description.

## Managed sign-in

When managed sign-in is enabled, Neon Managed Better Auth handles verification, password reset and sign-in sessions. If you choose a configured social provider, the browser also visits that provider for authorization. DocKiln stores the verified managed identity's association with its workspace. Connecting a pre-existing workspace requires its original password as proof. DocKiln API keys are issued and checked by DocKiln.
