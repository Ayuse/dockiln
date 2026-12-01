import { notify } from "./cloud/tasks.mjs";
import { db, transaction, now, id } from "./db.mjs";
import { render } from "./render-client.mjs";
import { publicRequest } from "./outbound.mjs";
import { store, removeOutput, load } from "./storage.mjs";
import { unseal, sign } from "./webhooks.mjs";
import { decodeSource } from "./job-source.mjs";
import { materialize } from "./source-assets.mjs";
import { processPdf } from "./pdf-processing.mjs";
import { setTimeout as wait } from "node:timers/promises";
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
  const eventIds = await transaction(async () => {
    const { filename, destination, fenced, callback } = decodeSource(
      job.source,
    );
    const updated = await db
      .prepare(
        "UPDATE jobs SET status=?,error=?,storage=?,source=?,updated=? WHERE id=? AND status='running' AND attempts=?",
      )
      .run(
        status,
        error,
        storage,
        JSON.stringify({
          filename,
          destination,
          fenced: storage === "object" ? false : fenced,
        }),
        now(),
        job.id,
        job.attempts + 1,
      );
    if (!updated.changes) return;
    const hook = await db
      .prepare("SELECT url,secret FROM hooks WHERE tenant=?")
      .get(job.tenant);
    const events = [];
    const targets = [hook, callback].filter(Boolean);
    for (const target of targets) {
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
        .run(event, job.id, target.url, target.secret, payload, now());
      events.push(event);
    }
    return events;
  });
  for (const event of eventIds || []) await notify("delivery", event);
}
async function renderOutput(job, input) {
  const pageSource =
    input.url || input.html
      ? await materialize(
          input,
          input.auth ? JSON.parse(unseal(input.auth)) : undefined,
        )
      : {};
  let pdf = await render({
    definition: input.definition,
    data: input.data,
    page: input.page,
    ...pageSource,
    format: job.format,
    controls: input.controls,
    print: input.print,
    processing: input.processing,
    sandbox: Boolean(job.sandbox),
  });
  if (input.compress || input.protection)
    pdf = await processPdf(
      pdf,
      input.protection
        ? { protection: JSON.parse(unseal(input.protection)) }
        : {},
      input.compress,
    );
  return pdf;
}
async function outputForDelivery(job, input) {
  if (input.delivery !== "object") return renderOutput(job, input);
  const staged = await db
    .prepare("SELECT id,storage FROM staged_outputs WHERE job=? AND ready=1")
    .get(job.id);
  if (staged)
    return load({
      ...staged,
      tenant: job.tenant,
      format: job.format,
      source: "{}",
    });
  const bytes = await renderOutput(job, input);
  const stagingId = id(),
    backend = process.env.GCS_BUCKET ? "gcs" : "local";
  // Reserve a cleanup record before writing bytes. Only the current lease may
  // promote this object for reuse by another dispatch.
  await db
    .prepare(
      "INSERT INTO staged_outputs(id,job,storage,created) VALUES(?,?,?,?)",
    )
    .run(stagingId, job.id, backend, now());
  await store(job.tenant, stagingId, bytes, "local", job.format);
  const promoted = await db
    .prepare(
      "UPDATE staged_outputs SET ready=1 WHERE id=? AND EXISTS (SELECT 1 FROM jobs WHERE id=? AND status='running' AND attempts=?)",
    )
    .run(stagingId, job.id, job.attempts + 1);
  if (!promoted.changes) throw Error("Job lease was superseded.");
  return bytes;
}
async function processJob(job) {
  try {
    if (job.attempts >= 3) throw Error("Job recovery limit reached.");
    const input = decodeSource(job.source);
    const pdf = await outputForDelivery(job, input);
    const storage = await store(
      job.tenant,
      input.delivery !== "object" && input.fenced
        ? job.id + "-a" + (job.attempts + 1)
        : job.id,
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
async function discardStaging() {
  const stale = await db
    .prepare(
      "SELECT s.id,s.storage,j.tenant,j.format FROM staged_outputs s JOIN jobs j ON j.id=s.job WHERE j.status IN ('failed','completed') OR (s.ready=0 AND s.created<?) ORDER BY s.created LIMIT 25",
    )
    .all(now() - 180000);
  for (const item of stale) {
    try {
      await removeOutput({ ...item, source: "{}" });
      await db.prepare("DELETE FROM staged_outputs WHERE id=?").run(item.id);
    } catch {
      console.error("Staged document deletion will retry.");
    }
  }
}
export async function expireOutputs() {
  await discardStaging();
  await db
    .prepare("DELETE FROM request_logs WHERE created<?")
    .run(now() - 7 * 86400000);
  const rows = await db
    .prepare(
      "SELECT * FROM jobs WHERE expires_at<=? AND storage IS NOT NULL AND status='completed' ORDER BY expires_at LIMIT 25",
    )
    .all(now());
  for (const row of rows) {
    try {
      await removeOutput(row);
      await db
        .prepare(
          "UPDATE jobs SET storage=NULL,source='{}' WHERE id=? AND expires_at<=?",
        )
        .run(row.id, now());
    } catch {
      console.error("Expired output deletion will retry.");
    }
  }
}
export async function reconcile(send) {
  await expireOutputs();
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
  let lastCleanup = 0;
  while (!stopping) {
    try {
      if (now() - lastCleanup > 60000) {
        lastCleanup = now();
        await expireOutputs();
      }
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
