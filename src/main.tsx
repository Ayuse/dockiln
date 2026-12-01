import {
  PanelsTopLeft,
  Files,
  WandSparkles,
  FileText,
  Settings,
  Layers,
  Braces,
  Send,
  LayoutTemplate,
} from "lucide-react";
import Showcase from "./Showcase";
import React, { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { presets, typst, definitionValid } from "../templates.mjs";
import type { Definition, Page } from "../templates.mjs";
import "./style.css";
import PdfPage from "./PdfPage";

type Account = { id: string; email: string };
type Template = {
  id: string;
  draft: Definition;
  updated: number;
  published: number | null;
};
type Version = { version: number; definition: Definition; created: number };
type Job = {
  id: string;
  format?: string;
  storage?: string;
  status: string;
  created: number;
  error?: string;
  download?: string;
};
type Key = { id: string; name: string; created: number };
type Usage = { used: number; quota: number; resetsAt: number };
type Integrations = {
  ai: boolean;
  billing: boolean;
  object: boolean;
  webhooks: boolean;
};
type Hook = {
  url: string | null;
  deliveries: { id: string; status: string; attempts: number }[];
};
type Panel = "Overview" | "Templates" | "Generate" | "Documents" | "Settings";
const panels: Panel[] = [
  "Overview",
  "Templates",
  "Generate",
  "Documents",
  "Settings",
];
const symbols = [
  <PanelsTopLeft />,
  <Layers />,
  <WandSparkles />,
  <Files />,
  <Settings />,
];
const defaultPage: Page = {
  format: "A4",
  margin: 16,
  landscape: false,
  header: "",
  footer: "",
};
const sampleHtml =
  "<h1>Order confirmation</h1><style>body { font-family: sans-serif; color: #173b31; }</style><p>Thank you for your order.</p>";
const curl = `curl http://localhost:3000/v1/documents \\
  -H "Authorization: Bearer $DOCKILN_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"html":"<h1>Order confirmed</h1>"}'`;
async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await fetch("/v1" + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(
      problem.error || "Request failed (" + response.status + ").",
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
const formatDate = (date: number) =>
  new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
function objectJson(source: string): Record<string, unknown> {
  const object: unknown = JSON.parse(source);
  if (!object || typeof object !== "object" || Array.isArray(object))
    throw new Error("JSON data must be an object.");
  return object as Record<string, unknown>;
}
function Brand() {
  return (
    <a className="brand" href="/">
      <img src="/favicon.svg" width="32" height="32" alt="" />
      DocKiln
    </a>
  );
}
function Badge({ children }: { children: ReactNode }) {
  return (
    <span className={"badge " + String(children).toLowerCase()}>
      {children}
    </span>
  );
}
function Nav() {
  return (
    <header className="site-nav shell">
      <Brand />
      <nav>
        <button type="button" data-theme-toggle>
          Theme
        </button>
        <a href="/playground">Playground</a>
        <a href="/docs">API docs</a>
        <a className="button small" href="/app">
          Open workspace <span aria-hidden="true">→</span>
        </a>
      </nav>
    </header>
  );
}
function Paper() {
  return (
    <div className="art">
      <div className="art-grid" />
      <div className="paper-back" />
      <a
        href="/sample-invoice.pdf"
        className="sample-sheet"
        aria-label="Open the generated sample invoice PDF"
      >
        <img
          src="/sample-invoice.webp"
          alt="Typeset invoice for Studio North with two line items and a total of $1,050.00"
        />
      </a>
      <a className="art-chip" href="/tools/invoice">
        Edit the sample data →
      </a>
    </div>
  );
}
function Marketing() {
  return (
    <>
      <Nav />
      <main>
        <section className="hero shell">
          <div className="hero-copy">
            <div className="eyebrow">
              <i /> DOCUMENT GENERATION
            </div>
            <h1>
              Your data.
              <br />
              <em>Beautiful documents.</em>
            </h1>
            <p>
              Design reusable templates, map the data you already have, and
              generate polished PDFs from your workspace or API.
            </p>
            <div className="actions">
              <a className="button" href="/app">
                Start building <span aria-hidden="true">→</span>
              </a>
              <a
                className="button secondary"
                href="/sample-invoice.pdf"
                download
              >
                Download sample PDF
              </a>
            </div>
          </div>
          <Paper />
        </section>
        <section id="features" className="feature-band">
          <div className="shell">
            <div className="eyebrow">
              <i /> THE WORKFLOW
            </div>
            <h2>Build once. Generate on demand.</h2>
            <div className="features">
              {[
                [
                  "layout",
                  "Design a template",
                  "Start with an invoice, report or another ready-to-edit layout. Preview changes as you work.",
                ],
                [
                  "code",
                  "Map your data",
                  "Connect JSON fields to text and repeat entire tables from your arrays. Publish a version when it’s ready.",
                ],
                [
                  "send",
                  "Generate and deliver",
                  "Queue PDFs from templates, HTML or public URLs. Download them from your workspace or handle completion with webhooks.",
                ],
              ].map(([icon, title, copy]) => (
                <article className="card" key={title}>
                  <span className="tile-icon">
                    {icon === "layout" ? (
                      <LayoutTemplate />
                    ) : icon === "code" ? (
                      <Braces />
                    ) : (
                      <Send />
                    )}
                  </span>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="shell marketing-library">
          <h2>A head start on your next document.</h2>
          <div className="preset-chips">
            {presets.map((preset) => (
              <a
                href={
                  "/templates/" +
                  preset.title.toLowerCase().replaceAll(" ", "-")
                }
                key={preset.title}
              >
                <i style={{ background: preset.accent }} />
                {preset.title} →
              </a>
            ))}
          </div>
        </section>
      </main>
      <footer className="shell site-footer">
        <Brand />
        <a href="/integrations">Integrations</a>
        <a href="/pricing">Pricing and usage</a>
        <a href="/contact">Migration assistance</a>
        <a href="/docs">API documentation</a>
      </footer>
    </>
  );
}
function Docs() {
  const [copied, copy] = useState(false);
  return (
    <>
      <Nav />
      <main className="shell docs">
        <div className="eyebrow">
          <i /> DEVELOPERS
        </div>
        <h1>DocKiln API</h1>
        <p>
          Use a workspace API key as a Bearer token. Start a job, poll its
          status, then download the PDF. Every job belongs to the authenticated
          workspace.
        </p>
        <a href="/openapi.json" className="button">
          Download OpenAPI
        </a>
        <section className="card">
          <h2>Generate a PDF</h2>
          <pre>{curl}</pre>
          <button
            onClick={() =>
              navigator.clipboard
                .writeText(curl)
                .then(() => copy(true))
                .catch(() => copy(false))
            }
          >
            {copied ? "Copied" : "Copy cURL"}
          </button>
          <p>
            The response includes the job ID and returns HTTP 202. Poll{" "}
            <code>GET /v1/documents/&#123;id&#125;</code> until it reaches{" "}
            <code>completed</code> or <code>failed</code>. Fetch{" "}
            <code>GET /v1/documents/&#123;id&#125;/pdf</code> to download.
          </p>
        </section>
        <section className="card">
          <h2>Templates and webhooks</h2>
          <p>
            Send <code>templateId</code>, optional <code>version</code>, and a{" "}
            <code>data</code> object to use a published template. Configure an
            HTTPS webhook in workspace settings to receive completion events.
            Verify its signature over the timestamp, a period, and the raw body
            using HMAC-SHA256.
          </p>
        </section>
        <section className="card">
          <h2>URL rendering</h2>
          <p>
            DocKiln downloads the public HTML and renders a static snapshot.
            Inline CSS and embedded data images work. Scripts and external
            assets are disabled.
          </p>
        </section>
      </main>
    </>
  );
}
function Access({ onAccount }: { onAccount: (account: Account) => void }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      onAccount(
        await api<Account>(
          register ? "/auth/register" : "/auth/login",
          "POST",
          body,
        ),
      );
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Nav />
      <main className="shell access">
        <div>
          <h1>
            Your documents,
            <br />
            <em>ready to work.</em>
          </h1>
          <p>Sign in to manage templates, generation jobs and your API.</p>
        </div>
        <form className="card auth" onSubmit={submit}>
          <h2>{register ? "Create a workspace" : "Sign in to DocKiln"}</h2>
          <label>
            Email
            <input type="email" name="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              minLength={12}
              autoComplete={register ? "new-password" : "current-password"}
              required
            />
          </label>
          {error && (
            <p role="alert" className="message error">
              {error}
            </p>
          )}
          <button className="button" disabled={busy}>
            {busy ? "Please wait…" : register ? "Create workspace" : "Sign in"}
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setRegister(!register);
              setError("");
            }}
          >
            {register
              ? "Already have a workspace? Sign in"
              : "New to DocKiln? Create a workspace"}
          </button>
        </form>
      </main>
    </>
  );
}
function PageFields({
  page,
  change,
}: {
  page: Page;
  change: (page: Page) => void;
}) {
  return (
    <div className="fields">
      <label>
        Paper
        <select
          value={page.format}
          onChange={(e) =>
            change({ ...page, format: e.target.value as Page["format"] })
          }
        >
          {["A4", "Letter", "Legal", "Label"].map((format) => (
            <option key={format}>{format}</option>
          ))}
        </select>
      </label>
      <label>
        Orientation
        <select
          value={String(page.landscape)}
          onChange={(e) =>
            change({ ...page, landscape: e.target.value === "true" })
          }
        >
          <option value="false">Portrait</option>
          <option value="true">Landscape</option>
        </select>
      </label>
      <label>
        Margin (mm)
        <input
          type="number"
          min={8}
          max={35}
          value={page.margin}
          onChange={(e) => change({ ...page, margin: Number(e.target.value) })}
        />
      </label>
      <label>
        Running header
        <input
          value={page.header}
          onChange={(e) => change({ ...page, header: e.target.value })}
        />
      </label>
      <label>
        Running footer
        <input
          value={page.footer}
          onChange={(e) => change({ ...page, footer: e.target.value })}
        />
      </label>
    </div>
  );
}
function Preview({ draft, sample }: { draft: Definition; sample: string }) {
  const worker = useRef<Worker | null>(null);
  const counter = useRef(0);
  const url = useRef("");
  const [pdf, setPdf] = useState("");
  const [message, setMessage] = useState("Preparing preview…");
  useEffect(() => {
    const preview = new Worker(
      new URL("./preview.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.current = preview;
    preview.onmessage = ({ data }) => {
      if (data.revision !== counter.current) return;
      if (data.error) {
        setMessage(data.error);
        return;
      }
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(
        new Blob([data.pdf], { type: "application/pdf" }),
      );
      setPdf(url.current);
      setMessage("");
    };
    preview.onerror = () =>
      setMessage("The browser could not load the local Typst compiler.");
    return () => {
      preview.terminate();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);
  useEffect(() => {
    const revision = ++counter.current;
    const timer = window.setTimeout(() => {
      try {
        const data = objectJson(sample);
        if (!definitionValid({ ...draft, sample: data }))
          throw new Error("Finish the layout fields to update the preview.");
        worker.current?.postMessage({ revision, source: typst(draft, data) });
      } catch (error) {
        setMessage(errorText(error));
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [draft, sample]);
  return (
    <aside className="preview card">
      <div className="row">
        <h3>Live PDF preview</h3>
        {pdf && (
          <a className="text-button" href={pdf} download="dockiln-preview.pdf">
            Download
          </a>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {pdf && <PdfPage url={pdf} />}
    </aside>
  );
}
function Workspace({
  account,
  logout,
}: {
  account: Account;
  logout: () => void;
}) {
  const [panel, go] = useState<Panel>("Overview");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [usage, setUsage] = useState<Usage>();
  const [query, setQuery] = useState("");
  const [split, setSplit] = useState(48);
  const [imagePreview, setImagePreview] = useState("");
  useEffect(
    () => () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    },
    [imagePreview],
  );
  const [editing, edit] = useState<Template>();
  const [draft, setDraft] = useState<Definition>(presets[0]);
  const [sample, setSample] = useState("{}");
  const [versions, setVersions] = useState<Version[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [keys, setKeys] = useState<Key[]>([]);
  const [hook, setHook] = useState<Hook>();
  const [config, setConfig] = useState<Integrations>();
  const [secret, setSecret] = useState("");
  const [output, setOutput] = useState("pdf");
  const [storage, setStorage] = useState<{
    bucket?: string;
    prefix?: string;
    region?: string;
  }>({});
  const [source, setSource] = useState("Template");
  const [generation, setGeneration] = useState("");
  const [values, setValues] = useState("{}");
  const [page, setPage] = useState<Page>(defaultPage);
  async function refresh() {
    const [a, b, c] = await Promise.all([
      api<Template[]>("/templates"),
      api<Job[]>("/documents"),
      api<Usage>("/usage"),
    ]);
    setTemplates(a);
    setJobs(b);
    setUsage(c);
  }
  async function settings() {
    const [a, b, c] = await Promise.all([
      api<Key[]>("/keys"),
      api<Hook>("/webhook"),
      api<Integrations>("/integrations"),
    ]);
    setKeys(a);
    setHook(b);
    setConfig(c);
    setStorage(await api("/storage"));
  }
  useEffect(() => {
    Promise.all([refresh(), settings()]).catch((e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    if (!jobs.some((j) => j.status === "queued" || j.status === "running"))
      return;
    const timer = setTimeout(
      () =>
        api<Job[]>("/documents")
          .then(setJobs)
          .catch((e) => setError(errorText(e))),
      2200,
    );
    return () => clearTimeout(timer);
  }, [jobs]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function navigate(p: Panel) {
    go(p);
    edit(undefined);
    setError("");
    setNotice("");
    setSecret("");
  }
  async function open(t: Template) {
    setImagePreview("");
    setDraft(t.draft);
    setSample(JSON.stringify(t.draft.sample, null, 2));
    setVersions(await api<Version[]>("/templates/" + t.id + "/versions"));
    edit(t);
  }
  async function save(publish: boolean) {
    if (!editing) return;
    const path = "/templates/" + editing.id;
    const saved = await api<Template>(
      path,
      "PUT",
      { ...draft, sample: objectJson(sample) },
      { "if-unmodified-since-version": String(editing.updated) },
    );
    if (publish)
      Object.assign(
        saved,
        await api(
          path + "/publish",
          "POST",
          {},
          { "if-unmodified-since-version": String(saved.updated) },
        ),
      );
    await open(saved);
    await refresh();
    setNotice(
      publish ? "Published version " + saved.published : "Draft saved.",
    );
  }
  async function pick(id: string) {
    setGeneration(id);
    if (!id) return;
    const versions = await api<Version[]>("/templates/" + id + "/versions");
    const d = versions[0]?.definition;
    if (d) {
      setValues(JSON.stringify(d.sample, null, 2));
      setPage(d.page);
    }
  }
  function form(
    event: FormEvent<HTMLFormElement>,
    action: (data: FormData) => Promise<void>,
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => action(data));
  }
  const history = (
    <section className="card">
      <div className="row">
        <h3>Document history</h3>
        <button onClick={() => run(refresh)}>Refresh</button>
      </div>
      {jobs.length === 0 ? (
        <p>Your generated documents will appear here.</p>
      ) : (
        <div className="table-scroll">
          <table className="jobs-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Format</th>
                <th>Status</th>
                <th>Delivery</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td>
                    <strong>{j.id.slice(0, 8)}</strong>
                    <small>{formatDate(j.created)}</small>
                  </td>
                  <td>{j.format?.toUpperCase()}</td>
                  <td>
                    <Badge>{j.status}</Badge>
                    {j.error && <small>{j.error}</small>}
                  </td>
                  <td>
                    {j.storage === "object"
                      ? "S3"
                      : j.storage === "local" || j.storage === "gcs"
                        ? "Workspace"
                        : "—"}
                  </td>
                  <td>{j.download && <a href={j.download}>Download</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  return (
    <div className="workspace">
      <aside className="sidebar">
        <Brand />
        <nav>
          {panels.map((p, i) => (
            <button
              className={p === panel ? "active" : ""}
              key={p}
              onClick={() => navigate(p)}
            >
              <span>{symbols[i]}</span>
              {p}
            </button>
          ))}
        </nav>
        <a href="/docs">API documentation →</a>
      </aside>
      <main className="desk">
        <div className="row top">
          <span>
            Workspace / {panel} <small> · {account.email}</small>
          </span>
          <button type="button" data-theme-toggle>
            Theme
          </button>
          <button
            onClick={() =>
              run(async () => {
                await api("/auth/logout", "POST");
                logout();
              })
            }
          >
            Sign out
          </button>
        </div>
        <h1>{editing && panel === "Templates" ? "Template editor" : panel}</h1>
        {error && (
          <p className="message error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="message" role="status">
            {notice}
          </p>
        )}
        <fieldset disabled={busy}>
          {panel === "Overview" && (
            <>
              {usage && usage.used / usage.quota >= 0.8 && (
                <p className="message">
                  You have used {usage.used} of {usage.quota} monthly
                  generations. The allowance resets {formatDate(usage.resetsAt)}
                  .
                </p>
              )}
              <div className="actions">
                <button className="button" onClick={() => navigate("Generate")}>
                  Generate a document →
                </button>
                <button onClick={() => navigate("Templates")}>
                  Browse templates
                </button>
              </div>
              <div className="stats">
                {[
                  [
                    "Monthly usage",
                    usage ? usage.used + " / " + usage.quota : "…",
                  ],
                  ["Saved templates", templates.length],
                  [
                    "Published templates",
                    templates.filter((t) => t.published).length,
                  ],
                ].map(([k, v]) => (
                  <div className="card" key={k}>
                    <small>{k}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              {history}
            </>
          )}
          {panel === "Documents" && history}
          {panel === "Templates" && !editing && (
            <>
              <h2>Starter library</h2>
              <label>
                Search templates
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="features">
                {presets
                  .filter((d) =>
                    d.title.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((d) => (
                    <button
                      key={d.title}
                      className="card preset"
                      onClick={() =>
                        run(async () => {
                          await open(
                            await api<Template>("/templates", "POST", d),
                          );
                          await refresh();
                        })
                      }
                    >
                      <span style={{ color: d.accent }}>
                        <FileText />
                      </span>
                      <h3>{d.title}</h3>Use template →
                    </button>
                  ))}
              </div>
              <h2>Workspace templates</h2>
              {templates.length === 0 && (
                <p>Choose a starter to create your first draft.</p>
              )}
              {templates
                .filter((t) =>
                  t.draft.title.toLowerCase().includes(query.toLowerCase()),
                )
                .map((t) => (
                  <button
                    key={t.id}
                    className="list-row"
                    onClick={() => run(() => open(t))}
                  >
                    {t.draft.title}
                    <Badge>{t.published ? "v" + t.published : "Draft"}</Badge>
                  </button>
                ))}
              <details>
                <summary>Create with AI</summary>
                <form
                  onSubmit={(e) =>
                    form(e, async (data) => {
                      const d = await api<Definition>("/ai/template", "POST", {
                        prompt: data.get("prompt"),
                      });
                      await open(await api<Template>("/templates", "POST", d));
                      await refresh();
                    })
                  }
                >
                  <label>
                    Describe the document
                    <textarea name="prompt" required minLength={10} />
                  </label>
                  <button disabled={!config?.ai}>Create draft</button>
                  {!config?.ai && (
                    <small>Requires an OpenAI key and model.</small>
                  )}
                </form>
              </details>
            </>
          )}
          {panel === "Templates" && editing && (
            <>
              <button onClick={() => edit(undefined)}>← Library</button>
              <label className="splitter">
                Editor width
                <input
                  type="range"
                  min="30"
                  max="65"
                  value={split}
                  onChange={(e) => setSplit(Number(e.target.value))}
                />
              </label>
              <small>
                {editing.published
                  ? "Published v" + editing.published
                  : "Unpublished draft"}
              </small>
              <div
                className="editor"
                style={{
                  gridTemplateColumns: split + "fr " + (100 - split) + "fr",
                }}
              >
                <section className="card">
                  <div className="fields">
                    {(
                      [
                        "title",
                        "subtitle",
                        "person",
                        "footer",
                        "accent",
                        "rows",
                      ] as const
                    ).map((key, i) => (
                      <label key={key}>
                        {
                          [
                            "Title",
                            "Recipient heading",
                            "Recipient mapping",
                            "Closing text",
                            "Accent color",
                            "Repeating array path",
                          ][i]
                        }
                        <input
                          type={key === "accent" ? "color" : "text"}
                          value={draft[key]}
                          onChange={(e) =>
                            setDraft({ ...draft, [key]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    Column names (comma separated)
                    <input
                      value={draft.columns.join(",")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          columns: e.target.value.split(","),
                        })
                      }
                    />
                  </label>
                  <label>
                    Row field paths (comma separated)
                    <input
                      value={draft.fields.join(",")}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          fields: e.target.value.split(","),
                        })
                      }
                    />
                  </label>
                  <label>
                    Sample JSON
                    <textarea
                      className="code"
                      value={sample}
                      onChange={(e) => setSample(e.target.value)}
                    />
                  </label>
                  <details>
                    <summary>Page settings</summary>
                    <PageFields
                      page={draft.page}
                      change={(page) => setDraft({ ...draft, page })}
                    />
                  </details>
                  <div className="actions">
                    <button onClick={() => run(() => save(false))}>
                      Save draft
                    </button>
                    <button
                      className="button"
                      onClick={() => run(() => save(true))}
                    >
                      Publish version
                    </button>
                  </div>
                  {versions.length > 0 && (
                    <details>
                      <summary>Version history</summary>
                      {versions.map((v) => (
                        <button
                          key={v.version}
                          onClick={() => {
                            setDraft(v.definition);
                            setSample(
                              JSON.stringify(v.definition.sample, null, 2),
                            );
                            setNotice(
                              "Loaded version " +
                                v.version +
                                " into the editor.",
                            );
                          }}
                        >
                          Load v{v.version} · {formatDate(v.created)}
                        </button>
                      ))}
                    </details>
                  )}
                </section>
                <div>
                  <Preview draft={draft} sample={sample} />
                  <section className="card">
                    <button
                      onClick={() =>
                        run(async () => {
                          const response = await fetch("/v1/preview-image", {
                            method: "POST",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({
                              definition: draft,
                              data: objectJson(sample),
                            }),
                          });
                          if (!response.ok)
                            throw Error((await response.json()).error);
                          setImagePreview(
                            URL.createObjectURL(await response.blob()),
                          );
                        })
                      }
                    >
                      Preview Open Graph image
                    </button>
                    {imagePreview && (
                      <img
                        width="100%"
                        alt="Rendered Open Graph preview"
                        src={imagePreview}
                      />
                    )}
                  </section>
                </div>
              </div>
            </>
          )}
          {panel === "Generate" && (
            <form
              className="card generate"
              onSubmit={(e) =>
                form(e, async (data) => {
                  const input =
                    source === "Template"
                      ? { templateId: generation, data: objectJson(values) }
                      : source === "HTML"
                        ? { html: data.get("html") }
                        : { url: data.get("url") };
                  const preset = data.get("preset");
                  const controls = {
                    media: data.get("media"),
                    fullPage: data.has("fullPage"),
                    selector: data.get("selector"),
                    timeoutMs: Number(data.get("timeoutMs")),
                    waitFonts: data.has("waitFonts"),
                    waitImages: data.has("waitImages"),
                    ...(preset
                      ? { preset }
                      : {
                          width: Number(data.get("width")),
                          height: Number(data.get("height")),
                        }),
                  };
                  await api(
                    "/documents",
                    "POST",
                    {
                      ...input,
                      page,
                      format: output,
                      controls,
                      compress: output === "pdf" && data.has("compress"),
                      delivery: data.get("delivery"),
                    },
                    { "Idempotency-Key": crypto.randomUUID() },
                  );
                  await refresh();
                  navigate("Documents");
                  setNotice("Document queued.");
                })
              }
            >
              <label>
                Document source
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                >
                  {["Template", "HTML", "URL"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {source === "Template" ? (
                <>
                  <label>
                    Published template
                    <select
                      required
                      value={generation}
                      onChange={(e) => {
                        const value = e.target.value;
                        void run(() => pick(value));
                      }}
                    >
                      <option value="">Select a template</option>
                      {templates
                        .filter((t) => t.published)
                        .map((t) => (
                          <option value={t.id} key={t.id}>
                            {t.draft.title} · v{t.published}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Document data
                    <textarea
                      className="code"
                      value={values}
                      onChange={(e) => setValues(e.target.value)}
                    />
                  </label>
                </>
              ) : source === "HTML" ? (
                <label>
                  HTML source
                  <textarea
                    name="html"
                    className="code"
                    required
                    defaultValue={sampleHtml}
                  />
                </label>
              ) : (
                <label>
                  Public page URL
                  <input type="url" name="url" required />
                </label>
              )}
              <label>
                Output format
                <select
                  value={output}
                  onChange={(e) => setOutput(e.target.value)}
                >
                  {["pdf", "png", "jpeg", "webp"].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <details>
                <summary>Chromium rendering controls</summary>
                <div className="fields">
                  <label>
                    Viewport preset
                    <select name="preset">
                      <option value="">Custom</option>
                      <option value="og">Open Graph · 1200 × 630</option>
                      <option value="square">Square · 1080 × 1080</option>
                      <option value="story">Story · 1080 × 1920</option>
                    </select>
                  </label>
                  <label>
                    Media
                    <select name="media">
                      <option>print</option>
                      <option>screen</option>
                    </select>
                  </label>
                  <label>
                    Width
                    <input
                      type="number"
                      name="width"
                      defaultValue={1280}
                      min={160}
                      max={2400}
                    />
                  </label>
                  <label>
                    Height
                    <input
                      type="number"
                      name="height"
                      defaultValue={800}
                      min={100}
                      max={2400}
                    />
                  </label>
                  <label>
                    Wait for selector
                    <input name="selector" maxLength={160} />
                  </label>
                  <label>
                    Wait limit (ms)
                    <input
                      type="number"
                      name="timeoutMs"
                      defaultValue={3500}
                      min={100}
                      max={5000}
                    />
                  </label>
                </div>
                {["fullPage", "waitImages", "waitFonts"].map((k, i) => (
                  <label key={k}>
                    <input type="checkbox" name={k} defaultChecked={i > 0} />{" "}
                    {
                      [
                        "Capture full page",
                        "Wait for images",
                        "Wait for fonts",
                      ][i]
                    }
                  </label>
                ))}
              </details>
              <details>
                <summary>Page settings and delivery</summary>
                <PageFields page={page} change={setPage} />
                <label>
                  Storage
                  <select name="delivery">
                    <option value="local">Workspace volume</option>
                    <option value="object" disabled={!config?.object}>
                      Object storage
                    </option>
                  </select>
                </label>
                <label>
                  <input type="checkbox" name="compress" /> Compress PDF
                </label>
              </details>
              <button className="button">
                Generate {output.toUpperCase()}
              </button>
            </form>
          )}
          {panel === "Settings" && (
            <div className="settings">
              {secret && (
                <div className="message">
                  <strong>Copy this secret now</strong>
                  <pre>{secret}</pre>
                  <button onClick={() => setSecret("")}>Dismiss</button>
                </div>
              )}
              <section className="card">
                <h2>API keys</h2>
                <form
                  onSubmit={(e) =>
                    form(e, async (data) => {
                      const key = await api<{ secret: string }>(
                        "/keys",
                        "POST",
                        { name: data.get("name") },
                      );
                      setSecret(key.secret);
                      await settings();
                    })
                  }
                >
                  <label>
                    Key name
                    <input name="name" required maxLength={80} />
                  </label>
                  <button>Create key</button>
                </form>
                {keys.map((k) => (
                  <div className="list-row" key={k.id}>
                    {k.name}
                    <button
                      onClick={() =>
                        run(async () => {
                          await api("/keys/" + k.id, "DELETE");
                          setSecret("");
                          await settings();
                        })
                      }
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </section>
              <section className="card">
                <h2>Signed webhooks</h2>
                <form
                  onSubmit={(e) =>
                    form(e, async (data) => {
                      const h = await api<{ secret: string }>(
                        "/webhook",
                        "PUT",
                        { url: data.get("url") },
                      );
                      setSecret(h.secret);
                      await settings();
                    })
                  }
                >
                  <label>
                    Public HTTPS endpoint
                    <input
                      key={hook?.url}
                      name="url"
                      type="url"
                      required
                      defaultValue={hook?.url || ""}
                    />
                  </label>
                  <button disabled={!config?.webhooks}>
                    {hook?.url ? "Update and rotate secret" : "Enable webhook"}
                  </button>
                </form>
                {!config?.webhooks && (
                  <small>
                    Configure the webhook encryption key to enable delivery.
                  </small>
                )}
                {hook?.url && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await api("/webhook", "DELETE");
                        setSecret("");
                        await settings();
                      })
                    }
                  >
                    Disable webhook
                  </button>
                )}
                {hook?.deliveries.map((d) => (
                  <small key={d.id}>
                    {d.id.slice(0, 8)} · {d.status} · attempts {d.attempts}
                  </small>
                ))}
              </section>
              <section className="card">
                <h2>Amazon S3 delivery</h2>
                <p>
                  {storage.bucket
                    ? "Current bucket: " + storage.bucket
                    : "Connect a private bucket to deliver generated files."}
                </p>
                <form
                  onSubmit={(e) =>
                    form(e, async (data) => {
                      await api("/storage", "PUT", Object.fromEntries(data));
                      await settings();
                      setNotice("S3 configuration saved.");
                    })
                  }
                >
                  {[
                    "bucket",
                    "region",
                    "prefix",
                    "accessKeyId",
                    "secretAccessKey",
                  ].map((k, i) => (
                    <label key={k}>
                      {
                        [
                          "Bucket",
                          "Region",
                          "Key prefix (optional, end with /)",
                          "Access key ID",
                          "Secret access key",
                        ][i]
                      }
                      <input
                        name={k}
                        type={i > 2 ? "password" : "text"}
                        required={i !== 2}
                        autoComplete="off"
                      />
                    </label>
                  ))}
                  <button>Save destination</button>
                </form>
                {storage.bucket && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await api("/storage", "DELETE");
                        await settings();
                      })
                    }
                  >
                    Disconnect for new jobs
                  </button>
                )}
              </section>
              <section className="card">
                <h2>Billing sandbox</h2>
                <p>
                  {config?.billing
                    ? "Open a test checkout session."
                    : "Configure a Stripe test key, test price and app origin to enable checkout."}
                </p>
                <button
                  disabled={!config?.billing}
                  onClick={() =>
                    run(async () => {
                      location.assign(
                        (
                          await api<{ url: string }>(
                            "/billing/test-checkout",
                            "POST",
                            {},
                          )
                        ).url,
                      );
                    })
                  }
                >
                  Open test checkout
                </button>
              </section>
            </div>
          )}
        </fieldset>
      </main>
    </div>
  );
}
function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  useEffect(() => {
    if (location.pathname === "/app")
      api<Account>("/account")
        .then(setAccount)
        .catch(() => setAccount(null));
  }, []);
  if (location.pathname === "/design-system") return <Showcase />;
  if (location.pathname === "/docs") return <Docs />;
  if (location.pathname !== "/app") return <Marketing />;
  if (account === undefined)
    return (
      <main className="shell">
        <p>Loading workspace…</p>
      </main>
    );
  return account ? (
    <Workspace account={account} logout={() => setAccount(null)} />
  ) : (
    <Access onAccount={setAccount} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
