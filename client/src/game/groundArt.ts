/**
 * Ground pieces for terrain.ts, painted once and reused: detail patterns (transparent strokes tiled over a terrain, in view space
 * so grass stands upright, or top-down for paving) and stamps (small upright things: tufts, flowers, stones, reeds, shells…).
 * RES = canvas px per view unit (a tile diamond is one view unit wide).
 */
import { rng } from '../util/color';
import { noise } from './noise';
import { artImage } from './art/images';
import { layerDetail } from './groundLayers';
import type { RGB } from './zonePalette';

export const RES = 96;
type G = CanvasRenderingContext2D;

/** Ground classes. */
export const Cls = {
  Water: 0, Bog: 1, Lava: 2, Sand: 3, Rocky: 4, Grass: 5, Forest: 6, Farm: 7, Lot: 8, Road: 9, Pavement: 10, Gate: 11, Floor: 12, Rock: 13, Void: 14, Dungeon: 15,
  // layers (groundLayers.ts); painting order is RANK
  Chasm: 16, Platform: 17, Seabed: 18, Current: 19, Moss: 20, Cave: 21, Marble: 22, Corrupt: 23,
} as const;
/** Number of class slots (coverage maps are cls + palette * NC). */
export const NC = 24;
/** Painting order: the higher one lies over the lower one at their border. */
export const RANK = [0, 1, 2, 3, 4, 7, 8, 10, 11, 12, 14, 16, 17, 18, 20, 19, -1, 15, 2.5, 2.6, 6, 3.5, 13, 9];
export type Cls = (typeof Cls)[keyof typeof Cls];
/** File names of ground images (docs/ART.md). */
export const CLS_NAME = ['water', 'bog', 'lava', 'sand', 'rocky', 'grass', 'forest', 'farmland', 'dirt', 'road', 'pavement', 'gate', 'floor', 'rock', 'void', 'dungeon', 'chasm', 'platform', 'seabed', 'current', 'moss', 'cave', 'marble', 'corrupt'];

export const css = (c: RGB, a = 1): string => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
/** Mixes toward another colour. */
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const DARK: RGB = [22, 26, 48];
const LIGHT: RGB = [255, 244, 206];
export const darker = (c: RGB, t: number): RGB => mixRgb(c, DARK, t);
export const lighter = (c: RGB, t: number): RGB => mixRgb(c, LIGHT, t);

/**
 * A new canvas. `art` = painted once with very many small shapes: drawn by the processor, so the work ends inside the painting
 * budget (paintClock.ts) instead of piling up at the graphics card and stopping the picture for half a second.
 */
export function canvasOf(w: number, h: number, art = false): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const g = c.getContext('2d', art ? { willReadFrequently: true } : undefined)!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
}

// ---------------------------------------------------------------- patterns

export interface Detail {
  c: HTMLCanvasElement;
  /** true: top-down tile units (64 px per tile), goes through the ground matrix; false: view space. */
  iso: boolean;
}
/** Pattern side, px. View-space patterns repeat every PAT / RES view units. */
const PAT = 768;

/** Calls draw at every place where a thing of radius r at (x, y) shows on the wrapped pattern. */
function wrap(x: number, y: number, r: number, size: number, draw: (x: number, y: number) => void): void {
  for (const ox of x < r ? [0, size] : x > size - r ? [0, -size] : [0]) for (const oy of y < r ? [0, size] : y > size - r ? [0, -size] : [0]) draw(x + ox, y + oy);
}

export function blade(g: G, x: number, y: number, h: number, lean: number, w: number): void {
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x - w / 2 + lean * 0.3, y - h * 0.6, x + lean, y - h);
  g.quadraticCurveTo(x + w / 2 + lean * 0.45, y - h * 0.55, x + w / 2, y);
  g.closePath();
  g.fill();
}

const details = new Map<string, Detail | null>();

/** The detail pattern of a ground class with this base colour; null = plain. key = class + palette. */
export function detailOf(key: string, cls: Cls, base: RGB, pal: string): Detail | null {
  let d = details.get(key);
  if (d === undefined) {
    d = paintDetail(cls, base, pal);
    details.set(key, d);
  }
  return d;
}

/** A ground image replaces colour and detail of a class (docs/ART.md); null = none or not loaded. */
export function groundImage(cls: Cls, pal: string): HTMLImageElement | null {
  return artImage(`terrain/${CLS_NAME[cls]}_${pal}`) ?? artImage(`terrain/${CLS_NAME[cls]}`);
}

