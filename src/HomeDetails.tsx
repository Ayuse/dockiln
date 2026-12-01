import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ArrowUpRight, ChevronDown, Copy, FileCode2, Image as ImageIcon, Layers3, LockKeyhole, Webhook } from "lucide-react";
import Brand from "./Brand";
import { examples } from "./api-examples";

import { login, register } from "./auth-paths";

const languages = Object.keys(examples) as (keyof typeof examples)[];

export function ApiExample() {
  const [language, setLanguage] = useState(languages[0]);
  const [feedback, setFeedback] = useState("");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  function choose(index: number) {
    setLanguage(languages[index]);
    setFeedback("");
  }
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = {
      ArrowRight: (index + 1) % languages.length,
      ArrowLeft: (index + languages.length - 1) % languages.length,
      Home: 0,
      End: languages.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next);
    buttons.current[next]?.focus();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(examples[language]);
      setFeedback("Copied to clipboard");
    } catch {
      const code = document.querySelector("#example-panel code");
      const selection = window.getSelection();
      if (!code || !selection) return setFeedback("Select the example to copy it manually.");
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      if (document.execCommand("copy")) {
        selection.removeAllRanges();
        setFeedback("Copied to clipboard");
      } else {
        setFeedback("Example selected. Use your keyboard to copy it.");
      }
    }
  }
  return (
    <section className="mk-width mk-section mk-api" id="developers" aria-labelledby="api-title">
      <div className="mk-section-copy">
        <p className="mk-kicker">REST API</p>
        <h2 id="api-title">Send one request. Get a job you can track.</h2>
        <p>Create an API key in your workspace and keep it on your server. Submit HTML to receive a <code>202 Accepted</code> response and a job ID. Poll that job, then download the file with the same key.</p>
        <a href="/docs/quickstart/">Read the quickstart <ArrowUpRight size={16} /></a>
      </div>
      <div className="mk-terminal">
        <div className="mk-terminal-bar">
          <div role="tablist" aria-label="API example language">
            {languages.map((name, index) => (
              <button key={name} type="button" role="tab" id={`example-tab-${index}`}
                aria-selected={language === name} aria-controls="example-panel"
                tabIndex={language === name ? 0 : -1}
                ref={(button) => { buttons.current[index] = button; }}
                onClick={() => choose(index)} onKeyDown={(event) => move(event, index)}>
                {name}
              </button>
            ))}
          </div>
          <button type="button" onClick={copy} aria-label="Copy API example"><Copy size={16} /> Copy</button>
        </div>
        <div role="tabpanel" id="example-panel" aria-labelledby={`example-tab-${languages.indexOf(language)}`} tabIndex={0}>
          <pre key={language}><code>{examples[language]}</code></pre>
        </div>
        <p className="mk-copy-status" role="status">{feedback}</p>
      </div>
    </section>
  );
}

const features = [
  [FileCode2, "HTML and URL to PDF", "Send inline HTML and CSS or take a static snapshot of a public page. Use print styles, page breaks and repeating table headings to control longer documents.", "/tools/html", "Try HTML to PDF"],
  [Layers3, "One layout, many documents", "Map JSON fields and rows to a template. Publish a version and reuse it for each invoice, quote, report, receipt, certificate or label.", "/docs/templates/", "Read the template guide"],
  [ImageIcon, "Screenshots and social images", "Render a public page or your own HTML as PNG, JPEG or WebP. Use the 1200 × 630 preset for social cards.", "/docs/generation/", "Explore image generation"],
  [FileCode2, "Control the printed page", "Set page size, orientation, margins and backgrounds. Use page numbers and repeated headers or footers where the document needs them.", "/guides/pagination", "Read the pagination guide"],
  [Webhook, "Deliver from a queue", "Poll for completion, receive a signed webhook, or configure a private customer S3 destination. Use an idempotency key when retrying submissions.", "/docs/delivery/", "Read the delivery guide"],
  [LockKeyhole, "Keep downloads scoped to your workspace", "Use a workspace session or API key to fetch private output. Keep keys server-side and restrict any customer storage credentials to the chosen bucket and prefix.", "/privacy", "Read about data handling"],
] as const;

