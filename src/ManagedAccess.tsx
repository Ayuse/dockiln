import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createAuthClient } from "@neon/neon-js/auth";
import { BetterAuthReactAdapter } from "@neon/neon-js/auth/react/adapters";
import { AuthStory, AuthUtility } from "./AuthLayout";

type Provider = "google" | "github";
export type ManagedConfig = { managed: { providers: Provider[] } | null };

let client: ReturnType<typeof createClient> | undefined;
function createClient() {
  return createAuthClient(location.origin + "/v1/neon", { adapter: BetterAuthReactAdapter() });
}
function auth() {
  client ??= createClient();
  return client;
}
const failureText = (failure: unknown) => failure instanceof Error ? failure.message : "Sign-in service unavailable.";

async function enroll(password?: string) {
  const response = await fetch("/v1/auth/enroll", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (response.status === 409 && password === undefined) return "link";
  if (response.status === 401 && password === undefined) return "unverified";
  if (!response.ok) throw Error((await response.json().catch(() => null))?.error || "Could not open your workspace.");
  return "ready";
}

export default function ManagedAccess({ providers }: { providers: Provider[] }) {
  const path = location.pathname;
  const params = new URLSearchParams(location.search);
  const callback = path === "/auth/callback";
  const [screen, setScreen] = useState(
    callback ? "callback" : path === "/register" || params.get("mode") === "register" ? "register" :
    path === "/forgot-password" ? "forgot" : path === "/reset-password" ? "reset" : "login",
  );
  const [busy, setBusy] = useState(callback);
  const [email, setEmail] = useState("");
  const [error, setError] = useState(params.has("oauth") ? "Sign-in was cancelled or could not be completed. Try again." : "");
  const [notice, setNotice] = useState("");
  const [legacy, setLegacy] = useState(false);
  const [resetToken] = useState(() => params.get("token"));

  async function openWorkspace(password?: string) {
    const outcome = await enroll(password);
    if (outcome === "ready") location.replace("/app");
    else if (outcome === "link") setScreen("link");
    else {
      setNotice("Verify your email before opening a workspace, then sign in.");
      setScreen("login");
    }
  }
  useEffect(() => {
    if (!callback) return;
    openWorkspace().catch((failure) => {
      setError(failureText(failure));
      setScreen("login");
    }).finally(() => setBusy(false));
  }, [callback]);

  const callbackURL = location.origin + "/auth/complete";
  async function run(action: () => Promise<void>) {
    setError("");
    setNotice("");
    setBusy(true);
    try { await action(); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") || "");
    await run(async () => {
      if (screen === "link") return openWorkspace(password);
      if (screen === "forgot") {
        const { error } = await auth().requestPasswordReset({ email, redirectTo: location.origin + "/reset-password" });
        if (error) throw Error(error.message);
        setNotice("If the email is registered, a reset link will arrive shortly.");
      } else if (screen === "reset") {
        if (!resetToken) throw Error("This reset link is missing or expired. Request a new one.");
        const { error } = await auth().resetPassword({ token: resetToken, newPassword: password });
        if (error) throw Error(error.message);
        location.replace("/login?reset=success");
      } else if (screen === "register") {
        const { error } = await auth().signUp.email({ email, password, name: email.split("@")[0], callbackURL });
        if (error) throw Error(error.message);
        setScreen("verify");
        setNotice("Check your inbox for a verification link.");
      } else if (legacy) {
        const r = await fetch("/v1/auth/login", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        if (!r.ok) throw Error((await r.json().catch(() => null))?.error || "Sign-in failed.");
        location.replace("/app");
      } else {
        const { error } = await auth().signIn.email({ email, password, callbackURL });
        if (error?.code === "EMAIL_NOT_VERIFIED") {
          setScreen("verify");
          setNotice("Verify your email before signing in.");
        } else if (error) throw Error(error.message);
        else await openWorkspace();
      }
    });
  }

  const headings: Record<string, string> = {
    login: "Welcome back", register: "Create your workspace", forgot: "Reset your password",
    reset: "Choose a new password", verify: "Verify your email",
    link: "Link your existing workspace", callback: "Completing sign-in…",
  };
  const showEmail = ["login", "register", "forgot"].includes(screen);
  const showPassword = ["login", "register", "reset", "link"].includes(screen);
  return (
    <main className="auth-shell">
      <AuthStory />
      <section className="auth-side" aria-labelledby="auth-title">
        <AuthUtility />
        <form className="auth-form" onSubmit={submit} aria-busy={busy}>
          <h1 id="auth-title">{headings[screen]}</h1>
          {screen === "link" && <p>Enter the original DocKiln password to keep your templates, documents and API keys in the same workspace.</p>}
          {screen === "login" && params.get("reset") === "success" && <p role="status">Password updated. Sign in with your new password.</p>}
          {notice && <p role="status">{notice}</p>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          {showEmail && <><label htmlFor="managed-email">Email</label>
            <input id="managed-email" type="email" autoComplete="email" value={email} required
              maxLength={254} onChange={(event) => setEmail(event.target.value)} /></>}
          {showPassword && <><label htmlFor="managed-password">Password</label>
            <input key={screen} id="managed-password" name="password" type="password" required
              minLength={12} maxLength={128}
              autoComplete={screen === "register" || screen === "reset" ? "new-password" : "current-password"} /></>}
          {["register", "reset"].includes(screen) && <small>Use 12–128 characters.</small>}
          {(showEmail || showPassword) && <button type="submit" className="button auth-submit" disabled={busy}>
            {busy ? "Please wait…" : ({ login: "Sign in", register: "Create account", forgot: "Send reset link", reset: "Save password", link: "Link workspace" })[screen]}
          </button>}
          {screen === "verify" && <button type="button" disabled={busy} onClick={() => run(async () => {
            const { error } = await auth().sendVerificationEmail({ email, callbackURL });
            if (error) throw Error(error.message);
            setNotice("If verification is pending, a new link will arrive shortly.");
          })}>Resend verification email</button>}
          {["login", "register"].includes(screen) && !legacy && providers.length > 0 && <div className="auth-providers">
            {providers.map((provider) => (
            <button key={provider} type="button" disabled={busy} onClick={() => run(async () => {
              const { error } = await auth().signIn.social({ provider, callbackURL, errorCallbackURL: location.origin + "/login?oauth=error" });
              if (error) throw Error(error.message);
            })}>Continue with {provider === "google" ? "Google" : "GitHub"}</button>
            ))}
          </div>}
          {screen === "link" && <button type="button" disabled={busy} onClick={() => run(async () => {
            const { error } = await auth().signOut();
            if (error) throw Error(error.message);
            location.replace("/login");
          })}>Use a different account</button>}
          <div className="auth-links">
            {screen === "login" ? <>
              {!legacy && <a href="/forgot-password">Forgot password?</a>}
              <a href="/register">Create account</a>
              <button type="button" disabled={busy} onClick={() => { setLegacy(!legacy); setError(""); }}>
                {legacy ? "Use the new sign-in" : "Use original DocKiln sign-in"}
              </button>
            </> : <a href={screen === "reset" ? "/forgot-password" : "/login"}>
              {screen === "reset" ? "Request a new reset link" : "Return to sign in"}
            </a>}
          </div>
        </form>
      </section>
    </main>
  );
}
