import { isIP } from "node:net";
import { notify } from "./cloud/tasks.mjs";
import { render } from "./render-client.mjs";
import { publicSite } from "./public-site.mjs";
import express from "express";
import helmet from "helmet";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  db,
  transaction,
  id,
  now,
  hash,
  token,
  passwordHash,
  passwordMatches,
  Problem,
} from "./db.mjs";
import { presets, pageValid, definitionValid, typst } from "./templates.mjs";
import { validatePublicUrl } from "./outbound.mjs";
import { controls, mediaTypes } from "./output.mjs";
import { load, configure, destination, safeConfig } from "./storage.mjs";
import { printOptions } from "./print-options.mjs";
import { validateProcessing } from "./pdf-processing.mjs";
import { seal } from "./webhooks.mjs";

const app = express();
if (
  process.env.K_SERVICE &&
  (!process.env.GCS_BUCKET ||
    !process.env.RENDER_SERVICE_URL ||
    !process.env.TASK_QUEUE_PATH ||
    !process.env.TASK_INVOKER_EMAIL ||
    !process.env.TASK_WORKER_URL ||
    process.env.COOKIE_SECURE === "false" ||
    !process.env.APP_ORIGIN?.startsWith("https://") ||
    (process.env.GATEWAY_SECRET || "").length < 32)
) {
  throw Error("Missing secure stateless API configuration.");
}
if (process.env.GATEWAY_SECRET) {
  app.use((req, res, next) => {
    if (
      hash(req.get("x-dockiln-gateway") || "") !==
      hash(process.env.GATEWAY_SECRET)
    )
      return res.sendStatus(403);
    const ip = req.get("x-dockiln-client-ip");
    req.clientAddress = isIP(ip || "") ? ip : "unknown";
    next();
  });
}
const secure = process.env.COOKIE_SECURE !== "false";
const days = 7 * 86400;
const quota = Number(process.env.MONTHLY_QUOTA || 100);
const rate = Number(process.env.REQUESTS_PER_MINUTE || 60);
if (![quota, rate].every((n) => Number.isSafeInteger(n) && n > 0))
  throw new Error("Set positive integer quotas and rate limits.");
const basePage = {
  format: "A4",
  margin: 16,
  landscape: false,
  header: "",
  footer: "",
};
const cookieOptions = { httpOnly: true, sameSite: "lax", secure, path: "/" };
const dummy = await passwordHash(token());
const authSalt = process.env.GATEWAY_SECRET || token();
const plain = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
const fail = (status, message) => {
  throw new Problem(status, message);
};
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        frameSrc: ["'self'", "blob:"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", "blob:"],
        upgradeInsecureRequests: secure ? [] : null,
      },
    },
  }),
);
app.use(express.json({ limit: "900kb" }));
publicSite(app);
app.use(
  "/examples",
  express.static("examples", { index: false, dotfiles: "deny" }),
);
app.get("/health", (_, res) => res.json({ status: "ok" }));
app.get("/openapi.json", (_, res) =>
  res.sendFile(resolve("docs/openapi.json")),
);
app.get("/v1/library", (_, res) => res.json(presets));

