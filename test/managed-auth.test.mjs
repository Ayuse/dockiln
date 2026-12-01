// Real Better Auth email/session lifecycle. Inbox, provider and tenants are local.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { toNodeHandler } from "better-auth/node";
import puppeteer from "puppeteer-core";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
const stop = (server) => new Promise((resolve) => server.close(resolve));
test(
  "managed browser lifecycle, verification, secure legacy migration and independent API keys",
  { timeout: 100000 },
  async (t) => {
    const databaseURL = process.env.DOCKILN_AUTH_TEST_DATABASE_URL || "";
    if (databaseURL) {
      const url = new URL(databaseURL);
      assert.equal(url.hostname, "127.0.0.1");
      assert.equal(url.pathname, "/dockiln_auth_fixture");
    }
    const directory = await mkdtemp(tmpdir() + "/dk-managed-");
    const reserved = createServer();
    const origin = await listen(reserved);
    await stop(reserved);
    const mail = new Map();
    const tables = { user: [], session: [], account: [], verification: [] };
    let handler, app, browser;
    // The Neon-hosted extension exchanges a single-use browser challenge on get-session.
    // Model that handoff only. The subsequent get-session still hits real Better Auth.
    let callbackFixture;
    const provider = createServer((req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (!url.searchParams.has("neon_auth_session_verifier"))
        return handler(req, res);
      if (
        !callbackFixture ||
        url.searchParams.get("neon_auth_session_verifier") !==
          callbackFixture.verifier ||
        !(req.headers.cookie || "")
          .split(/;\s*/)
          .includes(
            "__Secure-neon-auth.session_challenge=" + callbackFixture.challenge,
          )
      ) {
        res.writeHead(401, { "content-type": "application/json" });
        return res.end('{"message":"Invalid sign-in link"}');
      }
      const fixture = callbackFixture;
      callbackFixture = undefined;
      res.writeHead(200, {
        "content-type": "application/json",
        "set-cookie": [
          ...fixture.setCookies,
          "__Secure-neon-auth.session_challenge=; Max-Age=0; HttpOnly; Secure; Path=/",
        ],
      });
      res.end(JSON.stringify(fixture.session));
    });
    const baseURL = await listen(provider);
    const config = {
      database: memoryAdapter(tables),
      baseURL,
      basePath: "/auth",
      trustedOrigins: [origin],
      secret: randomBytes(32).toString("hex"),
      advanced: { cookiePrefix: "neon-auth", useSecureCookies: true },
      emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, token, url }) =>
          mail.set("reset:" + user.email, { token, url }),
      },
      emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: false,
        sendVerificationEmail: async ({ user, url }) =>
          mail.set("verify:" + user.email, { url }),
      },
      socialProviders: {
        github: { clientId: "fixture-client", clientSecret: "fixture-secret" },
        google: { clientId: "fixture-client", clientSecret: "fixture-secret" },
      },
      rateLimit: { enabled: false },
    };
    handler = toNodeHandler(betterAuth(config));
    async function start(managed) {
      app = spawn(process.execPath, ["server.mjs"], {
        env: {
          ...process.env,
          DATA_DIR: directory,
          DATABASE_URL: databaseURL,
          DB_AUTO_MIGRATE: "true",
          HOST: "127.0.0.1",
          PORT: new URL(origin).port,
          APP_ORIGIN: origin,
          COOKIE_SECURE: "false",
          NODE_ENV: "test",
          NEON_AUTH_BASE_URL: managed ? baseURL + "/auth" : "",
          NEON_AUTH_PROVIDERS: managed ? "google,github" : "",
          NEON_AUTH_COOKIE_SECRET: randomBytes(32).toString("hex"),
        },
        stdio: "ignore",
      });
      for (let i = 0; i < 100; i++) {
        if (
          await fetch(origin + "/health").then(
            (r) => r.ok,
            () => false,
          )
        )
          return;
        await wait(60);
      }
      throw Error("Fixture API did not start");
    }
    const call = (path, method = "GET", body, cookie = "", extra = {}) =>
      fetch(origin + path, {
        method,
        headers: {
          "content-type": "application/json",
          origin,
          cookie,
          ...extra,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    async function endApp() {
      if (app && app.exitCode === null && !app.signalCode) {
        const done = once(app, "exit");
        app.kill();
        await done;
      }
    }
    t.after(async () => {
      await browser?.close();
      await endApp();
      await stop(provider);
      await rm(directory, { recursive: true, force: true });
    });
    const email = "owner@example.test",
      legacyPassword = "existing workspace pass",
      password = "managed fixture password";
    await start(false);
    const old = await call("/v1/auth/register", "POST", {
      email,
      password: legacyPassword,
    });
    assert.equal(old.status, 201);
    const legacy = old.headers.getSetCookie()[0].split(";")[0],
      tenant = (await old.json()).id;
    const { secret: key } = await (
      await call("/v1/keys", "POST", { name: "survives migration" }, legacy)
    ).json();
    await endApp();
    await start(true);
    const configReply = await (await call("/v1/auth/config")).json();
    assert.deepEqual(configReply, {
      managed: true,
      providers: ["google", "github"],
    });
    assert.equal(
      (await call("/v1/account", "GET", undefined, legacy)).status,
      200,
    );
    assert.equal(
      (await call("/v1/auth/register", "POST", { email, password })).status,
      409,
    );
    const callbackURL = origin + "/auth/callback";
    const managed = (action, body, cookie) =>
      call("/v1/managed/" + action, "POST", body, cookie);
    for (const p of ["github", "google"]) {
      const r = await managed("sign-in/social", {
        provider: p,
        callbackURL,
        disableRedirect: true,
      });
      assert.equal(r.status, 200);
      const url = new URL((await r.json()).url);
      assert.equal(
        url.hostname,
        p === "github" ? "github.com" : "accounts.google.com",
      );
      assert.equal(
        url.searchParams.get("redirect_uri"),
        baseURL + "/auth/callback/" + p,
      );
    }
    assert.equal(
      (await managed("sign-in/social", { provider: "discord", callbackURL }))
        .status,
      400,
    );
    assert.equal(
      (
        await managed("sign-in/email", {
          email,
          password,
          callbackURL: "https://invalid.example/",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          "/v1/managed/sign-in/email",
          "POST",
          { email, password },
          "",
          { origin: "https://invalid.example" },
        )
      ).status,
      403,
    );
    // The actual browser client submits sign-up, resend, email login and ownership proof.
    browser = await puppeteer.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/auth/callback?error=cancelled");
    await page.waitForSelector('[role="alert"]');
    await page.goto(origin + "/register");
    await page.waitForSelector("[name=name]");
    for (const [name, value] of Object.entries({
      name: "Fixture owner",
      email,
      password,
    }))
      await page.type("[name=" + name + "]", value);
    await page.click(".auth-submit");
    await page.waitForFunction(() => location.pathname === "/verify-email");
    assert.ok(mail.has("verify:" + email));
    assert.equal(
      (await managed("sign-in/email", { email, password })).status,
      403,
    );
    mail.delete("verify:" + email);
    await page.click(".auth-submit");
    await page.waitForSelector('[role="status"]');
    const verification = await fetch(mail.get("verify:" + email).url, {
      redirect: "manual",
    });
    assert.ok([200, 302].includes(verification.status));
    await page.goto(origin + "/login");
    await page.waitForSelector("[name=email]");
    await page.type("[name=email]", email);
    await page.type("[name=password]", password);
    await page.click(".auth-submit");
    await page.waitForFunction(
      () =>
        document.querySelector("h1")?.textContent ===
        "Connect your existing workspace",
    );
    await page.type("[name=password]", "wrong workspace proof");
    await page.click(".auth-submit");
    await page.waitForSelector('[role="alert"]');
    await page.$eval("[name=password]", (e) => (e.value = ""));
    await page.type("[name=password]", legacyPassword);
    await page.click(".auth-submit");
    await page.waitForSelector(".desk");
    await page.reload();
    await page.waitForSelector(".desk");
    const cookies = (await page.cookies())
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const account = await (
      await call("/v1/account", "GET", undefined, cookies)
    ).json();
    assert.equal(account.id, tenant);
    assert.equal(
      (await call("/v1/account", "GET", undefined, legacy)).status,
      401,
    );
    assert.equal(
      (
        await call("/v1/auth/login", "POST", {
          email,
          password: legacyPassword,
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await call("/v1/keys", "GET", undefined, "", {
          authorization: "Bearer " + key,
        })
      ).status,
      403,
    );
    const keyAccount = await (
      await call("/v1/account", "GET", undefined, cookies, {
        authorization: "Bearer " + key,
      })
    ).json();
    assert.equal(keyAccount.id, tenant);
    // Multiple connect retries produce exactly one binding. Another verified subject
    // must not claim this workspace, including after a provider-side email change.
    for (const r of await Promise.all(
      [1, 2].map(() => call("/v1/auth/connect", "POST", {}, cookies)),
    ))
      assert.equal((await r.json()).id, tenant);
    const otherEmail = "second@example.test";
    await managed("sign-up/email", {
      name: "Other user",
      email: otherEmail,
      password,
      callbackURL,
    });
    await fetch(mail.get("verify:" + otherEmail).url, { redirect: "manual" });
    const otherSignIn = await managed("sign-in/email", {
      email: otherEmail,
      password,
    });
    const other = otherSignIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const verifier = randomBytes(18).toString("hex"),
      challenge = randomBytes(18).toString("hex");
    callbackFixture = {
      verifier,
      challenge,
      setCookies: otherSignIn.headers.getSetCookie(),
      session: await (
        await call("/v1/managed/get-session", "GET", undefined, other)
      ).json(),
    };
    assert.equal(
      (
        await call(
          "/v1/managed/get-session?neon_auth_session_verifier=" + verifier,
        )
      ).status,
      401,
    );
    const otherUser = tables.user.find((u) => u.email === otherEmail);
    otherUser.emailVerified = false;
    assert.equal(
      (await call("/v1/auth/connect", "POST", {}, other)).status,
      403,
    );
    otherUser.emailVerified = true;
    otherUser.email = email;
    assert.equal(
      (
        await call(
          "/v1/auth/connect",
          "POST",
          { password: legacyPassword },
          other,
        )
      ).status,
      403,
    );
    otherUser.email = otherEmail;
    const identities = await Promise.all(
      [1, 2].map(() =>
        call("/v1/auth/connect", "POST", {}, other).then((r) => r.json()),
      ),
    );
    assert.equal(identities[0].id, identities[1].id);
    assert.notEqual(identities[0].id, tenant);
    assert.ok(identities[0].id);
    const callbackContext = await browser.createBrowserContext();
    const callbackPage = await callbackContext.newPage();
    await callbackContext.setCookie({
      name: "__Secure-neon-auth.session_challenge",
      value: challenge,
      domain: "127.0.0.1",
      path: "/",
      secure: true,
      httpOnly: true,
    });
    await callbackPage.goto(
      callbackURL + "?neon_auth_session_verifier=" + verifier,
    );
    await callbackPage.waitForSelector(".desk", { timeout: 8000 });
    assert.equal(new URL(callbackPage.url()).pathname, "/app");
    await callbackContext.close();
    assert.equal(callbackFixture, undefined);
    assert.equal(
      (
        await call(
          "/v1/managed/get-session?neon_auth_session_verifier=" + verifier,
          "GET",
          undefined,
          "__Secure-neon-auth.session_challenge=" + challenge,
        )
      ).status,
      401,
    );
    assert.deepEqual(
      await (await call("/v1/keys", "GET", undefined, other)).json(),
      [],
    );
    assert.equal(
      (await call("/v1/auth/logout", "POST", {}, other)).status,
      200,
    );
    assert.equal(
      (await call("/v1/account", "GET", undefined, other)).status,
      401,
    );
    await page.goto(origin + "/forgot-password");
    await page.waitForSelector("[name=email]");
    await page.type("[name=email]", email);
    await page.click(".auth-submit");
    await page.waitForSelector('[role="status"]');
    const expired = mail.get("reset:" + email).token;
    for (const v of tables.verification)
      v.expiresAt = new Date(Date.now() - 1000);
    assert.equal(
      (
        await managed("reset-password", {
          token: expired,
          newPassword: "another fixture password",
        })
      ).ok,
      false,
    );
    await managed("request-password-reset", {
      email,
      redirectTo: origin + "/reset-password",
    });
    const { token, url } = mail.get("reset:" + email);
    const resetLink = await fetch(url, { redirect: "manual" });
    await page.goto(resetLink.headers.get("location"));
    await page.waitForSelector("[name=password]");
    const newPassword = "new fixture password 123";
    await page.type("[name=password]", newPassword);
    await page.click(".auth-submit");
    await page.waitForFunction(() => location.search === "?reset=complete");
    assert.equal(
      (await managed("reset-password", { token, newPassword })).ok,
      false,
    );
    assert.equal(
      (await call("/v1/account", "GET", undefined, cookies)).status,
      401,
    );
    assert.equal(
      (await managed("sign-in/email", { email, password })).ok,
      false,
    );
    const signed = await managed("sign-in/email", {
      email,
      password: newPassword,
    });
    const latest = signed.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    assert.equal(
      (await call("/v1/account", "GET", undefined, latest)).status,
      200,
    );
    for (const row of tables.session)
      row.expiresAt = new Date(Date.now() - 1000);
    assert.equal(
      (await call("/v1/account", "GET", undefined, latest)).status,
      401,
    );
    assert.equal(
      (
        await call("/v1/account", "GET", undefined, "", {
          authorization: "Bearer " + key,
        })
      ).status,
      200,
    );
    assert.deepEqual(errors, []);
    if (process.env.CAPTURE_MANAGED) {
      const dir = process.env.CAPTURE_MANAGED;
      await mkdir(dir, { recursive: true });
      for (const width of [390, 768, 1440])
        for (const theme of ["light", "dark"]) {
          await page.setViewport({ width, height: width === 390 ? 844 : 900 });
          await page.goto(origin + "/login");
          await page.waitForSelector(".managed-form");
          await page.evaluate(async (theme) => {
            document.documentElement.dataset.theme = theme;
            await document.fonts.ready;
          }, theme);
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          await page.screenshot({
            path: dir + "/login-" + width + "-" + theme + ".webp",
            quality: 84,
          });
        }
    }
  },
);