function paintDetail(cls: Cls, base: RGB, pal: string): Detail | null {
  const own = layerDetail(cls, base, pal);
  if (own) return own;
  const r = rng(cls * 977 + pal.length * 131 + 5);
  const S = PAT;
  const [c, g] = canvasOf(S, S);
  const flat = (n: number, rMin: number, rMax: number, col: () => string): void => {
    for (let i = 0; i < n; i++) {
      const x = r() * S;
      const y = r() * S;
      const rr = rMin + r() * r() * (rMax - rMin);
      const a = (r() - 0.5) * 0.5;
      g.fillStyle = col();
      wrap(x, y, rr + 2, S, (px, py) => {
        g.beginPath();
        g.ellipse(px, py, rr, rr * 0.5, a, 0, Math.PI * 2);
        g.fill();
      });
    }
  };
  const pebbles = (n: number, rMin: number, rMax: number, col: RGB): void => {
    for (let i = 0; i < n; i++) {
      const x = r() * S;
      const y = r() * S;
      const rr = rMin + r() * r() * (rMax - rMin);
      const t = r() * 0.3 - 0.1;
      wrap(x, y, rr * 2, S, (px, py) => pebble(g, px, py, rr, t < 0 ? darker(col, -t) : lighter(col, t)));
    }
  };
  if (cls === Cls.Grass || cls === Cls.Forest) {
    const snow = pal === 'snow';
    const dry = pal === 'sand' || pal === 'ash' || pal === 'stone';
    const forest = cls === Cls.Forest;
    if (snow) {
      // wind-packed snow: soft blue hollows, bright crests
      flat(420, 6, 34, () => css([120, 152, 196], 0.05));
      flat(420, 5, 26, () => 'rgba(255,255,255,0.12)');
      flat(300, 0.6, 1.3, () => 'rgba(255,255,255,0.9)');
      return { c, iso: false };
    }
    flat(forest ? 700 : 420, 3, 16, () => css(r() < 0.5 ? darker(base, 0.3) : lighter(base, 0.2), 0.09));
    const n = dry ? 1500 : forest ? 2300 : 3400;
    const cols = [darker(base, 0.3), darker(base, 0.18), lighter(base, 0.16), lighter(mixRgb(base, [220, 220, 90], 0.18), 0.12), darker(base, 0.42)];
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push([r() * S, r() * S]);
    pts.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) {
      const clump = noise((x / S) * 64, (y / S) * 64);
      if (r() > clump * 1.35) continue;
      const k = 2 + Math.floor(r() * 3);
      const col = cols[Math.floor(r() * cols.length)];
      g.fillStyle = css(col, forest ? 0.38 : 0.46);
      const hh = (forest ? 5 : 6) + r() * 5 * (0.5 + clump);
      const off: number[] = [];
      for (let j = 0; j < k; j++) off.push((j - (k - 1) / 2) * 2.2 + r(), (r() - 0.5) * 4 + (j - (k - 1) / 2) * 1.4, hh * (0.7 + r() * 0.4));
      wrap(x, y, 14, S, (px, py) => {
        for (let j = 0; j < k; j++) blade(g, px + off[j * 3], py, off[j * 3 + 2], off[j * 3 + 1], 1.7);
      });
    }
    if (forest) {
      // leaf litter
      for (let i = 0; i < 620; i++) {
        const x = r() * S;
        const y = r() * S;
        const a = r() * Math.PI;
        g.fillStyle = css(([[140, 98, 48], [112, 76, 40], [150, 122, 56], [92, 70, 40]] as RGB[])[Math.floor(r() * 4)], 0.42);
        wrap(x, y, 5, S, (px, py) => {
          g.beginPath();
          g.ellipse(px, py, 2.6, 1.1, a, 0, Math.PI * 2);
          g.fill();
        });
      }
    }
    return { c, iso: false };
  }
  if (cls === Cls.Sand) {
    // wind ripples: long flat arcs, light crest over a soft shadow
    for (let i = 0; i < 240; i++) {
      const x = r() * S;
      const y = r() * S;
      const w = 26 + r() * 60;
      const bend = (r() - 0.5) * 8;
      wrap(x, y, w + 4, S, (px, py) => {
        for (const [dy, col] of [[1.8, css(darker(base, 0.26), 0.16)], [0, css(lighter(base, 0.45), 0.3)]] as [number, string][]) {
          g.strokeStyle = col;
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(px - w / 2, py + dy);
          g.quadraticCurveTo(px, py + dy + bend, px + w / 2, py + dy + bend * 0.2);
          g.stroke();
        }
      });
    }
    flat(1600, 0.6, 1.4, () => css(r() < 0.6 ? darker(base, 0.35) : [255, 250, 230], 0.4));
    pebbles(26, 1.6, 3.4, darker(base, 0.18));
    return { c, iso: false };
  }
  if (cls === Cls.Rocky || cls === Cls.Rock) {
    flat(500, 3, 18, () => css(r() < 0.5 ? darker(base, 0.35) : lighter(base, 0.25), 0.1));
    pebbles(620, 1.2, 5, base);
    // hairline cracks
    g.strokeStyle = css(darker(base, 0.5), 0.35);
    g.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      let x = 40 + r() * (S - 80);
      let y = 40 + r() * (S - 80);
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.lineTo((x += 6 + r() * 12), (y += (r() - 0.5) * 9));
      g.stroke();
    }
    return { c, iso: false };
  }
  if (cls === Cls.Road || cls === Cls.Lot) {
    flat(520, 3, 20, () => css(r() < 0.5 ? darker(base, 0.3) : lighter(base, 0.25), 0.1));
    flat(1400, 0.6, 1.6, () => css(r() < 0.55 ? darker(base, 0.42) : lighter(base, 0.4), 0.42));
    pebbles(cls === Cls.Road ? 210 : 120, 1.2, 4.2, mixRgb(base, [150, 146, 140], 0.45));
    return { c, iso: false };
  }
  if (cls === Cls.Water) {
    for (let i = 0; i < 190; i++) {
      const x = r() * S;
      const y = r() * S;
      const w = 12 + r() * 38;
      g.strokeStyle = css(r() < 0.6 ? lighter(base, 0.4) : darker(base, 0.3), 0.16);
      g.lineWidth = 1.2 + r();
      wrap(x, y, w + 4, S, (px, py) => {
        g.beginPath();
        g.moveTo(px - w / 2, py);
        g.quadraticCurveTo(px - w / 4, py - 3, px, py);
        g.quadraticCurveTo(px + w / 4, py + 3, px + w / 2, py);
        g.stroke();
      });
    }
    return { c, iso: false };
  }
  if (cls === Cls.Bog) {
    flat(240, 6, 34, () => css(r() < 0.5 ? [26, 24, 12] : [116, 124, 72], 0.13));
    flat(90, 3, 11, () => 'rgba(196,206,150,0.16)');
    flat(500, 0.8, 2, () => css([120, 140, 60], 0.35));
    return { c, iso: false };
  }
  if (cls === Cls.Lava) {
    // cooled crust plates with glowing seams
    for (let i = 0; i < 250; i++) {
      const x = r() * S;
      const y = r() * S;
      const R = 10 + r() * 26;
      const n = 7;
      const pts: number[] = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r() * 0.5;
        const q = R * (0.7 + r() * 0.4);
        pts.push(Math.cos(a) * q, Math.sin(a) * q * 0.5);
      }
      const col = r() < 0.5 ? 'rgba(46,22,20,0.9)' : 'rgba(66,30,24,0.86)';
      wrap(x, y, R * 1.2, S, (px, py) => {
        g.beginPath();
        for (let k = 0; k < n; k++) g.lineTo(px + pts[k * 2], py + pts[k * 2 + 1]);
        g.closePath();
        g.fillStyle = col;
        g.fill();
        g.strokeStyle = 'rgba(255,170,60,0.55)';
        g.lineWidth = 1.4;
        g.stroke();
      });
    }
    return { c, iso: false };
  }
  // ---- top-down patterns, 64 px per tile, 8 × 8 tiles
  const T = 64;
  const [ci, gi] = canvasOf(T * 8, T * 8);
  const Si = T * 8;
  if (cls === Cls.Farm) {
    // furrows along x, two per tile
    for (let y = 0; y < 16; y++) {
      const y0 = y * 32;
      const gr = gi.createLinearGradient(0, y0, 0, y0 + 32);
      gr.addColorStop(0, css(darker(base, 0.5), 0.6));
      gr.addColorStop(0.35, css(base, 0));
      gr.addColorStop(0.6, css(lighter(base, 0.3), 0.4));
      gr.addColorStop(1, css(darker(base, 0.5), 0.6));
      gi.fillStyle = gr;
      gi.fillRect(0, y0, Si, 32);
      for (let k = 0; k < 40; k++) {
        gi.fillStyle = css(r() < 0.5 ? darker(base, 0.45) : lighter(base, 0.25), 0.45);
        gi.fillRect(r() * Si, y0 + r() * 30, 2 + r() * 5, 1.5 + r() * 2);
      }
    }
    return { c: ci, iso: true };
  }
  if (cls === Cls.Pavement) {
    // worn setts / asphalt slabs with seams, patches and cracks
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const t = r();
        gi.fillStyle = t < 0.5 ? css(darker(base, 0.4), 0.05 + t * 0.2) : css(lighter(base, 0.3), (t - 0.5) * 0.2);
        gi.fillRect(x * T, y * T, T, T);
      }
    }
    for (let i = 0; i < 1500; i++) {
      gi.fillStyle = css(r() < 0.5 ? darker(base, 0.5) : lighter(base, 0.4), 0.22);
      gi.fillRect(r() * Si, r() * Si, 1.5 + r() * 1.5, 1.5 + r() * 1.5);
    }
    gi.strokeStyle = css(darker(base, 0.6), 0.45);
    gi.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      gi.beginPath();
      gi.moveTo(0, i * T);
      gi.lineTo(Si, i * T);
      gi.moveTo(i * T, 0);
      gi.lineTo(i * T, Si);
      gi.globalAlpha = i % 2 ? 0.25 : 0.7;
      gi.stroke();
    }
    gi.globalAlpha = 1;
    for (let i = 0; i < 16; i++) {
      let x = 30 + r() * (Si - 120);
      let y = 30 + r() * (Si - 120);
      gi.beginPath();
      gi.moveTo(x, y);
      for (let k = 0; k < 6; k++) gi.lineTo((x += (r() - 0.2) * 24), (y += (r() - 0.3) * 24));
      gi.strokeStyle = css(darker(base, 0.65), 0.6);
      gi.stroke();
    }
    return { c: ci, iso: true };
  }
  if (cls === Cls.Floor) {
    for (let y = 0; y < 32; y++) {
      const y0 = y * 16;
      let x = -r() * 80;
      while (x < Si) {
        const w = 60 + r() * 90;
        const t = r();
        gi.fillStyle = t < 0.5 ? css(darker(base, 0.4), t * 0.4) : css(lighter(base, 0.3), (t - 0.5) * 0.4);
        gi.fillRect(x, y0, w, 16);
        gi.fillStyle = css(darker(base, 0.7), 0.6);
        gi.fillRect(x, y0, 1.5, 16);
        x += w;
      }
      gi.fillStyle = css(darker(base, 0.7), 0.6);
      gi.fillRect(0, y0, Si, 1.5);
      gi.fillStyle = css(lighter(base, 0.5), 0.16);
      gi.fillRect(0, y0 + 1.5, Si, 1.5);
    }
    return { c: ci, iso: true };
  }
  if (cls === Cls.Dungeon || cls === Cls.Gate) {
    // flagstones: brick bond, rounded, each with its own shade, a lit upper-left rim and grout
    gi.fillStyle = css(darker(base, 0.62), 0.9);
    gi.fillRect(0, 0, Si, Si);
    for (let y = 0; y < 8; y++) {
      for (let x = -1; x < 8; x++) {
        const px = x * T + (y % 2 ? T / 2 : 0);
        const t = ((x + 8) % 8) * 7.3 + y * 3.1;
        const v = noise(t * 31, t * 17);
        const col = v < 0.5 ? darker(base, (0.5 - v) * 0.5) : lighter(base, (v - 0.5) * 0.3);
        gi.fillStyle = css(col);
        gi.beginPath();
        gi.roundRect(px + 2, y * T + 2, T - 4, T - 4, 7);
        gi.fill();
        gi.strokeStyle = css(lighter(base, 0.4), 0.28);
        gi.lineWidth = 2;
        gi.beginPath();
        gi.moveTo(px + 5, y * T + T - 8);
        gi.lineTo(px + 5, y * T + 5);
        gi.lineTo(px + T - 8, y * T + 5);
        gi.stroke();
      }
    }
    for (let i = 0; i < 900; i++) {
      gi.fillStyle = css(r() < 0.6 ? darker(base, 0.5) : lighter(base, 0.3), 0.25);
      gi.fillRect(r() * Si, r() * Si, 2, 2);
    }
    return { c: ci, iso: true };
  }
  return null;
}

