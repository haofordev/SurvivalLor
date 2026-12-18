/**
 * Animated character preview for the class picker and the character panel (O). The art agent's
 * characters.ts drawPreview draws the real sprite; until it exists this falls back to a simple placeholder figure
 * in the chosen class color, skin and hair, so the UI works on its own.
 */
import { CLASSES, LOOK_HAIR_COLORS, LOOK_SKINS } from '../../../shared/index';
import type { ClassId, ItemId, Look } from '../../../shared/index';
import * as chars from '../game/characters';

export type PreviewAnim = 'idle' | 'walk' | 'attack' | 'cast';

export interface PreviewOpts {
  cls: ClassId | null;
  look: Look;
  armor?: ItemId | null;
  held?: ItemId | null;
  anim?: PreviewAnim;
  dir?: number;
  t: number;
}

type DrawPreview = (canvas: HTMLCanvasElement, opts: PreviewOpts) => void;

/** Draws one frame of the preview on `canvas` (transparent background). */
export function drawCharPreview(canvas: HTMLCanvasElement, opts: PreviewOpts): void {
  const real = (chars as unknown as { drawPreview?: DrawPreview }).drawPreview;
  if (typeof real === 'function') {
    try {
      real(canvas, opts);
      return;
    } catch (err) {
      console.error('[preview] drawPreview failed', err);
    }
  }
  placeholder(canvas, opts);
}

function placeholder(canvas: HTMLCanvasElement, o: PreviewOpts): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const s = Math.min(w, h) / 100;
  const t = o.t / 1000;
  const bob = o.anim === 'walk' ? Math.abs(Math.sin(t * 8)) * 3 : Math.sin(t * 2.4) * 1.2;
  const cx = w / 2;
  const base = h * 0.86;
  const color = o.cls ? CLASSES[o.cls].color : '#8a8a8a';
  const skin = LOOK_SKINS[o.look.skin] ?? LOOK_SKINS[0];
  const hair = LOOK_HAIR_COLORS[o.look.hairColor] ?? LOOK_HAIR_COLORS[0];
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, base, 20 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(cx, base - bob * s);
  // legs
  ctx.fillStyle = '#3a3026';
  const step = o.anim === 'walk' ? Math.sin(t * 8) * 4 * s : 0;
  ctx.fillRect(-9 * s + step, -22 * s, 7 * s, 22 * s);
  ctx.fillRect(2 * s - step, -22 * s, 7 * s, 22 * s);
  // body
  ctx.fillStyle = color;
  const bw = o.look.body === 'f' ? 22 : 26;
  ctx.beginPath();
  ctx.roundRect(-(bw / 2) * s, -52 * s, bw * s, 32 * s, 6 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-(bw / 2) * s, -26 * s, bw * s, 4 * s);
  // arm (swings on attack / raises on cast)
  ctx.save();
  ctx.translate(12 * s, -48 * s);
  const phase = (t * 1.6) % 1;
  const arm = o.anim === 'attack' ? -1.6 + Math.sin(phase * Math.PI) * 2.4 : o.anim === 'cast' ? -2.4 : 0.15;
  ctx.rotate(arm);
  ctx.fillStyle = skin;
  ctx.fillRect(-3 * s, 0, 6 * s, 20 * s);
  ctx.restore();
  // head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -63 * s, 11 * s, 0, Math.PI * 2);
  ctx.fill();
  // hair
  if (o.look.hair !== 7) {
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(0, -66 * s, 11.5 * s, Math.PI, Math.PI * 2);
    ctx.fill();
    if (o.look.hair === 4 || o.look.hair === 6 || o.look.body === 'f') ctx.fillRect(-11.5 * s, -66 * s, 5 * s, 18 * s);
  }
  // eyes
  ctx.fillStyle = '#1a1410';
  ctx.fillRect(-5 * s, -64 * s, 2.5 * s, 2.5 * s);
  ctx.fillRect(3 * s, -64 * s, 2.5 * s, 2.5 * s);
  // cast glow
  if (o.anim === 'cast') {
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 10);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(20 * s, -76 * s, 6 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Runs a preview animation loop on `canvas` while `active()` returns true; `opts()` is read every frame.
 * Cycles idle → attack → cast when `cycle` is set. Returns a stop function.
 */
export function animatePreview(canvas: HTMLCanvasElement, opts: () => Omit<PreviewOpts, 't' | 'anim'> & { anim?: PreviewAnim }, cycle = true): () => void {
  let raf = 0;
  const start = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (!canvas.isConnected || canvas.offsetParent === null) return;
    const o = opts();
    const t = now - start;
    let anim: PreviewAnim = o.anim ?? 'idle';
    if (cycle && !o.anim) {
      const k = Math.floor(t / 2200) % 4;
      anim = k === 0 ? 'idle' : k === 1 ? 'attack' : k === 2 ? 'walk' : 'cast';
    }
    // Keep the backing store in step with the CSS size (crisp on HiDPI).
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (cw > 0 && ch > 0 && (canvas.width !== cw || canvas.height !== ch)) {
      canvas.width = cw;
      canvas.height = ch;
    }
    drawCharPreview(canvas, { ...o, anim, t });
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
