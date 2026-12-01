PDFShift offers a hosted Chromium conversion service. DocKiln packages a self-hosted workspace, a Rust-based Typst engine for structured layouts, and Chromium for static HTML and public URL snapshots.

| Decision | DocKiln | PDFShift public material |
|---|---|---|
| Dynamic pages | Scripts disabled. Inline CSS, selector waits, screen or print media and embedded image data supported. | CSS and JavaScript injection and rendering waits |
| Output | PDF, PNG, JPEG and WebP, OG size presets and optional PDF compression | PDF, images and Open Graph output |
| Reuse and delivery | Immutable template versions, async jobs, signed callbacks and configured S3-compatible storage | Stored templates, parallel and asynchronous conversion, webhooks and customer S3 |
| Usage | Counts accepted submissions, configurable monthly limit | Credits based on generated file size, one credit per 5 MB |

On December 1, 2026 PDFShift listed Free at 50 monthly credits, Starter at $9 for 500, Boost at $24 for 2,500, Growth at $39 for 5,000 and Business at $99 for 25,000. Consult the current terms for your file sizes. DocKiln currently has test billing only. [PDFShift features](https://pdfshift.io/) · [PDFShift pricing](https://pdfshift.io/pricing/) · [DocKiln usage](/pricing).
