import { useEffect, useRef } from 'react';
import { motion, useAnimationFrame, useMotionValue, useSpring, useTransform } from 'motion/react';

const OUTER_SPRING = { stiffness: 205, damping: 20, mass: 0.38 };
const TRAIL_1_SPRING = { stiffness: 145, damping: 20, mass: 0.52 };
const TRAIL_2_SPRING = { stiffness: 105, damping: 22, mass: 0.7 };
const MORPH_SPRING = { stiffness: 290, damping: 24, mass: 0.42 };
const PRESS_SPRING = { stiffness: 460, damping: 26, mass: 0.32 };

const BASE_SIZE = 38;
const LABEL_SIZE = 88;
const DOT_SIZE = 6;
const TRAIL_1_SIZE = 18;
const TRAIL_2_SIZE = 11;
const MAX_STRETCH_X = 1.5;
const MIN_STRETCH_Y = 0.7;

function isCoarseOrReduced(): boolean {
  if (typeof window === 'undefined') return true;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const noHover = !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return coarse || noHover || reduced;
}

interface FluidCursorProps {
  theme: 'dark' | 'light';
}

export default function FluidCursor({ theme }: FluidCursorProps) {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  // Instant pointer coordinates (zero-latency inner dot)
  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);

  // Spring-driven outer ring + staggered liquid echo droplets
  const ringX = useSpring(rawX, OUTER_SPRING);
  const ringY = useSpring(rawY, OUTER_SPRING);
  const trail1X = useSpring(rawX, TRAIL_1_SPRING);
  const trail1Y = useSpring(rawY, TRAIL_1_SPRING);
  const trail2X = useSpring(rawX, TRAIL_2_SPRING);
  const trail2Y = useSpring(rawY, TRAIL_2_SPRING);

  // Morphing dimensions & corner radius (for magnetic button snap & label circle)
  const ringW = useSpring(BASE_SIZE, MORPH_SPRING);
  const ringH = useSpring(BASE_SIZE, MORPH_SPRING);
  const ringRadius = useSpring(BASE_SIZE / 2, MORPH_SPRING);

  // Velocity-driven squash & stretch + rotation + liquid droplet fade
  const velocityAngle = useMotionValue(0);
  const stretchX = useSpring(1, { stiffness: 300, damping: 22, mass: 0.32 });
  const stretchY = useSpring(1, { stiffness: 300, damping: 22, mass: 0.32 });
  const trailGlow = useSpring(0, { stiffness: 220, damping: 26 });

  // Click micro-interaction rebound
  const pressScale = useSpring(1, PRESS_SPRING);

  // Viewport visibility
  const opacity = useSpring(0, { stiffness: 320, damping: 28 });

  // Track interactive state in refs (ZERO React re-renders on mousemove)
  const prevSpringRef = useRef({ x: -100, y: -100 });
  const pointerPosRef = useRef({ x: -100, y: -100 });
  const activeMagneticRef = useRef<HTMLElement | null>(null);
  const magneticBaseTransformRef = useRef<string>('');
  const modeRef = useRef<'default' | 'magnetic' | 'label'>('default');
  const lastLabelRef = useRef<string>('');
  const insideRef = useRef(false);

  // Derived center-offset transforms so ring & droplets stay centered on their coordinates
  const ringLeft = useTransform([ringX, ringW], ([x, w]: number[]) => x - w / 2);
  const ringTop = useTransform([ringY, ringH], ([y, h]: number[]) => y - h / 2);
  const dotLeft = useTransform(rawX, (x) => x - DOT_SIZE / 2);
  const dotTop = useTransform(rawY, (y) => y - DOT_SIZE / 2);
  const t1Left = useTransform(trail1X, (x) => x - TRAIL_1_SIZE / 2);
  const t1Top = useTransform(trail1Y, (y) => y - TRAIL_1_SIZE / 2);
  const t2Left = useTransform(trail2X, (x) => x - TRAIL_2_SIZE / 2);
  const t2Top = useTransform(trail2Y, (y) => y - TRAIL_2_SIZE / 2);

  // Combined scale for squash/stretch * press compression
  const finalScaleX = useTransform([stretchX, pressScale], ([sx, p]: number[]) => sx * p);
  const finalScaleY = useTransform([stretchY, pressScale], ([sy, p]: number[]) => sy * p);
  const trail1Opacity = useTransform([opacity, trailGlow], ([op, tg]: number[]) => op * tg * 0.45);
  const trail2Opacity = useTransform([opacity, trailGlow], ([op, tg]: number[]) => op * tg * 0.28);

  // Sync resting ring style whenever theme toggles
  useEffect(() => {
    if (!ringRef.current || !dotRef.current) return;
    if (modeRef.current === 'default') {
      ringRef.current.style.backgroundColor = 'var(--cursor-ring-bg)';
      ringRef.current.style.borderColor = 'var(--cursor-ring-border)';
      dotRef.current.style.backgroundColor = 'var(--cursor-dot)';
    }
  }, [theme]);

  // Update outer ring velocity-based stretch, rotation, and liquid echo visibility every frame
  useAnimationFrame(() => {
    if (isCoarseOrReduced()) return;

    const cx = ringX.get();
    const cy = ringY.get();
    const vx = cx - prevSpringRef.current.x;
    const vy = cy - prevSpringRef.current.y;
    prevSpringRef.current.x = cx;
    prevSpringRef.current.y = cy;

    if (modeRef.current !== 'default') {
      stretchX.set(1);
      stretchY.set(1);
      velocityAngle.set(0);
      trailGlow.set(0);
      return;
    }

    const speed = Math.hypot(vx, vy);
    if (speed > 0.35) {
      const clamped = Math.min(speed / 16, 1);
      velocityAngle.set((Math.atan2(vy, vx) * 180) / Math.PI);
      stretchX.set(1 + clamped * (MAX_STRETCH_X - 1));
      stretchY.set(1 - clamped * (1 - MIN_STRETCH_Y));
      trailGlow.set(clamped);
    } else {
      stretchX.set(1);
      stretchY.set(1);
      trailGlow.set(0);
    }
  });

  useEffect(() => {
    if (isCoarseOrReduced()) return;

    const releaseMagnetic = () => {
      const el = activeMagneticRef.current;
      if (el) {
        el.style.transform = magneticBaseTransformRef.current;
        activeMagneticRef.current = null;
        magneticBaseTransformRef.current = '';
      }
    };

    const setLabelText = (text: string) => {
      if (!labelRef.current) return;
      if (text !== lastLabelRef.current) {
        lastLabelRef.current = text;
        labelRef.current.textContent = text;
      }
      labelRef.current.style.opacity = text ? '1' : '0';
      labelRef.current.style.transform = text ? 'scale(1)' : 'scale(0.8)';
    };

    const updateHoverState = (target: EventTarget | null, clientX: number, clientY: number) => {
      const el = target instanceof Element ? target : null;
      const isDark = themeRef.current === 'dark';

      // 1. Magnetic snapping priority (buttons, nav links, controls)
      const magneticEl = el?.closest<HTMLElement>('[data-cursor="magnetic"], button, a[href]');

      if (
        magneticEl &&
        !magneticEl.hasAttribute('disabled') &&
        magneticEl.dataset.cursor !== 'ignore' &&
        magneticEl.offsetWidth > 0 &&
        magneticEl.offsetWidth <= 320 &&
        magneticEl.offsetHeight <= 96
      ) {
        if (activeMagneticRef.current !== magneticEl) {
          releaseMagnetic();
          activeMagneticRef.current = magneticEl;
          magneticBaseTransformRef.current = magneticEl.style.transform || '';
          magneticEl.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
        }

        const rect = magneticEl.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const dx = (clientX - centerX) * 0.25;
        const dy = (clientY - centerY) * 0.25;

        magneticEl.style.transform = `${magneticBaseTransformRef.current} translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`.trim();

        const computed = getComputedStyle(magneticEl);
        const br = parseFloat(computed.borderTopLeftRadius) || 10;

        modeRef.current = 'magnetic';
        ringX.set(centerX + dx * 0.85);
        ringY.set(centerY + dy * 0.85);
        ringW.set(rect.width + 10);
        ringH.set(rect.height + 10);
        ringRadius.set(Math.min(br + 5, (rect.height + 10) / 2));
        setLabelText('');

        if (dotRef.current) dotRef.current.style.opacity = '0.28';
        if (ringRef.current) {
          ringRef.current.style.backgroundColor = isDark
            ? 'rgba(242, 183, 5, 0.10)'
            : 'rgba(217, 119, 6, 0.10)';
          ringRef.current.style.borderColor = isDark
            ? 'rgba(242, 183, 5, 0.72)'
            : 'rgba(217, 119, 6, 0.75)';
        }
        return;
      }

      releaseMagnetic();

      // 2. Contextual text label circle ([data-cursor-text="Open"])
      const labelEl = el?.closest<HTMLElement>('[data-cursor-text]');
      const labelText = labelEl?.dataset.cursorText?.trim() || '';
      if (labelText) {
        modeRef.current = 'label';
        ringX.set(clientX);
        ringY.set(clientY);
        ringW.set(LABEL_SIZE);
        ringH.set(LABEL_SIZE);
        ringRadius.set(LABEL_SIZE / 2);
        setLabelText(labelText);

        if (dotRef.current) dotRef.current.style.opacity = '0';
        if (ringRef.current) {
          ringRef.current.style.backgroundColor = 'rgba(14, 14, 18, 0.72)';
          ringRef.current.style.borderColor = 'rgba(245, 243, 238, 0.65)';
        }
        return;
      }

      // 3. Default fluid dual-layer cursor
      modeRef.current = 'default';
      ringX.set(clientX);
      ringY.set(clientY);
      ringW.set(BASE_SIZE);
      ringH.set(BASE_SIZE);
      ringRadius.set(BASE_SIZE / 2);
      setLabelText('');

      if (dotRef.current) {
        dotRef.current.style.opacity = '1';
        dotRef.current.style.backgroundColor = 'var(--cursor-dot)';
      }
      if (ringRef.current) {
        ringRef.current.style.backgroundColor = 'var(--cursor-ring-bg)';
        ringRef.current.style.borderColor = 'var(--cursor-ring-border)';
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      document.documentElement.classList.add('has-fluid-cursor');
      const { clientX, clientY } = event;
      pointerPosRef.current.x = clientX;
      pointerPosRef.current.y = clientY;

      rawX.set(clientX);
      rawY.set(clientY);

      if (!insideRef.current) {
        insideRef.current = true;
        ringX.jump(clientX);
        ringY.jump(clientY);
        trail1X.jump(clientX);
        trail1Y.jump(clientY);
        trail2X.jump(clientX);
        trail2Y.jump(clientY);
        prevSpringRef.current = { x: clientX, y: clientY };
        opacity.set(1);
      }

      updateHoverState(event.target, clientX, clientY);
    };

    const onLeave = () => {
      insideRef.current = false;
      opacity.set(0);
      releaseMagnetic();
    };

    const onEnter = () => {
      insideRef.current = true;
      opacity.set(1);
    };

    const onDown = () => {
      pressScale.set(0.82);
    };

    const onUp = () => {
      pressScale.set(1);
    };

    const onScroll = () => {
      const target = document.elementFromPoint(pointerPosRef.current.x, pointerPosRef.current.y);
      if (target && insideRef.current) {
        updateHoverState(target, pointerPosRef.current.x, pointerPosRef.current.y);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      document.documentElement.classList.remove('has-fluid-cursor');
      releaseMagnetic();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [opacity, pressScale, rawX, rawY, ringH, ringRadius, ringW, ringX, ringY, trail1X, trail1Y, trail2X, trail2Y]);

  return (
    <div
      aria-hidden
      className="fluid-cursor-layer pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {/* Liquid trailing echo droplets (visible only during fast sweeps, merge smoothly at rest) */}
      <motion.div
        className="absolute top-0 left-0 rounded-full will-change-transform"
        style={{
          x: t2Left,
          y: t2Top,
          width: TRAIL_2_SIZE,
          height: TRAIL_2_SIZE,
          opacity: trail2Opacity,
          backgroundColor: 'var(--cursor-ring-bg)',
          border: '1px solid var(--cursor-ring-border)',
          backdropFilter: 'blur(4px)',
        }}
      />
      <motion.div
        className="absolute top-0 left-0 rounded-full will-change-transform"
        style={{
          x: t1Left,
          y: t1Top,
          width: TRAIL_1_SIZE,
          height: TRAIL_1_SIZE,
          opacity: trail1Opacity,
          backgroundColor: 'var(--cursor-ring-bg)',
          border: '1px solid var(--cursor-ring-border)',
          backdropFilter: 'blur(6px)',
        }}
      />

      {/* Outer frosted-glass spring ring with velocity squash/stretch & magnetic morph */}
      <motion.div
        ref={ringRef}
        className="absolute top-0 left-0 grid place-items-center border will-change-transform"
        style={{
          x: ringLeft,
          y: ringTop,
          width: ringW,
          height: ringH,
          borderRadius: ringRadius,
          rotate: velocityAngle,
          scaleX: finalScaleX,
          scaleY: finalScaleY,
          opacity,
          borderColor: 'var(--cursor-ring-border)',
          backgroundColor: 'var(--cursor-ring-bg)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          transition: 'background-color 220ms ease, border-color 220ms ease',
        }}
      >
        <span
          ref={labelRef}
          className="pointer-events-none select-none font-mono text-[10px] font-semibold tracking-[0.14em] uppercase opacity-0 transition-all duration-200"
          style={{ color: 'var(--cursor-label)' }}
        />
      </motion.div>

      {/* Sharp zero-latency inner dot */}
      <motion.div
        ref={dotRef}
        className="absolute top-0 left-0 h-[6px] w-[6px] rounded-full shadow-[0_0_8px_rgba(242,183,5,0.45)] will-change-transform"
        style={{
          x: dotLeft,
          y: dotTop,
          opacity,
          backgroundColor: 'var(--cursor-dot)',
          transition: 'opacity 180ms ease, background-color 220ms ease',
        }}
      />
    </div>
  );
}
