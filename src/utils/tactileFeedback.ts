let audioCtx: AudioContext | null = null;
let unlocked = false;

if (typeof window !== 'undefined') {
  const unlock = () => {
    unlocked = true;
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
}

/**
 * Whisper-quiet tactile feedback for intentional UI interactions (dot nav, card focus, theme toggle).
 * Respects reduced-motion and browser autoplay rules by running only after user gesture.
 */
export function triggerTactileFeedback(kind: 'tick' | 'open' | 'toggle' = 'tick'): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(kind === 'open' ? 8 : 5);
    }
  } catch {
    // ignore unsupported vibration errors
  }

  if (!unlocked) return;

  try {
    const AudioContextCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;

    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    const baseFreq = kind === 'open' ? 520 : kind === 'toggle' ? 440 : 380;
    const endFreq = kind === 'open' ? 680 : kind === 'toggle' ? 560 : 320;

    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.045);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
    // ignore audio context restrictions
  }
}
