// Fixed project API. No CLI user lookup, env pull, credential file or project mutation.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFile, readdir, readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const team = "team_LCQxVSSVGW3Yoobw1LedfSkW";
const project = "prj_1EIsiTRU1HfkFqskGHSft4ZbdzdA";
const sha = process.env.GITHUB_SHA;
const mode = process.argv[2];
assert.match(sha || "", /^[0-9a-f]{40}$/);
const token = process.env.VERCEL_TOKEN;
assert.ok(token, "The production environment must supply VERCEL_TOKEN");

async function request(path, options = {}) {
  const url = new URL(path, "https://api.vercel.com");
  url.searchParams.set("teamId", team);
  return fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    headers: { authorization: "Bearer " + token, ...options.headers },
  });
}
async function json(path, body) {
  const r = await request(
    path,
    body && {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const text = await r.text();
  const data = text ? JSON.parse(text) : {};
  if (!r.ok)
    throw Error(
      "Vercel " +
        r.status +
        " for " +
        path +
        " (" +
        (data.error?.code || "unknown") +
        ")",
    );
  return data;
}
async function inspect(id) {
  assert.match(id, /^(dpl_[A-Za-z0-9]+|dockiln\.vercel\.app)$/);
  const d = await json("/v13/deployments/" + id);
  assert.equal(d.projectId, project, "Wrong Vercel project");
  return d;
}
async function ready(id) {
  for (let n = 0; n < 120; n++) {
    const d = await inspect(id);
    if (d.readyState === "READY") return d;
    if (["ERROR", "CANCELED"].includes(d.readyState))
      throw Error(id + " is " + d.readyState);
    await wait(5000);
  }
  throw Error("Timed out waiting for " + id);
}
async function output(d) {
  assert.match(d.url, /^[a-z0-9-]+\.vercel\.app$/);
  console.log(d.id + " https://" + d.url);
  await appendFile(
    process.env.GITHUB_OUTPUT,
    "id=" + d.id + "\nurl=https://" + d.url + "\n",
  );
}
async function filesUnder(dir) {
  const paths = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) paths.push(...(await filesUnder(path)));
    else {
      assert.ok(entry.isFile(), "Unexpected non-file: " + path);
      paths.push(path);
    }
  }
  return paths;
}
async function createPreview() {
  // Only tested static output and the dependency-free Node gateway are sent.
  // Override build/install commands because the workflow already built dist.
  const config = JSON.parse(await readFile("vercel.json", "utf8"));
  config.installCommand = "node --version";
  config.buildCommand =
    "node -e \"require('node:fs').accessSync('dist/app.html')\"";
  const inputs = new Map([
    ["vercel.json", Buffer.from(JSON.stringify(config))],
    [
      "package.json",
      Buffer.from(
        JSON.stringify({
          name: "dockiln",
          private: true,
          type: "module",
          engines: { node: "24.x" },
        }),
      ),
    ],
    ["api/gateway.js", await readFile("api/gateway.js")],
  ]);
  for (const path of await filesUnder("dist"))
    inputs.set(path, await readFile(path));
  const byDigest = new Map();
  const files = Array.from(inputs, ([file, bytes]) => {
    const digest = createHash("sha1").update(bytes).digest("hex");
    byDigest.set(digest, bytes);
    return { file, sha: digest, size: bytes.length };
  });
  const body = JSON.stringify({
    name: "dockiln",
    project,
    files,
    meta: { dockilnRelease: sha, dockilnRun: process.env.GITHUB_RUN_ID },
  });
  const create = () =>
    request("/v13/deployments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
  let r = await create(),
    data = await r.json();
  if (!r.ok && data.error?.code === "missing_files") {
    const missing = [...new Set(data.error.missing)];
    // Four bounded, independent transfers at a time. All uploads are content-addressed.
    for (let i = 0; i < missing.length; i += 4)
      await Promise.all(
        missing.slice(i, i + 4).map(async (digest) => {
          const bytes = byDigest.get(digest);
          assert.ok(bytes, "Unexpected Vercel digest");
          for (let attempt = 0; attempt < 4; attempt++) {
            const upload = await request("/v2/files", {
              method: "POST",
              headers: {
                "content-type": "application/octet-stream",
                "x-vercel-digest": digest,
              },
              body: bytes,
            });
            if (upload.ok) return;
            if (attempt === 3 || (upload.status !== 429 && upload.status < 500))
              throw Error("Vercel file upload HTTP " + upload.status);
            await wait(
              1000 *
                Math.max(
                  2 ** attempt,
                  Number(upload.headers.get("retry-after")) || 0,
                ),
            );
          }
        }),
      );
    r = await create();
    data = await r.json();
  }
  assert.ok(
    r.ok,
    "Vercel preview HTTP " +
      r.status +
      " (" +
      (data.error?.code || "unknown") +
      ")",
  );
  const d = await ready(data.id);
  assert.equal(d.meta.dockilnRelease, sha);
  assert.ok(!d.target || d.target === "preview");
  await output(d);
}
if (mode === "preview") await createPreview();
else if (mode === "baseline") await output(await inspect("dockiln.vercel.app"));
else if (mode === "production") {
  const preview = await inspect(process.env.PREVIEW_ID);
  assert.equal(preview.meta?.dockilnRelease, sha);
  assert.equal(preview.readyState, "READY");
  assert.ok(!preview.target || preview.target === "preview");
  const before = await inspect("dockiln.vercel.app");
  if (
    before.target === "production" &&
    before.meta?.dockilnRelease === sha &&
    before.meta?.dockilnPreview === preview.id
  ) {
    await output(before);
    process.exit(0);
  }
  assert.equal(
    before.id,
    process.env.BASELINE_UI,
    "Live Vercel deployment changed since preparation",
  );
  const d = await json("/v13/deployments", {
    name: "dockiln",
    project,
    deploymentId: preview.id,
    target: "production",
    meta: { dockilnRelease: sha, dockilnPreview: preview.id },
  });
  const candidate = await ready(d.id);
  assert.equal(candidate.target, "production");
  await output(candidate);
  for (let i = 0; i < 30; i++) {
    if ((await inspect("dockiln.vercel.app")).id === candidate.id)
      process.exit(0);
    await wait(2000);
  }
  throw Error("Canonical alias switch unverified");
} else if (mode === "restore") {
  const current = await inspect("dockiln.vercel.app");
  if (current.id !== process.env.BASELINE_UI) {
    assert.equal(
      current.meta?.dockilnRelease,
      sha,
      "Unrelated deployment on canonical alias",
    );
    const previous = await inspect(process.env.BASELINE_UI);
    assert.equal(previous.target, "production");
    await json("/v1/projects/" + project + "/rollback/" + previous.id, {});
    for (let i = 0; i < 30; i++) {
      if ((await inspect("dockiln.vercel.app")).id === previous.id)
        process.exit(0);
      await wait(2000);
    }
    throw Error("Canonical rollback unverified");
  }
} else throw Error("Unknown Vercel release operation");
