import { verified, mediaTypes } from "./output.mjs";
import express from "express";
import { spawn, execFileSync } from "node:child_process";
import { chmodSync, rmSync } from "node:fs";
const app = express();
const socket = process.env.RENDER_SOCKET || "/tmp/dockiln-render.sock";
const httpMode = Boolean(process.env.K_SERVICE || process.env.RENDER_HTTP_PORT);
const launcher =
  process.env.RENDER_GUARD || "/usr/local/bin/dockiln-no-network";
const guarded = httpMode || process.env.ENABLE_DYNAMIC_RENDERING === "true";
if (guarded) execFileSync(launcher, ["--check"]);
let busy = false;
app.get("/health", (_, res) => res.send("ready"));
app.post("/render", express.json({ limit: "3mb" }), (req, res) => {
  if (
    (req.body.controls?.javascript || req.body.assets?.length) &&
    (!guarded || process.env.ENABLE_DYNAMIC_RENDERING !== "true")
  )
    return res
      .status(422)
      .json({ error: "Dynamic rendering requires a guarded opt-in renderer." });
  if (busy) return res.status(503).json({ error: "Renderer is busy." });
  busy = true;
  const child = spawn(
    guarded ? launcher : process.execPath,
    [
      ...(guarded ? [process.execPath] : []),
      "--max-old-space-size=192",
      "render-job.mjs",
    ],
    {
      detached: true,
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        PATH: process.env.PATH,
        HOME: "/tmp",
        XDG_CACHE_HOME: "/tmp/cache",
        LANG: "C.UTF-8",
        RAYON_NUM_THREADS: "2",
        CHROMIUM_PATH: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      },
    },
  );
  function stop() {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  }
  const deadline = setTimeout(stop, 12000);
  let size = 0;
  const chunks = [];
  child.stdout.on("data", (chunk) => {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) stop();
    else chunks.push(chunk);
  });
  child.stdin.on("error", () => {});
  child.once("close", (code) => {
    clearTimeout(deadline);
    stop();
    busy = false;
    const pdf = Buffer.concat(chunks);
    if (code !== 0 || !verified(pdf, req.body.format))
      return res.status(422).json({
        error:
          "Document could not be rendered within the format, memory or time limits.",
      });
    res.type(mediaTypes[req.body.format || "pdf"]).send(pdf);
  });
  child.stdin.end(JSON.stringify(req.body));
});
if (httpMode)
  app.listen(
    Number(process.env.PORT || process.env.RENDER_HTTP_PORT || 8080),
    process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1",
  );
else {
  rmSync(socket, { force: true });
  app.listen(socket, () => chmodSync(socket, 0o660));
}
