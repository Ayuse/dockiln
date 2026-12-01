Use ordinary HTTPS requests from your application or automation host. Every client uses the same tenant-scoped API key.

| Environment | Starting point | Credentials |
| --- | --- | --- |
| Node.js | [Download the job client](/examples/client.mjs) and call the example below | Server-side environment |
| Next.js | [Invoice generation tutorial](/guides/nextjs-invoice) | Route handler or server action |
| Python | [CSV to certificates](/guides/csv-certificates) | Environment variables |
| PHP 8 | [Download the CLI example](/examples/document.php), then run `php document.php` | Environment variables |
| n8n | [Order to PDF to email](/guides/n8n-order-email) | HTTP Header Auth and SMTP credentials |
| Make or Zapier | Use a generic HTTP action to post a document, store its ID, and poll the status from a later step | Private connection or credential store |

```js
import { writeFile } from 'node:fs/promises';
import { generatePdf } from './client.mjs';
await writeFile('confirmation.pdf', await generatePdf({html:'<h1>Order confirmed</h1>'}));
```

On HTTP 429, stop submitting new jobs and inspect usage. Poll existing jobs after the rate window resets. The n8n example is an importable workflow. Make and Zapier are configuration guidance for their HTTP actions. [API reference](/docs) · [Pagination guide](/guides/pagination).
