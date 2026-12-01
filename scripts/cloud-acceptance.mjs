// Invoked by test:cloud in an isolated Postgres database and GCS emulator.
import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import sharp from "sharp";
import gateway from "../api/gateway.js";
import { presets } from "../templates.mjs";

assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
assert.equal(new URL(process.env.DOCKILN_LOCAL_GCS).hostname, "127.0.0.1");
const { db } = await import("../db.mjs");
const dir = await mkdtemp(tmpdir() + "/dockiln-cloud-");
const children = new Set();
async function address() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  return "http://127.0.0.1:" + port;
}
const api = await address(),
  worker = await address(),
  renderer = await address();
const env = {
  ...process.env,
  DATA_DIR: dir + "/unused",
  HOST: "127.0.0.1",
  GATEWAY_SECRET: randomBytes(32).toString("hex"),
  RENDER_SERVICE_URL: renderer,
  TASK_QUEUE_PATH: "projects/fixture/locations/us-east4/queues/render",
  TASK_WORKER_URL: "https://worker.example.invalid",
  TASK_INVOKER_EMAIL: "invoker@fixture.iam.gserviceaccount.com",
  TASK_CAPTURE: dir + "/tasks",
  DB_AUTO_MIGRATE: "false",
  COOKIE_SECURE: "true",
  MONTHLY_QUOTA: "2",
  WEBHOOK_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
};
Object.assign(process.env, {
  NODE_ENV: "test",
  GATEWAY_SECRET: env.GATEWAY_SECRET,
  DOCKILN_API_ORIGIN: api,
});
async function launch(file, origin, ready, overrides = {}) {
  const child = spawn(
    process.execPath,
    ["--import", "./fixtures/cloud-tasks.mjs", file],
    {
      env: { ...env, PORT: new URL(origin).port, ...overrides },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  children.add(child);
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null)
      throw Error(file + " exited " + child.exitCode);
    if (
      await fetch(origin + ready).then(
        () => true,
        () => false,
      )
    )
      return child;
    await delay(100);
  }
  throw Error(file + " startup timed out");
}
async function stop(child) {
  const exited = once(child, "exit");
  child.kill();
  await exited;
  children.delete(child);
}
let apiProcess, owner, outsider, tenant, job;
const path = "/v1/documents";
function call(route, method = "GET", value, credential = owner, extra = {}) {
  return gateway.fetch(
    new Request(
      "https://front.example/api/gateway?__dk_path=" +
        encodeURIComponent(route.slice(1)),
      {
        method,
        headers: {
          "content-type": "application/json",
          "x-vercel-forwarded-for": "192.0.2.5",
          ...(credential ? { cookie: credential } : {}),
          ...extra,
        },
        body: value === undefined ? undefined : JSON.stringify(value),
      },
    ),
  );
}
async function register() {
  const r = await call(
    "/v1/auth/register",
    "POST",
    { email: randomUUID() + "@example.test", password: randomUUID() },
    "",
  );
  assert.equal(r.status, 201);
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
  return { cookie: cookie.split(";")[0], id: (await r.json()).id };
}
function task(kind, id) {
  return fetch(worker + "/tasks/" + kind, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
}
before(async () => {
  await launch("renderer.mjs", renderer, "/health", {
    RENDER_HTTP_PORT: new URL(renderer).port,
  });
  await launch("cloud/task-worker.mjs", worker, "/tasks/reconcile");
  apiProcess = await launch("server.mjs", api, "/health");
  const first = await register();
  owner = first.cookie;
  tenant = first.id;
  outsider = (await register()).cookie;
});
after(async () => {
  await Promise.all([...children].map(stop));
  await db.close();
  await rm(dir, { recursive: true, force: true });
});
test("gateway protects the origin, keeps the session same-origin and forwards CSRF context", async () => {
  assert.equal((await fetch(api + "/health")).status, 403);
  assert.equal((await call("/v1/account")).status, 200);
  assert.equal(
    (
      await call("/v1/auth/logout", "POST", {}, owner, {
        "sec-fetch-site": "cross-site",
      })
    ).status,
    403,
  );
  assert.equal((await call("/tasks/reconcile", "POST", {})).status, 404);
});
test("committed job survives a lost enqueue and API restart; OIDC reconciliation and duplicate dispatch produce one private PDF", async () => {
  await writeFile(env.TASK_CAPTURE + ".offline", "");
  const payload = {
    html: "<h1>Persisted cloud fixture</h1><p style='break-before:page'>Second page</p>",
  };
  const responses = await Promise.all(
    [1, 2].map(() =>
      call(path, "POST", payload, owner, { "idempotency-key": "retry" }),
    ),
  );
  for (const r of responses) assert.equal(r.status, 202);
  const ids = await Promise.all(
    responses.map(async (r) => (await r.json()).id),
  );
  assert.equal(ids[0], ids[1]);
  job = ids[0];
  assert.equal(
    (await call(path + "/" + job, "GET", undefined, outsider)).status,
    404,
  );
  await stop(apiProcess);
  apiProcess = await launch("server.mjs", api, "/health", {
    DATA_DIR: dir + "/empty",
  });
  await rm(env.TASK_CAPTURE + ".offline");
  assert.equal((await task("reconcile")).status, 204);
  const captured = JSON.parse(
    (await readFile(env.TASK_CAPTURE, "utf8")).trim().split("\n").at(-1),
  );
  assert.equal(captured.parent, env.TASK_QUEUE_PATH);
  assert.deepEqual(captured.task.httpRequest.oidcToken, {
    audience: env.TASK_WORKER_URL,
    serviceAccountEmail: env.TASK_INVOKER_EMAIL,
  });
  assert.equal(
    captured.task.httpRequest.url,
    env.TASK_WORKER_URL + "/tasks/job",
  );
  assert.deepEqual(
    JSON.parse(Buffer.from(captured.task.httpRequest.body, "base64")),
    { id: job },
  );
  const sent = await Promise.all([task("job", job), task("job", job)]);
  assert.ok(sent.some((r) => r.status === 204));
  assert.ok(sent.every((r) => [204, 503].includes(r.status)));
  assert.equal((await task("job", job)).status, 204);
  const row = await (await call(path + "/" + job)).json();
  assert.equal(row.status, "completed", row.error);
  assert.equal(row.storage, "gcs");
  assert.equal(
    (await call(row.download, "GET", undefined, outsider)).status,
    404,
  );
  const bytes = Buffer.from(await (await call(row.download)).arrayBuffer());
  assert.match(
    execFileSync("pdftotext", ["-", "-"], { input: bytes, encoding: "utf8" }),
    /Persisted cloud fixture[\s\S]*\fSecond page/,
  );
  const objects = await (
    await fetch(
      process.env.DOCKILN_LOCAL_GCS +
        "/storage/v1/b/" +
        process.env.GCS_BUCKET +
        "/o",
    )
  ).json();
  assert.deepEqual(
    objects.items.map((o) => o.name),
    [tenant + "/" + job + "-a1.pdf"],
  );
  assert.equal((await (await call("/v1/usage")).json()).used, 1);
});
test("published Postgres template renders a dimension-checked image after stale lease recovery; quota survives retry", async () => {
  const created = await call("/v1/templates", "POST", presets.at(-1));
  assert.equal(created.status, 201, await created.clone().text());
  const t = await created.json(),
    base = "/v1/templates/" + t.id;
  assert.equal((await call(base + "/publish", "POST", {})).status, 200);
  assert.equal(
    (await call(base + "/versions", "GET", undefined, outsider)).status,
    404,
  );
  const queued = await call(path, "POST", {
    templateId: t.id,
    version: 1,
    format: "png",
    controls: { preset: "og" },
  });
  assert.equal(queued.status, 202, await queued.clone().text());
  const id = (await queued.json()).id;
  await db
    .prepare("UPDATE jobs SET status='running',attempts=1,updated=0 WHERE id=?")
    .run(id);
  assert.equal((await task("job", id)).status, 204);
  const row = await (await call(path + "/" + id)).json();
  assert.equal(row.status, "completed", row.error);
  const img = await sharp(
    Buffer.from(await (await call(row.download)).arrayBuffer()),
  ).metadata();
  assert.deepEqual([img.format, img.width, img.height], ["png", 1200, 630]);
  assert.equal(
    (await call(path, "POST", { html: "<p>quota</p>" })).status,
    429,
  );
});
test("offline SQLite cutover keeps account history and downloads; refuses a nonempty destination", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdir } = await import("node:fs/promises");
  const { Client } = await import("pg");
  const pg = new Client({ connectionString: process.env.DATABASE_URL });
  await pg.connect();
  try {
    await pg.query("CREATE DATABASE dockiln_import");
  } finally {
    await pg.end();
  }
  const destination = new URL(process.env.DATABASE_URL);
  destination.pathname = "/dockiln_import";
  const sqliteDir = dir + "/legacy",
    sqliteEnv = {
      ...env,
      DATA_DIR: sqliteDir,
      DATABASE_URL: "",
      DB_AUTO_MIGRATE: "true",
    };
  execFileSync(process.execPath, ["db.mjs"], { env: sqliteEnv });
  const source = new DatabaseSync(sqliteDir + "/dockiln.sqlite");
  const legacy = randomUUID(),
    account = randomUUID(),
    bytes = Buffer.from(
      await (await call(path + "/" + job + "/pdf")).arrayBuffer(),
    );
  source
    .prepare("INSERT INTO tenants VALUES(?,?,?,?)")
    .run(account, "legacy@example.test", "salt:hash", Date.now());
  source
    .prepare(
      "INSERT INTO jobs(id,tenant,source,status,storage,created,updated,attempts) VALUES(?,?,?,'completed','local',0,0,1)",
    )
    .run(legacy, account, "{}");
  source.close();
  await mkdir(sqliteDir + "/documents/" + account, { recursive: true });
  await writeFile(
    sqliteDir + "/documents/" + account + "/" + legacy + ".pdf",
    bytes,
  );
  const options = {
    env: { ...env, DATABASE_URL: destination.href, DB_AUTO_MIGRATE: "true" },
    stdio: "pipe",
  };
  const args = [
    "--import",
    "./fixtures/cloud-tasks.mjs",
    "scripts/import-sqlite.mjs",
    sqliteDir,
  ];
  execFileSync(process.execPath, args, options);
  assert.throws(
    () => execFileSync(process.execPath, args, options),
    /Destination must be empty/,
  );
  const client = new Client({ connectionString: destination.href });
  await client.connect();
  try {
    assert.equal(
      (
        await client.query(
          "SELECT storage FROM jobs WHERE tenant=$1 AND id=$2",
          [account, legacy],
        )
      ).rows[0].storage,
      "gcs",
    );
  } finally {
    await client.end();
  }
  const url =
    process.env.DOCKILN_LOCAL_GCS +
    "/storage/v1/b/" +
    env.GCS_BUCKET +
    "/o/" +
    encodeURIComponent(account + "/" + legacy + ".pdf") +
    "?alt=media";
  assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), bytes);
});

