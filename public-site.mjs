import { brandHead } from "./brand-head.mjs";
import { marked } from "marked";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { presets, typst, interpolate } from "./templates.mjs";
import { db, transaction, id, now, Problem } from "./db.mjs";
import { publicRequest } from "./outbound.mjs";
import { render } from "./render-client.mjs";

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const slug = (s) => s.toLowerCase().replaceAll(" ", "-");
const guides = {
  "/integrations": "Integrations",
  "/guides/nextjs-invoice": "Generate an invoice in Next.js",
  "/guides/csv-certificates": "Create certificates from CSV",
  "/guides/n8n-order-email": "Send a PDF from n8n",
  "/guides/pagination": "Fix table pagination, headers and footers",
  "/compare/pdfbolt": "DocKiln and PDFBolt",
  "/compare/pdfshift": "DocKiln and PDFShift",
  "/compare/chromium": "DocKiln and Chromium",
  "/pricing": "Pricing and usage",
  "/contact": "Contact and migration assistance",
  "/privacy": "Data handling",
  "/notices": "Open-source notices",
};
const tools = ["invoice", "quote", "certificate", "html", "url", "compress"];
const paths = [
  "/",
  "/docs/",
  ...(existsSync("dist/docs")
    ? readdirSync("dist/docs", { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isDirectory() &&
            existsSync("dist/docs/" + entry.name + "/index.html"),
        )
        .map((entry) => "/docs/" + entry.name + "/")
    : []),
  "/playground",
  ...Object.keys(guides),
  ...presets.map((d) => "/templates/" + slug(d.title)),
  ...tools.map((t) => "/tools/" + t),
];
const origin = () =>
  new URL(process.env.APP_ORIGIN || "http://localhost:3000").origin;
const linkList = (paths) =>
  "<ul>" +
  paths
    .map(
      ([url, title]) => '<li><a href="' + url + '">' + esc(title) + "</a></li>",
    )
    .join("") +
  "</ul>";
const brandLink='<a href="/" class="brand-link" aria-label="DocKiln home"><span class="dk-lockup" aria-hidden="true"></span></a>';
function page(path, title, description, body) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + brandHead(origin()) + '<title>' +
    esc(title) +
    ' | DocKiln</title><meta name="description" content="' +
    esc(description) +
    '"><link rel="canonical" href="' +
    esc(origin() + path) +
    '"><link rel="stylesheet" href="/content.css"><link rel="stylesheet" href="/theme.css"><script src="/theme.js"></script><script defer src="/public-tools.js"></script></head><body><header>' + brandLink + '<nav><button data-theme-toggle>Theme</button><a href="/#product">Features</a> <a href="/#templates">Templates</a> <a href="/docs/">Docs</a> <a href="/pricing">Pricing</a> <a href="/login">Log in</a> <a href="/register">Create account</a></nav></header><main><h1>' +
    esc(title) +
    "</h1>" +
    body +
    '</main><footer>' + brandLink + ' <nav aria-label="Footer"><a href="/playground">Playground</a><a href="/integrations">Integrations</a><a href="/contact">Contact</a><a href="/privacy">Data handling</a><a href="/notices">Open-source notices</a></nav></footer></body></html>'
  );
}
const salt = process.env.GATEWAY_SECRET || randomBytes(32);
async function budget(ip, group, limit, total) {
  const hour = Math.floor(now() / 3600000);
  const key = createHmac("sha256", salt)
    .update(ip || "unknown")
    .digest("hex");
  await transaction(async () => {
    await db.prepare("DELETE FROM public_budget WHERE hour<?").run(hour - 1);
    const add = db.prepare(
      "INSERT INTO public_budget VALUES(?,?,1) ON CONFLICT(bucket,hour) DO UPDATE SET count=public_budget.count+1 WHERE public_budget.count<? RETURNING count",
    );
    if (
      !(await add.get(group + "-all", hour, total)) ||
      !(await add.get(group + key, hour, limit))
    )
      throw new Problem(429, "Demo limit reached. Try again next hour.");
  });
}
let inflight = false;
export function publicSite(app) {
  app.get("/sitemap.xml", (_, res) =>
    res
      .type("xml")
      .send(
        '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          paths
            .map((path) => "<url><loc>" + esc(origin() + path) + "</loc></url>")
            .join("") +
          "</urlset>",
      ),
  );
  app.get("/robots.txt", (_, res) =>
    res
      .type("text")
      .send(
        "User-agent: *\nDisallow: /v1/\nDisallow: /app\nSitemap: " +
          origin() +
          "/sitemap.xml\n",
      ),
  );
  for (const [path, title] of Object.entries(guides)) {
    app.get(path, (_, res) => {
      const md = readFileSync(
        path === "/notices" ? "THIRD_PARTY_NOTICES.md" :
          "content/" + path.slice(1).replaceAll("/", "-") + ".md",
        "utf8",
      );
      let body = marked.parse(md);
      if (path === "/pricing")
        body = body.replaceAll(
          "MONTHLY_LIMIT",
          String(Number(process.env.MONTHLY_QUOTA || 100)),
        );
      if (path === "/contact")
        body +=
          '<form id="contact"><label>Reply email<input name="email" type="email" required></label><label>Describe one sample document<textarea name="note" required maxlength="2000"></textarea></label><button>Request assistance</button><output aria-live="polite"></output></form>';
      res.send(page(path, title, md.split("\n")[0], body));
    });
  }
  app.post("/public/contact", async (req, res) => {
    await budget(req.clientAddress || req.ip, "contact", 3, 40);
    const { email, note } = req.body || {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof note !== "string" ||
      !note.trim() ||
      note.length > 2000
    )
      throw new Problem(
        422,
        "Enter your email and a short document description.",
      );
    await db
      .prepare("DELETE FROM migration_requests WHERE created<?")
      .run(now() - 30 * 86400000);
    await db
      .prepare("INSERT INTO migration_requests VALUES(?,?,?,?)")
      .run(id(), email, note, now());
    res
      .status(201)
      .json({ message: "Your request is in the operator’s migration inbox." });
  });
  app.get("/playground", (_, res) =>
    res.send(
      page(
        "/playground",
        "PDF playground",
        "Try a real PDF without an account.",
        "<p>Choose a starter, edit the sample data and download a real PDF. Use fictional data. Demo inputs and PDFs are processed in memory or temporary files, without workspace history.</p><h2>Template generators</h2>" +
          linkList(
            presets.map((d) => ["/templates/" + slug(d.title), d.title]),
          ) +
          "<h2>Free tools</h2>" +
          linkList(
            tools.map((t) => [
              "/tools/" + t,
              t === "compress" ? "Compress a PDF" : t.toUpperCase() + " to PDF",
            ]),
          ) +
          '<p><a href="/register">Create a workspace</a> to save layouts, publish versions and issue API keys.</p>',
      ),
    ),
  );
  for (const path of paths.filter(
    (p) => p.startsWith("/templates/") || p.startsWith("/tools/"),
  )) {
    app.get(path, (_, res) => {
      const kind = path.split("/").pop();
      const d = presets.find((d) => slug(d.title) === kind);
      const title = d
        ? d.title + " generator"
        : {
            html: "HTML to PDF",
            url: "Public URL to PDF",
            compress: "Compress a PDF",
          }[kind];
      const description = d
        ? "Map JSON to a " +
          d.title.toLowerCase() +
          " and download the typeset result."
        : kind === "url"
          ? "Render a static snapshot of a public HTML page."
          : kind === "html"
            ? "Turn inline HTML and CSS into a PDF with Chromium."
            : "Optimize PDF streams and keep the smaller file.";
      const sample = d
        ? "<article><small>" +
          esc(d.subtitle) +
          "</small><h2>" +
          esc(d.sample.recipient.name) +
          "</h2><table><thead><tr>" +
          d.columns.map((c) => "<th>" + esc(c) + "</th>").join("") +
          "</tr></thead><tbody>" +
          d.sample.items
            .map(
              (r) =>
                "<tr>" +
                d.fields.map((f) => "<td>" + esc(r[f]) + "</td>").join("") +
                "</tr>",
            )
            .join("") +
          "</tbody></table><p>" +
          esc(interpolate(d.footer, d.sample)) +
          "</p></article>"
        : "";
      const input =
        kind === "compress"
          ? '<input name="file" type="file" accept="application/pdf" required>'
          : kind === "url"
            ? '<input name="input" type="url" value="https://example.org/" required>'
            : '<textarea rows="12" name="input" required>' +
              esc(
                d
                  ? JSON.stringify(d.sample, null, 2)
                  : "<h1>Shipping confirmation</h1><p>Order DK-104 is ready.</p>",
              ) +
              "</textarea>";
      res.send(
        page(
          path,
          title,
          description,
          "<p>" +
            description +
            "</p>" +
            sample +
            '<form id="demo" data-kind="' +
            kind +
            '"><label>' +
            (d
              ? "Sample JSON"
              : kind === "url"
                ? "Public URL"
                : kind === "compress"
                  ? "PDF (up to 384 KiB)"
                  : "HTML source") +
            input +
            "</label>" +
            (kind === "compress"
              ? ""
              : '<label><input type="checkbox" name="landscape"> Landscape orientation</label><label>Document watermark (optional)<input name="watermark" maxlength="60"></label>') +
            '<p>Use fictional data. Six demo requests per hour per address. External page assets and scripts are disabled.</p><button>Generate PDF</button><output aria-live="polite"></output></form><p><a href="/playground">All tools</a> · <a href="/app">Save templates in a free workspace</a></p>',
        ),
      );
    });
  }
  app.post("/public/render", async (req, res) => {
    if (inflight)
      throw new Problem(429, "Another demo is rendering. Try again shortly.");
    await budget(req.clientAddress || req.ip, "render", 6, 60);
    const { kind, input } = req.body || {};
    if (typeof input !== "string" || !input.trim())
      throw new Problem(422, "Provide demo input.");
    const d = presets.find((d) => slug(d.title) === kind);
    let payload = {
      page: {
        format: "A4",
        margin: 16,
        landscape: false,
        header: "",
        footer: "",
      },
    };
    inflight = true;
    try {
      if (kind === "compress") {
        if (input.length > 524288 || !input.startsWith("JVBER"))
          throw new Error("Choose a PDF up to 384 KiB.");
        payload = { upload: input };
      } else {
        if (Buffer.byteLength(input) > 16384)
          throw new Error("Demo input must be at most 16 KiB.");
        if (d) {
          const data = JSON.parse(input);
          if (
            !data ||
            typeof data !== "object" ||
            Array.isArray(data) ||
            !Array.isArray(data.items) ||
            data.items.length > 50
          )
            throw new Error("Provide a JSON object with up to 50 items.");
          typst(d, data);
          payload = { definition: d, data, page: d.page };
        } else if (kind === "url")
          payload.html = (await publicRequest(input)).html;
        else if (kind === "html") payload.html = input;
        else throw new Error("Unknown public tool.");
      }
      if (kind !== "compress") {
        if (
          req.body.landscape !== undefined &&
          typeof req.body.landscape !== "boolean"
        )
          throw Error("Choose a valid orientation.");
        if (req.body.landscape)
          payload.page = { ...payload.page, landscape: true };
        if (req.body.watermark) {
          if (
            typeof req.body.watermark !== "string" ||
            !/^[ -~]{1,60}$/.test(req.body.watermark)
          )
            throw Error(
              "Use up to 60 printable ASCII characters for the watermark.",
            );
          payload.processing = { watermark: { text: req.body.watermark } };
        }
      }
      const pdf = await render(payload);
      res
        .set("Cache-Control", "no-store")
        .attachment("dockiln-" + kind + ".pdf")
        .send(pdf);
    } catch (error) {
      throw new Problem(error.transient ? 503 : 422, error.message);
    } finally {
      inflight = false;
    }
  });
}
