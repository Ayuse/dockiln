import { useState } from "react";
import {
  FileText,
  Receipt,
  Award,
  FileChartColumn,
  Braces,
  Check,
  Layers,
  SlidersHorizontal,
  Search,
  Plus,
  CodeXml,
} from "lucide-react";
import DocumentSample, { type SampleKind } from "./DocumentSample";

const documents = [
  {
    kind: "invoice",
    name: "Order invoice",
    detail: "Fieldstone Supply",
    icon: FileText,
    color: "#6885ff",
  },
  {
    kind: "receipt",
    name: "Purchase receipt",
    detail: "Fern Paper Co.",
    icon: Receipt,
    color: "#35c4a1",
  },
  {
    kind: "report",
    name: "Customer report",
    detail: "Folio Desk",
    icon: FileChartColumn,
    color: "#fbad54",
  },
  {
    kind: "certificate",
    name: "Course certificate",
    detail: "Aster Workshop",
    icon: Award,
    color: "#b58bff",
  },
  {
    kind: "quote",
    name: "Client proposal",
    detail: "Elm Type Studio",
    icon: Layers,
    color: "#f17baa",
  },
] as const;

export default function ProductDemo() {
  const [selected, setSelected] = useState<SampleKind>("invoice");
  const [query, setQuery] = useState("");
  const [showData, setShowData] = useState(false);
  const current = documents.find((d) => d.kind === selected)!;
  return (
    <section
      className="mk-demo-wrap mk-width"
      aria-label="Interactive sample workspace"
    >
      <div className="mk-demo">
        <aside className="mk-demo-sidebar">
          <div className="mk-demo-chrome">
            <span className="mk-traffic">
              <i />
              <i />
              <i />
            </span>
            <a href="/app" aria-label="Open your workspace">
              <Plus size={17} />
            </a>
          </div>
          <label className="mk-demo-search">
            <Search size={15} />
            <input
              aria-label="Search sample templates"
              placeholder="Search templates"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="mk-demo-label">YOUR TEMPLATES</div>
          <div className="mk-demo-list">
            {documents
              .filter((d) => d.name.toLowerCase().includes(query.toLowerCase()))
              .map(({ kind, name, detail, icon: Icon, color }) => (
                <button
                  key={kind}
                  aria-pressed={selected === kind}
                  onClick={() => setSelected(kind)}
                >
                  <span style={{ color, background: color + "20" }}>
                    <Icon size={21} />
                  </span>
                  <span>
                    <b>{name}</b>
                    <small>{detail}</small>
                  </span>
                </button>
              ))}
            {!documents.some((d) =>
              d.name.toLowerCase().includes(query.toLowerCase()),
            ) && <p className="mk-demo-empty">No matching templates.</p>}
          </div>
          <div className="mk-demo-account">
            <span>DK</span>
            <div>
              Demo workspace<small>Explore with sample data</small>
            </div>
          </div>
        </aside>
        <div className="mk-demo-main">
          <div className="mk-demo-bar">
            <span>
              <current.icon size={18} />
              {current.name}
            </span>
            <span className="mk-demo-badge">Sample preview</span>
          </div>
          <div className="mk-demo-tabs">
            <button aria-pressed={!showData} onClick={() => setShowData(false)}>
              <FileText size={15} />
              Document
            </button>
            <button aria-pressed={showData} onClick={() => setShowData(true)}>
              <Braces size={15} />
              Sample data
            </button>
            <span>Sample workspace</span>
          </div>
          <div className="mk-demo-canvas" aria-live="polite">
            {showData ? (
              <pre className="mk-demo-json">
                {JSON.stringify(
                  {
                    template: current.kind,
                    customer: current.detail,
                    format: "pdf",
                    preview: true,
                  },
                  null,
                  2,
                )}
              </pre>
            ) : (
              <DocumentSample kind={selected} />
            )}
          </div>
          <div className="mk-demo-status">
            <span>
              <Check size={14} /> Ready to make it yours
            </span>
            <a
              href={
                "/templates/" + (selected === "monthly" ? "report" : selected)
              }
            >
              Open starter
            </a>
          </div>
        </div>
        <aside className="mk-demo-properties">
          <div className="mk-demo-bar">
            <span>Document settings</span>
            <SlidersHorizontal size={16} />
          </div>
          <div className="mk-demo-property-body">
            <div className="mk-demo-property-icon">
              <FileText size={28} />
            </div>
            <h3>{current.name}</h3>
            <p>One layout. Every customer.</p>
            <dl>
              <div>
                <dt>Format</dt>
                <dd>PDF</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>JSON template</dd>
              </div>
              <div>
                <dt>Data</dt>
                <dd>Sample</dd>
              </div>
            </dl>
            <div className="mk-demo-hook">
              <CodeXml size={18} />
              <b>Made for your workflow</b>
              <p>Use a published template from your app or API.</p>
              <a href="https://doc-kiln.mintlify.site/quickstart">
                Read the quickstart
              </a>
            </div>
          </div>
        </aside>
      </div>
      <p className="mk-demo-caption">
        A little data. A reusable template. A beautiful result.{" "}
        <span>Interactive sample workspace</span>
      </p>
    </section>
  );
}
