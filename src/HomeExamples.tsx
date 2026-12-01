import { useRef, useState, type KeyboardEvent } from "react";
import { Check, Copy, FileText } from "lucide-react";
import "./home-examples.css";

const html = `<style>
body { font: 16px/1.5 sans-serif; color: #203c34; }
header { border-top: 5px solid #326951; padding-top: 12px; }
h1 { font: bold 30px/1.1 Georgia, serif; }
hr { border: 0; border-top: 1px dashed #738c7d; }
</style>
<header>FIELDNOTES STUDIO</header>
<h1>Payment receipt</h1>
<p>Order 1042<br>1 December 2026</p>
<hr>
<p>Workshop handbook × 2<br>USD 24.00 each</p>
<hr>
<strong>USD 48.00 paid</strong>`;
const key = "receipt-order-1042-v2";

const examples = [
  {
    language: "curl",
    file: "receipt.sh",
    run: "Run with Bash, curl and jq.",
    code: `#!/usr/bin/env bash
set -euo pipefail
origin="\${DOCKILN_URL:-https://dockiln.vercel.app}"
auth="Authorization: Bearer \${DOCKILN_API_KEY:?Set your workspace API key}"
body=$(jq -Rs '{html: rtrimstr("\\n"), page: {format: "Label", margin: 10}}' <<'HTML'
${html}
HTML
)

# Submit once per purchase. A retry uses the same event key.
reply=$(mktemp)
trap 'rm -f "$reply"' EXIT
status=$(curl -fsS -o "$reply" -w '%{http_code}' --max-time 30 "$origin/v1/documents" \\
  -H "$auth" -H 'Content-Type: application/json' \\
  -H 'Idempotency-Key: ${key}' -d "$body")
[[ "$status" == 202 ]] || { echo "Expected HTTP 202, got $status" >&2; exit 1; }
id=$(jq -er '.id' "$reply")

# HTTP 202 gives you a job ID. Poll for its download path.
for attempt in {1..30}; do
  job=$(curl -fsS --max-time 30 -H "$auth" "$origin/v1/documents/$id")
  case "$(jq -er '.status' <<< "$job")" in
    completed)
      path=$(jq -er '.download' <<< "$job")
      curl -fsS --max-time 30 -H "$auth" "$origin$path" -o receipt.pdf
      exit 0 ;;
    failed) jq -r '.error' <<< "$job" >&2; exit 1 ;;
  esac
  sleep 2
done
echo "Still processing. Resume polling job $id." >&2
exit 1`,
  },
  {
    language: "Node",
    file: "receipt.mjs",
    run: "Run with Node.js 24 or later.",
    code: `import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const origin = process.env.DOCKILN_URL || "https://dockiln.vercel.app";
const key = process.env.DOCKILN_API_KEY;
if (!key) throw Error("Set DOCKILN_API_KEY");

async function request(path, options = {}) {
  const response = await fetch(origin + path, {
    ...options,
    headers: { Authorization: "Bearer " + key, ...options.headers },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error("DocKiln HTTP " + response.status);
  return response;
}

const receipt = await request("/v1/documents", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Idempotency-Key": "${key}",
  },
  body: JSON.stringify({
    html: \`${html}\`,
    page: { format: "Label", margin: 10 },
  }),
});
if (receipt.status !== 202) throw Error("Expected a queued job");
const { id } = await receipt.json();

for (let attempt = 0; attempt < 30; attempt++) {
  const job = await (await request("/v1/documents/" + id)).json();
  if (job.status === "failed") throw Error(job.error);
  if (job.status === "completed") {
    const file = await request(job.download);
    await writeFile("receipt.pdf", new Uint8Array(await file.arrayBuffer()));
    break;
  }
  if (attempt === 29) throw Error("Resume polling job " + id);
  await wait(2000);
}`,
  },
  {
    language: "Python",
    file: "receipt.py",
    run: "Run with Python 3. Uses the standard library.",
    code: `import json
import os
import time
from pathlib import Path
from urllib.request import Request, urlopen

origin = os.getenv("DOCKILN_URL", "https://dockiln.vercel.app")
auth = {"Authorization": "Bearer " + os.environ["DOCKILN_API_KEY"]}
body = json.dumps({
    "html": """${html}""",
    "page": {"format": "Label", "margin": 10},
}).encode()

submit = Request(origin + "/v1/documents", data=body, headers={
    **auth, "Content-Type": "application/json",
    "Idempotency-Key": "${key}",
})
with urlopen(submit, timeout=30) as response:
    if response.status != 202:
        raise RuntimeError("Expected a queued job")
    job_id = json.load(response)["id"]

for attempt in range(30):
    poll = Request(origin + "/v1/documents/" + job_id, headers=auth)
    with urlopen(poll, timeout=30) as response:
        job = json.load(response)
    if job["status"] == "failed":
        raise RuntimeError(job["error"])
    if job["status"] == "completed":
        download = Request(origin + job["download"], headers=auth)
        with urlopen(download, timeout=30) as response:
            Path("receipt.pdf").write_bytes(response.read())
        break
    time.sleep(2)
else:
    raise TimeoutError("Resume polling job " + job_id)`,
  },
];

