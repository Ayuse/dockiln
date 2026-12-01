import { verified } from "./output.mjs";
import http from "node:http";
export async function render(input) {
  const payload = JSON.stringify(input);
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        agent: false,
        socketPath: process.env.RENDER_SOCKET || "/tmp/dockiln-render.sock",
        path: "/render",
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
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
