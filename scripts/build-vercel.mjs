// Generate route-specific HTML with the same public origin as the API content.
import { readFile, writeFile } from "node:fs/promises";
const api = new URL(process.env.DOCKILN_API_ORIGIN || "invalid:");
const app = new URL(process.env.APP_ORIGIN || "invalid:");
for (const origin of [api, app]) {
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/")
    throw Error("Set HTTPS origins for APP_ORIGIN and DOCKILN_API_ORIGIN.");
}
const shell = await readFile("dist/index.html", "utf8");
for (const [file, path, title] of [
  ["index", "/", "DocKiln — Your data. Beautiful documents."],
  ["app", "/app", "Workspace | DocKiln"],
  ["login", "/login", "Log in | DocKiln"],
  ["register", "/register", "Create account | DocKiln"],
  ["forgot-password", "/forgot-password", "Forgot password | DocKiln"],
  ["reset-password", "/reset-password", "Reset password | DocKiln"],
  ["auth-callback", "/auth/callback", "Completing sign-in | DocKiln"],
  ["design-system", "/design-system", "Design system | DocKiln"],
]) {
  await writeFile(
    "dist/" + file + ".html",
    shell
      .replace(/<title>.*?<\/title>/, "<title>" + title + "</title>")
      .replace(
        "</head>",
        '<link rel="canonical" href="' +
          app.origin +
          path +
          '">' +
          (path !== "/" && path !== "/design-system" ? '<meta name="robots" content="noindex">' : "") +
          "</head>",
      ),
  );
}
