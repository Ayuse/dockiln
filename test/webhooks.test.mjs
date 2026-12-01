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

test("per-request failure callback is encrypted, redacts job source, signs retries and ends after five attempts", async () => {
  // Use independent processes so database modules bind to this test's fixture.
  const { spawnSync } = await import("node:child_process");
  const dir = await mkdtemp(tmpdir() + "/dockiln-callback-");
  try {
    const run = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import assert from "node:assert/strict";
      import {db} from "./db.mjs";import {seal,sign} from "./webhooks.mjs";
      import {handleJob,deliverOne} from "./worker.mjs";import {encodeSource} from "./job-source.mjs";
      const secret="fixture-callback-only",url="https://callback.example.test/events";
      const source=encodeSource({url:"http://127.0.0.1/",callback:{url,secret:seal(secret)}},true);
      assert.ok(!source.includes(secret) && !source.includes(url));
      await db.prepare("INSERT INTO tenants VALUES(?,?,?,?)").run("t","example@test.invalid","fixture",0);
      await db.prepare("INSERT INTO jobs(id,tenant,source,created,updated) VALUES(?,?,?,0,0)").run("j","t",source);
      assert.equal(await handleJob("j"),true);
      const row=await db.prepare("SELECT * FROM jobs WHERE id='j'").get();assert.equal(row.status,"failed");assert.equal(row.source,"{}");
      const event=await db.prepare("SELECT * FROM deliveries").get();assert.equal(event.url,url);assert.ok(!event.secret.includes(secret));
      for(let i=0;i<5;i++){
        await db.prepare("UPDATE deliveries SET next=0 WHERE id=?").run(event.id);
        assert.equal(await deliverOne(async(target,opts)=>{
          assert.equal(JSON.parse(opts.body).type,"document.failed");
          assert.equal(opts.headers["x-dockiln-signature"],sign(secret,opts.headers["x-dockiln-timestamp"],opts.body));
          return {status:503};
        },event.id),true);
      }
      assert.deepEqual({...await db.prepare("SELECT status,attempts FROM deliveries WHERE id=?").get(event.id)},{status:"failed",attempts:5});
      await db.close();
    `,
      ],
      {
        env: {
          ...process.env,
          DATA_DIR: dir,
          WEBHOOK_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
        },
        encoding: "utf8",
      },
    );
    assert.equal(run.status, 0, run.stderr);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
