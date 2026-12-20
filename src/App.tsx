import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import type { MotionValue } from 'motion/react';
import { PRIORITY_SLIDE_SCENES, INITIAL_SCENES } from './data/scenes';
import ParallaxSlideStage from './components/ParallaxSlideStage';
import SpatialPosterCarousel from './components/SpatialPosterCarousel';
import FluidCursor from './components/FluidCursor';
import FluidShaderField from './components/FluidShaderField';
import LiquidColorReveal, { LIQUID_PALETTES } from './components/LiquidColorReveal';
import AgenticBuildOverlay from './components/AgenticBuildOverlay';
import DesignsSplash from './components/DesignsSplash';
import ThemeToggle from './components/ThemeToggle';
import { triggerTactileFeedback } from './utils/tactileFeedback';
import type { SceneDefinition, ViewportMode } from './types';

const SLIDE_LABELS = [
  'Singroup',
  'Less Stress',
  'Railroad.ai',
  'Franklin',
  'All 10 Gallery',
];

// Silky weighted cinema spring for uninterrupted one-page inertia across all 5 states
const SCROLL_FLOAT_SPRING = { stiffness: 48, damping: 20, mass: 1.0 };
const VELOCITY_SPRING = { stiffness: 80, damping: 24, mass: 0.8 };
const STAGE_POINTER_SPRING = { stiffness: 82, damping: 24, mass: 0.82 };

// Quintic smootherstep (zero 1st & 2nd derivative kinks at start/end of every cross-fade)
function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function getInitialTheme(): { theme: 'dark' | 'light'; manual: boolean } {
  if (typeof window === 'undefined') return { theme: 'dark', manual: false };
  try {
    const saved = localStorage.getItem('designs:theme');
    if (saved === 'dark' || saved === 'light') {
      return { theme: saved, manual: true };
    }
  } catch {
    // ignore storage errors
  }
  return {
    theme: window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark',
    manual: false,
  };
}

/**
 * Depth-ordered One-Page Slide (Slides 1–4):
 * Splits Background (z 10+idx), Foreground/Subject (z 20+idx), and Typography (z 40+idx)
 * directly into the shared sticky canvas so when scrolling to the next slide:
 *   1st: Background fades/changes first underneath outgoing foreground & text
 *   2nd: Foreground/Subject fades/changes over the settled background underneath text
 *   3rd: Typography cross-dissolves smoothly last
 */
