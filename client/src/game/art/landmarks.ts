/**
 * Small solid things of the open world painted with the building kit (exteriorKit.ts), so they share light, scale and material
 * with the houses: lair entrances by theme, waystone, boss arena stones, docks, the reward chest, and the outdoor structures
 * tower, torch, spikes and chicken coop. Each picture is painted once and cached. Live bits (flames, runes, glow) are drawn by
 * the renderer on top.
 */
import type { BuildingState, BuildingType, LairTheme } from '../../../../shared/index';
import { canvasOf, css, darker, lighter } from '../groundArt';
import type { RGB } from '../zonePalette';
import { EXT_RES, Kit, blotches, rngOf, stones, type V3 } from './exteriorKit';
import { artImage, hasArt } from './images';

export interface LandmarkSprite {
  c: CanvasImageSource;
  /** Lit windows and lamps, drawn again over the night. */
  glow: HTMLCanvasElement | null;
  /** Size in view units; (ax, ay) = the north corner of the thing's own tile in the picture. */
  w: number;
  h: number;
  ax: number;
  ay: number;
}

const WOOD: RGB = [128, 88, 52];
const WOOD_DARK: RGB = [84, 58, 38];
const STONE: RGB = [138, 134, 130];
const ROCK: RGB = [116, 108, 100];
const IRON: RGB = [82, 86, 96];

const cache = new Map<string, LandmarkSprite>();

/** Paints a w × h tile scene once. (ox, oy) = where the thing's own tile corner lies in the scene. */
function get(key: string, w: number, h: number, zMax: number, ox: number, oy: number, paint: (k: Kit) => void): LandmarkSprite {
  const art = hasArt(`landmarks/${key}`) ? artImage(`landmarks/${key}`) : null;
  let sp = cache.get(art ? `i:${key}` : key);
  if (sp) return sp;
  let seed = 7;
  for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  if (art) {
    // an image file: as wide as the scene's diamond, bottom edge at its front corner
    const vw = (w + h) / 2;
    const vh = (vw * art.naturalHeight) / art.naturalWidth;
    sp = { c: art, glow: null, w: vw, h: vh, ax: h / 2 + (ox - oy) / 2, ay: vh * 0.98 - (w + h) / 4 + (ox + oy) / 4 };
  } else {
    const k = new Kit(w, h, zMax, seed);
    paint(k);
    sp = { c: k.c, glow: k.hasGlow ? k.glowC : null, w: k.c.width / EXT_RES, h: k.c.height / EXT_RES, ax: k.ax + (ox - oy) / 2, ay: k.ay + (ox + oy) / 4 };
  }
  cache.set(art ? `i:${key}` : key, sp);
  return sp;
}

// ---------------------------------------------------------------- shared shapes

/** A faceted rock: ring of side faces and a tilted top, mossy where it is flat. */
export function rock(k: Kit, x: number, y: number, r: number, z1: number, col: RGB, moss = true, squash = 1): void {
  const n = 7;
  const a0 = k.r() * 6;
  const lo: V3[] = [];
  const mid: V3[] = [];
  const hi: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (k.r() - 0.5) * 0.5) / n) * Math.PI * 2;
    const q = r * (0.88 + k.r() * 0.24);
    const [c, s] = [Math.cos(a), Math.sin(a) * squash];
    lo.push([x + c * q, y + s * q, 0]);
    mid.push([x + c * q * 0.92, y + s * q * 0.92, z1 * (0.45 + k.r() * 0.2)]);
    hi.push([x + c * q * 0.55, y + s * q * 0.55, z1 * (0.88 + k.r() * 0.14)]);
  }
  const tex = (c: RGB) => (w: number, h: number): void => {
    k.g.fillStyle = css(c);
    k.g.fillRect(-1, -1, w + 2, h + 2);
    blotches(k, 0, 0, w, h, c, 0.32, 5);
    for (let i = 0; i < 3; i++) {
      k.g.fillStyle = css(darker(c, 0.5), 0.3);
      k.g.fillRect(k.r() * w * 0.8, k.r() * h, w * (0.15 + k.r() * 0.3), 0.02);
    }
  };
  const band = (a: V3[], b: V3[]): void => {
    const order = [...Array(n).keys()].sort((p, q) => {
      const f = (i: number): number => a[i][0] + a[i][1] + a[(i + 1) % n][0] + a[(i + 1) % n][1];
      return f(p) - f(q);
    });
    for (const i of order) {
      const j = (i + 1) % n;
      // only faces that look at the camera (south-east half)
      if (a[i][0] + a[j][0] - 2 * x + a[i][1] + a[j][1] - 2 * y < -r * 0.6) continue;
      const c = darker(col, k.r() * 0.12);
      k.face([a[j], a[i], b[i], b[j]], tex(c));
    }
  };
  band(lo, mid);
  band(mid, hi);
  k.face([...hi].reverse(), (w, h) => {
    tex(lighter(col, 0.12))(w, h);
    if (moss) blotches(k, 0, 0, w, h, [92, 128, 58], 0.8, 9);
  });
}

type Paint = (g: CanvasRenderingContext2D) => void;
/** A dark way in on the south plane: arch or square, red at the depth when `active`. */
export function hole(k: Kit, x: number, y: number, w: number, h: number, arch: boolean, active: boolean, z = 0): void {
  k.south(x, y, z);
  const path: Paint = (g) => {
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(-w / 2, arch ? h * 0.55 : h);
    if (arch) g.bezierCurveTo(-w / 2, h * 1.02, w / 2, h * 1.02, w / 2, h * 0.55);
    else g.lineTo(w / 2, h);
    g.lineTo(w / 2, 0);
    g.closePath();
  };
  const g = k.g;
  path(g);
  g.fillStyle = '#0b090d';
  g.fill();
  if (active) {
    for (const q of [g, k.glow]) {
      const gr = q.createRadialGradient(0, h * 0.12, 0, 0, h * 0.2, h * 0.95);
      gr.addColorStop(0, 'rgba(255,84,44,0.85)');
      gr.addColorStop(0.5, 'rgba(170,24,20,0.5)');
      gr.addColorStop(1, 'rgba(60,6,10,0)');
      path(q);
      q.fillStyle = gr;
      q.fill();
    }
    k.hasGlow = true;
  }
}

