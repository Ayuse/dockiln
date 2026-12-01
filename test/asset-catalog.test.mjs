import assert from "node:assert/strict";
import { test } from "node:test";
import { materialize, sourceHeaders } from "../source-assets.mjs";
import { publicRequest } from "../outbound.mjs";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import https from "node:https";
import { Readable } from "node:stream";
import { presets } from "../templates.mjs";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import sharp from "sharp";
test("scoped credentials are stripped across redirects and reserved headers fail validation", async (t) => {
  assert.throws(() => sourceHeaders({ headers: { Host: "example.org" } }));
  const headers = sourceHeaders({
    basic: { username: "reader", password: "fixture" },
    cookies: { color: "green" },
    headers: { "X-Project": "test" },
  });
  const seen = [];
  t.mock.method(https, "request", (url, o, callback) => {
    seen.push(o.headers);
    const req = new EventEmitter();
    req.end = () => {
      const resp = Readable.from([Buffer.from("ok")]);
      resp.statusCode = seen.length === 1 ? 302 : 200;
      resp.headers = {
        location: "https://assets.example/index",
        "content-type": "text/html",
      };
      callback(resp);
    };
    return req;
  });
  await publicRequest(
    "https://source.example/",
    { headers, credentialOrigin: "https://source.example" },
    async () => [{ address: "93.184.216.34", family: 4 }],
  );
  assert.match(seen[0].authorization, /Basic /);
  assert.equal(seen[0].cookie, "color=green");
  for (const k of ["authorization", "cookie", "x-project"])
    assert.equal(seen[1][k], undefined);
});
test("guarded Chromium uses catalogued CSS, JS, JSON and a lazy image with predicate readiness", async () => {
  const dir = mkdtempSync(tmpdir() + "/dockiln-guard-");
  try {
    const guard = dir + "/guard";
    execFileSync("cc", ["-O2", "cloud/no-network.c", "-o", guard]);
    execFileSync(guard, ["--check"]);
    const base = "https://source.example/";
    const html =
      '<link rel="stylesheet" href="colors.css"><script defer src="chart.js"></script><main>Loading</main><img loading="lazy" src="badge.png">';
    const png = await sharp({
      create: { width: 8, height: 8, channels: 4, background: "red" },
    })
      .png()
      .toBuffer();
    const fixture = {
      "colors.css": [
        "text/css",
        "@font-face{font-family:Fixture;src:url(font.woff2)}body{margin:0;background:rgb(23,33,43)} main{color:white;font-family:Fixture}",
      ],
      "chart.js": [
        "text/javascript",
        'fetch("data.json").then(r=>r.json()).then(v=>{document.querySelector("main").textContent=v.title; window.chartReady=true;});',
      ],
      "data.json": ["application/json", '{"title":"Monthly chart"}'],
      "badge.png": ["image/png", png],
      "font.woff2": [
        "font/woff2",
        readFileSync("public/fonts/inter-latin-wght-normal.woff2"),
      ],
    };
    const source = await materialize(
      { url: base, externalAssets: true, assetUrls: [base + "data.json"] },
      undefined,
      async (url) => {
        if (url === base) return { url, html };
        const [type, body] = fixture[new URL(url).pathname.slice(1)];
        return { url, type, bytes: Buffer.from(body) };
      },
    );
    const render = (format) =>
      execFileSync(guard, [process.execPath, "render-job.mjs"], {
        input: JSON.stringify({
          ...source,
          format,
          page: presets[0].page,
          controls: {
            width: 400,
            height: 200,
            javascript: true,
            script: "window.injected=true",
            predicate: "window.chartReady && window.injected",
            lazyImages: true,
            idleMs: 100,
            delayMs: 10,
          },
        }),
        timeout: 14000,
        maxBuffer: 2000000,
      });
    const pdf = render("pdf");
    assert.match(
      execFileSync("pdffonts", ["-"], { input: pdf }).toString(),
      /Inter/i,
    );
    assert.match(
      execFileSync("pdftotext", ["-", "-"], { input: pdf }).toString(),
      /Monthly chart/,
    );
    const { data, info } = await sharp(render("png"))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    assert.deepEqual([...data.subarray(-3)], [23, 33, 43]);
    assert.equal(info.width, 400);
    let red = 0;
    for (let i = 0; i < data.length; i += 3)
      if (data[i] === 255 && data[i + 1] === 0) red++;
    assert.ok(red >= 60);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