async function throttledAuth(req, res, next) {
  const minute = Math.floor(now() / 60000);
  const key = hash(authSalt + "|" + (req.clientAddress || req.ip));
  const allowed = await transaction(async () => {
    await db.prepare("DELETE FROM auth_budget WHERE minute<?").run(minute - 1);
    const increment = db.prepare(
      "INSERT INTO auth_budget VALUES(?,?,1) ON CONFLICT(bucket,minute) DO UPDATE SET count=auth_budget.count+1 WHERE auth_budget.count<? RETURNING count",
    );
    return (
      (await increment.get("all", minute, 10000)) &&
      (await increment.get(key, minute, 15))
    );
  });
  if (!allowed) {
    res.set("Retry-After", "60");
    fail(429, "Too many sign-in attempts. Try again in one minute.");
  }
  next();
}
function credentials(req) {
  const { email, password } = req.body || {};
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  ) {
    fail(422, "Enter a valid email and a password of 12–128 characters.");
  }
  return { email: email.trim().toLowerCase(), password };
}
async function session(res, tenant) {
  const value = token();
  await transaction(async () => {
    await db.prepare("DELETE FROM sessions WHERE expires<?").run(now());
    await db
      .prepare("INSERT INTO sessions VALUES(?,?,?)")
      .run(hash(value), tenant, now() + days * 1000);
  });
  res.cookie("dockiln", value, { ...cookieOptions, maxAge: days * 1000 });
}
app.post("/v1/auth/register", throttledAuth, async (req, res) => {
  const { email, password } = credentials(req);
  const p = await passwordHash(password);
  const tenant = id();
  try {
    await db
      .prepare("INSERT INTO tenants VALUES(?,?,?,?)")
      .run(tenant, email, p, now());
  } catch (error) {
    if (error.errcode === 2067 || error.code === "23505")
      fail(409, "This email is already registered.");
    throw error;
  }
  await session(res, tenant);
  res.status(201).json({ id: tenant, email });
});
app.post("/v1/auth/login", throttledAuth, async (req, res) => {
  const { email, password } = credentials(req);
  const account = await db
    .prepare("SELECT * FROM tenants WHERE email=?")
    .get(email);
  if (
    !(await passwordMatches(password, account?.password || dummy)) ||
    !account
  )
    fail(401, "Email or password is incorrect.");
  await session(res, account.id);
  res.json({ id: account.id, email });
});
app.use("/v1", async (req, res, next) => {
  const auth = req.get("authorization");
  res.set("Cache-Control", "private, no-store");
  const bearer = /^Bearer (dk_[\w-]{43})$/.exec(auth || "")?.[1];
  const cookie = /(?:^|;\s*)dockiln=([\w-]{43})(?:;|$)/.exec(
    req.get("cookie") || "",
  )?.[1];
  const identity = auth
    ? bearer &&
      (await db
        .prepare("SELECT tenant FROM keys WHERE hash=?")
        .get(hash(bearer)))
    : cookie &&
      (await db
        .prepare("SELECT tenant FROM sessions WHERE hash=? AND expires>?")
        .get(hash(cookie), now()));
  if (!identity) fail(401, "Sign in or provide a valid DocKiln API key.");
  req.tenant = identity.tenant;
  req.credential = auth ? "key" : "session";
  req.sessionHash = !auth ? hash(cookie) : null;
  if (
    !auth &&
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    req.get("sec-fetch-site") === "cross-site"
  )
    fail(403, "Cross-site account actions are blocked.");
  const minute = Math.floor(now() / 60000);
  const bucket = await transaction(async () => {
    await db.prepare("DELETE FROM rate_buckets WHERE minute<?").run(minute - 1);
    return await db
      .prepare(
        "INSERT INTO rate_buckets VALUES(?,?,1) ON CONFLICT(tenant,minute) DO UPDATE SET count=rate_buckets.count+1 WHERE rate_buckets.count<? RETURNING count",
      )
      .get(req.tenant, minute, rate);
  });
  if (!bucket) {
    res.set("Retry-After", String(60 - (Math.floor(now() / 1000) % 60)));
    fail(429, "Request rate exceeded. Try again next minute.");
  }
  res.set("X-RateLimit-Remaining", String(rate - bucket.count));
  next();
});
function accountOnly(req, _, next) {
  if (req.credential !== "session")
    fail(403, "Sign in to change account settings.");
  next();
}
app.post("/v1/auth/logout", accountOnly, async (req, res) => {
  await db.prepare("DELETE FROM sessions WHERE hash=?").run(req.sessionHash);
  res.clearCookie("dockiln", cookieOptions).sendStatus(204);
});
app.get("/v1/account", async (req, res) =>
  res.json(
    await db.prepare("SELECT id,email FROM tenants WHERE id=?").get(req.tenant),
  ),
);
async function usage(tenant) {
  const date = new Date();
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const resetsAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  return {
    used: (
      await db
        .prepare("SELECT COUNT(*) AS n FROM jobs WHERE tenant=? AND created>=?")
        .get(tenant, start)
    ).n,
    quota,
    resetsAt,
  };
}
app.post("/v1/preview-image", accountOnly, async (req, res) => {
  const d = templateDefinition(req.body?.definition),
    data = req.body?.data;
  if (!plain(data) || JSON.stringify(data).length > 16384)
    fail(422, "Use a small sample object.");
  try {
    typst(d, data);
    const bytes = await render({
      definition: d,
      data,
      page: d.page,
      format: "png",
      controls: { preset: "og" },
    });
    res.type("png").send(bytes);
  } catch (error) {
    fail(error.transient ? 503 : 422, error.message);
  }
});
app.get("/v1/storage", accountOnly, async (req, res) =>
  res.json(safeConfig(await destination(req.tenant)) || {}),
);
app.put("/v1/storage", accountOnly, async (req, res) =>
  res.json(await configure(req.tenant, req.body)),
);
app.delete("/v1/storage", accountOnly, async (req, res) => {
  await db.prepare("DELETE FROM destinations WHERE tenant=?").run(req.tenant);
  res.sendStatus(204);
});
app.get("/v1/usage", async (req, res) => res.json(await usage(req.tenant)));
app.get("/v1/keys", accountOnly, async (req, res) =>
  res.json(
    await db
      .prepare(
        "SELECT id,name,created FROM keys WHERE tenant=? ORDER BY created DESC",
      )
      .all(req.tenant),
  ),
);
app.post("/v1/keys", accountOnly, async (req, res) => {
  const name = req.body?.name?.trim?.();
  if (!name || name.length > 80)
    fail(422, "Enter a key name of 1–80 characters.");
  const secret = "dk_" + token();
  const key = id();
  await transaction(async () => {
    if (
      (
        await db
          .prepare("SELECT COUNT(*) AS n FROM keys WHERE tenant=?")
          .get(req.tenant)
      ).n >= 30
    )
      fail(409, "Revoke an existing key before creating another.");
    await db
      .prepare("INSERT INTO keys VALUES(?,?,?,?,?)")
      .run(key, req.tenant, name, hash(secret), now());
  });
  res.status(201).json({ id: key, name, secret });
});
app.delete("/v1/keys/:id", accountOnly, async (req, res) => {
  if (
    !(
      await db
        .prepare("DELETE FROM keys WHERE tenant=? AND id=?")
        .run(req.tenant, req.params.id)
    ).changes
  )
    fail(404, "Key not found.");
  res.sendStatus(204);
});

