/**
 * Look of the world layers (shared/layers.ts): how dark a layer is, the colour of its darkness and what one sees behind its chasms
 * (tileable pictures painted once, drawn under the ground with parallax so the depth reads).
 */
import { LAYERS } from '../../../shared/index';
import type { LayerId } from '../../../shared/index';
import { canvasOf, css, darker, lighter, mixRgb } from './groundArt';
import { crown, leaf } from './art/floraKit';
import { rngOf } from './art/exteriorKit';
import type { RGB } from './zonePalette';

export interface LayerEnv {
  /** Fixed darkness 0..1, or null where the day and the night rule. */
  dark: number | null;
  tone: RGB;
  /** Light around the own player, tiles. */
  sight: number;
}

const ENV: Partial<Record<LayerId, LayerEnv>> = {
  underground: { dark: 0.6, tone: [10, 7, 16], sight: 5 },
  deep: { dark: 0.68, tone: [10, 5, 14], sight: 5 },
  underwater: { dark: 0.44, tone: [4, 30, 62], sight: 5 },
  divine: { dark: 0.1, tone: [70, 40, 110], sight: 4 },
};
const OPEN: LayerEnv = { dark: null, tone: [9, 16, 50], sight: 3.5 };
export const layerEnv = (l: LayerId | null): LayerEnv => (l && ENV[l]) || OPEN;

const N = 512;
type Kind = (typeof LAYERS)[LayerId]['backdrop'];
const cache = new Map<string, HTMLCanvasElement>();

/** Paints fn at every place where a thing of radius q near (x, y) shows on the repeating tile. */
function wrap(g: CanvasRenderingContext2D, x: number, y: number, q: number, fn: () => void): void {
  for (const ox of [-N, 0, N]) {
    for (const oy of [-N, 0, N]) {
      if (x + ox + q < 0 || x + ox - q > N || y + oy + q < 0 || y + oy - q > N) continue;
      g.save();
      g.translate(x + ox, y + oy);
      fn();
      g.restore();
    }
  }
}

function soft(g: CanvasRenderingContext2D, q: number, c: RGB, a: number, squash = 0.6): void {
  g.scale(1, squash);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, q);
  gr.addColorStop(0, css(c, a));
  gr.addColorStop(0.5, css(c, a * 0.55));
  gr.addColorStop(1, css(c, 0));
  g.fillStyle = gr;
  g.fillRect(-q, -q, q * 2, q * 2);
}

