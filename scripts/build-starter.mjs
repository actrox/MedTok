// Generate original starter diagrams + the typed starter manifest.
// Run with: npm run starter:build
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "data", "starter");
const generatedPath = join(root, "lib", "starter", "generated.ts");
mkdirSync(outDir, { recursive: true });
mkdirSync(join(root, "tests", "e2e", "fixtures"), { recursive: true });

const FONT_REGULAR = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc";
const FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc";

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Rough advance width: CJK glyphs are ~1em, ASCII ~0.58em. */
function measureText(text, fontSize) {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef);
    width += wide ? fontSize : fontSize * 0.58;
  }
  return width;
}

const LABEL_FONT = 28;
const LABEL_HEIGHT = 52;
const TITLE_FONT = 40;

function makeLabel(x, y, text, options = {}) {
  const fontSize = options.fontSize ?? LABEL_FONT;
  const textWidth = measureText(text, fontSize);
  const width = textWidth + 44;
  const height = options.height ?? LABEL_HEIGHT;
  return { x, y, text, width, height, mask: Boolean(options.mask), ellipse: Boolean(options.ellipse) };
}

function renderLabels(labels) {
  return labels
    .map((label) => {
      const left = label.x - label.width / 2;
      const top = label.y - label.height / 2;
      const radius = label.ellipse ? "50%" : "16";
      return `
        <g>
          <rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${label.width.toFixed(1)}" height="${label.height}" rx="${radius}" fill="#ffffff" stroke="#1b3d35" stroke-width="2.2"/>
          <text x="${label.x}" y="${label.y + 1}" font-family="Noto Sans CJK SC, sans-serif" font-size="${label.fontSize ?? LABEL_FONT}" font-weight="700" fill="#143b32" text-anchor="middle" dominant-baseline="middle">${escapeXml(label.text)}</text>
        </g>`;
    })
    .join("");
}

function maskFromLabel(label, canvasWidth, canvasHeight) {
  const padX = label.ellipse ? 16 : 7;
  const padY = label.ellipse ? 16 : 7;
  const width = label.width + padX * 2;
  const height = label.height + padY * 2;
  const left = Math.max(0, label.x - width / 2);
  const top = Math.max(0, label.y - height / 2);
  const x = Math.max(0, Math.min(1, left / canvasWidth));
  const y = Math.max(0, Math.min(1, top / canvasHeight));
  const w = Math.min(1 - x, width / canvasWidth);
  const h = Math.min(1 - y, height / canvasHeight);
  return {
    id: `${label.id}`,
    shape: label.ellipse ? "ellipse" : "rect",
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    w: Math.round(w * 10000) / 10000,
    h: Math.round(h * 10000) / 10000,
    label: label.text,
  };
}

