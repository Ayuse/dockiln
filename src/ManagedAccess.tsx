import { useEffect, useState, type FormEvent } from "react";
import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import AuthShell from "./AuthShell";

const auth = createAuthClient(location.origin + "/v1/managed", {
  adapter: BetterAuthReactAdapter(),
});
const callbackURL = location.origin + "/auth/callback";
const titles = {
  login: "Welcome back",
  register: "Create your workspace",
  verify: "Verify your email",
  forgot: "Reset your password",
  reset: "Choose a new password",
  callback: "Opening your workspace",
  link: "Connect your existing workspace",
};
type Screen = keyof typeof titles;
const screens: Record<string, Screen> = {
  "/register": "register",
  "/verify-email": "verify",
  "/forgot-password": "forgot",
  "/reset-password": "reset",
  "/auth/callback": "callback",
};
const descriptions: Record<Screen, string> = {
  login: "Sign in to your documents, templates and API keys.",
  register:
    "Create an account to save templates and generate documents from your app.",
  verify:
    "Open the verification link in your inbox. Enter your address below to request another link.",
  forgot: "Enter your account email to request a password reset link.",
  reset: "Choose a new password for your DocKiln account.",
  callback: "Checking your sign-in with the authentication service.",
  link: "Enter your previous DocKiln password to connect your verified identity. Your documents, usage and API keys stay in the same workspace.",
};
function check(result: { error?: { message?: string } | null }) {
  if (result.error)
    throw new Error(
      result.error.message || "Sign-in could not be completed. Try again.",
    );
}
export default function ManagedAccess({
  providers,
}: {
  providers: ("google" | "github")[];
}) {
  const [screen, setScreen] = useState<Screen>(
    screens[location.pathname] || "login",
  );
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetToken] = useState(() =>
    new URLSearchParams(location.search).get("token"),
  );
  async function connect(password?: string) {
    const response = await fetch("/v1/auth/connect", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (response.status === 409) {
      setScreen("link");
      return;
    }
    if (!response.ok)
      throw Error((await response.json()).error || "Could not open workspace.");
    location.replace("/app");
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (screen === "reset") {
      history.replaceState(null, "", location.pathname);
      if (!resetToken || params.has("error"))
        setError(
          "This reset link is invalid or has expired. Request a new link.",
        );
    }
    if (screen !== "callback") return;
    async function finish() {
      if (params.has("error"))
        throw Error(
          "Sign-in was cancelled or the link has expired. Sign in again.",
        );
      const result = await auth.getSession();
      check(result);
      if (!result.data?.session)
        throw Error("Sign in with your verified email to continue.");
      await connect();
    }
    finish().catch((e) => {
      setError(e.message);
      history.replaceState(null, "", location.pathname);
    });
  }, [screen, resetToken]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") || "");
    setError("");
    setMessage("");
    setBusy(true);
    try {
      switch (screen) {
        case "register":
          check(
            await auth.signUp.email({
              email,
              password,
              name: String(data.get("name")),
              callbackURL,
            }),
          );
          setScreen("verify");
          history.replaceState(null, "", "/verify-email");
          break;
        case "login":
          check(await auth.signIn.email({ email, password, callbackURL }));
          await connect();
          break;
        case "link":
          await connect(password);
          break;
        case "verify":
          check(await auth.sendVerificationEmail({ email, callbackURL }));
          setMessage(
            "If the address needs verification, check your inbox for a new link.",
          );
          break;
        case "forgot":
          check(
            await auth.requestPasswordReset({
              email,
              redirectTo: location.origin + "/reset-password",
            }),
          );
          setMessage(
            "If the address has an account, check your inbox for a reset link.",
          );
          break;
        case "reset":
          if (!resetToken) throw Error("Request a new reset link.");
          check(
            await auth.resetPassword({
              token: resetToken,
              newPassword: password,
            }),
          );
          location.replace("/login?reset=complete");
          break;
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function social(provider: "google" | "github") {
    setBusy(true);
    setError("");
    try {
      check(
        await auth.signIn.social({
          provider,
          callbackURL,
          errorCallbackURL: callbackURL + "?error=cancelled",
        }),
      );
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to start sign-in.",
      );
    } finally {
      setBusy(false);
    }
  }
  const entry = screen === "login" || screen === "register";
  const needsPassword = entry || screen === "reset" || screen === "link";
  return (
    <AuthShell>
      <form
        className="auth-form managed-form"
        onSubmit={submit}
        aria-busy={busy}
      >
        <h1 id="auth-title">{titles[screen]}</h1>
        <p>{descriptions[screen]}</p>
        {screen === "login" && location.search === "?reset=complete" && (
          <p role="status">Password updated. Sign in with your new password.</p>
        )}
        {entry && providers.length > 0 && (
          <div className="provider-buttons">
            {providers.map((p) => (
              <button
                type="button"
                disabled={busy}
                key={p}
                onClick={() => social(p)}
              >
                Continue with {p === "google" ? "Google" : "GitHub"}
              </button>
            ))}
          </div>
        )}
        {screen === "register" && (
          <label>
            Your name
            <input name="name" required maxLength={120} autoComplete="name" />
          </label>
        )}
        {(entry || screen === "verify" || screen === "forgot") && (
          <label>
            Email
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {needsPassword && (
          <>
            <label htmlFor="managed-password">
              {screen === "link" ? "Previous workspace password" : "Password"}
            </label>
            <div className="auth-password">
              <input
                key={screen}
                id="managed-password"
                type={visible ? "text" : "password"}
                name="password"
                required
                minLength={screen === "register" || screen === "reset" ? 12 : 1}
                maxLength={128}
                autoComplete={
                  screen === "register" || screen === "reset"
                    ? "new-password"
                    : "current-password"
                }
              />
              <button
                type="button"
                aria-pressed={visible}
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? "Hide" : "Show"}
              </button>
            </div>
            {(screen === "reset" || screen === "register") && (
              <small>Use at least 12 characters.</small>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {screen !== "callback" && (
          <button
            className="button auth-submit"
            disabled={busy || (screen === "reset" && !resetToken)}
          >
            {busy
              ? "Please wait…"
              : {
                  login: "Sign in",
                  register: "Create account",
                  link: "Connect workspace",
                  verify: "Resend verification",
                  forgot: "Send reset link",
                  reset: "Save password",
                }[screen]}
          </button>
        )}
        <div className="auth-switch managed-links">
          {screen !== "login" && <a href="/login">Back to login</a>}
          {screen === "login" && (
            <>
              <a href="/register">Create an account</a>
              <a href="/forgot-password">Forgot password?</a>
              <a href="/verify-email">Resend verification</a>
            </>
          )}
          {screen === "reset" && (
            <a href="/forgot-password">Request another reset link</a>
          )}
          {(entry || screen === "link") && (
            <a href="/legacy-login">Use original workspace login</a>
          )}
        </div>
      </form>
    </AuthShell>
  );
}
