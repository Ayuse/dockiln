import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const css = readFileSync("public/theme.css", "utf8");
function luminance(hex) {
  if (hex.length === 3) hex = Array.from(hex, (c) => c + c).join("");
  const rgb = hex
    .match(/../g)
    .map((c) => parseInt(c, 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
const themes = [
  ...css.matchAll(/:root(\[data-theme="?light"?\])?\s*\{([^}]+)\}/g),
];
assert.equal(themes.length, 2);
for (const match of themes) {
  const mode = match[1] ? "light" : "dark";
  const colors = Object.fromEntries(
    Array.from(match[2].matchAll(/--([a-z-]+):\s*#([0-9a-f]+);/g), (m) => [
      m[1],
      luminance(m[2]),
    ]),
  );
  for (const [fg, bg, threshold] of [
    ["ink", "canvas", 4.5],
    ["muted", "panel", 4.5],
    ["accent-text", "canvas", 4.5],
    ["action-label", "accent", 4.5],
    ["focus", "canvas", 3],
    ["control", "panel", 3],
  ]) {
    const ratio =
      (Math.max(colors[fg], colors[bg]) + 0.05) /
      (Math.min(colors[fg], colors[bg]) + 0.05);
    assert.ok(ratio >= threshold, mode + " " + fg + "/" + bg + " " + ratio);
    console.log(mode, fg + "/" + bg, ratio.toFixed(2));
  }
}
