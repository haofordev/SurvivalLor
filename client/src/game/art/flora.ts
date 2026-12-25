/**
 * Trees, bushes, rocks, ores and the special plants of the zones, painted in code (image files replace them: docs/ART.md).
 * Everything is lit from the upper left. A sprite is painted when first needed and kept; its foot is the centre of the tile.
 * Sizes are in view units (iso.ts); a character is 0.8 high, a door about 0.95.
 */
import type { NodeKind } from '../../../../shared/index';
import { rng } from '../../util/color';
import { bake, paintClock } from '../paintClock';
import { blade, canvasOf, css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB, ZonePaletteName } from '../zonePalette';
import { branch, crown, crystal, facets, foot, leaf, ramp, rockRings, trunk, type Blob, type G, type Leaf, type R, type V3 } from './floraKit';
import { LAYER_BUSHES, LAYER_GROUND, LAYER_ROCK, LAYER_ROCKS, LAYER_TREES, isLayerPalette, type FloraOut, type LayerPalette } from './floraLayers';
import { LAYER_NODES, isLayerNode } from './floraNodes';
import { artImage, artVariants } from './images';

type SurfacePalette = Exclude<ZonePaletteName, LayerPalette>;

export interface FloraSprite {
  c: CanvasImageSource;
  /** Box around the foot, view units: left / up are negative. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Pick box: half width and height of the part one points at. */
  bw: number;
  bh: number;
  /** Ground shadow radius (0 = none). */
  sh: number;
  /** Emissive spots for the night: x, y (view units from the foot), radius, colour. */
  glow?: { x: number; y: number; r: number; rgb: string }[];
  /** Bends in water or wind: movement of the top, view units (drawFlora). */
  sway?: number;
  /** A real light source in the dark; r in tiles. */
  light?: { r: number; rgb: RGB };
}

/** Sprite px per view unit. */
const P = 112;

/** Height of each kind in view units (images are scaled to it) and its shadow. */
const SIZE: Partial<Record<NodeKind, [h: number, shadow: number, bw: number, bh: number]>> = {
  tree: [1.9, 0.46, 0.3, 1.15], elder_tree: [2.9, 0.72, 0.42, 1.7], bush: [0.5, 0.3, 0.32, 0.46], rock: [0.52, 0.34, 0.34, 0.46],
  iron_vein: [0.62, 0.38, 0.38, 0.55], copper_vein: [0.62, 0.38, 0.38, 0.55], silver_vein: [0.66, 0.38, 0.38, 0.6], obsidian_vein: [0.7, 0.38, 0.38, 0.6],
  frost_crystal: [0.86, 0.3, 0.3, 0.8], star_crystal: [0.86, 0.3, 0.3, 0.8], sun_cactus: [1.05, 0.26, 0.28, 0.95], coral: [0.66, 0.24, 0.32, 0.6],
  bog_lotus: [0.36, 0.26, 0.34, 0.34], shadow_bloom: [0.66, 0.24, 0.26, 0.6],
  moonleaf_vine: [0.7, 0.26, 0.32, 0.6], glowcap_cluster: [0.5, 0.26, 0.32, 0.45], mithril_vein: [0.66, 0.38, 0.38, 0.6], prism_cluster: [0.86, 0.3, 0.32, 0.8],
  venom_orchid: [0.66, 0.24, 0.28, 0.6], kelp_forest: [1.5, 0.3, 0.32, 1.2], orichalcum_vein: [0.66, 0.38, 0.38, 0.6], sky_ore_vein: [0.7, 0.38, 0.38, 0.6],
  soul_bloom: [0.7, 0.24, 0.28, 0.6], brimstone_vein: [0.7, 0.38, 0.38, 0.6], ambrosia_tree: [1.35, 0.4, 0.34, 1], ruin_crystal: [0.86, 0.32, 0.34, 0.8],
};

const cache = new Map<string, FloraSprite>();
const VARIANTS = 6;

/** Shadow radius of a node on the ground. */
export const floraShadow = (kind: NodeKind): number => (SIZE[kind] ?? SIZE.rock!)[1];

/**
 * The sprite of a node; hash 0..1 picks the variant. While this frame has no painting time left another variant stands in,
 * or null when none is painted yet. Only for kinds in SIZE (the small herbs are pixel props). */
