// Offline cutover. Leave source files untouched; refuse to merge deployments.
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { cloudFile } from "../cloud/bucket.mjs";
import { mediaTypes, verified } from "../output.mjs";
import { decodeSource, encodeSource } from "../job-source.mjs";
import { unseal } from "../webhooks.mjs";
if (!process.env.DATABASE_URL || !process.env.GCS_BUCKET || !process.argv[2])
  throw Error(
    "Supply DATABASE_URL, GCS_BUCKET and a stopped SQLite data directory.",
  );
const { db, transaction } = await import("../db.mjs");
const directory = resolve(process.argv[2]);
const source = new DatabaseSync(join(directory, "dockiln.sqlite"), {
  readOnly: true,
});
const tables = [
  "tenants",
  "managed_identities",
  "sessions",
  "keys",
  "templates",
  "versions",
  "jobs",
  "hooks",
  "deliveries",
  "rate_buckets",
  "public_budget",
  "migration_requests",
  "destinations",
  "auth_budget",
  "request_logs",
  "billing_customers",
  "staged_outputs",
];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
async function copyOutput(row) {
  if (
    !uuid.test(row.tenant) ||
    !uuid.test(row.id) ||
    !Object.hasOwn(mediaTypes, row.format)
  )
    throw Error("Invalid local output identifier.");
  const key = row.tenant + "/" + row.id + "." + row.format;
  const bytes = await readFile(join(directory, "documents", key));
  if (!verified(bytes, row.format)) throw Error("Incomplete source document.");
  const object = cloudFile(key);
  try {
    await object.save(bytes, {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: {
        contentType: mediaTypes[row.format],
        cacheControl: "private, no-store",
      },
    });
  } catch (error) {
    if (Number(error.code) !== 412) throw error;
  }
  const [stored] = await object.download();
  if (!bytes.equals(stored))
    throw Error("Target object differs; import stopped.");
  row.storage = "gcs";
}
try {
  source.exec("BEGIN");
  await transaction(async () => {
    // Lock all target tables throughout the offline import. Recheck for
    // existing rows after acquiring locks, including non-transactional writers.
    const { lockImportTables } = await import("../db.mjs");
    await lockImportTables(tables);
    for (const table of tables) {
      if (await db.prepare("SELECT 1 FROM " + table + " LIMIT 1").get())
        throw Error("Destination must be empty.");
    }
    for (const table of tables) {
      if (
        !source
          .prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
          .get(table)
      ) {
        if (
          [
            "managed_identities",
            "auth_budget",
            "request_logs",
            "billing_customers",
            "staged_outputs",
          ].includes(table)
        )
          continue; // Added with the Postgres adapter
        throw Error("Migrate the source database before import.");
      }
      for (const row of source.prepare("SELECT * FROM " + table).iterate()) {
        if (table === "staged_outputs") {
          const job = source
            .prepare("SELECT tenant,status,format FROM jobs WHERE id=?")
            .get(row.job);
          if (!job || !["queued", "running"].includes(job.status) || !row.ready)
            continue;
          if (row.storage === "local") {
            await copyOutput({
              id: row.id,
              tenant: job.tenant,
              format: job.format,
            });
            row.storage = "gcs";
          }
        }
        if (table === "hooks" || table === "deliveries") unseal(row.secret);
        if (table === "destinations") unseal(row.config);
        if (table === "jobs") {
          const protectedInput = Boolean(JSON.parse(row.source).sealed);
          const input = decodeSource(row.source);
          if (input.destination) unseal(input.destination);
          if (row.status === "completed" && row.storage === "local")
            await copyOutput(row);
          if (row.status === "queued" || row.status === "running") {
            input.fenced = true;
            row.source = encodeSource(input, protectedInput);
          }
        }
        const columns = Object.keys(row);
        if (!columns.every((name) => /^[a-z_]+$/.test(name)))
          throw Error("Invalid source schema.");
        await db
          .prepare(
            "INSERT INTO " +
              table +
              "(" +
              columns.join(",") +
              ") VALUES(" +
              columns.map(() => "?").join(",") +
              ")",
          )
          .run(...Object.values(row));
      }
    }
  });
  console.log("Verified output copies and committed the SQLite import.");
} finally {
  source.close();
  await db.close();
}