/** A lit lantern: warm by day, bright on the glow layer. */
export function lantern(k: Kit, x: number, y: number, z: number, rgb = '255,205,110'): void {
  k.box(x - 0.06, y - 0.06, x + 0.06, y + 0.06, z, z + 0.16, IRON);
  k.screen();
  const X = k.px(x + 0.03, y + 0.03);
  const Y = k.py(x + 0.03, y + 0.03, z + 0.08);
  for (const g of [k.g, k.glow]) {
    g.fillStyle = `rgb(${rgb})`;
    g.fillRect(X - 4.5, Y - 5, 9, 9);
  }
  k.hasGlow = true;
}

export const post = (k: Kit, x: number, y: number, z1: number, col = WOOD, t = 0.07, z0 = 0): void => k.box(x - t, y - t, x + t, y + t, z0, z1, col);

export function skull(k: Kit, x: number, y: number, z: number): void {
  k.facing(x, y, z);
  const g = k.g;
  g.fillStyle = '#e6dcc4';
  g.beginPath();
  g.ellipse(0, 0.13, 0.11, 0.1, 0, 0, 7);
  g.fill();
  g.fillRect(-0.06, 0, 0.12, 0.08);
  g.fillStyle = '#1a1416';
  g.beginPath();
  g.ellipse(-0.045, 0.12, 0.03, 0.035, 0, 0, 7);
  g.ellipse(0.045, 0.12, 0.03, 0.035, 0, 0, 7);
  g.fill();
}

// ---------------------------------------------------------------- lair entrances (scene 3 × 3, own tile in the middle)

