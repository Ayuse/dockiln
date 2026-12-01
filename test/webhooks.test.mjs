import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
test("encrypted webhook outbox signs stable event payload and retries failed delivery", async () => {
  process.env.DATA_DIR = await mkdtemp(tmpdir() + "/dockiln-hooks-");
  process.env.WEBHOOK_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  const { db } = await import("../db.mjs");
  const { seal } = await import("../webhooks.mjs");
  const { deliverOne } = await import("../worker.mjs");
  try {
    await db
      .prepare("INSERT INTO tenants VALUES(?,?,?,?)")
      .run("a", "test@example.test", "unused", 0);
    await db
      .prepare(
        "INSERT INTO jobs(id,tenant,source,created,updated) VALUES(?,?,?,?,?)",
      )
      .run("j", "a", "{}", 0, 0);
    const encrypted = seal("receiver-secret");
    assert.ok(!encrypted.includes("receiver-secret"));
    await db
      .prepare(
        "INSERT INTO deliveries(id,job,url,secret,payload,next) VALUES(?,?,?,?,?,?)",
      )
      .run(
        "event",
        "j",
        "https://example.test/",
        encrypted,
        '{"id":"event"}',
        0,
      );
    let attempts = 0;
    const receive = async (url, options) => {
      assert.equal(url, "https://example.test/");
      assert.equal(options.httpsOnly, true);
      const timestamp = options.headers["x-dockiln-timestamp"];
      assert.equal(
        options.headers["x-dockiln-signature"],
        "v1=" +
          createHmac("sha256", "receiver-secret")
            .update(timestamp + "." + options.body)
            .digest("hex"),
      );
      return { status: ++attempts === 1 ? 503 : 204 };
    };
    await deliverOne(receive);
    assert.equal(await deliverOne(receive), false);
    await db.prepare("UPDATE deliveries SET next=0").run();
    await deliverOne(receive);
    const row = await db
      .prepare("SELECT status,attempts FROM deliveries")
      .get();
    assert.equal(row.status, "delivered");
    assert.equal(row.attempts, 2);
  } finally {
    await db.close();
    await rm(process.env.DATA_DIR, { recursive: true, force: true });
  }
});
