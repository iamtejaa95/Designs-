import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface AgenticBuildOverlayProps {
  activeSlide: number;
  label: string;
  accentHex: string;
  ready: boolean;
}

const BUILD_EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Agentic Build Choreography:
 * - Briefly sweeps ultra-fine architectural hairlines, corner registration brackets,
 *   and a luminous vertical scan beam whenever a slide locks into focus — then dissolves
 *   cleanly to zero opacity so the finished poster remains 100% pure and button-free.
 */
export default function AgenticBuildOverlay({
  activeSlide,
  label,
  accentHex,
  ready,
}: AgenticBuildOverlayProps) {
  const reduced = useReducedMotion();
  const [visibleKey, setVisibleKey] = useState<number | null>(null);

  useEffect(() => {
    if (reduced || !ready) return;
    setVisibleKey(activeSlide);
    const t = window.setTimeout(() => {
      setVisibleKey((prev) => (prev === activeSlide ? null : prev));
    }, 1050);
    return () => window.clearTimeout(t);
  }, [activeSlide, ready, reduced]);

  if (reduced) return null;

  const isShowing = visibleKey === activeSlide;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[148] overflow-hidden">
      <AnimatePresence mode="wait">
        {isShowing && (
          <motion.div
            key={`build-${activeSlide}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.34, ease: BUILD_EASE }}
            className="absolute inset-0"
          >
            {/* Subtle vertical architectural scan beam assembling the frame */}
            <motion.div
              initial={{ y: '-8vh', opacity: 0 }}
              animate={{ y: '108vh', opacity: [0, 0.72, 0.45, 0] }}
              transition={{ duration: 0.88, ease: BUILD_EASE }}
              className="absolute inset-x-0 h-[1.5px]"
              style={{
                background: `linear-gradient(90deg, transparent 0%, ${accentHex} 22%, rgba(255,255,255,0.92) 50%, ${accentHex} 78%, transparent 100%)`,
                boxShadow: `0 0 22px 2px ${accentHex}66`,
              }}
            />

            {/* Four precision corner registration brackets snapping inward */}
            <motion.div
              initial={{ inset: '10px', opacity: 0 }}
              animate={{ inset: '22px', opacity: [0, 0.65, 0] }}
              transition={{ duration: 0.96, ease: BUILD_EASE }}
              className="absolute"
            >
              <span className="absolute top-0 left-0 h-5 w-5 border-t border-l border-white/60" />
              <span className="absolute top-0 right-0 h-5 w-5 border-t border-r border-white/60" />
              <span className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-white/60" />
              <span className="absolute bottom-0 right-0 h-5 w-5 border-b border-r border-white/60" />
            </motion.div>

            {/* Center hairline crosshair tick locking the poster stage */}
            <motion.div
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: [0, 1, 0], opacity: [0, 0.4, 0] }}
              transition={{ duration: 0.82, ease: BUILD_EASE }}
              className="absolute top-1/2 left-1/2 h-px w-[min(64vw,520px)] -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
            />

            {/* Tiny disappearing build coordinate readout (bottom-left) */}
            <motion.div
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: [0, 0.85, 0], x: 0 }}
              transition={{ duration: 0.95, ease: BUILD_EASE }}
              className="absolute bottom-6 left-6 hidden items-center gap-2 font-mono text-[9.5px] tracking-[0.22em] text-white/80 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)] sm:flex"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: accentHex }}
              />
              <span>
                BUILD · {String(activeSlide + 1).padStart(2, '0')} · {label}
              </span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
