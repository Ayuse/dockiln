import { verified, mediaTypes } from "./output.mjs";
import express from "express";
import { spawn } from "node:child_process";
import { chmodSync, rmSync } from "node:fs";
const app = express();
const socket = process.env.RENDER_SOCKET || "/tmp/dockiln-render.sock";
let busy = false;
app.get("/health", (_, res) => res.send("ready"));
app.post("/render", express.json({ limit: "1mb" }), (req, res) => {
  if (busy) return res.status(503).json({ error: "Renderer is busy." });
  busy = true;
  const child = spawn(
    process.execPath,
    ["--max-old-space-size=192", "render-job.mjs"],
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
      return res
        .status(422)
        .json({
          error:
            "Document could not be rendered within the format, memory or time limits.",
        });
    res.type(mediaTypes[req.body.format || "pdf"]).send(pdf);
  });
  child.stdin.end(JSON.stringify(req.body));
});
rmSync(socket, { force: true });
app.listen(socket, () => chmodSync(socket, 0o660));