const questions = [
  ["What can I generate?", "Submit HTML, a public URL or a published template and JSON. PDF works for print-ready documents. For screenshots and social previews, render HTML or public pages as PNG, JPEG or WebP."],
  ["Can I try it without creating an account?", "Yes. The playground accepts sample data and returns a real PDF. Create a workspace when you need saved templates, API keys or job history."],
  ["Will it run JavaScript on the page?", "The hosted service uses static rendering. Supply the HTML and inline CSS for the content you want to capture. Client-side scripts and remote assets are disabled."],
  ["How do I know when a file is ready?", "The API returns a job ID and a status URL. Poll until the job completes, then use its download path. A signed workspace webhook can also notify your server of completion or failure."],
  ["How are generations counted?", "Each accepted job counts once, including a job that later fails. Validation errors, downloads and local previews do not consume generations. The workspace shows its current allowance and usage."],
  ["Can my workflow email a proposal when it is ready?", "Yes. Have your workflow submit the proposal, wait for completion and download the PDF. Then hand the file to your own email or SMTP step. DocKiln generates the file and signals job completion."],
  ["Can I use a layout across client projects?", "Yes. Reuse the workflow pattern and adapt the template and JSON mapping for each project. Use the workspace and API key that belong to that project."],
  ["Can I move from PDFShift?", "Yes. Map your existing HTML or URL input to the DocKiln request body, replace authentication with a workspace key, and update your client to poll for the generated file."],
];

export function HomeDetails() {
  return (
    <>
      <ApiExample />
      <section className="mk-width mk-section" id="product" aria-labelledby="features-heading">
        <div className="mk-section-copy">
          <h2 id="features-heading">From web content to finished files</h2>
          <p>Generate a single document from your app or reuse a layout across recurring workflows.</p>
        </div>
        <div className="mk-feature-grid">
          {features.map(([Icon, title, description, href, label]) => (
            <article className="mk-feature" key={title}>
              <Icon size={25} aria-hidden="true" />
              <h3>{title}</h3><p>{description}</p>
              <a href={href}>{label} <ArrowUpRight size={15} /></a>
            </article>
          ))}
        </div>
      </section>
      <section className="mk-width mk-section mk-pair" aria-label="Integrations and pricing">
        <article className="mk-feature">
          <h2>Use the tools you already have</h2>
          <p>Call the API from any server that can send HTTPS requests. The n8n example turns an order into a PDF and emails it using your SMTP credentials.</p>
          <a href="/integrations">Explore integrations <ArrowUpRight size={15} /></a>
          <a href="/guides/n8n-order-email">Open the n8n guide <ArrowUpRight size={15} /></a>
          <a href="/compare/pdfshift">Read the PDFShift comparison <ArrowUpRight size={15} /></a>
        </article>
        <article className="mk-feature" id="pricing">
          <h2>Start with a free beta workspace</h2>
          <p>Explore templates and the API within your workspace’s monthly generation allowance. Paid billing is in test mode and there are no automatic overage charges.</p>
          <a href="/pricing">See the current allowance and usage rules <ArrowUpRight size={15} /></a>
        </article>
      </section>
      <section className="mk-width mk-section mk-faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">Frequently asked questions</h2>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question} <ChevronDown size={18} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="mk-width mk-section mk-end" aria-labelledby="next-heading">
        <h2 id="next-heading">Generate your first document</h2>
        <p>Start with an invoice in the playground or create a workspace to connect your app or a client workflow.</p>
        <div className="mk-actions">
          <a className="mk-cta" href={register}>Create account</a>
          <a className="mk-download" href="/playground">Try the playground <ArrowUpRight size={16} /></a>
        </div>
      </section>
    </>
  );
}

