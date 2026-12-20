import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = 'gemini-nano-banana-3';
const LAYERS_DIR = path.join(__dirname, 'public', 'assets', 'layers');
const MANIFEST_PATH = path.join(LAYERS_DIR, 'manifest.json');
const CATALOG_PATH = path.join(__dirname, 'src', 'data', 'sceneCatalog.json');
const PYTHON_SCRIPT_PATH = path.join(__dirname, 'scripts', 'generate_and_segment_layers.py');

interface RawLayer {
  id: string;
  name: string;
  kind: string;
  src?: string;
  visible: boolean;
  opacity: number;
  blur: number;
  zDepth: number;
  parallaxSpeed: number;
  description?: string;
  isLiveText?: boolean;
}

interface RawScene {
  id: string;
  title: string;
  originalSrc: string;
  aspectRatio: string;
  decomposePrompt: string;
  layers: RawLayer[];
  generatedAt?: string;
  [key: string]: unknown;
}

interface PersistedManifest {
  [sceneId: string]: {
    generatedAt: string;
    layers: RawLayer[];
  };
}

function readCatalog(): RawScene[] {
  const raw = fs.readFileSync(CATALOG_PATH, 'utf-8');
  return JSON.parse(raw) as RawScene[];
}

function readManifest(): PersistedManifest {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as PersistedManifest;
    }
  } catch {
    // ignore malformed manifest
  }
  return {};
}

function writeManifest(manifest: PersistedManifest): void {
  fs.mkdirSync(LAYERS_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');
}

function getMergedScenes(): RawScene[] {
  const catalog = readCatalog();
  const manifest = readManifest();
  return catalog.map((scene) => {
    const saved = manifest[scene.id];
    if (!saved) return scene;
    return {
      ...scene,
      generatedAt: saved.generatedAt,
      layers: saved.layers,
    };
  });
}

function createGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function extractImageBlocks(interaction: unknown): Array<{ data: string; mimeType: string }> {
  const results: Array<{ data: string; mimeType: string }> = [];
  const obj = interaction as {
    steps?: Array<{
      type?: string;
      outputs?: Array<{ type?: string; data?: string; mime_type?: string }>;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };
  const steps = obj?.steps ?? [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    const items = step.outputs ?? step.content ?? [];
    for (const item of items) {
      if (item?.type === 'image' && typeof item.data === 'string' && item.data.length > 0) {
        results.push({ data: item.data, mimeType: item.mime_type || 'image/png' });
      }
    }
  }
  return results;
}

function formatApiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; statusCode?: number; message?: string };
  const status = typeof err?.status === 'number' ? err.status : typeof err?.statusCode === 'number' ? err.statusCode : 500;
  const message = err?.message || 'Unexpected error during layer generation.';
  return { status, message };
}

