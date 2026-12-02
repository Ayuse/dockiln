# Homepage redesign — 2 December 2026

Reference inspected: https://rakazo.com/ (hero, interactive product window, feature cards, FAQ, and closing section).

The homepage uses the reference's near-white canvas, 1140px content width, centered two-line hero, 62px desktop headline, blue gradient buttons, dark rounded product window, pastel illustration panels, fine borders, and generous section spacing. Existing DocKiln branding and verified product content are retained. Inter is reused from the project's existing local font files; Rakazo's Aeonik font and brand assets are not included.

The new sample workspace offers five document previews, template search, sample metadata, and links to real template starters. It is explicitly illustrative and does not pretend to generate or save documents. Existing gallery selection, API language tabs and copying, usage fetching, FAQ controls, authentication links and documentation links remain available. Marketing colors are scoped so a previously selected app theme cannot create unreadable cards. Authenticated application styling remains unchanged.

Changed implementation: `src/Marketing.tsx`, `src/marketing.css`, and `src/ProductDemo.tsx`.

Validation:

- TypeScript check and ESLint on both changed TSX files passed.
- Production frontend and Astro documentation builds passed with Node 24.
- Browser inspected at 1440px desktop, 768px tablet, and 390px phone widths; no horizontal page overflow at tablet or phone widths.
- Verified sample template switching, search filtering, sample data toggle, gallery selection, API language switching and exact clipboard contents, mobile menu opening and Escape focus restoration.
- Verified all 28 unique local links returned HTTP 200 against an isolated local server.
- The configured monthly allowance loaded from the local API.
- Visual evidence: `docs/screenshots/rakazo-redesign/{desktop,features,mobile}.jpg`.

Source baseline: main commit `5e70bb77156103fc4a2ed8dd92f36a51fa4bb517`. No billing, backend, auth, deployment workflow, or production configuration changes are included in this redesign. Production deployment remains through the repository's existing release workflow.
