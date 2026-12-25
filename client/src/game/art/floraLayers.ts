/**
 * Plants and stones of the layer regions (shared/layers.ts): every palette has its own shapes for tree, bush and rock, and the twelve
 * layer nodes are in floraNodes.ts. Called by flora.ts; brushes in floraKit.ts.
 * Units: 1/100 view unit, foot at (0, 0), y down.
 */
import { blade, css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB, ZonePaletteName } from '../zonePalette';
import { bead, bez, branch, cap, crown, crystal, drum, facets, foot, halo, leaf, petal, ramp, rockRings, strand, trunk, tube, type Blob, type G, type P2, type R } from './floraKit';

export type LayerPalette = Extract<ZonePaletteName, 'canopy' | 'ironroot' | 'stonehalls' | 'grotto' | 'serpent' | 'reef' | 'atlantis' | 'dragonsky' | 'crypts' | 'abyss' | 'divine' | 'fallen'>;
export const LAYER_PALETTES: LayerPalette[] = ['canopy', 'ironroot', 'stonehalls', 'grotto', 'serpent', 'reef', 'atlantis', 'dragonsky', 'crypts', 'abyss', 'divine', 'fallen'];
const LAYER_SET = new Set<string>(LAYER_PALETTES);
export const isLayerPalette = (p: string): p is LayerPalette => LAYER_SET.has(p);

/** What a painter reports besides the picture (see FloraSprite in flora.ts). */
export interface FloraOut {
  glow: { x: number; y: number; r: number; rgb: string }[];
  sway?: number;
  light?: { r: number; rgb: RGB };
}
export const spot = (o: FloraOut, x: number, y: number, q: number, c: RGB): void => {
  o.glow.push({ x: x / 100, y: y / 100, r: q, rgb: `${c[0]},${c[1]},${c[2]}` });
};

/** Ground colour at the foot (grass blades that hide the hard line). */
export const LAYER_GROUND: Record<LayerPalette, RGB> = {
  canopy: [94, 148, 58], ironroot: [76, 104, 52], stonehalls: [92, 104, 80], grotto: [52, 130, 112], serpent: [88, 126, 66], reef: [70, 146, 108],
  atlantis: [58, 126, 128], dragonsky: [150, 156, 80], crypts: [98, 104, 84], abyss: [112, 44, 52], divine: [160, 200, 104], fallen: [92, 84, 108],
};
export const LAYER_ROCK: Record<LayerPalette, [RGB, RGB | undefined]> = {
  canopy: [[136, 128, 108], [104, 150, 66]], ironroot: [[124, 94, 70], undefined], stonehalls: [[126, 118, 116], undefined], grotto: [[84, 102, 124], undefined],
  serpent: [[182, 138, 96], undefined], reef: [[150, 134, 138], undefined], atlantis: [[128, 146, 158], undefined], dragonsky: [[186, 140, 106], undefined],
  crypts: [[112, 114, 130], undefined], abyss: [[74, 52, 58], undefined], divine: [[226, 220, 208], undefined], fallen: [[122, 110, 134], undefined],
};

export const LEAF = {
  canopy: [leaf([112, 168, 62]), leaf([86, 152, 66]), leaf([140, 178, 70])],
  teal: leaf([48, 158, 142], [180, 255, 240]),
  sea: leaf([58, 134, 84], [220, 230, 120]),
  blue: leaf([44, 118, 140], [160, 240, 240]),
  pine: leaf([92, 122, 62], [240, 214, 110]),
  yew: leaf([62, 78, 72], [170, 220, 200]),
  blood: leaf([148, 34, 46], [255, 130, 80]),
  gold: leaf([222, 172, 64], [255, 246, 180]),
  goldPale: leaf([238, 210, 128], [255, 252, 220]),
};
const PINK: RGB[] = [[244, 158, 196], [250, 236, 214], [186, 150, 238]];

type Painter = (g: G, r: R, v: number, k: number, o: FloraOut) => void;

// ---------------------------------------------------------------- canopy: honey-barked blossom trees with hanging garlands

function canopyTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const bark: RGB = [166, 134, 98];
  const l = LEAF.canopy[v % 3];
  const bloom = PINK[(v >> 1) % 3];
  if (v % 3 === 2) {
    // two trunks grown around each other, a flat wide crown
    for (const s of [1, -1]) tube(g, bez([s * 11 * k, 0], [-s * 26 * k, -48 * k], [s * 7 * k, -104 * k], 16), 13 * k, 7 * k, s > 0 ? darker(bark, 0.14) : bark);
    for (const s of [-1, 0, 1]) tube(g, bez([0, -98 * k], [s * 18 * k, -112 * k], [s * 46 * k, -126 * k]), 7 * k, 3 * k, bark);
    for (let i = 0; i < 9; i++) strand(g, r, (i - 4) * 14 * k + (r() - 0.5) * 6, -116 * k, (26 + r() * 30) * k, l, i % 2 ? bloom : null);
    crown(g, r, l, [[-40 * k, -126 * k, 24 * k], [42 * k, -128 * k, 24 * k], [0, -142 * k, 28 * k], [-20 * k, -134 * k, 25 * k], [24 * k, -138 * k, 25 * k], [-62 * k, -120 * k, 14 * k], [64 * k, -120 * k, 14 * k]], 4);
  } else {
    const s = v % 2 ? 1 : -1;
    tube(g, [...bez([0, 0], [s * 24 * k, -34 * k], [s * 4 * k, -66 * k], 10), ...bez([s * 4 * k, -66 * k], [-s * 14 * k, -88 * k], [-s * 4 * k, -112 * k], 8)], 19 * k, 8 * k, bark);
    for (const q of [-1, 1]) tube(g, [[q * 6 * k, -4], [q * 15 * k, 1], [q * 22 * k, 3]], 9 * k, 3 * k, bark);
    tube(g, bez([s * 6 * k, -62 * k], [s * 34 * k, -72 * k], [s * 46 * k, -98 * k]), 8 * k, 4 * k, bark);
    tube(g, bez([0, -80 * k], [-s * 30 * k, -88 * k], [-s * 40 * k, -112 * k]), 7 * k, 4 * k, bark);
    for (let i = 0; i < 5; i++) strand(g, r, (i - 2) * 20 * k, -112 * k, (22 + r() * 14) * k, l, null);
    crown(g, r, l, [[s * 46 * k, -110 * k, 22 * k], [-s * 40 * k, -122 * k, 24 * k], [0, -148 * k, 30 * k], [s * 22 * k, -134 * k, 26 * k], [-s * 18 * k, -136 * k, 27 * k], [0, -124 * k, 24 * k]], 4.1);
    for (let i = 0; i < 9; i++) strand(g, r, (r() * 2 - 1) * 60 * k, (-112 + r() * 8) * k, (26 + r() * 34) * k, l, i % 4 === 3 ? null : bloom);
  }
  // blossoms on the crown
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.3;
    const d = Math.sqrt(r());
    const x = Math.cos(a) * d * 48 * k;
    const y = (-134 + Math.sin(a) * d * 24) * k;
    for (let j = 0; j < 5; j++) {
      g.fillStyle = css(j % 2 ? bloom : lighter(bloom, 0.4));
      g.beginPath();
      g.ellipse(x + Math.cos(j * 1.26) * 2.4, y + Math.sin(j * 1.26) * 2, 2.2, 1.6, j * 1.26, 0, 6.3);
      g.fill();
    }
    g.fillStyle = '#ffe08a';
    g.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
  }
  foot(g, r, 16 * k, LAYER_GROUND.canopy);
  o.sway = 0.018;
}

// ---------------------------------------------------------------- ironroot: giant mushrooms

const AMBER: RGB = [255, 182, 74];
function ironrootTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const stem: RGB = [206, 188, 156];
  if (v % 3 === 0) {
    // broad parasol with a skirt
    const lean = (r() - 0.5) * 18 * k;
    tube(g, bez([0, 0], [-lean * 0.6, -50 * k], [lean, -112 * k], 14), 22 * k, 13 * k, stem);
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = 'rgba(120,92,64,0.35)';
      g.lineWidth = 1;
      const x = (r() - 0.5) * 14 * k;
      const y = -r() * 90 * k;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 1, y - 9 * k);
      g.stroke();
    }
    g.fillStyle = css([232, 214, 180]);
    g.beginPath();
    g.moveTo(lean - 7 * k, -94 * k);
    for (let i = 0; i <= 8; i++) g.lineTo(lean + (i / 4 - 1) * 18 * k, (-78 + (i % 2) * 5 + (4 - Math.abs(i - 4)) * 1.6) * k);
    g.lineTo(lean + 7 * k, -94 * k);
    g.fill();
    halo(g, lean, -92 * k, 48 * k, AMBER, 0.4);
    cap(g, r, lean, -110 * k, 64 * k, 52 * k, v > 2 ? [150, 78, 46] : [168, 58, 44], { spots: [244, 224, 184], rim: [214, 160, 110], peak: 0.62 });
    spot(o, lean, -98 * k, 0.2, AMBER);
    tube(g, [[20 * k, 2], [20 * k, -14 * k]], 6 * k, 5 * k, stem);
    cap(g, r, 20 * k, -14 * k, 11 * k, 11 * k, [168, 84, 50], { spots: [244, 224, 184] });
  } else if (v % 3 === 1) {
    // tall bells that shine from inside
    const bells: [number, number, number][] = [[-20, 74, 19], [21, 96, 22], [0, 138, 28]];
    for (const [x, h, w] of bells) {
      tube(g, bez([x * 0.25 * k, 0], [x * 1.4 * k, -h * 0.5 * k], [x * k, -h * k], 12), 11 * k, 6 * k, [178, 166, 140]);
      halo(g, x * k, (-h + 18) * k, w * 1.5 * k, AMBER, 0.42);
      // drops of light under the rim
      for (let i = -2; i <= 2; i++) bead(g, (x + i * w * 0.36) * k, (-h + w * 0.42 + 5 + (i % 2 ? 4 : 0)) * k, 1.7 * k, AMBER);
      cap(g, r, x * k, (-h + 4) * k, w * k, w * 1.75 * k, [132, 92, 52], { rim: AMBER, peak: 0.42 });
      spot(o, x * k, (-h + 12) * k, 0.16, AMBER);
    }
    o.light = { r: 2.2, rgb: AMBER };
  } else {
    // a broken giant root with shelves of bracket fungus
    const root: RGB = [104, 74, 52];
    trunk(g, r, 128 * k, 15 * k, 16 * k, root);
    for (const [a, q] of [[-2.1, 30], [-1.2, 26], [-0.6, 20]]) tube(g, bez([14 * k, -122 * k], [14 * k + Math.cos(a) * q * 0.4 * k, (-122 - q * 0.7) * k], [14 * k + Math.cos(a) * q * k, (-122 + Math.sin(a) * q) * k]), 11 * k, 2.5 * k, root);
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1;
      const y = (-22 - i * 15) * k;
      const x = 16 * k * (y / (-128 * k)) ** 2 + s * 13 * k;
      const w = (24 - i * 1.7) * k;
      const c: RGB = [206 - i * 6, 128 + i * 5, 62];
      for (const [d, col, ww] of [[3.2, darker(c, 0.5), 1], [0, c, 1], [-1.2, lighter(c, 0.35), 0.66]] as [number, RGB, number][]) {
        g.fillStyle = css(col);
        g.beginPath();
        g.ellipse(x, y + d * k, w * ww, w * 0.36 * ww, s * 0.08, 0, 6.3);
        g.fill();
      }
      g.strokeStyle = 'rgba(255,236,190,0.75)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(x, y, w, w * 0.36, s * 0.08, 0.15, 3);
      g.stroke();
    }
  }
  foot(g, r, 18 * k, LAYER_GROUND.ironroot, 7);
}

// ---------------------------------------------------------------- stonehalls: petrified trees