export function floraSprite(kind: NodeKind, hash: number, pal: ZonePaletteName): FloraSprite | null {
  const [h, sh, bw, bh] = SIZE[kind] ?? SIZE.rock!;
  for (const base of [`nodes/${kind}_${pal}`, `nodes/${kind}`]) {
    const files = artVariants(base);
    if (!files.length) continue;
    const f = files[Math.floor(hash * files.length) % files.length];
    const img = artImage(f);
    if (!img) break; // still loading: the painted one
    let s = cache.get(f);
    if (!s) {
      const w = (h * img.naturalWidth) / img.naturalHeight;
      cache.set(f, (s = { c: img, x: -w / 2, y: -h * 0.97, w, h, bw, bh, sh }));
    }
    return s;
  }
  const v = Math.floor(hash * VARIANTS) % VARIANTS;
  const key = `${kind}|${pal}|${v}`;
  let s = cache.get(key);
  if (!s && !paintClock.room()) {
    paintClock.missed();
    for (let i = 1; i < VARIANTS; i++) {
      const other = cache.get(`${kind}|${pal}|${(v + i) % VARIANTS}`);
      if (other) return other;
    }
    return null;
  }
  if (!s) {
    const t0 = performance.now();
    const W = kind === 'elder_tree' ? 2.6 : kind === 'tree' ? 1.9 : kind === 'ambrosia_tree' ? 1.6 : 1.2;
    const H = h + 0.35;
    const [c, g] = canvasOf(W * P, H * P, true);
    g.translate((W / 2) * P, (H - 0.2) * P);
    g.scale(P / 100, P / 100); // paint in 1/100 view units
    const out: FloraOut = { glow: [] };
    const glow = out.glow;
    const r = rng(v * 7919 + kind.length * 131 + kind.charCodeAt(0) * 17 + pal.charCodeAt(0) * 53 + pal.length);
    if (isLayerPalette(pal)) paintLayer(g, kind, pal, v, r, out);
    else paint(g, kind, pal, v, r, glow);
    s = { c, x: -W / 2, y: -(H - 0.2), w: W, h: H, bw, bh, sh, glow: glow.length ? glow : undefined, sway: out.sway, light: out.light };
    cache.set(key, s);
    bake(c);
    paintClock.add(performance.now() - t0);
  }
  return s;
}

/** Height above the ground of a node, tiles of height (labels, bars). */
export const floraTop = (kind: NodeKind): number => (SIZE[kind]?.[0] ?? 0.4) / 0.72;

// ---------------------------------------------------------------- leaves

const LEAVES: Record<SurfacePalette, Leaf[]> = {
  start: [leaf([74, 128, 52]), leaf([92, 140, 50]), leaf([62, 118, 62])],
  greenwood: [leaf([42, 104, 50]), leaf([54, 114, 44]), leaf([36, 92, 62])],
  stone: [leaf([92, 116, 72]), leaf([112, 122, 70])],
  swamp: [leaf([86, 104, 50]), leaf([72, 92, 56])],
  snow: [leaf([62, 104, 92], [200, 230, 240]), leaf([54, 92, 86], [200, 230, 240])],
  sand: [leaf([134, 146, 62]), leaf([116, 138, 66])],
  coast: [leaf([92, 150, 72]), leaf([78, 142, 84])],
  ash: [leaf([88, 66, 58]), leaf([70, 56, 54])],
  shadow: [leaf([96, 62, 142], [220, 150, 255]), leaf([74, 54, 130], [200, 150, 255])],
  sky: [leaf([240, 176, 204], [255, 244, 230]), leaf([138, 200, 150], [255, 250, 210])],
};

const BARK: RGB = [116, 84, 58];

function broadleaf(g: G, r: R, l: Leaf, k: number, ground: RGB, birch: boolean): void {
  const h = (birch ? 92 : 64) * k;
  const bend = (r() - 0.5) * 12 * k;
  trunk(g, r, h, (birch ? 5 : 8.5) * k, bend, birch ? [222, 218, 208] : BARK, birch);
  if (!birch) for (const s of [-1, 1]) branch(g, r, bend * 0.4, -h * 0.62, -Math.PI / 2 + s * 0.8, 26 * k, 5 * k, BARK, 0);
  const cy = -h - (birch ? 36 : 42) * k;
  const W = (birch ? 34 : 55) * k;
  const H = (birch ? 48 : 45) * k;
  const blobs: Blob[] = [];
  const n = birch ? 6 : 8;
  blobs.push([bend, cy - H * 0.35, W * 0.62]);
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (1 + (i + 0.5) / n) + (r() - 0.5) * 0.35;
    blobs.push([bend + Math.cos(a) * W * 0.62, cy + Math.sin(a) * H * 0.72 + H * 0.2, W * (0.4 + r() * 0.14)]);
  }
  blobs.push([bend - W * 0.42, cy + H * 0.42, W * 0.44], [bend + W * 0.46, cy + H * 0.46, W * 0.42], [bend + (r() - 0.5) * 8, cy + H * 0.4, W * 0.52]);
  crown(g, r, l, blobs, 4.4 * Math.sqrt(k));
  foot(g, r, 13 * k, ground);
}

