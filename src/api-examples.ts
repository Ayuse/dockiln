export const examples = {
  cURL: [
    '# Requires curl and jq. Set DOCKILN_API_KEY first.',
    'set -eu',
    'origin="${DOCKILN_URL:-https://dockiln.vercel.app}"',
    'request() {',
    '  curl --fail-with-body --silent --show-error --max-time 20 \\',
    '    -H "Authorization: Bearer $DOCKILN_API_KEY" "$@"',
    '}',
    'job=$(request "$origin/v1/documents" \\',
    "  -H 'Content-Type: application/json' \\",
    "  -d '{\"html\":\"<h1>Order confirmed</h1>\",\"format\":\"pdf\"}')",
    'id=$(printf "%s" "$job" | jq -er .id)',
    'for attempt in $(seq 1 30); do',
    '  job=$(request "$origin/v1/documents/$id")',
    '  case $(printf "%s" "$job" | jq -er .status) in',
    '    completed)',
    '      path=$(printf "%s" "$job" | jq -er .download)',
    '      request "$origin$path" -o order.pdf',
    '      exit 0 ;;',
    '    failed) printf "%s\\n" "$job" >&2; exit 1 ;;',
    '  esac',
    '  sleep 2',
    'done',
    'echo "Still processing: $id" >&2; exit 1',
  ].join('\n'),
  'Node.js': `// Save as generate.mjs and run with Node.js 24.
import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const origin = process.env.DOCKILN_URL || "https://dockiln.vercel.app";
const key = process.env.DOCKILN_API_KEY;
if (!key) throw Error("Set DOCKILN_API_KEY");

async function request(path, body) {
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error(await response.text());
  return response;
}

const { id } = await (await request("/v1/documents", {
  html: "<h1>Order confirmed</h1>",
  format: "pdf",
})).json();

async function download() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const job = await (await request("/v1/documents/" + id)).json();
    if (job.status === "failed") throw Error(job.error);
    if (job.status === "completed") {
      const pdf = await request(job.download);
      await writeFile("order.pdf", Buffer.from(await pdf.arrayBuffer()));
      return;
    }
    await wait(2000);
  }
  throw Error("Still processing: " + id);
}
await download();`,
  Python: `# Run with Python 3.
import json
import os
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

origin = os.getenv("DOCKILN_URL", "https://dockiln.vercel.app")
key = os.environ["DOCKILN_API_KEY"]

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def request(method, path, body=None):
    data = json.dumps(body).encode() if body else None
    headers = {"Authorization": "Bearer " + key}
    if data:
        headers["Content-Type"] = "application/json"
    try:
        with build_opener(NoRedirect).open(
            Request(origin + path, data, headers, method=method), timeout=20
        ) as response:
            return response.read()
    except HTTPError as error:
        raise RuntimeError(error.read().decode(errors="replace")) from error

job = json.loads(request("POST", "/v1/documents", {
    "html": "<h1>Order confirmed</h1>",
    "format": "pdf",
}))

job_id = job["id"]
for _ in range(30):
    job = json.loads(request("GET", "/v1/documents/" + job_id))
    if job["status"] == "failed":
        raise RuntimeError(job["error"])
    if job["status"] == "completed":
        pdf = request("GET", job["download"])
        Path("order.pdf").write_bytes(pdf)
        break
    time.sleep(2)
else:
    raise TimeoutError("Still processing: " + job_id)`,
};