/** A slate plate: disc with a thick front edge. */
function plate(g: G, x: number, y: number, w: number, t: number, col: RGB, top: RGB): void {
  g.fillStyle = css(darker(col, 0.5));
  g.beginPath();
  g.ellipse(x, y + t, w, w * 0.3, 0, 0, Math.PI);
  g.lineTo(x - w, y);
  g.lineTo(x + w, y);
  g.fill();
  const gr = g.createLinearGradient(x - w, y, x + w, y);
  gr.addColorStop(0, css(lighter(top, 0.3)));
  gr.addColorStop(0.5, css(top));
  gr.addColorStop(1, css(darker(top, 0.35)));
  g.fillStyle = gr;
  g.beginPath();
  g.ellipse(x, y, w, w * 0.3, 0, 0, 6.3);
  g.fill();
}
const EMBERMOSS: RGB = [255, 198, 96];
function stonehallsTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const stone: RGB = [138, 126, 120];
  if (v % 3 === 0) {
    // stone pine: plates of slate instead of needles
    trunk(g, r, 158 * k, 10 * k, 0, stone);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const w = (50 - 38 * t) * k * (0.9 + r() * 0.2);
      const x = (i % 2 ? 1 : -1) * (5 - t * 3) * k;
      const y = (-44 - i * 20) * k;
      for (let j = 0; j < 4; j++) {
        const hx = x + (r() * 2 - 1) * w * 0.8;
        g.fillStyle = css(darker(stone, 0.35));
        g.beginPath();
        g.moveTo(hx - 2.2 * k, y + w * 0.16);
        g.lineTo(hx + 2.2 * k, y + w * 0.16);
        g.lineTo(hx, y + w * 0.16 + (9 + r() * 9) * k);
        g.fill();
      }
      plate(g, x, y, w, 5 * k, stone, i % 3 === 1 ? [150, 128, 84] : [150, 142, 136]);
    }
  } else if (v % 3 === 1) {
    // a snag turned to stone, beards of ember moss shine on its arms
    trunk(g, r, 84 * k, 12 * k, 10 * k, stone);
    const tips: [number, number][] = [];
    for (const a of [-2.5, -1.75, -1.1, -0.45]) branch(g, r, 9 * k, -78 * k, a, 34 * k, 9 * k, stone, 1, tips);
    for (const [x, y] of tips) {
      const len = (20 + r() * 26) * k;
      for (let j = 0; j < 7; j++) {
        const dx = (j - 3) * 2.2 * k;
        const ll = len * (1 - Math.abs(j - 3) * 0.2);
        const gr = g.createLinearGradient(0, y, 0, y + ll);
        gr.addColorStop(0, 'rgba(150,104,40,0.95)');
        gr.addColorStop(1, 'rgba(255,214,120,0.95)');
        g.strokeStyle = gr;
        g.lineWidth = 2 * k;
        g.beginPath();
        g.moveTo(x + dx * 0.4, y);
        g.quadraticCurveTo(x + dx, y + ll * 0.5, x + dx * 0.9 + (r() - 0.5) * 3, y + ll);
        g.stroke();
      }
      halo(g, x, y + len * 0.8, 15 * k, EMBERMOSS, 0.5);
      if (o.glow.length < 5) spot(o, x, y + len * 0.8, 0.14, EMBERMOSS);
    }
    o.light = { r: 2, rgb: EMBERMOSS };
  } else {
    // stalagmites banded with mineral
    const spire = (x: number, y: number, w: number, h: number): void => {
      const n = 7;
      facets(g, [0, 0.18, 0.4, 0.65, 0.88, 1].map((t, i) => Array.from({ length: n }, (_, j) => {
        const a = (j / n) * 6.283 + i * 0.12;
        const q = w * (1 - t) ** 0.8 * (0.9 + r() * 0.2) + 1;
        return [x + Math.cos(a) * q, y + Math.sin(a) * q, h * t] as [number, number, number];
      })), stone);
      for (let i = 1; i < h / 20; i++) {
        const q = w * (1 - (i * 20) / h) ** 0.8 * 0.92;
        g.strokeStyle = i % 2 ? 'rgba(120,186,156,0.6)' : 'rgba(226,156,92,0.6)';
        g.lineWidth = 1.8 * k;
        g.beginPath();
        g.ellipse(x, y / 2 - i * 20, q, q * 0.42, 0, 0.35, 2.8);
        g.stroke();
      }
    };
    spire(12 * k, -10, 25 * k, 168 * k);
    spire(-18 * k, 4, 20 * k, 108 * k);
    spire(24 * k, 16, 13 * k, 52 * k);
  }
  for (let i = 0; i < 5; i++) facets(g, rockRings(r, (r() * 2 - 1) * 26 * k, 8 + r() * 8, 4 + r() * 4, 4 + r() * 4, 6), stone);
}

// ---------------------------------------------------------------- grotto: crystal growth and living light

const CYAN: RGB = [120, 240, 250];
function grottoTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  if (v % 3 === 0) {
    // a trunk of fused crystal that bursts into a crown of prisms
    const c: RGB = v > 2 ? [170, 130, 226] : [86, 176, 214];
    for (const [x, y, w, h, d] of [[12, -8, 9, 74, -8], [-12, -4, 10, 82, 10], [0, 4, 11, 96, 0]]) crystal(g, x * k, y, w * k, h * k, d * k, darker(c, 0.25));
    halo(g, 0, -104 * k, 62 * k, c, 0.4);
    const rays: [number, number, number][] = [];
    for (let i = 0; i < 13; i++) rays.push([-Math.PI / 2 + (i - 6) * 0.29 + (r() - 0.5) * 0.12, 46 + r() * 26 - Math.abs(i - 6) * 1.5, 7 + r() * 3]);
    rays.sort((a, b) => Math.abs(b[0] + 1.57) - Math.abs(a[0] + 1.57));
    for (const [a, len, w] of rays) {
      g.save();
      g.translate(Math.cos(a) * 8 * k, -92 * k + Math.sin(a) * 6 * k);
      g.rotate(a + Math.PI / 2);
      for (const [x0, x1, x2, col] of [[-1, -0.25, 0.1, lighter(c, 0.5)], [-0.25, 0.5, 0.1, c], [0.5, 1, 0.1, darker(c, 0.42)]] as [number, number, number, RGB][]) {
        g.fillStyle = css(col, 0.94);
        g.beginPath();
        g.moveTo(x0 * w * 0.5 * k, 0);
        g.lineTo(x0 * w * k, -len * 0.74 * k);
        g.lineTo(x2 * w * k, -len * k);
        g.lineTo(x1 * w * k, -len * 0.74 * k);
        g.lineTo(x1 * w * 0.5 * k, 0);
        g.fill();
      }
      g.restore();
    }
    spot(o, 0, -110 * k, 0.3, c);
    spot(o, 0, -60 * k, 0.16, c);
    o.light = { r: 2.6, rgb: c };
  } else if (v % 3 === 1) {
    // jelly lanterns on bent stalks
    for (const [x, h, w, s] of [[-14, 84, 17, -1], [6, 142, 25, 1], [24, 62, 13, 1]]) {
      const top: P2 = [(x + s * 26) * k, (-h + 8) * k];
      tube(g, bez([x * 0.4 * k, 0], [(x - s * 18) * k, -h * 1.15 * k], top, 14), 7 * k, 3 * k, [40, 116, 126]);
      halo(g, top[0], top[1] + 12 * k, w * 2 * k, CYAN, 0.42);
      for (let i = -3; i <= 3; i++) {
        g.strokeStyle = css(i % 2 ? [180, 250, 255] : [220, 170, 255], 0.75);
        g.lineWidth = 1.4 * k;
        g.beginPath();
        g.moveTo(top[0] + i * w * 0.25 * k, top[1] + 14 * k);
        g.bezierCurveTo(top[0] + i * w * 0.4 * k, top[1] + 24 * k, top[0] + i * w * 0.15 * k, top[1] + 30 * k, top[0] + i * w * 0.32 * k, top[1] + (34 + r() * 14) * k);
        g.stroke();
      }
      cap(g, r, top[0], top[1] + 14 * k, w * k, w * 1.1 * k, [62, 174, 190], { rim: [200, 255, 255], peak: 0.62 });
      spot(o, top[0], top[1] + 10 * k, 0.2, CYAN);
    }
    foot(g, r, 14 * k, LAYER_GROUND.grotto);
    o.light = { r: 2.8, rgb: CYAN };
    o.sway = 0.02;
  } else {
    // giant fiddleheads, spirals tipped with light
    for (const [x, h, q, s] of [[-18, 74, 15, -1], [20, 92, 17, 1], [0, 132, 24, v > 2 ? 1 : -1]]) {
      const pts: P2[] = bez([x * 0.3 * k, 0], [(x - s * 14) * k, -h * 0.7 * k], [(x - s * 2) * k, -h * k], 12);
      const stalk = pts.length;
      for (let i = 1; i <= 26; i++) {
        const a = Math.PI + (i / 26) * Math.PI * 3.1;
        const q2 = q * (1 - i / 30) * k;
        pts.push([(x - s * 2) * k + s * (q * k + Math.cos(a) * q2), -h * k + Math.sin(a) * q2]);
      }
      for (let i = 2; i < stalk + 14; i++) {
        const a = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) - s * 1.4;
        petal(g, pts[i][0], pts[i][1], a, 11 * k, 2.8 * k, [84, 196, 168], 0, false);
      }
      tube(g, pts, 10 * k, 3.4 * k, [44, 138, 130], 0.34);
      const e = pts[pts.length - 1];
      bead(g, e[0], e[1], 4.2 * k, CYAN);
      spot(o, e[0], e[1], 0.16, CYAN);
    }
    foot(g, r, 15 * k, LAYER_GROUND.grotto);
    o.light = { r: 1.8, rgb: CYAN };
  }
}

// ---------------------------------------------------------------- serpent: jungle by the canals

