import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
test("live-mode-shaped Stripe key and absent AI credentials fail closed", async () => {
  const socket = createServer();
  await new Promise((r) => socket.listen(0, "127.0.0.1", r));
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  const dir = await mkdtemp(tmpdir() + "/dockiln-provider-guards-");
  const child = spawn(
    process.execPath,
    ["--import", "./fixtures/providers.mjs", "server.mjs"],
    {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        DATA_DIR: dir,
        STRIPE_SECRET_KEY: "sk_live_invalid_fixture",
        STRIPE_PRICE_ID: "price_fixture",
        APP_ORIGIN: "http://localhost",
        OPENAI_API_KEY: "",
        OPENAI_MODEL: "",
        COOKIE_SECURE: "false",
      },
      stdio: "ignore",
    },
  );
  const base = "http://127.0.0.1:" + port;
  try {
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(base + "/health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(100);
    }
    const post = (path, body, cookie = "") =>
      fetch(base + "/v1/" + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const r = await post("auth/register", {
      email: "guard@example.test",
      password: "fixture password 1234",
    });
    const cookie = r.headers.get("set-cookie").split(";")[0];
    assert.equal((await post("billing/test-checkout", {}, cookie)).status, 503);
    assert.equal(
      (await post("ai/template", { prompt: "Generate a report" }, cookie))
        .status,
      503,
    );
  } finally {
    await new Promise((done) => {
      child.once("exit", done);
      child.kill();
    });
    await rm(dir, { recursive: true, force: true });
  }
});
