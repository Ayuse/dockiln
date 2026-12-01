import { parseFragment, serialize } from "parse5";
// Dimensions are normalized to CSS pixels for Chromium's print API.
const units = { px: 1, pt: 96 / 72, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
function length(value, min, max) {
  const match = /^(\d{1,4}(?:\.\d{1,3})?)(px|pt|mm|cm|in)$/.exec(value);
  const px = match && Number(match[1]) * units[match[2]];
  if (!match || px < min || px > max)
    throw Error("Print length is outside the supported range.");
  return px;
}
const paper = [
  "A0",
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "A6",
  "Letter",
  "Legal",
  "Ledger",
  "Tabloid",
];
function band(html) {
  if (html === undefined) return undefined;
  if (typeof html !== "string" || html.length > 4000)
    throw Error("Invalid print band.");
  // Accept only text formatting elements and a small resource-free CSS vocabulary.
  const fragment = parseFragment(html);
  const stack = [...fragment.childNodes];
  while (stack.length) {
    const n = stack.pop();
    if (n.nodeName === "#text") continue;
    if (
      !["div", "span", "b", "i", "strong", "em", "small", "br"].includes(
        n.tagName,
      )
    )
      throw Error("Unsupported print band markup.");
    for (const attr of n.attrs) {
      if (
        attr.name !== "style" ||
        !attr.value
          .split(";")
          .every(
            (rule) =>
              !rule.trim() ||
              /^\s*(?:color|background-color|font-size|text-align|font-weight|width|padding)\s*:\s*[#a-zA-Z0-9%. -]+$/.test(
                rule,
              ),
          )
      )
        throw Error("Unsupported print band style.");
    }
    stack.push(...n.childNodes);
  }
  html = serialize(fragment);
  return html
    .replaceAll("{page}", '<span class="pageNumber"></span>')
    .replaceAll("{pages}", '<span class="totalPages"></span>')
    .replaceAll("{date}", '<span class="date"></span>')
    .replaceAll("{title}", '<span class="title"></span>')
    .replaceAll("{url}", '<span class="url"></span>');
}
export function printOptions(p = {}) {
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).some(
      (k) =>
        ![
          "paper",
          "width",
          "height",
          "margins",
          "background",
          "scale",
          "ranges",
          "headerHtml",
          "footerHtml",
          "startAt",
        ].includes(k),
    )
  )
    throw Error("Invalid print options.");
  const out = {};
  if (p.paper !== undefined) {
    if (!paper.includes(p.paper)) throw Error("Unsupported paper size.");
    out.format = p.paper;
  }
  if (p.width !== undefined || p.height !== undefined) {
    if (p.paper) throw Error("Choose a paper size or dimensions.");
    out.width = length(p.width, 48, 5000);
    out.height = p.height === "auto" ? "auto" : length(p.height, 48, 5000);
  }
  if (p.margins !== undefined) {
    if (!p.margins || typeof p.margins !== "object" || Array.isArray(p.margins))
      throw Error("Expected print margins.");
    out.margin = {};
    for (const [side, value] of Object.entries(p.margins)) {
      if (!["top", "right", "bottom", "left"].includes(side))
        throw Error("Unknown margin.");
      out.margin[side] = length(value, 0, 500);
    }
  }
  if (p.scale !== undefined) {
    if (!Number.isFinite(p.scale) || p.scale < 0.1 || p.scale > 2)
      throw Error("Scale must be between 0.1 and 2.");
    out.scale = p.scale;
  }
  if (p.background !== undefined) {
    if (typeof p.background !== "boolean")
      throw Error("background must be boolean.");
    out.printBackground = p.background;
  }
  if (p.ranges !== undefined) {
    if (
      typeof p.ranges !== "string" ||
      p.ranges.length > 100 ||
      !p.ranges.split(",").every((part) => {
        const m = /^([1-9]\d{0,3})(?:-([1-9]\d{0,3}))?$/.exec(part);
        return m && (!m[2] || Number(m[2]) >= Number(m[1]));
      })
    )
      throw Error("Use page ranges such as 1,3-5.");
    out.pageRanges = p.ranges;
  }
  if (
    p.startAt !== undefined &&
    (!Number.isInteger(p.startAt) || p.startAt < 1 || p.startAt > 500)
  )
    throw Error("startAt must be a page from 1 to 500.");
  if (p.headerHtml !== undefined) out.headerTemplate = band(p.headerHtml);
  if (p.footerHtml !== undefined) out.footerTemplate = band(p.footerHtml);
  return out;
}
