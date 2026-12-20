import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUT_DIR = path.resolve(process.cwd(), 'public/assets/layers');
fs.mkdirSync(OUT_DIR, { recursive: true });

/**
 * Chroma-key pure flat magenta (#FF00FF) to crisp transparent RGBA with
 * 1px edge alpha erosion and aggressive magenta despill along borders so
 * zero purple/pink fringe remains on bright chrome, moss, or paper edges.
 */
async function keyMagentaToPng(inputPath: string, outputPath: string, low = 62, high = 148) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  // Pass 1: Distance + magenta dominance keying
  for (let i = 0; i < width * height; i++) {
    const idx = i * channels;
    const r = out[idx];
    const g = out[idx + 1];
    const b = out[idx + 2];

    const mg = Math.min(r, b) - g;
    const dist = Math.hypot(r - 255, g, b - 255);

    if (dist < low || (mg > 96 && g < 120) || (mg > 58 && r > 150 && b > 150 && g < 130)) {
      out[idx + 3] = 0;
    } else if (dist < high || mg > 38) {
      const t = Math.min(1, Math.max(0, (dist - low) / (high - low)));
      const mgFactor = mg > 38 ? Math.min(1, Math.max(0, 1 - (mg - 38) / 52)) : 1;
      out[idx + 3] = Math.round(255 * Math.min(t, mgFactor));
    }
  }

  // Pass 2: 1px inward alpha erosion to trim residual magenta antialiased rim pixels
  const alphaCopy = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    alphaCopy[i] = out[i * channels + 3];
  }

  const nearTransparent = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (alphaCopy[p] === 0) continue;

      let minNeighbor = 255;
      let anyZeroNear = false;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) {
          anyZeroNear = true;
          minNeighbor = 0;
          continue;
        }
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) {
            anyZeroNear = true;
            minNeighbor = 0;
            continue;
          }
          const na = alphaCopy[ny * width + nx];
          if (na < minNeighbor) minNeighbor = na;
          if (na < 40) anyZeroNear = true;
        }
      }

      if (anyZeroNear) {
        nearTransparent[p] = 1;
        // Softly trim outer halo
        out[p * channels + 3] = Math.round(Math.min(alphaCopy[p], minNeighbor * 0.65 + alphaCopy[p] * 0.35));
      }
    }
  }

  // Pass 3: Expand edge detection to 3px ring for aggressive magenta despill
  const despillMask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (out[p * channels + 3] === 0) continue;
      if (nearTransparent[p]) {
        despillMask[p] = 1;
        continue;
      }
      outer: for (let dy = -3; dy <= 3; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          if (alphaCopy[ny * width + nx] < 60) {
            despillMask[p] = 1;
            break outer;
          }
        }
      }
    }
  }

  for (let i = 0; i < width * height; i++) {
    const idx = i * channels;
    const a = out[idx + 3];
    if (a === 0) continue;

    const r = out[idx];
    const g = out[idx + 1];
    const b = out[idx + 2];
    const mg = Math.min(r, b) - g;

    if (despillMask[i]) {
      // Near transparent boundary: strip magenta tint strongly
      if (mg > 6) {
        const neutral = Math.round(g * 0.92 + Math.min(r, b) * 0.08);
        const factor = Math.min(1, mg / 28);
        out[idx] = Math.round(r * (1 - factor) + neutral * factor);
        out[idx + 2] = Math.round(b * (1 - factor) + neutral * factor);
      }
      // Kill lingering high-saturation purple specks right on the edge
      if (mg > 22 && a < 210) {
        out[idx + 3] = 0;
      }
    } else if (mg > 24) {
      // Interior chrome / moss reflections of magenta backdrop
      const cap = Math.round(g + 10);
      out[idx] = Math.min(r, cap);
      out[idx + 2] = Math.min(b, cap);
    }
  }

  await sharp(out, { raw: { width, height, channels } })
    .png()
    .toFile(outputPath);

  console.log(`Saved clean despilled PNG: ${path.basename(outputPath)} (${width}x${height})`);
}

/**
 * Extract ONLY the blush pink poppy flowers, seed pods, stems, and dark moss ridge
 * from the bottom strip of Dayora — eliminating the flat gradient rectangle,
 * rounded card bottom corners, and stray right-edge vertical bar completely.
 */
