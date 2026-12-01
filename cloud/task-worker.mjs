// Deploy this HTTP service with Cloud Run Invoker IAM enabled and no public
// invokers. Cloud Run verifies the Google OIDC token before forwarding here.
import express from "express";
import { handleJob, deliverOne, reconcile } from "../worker.mjs";
import { enqueue } from "./tasks.mjs";
if (
  process.env.K_SERVICE &&
  (!process.env.DATABASE_URL ||
    !process.env.GCS_BUCKET ||
    !process.env.RENDER_SERVICE_URL ||
    !process.env.TASK_QUEUE_PATH ||
    !process.env.TASK_WORKER_URL ||
    !process.env.TASK_INVOKER_EMAIL)
)
  throw Error("Incomplete task worker configuration.");
const app = express();
app.use(express.json({ limit: "2kb" }));
app.post("/tasks/reconcile", async (_, res) => {
  await reconcile(enqueue);
  res.sendStatus(204);
});
app.post("/tasks/:kind", async (req, res) => {
  const id = req.body?.id;
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
    return res.sendStatus(400);
  if (req.params.kind === "job")
    return res.sendStatus((await handleJob(id)) ? 204 : 503);
  if (req.params.kind !== "delivery") return res.sendStatus(404);
  await deliverOne(undefined, id);
  // deliverOne schedules the next attempt after saving its retry time.
  // Acknowledging this dispatch avoids a second retry stream from Cloud Tasks.
  res.sendStatus(204);
});
app.use((err, req, res, next) => {
  console.error("Task request failed", err.code || err.name);
  res.sendStatus(503);
});
app.listen(
  Number(process.env.PORT || 8080),
  process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1",
);