const LAIRS: Record<LairTheme, (k: Kit, active: boolean) => void> = {
  cave(k, on) {
    rock(k, 0.75, 0.85, 0.62, 1.15, ROCK);
    rock(k, 1.5, 0.75, 0.85, 1.85, ROCK);
    rock(k, 2.25, 0.95, 0.6, 1.2, ROCK);
    // the front of the mound around the mouth
    k.face([[0.72, 1.78, 0], [2.3, 1.78, 0], [2.02, 1.5, 1.32], [1.5, 1.42, 1.62], [0.98, 1.5, 1.28]], (w, h) => {
      stones(k, w, h, ROCK, 0.42);
      blotches(k, 0, 0, w, h, ROCK, 0.35, 8);
      blotches(k, 0, h * 0.7, w, h * 0.3, [92, 128, 58], 0.8, 8);
    });
    hole(k, 1.5, 1.79, 0.98, 1.05, true, on);
    // teeth of stone
    k.south(1.5, 1.8);
    for (const [x, l] of [[-0.28, 0.2], [-0.1, 0.13], [0.1, 0.2], [0.27, 0.14]] as const) {
      k.g.fillStyle = '#8c8276';
      k.g.beginPath();
      k.g.moveTo(x - 0.06, 0.98 - Math.abs(x) * 0.35);
      k.g.lineTo(x + 0.06, 0.98 - Math.abs(x) * 0.35);
      k.g.lineTo(x, 0.88 - l);
      k.g.fill();
    }
    rock(k, 0.72, 1.95, 0.24, 0.34, ROCK);
    rock(k, 2.34, 1.98, 0.28, 0.42, ROCK);
    if (on) {
      skull(k, 0.98, 2.15, 0);
      skull(k, 2.12, 2.3, 0);
    }
  },
  mine(k, on) {
    rock(k, 0.7, 0.85, 0.66, 1.2, ROCK);
    rock(k, 1.5, 0.7, 0.9, 1.75, ROCK);
    rock(k, 2.3, 0.9, 0.62, 1.15, ROCK);
    k.face([[0.72, 1.62, 0], [2.3, 1.62, 0], [2.1, 1.42, 1.3], [1.5, 1.36, 1.52], [0.92, 1.42, 1.26]], (w, h) => {
      stones(k, w, h, darker(ROCK, 0.08), 0.4);
      blotches(k, 0, h * 0.7, w, h * 0.3, [92, 128, 58], 0.7, 7);
    });
    hole(k, 1.5, 1.64, 0.92, 1.1, false, on);
    // rails out of the tunnel
    k.flat(0.02);
    const g = k.g;
    for (let i = 0; i < 6; i++) {
      g.fillStyle = css(darker(WOOD_DARK, i % 2 ? 0.1 : 0));
      g.fillRect(1.14, 1.68 + i * 0.2, 0.72, 0.09);
    }
    g.fillStyle = '#a4a8b0';
    g.fillRect(1.24, 1.62, 0.05, 1.22);
    g.fillRect(1.7, 1.62, 0.05, 1.22);
    // timber frame
    post(k, 0.98, 1.74, 1.18, WOOD, 0.09);
    post(k, 2.02, 1.74, 1.18, WOOD, 0.09);
    k.box(0.78, 1.64, 2.22, 1.84, 1.16, 1.36, WOOD);
    lantern(k, 1.5, 1.9, 0.98, on ? '255,120,70' : '255,205,110');
    // ore cart
    k.box(2.3, 1.95, 2.75, 2.3, 0.1, 0.42, IRON);
    k.poly([[2.34, 1.99, 0.43], [2.71, 1.99, 0.43], [2.71, 2.26, 0.43], [2.34, 2.26, 0.43]], '#3a3436');
    for (let i = 0; i < 7; i++) k.poly(diamond(2.42 + k.r() * 0.22, 2.05 + k.r() * 0.14, 0.45 + k.r() * 0.05, 0.07), k.r() > 0.5 ? '#c08a5a' : '#8f8a88');
    k.cyl(2.4, 2.32, 0.07, 0.02, 0.1, [50, 50, 56]);
    k.cyl(2.66, 2.32, 0.07, 0.02, 0.1, [50, 50, 56]);
  },
  factory(k, on) {
    k.walls(0.45, 0.55, 2.4, 1.75, 0, 1.55, 'metal', [134, 138, 142], IRON);
    hole(k, 1.4, 1.76, 1.05, 1.15, false, on);
    // half-open shutter with hazard stripes
    k.south(1.4, 1.77);
    const g = k.g;
    g.fillStyle = '#9a9ca0';
    g.fillRect(-0.525, 0.68, 1.05, 0.5);
    g.fillStyle = 'rgba(20,22,40,0.4)';
    for (let i = 0; i < 5; i++) g.fillRect(-0.525, 0.72 + i * 0.09, 1.05, 0.018);
    g.save();
    g.beginPath();
    g.rect(-0.525, 0.62, 1.05, 0.1);
    g.clip();
    g.fillStyle = '#e2b330';
    g.fillRect(-0.525, 0.62, 1.05, 0.1);
    g.fillStyle = '#23211f';
    for (let i = -6; i < 7; i++) {
      g.beginPath();
      g.moveTo(i * 0.14, 0.62);
      g.lineTo(i * 0.14 + 0.07, 0.62);
      g.lineTo(i * 0.14 + 0.15, 0.72);
      g.lineTo(i * 0.14 + 0.08, 0.72);
      g.fill();
    }
    g.restore();
    k.flatRoof(0.45, 0.55, 2.4, 1.75, 1.55, 0.12, [104, 104, 108], [120, 122, 126]);
    k.cyl(0.95, 0.95, 0.16, 1.55, 2.3, [140, 104, 80], { bands: [[1.8, IRON], [2.15, IRON]], top: [30, 28, 30] });
    k.cyl(1.95, 0.95, 0.24, 1.6, 1.85, [128, 130, 134], { top: [70, 72, 78] });
    k.cyl(2.62, 1.75, 0.17, 0, 0.42, [70, 120, 74], { bands: [[0.12, IRON], [0.3, IRON]] });
    k.cyl(2.45, 2.05, 0.17, 0, 0.42, [176, 74, 44], { bands: [[0.12, IRON], [0.3, IRON]] });
  },
  hospital(k, on) {
    stairs(k, [206, 204, 198], on);
    post(k, 0.62, 0.62, 1.55, [196, 198, 202], 0.04);
    k.box(0.3, 0.6, 0.94, 0.66, 1.05, 1.62, [240, 238, 232]);
    k.south(0.62, 0.665, 1.08);
    k.g.fillStyle = '#d23a34';
    k.g.fillRect(-0.06, 0.08, 0.12, 0.38);
    k.g.fillRect(-0.19, 0.21, 0.38, 0.12);
  },
  sewer(k, on) {
    k.cyl(1.5, 1.5, 0.78, 0, 0.16, STONE, { stones: true, top: [120, 116, 112] });
    k.screen();
    const X = k.px(1.5, 1.5);
    const Y = k.py(1.5, 1.5, 0.16);
    const R = 0.56 * 0.7071 * EXT_RES;
    for (const g of on ? [k.g, k.glow] : [k.g]) {
      const gr = g.createRadialGradient(X, Y + R * 0.3, 0, X, Y, R);
      gr.addColorStop(0, on ? '#c02c1c' : '#1a201a');
      gr.addColorStop(1, '#0c0a0e');
      g.beginPath();
      g.ellipse(X, Y, R, R / 2, 0, 0, 7);
      g.fillStyle = g === k.g ? gr : on ? 'rgba(220,50,30,0.8)' : gr;
      g.fill();
    }
    k.hasGlow = on;
    // the ladder and slime over the rim
    k.g.strokeStyle = '#8c9098';
    k.g.lineWidth = 3;
    k.g.beginPath();
    k.g.moveTo(X - 13, Y - 16);
    k.g.lineTo(X - 13, Y - 34);
    k.g.moveTo(X + 3, Y - 18);
    k.g.lineTo(X + 3, Y - 36);
    k.g.moveTo(X - 13, Y - 26);
    k.g.lineTo(X + 3, Y - 28);
    k.g.stroke();
    k.g.fillStyle = 'rgba(112,164,64,0.8)';
    k.g.beginPath();
    k.g.moveTo(X + 6, Y + R * 0.46);
    k.g.bezierCurveTo(X + 8, Y + 44, X + 16, Y + 48, X + 17, Y + 30);
    k.g.bezierCurveTo(X + 20, Y + 52, X + 30, Y + 46, X + 30, Y + R * 0.4);
    k.g.fill();
    // the grate leaning beside
    k.cyl(2.42, 1.72, 0.46, 0, 0.06, IRON, { top: [98, 102, 112] });
    k.flat(0.065);
    k.g.fillStyle = 'rgba(16,16,24,0.75)';
    for (let i = -2; i <= 2; i++) k.g.fillRect(2.42 + i * 0.15 - 0.03, 1.72 - Math.sqrt(0.16 - (i * 0.15) ** 2), 0.06, Math.sqrt(0.16 - (i * 0.15) ** 2) * 2);
  },
  ruin(k, on) {
    k.flat(0.01);
    k.g.fillStyle = 'rgba(120,112,100,0.55)';
    k.g.beginPath();
    k.g.ellipse(1.5, 1.6, 1.1, 0.8, 0, 0, 7);
    k.g.fill();
    k.box(0.5, 0.9, 2.5, 1.5, 0, 0.16, STONE, (w, h) => stones(k, w, h, STONE, 0.3));
    k.walls(0.62, 1.0, 1.0, 1.4, 0.16, 1.9, 'stone', STONE, STONE, false);
    k.walls(2.0, 1.0, 2.38, 1.4, 0.16, 1.5, 'stone', STONE, STONE, false);
    k.poly([[0.62, 1.0, 1.9], [1.0, 1.0, 1.9], [1.0, 1.4, 1.9], [0.62, 1.4, 1.9]], css(lighter(STONE, 0.2)));
    // the hole and the broken arch over it
    k.south(1.5, 1.2, 0.16);
    k.g.fillStyle = '#0d0b10';
    k.g.fillRect(-0.5, 0, 1, 1.25);
    hole(k, 1.5, 1.38, 1.02, 1.3, true, on, 0.16);
    k.face([[1.0, 1.4, 1.2], [2.0, 1.4, 1.2], [2.38, 1.4, 1.5], [2.1, 1.4, 1.72], [1.72, 1.4, 1.7], [1.5, 1.4, 1.95], [0.62, 1.4, 1.95]], (w, h) => stones(k, w, h, STONE, 0.24));
    k.south(1.5, 1.41, 0);
    k.g.fillStyle = '#0d0b10';
    k.g.beginPath();
    k.g.ellipse(0, 1.12, 0.5, 0.3, 0, 0, 7);
    k.g.fill();
    k.poly([[0.62, 1.0, 1.95], [1.5, 1.0, 1.95], [1.5, 1.4, 1.95], [0.62, 1.4, 1.95]], css(lighter(STONE, 0.22)));
    k.south(0.62, 1.41);
    for (let i = 0; i < 26; i++) {
      k.g.fillStyle = css(k.r() > 0.5 ? [84, 122, 52] : [108, 148, 66], 0.9);
      const v = 1.92 - k.r() * k.r() * 1.2;
      k.g.beginPath();
      k.g.ellipse(k.r() * 0.36, v, 0.06, 0.045, k.r() * 3, 0, 7);
      k.g.fill();
    }
    rock(k, 0.5, 2.0, 0.22, 0.26, STONE, false);
    rock(k, 2.45, 1.95, 0.3, 0.34, STONE, false);
    k.cyl(2.2, 2.35, 0.2, 0, 0.3, STONE, { stones: true });
  },
  nest(k, on) {
    const flesh: RGB = [104, 62, 58];
    for (const [x, y, r, z] of [[0.75, 0.95, 0.6, 0.62], [1.6, 0.7, 0.7, 0.8], [2.3, 1.05, 0.55, 0.55]] as const) rock(k, x, y, r, z, flesh, false);
    k.cyl(1.5, 1.5, 0.95, 0, 0.2, flesh, { r1: 0.82, top: [122, 74, 66] });
    k.screen();
    const X = k.px(1.5, 1.5);
    const Y = k.py(1.5, 1.5, 0.2);
    const R = 0.6 * 0.7071 * EXT_RES;
    k.g.beginPath();
    k.g.ellipse(X, Y, R, R / 2, 0, 0, 7);
    k.g.fillStyle = '#120809';
    k.g.fill();
    if (on) {
      for (const g of [k.g, k.glow]) {
        const gr = g.createRadialGradient(X, Y + 4, 0, X, Y, R);
        gr.addColorStop(0, 'rgba(255,90,60,0.9)');
        gr.addColorStop(1, 'rgba(120,10,16,0.15)');
        g.beginPath();
        g.ellipse(X, Y, R, R / 2, 0, 0, 7);
        g.fillStyle = gr;
        g.fill();
      }
      k.hasGlow = true;
    }
    // ribs closing over the pit, far ones first
    const rib = (a: number): void => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const g = k.g;
      k.screen();
      const p = (f: number, z: number): [number, number] => [k.px(1.5 + c * f, 1.5 + s * f), k.py(1.5 + c * f, 1.5 + s * f, z)];
      const [p0, p1, p2] = [p(0.86, 0.1), p(1.02, 1.05), p(0.22, 1.15)];
      for (const [col, w] of [['#6e5a4a', 11], ['#e2d6bc', 7.5], ['#fbf4e0', 2.5]] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(...p0);
        g.quadraticCurveTo(...p1, ...p2);
        g.stroke();
      }
      g.lineCap = 'butt';
    };
    for (const a of [-2.6, -1.9, 2.7, -1.2, 2, -0.5, 1.2, 0.35]) rib(a);
    // eggs
    for (const [x, y, q] of [[0.6, 1.95, 0.17], [0.88, 2.2, 0.14], [2.4, 1.9, 0.18], [2.2, 2.25, 0.13]] as const) {
      k.facing(x, y);
      const gr = k.g.createRadialGradient(-q * 0.35, q * 1.5, 0, 0, q, q * 1.5);
      gr.addColorStop(0, '#f4ead0');
      gr.addColorStop(0.55, '#c9a98c');
      gr.addColorStop(1, '#6e4440');
      k.g.fillStyle = gr;
      k.g.beginPath();
      k.g.ellipse(0, q * 1.05, q * 0.8, q * 1.1, 0, 0, 7);
      k.g.fill();
    }
  },
  subway(k, on) {
    stairs(k, [150, 150, 154], on);
    post(k, 0.6, 0.6, 1.7, IRON, 0.045);
    k.box(0.32, 0.58, 0.9, 0.65, 1.2, 1.75, [196, 52, 40]);
    k.south(0.61, 0.655, 1.22);
    k.g.save();
    k.g.scale(1, -1);
    k.g.fillStyle = '#fff';
    k.g.font = '800 0.42px "Segoe UI", sans-serif';
    k.g.textAlign = 'center';
    k.g.fillText('M', 0, -0.12);
    k.g.restore();
  },
};