function paint(kind: Kind, layer: LayerId): HTMLCanvasElement {
  const [c, g] = canvasOf(N, N);
  const r = rngOf(kind.length * 977 + layer.length);
  const fog = (n: number, cols: RGB[], q0: number, q1: number, a: number, sq = 0.6): void => {
    for (let i = 0; i < n; i++) {
      const [x, y, q, col] = [r() * N, r() * N, q0 + r() * (q1 - q0), cols[Math.floor(r() * cols.length)]];
      wrap(g, x, y, q, () => soft(g, q, col, a, sq));
    }
  };
  const base = (col: RGB): void => {
    g.fillStyle = css(col);
    g.fillRect(0, 0, N, N);
  };
  if (kind === 'abyss') {
    const deep = layer === 'deep';
    base(deep ? [16, 8, 14] : [13, 12, 20]);
    fog(16, deep ? [[70, 20, 26], [40, 18, 44], [24, 12, 30]] : [[36, 40, 64], [48, 36, 52], [22, 26, 44]], 70, 170, 0.5);
    // far below: embers and glimmers
    for (let i = 0; i < 26; i++) {
      const [x, y, q] = [r() * N, r() * N, 2 + r() * 5];
      const col: RGB = deep ? (r() < 0.8 ? [255, 96, 40] : [190, 90, 255]) : r() < 0.6 ? [255, 176, 86] : [110, 214, 240];
      wrap(g, x, y, q * 3, () => soft(g, q * 2.6, col, 0.5));
      wrap(g, x, y, 2, () => {
        g.fillStyle = css(lighter(col, 0.3), 0.7);
        g.fillRect(-0.7, -0.7, 1.4, 1.4);
      });
    }
  } else if (kind === 'sea') {
    base([8, 40, 78]);
    fog(18, [[16, 82, 120], [6, 24, 56], [22, 104, 130]], 70, 180, 0.45);
    // shafts of light going down
    g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const [x, y, len] = [r() * N, r() * N, 60 + r() * 120];
      wrap(g, x, y, len, () => {
        const gr = g.createLinearGradient(0, 0, len * 0.35, len);
        gr.addColorStop(0, 'rgba(120,220,235,0)');
        gr.addColorStop(0.4, 'rgba(120,220,235,0.07)');
        gr.addColorStop(1, 'rgba(120,220,235,0)');
        g.strokeStyle = gr;
        g.lineWidth = 18;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(len * 0.35, len);
        g.stroke();
      });
    }
    for (let i = 0; i < 40; i++) {
      const [x, y] = [r() * N, r() * N];
      g.fillStyle = `rgba(190,240,250,${(0.12 + r() * 0.25).toFixed(2)})`;
      g.beginPath();
      g.arc(x, y, 0.8 + r() * 1.6, 0, 7);
      g.fill();
    }
  } else if (kind === 'forest_floor') {
    // crowns of the lower wood, far down in green haze
    base([24, 52, 44]);
    const list: [number, number, number, number][] = [];
    for (let i = 0; i < 90; i++) list.push([r() * N, r() * N, 20 + r() * 26, r()]);
    list.sort((a, b) => a[1] - b[1]);
    for (const [x, y, q, t] of list) {
      const l = leaf(mixRgb([44, 92, 58], [70, 112, 56], t));
      const seed = Math.floor(t * 1e5);
      wrap(g, x, y, q * 1.6, () => crown(g, rngOf(seed), l, [[0, 0, q], [q * 0.6, q * 0.2, q * 0.7], [-q * 0.6, q * 0.15, q * 0.7]], 4.4, 0.7));
    }
    g.fillStyle = 'rgba(40,92,92,0.5)';
    g.fillRect(0, 0, N, N);
    fog(12, [[150, 200, 180], [96, 160, 150]], 60, 150, 0.22);
  } else if (kind === 'clouds') {
    const sky: RGB = [104, 164, 218];
    base(sky);
    fog(8, [[70, 130, 196], [140, 194, 232]], 90, 190, 0.5);
    for (let i = 0; i < 9; i++) {
      const [x, y, q] = [r() * N, r() * N, 34 + r() * 40];
      const seed = Math.floor(r() * 1e5);
      wrap(g, x, y, q * 3, () => {
        const u = rngOf(seed);
        const puffs = Array.from({ length: 11 }, () => [(u() - 0.5) * q * 3.4, (u() - 0.5) * q * 0.7, q * (0.35 + u() * 0.5)]);
        for (const [dy, col, a] of [[q * 0.26, mixRgb(darker(sky, 0.1), [150, 160, 205], 0.6), 0.6], [0, [236, 242, 250], 0.7], [-q * 0.18, [255, 255, 255], 0.75]] as [number, RGB, number][]) {
          for (const [px, py, pq] of puffs) {
            g.save();
            g.translate(px, py + dy);
            soft(g, pq * (dy < 0 ? 0.8 : 1.1), col, a, 0.75);
            g.restore();
          }
        }
      });
    }
  } else {
    base([30, 22, 66]);
    fog(16, [[96, 60, 150], [40, 60, 140], [170, 96, 150], [20, 14, 50]], 70, 190, 0.42);
    fog(5, [[250, 206, 130]], 50, 110, 0.2);
    for (let i = 0; i < 220; i++) {
      const [x, y, t] = [r() * N, r() * N, r()];
      g.fillStyle = `rgba(${t < 0.7 ? '255,255,255' : '255,226,160'},${(0.25 + r() * 0.65).toFixed(2)})`;
      const q = t > 0.95 ? 1.9 : 0.5 + r() * 0.8;
      g.beginPath();
      g.arc(x, y, q, 0, 7);
      g.fill();
      if (t > 0.95) wrap(g, x, y, 14, () => soft(g, 13, [255, 236, 190], 0.4, 1));
    }
  }
  return c;
}

/**
 * Fills the canvas (identity transform, W × H px) with what lies behind the void of a layer; false when it has nothing.
 * (ox, oy) = world origin on the canvas, s = px per view unit: the picture follows the camera at 40 %.
 */
export function drawBackdrop(ctx: CanvasRenderingContext2D, layer: LayerId | null, W: number, H: number, ox: number, oy: number, s: number, now: number): boolean {
  const kind = layer ? LAYERS[layer].backdrop : 'none';
  if (!layer || kind === 'none') return false;
  const key = `${kind}:${layer}`;
  let c = cache.get(key);
  if (!c) cache.set(key, (c = paint(kind, layer)));
  const size = Math.round(s * 5);
  const drift = kind === 'clouds' || kind === 'sea' ? now * 0.00001 * size : 0;
  const mod = (v: number): number => Math.round(((v % size) + size) % size) - size;
  const x0 = mod(ox * 0.4 + drift);
  for (let y = mod(oy * 0.4); y < H; y += size) for (let x = x0; x < W; x += size) ctx.drawImage(c, x, y, size, size);
  return true;
}
