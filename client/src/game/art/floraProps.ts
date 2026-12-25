/**
 * Small ground props of the layer regions (shared/layers.ts), baked into the ground by terrain.ts; glowing ones are also asked for
 * their light by render.ts every frame, so glowProp must stay cheap: a table lookup and a compare.
 * Painted in canvas px (RES per view unit, about 1 px = 1/100 view unit), foot at (0, 0), y down.
 */
import { Terrain } from '../../../../shared/index';
import { rng } from '../../util/color';
import { blade, canvasOf, css, darker, lighter, mixRgb, stampOf, type Stamp, type StampKind } from '../groundArt';
import type { RGB } from '../zonePalette';
import { bead, bez, cap, crystal, drum, facets, halo, petal, rockRings, tube, type G, type R } from './floraKit';
import { LAYER_GROUND, LAYER_ROCK, flame, isLayerPalette, weedLeaf, type LayerPalette } from './floraLayers';

const TAU = Math.PI * 2;
const UP = -Math.PI / 2;
const VARIANTS = 4;

/** Things only the layers have; the rest comes from groundArt's stamps in the region's colours. */
type Own = 'grave' | 'bonedust' | 'seagrass' | 'scrap' | 'stump' | 'nest' | 'spikes' | 'claws' | 'thorn' | 'eggs' | 'tile' | 'rootloop';
type Shining = 'caps' | 'crystals' | 'coals' | 'bells' | 'candles' | 'anemone' | 'lilies' | 'growth';

function shade(g: G, q: number, a = 0.2): void {
  g.fillStyle = `rgba(16,18,28,${a})`;
  g.beginPath();
  g.ellipse(1.5, 1, q, q * 0.4, 0, 0, TAU);
  g.fill();
}
function bone(g: G, x: number, y: number, len: number, a: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  for (const [dy, c] of [[1, '#6e6a60'], [0, '#d8d2c0']] as [number, string][]) {
    g.strokeStyle = g.fillStyle = c;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-len / 2, dy);
    g.lineTo(len / 2, dy);
    g.stroke();
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      g.beginPath();
      g.arc((s * len) / 2, dy + t * 1.2, 1.6, 0, TAU);
      g.fill();
    }
  }
  g.restore();
}

