import catalogData from './sceneCatalog.json';
import { assetUrl } from '../utils/assetUrl';
import type { SceneDefinition, SceneTextCopy } from '../types';

export const INITIAL_SCENES: SceneDefinition[] = (catalogData as SceneDefinition[]).map((scene) => ({
  ...scene,
  originalSrc: assetUrl(scene.originalSrc),
  layers: scene.layers.map((layer) => ({
    ...layer,
    src: layer.src ? assetUrl(layer.src) : layer.src,
  })),
}));

export const PRIORITY_SLIDE_SCENES: SceneDefinition[] = INITIAL_SCENES.filter(
  (s) => s.isPrioritySlide
).sort((a, b) => (a.slideIndex ?? 0) - (b.slideIndex ?? 0));

export function generateParallaxSnippet(scene: SceneDefinition, copy: SceneTextCopy): string {
  const layerHtml = scene.layers
    .filter((l) => l.visible)
    .map((layer) => {
      if (layer.isLiveText && layer.kind === 'text') {
        return `  <div class="layer" data-depth="${layer.parallaxSpeed}" style="transform: translateZ(${layer.zDepth}px); opacity: ${layer.opacity};">
    <h1 class="headline">${escapeHtml(copy.headlineLine1)}${copy.headlineLine2 ? `<br />${escapeHtml(copy.headlineLine2)}` : ''}</h1>
  </div>`;
      }
      if (layer.isLiveText && layer.kind === 'subtext') {
        return `  <div class="layer" data-depth="${layer.parallaxSpeed}" style="transform: translateZ(${layer.zDepth}px); opacity: ${layer.opacity};">
    <p class="subtext">${escapeHtml(copy.subtext)}</p>
  </div>`;
      }
      if (layer.src) {
        return `  <img class="layer" src="${layer.src}" alt="${escapeHtml(layer.name)}" data-depth="${layer.parallaxSpeed}" style="transform: translateZ(${layer.zDepth}px); opacity: ${layer.opacity}; filter: blur(${layer.blur}px);" />`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  return `<section class="parallax-scene" id="scene-${scene.id}" style="perspective: 1200px; transform-style: preserve-3d;">
${layerHtml}
</section>

<script>
  const stage = document.getElementById('scene-${scene.id}');
  const layers = stage.querySelectorAll('.layer');
  stage.addEventListener('pointermove', (e) => {
    const r = stage.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    layers.forEach((el) => {
      const speed = parseFloat(el.dataset.depth || '0.5');
      const z = el.style.transform.match(/translateZ\\(([^)]+)\\)/)?.[1] || '0px';
      el.style.transform = \`translate3d(\${-nx * 32 * speed}px, \${-ny * 20 * speed}px, \${z})\`;
    });
  });
</script>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
