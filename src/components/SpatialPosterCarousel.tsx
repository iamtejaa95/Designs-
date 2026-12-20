import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import type { MotionValue } from 'motion/react';
import { triggerTactileFeedback } from '../utils/tactileFeedback';
import type { SceneDefinition } from '../types';

export interface GalleryRevealProgress {
  bg: MotionValue<number>;
  fg: MotionValue<number>;
  text: MotionValue<number>;
  bgOffset?: MotionValue<number>;
  fgOffset?: MotionValue<number>;
  textOffset?: MotionValue<number>;
}

interface SpatialPosterCarouselProps {
  scenes: SceneDefinition[];
  theme: 'dark' | 'light';
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  isActiveSlide: boolean;
  layerReveal?: GalleryRevealProgress;
  scrollVelocity?: MotionValue<number>;
  onCardClickImpulse?: (x: number, y: number, scene: SceneDefinition) => void;
}

const CINEMA_EASE = [0.16, 1, 0.3, 1] as const;
// Calm, reduced-motion weighted spring so card opening & stack glides never jitter
const CARD_SPRING = { type: 'spring' as const, stiffness: 120, damping: 24, mass: 0.92 };

/**
 * Pure button-free Slide 5 spatial poster viewer:
 * - Renders clean, static normal poster images inside each card (no heavy nested parallax stages)
 *   for reduced motion and an ultra-smooth transition into the final slide.
 * - Hovering or clicking opens the active poster smoothly into its native aspect ratio.
 * - Separate Background (z-14), Card Deck (z-24), and Title Index (z-44) bands interleave cleanly
 *   with Slides 1–4 inside the single sticky one-page canvas.
 */
