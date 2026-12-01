// The configured branch is the identity issuer. Only immutable, verified subjects
// can own tenants. A matching legacy email requires separate ownership proof.
import {
  handleAuthProxyRequest,
  NEON_AUTH_SESSION_COOKIE_NAME,
} from "@neon/auth/server";
import {
  db,
  transaction,
  hash,
  id,
  now,
  passwordMatches,
  Problem,
} from "./db.mjs";

export const issuer = (process.env.NEON_AUTH_BASE_URL || "").replace(/\/$/, "");
const secret = process.env.NEON_AUTH_COOKIE_SECRET;
const origin = process.env.APP_ORIGIN;
const providers = (process.env.NEON_AUTH_PROVIDERS || "")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);
if (issuer) {
  for (const value of [issuer, origin]) {
    const url = new URL(value);
    const fixture =
      process.env.NODE_ENV === "test" && url.hostname === "127.0.0.1";
    if (
      (!fixture && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error("Use secure Neon Auth and application URLs.");
  }
  if (
    new URL(origin).origin !== origin ||
    !secret ||
    secret.length < 32 ||
    providers.some((p) => !["google", "github"].includes(p))
  )
    throw Error("Invalid managed authentication configuration.");
}
const actions = new Map([
  ["get-session", "GET"],
  ["sign-in/email", "POST"],
  ["sign-up/email", "POST"],
  ["sign-in/social", "POST"],
  ["sign-out", "POST"],
  ["send-verification-email", "POST"],
  ["request-password-reset", "POST"],
  ["reset-password", "POST"],
]);
const fields = {
  "sign-in/email": ["email", "password", "callbackURL", "rememberMe"],
  "sign-up/email": ["email", "password", "name", "callbackURL"],
  "sign-in/social": [
    "provider",
    "callbackURL",
    "errorCallbackURL",
    "newUserCallbackURL",
    "disableRedirect",
  ],
  "send-verification-email": ["email", "callbackURL"],
  "request-password-reset": ["email", "redirectTo"],
  "reset-password": ["token", "newPassword"],
  "sign-out": [],
};
export function managedCookie(req) {
  return (req.get("cookie") || "")
    .split(/;\s*/)
    .find((c) => c.startsWith(NEON_AUTH_SESSION_COOKIE_NAME + "="));
}
function sameOrigin(req) {
  if (
    req.get("sec-fetch-site") === "cross-site" ||
    (req.get("origin") && req.get("origin") !== origin)
  )
    throw new Problem(403, "Open this form on DocKiln to continue.");
}
async function upstream(req, res, path) {
  const url = new URL(origin);
  url.pathname = "/v1/managed/" + path;
  if (path === "get-session") {
    url.searchParams.set("disableCookieCache", "true");
    if (typeof req.query.neon_auth_session_verifier === "string") {
      const cookies = req.get("cookie") || "";
      if (
        !/(?:^|;\s*)__Secure-neon-auth\.session_chall(?:e|a)nge=/.test(cookies)
      )
        throw new Problem(
          401,
          "Your sign-in link could not be matched to this browser. Start sign-in again.",
        );
      url.searchParams.set(
        "neon_auth_session_verifier",
        req.query.neon_auth_session_verifier,
      );
    }
  }
  const headers = { origin, cookie: req.get("cookie") || "" };
  const init = { method: req.method, headers };
  if (req.method === "POST") {
    headers["content-type"] = "application/json";
    const data = Object.fromEntries(
      fields[path]
        .filter((name) => Object.hasOwn(req.body || {}, name))
        .map((name) => [name, req.body[name]]),
    );
    init.body = JSON.stringify(data);
  }
  const result = await handleAuthProxyRequest({
    request: new Request(url, init),
    path,
    baseUrl: issuer,
    cookieSecret: secret,
    sameSite: "lax",
  });
  for (const cookie of result.headers.getSetCookie())
    res.append("Set-Cookie", cookie);
  res.set("Cache-Control", "private, no-store").status(result.status);
  if (result.headers.has("content-type"))
    res.type(result.headers.get("content-type"));
  res.send(Buffer.from(await result.arrayBuffer()));
}
export async function verifiedUser(req) {
  const cookie = managedCookie(req);
  if (!issuer || !cookie) throw new Problem(401, "Sign in to continue.");
  // The provider must still recognize this session (including reset/revocation).
  // Only the opaque session cookie is sent. Client-side cache cookies are excluded.
  const response = await fetch(
    issuer + "/get-session?disableCookieCache=true",
    {
      headers: { cookie, origin },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);
  if (!response || response.status >= 500)
    throw new Problem(503, "Sign-in service unavailable. Try again shortly.");
  if (!response.ok)
    throw new Problem(401, "Your session has expired. Sign in again.");
  const { session, user } = (await response.json()) || {};
  if (
    !user ||
    typeof user.id !== "string" ||
    !user.id ||
    session?.userId !== user.id ||
    !(Date.parse(session.expiresAt) > now())
  )
    throw new Problem(401, "Your session has expired. Sign in again.");
  if (
    user.emailVerified !== true ||
    typeof user.email !== "string" ||
    !/^\S+@[^\s@]+\.\S+$/.test(user.email) ||
    user.email.length > 254
  )
    throw new Problem(
      403,
      "Verify your email address before opening your workspace.",
    );
  return { subject: user.id, email: user.email.trim().toLowerCase() };
}
export const mappedTenant = (subject) =>
  db
    .prepare(
      "SELECT tenant FROM managed_identities WHERE issuer=? AND subject=?",
    )
    .get(issuer, subject);

export function legacySessionToken(req) {
  return /(?:^|;\s*)dockiln=([\w-]{43})(?:;|$)/.exec(
    req.get("cookie") || "",
  )?.[1];
}
export async function browserIdentity(req) {
  if (issuer && managedCookie(req)) {
    const user = await verifiedUser(req);
    return await mappedTenant(user.subject);
  }
  const cookie = legacySessionToken(req);
  if (!cookie) return null;
  return db
    .prepare(
      `SELECT s.tenant FROM sessions s
    LEFT JOIN managed_identities m ON m.tenant=s.tenant
    WHERE s.hash=? AND s.expires>? AND m.tenant IS NULL`,
    )
    .get(hash(cookie), now());
}

async function provision(identity, proof) {
  const { subject, email } = identity;
  const existing = await db
    .prepare("SELECT id,password FROM tenants WHERE email=?")
    .get(email);
  let proved = false;
  if (
    proof !== undefined &&
    existing &&
    existing.password !== "!managed" &&
    typeof proof === "string" &&
    proof.length <= 128
  )
    proved = await passwordMatches(proof, existing.password);
  return transaction(async () => {
    const mapped = await mappedTenant(subject);
    if (mapped) return mapped;
    const owner = await db
      .prepare("SELECT id,password FROM tenants WHERE email=?")
      .get(email);
    const tenant = owner?.id || id();
    if (owner) {
      const bound = await db
        .prepare("SELECT 1 FROM managed_identities WHERE tenant=?")
        .get(tenant);
      if (bound)
        throw new Problem(
          403,
          "This workspace is already connected to another identity.",
        );
      if (
        !proved ||
        existing?.id !== tenant ||
        existing.password !== owner.password
      )
        throw new Problem(
          proof === undefined ? 409 : 403,
          "Enter the existing DocKiln workspace password to connect this account.",
        );
    } else {
      await db
        .prepare(
          "INSERT INTO tenants(id,email,password,created) VALUES(?,?,?,?)",
        )
        .run(tenant, email, "!managed", now());
    }
    await db
      .prepare(
        "INSERT INTO managed_identities(issuer,subject,tenant) VALUES(?,?,?)",
      )
      .run(issuer, subject, tenant);
    await db.prepare("DELETE FROM sessions WHERE tenant=?").run(tenant);
    return { tenant };
  });
}
export function managedRoutes(app, throttle) {
  app.get("/v1/auth/config", async (req, res) => {
    const config = {
      managed: Boolean(issuer),
      providers: issuer ? providers : [],
    };
    if (req.query.session === "1") {
      config.account = null;
      try {
        const identity = await browserIdentity(req);
        if (identity)
          config.account = await db
            .prepare("SELECT id,email FROM tenants WHERE id=?")
            .get(identity.tenant);
        else if (issuer && managedCookie(req)) config.connect = true;
      } catch (error) {
        if (!(error instanceof Problem) || error.status !== 401) throw error;
      }
    }
    res.set("Cache-Control", "private, no-store").json(config);
  });
  app.post("/v1/auth/logout", async (req, res, next) => {
    if (!issuer || !managedCookie(req) || req.get("authorization"))
      return next();
    sameOrigin(req);
    res.clearCookie("dockiln", {
      path: "/",
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== "false",
      sameSite: "lax",
    });
    await upstream(req, res, "sign-out");
  });
  app.post(
    [
      "/v1/managed/sign-up/email",
      "/v1/managed/request-password-reset",
      "/v1/managed/send-verification-email",
    ],
    throttle,
  );
  app.all("/v1/managed/*action", async (req, res) => {
    const path = req.params.action.join("/");
    if (!issuer || actions.get(path) !== req.method)
      throw new Problem(404, "Sign-in action unavailable.");
    if (path === "sign-in/social" && !providers.includes(req.body?.provider))
      throw new Problem(400, "Provider unavailable.");
    if (req.method === "POST") {
      sameOrigin(req);
      if (!req.is("application/json"))
        throw new Problem(415, "Use a JSON request.");
      if (["sign-up/email", "reset-password"].includes(path)) {
        const password =
          path === "reset-password"
            ? req.body?.newPassword
            : req.body?.password;
        if (
          typeof password !== "string" ||
          password.length < 12 ||
          password.length > 128
        )
          throw new Problem(422, "Use a password of 12–128 characters.");
      }
      for (const field of [
        "callbackURL",
        "errorCallbackURL",
        "newUserCallbackURL",
        "redirectTo",
      ]) {
        const value = req.body?.[field];
        if (
          value !== undefined &&
          ![
            origin + "/auth/callback",
            origin + "/auth/callback?error=cancelled",
            origin + "/reset-password",
          ].includes(value)
        )
          throw new Problem(400, "Unsupported return address.");
      }
    }
    await upstream(req, res, path);
  });
  app.post("/v1/auth/connect", throttle, async (req, res) => {
    sameOrigin(req);
    const { tenant } = await provision(
      await verifiedUser(req),
      req.body?.password,
    );
    res.clearCookie("dockiln", {
      path: "/",
      httpOnly: true,
      secure: process.env.COOKIE_SECURE !== "false",
      sameSite: "lax",
    });
    res
      .set("Cache-Control", "no-store")
      .json(
        await db.prepare("SELECT id,email FROM tenants WHERE id=?").get(tenant),
      );
  });
}