/** A feather frond along points. */
export function frond(g: G, r: R, pts: P2[], w: number, col: RGB, lit: number, k: number): void {
  tube(g, pts, 3 * k, 1.2 * k, darker(col, 0.25));
  const n = pts.length - 1;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    const len = w * Math.sin(Math.min(1, t * 0.9 + 0.12) * Math.PI) + 2;
    for (const s of [-1, 1]) {
      const c = s < 0 === Math.cos(a) > 0 ? lighter(col, lit) : darker(col, 0.2 - lit * 0.4);
      g.strokeStyle = css(mixRgb(c, col, r() * 0.4));
      g.lineWidth = 2.6 * k;
      g.beginPath();
      g.moveTo(pts[i][0], pts[i][1]);
      g.quadraticCurveTo(pts[i][0] + Math.cos(a + s) * len * 0.6, pts[i][1] + Math.sin(a + s) * len * 0.6, pts[i][0] + Math.cos(a + s * 0.7) * len, pts[i][1] + Math.sin(a + s * 0.7) * len + len * 0.16);
      g.stroke();
    }
  }
}
function serpentTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  o.sway = 0.014;
  if (v % 3 === 0) {
    // tree fern: scaled trunk, long arching fronds, curled young ones
    const s = v > 2 ? 1 : -1;
    const top: P2 = [s * 14 * k, -98 * k];
    const tr = bez([0, 0], [-s * 10 * k, -50 * k], top, 34);
    tube(g, tr, 19 * k, 11 * k, [104, 74, 54]);
    for (let i = 0; i < 34; i++) {
      g.fillStyle = css(i % 2 ? [74, 52, 42] : [146, 108, 74]);
      g.beginPath();
      g.ellipse(tr[i][0] + (((i * 7) % 5) - 2) * 3 * k * (1 - i / 80), tr[i][1], 3.2 * k, 2 * k, 0.2, 0, Math.PI);
      g.fill();
    }
    const list = Array.from({ length: 12 }, (_, i) => (i / 12) * 6.283 + r() * 0.3).sort((a, b) => Math.sin(a) - Math.sin(b));
    for (const a of list) {
      const dx = Math.cos(a) * 62 * k;
      const dy = Math.sin(a) * 20 * k;
      frond(g, r, bez(top, [top[0] + dx * 0.55, top[1] - 42 * k + dy], [top[0] + dx, top[1] + 12 * k + dy], 15), 15 * k, Math.sin(a) < 0 ? [54, 108, 48] : [82, 148, 56], 0.18 - Math.cos(a) * 0.14, k);
    }
    for (const q of [-1, 1]) {
      const pts: P2[] = bez(top, [top[0] + q * 3 * k, top[1] - 24 * k], [top[0] + q * 9 * k, top[1] - 36 * k], 6);
      for (let i = 1; i < 14; i++) pts.push([top[0] + q * (15 - Math.cos(i * 0.5) * 6 * (1 - i / 18)) * k, top[1] - (36 + Math.sin(i * 0.5) * 7 * (1 - i / 18)) * k]);
      tube(g, pts, 4 * k, 2 * k, [150, 176, 80]);
    }
  } else if (v % 3 === 1) {
    // fan palm: round pleated leaves on long stalks
    const s = v > 2 ? -1 : 1;
    const top: P2 = [s * 8 * k, -104 * k];
    const tr = bez([0, 0], [s * 12 * k, -46 * k], top, 12);
    tube(g, tr, 12 * k, 9 * k, [150, 120, 84]);
    for (let i = 1; i < 11; i++) {
      g.strokeStyle = 'rgba(80,56,40,0.6)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(tr[i][0], tr[i][1], 5.4 * k, 2 * k, 0, 0.2, 2.9);
      g.stroke();
    }
    const fans: [number, number, number][] = [[-52, 0, 0], [52, 0, 0], [-38, -34, 0], [40, -34, 0], [0, -52, 0], [-26, 6, 1], [28, 8, 1], [2, -16, 1]];
    for (const [x, y, front] of fans) {
      const c: P2 = [top[0] + x * k, top[1] + y * k];
      tube(g, bez(top, [top[0] + x * 0.4 * k, top[1] + (y - 18) * k], c, 8), 3.6 * k, 2.2 * k, [126, 150, 70]);
      const base = Math.atan2(y - 8, x || 0.1);
      const col: RGB = front ? [104, 162, 62] : [70, 128, 54];
      for (let i = 0; i < 13; i++) {
        const a = base + (i - 6) * 0.33;
        const len = (27 - Math.abs(i - 6) * 1.3) * k;
        petal(g, c[0], c[1], a, len, 3.4 * k, i % 2 ? col : lighter(col, 0.12), len * 0.06, false);
      }
    }
  } else {
    // wild banana: paddle leaves, a purple flower and green fruit
    for (let i = 0; i < 4; i++) tube(g, bez([(i - 1.5) * 4 * k, 2], [(i - 1.5) * 5 * k, -30 * k], [(i - 1.5) * 2 * k, -58 * k]), 11 * k, 7 * k, i % 2 ? [146, 160, 82] : [118, 128, 66]);
    const list: [number, number, number, number][] = [[-1.15, 78, 16, 0], [-2.05, 80, 16, 0], [-0.55, 74, 15, 0], [-2.6, 74, 15, 0], [-1.6, 96, 17, 1], [-0.1, 58, 13, 1], [-3.05, 58, 13, 1]];
    for (const [a, len, w, front] of list) {
      const col: RGB = front ? [112, 176, 66] : [76, 142, 58];
      const bend = (Math.cos(a) > 0 ? 1 : -1) * 22 * k;
      petal(g, 0, -56 * k, a, len * k, w * k, col, bend);
      g.save();
      g.translate(0, -56 * k);
      g.rotate(a);
      g.strokeStyle = css(darker(col, 0.35), 0.4);
      g.lineWidth = 0.8;
      for (let i = 2; i < 9; i++) for (const s of [-1, 1]) {
        const t = i / 10;
        g.beginPath();
        g.moveTo(len * t * k, bend * t * t * 0.7);
        g.lineTo(len * (t + 0.07) * k, bend * t * t * 0.7 + s * w * 0.6 * k);
        g.stroke();
      }
      g.restore();
    }
    tube(g, bez([4 * k, -60 * k], [28 * k, -66 * k], [28 * k, -38 * k]), 4 * k, 3 * k, [126, 150, 70]);
    for (let i = 0; i < 8; i++) petal(g, 28 * k, (-54 + (i >> 1) * 4) * k, i % 2 ? 0.5 : 2.6, 10 * k, 2.6 * k, [178, 190, 70], i % 2 ? -4 : 4, false);
    petal(g, 28 * k, -40 * k, 1.57, 19 * k, 7 * k, [150, 44, 104], 0);
  }
  foot(g, r, 16 * k, LAYER_GROUND.serpent);
}

// ---------------------------------------------------------------- reef: corals as tall as trees

function reefTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  facets(g, rockRings(r, 0, 0, 26 * k, 13 * k), LAYER_ROCK.reef[0], { top: [206, 190, 156] });
  if (v % 3 === 0) {
    // sea fan: a flat net of veins
    const col: RGB = v > 2 ? [236, 122, 62] : [196, 72, 150];
    const veins: [P2, P2, number][] = [];
    const grow = (x: number, y: number, a: number, len: number, w: number, d: number): void => {
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      veins.push([[x, y], [nx, ny], w]);
      if (!d) return;
      const n = d > 3 ? 3 : 2;
      for (let i = 0; i < n; i++) grow(nx, ny, a + (i - (n - 1) / 2) * (0.62 - (5 - d) * 0.045) + (r() - 0.5) * 0.2, len * 0.79, w * 0.66, d - 1);
    };
    grow(0, -8 * k, -Math.PI / 2 + (r() - 0.5) * 0.12, 34 * k, 9 * k, 5);
    for (const [dx, c, q] of [[1, darker(col, 0.5), 1.25], [0, col, 1], [-0.6, lighter(col, 0.4), 0.36]] as [number, RGB, number][]) {
      g.strokeStyle = css(c);
      for (const [a, b, w] of veins) {
        g.lineWidth = Math.max(0.7, w * q);
        g.beginPath();
        g.moveTo(a[0] + dx * w * 0.2, a[1]);
        g.lineTo(b[0] + dx * w * 0.2, b[1]);
        g.stroke();
      }
    }
    o.sway = 0.05;
  } else if (v % 3 === 1) {
    // staghorn tree with pale tips
    const col: RGB = v > 2 ? [88, 168, 188] : [232, 128, 96];
    const tips: [number, number][] = [];
    for (const [a, len] of [[-2.35, 40], [-1.95, 48], [-1.57, 54], [-1.2, 48], [-0.8, 40]]) branch(g, r, (a + 1.57) * 12 * k, -10 * k, a, len * k, 13 * k, col, 2, tips);
    for (const [x, y] of tips) {
      g.fillStyle = css(lighter(col, 0.7));
      g.beginPath();
      g.arc(x, y, 3.4 * k, 0, 6.3);
      g.fill();
    }
  } else {
    // organ of tube sponges
    const cols: RGB[] = v > 2 ? [[232, 190, 66], [214, 160, 48]] : [[146, 96, 196], [116, 84, 180]];
    const tubes: [number, number, number, number][] = [[-22, -8, 9, 84], [20, -10, 10, 112], [0, -4, 12, 142], [-32, 6, 8, 48], [32, 4, 8, 66], [-10, 12, 9, 68], [14, 12, 8, 44]];
    tubes.sort((a, b) => a[1] - b[1]);
    for (const [i, [x, y, w, h]] of tubes.entries()) {
      const c = cols[i % 2];
      const lean = x * 0.42;
      tube(g, bez([x * 0.7 * k, y / 2 - 4], [x * k, -h * 0.5 * k], [(x + lean) * k, -h * k], 10), w * 1.5 * k, w * 2 * k, c, 0.3);
      const ty = -h * k - w * 0.7 * k;
      g.fillStyle = css(lighter(c, 0.45));
      g.beginPath();
      g.ellipse((x + lean) * k, ty, w * k, w * 0.5 * k, 0, 0, 6.3);
      g.fill();
      g.fillStyle = css(darker(c, 0.75));
      g.beginPath();
      g.ellipse((x + lean) * k, ty, w * 0.68 * k, w * 0.32 * k, 0, 0, 6.3);
      g.fill();
      for (let j = 0; j < 8; j++) {
        const t = 0.1 + r() * 0.8;
        g.fillStyle = css(darker(c, 0.4), 0.5);
        g.beginPath();
        g.ellipse((x * (0.7 + 0.3 * t) + lean * t * t) * k + (r() - 0.4) * w * k, -h * t * k, 1.6, 1.1, 0, 0, 6.3);
        g.fill();
      }
    }
  }
}

// ---------------------------------------------------------------- atlantis: columns in the weed, sea lilies

const MARBLE: RGB = [208, 222, 226];
/** A wavy ribbon that stands in the water. */
export function weedLeaf(g: G, r: R, x: number, y: number, len: number, w: number, col: RGB, lean: number): void {
  const n = 12;
  const ph = r() * 6;
  const at = (i: number): P2 => [x + lean * (i / n) ** 1.6 + Math.sin(i * 0.8 + ph) * w * 0.55, y - (len * i) / n];
  for (const s of [-1, 1]) {
    g.fillStyle = css(s < 0 ? lighter(col, 0.2) : darker(col, 0.26));
    g.beginPath();
    g.moveTo(...at(0));
    for (let i = 1; i <= n; i++) {
      const p = at(i);
      const q = w * Math.sin(Math.PI * Math.min(1, (i / n) * 0.86 + 0.14)) * (0.9 + 0.3 * Math.sin(i * 1.7 + ph));
      g.lineTo(p[0] + s * q, p[1]);
    }
    for (let i = n; i >= 0; i--) g.lineTo(...at(i));
    g.fill();
  }
}
const SEA_LIGHT: RGB = [130, 226, 255];
function atlantisTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  if (v % 3 === 0) {
    // a broken column that weed has made its trunk
    drum(g, 0, 0, 24 * k, 9 * k, MARBLE, 1);
    drum(g, 0, -8 * k, 16 * k, 106 * k, MARBLE, 7, 14 * k, r);
    const l = LEAF.blue;
    for (let i = 0; i < 9; i++) weedLeaf(g, r, (i - 4) * 4 * k, -106 * k + Math.abs(i - 4) * 2, (44 + r() * 32 - Math.abs(i - 4) * 5) * k, 5 * k, i % 2 ? l.mid : [66, 146, 122], (i - 4) * 11 * k);
    for (let i = 0; i < 9; i++) strand(g, r, (r() * 2 - 1) * 19 * k, -106 * k + r() * 8, (28 + r() * 46) * k, l, null, 4);
    crown(g, r, l, [[-15 * k, -106 * k, 9 * k], [14 * k, -107 * k, 10 * k], [0, -104 * k, 11 * k]], 3.4);
    crown(g, r, l, [[-19 * k, -7 * k, 9 * k], [17 * k, -4 * k, 11 * k]], 3.2);
    // stone does not bend: only a breath of movement
    o.sway = 0.008;
  } else if (v % 3 === 1) {
    // sea lily: jointed stalk, a cup of feather arms
    const s = v > 2 ? 1 : -1;
    const top: P2 = [s * 12 * k, -104 * k];
    const pts = bez([0, 0], [-s * 16 * k, -54 * k], top, 20);
    tube(g, pts, 11 * k, 7 * k, [196, 176, 150]);
    for (let i = 1; i < 20; i++) {
      g.strokeStyle = 'rgba(96,84,96,0.5)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(pts[i][0], pts[i][1], (5.2 - i * 0.09) * k, 1.8 * k, 0, 0.1, 3);
      g.stroke();
    }
    const col: RGB = v > 2 ? [236, 170, 86] : [226, 118, 136];
    halo(g, top[0], top[1] - 26 * k, 56 * k, col, 0.24);
    for (const [i, a] of [-2.75, -0.4, -2.4, -0.75, -2.05, -1.1, -1.57].entries()) {
      const len = 62 * k;
      const e: P2 = [top[0] + Math.cos(a) * len, top[1] + Math.sin(a) * len * 0.95];
      frond(g, r, bez(top, [top[0] + Math.cos(a) * len * 0.9, top[1] + Math.sin(a) * len * 0.3], e, 13), 10 * k, i < 2 ? darker(col, 0.2) : col, 0.22 - Math.cos(a) * 0.12, k);
      bead(g, e[0], e[1], 1.9 * k, SEA_LIGHT);
    }
    bead(g, top[0], top[1] - 6 * k, 5 * k, SEA_LIGHT);
    spot(o, top[0], top[1] - 8 * k, 0.22, SEA_LIGHT);
    o.light = { r: 2, rgb: SEA_LIGHT };
    o.sway = 0.06;
  } else {
    // drowned willow: dark stem, long ribbons with lamp bladders
    const wood: RGB = [62, 78, 88];
    tube(g, bez([0, 0], [-18 * k, -60 * k], [6 * k, -132 * k], 16), 14 * k, 6 * k, wood);
    tube(g, bez([-7 * k, -62 * k], [18 * k, -80 * k], [34 * k, -112 * k]), 8 * k, 4 * k, wood);
    tube(g, bez([-8 * k, -76 * k], [-32 * k, -88 * k], [-38 * k, -116 * k]), 8 * k, 4 * k, wood);
    for (let i = 0; i < 17; i++) {
      const u = (i % 2 ? 1 : -1) * (i / 17);
      const x0 = u * 38 * k + 3 * k;
      const y0 = (-134 + Math.abs(u) * 22) * k;
      const x1 = x0 + u * 30 * k;
      const y1 = y0 + (54 + r() * 38) * k;
      const col: RGB = i % 3 === 0 ? [54, 146, 160] : i % 3 === 1 ? [40, 112, 146] : [84, 168, 156];
      const p = bez([x0, y0], [x1 + u * 12 * k, y0 - 12 * k], [x1, y1], 12);
      for (let j = 1; j < p.length; j++) petal(g, p[j - 1][0], p[j - 1][1], Math.atan2(p[j][1] - p[j - 1][1], p[j][0] - p[j - 1][0]) + (j % 2 ? 0.4 : -0.4), 11 * k, 2.8 * k, col, 0, false);
      if (i % 3 === 0) {
        bead(g, x1, y1, 3 * k, SEA_LIGHT);
        spot(o, x1, y1, 0.12, SEA_LIGHT);
      }
    }
    o.light = { r: 1.9, rgb: SEA_LIGHT };
    o.sway = 0.05;
  }
  foot(g, r, 18 * k, LAYER_GROUND.atlantis, 8);
}