export const diamond = (x: number, y: number, z: number, r: number): V3[] => [[x - r, y, z], [x, y - r, z], [x + r, y, z], [x, y + r, z]];

/** Stairs going down to the north between low walls with a rail. */
function stairs(k: Kit, col: RGB, on: boolean): void {
  const [x0, x1, y0, y1] = [0.75, 2.25, 0.6, 2.1];
  k.box(x0 - 0.16, y0 - 0.16, x1 + 0.16, y0, 0, 0.62, col, (w, h) => blotches(k, 0, 0, w, h, col, 0.2, 4));
  k.box(x0 - 0.16, y0, x0, y1, 0, 0.62, col);
  // the shaft: a hole in the ground, steps fading into the dark (seen from above, sinking northwards)
  k.flat(0.01);
  const g = k.g;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = y1 - ((i + 1) * (y1 - y0)) / n;
    const d = i / (n - 1);
    g.fillStyle = css(darker(col, 0.15 + d * 0.8));
    g.fillRect(x0, a, x1 - x0, (y1 - y0) / n);
    g.fillStyle = css(lighter(col, 0.3), 0.6 * (1 - d));
    g.fillRect(x0, a + (y1 - y0) / n - 0.035, x1 - x0, 0.035);
  }
  const sh = g.createLinearGradient(x0, 0, x0 + 0.6, 0);
  sh.addColorStop(0, 'rgba(10,8,20,0.6)');
  sh.addColorStop(1, 'rgba(10,8,20,0)');
  g.fillStyle = sh;
  g.fillRect(x0, y0, 0.6, y1 - y0);
  if (on) {
    for (const q of [g, k.glow]) {
      const gr = q.createRadialGradient(1.5, y0, 0, 1.5, y0, 1.25);
      gr.addColorStop(0, 'rgba(255,70,40,0.8)');
      gr.addColorStop(1, 'rgba(160,16,16,0)');
      q.fillStyle = gr;
      q.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    k.hasGlow = true;
  }
  k.box(x1, y0, x1 + 0.16, y1, 0, 0.62, col, (w, h) => blotches(k, 0, 0, w, h, col, 0.25, 5));
  // rails
  for (const x of [x0 - 0.08, x1 + 0.08]) {
    for (const y of [y0, (y0 + y1) / 2, y1 - 0.06]) k.line([x, y, 0.62], [x, y, 0.95], css(IRON), 0.035);
    k.line([x, y0, 0.95], [x, y1 - 0.06, 0.95], css(lighter(IRON, 0.25)), 0.045);
  }
}

export function lairSprite(theme: LairTheme, active: boolean): LandmarkSprite {
  return get(`lair_${theme}${active ? '' : '_cleared'}`, 3, 3, 2.6, 1, 1, (k) => LAIRS[theme](k, active));
}

// ---------------------------------------------------------------- places