function pine(g: G, r: R, l: Leaf, k: number, snow: boolean, ground: RGB): void {
  trunk(g, r, 60 * k, 6 * k, 0, [98, 72, 56]);
  const H = 172 * k;
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = -26 * k - t * (H - 62 * k);
    const w = (47 - 39 * t) * k * (0.92 + r() * 0.14);
    const hh = (40 - 10 * t) * k;
    g.fillStyle = css(l.deep);
    g.beginPath();
    g.moveTo(0, y - hh);
    g.quadraticCurveTo(-w * 0.4, y - hh * 0.3, -w, y + 2);
    g.quadraticCurveTo(0, y + 11 * k, w, y + 2);
    g.quadraticCurveTo(w * 0.4, y - hh * 0.3, 0, y - hh);
    g.fill();
    // drooping needles, lit on the left
    const list: [number, number, number, number][] = [];
    for (let j = 0; j < 74 * (1 - t * 0.55); j++) {
      const u = r() * 2 - 1;
      const v = r();
      const x = u * w * (0.18 + v * 0.84);
      const yy = y - hh * (1 - v) * 0.86 + (1 - u * u) * 6 * k * v;
      list.push([x, yy, 0.5 - u * 0.4 + v * 0.16 + (r() - 0.5) * 0.34, u]);
    }
    list.sort((a, b) => a[1] - b[1]);
    for (const [x, yy, q, u] of list) {
      g.strokeStyle = css(ramp(l, q));
      g.lineWidth = 2.3 * Math.sqrt(k);
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(x + u * 7 * k, yy + 6 * k);
      g.stroke();
    }
    if (snow) {
      for (let j = 0; j < 17; j++) {
        const u = r() * 2 - 1;
        const v = 0.35 + r() * 0.6;
        const x = u * w * v;
        const yy = y - hh * (1 - v) * 0.86 + 1;
        g.fillStyle = u < 0.1 ? '#f6fbff' : '#b9cfe6';
        g.beginPath();
        g.ellipse(x, yy, 7.5 * k * (1 - t * 0.4), 3 * k, u * 0.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  foot(g, r, 12 * k, ground);
}

function willow(g: G, r: R, l: Leaf, k: number, ground: RGB): void {
  trunk(g, r, 74 * k, 9 * k, 8 * k, [92, 80, 58]);
  const blobs: Blob[] = [[8, -112 * k, 32 * k], [-24 * k, -98 * k, 25 * k], [36 * k, -98 * k, 25 * k], [6, -92 * k, 30 * k]];
  const strands = (n: number, dark: number): void => {
    for (let i = 0; i < n; i++) {
      const x = (r() * 2 - 1) * 54 * k + 6;
      const y0 = -96 * k + Math.abs(x) * 0.24;
      const len = (34 + r() * 42) * k;
      const t = 0.62 - x / (150 * k) - dark + (r() - 0.5) * 0.2;
      for (let y = 0; y < len; y += 4.4) {
        g.fillStyle = css(ramp(l, t - (y / len) * 0.24));
        g.beginPath();
        g.ellipse(x + Math.sin(y * 0.07 + i) * 2.2, y0 + y, 1.7, 3.4, (r() - 0.5) * 0.9, 0, Math.PI * 2);
        g.fill();
      }
    }
  };
  strands(20, 0.34);
  crown(g, r, l, blobs, 4.4);
  strands(26, 0);
  foot(g, r, 14 * k, ground);
}

function palm(g: G, r: R, l: Leaf, k: number, ground: RGB): void {
  const lean = (r() < 0.5 ? -1 : 1) * (16 + r() * 14) * k;
  const h = 128 * k;
  // ringed trunk
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const x = lean * t * t;
    const w = (7 - 3 * t) * k + (i < 2 ? 3 : 0);
    g.fillStyle = css(i % 2 ? [150, 118, 78] : [128, 98, 64]);
    g.beginPath();
    g.ellipse(x, -h * t, w, 4.6 * k, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(40,24,30,0.32)';
    g.beginPath();
    g.ellipse(x + w * 0.5, -h * t, w * 0.5, 4.2 * k, 0, 0, Math.PI * 2);
    g.fill();
  }
  const n = 9;
  const order = [...Array(n).keys()].sort((a, b) => Math.sin((a / n) * Math.PI * 2) - Math.sin((b / n) * Math.PI * 2));
  for (const i of order) {
    const a = (i / n) * Math.PI * 2 + r() * 0.3;
    const dx = Math.cos(a) * 54 * k;
    const dy = Math.sin(a) * 20 * k;
    const lit = 0.6 - Math.cos(a) * 0.26 - (Math.sin(a) < 0 ? 0.24 : 0);
    for (let j = 0; j < 24; j++) {
      const t = j / 23;
      const x = lean + dx * t;
      const y = -h + dy * t - Math.sin(t * Math.PI * 0.62) * 24 * k + t * t * 46 * k;
      const L = 17 * k * Math.sin(Math.min(1, t * 1.1 + 0.16) * Math.PI * 0.86) + 2;
      for (const s of [-1, 1]) {
        g.strokeStyle = css(ramp(l, lit + (s < 0 ? 0.14 : -0.14) + (r() - 0.5) * 0.12));
        g.lineWidth = 2.5 * k;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + s * L * 0.5 + dx * 0.05, y + L * 0.1, x + s * L * 0.72 + dx * 0.12, y + L * 0.72);
        g.stroke();
      }
    }
  }
  for (const [x, y] of [[-4, 4], [5, 6], [0, 9]]) {
    g.fillStyle = '#5c3c22';
    g.beginPath();
    g.arc(lean + x * k, -h + y * k, 4.6 * k, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(214,170,120,0.55)';
    g.beginPath();
    g.arc(lean + x * k - 1.5, -h + y * k - 1.5, 1.6 * k, 0, Math.PI * 2);
    g.fill();
  }
  foot(g, r, 11 * k, ground, 5);
}

function charred(g: G, r: R, k: number, glow: NonNullable<FloraSprite['glow']>): void {
  const col: RGB = [66, 54, 54];
  trunk(g, r, 66 * k, 8 * k, 6 * k, col);
  const tips: [number, number][] = [];
  for (const a of [-2.15, -1.55, -0.95]) branch(g, r, 5 * k, -60 * k, a + (r() - 0.5) * 0.2, 32 * k, 7 * k, col, 3, tips);
  // embers still burning in the bark
  g.lineWidth = 1.8;
  for (let i = 0; i < 5; i++) {
    const y = -8 * k - r() * 54 * k;
    const x = (r() - 0.5) * 8 * k;
    g.strokeStyle = i % 2 ? '#ffb44a' : '#ff6a26';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 2, y - 5);
    g.lineTo(x - 1, y - 10);
    g.stroke();
    if (i < 3) glow.push({ x: x / 100, y: (y - 5) / 100, r: 0.12, rgb: '255,120,40' });
  }
}

function hexed(g: G, r: R, l: Leaf, k: number, glow: NonNullable<FloraSprite['glow']>, ground: RGB): void {
  const col: RGB = [70, 54, 86];
  trunk(g, r, 58 * k, 8 * k, -8 * k, col);
  const tips: [number, number][] = [];
  for (const a of [-2.3, -1.6, -0.85]) branch(g, r, -5 * k, -52 * k, a, 29 * k, 7 * k, col, 2, tips);
  for (const [x, y] of tips) crown(g, r, l, [[x, y, (15 + r() * 7) * k]], 3.8);
  for (let i = 0; i < 6; i++) {
    const [x, y] = tips[Math.floor(r() * tips.length)];
    const gx = x + (r() - 0.5) * 16;
    const gy = y + (r() - 0.5) * 12;
    const gr = g.createRadialGradient(gx, gy, 0, gx, gy, 7);
    gr.addColorStop(0, '#f4e4ff');
    gr.addColorStop(0.3, 'rgba(206,140,255,0.85)');
    gr.addColorStop(1, 'rgba(160,90,255,0)');
    g.fillStyle = gr;
    g.fillRect(gx - 7, gy - 7, 14, 14);
    if (i < 4) glow.push({ x: gx / 100, y: gy / 100, r: 0.12, rgb: '190,120,255' });
  }
  foot(g, r, 12 * k, ground);
}

// ---------------------------------------------------------------- stones

const ROCK: Record<SurfacePalette, [RGB, RGB | undefined]> = {
  start: [[142, 138, 134], undefined], greenwood: [[122, 128, 112], [98, 132, 70]], stone: [[158, 152, 146], undefined], swamp: [[112, 114, 92], [98, 112, 58]],
  snow: [[142, 154, 174], [240, 246, 252]], sand: [[194, 150, 104], undefined], coast: [[152, 152, 148], undefined], ash: [[84, 74, 74], undefined],
  shadow: [[90, 78, 116], undefined], sky: [[204, 210, 224], undefined],
};

function rocks(g: G, r: R, pal: SurfacePalette, k = 1): void {
  const [col, top] = ROCK[pal];
  const side = r() < 0.5 ? -1 : 1;
  const parts: [number, number, number, number][] = [[side * 13 * k, -8, 22 * k, 27 * k], [-side * 10 * k, 0, 25 * k, 36 * k * (0.85 + r() * 0.25)], [side * 17 * k, 13, 14 * k, 14 * k]];
  for (const [x, y, w, h] of parts) {
    facets(g, rockRings(r, x, y, w, h), col, { top });
    // speckles and a crack
    for (let i = 0; i < 12; i++) {
      g.fillStyle = css(r() < 0.6 ? darker(col, 0.5) : lighter(col, 0.45), 0.45);
      g.fillRect(x + (r() - 0.5) * w * 1.2, y / 2 - r() * h * 0.8, 1.2, 1.2);
    }
  }
  const x = -side * 10 * k;
  g.strokeStyle = css(darker(col, 0.7), 0.6);
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x - 3, -30 * k);
  g.lineTo(x + 2, -21 * k);
  g.lineTo(x - 2, -14 * k);
  g.lineTo(x + 3, -6 * k);
  g.stroke();
}

function ore(g: G, r: R, rock: RGB, col: RGB, shiny: boolean, glow: NonNullable<FloraSprite['glow']>, rgb: string | null): void {
  const base = darker(mixRgb(rock, col, 0.1), 0.08);
  facets(g, rockRings(r, 12, -9, 25, 34), base);
  facets(g, rockRings(r, -9, 1, 29, 50), base);
  facets(g, rockRings(r, 20, 14, 16, 18), base);
  // nuggets breaking out of the lit faces
  for (let i = 0; i < 11; i++) {
    const a = r() * Math.PI * 2;
    const x = -8 + Math.cos(a) * 21 * Math.sqrt(r()) + (i > 8 ? 26 : 0);
    const y = i > 8 ? 2 - r() * 10 : -20 + Math.sin(a) * 17;
    const q = 3 + r() * 3.6;
    g.fillStyle = css(darker(base, 0.6), 0.8);
    g.beginPath();
    g.ellipse(x + 0.8, y + 1, q * 1.25, q, 0, 0, Math.PI * 2);
    g.fill();
    facets(g, rockRings(r, x, y * 2, q, q * 0.8, 6).map((ring) => ring.map((p) => [p[0], p[1], p[2]] as V3)), col, { gloss: shiny ? 0.5 : 0.2 });
    if (shiny) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.fillRect(x - 1.5, y - q * 0.9, 1.4, 1.4);
    }
    if (rgb && i < 3) glow.push({ x: x / 100, y: y / 100, r: 0.12, rgb });
  }
}

