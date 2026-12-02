import { createServer } from "node:net";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer-core";
test("mobile landing, workspace registration, starter editor and live WASM PDF", async () => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-browser-");
  const listener = createServer();
  await new Promise((done) => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port;
  await new Promise((done) => listener.close(done));
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dir,
    RENDER_SOCKET: dir + "/render.sock",
    COOKIE_SECURE: "false",
  };
  const processes = ["server.mjs", "worker.mjs", "renderer.mjs"].map((file) =>
    spawn(process.execPath, [file], { env, stdio: "ignore" }),
  );
  let browser;
  try {
    const url = "http://127.0.0.1:" + port;
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(url + "/health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(100);
    }
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
      env: { PATH: process.env.PATH, HOME: "/tmp" },
    });
    const tab = await browser.newPage();
    tab.on("console", (m) => console.log("Browser:", m.text()));
    tab.on("pageerror", console.error);
    tab.on("requestfailed", (r) =>
      console.log("Request:", r.url(), r.failure()),
    );
    await tab.setViewport({ width: 390, height: 844 });
    await tab.goto(url);
    assert.equal(
      await tab.$eval("h1", (e) => e.textContent),
      "Beautiful documents.Without the busywork.",
    );
    assert.ok(
      await tab.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await tab.goto(url + "/app");
    const click = async (text) => {
      await tab.locator("::-p-text(" + text + ")").click();
    };
    await click("New to DocKiln");
    await tab.type("[name=email]", "browser@example.test");
    await tab.type("[name=password]", "original password 1234");
    await tab.click("form button.button");
    await click("Browse templates");
    await tab.click(".preset");
    await tab.waitForSelector('.preview a[href^="blob:"]', { timeout: 30000 });
    await tab.waitForSelector("canvas[data-rendered=true]", { timeout: 20000 });
    const ink = await tab.$eval(".preview canvas", (canvas) => {
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0,
        light = 0;
      for (let i = 0; i < data.length; i += 16) {
        if (data[i] < 100 && data[i + 3] > 200) dark++;
        if (data[i] > 220 && data[i + 3] > 200) light++;
      }
      return { dark, light };
    });
    assert.ok(
      ink.dark > 200 && ink.light > 5000,
      "visible typeset text and white page",
    );
    const signature = await tab.$eval(".preview a", async (a) =>
      new TextDecoder().decode(
        (await (await fetch(a.href)).arrayBuffer()).slice(0, 5),
      ),
    );
    assert.equal(signature, "%PDF-");
    await tab.click(".editor input");
    await tab.keyboard.down("Control");
    await tab.keyboard.press("a");
    await tab.keyboard.up("Control");
    await tab.keyboard.type("Studio invoice");
    await tab.focus(".editor input");
    await tab.keyboard.press("Tab");
    assert.ok(
      await tab.evaluate(
        () => !!document.activeElement?.matches(":focus-visible"),
      ),
    );
    await click("Save draft");
    await tab.waitForFunction(() =>
      document.querySelector(".message")?.textContent.includes("Draft saved"),
    );
    await click("Publish version");
    await tab.waitForFunction(() =>
      document
        .querySelector(".message")
        ?.textContent.includes("Published version"),
    );
    assert.match(
      await tab.$eval(".message", (e) => e.textContent),
      /Published version 1/,
    );

    assert.equal(
      await tab.evaluate(async () => {
        const list = await (await fetch("/v1/templates")).json();
        return list[0].draft.title;
      }),
      "Studio invoice",
    );
    await click("Preview Open Graph image");
    await tab.waitForFunction(
      () =>
        document.querySelector('img[alt="Rendered Open Graph preview"]')
          ?.naturalWidth === 1200,
    );
    const captures = process.env.CAPTURE_DESIGN === "1";
    if (captures) await mkdir("docs/screenshots/final", { recursive: true });
    const capture = async (label) => {
      for (const width of [390, 768, 1280]) {
        await tab.setViewport({ width, height: 850 });
        for (const mode of ["light", "dark"]) {
          await tab.evaluate((mode) => {
            document.documentElement.dataset.theme = mode;
          }, mode);
          await tab.evaluate(() => {
            window.scrollTo(0, 0);
            return document.fonts.ready;
          });
          await wait(190);
          assert.ok(
            await tab.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            label + " overflow at " + width,
          );
          if (captures)
            await tab.screenshot({
              path:
                "docs/screenshots/final/" +
                label +
                "-" +
                width +
                "-" +
                mode +
                ".png",
            });
        }
      }
    };
    await tab.waitForSelector("canvas[data-rendered=true]");
    await capture("editor");
    // The sidebar uses icons with hidden text alternatives. Select its named buttons.
    const openPanel = async (index) => {
      await tab.click(".sidebar nav button:nth-child(" + index + ")");
    };
    await openPanel(3);
    await tab.select(".generate label select", "HTML");
    await tab.click(".generate button.button");
    await tab.waitForSelector('a[href$="/pdf"]', { timeout: 20000 });
    await openPanel(1);
    await capture("dashboard");
    await openPanel(4);
    await capture("jobs");
    await openPanel(5);
    await capture("settings");
    await tab.type('.settings input[name="name"]', "Browser test");
    await click("Create key");
    await tab.waitForSelector(".settings .message pre");
    await click("Revoke");
    await tab.waitForFunction(
      () => !document.querySelector(".settings .list-row"),
    );
    await openPanel(2);
    await click("New HTML template");
    await tab.waitForFunction(
      () =>
        document.querySelector(
          'img[alt="Rendered HTML template with sample data"]',
        )?.naturalWidth === 1200,
      { timeout: 15000 },
    );
    await click("Publish version");
    await tab.waitForFunction(() =>
      document
        .querySelector(".message")
        ?.textContent.includes("Published version 1"),
    );
    await click("Sign out");
    await tab.waitForSelector("input[name=email]");
    await tab.type("input[name=email]", "browser@example.test");
    await tab.type("input[name=password]", "original password 1234");
    await tab.click("form button.button");
    await tab.waitForSelector(".stats");
    await tab.goto(url);
    await capture("home");
    await tab.goto(url + "/design-system");
    await tab.evaluate(() => {
      document.documentElement.dataset.theme = "dark";
    });
    await tab.click("[data-theme-toggle]");
    assert.equal(
      await tab.evaluate(() => document.documentElement.dataset.theme),
      "light",
    );
    await tab.locator("::-p-text(Open dialog)").click();
    await tab.keyboard.press("Escape");
    assert.equal(await tab.$eval("dialog", (d) => d.open), false);
  } finally {
    await browser?.close();
    await Promise.all(
      processes.map(
        (child) =>
          new Promise((done) => {
            if (child.exitCode !== null) return done();
            child.once("exit", done);
            child.kill();
          }),
      ),
    );
    await rm(dir, { recursive: true, force: true });
  }
});