async function template(req) {
  const row = await db
    .prepare(
      "SELECT id,draft,published,updated FROM templates WHERE id=? AND tenant=?",
    )
    .get(req.params.id, req.tenant);
  if (!row) fail(404, "Template not found.");
  return { ...row, draft: JSON.parse(row.draft) };
}
function templateDefinition(input) {
  if (!definitionValid(input) || JSON.stringify(input).length > 120000)
    fail(
      422,
      "Check title, color, table mappings, sample JSON, and page settings.",
    );
  return input;
}
app.get("/v1/templates", async (req, res) =>
  res.json(
    (
      await db
        .prepare(
          "SELECT id,draft,published,updated FROM templates WHERE tenant=? ORDER BY updated DESC",
        )
        .all(req.tenant)
    ).map((row) => ({ ...row, draft: JSON.parse(row.draft) })),
  ),
);
app.post("/v1/templates", async (req, res) => {
  const draft = templateDefinition(req.body);
  const templateId = id();
  const updated = now();
  await transaction(async () => {
    if (
      (
        await db
          .prepare("SELECT COUNT(*) AS n FROM templates WHERE tenant=?")
          .get(req.tenant)
      ).n >= 100
    )
      fail(409, "This workspace reached its template limit.");
    await db
      .prepare("INSERT INTO templates VALUES(?,?,?,NULL,?)")
      .run(templateId, req.tenant, JSON.stringify(draft), updated);
  });
  res.status(201).json({ id: templateId, draft, published: null, updated });
});
app.get("/v1/templates/:id", async (req, res) => res.json(await template(req)));
app.put("/v1/templates/:id", async (req, res) => {
  const draft = templateDefinition(req.body);
  const row = await transaction(async () => {
    const existing = await template(req);
    const updated = Math.max(now(), existing.updated + 1);
    const revision = req.get("if-unmodified-since-version");
    if (revision && revision !== String(existing.updated))
      fail(409, "This draft changed. Reload before saving.");
    await db
      .prepare("UPDATE templates SET draft=?,updated=? WHERE id=? AND tenant=?")
      .run(JSON.stringify(draft), updated, existing.id, req.tenant);
    return { ...existing, draft, updated };
  });
  res.json(row);
});
app.post("/v1/templates/:id/publish", async (req, res) => {
  const published = await transaction(async () => {
    const row = await template(req);
    const revision = req.get("if-unmodified-since-version");
    if (revision && revision !== String(row.updated))
      fail(409, "This draft changed. Reload before publishing.");
    const version = (row.published || 0) + 1;
    await db
      .prepare("INSERT INTO versions VALUES(?,?,?,?)")
      .run(row.id, version, JSON.stringify(row.draft), now());
    await db
      .prepare("UPDATE templates SET published=? WHERE id=? AND tenant=?")
      .run(version, row.id, req.tenant);
    return version;
  });
  res.json({ published });
});
app.get("/v1/templates/:id/versions", async (req, res) => {
  const row = await template(req);
  res.json(
    (
      await db
        .prepare(
          "SELECT version,definition,created FROM versions WHERE template=? ORDER BY version DESC",
        )
        .all(row.id)
    ).map((version) => ({
      ...version,
      definition: JSON.parse(version.definition),
    })),
  );
});
async function job(req) {
  const row = await db
    .prepare(
      "SELECT id,status,error,created,updated,storage,tenant,source,format,attempts FROM jobs WHERE tenant=? AND id=?",
    )
    .get(req.tenant, req.params.id);
  if (!row) fail(404, "Document not found.");
  return row;
}
function document(row) {
  const { id, status, error, created, updated, storage, format } = row;
  const meta = { id, status, error, created, updated, storage, format };
  return {
    ...meta,
    download:
      row.status === "completed"
        ? "/v1/documents/" + row.id + (row.format === "pdf" ? "/pdf" : "/file")
        : null,
  };
}
app.get("/v1/documents", async (req, res) => {
  const before = Number(req.query.before || now() + 1);
  if (!Number.isSafeInteger(before) || before <= 0)
    fail(422, "before must be a millisecond timestamp.");
  res.json(
    (
      await db
        .prepare(
          "SELECT id,status,error,created,updated,storage,format FROM jobs WHERE tenant=? AND created<? ORDER BY created DESC LIMIT 100",
        )
        .all(req.tenant, before)
    ).map(document),
  );
});
app.get("/v1/documents/:id", async (req, res) =>
  res.json(document(await job(req))),
);
app.get("/v1/documents/:id/link", async (req, res) => {
  const row = await job(req);
  if (row.status !== "completed") fail(409, "Document is not ready.");
  res
    .set("Cache-Control", "no-store")
    .json({ url: await load(row, true), expiresIn: 300 });
});
app.get(
  ["/v1/documents/:id/pdf", "/v1/documents/:id/file"],
  async (req, res) => {
    const row = await job(req);
    if (row.status !== "completed")
      fail(409, "This document is " + row.status + ".");
    res.set("Cache-Control", "private, no-store");
    if (req.path.endsWith("/pdf") && row.format !== "pdf")
      fail(409, "Use the image download path.");
    res
      .attachment("dockiln-" + row.id + "." + row.format)
      .send(await load(row));
  },
);
app.post("/v1/documents", async (req, res) => {
  const body = req.body || {};
  const requestKey = req.get("idempotency-key") || null;
  if (requestKey && !/^[A-Za-z0-9._:-]{1,128}$/.test(requestKey))
    fail(422, "Invalid Idempotency-Key.");
  const fingerprint = hash(JSON.stringify(body));
  const format = body.format || "pdf";
  if (!Object.hasOwn(mediaTypes, format))
    fail(422, "Choose pdf, png, jpeg or webp.");
  const sources = ["url", "html", "templateId"].filter(
    (key) => body[key] !== undefined,
  );
  if (sources.length !== 1)
    fail(422, "Provide exactly one of templateId, html, or url.");
  const input = {
    fenced: Boolean(process.env.TASK_QUEUE_PATH),
    compress: body.compress === true,
    delivery: body.delivery || "local",
  };
  try {
    input.controls = controls(body.controls);
    if ((body.controls?.quality !== undefined && !["jpeg","webp"].includes(format)) || (input.controls.transparent && !["png","webp"].includes(format))) throw Error("Quality requires JPEG/WebP and transparency requires PNG/WebP.");
    if (body.print !== undefined) {
      if (format !== "pdf") throw Error("Print options require PDF output.");
      printOptions(body.print);
      input.print = body.print;
    }
    if (body.processing !== undefined) {
      if (format !== "pdf") throw Error("PDF processing requires PDF output.");
      validateProcessing(body.processing);
      const { protection, ...processing } = body.processing;
      input.processing = processing;
      if (protection) {
        try { input.protection = seal(JSON.stringify(protection)); }
        catch { throw new Problem(503, "Configure the workspace encryption key first."); }
      }
    }
  } catch (error) {
    fail(error.status || 422, error.message);
  }
  if (input.compress && format !== "pdf")
    fail(422, "PDF compression requires PDF output.");
  if (body.compress !== undefined && typeof body.compress !== "boolean")
    fail(422, "compress must be a boolean.");
  if (!["local", "object"].includes(input.delivery))
    fail(422, "delivery must be local or object.");
  if (input.delivery === "object")
    input.destination = await destination(req.tenant);
  if (
    input.delivery === "object" &&
    !input.destination &&
    !process.env.S3_BUCKET
  )
    fail(503, "Object delivery is not configured.");
  if (body.url !== undefined) {
    try {
      input.url = validatePublicUrl(body.url).href;
    } catch (error) {
      fail(422, error.message);
    }
  }
  if (body.html !== undefined) {
    if (
      typeof body.html !== "string" ||
      !body.html.trim() ||
      Buffer.byteLength(body.html) > 512 * 1024
    )
      fail(422, "HTML must contain 1–512 KiB of markup.");
    input.html = body.html;
  }
  if (body.templateId !== undefined) {
    if (
      typeof body.templateId !== "string" ||
      (body.version !== undefined &&
        (!Number.isInteger(body.version) || body.version < 1))
    )
      fail(422, "Enter a template ID and a positive integer version.");
    const row = await db
      .prepare("SELECT id,published FROM templates WHERE id=? AND tenant=?")
      .get(body.templateId, req.tenant);
    if (!row) fail(404, "Template not found.");
    const version = body.version || row.published;
    if (!version)
      fail(409, "Publish this template before generating documents.");
    const record = await db
      .prepare("SELECT definition FROM versions WHERE template=? AND version=?")
      .get(row.id, version);
    if (!record) fail(404, "Published version not found.");
    input.definition = JSON.parse(record.definition);
    input.data = body.data ?? input.definition.sample;
    if (!plain(input.data) || JSON.stringify(input.data).length > 200000)
      fail(
        422,
        "Template data must be a JSON object up to 200,000 characters.",
      );
  }
  input.page = { ...(input.definition?.page || basePage), ...body.page };
  if ((body.page !== undefined && !plain(body.page)) || !pageValid(input.page))
    fail(422, "Check paper format, margins, orientation, header, and footer.");
  if (input.definition && input.print) fail(422,"Chromium print controls require HTML input.");
  if (input.definition) {
    try {
      typst(input.definition, input.data, input.page);
    } catch (error) {
      fail(422, error.message);
    }
  }
  const created = now();
  const documentId = id();
  const response = await transaction(async () => {
    if (requestKey) {
      const prior = await db
        .prepare(
          "SELECT id,status,created,request_hash FROM jobs WHERE tenant=? AND request_key=?",
        )
        .get(req.tenant, requestKey);
      if (prior) {
        if (prior.request_hash !== fingerprint)
          fail(409, "Idempotency key used with a different payload.");
        return { id: prior.id, status: prior.status, created: prior.created };
      }
    }
    if ((await usage(req.tenant)).used >= quota)
      fail(429, "Monthly document quota reached.");
    await db
      .prepare(
        "INSERT INTO jobs(id,tenant,source,created,updated,format,request_key,request_hash) VALUES(?,?,?,?,?,?,?,?)",
      )
      .run(
        documentId,
        req.tenant,
        JSON.stringify(input),
        created,
        created,
        format,
        requestKey,
        fingerprint,
      );
    return { id: documentId, status: "queued", created };
  });
  if (response.id === documentId) await notify("job", response.id);
  res
    .status(202)
    .location("/v1/documents/" + response.id)
    .json(response);
});

