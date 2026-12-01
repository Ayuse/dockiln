import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const origin = process.env.DOCKILN_ORIGIN;
const key = process.env.DOCKILN_API_KEY;
if (!origin || !key) throw Error("Set DOCKILN_ORIGIN and DOCKILN_API_KEY.");
const headers = { authorization: "Bearer " + key };
const response = await fetch(new URL("/v1/documents", origin), {
  method: "POST",
  headers: {
    ...headers,
    "content-type": "application/json",
    "idempotency-key": randomUUID(),
  },
  body: JSON.stringify({
    html: "<h1>Order DK-104</h1><p>Two paper samples</p>",
    filename: "order.pdf",
    print: { width: "4in", height: "6in", margins: { top: "12mm" } },
    processing: { metadata: { title: "Order DK-104" } },
    sandbox: true,
    response: "binary",
  }),
});
let output = response;
if (response.status === 202) {
  const { id } = await response.json();
  for (let attempt = 0; attempt < 30; attempt++) {
    await wait(1000);
    const status = await fetch(new URL("/v1/documents/" + id, origin), {
      headers,
    });
    if (!status.ok) throw Error("Polling returned HTTP " + status.status);
    const job = await status.json();
    if (job.status === "failed") throw Error(job.error);
    if (job.download) {
      output = await fetch(new URL(job.download, origin), { headers });
      break;
    }
  }
}
if (
  !output.ok ||
  !output.headers.get("content-type")?.startsWith("application/pdf")
)
  throw Error("PDF unavailable. Check the job location and its status.");
await writeFile("order.pdf", Buffer.from(await output.arrayBuffer()));
