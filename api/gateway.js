// Vercel Node Function. Only this server-side module handles the origin secret.
import { isIP } from "node:net";
import { brandPublicHtml, isPublicContent } from "../brand-response.mjs";
export const maxDuration = 60;
export default {
  async fetch(request) {
    const raw = process.env.DOCKILN_API_ORIGIN,
      secret = process.env.GATEWAY_SECRET;
    if (!raw || !secret || secret.length < 32)
      return Response.json(
        { error: "API gateway is not configured." },
        { status: 503 },
      );
    const target = new URL(raw);
    if (
      (target.protocol !== "https:" &&
        !(
          process.env.NODE_ENV === "test" && target.hostname === "127.0.0.1"
        )) ||
      target.href !== target.origin + "/"
    )
      return new Response(null, { status: 503 });
    const incoming = new URL(request.url);
    const paths = incoming.searchParams.getAll("__dk_path");
    // Vercel may expose the original URL or the internal rewrite destination.
    // In either case only the fixed, configured Cloud Run origin is reachable.
    const path =
      incoming.pathname === "/api/gateway" && paths.length === 1
        ? "/" + paths[0]
        : incoming.pathname;
    if (
      !/^\/(?:v1\/|auth\/complete$|public\/|templates\/|tools\/|guides\/|compare\/|examples\/|(?:playground|integrations|pricing|contact|privacy|notices|health|openapi\.json|sitemap\.xml|robots\.txt)$)/.test(
        path,
      )
    )
      return new Response(null, { status: 404 });
    target.pathname = path;
    if (target.pathname !== path) return new Response(null, { status: 400 });
    incoming.searchParams.delete("__dk_path");
    target.search = incoming.search;
    const headers = new Headers();
    for (const name of [
      "authorization",
      "cookie",
      "content-type",
      "sec-fetch-site",
      "origin",
      "idempotency-key",
      "if-unmodified-since-version",
      "accept",
    ]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const ip = request.headers
      .get("x-vercel-forwarded-for")
      ?.split(",")[0]
      .trim();
    headers.set("x-dockiln-gateway", secret);
    if (isIP(ip || "")) headers.set("x-dockiln-client-ip", ip);
    try {
      const response = await fetch(target, {
        method: request.method,
        headers,
        body: request.body,
        duplex: "half",
        redirect: "manual",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(55000)]),
      });
      const outgoing = new Headers(response.headers);
      for (const name of [
        "content-length",
        "content-encoding",
        "connection",
        "transfer-encoding",
        "server",
        "via",
      ])
        outgoing.delete(name);
      outgoing.set("cache-control", "private, no-store");
      if (response.status === 200 && request.method === "GET" &&
          outgoing.get("content-type")?.startsWith("text/html") && isPublicContent(path)) {
        const original = await response.text();
        const branded = brandPublicHtml(path, original, process.env.APP_ORIGIN);
        if (branded !== original) outgoing.delete("etag");
        return new Response(branded, { status: response.status, headers: outgoing });
      }
      return new Response(response.body, {
        status: response.status,
        headers: outgoing,
      });
    } catch {
      return Response.json(
        { error: "Document service unavailable." },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }
  },
};
