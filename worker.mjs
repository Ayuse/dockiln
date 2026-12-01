import { db, transaction, now, id } from "./db.mjs";
import { render } from "./render-client.mjs";
import { publicRequest } from "./outbound.mjs";
import { store } from "./storage.mjs";
import { unseal, sign } from "./webhooks.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";

async function compress(pdf) {
  const directory = await mkdtemp(join(tmpdir(), "dockiln-"));
  try {
    const original = join(directory, "original.pdf");
    const output = join(directory, "compressed.pdf");
    await writeFile(original, pdf, { mode: 0o600 });
    await promisify(execFile)(
      "qpdf",
      [
        "--object-streams=generate",
        "--recompress-flate",
        "--compression-level=9",
        original,
        output,
      ],
      { timeout: 5000 },
    );
    const result = await readFile(output);
    return result.length < pdf.length ? result : pdf;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
function claim() {
  return transaction(() => {
    const job = db
      .prepare(
        "SELECT * FROM jobs WHERE (status='queued' AND updated<=?) OR (status='running' AND updated<?) ORDER BY created LIMIT 1",
      )
      .get(now(), now() - 90000);
    if (!job) return null;
    db.prepare(
      "UPDATE jobs SET status='running', attempts=attempts+1, updated=? WHERE id=?",
    ).run(now(), job.id);
    return job;
  });
}
function finish(job, status, error, storage) {
  transaction(() => {
    db.prepare(
      "UPDATE jobs SET status=?,error=?,storage=?,updated=? WHERE id=?",
    ).run(status, error, storage, now(), job.id);
    const hook = db
      .prepare("SELECT url,secret FROM hooks WHERE tenant=?")
      .get(job.tenant);
    if (!hook) return;
    const event = id();
    const payload = JSON.stringify({
      id: event,
      type: "document." + status,
      document: {
        id: job.id,
        status,
        error,
        download:
          status === "completed"
            ? "/v1/documents/" +
              job.id +
              (job.format === "pdf" ? "/pdf" : "/file")
            : null,
      },
    });
    db.prepare(
      "INSERT INTO deliveries(id,job,url,secret,payload,next) VALUES(?,?,?,?,?,?)",
    ).run(event, job.id, hook.url, hook.secret, payload, now());
  });
}
async function processJob(job) {
  try {
    if (job.attempts >= 3) throw Error("Job recovery limit reached.");
    const input = JSON.parse(job.source);
    if (input.url) input.html = (await publicRequest(input.url)).html;
    let pdf = await render({
      definition: input.definition,
      data: input.data,
      page: input.page,
      html: input.html,
      format: job.format,
      controls: input.controls,
    });
    if (input.compress) pdf = await compress(pdf);
    const storage = await store(
      job.tenant,
      job.id,
      pdf,
      input.delivery,
      job.format,
      input.destination,
    );
    finish(job, "completed", null, storage);
  } catch (error) {
    if (error.transient && job.attempts < 2) {
      db.prepare("UPDATE jobs SET status='queued',updated=? WHERE id=?").run(
        now() + 1000 * (job.attempts + 1),
        job.id,
      );
      return;
    }
    const message =
      error.code === "ENOENT"
        ? "A required rendering or compression service is unavailable."
        : error.message;
    finish(job, "failed", message.slice(0, 350), null);
  }
}
export async function deliverOne(send = publicRequest) {
  const row = transaction(() => {
    const event = db
      .prepare(
        "SELECT * FROM deliveries WHERE status='pending' AND next<=? ORDER BY next LIMIT 1",
      )
      .get(now());
    if (event)
      db.prepare("UPDATE deliveries SET next=? WHERE id=?").run(
        now() + 30000,
        event.id,
      );
    return event;
  });
  if (!row) return false;
  let delivered = false;
  try {
    const timestamp = Math.floor(now() / 1000).toString();
    const result = await send(row.url, {
      httpsOnly: true,
      body: row.payload,
      headers: {
        "content-type": "application/json",
        "x-dockiln-event": row.id,
        "x-dockiln-timestamp": timestamp,
        "x-dockiln-signature": sign(unseal(row.secret), timestamp, row.payload),
      },
    });
    delivered = result.status >= 200 && result.status < 300;
  } catch {}
  const delay = [5000, 30000, 120000, 600000][row.attempts];
  db.prepare(
    "UPDATE deliveries SET status=?,attempts=attempts+1,next=? WHERE id=?",
  ).run(
    delivered ? "delivered" : delay ? "pending" : "failed",
    now() + (delay || 0),
    row.id,
  );
  return true;
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  while (!stopping) {
    try {
      const job = claim();
      if (job) await processJob(job);
      const sent = await deliverOne();
      if (!job && !sent) await wait(350);
    } catch (error) {
      console.error("Worker iteration failed:", error.code || error.name);
      await wait(1000);
    }
  }
}
