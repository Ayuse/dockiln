import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, readFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
test("approved brand assets, manifest, responsive lockups and social metadata across app, tools and docs", async () => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-brand-"),
    socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  const origin = "http://127.0.0.1:" + port;
  const api = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: dir,
      APP_ORIGIN: origin,
      COOKIE_SECURE: "false",
    },
    stdio: "ignore",
  });
  let browser;
  try {
    for (let i = 0; i < 100; i++) {
      if (
        await fetch(origin + "/health").then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(100);
    }
    for (const [name, w, h] of [
      ["favicon-16.png", 16, 16],
      ["favicon-32.png", 32, 32],
      ["favicon-48.png", 48, 48],
      ["apple-touch-icon.png", 180, 180],
      ["icon-192.png", 192, 192],
      ["icon-512.png", 512, 512],
      ["social-card.png", 1200, 630],
    ]) {
      const r = await fetch(origin + "/brand/" + name);
      assert.equal(r.status, 200);
      const b = Buffer.from(await r.arrayBuffer());
      assert.deepEqual(b, await readFile("public/brand/" + name));
      const m = await sharp(b).metadata();
      assert.deepEqual([m.width, m.height], [w, h]);
    }
    const ico = Buffer.from(
      await (await fetch(origin + "/brand/favicon.ico")).arrayBuffer(),
    );
    assert.equal(ico.readUInt16LE(4), 3);
    assert.deepEqual(
      [...Array(3)].map((_, i) => ico[6 + i * 16]),
      [16, 32, 48],
    );
    const manifest = await (
      await fetch(origin + "/brand/site.webmanifest")
    ).json();
    assert.equal(manifest.start_url, "/app");
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage(),
      loads = new Set();
    page.on("response", (r) => {
      if (r.ok()) loads.add(new URL(r.url()).pathname);
    });
    const capture = async (name) => {
      if (process.env.CAPTURE_BRAND === "1") {
        await mkdir("docs/screenshots/brand", { recursive: true });
        await page.screenshot({
          path: "docs/screenshots/brand/" + name + ".webp",
          quality: 84,
        });
      }
    };
    for (const [path, selector] of [
      ["/", ".mk-nav .brand"],
      ["/app", ".auth-mobile-brand .brand"],
      ["/tools/html", ".brand-link"],
      ["/docs/", ".dk-brand"],
    ]) {
      await page.goto(origin + path);
      await page.waitForSelector(selector);
      for (const width of [390, 1440]) {
        await page.setViewport({ width, height: width === 390 ? 844 : 900 });
        for (const theme of ["dark", "light"]) {
          await page.evaluate(async (t) => {
            document.documentElement.dataset.theme = t;
            await document.fonts.ready;
          }, theme);
          await wait(180);
          const target =
            path === "/app" && width === 1440 ? ".auth-story .brand" : selector;
          const metrics = await page.$eval(target, (e) => {
            const mark = e.querySelector(".dk-lockup"),
              r = mark.getBoundingClientRect();
            return {
              asset: getComputedStyle(mark).backgroundImage,
              ratio: r.width / r.height,
              name: e.getAttribute("aria-label"),
              text: e.textContent.trim(),
            };
          });
          const asset =
            width === 390 && path !== "/"
              ? "icon.svg"
              : path === "/"
                ? "logo-light.svg"
                : path === "/app"
                  ? "logo-dark.svg"
                  : "logo-" + theme + ".svg";
          assert.ok(
            metrics.asset.includes("/brand/" + asset),
            path + " " + metrics.asset,
          );
          assert.ok(metrics.name.startsWith("DocKiln"));
          assert.ok(!metrics.text.includes("DocKiln"));
          assert.ok(
            Math.abs(
              metrics.ratio - (width === 390 && path !== "/" ? 1 : 1010 / 240),
            ) < 0.02,
          );
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            path + " overflow",
          );
          if (
            path === "/" ||
            (path === "/tools/html" && width === 1440 && theme === "light")
          )
            await capture(
              (path === "/" ? "home" : "tool") + "-" + width + "-" + theme,
            );
        }
      }
      assert.equal(
        await page.$$eval('link[rel="manifest"]', (n) => n.length),
        1,
      );
      assert.equal(
        await page.$$eval('meta[property="og:image"]', (n) => n.length),
        1,
      );
      assert.equal(
        await page.$eval(
          'meta[name="twitter:image"]',
          (e) => new URL(e.content, location.href).pathname,
        ),
        "/brand/social-card.png",
      );
    }
    for (const name of ["icon.svg", "logo-light.svg", "logo-dark.svg"])
      assert.ok(loads.has("/brand/" + name), name);
    await page.goto(origin + "/app");
    await page.waitForSelector(".auth-form");
    await page.click(".auth-switch button");
    await page.type("[name=email]", "brand@example.test");
    await page.type("[name=password]", "Private test account");
    await page.click(".auth-submit");
    await page.waitForSelector(".sidebar .brand");
    for (const theme of ["light", "dark"]) {
      await page.evaluate(
        (t) => (document.documentElement.dataset.theme = t),
        theme,
      );
      await wait(200);
      assert.match(
        await page.$eval(
          ".sidebar .dk-lockup",
          (e) => getComputedStyle(e).backgroundImage,
        ),
        new RegExp("logo-" + theme),
      );
      await capture("workspace-1440-" + theme);
    }
    await page.locator("::-p-text(Browse templates)").click();
    await page.click(".preset");
    await page.waitForSelector("canvas[data-rendered=true]", {
      timeout: 30000,
    });
    for (const [width, theme] of [
      [1440, "light"],
      [390, "dark"],
    ]) {
      await page.setViewport({ width, height: width === 390 ? 844 : 900 });
      await page.evaluate(
        (t) => (document.documentElement.dataset.theme = t),
        theme,
      );
      await wait(220);
      const logo = await page.$eval(
        ".sidebar .dk-lockup",
        (e) => getComputedStyle(e).backgroundImage,
      );
      assert.ok(logo.includes(width === 390 ? "icon.svg" : "logo-light.svg"));
      await capture("editor-" + width + "-" + theme);
    }
  } finally {
    await browser?.close();
    api.kill();
    await once(api, "exit");
    await rm(dir, { recursive: true, force: true });
  }
});
