import { test } from "node:test";
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
test("responsive auth, password manager fields, validation, failed login and keyboard sign-in", async () => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-auth-"),
    listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const url = "http://127.0.0.1:" + port;
  const api = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      DATA_DIR: dir,
      PORT: String(port),
      COOKIE_SECURE: "false",
    },
    stdio: "ignore",
  });
  let browser;
  try {
    for (let i = 0; i < 80; i++) {
      if (
        await fetch(url + "/health").then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await delay(100);
    }
    const email = "signin@example.test",
      password = "Keyboard fixture 2026";
    const created = await fetch(url + "/v1/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(created.status, 201);
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage();
    await page.goto(url + "/app?next=https%3A%2F%2Fexample.test");
    await page.waitForSelector(".auth-form");
    for (const width of [390, 768, 1440]) {
      await page.setViewport({ width, height: width === 390 ? 844 : 900 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate(async (m) => {
          document.documentElement.dataset.theme = m;
          await document.fonts.ready;
        }, theme);
        await delay(200);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        assert.equal(
          await page.$eval(
            ".auth-story",
            (el) => getComputedStyle(el).display !== "none",
          ),
          width === 1440,
        );
        if (process.env.CAPTURE_AUTH === "1") {
          await mkdir("docs/screenshots/auth", { recursive: true });
          await page.screenshot({
            path: "docs/screenshots/auth/login-" + width + "-" + theme + ".png",
          });
        }
      }
    }
    assert.equal(
      await page.$eval("[name=password]", (i) => i.autocomplete),
      "current-password",
    );
    await page.click(".auth-submit");
    assert.equal(
      await page.$eval("[name=email]", (i) => i.validity.valueMissing),
      true,
    );
    await page.click(".auth-switch button");
    assert.equal(
      await page.$eval("[name=password]", (i) => i.autocomplete),
      "new-password",
    );
    await page.click(".auth-switch button");
    await page.type("[name=email]", email);
    await page.type("[name=password]", "Wrong fixture password");
    await page.click('[aria-label="Show password"]');
    assert.equal(await page.$eval("[name=password]", (i) => i.type), "text");
    await page.click('[aria-label="Hide password"]');
    await page.focus("[name=password]");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[role="alert"]');
    assert.equal(await page.$eval("[name=email]", (i) => i.value), email);
    await page.focus("[name=password]");
    await page.keyboard.down("Control");
    await page.keyboard.press("a");
    await page.keyboard.up("Control");
    await page.keyboard.type(password);
    assert.equal(await page.$eval("[name=password]", (i) => i.value), password);
    await page.keyboard.press("Tab");
    assert.ok(
      await page.evaluate(() =>
        document.activeElement.matches(":focus-visible"),
      ),
    );
    await page.focus("[name=password]");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".desk");
    assert.equal(new URL(page.url()).origin, url);
    assert.equal(new URL(page.url()).pathname, "/app");
  } finally {
    await browser?.close();
    api.kill();
    await once(api, "exit");
    await rm(dir, { recursive: true, force: true });
  }
});