async function extractDayoraPoppies(inputPath: string, outputPath: string) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  // Crop strictly inside the mockup card boundaries so zero rounded corners or frame edge remain
  const xMin = Math.round(width * 0.056);
  const xMax = Math.round(width * 0.942);
  const yMin = Math.round(height * 0.555);
  const yMax = Math.round(height * 0.896);

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = out[idx];
      const g = out[idx + 1];
      const b = out[idx + 2];

      if (x < xMin || x > xMax || y < yMin || y > yMax) {
        out[idx + 3] = 0;
        continue;
      }

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      const rgDiff = r - g;
      const gbDiff = g - b;
      const rbDiff = r - b;

      // Reject neutral dark wordmark letters "Dayora" between ny 0.555..0.67
      const isNeutralWordmark = ny < 0.675 && sat < 20 && lum < 135;

      // Reject flat pastel sky/lime gradient background pixels (bright, low red-green delta, smooth)
      const isPastelSkyBg =
        lum > 188 && rbDiff < 38 && rgDiff < 16 && !(r > 205 && rgDiff > 12);
      const isFlatLimeHorizon =
        ny > 0.72 &&
        lum > 142 &&
        lum < 215 &&
        rgDiff < 10 &&
        gbDiff > 12 &&
        gbDiff < 56 &&
        r > 135 &&
        g > 150 &&
        b > 95 &&
        sat < 68;

      // Keep crisp pink/peach/cream/espresso poppy petals including sunlit center highlights
      const nx = x / width;
      const isInCenterBlossom = ny > 0.56 && ny < 0.80 && nx > 0.34 && nx < 0.64;
      const isPoppyPetal =
        (r > 108 && rgDiff > 12 && rbDiff > 18 && lum < 252) ||
        (isInCenterBlossom && r > 175 && rgDiff > 5 && rbDiff > 10);
      const isPoppyShadow =
        ny < 0.80 && r > 62 && rgDiff > 10 && rbDiff > 14 && lum < 135;

      // Keep botanical stems, seed pods, dark moss mound, textured leaves
      const isDarkStemOrPod = ny > 0.64 && lum < 108 && !isNeutralWordmark;
      const isRichMoss = ny > 0.76 && lum < 132 && (gbDiff > 8 || sat > 18);
      const isSeedHead = ny > 0.64 && lum < 158 && sat > 22 && rbDiff > 20 && rgDiff > -12;

      if (isNeutralWordmark) {
        out[idx + 3] = 0;
      } else if (isPoppyPetal || isPoppyShadow || isDarkStemOrPod || isRichMoss || isSeedHead) {
        if (isPastelSkyBg || isFlatLimeHorizon) {
          out[idx + 3] = 0;
        } else {
          out[idx + 3] = ny > 0.57 ? 255 : Math.round(255 * ((ny - 0.555) / 0.015));
        }
      } else {
        out[idx + 3] = 0;
      }
    }
  }

  // Remove isolated single-pixel noise speckles
  const alphaCopy = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) alphaCopy[i] = out[i * channels + 3];

  for (let y = yMin + 1; y < yMax; y++) {
    for (let x = xMin + 1; x < xMax; x++) {
      const p = y * width + x;
      if (alphaCopy[p] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (alphaCopy[(y + dy) * width + (x + dx)] > 80) neighbors++;
        }
      }
      if (neighbors <= 1) out[p * channels + 3] = 0;
    }
  }

  // Re-crop to the exact interior card width so bottom poppies span full-bleed cleanly
  const cropW = xMax - xMin;
  const cropH = height - Math.round(height * 0.104); // trim bottom frame border cleanly
  await sharp(out, { raw: { width, height, channels } })
    .extract({ left: xMin, top: 0, width: cropW, height: cropH })
    .png()
    .toFile(outputPath);

  console.log(`Saved clean Dayora poppies PNG: ${path.basename(outputPath)} (${cropW}x${cropH})`);
}

/**
 * Render clean matching SVG-to-PNG background plates for all 6 secondary posters.
 * Now ScribeAI gets a crisp, spotless dusk cloud horizon & emerald meadow hill
 * with ZERO ghosting from the original text or chair!
 */
