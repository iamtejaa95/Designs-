import { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import type { SceneDefinition, SceneLayer, SceneTextCopy } from '../types';

interface StudioInspectorProps {
  scene: SceneDefinition;
  copy: SceneTextCopy;
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onUpdateLayer: (layerId: string, patch: Partial<SceneLayer>) => void;
  onUpdateCopy: (patch: Partial<SceneTextCopy>) => void;
  onDecomposeScene: (promptOverride?: string) => Promise<void>;
  onRegenerateLayer: (layerId: string) => Promise<void>;
  isGenerating: boolean;
  regeneratingLayerId: string | null;
  errorMessage: string | null;
}

export default function StudioInspector({
  scene,
  copy,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayer,
  onUpdateCopy,
  onDecomposeScene,
  onRegenerateLayer,
  isGenerating,
  regeneratingLayerId,
  errorMessage,
}: StudioInspectorProps) {
  const [activeTab, setActiveTab] = useState<'layers' | 'text' | 'ai'>('layers');
  const [promptText, setPromptText] = useState(scene.decomposePrompt);

  const selectedLayer =
    scene.layers.find((l) => l.id === selectedLayerId) ?? scene.layers[0];

  const handleTabPromptSync = () => {
    setPromptText(scene.decomposePrompt);
    setActiveTab('ai');
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#26262A] bg-[#141416] md:w-[340px] md:shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#26262A] px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-[#F5F3EE]">
            {scene.title}
          </h2>
          <p className="truncate font-mono text-[10px] text-[#9C9AA0] uppercase tracking-[0.1em]">
            {scene.aspectRatio} · {scene.layers.length} layers
          </p>
        </div>
        <button
          type="button"
          onClick={() => onDecomposeScene(promptText)}
          disabled={isGenerating}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#F2B705] px-3 text-[11px] font-semibold text-[#0A0A0B] transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
        >
          {isGenerating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {isGenerating ? 'Splitting...' : 'Split Layers'}
        </button>
      </div>

      {/* Mode tabs */}
      <div className="grid grid-cols-3 border-b border-[#26262A] bg-[#101012]">
        <button
          type="button"
          onClick={() => setActiveTab('layers')}
          className={`py-2.5 text-[11px] font-medium tracking-wide transition-colors ${
            activeTab === 'layers'
              ? 'border-b-2 border-[#F2B705] text-[#F5F3EE]'
              : 'text-[#9C9AA0] hover:text-[#F5F3EE]'
          }`}
        >
          Layers
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('text')}
          className={`py-2.5 text-[11px] font-medium tracking-wide transition-colors ${
            activeTab === 'text'
              ? 'border-b-2 border-[#F2B705] text-[#F5F3EE]'
              : 'text-[#9C9AA0] hover:text-[#F5F3EE]'
          }`}
        >
          Live Text
        </button>
        <button
          type="button"
          onClick={handleTabPromptSync}
          className={`py-2.5 text-[11px] font-medium tracking-wide transition-colors ${
            activeTab === 'ai'
              ? 'border-b-2 border-[#F2B705] text-[#F5F3EE]'
              : 'text-[#9C9AA0] hover:text-[#F5F3EE]'
          }`}
        >
          Prompt
        </button>
      </div>

      {errorMessage && (
        <div className="mx-3 mt-3 rounded-lg border border-red-500/35 bg-red-950/40 px-3 py-2 text-[11px] text-red-200 leading-relaxed">
          {errorMessage}
        </div>
      )}

      {/* Content */}
      <div className="studio-scroll flex-1 overflow-y-auto p-3.5 space-y-4">
        {activeTab === 'layers' && (
          <>
            <div className="space-y-1.5">
              {[...scene.layers].reverse().map((layer) => {
                const selected = selectedLayer?.id === layer.id;
                const busy = regeneratingLayerId === layer.id;
                return (
                  <div
                    key={layer.id}
                    onClick={() => onSelectLayer(layer.id)}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 transition-colors ${
                      selected
                        ? 'border-[#F2B705]/70 bg-[#1D1D22]'
                        : 'border-[#26262A] bg-[#17171B] hover:border-[#3A3A42]'
                    }`}
                  >
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 ${
                        layer.isLiveText ? 'bg-[#1F1F24]' : 'checkerboard-sm'
                      }`}
                    >
                      {layer.isLiveText ? (
                        <Type className="h-4 w-4 text-[#F2B705]" />
                      ) : layer.src ? (
                        <img
                          src={layer.src}
                          alt={layer.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5 text-[#9C9AA0]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[#F5F3EE]">
                        {layer.name}
                      </p>
                      <p className="font-mono text-[10px] text-[#9C9AA0] uppercase tabular-nums">
                        {layer.kind} · Z{layer.zDepth >= 0 ? `+${layer.zDepth}` : layer.zDepth}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      {!layer.isLiveText && layer.src && (
                        <>
                          <button
                            type="button"
                            disabled={busy || isGenerating}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRegenerateLayer(layer.id);
                            }}
                            title="Regenerate layer"
                            className="grid h-7 w-7 place-items-center rounded-md text-[#9C9AA0] hover:bg-white/10 hover:text-[#F5F3EE] disabled:opacity-40"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F2B705]" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <a
                            href={layer.src}
                            download={`${scene.id}_${layer.kind}.png`}
                            onClick={(e) => e.stopPropagation()}
                            title="Download PNG layer"
                            className="grid h-7 w-7 place-items-center rounded-md text-[#9C9AA0] hover:bg-white/10 hover:text-[#F5F3EE]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateLayer(layer.id, { visible: !layer.visible });
                        }}
                        title={layer.visible ? 'Hide layer' : 'Show layer'}
                        className={`grid h-7 w-7 place-items-center rounded-md transition-colors ${
                          layer.visible
                            ? 'text-[#F5F3EE] hover:bg-white/10'
                            : 'text-[#5C5B61] hover:bg-white/10 hover:text-[#F5F3EE]'
                        }`}
                      >
                        {layer.visible ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedLayer && (
              <div className="space-y-3.5 rounded-xl border border-[#26262A] bg-[#111113] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] tracking-[0.14em] text-[#F2B705] uppercase">
                    Layer Transform
                  </span>
                  <span className="truncate max-w-[140px] text-[11px] text-[#9C9AA0]">
                    {selectedLayer.name}
                  </span>
                </div>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9C9AA0]">Z-Depth</span>
                    <span className="font-mono text-[#F5F3EE] tabular-nums">
                      {selectedLayer.zDepth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={200}
                    step={5}
                    value={selectedLayer.zDepth}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { zDepth: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9C9AA0]">Parallax Speed</span>
                    <span className="font-mono text-[#F5F3EE] tabular-nums">
                      {selectedLayer.parallaxSpeed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={selectedLayer.parallaxSpeed}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        parallaxSpeed: Number(e.target.value),
                      })
                    }
                    className="studio-slider"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9C9AA0]">Opacity</span>
                    <span className="font-mono text-[#F5F3EE] tabular-nums">
                      {Math.round(selectedLayer.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={selectedLayer.opacity}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { opacity: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9C9AA0]">Optical Blur</span>
                    <span className="font-mono text-[#F5F3EE] tabular-nums">
                      {selectedLayer.blur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={1}
                    value={selectedLayer.blur}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { blur: Number(e.target.value) })
                    }
                    className="studio-slider"
                  />
                </label>

                {selectedLayer.description && (
                  <p className="border-t border-[#26262A] pt-2.5 text-[11px] leading-relaxed text-[#9C9AA0]">
                    {selectedLayer.description}
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'text' && (
          <div className="space-y-3.5">
            <p className="text-[11px] leading-relaxed text-[#9C9AA0]">
              All typography renders as live editable HTML layers above or behind the raster cutouts.
            </p>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#9C9AA0] uppercase">
                Eyebrow / Badge
              </span>
              <input
                type="text"
                value={copy.eyebrow ?? ''}
                onChange={(e) => onUpdateCopy({ eyebrow: e.target.value })}
                className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] px-3 py-2 text-xs text-[#F5F3EE] outline-none focus:border-[#F2B705]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#9C9AA0] uppercase">
                Headline Line 1
              </span>
              <input
                type="text"
                value={copy.headlineLine1}
                onChange={(e) => onUpdateCopy({ headlineLine1: e.target.value })}
                className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] px-3 py-2 text-xs text-[#F5F3EE] outline-none focus:border-[#F2B705]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#9C9AA0] uppercase">
                Headline Line 2
              </span>
              <input
                type="text"
                value={copy.headlineLine2 ?? ''}
                onChange={(e) => onUpdateCopy({ headlineLine2: e.target.value })}
                className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] px-3 py-2 text-xs text-[#F5F3EE] outline-none focus:border-[#F2B705]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#9C9AA0] uppercase">
                Subtext
              </span>
              <textarea
                rows={3}
                value={copy.subtext}
                onChange={(e) => onUpdateCopy({ subtext: e.target.value })}
                className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] px-3 py-2 text-xs text-[#F5F3EE] outline-none focus:border-[#F2B705]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-mono text-[10px] tracking-[0.12em] text-[#9C9AA0] uppercase">
                CTA Button / Signature
              </span>
              <input
                type="text"
                value={copy.signature ?? copy.ctaLabel ?? ''}
                onChange={(e) =>
                  onUpdateCopy(
                    scene.id === 'franklin'
                      ? { signature: e.target.value }
                      : { ctaLabel: e.target.value }
                  )
                }
                className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] px-3 py-2 text-xs text-[#F5F3EE] outline-none focus:border-[#F2B705]"
              />
            </label>
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="space-y-3">
            <p className="text-[11px] leading-relaxed text-[#9C9AA0]">
              Runs native full-canvas RGBA layer decomposition on the server using the reference artwork for <strong className="text-[#F5F3EE]">{scene.title}</strong>.
            </p>
            <textarea
              rows={8}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              className="w-full rounded-lg border border-[#26262A] bg-[#0E0E10] p-3 font-mono text-[11px] leading-relaxed text-[#E4E2DC] outline-none focus:border-[#F2B705]"
            />
            <button
              type="button"
              onClick={() => onDecomposeScene(promptText)}
              disabled={isGenerating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F2B705] px-4 py-2.5 text-xs font-semibold text-[#0A0A0B] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {isGenerating ? 'Decomposing PNG layers...' : 'Generate 4 Aligned PNG Layers'}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
