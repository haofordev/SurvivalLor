/**
 * Combat and gathering sounds, synthesized with WebAudio (no files). play(name, dist) is cheap and throttled per name; the volume is
 * hudPrefs.volume (0 = off). The browser allows sound only after a click or key: the context starts then.
 */
import { hudPrefs } from '../ui/hud/prefs';

export type Sfx =
  | 'swingLight' | 'swing' | 'swingHeavy' | 'shoot' | 'cast' | 'hit' | 'hitHeavy' | 'crit' | 'weak' | 'resist'
  | 'block' | 'parry' | 'guardbreak' | 'dodge' | 'perfect' | 'stagger' | 'hurt' | 'charged' | 'chop' | 'mine' | 'pluck' | 'warn'
  | 'boomFire' | 'boomIce' | 'zap' | 'boomEarth' | 'boomMagic' | 'pop';

/** One layer: noise through a band filter, or a tone; f0 → f1 Hz over `t` seconds. */
interface Layer { n?: 1; w?: OscillatorType; f0: number; f1: number; t: number; g: number; d?: number; q?: number }
const S: Record<Sfx, Layer[]> = {
  swingLight: [{ n: 1, f0: 2600, f1: 1100, t: 0.09, g: 0.16, q: 1.2 }],
  swing: [{ n: 1, f0: 1800, f1: 600, t: 0.13, g: 0.24, q: 1.1 }],
  swingHeavy: [{ n: 1, f0: 1100, f1: 260, t: 0.22, g: 0.38, q: 0.9 }],
  shoot: [{ w: 'triangle', f0: 420, f1: 130, t: 0.08, g: 0.24 }, { n: 1, f0: 3400, f1: 1500, t: 0.12, g: 0.14 }],
  cast: [{ w: 'sine', f0: 520, f1: 1150, t: 0.16, g: 0.13 }, { n: 1, f0: 2400, f1: 4200, t: 0.14, g: 0.05 }],
  hit: [{ n: 1, f0: 900, f1: 220, t: 0.09, g: 0.42 }, { w: 'sine', f0: 190, f1: 70, t: 0.1, g: 0.36 }],
  hitHeavy: [{ n: 1, f0: 700, f1: 120, t: 0.16, g: 0.55 }, { w: 'sine', f0: 130, f1: 42, t: 0.22, g: 0.6 }],
  crit: [{ n: 1, f0: 2600, f1: 500, t: 0.12, g: 0.4 }, { w: 'square', f0: 640, f1: 210, t: 0.12, g: 0.1 }, { w: 'sine', f0: 170, f1: 55, t: 0.15, g: 0.42 }],
  weak: [{ w: 'triangle', f0: 1250, f1: 1900, t: 0.12, g: 0.16 }],
  resist: [{ w: 'square', f0: 190, f1: 150, t: 0.06, g: 0.08 }],
  block: [{ w: 'square', f0: 380, f1: 250, t: 0.09, g: 0.12 }, { n: 1, f0: 1900, f1: 900, t: 0.07, g: 0.32, q: 3 }],
  parry: [{ w: 'triangle', f0: 1900, f1: 1700, t: 0.38, g: 0.24 }, { w: 'triangle', f0: 2850, f1: 2600, t: 0.28, g: 0.12 }, { n: 1, f0: 4200, f1: 2600, t: 0.06, g: 0.36 }],
  guardbreak: [{ n: 1, f0: 1500, f1: 160, t: 0.3, g: 0.5 }, { w: 'sawtooth', f0: 210, f1: 60, t: 0.28, g: 0.18 }],
  dodge: [{ n: 1, f0: 700, f1: 1500, t: 0.16, g: 0.2, q: 0.8 }],
  perfect: [{ w: 'sine', f0: 880, f1: 1320, t: 0.12, g: 0.14 }, { w: 'sine', f0: 1320, f1: 1760, t: 0.2, g: 0.12, d: 0.07 }],
  stagger: [{ w: 'sine', f0: 230, f1: 60, t: 0.28, g: 0.42 }, { n: 1, f0: 500, f1: 140, t: 0.2, g: 0.32 }],
  hurt: [{ w: 'sawtooth', f0: 230, f1: 95, t: 0.15, g: 0.16 }, { n: 1, f0: 600, f1: 180, t: 0.1, g: 0.3 }],
  charged: [{ w: 'sine', f0: 990, f1: 990, t: 0.14, g: 0.12 }, { w: 'sine', f0: 1485, f1: 1485, t: 0.14, g: 0.07, d: 0.04 }],
  chop: [{ n: 1, f0: 800, f1: 300, t: 0.07, g: 0.45, q: 2 }, { w: 'triangle', f0: 260, f1: 120, t: 0.08, g: 0.3 }],
  mine: [{ w: 'square', f0: 1250, f1: 900, t: 0.05, g: 0.1 }, { n: 1, f0: 3000, f1: 1500, t: 0.06, g: 0.3, q: 2.5 }],
  pluck: [{ n: 1, f0: 2400, f1: 1500, t: 0.08, g: 0.14 }],
  // spells arriving (vfx.ts)
  boomFire: [{ n: 1, f0: 900, f1: 90, t: 0.42, g: 0.55, q: 0.6 }, { w: 'sine', f0: 120, f1: 38, t: 0.34, g: 0.5 }],
  boomIce: [{ w: 'triangle', f0: 2700, f1: 1500, t: 0.22, g: 0.12 }, { w: 'triangle', f0: 3600, f1: 2300, t: 0.16, g: 0.08, d: 0.05 }, { n: 1, f0: 5200, f1: 2400, t: 0.2, g: 0.26, q: 2 }],
  zap: [{ n: 1, f0: 6200, f1: 700, t: 0.16, g: 0.5, q: 0.7 }, { w: 'sawtooth', f0: 900, f1: 90, t: 0.14, g: 0.14 }, { w: 'sine', f0: 95, f1: 40, t: 0.4, g: 0.34, d: 0.05 }],
  boomEarth: [{ w: 'sine', f0: 95, f1: 34, t: 0.45, g: 0.62 }, { n: 1, f0: 420, f1: 90, t: 0.32, g: 0.5 }],
  boomMagic: [{ w: 'sine', f0: 260, f1: 720, t: 0.2, g: 0.2 }, { w: 'triangle', f0: 1040, f1: 520, t: 0.26, g: 0.1, d: 0.03 }, { n: 1, f0: 1500, f1: 400, t: 0.2, g: 0.2 }],
  pop: [{ n: 1, f0: 1900, f1: 500, t: 0.08, g: 0.2 }],
  warn: [{ w: 'triangle', f0: 330, f1: 290, t: 0.12, g: 0.12 }],
};
/** Heard up to this many tiles away. */
const HEAR = 14;
const EVERY_MS = 45;
const VOICES = 24;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let voices = 0;
const last = new Map<Sfx, number>();

