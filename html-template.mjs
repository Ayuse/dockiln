import { parse, serialize } from "parse5";
import { get } from "./templates.mjs";
const path = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*|\.\d+)*$/;
const raw = new Set([
  "script",
  "style",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "noscript",
]);
export function fillHtml(source, data) {
  if (
    typeof source !== "string" ||
    !source.trim() ||
    Buffer.byteLength(source) > 100000
  )
    throw Error("HTML templates must contain 1–100,000 bytes.");
  const ast = parse(source);
  let work = 0,
    budget = 0;
  function visit(n, context, depth, literal = false) {
    if (++work > 25000 || depth > 64 || budget > 512000)
      throw Error("Template expansion exceeds limits.");
    if (n.nodeName === "#text") {
      const value = n.value.replace(/\{\{([^{}]*)\}\}/g, (m, k) => {
        if (literal || !path.test(k.trim()))
          throw Error("Use a dotted data path in a text node.");
        const v = get(context, k.trim());
        return ["string", "boolean", "number"].includes(typeof v)
          ? String(v)
          : "";
      });
      if (n.value.includes("{{{") || n.value.includes("}}}"))
        throw Error("Raw HTML substitutions are disabled.");
      budget += Buffer.byteLength(value);
      return [{ ...n, value, parentNode: undefined }];
    }
    if (n.attrs?.some((a) => a.value.includes("{{")))
      throw Error("Attribute substitution is disabled.");
    const each = n.attrs?.find((a) => a.name === "data-each"),
      condition = n.attrs?.find((a) => a.name === "data-if");
    if (n.tagName === "template" && (each || condition)) {
      if ((each && condition) || !path.test((each || condition).value))
        throw Error("Choose one valid template directive.");
      const v = get(context, (each || condition).value);
      if (each && v != null && (!Array.isArray(v) || v.length > 500))
        throw Error("data-each requires up to 500 rows.");
      return (each ? v || [] : v ? [context] : []).flatMap((row) =>
        n.content.childNodes.flatMap((c) => visit(c, row, depth + 1, literal)),
      );
    }
    const copy = { ...n, parentNode: undefined };
    budget +=
      (n.data?.length || 0) +
      (n.tagName?.length || 0) * 2 +
      (n.attrs || []).reduce(
        (sum, a) => sum + a.name.length + a.value.length + 4,
        0,
      );
    const restricted =
      literal ||
      raw.has(n.tagName) ||
      (n.namespaceURI && n.namespaceURI !== "http://www.w3.org/1999/xhtml");
    if (n.content)
      copy.content = visit(n.content, context, depth + 1, restricted)[0];
    if (n.childNodes) {
      copy.childNodes = n.childNodes.flatMap((c) =>
        visit(c, context, depth + 1, restricted),
      );
      for (const c of copy.childNodes) c.parentNode = copy;
    }
    return [copy];
  }
  const html = serialize(visit(ast, data, 0)[0]);
  if (Buffer.byteLength(html) > 512000)
    throw Error("Expanded HTML exceeds 512,000 bytes.");
  return html;
}
