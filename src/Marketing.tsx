import {
  Braces,
  Check,
  CodeXml,
  FileText,
  LayoutTemplate,
  Menu,
  Moon,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import Brand from "./Brand";
import { HomeDetails, HomeFooter, UseCases } from "./HomeDetails";
import { login, register } from "./auth-paths";
import "./marketing.css";

function HomeHeader() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    menu.current?.focus();
  }
  return (
    <header className="mk-nav mk-width" onKeyDown={(event) => {
      if (event.key === "Escape" && open) close();
    }}>
      <Brand />
      <button ref={menu} className="mk-menu" type="button" aria-expanded={open}
        aria-controls="mk-nav-links" aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen(!open)}>
        {open ? <X size={22} /> : <Menu size={22} />}
      </button>
      <nav id="mk-nav-links" aria-label="Main navigation" data-open={open}>
        <a href="/#product" onClick={() => { if (open) close(); }}>Features</a>
        <a href="/#templates" onClick={() => { if (open) close(); }}>Templates</a>
        <a href="/docs/">Docs</a>
        <a href="/pricing">Pricing</a>
        <button type="button" data-theme-toggle aria-label="Toggle color theme">
          <Sun className="mk-sun" size={18} />
          <Moon className="mk-moon" size={18} />
        </button>
        <a href={login}>Log in</a>
        <a className="mk-cta mk-nav-cta" href={register}>Create account</a>
      </nav>
    </header>
  );
}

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
            Start with an invoice, report or proposal layout, or supply your own HTML. Preview it and publish a reusable template.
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
            Map the customer, order or report fields your app already has to JSON. Turn arrays of line items into table rows.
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
            Submit a job and poll or receive a webhook. Download the file for your app or pass it to the next step of your workflow.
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
        <HomeHeader />
      </div>
      <main>
        <div className="mk-cover">
          <section
            className="mk-hero mk-width"
            aria-label="Document generation"
          >
            <div className="mk-hero-copy">
              <div className="mk-kicker">
                <CodeXml size={18} /> For small SaaS teams and automation agencies
              </div>
              <h1>
                Your data.
                <br />
                <span>Beautiful documents.</span>
              </h1>
              <p>
                Generate invoices, reports and certificates from your app or workflow
                without maintaining PDF infrastructure.
              </p>
              <div className="mk-actions">
                <a className="mk-cta" href={register}>
                  Create account
                </a>
                <a className="mk-download" href="/playground">
                  Try the playground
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
        <UseCases />
        <Workflow />
        <HomeDetails />
      </main>
      <HomeFooter />
    </div>
  );
}
