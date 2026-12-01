import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";
import { processPdf } from "../pdf-processing.mjs";
import { printOptions } from "../print-options.mjs";
import { presets } from "../templates.mjs";
const cli = (cmd, args, input) => execFileSync(cmd, args, { input });
test("encryption, permissions, metadata, searchable watermark and conservative blank trimming", async () => {
  const doc = await PDFDocument.create();
  doc.addPage().drawText("An original invoice");
  doc.addPage();
  const out = await processPdf(
    await doc.save(),
    {
      trimBlankEnd: true,
      metadata: { title: "Payable" },
      watermark: { text: "DRAFT", position: "top-left" },
      protection: {
        userPassword: "reader",
        ownerPassword: "owner",
        print: false,
        copy: false,
        modify: false,
      },
    },
    true,
  );
  assert.notEqual(spawnSync("pdfinfo", ["-"], { input: out }).status, 0);
  const info = cli("pdfinfo", ["-upw", "reader", "-"], out).toString();
  assert.match(info, /Pages:\s+1/);
  assert.match(info, /Title:\s+Payable/);
  assert.match(info, /print:no copy:no/);
  const text = cli("pdftotext", ["-upw", "reader", "-", "-"], out).toString();
  assert.match(text, /DRAFT/);
  assert.match(text, /An original invoice/);
});
test("Chromium prints custom dimensions, independent margins, styled numbered band and selected page", () => {
  const page = { ...presets[0].page, header: "", footer: "" };
  const bytes = cli(
    process.execPath,
    ["render-job.mjs"],
    JSON.stringify({
      page,
      html: '<h1>First</h1><h1 style="break-before:page">Second</h1>',
      print: {
        width: "4in",
        height: "6in",
        margins: { top: "15mm", left: "10pt" },
        ranges: "2",
        headerHtml: '<div style="font-size:10px">Sheet {page}/{pages}</div>',
      },
    }),
  );
  assert.match(cli("pdfinfo", ["-"], bytes).toString(), /288 x 432 pts/);
  const text = cli("pdftotext", ["-", "-"], bytes).toString();
  assert.match(text, /Second/);
  assert.match(text, /Sheet 2\/2/);
  assert.doesNotMatch(text, /First/);
  assert.throws(() =>
    printOptions({ headerHtml: '<img src="https://example.org/photo">' }),
  );
});
test("bands begin on the selected source page and automatic height stays bounded", () => {
  const page = { ...presets[0].page, header: "", footer: "" };
  const html = '<p>Cover</p><p style="break-before:page">Body</p>';
  const out = cli(
    process.execPath,
    ["render-job.mjs"],
    JSON.stringify({
      page,
      html,
      print: {
        headerHtml: '<div style="font-size:10px">Sheet {page}</div>',
        startAt: 2,
      },
    }),
  );
  assert.doesNotMatch(
    cli("pdftotext", ["-f", "1", "-l", "1", "-", "-"], out).toString(),
    /Sheet/,
  );
  assert.match(
    cli("pdftotext", ["-f", "2", "-l", "2", "-", "-"], out).toString(),
    /Sheet 2/,
  );
  const auto = cli(
    process.execPath,
    ["render-job.mjs"],
    JSON.stringify({
      page,
      html: "<style>body{margin:0;height:300px}</style>Auto",
      print: {
        width: "4in",
        height: "auto",
        margins: { top: "0mm", bottom: "0mm" },
      },
    }),
  );
  const geometry = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(
    cli("pdfinfo", ["-"], auto).toString(),
  );
  assert.equal(Number(geometry[1]), 288);
  assert.ok(
    Math.abs(Number(geometry[2]) - 225) < 0.25,
    "within Chromium print rounding",
  );
});
test("PNG/WebP transparent capture, clipped scale and JPEG quality", async () => {
  const { default: sharp } = await import("sharp");
  const input = {
    page: presets[0].page,
    html: '<div style="width:82px;height:60px;background:repeating-linear-gradient(65deg,red,blue 3px)"></div>',
  };
  const render = (format, controls) =>
    cli(
      process.execPath,
      ["render-job.mjs"],
      JSON.stringify({ ...input, format, controls }),
    );
  for (const format of ["png", "webp"]) {
    const img = sharp(
      render(format, {
        width: 180,
        height: 120,
        transparent: true,
        clip: { x: 0, y: 0, width: 120, height: 90 },
        pixelRatio: 2,
      }),
    );
    const meta = await img.metadata();
    assert.equal(meta.width, 240);
    assert.equal(meta.height, 180);
    assert.ok(meta.hasAlpha);
    assert.equal((await img.raw().toBuffer()).at(-1), 0);
  }
  const lo = render("jpeg", { quality: 10, captureSelector: "div" }),
    hi = render("jpeg", { quality: 95, captureSelector: "div" });
  assert.equal((await sharp(lo).metadata()).width, 82);
  assert.ok(hi.length > lo.length);
});
test("PNG watermark placement is visible in a rasterized PDF and keeps original text", async () => {
  const { default: sharp } = await import("sharp");
  const doc = await PDFDocument.create();
  doc.addPage([144, 144]).drawText("Keep", { x: 10, y: 60, size: 10 });
  const img = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const bytes = await processPdf(await doc.save(), {
    watermark: {
      image: "data:image/png;base64," + img.toString("base64"),
      size: 20,
      opacity: 1,
      position: "top-left",
    },
  });
  const raster = cli(
    "pdftocairo",
    ["-png", "-singlefile", "-r", "72", "-", "-"],
    bytes,
  );
  const { data, info } = await sharp(raster)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pos = (17 * info.width + 17) * 3;
  assert.deepEqual([...data.subarray(pos, pos + 3)], [255, 0, 0]);
  assert.match(cli("pdftotext", ["-", "-"], bytes).toString(), /Keep/);
});
