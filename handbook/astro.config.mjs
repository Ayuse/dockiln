import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: process.env.APP_ORIGIN || undefined,
  base: "/docs",
  outDir: "../dist/docs",
  trailingSlash: "always",
  build: { inlineStylesheets: "never" },
  integrations: [
    starlight({
      title: "DocKiln Docs",
      description:
        "Generate PDFs and images, publish reusable templates and operate a DocKiln workspace.",
      customCss: ["./src/docs.css"],
      components: {
        SiteTitle: "./src/components/Brand.astro",
        SocialIcons: "./src/components/Workspace.astro",
        PageTitle: "./src/components/ArticleTitle.astro",
      },
      pagination: true,
      sidebar: [
        {
          label: "Start here",
          items: [
            { slug: "", label: "Overview" },
            "quickstart",
            "authentication",
            "open-source",
          ],
        },
        {
          label: "Build documents",
          items: ["templates", "generation", "delivery"],
        },
        { label: "Reference", items: ["api", "deployment"] },
      ],
      expressiveCode: { themes: ["github-dark", "github-light"] },
    }),
  ],
});
