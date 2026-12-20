import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

interface FluidShaderFieldProps {
  theme: 'dark' | 'light';
  accentHex: string;
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [0.95, 0.72, 0.02];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VERT_SRC = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos * 0.5 + 0.5;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  varying vec2 v_uv;
  uniform float u_time;
  uniform vec2 u_mouse;
  uniform vec2 u_vel;
  uniform vec2 u_res;
  uniform vec3 u_accent;
  uniform float u_isDark;

  void main() {
    vec2 aspect = vec2(u_res.x / max(u_res.y, 1.0), 1.0);
    vec2 uv = (v_uv - 0.5) * aspect;
    vec2 m = (u_mouse - 0.5) * aspect;

    float d = length(uv - m);
    float speed = clamp(length(u_vel) * 14.0, 0.0, 1.2);

    // Organic drifting fluid waves + cursor ripple
    float w1 = sin(uv.x * 3.1 + u_time * 0.45 + cos(uv.y * 2.4 - u_time * 0.35));
    float w2 = cos(uv.y * 3.6 - u_time * 0.38 + sin(uv.x * 2.8 + u_time * 0.28));
    float flow = (w1 + w2) * 0.5;

    float ripple = exp(-d * 3.4) * (0.45 + speed * 0.65);
    float ring = sin(d * 18.0 - u_time * 2.6) * exp(-d * 5.2) * speed * 0.35;

    vec3 baseDark = vec3(0.04, 0.04, 0.055);
    vec3 baseLight = vec3(0.95, 0.945, 0.925);
    vec3 base = mix(baseLight, baseDark, u_isDark);

    vec3 shimmer = mix(base, u_accent, clamp(0.16 + flow * 0.08 + ripple * 0.55 + ring, 0.0, 0.85));
    float alpha = (0.14 + ripple * 0.28 + abs(ring) * 0.25) * mix(0.65, 1.0, u_isDark);

    gl_FragColor = vec4(shimmer, clamp(alpha, 0.0, 0.42));
  }
`;

/**
 * Ultra-lightweight interactive WebGL liquid-caustic & light-refraction layer.
 * Runs at 0.35x viewport resolution for effortless 60fps performance and degrades
 * silently if WebGL is disabled or reduced motion is requested.
 */
export default function FluidShaderField({ theme, accentHex }: FluidShaderFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const stateRef = useRef({
    targetX: 0.5,
    targetY: 0.5,
    mx: 0.5,
    my: 0.5,
    vx: 0,
    vy: 0,
    accent: hexToRgbNorm(accentHex),
    targetAccent: hexToRgbNorm(accentHex),
    isDark: theme === 'dark' ? 1 : 0,
    targetIsDark: theme === 'dark' ? 1 : 0,
  });

  stateRef.current.targetAccent = hexToRgbNorm(accentHex);
  stateRef.current.targetIsDark = theme === 'dark' ? 1 : 0;

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uMouse = gl.getUniformLocation(prog, 'u_mouse');
    const uVel = gl.getUniformLocation(prog, 'u_vel');
    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uAccent = gl.getUniformLocation(prog, 'u_accent');
    const uIsDark = gl.getUniformLocation(prog, 'u_isDark');

    const resize = () => {
      const scale = 0.35;
      canvas.width = Math.max(120, Math.floor(window.innerWidth * scale));
      canvas.height = Math.max(120, Math.floor(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      stateRef.current.targetX = e.clientX / w;
      stateRef.current.targetY = 1 - e.clientY / h;
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const st = stateRef.current;
      const prevX = st.mx;
      const prevY = st.my;
      st.mx += (st.targetX - st.mx) * 0.08;
      st.my += (st.targetY - st.my) * 0.08;
      st.vx = st.vx * 0.86 + (st.mx - prevX) * 0.32;
      st.vy = st.vy * 0.86 + (st.my - prevY) * 0.32;
      // Silky per-frame lerp across slide accent & theme polarity
      st.accent[0] += (st.targetAccent[0] - st.accent[0]) * 0.04;
      st.accent[1] += (st.targetAccent[1] - st.accent[1]) * 0.04;
      st.accent[2] += (st.targetAccent[2] - st.accent[2]) * 0.04;
      st.isDark += (st.targetIsDark - st.isDark) * 0.05;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform1f(uTime, (now - start) * 0.001);
      gl.uniform2f(uMouse, st.mx, st.my);
      gl.uniform2f(uVel, st.vx, st.vy);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform3fv(uAccent, st.accent);
      gl.uniform1f(uIsDark, st.isDark);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, [reduced]);

  if (reduced) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[165] h-full w-full mix-blend-soft-light opacity-70"
    />
  );
}
