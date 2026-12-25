/**
 * Prebuilt pictures and culling of the effect layers (fx.ts, vfx.ts), 2026-12-25.
 *
 * Measured in the game on an Intel UHD 730 with 25 mage skills a second: 35 ms a frame before, 11.5 after (10 with no effects). The
 * scripts were never the problem (about 1.5 ms); the graphics card was, for two reasons that only pay off when both are fixed: pictures
 * drawn with smoothing 'medium' (see FxLayer.drawWorld), and
 * rings, cracks and runes stroked under the ground matrix. So whatever repeats (rings, scorch marks, runes, ribbons, flying things) is
 * painted once per colour and shape, shared by every spell, and drawn scaled. New pictures go through paintClock / bake() like trees and
 * houses. Danger warnings and hits are always painted; decoration waits for a frame with time left. (One shared sheet for all
 * pictures was tried and measured: no gain, and slower scripts.)
 */
import { bake, paintClock } from './paintClock';

type Ctx = CanvasRenderingContext2D;
type Pic = HTMLCanvasElement;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- cache

/** Bytes of pictures kept; beyond this the first painted go, and are painted again when needed. */
const MAX_BYTES = 32e6;
const cache = new Map<string, Pic>();
let bytes = 0;

/** The picture `key`, painted now if it is new. */
export function paint(key: string, w: number, h: number, draw: (c: Ctx) => void): Pic {
  const old = cache.get(key);
  if (old) return old;
  const t0 = performance.now();
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  bake(cv);
  bytes += w * h * 4;
  for (const [k, p] of cache) {
    if (bytes <= MAX_BYTES) break;
    cache.delete(k);
    bytes -= p.width * p.height * 4;
  }
  cache.set(key, cv);
  paintClock.add(performance.now() - t0);
  return cv;
}

// ---------------------------------------------------------------- what the camera shows

let ma = 0, mb = 0, mc = 0, md = 0, me = 0, mf = 0, vw = 0, vh = 0;

/** Remembers the ground matrix and canvas size of this frame. */
export function lookFrom(ctx: Ctx): void {
  const m = ctx.getTransform();
  ma = m.a;
  mb = m.b;
  mc = m.c;
  md = m.d;
  me = m.e;
  mf = m.f;
  vw = ctx.canvas.width;
  vh = ctx.canvas.height;
}

/** Does anything within r tiles of (x, y), up to `up` tiles high, reach the screen? True until the first frame was drawn. */
export function seen(x: number, y: number, r: number, up = 2): boolean {
  if (!vw) return true;
  const px = ma * x + mc * y + me;
  const py = mb * x + md * y + mf;
  const rx = r * Math.hypot(ma, mc);
  const ry = r * Math.hypot(mb, md);
  return px > -rx && px < vw + rx && py > -ry && py < vh + ry + up * 1.5 * Math.abs(ma);
}

// ---------------------------------------------------------------- flat pictures (drawn under the ground matrix)

/** Side in px of a flat picture for something of radius r tiles. */
const sideFor = (r: number): number => Math.max(128, Math.min(256, Math.round(r) * 96));
/** Radius a picture is painted for: line widths are right to within half a tile. */
const sizeClass = (r: number): number => Math.max(1, Math.min(6, Math.round(r)));

/** A flat picture of radius `r` around (x, y), turned by `turn`. */
export function lay(ctx: Ctx, pic: Pic, x: number, y: number, r: number, turn = 0): void {
  if (!turn) {
    ctx.drawImage(pic, x - r, y - r, r * 2, r * 2);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.drawImage(pic, -r, -r, r * 2, r * 2);
  ctx.restore();
}

/** Paints a flat picture in units of its radius: the drawing goes from −1 to 1. */
function flat(key: string, side: number, draw: (c: Ctx) => void, later: boolean): Pic | null {
  if (later && !cache.has(key) && !paintClock.room()) return null;
  const d = (c: Ctx): void => {
    c.translate(side / 2, side / 2);
    c.scale(side / 2, side / 2);
    c.lineCap = 'round';
    draw(c);
  };
  return paint(key, side, side, d);
}

/** Look of a ring: filled inside (rgb, alpha), then lines (rgb, alpha, part of the full width). */
export interface RingLook {
  id: string;
  fill: readonly [string, number] | null;
  lines: readonly (readonly [string, number, number])[];
}
/** Thickness steps: each 1.3 times the one before. */
const STEP = Math.log(1.3);

/** A ring of radius r whose widest line is w tiles thick; the picture is chosen by w / r. */
export function ring(ctx: Ctx, look: RingLook, x: number, y: number, r: number, w: number, alpha: number): void {
  if (alpha <= 0.01 || r <= 0) return;
  const n = Math.max(-16, Math.min(2, Math.round(Math.log(w / r) / STEP)));
  const q = Math.exp(n * STEP);
  const out = 1 + q / 2;
  const pic = flat(`r:${look.id}:${n}`, n < -11 ? 256 : 160, (c) => {
    c.scale(1 / (out + 0.02), 1 / (out + 0.02));
    c.beginPath();
    c.arc(0, 0, 1, 0, TAU);
    if (look.fill) {
      c.fillStyle = `rgba(${look.fill[0]},${look.fill[1]})`;
      c.fill();
    }
    for (const [rgb, a, part] of look.lines) {
      c.strokeStyle = `rgba(${rgb},${a})`;
      c.lineWidth = q * part;
      c.stroke();
    }
  }, false)!;
  ctx.globalAlpha = Math.min(1, alpha);
  lay(ctx, pic, x, y, r * (out + 0.02));
  ctx.globalAlpha = 1;
}

/** Lines and stains on the ground, `r` tiles wide; `width` is the line width in tiles. Decoration. */
export function groundPic(key: string, r: number, width: number, draw: (c: Ctx) => void): Pic | null {
  const k = sizeClass(r);
  return flat(`${key}:${k}`, sideFor(k), (c) => {
    c.lineWidth = width / k;
    draw(c);
  }, true);
}

/** A plain round spot. */
export function spot(rgb: string): Pic {
  return flat(`o:${rgb}`, 64, (c) => {
    c.fillStyle = `rgb(${rgb})`;
    c.beginPath();
    c.arc(0, 0, 0.97, 0, TAU);
    c.fill();
  }, false)!;
}

/** Star of n points inside radius r (n = 0: a cross with short bars), for the current path. */
export function starPath(c: Ctx, n: number, r: number): void {
  if (!n) {
    for (let i = 0; i < 4; i++) {
      const x = [1, 0, -1, 0][i] * r;
      const y = [0, 1, 0, -1][i] * r;
      c.moveTo(0, 0);
      c.lineTo(x, y);
      c.moveTo(x * 0.69 - y * 0.175, y * 0.69 + x * 0.175);
      c.lineTo(x * 0.69 + y * 0.175, y * 0.69 - x * 0.175);
    }
    return;
  }
  const jump = n === 4 ? 1 : 2;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const a1 = ((i + jump) / n) * TAU;
    c.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    c.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
  }
}