test("customer GCS uses a separate configured bucket, protected credentials, signed URL and expiry cleanup", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const pem = generateKeyPairSync("rsa", { modulusLength: 2048 })
    .privateKey.export({ format: "pem", type: "pkcs8" })
    .toString();
  const t = randomUUID(),
    artifact = randomUUID(),
    bucket = "customer-docs-fixture";
  process.env.WEBHOOK_ENCRYPTION_KEY = env.WEBHOOK_ENCRYPTION_KEY;
  const { configure, destination, store, load } = await import(
    "../storage.mjs"
  );
  const { expireOutputs } = await import("../worker.mjs");
  const config = {
    provider: "gcs",
    projectId: "customer-fixture",
    bucket,
    clientEmail: "docs@customer-fixture.iam.gserviceaccount.com",
    privateKey: pem,
  };
  await db
    .prepare("INSERT INTO tenants VALUES(?,?,?,?)")
    .run(t, "bucket@example.test", "fixture", Date.now());
  const safe = await configure(t, config),
    cipher = await destination(t);
  assert.equal(safe.provider, "gcs");
  assert.ok(!JSON.stringify(safe).includes("PRIVATE"));
  assert.ok(!cipher.includes(pem));
  await assert.rejects(
    store(t, artifact, Buffer.from("fixture"), "object", "pdf", cipher),
    /GCS delivery failed/,
  );
  assert.ok(
    (
      await fetch(
        process.env.DOCKILN_LOCAL_GCS +
          "/storage/v1/b?project=customer-fixture",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: bucket }),
        },
      )
    ).ok,
  );
  const content = Buffer.from("private customer fixture");
  assert.equal(
    await store(t, artifact, content, "object", "pdf", cipher),
    "object",
  );
  const source = JSON.stringify({ destination: cipher });
  const row = {
    id: artifact,
    tenant: t,
    format: "pdf",
    storage: "object",
    source,
  };
  assert.deepEqual(await load(row), content);
  assert.match(await load(row, true), /X-Goog-Signature=/);
  await db
    .prepare(
      "INSERT INTO jobs(id,tenant,source,status,storage,created,updated,expires_at) VALUES(?,?,?,'completed','object',0,0,1)",
    )
    .run(artifact, t, source);
  await expireOutputs();
  assert.equal(
    (await db.prepare("SELECT storage FROM jobs WHERE id=?").get(artifact))
      .storage,
    null,
  );
  await assert.rejects(load(row));
});
