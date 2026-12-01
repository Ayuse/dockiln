Generate invoices on the Next.js server so the workspace key stays out of the browser bundle.

1. Create an Invoice draft. Set the closing line to `Total due · {{total}}` and publish it. Copy its ID from the templates API.
2. Copy [the server helper](/examples/next-invoice.mjs) and [the job client](/examples/client.mjs) into the same directory. Set `DOCKILN_URL`, `DOCKILN_API_KEY`, and `INVOICE_TEMPLATE_ID` in the server environment. Use the Node.js runtime.
3. In an App Router route handler, require your app session and load an order belonging to that account. Pass that order to the helper. The following call shows the expected shape using fictional data.

```js
return invoiceResponse({
  customer: "Juniper Works",
  lines: [{ description: "Print design", quantity: 1, amount: "$150.00" }],
  total: "$150.00"
});
```

The helper queues the PDF, polls for up to 60 seconds and returns a download response. For a shorter hosting request deadline, return the job ID immediately and download from a second authenticated route. Keep totals in the order system and pin a published version if your invoice format must remain stable.
