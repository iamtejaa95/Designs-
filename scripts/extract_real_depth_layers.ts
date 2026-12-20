import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUT_DIR = path.resolve(process.cwd(), 'public/assets/layers');
fs.mkdirSync(OUT_DIR, { recursive: true });

/**
 * 1. Singroup foreground wildflower ridge cutout (transparent cerulean sky/clouds).
 */
async function extractSingroupMeadowFg() {
  const input = path.resolve(process.cwd(), 'src/assets/images/singroup_bg_clean_1797707357890.jpg');
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];

      // Sky is always in top ~50%
      if (ny < 0.48) {
        out[idx + 3] = 0;
        continue;
      }

      // Detect cerulean sky (blue dominates red & green) and pure bright white cloud edges
      const blueDom = b - Math.max(r, g);
      const isBlueSky = blueDom > 18 && b > 105;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isBrightCloud = ny < 0.68 && lum > 228 && b >= r - 6 && b > 220;
      const isCoolSky = ny < 0.72 && b > r + 14 && b > g + 6 && b > 125;

      // Soft botanical & daisy preservation (warm pink/yellow/white blossoms on dark green foliage)
      const isFoliage = g > r * 0.9 && g > b * 0.95 && ny > 0.54;
      const isWarmFlower = r > b + 6 && ny > 0.53;

      if (isFoliage || isWarmFlower) {
        // Keep fully opaque unless very top boundary
        const edgeFade = ny < 0.56 ? Math.round(255 * ((ny - 0.53) / 0.03)) : 255;
        out[idx + 3] = Math.max(0, Math.min(255, edgeFade));
      } else if (isBlueSky || isBrightCloud || isCoolSky) {
        out[idx + 3] = 0;
      } else if (ny < 0.64 && blueDom > 6) {
        out[idx + 3] = Math.round(255 * Math.max(0, 1 - blueDom / 22));
      } else {
        out[idx + 3] = 255;
      }
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'singroup_meadow_fg.png'));
  console.log(`Saved singroup_meadow_fg.png (${width}x${height})`);
}

/**
 * 2. Less Stress foreground sunlit grass ridge cutout (transparent sky & back hill).
 */
async function extractLessStressGrassFg() {
  const input = path.resolve(process.cwd(), 'src/assets/images/less_stress_bg_clean_1797707358944.jpg');
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * channels;
      // Smooth curved crest sweeping from left ~0.68 down across to right ~0.82
      const ridgeY = 0.685 + Math.sin(nx * Math.PI * 1.45 - 0.3) * 0.045 + nx * 0.095;
      if (ny < ridgeY - 0.025) {
        out[idx + 3] = 0;
      } else if (ny < ridgeY + 0.015) {
        const t = (ny - (ridgeY - 0.025)) / 0.04;
        out[idx + 3] = Math.round(255 * t * t);
      } else {
        out[idx + 3] = 255;
      }
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'less_stress_grass_fg.png'));
  console.log(`Saved less_stress_grass_fg.png (${width}x${height})`);
}

/**
 * 3 & 4. Franklin REAL depth separation:
 * - franklin_eyes_bg.png: Full canvas background filling behind the tear so eyes move independently!
 * - franklin_paper_fg.png: Torn crimson cotton paper with transparent jagged opening revealing the eyes!
 */
async function extractFranklinLayers() {
  const cleanBgPath = path.resolve(process.cwd(), 'src/assets/images/franklin_bg_clean_1797707362208.jpg');
  const { data, info } = await sharp(cleanBgPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;

  // Create torn crimson paper mask (transparent inside the non-red engraved eye window!)
  const paper = Buffer.from(data);
  const eyes = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Crimson handmade paper strongly dominates Red over Green & Blue
      const redDom = r - Math.max(g, b);
      const isCrimsonPaper = redDom > 36 && r > 62;
      // Dark top/bottom tear crevice shadows right outside the eye window belong to the eyes depth or paper edge
      const inEyeBand = ny > 0.14 && ny < 0.56;

      if (inEyeBand && !isCrimsonPaper) {
        if (redDom < 16) {
          paper[idx + 3] = 0;
        } else {
          // Soft feathered paper-fiber rip edge
          paper[idx + 3] = Math.round(255 * Math.min(1, (redDom - 16) / 22));
        }
      } else {
        paper[idx + 3] = 255;
      }

      // On the back eyes plate, keep full monochrome engraved eyes & gently soften outer deep crimson
      if (!inEyeBand || isCrimsonPaper) {
        eyes[idx] = Math.round(r * 0.25);
        eyes[idx + 1] = Math.round(g * 0.25);
        eyes[idx + 2] = Math.round(b * 0.25);
      }
    }
  }

  // Save separated torn paper overlay
  await sharp(paper, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'franklin_paper_fg.png'));

  // Save clean dark engraved eyes backing slightly darkened outside tear for seamless parallax shift
  await sharp(eyes, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'franklin_eyes_bg.png'));

  console.log(`Saved franklin_paper_fg.png & franklin_eyes_bg.png (${width}x${height})`);
}

