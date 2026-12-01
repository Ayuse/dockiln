import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import http from "node:http";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import { presets } from "../templates.mjs";
test("a transient bucket failure retries delivery after renderer shutdown, with the same bytes and key", async (t) => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-stage-");
  Object.assign(process.env, {
    DATA_DIR: dir,
    RENDER_SOCKET: dir + "/render.sock",
    WEBHOOK_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  });
  const { db } = await import("../db.mjs"),
    { handleJob, expireOutputs } = await import("../worker.mjs"),
    { configure, destination } = await import("../storage.mjs");
  const pdf = execFileSync(process.execPath, ["render-job.mjs"], {
    input: JSON.stringify({
      definition: presets[0],
      data: presets[0].sample,
      page: presets[0].page,
    }),
  });
  let renders = 0;
  const server = http.createServer((req, res) => {
    renders++;
    req.resume();
    res.writeHead(200, { "content-type": "application/pdf" });
    res.end(pdf);
  });
  server.listen(process.env.RENDER_SOCKET);
  await once(server, "listening");
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (cmd) => {
    puts.push({ key: cmd.input.Key, bytes: Buffer.from(cmd.input.Body) });
    if (puts.length === 1)
      throw Object.assign(Error("fixture unavailable"), {
        $metadata: { httpStatusCode: 503 },
      });
    return {};
  });
  try {
    await db
      .prepare("INSERT INTO tenants VALUES(?,?,?,0)")
      .run("t", "stage@test.example", "fixture");
    await configure("t", {
      region: "us-east-1",
      bucket: "fixture-bucket",
      accessKeyId: "A".repeat(16),
      secretAccessKey: "b".repeat(32),
    });
    await db
      .prepare(
        "INSERT INTO jobs(id,tenant,source,created,updated) VALUES('j','t',?,0,0)",
      )
      .run(
        JSON.stringify({
          delivery: "object",
          destination: await destination("t"),
          definition: presets[0],
          page: presets[0].page,
          data: presets[0].sample,
          fenced: true,
        }),
      );
    assert.equal(await handleJob("j"), false);
    await new Promise((resolve) => server.close(resolve));
    const { id } = await db
      .prepare("SELECT id FROM staged_outputs WHERE job='j' AND ready=1")
      .get();
    await access(dir + "/documents/t/" + id + ".pdf");
    await db.prepare("UPDATE jobs SET updated=0 WHERE id='j'").run();
    assert.equal(await handleJob("j"), true);
    assert.equal(
      (await db.prepare("SELECT status FROM jobs WHERE id='j'").get()).status,
      "completed",
    );
    assert.equal(renders, 1);
    assert.equal(puts.length, 2);
    assert.equal(puts[0].key, "t/j.pdf");
    assert.deepEqual(puts[1], puts[0]);
    assert.deepEqual(puts[1].bytes, pdf);
    await expireOutputs();
    assert.equal(
      (await db.prepare("SELECT COUNT(*) AS n FROM staged_outputs").get()).n,
      0,
    );
    await assert.rejects(access(dir + "/documents/t/" + id + ".pdf"));
  } finally {
    if (server.listening) await new Promise((r) => server.close(r));
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