export function waystoneSprite(on: boolean): LandmarkSprite {
  return get(on ? 'waystone_on' : 'waystone', 2, 2, 3.2, 0.5, 0.5, (k) => {
    const c: RGB = [132, 130, 138];
    k.cyl(1, 1, 0.86, 0, 0.14, c, { stones: true, top: [146, 144, 150] });
    k.cyl(1, 1, 0.62, 0.14, 0.3, c, { stones: true, top: [156, 154, 160] });
    k.screen();
    // a ring of runes on the step
    for (const g of on ? [k.g, k.glow] : [k.g]) {
      g.strokeStyle = on ? 'rgba(120,210,255,0.9)' : 'rgba(70,70,86,0.8)';
      g.lineWidth = 2.4;
      g.setLineDash([7, 5]);
      g.beginPath();
      g.ellipse(k.px(1, 1), k.py(1, 1, 0.3), 0.5 * 0.7071 * EXT_RES, 0.25 * 0.7071 * EXT_RES, 0, 0, 7);
      g.stroke();
      g.setLineDash([]);
    }
    // the tapered pillar
    const [a, b] = [0.29, 0.2];
    const z0 = 0.3;
    const z1 = 2.35;
    const tip: V3 = [1, 1, 2.8];
    const paint = (w: number, h: number): void => {
      k.g.fillStyle = css(c);
      k.g.fillRect(0, 0, w, h);
      blotches(k, 0, 0, w, h, c, 0.3, 9);
      blotches(k, 0, 0, w, h * 0.35, [92, 124, 66], 0.55, 6);
      for (let i = 0; i < 7; i++) {
        k.g.fillStyle = css(darker(c, 0.6), 0.35);
        k.g.fillRect(k.r() * w, k.r() * h, 0.05 + k.r() * 0.16, 0.014);
      }
      const rune = (g: CanvasRenderingContext2D, col: string, lw: number): void => {
        g.strokeStyle = col;
        g.lineWidth = lw;
        for (let i = 0; i < 4; i++) {
          const y = 0.34 + i * 0.44;
          const m = w / 2;
          g.beginPath();
          if (i % 2) {
            g.moveTo(m - 0.1, y);
            g.lineTo(m, y + 0.13);
            g.lineTo(m + 0.1, y);
            g.moveTo(m, y + 0.13);
            g.lineTo(m, y - 0.1);
          } else {
            g.moveTo(m, y - 0.12);
            g.lineTo(m + 0.09, y);
            g.lineTo(m, y + 0.12);
            g.lineTo(m - 0.09, y);
            g.closePath();
          }
          g.stroke();
        }
      };
      rune(k.g, 'rgba(26,24,44,0.65)', 0.075);
      rune(k.g, on ? '#8fe0ff' : '#5d5c6c', 0.035);
      if (on) rune(k.glow, '#a8e8ff', 0.045);
    };
    const E: V3[] = [[1 + a, 1 + a, z0], [1 + a, 1 - a, z0], [1 + b, 1 - b, z1], [1 + b, 1 + b, z1]];
    const S: V3[] = [[1 - a, 1 + a, z0], [1 + a, 1 + a, z0], [1 + b, 1 + b, z1], [1 - b, 1 + b, z1]];
    k.face(E, paint);
    k.face(S, paint);
    const cap = (w: number, h: number): void => {
      k.g.fillStyle = css(lighter(c, 0.12));
      k.g.fillRect(0, 0, w, h);
    };
    k.face([[1 + b, 1 + b, z1], [1 + b, 1 - b, z1], tip], cap);
    k.face([[1 - b, 1 + b, z1], [1 + b, 1 + b, z1], tip], cap);
    k.line([1 + a, 1 + a, z0], [1 + b, 1 + b, z1], css(lighter(c, 0.45), 0.7), 0.014);
    if (on) k.hasGlow = true;
  });
}

/** Standing stones around the lair of a zone boss (v 0–2) and its banner (v 3). */
export function arenaSprite(v: number, active: boolean): LandmarkSprite {
  if (v === 3)
    return get(active ? 'arena_banner' : 'arena_banner_old', 1, 1, 3.1, 0, 0, (k) => {
      rock(k, 0.5, 0.5, 0.32, 0.3, [84, 78, 78], false);
      post(k, 0.5, 0.5, 2.7, WOOD_DARK, 0.045);
      k.box(0.12, 0.46, 0.95, 0.54, 2.36, 2.43, WOOD_DARK);
      k.south(0.5, 0.55, 0);
      const g = k.g;
      const red: RGB = active ? [168, 34, 30] : [112, 98, 90];
      g.fillStyle = css(red);
      g.beginPath();
      g.moveTo(-0.34, 2.38);
      g.lineTo(0.4, 2.38);
      g.lineTo(0.4, 1.32);
      g.lineTo(0.2, 1.46);
      g.lineTo(0.03, 1.2);
      g.lineTo(-0.14, 1.44);
      g.lineTo(-0.34, 1.3);
      g.fill();
      g.fillStyle = 'rgba(20,8,24,0.28)';
      g.fillRect(-0.2, 1.4, 0.07, 0.98);
      g.fillRect(0.2, 1.46, 0.06, 0.92);
      g.fillStyle = active ? '#f2c84a' : '#8c8478';
      // crown
      g.beginPath();
      for (const [x, y] of [[-0.16, 1.74], [0.22, 1.74], [0.27, 2.06], [0.13, 1.92], [0.03, 2.12], [-0.07, 1.92], [-0.21, 2.06]]) g.lineTo(x, y);
      g.fill();
      skull(k, 0.5, 0.62, 2.45);
    });
  return get(`arena_stone_${v}`, 1, 1, 2.2, 0, 0, (k) => {
    const c: RGB = [92, 88, 94];
    const h = [1.55, 1.1, 1.85][v];
    const [a, b] = [0.24, 0.17];
    const lean = [0.05, -0.08, 0.02][v];
    const t = (dx: number, dy: number, q: number, z: number): V3 => [0.5 + dx * q + lean * z, 0.5 + dy * q * 0.8, z];
    const paint = (w: number, hh: number): void => {
      k.g.fillStyle = css(c);
      k.g.fillRect(-1, -1, w + 2, hh + 2);
      blotches(k, 0, 0, w, hh, c, 0.4, 7);
      blotches(k, 0, 0, w, 0.5, [80, 108, 58], 0.6, 5);
      k.g.strokeStyle = 'rgba(180,40,34,0.75)';
      k.g.lineWidth = 0.035;
      k.g.beginPath();
      k.g.arc(w / 2, hh * 0.6, 0.09, 0, 5);
      k.g.moveTo(w / 2, hh * 0.6 + 0.16);
      k.g.lineTo(w / 2, hh * 0.6 - 0.16);
      k.g.stroke();
    };
    k.face([t(1, 1, a, 0), t(1, -1, a, 0), t(1, -1, b, h * 0.94), t(1, 1, b, h)], paint);
    k.face([t(-1, 1, a, 0), t(1, 1, a, 0), t(1, 1, b, h), t(-1, 1, b, h * 0.9)], paint);
    k.poly([t(-1, 1, b, h * 0.9), t(1, 1, b, h), t(1, -1, b, h * 0.94), t(-1, -1, b, h * 0.86)], css(lighter(c, 0.25)));
    rock(k, 0.3, 0.78, 0.12, 0.13, c, false);
  });
}

