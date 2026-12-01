// Call from an authenticated server action after loading the authorized order.
import { generatePdf } from "./client.mjs";
export async function invoiceResponse(
  order,
  templateId = process.env.INVOICE_TEMPLATE_ID,
) {
  const data = {
    recipient: { name: order.customer },
    items: order.lines.map((line) => ({
      field1: line.description,
      field2: String(line.quantity),
      field3: line.amount,
    })),
    total: order.total,
  };
  const pdf = await generatePdf({ templateId, data });
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="invoice.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
