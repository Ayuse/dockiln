import {
  extractNeonAuthCookies, handleAuthProxyRequest, resolveNeonAuthLogging,
  NEON_AUTH_SESSION_COOKIE_NAME, parseCookieValue, processAuthMiddleware,
} from "@neon/neon-js/auth/server";
import { db, id, now, Problem, transaction } from "./db.mjs";

const authUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, "");
const parsed = authUrl ? new URL(authUrl) : null;
if (parsed && (
  parsed.protocol !== "https:" ||
  !/\.neonauth\..+\.neon\.(tech|build)$/.test(parsed.hostname) ||
  !/^\/[\w-]+\/auth$/.test(parsed.pathname) ||
  parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash
)) throw Error("Set the branch's HTTPS Managed Better Auth base URL.");

const providers = [...new Set((process.env.NEON_AUTH_PROVIDERS || "")
  .split(",").map((provider) => provider.trim()).filter(Boolean))];
if (providers.some((provider) => !["google", "github"].includes(provider)))
  throw Error("Invalid Managed Better Auth provider.");
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
if (parsed && (!cookieSecret || cookieSecret.length < 32 || !process.env.APP_ORIGIN))
  throw Error("Set NEON_AUTH_COOKIE_SECRET and APP_ORIGIN for Managed Better Auth.");
export const managedAuth = parsed ? { providers } : null;
const settings = { baseUrl: authUrl, cookieSecret, sameSite: "lax", log: resolveNeonAuthLogging({ logLevel: "silent" }) };
const fieldsByEndpoint = new Map([
  ["get-session", []], ["sign-in/email", ["email", "password"]],
  ["sign-in/social", ["provider"]], ["sign-up/email", ["email", "name", "password"]],
  ["sign-out", []], ["send-verification-email", ["email"]],
  ["request-password-reset", ["email"]], ["reset-password", ["token", "newPassword"]],
]);

function authRequest(req, path, method = req.method, body) {
  const origin = new URL(process.env.APP_ORIGIN).origin;
  const headers = new Headers({
    origin,
    cookie: extractNeonAuthCookies(new Headers({ cookie: req.get("cookie") || "" })),
    "x-neon-auth-proxy": "express",
  });
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(origin + path, { method, headers, body, signal: AbortSignal.timeout(10000) });
}

export async function readNeonIdentity(req) {
  if (!managedAuth) return null;
  const request = authRequest(req, "/v1/neon/get-session", "GET");
  if (!parseCookieValue(request.headers.get("cookie") || "", NEON_AUTH_SESSION_COOKIE_NAME))
    return null;
  // Use the upstream session endpoint directly so sign-out and password-reset
  // revocation take effect on the next application request, without a local cache.
  const response = await fetch(authUrl + "/get-session", {
    headers: request.headers,
    redirect: "error",
    signal: request.signal,
  }).catch(() => null);
  if (!response || response.status >= 500) throw new Problem(503, "Sign-in service is unavailable. Try again.");
  if (!response.ok) return null;
  const { user, session } = (await response.json()) || {};
  if (
    !session || !(Date.parse(session.expiresAt) > now()) || user?.id !== session.userId ||
    user?.emailVerified !== true || user.banned === true ||
    typeof user.id !== "string" || !user.id || user.id.length > 128 ||
    typeof user.email !== "string" || !/^\S+@[^\s@]+\.[^\s@]+$/.test(user.email) ||
    user.email.length > 254
  ) return null;
  return { subject: user.id, email: user.email.toLowerCase() };
}