// ---------------------------------------------------------------- dragonsky: trees the wind has made

/** A flat cloud of needles. */
function pad(g: G, r: R, x: number, y: number, w: number, k: number): void {
  const blobs: Blob[] = [];
  for (let i = 0; i < 4; i++) {
    const h = Math.sin((i / 3) * Math.PI);
    blobs.push([x + (i / 3 - 0.5) * w * 1.5, y - h * w * 0.12, w * (0.3 + h * 0.1)]);
  }
  g.save();
  g.translate(0, y);
  g.scale(1, 0.6);
  g.translate(0, -y);
  crown(g, r, LEAF.pine, blobs, 3.3 * k, 1.1);
  g.restore();
}
function dragonskyTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const bark: RGB = [138, 94, 70];
  // the wind always comes from the same side
  if (v % 3 === 0) {
    tube(g, [...bez([-14 * k, 0], [-22 * k, -50 * k], [4 * k, -84 * k], 12), ...bez([4 * k, -84 * k], [24 * k, -106 * k], [54 * k, -116 * k], 8)], 19 * k, 5 * k, bark);
    for (const [x0, y0, x1, y1] of [[-14, -52, 26, -62], [2, -82, 46, -90], [-12, -64, -34, -88], [14, -94, 20, -124]]) tube(g, bez([x0 * k, y0 * k], [((x0 + x1) / 2) * k, (y1 + 2) * k], [x1 * k, y1 * k]), 7 * k, 3 * k, bark);
    pad(g, r, -30 * k, -94 * k, 23 * k, k);
    pad(g, r, 34 * k, -66 * k, 28 * k, k);
    pad(g, r, 24 * k, -128 * k, 31 * k, k);
    pad(g, r, 56 * k, -98 * k, 27 * k, k);
    pad(g, r, 58 * k, -122 * k, 21 * k, k);
  } else if (v % 3 === 1) {
    // dragon's blood tree: a bare fan of limbs under one dense umbrella
    const wood: RGB = [152, 118, 98];
    trunk(g, r, 74 * k, 11 * k, 0, wood);
    for (let i = 0; i < 11; i++) {
      const u = i / 5 - 1;
      tube(g, bez([u * 5 * k, -68 * k], [u * 24 * k, -86 * k], [u * 58 * k, (-122 + Math.abs(u) * 12) * k], 8), 7 * k, 2.6 * k, i % 2 ? wood : [128, 92, 78]);
    }
    const blobs: Blob[] = [];
    for (let i = 0; i < 9; i++) blobs.push([(i / 4 - 1) * 60 * k, (-126 + (i / 4 - 1) ** 2 * 12 - (i % 2) * 5) * k, 13 * k]);
    for (let i = 0; i < 5; i++) blobs.push([(i / 2 - 1) * 34 * k, (-138 + (i / 2 - 1) ** 2 * 8) * k, 16 * k]);
    crown(g, r, leaf([116, 138, 70], [250, 220, 120]), blobs, 3.6 * k);
    // red sap on the bark
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 4 * k;
      g.strokeStyle = 'rgba(190,34,30,0.85)';
      g.lineWidth = 2.2 * k;
      g.beginPath();
      g.moveTo(x, (-58 + i * 9) * k);
      g.lineTo(x + 0.6, (-44 + i * 10) * k);
      g.stroke();
    }
  } else {
    // old juniper: a bleached twisted trunk, half dead, a few torn tufts streaming away
    const wood: RGB = [188, 162, 136];
    const p = [...bez([0, 0], [-34 * k, -28 * k], [-10 * k, -62 * k], 9), ...bez([-10 * k, -62 * k], [16 * k, -84 * k], [2 * k, -112 * k], 8)];
    tube(g, p, 24 * k, 8 * k, wood);
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = css(i % 2 ? [118, 84, 66] : [228, 208, 180], 0.6);
      g.lineWidth = 1.4 * k;
      g.beginPath();
      p.forEach(([x, y], j) => g.lineTo(x + (i - 2) * (4 - j * 0.16) * k + Math.sin(j * 0.9 + i) * 2, y));
      g.stroke();
    }
    branch(g, r, 2 * k, -108 * k, -2, 26 * k, 6 * k, wood, 1);
    branch(g, r, 0, -96 * k, -1.2, 26 * k, 6 * k, wood, 1);
    for (const [x, y, len] of [[-8, -64, 58], [8, -88, 62], [4, -110, 54]]) {
      for (let i = 0; i < 60; i++) {
        const t = r();
        const px = (x + 8 + t * len) * k;
        const py = (y - t * 10 + (r() - 0.5) * 24 * (1.1 - t)) * k;
        g.strokeStyle = css(ramp(LEAF.pine, 0.2 + r() * 0.7));
        g.lineWidth = 2.8 * k;
        g.beginPath();
        g.moveTo(px, py);
        g.quadraticCurveTo(px + 7 * k, py - 3 * k, px + 14 * k, py - 1 * k);
        g.stroke();
      }
    }
  }
  o.sway = 0.01;
  foot(g, r, 17 * k, LAYER_GROUND.dragonsky, 7);
}

// ---------------------------------------------------------------- crypts: dead wood, shrouds, soul lanterns

const SOUL: RGB = [126, 240, 214];
function lantern(g: G, x: number, y: number, k: number, rgb: RGB): void {
  g.strokeStyle = '#2a2630';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y + 9 * k);
  g.stroke();
  halo(g, x, y + 16 * k, 20 * k, rgb, 0.6);
  g.fillStyle = css(lighter(rgb, 0.5));
  g.fillRect(x - 3.4 * k, y + 11 * k, 6.8 * k, 10 * k);
  g.strokeStyle = '#322c3a';
  g.lineWidth = 1.5 * k;
  g.strokeRect(x - 4 * k, y + 10 * k, 8 * k, 11.5 * k);
  g.beginPath();
  g.moveTo(x - 5.5 * k, y + 10 * k);
  g.lineTo(x, y + 6 * k);
  g.lineTo(x + 5.5 * k, y + 10 * k);
  g.moveTo(x, y + 10 * k);
  g.lineTo(x, y + 21 * k);
  g.stroke();
}
function cryptsTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const wood: RGB = [104, 98, 100];
  if (v % 3 === 0) {
    trunk(g, r, 74 * k, 11 * k, -12 * k, wood);
    const tips: [number, number][] = [];
    for (const a of [-2.75, -2.1, -1.45, -0.6]) branch(g, r, -10 * k, -68 * k, a, 32 * k, 9 * k, wood, 2, tips);
    // torn burial cloth
    for (const [i, [x, y]] of tips.filter((_, j) => j % 4 === 1).entries()) {
      const len = (24 + r() * 26) * k;
      g.fillStyle = i % 2 ? 'rgba(196,192,184,0.82)' : 'rgba(160,160,166,0.82)';
      g.beginPath();
      g.moveTo(x - 3 * k, y);
      g.quadraticCurveTo(x - 7 * k, y + len * 0.5, x - 4 * k, y + len);
      g.lineTo(x - 1 * k, y + len * 0.86);
      g.lineTo(x + 2 * k, y + len * 1.04);
      g.quadraticCurveTo(x + 5 * k, y + len * 0.5, x + 3 * k, y);
      g.fill();
      g.strokeStyle = 'rgba(80,76,90,0.5)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x, y + 2);
      g.quadraticCurveTo(x - 2 * k, y + len * 0.5, x - 1 * k, y + len * 0.84);
      g.stroke();
    }
    const [lx, ly] = tips.reduce((a, b) => (b[1] > a[1] ? b : a));
    lantern(g, lx, ly, k, SOUL);
    spot(o, lx, ly + 16 * k, 0.18, SOUL);
    o.light = { r: 2.2, rgb: SOUL };
  } else if (v % 3 === 1) {
    // bone willow: pale ribs that arch over, thin white hair
    const bone: RGB = [206, 200, 182];
    tube(g, bez([0, 0], [12 * k, -50 * k], [0, -96 * k], 12), 16 * k, 9 * k, bone);
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = 'rgba(96,90,96,0.55)';
      g.lineWidth = 1.6 * k;
      g.beginPath();
      g.ellipse((6 - Math.abs(i - 2.5)) * k, (-14 - i * 14) * k, 7 * k, 2.6 * k, 0, 0.1, 3);
      g.stroke();
    }
    for (const u of [-1, 1, -0.7, 0.7, -0.35, 0.35]) {
      const p = bez([0, -92 * k], [u * 42 * k, (-150 + Math.abs(u) * 14) * k], [u * 66 * k, (-84 + (1 - Math.abs(u)) * 14) * k], 14);
      tube(g, p, 7 * k, 2 * k, bone);
      for (let j = 4; j < p.length; j++) {
        const len = (14 + r() * 34) * k;
        g.strokeStyle = css(r() < 0.5 ? [226, 230, 224] : [160, 178, 176], 0.72);
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(p[j][0], p[j][1]);
        g.quadraticCurveTo(p[j][0] + u * 4, p[j][1] + len * 0.6, p[j][0] + u * 2 + (r() - 0.5) * 5, p[j][1] + len);
        g.stroke();
      }
    }
    o.sway = 0.02;
  } else {
    // graveyard yews: narrow ragged spires
    for (const [x, h, w] of [[-22, 98, 13], [22, 116, 14], [0, 158, 18]]) {
      tube(g, [[x * k, 0], [x * k, -30 * k]], 7 * k, 5 * k, [74, 62, 62]);
      const blobs: Blob[] = [];
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        blobs.push([(x + Math.sin(i * 2.3) * 2.4) * k, (-24 - t * (h - 30)) * k, w * Math.sin(Math.PI * (0.32 + t * 0.62)) * k + 2]);
      }
      crown(g, r, LEAF.yew, blobs, 3.2, 1.1);
    }
  }
  foot(g, r, 18 * k, LAYER_GROUND.crypts, 6);
}

// ---------------------------------------------------------------- abyss: thorns, claws, blood trees

