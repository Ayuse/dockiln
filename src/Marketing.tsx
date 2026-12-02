import {
  Award,
  Braces,
  ClipboardList,
  FileChartColumn,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Moon,
  Package,
  Receipt,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import DocumentSample, { type SampleKind } from "./DocumentSample";
import HomeExamples from "./HomeExamples";
import ProductDemo from "./ProductDemo";
import {
  Menu,
  X,
  Layers,
  Globe,
  Webhook,
  Image,
  BookOpen,
  ShieldCheck,
  Code2,
  Server,
  Cloud,
} from "lucide-react";
import { presets } from "../templates.mjs";
import Brand from "./Brand";
import "./marketing.css";

const templateIcons = new Map([
  ["Invoice", FileText],
  ["Quote", ClipboardList],
  ["Report", FileChartColumn],
  ["Certificate", Award],
  ["Receipt", Receipt],
  ["Shipping label", Package],
  ["Social card", ImageIcon],
]);

function Workflow() {
  return (
    <section
      id="workflow"
      className="mk-workflow mk-width"
      aria-labelledby="workflow-title"
    >
      <h2 id="workflow-title">From data to document.</h2>
      <p className="mk-lead">
        Build the layout once. Let your data do the rest.
      </p>
      <div className="mk-cards">
        <article className="mk-card">
          <div className="mk-art mk-layout-art" aria-hidden="true">
            <div className="mk-layout-sheet">
              <LayoutTemplate size={22} />
              <strong>Invoice</strong>
              <code>{"{{recipient.name}}"}</code>
              <i />
              <code>{"{{total}}"}</code>
            </div>
            <span className="mk-art-tag">
              <SlidersHorizontal size={16} /> Template editor
            </span>
          </div>
          <h3>Design a template</h3>
          <p>
            Choose an invoice layout, then bind its recipient field to{" "}
            <code>{"{{recipient.name}}"}</code>. Publish the layout to keep that
            version available.
          </p>
          <a href="/playground">Explore the playground</a>
        </article>
        <article className="mk-card">
          <div className="mk-art mk-data-art" aria-hidden="true">
            <div className="mk-code">
              <b>
                <Braces size={16} /> sample.json
              </b>
              <code>{"{"}</code>
              <code>&nbsp; "recipient": {"{"}</code>
              <code>
                &nbsp; &nbsp; "name": <i>"Studio North"</i>
              </code>
              <code>&nbsp; {"}"},</code>
              <code>
                &nbsp; "total": <i>"$1,050.00"</i>
              </code>
              <code>{"}"}</code>
            </div>
          </div>
          <h3>Map your data</h3>
          <p>
            Send Studio North as the recipient and $1,050.00 as the total. The
            invoice template repeats a table row for each item in the JSON
            array.
          </p>
          <a href="/tools/invoice">Edit the sample data</a>
        </article>
        <article className="mk-card">
          <a
            className="mk-art mk-mapped-invoice"
            href="/sample-invoice.pdf"
            aria-label="Open the generated Studio North invoice PDF"
          >
            <img
              src="/sample-invoice.webp"
              loading="lazy"
              alt="Invoice for Studio North with two line items and a total due of $1,050.00"
            />
          </a>
          <h3>Generate and deliver</h3>
          <p>
            The customer sees Studio North on the invoice and $1,050.00 under
            the line items. Poll the job or handle a signed completion webhook,
            then download the file.
          </p>
          <a href="/docs">Read the API docs</a>
        </article>
      </div>
    </section>
  );
}

const uses: {
  kind: SampleKind;
  title: string;
  trigger: string;
  copy: string;
  template: string;
}[] = [
  {
    kind: "receipt",
    title: "Purchase receipts",
    trigger: "After checkout",
    copy: "Take the paid order and line items from your checkout event. Generate a receipt for the buyer’s account or attach it to your confirmation email.",
    template: "receipt",
  },
  {
    kind: "report",
    title: "Customer reports",
    trigger: "From app data",
    copy: "Turn a customer’s activity and usage totals into a report they can download from their dashboard.",
    template: "report",
  },
  {
    kind: "certificate",
    title: "Course certificates",
    trigger: "On course completion",
    copy: "Pass the learner’s name, course and completion date into a published certificate layout.",
    template: "certificate",
  },
  {
    kind: "quote",
    title: "Client proposals",
    trigger: "From a discovery form",
    copy: "Map a form’s scope, estimated hours and fees into a branded quote ready for client review.",
    template: "quote",
  },
  {
    kind: "invoice",
    title: "Order invoices",
    trigger: "From a CRM or order record",
    copy: "Have your workflow send the approved order, billing details and line items to your invoice template.",
    template: "invoice",
  },
  {
    kind: "monthly",
    title: "Monthly client reports",
    trigger: "On your schedule",
    copy: "Run a monthly export from your reporting tool. Send one client’s figures per request and deliver the completed report through your own workflow.",
    template: "report",
  },
];
function Gallery() {
  const [index, setIndex] = useState(0);
  const sample = uses[index];
  return (
    <section id="templates" className="mk-section mk-width">
      <div className="mk-section-head">
        <div>
          <p className="mk-eyebrow">Document gallery</p>
          <h2>What will you generate?</h2>
        </div>
        <a href="/playground">Browse templates and tools</a>
      </div>
      <div className="mk-gallery">
        <div
          className="mk-selector"
          role="group"
          aria-label="Document previews"
        >
          {uses.map((item, i) => (
            <button
              key={item.kind}
              type="button"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {item.title}
            </button>
          ))}
        </div>
        <div className="mk-gallery-body" aria-live="polite">
          <DocumentSample kind={sample.kind} />
          <div className="mk-gallery-note">
            <p className="mk-eyebrow">{sample.trigger}</p>
            <h3>{sample.title}</h3>
            <p>{sample.copy}</p>
            <a href={"/templates/" + sample.template}>
              Open {sample.template} starter
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
const capabilities = [
  [
    Globe,
    "Print existing HTML",
    "Send HTML with print CSS, or capture a static public URL. Set margins, page dimensions and orientation for the finished PDF.",
    "/tools/html",
    "Try HTML to PDF",
  ],
  [
    Layers,
    "Publish a JSON template",
    "Edit a reusable layout, preview with sample data and publish a snapshot. Reference a version when the layout must stay consistent.",
    "/templates/invoice",
    "Explore invoice fields",
  ],
  [
    Image,
    "Render images for sharing",
    "Request PNG, JPEG or WebP. Choose a viewport for screenshots or use the 1200 × 630 Open Graph preset for a social card.",
    "/docs/",
    "Read the rendering handbook",
  ],
  [
    FileText,
    "Control page breaks",
    "Keep long tables legible with repeating headings. Add running headers, footers and page numbers, and reserve space around the content.",
    "/guides/pagination",
    "See pagination examples",
  ],
  [
    Webhook,
    "Handle jobs asynchronously",
    "Submit with an idempotency key, store the returned job ID and poll for completion. A signed webhook can notify your endpoint when the result is ready.",
    "https://doc-kiln.mintlify.site/misc/webhook-events",
    "Read about webhook events",
  ],
  [
    ShieldCheck,
    "Choose your storage",
    "Download through an authenticated workspace route, or configure a private customer S3 destination. Each job keeps the destination selected at submission.",
    "https://doc-kiln.mintlify.site/misc/buckets/aws-s3",
    "Configure an S3 bucket",
  ],
] as const;
function Features() {
  return (
    <section id="features" className="mk-band">
      <div className="mk-width mk-section">
        <p className="mk-eyebrow">Product</p>
        <h2>More than a PDF.</h2>
        <div className="mk-feature-grid">
          {capabilities.map(([Icon, title, copy, href, label]) => (
            <article key={title}>
              <div className="mk-feature-art" aria-hidden="true">
                <div className="mk-feature-mini">
                  <Icon size={30} />
                  <span>{title}</span>
                  <div className="mk-mini-lines">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              </div>
              <h3>{title}</h3>
              <p>{copy}</p>
              <a href={href}>{label}</a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
function Automation() {
  return (
    <section className="mk-automation">
      <div className="mk-width mk-section mk-split">
        <div>
          <p className="mk-eyebrow">For automation agencies</p>
          <h2>From an order form to an email attachment.</h2>
          <p>
            Use the included n8n workflow as a starting point. Your workflow
            supplies the trigger, credentials and recipient. DocKiln generates
            the document.
          </p>
          <a href="/guides/n8n-order-email">Open the workflow guide</a>
        </div>
        <ol className="mk-flow">
          <li>
            <span>Form submitted</span>Collect the order and map the fields.
          </li>
          <li>
            <span>HTTP request to DocKiln</span>Queue the invoice with a
            published template ID and JSON.
          </li>
          <li>
            <span>Wait and download</span>Poll for completion. Fetch the PDF
            with the workspace key.
          </li>
          <li>
            <span>Email node in your workflow</span>Attach the PDF and send
            through your mail provider.
          </li>
        </ol>
      </div>
    </section>
  );
}
function Pricing() {
  const [limits, setLimits] = useState<{
    monthly: number;
    perMinute: number;
    sandbox: number;
  }>();
  useEffect(() => {
    fetch("/public/limits")
      .then(async (r) => {
        if (r.ok) setLimits(await r.json());
      })
      .catch(() => {});
  }, []);
  return (
    <section id="pricing" className="mk-width mk-section mk-split">
      <div>
        <p className="mk-eyebrow">Pricing and limits</p>
        <h2>Know what counts.</h2>
        <p>
          Workspaces share an allowance across their API keys. Each accepted job
          uses one generation, including a render that later fails. Rejected
          submissions, previews and downloads use none.
        </p>
        <a href="/pricing">See workspace usage details</a>
      </div>
      <div className="mk-allowance">
        <h3>Workspace allowance</h3>
        {limits ? (
          <>
            <strong>{limits.monthly.toLocaleString()}</strong>
            <p>generations per UTC calendar month</p>
            <dl>
              <div>
                <dt>API request limit</dt>
                <dd>{limits.perMinute} per minute</dd>
              </div>
              <div>
                <dt>Separate sandbox allowance</dt>
                <dd>{limits.sandbox} per month</dd>
              </div>
            </dl>
          </>
        ) : (
          <p>
            <a href="/pricing">View the configured monthly allowance</a>
          </p>
        )}
        <small>
          Billing is in test mode. There are no live paid plans or automatic
          overage charges.
        </small>
      </div>
    </section>
  );
}
function OpenSource() {
  return (
    <section
      id="open-source"
      className="mk-open-source mk-width mk-section"
      aria-labelledby="open-source-title"
    >
      <p className="mk-eyebrow">Open source. Yours to run.</p>
      <h2 id="open-source-title">Your documents. Your choice.</h2>
      <p className="mk-lead">
        Inspect the code, make it your own, or let us handle the infrastructure.
      </p>
      <div className="mk-resources">
        <a href="https://github.com/Ayuse/dockiln">
          <Code2 aria-hidden="true" />
          <h3>Built in the open</h3>
          <p>
            AGPL-3.0 licensed. Explore the source, report an issue, or
            contribute an improvement.
          </p>
          <span>View source on GitHub</span>
        </a>
        <a href="/docs/deployment/">
          <Server aria-hidden="true" />
          <h3>Self-host it</h3>
          <p>
            Run the workspace, API and renderer with Docker. Your
            infrastructure, your configuration. No software license fee.
          </p>
          <span>Read the self-hosting guide</span>
        </a>
        <a href="/register">
          <Cloud aria-hidden="true" />
          <h3>Leave hosting to us</h3>
          <p>
            Use the hosted workspace and API. Paid managed hosting is planned;
            billing is currently in test mode.
          </p>
          <span>Try the hosted workspace</span>
        </a>
      </div>
      <a className="mk-open-source-details" href="/docs/open-source/">
        How licensing and hosting work
      </a>
    </section>
  );
}
const faq = [
  [
    "Is DocKiln open source?",
    "Yes. DocKiln is licensed under AGPL-3.0. You can inspect the source, contribute and self-host it, including for commercial use under the license. Modified versions offered over a network must offer their corresponding source to users. Paid managed hosting is planned; billing is currently test-only.",
  ],
  [
    "Do I need to run Chromium or a PDF worker?",
    "DocKiln runs the renderer and job queue. Your backend sends a document request and stores the job ID. It can check the status later while your app keeps serving customers.",
  ],
  [
    "Can I use my own HTML or start without writing code?",
    "Send HTML or a public URL through the API. To start from a layout, open a starter and try the sample JSON in the playground. A workspace lets you edit, publish and reuse your own versions.",
  ],
  [
    "Does DocKiln send the finished PDF by email?",
    "Your app or automation sends the email. A DocKiln webhook reports the job event. Your workflow then downloads the file using its workspace key and passes it to your email provider.",
  ],
  [
    "What happens if my app retries a purchase event?",
    "Send the same request with the same Idempotency-Key. DocKiln returns the original job ID. Reusing the key with a different body returns a conflict so the mismatch can be corrected.",
  ],
  [
    "Who can download a document?",
    "Workspace sessions and enabled keys are scoped to their tenant. Hosted outputs are kept in private storage. Share a file deliberately through your app, or configure customer-owned storage and its access policy.",
  ],
  [
    "How do I move an existing invoice or report?",
    "Start with a redacted sample. Identify its repeating rows, totals and page-break rules, then preview those fields with sample JSON. The migration assistance form accepts a description of your layout.",
  ],
];
const footer = {
  Product: [
    ["Document generation", "#features"],
    ["Template gallery", "#templates"],
    ["Playground and tools", "/playground"],
    ["Pricing and usage", "/pricing"],
  ],
  Developers: [
    ["Source on GitHub", "https://github.com/Ayuse/dockiln"],
    ["Open source and hosting", "/docs/open-source/"],
    ["API quickstart", "https://doc-kiln.mintlify.site/quickstart"],
    ["OpenAPI specification", "/openapi.json"],
    ["Rendering handbook", "/docs/"],
    ["Workflow guide", "/guides/n8n-order-email"],
  ],
  "Company & support": [
    ["Contact and migration help", "/contact"],
    ["Integration guides", "/integrations"],
    ["PDFShift migration", "https://doc-kiln.mintlify.site/pdfshift-migration"],
  ],
  Legal: [
    ["AGPL-3.0 license", "https://github.com/Ayuse/dockiln/blob/main/LICENSE"],
    ["Data practices", "/legal/data-practices"],
    ["Third-party notices", "/legal/notices"],
  ],
};
function Actions() {
  return (
    <div className="mk-actions">
      <a className="mk-cta" href="/register">
        Get started
      </a>
      <a className="mk-secondary" href="/playground">
        Try the playground
      </a>
    </div>
  );
}
export default function Marketing() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mk-home">
      <a className="mk-skip" href="#main">
        Skip to content
      </a>
      <div className="mk-cover mk-header">
        <header className="mk-nav mk-width">
          <Brand />
          <a className="mk-cta mk-mobile-register" href="/register">
            Register
          </a>
          <button
            className="mk-menu-button"
            type="button"
            aria-expanded={open}
            aria-controls="mk-navigation"
            aria-label={open ? "Close navigation" : "Open navigation"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
          <nav
            id="mk-navigation"
            aria-label="Main navigation"
            data-open={open}
            onClick={(e) => {
              if ((e.target as Element).closest("a")) setOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(false);
                document
                  .querySelector<HTMLButtonElement>(".mk-menu-button")
                  ?.focus();
              }
            }}
          >
            <a href="#features">Features</a>
            <a href="#templates">Templates</a>
            <a href="#developers">Developers</a>
            <a href="#pricing">Pricing</a>
            <a href="#open-source">Open source</a>
            <button
              type="button"
              data-theme-toggle
              aria-label="Toggle color theme"
            >
              <Sun className="mk-sun" size={18} />
              <Moon className="mk-moon" size={18} />
            </button>
            <a href="/login">Log in</a>
            <a className="mk-cta mk-nav-cta" href="/register">
              Get started
            </a>
          </nav>
        </header>
      </div>
      <main id="main">
        <div className="mk-cover">
          <section
            className="mk-hero mk-width"
            aria-label="Document generation"
          >
            <div className="mk-hero-copy">
              <p className="mk-kicker">Open-source document generation</p>
              <h1>
                Beautiful documents.
                <br />
                <span>Without the busywork.</span>
              </h1>
              <p>Give your data a template. Get a document worth sending.</p>
              <Actions />
            </div>
          </section>
        </div>
        <ProductDemo />
        <section className="mk-templates" aria-label="Template starters">
          <div className="mk-width mk-template-row">
            <h2>Starters</h2>
            <div className="mk-template-links">
              {presets.map(({ title }) => {
                const Icon = templateIcons.get(title) ?? FileText;
                return (
                  <a
                    key={title}
                    href={
                      "/templates/" + title.toLowerCase().replaceAll(" ", "-")
                    }
                  >
                    <Icon size={18} />
                    {title}
                  </a>
                );
              })}
            </div>
          </div>
        </section>
        <Gallery />
        <Features />
        <Workflow />
        <HomeExamples />
        <Automation />
        <section id="developers" className="mk-width mk-section">
          <p className="mk-eyebrow">Developer resources</p>
          <h2>Build your first integration.</h2>
          <div className="mk-resources">
            {[
              [
                "API quickstart",
                "Create a key, queue a job and download its output.",
                "https://doc-kiln.mintlify.site/quickstart",
              ],
              [
                "Next.js invoices",
                "Generate the invoice in your server route using the Node example.",
                "/guides/nextjs-invoice",
              ],
              [
                "Batch certificates",
                "Map CSV records into a published certificate template.",
                "/guides/csv-certificates",
              ],
            ].map(([title, copy, href]) => (
              <a key={title} href={href}>
                <BookOpen aria-hidden="true" />
                <h3>{title}</h3>
                <p>{copy}</p>
              </a>
            ))}
          </div>
        </section>
        <OpenSource />
        <Pricing />
        <section className="mk-faq mk-width mk-section">
          <h2>FAQ</h2>
          {faq.map(([q, a]) => (
            <details key={q} open>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="mk-final">
          <div className="mk-width">
            <h2>Generate your first document.</h2>
            <Actions />
          </div>
        </section>
      </main>
      <footer className="mk-footer">
        <div className="mk-width">
          <div>
            <Brand />
            <p>Document generation for your app and your clients.</p>
          </div>
          {Object.entries(footer).map(([name, links]) => (
            <div key={name}>
              <h2>{name}</h2>
              <nav aria-label={name + " footer links"}>
                {links.map(([label, href]) => (
                  <a key={label} href={href}>
                    {label}
                  </a>
                ))}
              </nav>
            </div>
          ))}
        </div>
      </footer>
    </div>
  );
}