export async function proxyNeon(req, res, path) {
  const fields = fieldsByEndpoint.get(path);
  if (!managedAuth || !fields ||
      req.method !== (path === "get-session" ? "GET" : "POST"))
    throw new Problem(404, "Authentication endpoint not found.");
  const body = Object.fromEntries(fields.map((field) => [field, req.body?.[field]]));
  const origin = new URL(process.env.APP_ORIGIN).origin;
  if (path === "sign-in/social") {
    if (!providers.includes(body.provider))
      throw new Problem(422, "This sign-in provider is unavailable.");
    body.callbackURL = origin + "/auth/complete";
    body.newUserCallbackURL = body.callbackURL;
    body.errorCallbackURL = origin + "/login?oauth=error";
    body.disableRedirect = false;
  }
  if (["sign-up/email", "sign-in/email", "send-verification-email"].includes(path))
    body.callbackURL = origin + "/auth/complete";
  if (path === "request-password-reset") body.redirectTo = origin + "/reset-password";
  if (path === "reset-password" || path === "sign-up/email") {
    const password = path === "sign-up/email" ? body.password : body.newPassword;
    if (typeof password !== "string" || password.length < 12 || password.length > 128)
      throw new Problem(422, "Use a password of 12–128 characters.");
  }
  const result = await handleAuthProxyRequest({
    ...settings,
    request: authRequest(req, "/v1/neon/" + path, req.method,
      req.method === "POST" ? JSON.stringify(body) : undefined),
    path,
  });
  for (const cookie of result.headers.getSetCookie()) res.append("Set-Cookie", cookie.replace(/;\s*Domain=[^;]+/gi, ""));
  res.set("Cache-Control", "no-store");
  try {
    const data = await result.json();
    // The browser uses HttpOnly cookies. It does not need reusable tokens in JSON.
    if (data) {
      delete data.token;
      if (data.session) delete data.session.token;
    }
    res.status(result.status).json(data);
  } catch {
    res.status(result.ok ? 502 : result.status).json({ message: "Sign-in service returned an unexpected response." });
  }
}

export async function finishNeonCallback(req, res) {
  if (!managedAuth) return res.redirect(303, "/login");
  const result = await processAuthMiddleware({
    ...settings,
    request: authRequest(req, req.originalUrl),
    pathname: "/auth/complete",
    skipRoutes: ["/auth/complete"],
    loginUrl: "/login",
  });
  for (const cookie of result.cookies || []) res.append("Set-Cookie", cookie.replace(/;\s*Domain=[^;]+/gi, ""));
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  res.redirect(303, result.action === "redirect_oauth" || !Object.keys(req.query).length
    ? "/auth/callback"
    : "/login?oauth=error");
}

export async function neonMembership(subject, issuer = authUrl) {
  return db.prepare("SELECT tenant FROM workspace_identities WHERE issuer=? AND subject=?")
    .get(issuer, subject);
}

export async function enrollNeon(identity, { provenTenant, fallbackHash, issuer = authUrl } = {}) {
  return transaction(async () => {
    const existing = await neonMembership(identity.subject, issuer);
    if (existing) {
      if (provenTenant && existing.tenant !== provenTenant)
        throw new Problem(409, "This sign-in is already linked to a different workspace.");
      return existing;
    }
    const byEmail = await db.prepare("SELECT id FROM tenants WHERE email=?").get(identity.email);
    if (byEmail && byEmail.id !== provenTenant)
      throw new Problem(409, "This email has an existing workspace. Enter your original DocKiln password to link it.");
    if (provenTenant && !byEmail)
      throw new Problem(401, "The original workspace could not be verified.");
    const tenant = byEmail?.id || id();
    if (await db.prepare("SELECT tenant FROM workspace_identities WHERE tenant=?").get(tenant))
      throw new Problem(409, "This workspace already has a linked sign-in.");
    if (!byEmail)
      await db.prepare("INSERT INTO tenants(id,email,password,created) VALUES(?,?,?,?)")
        .run(tenant, identity.email, fallbackHash, now());
    await db.prepare("INSERT INTO workspace_identities(issuer,subject,tenant) VALUES(?,?,?)")
      .run(issuer, identity.subject, tenant);
    if (byEmail)
      await db.prepare("DELETE FROM sessions WHERE tenant=?").run(tenant);
    return { tenant };
  });
}