export default function HomeExamples() {
  const [active, setActive] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const copyAttempt = useRef(0);
  const example = examples[active];

  function select(index: number) {
    copyAttempt.current++;
    setCopyStatus("");
    setActive(index);
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next;
    switch (event.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = examples.length - 1;
        break;
      case "ArrowLeft":
        next = (index + examples.length - 1) % examples.length;
        break;
      case "ArrowRight":
        next = (index + 1) % examples.length;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(next);
    tabs.current[next]?.focus();
  }
  async function copy() {
    const attempt = ++copyAttempt.current;
    try {
      await navigator.clipboard.writeText(example.code);
      if (attempt === copyAttempt.current) setCopyStatus("Copied");
    } catch {
      if (attempt === copyAttempt.current)
        setCopyStatus("Select the code below to copy it manually.");
    }
  }

  return (
    <section
      id="api-example"
      className="mk-api-section"
      aria-labelledby="api-example-title"
    >
      <div className="mk-width mk-api-layout">
        <div className="mk-api-intro">
          <h2 id="api-example-title">Make a receipt from a purchase.</h2>
          <div>
            <p>
              Send an order from your backend. DocKiln responds with HTTP 202
              and a job ID. Poll that job, download the PDF and attach it to
              your own confirmation email.
            </p>
            <p>
              Export a key from <a href="/app">workspace settings</a> as{" "}
              <code>DOCKILN_API_KEY</code> on your server. Reuse the same
              idempotency key for retries of the same purchase.
            </p>
            <a
              className="mk-api-guide"
              href="https://doc-kiln.mintlify.site/quickstart"
            >
              Read the API quickstart
            </a>
          </div>
        </div>
        <div className="mk-api-console">
          <div className="mk-api-toolbar">
            <div role="tablist" aria-label="Example language">
              {examples.map(({ language }, index) => (
                <button
                  type="button"
                  role="tab"
                  id={"example-tab-" + index}
                  key={language}
                  aria-controls={"example-code-" + index}
                  aria-selected={active === index}
                  tabIndex={active === index ? 0 : -1}
                  ref={(button) => {
                    tabs.current[index] = button;
                  }}
                  onKeyDown={(event) => keyboard(event, index)}
                  onClick={() => select(index)}
                >
                  {language}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mk-api-copy"
              onClick={copy}
              aria-label={"Copy " + example.language + " example"}
            >
              {copyStatus === "Copied" ? (
                <Check size={16} />
              ) : (
                <Copy size={16} />
              )}
              {copyStatus === "Copied" ? "Copied" : "Copy"}
            </button>
          </div>
          {examples.map((item, index) => (
            <div
              key={item.file}
              role="tabpanel"
              id={"example-code-" + index}
              aria-labelledby={"example-tab-" + index}
              hidden={index !== active}
            >
              <div className="mk-api-filename">
                <FileText size={15} />
                {item.file}
              </div>
              <pre tabIndex={0} aria-label={item.language + " source code"}>
                <code>{item.code}</code>
              </pre>
              <p className="mk-api-run">{item.run}</p>
            </div>
          ))}
          <span
            role="status"
            className={
              copyStatus && copyStatus !== "Copied"
                ? "mk-api-copy-error"
                : "mk-api-sr"
            }
          >
            {copyStatus}
          </span>
        </div>
        <figure className="mk-api-result">
          <img
            src="/samples/receipt.webp"
            width="800"
            height="762"
            loading="lazy"
            alt="Generated payment receipt for order 1042, two workshop handbooks at USD 24.00 each, total paid USD 48.00."
          />
          <figcaption>
            <FileText size={17} />
            <a href="/samples/receipt.pdf">Open the generated receipt PDF</a>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