app.get("/v1/webhook", accountOnly, async (req, res) => {
  const row = await db
    .prepare("SELECT url FROM hooks WHERE tenant=?")
    .get(req.tenant);
  const deliveries = await db
    .prepare(
      "SELECT d.id,d.job,d.status,d.attempts,d.next FROM deliveries d JOIN jobs j ON j.id=d.job WHERE j.tenant=? ORDER BY j.created DESC LIMIT 20",
    )
    .all(req.tenant);
  res.json({ url: row?.url || null, deliveries });
});
app.put("/v1/webhook", accountOnly, async (req, res) => {
  let url;
  try {
    url = validatePublicUrl(req.body?.url, true).href;
  } catch (error) {
    fail(422, error.message);
  }
  const secret = "wh_" + token();
  let encrypted;
  try {
    encrypted = seal(secret);
  } catch {
    fail(503, "Webhook encryption is not configured.");
  }
  await db
    .prepare(
      "INSERT INTO hooks VALUES(?,?,?) ON CONFLICT(tenant) DO UPDATE SET url=excluded.url,secret=excluded.secret",
    )
    .run(req.tenant, url, encrypted);
  res.json({ url, secret });
});
app.delete("/v1/webhook", accountOnly, async (req, res) => {
  await transaction(async () => {
    await db.prepare("DELETE FROM hooks WHERE tenant=?").run(req.tenant);
    await db
      .prepare(
        "UPDATE deliveries SET status='cancelled' WHERE status='pending' AND job IN (SELECT id FROM jobs WHERE tenant=?)",
      )
      .run(req.tenant);
  });
  res.sendStatus(204);
});