function svgDoc({ width, height, title, subtitle, body, labels, footer }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <pattern id="dots" width="34" height="34" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1.4" fill="#1b3d35" opacity="0.08"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" fill="#f5f1e6"/>
    <rect width="${width}" height="${height}" fill="url(#dots)"/>
    ${body}
    <text x="60" y="78" font-family="Noto Sans CJK SC, sans-serif" font-size="${TITLE_FONT}" font-weight="700" fill="#143b32">${escapeXml(title)}</text>
    <text x="60" y="112" font-family="Noto Sans CJK SC, sans-serif" font-size="18" fill="#5c6b65">${escapeXml(subtitle)}</text>
    ${renderLabels(labels)}
    <text x="60" y="${height - 34}" font-family="Noto Sans CJK SC, sans-serif" font-size="14" fill="#7c8983">${escapeXml(footer)}</text>
  </svg>`;
}

function renderSvg(name, svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Noto Sans CJK SC",
      fontFiles: [FONT_REGULAR, FONT_BOLD],
    },
  });
  const png = resvg.render().asPng();
  writeFileSync(join(outDir, name), png);
}

const seeds = [];

function save(def, svg) {
  renderSvg(def.file, svg);
  seeds.push({
    id: def.id,
    file: def.file,
    mime: "image/png",
    width: def.width,
    height: def.height,
    title: def.title,
    prompt: def.prompt,
    tags: def.tags,
    difficulty: def.difficulty,
    license: "CC BY 4.0",
    attribution: "MedTok 原创示意图",
    masks: def.masks,
  });
}

/* ------------------------------------------------------------------ */
/* 1. Neuron                                                           */
/* ------------------------------------------------------------------ */

{
  const W = 1200;
  const H = 850;
  const labels = [
    { id: "neuron-dendrite", x: 195, y: 205, text: "树突" },
    { id: "neuron-node", x: 725, y: 205, text: "郎飞结", mask: true },
    { id: "neuron-soma", x: 195, y: 425, text: "胞体", mask: true, ellipse: true },
    { id: "neuron-nucleus", x: 265, y: 675, text: "细胞核", mask: true },
    { id: "neuron-axon", x: 600, y: 720, text: "轴突", mask: true },
    { id: "neuron-myelin", x: 850, y: 745, text: "髓鞘", mask: true },
    { id: "neuron-terminal", x: 1080, y: 700, text: "轴突末梢" },
  ].map((label) => ({
    ...label,
    width: measureText(label.text, LABEL_FONT) + 44,
    height: LABEL_HEIGHT,
  }));

  const body = `
    <g fill="none" stroke="#1f463c" stroke-linecap="round" stroke-linejoin="round">
      <!-- dendrites -->
      <path d="M 340 410 C 280 385 240 345 195 300" stroke-width="8"/>
      <path d="M 270 360 C 240 320 200 290 165 270" stroke-width="6"/>
      <path d="M 245 342 C 225 360 190 365 155 380" stroke-width="6"/>
      <path d="M 345 500 C 285 545 245 600 205 650" stroke-width="8"/>
      <path d="M 255 570 C 220 555 185 555 150 570" stroke-width="6"/>
      <path d="M 225 605 C 220 635 208 662 195 690" stroke-width="6"/>
      <path d="M 420 350 C 435 300 445 245 430 185" stroke-width="8"/>
      <path d="M 435 250 C 400 230 365 232 330 240" stroke-width="6"/>
      <path d="M 440 225 C 465 195 490 175 520 160" stroke-width="6"/>
      <!-- axon -->
      <path d="M 552 455 C 700 462 860 480 1010 498" stroke-width="9"/>
      <!-- terminal arborisation -->
      <path d="M 1005 498 C 1035 470 1055 450 1080 425" stroke-width="6"/>
      <path d="M 1015 505 C 1045 495 1070 490 1100 485" stroke-width="6"/>
      <path d="M 1005 505 C 1030 530 1058 548 1085 565" stroke-width="6"/>
    </g>
    <!-- soma -->
    <ellipse cx="430" cy="455" rx="124" ry="112" fill="#ecd9b0" stroke="#1f463c" stroke-width="7"/>
    <!-- nucleus + nucleolus -->
    <ellipse cx="430" cy="455" rx="54" ry="50" fill="#8db5a0" stroke="#1f463c" stroke-width="4"/>
    <circle cx="441" cy="446" r="15" fill="#1f463c" opacity="0.85"/>
    <!-- myelin segments -->
    <g>
      <rect x="585" y="441" width="105" height="56" rx="28" fill="#f0c45c" stroke="#1f463c" stroke-width="4"/>
      <rect x="733" y="453" width="107" height="56" rx="28" fill="#f0c45c" stroke="#1f463c" stroke-width="4"/>
      <rect x="880" y="465" width="100" height="56" rx="28" fill="#f0c45c" stroke="#1f463c" stroke-width="4"/>
    </g>
    <!-- terminal boutons -->
    <circle cx="1080" cy="425" r="13" fill="#e17a68" stroke="#1f463c" stroke-width="3"/>
    <circle cx="1100" cy="485" r="13" fill="#e17a68" stroke="#1f463c" stroke-width="3"/>
    <circle cx="1085" cy="565" r="13" fill="#e17a68" stroke="#1f463c" stroke-width="3"/>
    <!-- leaders -->
    <g fill="none" stroke="#4e6c63" stroke-width="2.4">
      <path d="M 195 231 L 285 350"/>
      <path d="M 725 231 L 712 459"/>
      <path d="M 250 425 L 322 447"/>
      <path d="M 265 649 L 415 497"/>
      <path d="M 600 694 L 565 466"/>
      <path d="M 850 719 L 806 485"/>
      <path d="M 1080 674 L 1072 561"/>
    </g>`;

  const svg = svgDoc({
    width: W,
    height: H,
    title: "神经元结构示意",
    subtitle: "示意图 · 非按比例 · 遮住标签进行回忆",
    labels,
    body,
    footer: "MedTok 原创示意图 · CC BY 4.0 · 仅供医学教育",
  });
  save(
    {
      id: "starter-neuron",
      file: "neuron.png",
      width: W,
      height: H,
      title: "神经元结构",
      prompt: "说出被遮住的结构标签",
      tags: ["神经解剖", "组织学", "基础"],
      difficulty: 1,
      masks: labels.filter((l) => l.mask).map((l) => maskFromLabel(l, W, H)),
    },
    svg,
  );
}

/* ------------------------------------------------------------------ */
/* 2. Heart                                                            */
/* ------------------------------------------------------------------ */

{
  const W = 1200;
  const H = 900;
  const labels = [
    { id: "heart-svc", x: 205, y: 235, text: "上腔静脉" },
    { id: "heart-pa", x: 520, y: 110, text: "肺动脉" },
    { id: "heart-aorta", x: 900, y: 170, text: "主动脉", mask: true },
    { id: "heart-ra", x: 185, y: 410, text: "右心房", mask: true },
    { id: "heart-rv", x: 185, y: 620, text: "右心室" },
    { id: "heart-la", x: 1015, y: 390, text: "左心房" },
    { id: "heart-lv", x: 1015, y: 620, text: "左心室", mask: true },
  ].map((label) => ({
    ...label,
    width: measureText(label.text, LABEL_FONT) + 44,
    height: LABEL_HEIGHT,
  }));

  const body = `
    <defs>
      <clipPath id="heartClip">
        <path d="M 560 225 C 475 150 330 175 300 340 C 275 490 380 640 560 770 C 740 640 845 490 820 340 C 790 175 645 150 560 225 Z"/>
      </clipPath>
    </defs>
    <!-- heart silhouette -->
    <path d="M 560 225 C 475 150 330 175 300 340 C 275 490 380 640 560 770 C 740 640 845 490 820 340 C 790 175 645 150 560 225 Z" fill="#f7dede" stroke="#3f1c1c" stroke-width="6"/>
    <!-- great vessels (above the chambers, schematic) -->
    <g fill="none" stroke-linecap="round">
      <path d="M 720 330 L 720 200 C 720 160 750 150 800 150 L 860 150" stroke="#e08a8a" stroke-width="50"/>
      <path d="M 720 330 L 720 200 C 720 160 750 150 800 150 L 860 150" stroke="#f6c0c0" stroke-width="28"/>
      <path d="M 480 330 L 480 190 C 480 150 450 130 400 120 L 330 115" stroke="#86a9d0" stroke-width="42"/>
      <path d="M 480 330 L 480 190 C 480 150 450 130 400 120 L 330 115" stroke="#bcd3ec" stroke-width="22"/>
      <path d="M 480 220 C 520 160 550 135 590 120" stroke="#86a9d0" stroke-width="40"/>
      <path d="M 480 220 C 520 160 550 135 590 120" stroke="#bcd3ec" stroke-width="20"/>
      <path d="M 420 330 L 420 130" stroke="#86a9d0" stroke-width="36"/>
      <path d="M 420 330 L 420 130" stroke="#bcd3ec" stroke-width="18"/>
    </g>
    <g clip-path="url(#heartClip)">
      <!-- atria and ventricles (viewer's left = patient's right) -->
      <rect x="355" y="330" width="205" height="175" rx="58" fill="#b7cfee" stroke="#2c3e55" stroke-width="5"/>
      <rect x="355" y="510" width="205" height="185" rx="62" fill="#9bb9dc" stroke="#2c3e55" stroke-width="5"/>
      <rect x="595" y="330" width="205" height="175" rx="58" fill="#f3bcbc" stroke="#4d2424" stroke-width="5"/>
      <rect x="595" y="510" width="205" height="185" rx="62" fill="#e78f8f" stroke="#4d2424" stroke-width="9"/>
      <!-- septum -->
      <rect x="572" y="340" width="22" height="350" rx="11" fill="#f9eeee"/>
      <!-- mitral / tricuspid hints -->
      <path d="M 420 505 L 465 525 L 500 505" fill="none" stroke="#2c3e55" stroke-width="4" opacity="0.7"/>
      <path d="M 660 505 L 702 525 L 745 505" fill="none" stroke="#4d2424" stroke-width="4" opacity="0.7"/>
    </g>
    <!-- leaders -->
    <g fill="none" stroke="#4e6c63" stroke-width="2.4">
      <path d="M 205 261 L 420 235"/>
      <path d="M 520 136 L 484 200"/>
      <path d="M 900 196 L 844 170"/>
      <path d="M 249 410 L 352 402"/>
      <path d="M 185 594 L 360 585"/>
      <path d="M 1015 416 L 802 400"/>
      <path d="M 1015 594 L 802 592"/>
    </g>`;

  const svg = svgDoc({
    width: W,
    height: H,
    title: "心脏腔室示意",
    subtitle: "示意图 · 非精确解剖 · 仅用于教学",
    labels,
    body,
    footer: "MedTok 原创示意图 · CC BY 4.0 · 仅供医学教育",
  });
  save(
    {
      id: "starter-heart",
      file: "heart.png",
      width: W,
      height: H,
      title: "心脏腔室与大血管",
      prompt: "说出被遮住的腔室或大血管标签",
      tags: ["心血管", "解剖", "基础"],
      difficulty: 1,
      masks: labels.filter((l) => l.mask).map((l) => maskFromLabel(l, W, H)),
    },
    svg,
  );
}

/* ------------------------------------------------------------------ */
/* 3. Long bone                                                        */
/* ------------------------------------------------------------------ */

{
  const W = 1200;
  const H = 850;
  const labels = [
    { id: "bone-epiphysis", x: 210, y: 190, text: "骨骺", mask: true },
    { id: "bone-spongy", x: 220, y: 330, text: "骨松质", mask: true },
    { id: "bone-compact", x: 220, y: 470, text: "骨密质", mask: true },
    { id: "bone-marrow", x: 230, y: 610, text: "骨髓腔", mask: true },
    { id: "bone-periosteum", x: 985, y: 365, text: "骨膜" },
    { id: "bone-diaphysis", x: 985, y: 520, text: "骨干" },
  ].map((label) => ({
    ...label,
    width: measureText(label.text, LABEL_FONT) + 44,
    height: LABEL_HEIGHT,
  }));

  const outerPath =
    "M 450 250 C 430 160 470 100 600 100 C 730 100 770 160 750 250 L 710 300 L 710 570 C 750 620 780 680 760 720 C 730 790 470 790 440 720 C 420 680 450 620 490 570 L 490 300 Z";

  const body = `
    <defs>
      <clipPath id="boneClip"><path d="${outerPath}"/></clipPath>
      <pattern id="spongy" width="30" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
        <rect width="30" height="30" fill="#ead8b3"/>
        <path d="M 0 15 H 30 M 15 0 V 30" stroke="#b99d68" stroke-width="3" opacity="0.75"/>
      </pattern>
    </defs>
    <!-- periosteum rim + bone body -->
    <path d="${outerPath}" fill="#b18446" stroke="#b18446" stroke-width="18"/>
    <path d="${outerPath}" fill="#f0dfbf" stroke="#3a2e1f" stroke-width="5"/>
    <g clip-path="url(#boneClip)">
      <!-- spongy bone in both ends -->
      <rect x="455" y="120" width="290" height="180" rx="95" fill="url(#spongy)" stroke="#b99d68" stroke-width="3"/>
      <rect x="455" y="590" width="290" height="190" rx="100" fill="url(#spongy)" stroke="#b99d68" stroke-width="3"/>
      <!-- medullary cavity -->
      <path d="M 600 300 C 666 300 668 330 668 355 L 668 525 C 668 554 636 572 600 572 C 564 572 532 554 532 525 L 532 355 C 532 330 534 300 600 300 Z" fill="#d8ccb6" stroke="#8f8064" stroke-width="3"/>
      <!-- a few marrow hints -->
      <circle cx="575" cy="380" r="7" fill="#c8b795" opacity="0.8"/>
      <circle cx="625" cy="425" r="9" fill="#c8b795" opacity="0.8"/>
      <circle cx="585" cy="500" r="8" fill="#c8b795" opacity="0.8"/>
      <circle cx="635" cy="475" r="6" fill="#c8b795" opacity="0.8"/>
    </g>
    <!-- leaders -->
    <g fill="none" stroke="#4e6c63" stroke-width="2.4">
      <path d="M 210 216 L 462 200"/>
      <path d="M 220 356 L 545 215"/>
      <path d="M 220 496 L 510 420"/>
      <path d="M 230 636 L 600 470"/>
      <path d="M 985 391 L 716 380"/>
      <path d="M 985 546 L 707 500"/>
    </g>`;

  const svg = svgDoc({
    width: W,
    height: H,
    title: "长骨冠状切面示意",
    subtitle: "示意图 · 非按比例 · 遮住标签进行回忆",
    labels,
    body,
    footer: "MedTok 原创示意图 · CC BY 4.0 · 仅供医学教育",
  });
  save(
    {
      id: "starter-long-bone",
      file: "long-bone.png",
      width: W,
      height: H,
      title: "长骨的结构",
      prompt: "说出被遮住的结构标签",
      tags: ["骨学", "解剖", "运动系统"],
      difficulty: 2,
      masks: labels.filter((l) => l.mask).map((l) => maskFromLabel(l, W, H)),
    },
    svg,
  );
}

/* ------------------------------------------------------------------ */
/* 4. Upload fixture for E2E (not a medical diagram)                   */
/* ------------------------------------------------------------------ */

{
  const W = 900;
  const H = 650;
  const fixtureSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="${W}" height="${H}" fill="#eef4ee"/>
    <circle cx="290" cy="270" r="135" fill="#8bbfac"/>
    <rect x="470" y="150" width="260" height="260" rx="40" fill="#e2b25e"/>
    <text x="450" y="540" text-anchor="middle" font-family="Noto Sans CJK SC, sans-serif" font-size="44" font-weight="700" fill="#173d34">上传示例图</text>
  </svg>`;
  const resvg = new Resvg(fixtureSvg, {
    fitTo: { mode: "width", value: 900 },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Noto Sans CJK SC",
      fontFiles: [FONT_REGULAR, FONT_BOLD],
    },
  });
  writeFileSync(
    join(root, "tests", "e2e", "fixtures", "upload.png"),
    resvg.render().asPng(),
  );
}

/* ------------------------------------------------------------------ */
/* 5. Write manifest + typed seed file                                 */
/* ------------------------------------------------------------------ */

writeFileSync(
  join(outDir, "manifest.json"),
  JSON.stringify(
    {
      schemaVersion: 1,
      license: "CC BY 4.0",
      attribution: "MedTok 原创示意图",
      note: "Original schematic diagrams created for MedTok starter content. Not for clinical use; awaiting medical review.",
      images: seeds,
    },
    null,
    2,
  ),
);

const ts = `// AUTO-GENERATED by scripts/build-starter.mjs — do not edit by hand.
import type { StarterImageSeed } from "./types";

export const STARTER_IMAGE_SEEDS: StarterImageSeed[] = ${JSON.stringify(
  seeds,
  null,
  2,
)};
`;
writeFileSync(generatedPath, ts);

console.log(`Generated ${seeds.length} starter images + manifest + E2E fixture.`);
