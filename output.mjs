import { get } from "./templates.mjs";
export const mediaTypes = {
  pdf: "application/pdf",
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
export const sizes = {
  og: [1200, 630],
  square: [1080, 1080],
  story: [1080, 1920],
};
export function verified(bytes, format = "pdf") {
  if (format === "png")
    return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (format === "jpeg") return bytes[0] === 255 && bytes[1] === 216;
  if (format === "webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  return format === "pdf" && bytes.subarray(0, 5).toString() === "%PDF-";
}
export function controls(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Expected a render controls object.");
  if (input.preset !== undefined && !Object.hasOwn(sizes, input.preset))
    throw Error("Unknown image preset.");
  const [width, height] = sizes[input.preset] || [1280, 800];
  const c = {
    media: "print",
    pixelRatio: 1,
    captureSelector: "",
    quality: 88,
    transparent: false,
    javascript: false,
    script: "",
    predicate: "",
    delayMs: 0,
    idleMs: 0,
    ignoreLongPolling: false,
    lazyImages: false,
    width,
    height,
    fullPage: false,
    waitFonts: true,
    waitImages: true,
    selector: "",
    timeoutMs: 3500,
    css: "",
    ...input,
  };
  for (const [n, min, max] of [
    ["delayMs", 0, 2000],
    ["idleMs", 0, 1000],
    ["quality", 1, 100],
    ["width", 160, 2400],
    ["height", 100, 2400],
    ["timeoutMs", 100, 5000],
  ]) {
    if (!Number.isInteger(c[n]) || c[n] < min || c[n] > max)
      throw Error(n + " must be between " + min + " and " + max + ".");
  }
  if (
    !["print", "screen"].includes(c.media) ||
    [
      "fullPage",
      "waitFonts",
      "waitImages",
      "transparent",
      "javascript",
      "ignoreLongPolling",
      "lazyImages",
    ].some((k) => typeof c[k] !== "boolean") ||
    typeof c.script !== "string" ||
    c.script.length > 12000 ||
    typeof c.predicate !== "string" ||
    c.predicate.length > 1000 ||
    ((c.script || c.predicate) && !c.javascript) ||
    typeof c.selector !== "string" ||
    c.selector.length > 160 ||
    typeof c.css !== "string" ||
    c.css.length > 12000
  )
    throw Error("Invalid media, readiness, selector or CSS settings.");
  if (
    ![1, 2, 4].includes(c.pixelRatio) ||
    c.width * c.height * c.pixelRatio ** 2 > 8000000 ||
    typeof c.captureSelector !== "string" ||
    c.captureSelector.length > 160 ||
    [c.fullPage, !!c.clip, !!c.captureSelector].filter(Boolean).length > 1
  )
    throw Error("Choose one bounded image capture mode.");
  if (
    c.clip !== undefined &&
    (!c.clip ||
      !["x", "y", "width", "height"].every(
        (k) =>
          Number.isInteger(c.clip[k]) &&
          c.clip[k] >= (k === "x" || k === "y" ? 0 : 1) &&
          c.clip[k] <= 6000,
      ) ||
      Object.keys(c.clip).length !== 4 ||
      c.clip.width * c.clip.height * c.pixelRatio ** 2 > 8000000)
  )
    throw Error("Invalid capture rectangle.");
  return c;
}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function cardHtml(d, data) {
  const text = (s) =>
    esc(
      s.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, path) =>
        String(get(data, path) ?? ""),
      ),
    );
  const rows = get(data, d.rows) || [];
  return (
    "<!doctype html><style>*{box-sizing:border-box}body{margin:0;font:3vw/1.3 sans-serif;color:#142f29;background:#f2f4e9}main{min-height:100vh;padding:6vw;border-left:2vw solid " +
    d.accent +
    "}h1{font:700 7vw/1 Georgia;color:" +
    d.accent +
    ";margin:.3em 0}table{font-size:.65em;border-collapse:collapse}td,th{padding:.2em .8em .2em 0;text-align:left}</style><main><small>" +
    text(d.page.header) +
    "</small><h1>" +
    text(d.title) +
    "</h1><p>" +
    text(d.subtitle) +
    " " +
    text(d.person) +
    "</p>" +
    (rows.length
      ? "<table><tr>" +
        d.columns.map((c) => "<th>" + esc(c) + "</th>").join("") +
        "</tr>" +
        rows
          .map(
            (r) =>
              "<tr>" +
              d.fields.map((f) => "<td>" + esc(get(r, f)) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</table>"
      : "") +
    "<p>" +
    text(d.footer) +
    "</p></main>"
  );
}
