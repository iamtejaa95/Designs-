import { useEffect, useRef, useState } from 'react';
import {
  motion,
  useAnimationFrame,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import type { MotionValue } from 'motion/react';
import { Layers, Monitor, Smartphone, Sparkles } from 'lucide-react';
import { assetUrl } from '../utils/assetUrl';
import type { SceneDefinition, SceneLayer, SceneTextCopy, ViewportMode } from '../types';

export interface LayerRevealProgress {
  bg: MotionValue<number>;
  fg: MotionValue<number>;
  text: MotionValue<number>;
  bgOffset?: MotionValue<number>;
  fgOffset?: MotionValue<number>;
  textOffset?: MotionValue<number>;
}

interface ParallaxSlideStageProps {
  scene: SceneDefinition;
  copy: SceneTextCopy;
  viewportMode: ViewportMode;
  exploded: boolean;
  compareOriginal: boolean;
  selectedLayerId: string | null;
  onSelectLayer?: (layerId: string) => void;
  onUpdateCopy?: (patch: Partial<SceneTextCopy>) => void;
  compact?: boolean;
  fullBleed?: boolean;
  isActive?: boolean;
  seamless?: boolean;
  renderBand?: 'all' | 'background' | 'foreground' | 'text';
  sharedSpring?: { x: MotionValue<number>; y: MotionValue<number> };
  scrollOffset?: MotionValue<number>;
  scrollVelocity?: MotionValue<number>;
  layerReveal?: LayerRevealProgress;
}

const CINEMA_EASE = [0.16, 1, 0.3, 1] as const;
// Grounded weighted spring so poster layers breathe smoothly without drifting off contact points
const DEPTH_SPRING = { stiffness: 82, damping: 24, mass: 0.82 };

function getLayer(
  scene: SceneDefinition,
  kind: SceneLayer['kind'],
  indexFallback?: number
): SceneLayer | undefined {
  const byKind = scene.layers.find((l) => l.kind === kind);
  if (byKind) return byKind;
  if (typeof indexFallback === 'number') return scene.layers[indexFallback];
  return undefined;
}

function MaskedRevealLine({
  text,
  delay = 0,
  isActive = true,
  instant = false,
  className = '',
  style,
}: {
  text: string;
  delay?: number;
  isActive?: boolean;
  instant?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const reduced = useReducedMotion();
  return (
    <span className="inline-block overflow-hidden align-top py-1 -my-1">
      <motion.span
        key={text}
        className={`inline-block will-change-transform ${className}`}
        style={style}
        initial={reduced || instant ? false : { y: '104%', opacity: 0, filter: 'blur(6px)', letterSpacing: '0.024em' }}
        animate={
          isActive || instant
            ? { y: '0%', opacity: 1, filter: 'blur(0px)', letterSpacing: '0em' }
            : { y: '28%', opacity: 0.45, filter: 'blur(3px)', letterSpacing: '0.014em' }
        }
        transition={{ duration: reduced || instant ? 0 : 0.94, delay: isActive && !instant ? delay : 0, ease: CINEMA_EASE }}
      >
        {text}
      </motion.span>
    </span>
  );
}

export default function ParallaxSlideStage({
  scene,
  copy,
  viewportMode,
  exploded,
  compareOriginal,
  selectedLayerId,
  onSelectLayer,
  onUpdateCopy,
  compact = false,
  fullBleed = false,
  isActive = true,
  seamless = false,
  renderBand = 'all',
  sharedSpring,
  scrollOffset,
  scrollVelocity,
  layerReveal,
}: ParallaxSlideStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [splitPos, setSplitPos] = useState(50);
  const [editingField, setEditingField] = useState<'headlineLine1' | 'headlineLine2' | 'subtext' | null>(null);

  const reduced = useReducedMotion();

  const fallbackScroll = useMotionValue(0);
  const fallbackVelocity = useMotionValue(0);
  const fallbackOne = useMotionValue(1);
  const fallbackZero = useMotionValue(0);

  const activeScroll = scrollOffset ?? fallbackScroll;
  const activeVelocity = scrollVelocity ?? fallbackVelocity;

  const hasLayerReveal = Boolean(layerReveal && !reduced);
  const bgProg = layerReveal?.bg ?? fallbackOne;
  const fgProg = layerReveal?.fg ?? fallbackOne;
  const textProg = layerReveal?.text ?? fallbackOne;

  const bgSweepY = layerReveal?.bgOffset ?? fallbackZero;
  const fgSweepY = layerReveal?.fgOffset ?? fallbackZero;
  const textSweepY = layerReveal?.textOffset ?? fallbackZero;

  const inputX = useMotionValue(0);
  const inputY = useMotionValue(0);
  const combinedX = useMotionValue(0);
  const combinedY = useMotionValue(0);
  const localSpringX = useSpring(combinedX, DEPTH_SPRING);
  const localSpringY = useSpring(combinedY, DEPTH_SPRING);
  const springX = sharedSpring?.x ?? localSpringX;
  const springY = sharedSpring?.y ?? localSpringY;

  useAnimationFrame(() => {
    if (sharedSpring || reduced || !isActive) return;
    // Direct grounded tracking without autonomous bobbing so elements stay anchored inside the poster
    combinedX.set(inputX.get());
    combinedY.set(inputY.get());
  });

  useEffect(() => {
    if (sharedSpring) return;
    if (reduced || !isActive) {
      inputX.set(0);
      inputY.set(0);
      combinedX.set(0);
      combinedY.set(0);
      return;
    }

    const updateFromCoords = (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
      inputX.set(nx);
      inputY.set(ny);
    };

    const onPointerMove = (e: PointerEvent) => updateFromCoords(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) updateFromCoords(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onLeave = () => {
      inputX.set(0);
      inputY.set(0);
    };
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      inputX.set(Math.max(-1, Math.min(1, e.gamma / 28)));
      inputY.set(Math.max(-1, Math.min(1, (e.beta - 35) / 28)));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [combinedX, combinedY, inputX, inputY, isActive, reduced, sharedSpring]);

  useEffect(() => {
    inputX.set(0);
    inputY.set(0);
    setEditingField(null);
  }, [scene.id, inputX, inputY]);

  const bgLayer = getLayer(scene, 'background', 0);
  const subjectLayer = getLayer(scene, 'subject');
  const fgLayer = getLayer(scene, 'foreground');
  const textLayer = getLayer(scene, 'text');
  const subtextLayer = getLayer(scene, 'subtext');

  const rate = compact ? 0.65 : 1;
  const scrollRate = fullBleed && !compact ? 0.35 : 0;

  // Tightly grounded poster perspective: rich horizontal depth, locked vertical contact so legs/meadows never lift off the ground
  const bgX = useTransform(springX, (v) => v * -6 * rate);
  const bgY = useTransform([springY, activeScroll, activeVelocity], ([py, sy, sv]: number[]) =>
    py * -2.5 * rate + (sy * -4 - sv * 3) * scrollRate
  );

  const ghostX = useTransform(springX, (v) => v * -4 * rate);

  const textX = useTransform(springX, (v) => v * 7 * rate);
  const textY = useTransform([springY, activeScroll, activeVelocity], ([py, sy, sv]: number[]) =>
    py * 4.5 * rate + (sy * 7 + sv * 4) * scrollRate
  );

  const subjectX = useTransform(springX, (v) => v * 5.5 * rate);
  const subjectY = useTransform([springY, activeScroll, activeVelocity], ([py, sy, sv]: number[]) =>
    py * 1.2 * rate + (sy * 2 + sv * 2) * scrollRate
  );

  const subX = useTransform(springX, (v) => v * 8 * rate);
  const subY = useTransform([springY, activeScroll, activeVelocity], ([py, sy, sv]: number[]) =>
    py * 4.5 * rate + (sy * 7 + sv * 4) * scrollRate
  );

  const fgX = useTransform(springX, (v) => v * 9.5 * rate);
  const fgY = useTransform([springY, activeScroll, activeVelocity], ([py, sy, sv]: number[]) =>
    py * 2.5 * rate + (sy * 4 + sv * 3) * scrollRate
  );

  const sheenX = useTransform(springX, (v) => 50 + v * 28);
  const sheenY = useTransform(springY, (v) => 50 + v * 24);
  const specularSheen = useMotionTemplate`radial-gradient(circle 52% at ${sheenX}% ${sheenY}%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 38%, transparent 72%)`;

  // Real-time optical shutter motion blur driven by scroll velocity (crisp & noticeable during motion, 0px at rest)
  const bgMotionBlur = useTransform(activeVelocity, (sv) =>
    reduced || !fullBleed ? 0 : Math.min(6, Math.abs(sv) * 7.5)
  );
  const fgMotionBlur = useTransform(activeVelocity, (sv) =>
    reduced || !fullBleed ? 0 : Math.min(8.5, Math.abs(sv) * 10.5)
  );
  const textMotionBlur = useTransform(activeVelocity, (sv) =>
    reduced || !fullBleed ? 0 : Math.min(6.5, Math.abs(sv) * 8)
  );
  const textMotionStretch = useTransform(activeVelocity, (sv) =>
    reduced || !fullBleed ? 1 : 1 + Math.min(0.05, Math.abs(sv) * 0.045)
  );

  // Per-slide resting optical Depth-of-Field (far planes softened, focal subject/type razor sharp)
  const bgDof =
    scene.id === 'railroad'
      ? 2.6
      : scene.id === 'singroup'
        ? 1.4
        : scene.id === 'less-stress'
          ? 1.2
          : scene.id === 'franklin'
            ? 0.4
            : 0;
  const fgDof =
    scene.id === 'singroup'
      ? 2.1
      : scene.id === 'railroad'
        ? 1.1
        : scene.id === 'franklin'
          ? 1.5
          : scene.id === 'less-stress'
            ? 0.85
            : 0;

  const bgBlurPx = useTransform(bgMotionBlur, (b) => Number((bgDof + b).toFixed(2)));
  const fgBlurPx = useTransform(fgMotionBlur, (b) => Number((fgDof + b).toFixed(2)));
  const subjectBlurPx = useTransform(fgMotionBlur, (b) => Number((b * 0.72).toFixed(2)));
  const textBlurPx = useTransform(textMotionBlur, (b) => Number(b.toFixed(2)));

  const bgOpticFilter = useMotionTemplate`blur(${bgBlurPx}px)`;
  const fgOpticFilter = useMotionTemplate`blur(${fgBlurPx}px)`;
  const subjectOpticFilter = useMotionTemplate`blur(${subjectBlurPx}px)`;
  const textOpticFilter = useMotionTemplate`blur(${textBlurPx}px)`;

  const stageRotateY = useTransform(springX, (v) =>
    exploded ? -20 + v * 6 : fullBleed ? v * 1.1 : v * 2.0
  );
  const stageRotateX = useTransform(springY, (v) =>
    exploded ? 12 - v * 5 : fullBleed ? -v * 0.85 : -v * 1.4
  );

  const zSpread = exploded ? 1 : 0;
  // Shared pixel-locked overscan across BG, Subject, and FG so proportions match 1:1 with zero edge clipping
  const ALIGNED_SCALE = 1.04;
  const isMobilePreview = viewportMode === 'mobile';

  // Choreographed entry timings (1st BG 0s -> 2nd FG/Subject 0.22s-0.3s -> 3rd Text 0.54s-0.72s)
  const bgShow = seamless || hasLayerReveal ? true : isActive;
  const fgShow = seamless || hasLayerReveal ? true : isActive;
  const showLayers = seamless || hasLayerReveal ? true : isActive;

  const bgLayerAnim = (blurPx = 4, targetOpacity = 1) => ({
    initial: reduced || hasLayerReveal
      ? false
      : { opacity: 0, y: 0, scale: ALIGNED_SCALE + 0.015, filter: `blur(${blurPx}px)` },
    animate: hasLayerReveal
      ? { opacity: targetOpacity, y: 0, scale: ALIGNED_SCALE }
      : bgShow
        ? { opacity: targetOpacity, y: 0, scale: ALIGNED_SCALE, filter: 'blur(0px)' }
        : { opacity: 0, y: 0, scale: ALIGNED_SCALE + 0.01, filter: `blur(${blurPx}px)` },
    transition: { duration: reduced ? 0 : 0.72, delay: 0, ease: CINEMA_EASE },
  });

  const alignedLayerAnim = (delay: number, yDist: number, blurPx: number, targetOpacity = 1) => ({
    initial: reduced || hasLayerReveal
      ? false
      : { opacity: 0, y: yDist, scale: ALIGNED_SCALE + 0.018, filter: `blur(${blurPx}px)` },
    animate: hasLayerReveal
      ? { opacity: targetOpacity, y: 0, scale: ALIGNED_SCALE }
      : fgShow
        ? { opacity: targetOpacity, y: 0, scale: ALIGNED_SCALE, filter: 'blur(0px)' }
        : { opacity: 0, y: yDist * 0.45, scale: ALIGNED_SCALE + 0.01, filter: `blur(${Math.round(blurPx * 0.6)}px)` },
    transition: { duration: reduced ? 0 : 0.94, delay: fgShow && !hasLayerReveal ? delay : 0, ease: CINEMA_EASE },
  });

  const textLayerAnim = (delay: number, yDist: number, blurPx: number, targetOpacity = 1) => ({
    initial: reduced || hasLayerReveal
      ? false
      : { opacity: 0, y: yDist, filter: `blur(${blurPx}px)` },
    animate: hasLayerReveal
      ? { opacity: targetOpacity, y: 0 }
      : showLayers
        ? { opacity: targetOpacity, y: 0, filter: 'blur(0px)' }
        : { opacity: 0, y: yDist * 0.45, filter: `blur(${Math.round(blurPx * 0.6)}px)` },
    transition: { duration: reduced ? 0 : 1.02, delay: showLayers && !hasLayerReveal ? delay : 0, ease: CINEMA_EASE },
  });

  const bgSweepStyle = hasLayerReveal
    ? {
        y: bgSweepY,
        opacity: bgProg,
      }
    : undefined;

  const fgSweepStyle = hasLayerReveal
    ? {
        y: fgSweepY,
        opacity: fgProg,
      }
    : undefined;

  const textSweepStyle = hasLayerReveal
    ? {
        y: textSweepY,
        opacity: textProg,
      }
    : undefined;

  const showBgBand = renderBand === 'all' || renderBand === 'background';
  const showFgBand = renderBand === 'all' || renderBand === 'foreground';
  const showTextBand = renderBand === 'all' || renderBand === 'text';

  const isLayerSelected = (id?: string) => Boolean(id && selectedLayerId === id);

  const layerHighlightClass = (id?: string) =>
    exploded && isLayerSelected(id)
      ? 'ring-2 ring-[#F2B705]/90 shadow-[0_0_0_1px_rgba(242,183,5,0.4)]'
      : exploded
        ? 'ring-1 ring-white/25'
        : '';

  const depthBadge = (label: string, z: number) =>
    exploded ? (
      <span className="pointer-events-none absolute top-2.5 left-2.5 z-50 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] tracking-[0.14em] text-[#F2B705] uppercase backdrop-blur-md">
        {label} · Z{z >= 0 ? `+${z}` : z}
      </span>
    ) : null;

  const renderEditableText = (
    field: 'headlineLine1' | 'headlineLine2' | 'subtext',
    value: string,
    className: string,
    style?: React.CSSProperties,
    multiline = false
  ) => {
    if (editingField === field && onUpdateCopy) {
      return multiline ? (
        <textarea
          autoFocus
          value={value}
          rows={2}
          onChange={(e) => onUpdateCopy({ [field]: e.target.value })}
          onBlur={() => setEditingField(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditingField(null);
          }}
          className={`w-full max-w-lg rounded border border-[#F2B705] bg-black/45 px-2.5 py-1 text-center outline-none backdrop-blur-md ${className}`}
          style={style}
        />
      ) : (
        <input
          autoFocus
          value={value}
          onChange={(e) => onUpdateCopy({ [field]: e.target.value })}
          onBlur={() => setEditingField(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') setEditingField(null);
          }}
          className={`rounded border border-[#F2B705] bg-black/45 px-2 py-0.5 text-center outline-none backdrop-blur-md ${className}`}
          style={style}
        />
      );
    }

    return (
      <span
        onDoubleClick={() => onUpdateCopy && setEditingField(field)}
        title={onUpdateCopy ? 'Double-click to edit live text' : undefined}
        className={`${onUpdateCopy ? 'cursor-text hover:decoration-[#F2B705] hover:underline hover:decoration-dashed hover:underline-offset-4' : ''}`}
      >
        {value}
      </span>
    );
  };

  const frameClass = fullBleed
    ? 'h-full w-full rounded-none border-0 shadow-none'
    : isMobilePreview
      ? 'mx-auto w-full max-w-[360px] aspect-[9/16] rounded-[34px] border-[6px] border-[#1F1F23] shadow-[0_32px_90px_rgba(0,0,0,0.68)]'
      : compact
        ? 'w-full h-full rounded-[24px] border border-white/10 shadow-[0_24px_70px_rgba(0,0,0,0.55)]'
        : scene.aspectRatio === '3:4'
          ? 'mx-auto h-full max-h-[78vh] aspect-[3/4] max-w-[92vw] rounded-2xl border border-white/10 shadow-[0_30px_90px_rgba(0,0,0,0.6)]'
          : 'mx-auto h-full max-h-[78vh] w-full max-w-[1260px] aspect-[16/9] rounded-2xl border border-white/10 shadow-[0_30px_90px_rgba(0,0,0,0.6)]';

  // Posters 5–10 (all raster layers share exact 1:1 canvas proportions via object-cover object-center)
  const renderGenericScene = () => {
    const isLightBg =
      scene.id === 'dayora' || scene.id === 'crown-control' || scene.id === 'fair-queue';

    return (
      <>
        {bgLayer?.visible && bgLayer.src && (
          <motion.div
            onClick={() => onSelectLayer?.(bgLayer.id)}
            style={{ x: bgX, y: bgY, z: zSpread * (bgLayer.zDepth ?? -95) }}
            {...bgLayerAnim(5, bgLayer.opacity)}
            className={`absolute -inset-7 overflow-hidden will-change-transform ${layerHighlightClass(bgLayer.id)}`}
          >
            {depthBadge('BG', bgLayer.zDepth)}
            <img
              src={bgLayer.src}
              alt={scene.title}
              referrerPolicy="no-referrer" decoding="sync" loading="eager"
              className="h-full w-full object-cover object-center"
            />
          </motion.div>
        )}

        {textLayer?.visible && (
          <motion.div
            onClick={() => onSelectLayer?.(textLayer.id)}
            style={{ x: textX, y: textY, z: zSpread * textLayer.zDepth }}
            {...textLayerAnim(0.54, 22, 6, textLayer.opacity)}
            className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col will-change-transform ${
              scene.id === 'dayora'
                ? 'bottom-[24%] items-center justify-center px-4 text-center'
                : scene.id === 'scribeai'
                  ? 'top-[10%] left-[8%] right-[8%] items-start text-left'
                  : scene.id === 'crown-control'
                    ? 'top-[10%] items-center px-5 text-center'
                    : scene.id === 'nature-photovore'
                      ? 'top-[13%] left-[9%] right-[9%] items-start text-left'
                      : scene.id === 'high-stakes'
                        ? 'bottom-[15%] items-center px-5 text-center'
                        : 'top-[32%] items-center px-5 text-center'
            } ${layerHighlightClass(textLayer.id)}`}
          >
            {depthBadge('TYPE', textLayer.zDepth)}
            {copy.eyebrow && scene.id !== 'dayora' && scene.id !== 'scribeai' && (
              <span
                className={`mb-1.5 font-mono text-[10px] tracking-[0.22em] uppercase ${
                  scene.id === 'nature-photovore'
                    ? 'rounded-full border border-white/55 px-2.5 py-0.5 text-white'
                    : 'opacity-80'
                }`}
                style={{ color: isLightBg ? scene.palette.ink : '#F5F3EE' }}
              >
                {copy.eyebrow}
              </span>
            )}
            <h2
              className={`font-bold tracking-[-0.035em] ${
                compact
                  ? scene.id === 'dayora'
                    ? 'text-[4.6rem] leading-[0.82]'
                    : scene.id === 'scribeai'
                      ? 'italic font-normal text-[2.5rem] leading-[0.9]'
                      : scene.id === 'nature-photovore'
                        ? 'text-[2.8rem] leading-[0.9] tracking-[0.04em]'
                        : scene.id === 'high-stakes'
                          ? 'text-[2.5rem] leading-[0.9] drop-shadow-[0_0_24px_rgba(140,224,59,0.45)]'
                          : 'text-[2rem] leading-[0.92]'
                  : scene.id === 'dayora'
                    ? 'text-[clamp(4.6rem,13.5vw,9.2rem)] leading-[0.82]'
                    : scene.id === 'scribeai'
                      ? 'italic font-normal text-[clamp(2.4rem,6.5vw,4rem)] leading-[0.9]'
                      : scene.id === 'nature-photovore'
                        ? 'text-[clamp(2.6rem,8vw,4.4rem)] leading-[0.9] tracking-[0.04em]'
                        : scene.id === 'high-stakes'
                          ? 'text-[clamp(2.4rem,7vw,4rem)] leading-[0.9] drop-shadow-[0_0_24px_rgba(140,224,59,0.45)]'
                          : 'text-[clamp(1.85rem,4.8vw,3.1rem)] leading-[0.92]'
              }`}
              style={{
                fontFamily: scene.headlineFont,
                color: scene.id === 'high-stakes' ? scene.palette.accent : scene.palette.ink,
              }}
            >
              {renderEditableText('headlineLine1', copy.headlineLine1, '')}
            </h2>
            {copy.headlineLine2 && (
              <p
                className={`leading-tight ${
                  scene.id === 'scribeai'
                    ? '-mt-1 font-semibold text-[clamp(1.7rem,4.4vw,2.7rem)] tracking-[-0.03em] text-white'
                    : scene.id === 'high-stakes'
                      ? 'mt-1 text-[clamp(1.8rem,5.5vw,3.1rem)] drop-shadow-[0_0_22px_rgba(255,255,255,0.45)]'
                      : 'mt-1 text-[clamp(1.1rem,3vw,1.9rem)]'
                }`}
                style={{
                  fontFamily: scene.accentFont,
                  color: scene.id === 'high-stakes' || scene.id === 'scribeai' ? '#FFFFFF' : scene.palette.muted,
                }}
              >
                {renderEditableText('headlineLine2', copy.headlineLine2, '')}
              </p>
            )}
          </motion.div>
        )}

        {/* Subject cutout uses IDENTICAL -inset-7 + object-cover object-center so it stays pixel-locked with BG */}
        {subjectLayer?.visible && subjectLayer.src && (
          <motion.div
            onClick={() => onSelectLayer?.(subjectLayer.id)}
            style={{ x: subjectX, y: subjectY, z: zSpread * subjectLayer.zDepth }}
            {...alignedLayerAnim(0.28, 16, 5, subjectLayer.opacity)}
            className={`pointer-events-none absolute -inset-7 z-20 will-change-transform ${layerHighlightClass(subjectLayer.id)}`}
          >
            {depthBadge('SUBJECT', subjectLayer.zDepth)}
            <img
              src={subjectLayer.src}
              alt={`${scene.title} subject cutout`}
              referrerPolicy="no-referrer" decoding="sync" loading="eager"
              className="h-full w-full object-cover object-center drop-shadow-[0_18px_28px_rgba(0,0,0,0.24)]"
            />
          </motion.div>
        )}

        {subtextLayer?.visible && (
          <motion.div
            onClick={() => onSelectLayer?.(subtextLayer.id)}
            style={{ x: subX, y: subY, z: zSpread * subtextLayer.zDepth }}
            {...textLayerAnim(0.68, 16, 5, subtextLayer.opacity)}
            className={`pointer-events-none absolute inset-x-0 z-25 flex flex-col will-change-transform ${
              scene.id === 'dayora'
                ? 'top-[9%] left-[7%] right-[7%] items-start text-left'
                : scene.id === 'scribeai'
                  ? 'bottom-[6%] flex-row justify-between px-7 text-left'
                  : scene.id === 'crown-control'
                    ? 'bottom-[10%] items-center px-8 text-center'
                    : scene.id === 'nature-photovore'
                      ? 'bottom-[5%] flex-row justify-between px-7'
                      : scene.id === 'high-stakes'
                        ? 'top-[10%] items-center px-8 text-center'
                        : 'bottom-[10%] items-center px-8 text-center'
            } ${layerHighlightClass(subtextLayer.id)}`}
          >
            {depthBadge('SUBTEXT', subtextLayer.zDepth)}
            {scene.id === 'dayora' && (
              <>
                <span className="mb-1 text-xs font-semibold tracking-tight text-[#121512]">
                  {copy.eyebrow}
                </span>
                <p className="max-w-[230px] text-[10px] font-medium leading-snug text-[#2F3A32]/85">
                  {copy.subtext}
                </p>
              </>
            )}
            {scene.id === 'scribeai' && (
              <>
                <span className="font-serif text-xs font-medium tracking-wide text-white/95 drop-shadow">
                  ScribeAI
                </span>
                <span className="font-mono text-[10px] tracking-[0.06em] text-white/85 drop-shadow">
                  usescribeai.com
                </span>
              </>
            )}
            {scene.id === 'crown-control' && (
              <p className="max-w-[260px] font-mono text-[9px] tracking-[0.14em] text-[#4A4A4F] uppercase">
                ( fake loyalty &amp; kindness pressure )
              </p>
            )}
            {scene.id === 'nature-photovore' && (
              <>
                <span className="font-mono text-[9px] tracking-[0.18em] text-white/80 uppercase">
                  PHOTOVORE
                </span>
                <span className="font-mono text-[9px] tracking-[0.18em] text-white/80 uppercase">
                  HOLIGRAFICT
                </span>
                <span className="font-mono text-[9px] tracking-[0.18em] text-white/80 uppercase">
                  08
                </span>
              </>
            )}
            {scene.id === 'high-stakes' && (
              <p className="max-w-[260px] font-mono text-[9px] tracking-[0.16em] text-[#D2E2C7]/80 uppercase">
                {copy.subtext}
              </p>
            )}
            {scene.id === 'fair-queue' && (
              <p className="max-w-[250px] text-[10px] font-medium leading-relaxed text-[#4E5A5E]">
                {copy.subtext}
              </p>
            )}
          </motion.div>
        )}

        {fgLayer?.visible && (
          <motion.div
            onClick={() => onSelectLayer?.(fgLayer.id)}
            style={{ x: fgX, y: fgY, z: zSpread * fgLayer.zDepth }}
            {...alignedLayerAnim(0.22, 16, 5, fgLayer.opacity)}
            className={`pointer-events-none absolute -inset-7 z-30 will-change-transform ${layerHighlightClass(fgLayer.id)}`}
          >
            {depthBadge('FG', fgLayer.zDepth)}
            {fgLayer.src ? (
              <img
                src={fgLayer.src}
                alt={`${scene.title} foreground cutout`}
                referrerPolicy="no-referrer" decoding="sync" loading="eager"
                className="h-full w-full object-cover object-center drop-shadow-[0_12px_22px_rgba(0,0,0,0.16)]"
              />
            ) : scene.id === 'scribeai' ? (
              <>
                <div className="absolute -bottom-8 -left-8 h-36 w-36 rounded-full bg-[#DF8FA1]/60 blur-[26px]" />
                <div className="absolute -bottom-10 -right-6 h-32 w-32 rounded-full bg-[#C98DA2]/45 blur-[28px]" />
              </>
            ) : scene.id === 'crown-control' ? (
              <div className="absolute top-[52%] left-[25%] h-20 w-20 rounded-full border border-white/65 bg-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.18)] backdrop-blur-[4px]" />
            ) : scene.id === 'high-stakes' ? (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(140,224,59,0.12)_0%,transparent_44%,rgba(0,0,0,0.68)_100%)]" />
            ) : scene.id === 'fair-queue' ? (
              <div className="absolute bottom-[17%] left-1/2 h-6 w-48 -translate-x-1/2 rounded-full bg-[#1C2A2D]/24 blur-[14px]" />
            ) : null}

            {scene.id === 'nature-photovore' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[62%] w-[72%] rounded-full border border-white/55" />
                <span className="absolute top-[33%] left-[18%] font-mono text-sm text-white">+</span>
                <span className="absolute top-[46%] right-[16%] font-mono text-lg text-white">+</span>
                <span className="absolute bottom-[36%] left-[54%] font-mono text-2xl font-bold text-white">+</span>
              </div>
            )}
          </motion.div>
        )}
      </>
    );
  };

  // Slide 1: Singroup — Desktop uses 16:9 native layers; Mobile uses rebuilt 9:16 portrait layers!
  const renderSingroupScene = () => {
    const bgSrc = isMobilePreview ? assetUrl('/assets/layers/singroup_bg_mobile.png') : bgLayer?.src;
    const fgSrc = isMobilePreview ? assetUrl('/assets/layers/singroup_meadow_fg_mobile.png') : fgLayer?.src;
    const objPos = isMobilePreview ? 'center center' : 'center 62%';

    return (
      <>
        {/* 1st: Background sky & distant horizon */}
        {showBgBand && (
          <motion.div
            style={bgSweepStyle}
            className="pointer-events-none absolute inset-0"
          >
            {bgLayer?.visible && bgSrc && (
              <motion.div
                onClick={() => onSelectLayer?.(bgLayer.id)}
                style={{ x: bgX, y: bgY, z: zSpread * -110, filter: bgOpticFilter }}
                {...bgLayerAnim(5, bgLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute -inset-7 overflow-hidden will-change-transform ${layerHighlightClass(bgLayer.id)}`}
              >
                {depthBadge('BG SKY', -110)}
                <img
                  src={bgSrc}
                  alt="Singroup sunlit cerulean sky and wildflower meadow"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#042B47]/40 via-transparent to-[#042B47]/16" />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 2nd: Pixel-locked wildflower foreground cutout with shallow bokeh DOF */}
        {showFgBand && (
          <motion.div
            style={fgSweepStyle}
            className="pointer-events-none absolute inset-0 z-30"
          >
            {fgLayer?.visible && fgSrc && (
              <motion.div
                onClick={() => onSelectLayer?.(fgLayer.id)}
                style={{ x: fgX, y: fgY, z: zSpread * 155, filter: fgOpticFilter }}
                {...alignedLayerAnim(0.22, 16, 5, fgLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 will-change-transform ${layerHighlightClass(fgLayer.id)}`}
              >
                {depthBadge('WILDFLOWERS PNG', 155)}
                <img
                  src={fgSrc}
                  alt="Foreground sunlit wildflower meadow ridge"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 3rd: Ghost watermark, Live Script Headline, and Subtext */}
        {showTextBand && (
          <motion.div
            style={{ ...textSweepStyle, filter: textOpticFilter, scaleY: textMotionStretch }}
            className="pointer-events-none absolute inset-0 z-20"
          >
            <motion.div
              aria-hidden
              style={{ x: ghostX, z: zSpread * -40 }}
              {...textLayerAnim(0.5, 18, 6, 1)}
              className="pointer-events-none absolute inset-x-0 top-[14%] flex justify-center overflow-hidden select-none will-change-transform"
            >
              <span
                className={`font-black tracking-[0.04em] text-white/[0.06] uppercase blur-[2.5px] ${
                  compact ? (isMobilePreview ? 'text-[2.55rem]' : 'text-[3.4rem]') : isMobilePreview ? 'text-[14.5vw]' : 'text-[11vw]'
                }`}
                style={{ fontFamily: "'Archivo', sans-serif", lineHeight: 0.9 }}
              >
                SINGROUP
              </span>
            </motion.div>

            <div
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center ${
                compact ? 'px-5 -mt-6 gap-2.5' : isMobilePreview ? 'px-6 -mt-28 gap-3' : 'px-8 -mt-10 gap-4'
              }`}
            >
              {textLayer?.visible && (
                <motion.div
                  onClick={() => onSelectLayer?.(textLayer.id)}
                  style={{ x: textX, y: textY, z: zSpread * 45 }}
                  {...textLayerAnim(0.54, 22, 6, textLayer.opacity)}
                  className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} will-change-transform ${layerHighlightClass(textLayer.id)}`}
                >
                  {depthBadge('LIVE TYPE', 45)}
                  <h2
                    className={`font-semibold text-white drop-shadow-[0_8px_30px_rgba(4,40,68,0.45)] leading-[0.94] ${
                      compact ? 'text-[2.45rem]' : isMobilePreview ? 'text-[48px]' : 'text-[clamp(3.6rem,6.6vw,6.2rem)]'
                    }`}
                    style={{ fontFamily: scene.headlineFont }}
                  >
                    <span className="block">
                      {editingField === 'headlineLine1' ? (
                        renderEditableText('headlineLine1', copy.headlineLine1, 'text-white')
                      ) : (
                        <MaskedRevealLine text={copy.headlineLine1} delay={0.56} instant={hasLayerReveal || seamless} isActive={showLayers} />
                      )}
                    </span>
                    {copy.headlineLine2 && (
                      <span className="block mt-1">
                        {editingField === 'headlineLine2' ? (
                          renderEditableText('headlineLine2', copy.headlineLine2, 'text-white')
                        ) : (
                          <MaskedRevealLine text={copy.headlineLine2} delay={0.68} instant={hasLayerReveal || seamless} isActive={showLayers} />
                        )}
                      </span>
                    )}
                  </h2>
                </motion.div>
              )}

              {subtextLayer?.visible && (
                <motion.div
                  onClick={() => onSelectLayer?.(subtextLayer.id)}
                  style={{ x: subX, y: subY, z: zSpread * 95 }}
                  {...textLayerAnim(0.72, 16, 5, subtextLayer.opacity)}
                  className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} will-change-transform ${layerHighlightClass(subtextLayer.id)}`}
                >
                  {depthBadge('SUBTEXT', 95)}
                  <p className={`max-w-md text-white/95 drop-shadow-[0_2px_14px_rgba(4,34,58,0.52)] leading-relaxed ${isMobilePreview ? 'text-xs' : 'text-sm'}`}>
                    {renderEditableText('subtext', copy.subtext, 'text-white', undefined, true)}
                  </p>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </>
    );
  };

  // Slide 2: Less Stress — Grounded 3:4 artwork proportions on Desktop (soft outer edge blend) & Mobile
  const renderLessStressScene = () => {
    const aspectLockDesktop = fullBleed && !compact && !isMobilePreview;
    const objPos = 'center center';
    const edgeSoftMask = aspectLockDesktop
      ? {
          maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 8%, #000 21%, #000 79%, rgba(0,0,0,0.45) 92%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 8%, #000 21%, #000 79%, rgba(0,0,0,0.45) 92%, transparent 100%)',
        }
      : undefined;

    const coreStage = (
      <div
        className={
          aspectLockDesktop
            ? 'relative h-full max-w-full aspect-[3/4] mx-auto overflow-visible'
            : 'relative h-full w-full'
        }
      >
        {/* 1st: Background Hills & Blush Sky */}
        {showBgBand && (
          <motion.div style={{ ...bgSweepStyle, ...edgeSoftMask }} className="pointer-events-none absolute inset-0">
            {bgLayer?.visible && bgLayer.src && (
              <motion.div
                onClick={() => onSelectLayer?.(bgLayer.id)}
                style={{ x: bgX, y: bgY, z: zSpread * -100, filter: bgOpticFilter }}
                {...bgLayerAnim(5, bgLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute -inset-7 overflow-hidden will-change-transform ${layerHighlightClass(bgLayer.id)}`}
              >
                {depthBadge('BG HILLS', -100)}
                <img
                  src={bgLayer.src}
                  alt="Blush sky and rolling green hillside"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 2nd: Grass Crest behind Chair, Stick Figure & Sheep so nothing ghosts or floats */}
        {showFgBand && (
          <motion.div style={{ ...fgSweepStyle, ...edgeSoftMask }} className="pointer-events-none absolute inset-0 z-20">
            {fgLayer?.visible && fgLayer.src && (
              <motion.div
                onClick={() => onSelectLayer?.(fgLayer.id)}
                style={{ x: fgX, y: fgY, z: zSpread * 40, filter: fgOpticFilter }}
                {...alignedLayerAnim(0.2, 12, 5, fgLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 will-change-transform ${layerHighlightClass(fgLayer.id)}`}
              >
                {depthBadge('GRASS CREST PNG', 40)}
                <img
                  src={fgLayer.src}
                  alt="Foreground sunlit emerald grass ridge"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}

            {subjectLayer?.visible && subjectLayer.src && (
              <motion.div
                onClick={() => onSelectLayer?.(subjectLayer.id)}
                style={{ x: subjectX, y: subjectY, z: zSpread * 95, filter: subjectOpticFilter }}
                {...alignedLayerAnim(0.28, 12, 5, subjectLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 z-25 will-change-transform ${layerHighlightClass(subjectLayer.id)}`}
              >
                {depthBadge('SUBJECT PNG', 95)}
                <img
                  src={subjectLayer.src}
                  alt="Isolated lounge chair, stick figure, laptop, and sheep cutout"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 3rd: Headline & Corner Affirmations arrive slowest & stay un-bleached */}
        {showTextBand && (
          <motion.div style={{ ...textSweepStyle, filter: textOpticFilter, scaleY: textMotionStretch }} className="pointer-events-none absolute inset-0 z-30">
            {textLayer?.visible && (
              <motion.div
                onClick={() => onSelectLayer?.(textLayer.id)}
                style={{ x: textX, y: textY, z: zSpread * 25 }}
                {...textLayerAnim(0.54, 20, 6, textLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute inset-x-0 flex flex-col items-center text-center will-change-transform ${
                  isMobilePreview ? 'top-[22%] px-4' : 'top-[21%] px-6'
                } ${layerHighlightClass(textLayer.id)}`}
              >
                {depthBadge('LIVE TYPE', 25)}
                <div className="select-none">
                  <h2
                    className={`font-bold italic tracking-[-0.02em] text-[#C1122F] leading-[0.86] ${
                      compact ? 'text-[1.95rem]' : isMobilePreview ? 'text-[36px]' : 'text-[clamp(2.4rem,4.6vw,4.2rem)]'
                    }`}
                    style={{ fontFamily: scene.headlineFont }}
                  >
                    {editingField === 'headlineLine1' ? (
                      renderEditableText('headlineLine1', copy.headlineLine1, 'text-[#C1122F]')
                    ) : (
                      <MaskedRevealLine text={copy.headlineLine1} delay={0.56} instant={hasLayerReveal || seamless} isActive={showLayers} />
                    )}
                  </h2>
                  {copy.headlineLine2 && (
                    <p
                      className={`-mt-2 text-[#C1122F] leading-[0.9] ${
                        compact ? 'text-[2.6rem]' : isMobilePreview ? 'text-[50px]' : 'text-[clamp(3.1rem,5.8vw,5.4rem)]'
                      }`}
                      style={{ fontFamily: scene.accentFont }}
                    >
                      {editingField === 'headlineLine2' ? (
                        renderEditableText('headlineLine2', copy.headlineLine2, 'text-[#C1122F]')
                      ) : (
                        <MaskedRevealLine text={copy.headlineLine2} delay={0.68} instant={hasLayerReveal || seamless} isActive={showLayers} />
                      )}
                    </p>
                  )}
                </div>
              </motion.div>
            )}

            {subtextLayer?.visible && (
              <motion.div
                onClick={() => onSelectLayer?.(subtextLayer.id)}
                style={{ x: subX, y: subY, z: zSpread * 150 }}
                {...textLayerAnim(0.72, 16, 5, subtextLayer.opacity)}
                className="pointer-events-none absolute inset-0 will-change-transform"
              >
                {depthBadge('AFFIRMATIONS', 150)}
                <span
                  className="absolute top-[11%] left-[7%] max-w-[96px] text-[10px] font-medium italic tracking-[0.06em] text-[#B8132D] uppercase leading-tight"
                  style={{ fontFamily: scene.bodyFont }}
                >
                  {copy.cornerNotes?.[0] ?? 'YOU ARE DOING WELL'}
                </span>
                <span
                  className="absolute top-[11%] right-[7%] max-w-[80px] text-right text-[10px] font-medium italic tracking-[0.06em] text-[#B8132D] uppercase leading-tight"
                  style={{ fontFamily: scene.bodyFont }}
                >
                  {copy.cornerNotes?.[1] ?? 'YOU ARE GREAT'}
                </span>
                <span
                  className="absolute top-[13%] left-1/2 -translate-x-1/2 text-center text-[10px] font-medium italic tracking-[0.08em] text-[#B8132D] uppercase whitespace-nowrap"
                  style={{ fontFamily: scene.bodyFont }}
                >
                  {copy.eyebrow ?? "I'M PROUD OF YOU"}
                </span>
                <span
                  className={`absolute left-[5%] max-w-[88px] text-[10px] font-semibold italic tracking-[0.06em] text-[#B8132D] uppercase leading-tight drop-shadow-[0_1px_10px_rgba(255,245,247,0.95)] ${
                    isMobilePreview ? 'bottom-[56%]' : 'bottom-[52%]'
                  }`}
                  style={{ fontFamily: scene.bodyFont }}
                >
                  {copy.cornerNotes?.[2] ?? 'YOU WILL SUCCEED'}
                </span>
                <span
                  className={`absolute right-[5%] max-w-[70px] text-right text-[10px] font-semibold italic tracking-[0.06em] text-[#B8132D] uppercase leading-tight drop-shadow-[0_1px_10px_rgba(255,245,247,0.95)] ${
                    isMobilePreview ? 'bottom-[57%]' : 'bottom-[53%]'
                  }`}
                  style={{ fontFamily: scene.bodyFont }}
                >
                  {copy.cornerNotes?.[3] ?? 'KEEP GOING'}
                </span>
              </motion.div>
            )}
          </motion.div>
        )}
      </div>
    );

    return (
      <>
        {aspectLockDesktop && showBgBand && (
          <motion.div
            aria-hidden
            style={bgSweepStyle}
            className="pointer-events-none absolute -inset-6 overflow-hidden"
          >
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, #FBF2F4 0%, #FAF0F2 46%, #889B5B 62%, #687B43 80%, #526432 100%)',
              }}
            />
          </motion.div>
        )}
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
          {coreStage}
        </div>
      </>
    );
  };

  // Slide 3: Railroad.ai — Desktop uses 16:9 panoramic carriage; Mobile uses rebuilt 9:16 vertical window & vista
  const renderRailroadScene = () => {
    const bgSrc = isMobilePreview ? assetUrl('/assets/layers/railroad_bg_mobile.png') : bgLayer?.src;
    const fgSrc = isMobilePreview ? assetUrl('/assets/layers/railroad_window_frame_mobile.png') : fgLayer?.src;

    return (
      <>
        {/* 1st: Alpine Mountain Background */}
        {showBgBand && (
          <motion.div style={bgSweepStyle} className="pointer-events-none absolute inset-0">
            {bgLayer?.visible && bgSrc && (
              <motion.div
                onClick={() => onSelectLayer?.(bgLayer.id)}
                style={{ x: bgX, y: bgY, z: zSpread * -140, filter: bgOpticFilter }}
                {...bgLayerAnim(5, bgLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute -inset-7 overflow-hidden will-change-transform ${layerHighlightClass(bgLayer.id)}`}
              >
                {depthBadge('BG ALPINE', -140)}
                <img
                  src={bgSrc}
                  alt="Alpine mountain range and sunlit green valley"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover object-center"
                />
              </motion.div>
            )}
            <motion.div
              aria-hidden
              style={{ x: ghostX, z: zSpread * -65 }}
              initial={reduced ? false : { opacity: 0 }}
              animate={isActive ? { opacity: 0.34 } : { opacity: 0.14 }}
              transition={{ duration: 0.9, delay: 0.14, ease: CINEMA_EASE }}
              className="pointer-events-none absolute inset-x-0 bottom-[24%] h-[28%] bg-gradient-to-t from-white/55 via-white/22 to-transparent blur-[22px]"
            />
          </motion.div>
        )}

        {/* 2nd: Train Window Frame Cutout */}
        {showFgBand && (
          <motion.div style={fgSweepStyle} className="pointer-events-none absolute inset-0 z-30">
            {fgLayer?.visible && fgSrc && (
              <motion.div
                onClick={() => onSelectLayer?.(fgLayer.id)}
                style={{ x: fgX, y: fgY, z: zSpread * 145, filter: fgOpticFilter }}
                {...alignedLayerAnim(0.22, 14, 5, fgLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 will-change-transform ${layerHighlightClass(fgLayer.id)}`}
              >
                {depthBadge('WINDOW FRAME PNG', 145)}
                <img
                  src={fgSrc}
                  alt="Vintage dark teal train interior window frame cutout"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover object-center"
                />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 3rd: Hero Headline & Caption inside center window pane */}
        {showTextBand && (
          <motion.div style={{ ...textSweepStyle, filter: textOpticFilter, scaleY: textMotionStretch }} className="pointer-events-none absolute inset-0 z-20">
            <div
              className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center ${
                isMobilePreview ? 'px-16 -mt-12 gap-2.5' : 'px-24 -mt-8 gap-3.5'
              }`}
            >
              {textLayer?.visible && (
                <motion.div
                  onClick={() => onSelectLayer?.(textLayer.id)}
                  style={{ x: textX, y: textY, z: zSpread * -15 }}
                  {...textLayerAnim(0.54, 20, 6, textLayer.opacity)}
                  className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} flex flex-col items-center will-change-transform ${layerHighlightClass(textLayer.id)}`}
                >
                  {depthBadge('LIVE TYPE', -15)}
                  <h2
                    className={`font-semibold tracking-[-0.03em] text-[#11191F] leading-[1.02] drop-shadow-[0_2px_18px_rgba(255,255,255,0.68)] ${
                      compact ? 'text-[1.65rem]' : isMobilePreview ? 'text-[26px]' : 'text-[clamp(2.4rem,4.6vw,4.3rem)]'
                    }`}
                    style={{ fontFamily: scene.headlineFont }}
                  >
                    <span className="block">
                      {editingField === 'headlineLine1' ? (
                        renderEditableText('headlineLine1', copy.headlineLine1, 'text-[#11191F]')
                      ) : (
                        <MaskedRevealLine text={copy.headlineLine1} delay={0.56} instant={hasLayerReveal || seamless} isActive={showLayers} />
                      )}
                    </span>
                    {copy.headlineLine2 && (
                      <span className="block text-[#2D3D47]">
                        {editingField === 'headlineLine2' ? (
                          renderEditableText('headlineLine2', copy.headlineLine2, 'text-[#2D3D47]')
                        ) : (
                          <MaskedRevealLine text={copy.headlineLine2} delay={0.68} instant={hasLayerReveal || seamless} isActive={showLayers} />
                        )}
                      </span>
                    )}
                  </h2>
                </motion.div>
              )}

              {subtextLayer?.visible && (
                <motion.div
                  onClick={() => onSelectLayer?.(subtextLayer.id)}
                  style={{ x: subX, y: subY, z: zSpread * 25 }}
                  {...textLayerAnim(0.72, 16, 5, subtextLayer.opacity)}
                  className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} flex w-full flex-col items-center text-center will-change-transform ${
                    isMobilePreview ? 'max-w-[200px]' : 'max-w-md'
                  } ${layerHighlightClass(subtextLayer.id)}`}
                >
                  {depthBadge('CAPTION', 25)}
                  <p
                    className={`text-[#1C2A32]/90 font-medium leading-relaxed drop-shadow-[0_1px_12px_rgba(255,255,255,0.82)] ${
                      isMobilePreview ? 'text-[10.5px]' : 'text-xs'
                    }`}
                  >
                    {renderEditableText('subtext', copy.subtext, 'text-[#11191F]', undefined, true)}
                  </p>
                </motion.div>
              )}
            </div>
          </motion.div>
        )}
      </>
    );
  };

  // Slide 4: Franklin — Pixel-locked 3:4 collage proportions with seamless edge feathering & anchored stamps
  const renderFranklinScene = () => {
    const aspectLockDesktop = fullBleed && !compact && !isMobilePreview;
    const objPos = 'center center';
    const edgeSoftMask = aspectLockDesktop
      ? {
          maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 5%, #000 14%, #000 86%, rgba(0,0,0,0.55) 95%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 5%, #000 14%, #000 86%, rgba(0,0,0,0.55) 95%, transparent 100%)',
        }
      : undefined;

    const coreStage = (
      <div
        className={
          aspectLockDesktop
            ? 'relative h-full max-w-full aspect-[3/4] mx-auto overflow-visible'
            : 'relative h-full w-full'
        }
      >
        {/* 1st: Engraved Portrait Eyes */}
        {showBgBand && (
          <motion.div style={{ ...bgSweepStyle, ...edgeSoftMask }} className="pointer-events-none absolute inset-0">
            {bgLayer?.visible && bgLayer.src && (
              <motion.div
                onClick={() => onSelectLayer?.(bgLayer.id)}
                style={{ x: bgX, y: bgY, z: zSpread * -120, filter: bgOpticFilter }}
                {...bgLayerAnim(5, bgLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute -inset-7 overflow-hidden bg-[#070505] will-change-transform ${layerHighlightClass(bgLayer.id)}`}
              >
                {depthBadge('BG EYES', -120)}
                <img
                  src={bgLayer.src}
                  alt="Engraved Franklin portrait eyes behind torn paper"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 2nd: Torn Crimson Paper & Corner Stamps anchored tightly to paper corners with deep realistic shadow elevation */}
        {showFgBand && (
          <motion.div style={{ ...fgSweepStyle, ...edgeSoftMask }} className="pointer-events-none absolute inset-0 z-20">
            {subjectLayer?.visible && subjectLayer.src && (
              <motion.div
                onClick={() => onSelectLayer?.(subjectLayer.id)}
                style={{ x: subjectX, y: subjectY, z: zSpread * 45, filter: subjectOpticFilter }}
                {...alignedLayerAnim(0.22, 12, 5, subjectLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 will-change-transform ${layerHighlightClass(subjectLayer.id)}`}
              >
                {depthBadge('TORN PAPER PNG', 45)}
                <img
                  src={subjectLayer.src}
                  alt="Torn deep crimson handmade paper opening"
                  referrerPolicy="no-referrer" decoding="sync" loading="eager"
                  className="h-full w-full object-cover drop-shadow-[0_18px_36px_rgba(0,0,0,0.62)]"
                  style={{ objectPosition: objPos }}
                />
              </motion.div>
            )}

            {fgLayer?.visible && (
              <motion.div
                onClick={() => onSelectLayer?.(fgLayer.id)}
                style={{ x: subjectX, y: subjectY, z: zSpread * 155, filter: fgOpticFilter }}
                {...alignedLayerAnim(0.3, 12, 5, fgLayer.opacity)}
                className={`pointer-events-none absolute -inset-7 z-30 will-change-transform ${layerHighlightClass(fgLayer.id)}`}
              >
                {depthBadge('STAMPS PNG', 155)}
                {fgLayer.src && (
                  <img
                    src={fgLayer.src}
                    alt="Vintage corner postage stamps collage"
                    referrerPolicy="no-referrer" decoding="sync" loading="eager"
                    className="h-full w-full object-cover drop-shadow-[0_14px_26px_rgba(0,0,0,0.52)]"
                    style={{ objectPosition: objPos }}
                  />
                )}
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_50%,rgba(28,2,3,0.42)_100%)]" />
              </motion.div>
            )}
          </motion.div>
        )}

        {/* 3rd: Gold Signature & Edition Label */}
        {showTextBand && (
          <motion.div style={{ ...textSweepStyle, filter: textOpticFilter, scaleY: textMotionStretch }} className="pointer-events-none absolute inset-0 z-30">
            {textLayer?.visible && (
              <motion.div
                onClick={() => onSelectLayer?.(textLayer.id)}
                style={{ x: textX, y: textY, z: zSpread * 90 }}
                {...textLayerAnim(0.56, 18, 5, textLayer.opacity)}
                className={`${isActive ? 'pointer-events-auto' : 'pointer-events-none'} absolute inset-x-0 flex flex-col items-center justify-end text-center will-change-transform ${
                  isMobilePreview ? 'bottom-[15%] px-5' : 'bottom-[14%] px-8'
                } ${layerHighlightClass(textLayer.id)}`}
              >
                {depthBadge('GOLD SIGNATURE', 90)}
                <p
                  className={`text-[#F0D18A] drop-shadow-[0_4px_16px_rgba(32,2,2,0.72)] leading-none ${
                    isMobilePreview ? 'text-[44px]' : 'text-[clamp(3rem,5.4vw,4.8rem)]'
                  }`}
                  style={{ fontFamily: scene.accentFont }}
                >
                  {editingField === 'headlineLine1' ? (
                    renderEditableText('headlineLine1', copy.headlineLine1, 'text-[#F0D18A]')
                  ) : (
                    <MaskedRevealLine text={copy.signature || copy.headlineLine1} delay={0.6} instant={hasLayerReveal || seamless} isActive={showLayers} />
                  )}
                </p>
              </motion.div>
            )}

            {subtextLayer?.visible && (
              <motion.div
                onClick={() => onSelectLayer?.(subtextLayer.id)}
                style={{ x: subX, y: subY, z: zSpread * 120 }}
                {...textLayerAnim(0.72, 14, 4, subtextLayer.opacity)}
                className={`pointer-events-none absolute inset-x-0 top-10 flex flex-col items-center text-center px-6 will-change-transform ${layerHighlightClass(subtextLayer.id)}`}
              >
                {depthBadge('EDITION NOTE', 120)}
                <span className="font-mono text-[10px] tracking-[0.28em] text-[#F0D18A]/85 uppercase">
                  {copy.eyebrow || 'EDITION NO. 100'}
                </span>
              </motion.div>
            )}
          </motion.div>
        )}
      </div>
    );

    return (
      <>
        {aspectLockDesktop && showBgBand && (
          <motion.div
            aria-hidden
            style={bgSweepStyle}
            className="pointer-events-none absolute -inset-6"
          >
            <div
              className="absolute inset-0"
              style={{
                background: 'radial-gradient(ellipse at 50% 45%, #750A0C 0%, #440405 56%, #1D0203 100%)',
              }}
            />
          </motion.div>
        )}
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
          {coreStage}
        </div>
      </>
    );
  };

  const renderSceneContent = () => {
    switch (scene.id) {
      case 'singroup':
        return renderSingroupScene();
      case 'less-stress':
        return renderLessStressScene();
      case 'railroad':
        return renderRailroadScene();
      case 'franklin':
        return renderFranklinScene();
      default:
        return renderGenericScene();
    }
  };

  return (
    <div
      ref={stageRef}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${fullBleed ? 'p-0' : 'px-4 py-3'}`}
      style={{ perspective: '1300px' }}
    >
      <motion.div
        style={{
          rotateY: stageRotateY,
          rotateX: stageRotateX,
          transformStyle: exploded ? 'preserve-3d' : 'flat',
        }}
        animate={{ scale: exploded ? 0.8 : 1 }}
        transition={{ duration: 0.65, ease: CINEMA_EASE }}
        className={`relative overflow-hidden bg-transparent will-change-transform ${frameClass}`}
      >
        {isMobilePreview && !fullBleed && (
          <div className="pointer-events-none absolute top-2 left-1/2 z-50 h-4 w-20 -translate-x-1/2 rounded-full bg-black/90" />
        )}

        <div className="relative h-full w-full" style={{ transformStyle: exploded ? 'preserve-3d' : 'flat' }}>
          {renderSceneContent()}

          {/* Subtle layer-to-layer atmospheric gradient veils gated strictly to background band */}
          {showBgBand && (
            <motion.div
              aria-hidden
              style={{
                opacity: hasLayerReveal ? bgProg : 1,
              }}
              className="pointer-events-none absolute inset-0 z-[5]"
            >
              <div
                className="absolute inset-0 opacity-25"
                style={{
                  background: `linear-gradient(180deg, ${scene.palette.bg}20 0%, transparent 45%, ${scene.palette.bg}34 100%)`,
                }}
              />
              <div
                className="absolute inset-0 opacity-20 mix-blend-soft-light"
                style={{
                  background: `radial-gradient(circle at 50% 42%, transparent 35%, ${scene.palette.bg}40 100%)`,
                }}
              />
            </motion.div>
          )}
        </div>

        {!reduced && isActive && showFgBand && (
          <motion.div
            aria-hidden
            style={{ background: specularSheen }}
            className="pointer-events-none absolute inset-0 z-40 opacity-35 mix-blend-soft-light"
          />
        )}

        {compareOriginal && (
          <div className="absolute inset-0 z-50">
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
            >
              <img
                src={scene.originalSrc}
                alt={`Original ${scene.title}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-3 left-3 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] tracking-[0.14em] text-white uppercase backdrop-blur-md">
                Original
              </span>
            </div>
            <span className="pointer-events-none absolute bottom-3 right-3 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] tracking-[0.14em] text-[#F2B705] uppercase backdrop-blur-md">
              Layered
            </span>
            <div
              className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#F2B705] shadow-[0_0_12px_rgba(242,183,5,0.75)]"
              style={{ left: `${splitPos}%` }}
            />
            <input
              type="range"
              aria-label="Compare original and layered composition"
              min={5}
              max={95}
              value={splitPos}
              onChange={(e) => setSplitPos(Number(e.target.value))}
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        )}
      </motion.div>

      {!compact && !fullBleed && (
        <div className="pointer-events-none absolute bottom-4 left-6 hidden items-center gap-3 font-mono text-[10px] tracking-[0.14em] text-[#9C9AA0] uppercase md:flex">
          <span className="inline-flex items-center gap-1.5">
            {isMobilePreview ? <Smartphone className="h-3 w-3 text-[#F2B705]" /> : <Monitor className="h-3 w-3 text-[#F2B705]" />}
            {isMobilePreview ? 'Mobile 9:16' : `Desktop ${scene.aspectRatio}`}
          </span>
          <span className="text-white/20">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3 w-3" />
            {scene.layers.filter((l) => l.visible).length} Active Layers
          </span>
          {onUpdateCopy && (
            <>
              <span className="text-white/20">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-[#F2B705]" />
                Double-click text to edit
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