app.get("/v1/integrations", accountOnly, async (req, res) =>
  res.json({
    ai: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL),
    billing: Boolean(
      process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") &&
        process.env.STRIPE_PRICE_ID &&
        process.env.APP_ORIGIN,
    ),
    object: Boolean((await destination(req.tenant)) || process.env.S3_BUCKET),
    webhooks: /^[0-9a-f]{64}$/i.test(process.env.WEBHOOK_ENCRYPTION_KEY || ""),
  }),
);
app.post("/v1/ai/template", accountOnly, async (req, res) => {
  if (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)
    fail(503, "Configure OPENAI_API_KEY and OPENAI_MODEL to use AI.");
  const prompt = req.body?.prompt;
  if (
    typeof prompt !== "string" ||
    prompt.trim().length < 10 ||
    prompt.length > 2000
  )
    fail(422, "Describe the template in 10–2,000 characters.");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(25000),
    headers: {
      authorization: "Bearer " + process.env.OPENAI_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL,
      response_format: { type: "json_object" },
      max_completion_tokens: 2500,
      messages: [
        {
          role: "system",
          content:
            "Write a JSON document layout using the exact fields and field types in this example. Output JSON only. Keep all text and mappings short. " +
            JSON.stringify(presets[0]),
        },
        { role: "user", content: prompt },
      ],
    }),
  }).catch(() => null);
  if (!response?.ok)
    fail(
      502,
      "AI provider did not complete the request. Check provider configuration.",
    );
  let draft;
  try {
    draft = JSON.parse((await response.json()).choices[0].message.content);
  } catch {
    fail(502, "AI provider returned invalid JSON.");
  }
  if (!definitionValid(draft))
    fail(
      502,
      "AI provider returned an invalid layout. Revise the prompt and try again.",
    );
  res.json(draft);
});
app.post("/v1/billing/test-checkout", accountOnly, async (req, res) => {
  const {
    STRIPE_SECRET_KEY: key,
    STRIPE_PRICE_ID: price,
    APP_ORIGIN: origin,
  } = process.env;
  if (
    !key?.startsWith("sk_test_") ||
    !/^price_[\w]+$/.test(price || "") ||
    !origin
  )
    fail(503, "Stripe test checkout is not configured.");
  const target = new URL("/app?billing=test-return", origin).href;
  const priceResponse = await fetch(
    "https://api.stripe.com/v1/prices/" + price,
    {
      headers: { authorization: "Bearer " + key },
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);
  if (!priceResponse?.ok)
    fail(502, "The configured Stripe test price is unavailable.");
  const item = await priceResponse.json();
  if (item.livemode !== false || !item.active)
    fail(422, "Select an active Stripe test price.");
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      mode: item.recurring ? "subscription" : "payment",
      "line_items[0][price]": price,
      "line_items[0][quantity]": "1",
      success_url: target,
      cancel_url: target,
      client_reference_id: req.tenant,
    }),
  }).catch(() => null);
  if (!response?.ok) fail(502, "Stripe did not create a test session.");
  const checkout = await response.json();
  if (
    checkout.livemode !== false ||
    !checkout.url?.startsWith("https://checkout.stripe.com/")
  )
    fail(502, "Unexpected Stripe test session.");
  res.json({ url: checkout.url, mode: "test" });
});

