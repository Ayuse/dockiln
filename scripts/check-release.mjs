// Uses the public gateway with one temporary workspace key supplied by the operator.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
const origin = new URL(process.env.APP_ORIGIN);
assert.equal(origin.protocol, "https:");
assert.equal(origin.href, origin.origin + "/");
const key = process.env.DOCKILN_VERIFY_KEY;
assert.match(key || "", /^dk_[\w-]{43}$/);
async function request(path, options = {}) {
  const r = await fetch(new URL(path, origin), {
    ...options,
    redirect: "error",
    headers: { authorization: "Bearer " + key, ...options.headers },
    signal: AbortSignal.timeout(60000),
  });
  assert.ok(r.ok, "DocKiln returned HTTP " + r.status + " for " + path);
  return r;
}
assert.equal((await (await request("/health")).json()).status, "ok");
for (const format of ["pdf", "webp"]) {
  const marker = randomUUID(),
    body = {
      html:
        "<h1>DocKiln release check</h1><p style='break-before: page'>" +
        marker +
        "</p>",
      format,
      controls: { preset: "og" },
    };
  const options = {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": marker },
    body: JSON.stringify(body),
  };
  const { id } = await (await request("/v1/documents", options)).json();
  assert.equal((await (await request("/v1/documents", options)).json()).id, id);
  let row;
  for (let i = 0; i < 40; i++) {
    row = await (await request("/v1/documents/" + id)).json();
    if (row.status === "failed")
      throw Error("Release job failed: " + row.error);
    if (row.status === "completed") break;
    await wait(3000);
  }
  assert.equal(row.status, "completed");
  assert.equal(row.storage, "gcs");
  assert.equal(
    row.download,
    "/v1/documents/" + id + (format === "pdf" ? "/pdf" : "/file"),
  );
  const bytes = Buffer.from(await (await request(row.download)).arrayBuffer());
  if (format === "pdf") {
    assert.match(
      execFileSync("pdfinfo", ["-"], { input: bytes, encoding: "utf8" }),
      /Pages:\s+2\b/,
    );
    assert.ok(
      execFileSync("pdftotext", ["-", "-"], {
        input: bytes,
        encoding: "utf8",
      }).includes(marker),
    );
  } else {
    const m = await sharp(bytes).metadata();
    assert.deepEqual([m.format, m.width, m.height], ["webp", 1200, 630]);
  }
  console.log("Verified " + format + " from " + origin.origin);
}
