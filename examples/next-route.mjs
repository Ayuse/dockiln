// Copy to app/api/sample-invoice/route.js. Copy next-invoice.mjs and client.mjs beside it.
import { createHash, timingSafeEqual } from "node:crypto";
import { invoiceResponse } from "./next-invoice.mjs";
export const runtime = "nodejs";
const digest = (s) => createHash("sha256").update(s).digest();
export async function POST(request) {
  const expected = process.env.NEXT_TUTORIAL_TOKEN;
  if (
    !expected ||
    !timingSafeEqual(
      digest(request.headers.get("authorization") || ""),
      digest("Bearer " + expected),
    )
  ) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return invoiceResponse({
    customer: "Juniper Works",
    lines: [{ description: "Print design", quantity: 1, amount: "$150.00" }],
    total: "$150.00",
  });
}
