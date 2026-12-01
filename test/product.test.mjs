import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:net";
import S3rver from "s3rver";
import accounts from "s3rver/lib/models/account.js";
import sharp from "sharp";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { presets } from "../templates.mjs";
import {
  publicAddress,
  validatePublicUrl,
  publicRequest,
} from "../outbound.mjs";

const dir = await mkdtemp(tmpdir() + "/dockiln-test-");
const socket = createServer();
await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const origin = "http://127.0.0.1:" + port;
const env = {
  ...process.env,
  DATA_DIR: dir,
  PORT: String(port),
  RENDER_SOCKET: dir + "/render.sock",
  COOKIE_SECURE: "false",
  MONTHLY_QUOTA: "3",
  REQUESTS_PER_MINUTE: "1000",
  WEBHOOK_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  RAYON_NUM_THREADS: "2",
};
const children = [];
const awsId = "LOCALFIXTURE12345678",
  awsSecret = randomBytes(32).toString("hex");
accounts.DUMMY_ACCOUNT.createKeyPair(awsId, awsSecret);
const s3 = new S3rver({
  address: "127.0.0.1",
  port: 0,
  silent: true,
  directory: dir + "/objects",
  configureBuckets: [{ name: "demo-files" }],
});
let database, owner, other, key, templateId;
function start(file) {
  const child = spawn(
    process.execPath,
    file === "server.mjs"
      ? ["--import", "./fixtures/providers.mjs", file]
      : [file],
    { env, stdio: ["ignore", "ignore", "inherit"] },
  );
  children.push(child);
}
async function req(path, method = "GET", body, credential = owner) {
  const headers = { "content-type": "application/json" };
  if (credential)
    headers[credential.startsWith("dk_") ? "authorization" : "cookie"] =
      credential.startsWith("dk_") ? "Bearer " + credential : credential;
  return fetch(origin + "/v1" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function registration(email) {
  const r = await req(
    "/auth/register",
    "POST",
    { email, password: "long example password" },
    "",
  );
  assert.equal(r.status, 201);
  return r.headers.get("set-cookie").split(";")[0];
}
async function completed(input) {
  const r = await req("/documents", "POST", input, key);
  assert.equal(r.status, 202);
  const { id } = await r.json();
  for (let i = 0; i < 150; i++) {
    const row = await (await req("/documents/" + id)).json();
    if (row.status === "failed") assert.fail(row.error);
    if (row.status === "completed") {
      assert.equal(
        (await req(row.download.slice(3), "GET", undefined, other)).status,
        404,
      );
      const pdf = Buffer.from(
        await (await req(row.download.slice(3))).arrayBuffer(),
      );
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      const file = dir + "/" + id + ".pdf";
      await writeFile(file, pdf);
      return {
        text: execFileSync("pdftotext", [file, "-"], { encoding: "utf8" }),
        info: execFileSync("pdfinfo", [file], { encoding: "utf8" }),
      };
    }
    await wait(150);
  }
  assert.fail("Document timed out");
}
before(async () => {
  const address = await s3.run();
  env.S3_ENDPOINT = "http://127.0.0.1:" + address.port;
  env.DOCKILN_LOCAL_R2 = env.S3_ENDPOINT;
  Object.assign(env, {
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_PRICE_ID: "price_fixture",
    APP_ORIGIN: origin,
    OPENAI_API_KEY: "local-fixture",
    OPENAI_MODEL: "fixture",
  });
  start("server.mjs");
  start("renderer.mjs");
  start("worker.mjs");
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(origin + "/health")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await wait(100);
  }
  database = new DatabaseSync(dir + "/dockiln.sqlite");
  database.exec("PRAGMA busy_timeout=5000");
  owner = await registration("owner@example.test");
  other = await registration("other@example.test");
});
after(async () => {
  await Promise.all(
    children.map(
      (c) =>
        new Promise((done) => {
          if (c.exitCode !== null) return done();
          c.once("exit", done);
          c.kill();
        }),
    ),
  );
  await s3.close();
  database?.close();
  await rm(dir, { force: true, recursive: true });
});
test("migration, login, logout, scoped and revocable API keys", async () => {
  assert.equal(
    database.prepare("SELECT COUNT(*) AS n FROM migrations").get().n,
    7,
  );
  assert.equal((await req("/account", "GET", undefined, "")).status, 401);
  assert.equal(
    (
      await req("/auth/login", "POST", {
        email: "owner@example.test",
        password: "incorrect password",
      })
    ).status,
    401,
  );
  const login = await req("/auth/login", "POST", {
    email: "owner@example.test",
    password: "long example password",
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await req("/auth/logout", "POST", {}, cookie)).status, 204);
  assert.equal((await req("/account", "GET", undefined, cookie)).status, 401);
  const make = async () =>
    await (await req("/keys", "POST", { name: "Automation" })).json();
  const first = await make();
  key = (await make()).secret;
  assert.notEqual(
    database.prepare("SELECT hash FROM keys WHERE id=?").get(first.id).hash,
    first.secret,
  );
  assert.equal((await req("/keys", "GET", undefined, key)).status, 403);
  assert.equal(
    (await req("/keys/" + first.id, "DELETE", undefined, other)).status,
    404,
  );
  assert.equal((await req("/keys/" + first.id, "DELETE")).status, 204);
  assert.equal(
    (await req("/account", "GET", undefined, first.secret)).status,
    401,
  );
});
test("immutable publication, isolated templates, multipage Typst PDF and repeated headers", async () => {
  const d = structuredClone(presets[0]);
  templateId = (await (await req("/templates", "POST", d)).json()).id;
  const path = "/templates/" + templateId;
  assert.equal((await req(path, "GET", undefined, other)).status, 404);
  assert.equal((await req("/documents", "POST", { templateId })).status, 409);
  assert.equal((await req(path + "/publish", "POST", {})).status, 200);
  d.title = "Revised design";
  await req(path, "PUT", d);
  await req(path + "/publish", "POST", {});
  const versions = await (await req(path + "/versions")).json();
  assert.deepEqual(
    versions.map((v) => v.version),
    [2, 1],
  );
  assert.equal(
    (await req("/documents", "POST", { templateId }, other)).status,
    404,
  );
  const items = Array.from({ length: 125 }, (_, i) => ({
    field1: "Item " + i,
    field2: "1",
    field3: "20",
  }));
  const pdf = await completed({
    templateId,
    version: 1,
    data: { recipient: { name: "Juniper" }, items },
  });
  assert.match(pdf.text, /Invoice/);
  assert.match(pdf.text, /Item 124/);
  assert.doesNotMatch(pdf.text, /Revised design/);
  assert.ok(Number(/Pages:\s+(\d+)/.exec(pdf.info)[1]) > 1);
  assert.ok(pdf.text.split("Service").length >= 3);
});
test("Chromium PDF honors CSS page breaks, page format and static script policy", async () => {
  const pdf = await completed({
    html: '<style>section{break-before:page}</style><h1>Welcome</h1><section>Page two</section><script>document.write("script ran")</script>',
    page: { format: "Letter", header: "Demo header", footer: "Demo footer" },
  });
  assert.match(pdf.text, /Page two/);
  assert.match(pdf.text, /Demo header/);
  assert.doesNotMatch(pdf.text, /script ran/);
  assert.match(pdf.info, /Pages:\s+2/);
  assert.match(pdf.info, /612 x 792/);
});
test("public-network policy, URL job failure, atomic quota and rate limits", async () => {
  for (const ip of [
    "127.0.0.1",
    "10.0.0.1",
    "::1",
    "169.254.169.254",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicAddress(ip), false);
  assert.throws(() => validatePublicUrl("file:///example"));
  await assert.rejects(publicRequest("http://127.0.0.1/"), /public/);
  assert.equal(
    (await req("/documents", "POST", { html: "x", url: "https://example.org" }))
      .status,
    422,
  );
  const batch = await Promise.all(
    [1, 2].map(() => req("/documents", "POST", { url: "http://127.0.0.1/" })),
  );
  assert.deepEqual(batch.map((r) => r.status).sort(), [202, 429]);
  const { id } = await batch.find((r) => r.status === 202).json();
  for (let i = 0; i < 40; i++) {
    if ((await (await req("/documents/" + id)).json()).status === "failed")
      break;
    await wait(100);
  }
  assert.equal((await (await req("/documents/" + id)).json()).status, "failed");
  assert.equal((await (await req("/usage")).json()).used, 3);
  database
    .prepare(
      "UPDATE rate_buckets SET count=1000 WHERE tenant=(SELECT id FROM tenants WHERE email=?)",
    )
    .run("owner@example.test");
  assert.equal((await req("/usage")).status, 429);
});
async function poll(job, auth) {
  for (let i = 0; i < 150; i++) {
    const response = await req("/documents/" + job, "GET", undefined, auth);
    const row = await response.json();
    if (["failed", "completed"].includes(row.status)) return row;
    await wait(150);
  }
  throw Error("Timed out " + job);
}
test("actual screenshots, presets, full-page capture, idempotency and private S3 delivery", async () => {
  const auth = await registration("images@example.test");
  const config = {
    bucket: "demo-files",
    region: "us-east-1",
    prefix: "exports/",
    accessKeyId: awsId,
    secretAccessKey: awsSecret,
  };
  assert.equal(
    (await req("/storage", "PUT", { ...config, prefix: "../" }, auth)).status,
    422,
  );
  const saved = await req("/storage", "PUT", config, auth);
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), {
    bucket: "demo-files",
    region: "us-east-1",
    prefix: "exports/",
  });
  assert.ok(
    !database
      .prepare("SELECT config FROM destinations")
      .get()
      .config.includes(awsSecret),
  );
  assert.deepEqual(
    await (await req("/storage", "GET", undefined, other)).json(),
    {},
  );
  const starter = presets.find((d) => d.title === "Social card");
  const t = await (await req("/templates", "POST", starter, auth)).json();
  await req("/templates/" + t.id + "/publish", "POST", {}, auth);
  const samples = [
    {
      format: "png",
      templateId: t.id,
      delivery: "object",
      controls: { preset: "og" },
    },
    {
      format: "jpeg",
      html: '<main style="height:850px">Story</main>',
      controls: {
        width: 640,
        height: 400,
        fullPage: true,
        selector: "main",
        media: "screen",
      },
    },
    { format: "webp", html: "<h1>Square</h1>", controls: { preset: "square" } },
  ];
  for (const [i, body] of samples.entries()) {
    const submit = (payload) =>
      fetch(origin + "/v1/documents", {
        method: "POST",
        headers: {
          cookie: auth,
          "content-type": "application/json",
          "idempotency-key": "image-" + i,
        },
        body: JSON.stringify(payload),
      });
    const [a, b] = await Promise.all([submit(body), submit(body)]);
    assert.equal(a.status, 202);
    assert.equal(b.status, 202);
    const { id } = await a.json();
    assert.equal((await b.json()).id, id);
    assert.equal((await submit({ ...body, format: "pdf" })).status, 409);
    const row = await poll(id, auth);
    assert.equal(row.status, "completed", row.error);
    const response = await req(row.download.slice(3), "GET", undefined, auth);
    const bytes = Buffer.from(await response.arrayBuffer()),
      meta = await sharp(bytes).metadata();
    assert.equal(meta.format, body.format);
    assert.equal(meta.width, [1200, 640, 1080][i]);
    if (i === 1) assert.ok(meta.height >= 850);
    else assert.equal(meta.height, [630, 0, 1080][i]);
    if (i === 0) {
      const link = await (
        await req("/documents/" + id + "/link", "GET", undefined, auth)
      ).json();
      assert.equal(link.expiresIn, 300);
      assert.match(link.url, /exports/);
      assert.deepEqual(
        Buffer.from(await (await fetch(link.url)).arrayBuffer()),
        bytes,
      );
    }
  }
});
test("selector timeout, expired worker lease and S3 failure status", async () => {
  const auth = await registration("recovery@example.test");
  const enqueue = async (body) =>
    (await (await req("/documents", "POST", body, auth)).json()).id;
  const missing = await enqueue({
    html: "<main>Ready</main>",
    controls: { selector: ".missing", timeoutMs: 150 },
  });
  assert.equal((await poll(missing, auth)).status, "failed");
  const job = await enqueue({ html: "<h1>Recover</h1>" });
  database
    .prepare("UPDATE jobs SET status='running',updated=0 WHERE id=?")
    .run(job);
  assert.equal((await poll(job, auth)).status, "completed");
  await req(
    "/storage",
    "PUT",
    {
      bucket: "missing-bucket",
      region: "us-east-1",
      accessKeyId: awsId,
      secretAccessKey: awsSecret,
    },
    auth,
  );
  const failure = await poll(
    await enqueue({ html: "<h1>Delivery</h1>", delivery: "object" }),
    auth,
  );
  assert.equal(failure.status, "failed");
  assert.match(failure.error, /S3 delivery/);
  assert.ok(!failure.error.includes(awsSecret));
});
test("sample playground, indexable pages, migration inbox and demo limits", async () => {
  for (const path of [
    "/templates/invoice",
    "/tools/quote",
    "/playground",
    "/pricing",
    "/guides/pagination",
    "/integrations",
    "/compare/pdfshift",
    "/sitemap.xml",
  ]) {
    const r = await fetch(origin + path);
    assert.equal(r.status, 200);
    assert.ok(
      (await r.text()).includes(
        path === "/sitemap.xml" ? "/templates/invoice" : path,
      ),
    );
  }
  const post = (path, body) =>
    fetch(origin + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  for (const kind of ["invoice", "quote", "certificate", "html"]) {
    const input =
      kind === "html"
        ? "<h1>Sample</h1>"
        : JSON.stringify(
            presets.find((d) => d.title.toLowerCase() === kind).sample,
          );
    const r = await post("/public/render", { kind, input });
    assert.equal(r.status, 200);
    assert.equal(
      Buffer.from(await r.arrayBuffer()).toString("ascii", 0, 5),
      "%PDF-",
    );
  }
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await post("/public/render", { kind: "url", input: "http://127.0.0.1" }))
        .status,
      422,
    );
  assert.equal(
    (await post("/public/render", { kind: "html", input: "x" })).status,
    429,
  );
  assert.equal(
    (
      await post("/public/contact", {
        email: "agency@example.test",
        note: "Recurring order layout",
      })
    ).status,
    201,
  );
});
test("Node/Next invoice helper, spreadsheet certificates and MCP client", async () => {
  const auth = await registration("examples@example.test");
  const key = (
    await (await req("/keys", "POST", { name: "tutorial" }, auth)).json()
  ).secret;
  const client = new Client({ name: "test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["mcp.mjs"],
    env: { ...process.env, DOCKILN_URL: origin, DOCKILN_API_KEY: key },
  });
  await client.connect(transport);
  try {
    assert.ok(
      (await client.listTools()).tools.some((t) => t.name === "generate_pdf"),
    );
    assert.equal(
      (await client.callTool({ name: "list_templates", arguments: {} }))
        .isError,
      false,
    );
  } finally {
    await client.close();
  }
  process.env.DOCKILN_URL = origin;
  process.env.DOCKILN_API_KEY = key;
  const publish = async (d) => {
    const t = await (await req("/templates", "POST", d, auth)).json();
    await req("/templates/" + t.id + "/publish", "POST", {}, auth);
    return t.id;
  };
  const { POST } = await import("../examples/next-route.mjs");
  process.env.INVOICE_TEMPLATE_ID = await publish(presets[0]);
  process.env.NEXT_TUTORIAL_TOKEN = randomBytes(24).toString("hex");
  assert.equal((await POST(new Request("http://example.test/"))).status, 401);
  const response = await POST(
    new Request("http://example.test/", {
      method: "POST",
      headers: { authorization: "Bearer " + process.env.NEXT_TUTORIAL_TOKEN },
    }),
  );
  assert.equal(
    Buffer.from(await response.arrayBuffer()).toString("ascii", 0, 5),
    "%PDF-",
  );
  await writeFile(
    dir + "/recipients.csv",
    'name,course,date\n"Morgan, Lee",Design,2026-07-18\n',
  );
  await promisify(execFile)(
    "python3",
    [process.cwd() + "/examples/certificates.py", "recipients.csv"],
    {
      cwd: dir,
      env: {
        ...process.env,
        CERTIFICATE_TEMPLATE_ID: await publish(presets[3]),
      },
    },
  );
  assert.match(
    execFileSync("pdftotext", [dir + "/certificate-1.pdf", "-"], {
      encoding: "utf8",
    }),
    /Morgan, Lee/,
  );
});
test("stripe test-mode contract, AI provider contract and account-only webhook history", async () => {
  const auth = await registration("providers@example.test");
  const checkout = await req("/billing/test-checkout", "POST", {}, auth);
  assert.equal(checkout.status, 200);
  assert.equal((await checkout.json()).mode, "test");
  assert.equal(
    (
      await req(
        "/ai/template",
        "POST",
        { prompt: "Prepare an editorial report" },
        auth,
      )
    ).status,
    200,
  );
  assert.equal(
    (await req("/webhook", "PUT", { url: "http://localhost" }, auth)).status,
    422,
  );
  const hook = await req(
    "/webhook",
    "PUT",
    { url: "https://127.0.0.1/" },
    auth,
  );
  assert.equal(hook.status, 200);
  const secret = (await hook.json()).secret;
  assert.ok(secret);
  const record = await (
    await req("/documents", "POST", { html: "<h1>Completion event</h1>" }, auth)
  ).json();
  await poll(record.id, auth);
  for (let i = 0; i < 30; i++) {
    const history = await (
      await req("/webhook", "GET", undefined, auth)
    ).json();
    if (history.deliveries[0]?.attempts) {
      assert.equal(history.deliveries[0].status, "pending");
      break;
    }
    await wait(100);
  }
  const history = await (await req("/webhook", "GET", undefined, auth)).json();
  assert.ok(history.deliveries[0].attempts >= 1);
  assert.ok(!JSON.stringify(history).includes(secret));
  assert.equal((await req("/webhook", "DELETE", undefined, auth)).status, 204);
  assert.equal(
    (await (await req("/webhook", "GET", undefined, auth)).json()).deliveries[0]
      .status,
    "cancelled",
  );
});
test("renderer blocks local and remote subresources, including embedded frames", async () => {
  const { createServer } = await import("node:http");
  const auth = await registration("resources@example.test");
  let requests = 0;
  const trap = createServer((req, res) => {
    requests++;
    res.end("Resource loaded");
  });
  await new Promise((done) => trap.listen(0, "127.0.0.1", done));
  try {
    const addr = "http://127.0.0.1:" + trap.address().port;
    const html =
      '<h1>Static layout</h1><img src="' +
      addr +
      '/photo"><iframe src="' +
      addr +
      '/frame"></iframe><link rel="stylesheet" href="' +
      addr +
      '/style.css">';
    const r = await req("/documents", "POST", { html }, auth);
    assert.equal(r.status, 202);
    assert.equal((await poll((await r.json()).id, auth)).status, "completed");
    assert.equal(requests, 0);
  } finally {
    await new Promise((done) => trap.close(done));
  }
});