async function generateCleanBackgrounds() {
  // 1. Dayora: pastel cyan-sky fading softly into warm botanical lime
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0.1" y2="1">
          <stop offset="0%" stop-color="#D9F0F0"/>
          <stop offset="46%" stop-color="#EAF2E9"/>
          <stop offset="78%" stop-color="#D8E5B3"/>
          <stop offset="100%" stop-color="#B8C776"/>
        </linearGradient>
        <radialGradient id="glow" cx="72%" cy="18%" r="45%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.7"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1200" height="900" fill="url(#g)"/>
      <rect width="1200" height="900" fill="url(#glow)"/>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'dayora_bg_clean.png'));

  // 2. ScribeAI: clean illustrated dusk sky, warm cream cumulus clouds & sunlit grassy knoll (zero ghosting!)
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0.15" y2="1">
          <stop offset="0%" stop-color="#53728B"/>
          <stop offset="42%" stop-color="#6A9BB7"/>
          <stop offset="70%" stop-color="#8CB5C7"/>
          <stop offset="100%" stop-color="#D8C2A6"/>
        </linearGradient>
        <radialGradient id="cloudWarm" cx="72%" cy="46%" r="45%">
          <stop offset="0%" stop-color="#E7D8C5" stop-opacity="0.82"/>
          <stop offset="65%" stop-color="#B8BFC4" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#8FA8B8" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="cloudLeft" cx="22%" cy="56%" r="42%">
          <stop offset="0%" stop-color="#F0E2D0" stop-opacity="0.78"/>
          <stop offset="100%" stop-color="#7EA2B6" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#7D963E"/>
          <stop offset="35%" stop-color="#4B6627"/>
          <stop offset="100%" stop-color="#1E2C15"/>
        </linearGradient>
        <linearGradient id="hillRim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#98A958" stop-opacity="0.25"/>
          <stop offset="52%" stop-color="#C8C46A" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#5B6E2A" stop-opacity="0.2"/>
        </linearGradient>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="24"/>
        </filter>
        <filter id="softSm" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="10"/>
        </filter>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" stitchTiles="stitch"/>
          <feColorMatrix type="saturate" values="0"/>
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.06"/>
          </feComponentTransfer>
        </filter>
      </defs>
      <rect width="900" height="1200" fill="url(#sky)"/>
      <g filter="url(#soft)">
        <ellipse cx="760" cy="480" rx="290" ry="185" fill="url(#cloudWarm)"/>
        <ellipse cx="620" cy="590" rx="250" ry="145" fill="#E6D7C3" opacity="0.62"/>
        <ellipse cx="190" cy="640" rx="275" ry="170" fill="url(#cloudLeft)"/>
        <ellipse cx="385" cy="710" rx="310" ry="125" fill="#D5D4CF" opacity="0.5"/>
        <ellipse cx="130" cy="470" rx="185" ry="88" fill="#BFC4C8" opacity="0.38"/>
      </g>
      <g filter="url(#softSm)" opacity="0.65">
        <ellipse cx="745" cy="465" rx="130" ry="70" fill="#F2E4D1"/>
        <ellipse cx="210" cy="625" rx="120" ry="62" fill="#F4E7D5"/>
      </g>
      <path d="M-60 930 Q180 865 360 855 Q520 842 680 875 Q820 905 960 940 L960 1240 L-60 1240 Z" fill="url(#hill)"/>
      <path d="M-60 930 Q180 865 360 855 Q520 842 680 875 Q820 905 960 940" fill="none" stroke="url(#hillRim)" stroke-width="20" filter="url(#softSm)"/>
      <rect width="900" height="1200" filter="url(#grain)"/>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'scribeai_bg_clean.png'));

  // 3. Crown Control: crisp off-white architectural paper with sweeping grey arcs & rounded inner white card
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600">
      <rect width="900" height="1600" fill="#ECECEB"/>
      <g fill="none" stroke="#C9C9C7" stroke-width="18" opacity="0.55">
        <ellipse cx="450" cy="40" rx="680" ry="220" transform="rotate(-8 450 40)"/>
        <ellipse cx="460" cy="1480" rx="720" ry="260" transform="rotate(6 460 1480)"/>
        <path d="M-80 1200 Q 420 680 980 980" stroke-width="12"/>
        <path d="M-60 460 Q 450 180 980 560" stroke-width="10"/>
      </g>
      <rect x="78" y="490" width="744" height="800" rx="56" fill="#FFFFFF" opacity="0.96"/>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'crown_control_bg_clean.png'));

  // 4. Nature · Photovore: smooth muted slate-teal studio backdrop
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600">
      <defs>
        <linearGradient id="t" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#8FAEB1"/>
          <stop offset="45%" stop-color="#5B8287"/>
          <stop offset="100%" stop-color="#315055"/>
        </linearGradient>
        <radialGradient id="h" cx="35%" cy="22%" r="55%">
          <stop offset="0%" stop-color="#B9D0D1" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#B9D0D1" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="900" height="1600" fill="url(#t)"/>
      <rect width="900" height="1600" fill="url(#h)"/>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'nature_bg_clean.png'));

  // 5. High Stakes: matte obsidian black with subtle neon lime wireframe arcs
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600">
      <defs>
        <radialGradient id="g" cx="50%" cy="48%" r="55%">
          <stop offset="0%" stop-color="#1A2611"/>
          <stop offset="65%" stop-color="#0B0E0A"/>
          <stop offset="100%" stop-color="#050605"/>
        </radialGradient>
      </defs>
      <rect width="900" height="1600" fill="url(#g)"/>
      <g fill="none" stroke="#8CE03B" stroke-width="1.8" opacity="0.28">
        <ellipse cx="450" cy="800" rx="580" ry="300" transform="rotate(-38 450 800)"/>
        <ellipse cx="450" cy="800" rx="580" ry="300" transform="rotate(38 450 800)"/>
        <line x1="-100" y1="300" x2="1000" y2="1120"/>
        <line x1="1000" y1="320" x2="-100" y2="1100"/>
      </g>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'high_stakes_bg_clean.png'));

  // 6. Fair Queue: crisp white editorial backdrop with fine geometric arcs
  await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
      <defs>
        <linearGradient id="w" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F7F8F9"/>
          <stop offset="100%" stop-color="#ECEFF0"/>
        </linearGradient>
      </defs>
      <rect width="900" height="1200" fill="url(#w)"/>
      <g fill="none" stroke="#2E7A7B" stroke-width="1.2" opacity="0.16">
        <circle cx="450" cy="600" r="340"/>
        <circle cx="450" cy="600" r="460"/>
        <line x1="0" y1="600" x2="900" y2="600"/>
      </g>
    </svg>`)
  )
    .png()
    .toFile(path.join(OUT_DIR, 'fair_queue_bg_clean.png'));

  console.log('Generated all 6 clean background plates.');
}

async function run() {
  const imgDir = path.resolve(process.cwd(), 'src/assets/images');

  await keyMagentaToPng(
    path.join(imgDir, 'scribeai_chair_keyed_1797708408877.jpg'),
    path.join(OUT_DIR, 'scribeai_subject.png')
  );
  await keyMagentaToPng(
    path.join(imgDir, 'crown_subject_keyed_1797708411309.jpg'),
    path.join(OUT_DIR, 'crown_control_subject.png')
  );
  await keyMagentaToPng(
    path.join(imgDir, 'nature_branch_keyed_1797708411164.jpg'),
    path.join(OUT_DIR, 'nature_branch_subject.png')
  );
  await keyMagentaToPng(
    path.join(imgDir, 'high_stakes_bill_keyed_1797708411761.jpg'),
    path.join(OUT_DIR, 'high_stakes_bill_subject.png')
  );
  await keyMagentaToPng(
    path.join(imgDir, 'fair_queue_hourglass_keyed_1797708411408.jpg'),
    path.join(OUT_DIR, 'fair_queue_hourglass_subject.png')
  );

  await extractDayoraPoppies(
    path.resolve(process.cwd(), 'public/assets/aistudio/9989c7e1971026acd7843ae5a7fe58b3_b64cd1b5.jpg'),
    path.join(OUT_DIR, 'dayora_poppies_fg.png')
  );

  await generateCleanBackgrounds();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
