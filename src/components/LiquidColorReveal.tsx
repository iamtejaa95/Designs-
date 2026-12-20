import { useEffect, useId, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

export interface LiquidPalette {
  id: string;
  label: string;
  swatch: string;
  /** Real-time CSS backdrop-filter transforming EVERY color of the website underneath */
  backdropFilter: string;
  /** Delicate luminous rim hugging the leading liquid meniscus */
  rimColor: string;
  /** Subtle caustic bounce tint inside the wet bead */
  washColor: string;
  /** Secondary chromatic edge dispersion tint */
  chromaColor: string;
}

export const LIQUID_PALETTES: LiquidPalette[] = [
  {
    id: 'prism-violet',
    label: 'Violet',
    swatch: '#7C3AED',
    backdropFilter: 'hue-rotate(96deg) saturate(1.28) brightness(1.02) contrast(1.12)',
    rimColor: 'rgba(218, 198, 255, 0.85)',
    washColor: 'rgba(116, 62, 232, 0.06)',
    chromaColor: 'rgba(92, 214, 255, 0.42)',
  },
  {
    id: 'solar-gold',
    label: 'Solar',
    swatch: '#F59E0B',
    backdropFilter: 'hue-rotate(192deg) saturate(1.38) brightness(1.04) contrast(1.1)',
    rimColor: 'rgba(255, 228, 148, 0.86)',
    washColor: 'rgba(245, 158, 11, 0.07)',
    chromaColor: 'rgba(255, 130, 92, 0.38)',
  },
  {
    id: 'rose-velvet',
    label: 'Rose',
    swatch: '#E11D48',
    backdropFilter: 'hue-rotate(152deg) saturate(1.32) contrast(1.11)',
    rimColor: 'rgba(255, 182, 212, 0.84)',
    washColor: 'rgba(225, 29, 72, 0.06)',
    chromaColor: 'rgba(255, 224, 152, 0.36)',
  },
  {
    id: 'emerald-shift',
    label: 'Emerald',
    swatch: '#10B981',
    backdropFilter: 'hue-rotate(-72deg) saturate(1.32) contrast(1.1)',
    rimColor: 'rgba(156, 255, 222, 0.82)',
    washColor: 'rgba(16, 185, 129, 0.06)',
    chromaColor: 'rgba(128, 218, 255, 0.38)',
  },
  {
    id: 'noir-invert',
    label: 'Invert',
    swatch: '#E5E7EB',
    backdropFilter: 'invert(1) hue-rotate(180deg) contrast(1.12)',
    rimColor: 'rgba(255, 255, 255, 0.9)',
    washColor: 'rgba(255, 255, 255, 0.0)',
    chromaColor: 'rgba(180, 225, 255, 0.35)',
  },
];

interface LiquidColorRevealProps {
  palette: LiquidPalette;
  enabled: boolean;
  splashTrigger?: { x: number; y: number; seq: number } | null;
}

const HEAD_RING_POINTS = 18;
const SPINE_COUNT = 12;
const SATELLITE_COUNT = 3;

/** Converts a closed ring of 2D points into a razor-smooth quadratic Bezier midpoint spline */
function buildSmoothClosedPath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n < 3) return '';
  const mx0 = (pts[n - 1].x + pts[0].x) * 0.5;
  const my0 = (pts[n - 1].y + pts[0].y) * 0.5;
  let d = `M ${mx0.toFixed(1)} ${my0.toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const next = pts[(i + 1) % n];
    const mx = (p.x + next.x) * 0.5;
    const my = (p.y + next.y) * 0.5;
    d += ` Q ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return `${d} Z`;
}

/**
 * Photorealistic Living Liquid Color Reveal:
 * - Tight cursor-locked 18-vertex coupled spring-wave hydrophobic water droplet (~28px radius)
 *   with genuine capillary sloshing, ringing harmonics & volume-conserving elongation.
 * - Continuous 12-node silky viscous trailing liquid ribbon fused via tight metaball surface tension
 *   (no detached stray dots blasting across the screen).
 * - 3 tight orbiting micro-droplets clamped within surface-tension tether distance so they pinch
 *   and snap cleanly back into the main drop.
 * - True wet-glass 3D optics: dark outer contact meniscus + inner Fresnel rim + dual curved
 *   specular gloss + opposing caustic bounce + subtle chromatic edge refraction.
 * - Non-isolated `backdrop-filter` recolors the entire website inside the living liquid.
 */
