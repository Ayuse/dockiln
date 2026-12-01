// For a tagged API hold revision during the existing Cloud Run schema cutover.
// This process does not open the database or accept document or account writes.
import { createServer } from "node:http";
createServer((_, response) => {
  response.writeHead(503, {
    "content-type": "application/json",
    "cache-control": "no-store",
    "retry-after": "120",
  });
  response.end(
    JSON.stringify({
      error:
        "DocKiln is updating. Retry shortly with the same idempotency key.",
    }),
  );
}).listen(Number(process.env.PORT || 8080), "0.0.0.0");
