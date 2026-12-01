import { verified } from "./output.mjs";
import http from "node:http";
import https from "node:https";
import { GoogleAuth } from "google-auth-library";
const auth = new GoogleAuth();
let identity;
async function remoteTransport(value) {
  const url = new URL(value);
  const local =
    !process.env.K_SERVICE &&
    url.protocol === "http:" &&
    url.hostname === "127.0.0.1";
  if (
    (!local && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("Invalid renderer origin.");
  let headers = {};
  if (!local) {
    identity ??= await auth.getIdTokenClient(url.origin);
    headers = {
      authorization: (await identity.getRequestHeaders()).get("authorization"),
    };
  }
  return {
    request: local ? http.request : https.request,
    address: { hostname: url.hostname, port: url.port || undefined },
    headers,
  };
}
export async function render(input) {
  const payload = JSON.stringify(input);
  const transport = process.env.RENDER_SERVICE_URL
    ? await remoteTransport(process.env.RENDER_SERVICE_URL)
    : {
        request: http.request,
        address: {
          socketPath: process.env.RENDER_SOCKET || "/tmp/dockiln-render.sock",
        },
        headers: {},
      };
  return new Promise((resolve, reject) => {
    const request = transport.request(
      {
        agent: false,
        ...transport.address,
        path: "/render",
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          ...transport.headers,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
        },
      },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on("data", (chunk) => {
          size += chunk.length;
          if (size > 16 * 1024 * 1024)
            response.destroy(new Error("PDF output exceeds 16 MiB."));
          else chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => {
          const result = Buffer.concat(chunks);
          if (response.statusCode === 200 && verified(result, input.format))
            return resolve(result);
          let message;
          try {
            message = JSON.parse(result).error;
          } catch {}
          const error = new Error(message || "Renderer unavailable.");
          error.transient = response.statusCode >= 500;
          reject(error);
        });
      },
    );
    request.on("error", (error) => {
      error.transient = true;
      reject(error);
    });
    request.end(payload);
  });
}