function OnePageSlideBandGroup({
  scene,
  idx,
  stagePos,
  scrollVelocity,
  viewportMode,
  splashOpened,
  activeSlide,
  clickImpulse,
}: {
  scene: SceneDefinition;
  idx: number;
  stagePos: MotionValue<number>;
  scrollVelocity: MotionValue<number>;
  viewportMode: ViewportMode;
  splashOpened: boolean;
  activeSlide: number;
  clickImpulse: { nx: number; ny: number; seq: number } | null;
}) {
  const reduced = useReducedMotion();
  const isVisibleActive = splashOpened && activeSlide === idx;

  // Single shared grounded pointer spring per slide (no duplicate listeners across depth bands)
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const springX = useSpring(rawX, STAGE_POINTER_SPRING);
  const springY = useSpring(rawY, STAGE_POINTER_SPRING);

  useEffect(() => {
    if (reduced || !isVisibleActive) {
      rawX.set(0);
      rawY.set(0);
      return;
    }

    const update = (cx: number, cy: number) => {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      rawX.set(Math.max(-1, Math.min(1, (cx / w) * 2 - 1)));
      rawY.set(Math.max(-1, Math.min(1, (cy / h) * 2 - 1)));
    };

    const onPointerMove = (e: PointerEvent) => update(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) update(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onLeave = () => {
      rawX.set(0);
      rawY.set(0);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, [isVisibleActive, rawX, rawY, reduced]);

  // Effect #3: Directional object-click momentum recoil injected into the active slide's spring rig
  useEffect(() => {
    if (!clickImpulse || !isVisibleActive || reduced) return;
    const prevX = rawX.get();
    const prevY = rawY.get();
    rawX.set(Math.max(-1.45, Math.min(1.45, prevX - clickImpulse.nx * 0.85)));
    rawY.set(Math.max(-1.35, Math.min(1.35, prevY - clickImpulse.ny * 0.65)));
    const t = window.setTimeout(() => {
      rawX.set(prevX * 0.35);
      rawY.set(prevY * 0.35);
    }, 115);
    return () => window.clearTimeout(t);
  }, [clickImpulse, isVisibleActive, rawX, rawY, reduced]);

  // 1st: Background fades in earliest (0..0.54) and lingers slightly under incoming FG/Text before clearing
  const bgProg = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const bgIn = idx === 0 ? 1 : smoothstep01(enter / 0.54);
    const bgOut = 1 - smoothstep01((exit - 0.34) / 0.42);
    return bgIn * bgOut;
  });

  // 2nd: Foreground / Subject changes second (0.22..0.76) smoothly over the new background
  const fgProg = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const fgIn = idx === 0 ? 1 : smoothstep01((enter - 0.22) / 0.54);
    const fgOut = 1 - smoothstep01((exit - 0.16) / 0.42);
    return fgIn * fgOut;
  });

  // 3rd: Typography fades last (0.46..1.00) cleanly above incoming BG & FG
  const textProg = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const textIn = idx === 0 ? 1 : smoothstep01((enter - 0.46) / 0.54);
    const textOut = 1 - smoothstep01((exit - 0.32) / 0.38);
    return textIn * textOut;
  });

  const bgOffset = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const bgIn = idx === 0 ? 1 : smoothstep01(enter / 0.54);
    return (1 - bgIn) * 14 - smoothstep01(exit) * 10;
  });

  const fgOffset = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const fgIn = idx === 0 ? 1 : smoothstep01((enter - 0.22) / 0.54);
    return (1 - fgIn) * 24 - smoothstep01(exit) * 18;
  });

  const textOffset = useTransform(stagePos, (pos) => {
    const enter = idx === 0 ? 1 : Math.max(0, Math.min(1, pos - (idx - 1)));
    const exit = Math.max(0, Math.min(1, pos - idx));
    const textIn = idx === 0 ? 1 : smoothstep01((enter - 0.46) / 0.54);
    return (1 - textIn) * 28 - smoothstep01(exit) * 22;
  });

  const bgVis = useTransform(bgProg, (v) => (v <= 0.004 ? 'hidden' : 'visible'));
  const fgVis = useTransform(fgProg, (v) => (v <= 0.004 ? 'hidden' : 'visible'));
  const textVis = useTransform(textProg, (v) => (v <= 0.004 ? 'hidden' : 'visible'));

  // Soft feathered vertical gradient masks (zero razor edge lines, true silk color melt across BG -> FG -> Text)
  const bgMask = useTransform(bgProg, (v) => {
    const c = Math.max(0, Math.min(1, v));
    if (c >= 0.996) return 'none';
    const edge = (1 - c) * 145 - 45; // sweeps cleanly from 100%->-45% with wide 45% feather
    const solid = edge + 45;
    return `linear-gradient(180deg, rgba(0,0,0,0) ${edge.toFixed(1)}%, #000 ${solid.toFixed(1)}%, #000 100%)`;
  });
  const fgMask = useTransform(fgProg, (v) => {
    const c = Math.max(0, Math.min(1, v));
    if (c >= 0.996) return 'none';
    const edge = (1 - c) * 142 - 42;
    const solid = edge + 42;
    return `linear-gradient(180deg, rgba(0,0,0,0) ${edge.toFixed(1)}%, #000 ${solid.toFixed(1)}%, #000 100%)`;
  });
  const textMask = useTransform(textProg, (v) => {
    const c = Math.max(0, Math.min(1, v));
    if (c >= 0.996) return 'none';
    const edge = (1 - c) * 138 - 38;
    const solid = edge + 38;
    return `linear-gradient(180deg, rgba(0,0,0,0) ${edge.toFixed(1)}%, #000 ${solid.toFixed(1)}%, #000 100%)`;
  });

  const localOffset = useTransform(stagePos, (pos) => pos - idx);
  const clampedVelocity = useTransform(scrollVelocity, (v) => Math.max(-1.2, Math.min(1.2, v)));
  const pointerClass = activeSlide === idx ? 'pointer-events-auto' : 'pointer-events-none';
  const sharedSpring = { x: springX, y: springY };
  const reveal = {
    bg: bgProg,
    fg: fgProg,
    text: textProg,
    bgOffset,
    fgOffset,
    textOffset,
  };

  return (
    <>
      <motion.div
        style={{
          zIndex: 10 + idx,
          visibility: bgVis,
          maskImage: reduced ? 'none' : bgMask,
          WebkitMaskImage: reduced ? 'none' : bgMask,
        }}
        className={`absolute inset-0 h-full w-full ${pointerClass}`}
      >
        <ParallaxSlideStage
          scene={scene}
          copy={scene.defaultCopy}
          viewportMode={viewportMode}
          exploded={false}
          compareOriginal={false}
          selectedLayerId={null}
          fullBleed
          seamless={splashOpened}
          isActive={isVisibleActive}
          renderBand="background"
          sharedSpring={sharedSpring}
          scrollOffset={localOffset}
          scrollVelocity={clampedVelocity}
          layerReveal={reveal}
        />
      </motion.div>

      <motion.div
        style={{
          zIndex: 20 + idx,
          visibility: fgVis,
          maskImage: reduced ? 'none' : fgMask,
          WebkitMaskImage: reduced ? 'none' : fgMask,
        }}
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <ParallaxSlideStage
          scene={scene}
          copy={scene.defaultCopy}
          viewportMode={viewportMode}
          exploded={false}
          compareOriginal={false}
          selectedLayerId={null}
          fullBleed
          seamless={splashOpened}
          isActive={isVisibleActive}
          renderBand="foreground"
          sharedSpring={sharedSpring}
          scrollOffset={localOffset}
          scrollVelocity={clampedVelocity}
          layerReveal={reveal}
        />
      </motion.div>

      <motion.div
        style={{
          zIndex: 40 + idx,
          visibility: textVis,
          maskImage: reduced ? 'none' : textMask,
          WebkitMaskImage: reduced ? 'none' : textMask,
        }}
        className={`absolute inset-0 h-full w-full ${pointerClass}`}
      >
        <ParallaxSlideStage
          scene={scene}
          copy={scene.defaultCopy}
          viewportMode={viewportMode}
          exploded={false}
          compareOriginal={false}
          selectedLayerId={null}
          fullBleed
          seamless={splashOpened}
          isActive={isVisibleActive}
          renderBand="text"
          sharedSpring={sharedSpring}
          scrollOffset={localOffset}
          scrollVelocity={clampedVelocity}
          layerReveal={reveal}
        />
      </motion.div>
    </>
  );
}