/**
 * 5. Franklin REAL photographic postage stamps extracted straight from the original artwork corners.
 */
async function extractFranklinStampsFg() {
  const orig = path.resolve(process.cwd(), 'public/assets/aistudio/42e8dec9f8131c5c92a14ecf5cf5e6d8_ffe43ae6.jpg');
  const { data, info } = await sharp(orig).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Postage stamps live in the 4 outer diagonal corners of the original collage
      const inTopRight = nx + (1 - ny) > 1.46;
      const inTopLeft = (1 - nx) + (1 - ny) > 1.68;
      const inBottomRight = nx + ny > 1.42;
      const inBottomLeft = (1 - nx) + ny > 1.62;
      const inCorner = inTopRight || inTopLeft || inBottomRight || inBottomLeft;

      // Stamps have warm cream perforated borders & muted sepia/brick ink (distinct from pure vibrant red paper)
      const isCreamPerforation = r > 145 && g > 118 && b > 95 && r - b < 95;
      const isStampInk = r - g < 72 && g > 48 && lumOf(r, g, b) > 52;
      const redPaper = r - g > 68 && b < 45;

      if (inCorner && !redPaper && (isCreamPerforation || isStampInk)) {
        out[idx + 3] = 255;
      } else if (inCorner && r > 110 && g > 75 && b > 58 && !redPaper) {
        out[idx + 3] = 220;
      } else {
        out[idx + 3] = 0;
      }
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'franklin_stamps_fg.png'));
  console.log(`Saved franklin_stamps_fg.png (${width}x${height})`);
}

function lumOf(r: number, g: number, b: number) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * 6. Nature · Photovore REAL blurred green foreground leaves from top corners of original image.
 */
async function extractNatureLeavesFg() {
  const orig = path.resolve(process.cwd(), 'public/assets/aistudio/521179489d6a5266c988688290b9231a_56f627f7.jpg');
  const { data, info } = await sharp(orig).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const inTopLeftLeaf = nx < 0.22 && ny > 0.04 && ny < 0.22;
      const inTopEdgeLeaf = nx > 0.24 && nx < 0.52 && ny < 0.08;

      // Natural green leaves clearly have higher green than blue & red than slate-teal sky
      const isLeaf = g > b + 16 && g > r - 8 && g > 55;
      if ((inTopLeftLeaf || inTopEdgeLeaf) && isLeaf) {
        out[idx + 3] = 255;
      } else {
        out[idx + 3] = 0;
      }
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(path.join(OUT_DIR, 'nature_leaves_fg.png'));
  console.log(`Saved nature_leaves_fg.png (${width}x${height})`);
}

/**
 * 7. Tighten Dayora poppies bottom cutoff to remove the final thin olive strip between stems.
 */
async function polishDayoraPoppies() {
  const p = path.join(OUT_DIR, 'dayora_poppies_fg.png');
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      if (out[idx + 3] === 0) continue;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];
      const lum = lumOf(r, g, b);
      const rgDiff = r - g;
      const gbDiff = g - b;

      // Remove flat mid-bright olive horizon gradient pixels trapped between lower stems
      if (ny > 0.85 && lum > 118 && rgDiff < 12 && gbDiff > 10 && gbDiff < 48) {
        out[idx + 3] = 0;
      }
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(p);
  console.log(`Polished dayora_poppies_fg.png (${width}x${height})`);
}

async function main() {
  await extractSingroupMeadowFg();
  await extractLessStressGrassFg();
  await extractFranklinLayers();
  await extractFranklinStampsFg();
  await extractNatureLeavesFg();
  await polishDayoraPoppies();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
