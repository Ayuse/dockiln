// Run against a disposable, local Compose instance. Prints only test results.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile, rm, mkdtemp } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { setTimeout as pause } from "node:timers/promises";
const exec = promisify(execFile);
const origin = process.env.SMOKE_ORIGIN || "http://localhost:3100";
const directory = await mkdtemp(tmpdir() + "/dockiln-stack-");
const post = (path, body, cookie = "") =>
  fetch(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
const enrolled = await post("/v1/auth/register", {
  email: randomUUID() + "@example.test",
  password: randomUUID(),
});
assert.equal(enrolled.status, 201);
const cookie = enrolled.headers.get("set-cookie").split(";")[0];
try {
  const job = await (
    await post(
      "/v1/documents",
      { html: "<h1>Compose verification</h1>", compress: true },
      cookie,
    )
  ).json();
  let row;
  for (let i = 0; i < 120; i++) {
    row = await (
      await fetch(origin + "/v1/documents/" + job.id, { headers: { cookie } })
    ).json();
    if (["completed", "failed"].includes(row.status)) break;
    await pause(250);
  }
  assert.equal(row.status, "completed", row.error);
  const bytes = Buffer.from(
    await (
      await fetch(origin + row.download, { headers: { cookie } })
    ).arrayBuffer(),
  );
  const uploaded = await post("/public/render", {
    kind: "compress",
    input: bytes.toString("base64"),
  });
  assert.equal(
    uploaded.status,
    200,
    JSON.stringify(await uploaded.clone().text()).slice(0, 120),
  );
  const optimized = Buffer.from(await uploaded.arrayBuffer());
  await writeFile(directory + "/result.pdf", optimized);
  assert.match(
    (await exec("pdftotext", [directory + "/result.pdf", "-"])).stdout,
    /Compose verification/,
  );
  assert.ok(optimized.length <= bytes.length);
  console.log(
    "Compose PDF, queued compression and anonymous qpdf download passed.",
  );
  if (process.env.FIXTURE_URL) {
    const urlPdf = await post("/public/render", {
      kind: "url",
      input: process.env.FIXTURE_URL,
    });
    assert.equal(
      urlPdf.status,
      200,
      (await urlPdf.clone().text()).slice(0, 120),
    );
    await writeFile(
      directory + "/url.pdf",
      Buffer.from(await urlPdf.arrayBuffer()),
    );
    assert.match(
      (await exec("pdftotext", [directory + "/url.pdf", "-"])).stdout,
      /Public fixture/,
    );
    console.log("Public-IP fixture URL fetched and rendered through Compose.");
  }
  if (process.env.PHP_IMAGE) {
    const { secret } = await (
      await post("/v1/keys", { name: "PHP sample smoke" }, cookie)
    ).json();
    const { stdout } = await exec(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        process.env.SMOKE_NETWORK || "dockiln_default",
        "-i",
        "-e",
        "DOCKILN_URL=http://web:3000",
        "-e",
        "DOCKILN_API_KEY",
        "-v",
        process.cwd() + "/examples:/examples:ro",
        process.env.PHP_IMAGE,
        "sh",
        "-c",
        "cd /tmp && php /examples/document.php && head -c 5 order.pdf",
      ],
      { env: { ...process.env, DOCKILN_API_KEY: secret } },
    );
    assert.equal(stdout, "%PDF-");
    console.log("PHP CLI example produced a real PDF.");
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