/**
 * Staggered Slide 5 Normal-Image Poster Gallery:
 * Interleaves directly into the sticky depth planes (Backdrop z-14 -> Cards z-24 -> Index z-44)
 * with reduced-motion static poster cards for an ultra-smooth arrival transition.
 */
function OnePageGalleryStage({
  stagePos,
  scrollVelocity,
  theme,
  activeGalleryId,
  onSelectScene,
  onCardClickImpulse,
  splashOpened,
  activeSlide,
}: {
  stagePos: MotionValue<number>;
  scrollVelocity: MotionValue<number>;
  theme: 'dark' | 'light';
  activeGalleryId: string;
  onSelectScene: (id: string) => void;
  onCardClickImpulse: (x: number, y: number, scene: SceneDefinition) => void;
  splashOpened: boolean;
  activeSlide: number;
}) {
  const bgProg = useTransform(stagePos, (pos) => smoothstep01((pos - 3) / 0.54));
  const fgProg = useTransform(stagePos, (pos) => smoothstep01((pos - 3.22) / 0.54));
  const textProg = useTransform(stagePos, (pos) => smoothstep01((pos - 3.46) / 0.54));

  const bgOffset = useTransform(bgProg, (p) => (1 - p) * 10);
  const fgOffset = useTransform(fgProg, (p) => (1 - p) * 20);
  const textOffset = useTransform(textProg, (p) => (1 - p) * 22);
  const clampedVelocity = useTransform(scrollVelocity, (v) => Math.max(-1.2, Math.min(1.2, v)));

  return (
    <SpatialPosterCarousel
      scenes={INITIAL_SCENES}
      theme={theme}
      activeSceneId={activeGalleryId}
      onSelectScene={onSelectScene}
      onCardClickImpulse={onCardClickImpulse}
      isActiveSlide={activeSlide === 4 && splashOpened}
      scrollVelocity={clampedVelocity}
      layerReveal={{
        bg: bgProg,
        fg: fgProg,
        text: textProg,
        bgOffset,
        fgOffset,
        textOffset,
      }}
    />
  );
}

