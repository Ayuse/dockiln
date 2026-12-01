import { parse } from "parse5";
import { publicRequest, validatePublicUrl } from "./outbound.mjs";
export function sourceHeaders(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !["basic", "headers", "cookies"].includes(k))
  )
    throw Error("Invalid source authentication.");
  const out = {};
  const safe = (v) =>
    typeof v === "string" && v.length <= 1024 && /^[\x20-\x7e]*$/.test(v);
  const entries = (v) => {
    if (
      !v ||
      typeof v !== "object" ||
      Array.isArray(v) ||
      Object.keys(v).length > 12
    )
      throw Error("Invalid source credentials.");
    return Object.entries(v);
  };
  if (value.headers)
    for (const [k, v] of entries(value.headers)) {
      if (
        !/^(?:x-[a-z0-9-]{1,48}|authorization|accept-language)$/i.test(k) ||
        /^(?:x-forwarded|x-real-ip|x-dockiln|x-goog|x-amz|x-vercel|x-http-method)/i.test(
          k,
        ) ||
        !safe(v)
      )
        throw Error("Unsupported source header.");
      out[k.toLowerCase()] = v;
    }
  if (value.basic) {
    const { username, password } = value.basic;
    if (
      out.authorization ||
      !safe(username) ||
      username.includes(":") ||
      !safe(password)
    )
      throw Error("Invalid Basic credentials.");
    out.authorization =
      "Basic " + Buffer.from(username + ":" + password).toString("base64");
  }
  if (value.cookies)
    out.cookie = entries(value.cookies)
      .map(([k, v]) => {
        if (
          !/^[\w-]{1,64}$/.test(k) ||
          !safe(v) ||
          !/^[-!#$%&'*+.\w:^|~]*$/.test(v)
        )
          throw Error("Invalid source cookie.");
        return k + "=" + v;
      })
      .join("; ");
  return out;
}
// The browser has no network. Its response catalogue is frozen before startup.
export async function materialize(input, headers, fetchPublic = publicRequest) {
  const origin = input.url && new URL(input.url).origin;
  const signal = AbortSignal.timeout(10500);
  const scope = { headers, credentialOrigin: origin, signal };
  const page =
    input.url &&
    (await fetchPublic(input.url, {
      ...scope,
      allowHttpErrors: input.allowHttpErrors,
    }));
  const html = page ? page.html : input.html;
  const base = page?.url || input.url || "https://document.invalid/";
  if (!input.externalAssets) return { html, base };
  const queue = new Set(),
    assets = [];
  function add(value, relative) {
    let u;
    try {
      u = validatePublicUrl(new URL(value, relative).href, true);
    } catch {
      return;
    }
    u.hash = "";
    if (u.hostname !== "document.invalid" && !queue.has(u.href)) {
      if (queue.size >= 16)
        throw Error("At most 16 external resources are supported.");
      queue.add(u.href);
    }
  }
  function css(value, relative) {
    for (const m of value.matchAll(
      /(?:url\(\s*["']?([^"')\s]+)|@import\s+["']([^"']+))/gi,
    ))
      add(m[1] || m[2], relative);
  }
  for (const url of input.assetUrls || []) add(url, base);
  const stack = [parse(html)];
  while (stack.length) {
    const n = stack.pop();
    stack.push(...(n.childNodes || []));
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a) => [a.name, a.value]),
    );
    if (["script", "img", "source"].includes(n.tagName) && attrs.src)
      add(attrs.src, base);
    if (
      n.tagName === "link" &&
      ["stylesheet", "preload"].includes(attrs.rel) &&
      attrs.href
    )
      add(attrs.href, base);
    if (n.tagName === "style")
      css(n.childNodes.map((t) => t.value || "").join(""), base);
    if (attrs.style) css(attrs.style, base);
  }
  let total = 0;
  for (const url of queue) {
    const asset = await fetchPublic(url, { ...scope, asset: true });
    total += asset.bytes.length;
    if (total > 768 * 1024) throw Error("External resources exceed 768 KiB.");
    if (asset.type === "text/css") css(asset.bytes.toString("utf8"), asset.url);
    assets.push({
      url,
      finalUrl: asset.url,
      type: asset.type,
      body: asset.bytes.toString("base64"),
    });
  }
  return { html, base, assets };
}
