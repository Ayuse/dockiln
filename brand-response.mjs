import { brandHead } from "./brand-head.mjs";

export const isPublicContent = (path) =>
  /^\/(?:templates\/|tools\/|guides\/|compare\/|(?:playground|integrations|pricing|contact|privacy|notices)$)/.test(path);

export function brandPublicHtml(path, html, origin) {
  if (!isPublicContent(path) || !html.startsWith("<!doctype html>") ||
      html.includes('href="/brand/icon.svg"')) return html;
  const brand = '<a href="/" class="brand-link" aria-label="DocKiln home"><span class="dk-lockup" aria-hidden="true"></span></a>';
  return html
    .replace('<link rel="icon" href="/favicon.svg">', "")
    .replace("</head>", brandHead(origin) + "</head>")
    .replace('<a href="/" class="logo">DocKiln</a>', brand)
    .replace("<footer>", "<footer>" + brand + " ");
}
