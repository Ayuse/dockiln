import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer-core";

test(
  "homepage navigation, examples, samples, limits and responsive sections",
  { timeout: 60000 },
  async (t) => {
    const dir = await mkdtemp(tmpdir() + "/dk-home-"),
      listener = createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise((r) => listener.close(r));
    const origin = "http://127.0.0.1:" + port;
    const server = spawn(process.execPath, ["server.mjs"], {
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        DATA_DIR: dir,
        DATABASE_URL: "",
        NEON_AUTH_BASE_URL: "",
        APP_ORIGIN: origin,
        MONTHLY_QUOTA: "137",
        COOKIE_SECURE: "false",
      },
      stdio: "ignore",
    });
    let browser;
    t.after(async () => {
      await browser?.close();
      const exited = once(server, "exit");
      server.kill();
      await exited;
      await rm(dir, { recursive: true, force: true });
    });
    for (let i = 0; i < 80; i++) {
      if (
        await fetch(origin + "/health").then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(100);
    }
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    const context = browser.defaultBrowserContext();
    await context.overridePermissions(origin, [
      "clipboard-read",
      "clipboard-write",
      "clipboard-sanitized-write",
    ]);
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(origin);
    await page.waitForSelector(".mk-allowance strong");
    assert.equal(
      await page.$eval(".mk-allowance strong", (e) => e.textContent),
      "137",
    );
    const hrefs = await page.$$eval("a[href]", (els) =>
      Array.from(new Set(els.map((a) => a.getAttribute("href")))),
    );
    for (const path of hrefs) {
      if (path.startsWith("#")) assert.ok(await page.$(path), path);
      if (path.startsWith("/"))
        assert.equal((await fetch(origin + path)).status, 200, path);
    }
    for (const [index, button] of (
      await page.$$(".mk-selector button")
    ).entries()) {
      await button.click();
      assert.equal(
        await button.evaluate((e) => e.getAttribute("aria-pressed")),
        "true",
      );
      assert.ok(
        await page.$eval(".mk-gallery-note a", (e) =>
          e.pathname.startsWith("/templates/"),
        ),
      );
      if (index === 5) await page.click(".mk-selector button");
    }
    await page.focus("[role=tab]");
    await page.keyboard.press("ArrowRight");
    assert.equal(
      await page.$eval("[role=tab][aria-selected=true]", (e) => e.textContent),
      "Node",
    );
    await page.click(".mk-api-copy");
    await page.waitForFunction(
      () => document.querySelector(".mk-api-copy")?.textContent === "Copied",
    );
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      await page.$eval(
        "[role=tabpanel]:not([hidden]) code",
        (e) => e.textContent,
      ),
    );
    const capture = process.env.CAPTURE_HOMEPAGE;
    if (capture) await mkdir(capture, { recursive: true });
    for (const width of [390, 768, 1440])
      for (const theme of ["light", "dark"]) {
        await page.setViewport({ width, height: width === 390 ? 844 : 900 });
        await page.evaluate(async (theme) => {
          document.documentElement.dataset.theme = theme;
          scrollTo(0, 0);
          await document.fonts.ready;
        }, theme);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          width + " " + theme,
        );
        const menu = await page.$(".mk-menu-button");
        assert.equal(await menu.isVisible(), width <= 900);
        if (width <= 900) {
          await menu.click();
          await page.waitForSelector("#mk-navigation[data-open=true]");
          await page.focus("#mk-navigation a");
          await page.keyboard.press("Escape");
          assert.equal(
            await page.$eval(".mk-menu-button", (e) =>
              e.matches(":focus-visible"),
            ),
            true,
          );
        }
        if (capture) {
          for (const [part, selector] of [
            ["top", ".mk-header"],
            ["middle", "#api-example"],
            ["footer", ".mk-footer"],
          ]) {
            await page.$eval(selector, (e) =>
              e.scrollIntoView({ block: "start", behavior: "instant" }),
            );
            await wait(150);
            await page.screenshot({
              path: capture + "/" + part + "-" + width + "-" + theme + ".webp",
              quality: 84,
            });
          }
        }
      }
    assert.deepEqual(errors, []);
  },
);
