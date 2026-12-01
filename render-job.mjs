import { suppressEarlyBands, processPdf } from "./pdf-processing.mjs";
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
      await tab.setViewport({
        width: print.height === "auto" ? Math.ceil(print.width) : options.width,
        height: print.height === "auto" ? 1 : options.height,
        deviceScaleFactor: options.pixelRatio,
      });
      await tab.emulateMediaType(options.media);
      await tab.setJavaScriptEnabled(options.javascript);
      await tab.setBypassServiceWorker(true);
      await tab.setRequestInterception(true);
      const docUrl = new URL(input.base || "https://document.invalid/");
      docUrl.hash = "";
      const origin = docUrl.href;
      const assets = new Map(
        (input.assets || []).flatMap((a) => [
          [a.url, a],
          [a.finalUrl, a],
        ]),
      );
      let main = true;
      tab.on("request", (request) => {
        const allowed =
          main &&
          request.isNavigationRequest() &&
          request.frame() === tab.mainFrame() &&
          request.url() === origin;
        if (allowed) main = false;
        const asset =
          !request.isNavigationRequest() &&
          request.method() === "GET" &&
          assets.get(request.url());
        (allowed
          ? request.respond({
              status: 200,
              contentType: "text/html; charset=utf-8",
              body: html,
              headers: {
                "content-security-policy":
                  "default-src 'none'; style-src 'unsafe-inline' https:; img-src data: https:; font-src data: https:; connect-src https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'; " +
                  (options.javascript
                    ? "sandbox allow-scripts; script-src 'unsafe-inline' https:"
                    : "sandbox"),
              },
            })
          : asset && request.url() !== asset.finalUrl
            ? request.respond({
                status: 302,
                headers: {
                  location: asset.finalUrl,
                  "access-control-allow-origin": "*",
                },
              })
            : asset
              ? request.respond({
                  status: 200,
                  contentType: asset.type,
                  headers: {
                    "access-control-allow-origin": "*",
                    "x-content-type-options": "nosniff",
                  },
                  body: Buffer.from(asset.body, "base64"),
                })
              : request.abort()
        ).catch(() => {});
      });
      await tab.goto(origin, { waitUntil: "load", timeout: 5000 });
      if (options.css) await tab.addStyleTag({ content: options.css });
      if (options.script) await tab.addScriptTag({ content: options.script });
      if (options.lazyImages)
        await tab.evaluate(() => {
          for (const img of document.images) img.loading = "eager";
        });
      if (options.predicate)
        await tab.waitForFunction(options.predicate, {
          timeout: options.timeoutMs,
        });
      if (options.idleMs)
        await tab.waitForNetworkIdle({
          idleTime: options.idleMs,
          concurrency: options.ignoreLongPolling ? 2 : 0,
          timeout: options.timeoutMs,
        });
      if (options.delayMs)
        await new Promise((done) => setTimeout(done, options.delayMs));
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
        let clip = options.clip;
        if (options.fullPage) {
          const session = await tab.createCDPSession();
          const { cssContentSize } = await session.send(
            "Page.getLayoutMetrics",
          );
          await session.detach();
          // Freeze the bounded rectangle even if a running page subsequently grows.
          clip = {
            x: 0,
            y: 0,
            width: Math.ceil(cssContentSize.width),
            height: Math.ceil(cssContentSize.height),
          };
        }
        if (options.captureSelector) {
          const element = await tab.waitForSelector(options.captureSelector, {
            timeout: options.timeoutMs,
          });
          clip = await element.boundingBox();
          if (!clip) throw Error("Capture element is not visible.");
        }
        if (
          clip &&
          (clip.width <= 0 ||
            clip.height <= 0 ||
            clip.width * clip.height * options.pixelRatio ** 2 > 8000000 ||
            clip.width > 3000 ||
            clip.height > 6000)
        )
          throw Error("Image capture exceeds bounds.");
        pdf = await tab.screenshot({
          ...(clip ? { clip } : {}),
          type: format,
          captureBeyondViewport: Boolean(clip),
          omitBackground: options.transparent,
          ...(format === "png" ? {} : { quality: options.quality }),
        });
      } else {
        if (print.height === "auto") {
          const actual = await tab.evaluate(() =>
            Math.max(
              document.body.scrollHeight,
              document.body.getBoundingClientRect().height,
            ),
          );
          const top = print.margin?.top ?? (page.margin * 96) / 25.4,
            bottom = print.margin?.bottom ?? (page.margin * 96) / 25.4;
          print.height = Math.max(48, Math.ceil(actual + top + bottom));
          if (print.height > 5000)
            throw Error("Automatic page height exceeds 5000 pixels.");
        }
        const settings = {
          ...(print.width ? {} : { format: chromiumFormats[page.format] }),
          landscape: page.landscape,
          printBackground: true,
          ...print,
          margin: {
            ...Object.fromEntries(
              ["top", "bottom", "left", "right"].map((side) => [
                side,
                page.margin + "mm",
              ]),
            ),
            ...print.margin,
          },
          displayHeaderFooter: Boolean(
            page.header ||
              page.footer ||
              print.headerTemplate ||
              print.footerTemplate,
          ),
          headerTemplate: print.headerTemplate ?? block(page.header),
          footerTemplate: print.footerTemplate ?? block(page.footer),
          timeout: 6000,
        };
        pdf = await tab.pdf(settings);
        if ((input.print?.startAt ?? 1) > 1 && settings.displayHeaderFooter) {
          const plain = await tab.pdf({
            ...settings,
            displayHeaderFooter: false,
            headerTemplate: "",
            footerTemplate: "",
          });
          pdf = await suppressEarlyBands(
            pdf,
            plain,
            input.print.startAt,
            settings.pageRanges,
          );
        }
      }
    }
    if (input.processing && format === "pdf")
      pdf = await processPdf(pdf, input.processing);
    if (input.sandbox) {
      if (format === "pdf")
        pdf = await processPdf(pdf, {
          watermark: {
            text: "DocKiln sandbox",
            position: "top-left",
            size: 18,
            opacity: 0.85,
          },
        });
      else {
        const { default: sharp } = await import("sharp");
        const image = sharp(pdf, { limitInputPixels: 8000000 }),
          { width, height } = await image.metadata();
        const badge = Buffer.from(
          '<svg width="' +
            Math.min(width, 180) +
            '" height="' +
            Math.min(height, 28) +
            '"><rect width="100%" height="100%" fill="#111"/><text x="8" y="19" fill="white" font-family="sans-serif" font-size="14">DocKiln sandbox</text></svg>',
        );
        pdf = await image
          .composite([{ input: badge, gravity: "northwest" }])
          .toFormat(
            format,
            format === "png" ? {} : { quality: options.quality },
          )
          .toBuffer();
      }
    }
    if (!pdf?.length || pdf.length > 16 * 1024 * 1024)
      throw Error("Invalid output");

    process.stdout.write(pdf);
  }
} finally {
  clearTimeout(deadline);
  await browser?.close();
}
