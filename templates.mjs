export const formats = {
  A4: "a4",
  Letter: "us-letter",
  Legal: "us-legal",
  Label: "a6",
};
const colors = [
  "#186453",
  "#23528c",
  "#684797",
  "#785026",
  "#9c4050",
  "#355675",
];
const entries = [
  [
    "Invoice",
    "Bill to",
    "Studio North",
    ["Service", "Qty", "Amount"],
    [
      ["Design consultation", "2", "$400.00"],
      ["Production artwork", "1", "$650.00"],
    ],
    "Total due · {{total}}",
  ],
  [
    "Quote",
    "Prepared for",
    "Juniper Works",
    ["Scope", "Timeline", "Estimate"],
    [
      ["Discovery", "1 week", "$750.00"],
      ["Implementation", "3 weeks", "$2,400.00"],
    ],
    "Estimate valid for 30 days",
  ],
  [
    "Report",
    "Reporting period",
    "Quarter 3",
    ["Metric", "Actual", "Target"],
    [
      ["Orders shipped", "1,120", "1,000"],
      ["On-time rate", "98%", "95%"],
    ],
    "Prepared for the operations team",
  ],
  [
    "Certificate",
    "Awarded to",
    "Morgan Lee",
    ["Program", "Completion date", "Result"],
    [["Document design", "2026-07-18", "Completed"]],
    "Issued by DocKiln Academy",
  ],
  [
    "Receipt",
    "Received from",
    "Avery Campbell",
    ["Item", "Qty", "Paid"],
    [["Workshop ticket", "1", "$125.00"]],
    "Paid in full · {{total}}",
  ],
  [
    "Shipping label",
    "Ship to",
    "Taylor Ellis",
    ["Address", "Service", "Tracking"],
    [["21 Green Lane, Bristol", "Standard", "DK-000123"]],
    "Illustrative label · add your carrier barcode separately",
  ],
];
export const presets = entries.map(
  ([title, subtitle, person, columns, rows, footer], index) => ({
    title,
    subtitle,
    person: "{{recipient.name}}",
    accent: colors[index],
    columns,
    rows: "items",
    fields: columns.map((_, i) => "field" + (i + 1)),
    footer,
    sample: {
      recipient: { name: person },
      ...(title === "Invoice"
        ? { total: "$1,050.00" }
        : title === "Receipt"
          ? { total: "$125.00" }
          : {}),
      items: rows.map((row) =>
        Object.fromEntries(row.map((cell, i) => ["field" + (i + 1), cell])),
      ),
    },
    page: {
      format: index === 5 ? "Label" : "A4",
      margin: 18,
      landscape: false,
      header: "DOCKILN",
      footer: "",
    },
  }),
);
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
const path = /^(?:[a-zA-Z_$][\w$]*|\d+)(?:\.(?:[a-zA-Z_$][\w$]*|\d+))*$/;
const bounded = (value, size = 200) =>
  typeof value === "string" && value.length <= size;
export function definitionValid(d) {
  return (
    object(d) &&
    bounded(d.title, 100) &&
    d.title.trim() &&
    bounded(d.subtitle) &&
    bounded(d.person) &&
    bounded(d.footer, 500) &&
    /^#[0-9a-f]{6}$/i.test(d.accent) &&
    Array.isArray(d.columns) &&
    d.columns.length > 0 &&
    d.columns.length <= 8 &&
    d.columns.every((c) => bounded(c, 60)) &&
    Array.isArray(d.fields) &&
    d.fields.length === d.columns.length &&
    d.fields.every((f) => typeof f === "string" && path.test(f)) &&
    typeof d.rows === "string" &&
    path.test(d.rows) &&
    object(d.sample) &&
    pageValid(d.page)
  );
}
export function pageValid(p) {
  return (
    object(p) &&
    Object.hasOwn(formats, p.format) &&
    Number.isInteger(p.margin) &&
    p.margin >= 8 &&
    p.margin <= 35 &&
    typeof p.landscape === "boolean" &&
    bounded(p.header, 300) &&
    bounded(p.footer, 300)
  );
}
export function get(data, key) {
  if (!path.test(key)) return undefined;
  return key
    .split(".")
    .reduce(
      (current, part) =>
        current != null && Object.hasOwn(current, part)
          ? current[part]
          : undefined,
      data,
    );
}
const scalar = (value) =>
  ["string", "number", "boolean"].includes(typeof value)
    ? String(value).slice(0, 500)
    : "";
export const interpolate = (text, data) =>
  text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, key) => scalar(get(data, key)));
const literal = (value) =>
  JSON.stringify(value.replaceAll(String.fromCharCode(0), ""));
export function typst(d, data, settings = d.page) {
  const rows = get(data, d.rows);
  if (rows !== undefined && !Array.isArray(rows))
    throw new Error("The repeating table path must resolve to an array.");
  if (rows?.length > 500)
    throw new Error("A document can contain at most 500 table rows.");
  const mapped = (rows || []).flatMap((row) =>
    d.fields.map((field) => scalar(get(row, field))),
  );
  const p = settings;
  return [
    "#set page(paper: " +
      literal(formats[p.format]) +
      ", flipped: " +
      p.landscape +
      ", margin: " +
      p.margin +
      'mm, numbering: "1", header: text(size: 8pt, fill: rgb("' +
      d.accent +
      '"), ' +
      literal(interpolate(p.header, data)) +
      "), footer: align(right, text(size: 8pt, " +
      literal(interpolate(p.footer, data)) +
      ") + [ · ] + context counter(page).display()))",
    '#set text(font: "Liberation Sans", size: 10pt)',
    '#let accent = rgb("' + d.accent + '")',
    '#text(size: 30pt, weight: "bold", fill: accent, ' +
      literal(interpolate(d.title, data)) +
      ")",
    "#v(8pt)",
    "#text(fill: gray, " + literal(interpolate(d.subtitle, data)) + ")",
    "#parbreak()",
    '#text(weight: "bold", ' + literal(interpolate(d.person, data)) + ")",
    "#v(15pt)",
    "#table(columns: (" +
      d.columns.map(() => "1fr,").join("") +
      "), inset: 6pt, stroke: 0.4pt + luma(205), table.header(" +
      d.columns
        .map(
          (c) =>
            'table.cell(fill: accent, text(fill: white, weight: "bold", ' +
            literal(c) +
            "))",
        )
        .join(",") +
      "), " +
      mapped.map((cell) => "text(" + literal(cell) + ")").join(",") +
      ")",
    "#v(12pt)",
    '#text(weight: "bold", ' + literal(interpolate(d.footer, data)) + ")",
  ].join("\n");
}
presets.push({
  ...structuredClone(presets[2]),
  title: "Social card",
  subtitle: "Field notes from",
  person: "{{recipient.name}}",
  footer: "Design systems in practice",
  sample: { recipient: { name: "Studio North" }, items: [] },
  page: { ...presets[2].page, header: "EDITORIAL SERIES", landscape: true },
});
