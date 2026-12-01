// The API, Vite shell and bundled handbook use the same public asset paths.
export function brandHead(appOrigin) {
  const image = appOrigin
    ? new URL("/brand/social-card.png", appOrigin).href
    : "/brand/social-card.png";
  return [
    '<link rel="stylesheet" href="/brand.css">',
    '<link rel="icon" href="/brand/favicon.ico" sizes="16x16 32x32 48x48">',
    '<link rel="icon" type="image/svg+xml" href="/brand/icon.svg" sizes="any">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/brand/apple-touch-icon.png">',
    '<link rel="manifest" href="/brand/site.webmanifest">',
    '<meta name="theme-color" content="#FF651A">',
    '<meta property="og:image" content="' + image + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="DocKiln — Your data. Beautiful documents.">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:image" content="' + image + '">',
  ].join("\n");
}