const EMBER: RGB = [255, 116, 44];
const BLACK: RGB = [62, 42, 52];
export function thorns(g: G, p: P2[], w0: number, w1: number, col: RGB, tip: RGB, step: number, size: number): void {
  const n = p.length - 1;
  for (let i = 1; i < n; i += step) {
    const a = Math.atan2(p[i + 1][1] - p[i - 1][1], p[i + 1][0] - p[i - 1][0]);
    const q = size * (1.1 - (i / n) * 0.6);
    const hw = (w0 + ((w1 - w0) * i) / n) * 0.35;
    for (const s of [-1, 1]) {
      const bx = p[i][0] + Math.cos(a + s * 1.57) * hw;
      const by = p[i][1] + Math.sin(a + s * 1.57) * hw;
      const ex = bx + Math.cos(a + s * 1.05) * q;
      const ey = by + Math.sin(a + s * 1.05) * q;
      g.fillStyle = css(s < 0 ? lighter(col, 0.16) : darker(col, 0.3));
      g.beginPath();
      g.moveTo(bx - Math.cos(a) * q * 0.3, by - Math.sin(a) * q * 0.3);
      g.lineTo(ex, ey);
      g.lineTo(bx + Math.cos(a) * q * 0.3, by + Math.sin(a) * q * 0.3);
      g.fill();
      g.strokeStyle = css(tip, 0.95);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(ex, ey);
      g.lineTo(ex + (bx - ex) * 0.36, ey + (by - ey) * 0.36);
      g.stroke();
    }
  }
}
export function flame(g: G, x: number, y: number, q: number, cols = ['#c8321e', '#ff7a2c', '#ffd884']): void {
  for (const [i, m] of [1, 0.72, 0.4].entries()) {
    g.fillStyle = cols[i];
    g.beginPath();
    g.moveTo(x, y - q * 2.1 * m);
    g.bezierCurveTo(x + q * 0.4 * m, y - q * m, x + q * m, y - q * 0.7 * m, x + q * 0.8 * m, y);
    g.quadraticCurveTo(x, y + q * 0.7 * m, x - q * 0.8 * m, y);
    g.bezierCurveTo(x - q * m, y - q * 0.7 * m, x - q * 0.2 * m, y - q * m, x, y - q * 2.1 * m);
    g.fill();
  }
}
function abyssTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  if (v % 3 === 0) {
    // thorn coils that climb over each other
    const s = v > 2 ? -1 : 1;
    const coils: P2[][] = [
      [...bez([-s * 26 * k, 2], [-s * 44 * k, -70 * k], [s * 2 * k, -92 * k], 12), ...bez([s * 2 * k, -92 * k], [s * 44 * k, -108 * k], [s * 42 * k, -68 * k], 10), ...bez([s * 42 * k, -68 * k], [s * 36 * k, -46 * k], [s * 20 * k, -58 * k], 6)],
      [...bez([s * 18 * k, 4], [s * 46 * k, -84 * k], [-s * 6 * k, -124 * k], 14), ...bez([-s * 6 * k, -124 * k], [-s * 46 * k, -150 * k], [-s * 50 * k, -108 * k], 10), ...bez([-s * 50 * k, -108 * k], [-s * 48 * k, -86 * k], [-s * 30 * k, -96 * k], 6)],
      bez([0, 5], [-s * 14 * k, -88 * k], [s * 30 * k, -152 * k], 16),
    ];
    for (const p of coils) {
      thorns(g, p, 15 * k, 4 * k, BLACK, [226, 60, 48], 2, 15 * k);
      tube(g, p, 15 * k, 3.4 * k, BLACK, 0.22);
    }
  } else if (v % 3 === 1) {
    // a claw out of the ground, fire held between the fingers
    halo(g, 0, -66 * k, 48 * k, EMBER, 0.55);
    for (const [x, d, h] of [[-26, 24, 118], [28, -26, 122], [-6, -14, 146]]) tube(g, bez([x * 0.6 * k, -4], [x * 2.1 * k, -h * 0.62 * k], [(x + d) * k, -h * k], 14), 15 * k, 1.6 * k, BLACK, 0.2);
    flame(g, 0, -58 * k, 17 * k);
    for (const [x, d, h] of [[-38, 26, 82], [38, -24, 88], [10, 16, 52]]) {
      const p = bez([x * 0.5 * k, 6], [x * 1.9 * k, -h * 0.55 * k], [(x + d) * k, -h * k], 13);
      tube(g, p, 15 * k, 1.6 * k, BLACK, 0.24);
      g.strokeStyle = css(EMBER, 0.85);
      g.lineWidth = 1.6;
      g.beginPath();
      for (let i = 1; i < 8; i++) g.lineTo(p[i][0] + (i % 2 ? 2 : -2) * k, p[i][1]);
      g.stroke();
    }
    spot(o, 0, -66 * k, 0.32, EMBER);
    o.light = { r: 3, rgb: EMBER };
  } else {
    // blood tree: black limbs, red leaf clouds that drip
    tube(g, [...bez([0, 0], [16 * k, -30 * k], [-6 * k, -62 * k], 9), ...bez([-6 * k, -62 * k], [-14 * k, -84 * k], [4 * k, -108 * k], 7)], 20 * k, 7 * k, BLACK);
    const ends: P2[] = [[-46, -92], [44, -84], [30, -124], [-24, -128], [4, -144]];
    for (const [x, y] of ends) tube(g, bez([-6 * k, (-62 + (y + 90) * 0.3) * k], [x * 0.5 * k, (y + 24) * k], [x * k, y * k]), 7 * k, 3 * k, BLACK);
    for (const [x, y] of ends) {
      for (let i = 0; i < 4; i++) {
        const dx = (x + (i - 1.5) * 9) * k;
        const len = (14 + r() * 16) * k;
        g.strokeStyle = '#8e1c2a';
        g.lineWidth = 1.8 * k;
        g.beginPath();
        g.moveTo(dx, (y + 8) * k);
        g.lineTo(dx, (y + 8) * k + len);
        g.stroke();
        g.fillStyle = '#d83a3a';
        g.beginPath();
        g.arc(dx, (y + 8) * k + len, 2.1 * k, 0, 6.3);
        g.fill();
      }
      crown(g, r, LEAF.blood, [[(x - 9) * k, (y + 3) * k, 12 * k], [(x + 10) * k, (y + 2) * k, 12 * k], [x * k, (y - 6) * k, 15 * k]], 3.8);
    }
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle = css(i % 2 ? [96, 36, 44] : [60, 30, 38]);
    blade(g, (r() * 2 - 1) * 24 * k, 3 + r() * 3, 9 + r() * 6, (r() - 0.5) * 9, 3);
  }
}

// ---------------------------------------------------------------- divine: white wood, golden leaves

const HOLY: RGB = [255, 232, 150];
function divineTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const white: RGB = [236, 228, 214];
  if (v % 3 === 0) {
    // round tiers like a candlestick
    tube(g, [[0, 2], [0, -60 * k], [0, -150 * k]], 15 * k, 5 * k, white);
    for (const q of [-1, 1]) tube(g, [[q * 5 * k, -5], [q * 13 * k, 0], [q * 20 * k, 3]], 8 * k, 3 * k, white);
    for (const s of [-1, 1]) {
      tube(g, bez([0, -48 * k], [s * 36 * k, -48 * k], [s * 40 * k, -80 * k]), 7 * k, 4 * k, white);
      tube(g, bez([0, -90 * k], [s * 22 * k, -92 * k], [s * 26 * k, -116 * k]), 6 * k, 3 * k, white);
    }
    const ball = (x: number, y: number, q: number): void => {
      crown(g, r, LEAF.gold, [[(x - q * 0.45) * k, (y + q * 0.1) * k, q * 0.62 * k], [(x + q * 0.45) * k, (y + q * 0.12) * k, q * 0.6 * k], [x * k, (y - q * 0.28) * k, q * 0.74 * k]], 3.7);
    };
    ball(-41, -90, 24);
    ball(41, -90, 24);
    ball(-27, -126, 22);
    ball(27, -126, 22);
    ball(0, -152, 27);
  } else if (v % 3 === 1) {
    // golden cypress wound by a ribbon of light
    tube(g, [[0, 2], [0, -40 * k]], 11 * k, 8 * k, white);
    const blobs: Blob[] = [];
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      blobs.push([Math.sin(i * 2.1) * 2 * k, (-32 - t * 128) * k, (24 * Math.sin(Math.PI * (0.36 + t * 0.6)) + 2) * k]);
    }
    crown(g, r, LEAF.goldPale, blobs, 3.5, 1.1);
    for (const [w, c] of [[6, 'rgba(255,244,190,0.35)'], [2.2, 'rgba(255,255,236,0.95)']] as [number, string][]) {
      g.strokeStyle = c;
      g.lineWidth = w * k;
      for (let j = 0; j < 4; j++) {
        const y = (-46 - j * 29) * k;
        const q = (24 - j * 4.4) * k;
        g.beginPath();
        g.moveTo(-q, y - 5 * k);
        g.bezierCurveTo(-q * 0.6, y + 10 * k, q * 0.5, y + 4 * k, q, y - 12 * k);
        g.stroke();
      }
    }
    spot(o, 0, -90 * k, 0.24, HOLY);
    o.light = { r: 1.6, rgb: HOLY };
  } else {
    // the trunk opens into a ring; a light hangs in it
    const ring = (s: number): P2[] => bez([0, -34 * k], [s * 62 * k, -56 * k], [s * 32 * k, -112 * k], 12).concat(bez([s * 32 * k, -112 * k], [s * 18 * k, -130 * k], [-s * 2 * k, -134 * k], 6));
    tube(g, [[0, 2], [0, -40 * k]], 19 * k, 14 * k, white);
    halo(g, 0, -86 * k, 40 * k, HOLY, 0.7);
    tube(g, ring(-1), 11 * k, 6 * k, white);
    tube(g, ring(1), 11 * k, 6 * k, white);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      const q = i % 2 ? 15 : 22;
      g.strokeStyle = 'rgba(255,240,180,0.9)';
      g.lineWidth = i % 2 ? 1 : 1.7;
      g.beginPath();
      g.moveTo(Math.cos(a) * 9 * k, -86 * k + Math.sin(a) * 9 * k);
      g.lineTo(Math.cos(a) * q * k, -86 * k + Math.sin(a) * q * k);
      g.stroke();
    }
    bead(g, 0, -86 * k, 6.5 * k, HOLY);
    const blobs: Blob[] = [];
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      blobs.push([Math.cos(a) * 45 * k, (-98 + Math.sin(a) * 48) * k, (13 + Math.sin((i / 8) * Math.PI) * 7) * k]);
    }
    crown(g, r, LEAF.gold, blobs, 3.7);
    spot(o, 0, -86 * k, 0.32, HOLY);
    o.light = { r: 2.8, rgb: HOLY };
  }
  foot(g, r, 16 * k, LAYER_GROUND.divine);
}

// ---------------------------------------------------------------- fallen: twisted white trees that come apart

