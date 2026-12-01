import { notify } from "./cloud/tasks.mjs";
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
async function claim(key) {
  return await transaction(async () => {
    const job = await db
      .prepare(
        "SELECT * FROM jobs WHERE ((status='queued' AND updated<=?) OR (status='running' AND updated<?)) " +
          (key ? "AND id=? " : "") +
          "ORDER BY created LIMIT 1",
      )
      .get(now(), now() - 90000, ...(key ? [key] : []));
    if (!job) return null;
    await db
      .prepare(
        "UPDATE jobs SET status='running', attempts=attempts+1, updated=? WHERE id=?",
      )
      .run(now(), job.id);
    return job;
  });
}
async function finish(job, status, error, storage) {
  const eventId = await transaction(async () => {
    const updated = await db
      .prepare(
        "UPDATE jobs SET status=?,error=?,storage=?,updated=? WHERE id=? AND status='running' AND attempts=?",
      )
      .run(status, error, storage, now(), job.id, job.attempts + 1);
    if (!updated.changes) return;
    const hook = await db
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
    await db
      .prepare(
        "INSERT INTO deliveries(id,job,url,secret,payload,next) VALUES(?,?,?,?,?,?)",
      )
      .run(event, job.id, hook.url, hook.secret, payload, now());
    return event;
  });
  if (eventId) await notify("delivery", eventId);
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
      input.fenced ? job.id + "-a" + (job.attempts + 1) : job.id,
      pdf,
      input.delivery,
      job.format,
      input.destination,
    );
    await finish(job, "completed", null, storage);
  } catch (error) {
    if (error.transient && job.attempts < 2) {
      await db
        .prepare(
          "UPDATE jobs SET status='queued',updated=? WHERE id=? AND status='running' AND attempts=?",
        )
        .run(now() + 1000 * (job.attempts + 1), job.id, job.attempts + 1);
      return;
    }
    const message =
      error.code === "ENOENT"
        ? "A required rendering or compression service is unavailable."
        : error.message;
    await finish(job, "failed", message.slice(0, 350), null);
  }
}
export async function deliverOne(send = publicRequest, key) {
  const row = await transaction(async () => {
    const event = await db
      .prepare(
        "SELECT * FROM deliveries WHERE status='pending' AND next<=? " +
          (key ? "AND id=? " : "") +
          "ORDER BY next LIMIT 1",
      )
      .get(now(), ...(key ? [key] : []));
    if (event) {
      event.lease = now() + 30000;
      await db
        .prepare("UPDATE deliveries SET next=? WHERE id=?")
        .run(event.lease, event.id);
    }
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
  await db
    .prepare(
      "UPDATE deliveries SET status=?,attempts=attempts+1,next=? WHERE id=? AND next=? AND status='pending'",
    )
    .run(
      delivered ? "delivered" : delay ? "pending" : "failed",
      now() + (delay || 0),
      row.id,
      row.lease,
    );
  if (!delivered && delay) await notify("delivery", row.id, now() + delay);
  return true;
}
export async function handleJob(key) {
  const job = await claim(key);
  if (job) await processJob(job);
  const row = await db.prepare("SELECT status FROM jobs WHERE id=?").get(key);
  return !row || ["failed", "completed"].includes(row.status);
}
export async function reconcile(send) {
  const due = await db
    .prepare(
      "SELECT id FROM jobs WHERE (status='queued' AND updated<=?) OR (status='running' AND updated<?) ORDER BY updated LIMIT 100",
    )
    .all(now(), now() - 90000);
  const pending = await db
    .prepare(
      "SELECT id FROM deliveries WHERE status='pending' AND next<=? ORDER BY next LIMIT 100",
    )
    .all(now());
  for (const [kind, rows] of [
    ["job", due],
    ["delivery", pending],
  ]) {
    for (let i = 0; i < rows.length; i += 10)
      await Promise.all(rows.slice(i, i + 10).map((row) => send(kind, row.id)));
  }
}
if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      stopping = true;
    });
  while (!stopping) {
    try {
      const job = await claim();
      if (job) await processJob(job);
      const sent = await deliverOne();
      if (!job && !sent) await wait(350);
    } catch (error) {
      console.error("Worker iteration failed:", error.code || error.name);
      await wait(1000);
    }
  }
}
