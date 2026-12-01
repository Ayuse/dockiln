// Isolated Managed Better Auth transport fixture. No real provider calls.
import { randomUUID } from "node:crypto";

const upstream = new URL(process.env.NEON_AUTH_BASE_URL);
const original = globalThis.fetch;
const name = "__Secure-neon-auth.session_token";
const challenge = "__Secure-neon-auth.session_challenge";
const users = new Map();
const sessions = new Map();
const resets = new Set();
const cookie = (key, value) => key + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=None; Partitioned";
function account(email, password) {
  const timestamp = new Date().toISOString();
  return { id: randomUUID(), email, password, emailVerified: false, createdAt: timestamp, updatedAt: timestamp };
}
function signIn(user) {
  const token = randomUUID();
  const session = { id: randomUUID(), userId: user.id, createdAt: user.createdAt, updatedAt: user.updatedAt, expiresAt: new Date(Date.now() + 60000).toISOString() };
  sessions.set(token, { session, user });
  return Response.json({ user, session: { ...session, token } }, { headers: { "Set-Cookie": cookie(name, token) } });
}
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== upstream.origin) return original(input, options);
  const headers = new Headers(options?.headers);
  const cookies = new Map((headers.get("cookie") || "").split(/;\s*/).map((part) => part.split("=")));
  const token = cookies.get(name);
  const path = url.pathname.slice(upstream.pathname.length + 1);
  const body = options?.body ? JSON.parse(options.body) : {};
  if (path === "get-session") {
    if (url.searchParams.get("neon_auth_session_verifier") === "fixture-verifier" &&
        cookies.get(challenge) === "fixture-challenge") {
      return signIn({ ...account("oauth@example.test"), emailVerified: true });
    }
    if (token === "expired")
      return Response.json({ user: { ...account("expired@example.test"), emailVerified: true, id: "expired" },
        session: { userId: "expired", expiresAt: "2000-01-01T00:00:00Z" } });
    return Response.json(sessions.get(token) || null);
  }
  if (path === "sign-up/email") {
    const user = account(body.email, body.password);
    users.set(body.email, user);
    return Response.json({ user: { id: user.id, email: user.email, emailVerified: false } });
  }
  if (path === "send-verification-email") {
    const user = users.get(body.email);
    if (user) user.emailVerified = true;
    return Response.json({ status: true });
  }
  if (path === "sign-in/email") {
    const user = users.get(body.email);
    if (user?.password !== body.password)
      return Response.json({ message: "Invalid credentials" }, { status: 401 });
    if (!user.emailVerified)
      return Response.json({ code: "EMAIL_NOT_VERIFIED", message: "Email is not verified" }, { status: 403 });
    return signIn(user);
  }
  if (path === "sign-in/social") {
    if (body.callbackURL !== process.env.APP_ORIGIN + "/auth/complete" || body.idToken)
      return Response.json({ message: "Unsafe OAuth request" }, { status: 400 });
    return Response.json({ url: "https://example.test/consent", redirect: true },
      { headers: { "Set-Cookie": cookie(challenge, "fixture-challenge") } });
  }
  if (path === "request-password-reset") {
    if (body.redirectTo !== process.env.APP_ORIGIN + "/reset-password")
      return Response.json({ message: "Unsafe reset URL" }, { status: 400 });
    if (users.has(body.email)) resets.add(body.email);
    return Response.json({ status: true });
  }
  if (path === "reset-password") {
    if (!resets.delete(body.token))
      return Response.json({ message: "Invalid or expired token" }, { status: 400 });
    const user = users.get(body.token);
    user.password = body.newPassword;
    for (const [key, value] of sessions) {
      if (value.user.id === user.id) sessions.delete(key);
    }
    return Response.json({ status: true });
  }
  if (path === "sign-out") {
    sessions.delete(token);
    return Response.json({ success: true }, { headers: { "Set-Cookie": cookie(name, "") + "; Max-Age=0" } });
  }
  return new Response(null, { status: 404 });
};
