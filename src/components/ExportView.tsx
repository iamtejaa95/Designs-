import { useEffect, useState } from 'react';
import { Check, Code2, Copy, Download, FileCode2, Layers } from 'lucide-react';
import { generateParallaxSnippet } from '../data/scenes';
import type { SceneDefinition, SceneTextCopy } from '../types';

interface ExportViewProps {
  scene: SceneDefinition;
  copy: SceneTextCopy;
}

export default function ExportView({ scene, copy }: ExportViewProps) {
  const [pythonCode, setPythonCode] = useState<string>('');
  const [copiedId, setCopiedId] = useState<'html' | 'python' | 'cli' | null>(null);

  const htmlSnippet = generateParallaxSnippet(scene, copy);
  const cliCommand = `python scripts/generate_and_segment_layers.py --input-image ./public${scene.originalSrc} --local-segment --output-dir ./exports/${scene.id}`;

  useEffect(() => {
    fetch('/api/python-script')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.code) setPythonCode(data.code);
      })
      .catch(() => {
        // leave empty if server endpoint unavailable
      });
  }, []);

  const copyText = (text: string, id: 'html' | 'python' | 'cli') => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const downloadPythonScript = () => {
    if (!pythonCode) return;
    const blob = new Blob([pythonCode], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'generate_and_segment_layers.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  const rasterLayers = scene.layers.filter((l) => !l.isLiveText && Boolean(l.src));

  return (
    <div className="studio-scroll h-full overflow-y-auto px-5 py-6 md:px-10 md:py-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <p className="font-mono text-[10px] tracking-[0.2em] text-[#F2B705] uppercase">
            Export Assets &amp; Pipeline
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-[#F5F3EE] md:text-3xl">
            {scene.title} — Layers &amp; Code
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#9C9AA0]">
            Download individual full-canvas PNG layers, copy the live 3D parallax snippet, or run the standalone Python prompt-to-layer segmentation script.
          </p>
        </div>

        {/* Downloadable Raster Layers */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#F5F3EE]">
            <Layers className="h-4 w-4 text-[#F2B705]" />
            <span>Raster Layer Assets ({rasterLayers.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {rasterLayers.map((layer) => (
              <div
                key={layer.id}
                className="overflow-hidden rounded-xl border border-[#26262A] bg-[#141416]"
              >
                <div className="checkerboard-sm aspect-[4/3] overflow-hidden border-b border-[#26262A]">
                  <img
                    src={layer.src}
                    alt={layer.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#F5F3EE]">{layer.name}</p>
                    <p className="font-mono text-[10px] text-[#9C9AA0] uppercase tabular-nums">
                      {layer.kind} · Z{layer.zDepth >= 0 ? `+${layer.zDepth}` : layer.zDepth}
                    </p>
                  </div>
                  <a
                    href={layer.src}
                    download={`${scene.id}_${layer.kind}.png`}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#26262A] bg-[#1D1D22] px-2.5 text-[11px] font-medium text-[#F5F3EE] transition-colors hover:border-[#F2B705]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    PNG
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* HTML/CSS/JS Parallax Snippet */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#F5F3EE]">
              <Code2 className="h-4 w-4 text-[#F2B705]" />
              <span>Parallax HTML + JS Snippet</span>
            </div>
            <button
              type="button"
              onClick={() => copyText(htmlSnippet, 'html')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#26262A] bg-[#141416] px-3 py-1.5 text-[11px] font-medium text-[#F5F3EE] hover:border-[#F2B705]"
            >
              {copiedId === 'html' ? <Check className="h-3.5 w-3.5 text-[#F2B705]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === 'html' ? 'Copied' : 'Copy snippet'}
            </button>
          </div>
          <pre className="studio-scroll max-h-64 overflow-auto rounded-xl border border-[#26262A] bg-[#0E0E10] p-4 font-mono text-[11px] leading-relaxed text-[#D8D6D0]">
            {htmlSnippet}
          </pre>
        </section>

        {/* Python Prompt -> Composite -> Segmentation Script */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#F5F3EE]">
              <FileCode2 className="h-4 w-4 text-[#F2B705]" />
              <span>Python Segmentation Script</span>
              <span className="font-mono text-[10px] text-[#9C9AA0]">
                scripts/generate_and_segment_layers.py
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(pythonCode, 'python')}
                disabled={!pythonCode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#26262A] bg-[#141416] px-3 py-1.5 text-[11px] font-medium text-[#F5F3EE] hover:border-[#F2B705] disabled:opacity-40"
              >
                {copiedId === 'python' ? <Check className="h-3.5 w-3.5 text-[#F2B705]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedId === 'python' ? 'Copied' : 'Copy Python'}
              </button>
              <button
                type="button"
                onClick={downloadPythonScript}
                disabled={!pythonCode}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F2B705] px-3 py-1.5 text-[11px] font-semibold text-[#0A0A0B] hover:opacity-90 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Download .py
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#26262A] bg-[#141416] px-3.5 py-2.5">
            <code className="truncate font-mono text-[11px] text-[#E4E2DC]">{cliCommand}</code>
            <button
              type="button"
              onClick={() => copyText(cliCommand, 'cli')}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#26262A] bg-[#1D1D22] px-2.5 py-1 font-mono text-[10px] text-[#F5F3EE] hover:border-[#F2B705]"
            >
              {copiedId === 'cli' ? <Check className="h-3 w-3 text-[#F2B705]" /> : <Copy className="h-3 w-3" />}
              {copiedId === 'cli' ? 'Copied' : 'Copy CLI'}
            </button>
          </div>

          <pre className="studio-scroll max-h-96 overflow-auto rounded-xl border border-[#26262A] bg-[#0E0E10] p-4 font-mono text-[11px] leading-relaxed text-[#D8D6D0]">
            {pythonCode || '# Loading scripts/generate_and_segment_layers.py...'}
          </pre>
        </section>
      </div>
    </div>
  );
}
