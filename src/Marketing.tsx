import {
  Award,
  Braces,
  Check,
  ClipboardList,
  CodeXml,
  Download,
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
      id="features"
      className="mk-workflow mk-width"
      aria-labelledby="workflow-title"
    >
      <h2 id="workflow-title">
        Build once.
        <br />
        <span>Generate on demand.</span>
      </h2>
      <div className="mk-cards">
        <article className="mk-card">
          <div className="mk-art mk-layout-art" aria-hidden="true">
            <div className="mk-layout-sheet">
              <LayoutTemplate size={22} />
              <strong>Invoice</strong>
              <i />
              <i />
              <i />
            </div>
            <span className="mk-art-tag">
              <SlidersHorizontal size={16} /> Template editor
            </span>
          </div>
          <h3>Design a template</h3>
          <p>
            Start with a ready-to-edit layout and preview your document as you
            work.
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
            Connect JSON fields to your template and turn arrays into rows in a
            table.
          </p>
          <a href="/tools/invoice">Edit the sample data</a>
        </article>
        <article className="mk-card">
          <div className="mk-art mk-delivery-art" aria-hidden="true">
            <div className="mk-file">
              <FileText size={32} />
              <b>PDF</b>
            </div>
            <div className="mk-sent">
              <Check size={16} /> Generated
            </div>
          </div>
          <h3>Generate and deliver</h3>
          <p>
            Queue PDFs from your workspace or API and use webhooks to track
            completion.
          </p>
          <a href="/docs">Read the API docs</a>
        </article>
      </div>
    </section>
  );
}

export default function Marketing() {
  return (
    <div className="mk-home">
      <div className="mk-cover">
        <header className="mk-nav mk-width">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="/playground">Playground</a>
            <a href="/docs">API docs</a>
            <button
              type="button"
              data-theme-toggle
              aria-label="Toggle color theme"
              title="Toggle color theme"
            >
              <Sun className="mk-sun" size={18} />
              <Moon className="mk-moon" size={18} />
            </button>
            <a className="mk-cta mk-nav-cta" href="/app">
              Open workspace
            </a>
          </nav>
        </header>
      </div>
      <main>
        <div className="mk-cover">
          <section
            className="mk-hero mk-width"
            aria-label="Document generation"
          >
            <div className="mk-hero-copy">
              <div className="mk-kicker">
                <CodeXml size={18} /> Document generation
              </div>
              <h1>
                Your data.
                <br />
                <span>Beautiful documents.</span>
              </h1>
              <p>
                Turn the data you already have into polished PDFs with reusable
                templates and one API.
              </p>
              <div className="mk-actions">
                <a className="mk-cta" href="/app">
                  Start building
                </a>
                <a className="mk-download" href="/sample-invoice.pdf" download>
                  <Download size={17} /> Download sample PDF
                </a>
              </div>
            </div>
            <a
              className="mk-printer"
              href="/sample-invoice.pdf"
              aria-label="Open the generated sample invoice PDF"
            >
              <img
                src="/home-printer.webp"
                width="1152"
                height="864"
                fetchPriority="high"
                alt="Mint-green desktop printer feeding a printed invoice"
              />
              <span>
                <FileText size={16} /> View sample invoice
              </span>
            </a>
          </section>
        </div>
        <section className="mk-templates" aria-labelledby="templates-title">
          <div className="mk-width mk-template-row">
            <h2 id="templates-title">Templates</h2>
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
                    <Icon size={19} />
                    {title}
                  </a>
                );
              })}
            </div>
          </div>
        </section>
        <Workflow />
      </main>
      <footer className="mk-footer">
        <div className="mk-width">
          <Brand />
          <nav aria-label="Footer navigation">
            <a href="/integrations">Integrations</a>
            <a href="/pricing">Pricing and usage</a>
            <a href="/contact">Migration assistance</a>
            <a href="/docs">API documentation</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
