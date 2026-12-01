import { processPdf } from "./pdf-processing.mjs";
import { printOptions } from "./print-options.mjs";
import { cardHtml, controls } from "./output.mjs";
import puppeteer from "puppeteer-core";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";

import { definitionValid, pageValid, typst } from "./templates.mjs";

const compiler = NodeCompiler.create({ fontArgs: [{ fontPaths: ["fonts"] }] });
const escape = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const chromiumFormats = {
  A4: "A4",
  Letter: "Letter",
  Legal: "Legal",
  Label: "A6",
};

import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const input = JSON.parse(readFileSync(0, "utf8"));
let browser, deadline;
try {
  if (input.upload) {
    const directory = mkdtempSync(join(tmpdir(), "compact-"));
    try {
      const bytes = Buffer.from(input.upload, "base64");
      const src = join(directory, "input.pdf"),
        dest = join(directory, "output.pdf");
      writeFileSync(src, bytes);
      execFileSync(
        "qpdf",
        [
          "--object-streams=generate",
          "--recompress-flate",
          "--compression-level=9",
          src,
          dest,
        ],
        { timeout: 4000, stdio: "ignore" },
      );
      const result = readFileSync(dest);
      process.stdout.write(result.length < bytes.length ? result : bytes);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  } else {
    const { definition, data, page } = input;
    const format = input.format || "pdf";
    const options = controls(input.controls);
    const print = printOptions(input.print);
    const html =
      definition && format !== "pdf" ? cardHtml(definition, data) : input.html;
    if (!pageValid(page)) throw Error("Invalid page settings");
    let pdf;
    if (definition && format === "pdf") {
      if (!definitionValid(definition)) throw Error("Invalid layout");
      pdf = compiler.pdf({ mainFileContent: typst(definition, data, page) });
    } else {
      if (typeof html !== "string") throw Error("HTML required");
      browser = await puppeteer.launch({
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        pipe: true,
        timeout: 5000,
        protocolTimeout: 7000,
        headless: true,
        env: { PATH: process.env.PATH, HOME: "/tmp", LANG: "C.UTF-8" },
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-background-networking",
          "--disable-extensions",
          "--no-proxy-server",
          "--disable-gpu",
          "--no-first-run",
          "--disable-sync",
        ],
      });
      deadline = setTimeout(() => browser.process()?.kill("SIGKILL"), 9000);
      const tab = await browser.newPage();
      await tab.setViewport({ width: options.width, height: options.height });
      await tab.emulateMediaType(options.media);
      await tab.setJavaScriptEnabled(false);
      await tab.setRequestInterception(true);
      const origin = "https://document.invalid/";
      let main = true;
      tab.on("request", (request) => {
        const allowed =
          main &&
          request.isNavigationRequest() &&
          request.frame() === tab.mainFrame() &&
          request.url() === origin;
        if (allowed) main = false;
        (allowed
          ? request.respond({
              status: 200,
              contentType: "text/html; charset=utf-8",
              body: html,
              headers: {
                "content-security-policy":
                  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox",
              },
            })
          : request.abort()
        ).catch(() => {});
      });
      await tab.goto(origin, { waitUntil: "load", timeout: 5000 });
      if (options.css) await tab.addStyleTag({ content: options.css });
      if (options.selector)
        await tab.waitForSelector(options.selector, {
          timeout: options.timeoutMs,
        });
      if (options.waitFonts || options.waitImages) {
        await Promise.race([
          tab.evaluate(
            async (fonts, images) => {
              if (fonts) await document.fonts.ready;
              if (images)
                await Promise.all(
                  Array.from(document.images, (img) =>
                    img.decode().catch(() => {}),
                  ),
                );
            },
            options.waitFonts,
            options.waitImages,
          ),
          new Promise((_, reject) => {
            const timer = setTimeout(
              () => reject(Error("Readiness timeout")),
              options.timeoutMs,
            );
            timer.unref();
          }),
        ]);
      }
      const block = (text) =>
        '<div style="width:100%; padding:0 8mm; font:9px sans-serif">' +
        escape(text)
          .replaceAll("{page}", '<span class="pageNumber"></span>')
          .replaceAll("{pages}", '<span class="totalPages"></span>') +
        "</div>";
      if (format !== "pdf") {
        if (options.fullPage) {
          const dimensions = await tab.evaluate(() => [
            document.documentElement.scrollWidth,
            document.documentElement.scrollHeight,
          ]);
          if (
            dimensions[0] > 3000 ||
            dimensions[1] > 6000 ||
            dimensions[0] * dimensions[1] > 8000000
          )
            throw Error("Full page exceeds image bounds.");
        }
        pdf = await tab.screenshot({
          type: format,
          fullPage: options.fullPage,
          omitBackground: options.transparent,
          ...(format === "png" ? {} : { quality: options.quality }),
        });
      } else
        pdf = await tab.pdf({
          ...(print.width ? {} : {format: chromiumFormats[page.format]}),
          landscape: page.landscape,
          printBackground: true,
          ...print,
          margin: { ...Object.fromEntries(
            ["top", "bottom", "left", "right"].map((side) => [
              side,
              page.margin + "mm",
            ]),
          ), ...print.margin },
          displayHeaderFooter: Boolean(page.header || page.footer || print.headerTemplate || print.footerTemplate),
          headerTemplate: print.headerTemplate ?? block(page.header),
          footerTemplate: print.footerTemplate ?? block(page.footer),
          timeout: 6000,
        });
    }
    if (input.processing && format === "pdf") pdf = await processPdf(pdf, input.processing);
    if (!pdf?.length || pdf.length > 16 * 1024 * 1024)
      throw Error("Invalid output");

    process.stdout.write(pdf);
  }
} finally {
  clearTimeout(deadline);
  await browser?.close();
}