function resolvePublicImagePath(publicUrl: string): string {
  const normalized = publicUrl.replace(/^\/+/, '');
  const candidate = path.resolve(__dirname, 'public', normalized);
  const publicRoot = path.resolve(__dirname, 'public');
  if (!candidate.startsWith(publicRoot)) {
    throw new Error('Invalid asset path.');
  }
  return candidate;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/scenes', (_req, res) => {
    try {
      res.json({ scenes: getMergedScenes() });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/python-script', (_req, res) => {
    try {
      const code = fs.readFileSync(PYTHON_SCRIPT_PATH, 'utf-8');
      res.json({
        filename: 'generate_and_segment_layers.py',
        code,
      });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/scenes/:id/decompose', async (req, res) => {
    try {
      const sceneId = String(req.params.id || '').trim();
      const catalog = readCatalog();
      const scene = catalog.find((s) => s.id === sceneId);
      if (!scene) {
        res.status(404).json({ error: `Scene "${sceneId}" not found.` });
        return;
      }

      const sourcePath = resolvePublicImagePath(scene.originalSrc);
      if (!fs.existsSync(sourcePath)) {
        res.status(404).json({ error: 'Original reference image file is missing.' });
        return;
      }

      const sourceBytes = fs.readFileSync(sourcePath);
      const sourceBase64 = sourceBytes.toString('base64');
      const mimeType = sourcePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

      if (process.env.ENABLE_PAID_DECOMPOSITION !== 'true') {
        res.status(403).json({
          error:
            'Live cloud layer splitting requires a paid API key. You can use the 4 pre-built layered scenes here or run scripts/generate_and_segment_layers.py --local-segment offline.',
        });
        return;
      }

      const ai = createGenAIClient();
      const customPrompt =
        typeof req.body?.prompt === 'string' && req.body.prompt.trim().length > 0
          ? req.body.prompt.trim()
          : scene.decomposePrompt;

      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        input: [
          { type: 'image', data: sourceBase64, mime_type: mimeType },
          { type: 'text', text: customPrompt },
        ],
        generation_config: { thinking_level: 'high' } as Record<string, unknown>,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          aspect_ratio: scene.aspectRatio,
        } as Record<string, unknown>,
      });

      const blocks = extractImageBlocks(interaction);
      if (blocks.length === 0) {
        res.status(502).json({ error: 'Model returned no image layers for this composition.' });
        return;
      }

      fs.mkdirSync(LAYERS_DIR, { recursive: true });
      const ts = Date.now();
      const roleTemplates: Array<{ kind: string; name: string; zDepth: number; speed: number; desc: string }> = [
        { kind: 'background', name: 'Background Plate', zDepth: -120, speed: 0.25, desc: 'Inpainted background layer with subjects removed.' },
        { kind: 'subject', name: 'Hero Subject', zDepth: 35, speed: 0.85, desc: 'Isolated transparent RGBA subject cutout.' },
        { kind: 'foreground', name: 'Foreground Element', zDepth: 120, speed: 1.32, desc: 'Transparent RGBA foreground framing elements.' },
        { kind: 'text', name: 'Graphic Overlay', zDepth: 165, speed: 1.05, desc: 'Extracted graphic accents and original display marks.' },
      ];

      const nextLayers: RawLayer[] = blocks.map((block, idx) => {
        const filename = `${scene.id}_layer_${idx}_${ts}.png`;
        const outPath = path.join(LAYERS_DIR, filename);
        fs.writeFileSync(outPath, Buffer.from(block.data, 'base64'));
        const meta = roleTemplates[idx] ?? {
          kind: 'accent',
          name: `Extra Layer ${idx + 1}`,
          zDepth: 165 + (idx - 3) * 28,
          speed: 1.15,
          desc: 'Additional decomposed transparent RGBA layer.',
        };
        return {
          id: `${scene.id}-gen-${idx}`,
          name: meta.name,
          kind: meta.kind,
          src: `/assets/layers/${filename}`,
          visible: meta.kind !== 'text',
          opacity: 1,
          blur: 0,
          zDepth: meta.zDepth,
          parallaxSpeed: meta.speed,
          description: meta.desc,
        };
      });

      // Keep live editable HTML text & subtext layers on top so copy remains editable.
      const liveTextLayers = scene.layers.filter((l) => l.isLiveText);
      for (const live of liveTextLayers) {
        nextLayers.push({ ...live, visible: true });
      }

      const generatedAt = new Date().toISOString();
      const manifest = readManifest();
      manifest[scene.id] = { generatedAt, layers: nextLayers };
      writeManifest(manifest);

      res.json({
        scene: {
          ...scene,
          generatedAt,
          layers: nextLayers,
        },
        layerCount: blocks.length,
      });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/scenes/:id/layer', async (req, res) => {
    try {
      const sceneId = String(req.params.id || '').trim();
      const layerId = String(req.body?.layerId || '').trim();
      const instruction = String(req.body?.instruction || '').trim();

      const merged = getMergedScenes();
      const scene = merged.find((s) => s.id === sceneId);
      if (!scene) {
        res.status(404).json({ error: `Scene "${sceneId}" not found.` });
        return;
      }

      const targetLayer = scene.layers.find((l) => l.id === layerId);
      if (!targetLayer || targetLayer.isLiveText) {
        res.status(400).json({ error: 'Select a raster image layer to regenerate.' });
        return;
      }

      const sourcePath = resolvePublicImagePath(scene.originalSrc);
      const sourceBase64 = fs.readFileSync(sourcePath).toString('base64');
      const mimeType = sourcePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

      if (process.env.ENABLE_PAID_DECOMPOSITION !== 'true') {
        res.status(403).json({
          error:
            'Single-layer cloud regeneration requires a paid API key. Use the layer sliders, live text editor, or offline Python script (--local-segment) instead.',
        });
        return;
      }

      const ai = createGenAIClient();
      const prompt = instruction
        ? `From this reference composition, output only a single full-canvas PNG for the "${targetLayer.name}" (${targetLayer.kind}) layer. ${instruction}`
        : `From this reference composition, cleanly regenerate only the full-canvas PNG for the "${targetLayer.name}" (${targetLayer.kind}) layer, keeping exact scale and placement with transparent background where appropriate.`;

      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        input: [
          { type: 'image', data: sourceBase64, mime_type: mimeType },
          { type: 'text', text: prompt },
        ],
        generation_config: { thinking_level: 'high' } as Record<string, unknown>,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          aspect_ratio: scene.aspectRatio,
        } as Record<string, unknown>,
      });

      const blocks = extractImageBlocks(interaction);
      if (blocks.length === 0) {
        res.status(502).json({ error: 'Model returned no image for this layer.' });
        return;
      }

      fs.mkdirSync(LAYERS_DIR, { recursive: true });
      const filename = `${scene.id}_${targetLayer.kind}_${Date.now()}.png`;
      fs.writeFileSync(path.join(LAYERS_DIR, filename), Buffer.from(blocks[0].data, 'base64'));

      const updatedLayers = scene.layers.map((l) =>
        l.id === targetLayer.id ? { ...l, src: `/assets/layers/${filename}`, visible: true } : l
      );
      const generatedAt = new Date().toISOString();
      const manifest = readManifest();
      manifest[scene.id] = { generatedAt, layers: updatedLayers };
      writeManifest(manifest);

      res.json({
        scene: { ...scene, generatedAt, layers: updatedLayers },
        updatedLayerId: targetLayer.id,
      });
    } catch (error) {
      const { status, message } = formatApiError(error);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Layerform server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