const OWN: Record<Own, (g: G, r: R, v: number, pal: LayerPalette) => void> = {
  grave(g, r, v) {
    const stone: RGB = [132, 136, 150];
    shade(g, 13);
    g.save();
    g.rotate((r() - 0.5) * 0.24);
    const h = 19 + r() * 7;
    const w = 7;
    const slab = (dx: number, c: RGB): void => {
      g.fillStyle = css(c);
      g.beginPath();
      if (v % 2) { // a cross
        g.rect(-2.4 + dx, -h, 4.8, h);
        g.rect(-7 + dx, -h * 0.76, 14, 4.6);
      } else {
        g.moveTo(-w + dx, 0);
        g.lineTo(-w + dx, -h * 0.6);
        g.arc(dx, -h * 0.6, w, Math.PI, 0);
        g.lineTo(w + dx, 0);
      }
      g.fill();
    };
    slab(3, darker(stone, 0.5));
    slab(0, stone);
    g.strokeStyle = css(lighter(stone, 0.4), 0.8);
    g.lineWidth = 1;
    g.beginPath();
    if (v % 2) { g.moveTo(-2, 0); g.lineTo(-2, -h); } else { g.moveTo(-w + 0.5, 0); g.lineTo(-w + 0.5, -h * 0.6); g.arc(0, -h * 0.6, w - 0.5, Math.PI, Math.PI * 1.5); }
    g.stroke();
    if (!(v % 2)) {
      g.fillStyle = css(darker(stone, 0.45));
      for (let i = 0; i < 3; i++) g.fillRect(-4, -h * 0.62 + i * 3.6, 8 - i * 2, 1.3);
    }
    g.restore();
    for (let i = 0; i < 5; i++) {
      g.fillStyle = css(darker(LAYER_GROUND.crypts, 0.1 + r() * 0.3));
      blade(g, -9 + i * 4.5, 2, 6 + r() * 4, (r() - 0.5) * 4, 1.8);
    }
  },
  bonedust(g, r, v) {
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(222,214,196,${0.25 + r() * 0.4})`;
      g.fillRect((r() - 0.5) * 34, (r() - 0.5) * 13, 1.4 + r(), 1.2);
    }
    bone(g, -5, 0, 13, 0.4 + r());
    if (v % 2) bone(g, 7, 2, 10, -0.6);
    if (v === 2) {
      g.fillStyle = '#7c776a';
      g.beginPath();
      g.arc(8.6, -3.4, 5.2, 0, TAU);
      g.fill();
      g.fillStyle = '#dcd6c4';
      g.beginPath();
      g.arc(8, -4, 4.9, 0, TAU);
      g.rect(5.4, -2, 5.2, 4.6);
      g.fill();
      g.fillStyle = '#2c2832';
      for (const x of [6, 9.8]) { g.beginPath(); g.arc(x, -3.4, 1.4, 0, TAU); g.fill(); }
    }
  },
  seagrass(g, r, v, pal) {
    const base: RGB = pal === 'atlantis' ? [52, 146, 142] : [82, 160, 84];
    for (let i = 0; i < 7; i++) {
      const u = i / 3 - 1;
      weedLeaf(g, r, u * 9, (r() - 0.5) * 4, 15 + r() * 13 - Math.abs(u) * 4, 1.5, darker(base, r() * 0.35), u * 7 + (v - 1.5) * 2);
    }
  },
  scrap(g, r, v) {
    const rust: RGB = [152, 92, 58];
    const iron: RGB = [128, 128, 134];
    shade(g, 13);
    if (v % 2) {
      // a cog
      g.save();
      g.translate(-2, -3);
      g.scale(1, 0.62);
      g.rotate(r());
      for (const [dy, c] of [[4, darker(iron, 0.55)], [0, iron]] as [number, RGB][]) {
        g.fillStyle = css(c);
        g.beginPath();
        for (let i = 0; i < 32; i++) {
          const q = i % 4 < 2 ? 11 : 8.4;
          g.lineTo(Math.cos((i / 32) * TAU) * q, Math.sin((i / 32) * TAU) * q + dy);
        }
        g.fill();
      }
      g.fillStyle = css(darker(iron, 0.62));
      g.beginPath();
      g.arc(0, 0, 3.4, 0, TAU);
      g.fill();
      g.restore();
    } else {
      // a bent pipe and a plate
      tube(g, bez([-13, 0], [0, -11], [9, -2], 10), 5, 5, rust);
      g.fillStyle = '#2a1c18';
      g.beginPath();
      g.ellipse(9.6, -1.6, 1.9, 2.5, 0.5, 0, TAU);
      g.fill();
      g.fillStyle = css(iron);
      g.beginPath();
      g.moveTo(-4, 2);
      g.lineTo(6, 0);
      g.lineTo(10, 4);
      g.lineTo(-1, 6);
      g.fill();
    }
    for (let i = 0; i < 4; i++) {
      g.fillStyle = css(r() < 0.5 ? rust : lighter(iron, 0.2));
      g.fillRect((r() - 0.5) * 26, 2 + r() * 5, 2.4, 1.8);
    }
  },
  stump(g, r, v, pal) {
    const stone = LAYER_ROCK[pal][0];
    shade(g, 15, 0.26);
    drum(g, 0, 0, 10, 10 + v * 5, stone, 6, 0.8, r);
    facets(g, rockRings(r, 15, 8, 4.4, 5, 6), stone);
    facets(g, rockRings(r, -14, 8, 3, 3.4, 5), stone);
  },
  nest(g, r, v) {
    shade(g, 18);
    const twig: RGB[] = [[126, 92, 58], [96, 68, 46], [156, 120, 76]];
    const ring = (y0: number, from: number, to: number): void => {
      for (let i = 0; i < 26; i++) {
        const a = from + ((to - from) * i) / 25;
        const x = Math.cos(a) * 14;
        const y = Math.sin(a) * 6 + y0;
        const t = a + 1.57 + (r() - 0.5) * 1.1;
        g.strokeStyle = css(twig[i % 3]);
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x - Math.cos(t) * 5, y - Math.sin(t) * 2.6);
        g.lineTo(x + Math.cos(t) * 5, y + Math.sin(t) * 2.6 - 1);
        g.stroke();
      }
    };
    g.fillStyle = '#4a3628';
    g.beginPath();
    g.ellipse(0, -3, 14, 6, 0, 0, TAU);
    g.fill();
    ring(-4, Math.PI, TAU);
    for (let i = 0; i < v; i++) {
      const x = -6 + i * 6;
      const c = ([[222, 196, 160], [196, 108, 84], [150, 176, 190]] as RGB[])[i % 3];
      g.fillStyle = css(darker(c, 0.45));
      g.beginPath();
      g.ellipse(x + 0.7, -5, 4, 5.4, 0, 0, TAU);
      g.fill();
      g.fillStyle = css(c);
      g.beginPath();
      g.ellipse(x, -5.6, 3.5, 4.9, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillRect(x - 1.8, -8.6, 1.4, 1.8);
    }
    ring(0, 0, Math.PI);
  },
  spikes(g, r, v, pal) {
    const c = LAYER_ROCK[pal][0];
    shade(g, 13);
    for (const [x, y, w, h] of [[-6, -2, 4, 15], [4, -4, 5, 20 + v * 2], [9, 4, 3, 9], [-1, 6, 3, 8]]) crystal(g, x, y, w, h, (r() - 0.5) * 3, c);
  },
  claws(g, r, v) {
    // old dragon scales, half buried
    const cols: RGB[] = [[168, 58, 44], [186, 122, 66], [92, 116, 130]];
    for (let i = 0; i < 3 + (v % 2); i++) {
      const c = cols[(v + i) % 3];
      const x = -10 + i * 7;
      const y = (r() - 0.5) * 7;
      g.save();
      g.translate(x, y);
      g.rotate((r() - 0.5) * 1.2);
      for (const [d, q] of [[0.9, darker(c, 0.5)], [0, c]] as [number, RGB][]) {
        g.fillStyle = css(q);
        g.beginPath();
        g.moveTo(-5 + d, d);
        g.quadraticCurveTo(-5 + d, -8 + d, d, -9 + d);
        g.quadraticCurveTo(5 + d, -8 + d, 5 + d, d);
        g.quadraticCurveTo(d, 3 + d, -5 + d, d);
        g.fill();
      }
      g.strokeStyle = css(lighter(c, 0.45), 0.8);
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(0, -8);
      g.lineTo(0, 0);
      g.stroke();
      g.restore();
    }
  },
  thorn(g, r, v, pal) {
    const c: RGB = pal === 'abyss' ? [96, 34, 40] : [84, 60, 100];
    for (let i = 0; i < 3; i++) {
      const s = i % 2 ? 1 : -1;
      const p = bez([-s * (2 + r() * 5), 2 - i], [s * (4 + r() * 6), -26 - v * 3 - r() * 8], [s * (13 + i * 2), -1 - r() * 7], 12);
      tube(g, p, 2.8, 1, c);
      for (let k = 2; k < 11; k += 2) {
        g.fillStyle = css(lighter(c, 0.35));
        blade(g, p[k][0], p[k][1], 4.4, s * 2, 2);
      }
    }
  },
  rootloop(g, r, v) {
    // iron-brown roots breaking through the floor
    const c: RGB = [116, 82, 58];
    shade(g, 14);
    for (let i = 0; i < 2 + (v % 2); i++) {
      const x = -15 + i * 6;
      const w = 15 + r() * 8;
      tube(g, bez([x, 1 + i * 3], [x + w * 0.45, -13 - r() * 9 + i * 3], [x + w, 3 + i * 2], 12), 5.4 - i, 2.4, i % 2 ? darker(c, 0.2) : c);
    }
    if (v > 1) for (let i = 0; i < 4; i++) { g.fillStyle = css([112, 142, 70]); blade(g, -7 + i * 4, 3, 5 + r() * 4, (r() - 0.5) * 4, 1.6); }
  },
  eggs(g, r, v) {
    // shed snake skin and shards of eggs
    const c: RGB = [206, 196, 150];
    const p = bez([-15, 2], [-4, -9 - v], [3, 3], 10).concat(bez([3, 3], [8, 9], [15, -1], 10));
    tube(g, p, 5, 1.6, c, 0.4);
    g.strokeStyle = css(darker(c, 0.45), 0.7);
    g.lineWidth = 0.8;
    for (let k = 1; k < 20; k += 2) {
      g.beginPath();
      g.moveTo(p[k][0] - 1, p[k][1] - 2);
      g.lineTo(p[k][0] + 1, p[k][1] + 2);
      g.stroke();
    }
    if (r() < 0.6) facets(g, rockRings(r, 9, -10, 3.4, 4, 6), [236, 230, 206]);
  },
  tile(g, r, v, pal) {
    // broken paving, a gold inlay on some
    const c = LAYER_ROCK[pal][0];
    for (let i = 0; i < 3; i++) facets(g, rockRings(r, -9 + i * 9, (r() - 0.5) * 12, 5 + r() * 2, 2.6, 5), i === v % 3 ? [214, 170, 86] : lighter(c, 0.08));
  },
};

/** Shining things: light colour, radius (tiles), painter. */
const SHINING: Record<Shining, { r: number; z: number; paint: (g: G, r: R, v: number, pal: LayerPalette, c: RGB) => void }> = {
  caps: {
    r: 1.1, z: 0.2, paint(g, r, v, _p, c) {
      shade(g, 12);
      halo(g, 0, -9, 22, c, 0.35);
      for (const [x, y, w, h] of [[-7, -1, 6, 11], [5, -2, 7.5, 16 + v], [0, 2, 5, 7], [11, 2, 4, 6]]) {
        tube(g, bez([x, y], [x - 1, y - h * 0.5], [x + x * 0.12, y - h], 6), w * 0.42, w * 0.3, [214, 206, 190]);
        cap(g, r, x + x * 0.12, y - h, w, w * (0.8 + v * 0.1), c, { spots: lighter(c, 0.75), rim: lighter(c, 0.5), streak: false });
      }
    },
  },
  crystals: {
    r: 1.1, z: 0.2, paint(g, r, v, _p, c) {
      halo(g, 0, -9, 24, c, 0.4);
      for (const [x, y, w, h, dx] of [[-6, -4, 3.6, 15, -5], [4, -6, 4.4, 22 + v * 2, 3], [10, 2, 3, 11, 5], [-2, 5, 3, 9, -2]]) crystal(g, x, y, w, h * (0.85 + r() * 0.3), dx, mixRgb(c, [255, 255, 255], r() * 0.2));
    },
  },
  coals: {
    r: 1.2, z: 0.1, paint(g, r, v, _p, c) {
      halo(g, 0, -3, 24, c, 0.5);
      for (let i = 0; i < 9; i++) {
        const x = (r() - 0.5) * 26;
        const y = (r() - 0.5) * 12;
        facets(g, rockRings(r, x, y * 2, 3 + r() * 2.4, 3.6, 6), i % 3 === v % 3 ? [255, 150, 60] : i % 2 ? [150, 44, 26] : [52, 40, 42]);
      }
      for (let i = 0; i < 5; i++) {
        g.fillStyle = '#ffd98a';
        g.fillRect((r() - 0.5) * 24, -2 - r() * 12, 1.2, 1.2);
      }
    },
  },
  bells: {
    r: 1.2, z: 0.25, paint(g, r, v, pal, c) {
      const stem = darker(LAYER_GROUND[pal], 0.35);
      for (const a of [-2.7, -0.5, -2.1]) petal(g, 0, 0, a, 13, 2.8, lighter(stem, 0.12), a < -1.6 ? -3 : 3);
      halo(g, 0, -16, 24, c, 0.35);
      for (const s of v % 2 ? [-1, 1] : [1, -1, 0.3]) {
        const h = 17 + r() * 9;
        const p = bez([0, 0], [s * 1, -h * 1.2], [s * 11, -h * 0.86], 10);
        tube(g, p, 1.8, 1, stem);
        const [x, y] = p[10];
        g.fillStyle = css(darker(c, 0.35));
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x - 5, y + 1, x - 3.4, y + 6, x - 5.4, y + 9);
        g.quadraticCurveTo(x, y + 6.6, x + 5.4, y + 9);
        g.bezierCurveTo(x + 3.4, y + 6, x + 5, y + 1, x, y);
        g.fill();
        g.fillStyle = css(lighter(c, 0.15));
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x - 5, y + 1, x - 3.4, y + 6, x - 5.4, y + 9);
        g.quadraticCurveTo(x - 1, y + 7, x + 0.6, y + 7.4);
        g.quadraticCurveTo(x + 1, y + 3, x, y);
        g.fill();
        bead(g, x, y + 9.4, 1.3, lighter(c, 0.5));
      }
    },
  },
  candles: {
    r: 1.3, z: 0.2, paint(g, r, v, _p, c) {
      shade(g, 11);
      halo(g, 0, -14, 24, c, 0.45);
      const wax: RGB = [226, 216, 190];
      for (const [x, y, w, h] of [[-6, 0, 2.6, 9], [1, -2, 3.2, 14 + v], [7, 1, 2.4, 6 + v]]) {
        g.fillStyle = css(darker(wax, 0.12));
        g.beginPath();
        g.ellipse(x, y + 1, w * 2, w * 0.8, 0, 0, TAU);
        g.fill();
        const gr = g.createLinearGradient(x - w, 0, x + w, 0);
        gr.addColorStop(0, css(lighter(wax, 0.4)));
        gr.addColorStop(1, css(darker(wax, 0.4)));
        g.fillStyle = gr;
        g.fillRect(x - w, y - h, w * 2, h + 1);
        g.beginPath();
        g.ellipse(x, y - h, w, w * 0.42, 0, 0, TAU);
        g.fill();
        g.fillRect(x - w * 0.9 + r() * w, y - h, 1.4, 3 + r() * 4);
        flame(g, x, y - h - 1.5, 2.3, ['#2f8a9a', '#6fe0dc', '#f0fff4']);
      }
    },
  },
  anemone: {
    r: 0.9, z: 0.15, paint(g, r, v, _p, c) {
      shade(g, 11);
      halo(g, 0, -9, 20, c, 0.3);
      g.fillStyle = css(darker(c, 0.5));
      g.beginPath();
      g.moveTo(-7, 0);
      g.quadraticCurveTo(-4, -4, -6, -8);
      g.lineTo(6, -8);
      g.quadraticCurveTo(4, -4, 7, 0);
      g.quadraticCurveTo(0, 4, -7, 0);
      g.fill();
      for (let i = 0; i < 15; i++) {
        const u = (i % 8) / 3.5 - 1;
        const back = i < 8;
        const len = (back ? 12 : 8) + r() * 4;
        const x = u * 6;
        const p = bez([x, back ? -8 : -6], [x + u * 4, -8 - len * 0.6], [x + u * 9 + (r() - 0.5) * 4, -6 - len], 7);
        tube(g, p, 2.2, 1.6, back ? darker(c, 0.16) : c);
        g.fillStyle = css(lighter(c, 0.62));
        g.beginPath();
        g.arc(p[7][0], p[7][1], 1.4 + (v % 2) * 0.3, 0, TAU);
        g.fill();
      }
    },
  },
  lilies: {
    r: 1, z: 0.2, paint(g, r, v, _p, c) {
      halo(g, 0, -14, 22, c, 0.35);
      for (const a of [-2.6, -0.6, -2, -1.1]) petal(g, 0, 0, a, 13, 2, [116, 168, 84], a < -1.6 ? -2 : 2, false);
      for (const [x, h] of [[-7, 13], [6, 19 + v], [0, 25 - v * 2]]) {
        tube(g, bez([0, 0], [x * 0.3, -h * 0.6], [x, -h], 6), 1.5, 1, [126, 172, 90]);
        for (const a of [-1.15, 1.15, -0.6, 0.6, 0]) petal(g, x, -h, UP + a, 7.4, 2.3, a ? [250, 246, 226] : lighter(c, 0.4), 0, false);
        g.fillStyle = css([244, 188, 70]);
        g.fillRect(x - 1, -h - 3.6 + r(), 2, 2);
      }
    },
  },
  growth: {
    r: 1, z: 0.15, paint(g, r, v, _p, c) {
      // black tendrils with violet blisters
      shade(g, 13, 0.32);
      halo(g, 0, -6, 22, c, 0.35);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + r();
        tube(g, bez([Math.cos(a) * 14, Math.sin(a) * 6], [Math.cos(a) * 9, Math.sin(a) * 4 - 7], [0, -2], 8), 1.4, 3.6, [48, 30, 60]);
      }
      for (let i = 0; i < 4 + v; i++) bead(g, (r() - 0.5) * 17, -2 - r() * 7, 1.7 + r() * 1.7, i % 2 ? c : lighter(c, 0.25));
      g.fillStyle = css([34, 20, 44]);
      for (let i = 0; i < 3; i++) blade(g, -4 + i * 4, -3, 11 + r() * 6, (i - 1) * 6, 2.4);
    },
  },
};

const stamps = new Map<string, Stamp>();
function stamp(key: string, w: number, h: number, paint: (g: G, r: R) => void): Stamp {
  let s = stamps.get(key);
  if (!s) {
    const [c, g] = canvasOf(w, h);
    g.translate(w / 2, h - 16);
    let seed = 7;
    for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) % 2147483647;
    paint(g, rng(seed));
    stamps.set(key, (s = { c, ax: w / 2, ay: h - 16 }));
  }
  return s;
}

type Row = [prop: Own | StampKind, share: number];
const isOwn = (k: string): k is Own => k in OWN;

/** What lies on plant ground (grass, forest, moss), on bare ground (cave, sand, seabed, rocky, corrupt) and on floors, with its share. */
interface Mix { plant: Row[]; bare: Row[]; floor: Row[] }
const MIX: Record<LayerPalette, Mix> = {
  canopy: { plant: [['tuft', 0.2], ['fern', 0.12], ['flower', 0.1], ['leaves', 0.06]], bare: [['twig', 0.06], ['leaves', 0.06], ['rootloop', 0.03]], floor: [['leaves', 0.05], ['twig', 0.02]] },
  ironroot: { plant: [['tuft', 0.14], ['mushroom', 0.09], ['rootloop', 0.06], ['fern', 0.05]], bare: [['rootloop', 0.04], ['pebbles', 0.06], ['scrap', 0.035], ['mushroom', 0.02]], floor: [['scrap', 0.02]] },
  stonehalls: { plant: [['tuft', 0.12], ['pebbles', 0.06], ['mushroom', 0.03]], bare: [['pebbles', 0.08], ['rubble', 0.04], ['spikes', 0.03]], floor: [['pebbles', 0.012]] },
  grotto: { plant: [['tuft', 0.16], ['fern', 0.08], ['mushroom', 0.04]], bare: [['pebbles', 0.06], ['spikes', 0.05]], floor: [['pebbles', 0.01]] },
  serpent: { plant: [['tuft', 0.18], ['fern', 0.08], ['flower', 0.07], ['tall', 0.05]], bare: [['eggs', 0.03], ['pebbles', 0.05], ['dry', 0.05], ['bones', 0.012]], floor: [['tile', 0.012]] },
  reef: { plant: [['seagrass', 0.32], ['shell', 0.02]], bare: [['shell', 0.05], ['starfish', 0.03], ['seagrass', 0.05], ['pebbles', 0.04]], floor: [['shell', 0.02]] },
  atlantis: { plant: [['seagrass', 0.3], ['shell', 0.02]], bare: [['shell', 0.04], ['seagrass', 0.05], ['tile', 0.03], ['starfish', 0.02]], floor: [['tile', 0.008]] },
  dragonsky: { plant: [['tuft', 0.16], ['dry', 0.1], ['stone', 0.03], ['claws', 0.02]], bare: [['nest', 0.025], ['claws', 0.035], ['bones', 0.025], ['pebbles', 0.06]], floor: [['claws', 0.01]] },
  crypts: { plant: [['dry', 0.2], ['tuft', 0.06], ['grave', 0.035], ['twig', 0.03]], bare: [['bonedust', 0.07], ['pebbles', 0.05], ['grave', 0.02]], floor: [['bonedust', 0.012]] },
  abyss: { plant: [['thorn', 0.12], ['dry', 0.08], ['bones', 0.02]], bare: [['thorn', 0.04], ['pebbles', 0.05], ['bonedust', 0.025], ['spikes', 0.03]], floor: [['bonedust', 0.006]] },
  divine: { plant: [['tuft', 0.2], ['flower', 0.15], ['fern', 0.05]], bare: [['pebbles', 0.04], ['tile', 0.02]], floor: [] },
  fallen: { plant: [['dry', 0.14], ['thorn', 0.08], ['stump', 0.015]], bare: [['stump', 0.025], ['tile', 0.05], ['thorn', 0.05], ['rubble', 0.03]], floor: [['tile', 0.03], ['stump', 0.008]] },
};
/** The flowers of each region. */
const BLOOM: Partial<Record<LayerPalette, string[]>> = { canopy: ['#f6a9cf', '#fff1d2', '#c3a2f2'], serpent: ['#e4649c', '#f3c54a'], divine: ['#fff6da', '#ffd36a', '#a9d8ff'] };
/** Dead or odd ground plants: tint of the shared stamps when the ground colour does not suit them. */
const TINT: Partial<Record<LayerPalette, RGB>> = { crypts: [128, 126, 98], abyss: [120, 62, 48], fallen: [118, 100, 116], dragonsky: [164, 156, 82] };

const GROUP = new Uint8Array(64); // 1 plant, 2 bare, 3 floor
for (const t of [Terrain.Grass, Terrain.Forest, Terrain.Moss, Terrain.Farmland]) GROUP[t] = 1;
for (const t of [Terrain.CaveFloor, Terrain.Sand, Terrain.Seabed, Terrain.Rocky, Terrain.Corrupt]) GROUP[t] = 2;
for (const t of [Terrain.Marble, Terrain.Pavement, Terrain.Platform]) GROUP[t] = 3;

/** The prop on a tile of a layer palette, or null. h picks the variant, h2 decides whether there is one and which, lush 0..1 = plant patches. */
export function regionStamp(pal: string, ter: Terrain, h: number, h2: number, lush: number): Stamp | null {
  if (!isLayerPalette(pal)) return null;
  const grp = GROUP[ter];
  if (!grp) return null;
  const mix = MIX[pal];
  const k = grp === 1 ? 0.5 + lush : 1;
  let left = h2;
  for (const [prop, share] of grp === 1 ? mix.plant : grp === 2 ? mix.bare : mix.floor) {
    left -= share * k;
    if (left >= 0) continue;
    const v = Math.floor(h * VARIANTS) % VARIANTS;
    if (isOwn(prop)) return stamp(`${prop}|${pal}|${v}`, 64, 64, (g, r) => OWN[prop](g, r, v, pal));
    const col = BLOOM[pal];
    const accent = prop === 'flower' && col ? col[Math.floor(lush * 7) % col.length] : '#ffffff';
    return stampOf(prop, v, `L${pal}${accent}`, TINT[pal] ?? LAYER_GROUND[pal], accent);
  }
  return null;
}

type Shine = [kind: Shining, plant: number, bare: number, floor: number, colors: RGB[]];
/** Shares per tile of plant ground, bare ground and floors. */
const SHINE: Record<LayerPalette, Shine> = {
  canopy: ['bells', 0.05, 0.02, 0, [[180, 226, 255], [214, 190, 255]]],
  ironroot: ['caps', 0.12, 0.035, 0, [[84, 214, 190], [250, 160, 70], [150, 130, 250]]],
  stonehalls: ['coals', 0.01, 0.025, 0.003, [[255, 116, 40]]],
  grotto: ['crystals', 0.05, 0.05, 0.006, [[104, 214, 244], [186, 134, 250], [120, 240, 190]]],
  serpent: ['bells', 0.05, 0.012, 0, [[250, 196, 90], [150, 236, 110]]],
  reef: ['anemone', 0.045, 0.035, 0, [[250, 124, 150], [255, 176, 90], [176, 140, 250]]],
  atlantis: ['anemone', 0.04, 0.025, 0, [[96, 224, 236], [186, 140, 250]]],
  dragonsky: ['crystals', 0.008, 0.015, 0, [[255, 170, 90]]],
  crypts: ['candles', 0.03, 0.025, 0.004, [[126, 226, 220]]],
  abyss: ['coals', 0.04, 0.035, 0.003, [[255, 84, 30]]],
  divine: ['lilies', 0.06, 0.02, 0, [[255, 228, 150], [190, 220, 255]]],
  fallen: ['growth', 0.08, 0.07, 0.012, [[186, 84, 240], [236, 70, 140]]],
};

export interface GlowProp { stamp: Stamp; rgb: RGB; r: number; z: number }
const shining = new Map<string, GlowProp[]>();

/** A shining prop in the middle of a tile; r = light radius and z = height of the light, tiles. Depends only on the arguments. */
export function glowProp(pal: string, ter: Terrain, hash: number): GlowProp | null {
  const row = SHINE[pal as LayerPalette];
  if (!row) return null;
  const grp = GROUP[ter];
  if (!grp) return null;
  // the hash also picks node variants: use other digits of it
  const h = (hash * 97.31) % 1;
  const share = row[grp] as number;
  if (h >= share) return null;
  let list = shining.get(pal);
  if (!list) shining.set(pal, (list = []));
  const [kind, , , , colors] = row;
  const i = Math.floor((h / share) * colors.length * VARIANTS) % (colors.length * VARIANTS);
  return (list[i] ??= {
    stamp: stamp(`${kind}|${pal}|${i}`, 72, 72, (g, r) => SHINING[kind].paint(g, r, i % VARIANTS, pal as LayerPalette, colors[Math.floor(i / VARIANTS)])),
    rgb: colors[Math.floor(i / VARIANTS)], r: SHINING[kind].r, z: SHINING[kind].z,
  });
}