const VOID: RGB = [204, 120, 255];
function fallenTree(g: G, r: R, v: number, k: number, o: FloraOut): void {
  const white: RGB = [204, 196, 208];
  if (v % 3 === 0) {
    // corkscrew: two strands around nothing
    const helix = (ph: number): P2[] => Array.from({ length: 34 }, (_, i) => [Math.sin((i / 33) * 9 + ph) * (17 - (i / 33) * 9) * k + (i / 33) * 10 * k, (-i / 33) * 122 * k]);
    const a = helix(0);
    const b = helix(Math.PI);
    for (let i = 0; i < 33; i++) {
      const front = Math.cos((i / 33) * 9) > 0;
      const w = (13 - i * 0.22) * k;
      tube(g, [(front ? b : a)[i], (front ? b : a)[i + 1]], w, w, darker(white, 0.3));
      tube(g, [(front ? a : b)[i], (front ? a : b)[i + 1]], w, w, white);
    }
    const tips: [number, number][] = [];
    for (const q of [-2.7, -2, -1.3, -0.5]) branch(g, r, 10 * k, -118 * k, q, 24 * k, 7 * k, white, 1, tips);
    for (const [x, y] of tips) for (let i = 0; i < 4; i++) petal(g, x + (r() - 0.5) * 8, y + (r() - 0.5) * 6, r() * 6.3, 10 * k, 3.4 * k, i % 2 ? [150, 84, 196] : [98, 58, 140], 0);
  } else if (v % 3 === 1) {
    // broken into floating pieces with light in the gaps
    const parts: [number, number, number, number][] = [[0, 0, 17, 40], [4, -46, 14, 26], [-3, -78, 12, 24], [5, -108, 10, 18]];
    for (const [x, y, w, h] of parts) {
      halo(g, x * k, (y + 4) * k, 24 * k, VOID, 0.6);
      g.beginPath();
      g.moveTo((x - w * 0.8) * k, y * k);
      g.lineTo((x - w * 0.2) * k, (y + (y ? 5 : 0)) * k);
      g.lineTo((x + w * 0.8) * k, (y - 1) * k);
      g.lineTo((x + w * 0.66) * k, (y - h + 3) * k);
      g.lineTo((x + w * 0.1) * k, (y - h * 1.12) * k);
      g.lineTo((x - w * 0.7) * k, (y - h) * k);
      g.closePath();
      const gr = g.createLinearGradient((x - w) * k, 0, (x + w) * k, 0);
      gr.addColorStop(0, css(lighter(white, 0.4)));
      gr.addColorStop(0.45, css(white));
      gr.addColorStop(1, css(darker(white, 0.55)));
      g.fillStyle = gr;
      g.fill();
      for (let i = 0; i < 5; i++) {
        const px = (x + (r() - 0.5) * w) * k;
        g.strokeStyle = 'rgba(96,80,116,0.55)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px, (y - 3) * k);
        g.lineTo(px + (r() - 0.5) * 4, (y - h + 2) * k);
        g.stroke();
      }
      spot(o, x * k, (y + 3) * k, 0.16, VOID);
    }
    for (const a of [-2.6, -1.9, -1.2, -0.5]) branch(g, r, 5 * k, -128 * k, a, 22 * k, 6 * k, white, 1);
    for (let i = 0; i < 9; i++) facets(g, rockRings(r, (r() * 2 - 1) * 46 * k, (-80 - r() * 220) * k, (2.4 + r() * 3) * k, 5 * k, 5), white);
    o.light = { r: 2.2, rgb: VOID };
  } else {
    // hands: limbs that rise and hang down again, empty
    tube(g, bez([0, 0], [-12 * k, -44 * k], [2 * k, -82 * k], 11), 20 * k, 13 * k, white);
    for (const u of [-1, 1, -0.62, 0.62, -0.25, 0.3]) {
      const p = bez([2 * k, -80 * k], [u * 50 * k, (-176 + Math.abs(u) * 34) * k], [u * 68 * k, (-62 - (1 - Math.abs(u)) * 34) * k], 18);
      tube(g, p, 9 * k, 1.8 * k, Math.abs(u) > 0.7 ? darker(white, 0.14) : white);
      for (let i = 10; i < 17; i += 3) tube(g, bez(p[i], [p[i][0] + u * 9 * k, p[i][1] + 8 * k], [p[i][0] + u * 3 * k, p[i][1] + 24 * k], 6), 3 * k, 0.9 * k, white);
    }
    // a wound of violet light
    halo(g, -3 * k, -46 * k, 20 * k, VOID, 0.6);
    for (const [c, w, h] of [['#5a2a84', 4.4, 13], ['#e2b4ff', 1.9, 8]] as [string, number, number][]) {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(-3 * k, -46 * k, w * k, h * k, 0.1, 0, 6.3);
      g.fill();
    }
    spot(o, -3 * k, -46 * k, 0.18, VOID);
  }
  for (let i = 0; i < 6; i++) {
    g.fillStyle = css(i % 2 ? [150, 140, 156] : [84, 70, 100]);
    blade(g, (r() * 2 - 1) * 20 * k, 3 + r() * 3, 8 + r() * 6, (r() - 0.5) * 8, 2);
  }
}

export const LAYER_TREES: Record<LayerPalette, Painter> = {
  canopy: canopyTree, ironroot: ironrootTree, stonehalls: stonehallsTree, grotto: grottoTree, serpent: serpentTree, reef: reefTree, atlantis: atlantisTree,
  dragonsky: dragonskyTree, crypts: cryptsTree, abyss: abyssTree, divine: divineTree, fallen: fallenTree,
};

// ================================================================ bushes (berries and fibre: every one shows its fruit)

function fruit(g: G, x: number, y: number, q: number, c: RGB): void {
  g.fillStyle = css(darker(c, 0.5));
  g.beginPath();
  g.arc(x + 0.5, y + 0.6, q * 1.12, 0, 6.3);
  g.fill();
  g.fillStyle = css(c);
  g.beginPath();
  g.arc(x, y, q, 0, 6.3);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillRect(x - q * 0.5, y - q * 0.55, 1.2, 1.2);
}

