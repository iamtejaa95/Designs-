import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('public/assets/layers');
fs.mkdirSync(outDir, { recursive: true });

/**
 * Removes solid pure magenta (#FF00FF) chroma background and despills edge fringes
 * into a clean transparent RGBA PNG.
 */
async function keyMagentaToPng(inputPath: string, outputPath: string, options: {
  threshold: number;
  softness: number;
  despillStrength: number;
}) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const out = Buffer.from(data);

  for (let i = 0; i < data.length; i += channels) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Magenta-ness metric: high R, high B, low G
    const minRB = Math.min(r, b);
    const magentaExcess = minRB - g;
    // Distance to pure #FF00FF in RGB
    const dist = Math.hypot(255 - r, g, 255 - b);

    let alpha = 255;
    if (dist < options.threshold || (magentaExcess > 95 && g < 110)) {
      alpha = 0;
    } else if (dist < options.threshold + options.softness || (magentaExcess > 45 && g < 155)) {
      const tDist = Math.max(0, Math.min(1, (dist - options.threshold) / options.softness));
      const tMag = Math.max(0, Math.min(1, 1 - (magentaExcess - 45) / 55));
      alpha = Math.round(Math.min(tDist, tMag) * 255);
    }

    // Despill magenta fringe on semi-transparent & border pixels
    if (magentaExcess > 18 && alpha > 0) {
      const spill = magentaExcess * options.despillStrength;
      r = Math.max(0, Math.min(255, Math.round(r - spill * 0.55)));
      b = Math.max(0, Math.min(255, Math.round(b - spill * 0.55)));
      g = Math.max(0, Math.min(255, Math.round(g + spill * 0.25)));
    }

    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = alpha;
  }

  await sharp(out, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  console.log(`Saved transparent PNG: ${outputPath} (${width}x${height})`);
}

async function run() {
  await keyMagentaToPng(
    'src/assets/images/less_stress_subject_keyed_1797707359831.jpg',
    path.join(outDir, 'less_stress_subject.png'),
    { threshold: 105, softness: 90, despillStrength: 0.9 }
  );

  await keyMagentaToPng(
    'src/assets/images/railroad_frame_keyed_1797707360126.jpg',
    path.join(outDir, 'railroad_window_frame.png'),
    { threshold: 100, softness: 75, despillStrength: 0.85 }
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