app.use("/v1", (_, res) =>
  res.status(404).json({ error: "Endpoint not found." }),
);
if (existsSync("dist/index.html")) {
  app.use(
    express.static("dist", {
      setHeaders(res, file) {
        // The compiler's generated WASM adapter uses Function in its dedicated worker.
        if (/preview\.worker-[^/]+\.js$/.test(file))
          res.setHeader(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'",
          );
      },
    }),
  );
  app.get(["/", "/app", "/design-system"], (_, res) =>
    res
      .type("html")
      .send(
        readFileSync("dist/index.html", "utf8").replace(
          "</head>",
          '<link rel="canonical" href="' +
            new URL(_.path, process.env.APP_ORIGIN || "http://localhost:3000")
              .href +
            '"></head>',
        ),
      ),
  );
}
app.use((error, _, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof Problem)
    return res.status(error.status).json({ error: error.message });
  if (error.status === 413)
    return res.status(413).json({ error: "Request body exceeds 900 KiB." });
  if (error.type === "entity.parse.failed")
    return res.status(400).json({ error: "Request body was not valid JSON." });
  console.error("Request failed:", error.code || error.name);
  res.status(500).json({ error: "An internal error occurred." });
});
app.listen(Number(process.env.PORT || 3000), process.env.HOST || "0.0.0.0");
