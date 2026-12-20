import { INITIAL_SCENES } from '../data/scenes';
import { assetUrl } from './assetUrl';

const MOBILE_REBUILT_URLS = [
  assetUrl('/assets/layers/singroup_bg_mobile.png'),
  assetUrl('/assets/layers/singroup_meadow_fg_mobile.png'),
  assetUrl('/assets/layers/railroad_bg_mobile.png'),
  assetUrl('/assets/layers/railroad_window_frame_mobile.png'),
];

// Keep decoded Image objects alive in memory so Chromium/Safari never evicts bitmaps before paint
const DECODED_CACHE = new Map<string, HTMLImageElement>();

export function collectSceneImageUrls(): string[] {
  const priority: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (target: string[], url?: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    target.push(url);
  };

  const sorted = [...INITIAL_SCENES].sort((a, b) => a.order - b.order);
  for (const scene of sorted) {
    if (scene.isPrioritySlide) {
      for (const layer of scene.layers) {
        pushUnique(priority, layer.src);
      }
    }
  }

  for (const url of MOBILE_REBUILT_URLS) {
    pushUnique(priority, url);
  }

  for (const scene of sorted) {
    pushUnique(priority, scene.originalSrc);
  }

  return priority;
}

function loadAndDecodeImage(src: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  const cached = DECODED_CACHE.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'sync';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    img.onload = () => {
      DECODED_CACHE.set(src, img);
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = src;

    if (img.complete && img.naturalWidth > 0) {
      DECODED_CACHE.set(src, img);
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    }
  });
}

export async function preloadAllSceneLayers(options?: {
  onProgress?: (progress: number, loaded: number, total: number) => void;
  timeoutMs?: number;
}): Promise<void> {
  const urls = collectSceneImageUrls();
  const total = urls.length;
  if (total === 0) {
    options?.onProgress?.(1, 0, 0);
    return;
  }

  let completed = 0;
  options?.onProgress?.(0, 0, total);

  const allDone = Promise.all(
    urls.map((url) =>
      loadAndDecodeImage(url).then(() => {
        completed += 1;
        options?.onProgress?.(completed / total, completed, total);
      })
    )
  ).then(() => undefined);

  const timeoutMs = options?.timeoutMs ?? 4500;
  await Promise.race([
    allDone,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}