/** Plank pier of n tiles running from its own tile toward dir, with a moored rowing boat; lies on the water. */
export function dockSprite(dir: 'E' | 'W' | 'S' | 'N', n: number): LandmarkSprite {
  const along = dir === 'E' || dir === 'W';
  const w = along ? n : 2.2;
  const h = along ? 2.2 : n;
  const ox = dir === 'W' ? n - 1 : along ? 0 : 0.2;
  const oy = dir === 'N' ? n - 1 : along ? 0.2 : 0;
  return get(`dock_${dir}${n}`, w, h, 1.6, ox, oy, (k) => {
    const [a, b] = [0.2, 1.2];
    const P = (u: number, v: number, z: number): V3 => (along ? [u, v, z] : [v, u, z]);
    const z = 0.16;
    // posts at the far side, deck, posts at the near side
    const posts = (v: number): void => {
      for (let u = 0.3; u < n; u += 1.15) {
        const [x, y] = P(u, v, 0);
        k.cyl(x, y, 0.07, -0.12, 0.42, WOOD_DARK, { top: [150, 112, 72] });
      }
    };
    posts(a - 0.02);
    const [p0, p1] = [P(0, a, 0), P(n, b, 0)];
    k.box(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), 0.04, z, WOOD_DARK);
    k.flat(z + 0.005);
    for (let u = 0; u < n - 0.05; u += 0.2) {
      const c = k.r() > 0.5 ? lighter(WOOD, k.r() * 0.2) : darker(WOOD, k.r() * 0.18);
      k.g.fillStyle = css(c);
      const over = (k.r() - 0.5) * 0.08;
      if (along) k.g.fillRect(u + 0.012, a - over, 0.176, b - a + over * 2);
      else k.g.fillRect(a - over, u + 0.012, b - a + over * 2, 0.176);
      k.g.fillStyle = css(darker(c, 0.5), 0.5);
      for (const v of [a + 0.12, b - 0.14]) {
        if (along) k.g.fillRect(u + 0.08, v, 0.03, 0.03);
        else k.g.fillRect(v, u + 0.08, 0.03, 0.03);
      }
    }
    // rowing boat at the near side
    const m = n * 0.55;
    const hull = (z0: number, q: number): V3[] => [[-0.85, 0], [-0.55, -0.27], [0.4, -0.27], [0.8, -0.16], [0.8, 0.16], [0.4, 0.27], [-0.55, 0.27]].map(([u, v]) => P(m + u * q, 1.62 + v * q, z0));
    k.poly(hull(0, 1.02), css(darker(WOOD_DARK, 0.25)));
    k.poly(hull(0.1, 1.05), css([120, 60, 44]));
    k.poly(hull(0.16, 1.05), css(lighter(WOOD, 0.15)));
    k.poly(hull(0.13, 0.9), css(darker(WOOD_DARK, 0.15)));
    for (const u of [-0.3, 0.25]) k.poly([P(m + u - 0.08, 1.4, 0.16), P(m + u + 0.08, 1.4, 0.16), P(m + u + 0.08, 1.84, 0.16), P(m + u - 0.08, 1.84, 0.16)], css(lighter(WOOD, 0.05)));
    k.line(P(m - 0.6, 1.4, 0.2), P(m + 0.5, 1.8, 0.24), css(lighter(WOOD, 0.35)), 0.04);
    posts(b + 0.02);
    // lantern post at the head of the pier
    const [lx, ly] = P(dir === 'W' || dir === 'N' ? 0.3 : n - 0.3, b - 0.1, 0);
    post(k, lx, ly, 1.25, WOOD_DARK, 0.04, z);
    lantern(k, lx, ly, 1.25);
  });
}

export function rewardChestSprite(full: boolean): LandmarkSprite {
  return get(full ? 'reward_chest' : 'reward_chest_done', 1, 1, 1.2, 0, 0, (k) => {
    const c: RGB = full ? [150, 92, 44] : [112, 96, 80];
    const band: RGB = full ? [232, 184, 64] : [130, 124, 116];
    const tex = (w: number, h: number): void => {
      k.g.fillStyle = css(darker(c, 0.4), 0.5);
      for (let y = 0.1; y < h; y += 0.1) k.g.fillRect(0, y, w, 0.012);
      k.g.fillStyle = css(band);
      for (const x of [0.03, w / 2 - 0.035, w - 0.1]) k.g.fillRect(x, 0, 0.07, h);
    };
    k.box(0.16, 0.26, 0.86, 0.72, 0, 0.32, c, tex);
    k.face([[0.86, 0.72, 0.32], [0.86, 0.26, 0.32], [0.86, 0.36, 0.52], [0.86, 0.62, 0.52]], (w, h) => {
      k.g.fillStyle = css(c);
      k.g.fillRect(0, 0, w, h);
    });
    k.face([[0.16, 0.72, 0.32], [0.86, 0.72, 0.32], [0.86, 0.62, 0.52], [0.16, 0.62, 0.52]], (w, h) => {
      k.g.fillStyle = css(lighter(c, 0.1));
      k.g.fillRect(0, 0, w, h);
      tex(w, h);
    });
    k.poly([[0.16, 0.36, 0.52], [0.86, 0.36, 0.52], [0.86, 0.62, 0.52], [0.16, 0.62, 0.52]], css(lighter(c, 0.24)));
    k.south(0.51, 0.73, 0.24);
    k.g.fillStyle = css(lighter(band, 0.2));
    k.g.fillRect(-0.07, 0, 0.14, 0.16);
    k.g.fillStyle = '#2a1c10';
    k.g.fillRect(-0.02, 0.04, 0.04, 0.07);
  });
}

// ---------------------------------------------------------------- outdoor structures of players (one tile)

/** Height of the live flame above the ground, tiles. */
export const FLAME_Z = { torch: 1.22, tower: 2.36 } as const;