test("unavailable renderer retries the same durable job without consuming quota twice", async () => {
  const { rename } = await import("node:fs/promises");
  const auth = await registration("retry@example.test");
  const socket = env.RENDER_SOCKET;
  await rename(socket, socket + ".paused");
  let job;
  try {
    const response = await req(
      "/documents",
      "POST",
      { html: "<h1>Recovered</h1>" },
      auth,
    );
    job = (await response.json()).id;
    for (let i = 0; i < 50; i++) {
      if (
        database
          .prepare(
            "SELECT 1 FROM jobs WHERE id=? AND attempts >= 1 AND status='queued'",
          )
          .get(job)
      )
        break;
      await wait(25);
    }
    assert.ok(
      database.prepare("SELECT attempts FROM jobs WHERE id=?").get(job)
        .attempts >= 1,
    );
  } finally {
    await rename(socket + ".paused", socket);
  }
  assert.equal((await poll(job, auth)).status, "completed");
  assert.ok(
    database.prepare("SELECT attempts FROM jobs WHERE id=?").get(job)
      .attempts >= 2,
  );
  assert.equal(
    (await (await req("/usage", "GET", undefined, auth)).json()).used,
    1,
  );
});

test("HTML versions, scoped slugs, escaped rows, modes, retention, separate sandbox quota and redacted logs", async () => {
  const auth = await registration("parity@example.test"),
    slug = "order-slip";
  const source =
    '<h1>{{title}}</h1><template data-if="issued"><ul><template data-each="items"><li>{{label}}</li></template></ul></template>';
  const sample = {
    issued: true,
    title: "Order slip",
    items: [{ label: "<em>Example</em>" }],
  };
  const created = await req(
    "/templates",
    "POST",
    { kind: "html", slug, title: "Orders", html: source, sample },
    auth,
  );
  assert.equal(created.status, 201);
  const t = await created.json();
  assert.equal(t.slug, slug);
  assert.equal(
    (await req("/templates/" + slug + "/publish", "POST", {}, auth)).status,
    200,
  );
  const raw = await req("/templates/" + slug + "/raw", "GET", undefined, auth);
  assert.equal(await raw.text(), source);
  assert.match(raw.headers.get("content-security-policy"), /sandbox/);
  assert.equal(
    (await req("/templates/" + slug + "/raw", "GET", undefined, other)).status,
    404,
  );
  const rendered = await req(
    "/templates/" + slug + "/html",
    "POST",
    { data: sample },
    auth,
  );
  assert.match(
    await rendered.text(),
    /<li>&lt;em&gt;Example&lt;\/em&gt;<\/li>/,
  );
  const draft = {
    kind: "html",
    title: "Revised",
    html: "<p>Revised</p>",
    sample,
  };
  assert.equal(
    (await req("/templates/" + t.id, "PUT", draft, auth)).status,
    200,
  );
  assert.equal(
    await (
      await req("/templates/" + slug + "/raw", "GET", undefined, auth)
    ).text(),
    source,
  );
  const body = {
    templateId: slug,
    version: 1,
    filename: "order-slip.pdf",
    response: "binary",
    sandbox: true,
    ttlSeconds: 60,
  };
  const submit = () =>
    fetch(origin + "/v1/documents", {
      method: "POST",
      headers: {
        cookie: auth,
        "content-type": "application/json",
        "idempotency-key": "repeat-slip",
      },
      body: JSON.stringify(body),
    });
  let first = await submit();
  const loc = first.headers.get("location").slice(3);
  if (first.status === 202) {
    await poll(loc.split("/").pop(), auth);
    first = await submit();
  }
  assert.equal(first.status, 200);
  assert.match(first.headers.get("content-disposition"), /order-slip.pdf/);
  const bytes = Buffer.from(await first.arrayBuffer());
  const words = execFileSync("pdftotext", ["-", "-"], {
    input: bytes,
  }).toString();
  assert.match(words, /DocKiln sandbox/);
  assert.match(words, /Order slip/);
  const enc = await req(loc + "/file?encoding=base64", "GET", undefined, auth);
  const encoded = await enc.json();
  assert.equal(encoded.base64, bytes.toString("base64"));
  const plan = await (await req("/plan", "GET", undefined, auth)).json();
  assert.equal(plan.sandbox.used, 1);
  assert.equal(plan.production.used, 0);
  const keyResponse = await req("/keys", "POST", { name: "Draft key" }, auth),
    key = await keyResponse.json();
  assert.equal(
    (
      await req(
        "/keys/" + key.id,
        "PATCH",
        { name: "Build key", enabled: false },
        auth,
      )
    ).status,
    200,
  );
  assert.equal((await req("/plan", "GET", undefined, key.secret)).status, 401);
  await req("/keys/" + key.id, "PATCH", { enabled: true }, auth);
  const planReq = await req("/plan", "GET", undefined, key.secret);
  assert.equal(planReq.status, 200);
  const rid = planReq.headers.get("x-request-id");
  await wait(100);
  const log = await req("/logs/" + rid, "GET", undefined, auth);
  assert.equal(log.status, 200);
  assert.deepEqual(Object.keys(await log.json()).sort(), [
    "created",
    "duration",
    "id",
    "method",
    "route",
    "status",
  ]);
  assert.equal(
    (await req("/logs/" + rid, "GET", undefined, other)).status,
    404,
  );
  assert.equal((await req("/logs", "GET", undefined, key.secret)).status, 403);
  const batch = () =>
    fetch(origin + "/v1/documents/batch", {
      method: "POST",
      headers: {
        cookie: auth,
        "content-type": "application/json",
        "idempotency-key": "orders",
      },
      body: JSON.stringify({
        items: [{ html: "<p>Batch</p>" }, { format: "unknown" }],
      }),
    });
  const lists = await Promise.all([batch(), batch()]);
  const results = await Promise.all(lists.map((r) => r.json()));
  assert.deepEqual(
    results[0].items.map((i) => i.code),
    [202, 422],
  );
  assert.equal(results[1].items[0].id, results[0].items[0].id);
  assert.equal(
    (await req("/templates/" + slug, "DELETE", undefined, auth)).status,
    204,
  );
  assert.equal((await submit()).status, 200);
  database.prepare("UPDATE jobs SET expires_at=1 WHERE id=?").run(encoded.id);
  assert.equal((await req(loc + "/file", "GET", undefined, auth)).status, 410);
  assert.equal(
    (await (await req("/usage", "GET", undefined, auth)).json()).used,
    1,
  );
});
test("customer R2 compatible fixture delivery, signed download and scoped test-mode invoice listing", async () => {
  const auth = await registration("r2@example.test");
  const endpoint = await req(
    "/storage",
    "PUT",
    {
      provider: "r2",
      accountId: "0".repeat(32),
      accessKeyId: awsId,
      secretAccessKey: awsSecret,
      bucket: "demo-files",
    },
    auth,
  );
  assert.equal(endpoint.status, 200);
  assert.equal((await endpoint.json()).provider, "r2");
  const { id } = await (
    await req(
      "/documents",
      "POST",
      { html: "<p>Fixture order</p>", delivery: "object" },
      auth,
    )
  ).json();
  assert.equal((await poll(id, auth)).status, "completed");
  const link = await (
    await req("/documents/" + id + "/link", "GET", undefined, auth)
  ).json();
  assert.equal(new URL(link.url).hostname, "127.0.0.1");
  assert.match(new URL(link.url).search, /X-Amz-Signature/);
  const download = await req(
    "/documents/" + id + "/pdf",
    "GET",
    undefined,
    auth,
  );
  assert.equal(
    Buffer.from(await download.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    "%PDF-",
  );
  assert.deepEqual(
    (await (await req("/billing/invoices", "GET", undefined, auth)).json())
      .invoices,
    [],
  );
  assert.equal(
    (await req("/billing/test-checkout", "POST", {}, auth)).status,
    200,
  );
  const invoices = await (
    await req("/billing/invoices", "GET", undefined, auth)
  ).json();
  assert.equal(invoices.mode, "test");
  assert.equal(invoices.invoices[0].id, "in_fixture");
});
test("migration guide example writes its documented sandbox order PDF", async () => {
  const { readFile } = await import("node:fs/promises");
  const auth = await registration("guide-sample@example.test");
  const k = await (await req("/keys", "POST", { name: "Guide" }, auth)).json();
  const doc = await readFile("docs/pdfshift-migration.md", "utf8");
  const code = /```js title="print-order.mjs"\n([\s\S]+?)```/.exec(doc)[1];
  assert.equal(code, await readFile("examples/print-order.mjs", "utf8"));
  await writeFile(dir + "/print-order.mjs", code);
  await promisify(execFile)(process.execPath, ["print-order.mjs"], {
    cwd: dir,
    env: { ...process.env, DOCKILN_ORIGIN: origin, DOCKILN_API_KEY: k.secret },
    timeout: 40000,
  });
  assert.match(
    execFileSync("pdftotext", [dir + "/order.pdf", "-"]).toString(),
    /Order DK-104/,
  );
  assert.match(
    execFileSync("pdfinfo", [dir + "/order.pdf"]).toString(),
    /288 x 432 pts/,
  );
});