export default function SpatialPosterCarousel({
  scenes,
  theme,
  activeSceneId,
  onSelectScene,
  isActiveSlide,
  layerReveal,
  scrollVelocity,
  onCardClickImpulse,
}: SpatialPosterCarouselProps) {
  const reduced = useReducedMotion();
  const fallbackOne = useMotionValue(1);
  const fallbackZero = useMotionValue(0);
  const hasReveal = Boolean(layerReveal && !reduced);

  const bgProg = layerReveal?.bg ?? fallbackOne;
  const fgProg = layerReveal?.fg ?? fallbackOne;
  const textProg = layerReveal?.text ?? fallbackOne;
  const bgSweepY = layerReveal?.bgOffset ?? fallbackZero;
  const fgSweepY = layerReveal?.fgOffset ?? fallbackZero;
  const textSweepY = layerReveal?.textOffset ?? fallbackZero;
  const activeVel = scrollVelocity ?? fallbackZero;

  const deckBlurPx = useTransform(activeVel, (v) =>
    reduced ? 0 : Number(Math.min(7.5, Math.abs(v) * 8.5).toFixed(2))
  );
  const deckBlurFilter = useMotionTemplate`blur(${deckBlurPx}px)`;
  const textBlurPx = useTransform(activeVel, (v) =>
    reduced ? 0 : Number(Math.min(6, Math.abs(v) * 7).toFixed(2))
  );
  const textBlurFilter = useMotionTemplate`blur(${textBlurPx}px)`;

  // Soft feathered gradient curtain reveal for Slide 5 backdrop & deck (zero hard top seam)
  const bgMaskImage = useTransform(bgProg, (p) => {
    const c = Math.max(0, Math.min(1, p));
    if (c >= 0.996) return 'none';
    const edge = (1 - c) * 145 - 45;
    const solid = edge + 45;
    return `linear-gradient(180deg, rgba(0,0,0,0) ${edge.toFixed(1)}%, #000 ${solid.toFixed(1)}%, #000 100%)`;
  });
  const fgMaskImage = useTransform(fgProg, (p) => {
    const c = Math.max(0, Math.min(1, p));
    if (c >= 0.996) return 'none';
    const edge = (1 - c) * 140 - 40;
    const solid = edge + 40;
    return `linear-gradient(180deg, rgba(0,0,0,0) ${edge.toFixed(1)}%, #000 ${solid.toFixed(1)}%, #000 100%)`;
  });

  // Effect #3: Object click momentum recoil spring state for active card deck
  const rawKickX = useMotionValue(0);
  const rawKickY = useMotionValue(0);
  const rawKickRot = useMotionValue(0);
  const kickX = useSpring(rawKickX, { stiffness: 300, damping: 18, mass: 0.55 });
  const kickY = useSpring(rawKickY, { stiffness: 300, damping: 18, mass: 0.55 });
  const kickRot = useSpring(rawKickRot, { stiffness: 260, damping: 17, mass: 0.6 });
  const kickResetRef = useRef<number | null>(null);

  const triggerCardMomentum = (e: React.MouseEvent<HTMLElement>, scene: SceneDefinition) => {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = rect.width ? (e.clientX - cx) / (rect.width / 2) : 0;
    const ny = rect.height ? (e.clientY - cy) / (rect.height / 2) : 0;
    rawKickX.set(-nx * 22);
    rawKickY.set(-ny * 16);
    rawKickRot.set(nx * -3.4);
    if (kickResetRef.current !== null) window.clearTimeout(kickResetRef.current);
    kickResetRef.current = window.setTimeout(() => {
      rawKickX.set(0);
      rawKickY.set(0);
      rawKickRot.set(0);
    }, 90);
    onCardClickImpulse?.(e.clientX, e.clientY, scene);
  };

  const initialIndex = Math.max(
    0,
    scenes.findIndex((s) => s.id === activeSceneId)
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [expanded, setExpanded] = useState(false);
  const [viewport, setViewport] = useState(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 720 }
  );

  const dragStartXRef = useRef<number | null>(null);
  const draggedRef = useRef(false);
  const wheelLockRef = useRef(0);
  const hoverTimerRef = useRef<number | null>(null);

  const rawDragX = useMotionValue(0);
  const dragX = useSpring(rawDragX, { stiffness: 220, damping: 28 });
  const dragRotate = useTransform(dragX, [-160, 0, 160], [-3.5, 0, 3.5]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      if (kickResetRef.current !== null) window.clearTimeout(kickResetRef.current);
    };
  }, []);

  const isMobile = viewport.w < 768;
  const isTablet = viewport.w >= 640 && viewport.w < 768;
  const count = scenes.length;
  const active = scenes[activeIndex] ?? scenes[0];
  const isDark = theme === 'dark';

  const openCardAt = (nextIdx: number, shouldExpand = true) => {
    const wrapped = (nextIdx + count) % count;
    if (wrapped !== activeIndex || shouldExpand !== expanded) {
      triggerTactileFeedback(shouldExpand ? 'open' : 'tick');
    }
    rawDragX.set(0);
    setActiveIndex(wrapped);
    setExpanded(shouldExpand);
    onSelectScene(scenes[wrapped].id);
  };

  const goTo = (nextIdx: number) => openCardAt(nextIdx, false);

  useEffect(() => {
    if (!isActiveSlide) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') goTo(activeIndex + 1);
      if (e.key === 'ArrowLeft') goTo(activeIndex - 1);
      if (e.key === 'Escape' && expanded) setExpanded(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, count, expanded, isActiveSlide]);

  const getOffset = (idx: number): number => {
    let diff = idx - activeIndex;
    if (diff > count / 2) diff -= count;
    if (diff < -count / 2) diff += count;
    return diff;
  };

  const handleCardHover = (idx: number, e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch' || isMobile || !isActiveSlide) return;
    if (idx === activeIndex && expanded) return;

    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }

    const delay = idx === activeIndex ? 24 : 50;
    hoverTimerRef.current = window.setTimeout(() => {
      openCardAt(idx, true);
    }, delay);
  };

  const handleDeckPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (expanded) return;
    dragStartXRef.current = e.clientX;
    draggedRef.current = false;
  };

  const handleDeckPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null || expanded) return;
    const delta = e.clientX - dragStartXRef.current;
    if (Math.abs(delta) > 10) {
      draggedRef.current = true;
      rawDragX.set(Math.max(-140, Math.min(140, delta * 0.42)));
    }
  };

  const handleDeckPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null || expanded) return;
    const delta = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    rawDragX.set(0);
    if (Math.abs(delta) > 44) goTo(delta < 0 ? activeIndex + 1 : activeIndex - 1);
  };

  const handleDeckWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 22) {
      const now = performance.now();
      if (now - wheelLockRef.current > 360) {
        wheelLockRef.current = now;
        openCardAt(e.deltaX > 0 ? activeIndex + 1 : activeIndex - 1, expanded);
      }
    }
  };

  const centerCardW = isMobile ? (isTablet ? 375 : 306) : 420;
  const centerCardH = isMobile ? (isTablet ? 490 : 435) : 540;
  const sideCardW = isMobile ? (isTablet ? 305 : 256) : 340;
  const sideCardH = isMobile ? (isTablet ? 445 : 395) : 490;

  return (
    <>
      {/* 1st (z-14): Ambient blurred poster backdrop fades in first underneath outgoing FG & Text */}
      <motion.div
        aria-hidden
        style={{
          opacity: hasReveal ? bgProg : isActiveSlide ? 1 : 0,
          y: hasReveal ? bgSweepY : 0,
          maskImage: hasReveal ? bgMaskImage : 'none',
          WebkitMaskImage: hasReveal ? bgMaskImage : 'none',
          backgroundColor: isDark ? '#141211' : '#ECEAE4',
          zIndex: 14,
        }}
        className="pointer-events-none absolute inset-0 overflow-hidden transition-colors duration-500"
      >
        <motion.img
          key={active.id}
          src={active.originalSrc}
          alt=""
          decoding="sync"
          loading="eager"
          referrerPolicy="no-referrer"
          initial={{ opacity: 0 }}
          animate={{ opacity: isDark ? 0.42 : 0.28 }}
          transition={{ duration: 0.9, ease: CINEMA_EASE }}
          className="h-full w-full scale-115 object-cover blur-[68px] saturate-125"
        />
        <div
          className="absolute inset-0 transition-colors duration-500"
          style={{
            background: isDark
              ? 'linear-gradient(to bottom, rgba(22,19,18,0.52), rgba(14,13,14,0.36) 52%, rgba(8,8,10,0.82))'
              : 'linear-gradient(to bottom, rgba(246,244,240,0.58), rgba(235,232,226,0.38) 55%, rgba(212,208,200,0.74))',
          }}
        />
      </motion.div>

      {/* 2nd (z-24): Static Normal-Image Poster Card Stack glides cleanly second */}
      <motion.div
        style={{
          zIndex: 24,
          opacity: hasReveal ? fgProg : isActiveSlide ? 1 : 0,
          y: hasReveal ? fgSweepY : 0,
          filter: hasReveal || scrollVelocity ? deckBlurFilter : 'none',
          maskImage: hasReveal ? fgMaskImage : 'none',
          WebkitMaskImage: hasReveal ? fgMaskImage : 'none',
        }}
        className={`absolute inset-0 flex flex-col items-center justify-center overflow-hidden px-4 py-8 md:px-10 ${
          isActiveSlide ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <motion.div
          onPointerDown={handleDeckPointerDown}
          onPointerMove={handleDeckPointerMove}
          onPointerUp={handleDeckPointerUp}
          onPointerLeave={(e) => {
            dragStartXRef.current = null;
            rawDragX.set(0);
            if (hoverTimerRef.current !== null) {
              window.clearTimeout(hoverTimerRef.current);
              hoverTimerRef.current = null;
            }
            if (e.pointerType !== 'touch' && !isMobile) {
              setExpanded(false);
            }
          }}
          onPointerCancel={() => {
            dragStartXRef.current = null;
            rawDragX.set(0);
          }}
          onWheel={handleDeckWheel}
          style={reduced || expanded ? undefined : { x: dragX, rotateY: dragRotate }}
          className="relative flex w-full max-w-[1260px] flex-1 touch-pan-y items-center justify-center select-none"
        >
          <div
            className="relative flex h-[480px] w-full items-center justify-center sm:h-[540px] md:h-[600px]"
            style={{ perspective: '1400px' }}
          >
            {scenes.map((scene, idx) => {
              const offset = getOffset(idx);
              const absOffset = Math.abs(offset);
              if (absOffset > 3) return null;

              const isCenter = offset === 0;
              const isCenterExpanded = isCenter && expanded;
              const dir = offset < 0 ? -1 : 1;

              const ratioMap: Record<SceneDefinition['aspectRatio'], number> = {
                '16:9': 16 / 9,
                '4:3': 4 / 3,
                '3:4': 3 / 4,
                '9:16': 9 / 16,
                '1:1': 1,
                '2:3': 2 / 3,
                '3:2': 3 / 2,
              };
              const activeRatio = ratioMap[active.aspectRatio] ?? 3 / 4;
              const activeMaxW = viewport.w * (isMobile ? 0.88 : 0.66);
              const activeMaxH = viewport.h * (isMobile ? 0.62 : 0.74);
              let activeExpW = Math.round(activeMaxH * activeRatio);
              if (activeExpW > activeMaxW) activeExpW = Math.round(activeMaxW);

              const posterRatio = ratioMap[scene.aspectRatio] ?? 3 / 4;
              const maxW = viewport.w * (isMobile ? 0.88 : 0.66);
              const maxH = viewport.h * (isMobile ? 0.62 : 0.74);
              let expW = Math.round(maxH * posterRatio);
              let expH = Math.round(maxH);
              if (expW > maxW) {
                expW = Math.round(maxW);
                expH = Math.round(expW / posterRatio);
              }

              const expStep1 = isMobile ? 145 : Math.round(activeExpW / 2 + 86);
              const xSpread = isMobile
                ? expanded
                  ? [0, 145, 220, 275][absOffset]
                  : [0, 112, 190, 248][absOffset]
                : expanded
                  ? [0, expStep1, expStep1 + 92, expStep1 + 168][absOffset]
                  : [0, 186, 304, 392][absOffset];

              const translateX = isCenter ? 0 : dir * xSpread;
              const translateZ = isCenterExpanded ? 16 : -absOffset * 76;
              const rotateY = isCenter ? 0 : dir * -1 * (absOffset === 1 ? 10 : absOffset === 2 ? 16 : 20);
              const scale = isCenterExpanded
                ? 1.01
                : isCenter
                  ? 1
                  : expanded
                    ? Math.max(0.52, 0.76 - absOffset * 0.1)
                    : absOffset === 1
                      ? 0.88
                      : absOffset === 2
                        ? 0.76
                        : 0.65;
              const opacity = isCenter
                ? 1
                : expanded
                  ? Math.max(0.28, 0.68 - absOffset * 0.14)
                  : absOffset === 1
                    ? 0.94
                    : absOffset === 2
                      ? 0.7
                      : 0.4;
              const zIndex = 50 - absOffset * 10;

              const borderRadius = isCenterExpanded
                ? 20
                : isCenter
                  ? 24
                  : absOffset === 1
                    ? 46
                    : absOffset === 2
                      ? 72
                      : 96;

              const targetWidth = isCenterExpanded ? expW : isCenter ? centerCardW : sideCardW;
              const targetHeight = isCenterExpanded ? expH : isCenter ? centerCardH : sideCardH;
              const cardDofPx = reduced
                ? 0
                : isCenter
                  ? 0
                  : expanded
                    ? absOffset === 1
                      ? 3.2
                      : absOffset === 2
                        ? 5.4
                        : 7.5
                    : absOffset === 1
                      ? 2.2
                      : absOffset === 2
                        ? 4.5
                        : 7;

              return (
                <motion.article
                  key={scene.id}
                  data-cursor-text={isCenter ? (isCenterExpanded ? 'Close' : 'Open') : 'Open'}
                  onPointerEnter={(e) => handleCardHover(idx, e)}
                  onClick={(e) => {
                    if (draggedRef.current) return;
                    triggerCardMomentum(e, scene);
                    if (!isCenter) {
                      openCardAt(idx, true);
                    } else {
                      setExpanded((v) => !v);
                    }
                  }}
                  initial={false}
                  animate={{
                    x: translateX,
                    z: translateZ,
                    scale,
                    rotateY,
                    opacity,
                    borderRadius,
                    width: targetWidth,
                    height: targetHeight,
                    filter: `blur(${cardDofPx}px)`,
                  }}
                  transition={reduced ? { duration: 0.2 } : CARD_SPRING}
                  style={{
                    zIndex,
                    transformOrigin: 'center center',
                    willChange: 'transform, opacity, width, height, filter',
                    ...(isCenter ? { translateX: kickX, translateY: kickY, rotate: kickRot } : undefined),
                  }}
                  className={`absolute overflow-hidden bg-black/20 ${
                    isCenterExpanded
                      ? 'shadow-[0_40px_100px_rgba(0,0,0,0.62)]'
                      : isCenter
                        ? 'shadow-[0_30px_80px_rgba(0,0,0,0.48)]'
                        : 'shadow-[0_20px_50px_rgba(0,0,0,0.36)]'
                  }`}
                >
                  <img
                    src={scene.originalSrc}
                    alt={`${scene.title} poster`}
                    decoding="sync"
                    loading="eager"
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="pointer-events-none h-full w-full object-cover object-center select-none"
                  />
                </motion.article>
              );
            })}
          </div>
        </motion.div>
      </motion.div>

      {/* 3rd (z-44): Subtle gallery title index + dot progress arrives last outside the cards */}
      <motion.div
        style={{
          zIndex: 44,
          opacity: hasReveal ? textProg : isActiveSlide ? 1 : 0,
          y: hasReveal ? textSweepY : 0,
          filter: hasReveal || scrollVelocity ? textBlurFilter : 'none',
        }}
        className={`absolute inset-x-0 bottom-14 flex flex-col items-center gap-2.5 md:bottom-8 ${
          isActiveSlide ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <motion.div
          key={active.id}
          initial={reduced ? false : { opacity: 0.35, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: CINEMA_EASE }}
          className="pointer-events-none flex items-center gap-2.5 text-center"
        >
          <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--ink)]/55 uppercase">
            {String(activeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
          </span>
          <span className="h-2.5 w-px bg-[var(--ink)]/20" />
          <span className="font-display text-xs font-medium tracking-[-0.01em] text-[var(--ink)]/88">
            {active.title}
          </span>
          <span className="hidden text-xs text-[var(--ink)]/45 sm:inline">
            · {active.subtitle}
          </span>
        </motion.div>

        <div className="flex items-center gap-2">
          {scenes.map((scene, idx) => (
            <motion.span
              key={scene.id}
              onClick={() => openCardAt(idx, true)}
              animate={{
                width: idx === activeIndex ? 22 : 6,
                opacity: idx === activeIndex ? 1 : 0.35,
              }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="h-1.5 cursor-pointer rounded-full bg-[var(--ink)]"
            />
          ))}
        </div>
      </motion.div>
    </>
  );
}
