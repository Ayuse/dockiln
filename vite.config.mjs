import { defineConfig } from "vite";
import { brandHead } from "./brand-head.mjs";
export default defineConfig({
  plugins: [
    {
      name: "dockiln-brand-head",
      transformIndexHtml(html) {
        return html.replace(
          "<!-- dockiln-brand-head -->",
          brandHead(process.env.APP_ORIGIN),
        );
      },
    },
  ],
});
