import { brandHead } from "./brand-head.mjs";

// The existing Cloud Run release serves these public marketing pages.
// Apply only presentation assets at the gateway until its next backend release.
export function brandPublicHtml(path, html, origin) {
  if (!/^\/(?:templates\/|tools\/|guides\/|compare\/|(?:playground|integrations|pricing|contact)$)/.test(path)) return html;
  if (!html.startsWith("<!doctype html>")) return html;
  if (html.includes('href="/brand/icon.svg"')) return html;
  const brand = '<a href="/" class="brand-link" aria-label="DocKiln home"><span class="dk-lockup" aria-hidden="true"></span></a>';
  return html
    .replace('<link rel="icon" href="/favicon.svg">', "")
    .replace("</head>", brandHead(origin) + "</head>")
    .replace('<a href="/" class="logo">DocKiln</a>', brand)
    .replace("<footer>", "<footer>" + brand + " ");
}
