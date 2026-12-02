# Third-party notices

DocKiln original code is licensed under AGPL-3.0-only; see `LICENSE`. This does not replace the independent licenses below. Copyright © 2026 DocKiln contributors.

## Design research

The Supabase repository was inspected at commit `64433ecf691cec09125965bebaeec6e9d2afd491`. The root LICENSE is Apache-2.0 and packages/ui/package.json declares MIT. The shadcn Button source uses Radix Slot and a size/variant matrix. DocKiln implements the corresponding accessible control variants with native elements, a 40 px target, and original CSS. No files, trademarks, brand assets or font files were copied from Supabase. This avoids applying the root license to separately licensed assets. [Pinned source](https://github.com/supabase/supabase/tree/64433ecf691cec09125965bebaeec6e9d2afd491) · [UI button](https://github.com/supabase/supabase/blob/64433ecf691cec09125965bebaeec6e9d2afd491/packages/ui/src/components/shadcn/ui/button.tsx)

Reviewed packages/config/css/theme.css, packages/ui/build/css/themes/dark.css, apps/www/fonts/index.ts, apps/www/lib/fonts.ts, apps/studio/styles/fonts.css and apps/studio/components/interfaces/Sidebar.tsx. The website font configuration includes Inter, Manrope and Source Code Pro. Studio describes vendored fonts for offline use. The marketing site was inspected on December 1, 2026. [Official website](https://supabase.com/)

## Redistributed fonts and libraries

The homepage uses Barlow Condensed ExtraBold, distributed under the SIL Open Font License 1.1. The license accompanies the self-hosted font in public/fonts/BarlowCondensed-LICENSE.txt.

Inter and JetBrains Mono Latin variable fonts are self-hosted from the @fontsource-variable packages at version 5.3.0 pinned in package-lock.json. Each package's LICENSE was verified as SIL OFL 1.1 before copying. Full copyright and license texts accompany the WOFF2 files in public/fonts. Liberation Sans Regular and Bold are used for documents and browser typesetting. The accompanying distribution copyright and OFL license are in fonts/LICENSE.

Lucide React supplies interface glyphs under the ISC license with Feather-derived MIT material. The icon set's full license is included in public/licenses. DocKiln uses an original cutout D icon and wordmark. The PDF.js browser viewer is Apache-2.0. React and React DOM are MIT. The typst.ts packages and their compiled Typst modules are Apache-2.0. Bundled third-party license texts accompany the browser distribution in public/licenses. Exact resolved versions and integrity hashes are in package-lock.json. Other server libraries retain their license files in the npm installation.

## Documentation site

Astro and Astro Starlight build the static documentation. Pagefind supplies the local search index and client. Expressive Code provides highlighted code frames and clipboard controls. The lockfile pins their versions. Notices for the distributed documentation assets are included under `/docs/licenses/`. The typography uses the same licensed Inter and JetBrains Mono files as the application. PDFShift's public documentation was visually inspected for its reading width, sidebar navigation and spacing on December 1, 2026. DocKiln's text, layouts and examples were authored for this implementation. [Visual reference](https://docs.pdfshift.io/)

The review renderer uses pdf-lib 1.17.1 (MIT), parse5 8.0.0 (MIT), and sharp 0.35.6 (Apache-2.0, with independently licensed native dependencies). These are server dependencies. Their package distributions retain the upstream license files in the runtime image. The authentication composition references the public PDFShift sign-in screen. Its DocKiln wordmark, interface code and copy are original to this project.

The approved DocKiln logo artwork and outlined Inter wordmark are reproduced from [Ayuse/dockiln-docs at 9d17c66](https://github.com/Ayuse/dockiln-docs/tree/9d17c66/brand). The source notes and Inter license ship in `public/brand/`.

## Homepage visual reference

Rakazo was inspected as a visual reference for spacing, hierarchy and product presentation. DocKiln uses its own copy, interface implementation and branding; Rakazo brand assets and proprietary fonts are not distributed.