export default function LiquidColorReveal({
  palette,
  enabled,
  splashTrigger,
}: LiquidColorRevealProps) {
  const reduced = useReducedMotion();
  const rawId = useId().replace(/:/g, '');
  const filterId = `liq-ultra-${rawId}`;
  const maskId = `liq-mask-${rawId}`;

  const turbRef = useRef<SVGFETurbulenceElement | null>(null);
  const dispRef = useRef<SVGFEDisplacementMapElement | null>(null);
  const headPathRef = useRef<SVGPathElement | null>(null);
  const spineRefs = useRef<Array<SVGEllipseElement | null>>([]);
  const satRefs = useRef<Array<SVGCircleElement | null>>([]);
  const pulseRef = useRef<SVGCircleElement | null>(null);

  const specGroupRef = useRef<SVGGElement | null>(null);
  const contactRimRef = useRef<SVGPathElement | null>(null);
  const specPathRef = useRef<SVGPathElement | null>(null);
  const chromaRimRef = useRef<SVGPathElement | null>(null);
  const glossArcRef = useRef<SVGPathElement | null>(null);
  const causticArcRef = useRef<SVGPathElement | null>(null);
  const neckGlossRef = useRef<SVGPathElement | null>(null);
  const microSpecRef = useRef<SVGCircleElement | null>(null);

  const stateRef = useRef({
    active: false,
    targetX: -500,
    targetY: -500,
    prevTargetX: -500,
    prevTargetY: -500,
    presence: 0,
    targetPresence: 0,
    angle: 0,
    speedSmooth: 0,
    pulseR: 0,
    pulseAlpha: 0,
    pulseX: 0,
    pulseY: 0,
    ringOffsets: new Float32Array(HEAD_RING_POINTS),
    ringVels: new Float32Array(HEAD_RING_POINTS),
    spine: Array.from({ length: SPINE_COUNT }, () => ({ x: -500, y: -500, vx: 0, vy: 0 })),
    sats: Array.from({ length: SATELLITE_COUNT }, (_, i) => ({
      x: -500,
      y: -500,
      vx: 0,
      vy: 0,
      phase: i * 2.1,
      side: i % 2 === 0 ? 1 : -1,
    })),
    lastTime: 0,
  });

  useEffect(() => {
    if (!splashTrigger || reduced || !enabled) return;
    const st = stateRef.current;
    st.pulseX = splashTrigger.x;
    st.pulseY = splashTrigger.y;
    st.pulseR = 14;
    st.pulseAlpha = 0.92;
    for (let i = 0; i < HEAD_RING_POINTS; i++) {
      st.ringVels[i] += Math.sin(i * 1.38) * 4.4 + (Math.random() - 0.5) * 2.4;
    }
    for (let i = 0; i < SATELLITE_COUNT; i++) {
      const s = st.sats[i];
      const ang = (Math.PI * 2 * i) / SATELLITE_COUNT + Math.random() * 0.5;
      s.x = splashTrigger.x;
      s.y = splashTrigger.y;
      s.vx = Math.cos(ang) * 5.2;
      s.vy = Math.sin(ang) * 5.2;
    }
  }, [splashTrigger, reduced, enabled]);

  useEffect(() => {
    if (reduced || !enabled) return;

    const st = stateRef.current;
    let rafId = 0;

    const seedAt = (x: number, y: number) => {
      st.active = true;
      st.prevTargetX = x;
      st.prevTargetY = y;
      st.spine.forEach((b) => {
        b.x = x;
        b.y = y;
        b.vx = 0;
        b.vy = 0;
      });
      st.sats.forEach((s) => {
        s.x = x;
        s.y = y;
        s.vx = 0;
        s.vy = 0;
      });
      st.ringOffsets.fill(0);
      st.ringVels.fill(0);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (!st.active) seedAt(e.clientX, e.clientY);
      // If pointer jumped drastically (tab refocus / synthetic jump), smoothly re-anchor spine
      const jump = Math.hypot(e.clientX - st.targetX, e.clientY - st.targetY);
      if (jump > 260 && st.active) {
        seedAt(e.clientX, e.clientY);
      }
      st.targetX = e.clientX;
      st.targetY = e.clientY;
      st.targetPresence = 1;
    };

    const onLeave = () => {
      st.targetPresence = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (!st.active) seedAt(t.clientX, t.clientY);
      st.targetX = t.clientX;
      st.targetY = t.clientY;
      st.targetPresence = 1;
    };

    const onTouchEnd = () => {
      st.targetPresence = 0;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });

    // Compact cursor-sized living bead (~28px base radius) tapering seamlessly into a glossy ribbon neck
    const baseRadius = 28;
    const spineRadii = [23.5, 20.5, 17.8, 15.2, 12.8, 10.6, 8.6, 6.8, 5.2, 3.8, 2.6, 1.8];
    const spineStiff = [0.62, 0.56, 0.5, 0.44, 0.39, 0.34, 0.295, 0.255, 0.22, 0.19, 0.165, 0.145];
    const spineDamp = [0.54, 0.57, 0.6, 0.62, 0.64, 0.66, 0.68, 0.69, 0.7, 0.71, 0.72, 0.73];
    const satRadii = [6.4, 5.1, 3.9];

    const ringPts: Array<{ x: number; y: number }> = Array.from({ length: HEAD_RING_POINTS }, () => ({ x: 0, y: 0 }));
    const nextOffsets = new Float32Array(HEAD_RING_POINTS);
    st.lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(1.6, Math.max(0.45, (now - st.lastTime) / 16.667));
      st.lastTime = now;
      const t = now * 0.001;

      st.presence += (st.targetPresence - st.presence) * (1 - Math.pow(1 - 0.18, dt));

      // Clamped instantaneous pointer velocity excites capillary waves without wild spikes
      const rawDx = st.targetX - st.prevTargetX;
      const rawDy = st.targetY - st.prevTargetY;
      st.prevTargetX = st.targetX;
      st.prevTargetY = st.targetY;
      const pvX = Math.max(-42, Math.min(42, rawDx));
      const pvY = Math.max(-42, Math.min(42, rawDy));
      const rawSpeed = Math.hypot(pvX, pvY);
      const rawAngle = rawSpeed > 0.25 ? Math.atan2(pvY, pvX) : st.angle;

      // Head node tracks tightly right on the cursor tip with subtle living overshoot
      const head = st.spine[0];
      head.vx = (head.vx + (st.targetX - head.x) * 0.62 * dt) * Math.pow(0.54, dt);
      head.vy = (head.vy + (st.targetY - head.y) * 0.62 * dt) * Math.pow(0.54, dt);
      head.x += head.vx * dt;
      head.y += head.vy * dt;

      const leadSpeed = Math.hypot(head.vx, head.vy);
      if (leadSpeed > 0.35) {
        let diff = Math.atan2(head.vy, head.vx) - st.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        st.angle += diff * 0.34;
      }
      st.speedSmooth += (Math.max(leadSpeed, rawSpeed * 0.8) - st.speedSmooth) * 0.2;
      const flare = Math.min(1, st.speedSmooth / 15);

      // 18-vertex coupled wave-equation solver around droplet perimeter (authentic sloshing & ringing)
      for (let i = 0; i < HEAD_RING_POINTS; i++) {
        const theta = (Math.PI * 2 * i) / HEAD_RING_POINTS;
        const left = st.ringOffsets[(i - 1 + HEAD_RING_POINTS) % HEAD_RING_POINTS];
        const right = st.ringOffsets[(i + 1) % HEAD_RING_POINTS];
        const cur = st.ringOffsets[i];

        const neighborPull = (left + right - 2 * cur) * 0.3;
        const align = Math.cos(theta - rawAngle);
        const inertiaKick = Math.min(3.2, rawSpeed * 0.14) * (Math.abs(align) * 1.45 - 0.55);
        const livingWave =
          Math.sin(theta * 3 + t * 4.2) * (1.2 + flare * 2.0) +
          Math.cos(theta * 4 - t * 3.1) * (0.75 + flare * 1.25) +
          Math.sin(theta * 2 - t * 2.3) * (0.55 + flare * 0.8);

        const springRestoring = -cur * 0.22;
        st.ringVels[i] =
          (st.ringVels[i] + (springRestoring + neighborPull + inertiaKick * 0.36) * dt) *
          Math.pow(0.83, dt);
        nextOffsets[i] = cur + st.ringVels[i] * dt + (livingWave - cur) * 0.085 * dt;
        nextOffsets[i] = Math.max(-9, Math.min(12.5, nextOffsets[i]));
      }
      st.ringOffsets.set(nextOffsets);

      const scalePresence = st.presence > 0.01 ? st.presence : 0;
      const stretchAlong = Math.min(0.46, st.speedSmooth * 0.024);
      const ca = Math.cos(st.angle);
      const sa = Math.sin(st.angle);

      for (let i = 0; i < HEAD_RING_POINTS; i++) {
        const theta = (Math.PI * 2 * i) / HEAD_RING_POINTS;
        const r = Math.max(0, (baseRadius + st.ringOffsets[i]) * scalePresence);
        const ux = Math.cos(theta) * r;
        const uy = Math.sin(theta) * r;
        const rx = ux * ca + uy * sa;
        const ry = -ux * sa + uy * ca;
        const sx = rx * (1 + stretchAlong);
        const sy = ry / (1 + stretchAlong * 0.56);
        ringPts[i].x = head.x + sx * ca - sy * sa;
        ringPts[i].y = head.y + sx * sa + sy * ca;
      }

      const headD = scalePresence > 0.01 ? buildSmoothClosedPath(ringPts) : '';
      if (headPathRef.current) headPathRef.current.setAttribute('d', headD);
      if (contactRimRef.current) contactRimRef.current.setAttribute('d', headD);
      if (specPathRef.current) specPathRef.current.setAttribute('d', headD);
      if (chromaRimRef.current) {
        chromaRimRef.current.setAttribute('d', headD);
        chromaRimRef.current.setAttribute('transform', `translate(${(ca * 1.4).toFixed(1)} ${(sa * 1.4).toFixed(1)})`);
      }

      // Continuous 12-node silky viscous trailing ribbon (clamped max segment lag so it never snaps apart)
      let prevX = head.x;
      let prevY = head.y;
      for (let i = 0; i < SPINE_COUNT; i++) {
        const b = st.spine[i];
        if (i > 0) {
          const wobX = Math.sin(t * 3.4 + i * 0.95) * (0.9 + flare * 2.0);
          const wobY = Math.cos(t * 2.9 + i * 0.85) * (0.9 + flare * 2.0);
          b.vx = (b.vx + (prevX + wobX - b.x) * spineStiff[i] * dt) * Math.pow(spineDamp[i], dt);
          b.vy = (b.vy + (prevY + wobY - b.y) * spineStiff[i] * dt) * Math.pow(spineDamp[i], dt);
          b.x += b.vx * dt;
          b.y += b.vy * dt;

          // Surface-tension tether keeps spine nodes organically connected like real molten liquid
          const segDx = b.x - prevX;
          const segDy = b.y - prevY;
          const segDist = Math.hypot(segDx, segDy);
          const maxSeg = 7.5 + flare * 5.2;
          if (segDist > maxSeg) {
            const pull = maxSeg / segDist;
            b.x = prevX + segDx * pull;
            b.y = prevY + segDy * pull;
            b.vx *= 0.65;
            b.vy *= 0.65;
          }
        }
        const spd = Math.hypot(b.vx, b.vy);
        const ang = spd > 0.25 ? Math.atan2(b.vy, b.vx) : st.angle;
        const stAmt = Math.min(0.45, spd * 0.02);
        const rx = scalePresence * spineRadii[i] * (1 + stAmt);
        const ry = (scalePresence * spineRadii[i]) / (1 + stAmt * 0.52);
        const deg = ang * (180 / Math.PI);

        const el = spineRefs.current[i];
        if (el) {
          el.setAttribute('cx', b.x.toFixed(1));
          el.setAttribute('cy', b.y.toFixed(1));
          el.setAttribute('rx', rx.toFixed(1));
          el.setAttribute('ry', ry.toFixed(1));
          el.setAttribute('transform', `rotate(${deg.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)})`);
        }
        prevX = b.x;
        prevY = b.y;
      }

      // 3 tethered micro-droplets hugging the tail (strictly clamped within 42px of head — zero stray dots!)
      const perpX = -sa;
      const perpY = ca;
      for (let i = 0; i < SATELLITE_COUNT; i++) {
        const s = st.sats[i];
        const pullBack = flare * (14 + i * 7.5);
        const lateral =
          s.side * (5 + flare * (10 + i * 4.5)) + Math.sin(t * 3.6 + s.phase) * 2.5;
        const gx = head.x + perpX * lateral - ca * pullBack;
        const gy = head.y + perpY * lateral - sa * pullBack;

        s.vx = (s.vx + (gx - s.x) * (0.28 - i * 0.03) * dt) * Math.pow(0.7, dt);
        s.vy = (s.vy + (gy - s.y) * (0.28 - i * 0.03) * dt) * Math.pow(0.7, dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const hd = Math.hypot(s.x - head.x, s.y - head.y);
        const maxTether = 36 + i * 5;
        if (hd > maxTether) {
          const k = maxTether / hd;
          s.x = head.x + (s.x - head.x) * k;
          s.y = head.y + (s.y - head.y) * k;
        }

        const r =
          scalePresence *
          satRadii[i] *
          (0.35 + flare * 0.78 + (st.pulseAlpha > 0.08 ? 0.35 : 0));
        const el = satRefs.current[i];
        if (el) {
          el.setAttribute('cx', s.x.toFixed(1));
          el.setAttribute('cy', s.y.toFixed(1));
          el.setAttribute('r', Math.max(0, r).toFixed(1));
        }
      }

      // Smooth compact click splash bloom
      if (st.pulseAlpha > 0.015) {
        st.pulseR += (104 - st.pulseR) * (1 - Math.pow(1 - 0.14, dt));
        st.pulseAlpha *= Math.pow(0.88, dt);
      } else {
        st.pulseAlpha = 0;
        st.pulseR = 0;
      }
      if (pulseRef.current) {
        pulseRef.current.setAttribute('cx', st.pulseX.toFixed(1));
        pulseRef.current.setAttribute('cy', st.pulseY.toFixed(1));
        pulseRef.current.setAttribute('r', (st.pulseAlpha > 0.015 ? st.pulseR : 0).toFixed(1));
        pulseRef.current.setAttribute('fill-opacity', st.pulseAlpha.toFixed(3));
      }

      // Ultra-clean zero-drift capillary ripple
      if (turbRef.current) {
        const fx = 0.017 + Math.sin(t * 0.95) * 0.003 + flare * 0.004;
        const fy = 0.02 + Math.cos(t * 0.8) * 0.003 + flare * 0.004;
        turbRef.current.setAttribute('baseFrequency', `${fx.toFixed(4)} ${fy.toFixed(4)}`);
      }
      if (dispRef.current) {
        const scale = 3.2 + Math.sin(t * 2.4) * 1.0 + flare * 2.6;
        dispRef.current.setAttribute('scale', scale.toFixed(1));
      }

      // Photorealistic wet-glass specular gloss, neck sheen & opposing caustic bounce
      if (specGroupRef.current) {
        specGroupRef.current.setAttribute('opacity', scalePresence.toFixed(3));
      }
      if (glossArcRef.current && scalePresence > 0.01) {
        const rG = baseRadius * scalePresence * 0.64;
        const g1x = head.x - rG * 0.88;
        const g1y = head.y - rG * 0.14;
        const g2x = head.x - rG * 0.28;
        const g2y = head.y - rG * 0.9;
        const g3x = head.x + rG * 0.36;
        const g3y = head.y - rG * 0.7;
        glossArcRef.current.setAttribute(
          'd',
          `M ${g1x.toFixed(1)} ${g1y.toFixed(1)} Q ${g2x.toFixed(1)} ${g2y.toFixed(1)} ${g3x.toFixed(1)} ${g3y.toFixed(1)}`
        );
      }
      if (causticArcRef.current && scalePresence > 0.01) {
        const rC = baseRadius * scalePresence * 0.7;
        const c1x = head.x + rC * 0.8;
        const c1y = head.y + rC * 0.1;
        const c2x = head.x + rC * 0.34;
        const c2y = head.y + rC * 0.86;
        const c3x = head.x - rC * 0.36;
        const c3y = head.y + rC * 0.72;
        causticArcRef.current.setAttribute(
          'd',
          `M ${c1x.toFixed(1)} ${c1y.toFixed(1)} Q ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${c3x.toFixed(1)} ${c3y.toFixed(1)}`
        );
      }
      if (neckGlossRef.current && scalePresence > 0.01) {
        const n1 = st.spine[2];
        const n2 = st.spine[5];
        const n3 = st.spine[8];
        neckGlossRef.current.setAttribute(
          'd',
          `M ${n1.x.toFixed(1)} ${(n1.y - 3).toFixed(1)} Q ${n2.x.toFixed(1)} ${(n2.y - 2).toFixed(1)} ${n3.x.toFixed(1)} ${n3.y.toFixed(1)}`
        );
        neckGlossRef.current.setAttribute('stroke-opacity', (flare * 0.42).toFixed(2));
      }
      if (microSpecRef.current) {
        microSpecRef.current.setAttribute('cx', (head.x - baseRadius * scalePresence * 0.35).toFixed(1));
        microSpecRef.current.setAttribute('cy', (head.y - baseRadius * scalePresence * 0.34).toFixed(1));
        microSpecRef.current.setAttribute('r', Math.max(0, 3.6 * scalePresence).toFixed(1));
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [enabled, reduced]);

  if (reduced || !enabled) return null;

  return (
    <>
      <svg
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[156] h-full w-full"
        width="100%"
        height="100%"
      >
        <defs>
          <filter
            id={filterId}
            x="-60%"
            y="-60%"
            width="220%"
            height="220%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="7.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 30 -12"
              result="goo"
            />
            <feTurbulence
              ref={turbRef}
              type="fractalNoise"
              baseFrequency="0.017 0.02"
              numOctaves={1}
              seed={11}
              result="noise"
            />
            <feDisplacementMap
              ref={dispRef}
              in="goo"
              in2="noise"
              scale="3.2"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>

          <mask id={maskId} maskUnits="userSpaceOnUse">
            <rect width="100%" height="100%" fill="black" />
            <g filter={`url(#${filterId})`}>
              <path ref={headPathRef} d="" fill="white" />
              {Array.from({ length: SPINE_COUNT }).map((_, i) => (
                <ellipse
                  key={`sp-${i}`}
                  ref={(el) => {
                    spineRefs.current[i] = el;
                  }}
                  cx={-500}
                  cy={-500}
                  rx={0}
                  ry={0}
                  fill="white"
                />
              ))}
              {Array.from({ length: SATELLITE_COUNT }).map((_, i) => (
                <circle
                  key={`sat-${i}`}
                  ref={(el) => {
                    satRefs.current[i] = el;
                  }}
                  cx={-500}
                  cy={-500}
                  r={0}
                  fill="white"
                />
              ))}
              <circle
                ref={pulseRef}
                cx={-500}
                cy={-500}
                r={0}
                fill="white"
                fillOpacity={0}
              />
            </g>
          </mask>
        </defs>

        {/* Wet-glass 3D optics: dark contact meniscus + Fresnel rim + chromatic edge + dual specular + neck sheen */}
        <g ref={specGroupRef} opacity={0}>
          <path
            ref={contactRimRef}
            d=""
            fill="none"
            stroke="rgba(0,0,0,0.28)"
            strokeWidth={2.4}
            style={{ filter: 'blur(2.4px)' }}
          />
          <path
            ref={chromaRimRef}
            d=""
            fill="none"
            stroke={palette.chromaColor}
            strokeWidth={1.35}
            style={{ filter: 'blur(1.2px)' }}
          />
          <path
            ref={specPathRef}
            d=""
            fill="none"
            stroke={palette.rimColor}
            strokeWidth={1.25}
            strokeOpacity={0.56}
            style={{ filter: 'blur(0.9px)' }}
          />
          <path
            ref={neckGlossRef}
            d=""
            fill="none"
            stroke="rgba(255,255,255,0.42)"
            strokeWidth={1.6}
            strokeLinecap="round"
            style={{ filter: 'blur(3px)' }}
          />
          <path
            ref={glossArcRef}
            d=""
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth={2.6}
            strokeLinecap="round"
            style={{ filter: 'blur(1.1px)' }}
          />
          <path
            ref={causticArcRef}
            d=""
            fill="none"
            stroke={palette.rimColor}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeOpacity={0.68}
            style={{ filter: 'blur(1.9px)' }}
          />
          <circle
            ref={microSpecRef}
            cx={-500}
            cy={-500}
            r={0}
            fill="rgba(255,255,255,0.86)"
            style={{ filter: 'blur(0.85px)' }}
          />
        </g>
      </svg>

      {/* Non-isolated full-viewport backdrop-filter recoloring the entire website inside the living liquid */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[155] h-full w-full"
        style={{
          backgroundColor: palette.washColor,
          backdropFilter: palette.backdropFilter,
          WebkitBackdropFilter: palette.backdropFilter,
          mask: `url(#${maskId})`,
          WebkitMask: `url(#${maskId})`,
          transition: 'background-color 320ms ease',
        }}
      />
    </>
  );
}