// ---------------------------------------------------------------- stamps

/** A small lit stone, foot at (x, y). */
export function pebble(g: G, x: number, y: number, r: number, col: RGB): void {
  g.fillStyle = 'rgba(20,18,30,0.28)';
  g.beginPath();
  g.ellipse(x + r * 0.35, y + r * 0.22, r * 1.1, r * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(darker(col, 0.3));
  g.beginPath();
  g.ellipse(x, y - r * 0.15, r, r * 0.72, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = css(lighter(col, 0.12));
  g.beginPath();
  g.ellipse(x - r * 0.16, y - r * 0.32, r * 0.76, r * 0.5, -0.2, 0, Math.PI * 2);
  g.fill();
  if (r > 2.4) {
    g.fillStyle = css(lighter(col, 0.45), 0.7);
    g.beginPath();
    g.ellipse(x - r * 0.35, y - r * 0.5, r * 0.32, r * 0.17, -0.3, 0, Math.PI * 2);
    g.fill();
  }
}

export interface Stamp {
  c: HTMLCanvasElement;
  /** Foot inside the canvas. */
  ax: number;
  ay: number;
}
export type StampKind =
  | 'tuft' | 'tall' | 'flower' | 'pebbles' | 'stone' | 'mushroom' | 'fern' | 'twig' | 'leaves' | 'reeds' | 'lily' | 'shell' | 'starfish' | 'drift' | 'icicle' | 'ember'
  | 'bones' | 'shardlet' | 'crop' | 'dry' | 'puddle' | 'roots' | 'weed' | 'rubble' | 'glowcap' | 'snowmound' | 'cloud';
const stamps = new Map<string, Stamp>();
export const STAMP_VARIANTS = 4;

/** tint = the zone's grass colour (tufts, ferns), accent = flower colour. */
export function stampOf(kind: StampKind, v: number, pal: string, tint: RGB, accent: string): Stamp {
  const key = `${kind}${v}${pal}`;
  let s = stamps.get(key);
  if (!s) {
    s = paintStamp(kind, v, tint, accent);
    stamps.set(key, s);
  }
  return s;
}

function paintStamp(kind: StampKind, v: number, tint: RGB, accent: string): Stamp {
  const r = rng(kind.length * 7717 + kind.charCodeAt(0) * 91 + v * 1301);
  const W = kind === 'cloud' ? 170 : 72;
  const H = kind === 'cloud' ? 90 : 64;
  const [c, g] = canvasOf(W, H);
  const ax = W / 2;
  const ay = H - 14;
  const shade = (rx: number, a = 0.16): void => {
    g.fillStyle = `rgba(18,24,30,${a})`;
    g.beginPath();
    g.ellipse(ax + 2, ay + 1, rx, rx * 0.36, 0, 0, Math.PI * 2);
    g.fill();
  };
  const blades = (n: number, hh: number, spread: number, cols: RGB[], w = 2.4): void => {
    const list: [number, number, number, RGB][] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      list.push([t * spread * (0.6 + r() * 0.5), hh * (0.55 + r() * 0.5) * (1 - Math.abs(t) * 0.7), t * spread * 0.9 + (r() - 0.5) * 5, cols[Math.floor(r() * cols.length)]]);
    }
    list.sort((a, b) => b[1] - a[1]);
    for (const [x, h, lean, col] of list) {
      g.fillStyle = css(col);
      blade(g, ax + x, ay + (r() - 0.5) * 3, h, lean, w);
    }
  };
  const greens: RGB[] = [darker(tint, 0.38), darker(tint, 0.22), darker(tint, 0.08), lighter(tint, 0.14), lighter(mixRgb(tint, [214, 224, 96], 0.2), 0.16)];
  switch (kind) {
    case 'tuft':
      shade(13);
      blades(9 + v, 15 + v * 2, 18, greens);
      break;
    case 'tall':
      shade(15, 0.2);
      blades(13, 27, 21, greens, 2.6);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = css(lighter(mixRgb(tint, [220, 190, 110], 0.6), 0.1));
        g.beginPath();
        g.ellipse(ax - 7 + i * 7 + r() * 3, ay - 23 - r() * 5, 1.6, 4, 0.2 * (i - 1), 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'dry':
      blades(9, 16, 20, [[150, 124, 74], [176, 148, 92], [122, 98, 60]], 1.8);
      break;
    case 'weed':
      blades(6, 10, 12, greens, 2);
      break;
    case 'flower': {
      shade(11, 0.12);
      blades(7, 12, 16, greens);
      const n = 3 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const x = ax + (r() - 0.5) * 22;
        const y = ay - 7 - r() * 11;
        g.strokeStyle = css(darker(tint, 0.25));
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x + (ax - x) * 0.4, ay);
        g.quadraticCurveTo(x, ay - 4, x, y);
        g.stroke();
        g.fillStyle = accent;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + r();
          g.beginPath();
          g.ellipse(x + Math.cos(a) * 2, y + Math.sin(a) * 1.5, 1.9, 1.4, a, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#ffd86a';
        g.beginPath();
        g.arc(x, y, 1.3, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'pebbles':
      for (let i = 0; i < 5; i++) pebble(g, ax + (r() - 0.5) * 34, ay - r() * 9 + 2, 2 + r() * 3.4, mixRgb([140, 134, 126], tint, 0.12));
      break;
    case 'stone':
    case 'rubble': {
      const n = kind === 'rubble' ? 5 : 2;
      const base: RGB = mixRgb([134, 128, 122], tint, kind === 'rubble' ? 0.3 : 0.12);
      for (let i = 0; i < n; i++) boulder(g, ax + (i - (n - 1) / 2) * (kind === 'rubble' ? 9 : 14) + (r() - 0.5) * 6, ay + (r() - 0.5) * 8, 5 + r() * (kind === 'rubble' ? 6 : 8), base, r);
      break;
    }
    case 'mushroom':
    case 'glowcap': {
      const glow = kind === 'glowcap';
      shade(9, 0.18);
      for (let i = 0; i < 3; i++) {
        const x = ax + [-7, 5, 0][i] + r() * 2;
        const h = [7, 9, 12][i] + r() * 2;
        const y = ay - [3, 1, 0][i];
        g.fillStyle = glow ? '#b8a8e8' : '#efe3cc';
        g.fillRect(x - 1.4, y - h, 2.8, h);
        if (glow) {
          const gr = g.createRadialGradient(x, y - h, 0, x, y - h, 12);
          gr.addColorStop(0, 'rgba(170,110,255,0.6)');
          gr.addColorStop(1, 'rgba(170,110,255,0)');
          g.fillStyle = gr;
          g.fillRect(x - 12, y - h - 12, 24, 24);
        }
        g.fillStyle = glow ? '#8a5ae0' : v % 2 ? '#a8683a' : '#c2402e';
        g.beginPath();
        g.ellipse(x, y - h, 5 - i * 0.3, 3.8, 0, Math.PI, 0);
        g.quadraticCurveTo(x, y - h + 2.4, x - 5, y - h);
        g.fill();
        g.fillStyle = glow ? '#e6d8ff' : 'rgba(255,246,230,0.85)';
        for (let k = 0; k < 3; k++) g.fillRect(x - 3 + k * 2.4, y - h - 2.4 + (k % 2), 1.2, 1.1);
      }
      break;
    }
    case 'fern':
      shade(14, 0.18);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.42 + (r() - 0.5) * 0.15;
        const len = 19 + r() * 5;
        const col = greens[1 + (i % 4)];
        for (let k = 0; k < 9; k++) {
          const t = k / 9;
          const x = ax + Math.cos(a) * len * t;
          const y = ay + Math.sin(a) * len * t * 0.75 + t * t * 8;
          const l = 5.5 * (1 - t * 0.8);
          g.strokeStyle = css(col);
          g.lineWidth = 1.7;
          g.beginPath();
          g.moveTo(x + Math.cos(a + 1.1) * l, y + Math.sin(a + 1.1) * l * 0.7);
          g.lineTo(x, y);
          g.lineTo(x + Math.cos(a - 1.1) * l, y + Math.sin(a - 1.1) * l * 0.7);
          g.stroke();
        }
      }
      break;
    case 'twig':
      g.strokeStyle = '#4e3a28';
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(ax - 16, ay + 2);
      g.lineTo(ax + 14, ay - 6);
      g.moveTo(ax, ay - 2);
      g.lineTo(ax + 7, ay + 4);
      g.stroke();
      g.strokeStyle = '#7c6044';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(ax - 15, ay + 1);
      g.lineTo(ax + 13, ay - 7);
      g.stroke();
      break;
    case 'leaves':
      for (let i = 0; i < 9; i++) {
        g.fillStyle = ['#a8702e', '#8a5a2a', '#c08a3a', '#7a6a34'][Math.floor(r() * 4)];
        g.beginPath();
        g.ellipse(ax + (r() - 0.5) * 34, ay + (r() - 0.5) * 15, 3.2, 1.5, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'reeds':
      blades(9, 34, 18, [[86, 104, 52], [110, 128, 62], [66, 84, 44]], 2.2);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = '#6a4426';
        g.beginPath();
        g.roundRect(ax - 9 + i * 8, ay - 36 + r() * 8, 3.4, 9, 1.7);
        g.fill();
      }
      break;
    case 'lily':
      for (let i = 0; i < 3; i++) {
        const x = ax + (i - 1) * 13 + r() * 4;
        const y = ay - (i % 2) * 7 + r() * 3;
        g.fillStyle = 'rgba(8,20,24,0.25)';
        g.beginPath();
        g.ellipse(x + 1.5, y + 1.5, 9, 4.4, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = i % 2 ? '#4a8a48' : '#5f9e4e';
        g.beginPath();
        g.moveTo(x, y);
        g.ellipse(x, y, 9, 4.4, 0, 0.35, Math.PI * 2 - 0.1);
        g.fill();
      }
      if (v % 2) {
        for (let k = 0; k < 6; k++) {
          g.fillStyle = k % 2 ? '#f6c6dc' : '#fbe6ef';
          g.beginPath();
          g.ellipse(ax + (k - 2.5) * 1.7, ay - 6, 1.7, 4.5, (k - 2.5) * 0.28, 0, Math.PI * 2);
          g.fill();
        }
      }
      break;
    case 'shell':
      g.fillStyle = v % 2 ? '#f0d4c4' : '#fff2e2';
      g.beginPath();
      g.moveTo(ax, ay + 2);
      g.arc(ax, ay, 6, Math.PI, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(160,100,90,0.6)';
      g.lineWidth = 0.9;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(ax, ay + 2);
        g.lineTo(ax - 5 + i * 2.5, ay - 4 + Math.abs(i - 2) * 1.2);
        g.stroke();
      }
      break;
    case 'starfish':
      g.strokeStyle = '#e2784e';
      g.lineWidth = 3.6;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + v;
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(ax + Math.cos(a) * 7, ay + Math.sin(a) * 4);
        g.stroke();
      }
      break;
    case 'drift':
      g.strokeStyle = '#8a7a66';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(ax - 20, ay + 3);
      g.quadraticCurveTo(ax, ay - 6, ax + 20, ay - 1);
      g.stroke();
      g.strokeStyle = '#b8a88e';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ax - 19, ay + 1.5);
      g.quadraticCurveTo(ax, ay - 7.5, ax + 18, ay - 3);
      g.stroke();
      break;
    case 'icicle':
    case 'shardlet': {
      const ice = kind === 'icicle';
      shade(9, 0.12);
      for (let i = 0; i < 4; i++) {
        const x = ax + [-8, 7, -2, 3][i];
        const h = [9, 11, 19, 14][i] + r() * 4;
        g.fillStyle = ice ? '#8cc4e6' : '#d8b84e';
        g.beginPath();
        g.moveTo(x, ay - h);
        g.lineTo(x + 3.6, ay - 1);
        g.lineTo(x, ay + 1);
        g.closePath();
        g.fill();
        g.fillStyle = ice ? '#e8f8ff' : '#fff2b8';
        g.beginPath();
        g.moveTo(x, ay - h);
        g.lineTo(x - 3.4, ay - 2);
        g.lineTo(x, ay + 1);
        g.closePath();
        g.fill();
      }
      break;
    }
    case 'snowmound': {
      const gr = g.createLinearGradient(ax - 18, ay - 10, ax + 16, ay + 6);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(1, '#b4cbe2');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(ax - 22, ay + 4);
      g.quadraticCurveTo(ax - 12, ay - 11 - v, ax, ay - 7);
      g.quadraticCurveTo(ax + 14, ay - 10, ax + 23, ay + 4);
      g.quadraticCurveTo(ax, ay + 9, ax - 22, ay + 4);
      g.fill();
      break;
    }
    case 'ember':
      g.strokeStyle = 'rgba(30,16,14,0.8)';
      g.lineWidth = 4;
      for (const w of [4.4, 1.6]) {
        g.lineWidth = w;
        if (w < 2) g.strokeStyle = '#ff8a3a';
        g.beginPath();
        g.moveTo(ax - 18, ay - 3);
        g.lineTo(ax - 7, ay + 2);
        g.lineTo(ax + 3, ay - 5 + v);
        g.lineTo(ax + 17, ay + 2);
        g.moveTo(ax + 3, ay - 5 + v);
        g.lineTo(ax + 7, ay - 12);
        g.stroke();
      }
      break;
    case 'bones':
      // a half-buried skull and a long bone
      g.lineCap = 'round';
      for (const [col, w] of [['rgba(20,16,30,0.35)', 5], ['#cfc4aa', 3.2]] as const) {
        const d = w === 5 ? 1.5 : 0;
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(ax - 16 + d, ay + 2 + d);
        g.lineTo(ax + 1 + d, ay - 5 + d);
        g.stroke();
      }
      g.fillStyle = '#cfc4aa';
      for (const [x, y] of [[-17, 0.5], [-15.5, 4], [1, -7], [3, -4]]) {
        g.beginPath();
        g.arc(ax + x, ay + y, 2.1, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.ellipse(ax + 11, ay - 2, 6, 5.2, 0, 0, Math.PI * 2);
      g.rect(ax + 8, ay + 1, 6, 4);
      g.fill();
      g.fillStyle = 'rgba(40,30,40,0.8)';
      g.beginPath();
      g.ellipse(ax + 8.6, ay - 1.4, 1.5, 1.8, 0, 0, Math.PI * 2);
      g.ellipse(ax + 13.2, ay - 1.4, 1.5, 1.8, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'crop': {
      const col: RGB[] = v % 2 ? [[96, 150, 52], [126, 176, 66], [74, 120, 44]] : [[170, 150, 62], [204, 180, 84], [138, 122, 52]];
      shade(10, 0.18);
      blades(10, v % 2 ? 13 : 23, 15, col, 2.4);
      break;
    }
    case 'puddle':
      g.fillStyle = 'rgba(70,86,96,0.35)';
      g.beginPath();
      g.ellipse(ax, ay, 21, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(220,236,246,0.4)';
      g.beginPath();
      g.ellipse(ax - 3, ay - 1, 13, 3.6, 0, Math.PI * 1.05, Math.PI * 1.7);
      g.stroke();
      break;
    case 'roots':
      for (let i = 0; i < 4; i++) {
        g.strokeStyle = i % 2 ? '#5a4230' : '#46331f';
        g.lineWidth = 4 - i * 0.6;
        g.beginPath();
        g.moveTo(ax - 20 + r() * 6, ay - 4 + i * 3);
        g.quadraticCurveTo(ax - 4, ay - 12 + i * 6 + r() * 5, ax + 20 - r() * 6, ay - 3 + i * 2.5);
        g.stroke();
      }
      break;
    case 'cloud':
      // a flat bank of soft puffs, thick in the middle
      const [mid0, spread] = [0.4 + r() * 0.2, 0.7 + r() * 0.9];
      for (let i = 0; i < 34; i++) {
        const t = Math.max(0, Math.min(1, mid0 + ((r() + r() + r()) / 3 - 0.5) * spread));
        const x = 30 + t * 110;
        const mid = 1 - Math.abs(t - 0.5) * 2;
        const q = 13 + mid * 15 + r() * 5;
        const y = 58 - r() * mid * 18;
        const gr = g.createRadialGradient(x, y, 0, x, y, q);
        gr.addColorStop(0, 'rgba(255,255,255,0.2)');
        gr.addColorStop(0.5, 'rgba(255,255,255,0.11)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x - q, y - q, q * 2, q * 2);
      }
      break;
  }
  return { c, ax, ay };
}

/** Faceted stone with a lit upper-left side, standing on (x, y), half width q. */
export function boulder(g: G, x: number, y: number, q: number, col: RGB, r: () => number): void {
  g.fillStyle = 'rgba(16,16,28,0.26)';
  g.beginPath();
  g.ellipse(x + q * 0.4, y + q * 0.05, q * 1.2, q * 0.45, 0, 0, Math.PI * 2);
  g.fill();
  const hh = q * (1 + r() * 0.5);
  const tl: [number, number] = [x - q * (0.5 + r() * 0.15), y - hh * 0.85];
  const tr: [number, number] = [x + q * (0.35 + r() * 0.2), y - hh * (0.8 + r() * 0.15)];
  const l: [number, number] = [x - q, y - hh * 0.25];
  const rr: [number, number] = [x + q, y - hh * 0.3];
  const bl: [number, number] = [x - q * 0.55, y + q * 0.22];
  const br: [number, number] = [x + q * 0.6, y + q * 0.2];
  const m: [number, number] = [x + q * (0.05 + r() * 0.15), y - hh * (0.38 + r() * 0.1)];
  const poly = (pts: [number, number][], c: RGB): void => {
    g.beginPath();
    for (const p of pts) g.lineTo(p[0], p[1]);
    g.closePath();
    g.fillStyle = css(c);
    g.fill();
    g.strokeStyle = css(c);
    g.lineWidth = 0.7;
    g.stroke();
  };
  poly([tl, tr, m], lighter(col, 0.38));
  poly([tl, m, bl, l], lighter(col, 0.12));
  poly([m, tr, rr, br], darker(col, 0.36));
  poly([m, br, bl], darker(col, 0.16));
}
