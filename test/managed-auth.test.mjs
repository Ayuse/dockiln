import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";

test("managed sessions, proof of ownership, OAuth callback and password reset integration", async () => {
  const dir = await mkdtemp(tmpdir() + "/dockiln-neon-");
  const reserve = createServer().listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const env = {
    ...process.env, DATA_DIR: dir, PORT: String(port), APP_ORIGIN: origin,
    NEON_AUTH_BASE_URL: "https://ep-local.neonauth.test.aws.neon.tech/neondb/auth",
    NEON_AUTH_COOKIE_SECRET: "isolated test cookie secret for fixtures only",
    NEON_AUTH_PROVIDERS: "google",
    GATEWAY_SECRET: "isolated test gateway secret for fixtures only",
  };
  const legacy = "legacy@example.test";
  const originalPassword = "Original fixture password";
  const newPassword = "Different fixture password";
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { db, passwordHash, hash } from "./db.mjs";
    await db.prepare("INSERT INTO tenants VALUES(?,?,?,?)").run("legacy-id", "${legacy}", await passwordHash("${originalPassword}"), Date.now());
    await db.prepare("INSERT INTO keys(id,tenant,name,hash,created) VALUES(?,?,?,?,?)").run("key-id","legacy-id","Fixture",hash("dk_" + "k".repeat(43)),Date.now());
    await db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(hash("s".repeat(43)),"legacy-id",Date.now()+60000);
    await db.close();
  `], { env, stdio: "ignore" });
  const child = spawn(process.execPath, ["--import", "./fixtures/neon-auth.mjs", "server.mjs"], { env, stdio: "inherit" });
  let address = "192.0.2.5";
  const call = (path, body, cookie = "", extra = {}) => fetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { origin, cookie, "content-type": "application/json",
      "x-dockiln-gateway": env.GATEWAY_SECRET, "x-dockiln-client-ip": address, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const neon = (path, body, cookie, extra) => call("/v1/neon/" + path, body, cookie, extra);
  const cookieFrom = (response, name = "session_token") => {
    const cookie = response.headers.getSetCookie().find((value) => value.includes("." + name + "="));
    assert.ok(cookie, "expected secure provider cookie");
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.doesNotMatch(cookie, /Partitioned/i);
    return cookie.split(";")[0];
  };
  try {
    for (let i = 0; i < 60; i++) {
      if (await call("/health").then(r => r.ok, () => false)) break;
      await wait(100);
    }
    assert.deepEqual(await (await call("/v1/auth/config")).json(), { managed: { providers: ["google"] } });
    assert.equal((await call("/v1/account", undefined, "dockiln=" + "s".repeat(43))).status, 200);
    assert.equal((await call("/v1/auth/register", { email: legacy, password: originalPassword })).status, 410);
    assert.equal((await neon("sign-in/social", { provider: "github" })).status, 422);
    assert.equal((await neon("sign-in/social", { provider: "google" }, "", { origin: "https://untrusted.test" })).status, 403);
    const social = await neon("sign-in/social", { provider: "google", idToken: "ignored", callbackURL: "https://untrusted.test" });
    assert.equal(social.status, 200);
    const callback = await call("/auth/complete?neon_auth_session_verifier=fixture-verifier", undefined, cookieFrom(social, "session_challenge"));
    assert.equal(callback.headers.get("location"), "/auth/callback");
    const oauth = cookieFrom(callback);
    const concurrent = await Promise.all([call("/v1/auth/enroll", {}, oauth), call("/v1/auth/enroll", {}, oauth)]);
    const ids = await Promise.all(concurrent.map(async (r) => (await r.json()).id));
    assert.ok(ids[0]);
    assert.equal(ids[0], ids[1]);
    assert.equal((await call("/auth/complete?error=access_denied")).headers.get("location"), "/login?oauth=error");
    assert.equal((await call("/v1/account", undefined, "__Secure-neon-auth.session_token=expired")).status, 401);
    assert.equal((await call("/v1/auth/enroll", { email: legacy, subject: "forged" })).status, 401);

    const credentials = { email: legacy, password: newPassword };
    assert.equal((await neon("sign-up/email", credentials)).status, 200);
    assert.equal((await neon("sign-in/email", credentials)).status, 403);
    // The transport fixture treats resend as the simulated click on a delivered link.
    assert.equal((await neon("send-verification-email", { email: legacy })).status, 200);
    const signedIn = await neon("sign-in/email", credentials);
    const managed = cookieFrom(signedIn);
    assert.equal((await signedIn.json()).session.token, undefined);
    assert.equal((await call("/v1/account", undefined, managed)).status, 401);
    assert.equal((await call("/v1/auth/enroll", {}, managed)).status, 409);
    assert.equal((await call("/v1/auth/enroll", { password: newPassword }, managed)).status, 401);
    assert.equal((await call("/v1/auth/enroll", { password: originalPassword }, managed)
      .then(r => r.json())).id, "legacy-id");
    assert.equal((await call("/v1/account", undefined, "dockiln=" + "s".repeat(43))).status, 401);
    const api = { authorization: "Bearer dk_" + "k".repeat(43) };
    assert.equal((await call("/v1/account", undefined, oauth, api).then(r => r.json())).id, "legacy-id");
    assert.equal((await call("/v1/keys", { name: "Forbidden" }, managed, api)).status, 403);
    assert.equal((await call("/v1/account", undefined, managed).then(r => r.json())).id, "legacy-id");
    address = "192.0.2.6";
    assert.equal((await neon("request-password-reset", { email: legacy })).status, 200);
    const reset = (token) => neon("reset-password", { token, newPassword: originalPassword });
    assert.equal((await reset("expired")).status, 400);
    assert.equal((await reset(legacy)).status, 200);
    assert.equal((await reset(legacy)).status, 400);
    assert.equal((await call("/v1/account", undefined, managed)).status, 401);
    assert.equal((await call("/v1/auth/logout", {}, oauth)).status, 200);
    assert.equal((await call("/v1/account", undefined, oauth)).status, 401);
  } finally {
    const exited = once(child, "exit");
    child.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  }
});
