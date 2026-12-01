import { lookup } from "node:dns/promises";
import https from "node:https";
import http from "node:http";
import ipaddr from "ipaddr.js";

export function validatePublicUrl(input, httpsOnly = false) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Enter a valid public URL.");
  }
  const allowed = httpsOnly ? ["https:"] : ["https:", "http:"];
  if (
    !allowed.includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    input.length > 2048
  ) {
    throw new Error(
      "Use a public " +
        (httpsOnly ? "HTTPS" : "HTTP or HTTPS") +
        " URL on its default port.",
    );
  }
  return url;
}

export function publicAddress(address) {
  const ip = ipaddr.process(address);
  if (ip.range() !== "unicast") return false;
  if (ip.kind() === "ipv6")
    return (
      ip.match(ipaddr.parse("2000::"), 3) &&
      !ip.match(ipaddr.parse("2001::"), 23) &&
      !ip.match(ipaddr.parse("3fff::"), 20)
    );
  return !["192.0.0.0/24", "192.88.99.0/24", "198.18.0.0/15"].some((cidr) =>
    ip.match(ipaddr.parseCIDR(cidr)),
  );
}

export async function publicRequest(input, options = {}, resolveHost = lookup) {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(7500)])
    : AbortSignal.timeout(7500);
  let url = validatePublicUrl(input, options.httpsOnly);
  let credentials =
    !options.credentialOrigin || options.credentialOrigin === url.origin;
  for (let step = 0; step < 4; step++) {
    signal.throwIfAborted();
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await Promise.race([
      resolveHost(host, { all: true }),
      new Promise((_, reject) =>
        signal.addEventListener(
          "abort",
          () => reject(new Error("Public request timed out.")),
          { once: true },
        ),
      ),
    ]);
    if (
      !addresses.length ||
      addresses.some(({ address }) => !publicAddress(address))
    ) {
      throw new Error("The host must resolve exclusively to public addresses.");
    }
    const pinned = addresses[0];
    const result = await new Promise((resolve, reject) => {
      const request = (url.protocol === "https:" ? https : http).request(
        url,
        {
          agent: false,
          signal,
          family: pinned.family,
          autoSelectFamily: false,
          lookup: (_, settings, callback) =>
            settings.all
              ? callback(null, [pinned])
              : callback(null, pinned.address, pinned.family),
          method: options.body ? "POST" : "GET",
          headers: {
            "user-agent": "DocKiln/1.0",
            accept: "text/html, application/xhtml+xml",
            ...(credentials ? options.headers : {}),
          },
        },
        (response) => {
          const status = response.statusCode;
          if (
            options.body ||
            (status !== 200 && !(options.allowHttpErrors && status >= 400))
          ) {
            response.destroy();
            resolve({ status, location: response.headers.location });
            return;
          }
          const type = String(response.headers["content-type"] || "")
            .split(";")[0]
            .toLowerCase()
            .trim();
          const supported = options.asset
            ? /^(?:text\/(?:css|javascript|plain)|application\/(?:javascript|json|x-javascript|font-woff)|font\/(?:woff2?|ttf|otf)|image\/(?:png|jpeg|webp|gif|svg\+xml))$/.test(
                type,
              )
            : ["text/html", "application/xhtml+xml"].includes(type);
          if (!supported) {
            response.destroy();
            reject(Error("Unsupported public resource content type."));
            return;
          }
          const chunks = [];
          let size = 0;
          response.on("error", reject);
          response.on("data", (chunk) => {
            size += chunk.length;
            if (size > 512 * 1024)
              response.destroy(new Error("The public page exceeds 512 KiB."));
            else chunks.push(chunk);
          });
          response.on("end", () =>
            resolve({
              status,
              url: url.href,
              ...(options.asset
                ? { type, bytes: Buffer.concat(chunks) }
                : { html: Buffer.concat(chunks).toString("utf8") }),
            }),
          );
        },
      );
      request.on("error", reject);
      request.end(options.body);
    });
    if (options.body || result.status === 200 || result.html !== undefined)
      return result;
    if (![301, 302, 303, 307, 308].includes(result.status) || !result.location)
      throw new Error("The public page returned HTTP " + result.status + ".");
    const next = validatePublicUrl(new URL(result.location, url).href);
    if (url.protocol === "https:" && next.protocol !== "https:")
      throw new Error("HTTPS redirects must stay on HTTPS.");
    if (next.origin !== url.origin) credentials = false;
    url = next;
  }
  throw new Error("The public page returned too many redirects.");
}
