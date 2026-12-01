import { brandHead } from "../brand-head.mjs";
// Keep generated framework scripts compatible with DocKiln's self-only CSP.
// Only process our build output. Preserve classic script ordering and module type.
import { createHash } from "node:crypto";
import {
  readdir,
  readFile,
  writeFile,
  copyFile,
  cp,
  mkdir,
} from "node:fs/promises";
import { relative, resolve, dirname, join } from "node:path";
const root = resolve("dist/docs");
for (const entry of await readdir(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
  const path = join(entry.parentPath, entry.name);
  const assets = new Map();
  let html = (await readFile(path, "utf8")).replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (original, attrs, source) => {
      if (
        !source.trim() ||
        /\bsrc\s*=/.test(attrs) ||
        /\btype=["'](?:application|text)\/json/.test(attrs)
      )
        return original;
      const name =
        "inline-" +
        createHash("sha256").update(source).digest("hex").slice(0, 20) +
        ".js";
      assets.set(name, source);
      return "<script" + attrs + ' src="/docs/_astro/' + name + '"></script>';
    },
  );
  for (const [name, source] of assets)
    await writeFile(join(root, "_astro", name), source);
  if (entry.name === "index.html" && !html.includes('rel="canonical"')) {
    const route = relative(root, dirname(path));
    html = html.replace(
      "</head>",
      '<link rel="canonical" href="/docs/' +
        (route ? route + "/" : "") +
        '"></head>',
    );
  }
  html = html.replace(/<link[^>]+rel="(?:shortcut )?icon"[^>]*>/g, "").replace(/<meta[^>]+name="twitter:card"[^>]*>/g,"").replace("</head>",brandHead(process.env.APP_ORIGIN)+"</head>");
  await writeFile(path, html);
}
await copyFile("public/favicon.svg", join(root, "favicon.svg"));

const licenses = join(root, "licenses");
await mkdir(licenses, { recursive: true });
for (const [pkg, file] of [
  ["astro", "astro.txt"],
  ["@astrojs/starlight", "starlight.txt"],
  ["@expressive-code/core", "expressive-code.txt"],
  ["@expressive-code/plugin-frames", "code-frames.txt"],
  ["pagefind", "pagefind"],
]) {
  await cp(join("node_modules", pkg, "LICENSE"), join(licenses, file), {
    recursive: true,
  });
}
