/**
 * The twelve gatherable things of the layer regions (NodeKind moonleaf_vine … ruin_crystal), each with a shape of its own so it is
 * told apart from the region's bushes and rocks. Called by flora.ts paintLayer. Units: 1/100 view unit, foot at (0, 0), y down.
 */
import { blade, css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';
import { bead, bez, cap, crown, crystal, facets, foot, halo, petal, ramp, rockRings, tube, type Blob, type G, type P2, type R } from './floraKit';
import { LAYER_GROUND, LAYER_ROCK, LEAF, spot, thorns, weedLeaf, type FloraOut, type LayerPalette } from './floraLayers';

export type LayerNode = 'moonleaf_vine' | 'glowcap_cluster' | 'mithril_vein' | 'prism_cluster' | 'venom_orchid' | 'kelp_forest'
  | 'orichalcum_vein' | 'sky_ore_vein' | 'soul_bloom' | 'brimstone_vein' | 'ambrosia_tree' | 'ruin_crystal';
type Painter = (g: G, r: R, v: number, pal: LayerPalette, o: FloraOut) => void;

const TAU = Math.PI * 2;
const UP = -Math.PI / 2;

/** Three boulders, the big one leaning left: the body of a vein. */
function boulders(g: G, r: R, col: RGB, h = 48): void {
  facets(g, rockRings(r, 13, -10, 24, h * 0.72), darker(col, 0.05));
  facets(g, rockRings(r, -9, 2, 28, h), col);
  facets(g, rockRings(r, 20, 16, 15, h * 0.36), col);
}
/** A cut line filled with something bright. */
function seam(g: G, p: P2[], w: number, col: RGB): void {
  for (const [q, c] of [[w * 2.1, 'rgba(14,12,18,0.75)'], [w, css(col)], [w * 0.36, css(lighter(col, 0.75))]] as [number, string][]) {
    g.strokeStyle = c;
    g.lineWidth = q;
    g.lineJoin = 'miter';
    g.beginPath();
    for (const a of p) g.lineTo(a[0], a[1]);
    g.stroke();
  }
}
const star = (g: G, x: number, y: number, q: number, col = 'rgba(255,255,255,0.95)'): void => {
  g.fillStyle = col;
  g.beginPath();
  for (let i = 0; i < 8; i++) g.lineTo(x + Math.cos((i * Math.PI) / 4) * (i % 2 ? q * 0.22 : q), y + Math.sin((i * Math.PI) / 4) * (i % 2 ? q * 0.22 : q));
  g.fill();
};

export const LAYER_NODES: Record<LayerNode, Painter> = {
  // silver crescent leaves hanging from a woody arch
  moonleaf_vine(g, r, v, pal, o) {
    const s = v % 2 ? 1 : -1;
    const wood: RGB = [108, 92, 96];
    const silver: RGB = [206, 222, 246];
    const arch = bez([-30 * s, 0], [-22 * s, -86 - r() * 8], [27 * s, -36], 22);
    const back = bez([-22 * s, 2], [4 * s, -66], [36 * s, -20], 18);
    tube(g, back, 5, 2, darker(wood, 0.25));
    tube(g, arch, 7, 2.6, wood);
    tube(g, bez([-38 * s, 1], [-30 * s, -30], [-20 * s, -44], 10), 4, 2.4, darker(wood, 0.1));
    const crescent = (x: number, y: number, q: number, a: number, c: RGB): void => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = css(darker(c, 0.55), 0.9);
      g.beginPath();
      g.arc(0.8, q + 0.8, q * 1.08, 0.6 + Math.PI / 2, 0.6 + Math.PI * 1.5);
      g.quadraticCurveTo(-q * 0.6, q * 0.58, Math.cos(0.6 + Math.PI / 2) * q, q + Math.sin(0.6 + Math.PI / 2) * q);
      g.fill();
      g.fillStyle = css(c);
      g.beginPath();
      g.arc(0, q, q, 0.6 + Math.PI / 2, 0.6 + Math.PI * 1.5);
      g.quadraticCurveTo(-q * 0.66, q * 0.54, Math.cos(0.6 + Math.PI / 2) * q, q + Math.sin(0.6 + Math.PI / 2) * q);
      g.fill();
      g.strokeStyle = css(lighter(c, 0.8), 0.9);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, q, q * 0.95, Math.PI * 0.85, Math.PI * 1.45);
      g.stroke();
      g.restore();
    };
    halo(g, 2 * s, -42, 40, silver, 0.22);
    for (const [line, from, step] of [[back, 4, 3], [arch, 5, 2]] as [P2[], number, number][]) {
      for (let i = from; i < line.length; i += step) {
        const [x, y] = line[i];
        const len = 4 + r() * 9;
        g.strokeStyle = css(darker(wood, 0.2));
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 1, y + len);
        g.stroke();
        crescent(x + 2, y + len - 1, 6 + r() * 2.6, (r() - 0.5) * 1.1, line === back ? darker(silver, 0.26) : silver);
      }
    }
    for (let i = 0; i < 3; i++) bead(g, arch[8 + i * 5][0], arch[8 + i * 5][1] - 1, 1.7, [226, 238, 255]);
    foot(g, r, 30, LAYER_GROUND[pal], 7);
    spot(o, 0, -40, 0.42, [170, 200, 255]);
    o.sway = 0.015;
  },

  // amber caps, lit from inside
  glowcap_cluster(g, r, v, pal, o) {
    const amber: RGB = [250, 168, 52];
    const stem: RGB = [236, 208, 160];
    const s = v % 2 ? 1 : -1;
    const list: [number, number, number, number][] = [[-15 * s, -4, 13, 27], [12 * s, -3, 17, 40], [-2 * s, 1, 14, 21], [22 * s, 3, 9, 14], [-26 * s, 3, 8, 11], [7 * s, 5, 7, 9]];
    halo(g, 0, -24, 42, amber, 0.35);
    for (const [x, y, w, h0] of list) {
      const h = h0 * (0.9 + r() * 0.2);
      const lean = x * 0.18;
      tube(g, bez([x, y], [x - lean * 0.6, y - h * 0.5], [x + lean, y - h], 8), w * 0.42, w * 0.28, stem);
      // the lit gills
      g.fillStyle = css([255, 226, 140]);
      g.beginPath();
      g.ellipse(x + lean, y - h + w * 0.12, w * 0.92, w * 0.3, 0, 0, TAU);
      g.fill();
      cap(g, r, x + lean, y - h, w, w * 0.92, amber, { spots: [255, 244, 196], rim: [255, 238, 170], peak: 0.5 });
      if (w > 12) spot(o, x + lean, y - h - w * 0.2, 0.2, [255, 180, 70]);
    }
    foot(g, r, 28, LAYER_GROUND[pal], 6);
    o.light = { r: 1.9, rgb: [255, 176, 76] };
  },

  // a zigzag seam of pale blue metal, feathers of it standing in the cracks
  mithril_vein(g, r, v, pal, o) {
    const rock = darker(LAYER_ROCK[pal][0], 0.16);
    const m: RGB = [168, 224, 250];
    const s = v % 2 ? 1 : -1;
    boulders(g, r, rock, 52);
    const z: P2[] = [];
    for (let i = 0; i <= 6; i++) z.push([-29 + i * 7.6, -16 - Math.sin((i / 6) * Math.PI) * 13 + (i % 2 ? -6 : 6) * s + r() * 2]);
    halo(g, -8, -26, 34, m, 0.3);
    seam(g, z, 4.4, m);
    seam(g, [z[2], [z[2][0] - 3, z[2][1] - 9], [z[2][0] + 3, z[2][1] - 17]], 2.6, m);
    seam(g, [[12, -8], [17, -16], [14, -22], [22, -27]], 3, m);
    for (const [x, y, q, a] of [[-14, -45, 17, -0.35], [-4, -47, 20, 0.12], [22, -31, 13, 0.4]] as [number, number, number, number][]) {
      for (let i = -2; i <= 2; i++) petal(g, x, y, UP + a + i * 0.34, q * (1 - Math.abs(i) * 0.2), 2.3, lighter(m, 0.1), 0, false);
    }
    star(g, z[3][0], z[3][1], 5);
    star(g, 20, -26, 3.6);
    foot(g, r, 26, LAYER_GROUND[pal], 4);
    spot(o, -8, -26, 0.24, m);
    spot(o, 18, -22, 0.12, m);
  },

  // prisms, each in another colour of the rainbow
  prism_cluster(g, r, v, _pal, o) {
    const hues: RGB[] = [[246, 112, 140], [250, 176, 92], [244, 230, 120], [120, 226, 156], [104, 196, 250], [176, 134, 250]];
    const c = (i: number): RGB => hues[(i + v) % 6];
    halo(g, 0, -34, 48, [220, 220, 255], 0.3);
    facets(g, rockRings(r, 0, 0, 27, 9), [92, 102, 128]);
    const list: [number, number, number, number, number][] = [[-9, -14, 8, 50, -10], [10, -12, 9, 60, 7], [-1, -6, 10, 72, -2], [-19, 0, 7, 34, -13], [20, 2, 7, 38, 13], [-8, 12, 6, 24, -5], [9, 14, 6, 21, 6]];
    list.forEach(([x, y, w, h, dx], i) => {
      const hh = h * (0.88 + r() * 0.2);
      crystal(g, x, y, w, hh, dx, c(i));
      if (i < 5) spot(o, x + dx * 0.6, -hh * 0.55, 0.14, c(i));
    });
    // light split over the ground
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = css(hues[i], 0.55);
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(16, 8 + i * 0.6);
      g.lineTo(42, 5 + i * 2.2);
      g.stroke();
    }
    star(g, 2, -60, 5);
    o.light = { r: 1.5, rgb: [200, 200, 255] };
  },

  // a purple orchid with a fanged mouth, dripping green
  venom_orchid(g, r, v, pal, o) {
    const s = v % 2 ? 1 : -1;
    const green: RGB = [84, 128, 56];
    const purple: RGB = [150, 58, 176];
    const drip: RGB = [150, 240, 70];
    for (const [a, len] of [[-2.7, 34], [-0.45, 34], [-2.2, 26], [-0.95, 27]]) petal(g, 0, 0, a, len, 6, green, a < -1.6 ? -7 : 7);
    const flower = (x: number, y: number, q: number): void => {
      for (const a of [UP, UP - 1.15, UP + 1.15]) petal(g, x, y, a, q * 1.25, q * 0.42, darker(purple, 0.12), 0);
      for (const f of [-1, 1]) petal(g, x, y, f < 0 ? Math.PI + 0.12 : -0.12, q * 1.2, q * 0.56, purple, -f * 3);
      // the lip: dark throat, rim, fangs
      g.fillStyle = css([222, 92, 200]);
      g.beginPath();
      g.ellipse(x, y + q * 0.42, q * 0.56, q * 0.6, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#2a0c30';
      g.beginPath();
      g.ellipse(x, y + q * 0.42, q * 0.38, q * 0.42, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#fff8e0';
      for (const f of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + f * q * 0.32, y + q * 0.12);
        g.lineTo(x + f * q * 0.17, y + q * 0.66);
        g.lineTo(x + f * q * 0.08, y + q * 0.08);
        g.fill();
      }
      for (let i = 0; i < 5; i++) {
        g.fillStyle = 'rgba(255,220,120,0.9)';
        g.fillRect(x + (r() - 0.5) * q * 1.6, y - q * 0.2 - r() * q * 0.4, 1.3, 1.3);
      }
      bead(g, x, y + q * 1.12, q * 0.13, drip);
      bead(g, x + q * 0.06, y + q * 1.5, q * 0.09, drip);
      spot(o, x, y + q * 0.6, 0.15, drip);
    };
    const main = bez([0, 0], [-16 * s, -34], [5 * s, -53], 14);
    const side = bez([1 * s, -4], [22 * s, -18], [21 * s, -31], 12);
    tube(g, side, 3, 2, green);
    thorns(g, main, 4, 2.4, green, [200, 230, 120], 3, 5);
    tube(g, main, 4, 2.4, green);
    flower(21 * s, -32, 9);
    flower(5 * s, -52, 14);
    g.fillStyle = css(drip, 0.55);
    g.beginPath();
    g.ellipse(5 * s, 3, 9, 3, 0, 0, TAU);
    g.fill();
    foot(g, r, 20, LAYER_GROUND[pal], 6);
  },

  // tall ribbons with gold floats, threads of silk between them
  kelp_forest(g, r, v, pal, o) {
    const kelp: RGB[] = [[70, 128, 62], [96, 142, 58], [54, 112, 76]];
    const gold: RGB = [240, 192, 84];
    const tops: P2[] = [];
    const xs = [-20, 17, -8, 8, 0].map((x) => x + (r() - 0.5) * 4);
    xs.forEach((x, i) => {
      const len = [104, 112, 128, 118, 92][i] * (0.92 + r() * 0.16);
      const lean = (r() - 0.5) * 22 + x * 0.4;
      weedLeaf(g, r, x, (i - 2) * 1.6, len, 5.4, darker(kelp[(i + v) % 3], i < 2 ? 0.24 : 0), lean);
      for (let k = 0.24; k < 0.94; k += 0.14) {
        const f = r() < 0.5 ? -1 : 1;
        const px = x + lean * k ** 1.6;
        const py = -len * k;
        petal(g, px, py, UP + f * 1.05, 13 * (1.1 - k * 0.5), 3, kelp[(i + v) % 3], f * -3, false);
        g.fillStyle = css(darker(gold, 0.5));
        g.beginPath();
        g.arc(px + f * 3.5, py + 1, 2.9, 0, TAU);
        g.fill();
        g.fillStyle = css(gold);
        g.beginPath();
        g.arc(px + f * 3.2, py + 0.5, 2.4, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,240,0.9)';
        g.fillRect(px + f * 3.2 - 1.2, py - 1, 1.1, 1.1);
      }
      tops.push([x + lean * 0.62, -len * 0.74]);
    });
    // sea silk: pale shining threads
    for (let i = 0; i < 12; i++) {
      const a = tops[Math.floor(r() * 5)];
      const b = tops[Math.floor(r() * 5)];
      g.strokeStyle = css(i % 3 ? [226, 244, 240] : [255, 232, 170], 0.75);
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(a[0], a[1] + r() * 30);
      g.quadraticCurveTo((a[0] + b[0]) / 2 + (r() - 0.5) * 8, Math.max(a[1], b[1]) + 34 + r() * 22, b[0], b[1] + r() * 30);
      g.stroke();
    }
    foot(g, r, 26, LAYER_GROUND[pal], 8);
    o.sway = 0.09;
  },

  // plates of red gold, green with age, barnacles on the stone
  orichalcum_vein(g, r, v, pal, o) {
    const rock = LAYER_ROCK[pal][0];
    const gold: RGB = [246, 166, 62];
    const green: RGB = [84, 190, 164];
    boulders(g, r, darker(rock, 0.12), 44);
    halo(g, -4, -28, 34, gold, 0.28);
    const plate = (x: number, y: number, w: number, h: number, dx: number): void => {
      const p: P2[] = [[x - w, y], [x - w + dx, y - h * 0.8], [x - w * 0.3 + dx, y - h], [x + w + dx, y - h * 0.72], [x + w, y + 1.5]];
      g.fillStyle = css(darker(gold, 0.6));
      g.beginPath();
      for (const a of p) g.lineTo(a[0] + 2.6, a[1] + 0.8);
      g.fill();
      const gr = g.createLinearGradient(x - w, y - h, x + w, y);
      gr.addColorStop(0, css(lighter(gold, 0.5)));
      gr.addColorStop(0.45, css(gold));
      gr.addColorStop(1, css(darker(gold, 0.4)));
      g.fillStyle = gr;
      g.beginPath();
      for (const a of p) g.lineTo(a[0], a[1]);
      g.fill();
      g.save();
      g.clip();
      for (let i = 0; i < 6; i++) {
        g.fillStyle = css(r() < 0.5 ? green : darker(green, 0.25), 0.75);
        g.beginPath();
        g.ellipse(x + dx * 0.5 + (r() - 0.5) * w * 2.2, y - r() * h * 0.4, 1.5 + r() * 3.5, 1 + r() * 2.4, r(), 0, TAU);
        g.fill();
      }
      g.restore();
      g.strokeStyle = css(lighter(gold, 0.75), 0.95);
      g.lineWidth = 1.1;
      g.beginPath();
      for (const a of p.slice(0, 4)) g.lineTo(a[0], a[1]);
      g.stroke();
    };
    const m = v % 2 ? 1 : -1;
    for (const [x, y, w, h, dx] of [[-17, -34, 7, 22, -7], [-1, -37, 9, 26, 2], [16, -24, 7, 20, 6], [-20, -14, 7, 16, -6], [-4, -13, 9, 20, 1], [19, -4, 7, 13, 5]]) plate(x * (m > 0 ? 1 : 0.92), y, w, h * (0.9 + r() * 0.2), dx);
    for (let i = 0; i < 8; i++) {
      const x = -34 + r() * 66;
      const y = 4 - r() * 10;
      const q = 1.8 + r() * 1.8;
      g.fillStyle = css([222, 220, 208]);
      g.beginPath();
      g.moveTo(x - q * 1.3, y);
      g.lineTo(x - q * 0.6, y - q * 1.7);
      g.lineTo(x + q * 0.6, y - q * 1.7);
      g.lineTo(x + q * 1.3, y);
      g.fill();
      g.fillStyle = '#3c4048';
      g.fillRect(x - q * 0.35, y - q * 1.7, q * 0.7, 1.4);
    }
    star(g, -5, -60, 4.6);
    spot(o, -2, -44, 0.2, gold);
  },

  // blood-red claws out of scaled stone
  sky_ore_vein(g, r, v, pal, o) {
    const rock = darker(LAYER_ROCK[pal][0], 0.34);
    const red: RGB = [220, 40, 38];
    boulders(g, r, rock, 34);
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 7 - row; i++) {
        const x = -29 + row * 3.6 + i * 7.4 + r();
        const y = -7 - row * 6.4;
        g.fillStyle = css(darker(rock, 0.5), 0.8);
        g.beginPath();
        g.arc(x + 0.6, y + 1, 4.4, -0.2, Math.PI + 0.2);
        g.fill();
        g.fillStyle = css(lighter(rock, 0.2 - i * 0.05));
        g.beginPath();
        g.arc(x, y, 3.9, -0.1, Math.PI + 0.1);
        g.fill();
      }
    }
    halo(g, -4, -34, 34, red, 0.4);
    const claw = (x: number, y: number, h: number, dx: number, w: number): void => {
      const p = bez([x, y], [x + dx * 0.1 - Math.sign(dx) * h * 0.14, y - h * 0.66], [x + dx, y - h], 14);
      for (const [k, off, c] of [[1, 0, darker(red, 0.6)], [0.76, -0.1, red], [0.24, -0.26, lighter(red, 0.6)]] as [number, number, RGB][]) {
        g.fillStyle = css(c);
        g.beginPath();
        for (let i = 0; i <= 14; i++) g.lineTo(p[i][0] - w * k * (1 - i / 14) + off * w, p[i][1]);
        for (let i = 14; i >= 0; i--) g.lineTo(p[i][0] + w * k * (1 - i / 14) + off * w, p[i][1]);
        g.fill();
      }
      spot(o, x + dx * 0.5, y - h * 0.6, 0.11, red);
    };
    const s = v % 2 ? 1 : -1;
    claw(-20, -20, 30, -13, 5.4);
    claw(12, -22, 38, 13 * s, 6.4);
    claw(-5, -24, 45, -9 * s, 7.4);
    claw(22, -8, 23, 13, 4.6);
    claw(-13, -7, 20, -8, 4.4);
    claw(4, -6, 17, 5, 4);
    foot(g, r, 26, LAYER_GROUND[pal], 4);
  },

  // a pale lily one can see through, with wisps rising from it
  soul_bloom(g, r, v, pal, o) {
    const ghost: RGB = [176, 236, 232];
    const stem: RGB = [84, 116, 116];
    const s = v % 2 ? 1 : -1;
    halo(g, 3 * s, -44, 44, ghost, 0.42);
    for (const [a, len] of [[-2.6, 24], [-0.6, 26], [-2.05, 18]]) petal(g, 0, 0, a, len, 4, stem, a < -1.6 ? -5 : 5);
    const main = bez([0, 0], [-10 * s, -26], [4 * s, -40], 12);
    tube(g, main, 3.4, 2.2, stem);
    tube(g, bez([0, -6], [15 * s, -14], [19 * s, -24], 8), 2.2, 1.6, stem);
    const lily = (x: number, y: number, q: number): void => {
      g.globalAlpha = 0.72;
      for (const a of [-0.62, 0.62, 0]) petal(g, x, y, UP + a, q * 1.25, q * 0.34, darker(ghost, 0.14), 0);
      g.globalAlpha = 0.86;
      for (const f of [-1, 1]) petal(g, x, y, UP + f * 1.2, q * 1.15, q * 0.3, ghost, f * q * 0.42);
      for (const f of [-1, 1]) petal(g, x, y, UP + f * 0.36, q * 0.9, q * 0.3, lighter(ghost, 0.35), f * 2);
      g.globalAlpha = 1;
      for (const f of [-0.34, 0, 0.34]) {
        g.strokeStyle = css([240, 255, 250]);
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.sin(f) * q, y - Math.cos(f) * q);
        g.stroke();
        bead(g, x + Math.sin(f) * q, y - Math.cos(f) * q, 1.4, [214, 255, 246]);
      }
      spot(o, x, y - q * 0.5, q * 0.016, ghost);
    };
    lily(19 * s, -24, 11);
    lily(4 * s, -39, 19);
    // wisps
    for (let i = 0; i < 3; i++) {
      const x = -20 * s + i * 17 * s;
      const y = -42 - ((i * 13) % 22);
      g.strokeStyle = css(ghost, 0.5);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y + 13);
      g.bezierCurveTo(x + 5, y + 8, x - 5, y + 5, x, y);
      g.stroke();
      bead(g, x, y, 1.9, lighter(ghost, 0.3));
    }
    foot(g, r, 20, LAYER_GROUND[pal], 7);
    o.light = { r: 1.7, rgb: [150, 226, 224] };
  },

  // yellow needles over cracks that glow
  brimstone_vein(g, r, v, pal, o) {
    const rock = LAYER_ROCK[pal][0];
    const hot: RGB = [255, 104, 28];
    const sulphur: RGB = [240, 214, 66];
    boulders(g, r, rock, 40);
    halo(g, -4, -18, 36, hot, 0.45);
    const crack = (p: P2[]): void => {
      for (const [w, c] of [[4.6, css([150, 26, 10])], [2.6, css(hot)], [1, '#ffe690']] as [number, string][]) {
        g.strokeStyle = c;
        g.lineWidth = w;
        g.beginPath();
        for (const a of p) g.lineTo(a[0], a[1]);
        g.stroke();
      }
    };
    crack([[-32, -4], [-24, -13], [-17, -9], [-8, -19], [2, -14], [8, -4]]);
    crack([[-8, -19], [-11, -29], [-4, -36]]);
    crack([[12, -6], [19, -12], [27, -5]]);
    const needles = (x: number, y: number, n: number, h: number): void => {
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n - 0.5;
        const len = h * (1 - Math.abs(u) * 0.9) * (0.75 + r() * 0.4);
        const c = darker(sulphur, u > 0.15 ? 0.28 : 0);
        g.fillStyle = css(darker(c, 0.5));
        blade(g, x + u * 14 + 0.9, y, len, u * h * 0.9, 5.2);
        g.fillStyle = css(c);
        blade(g, x + u * 14, y, len, u * h * 0.9, 4);
        g.fillStyle = css(lighter(c, 0.6));
        blade(g, x + u * 14 - 0.8, y, len * 0.92, u * h * 0.85, 1.2);
      }
    };
    const s = v % 2 ? 1 : -1;
    needles(-12 * s, -32, 8, 30);
    needles(13 * s, -21, 7, 23);
    needles(-22 * s, -8, 5, 14);
    needles(5 * s, -5, 5, 12);
    spot(o, -8, -16, 0.26, hot);
    spot(o, 18, -9, 0.14, hot);
    o.light = { r: 1.6, rgb: [255, 122, 44] };
  },

  // a low umbrella of golden leaves on a braided trunk, big shining fruit
  ambrosia_tree(g, r, v, pal, o) {
    const bark: RGB = [226, 204, 166];
    const fruit: RGB = [255, 150, 110];
    halo(g, 0, -88, 74, [255, 232, 160], 0.3);
    for (let i = 0; i < 3; i++) {
      const p: P2[] = [];
      for (let t = 0; t <= 16; t++) p.push([Math.sin(t * 0.52 + (i * TAU) / 3) * (9 - t * 0.24) + (t < 3 ? (i - 1) * (3 - t) * 4 : 0), -t * 4.6]);
      tube(g, p, 8, 5, i === 1 ? bark : darker(bark, 0.14 + i * 0.05));
    }
    for (const x of [-44, -22, 20, 45]) tube(g, bez([0, -66], [x * 0.35, -84], [x, -84], 10), 5.4, 2, bark);
    const l = v % 2 ? LEAF.goldPale : LEAF.gold;
    const blobs: Blob[] = [];
    for (const [x, y, q] of [[-46, -88, 13], [46, -88, 13], [-24, -96, 18], [25, -96, 18], [0, -102, 21], [-36, -96, 14], [37, -97, 14]]) blobs.push([x + (r() - 0.5) * 5, y, q]);
    crown(g, r, l, blobs, 6);
    g.fillStyle = css(ramp(l, 0.9), 0.8);
    for (const x of [-46, -30, -12, 6, 25, 43]) {
      const y = -72 + Math.abs(x) * -0.06 + r() * 5;
      g.strokeStyle = css(darker(bark, 0.35));
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(x, y - 13);
      g.lineTo(x, y);
      g.stroke();
      const c = mixRgb(fruit, [255, 214, 96], r());
      halo(g, x, y + 5, 14, c, 0.6);
      g.fillStyle = css(darker(c, 0.45));
      g.beginPath();
      g.arc(x + 0.6, y + 5.6, 6.2, 0, TAU);
      g.fill();
      const gr = g.createRadialGradient(x - 2, y + 2.6, 0, x, y + 5, 6);
      gr.addColorStop(0, '#fffbe0');
      gr.addColorStop(0.45, css(lighter(c, 0.2)));
      gr.addColorStop(1, css(c));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y + 5, 5.6, 0, TAU);
      g.fill();
      petal(g, x, y, -0.5, 6, 1.8, [120, 170, 70], 0, false);
      spot(o, x, y + 5, 0.13, c);
    }
    foot(g, r, 24, LAYER_GROUND[pal], 7);
    o.light = { r: 2.2, rgb: [255, 222, 150] };
  },

  // violet crystals grown through a broken halo
  ruin_crystal(g, r, v, _pal, o) {
    const vio: RGB = [146, 72, 210];
    const gold: RGB = [222, 176, 84];
    const s = v % 2 ? 1 : -1;
    halo(g, 0, -38, 46, vio, 0.4);
    facets(g, rockRings(r, 0, 0, 25, 9), [84, 72, 98]);
    const arc = (a0: number, a1: number): void => {
      g.save();
      g.translate(0, -37);
      g.rotate(-0.3 * s);
      g.scale(1, 0.42);
      for (const [w, dy, c] of [[8, 3.5, darker(gold, 0.6)], [6, 0, gold], [1.8, -3, lighter(gold, 0.7)]] as [number, number, RGB][]) {
        g.strokeStyle = css(c);
        g.lineWidth = w;
        g.beginPath();
        g.arc(0, dy, 36, a0, a1);
        g.stroke();
      }
      g.restore();
    };
    arc(Math.PI * 1.04, Math.PI * 1.62);
    arc(Math.PI * 1.74, Math.PI * 1.96);
    for (const [x, y, w, h, dx] of [[-11, -10, 7, 46, -10], [10, -10, 8, 54, 9], [0, -2, 10, 72, -3 * s], [19, 4, 6, 30, 11], [-19, 4, 6, 27, -11]]) {
      const hh = h * (0.9 + r() * 0.16);
      crystal(g, x, y, w, hh, dx, mixRgb(vio, [230, 90, 170], r() * 0.4));
      spot(o, x + dx * 0.6, -hh * 0.55, 0.14, vio);
    }
    arc(0.08 * Math.PI, 0.46 * Math.PI);
    arc(0.58 * Math.PI, 0.86 * Math.PI);
    for (let i = 0; i < 4; i++) facets(g, rockRings(r, -30 + i * 20, 14 + r() * 8, 3, 3, 5), i % 2 ? gold : vio);
    o.light = { r: 1.6, rgb: [176, 104, 240] };
  },
};
export const isLayerNode = (k: string): k is LayerNode => k in LAYER_NODES;
