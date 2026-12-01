import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const origin = new URL(process.env.DOCKILN_URL || "http://localhost:3000");
const key = process.env.DOCKILN_API_KEY;
if (
  !key ||
  (origin.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
) {
  throw new Error(
    "Configure a DocKiln API key and HTTPS origin (or localhost).",
  );
}
const server = new McpServer({ name: "dockiln", version: "1.0.0" });
async function call(path, body) {
  const response = await fetch(new URL(path, origin), {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      authorization: "Bearer " + key,
      "content-type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  return {
    content: [{ type: "text", text: await response.text() }],
    isError: !response.ok,
  };
}
server.registerTool(
  "list_templates",
  { description: "List templates belonging to this workspace." },
  () => call("/v1/templates"),
);
server.registerTool(
  "generate_pdf",
  {
    description:
      "Queue a document from a published template. Consumes one document from the monthly quota.",
    inputSchema: {
      templateId: z.string().uuid(),
      data: z.record(z.string(), z.unknown()),
      version: z.number().int().positive().optional(),
    },
  },
  (input) => call("/v1/documents", input),
);
server.registerTool(
  "document_status",
  {
    description: "Read status and authenticated download path.",
    inputSchema: { id: z.string().uuid() },
  },
  ({ id }) => call("/v1/documents/" + id),
);
await server.connect(new StdioServerTransport());