const footerGroups = [
  ["Product", [["/#product", "Features"], ["/playground", "Playground"], ["/#templates", "Templates"], ["/tools/html", "HTML to PDF"], ["/tools/url", "URL to PDF"], ["/pricing", "Pricing and usage"]]],
  ["Developers", [["/docs/", "API handbook"], ["https://doc-kiln.mintlify.site/", "Developer documentation"], ["/docs/quickstart/", "Quickstart"], ["/integrations", "Integrations"], ["/openapi.json", "OpenAPI schema"]]],
  ["Support", [["/contact", "Contact and migration assistance"], ["/compare/pdfshift", "PDFShift comparison"], [login, "Log in"], [register, "Create account"]]],
  ["Legal", [["/privacy", "Data handling"], ["/notices", "Open-source notices"]]],
] as const;

export function HomeFooter() {
  return (
    <footer className="mk-footer">
      <div className="mk-width mk-footer-grid">
        <div><Brand /><p>Generate PDFs and images from HTML, public pages and reusable templates.</p></div>
        {footerGroups.map(([title, links]) => (
          <section key={title}>
            <h2>{title}</h2>
            <ul>{links.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
          </section>
        ))}
      </div>
      <div className="mk-width mk-footer-base">© {new Date().getFullYear()} DocKiln</div>
    </footer>
  );
}

const useCases = [
  ["Invoice", "INV-1042", "Northline Studio", "Annual plan · $240.00", "A customer completes a purchase", "Create an invoice for their account", "/templates/invoice"],
  ["Quote", "QT-218", "Fieldwork Coffee", "Storefront redesign · $1,850", "A prospect submits a form", "Build a proposal PDF for your email workflow", "/templates/quote"],
  ["Report", "APRIL 2026", "Juniper Analytics", "Active subscriptions · 128", "A scheduled job collects monthly data", "Create a client report for download", "/templates/report"],
  ["Certificate", "COURSE COMPLETED", "Morgan Ellis", "Introduction to data analysis", "A learner finishes a course", "Issue a certificate in the learning portal", "/templates/certificate"],
  ["Receipt", "RCPT-291", "Harbor Supply", "Payment received · $84.50", "A payment is confirmed", "Give the buyer a downloadable receipt", "/templates/receipt"],
  ["Shipping label", "ORDER 3018", "Pine Street Books", "Parcel 1 of 2 · London", "An order is packed", "Add a printable label to fulfillment", "/templates/shipping-label"],
];

export function UseCases() {
  return (
    <>
      <section className="mk-width mk-section mk-pair mk-audiences" aria-label="Who DocKiln is for">
        <article className="mk-feature">
          <p className="mk-kicker">Small SaaS teams</p>
          <h2>Put documents inside your product</h2>
          <p>Give customers an invoice after purchase, an analytics report from their dashboard, or a certificate when they finish a course. Pass app data to a template or HTML, queue a job and make the completed document available to download.</p>
          <a href="/docs/quickstart/">Integrate the API <ArrowUpRight size={16} /></a>
        </article>
        <article className="mk-feature">
          <p className="mk-kicker">Automation agencies</p>
          <h2>Reuse document workflows across projects</h2>
          <p>Turn form entries into branded proposals, CRM orders into invoices, or scheduled data into client reports. Reuse the workflow pattern and customize each layout and data mapping. Your automation handles the email or CRM update afterward.</p>
          <a href="/playground">Start with a template <ArrowUpRight size={16} /></a>
        </article>
      </section>
      <section className="mk-width mk-section" id="templates" aria-labelledby="use-cases-heading">
        <div className="mk-section-copy">
          <h2 id="use-cases-heading">What will you generate?</h2>
          <p>Try a starter with fictional data, then use the same pattern in your own app or workflow.</p>
        </div>
        <div className="mk-feature-grid">
          {useCases.map(([title, reference, customer, item, trigger, result, href]) => (
            <article key={title} className="mk-feature mk-case">
              <div className="mk-case-preview">
                <div><span>{title}</span><small>{reference}</small></div>
                <strong>{customer}</strong>
                <span>{item}</span>
              </div>
              <h3>{title}</h3>
              <p>{trigger}. {result}.</p>
              <a href={href}>Try the {title.toLowerCase()} starter <ArrowUpRight size={15} /></a>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