/** Call from a click or key handler: starts the sound output once. */
export function wakeSound(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  if (typeof AudioContext === 'undefined') return;
  try {
    ctx = new AudioContext();
    out = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    ctx = null;
  }
}

export function play(name: Sfx, dist = 0, gain = 1): void {
  if (!ctx || !out || !noise || ctx.state !== 'running' || hudPrefs.volume <= 0 || dist >= HEAR || voices >= VOICES) return;
  const now = performance.now();
  if (now - (last.get(name) ?? -1e9) < EVERY_MS) return;
  last.set(name, now);
  out.gain.value = hudPrefs.volume;
  const far = (1 - dist / HEAR) ** 1.5 * gain;
  const pitch = 0.94 + Math.random() * 0.12; // never exactly the same twice
  for (const l of S[name]) {
    const t0 = ctx.currentTime + (l.d ?? 0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(1e-4, l.g * far), t0);
    g.gain.exponentialRampToValueAtTime(1e-4, t0 + l.t);
    let src: AudioScheduledSourceNode;
    if (l.n) {
      const b = ctx.createBufferSource();
      b.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = l.q ?? 1;
      f.frequency.setValueAtTime(l.f0 * pitch, t0);
      f.frequency.exponentialRampToValueAtTime(l.f1 * pitch, t0 + l.t);
      b.connect(f).connect(g);
      b.start(t0, Math.random() * 0.2);
      src = b;
    } else {
      const o = ctx.createOscillator();
      o.type = l.w ?? 'sine';
      o.frequency.setValueAtTime(l.f0 * pitch, t0);
      o.frequency.exponentialRampToValueAtTime(l.f1 * pitch, t0 + l.t);
      o.connect(g);
      o.start(t0);
      src = o;
    }
    g.connect(out);
    src.stop(t0 + l.t + 0.02);
    voices++;
    src.onended = () => {
      voices--;
      g.disconnect();
    };
  }
}
