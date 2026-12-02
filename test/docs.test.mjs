// Check the same built files, CSP and static routing that ship in Docker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import puppeteer from "puppeteer-core";
const exec = promisify(execFile);
test("docs navigation, local search, clipboard and documented PDF workflow", async () => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-handbook-");
  const listener = createServer();
  await new Promise((r) => listener.listen(0, "127.0.0.1", r));
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const origin = "http://127.0.0.1:" + port;
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: dir,
    COOKIE_SECURE: "false",
    RENDER_SOCKET: dir + "/renderer.sock",
  };
  const services = ["server.mjs", "renderer.mjs", "worker.mjs"].map((file) =>
    spawn(process.execPath, [file], { env, stdio: "ignore" }),
  );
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
      await delay(100);
    }
    const entry = await fetch(origin + "/docs", { redirect: "manual" });
    assert.equal(entry.headers.get("location"), "/docs/");
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    await browser
      .defaultBrowserContext()
      .overridePermissions(origin, ["clipboard-read", "clipboard-write"]);
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    await page.setViewport({ width: 1440, height: 960 });
    await page.goto(origin + "/docs/", { waitUntil: "networkidle0" });
    assert.equal(
      await page.$eval("h1", (el) => el.textContent),
      "DocKiln documentation",
    );
    const links = await page.$$eval(".sidebar a[href^='/docs/']", (els) => [
      ...new Set(els.map((el) => el.href)),
    ]);
    assert.equal(links.length, 9);
    assert.ok(links.includes(origin + "/docs/open-source/"));
    for (const link of links) {
      const r = await fetch(link);
      assert.equal(r.status, 200);
      const html = await r.text();
      assert.match(html, /<h1[^>]*id="_top"/);
      assert.doesNotMatch(html, /<script(?: type="module")?>[^<]+<\/script>/);
    }
    const capture = async (name) => {
      if (process.env.DOCS_SCREENSHOTS !== "1") return;
      await mkdir("docs/screenshots/handbook", { recursive: true });
      await page.screenshot({
        path: "docs/screenshots/handbook/" + name + ".png",
      });
    };
    await capture("overview-desktop");
    await page.keyboard.down("Control");
    await page.keyboard.press("k");
    await page.keyboard.up("Control");
    await page.waitForSelector("dialog[open] input", { visible: true });
    await page.type("dialog[open] input", "idempotency");
    await page.waitForSelector(
      ".pagefind-ui__result-link[href*='/docs/api/']",
      { visible: true },
    );
    await page.click(".pagefind-ui__result-link[href*='/docs/api/']");
    await page.waitForFunction(() => location.pathname === "/docs/api/");
    await page.goto(origin + "/docs/quickstart/", {
      waitUntil: "networkidle0",
    });
    const selectors = "starlight-theme-select select";
    await page.select(selectors, "dark");
    await page.waitForFunction(
      () => document.documentElement.dataset.theme === "dark",
    );
    await capture("quickstart-dark");
    const copyButtons = await page.$$(".expressive-code .copy button");
    assert.equal(copyButtons.length, 3);
    await copyButtons[1].click();
    const submit = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(
      submit.trim(),
      (await readFile("handbook/src/request.sh", "utf8")).trim(),
    );
    await copyButtons[2].click();
    const download = await page.evaluate(() => navigator.clipboard.readText());
    const post = (path, body, cookie = "") =>
      fetch(origin + path, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(body),
      });
    const reg = await post("/v1/auth/register", {
      email: randomUUID() + "@example.test",
      password: randomUUID(),
    });
    assert.equal(reg.status, 201);
    const keyResult = await post(
      "/v1/keys",
      { name: "handbook fixture" },
      reg.headers.get("set-cookie").split(";")[0],
    );
    assert.equal(keyResult.status, 201);
    const key = await keyResult.json();
    const clientEnv = {
      ...env,
      DOCKILN_API_KEY: key.secret,
      DOCKILN_URL: origin,
    };
    const { stdout } = await exec("bash", ["-ec", submit], {
      env: clientEnv,
      cwd: dir,
    });
    const job = JSON.parse(stdout);
    await exec("bash", ["-ec", download], {
      env: { ...clientEnv, JOB_ID: job.id },
      cwd: dir,
      timeout: 65000,
    });
    assert.match(
      (await exec("pdftotext", [dir + "/order.pdf", "-"])).stdout,
      /Order DK-1042/,
    );

    await page.goto(origin + "/docs/templates/", { waitUntil: "networkidle0" });
    const templateBlocks = await page.$$(".expressive-code .copy button");
    await templateBlocks[0].click();
    await writeFile(
      dir + "/invoice-data.json",
      await page.evaluate(() => navigator.clipboard.readText()),
    );
    const library = await (await fetch(origin + "/v1/library")).json();
    const cookie = reg.headers.get("set-cookie").split(";")[0];
    const template = await (
      await post(
        "/v1/templates",
        library.find((item) => item.title === "Invoice"),
        cookie,
      )
    ).json();
    assert.equal(
      (await post("/v1/templates/" + template.id + "/publish", {}, cookie))
        .status,
      200,
    );
    await templateBlocks[1].click();
    const example = await page.evaluate(() => navigator.clipboard.readText());
    const submitted = await exec("bash", ["-ec", example], {
      cwd: dir,
      env: { ...clientEnv, TEMPLATE_ID: template.id },
    });
    await exec("bash", ["-ec", download], {
      env: { ...clientEnv, JOB_ID: JSON.parse(submitted.stdout).id },
      cwd: dir,
      timeout: 65000,
    });
    const invoice = (await exec("pdftotext", [dir + "/order.pdf", "-"])).stdout;
    for (const text of [
      "Aster Studio",
      "Design review",
      "Print proof",
      "$340.00",
    ])
      assert.ok(invoice.includes(text), text);
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(origin + "/docs/", { waitUntil: "networkidle0" });
    await page.click(".sl-menu-button");
    await page.waitForSelector("#starlight__sidebar:popover-open");
    await page.select("#starlight__sidebar " + selectors, "light");
    await capture("mobile-navigation");
    await page.click("#starlight__sidebar a[href='/docs/templates/']");
    await page.waitForSelector("h1");
    assert.equal(
      await page.$eval("h1", (e) => e.textContent),
      "Templates and JSON",
    );
    await page.goto(origin + "/docs/", { waitUntil: "networkidle0" });
    await capture("overview-mobile");
    for (const link of links) {
      await page.goto(link);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Horizontal overflow: " + link,
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await Promise.all(
      services.map(
        (child) =>
          new Promise((resolve) => {
            if (child.exitCode !== null) return resolve();
            child.once("exit", resolve);
            child.kill();
          }),
      ),
    );
    await rm(dir, { recursive: true, force: true });
  }
});