// ---------------------------------------------------------------- all kinds

const GROUND: Record<SurfacePalette, RGB> = {
  start: [90, 134, 58], greenwood: [54, 110, 44], stone: [112, 118, 88], swamp: [82, 96, 50], snow: [214, 226, 238], sand: [176, 154, 90], coast: [140, 162, 98], ash: [74, 64, 62], shadow: [62, 52, 84], sky: [164, 204, 158],
};

function paint(g: G, kind: NodeKind, pal: SurfacePalette, v: number, r: R, glow: NonNullable<FloraSprite['glow']>): void {
  const ls = LEAVES[pal];
  const l = ls[v % ls.length];
  const ground = GROUND[pal];
  const k = 0.9 + r() * 0.2;
  switch (kind) {
    case 'tree':
    case 'elder_tree': {
      const big = kind === 'elder_tree' ? 1.55 : k;
      if (pal === 'snow') pine(g, r, l, big * (kind === 'elder_tree' ? 1 : 1.02), true, ground);
      else if (pal === 'ash') charred(g, r, big * 1.05, glow);
      else if (pal === 'shadow') hexed(g, r, l, big * 1.05, glow, ground);
      else if (pal === 'swamp') willow(g, r, l, big, ground);
      else if (pal === 'sand') palm(g, r, l, big * 0.95, ground);
      else if (pal === 'coast' && v % 3) palm(g, r, l, big, ground);
      else if (kind === 'elder_tree') broadleaf(g, r, l, big, ground, false);
      else if (pal === 'stone' ? v % 2 : v % 6 === 5 || (pal === 'greenwood' && v % 3 === 2)) pine(g, r, leaf([48, 96, 66]), k, false, ground);
      else if (v % 6 === 4 && pal === 'start') broadleaf(g, r, leaf([142, 160, 62]), k, ground, true);
      else broadleaf(g, r, l, k, ground, false);
      if (kind === 'elder_tree' && pal !== 'ash') {
        for (let i = 0; i < 7; i++) {
          const x = (r() - 0.5) * 100;
          const y = -110 - r() * 90;
          g.fillStyle = 'rgba(255,240,170,0.9)';
          g.beginPath();
          g.arc(x, y, 1.8, 0, Math.PI * 2);
          g.fill();
          if (i < 4) glow.push({ x: x / 100, y: y / 100, r: 0.09, rgb: '255,230,140' });
        }
      }
      return;
    }
    case 'bush': {
      if (pal === 'ash' || pal === 'sand') {
        for (let i = 0; i < 9; i++) branch(g, r, (i - 4) * 3.4, 2, -Math.PI / 2 + (i - 4) * 0.24, 17 + r() * 8, 2.6, pal === 'ash' ? [84, 66, 62] : [142, 112, 66], 1);
      } else {
        const q = 0.95 + r() * 0.12;
        crown(g, r, l, [[0, -25 * q, 17 * q], [-17 * q, -15 * q, 15 * q], [17 * q, -14 * q, 15 * q], [-2, -11 * q, 18 * q]], 3.6, 1.15);
        if (pal === 'snow') {
          for (let i = 0; i < 9; i++) {
            g.fillStyle = i % 3 ? '#f4faff' : '#c3d6ea';
            g.beginPath();
            g.ellipse((r() - 0.5) * 38, -33 + r() * 14, 6, 2.6, 0, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
      const berry: RGB = pal === 'snow' ? [206, 50, 62] : pal === 'shadow' ? [200, 130, 255] : pal === 'sky' ? [255, 210, 90] : v % 2 ? [84, 74, 196] : [196, 52, 72];
      for (let i = 0; i < 10; i++) {
        const x = (r() * 2 - 1) * 25;
        const y = -7 - r() * 26 * (1 - Math.abs(x) / 40);
        g.fillStyle = css(darker(berry, 0.45));
        g.beginPath();
        g.arc(x + 0.5, y + 0.6, 3, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = css(berry);
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.fillRect(x - 1.3, y - 1.4, 1.2, 1.2);
      }
      foot(g, r, 24, ground, 7);
      return;
    }
    case 'rock':
      rocks(g, r, pal, k);
      foot(g, r, 26, ground, pal === 'snow' || pal === 'ash' ? 0 : 5);
      return;
    case 'iron_vein':
      return ore(g, r, ROCK[pal][0], [184, 104, 72], false, glow, null);
    case 'copper_vein':
      return ore(g, r, ROCK[pal][0], v % 3 ? [226, 136, 72] : [92, 176, 148], true, glow, null);
    case 'silver_vein':
      return ore(g, r, ROCK[pal][0], [214, 224, 238], true, glow, '210,225,255');
    case 'obsidian_vein': {
      facets(g, rockRings(r, 6, 0, 30, 20), [70, 58, 62]);
      for (const [x, y, w, h, d] of [[13, -10, 10, 48, 9], [-14, -5, 11, 44, -9], [0, 3, 13, 64, 3], [20, 9, 8, 28, 8], [-20, 11, 7, 24, -8]]) crystal(g, x, y, w, h, d, [56, 42, 78]);
      glow.push({ x: 0, y: -0.2, r: 0.16, rgb: '170,110,255' });
      return;
    }
    case 'frost_crystal':
    case 'star_crystal': {
      const col: RGB = kind === 'frost_crystal' ? [118, 192, 232] : [246, 208, 104];
      facets(g, rockRings(r, 0, 0, 27, 12), ROCK[pal][0], { top: ROCK[pal][1] });
      for (const [x, y, w, h, d] of [[13, -9, 9, 58, 12], [-13, -7, 10, 52, -13], [0, 1, 12, 78, 3], [19, 8, 7, 32, 11], [-20, 9, 7, 30, -10], [5, 13, 6, 22, 4]]) crystal(g, x, y, w, h * (0.9 + r() * 0.2), d, col);
      const rgb = kind === 'frost_crystal' ? '140,215,255' : '255,220,120';
      glow.push({ x: 0, y: -0.42, r: 0.26, rgb }, { x: -0.14, y: -0.24, r: 0.16, rgb });
      return;
    }
    case 'sun_cactus': {
      const col: RGB = [92, 140, 74];
      const limb = (x0: number, y0: number, x1: number, y1: number, w: number): void => {
        const gr = g.createLinearGradient(Math.min(x0, x1) - w, 0, Math.max(x0, x1) + w, 0);
        gr.addColorStop(0, css(lighter(col, 0.26)));
        gr.addColorStop(0.5, css(col));
        gr.addColorStop(1, css(darker(col, 0.55)));
        g.strokeStyle = gr;
        g.lineWidth = w * 2;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
        g.strokeStyle = css(darker(col, 0.5), 0.45);
        g.lineWidth = 1.1;
        for (const o of [-0.4, 0.15, 0.6]) {
          g.beginPath();
          g.moveTo(x0 + (x0 === x1 ? o * w : 0), y0 + (x0 === x1 ? 0 : o * w));
          g.lineTo(x1 + (x0 === x1 ? o * w : 0), y1 + (x0 === x1 ? 0 : o * w));
          g.stroke();
        }
        for (let i = 0; i < 7; i++) {
          const t = r();
          g.fillStyle = '#f4ecc8';
          g.fillRect(x0 + (x1 - x0) * t + (r() - 0.5) * w * 1.7, y0 + (y1 - y0) * t, 1, 2.4);
        }
      };
      const s = v % 2 ? 1 : -1;
      limb(0, 0, 0, -84, 10.5);
      limb(s * 8, -40, s * 25, -40, 7);
      limb(s * 25, -42, s * 25, -66, 7);
      limb(-s * 8, -28, -s * 22, -28, 6);
      limb(-s * 22, -30, -s * 22, -48, 6);
      for (const [x, y] of [[0, -95], [s * 25, -74], [-s * 22, -55]]) {
        for (let i = 0; i < 6; i++) {
          g.fillStyle = i % 2 ? '#ffb23e' : '#ff8a4a';
          g.beginPath();
          g.ellipse(x + (i - 2.5) * 1.9, y - 1, 2, 5, (i - 2.5) * 0.36, 0, Math.PI * 2);
          g.fill();
        }
        glow.push({ x: x / 100, y: y / 100, r: 0.1, rgb: '255,190,80' });
      }
      foot(g, r, 14, ground, 4);
      return;
    }
    case 'coral': {
      const col: RGB = ([[236, 98, 92], [240, 140, 88], [214, 92, 158]] as RGB[])[v % 3];
      facets(g, rockRings(r, 0, 2, 21, 9), [186, 172, 148]);
      for (let i = 0; i < 6; i++) branch(g, r, (i - 2.5) * 5, -5, -Math.PI / 2 + (i - 2.5) * 0.3, 19 + r() * 7, 6, col, 2);
      return;
    }
    case 'bog_lotus': {
      for (const [x, y, q] of [[-20, 0, 13], [18, 5, 12], [4, -10, 11]]) {
        g.fillStyle = '#2f5230';
        g.beginPath();
        g.ellipse(x + 1, y + 1.5, q, q * 0.5, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#5a8c46';
        g.beginPath();
        g.moveTo(x, y);
        g.ellipse(x, y, q, q * 0.48, 0, 0.4, Math.PI * 2 - 0.1);
        g.fill();
        g.strokeStyle = 'rgba(210,230,150,0.45)';
        g.lineWidth = 0.9;
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(i + 0.9) * q * 0.85, y + Math.sin(i + 0.9) * q * 0.4);
          g.stroke();
        }
      }
      for (const [n, len, c] of [[9, 17, '#d889b4'], [7, 14, '#f3b6d2'], [5, 10, '#fde6f0']] as [number, number, string][]) {
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * (2.5 / n);
          g.fillStyle = c;
          g.beginPath();
          g.ellipse(Math.cos(a) * len * 0.62, -7 + Math.sin(a) * len * 0.62, len * 0.52, 3.6, a, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = '#ffd766';
      g.beginPath();
      g.arc(0, -10, 3.4, 0, Math.PI * 2);
      g.fill();
      return;
    }
    case 'shadow_bloom': {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = css(i % 2 ? [60, 46, 88] : [82, 62, 116]);
        blade(g, (i - 2.5) * 4, 2, 24 + r() * 10, (i - 2.5) * 9, 6);
      }
      g.strokeStyle = '#54407a';
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(-7, -22, 0, -42);
      g.stroke();
      const gr = g.createRadialGradient(0, -46, 0, 0, -46, 26);
      gr.addColorStop(0, 'rgba(190,120,255,0.55)');
      gr.addColorStop(1, 'rgba(150,80,255,0)');
      g.fillStyle = gr;
      g.fillRect(-26, -72, 52, 52);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        g.fillStyle = i % 2 ? '#9a5cf0' : '#6e3cc8';
        g.beginPath();
        g.ellipse(Math.cos(a) * 9, -46 + Math.sin(a) * 6.6, 8.6, 4, a, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#f6e2ff';
      g.beginPath();
      g.arc(0, -47, 4, 0, Math.PI * 2);
      g.fill();
      glow.push({ x: 0, y: -0.46, r: 0.26, rgb: '180,110,255' });
      return;
    }
  }
}

/** Layer regions: own trees, bushes and rocks (floraLayers.ts); their gatherable plants and veins are in floraNodes.ts. */
function paintLayer(g: G, kind: NodeKind, pal: LayerPalette, v: number, r: R, out: FloraOut): void {
  const k = 0.9 + r() * 0.2;
  if (kind === 'tree' || kind === 'elder_tree') return LAYER_TREES[pal](g, r, v, kind === 'tree' ? k : 1.4, out);
  if (isLayerNode(kind)) return LAYER_NODES[kind](g, r, v, pal, out);
  if (kind === 'rock') return LAYER_ROCKS[pal](g, r, v, k, out);
  const vein = LAYER_VEINS[kind];
  if (!vein) return LAYER_BUSHES[pal](g, r, v, k, out);
  ore(g, r, LAYER_ROCK[pal][0], vein[0], vein[1], out.glow, vein[1] ? vein[0].join(',') : null);
  foot(g, r, 24, LAYER_GROUND[pal], 4);
}
const LAYER_VEINS: Partial<Record<NodeKind, [RGB, boolean]>> = {
  iron_vein: [[184, 104, 72], false], copper_vein: [[226, 136, 72], true], silver_vein: [[214, 224, 238], true],
};

/** Tall enough to hide a character: goes see-through in front of one. */
export const isTallFlora = (kind: NodeKind): boolean => kind === 'tree' || kind === 'elder_tree' || kind === 'kelp_forest' || kind === 'ambrosia_tree';

/**
 * Draws a sprite with its foot at (ax, ay), s = px per view unit, identity transform set. Swaying ones are sheared around the foot;
 * phase (the tile hash, 0..1) keeps neighbours out of step.
 */
export function drawFlora(ctx: CanvasRenderingContext2D, sp: FloraSprite, ax: number, ay: number, s: number, now: number, phase: number): void {
  if (!sp.sway) {
    ctx.drawImage(sp.c, ax + sp.x * s, ay + sp.y * s, sp.w * s, sp.h * s);
    return;
  }
  const lean = (Math.sin(now * 0.0011 + phase * 40) + 0.4 * Math.sin(now * 0.0023 + phase * 90)) * sp.sway;
  ctx.setTransform(1, 0, lean / sp.y, 1, ax, ay);
  ctx.drawImage(sp.c, sp.x * s, sp.y * s, sp.w * s, sp.h * s);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
