import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { preloadAllSceneLayers } from '../utils/preloadAssets';

interface DesignsSplashProps {
  theme: 'dark' | 'light';
  onOpen?: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;
const SWEEP_EASE = [0.76, 0, 0.24, 1] as const;

/**
 * Opening ink-outline reveal + asset preloader for "designs":
 * preloads and GPU-decodes all 10 scenes' raster layers (and mobile 9:16 assets)
 * while tracing the ink outline, so every slide & gallery card opens instantaneously with zero lag.
 */
export default function DesignsSplash({ theme, onOpen }: DesignsSplashProps) {
  const reduced = useReducedMotion();
  const [tracing, setTracing] = useState(false);
  const [opening, setOpening] = useState(false);
  const [done, setDone] = useState(Boolean(reduced));
  const [loadPct, setLoadPct] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);
  const openedRef = useRef(false);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  const wipeId = useId();
  const clipId = useId();
  const outlineFilterId = useId();

  const hole = useMotionValue(0);
  const holeEdge = useTransform(hole, (v) => Math.max(0, v - 3));
  const maskImage = useMotionTemplate`radial-gradient(circle ${hole}px at 50% 50%, transparent ${holeEdge}px, #000 ${hole}px)`;

  const open = useCallback(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    setOpening(true);
    onOpenRef.current?.();

    const w = typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight || 720 : 720;
    const radius = Math.hypot(w, h) / 2 + 60;

    // Guaranteed unmount fallback in case tab is backgrounded / rAF throttled
    const fallbackTimer = window.setTimeout(() => setDone(true), 1050);

    try {
      const controls = animate(hole, radius, { duration: 0.9, ease: SWEEP_EASE });
      if (controls && typeof controls.then === 'function') {
        controls.then(() => {
          window.clearTimeout(fallbackTimer);
          setDone(true);
        });
      }
    } catch {
      window.clearTimeout(fallbackTimer);
      setDone(true);
    }
  }, [hole]);

  useEffect(() => {
    let cancelled = false;

    if (reduced) {
      void preloadAllSceneLayers({ timeoutMs: 3500 });
      onOpenRef.current?.();
      setDone(true);
      return;
    }

    const raf = window.requestAnimationFrame(() => setTracing(true));

    const minTracePromise = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1180);
    });

    const preloadPromise = preloadAllSceneLayers({
      timeoutMs: 4200,
      onProgress: (ratio) => {
        if (!cancelled) {
          setLoadPct(Math.round(ratio * 100));
        }
      },
    }).then(() => {
      if (!cancelled) {
        setLoadPct(100);
        setAssetsReady(true);
      }
    });

    void Promise.all([minTracePromise, preloadPromise]).then(() => {
      if (!cancelled) {
        window.setTimeout(() => {
          if (!cancelled) open();
        }, 180);
      }
    });

    const hardFallback = window.setTimeout(() => {
      if (!cancelled) open();
    }, 4500);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(hardFallback);
    };
  }, [reduced, open]);

  useEffect(() => {
    if (done) return;
    const onKey = () => {
      if (assetsReady) open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assetsReady, done, open]);

  if (done) return null;

  const isDark = theme === 'dark';
  const bg = isDark ? '#0D0C0B' : '#F6F4F0';
  const solidInk = isDark ? '#F6F4F0' : '#141210';
  const accent = isDark ? '#F2B705' : '#FF4829';

  return (
    <motion.div
      aria-label="Opening designs portfolio"
      onPointerDown={() => {
        if (assetsReady) open();
      }}
      className={`fixed inset-0 z-[200] flex h-svh w-full flex-col items-center justify-center select-none ${
        opening ? 'pointer-events-none' : assetsReady ? 'cursor-pointer' : 'cursor-wait'
      }`}
      style={{
        backgroundColor: bg,
        ...(opening
          ? {
              maskImage,
              WebkitMaskImage: maskImage,
            }
          : undefined),
      }}
    >
      {/* Subtle top-left portfolio label */}
      <motion.p
        className="absolute top-7 left-7 font-mono text-[10px] tracking-[0.26em] uppercase"
        style={{ color: isDark ? 'rgba(246,244,240,0.6)' : 'rgba(20,18,16,0.55)' }}
        initial={{ opacity: 0 }}
        animate={tracing ? { opacity: 1 } : undefined}
        transition={{ delay: 0.12, duration: 0.6 }}
      >
        Experimental <span style={{ color: accent }}>/</span> Creative Portfolio
      </motion.p>

      {/* Center ink outline trace -> light flood -> open */}
      <svg
        viewBox="0 0 1100 300"
        className="w-[min(86vw,960px)] overflow-visible"
        aria-hidden
      >
        <defs>
          <filter id={outlineFilterId}>
            <feMorphology in="SourceAlpha" operator="erode" radius="2.2" result="inside" />
            <feComposite in="SourceGraphic" in2="inside" operator="out" />
          </filter>

          <clipPath id={wipeId}>
            <motion.rect
              x={0}
              y={0}
              width={1100}
              height={300}
              style={{ originX: 0 }}
              initial={{ scaleX: 0 }}
              animate={tracing ? { scaleX: 1 } : undefined}
              transition={{ delay: 0.06, duration: 0.68, ease: EASE }}
            />
          </clipPath>

          <clipPath id={clipId}>
            <motion.circle
              cx={0}
              cy={150}
              r={75}
              initial={{ x: -240, scale: 1 }}
              animate={tracing ? { x: 550, scale: 10.5 } : undefined}
              transition={{ delay: 0.64, duration: 0.66, ease: SWEEP_EASE }}
            />
          </clipPath>
        </defs>

        {/* Proof outline trace */}
        <g clipPath={`url(#${wipeId})`} filter={`url(#${outlineFilterId})`} textAnchor="middle">
          <text
            x={550}
            y={208}
            fontSize={220}
            fontWeight={900}
            letterSpacing="-0.04em"
            style={{ fontFamily: "'Inter', 'Bricolage Grotesque', sans-serif" }}
            fill={accent}
          >
            designs
          </text>
        </g>

        {/* Sweeping solid fill */}
        <g clipPath={`url(#${clipId})`} textAnchor="middle">
          <text
            x={550}
            y={208}
            fontSize={220}
            fontWeight={900}
            letterSpacing="-0.04em"
            style={{ fontFamily: "'Inter', 'Bricolage Grotesque', sans-serif" }}
            fill={solidInk}
          >
            designs
          </text>
        </g>
      </svg>

      {/* Bottom preloading status bar so every image layer is GPU-decoded before opening */}
      <motion.div
        className="absolute bottom-8 flex flex-col items-center gap-2"
        initial={{ opacity: 0 }}
        animate={tracing ? { opacity: 1 } : undefined}
        transition={{ delay: 0.2, duration: 0.5 }}
      >
        <div
          className="h-[2px] w-36 overflow-hidden rounded-full"
          style={{ backgroundColor: isDark ? 'rgba(246,244,240,0.12)' : 'rgba(20,18,16,0.12)' }}
        >
          <motion.div
            className="h-full rounded-full"
            style={{ backgroundColor: accent }}
            animate={{ width: `${Math.max(8, loadPct)}%` }}
            transition={{ duration: 0.25, ease: EASE }}
          />
        </div>
        <span
          className="font-mono text-[10px] tracking-[0.22em] uppercase"
          style={{ color: isDark ? 'rgba(246,244,240,0.46)' : 'rgba(20,18,16,0.48)' }}
        >
          {assetsReady ? 'Ready · Enter' : `Loading layers · ${loadPct}%`}
        </span>
      </motion.div>
    </motion.div>
  );
}