export const LAYER_BUSHES: Record<LayerPalette, Painter> = {
  // a fern nest with pink blossoms
  canopy(g, r, v, k) {
    for (let i = 0; i < 9; i++) {
      const u = i / 4 - 1;
      const back = i % 2;
      frond(g, r, bez([0, -4], [u * 20 * k, (-44 + Math.abs(u) * 14) * k], [u * 38 * k, (-14 - back * 12) * k], 10), 8 * k, back ? [76, 132, 48] : [112, 168, 60], 0.2 - u * 0.1, 0.8);
    }
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 9;
      const y = -13 - (i % 2) * 10;
      for (let j = 0; j < 5; j++) petal(g, x, y, j * 1.257 + i, 6, 2.6, PINK[v % 3], 0, false);
      fruit(g, x, y, 1.8, [255, 214, 90]);
    }
  },
  // puffballs, one burst
  ironroot(g, r, v, k, o) {
    for (const [x, y, q] of [[-17, -6, 12], [15, -9, 15], [0, 2, 10], [-4, -16, 9], [26, 4, 7]]) {
      const gr = g.createRadialGradient(x - q * 0.4, y - q * 0.9, 0, x, y - q * 0.4, q * 1.35);
      gr.addColorStop(0, '#fff2d4');
      gr.addColorStop(0.5, '#d9b888');
      gr.addColorStop(1, '#7a5636');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x * k, (y - q * 0.5) * k, q * k, q * 0.94 * k, 0, 0, 6.3);
      g.fill();
      for (let i = 0; i < 8; i++) {
        g.fillStyle = 'rgba(120,80,46,0.6)';
        const a = r() * 6.3;
        const d = r() * 0.75;
        g.fillRect((x + Math.cos(a) * d * q) * k, (y - q * 0.5 + Math.sin(a) * d * q) * k, 1.6, 1.4);
      }
    }
    g.fillStyle = '#4a3220';
    g.beginPath();
    g.ellipse(14 * k, -30 * k, 5, 2.6, 0.2, 0, 6.3);
    g.fill();
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(255,206,110,${0.35 + r() * 0.5})`;
      g.beginPath();
      g.arc((14 + (r() - 0.5) * 20) * k, (-34 - r() * 18) * k, 0.9 + r() * 1.1, 0, 6.3);
      g.fill();
    }
    for (let i = 0; i < 4; i++) fruit(g, (-26 + i * 15) * k, (3 + (i % 2) * 3) * k, 2.6, v % 2 ? [214, 72, 52] : [226, 140, 50]);
    foot(g, r, 26, LAYER_GROUND.ironroot, 7);
    spot(o, 14 * k, -36 * k, 0.08, AMBER);
  },
  // cushion moss on a slab with copper sporelings
  stonehalls(g, r, v, k) {
    facets(g, rockRings(r, 0, 2, 28 * k, 9), LAYER_ROCK.stonehalls[0]);
    crown(g, r, leaf(v % 2 ? [112, 124, 66] : [126, 112, 58], [240, 200, 110]), [[-13 * k, -11, 11 * k], [12 * k, -12, 12 * k], [0, -18, 12 * k]], 2.4, 1.2);
    for (let i = 0; i < 13; i++) {
      const x = (i - 6) * 4 * k + (r() - 0.5) * 3;
      const y = -18 + Math.abs(i - 6) * 1.1;
      const h = 10 + r() * 12;
      g.strokeStyle = '#8a4a2a';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 1, y - h * 0.6, x + (x > 0 ? 3 : -3), y - h);
      g.stroke();
      fruit(g, x + (x > 0 ? 3 : -3), y - h, 2.2, [226, 128, 62]);
    }
  },
  // translucent leaves with bubbles of light
  grotto(g, r, v, k, o) {
    const c: RGB = v % 2 ? [66, 186, 170] : [72, 150, 200];
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI / 2 + ((i % 2 ? 1 : -1) * Math.ceil(i / 2)) * 0.27;
      petal(g, 0, 0, a, (40 - Math.abs(a + 1.57) * 6) * k, 6.5 * k, i < 5 ? darker(c, 0.2) : c, Math.cos(a) * 10);
    }
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 11 * k;
      const y = (-15 - ((i * 7) % 4) * 6) * k;
      bead(g, x, y, 2.6 + (i % 3) * 0.7, i % 2 ? CYAN : [226, 160, 255]);
      if (i % 2) spot(o, x, y, 0.1, CYAN);
    }
  },
  // bromeliads: stiff rosettes with a hot pink heart
  serpent(g, r, v, k) {
    for (const [x, y, q] of [[-15, -5, 0.8], [15, -3, 0.85], [0, 4, 1]]) {
      for (let i = 0; i < 11; i++) {
        const j = i < 6 ? i : 10 - i;
        const a = -Math.PI + (i / 10) * Math.PI;
        petal(g, x * k, y, a, (17 + j * 1.8) * q * k, 3.8 * q * k, i % 2 ? [70, 124, 56] : [96, 152, 62], Math.cos(a) * 6);
      }
      for (let i = 0; i < 7; i++) petal(g, x * k, y - 4, -Math.PI / 2 + (i - 3) * 0.34, (16 - Math.abs(i - 3) * 2) * q * k, 2.8 * q * k, v % 2 ? [226, 70, 130] : [240, 120, 60], 0, false);
      fruit(g, x * k, y - 7, 2.4, [255, 214, 80]);
    }
    void r;
  },
  // anemones and a brain coral
  reef(g, r, v, k, o) {
    const cols: RGB[] = v % 2 ? [[244, 130, 170], [130, 210, 140]] : [[250, 170, 90], [170, 120, 230]];
    g.fillStyle = css([214, 176, 120]);
    for (const [q, c] of [[14, [120, 92, 74]], [13, [206, 160, 112]]] as [number, RGB][]) {
      g.fillStyle = css(c);
      g.beginPath();
      g.ellipse(1, -14 * k, q * k, q * 0.8 * k, 0, 0, 6.3);
      g.fill();
    }
    g.strokeStyle = 'rgba(120,80,60,0.7)';
    g.lineWidth = 1.3;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      for (let x = -10; x <= 10; x += 2) g.lineTo(x * k, (-20 + i * 3.4 + Math.sin(x * 0.9 + i * 2) * 1.3) * k);
      g.stroke();
    }
    for (const [j, [x, y, q]] of ([[-17, 0, 14], [17, 2, 15]] as [number, number, number][]).entries()) {
      const c = cols[j];
      tube(g, [[x * k, y + 2], [x * k, y - 8 * k]], q * 1.3 * k, q * 1.4 * k, darker(c, 0.35));
      for (let i = 0; i < 24; i++) {
        const u = ((i * 11) % 24) / 11.5 - 1;
        const h = (15 + r() * 9) * (1 - Math.abs(u) * 0.35) * k;
        const bx = (x + u * q * 0.7) * k;
        tube(g, bez([bx, y - 8 * k], [bx + u * 4, y - 8 * k - h * 0.6], [bx + u * 9 * k + (r() - 0.5) * 4, y - 8 * k - h], 5), 3.4, 2.4, i % 3 ? c : darker(c, 0.2));
        g.fillStyle = css(lighter(c, 0.6));
        g.beginPath();
        g.arc(bx + u * 9 * k, y - 8 * k - h, 1.5, 0, 6.3);
        g.fill();
      }
    }
    o.sway = 0.03;
  },
  // seagrass with a giant clam and its pearl light
  atlantis(g, r, v, k, o) {
    for (let i = 0; i < 13; i++) weedLeaf(g, r, (i - 6) * 4.4 * k, 1, (26 + r() * 20) * k, 2.6, i % 3 ? [48, 128, 134] : [92, 170, 150], (r() - 0.5) * 14);
    const c: RGB = v % 2 ? [190, 204, 216] : [226, 206, 190];
    for (const s of [-1, 1]) {
      g.fillStyle = css(s < 0 ? c : darker(c, 0.18));
      g.beginPath();
      g.moveTo(-19 * k, -4);
      if (s < 0) g.bezierCurveTo(-18 * k, -27 * k, 18 * k, -27 * k, 19 * k, -4);
      else g.bezierCurveTo(16 * k, 11, -16 * k, 11, -19 * k, -4);
      g.fill();
      for (let i = -3; i <= 3; i++) {
        g.strokeStyle = css(darker(c, 0.5), 0.55);
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(i * 2, s < 0 ? -20 * k : 6);
        g.lineTo(i * 5 * k, s < 0 ? -9 : 1);
        g.stroke();
      }
    }
    g.fillStyle = '#3a5a98';
    g.beginPath();
    for (let i = 0; i <= 12; i++) g.lineTo((-17 + i * 2.83) * k, -7 + (i % 2) * 3 - Math.sin((i / 12) * 3.14) * 4);
    for (let i = 12; i >= 0; i--) g.lineTo((-17 + i * 2.83) * k, -1 + (i % 2) * 2 + Math.sin((i / 12) * 3.14) * 3);
    g.fill();
    bead(g, 0, -5, 3.6, [226, 246, 255]);
    spot(o, 0, -5, 0.12, SEA_LIGHT);
    o.sway = 0.03;
  },
  // wind-combed golden grass with thistles
  dragonsky(g, r, v, k, o) {
    for (let i = 0; i < 40; i++) {
      const x = (r() * 2 - 1) * 20 * k;
      g.fillStyle = css(mixRgb([150, 132, 58], [236, 204, 110], r()));
      blade(g, x, 2 + r() * 4, (22 + r() * 16) * k, (14 + r() * 14) * k, 2.6);
    }
    for (let i = 0; i < 5; i++) {
      const x = (-17 + i * 8) * k;
      const h = (30 + ((i * 7) % 4) * 4) * k;
      tube(g, bez([x, 0], [x + 1, -h * 0.6], [x + 10 * k, -h], 7), 2, 1.4, [112, 128, 66]);
      for (let j = 0; j < 9; j++) petal(g, x + 10 * k, -h, -0.5 - (j - 4) * 0.3 - 0.6, 8 * k, 1.5, v % 2 ? [226, 96, 60] : [180, 90, 190], 0, false);
      fruit(g, x + 9 * k, -h + 2, 2.6, [130, 140, 70]);
    }
    o.sway = 0.03;
  },
  // pale bramble around a cracked skull, ghost buds
  crypts(g, r, v, k, o) {
    for (let i = 0; i < 9; i++) {
      const u = i / 4 - 1;
      const p = bez([u * 8 * k, 2], [u * 34 * k, (-44 + Math.abs(u) * 18) * k], [u * 30 * k + (i % 2 ? 10 : -10) * k, (-8 - (i % 3) * 7) * k], 9);
      thorns(g, p, 3, 1.4, [126, 120, 122], [214, 210, 200], 2, 5);
      tube(g, p, 3.4, 1.4, [126, 120, 122]);
      if (i % 2 === 0) {
        const [x, y] = p[5];
        for (let j = 0; j < 4; j++) petal(g, x, y, -2.4 + j * 0.55, 7, 2.2, [150, 226, 214], 0, false);
        bead(g, x, y - 1, 1.6, SOUL);
        if (i % 4 === 0) spot(o, x, y, 0.1, SOUL);
      }
    }
    if (v % 2) {
      const c = '#d6d0bc';
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(0, -7, 8.5, 7.5, 0, 0, 6.3);
      g.fill();
      g.fillRect(-4.5, -3, 9, 6.5);
      g.fillStyle = '#2c2832';
      for (const x of [-3.4, 3.4]) {
        g.beginPath();
        g.ellipse(x, -6, 2.3, 2.7, 0, 0, 6.3);
        g.fill();
      }
      for (let x = -3; x <= 3; x += 2) g.fillRect(x, 1, 0.8, 2.5);
    }
  },
  // dagger leaves and pods like eyes
  abyss(g, r, v, k, o) {
    for (let i = 0; i < 15; i++) {
      const u = (i % 2 ? 1 : -1) * (1 - i / 15);
      petal(g, u * 5 * k, 2, -Math.PI / 2 + u * 1.25, (39 - Math.abs(u) * 6) * k, 4.6 * k, i % 3 ? [104, 26, 40] : [62, 30, 44], u * 12);
    }
    for (const [x, y, q] of [[-15, -15, 5.5], [13, -20, 6.5], [1, -8, 6]]) {
      halo(g, x * k, y * k, q * 2.6, EMBER, 0.4);
      fruit(g, x * k, y * k, q, v % 2 ? [236, 190, 70] : [240, 112, 44]);
      g.fillStyle = '#240c12';
      g.beginPath();
      g.ellipse(x * k, y * k, 1.5, q * 0.78, 0.1, 0, 6.3);
      g.fill();
      spot(o, x * k, y * k, 0.08, EMBER);
    }
    void r;
  },
  // clipped rose bush, white and gold
  divine(g, r, v, k) {
    crown(g, r, leaf([128, 176, 84], [255, 246, 180]), [[0, -26 * k, 17 * k], [-14 * k, -15 * k, 15 * k], [14 * k, -15 * k, 15 * k], [0, -12 * k, 17 * k]], 3, 1.15);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const x = Math.cos(a) * (6 + i * 2.1) * k;
      const y = (-20 + Math.sin(a) * (4 + i * 1.2)) * k;
      const c: RGB = (i + v) % 2 ? [252, 246, 236] : [248, 206, 96];
      for (const [q, d] of [[5, 0.22], [3.6, 0], [2, 0.14]]) {
        g.fillStyle = css(darker(c, d));
        g.beginPath();
        g.ellipse(x + (5 - q) * 0.2, y - (5 - q) * 0.3, q, q * 0.86, i, 0, 6.3);
        g.fill();
      }
    }
    foot(g, r, 22, LAYER_GROUND.divine, 7);
  },
  // white claws holding violet shards
  fallen(g, r, v, k, o) {
    for (let i = 0; i < 8; i++) {
      const u = (i / 3.5 - 1) * (v % 2 ? 1 : -1);
      tube(g, bez([u * 9 * k, 3], [u * 42 * k, (-26 - (i % 2) * 10) * k], [u * 12 * k, (-32 - (i % 3) * 4) * k], 9), 5 * k, 1.1, i % 2 ? [206, 198, 210] : [168, 156, 178]);
    }
    halo(g, 0, -20 * k, 20 * k, VOID, 0.5);
    for (const [x, y, h] of [[-6, -10, 14], [7, -13, 12], [0, -20, 17]]) crystal(g, x * k, y * k * 2 + 16, 3.6, h * k, x * 0.3, [160, 84, 214]);
    spot(o, 0, -20 * k, 0.14, VOID);
    for (let i = 0; i < 6; i++) petal(g, (r() * 2 - 1) * 24, 2 + r() * 4, r() * 6.3, 7, 2.4, [120, 70, 160], 0, false);
  },
};

// ================================================================ rocks (plain stone)

const speckle = (g: G, r: R, x: number, y: number, w: number, h: number, col: RGB, n = 14): void => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = css(r() < 0.6 ? darker(col, 0.5) : lighter(col, 0.45), 0.45);
    g.fillRect(x + (r() - 0.5) * w, y - r() * h, 1.3, 1.3);
  }
};

export const LAYER_ROCKS: Record<LayerPalette, Painter> = {
  // a boulder gripped by roots, moss on top
  canopy(g, r, v, k) {
    const [c, top] = LAYER_ROCK.canopy;
    const s = v % 2 ? 1 : -1;
    facets(g, rockRings(r, 0, 0, 28 * k, 38 * k, 9), c, { top });
    speckle(g, r, 0, 0, 40, 30, c);
    for (const [a, b, d] of [[-30, -16, 2], [-8, 10, -38], [28, 14, -20]]) tube(g, bez([s * a * k, 6], [s * b * k, (-46 + Math.abs(d) * 0.3) * k], [s * (b + 14) * k, 4], 12), 7 * k, 4 * k, [146, 114, 80]);
    crown(g, r, LEAF.canopy[v % 3], [[-8 * k, -36 * k, 9 * k], [7 * k, -38 * k, 8 * k]], 2.6);
  },
  // iron-stained lumps with an ore pick's old gear in the rubble
  ironroot(g, r, v, k) {
    const c = LAYER_ROCK.ironroot[0];
    facets(g, rockRings(r, 12 * k, -9, 20 * k, 26 * k), c);
    facets(g, rockRings(r, -9 * k, 0, 25 * k, 35 * k, 7), c);
    speckle(g, r, -6, 0, 40, 28, c);
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = i % 2 ? 'rgba(196,92,44,0.7)' : 'rgba(150,60,34,0.7)';
      g.lineWidth = 2.6;
      const x = (-22 + i * 9) * k;
      g.beginPath();
      g.moveTo(x, (-27 + (i % 2) * 6) * k);
      g.quadraticCurveTo(x + 2, -14 * k, x + (r() - 0.5) * 5, -4 * k);
      g.stroke();
    }
    if (v % 2) {
      g.save();
      g.translate(19 * k, 2);
      g.scale(1, 0.62);
      for (const [col, d] of [['#4a2c1c', 1.6], ['#a8683c', 0]] as [string, number][]) {
        g.strokeStyle = col;
        g.lineWidth = 4;
        g.beginPath();
        g.arc(0, d, 7, 0, 6.3);
        g.stroke();
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785;
          g.beginPath();
          g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8 + d);
          g.lineTo(Math.cos(a) * 11.4, Math.sin(a) * 11.4 + d);
          g.stroke();
        }
      }
      g.restore();
    } else tube(g, bez([-30 * k, 4], [-20 * k, -20 * k], [6 * k, 7], 9), 6 * k, 3 * k, [98, 70, 50]);
  },
  // basalt columns, six-sided
  stonehalls(g, r, v, k) {
    const c = LAYER_ROCK.stonehalls[0];
    const cols: [number, number, number][] = [[-10, -16, 34], [10, -16, 44], [-20, 0, 20], [0, 0, 38], [20, 0, 28], [-10, 16, 14], [10, 16, 19]];
    for (const [x, y, h] of cols) {
      const hh = (h + (r() - 0.5) * 10 + (v % 3) * 2) * k;
      const ring = (z: number): [number, number, number][] => Array.from({ length: 6 }, (_, i) => [x * k + Math.cos(i * 1.047 + 0.52) * 11.4 * k, y * k + Math.sin(i * 1.047 + 0.52) * 11.4 * k, z]);
      facets(g, [ring(0), ring(hh)], c, { top: [158, 148, 142] });
      g.strokeStyle = css(darker(c, 0.7), 0.35);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo((x - 9) * k, (y / 2) * k - hh * 0.45);
      g.lineTo((x + 8) * k, (y / 2) * k - hh * 0.4 + 3);
      g.stroke();
    }
  },
  // a geode, cracked open
  grotto(g, r, v, k, o) {
    const c = LAYER_ROCK.grotto[0];
    const in1: RGB = v % 2 ? [186, 130, 232] : [96, 204, 226];
    facets(g, rockRings(r, 14 * k, -12, 18 * k, 24 * k), c);
    facets(g, rockRings(r, -4 * k, 0, 28 * k, 42 * k, 9), c);
    g.fillStyle = css(darker(c, 0.6));
    g.beginPath();
    g.ellipse(-6 * k, -18 * k, 17 * k, 15 * k, -0.2, 0, 6.3);
    g.fill();
    g.fillStyle = css(darker(in1, 0.55));
    g.beginPath();
    g.ellipse(-6 * k, -18 * k, 14.5 * k, 12.6 * k, -0.2, 0, 6.3);
    g.fill();
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283;
      const q = 0.96;
      petal(g, (-6 + Math.cos(a) * 14 * q) * k, (-18 + Math.sin(a) * 12 * q) * k, a + Math.PI, (6 + r() * 6) * k, 2.4 * k, i % 3 ? in1 : lighter(in1, 0.5), 0, false);
    }
    halo(g, -6 * k, -18 * k, 13 * k, in1, 0.55);
    spot(o, -6 * k, -18 * k, 0.12, in1);
  },
  // a fallen block of temple sandstone with a serpent cut into it
  serpent(g, r, v, k) {
    const c = LAYER_ROCK.serpent[0];
    facets(g, rockRings(r, 24 * k, 12, 12 * k, 10 * k, 6), c);
    const box = (x: number, y: number, w: number, d: number, h: number, t: number): void => {
      const ring = (z: number): [number, number, number][] => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => [x + a * Math.cos(t) - b * Math.sin(t), y + a * Math.sin(t) + b * Math.cos(t), z] as [number, number, number]);
      facets(g, [ring(0), ring(h)], c, { top: [212, 170, 122] });
    };
    box(-2 * k, -2, 28 * k, 12 * k, 30 * k, 0.12);
    if (v % 3) box(-12 * k, -4, 14 * k, 9 * k, 44 * k, -0.2);
    const y0 = -7 * k;
    for (const [col, d, w] of [['rgba(96,62,40,0.85)', 0.9, 3.4], ['rgba(238,206,154,0.9)', -0.6, 1.3]] as [string, number, number][]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i <= 26; i++) g.lineTo((-24 + i * 1.8) * k, y0 + i * 0.13 + Math.sin(i * 0.62) * 6 * k + d);
      g.stroke();
    }
    g.fillStyle = '#5a9a7c';
    g.beginPath();
    g.arc(23 * k, y0 + 1, 2.6, 0, 6.3);
    g.fill();
    speckle(g, r, 0, 0, 44, 24, c, 10);
    foot(g, r, 26, LAYER_GROUND.serpent, 6);
  },
  // round reef heads with barnacles and a little sponge
  reef(g, r, v, k) {
    const c = LAYER_ROCK.reef[0];
    facets(g, rockRings(r, 13 * k, -8, 19 * k, 22 * k, 10), c);
    facets(g, rockRings(r, -8 * k, 1, 25 * k, 33 * k, 11), c, { top: [178, 158, 144] });
    for (let i = 0; i < 9; i++) {
      const x = (-26 + r() * 40) * k;
      const y = (-4 - r() * 20) * k;
      const q = 2.4 + r() * 1.6;
      g.fillStyle = '#e8e0d4';
      g.beginPath();
      g.arc(x, y, q, 0, 6.3);
      g.fill();
      g.fillStyle = '#5c4c54';
      g.beginPath();
      g.arc(x + 0.3, y - 0.3, q * 0.42, 0, 6.3);
      g.fill();
    }
    for (let i = 0; i < 4; i++) {
      const x = (12 + i * 5) * k;
      tube(g, [[x, 4 - i], [x + 1, (-9 - (i % 2) * 6) * k]], 5, 5.4, v % 2 ? [232, 110, 86] : [238, 188, 74], 0.3);
      g.fillStyle = 'rgba(70,30,40,0.8)';
      g.beginPath();
      g.ellipse(x + 1, (-10 - (i % 2) * 6) * k, 1.6, 1, 0, 0, 6.3);
      g.fill();
    }
  },
  // drums and a capital of a fallen column
  atlantis(g, r, v, k) {
    const s = v % 2 ? 1 : -1;
    // a lying drum: long side to the viewer
    const x = s * 6 * k;
    const w = 26 * k;
    const q = 13 * k;
    const gr = g.createLinearGradient(0, -q * 2 - 2, 0, 2);
    gr.addColorStop(0, css(lighter(MARBLE, 0.4)));
    gr.addColorStop(0.45, css(MARBLE));
    gr.addColorStop(1, css(darker(MARBLE, 0.6)));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - w, -q * 2);
    g.lineTo(x + w, -q * 2 + 2);
    g.ellipse(x + w, -q + 1, q * 0.44, q, 0, -1.57, 1.57);
    g.lineTo(x - w, 1);
    g.ellipse(x - w, -q, q * 0.44, q, 0, 1.57, -1.57, true);
    g.fill();
    for (let i = 1; i < 6; i++) {
      const y = -q - Math.cos((i / 6) * Math.PI) * q;
      g.strokeStyle = css(darker(MARBLE, 0.55), 0.42);
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(x - w + 2, y);
      g.lineTo(x + w - 1, y + 1);
      g.stroke();
    }
    g.fillStyle = css(s > 0 ? lighter(MARBLE, 0.3) : darker(MARBLE, 0.12));
    g.beginPath();
    g.ellipse(x - s * w, -q, q * 0.46, q, 0, 0, 6.3);
    g.fill();
    g.fillStyle = css(darker(MARBLE, 0.5));
    g.beginPath();
    g.ellipse(x - s * w, -q, 1.8, 3.4, 0, 0, 6.3);
    g.fill();
    if (v % 3 === 0) drum(g, -s * 6 * k, -q * 1.9, 10 * k, 13 * k, MARBLE, 6, 6, r);
    crown(g, r, LEAF.blue, [[x + s * 13 * k, -q * 1.9, 8 * k], [x + s * 22 * k, -q * 1.4, 7 * k]], 2.6);
    for (let i = 0; i < 4; i++) facets(g, rockRings(r, (r() * 2 - 1) * 28, 10 + r() * 6, 4 + r() * 3, 5, 5), MARBLE);
  },
  // slanting spires, layered by the wind
  dragonsky(g, r, v, k) {
    const c = LAYER_ROCK.dragonsky[0];
    const lean = 10 + (v % 3) * 3;
    for (const [x, y, w, h] of [[11, -12, 13, 44], [-10, -2, 16, 54], [16, 8, 11, 26], [-24, 9, 8, 16]]) {
      facets(g, [0, 0.25, 0.5, 0.75, 1].map((t, i) => Array.from({ length: 6 }, (_, j) => {
        const a = j * 1.047 + 0.3;
        const q = w * (1 - t * 0.78) * (i % 2 ? 1.1 : 0.94) * (0.9 + r() * 0.2) * k;
        return [x * k + lean * t * t * k + Math.cos(a) * q, y + Math.sin(a) * q, h * t * k] as [number, number, number];
      })), c);
      for (const t of [0.25, 0.5, 0.75]) {
        g.strokeStyle = t === 0.5 ? 'rgba(232,196,154,0.7)' : 'rgba(128,72,52,0.55)';
        g.lineWidth = 1.7;
        g.beginPath();
        g.ellipse(x * k + lean * t * t * k, y / 2 - h * t * k, w * (1 - t * 0.78) * k, w * 0.38 * (1 - t * 0.78) * k, 0.1, 0.4, 2.8);
        g.stroke();
      }
    }
    foot(g, r, 24, LAYER_GROUND.dragonsky, 5);
  },
  // broken grave slabs
  crypts(g, r, v, k) {
    const c = LAYER_ROCK.crypts[0];
    facets(g, rockRings(r, 14 * k, 6, 16 * k, 12 * k, 7), c);
    const slab = (x: number, y: number, w: number, h: number, t: number, cross: boolean): void => {
      g.save();
      g.translate(x * k, y);
      g.rotate(t);
      const shape = (d: number): void => {
        g.beginPath();
        g.moveTo(-w + d, 2);
        g.lineTo(-w + d, -h * 0.66);
        g.quadraticCurveTo(-w + d, -h, d, -h);
        g.quadraticCurveTo(w + d, -h, w + d, -h * 0.66);
        g.lineTo(w + d, 2);
        g.closePath();
      };
      g.fillStyle = css(darker(c, 0.55));
      shape(4);
      g.fill();
      const gr = g.createLinearGradient(-w, -h, w, 0);
      gr.addColorStop(0, css(lighter(c, 0.36)));
      gr.addColorStop(1, css(darker(c, 0.12)));
      g.fillStyle = gr;
      shape(0);
      g.fill();
      g.strokeStyle = css(darker(c, 0.6), 0.75);
      g.lineWidth = 1.7;
      g.beginPath();
      if (cross) {
        g.moveTo(0, -h * 0.84);
        g.lineTo(0, -h * 0.44);
        g.moveTo(-w * 0.4, -h * 0.68);
        g.lineTo(w * 0.4, -h * 0.68);
      } else for (let i = 0; i < 3; i++) {
        g.moveTo(-w * 0.55, -h * (0.74 - i * 0.16));
        g.lineTo(w * (0.55 - i * 0.2), -h * (0.74 - i * 0.16));
      }
      g.moveTo(w, -h * 0.5);
      g.lineTo(w * 0.3, -h * 0.4);
      g.lineTo(w * 0.4, -h * 0.24);
      g.lineTo(-w * 0.2, -h * 0.12);
      g.stroke();
      g.restore();
    };
    slab(13, -5, 12 * k, 38 * k, 0.2, v % 2 === 0);
    slab(-13, 3, 14 * k, 44 * k, -0.12, v % 2 === 1);
    speckle(g, r, -8, -4, 34, 30, c, 10);
    foot(g, r, 26, LAYER_GROUND.crypts, 6);
  },
  // an ember vent: black chimney with fire inside
  abyss(g, r, v, k, o) {
    const c = LAYER_ROCK.abyss[0];
    facets(g, rockRings(r, 20 * k, 4, 14 * k, 14 * k, 7), c);
    const n = 9;
    const jit = Array.from({ length: n }, () => 0.86 + r() * 0.28);
    const ring = (q: number, z: number, w = 0): [number, number, number][] => jit.map((j, i) => [-4 * k + Math.cos((i / n) * 6.283) * q * j * k, Math.sin((i / n) * 6.283) * q * j * k, (z + (i % 2 ? w : -w)) * k]);
    facets(g, [ring(29, 0), ring(23, 12), ring(15, 27), ring(11.5, 38, 2.5)], c, { top: [40, 26, 32] });
    halo(g, -4 * k, -41 * k, 22 * k, EMBER, 0.75);
    g.fillStyle = '#ff7a2c';
    g.beginPath();
    g.ellipse(-4 * k, -38 * k, 8.6 * k, 4 * k, 0, 0, 6.3);
    g.fill();
    g.fillStyle = '#ffe08c';
    g.beginPath();
    g.ellipse(-4 * k, -37.4 * k, 5 * k, 2 * k, 0, 0, 6.3);
    g.fill();
    for (let i = 0; i < 4; i++) {
      const x = (-19 + i * 10) * k;
      for (const [col, w] of [['rgba(220,60,24,0.9)', 2.8], ['#ffc05a', 1.1]] as [string, number][]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(x * 0.55, (-30 + (v % 2) * 3) * k);
        g.lineTo(x * 0.8 + 2, -20 * k);
        g.lineTo(x * 0.95 - 2, -11 * k);
        g.lineTo(x * 1.1, -1);
        g.stroke();
      }
    }
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(255,170,80,0.9)';
      g.fillRect((-4 + (r() - 0.5) * 16) * k, (-44 - r() * 16) * k, 1.7, 1.7);
    }
    spot(o, -4 * k, -39 * k, 0.24, EMBER);
    o.light = { r: 1.8, rgb: EMBER };
  },
  // polished white marble, veins of gold
  divine(g, r, v, k) {
    const c = LAYER_ROCK.divine[0];
    facets(g, rockRings(r, 13 * k, -7, 19 * k, 28 * k, 6), c, { gloss: 0.3 });
    facets(g, rockRings(r, -9 * k, 1, 25 * k, 40 * k, 7), c, { gloss: 0.3 });
    for (const pts of [[[-28, -8], [-19, -18], [-12, -16], [-4, -31], [2, -34]], [[-20, -2], [-10, -9], [-6, -7], [6, -18]], [[14, -5], [18, -14], [24, -17]]]) {
      for (const [col, w] of [['rgba(166,116,40,0.8)', 2.4], ['#ffe08a', 1.1]] as [string, number][]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        for (const [x, y] of pts) g.lineTo((v % 2 ? x : x + 2) * k, y * k);
        g.stroke();
      }
    }
    foot(g, r, 25, LAYER_GROUND.divine, 6);
  },
  // broken marble that no longer touches the ground
  fallen(g, r, v, k, o) {
    const c: RGB = [164, 152, 174];
    facets(g, rockRings(r, 0, 3, 25 * k, 11 * k, 8), LAYER_ROCK.fallen[0]);
    halo(g, 0, -14 * k, 28 * k, VOID, 0.6);
    const slab = (x: number, z: number, w: number, h: number, t: number): void => {
      const ring = (zz: number, q: number): [number, number, number][] => Array.from({ length: 6 }, (_, i) => {
        const a = i * 1.047 + t;
        return [(x + Math.cos(a) * w * q) * k, Math.sin(a) * w * 0.8 * q * k, (z + zz + Math.cos(a) * t * 7) * k];
      });
      facets(g, [ring(0, 0.72), ring(h * 0.4, 1), ring(h, 0.9)], c, { top: [198, 188, 204] });
    };
    slab(-3, 16, 21, 11, 0.4 + (v % 3) * 0.2);
    slab(8, 33, 13, 9, -0.5);
    slab(-9, 46, 7, 6, 0.9);
    for (const [x, y] of [[-24, -26], [25, -20], [20, -48]]) facets(g, rockRings(r, x * k, y * 2 * k, 3.4 * k, 5 * k, 5), c);
    spot(o, 0, -13 * k, 0.16, VOID);
  },
};
