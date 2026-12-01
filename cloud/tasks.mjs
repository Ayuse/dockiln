import { CloudTasksClient } from "@google-cloud/tasks";
let client;
export function taskRequest(kind, key, when = Date.now()) {
  const queue = process.env.TASK_QUEUE_PATH,
    email = process.env.TASK_INVOKER_EMAIL;
  const target = new URL(process.env.TASK_WORKER_URL);
  if (
    target.origin !== target.href.replace(/\/$/, "") ||
    target.protocol !== "https:" ||
    !queue ||
    !email
  )
    throw Error("Invalid Cloud Tasks configuration.");
  if (!["job", "delivery"].includes(kind)) throw Error("Invalid task kind.");
  return {
    parent: queue,
    task: {
      scheduleTime: { seconds: Math.floor(when / 1000) },
      dispatchDeadline: { seconds: 120 },
      httpRequest: {
        httpMethod: "POST",
        url: target.origin + "/tasks/" + kind,
        oidcToken: { serviceAccountEmail: email, audience: target.origin },
        headers: { "Content-Type": "application/json" },
        body: Buffer.from(JSON.stringify({ id: key })).toString("base64"),
      },
    },
  };
}
export async function enqueue(kind, key, when) {
  client ??= new CloudTasksClient();
  await client.createTask(taskRequest(kind, key, when), { timeout: 5000 });
}
// The committed job/outbox row is the source of truth. Scheduler repairs a
// lost handoff, including a process crash immediately after database commit.
export async function notify(kind, key, when) {
  if (!process.env.TASK_QUEUE_PATH) return;
  try {
    await enqueue(kind, key, when);
  } catch {
    console.error("Task handoff deferred to reconciliation.");
  }
}
