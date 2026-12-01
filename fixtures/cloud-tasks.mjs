// Transport fixture only. Persist the exact SDK request to a local test log.
import { CloudTasksClient } from "@google-cloud/tasks";
import { appendFile, access } from "node:fs/promises";
CloudTasksClient.prototype.createTask = async function (request) {
  if (!process.env.TASK_CAPTURE) throw Error("Missing local capture path");
  if (
    await access(process.env.TASK_CAPTURE + ".offline").then(
      () => true,
      () => false,
    )
  )
    throw Error("Fixture unavailable");
  await appendFile(process.env.TASK_CAPTURE, JSON.stringify(request) + "\n");
  return [{}];
};
// The storage SDK authenticates some upload paths even at a custom endpoint.
// Use a valueless bearer at the local emulator. Never use application credentials.
import { GoogleAuth, OAuth2Client } from "google-auth-library";
if (new URL(process.env.DOCKILN_LOCAL_GCS).hostname !== "127.0.0.1")
  throw Error("Fixture requires a loopback object store");
GoogleAuth.prototype.getClient = async function () {
  const client = new OAuth2Client();
  client.setCredentials({ access_token: "fixture-only" });
  return client;
};