export default function App() {
  const initial = useRef(getInitialTheme());
  const hasManualThemeRef = useRef(initial.current.manual);
  const [theme, setTheme] = useState<'dark' | 'light'>(initial.current.theme);
  const [activeSlide, setActiveSlide] = useState(0);
  const [splashOpened, setSplashOpened] = useState(false);
  const [activeGalleryId, setActiveGalleryId] = useState(INITIAL_SCENES[0].id);
  const [viewportMode, setViewportMode] = useState<ViewportMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop'
  );
  // Liquid cursor color reveal state (cycles across 5 contrasting website colorways)
  const [liquidPaletteIdx, setLiquidPaletteIdx] = useState(0);
  const [liquidSplash, setLiquidSplash] = useState<{ x: number; y: number; seq: number } | null>(null);
  // Click momentum state
  const [clickImpulse, setClickImpulse] = useState<{ nx: number; ny: number; seq: number } | null>(null);
  const [momentumRipple, setMomentumRipple] = useState<{ x: number; y: number; seq: number; color: string } | null>(null);
  const seqRef = useRef(0);

  const deckRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);

  // Continuous scroll progress + spring-smoothed momentum across all 5 slides (500svh)
  const { scrollYProgress } = useScroll({ container: deckRef });
  const smoothScrollProgress = useSpring(scrollYProgress, SCROLL_FLOAT_SPRING);
  const stagePos = useTransform(smoothScrollProgress, [0, 0.25, 0.5, 0.75, 1], [0, 1, 2, 3, 4]);
  const rawVelocity = useVelocity(scrollYProgress);
  const smoothVelocity = useSpring(rawVelocity, VELOCITY_SPRING);

  // Seamless multi-stop sky-to-ground gradient bridge across all 5 slides (avoids muddy RGB midtones)
  const galleryTop = theme === 'dark' ? '#161413' : '#F2F0EB';
  const galleryBottom = theme === 'dark' ? '#0D0C0B' : '#DFDCD4';
  const bridgeEndTop = theme === 'dark' ? '#361214' : '#A99B97';
  const bridgeEndBottom = theme === 'dark' ? '#1C090B' : '#857874';

  const colorStops = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
  const deckBackdrop = useTransform(
    smoothScrollProgress,
    colorStops,
    [
      '#0B5884', // 0.00 Singroup cerulean
      '#6E9EB3', // 0.125 Soft morning mist bridge
      '#FBF2F4', // 0.25 Less Stress blush sky
      '#94ABA1', // 0.375 Pale sage alpine bridge
      '#285E63', // 0.50 Railroad carriage teal
      '#5A2229', // 0.625 Burgundy velvet bridge
      '#6E0C10', // 0.75 Franklin crimson
      bridgeEndTop, // 0.875 Velvet stone bridge
      galleryTop, // 1.00 Gallery
    ]
  );

  const ambientBottom = useTransform(
    smoothScrollProgress,
    colorStops,
    [
      '#237B96', // 0.00 Singroup meadow horizon
      '#9CBAA8', // 0.125 Soft sage mist bridge
      '#6E8245', // 0.25 Less Stress sunlit meadow
      '#466B66', // 0.375 Pine dusk bridge
      '#153230', // 0.50 Railroad deep teal
      '#2A0C10', // 0.625 Oxblood shadow bridge
      '#2D0406', // 0.75 Franklin deep garnet
      bridgeEndBottom, // 0.875 Charcoal stone bridge
      galleryBottom, // 1.00 Gallery base
    ]
  );
  const ambientGradient = useMotionTemplate`linear-gradient(180deg, ${deckBackdrop} 0%, ${ambientBottom} 100%)`;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (hasManualThemeRef.current) {
      try {
        localStorage.setItem('designs:theme', theme);
      } catch {
        // ignore storage errors
      }
    }
  }, [theme]);

  useEffect(() => {
    const safety = window.setTimeout(() => setSplashOpened(true), 4800);
    return () => window.clearTimeout(safety);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => {
      if (!hasManualThemeRef.current) setTheme(e.matches ? 'light' : 'dark');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportMode(window.innerWidth < 768 ? 'mobile' : 'desktop');
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const root = deckRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const idx = Number((entry.target as HTMLElement).dataset.slideIndex);
            if (!Number.isNaN(idx)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestIdx >= 0 && bestRatio >= 0.45) {
          setActiveSlide(bestIdx);
        }
      },
      { root, threshold: [0.35, 0.55, 0.75] }
    );
    slideRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSlide = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(SLIDE_LABELS.length - 1, idx));
    triggerTactileFeedback('tick');
    slideRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSlide(clamped);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowDown' || (e.key === 'ArrowRight' && activeSlide < 4)) {
        e.preventDefault();
        scrollToSlide(activeSlide + 1);
      } else if (e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && activeSlide < 4)) {
        e.preventDefault();
        scrollToSlide(activeSlide - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSlide, scrollToSlide]);

  const handleToggleTheme = () => {
    hasManualThemeRef.current = true;
    triggerTactileFeedback('toggle');
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSplashOpen = useCallback(() => {
    setSplashOpened(true);
  }, []);

  const activePalette =
    activeSlide < 4
      ? PRIORITY_SLIDE_SCENES[activeSlide]?.palette
      : INITIAL_SCENES.find((s) => s.id === activeGalleryId)?.palette;
  const activeAccent = activePalette?.accent ?? '#F2B705';
  const activeLiquidPalette = LIQUID_PALETTES[liquidPaletteIdx] ?? LIQUID_PALETTES[0];

  const fireGlobalClickFx = useCallback(
    (clientX: number, clientY: number) => {
      const seq = (seqRef.current += 1);
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      const nx = Math.max(-1, Math.min(1, (clientX / w) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, (clientY / h) * 2 - 1));
      setClickImpulse({ nx, ny, seq });
      setLiquidSplash({ x: clientX, y: clientY, seq });
      setMomentumRipple({ x: clientX, y: clientY, seq, color: activeAccent });
      window.setTimeout(() => {
        setMomentumRipple((prev) => (prev?.seq === seq ? null : prev));
      }, 620);
    },
    [activeAccent]
  );

  const handleCardClickImpulse = useCallback(
    (x: number, y: number) => {
      fireGlobalClickFx(x, y);
    },
    [fireGlobalClickFx]
  );

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.target instanceof HTMLElement && e.target.closest('button, nav, article, input, a')) {
        return;
      }
      fireGlobalClickFx(e.clientX, e.clientY);
    },
    [fireGlobalClickFx]
  );

  const handleCycleLiquidColor = () => {
    triggerTactileFeedback('toggle');
    setLiquidPaletteIdx((prev) => (prev + 1) % LIQUID_PALETTES.length);
    setLiquidSplash({ x: window.innerWidth - 96, y: 42, seq: (seqRef.current += 1) });
  };

  return (
    <motion.div
      style={{ background: ambientGradient, backgroundColor: deckBackdrop }}
      onPointerDown={handleStagePointerDown}
      className="relative h-svh w-full overflow-hidden text-[var(--ink)]"
    >
      {/* Interactive WebGL fluid shimmer + Whole-website Liquid Cursor Color Reveal */}
      <FluidShaderField theme={theme} accentHex={activeAccent} />
      <LiquidColorReveal
        palette={activeLiquidPalette}
        enabled={splashOpened}
        splashTrigger={liquidSplash}
      />

      {/* Transient Agentic Build wireframe & laser lock choreography */}
      <AgenticBuildOverlay
        activeSlide={activeSlide}
        label={SLIDE_LABELS[activeSlide]}
        accentHex={activeAccent}
        ready={splashOpened}
      />

      {/* Crisp click momentum shockwave ring */}
      <AnimatePresence>
        {momentumRipple && (
          <motion.span
            key={momentumRipple.seq}
            aria-hidden
            initial={{ scale: 0.2, opacity: 0.85 }}
            animate={{ scale: 3.1, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none fixed z-[170] h-14 w-14 rounded-full border"
            style={{
              left: momentumRipple.x - 28,
              top: momentumRipple.y - 28,
              borderColor: momentumRipple.color,
              boxShadow: `0 0 22px ${momentumRipple.color}55`,
            }}
          />
        )}
      </AnimatePresence>

      <div aria-hidden className="cinema-vignette" />
      <div aria-hidden className="cinema-grain" />

      {/* Theme-aware spring-physics fluid cursor with staggered liquid trail */}
      <FluidCursor theme={theme} />

      {/* Opening ink-outline reveal & full layer preloader for "designs" */}
      <DesignsSplash theme={theme} onOpen={handleSplashOpen} />

      {/* Minimal floating brand mark + subtle animated slide title index (top-left) */}
      <div className="fixed top-5 left-5 z-50 flex items-center gap-2.5">
        <button
          type="button"
          data-cursor="magnetic"
          onClick={() => scrollToSlide(0)}
          className="liquid-glass inline-flex h-10 items-center gap-2 rounded-full px-4 font-display text-sm font-bold tracking-[-0.03em] text-[var(--ink)]"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
          designs
        </button>

        <div className="liquid-glass pointer-events-none hidden h-10 items-center overflow-hidden rounded-full px-3.5 sm:flex">
          <motion.div
            key={activeSlide}
            initial={{ opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center gap-2 whitespace-nowrap"
          >
            <span className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink)]/55 uppercase">
              {String(activeSlide + 1).padStart(2, '0')} / {String(SLIDE_LABELS.length).padStart(2, '0')}
            </span>
            <span className="h-2.5 w-px bg-[var(--ink)]/20" />
            <span className="text-xs font-medium tracking-[-0.01em] text-[var(--ink)]/88">
              {SLIDE_LABELS[activeSlide]}
            </span>
          </motion.div>
        </div>
      </div>

      {/* Top-right floating liquid color swatch + dark/light mode toggle */}
      <div className="fixed top-5 right-5 z-50 flex items-center gap-2">
        <button
          type="button"
          data-cursor="magnetic"
          onClick={handleCycleLiquidColor}
          aria-label={`Liquid reveal color: ${activeLiquidPalette.label}. Click to switch`}
          title={`Liquid color: ${activeLiquidPalette.label}`}
          className="liquid-glass inline-flex h-10 w-10 items-center justify-center rounded-full"
        >
          <span
            className="h-3.5 w-3.5 rounded-full transition-colors duration-300"
            style={{
              backgroundColor: activeLiquidPalette.swatch,
              boxShadow: `0 0 12px ${activeLiquidPalette.swatch}aa`,
            }}
          />
        </button>
        <ThemeToggle theme={theme} onToggle={handleToggleTheme} />
      </div>

      {/* Floating liquid-glass slide dot rail (desktop right side) */}
      <nav
        aria-label="Slide navigation"
        className="liquid-glass fixed right-5 top-1/2 z-50 hidden -translate-y-1/2 flex-col items-center gap-3 rounded-full px-2.5 py-4 md:flex"
      >
        {SLIDE_LABELS.map((label, idx) => {
          const isActive = activeSlide === idx;
          return (
            <button
              key={label}
              type="button"
              data-cursor="magnetic"
              aria-label={`Slide ${idx + 1}: ${label}`}
              title={`${String(idx + 1).padStart(2, '0')} · ${label}`}
              onClick={() => scrollToSlide(idx)}
              className="group relative flex h-5 w-5 items-center justify-center"
            >
              {isActive && (
                <motion.span
                  layoutId="desktop-slide-dot"
                  transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                  className="absolute h-3 w-3 rounded-full bg-[var(--accent)] shadow-[0_0_14px_rgba(242,183,5,0.65)]"
                />
              )}
              <span
                className={`block rounded-full transition-all duration-300 ${
                  isActive
                    ? 'h-3 w-3 opacity-0'
                    : 'h-2 w-2 bg-[var(--ink)]/35 group-hover:scale-125 group-hover:bg-[var(--ink)]/75'
                }`}
              />
            </button>
          );
        })}
      </nav>

      {/* Mobile bottom floating dot pill */}
      <nav
        aria-label="Mobile slide navigation"
        className="liquid-glass fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-2 md:hidden"
      >
        {SLIDE_LABELS.map((label, idx) => (
          <button
            key={label}
            type="button"
            aria-label={`Slide ${idx + 1}: ${label}`}
            onClick={() => scrollToSlide(idx)}
            className="relative flex h-3 items-center justify-center"
          >
            <motion.span
              animate={{ width: activeSlide === idx ? 24 : 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className={`block h-2 rounded-full ${
                activeSlide === idx ? 'bg-[var(--accent)]' : 'bg-[var(--ink)]/35'
              }`}
            />
          </button>
        ))}
      </nav>

      {/* Unified Continuous 500svh One-Page Deck: All 5 slides share global BG -> FG -> Text depth planes */}
      <div ref={deckRef} className="scroll-snap-deck relative h-svh w-full overflow-y-auto">
        <div className="relative h-[500svh] w-full">
          <div className="sticky top-0 z-10 h-svh w-full overflow-hidden">
            {PRIORITY_SLIDE_SCENES.map((scene, idx) => (
              <OnePageSlideBandGroup
                key={scene.id}
                scene={scene}
                idx={idx}
                stagePos={stagePos}
                scrollVelocity={smoothVelocity}
                viewportMode={viewportMode}
                splashOpened={splashOpened}
                activeSlide={activeSlide}
                clickImpulse={clickImpulse}
              />
            ))}

            <OnePageGalleryStage
              stagePos={stagePos}
              scrollVelocity={smoothVelocity}
              theme={theme}
              activeGalleryId={activeGalleryId}
              onSelectScene={setActiveGalleryId}
              onCardClickImpulse={handleCardClickImpulse}
              splashOpened={splashOpened}
              activeSlide={activeSlide}
            />
          </div>

          {/* Invisible scroll-snap landmarks driving IntersectionObserver & smooth jump dots across all 5 states */}
          <div className="pointer-events-none absolute inset-0">
            {SLIDE_LABELS.map((label, idx) => (
              <section
                key={label}
                ref={(el) => {
                  slideRefs.current[idx] = el;
                }}
                data-slide-index={idx}
                aria-label={`Slide ${idx + 1}: ${label}`}
                className="scroll-snap-slide h-svh w-full"
              />
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