export function towerSprite(): LandmarkSprite {
  return get('tower', 1, 1, 4.6, 0, 0, (k) => {
    k.walls(0.06, 0.06, 0.94, 0.94, 0, 0.75, 'stone', STONE, STONE, false);
    k.poly([[0.06, 0.06, 0.75], [0.94, 0.06, 0.75], [0.94, 0.94, 0.75], [0.06, 0.94, 0.75]], css(lighter(STONE, 0.18)));
    k.walls(0.14, 0.14, 0.86, 0.86, 0.75, 2.0, 'plank', WOOD, WOOD_DARK);
    // arrow slits
    for (const s of ['south', 'east'] as const) {
      if (s === 'south') k.south(0.5, 0.865, 1.2);
      else k.east(0.865, 0.5, 1.2);
      k.g.fillStyle = '#15100f';
      k.g.fillRect(-0.04, 0, 0.08, 0.36);
      k.g.fillRect(-0.1, 0.14, 0.2, 0.07);
    }
    // platform with a rail and the roof on four posts
    k.box(-0.06, -0.06, 1.06, 1.06, 2.0, 2.12, WOOD_DARK);
    for (const [x, y] of [[0.04, 0.04], [0.96, 0.04], [0.04, 0.96]]) post(k, x, y, 3.5, WOOD_DARK, 0.045, 2.12);
    k.box(-0.04, -0.04, 1.04, 0.03, 2.12, 2.34, WOOD);
    k.box(-0.04, -0.04, 0.03, 1.04, 2.12, 2.34, WOOD);
    k.cyl(0.5, 0.5, 0.17, 2.12, 2.4, IRON, { r1: 0.24, top: [255, 150, 60] });
    k.box(0.97, -0.04, 1.04, 1.04, 2.12, 2.34, WOOD);
    k.box(-0.04, 0.97, 1.04, 1.04, 2.12, 2.34, WOOD);
    post(k, 0.96, 0.96, 3.5, WOOD_DARK, 0.045, 2.12);
    k.hip(0.02, 0.02, 0.98, 0.98, 3.5, 0.6, 'shingle', [138, 66, 50], WOOD_DARK, 0.12);
  });
}

export function torchSprite(): LandmarkSprite {
  return get('torch', 1, 1, 1.6, 0, 0, (k) => {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      k.poly(diamond(0.5 + Math.cos(a) * 0.13, 0.5 + Math.sin(a) * 0.13, 0.05, 0.08), css(lighter(STONE, (i % 3) * 0.1 - 0.05)));
    }
    post(k, 0.5, 0.5, 1.05, WOOD, 0.045);
    k.cyl(0.5, 0.5, 0.09, 1.0, 1.2, IRON, { r1: 0.15, top: [255, 140, 50], bands: [[1.1, [150, 150, 160]]] });
  });
}

export function spikesSprite(): LandmarkSprite {
  return get('spikes', 1, 1, 0.9, 0, 0, (k) => {
    k.box(0.06, 0.06, 0.94, 0.16, 0, 0.09, WOOD_DARK);
    k.box(0.06, 0.06, 0.16, 0.94, 0, 0.09, WOOD_DARK);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const x = 0.24 + i * 0.26 + (k.r() - 0.5) * 0.05;
        const y = 0.24 + j * 0.26 + (k.r() - 0.5) * 0.05;
        const q = 0.065;
        const h = 0.4 + k.r() * 0.16;
        const tip: V3 = [x + 0.02, y - 0.04, h];
        k.poly([[x - q, y + q, 0], [x + q, y + q, 0], tip], css(lighter(WOOD, 0.22)));
        k.poly([[x + q, y + q, 0], [x + q, y - q, 0], tip], css(darker(WOOD, 0.35)));
        const m = (a: V3, t: number): V3 => [a[0] + (tip[0] - a[0]) * t, a[1] + (tip[1] - a[1]) * t, a[2] + (tip[2] - a[2]) * t];
        k.poly([m([x - q, y + q, 0], 0.68), m([x + q, y + q, 0], 0.68), tip], '#d8dbe2');
        k.poly([m([x + q, y + q, 0], 0.68), m([x + q, y - q, 0], 0.68), tip], '#7c818e');
      }
    k.box(0.84, 0.16, 0.94, 0.94, 0, 0.09, WOOD_DARK);
    k.box(0.06, 0.84, 0.94, 0.94, 0, 0.09, WOOD_DARK);
  });
}

