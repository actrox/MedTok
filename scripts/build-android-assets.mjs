// Generate MedTok Android launcher icons, adaptive foregrounds and splash screens.
// Run after `npx cap add android`.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const res = join(root, "android", "app", "src", "main", "res");
const FONT_REGULAR = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc";
const FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc";

const font = {
  loadSystemFonts: true,
  defaultFontFamily: "Noto Sans CJK SC",
  fontFiles: [FONT_REGULAR, FONT_BOLD],
};

function render(svg, width, outPath) {
  mkdirSync(dirname(outPath), { recursive: true });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width }, font });
  writeFileSync(outPath, resvg.render().asPng());
}

const logoGroup = (size, x, y, rx) => {
  const pulse = `
    <path d="M ${x + size * 0.18} ${y + size * 0.56}
             h ${size * 0.16}
             l ${size * 0.075} ${-size * 0.2}
             l ${size * 0.13} ${size * 0.4}
             l ${size * 0.075} ${-size * 0.2}
             h ${size * 0.16}"
          fill="none" stroke="#061c17" stroke-width="${Math.max(2, size * 0.085)}"
          stroke-linecap="round" stroke-linejoin="round"/>`;
  return `
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="#6fe3c4"/>
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="none" stroke="#a8ffeb" stroke-opacity="0.45" stroke-width="${Math.max(1, size * 0.015)}"/>
    ${pulse}`;
};

const fullIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="20%" cy="0%" r="120%">
      <stop offset="0" stop-color="#0d3a32"/>
      <stop offset="0.5" stop-color="#07130f"/>
      <stop offset="1" stop-color="#05060a"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#6fe3c4" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#6fe3c4" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="44" height="44" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.7" fill="#ffffff" opacity="0.055"/>
    </pattern>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect width="512" height="512" fill="url(#dots)"/>
  <circle cx="256" cy="256" r="220" fill="url(#glow)"/>
  ${logoGroup(272, 120, 120, 78)}
  <circle cx="412" cy="102" r="20" fill="#ffbf5b"/>
</svg>`;

const roundIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <clipPath id="round"><circle cx="256" cy="256" r="256"/></clipPath>
    <radialGradient id="bg" cx="20%" cy="0%" r="120%">
      <stop offset="0" stop-color="#0d3a32"/>
      <stop offset="0.5" stop-color="#07130f"/>
      <stop offset="1" stop-color="#05060a"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#round)">
    <rect width="512" height="512" fill="url(#bg)"/>
    <circle cx="256" cy="256" r="210" fill="#6fe3c4" opacity="0.08"/>
    ${logoGroup(272, 120, 120, 78)}
    <circle cx="398" cy="118" r="18" fill="#ffbf5b"/>
  </g>
</svg>`;

const foregroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
  ${logoGroup(50, 29, 29, 14)}
</svg>`;

function splashSvg(width, height) {
  const min = Math.min(width, height);
  const logo = Math.round(min * 0.22);
  const x = Math.round((width - logo) / 2);
  const y = Math.round(height * 0.38 - logo * 0.35);
  const titleSize = Math.round(min * 0.085);
  const subSize = Math.round(min * 0.022);
  const titleY = Math.min(height - min * 0.17, y + logo + titleSize * 1.45);
  const subY = titleY + subSize * 1.8;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="g1" cx="15%" cy="0%" r="90%">
        <stop offset="0" stop-color="#1d7d69" stop-opacity="0.34"/>
        <stop offset="0.65" stop-color="#0a1814" stop-opacity="0.05"/>
        <stop offset="1" stop-color="#05060a" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="g2" cx="100%" cy="100%" r="80%">
        <stop offset="0" stop-color="#ff6b57" stop-opacity="0.12"/>
        <stop offset="1" stop-color="#05060a" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="${Math.max(28, Math.round(min * 0.08))}" height="${Math.max(28, Math.round(min * 0.08))}" patternUnits="userSpaceOnUse">
        <path d="M 0 0 H 1000" stroke="#ffffff" stroke-opacity="0.035" stroke-width="1"/>
        <path d="M 0 0 V 1000" stroke="#ffffff" stroke-opacity="0.035" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" fill="#05060a"/>
    <rect width="${width}" height="${height}" fill="url(#g1)"/>
    <rect width="${width}" height="${height}" fill="url(#g2)"/>
    <rect width="${width}" height="${height}" fill="url(#grid)"/>
    ${logoGroup(logo, x, y, logo * 0.28)}
    <text x="${width / 2}" y="${titleY}" text-anchor="middle" font-family="Noto Sans CJK SC, sans-serif" font-size="${titleSize}" font-weight="700" fill="#ffffff">MedTok</text>
    <text x="${width / 2}" y="${subY}" text-anchor="middle" font-family="Noto Sans CJK SC, sans-serif" font-size="${subSize}" font-weight="600" letter-spacing="${subSize * 0.12}" fill="#6fe3c4">LOCAL · MEDICAL RECALL</text>
  </svg>`;
}

const launcherSizes = {
  mdpi: { launcher: 48, foreground: 108 },
  hdpi: { launcher: 72, foreground: 162 },
  xhdpi: { launcher: 96, foreground: 216 },
  xxhdpi: { launcher: 144, foreground: 324 },
  xxxhdpi: { launcher: 192, foreground: 432 },
};

for (const [density, sizes] of Object.entries(launcherSizes)) {
  render(
    fullIconSvg,
    sizes.launcher,
    join(res, `mipmap-${density}`, "ic_launcher.png"),
  );
  render(
    roundIconSvg,
    sizes.launcher,
    join(res, `mipmap-${density}`, "ic_launcher_round.png"),
  );
  render(
    foregroundSvg,
    sizes.foreground,
    join(res, `mipmap-${density}`, "ic_launcher_foreground.png"),
  );
}

const splashes = [
  ["drawable/splash.png", 480, 320],
  ["drawable-land-mdpi/splash.png", 480, 320],
  ["drawable-land-hdpi/splash.png", 800, 480],
  ["drawable-land-xhdpi/splash.png", 1280, 720],
  ["drawable-land-xxhdpi/splash.png", 1600, 960],
  ["drawable-land-xxxhdpi/splash.png", 1920, 1280],
  ["drawable-port-mdpi/splash.png", 320, 480],
  ["drawable-port-hdpi/splash.png", 480, 800],
  ["drawable-port-xhdpi/splash.png", 720, 1280],
  ["drawable-port-xxhdpi/splash.png", 960, 1600],
  ["drawable-port-xxxhdpi/splash.png", 1280, 1920],
];

for (const [file, width, height] of splashes) {
  render(splashSvg(width, height), width, join(res, file));
}

writeFileSync(
  join(res, "values", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#05060A</color>
</resources>
`,
);

console.log("Generated MedTok Android icons, foregrounds and splash screens.");