/** Chicken coop: eggs in the straw, grain in the trough, two poses of the hens. */
export function coopSprite(eggs: boolean, fed: boolean, pose: number): LandmarkSprite {
  return get(`animal_pen_${eggs ? 1 : 0}${fed ? 1 : 0}${pose}`, 1, 1, 1.7, 0, 0, (k) => {
    const g = k.g;
    // straw floor
    k.poly([[0.02, 0.02, 0.01], [0.98, 0.02, 0.01], [0.98, 0.98, 0.01], [0.02, 0.98, 0.01]], '#b4965a');
    k.flat(0.015);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = k.r() > 0.5 ? 'rgba(232,206,128,0.8)' : 'rgba(128,96,48,0.6)';
      g.lineWidth = 0.014;
      const [x, y, a] = [0.06 + k.r() * 0.84, 0.06 + k.r() * 0.84, k.r() * 3];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.09);
      g.stroke();
    }
    const rail = (a: V3, b: V3): void => {
      for (const z of [0.16, 0.32]) k.line([a[0], a[1], z], [b[0], b[1], z], css(z > 0.2 ? lighter(WOOD, 0.2) : WOOD), 0.045);
    };
    rail([0.03, 0.03, 0], [0.97, 0.03, 0]);
    rail([0.03, 0.03, 0], [0.03, 0.97, 0]);
    // the hen house on short legs
    for (const [x, y] of [[0.12, 0.5], [0.56, 0.12], [0.56, 0.5]]) post(k, x, y, 0.16, WOOD_DARK, 0.025);
    k.walls(0.08, 0.08, 0.6, 0.54, 0.14, 0.56, 'plank', [168, 74, 56], [226, 214, 190], false);
    k.south(0.34, 0.55, 0.16);
    g.fillStyle = '#1c1212';
    g.beginPath();
    g.roundRect(-0.09, 0, 0.18, 0.24, [0, 0, 0.09, 0.09]);
    g.fill();
    k.gable(0.08, 0.08, 0.6, 0.54, 0.56, 0.3, 'x', 'thatch', [206, 172, 96], 'plank', [168, 74, 56], [226, 214, 190], 0.08);
    k.poly([[0.28, 0.55, 0.15], [0.4, 0.55, 0.15], [0.4, 0.78, 0.02], [0.28, 0.78, 0.02]], css(lighter(WOOD, 0.1)));
    if (eggs)
      for (const [x, y] of [[0.68, 0.2], [0.78, 0.27], [0.7, 0.34]]) {
        k.facing(x, y);
        g.fillStyle = '#f6ecd8';
        g.beginPath();
        g.ellipse(0, 0.05, 0.036, 0.048, 0, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(150,110,80,0.4)';
        g.beginPath();
        g.ellipse(0.012, 0.035, 0.022, 0.03, 0, 0, 7);
        g.fill();
      }
    const hen = (x: number, y: number, col: RGB, flip: number, peck: boolean): void => {
      k.facing(x, y);
      g.save();
      g.scale(flip, 1);
      g.fillStyle = 'rgba(20,16,30,0.28)';
      g.beginPath();
      g.ellipse(0.02, 0.005, 0.13, 0.04, 0, 0, 7);
      g.fill();
      g.strokeStyle = '#d8922c';
      g.lineWidth = 0.018;
      g.beginPath();
      g.moveTo(-0.02, 0.08);
      g.lineTo(-0.02, 0);
      g.moveTo(0.04, 0.08);
      g.lineTo(0.04, 0);
      g.stroke();
      g.fillStyle = css(col);
      g.beginPath();
      g.moveTo(-0.17, 0.27);
      g.quadraticCurveTo(-0.13, 0.05, 0.03, 0.06);
      g.quadraticCurveTo(0.16, 0.08, 0.13, 0.2);
      g.quadraticCurveTo(-0.02, 0.2, -0.17, 0.27);
      g.fill();
      const [hx, hy] = peck ? [0.2, 0.09] : [0.13, 0.29];
      g.lineWidth = 0.075;
      g.strokeStyle = css(col);
      g.beginPath();
      g.moveTo(0.09, 0.17);
      g.lineTo(hx, hy);
      g.stroke();
      g.beginPath();
      g.arc(hx, hy, 0.05, 0, 7);
      g.fill();
      g.fillStyle = css(darker(col, 0.25), 0.8);
      g.beginPath();
      g.ellipse(-0.02, 0.15, 0.08, 0.045, -0.2, 0, 7);
      g.fill();
      g.fillStyle = '#d8342c';
      g.beginPath();
      g.arc(hx - 0.01, hy + 0.055, 0.025, 0, 7);
      g.arc(hx + 0.025, hy + 0.048, 0.02, 0, 7);
      g.arc(hx + 0.045, hy - 0.045, 0.018, 0, 7);
      g.fill();
      g.fillStyle = '#eda52e';
      g.beginPath();
      g.moveTo(hx + 0.045, hy + 0.02);
      g.lineTo(hx + 0.1, hy - (peck ? 0.03 : 0));
      g.lineTo(hx + 0.045, hy - 0.02);
      g.fill();
      g.fillStyle = '#1a1216';
      g.beginPath();
      g.arc(hx + 0.02, hy + 0.012, 0.01, 0, 7);
      g.fill();
      g.restore();
    };
    hen(0.8, 0.5, [240, 234, 222], -1, pose === 1);
    // trough
    k.box(0.12, 0.66, 0.24, 0.94, 0, 0.09, WOOD_DARK);
    k.poly([[0.14, 0.68, 0.095], [0.22, 0.68, 0.095], [0.22, 0.92, 0.095], [0.14, 0.92, 0.095]], fed ? '#e0b848' : '#3a2a20');
    hen(0.56, 0.84, [196, 112, 58], 1, pose === 0);
    rail([0.97, 0.03, 0], [0.97, 0.97, 0]);
    rail([0.03, 0.97, 0], [0.97, 0.97, 0]);
    for (const [x, y] of [[0.03, 0.03], [0.97, 0.03], [0.03, 0.97], [0.5, 0.97], [0.97, 0.5], [0.97, 0.97]]) post(k, x, y, 0.42, WOOD, 0.032);
  });
}


/** Height above the ground for labels, tiles. */
export const LAIR_TOP: Record<LairTheme, number> = { cave: 1.95, mine: 1.85, factory: 2.3, hospital: 1.7, sewer: 0.6, ruin: 2.05, nest: 1.25, subway: 1.85 };
export const STRUCT_TOP: Partial<Record<BuildingType, number>> = { tower: 4.1, torch: 1.5, spikes: 0.55, animal_pen: 0.95, wall_wood: 1.1, wall_stone: 1.15, door_wood: 1.1, floor_wood: 0.15 };

/** Picture of an outdoor structure painted here; null = another painter's (props.ts, blocks.ts). */
export function structSprite(type: BuildingType, b: BuildingState | null, now: number): LandmarkSprite | null {
  switch (type) {
    case 'tower':
      return towerSprite();
    case 'torch':
      return torchSprite();
    case 'spikes':
      return spikesSprite();
    case 'animal_pen': {
      const p = b?.proc;
      const pose = Math.floor(now / 700 + (b ? b.x * 1.7 : 0)) % 3 === 0 ? 1 : 0;
      return coopSprite((p?.out?.qty ?? 0) > 0, (p?.in?.qty ?? 0) > 0, pose);
    }
    default:
      return null;
  }
}

const floors: HTMLCanvasElement[] = [];
/** One tile of the wooden floor seen from above, variants 0–3. */
export function floorTile(v: number): HTMLCanvasElement {
  if (!floors.length) {
    const r = rngOf(41);
    for (let n = 0; n < 4; n++) {
      const [c, g] = canvasOf(128, 128);
      for (let i = 0; i < 5; i++) {
        const y = i * 25.6;
        let x = -r() * 90;
        while (x < 128) {
          const w = 60 + r() * 60;
          const t = r();
          const col = t > 0.5 ? lighter([150, 110, 70], (t - 0.5) * 0.3) : darker([150, 110, 70], (0.5 - t) * 0.35);
          g.fillStyle = css(darker(col, 0.5));
          g.fillRect(x, y, w, 25.6);
          g.fillStyle = css(col);
          g.fillRect(x + 0.8, y + 0.8, w - 1.6, 24);
          g.fillStyle = css(lighter(col, 0.35), 0.5);
          g.fillRect(x + 0.8, y + 0.8, w - 1.6, 1.4);
          for (let j = 0; j < 4; j++) {
            g.fillStyle = css(darker(col, 0.45), 0.3);
            g.fillRect(x + r() * w * 0.6, y + 4 + r() * 18, w * (0.15 + r() * 0.3), 1);
          }
          g.fillStyle = 'rgba(40,26,16,0.7)';
          g.fillRect(x + 4, y + 5, 2, 2);
          g.fillRect(x + 4, y + 18, 2, 2);
          x += w;
        }
      }
      floors.push(c);
    }
  }
  return floors[v & 3];
}
