/**
 * The ways between the layers (LINK_KINDS), shrines, trial grounds, altars and the seals of the fallen gods. All stand on a 3 × 3
 * footprint around their own tile; people come from the south, so every way in opens to the south.
 */
import type { FallenGodId, GodId } from '../../../../shared/gods';
import type { LinkKind } from '../../../../shared/layers';
import { css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';
import { BRONZE, GOLD, IRON, T, blossoms, heap, lamp, water } from './decorLooks';
import { cobra } from './cityDecor';
import { rock, skull } from './landmarks';
import { figure, objectSprite, type FigureLook, type OKit, type ObjectSprite } from './objectKit';

const C = 1.5;
const STONE: RGB = [136, 132, 136];
const WOOD: RGB = [118, 80, 48];
/** Doorway seen from the south: arch of half width a and height h on the current upright plane. */
const arch = (a: number, h: number): string => `M${-a} 0L${-a} ${h - a}A${a} ${a} 0 0 0 ${a} ${h - a}L${a} 0Z`;

/** Opening in the south plane at (x, y): dark throat, light deep inside, steps going down (or up into the light). */
function mouth(k: OKit, x: number, y: number, a: number, h: number, glow: string, up: boolean, z = 0): void {
  k.south(x, y, z);
  const g = k.g;
  const d = arch(a, h);
  k.fill(d, '#0d0b16');
  g.save();
  g.clip(new Path2D(d));
  k.glow.save();
  k.glow.clip(new Path2D(d));
  for (const [q, s] of [[g, 0.75], [k.glow, 1]] as const) {
    const gr = q.createRadialGradient(0, up ? h * 0.75 : h * 0.22, 0, 0, h * 0.45, h * 0.85);
    gr.addColorStop(0, `rgba(${glow},${s})`);
    gr.addColorStop(0.5, `rgba(${glow},${s * 0.35})`);
    gr.addColorStop(1, `rgba(${glow},0)`);
    q.fillStyle = gr;
    q.fillRect(-a, 0, a * 2, h);
  }
  k.hasGlow = true;
  // steps: up = narrower and lighter the higher; down = they sink behind the sill
  const n = 5;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const w = a * (0.96 - t * 0.42);
    const y0 = up ? t * h * 0.62 : h * 0.3 * (1 - t);
    const c = up ? lighter([120, 116, 122], t * 0.55) : darker([132, 128, 134], 0.2 + (1 - t) * 0.5);
    if (up) {
      g.fillStyle = css(darker(c, 0.4));
      g.fillRect(-w, y0, w * 2, h * 0.13);
      g.fillStyle = css(c);
      g.fillRect(-w, y0 + h * 0.08, w * 2, h * 0.045);
    } else {
      const v = a * (0.62 + t * 0.36);
      g.fillStyle = css(darker(c, 0.45));
      g.fillRect(-v, y0 - h * 0.07, v * 2, h * 0.07);
      g.fillStyle = css(c);
      g.fillRect(-v, y0 - h * 0.025, v * 2, h * 0.03);
    }
  }
  g.restore();
  k.glow.restore();
  g.strokeStyle = 'rgba(12,8,24,.7)';
  g.lineWidth = 0.03;
  g.stroke(new Path2D(d));
}

/** Voussoirs around an arch in the south plane. */
function archStones(k: OKit, x: number, y: number, a: number, h: number, t: number, col: RGB, z = 0): void {
  k.south(x, y, z);
  const one = (p: [number, number][]): void => {
    const c = lighter(col, k.r() * 0.2 - 0.02);
    k.vol(`M${p.map((q) => `${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join('L')}Z`, c, p[0][0] - 0.1, p[0][0] + 0.35, 0.014, 0.25);
  };
  const m = h - a;
  const rows = Math.max(2, Math.round(m / 0.24));
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) one([[s * a, (i * m) / rows], [s * (a + t), (i * m) / rows], [s * (a + t), ((i + 1) * m) / rows], [s * a, ((i + 1) * m) / rows]]);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const p = (j: number, r: number): [number, number] => [Math.cos((j / n) * Math.PI) * r, m + Math.sin((j / n) * Math.PI) * r];
    const o = i === 3 ? 0.07 : 0;
    one([p(i, a), p(i, a + t + o), p(i + 1, a + t + o), p(i + 1, a)]);
  }
}

/** Rocks heaped behind and beside a way in. */
function crag(k: OKit, col: RGB, tall: number, moss: boolean): void {
  k.foot(C, C - 0.1, 1.35, 0.45);
  rock(k, C - 0.35, C - 0.85, 0.72, tall * 0.8, darker(col, 0.12), moss);
  rock(k, C + 0.75, C - 0.7, 0.6, tall * 0.62, darker(col, 0.1), moss);
  rock(k, C - 0.95, C - 0.15, 0.52, tall * 0.6, col, moss);
  rock(k, C + 0.05, C - 0.42, 0.95, tall, col, moss);
  rock(k, C + 1.0, C + 0.02, 0.46, tall * 0.42, lighter(col, 0.05), moss);
}

const LINKS: Record<LinkKind, (k: OKit, up: boolean, glow: string, locked: boolean) => void> = {
  cave(k, up, glow) {
    const col: RGB = up ? [98, 92, 104] : [126, 118, 108];
    crag(k, col, 2.0, !up);
    // the mouth in a face of rock, framed by timber
    const y = C + 0.52;
    k.face([[C - 0.78, y, 0], [C + 0.78, y, 0], [C + 0.7, y, 1.35], [C + 0.2, y, 1.72], [C - 0.45, y, 1.62], [C - 0.74, y, 1.1]], (w, h) => (k.fill('M-1 -1L9 -1L9 9L-1 9Z', css(col)), k.worn(col, 0.45, 9)(w, h)));
    mouth(k, C, y + 0.01, 0.5, 1.2, glow, up);
    for (const s of [-1, 1]) k.branch([[C + s * 0.56, y + 0.06, 0], [C + s * 0.54, y + 0.06, 1.2]], 0.17, 0.14, WOOD);
    k.branch([[C - 0.74, y + 0.08, 1.16], [C + 0.74, y + 0.08, 1.22]], 0.19, 0.17, lighter(WOOD, 0.08));
    lamp(k, C + 0.64, y + 0.14, 0.62, 0.32, IRON, glow);
    for (const [x, r] of [[C - 0.98, 0.24], [C + 0.98, 0.2]] as const) rock(k, x, y + 0.2, r, r * 1.1, lighter(col, 0.05), !up);
    k.light(C, C + 0.9, 3.4, glow);
  },
  stairs(k, up, glow) {
    const y = C + 0.45;
    k.foot(C, C, 1.35, 0.45);
    k.box(C - 1.05, C - 0.85, C + 1.05, y, 0, 1.55, STONE, k.worn(STONE, 0.3, 8));
    k.box(C - 1.15, C - 0.95, C + 1.15, y + 0.1, 1.55, 1.72, lighter(STONE, 0.12));
    k.box(C - 0.7, C - 0.5, C + 0.7, y - 0.2, 1.72, 1.92, lighter(STONE, 0.05));
    mouth(k, C, y + 0.01, 0.52, 1.28, glow, up);
    archStones(k, C, y + 0.02, 0.52, 1.28, 0.16, lighter(STONE, 0.15));
    // direction carved over the arch
    k.south(C, y + 0.11, 1.56);
    k.emit(up ? 'M-.1 .03L0 .13L.1 .03L.05 .03L0 .08L-.05 .03Z' : 'M-.1 .13L0 .03L.1 .13L.05 .13L0 .08L-.05 .13Z', glow);
    for (const s of [-1, 1]) {
      k.lathe(C + s * 0.92, y + 0.34, [[0.17, 0], [0.17, 0.1], [0.12, 0.14], [0.11, 0.66], [0.17, 0.72], [0.17, 0.8]], lighter(STONE, 0.08));
      k.halo(C + s * 0.92, y + 0.34, 0.95, 0.4, glow, 0.5);
      k.live('flame', C + s * 0.92, y + 0.34, 0.8, 0.34, glow);
    }
    k.light(C, C + 0.9, 3.8, glow);
  },
  tree_lift(k, up, glow) {
    const leaf: RGB = [92, 150, 64];
    k.foot(C, C - 0.2, 1.3, 0.45);
    for (const a of [3.4, 4.3, 5.2, 2.6, 0, 1.6]) k.branch([[C + Math.cos(a) * 0.3, C - 0.35 + Math.sin(a) * 0.3, 0.6], [C + Math.cos(a) * 0.75, C - 0.35 + Math.sin(a) * 0.75, 0.2], [C + Math.cos(a) * 1.2, C - 0.35 + Math.sin(a) * 1.1, 0]], 0.34, 0.07, WOOD);
    k.lathe(C, C - 0.35, [[0.66, 0.05], [0.52, 0.5], [0.46, 1.6], [0.5, 2.6], [0.62, 3.1]], WOOD, { flutes: 9 });
    for (const [dx, dy, z, r] of [[-0.75, -0.4, 3.1, 0.6], [0.7, -0.75, 3.15, 0.6], [0, -0.35, 3.55, 0.8], [-0.35, 0.15, 3.15, 0.5], [0.6, 0, 3.1, 0.5]] as const) k.leaves(C + dx, C + dy, z, r, leaf, Math.round(150 * r), 0.085);
    // beam, ropes and a deck with rails; the rope runs over a wheel
    const y = C + 0.5;
    k.branch([[C, C - 0.2, 2.45], [C, y, 2.55], [C, y + 0.25, 2.55]], 0.2, 0.16, darker(WOOD, 0.1));
    const z = up ? 0.1 : 0.16;
    for (const [dx, dy] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.42], [0.5, 0.42]] as const) k.line(T(C, y + 0.1, 2.45), T(C + dx, y + dy, z + 0.62), 'rgba(214,190,140,.95)', 0.03);
    k.lathe(C, y, [[0.62, z - 0.08], [0.62, z + 0.06]], lighter(WOOD, 0.15), { top: lighter(WOOD, 0.35), bands: [[z, GOLD]] });
    for (let i = -2; i <= 2; i++) k.line(T(C + i * 0.2, y - 0.56, z + 0.07), T(C + i * 0.2, y + 0.56, z + 0.07), css(darker(WOOD, 0.3), 0.6), 0.014);
    for (const [dx, dy] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.42], [0.5, 0.42]] as const) k.branch([[C + dx, y + dy, z], [C + dx, y + dy, z + 0.62]], 0.08, 0.07, WOOD);
    k.line(T(C - 0.5, y - 0.3, z + 0.5), T(C + 0.5, y - 0.3, z + 0.5), css(lighter(WOOD, 0.2)), 0.045);
    k.line(T(C - 0.5, y - 0.3, z + 0.5), T(C - 0.5, y + 0.42, z + 0.5), css(lighter(WOOD, 0.2)), 0.045);
    k.line(T(C + 0.5, y - 0.3, z + 0.5), T(C + 0.5, y + 0.42, z + 0.5), css(lighter(WOOD, 0.1)), 0.045);
    k.up(C, y + 0.12, 2.5, 0.17);
    k.vol('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', BRONZE, -1, 1, 0.12);
    k.fill('M0 .35A.35 .35 0 1 0 0 -.35A.35 .35 0 1 0 0 .35Z', '#3a2616');
    for (const [dx, zz] of [[-0.62, 1.5], [0.66, 1.75]] as const) {
      k.line(T(C + dx, C + 0.1, zz + 1.1), T(C + dx, C + 0.1, zz + 0.2), 'rgba(80,60,40,.9)', 0.014);
      k.orb(C + dx, C + 0.1, zz + 0.12, 0.09, glow);
    }
    blossoms(k, C, C - 0.3, 3.2, 1.0, ['#fff2a8', '#ffc4e4'], 20, 0.045, 0.6);
    k.live('motes', C, y, 0.8, 0.9, glow);
    k.light(C, y, 3.4, glow);
  },
  crypt_door(k, up, glow) {
    const c: RGB = [118, 122, 136];
    const y = C + 0.42;
    k.foot(C, C, 1.35, 0.5);
    k.box(C - 1.1, C - 0.95, C + 1.1, y + 0.18, 0, 0.14, darker(c, 0.1));
    k.box(C - 0.92, C - 0.8, C + 0.92, y, 0.14, 1.5, c, k.worn(c, 0.4, 8));
    mouth(k, C, y + 0.01, 0.42, 1.12, glow, up, 0.14);
    // two slabs pushed open
    for (const s of [-1, 1]) k.face([[C + s * 0.44, y + 0.02, 0.14], [C + s * 0.62, y + 0.34, 0.14], [C + s * 0.62, y + 0.34, 1.18], [C + s * 0.44, y + 0.02, 1.26]], (w, h) => {
      k.fill('M-1 -1L9 -1L9 9L-1 9Z', css(darker(c, s > 0 ? 0.35 : 0.12)));
      k.ink(`M${w / 2} ${h * 0.2}L${w / 2} ${h * 0.85}M${w * 0.2} ${h * 0.62}L${w * 0.8} ${h * 0.62}`, css(lighter(c, 0.35)), 0.04);
    });
    for (const s of [-1, 1]) k.lathe(C + s * 0.82, y + 0.1, [[0.15, 0.14], [0.15, 0.24], [0.1, 0.3], [0.09, 1.3], [0.15, 1.4], [0.15, 1.5]], lighter(c, 0.1), { flutes: 5 });
    k.gable(C - 0.98, C - 0.85, C + 0.98, y + 0.14, 1.5, 0.62, 'y', 'slate', [78, 84, 106], 'stone', c, lighter(c, 0.1), 0.06);
    skull(k, C, y + 0.2, 1.72);
    for (const [dx, h] of [[-1.12, 0.3], [-0.98, 0.18], [1.08, 0.24]] as const) {
      k.lathe(C + dx, y + 0.42, [[0.06, 0], [0.055, h]], [226, 220, 200]);
      k.halo(C + dx, y + 0.42, h + 0.1, 0.24, glow, 0.6);
      k.live('flame', C + dx, y + 0.42, h, 0.16, glow);
    }
    k.live('motes', C, y + 0.4, 0.5, 0.7, glow);
    k.light(C, C + 0.9, 3.2, glow);
  },
  mountain_pass(k, up, glow) {
    const c: RGB = [124, 116, 114];
    crag(k, c, 2.5, false);
    const y = C + 0.55;
    k.box(C - 0.98, C - 0.3, C + 0.98, y, 0, 1.62, c, k.worn(c, 0.35, 8));
    mouth(k, C, y + 0.01, 0.62, 1.32, glow, up);
    // squared dwarf frame with bronze and runes
    k.box(C - 0.98, y, C - 0.64, y + 0.18, 0, 1.4, lighter(c, 0.08));
    k.box(C + 0.64, y, C + 0.98, y + 0.18, 0, 1.4, lighter(c, 0.08));
    k.box(C - 1.08, y - 0.05, C + 1.08, y + 0.24, 1.4, 1.74, lighter(c, 0.14), (w, h) => {
      k.worn(c, 0.3, 5)(w, h);
      k.ink(`M0 .03L${w} .03M0 ${h - 0.03}L${w} ${h - 0.03}`, css(BRONZE), 0.05, 'butt');
      if (w > 1) k.emit([0.4, 0.66, 0.92, 1.18, 1.44, 1.7].map((x, i) => (i % 2 ? `M${x} .1L${x} .25M${x} .24L${x + 0.08} .17` : `M${x - 0.05} .1L${x + 0.02} .25L${x + 0.08} .1`)).join(''), glow, 0.95, 0.022);
    });
    for (const s of [-1, 1]) {
      k.south(C + s * 0.81, y + 0.19, 0.5);
      k.vol('M-.1 0L.1 0L.1 .6L0 .7L-.1 .6Z', BRONZE, -0.1, 0.1, 0.012);
      k.emit('M0 .16L-.05 .32L0 .5L.05 .32Z', glow);
    }
    for (const s of [-1, 1]) {
      k.lathe(C + s * 1.1, y + 0.42, [[0.14, 0], [0.09, 0.12], [0.22, 0.42], [0.18, 0.42]], BRONZE, { top: [80, 34, 20] });
      k.halo(C + s * 1.1, y + 0.42, 0.6, 0.4, glow, 0.5);
      k.live('flame', C + s * 1.1, y + 0.42, 0.42, 0.36, glow);
    }
    k.light(C, C + 1, 3.8, glow);
  },
  portal(k, _up, glow, locked) {
    const c: RGB = [104, 98, 124];
    k.foot(C, C, 1.25, 0.45);
    k.lathe(C, C, [[1.2, 0], [1.2, 0.12], [0.95, 0.12], [0.95, 0.24]], c, { bands: [[0.18, GOLD]] });
    k.flat(0.245);
    k.g.save();
    k.emit(`M${C + 0.86} ${C}A.86 .86 0 1 0 ${C - 0.86} ${C}A.86 .86 0 1 0 ${C + 0.86} ${C}`, glow, 0.8, 0.03);
    k.g.restore();
    const z = 1.28;
    k.halo(C, C, z, 1.5, glow, locked ? 0.25 : 0.6);
    k.up(C, C, z);
    const disc = 'M0 .8A.62 .8 0 1 0 0 -.8A.62 .8 0 1 0 0 .8Z';
    k.fill(disc, '#171029');
    if (!locked) {
      k.emit(disc, glow, 0.45);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.283;
        let d = '';
        for (let j = 0; j < 14; j++) {
          const q = j / 13;
          d += `${j ? 'L' : 'M'}${(Math.cos(a + q * 4) * q * 0.56).toFixed(3)} ${(Math.sin(a + q * 4) * q * 0.72).toFixed(3)}`;
        }
        k.emit(d, '255,250,255', 0.55, 0.05);
      }
    } else k.ink('M-.4 -.5L.4 .5M-.4 .5L.4 -.5M-.58 0L.58 0', css(IRON), 0.07);
    // ring of set stones
    const n = 14;
    for (let i = 0; i < n; i++) {
      const p = (j: number, q: number): string => `${(Math.cos(((j - 0.5) / n) * 6.283) * 0.62 * q).toFixed(3)} ${(Math.sin(((j - 0.5) / n) * 6.283) * 0.8 * q).toFixed(3)}`;
      const s = i % 7 === 0 ? 1.42 : 1.3;
      k.vol(`M${p(i, 0.97)}L${p(i, s)}L${p(i + 1, s)}L${p(i + 1, 0.97)}Z`, lighter(c, 0.1 + k.r() * 0.22), -0.85, 0.85, 0.016);
      if (i % 2) {
        const a = (i / n) * 6.283;
        k.emit(`M${(Math.cos(a) * 0.7 - 0.03).toFixed(3)} ${(Math.sin(a) * 0.9).toFixed(3)}l.03 .05l.03 -.05l-.03 -.05Z`, glow, 1);
      }
    }
    k.mark(C, C, z + 1.1, 0.8);
    for (const s of [-1, 1]) k.crystal(C + s * 0.95, C + 0.3 * s + 0.1, 0.12, 0.62, locked ? [120, 120, 134] : [168, 130, 236], s * 0.08, 0, locked ? 0 : 0.6);
    if (!locked) k.live('swirl', C, C, z, 0.7, glow);
    k.light(C, C + 0.3, locked ? 2 : 4, glow);
  },
  dive(k, up, glow) {
    if (up) {
      // from below: a shaft of daylight over a ring of stones
      k.foot(C, C, 1.2, 0.3);
      for (let i = 0; i < 9; i++) {
        const a = 3.9 + (i / 9) * 6.283;
        if (Math.sin(a) + Math.cos(a) < 0.5) rock(k, C + Math.cos(a), C + Math.sin(a), 0.24, 0.2 + k.r() * 0.15, [146, 158, 160], false);
      }
      k.flat(0.01);
      const gr = k.g.createRadialGradient(C, C, 0, C, C, 1);
      gr.addColorStop(0, `rgba(${glow},.75)`);
      gr.addColorStop(1, `rgba(${glow},0)`);
      k.g.fillStyle = gr;
      k.g.fillRect(0, 0, 3, 3);
      k.live('ray', C, C, 0, 1.5, glow);
      k.live('bubbles', C, C, 0.1, 0.9, '220,250,255');
      // rope with floats going up
      k.branch([[C + 0.55, C - 0.45, 0], [C + 0.5, C - 0.4, 1.4], [C + 0.55, C - 0.45, 3]], 0.05, 0.04, [206, 180, 130]);
      for (const z of [0.6, 1.4, 2.2]) k.lathe(C + 0.52, C - 0.42, [[0.02, z], [0.1, z + 0.07], [0.1, z + 0.13], [0.02, z + 0.2]], [222, 92, 62]);
      for (let i = 0; i < 9; i++) {
        const a = 0.75 + (i / 9) * 6.283;
        if (Math.sin(a) + Math.cos(a) >= 0.5) rock(k, C + Math.cos(a), C + Math.sin(a), 0.22, 0.16 + k.r() * 0.12, [146, 158, 160], false);
      }
      k.light(C, C, 4.4, glow);
      return;
    }
    k.foot(C, C, 1.3, 0.3);
    const c: RGB = [140, 136, 130];
    const ring = (near: boolean): void => {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        if (Math.sin(a) + Math.cos(a) > 0 !== near) continue;
        rock(k, C + Math.cos(a) * 1.08, C + Math.sin(a) * 1.08, 0.26, 0.2 + k.r() * 0.16, lighter(c, k.r() * 0.15), true);
      }
    };
    ring(false);
    water(k, C, C, 0.06, 1.0, [22, 92, 150], glow);
    k.halo(C, C, 0.06, 0.8, glow, 0.4);
    k.lathe(C, C, [[0.5, 0.07], [0.36, 0.072]], [18, 60, 116], { top: [8, 24, 62] });
    k.live('bubbles', C, C, 0.08, 0.7, '220,250,255');
    // a jetty post with a diving bell sign and the rope that goes down
    k.branch([[C - 0.95, C + 0.35, 0], [C - 0.95, C + 0.35, 1.5], [C - 0.5, C + 0.15, 1.62]], 0.14, 0.1, WOOD);
    k.line(T(C - 0.52, C + 0.15, 1.6), T(C - 0.1, C, 0.08), 'rgba(222,196,146,.95)', 0.035);
    lamp(k, C - 0.95, C + 0.35, 1.5, 0.34, BRONZE, glow);
    ring(true);
    k.light(C, C, 3, glow);
  },
  vent(k, _up, glow) {
    k.foot(C, C, 1.2, 0.35);
    const c: RGB = [112, 120, 126];
    rock(k, C - 0.5, C - 0.75, 0.55, 1.25, darker(c, 0.1), true);
    rock(k, C + 0.55, C - 0.7, 0.5, 0.85, c, true);
    rock(k, C - 0.95, C + 0.05, 0.38, 0.6, c, true);
    // water pressing out of a split rock into a basin
    k.up(C - 0.1, C - 0.25, 0.1);
    k.vol('M-.42 0L-.3 .8L-.02 1.35L.3 .7L.44 0Z', c, -0.45, 0.45, 0.02);
    k.emit('M-.12 0L-.08 .62L.02 1.02L.1 .55L.15 0Z', glow, 0.9);
    k.fill('M-.04 .1L-.02 .6L.02 .8L.05 .5L.05 .1Z', 'rgba(255,255,255,.85)');
    water(k, C + 0.05, C + 0.3, 0.05, 0.82, [40, 120, 160], glow);
    for (const [x, y, r] of [[-0.7, 0.75, 0.22], [0, 1.08, 0.2], [0.65, 0.8, 0.26], [0.98, 0.25, 0.24]] as const) rock(k, C + x, C + y, r, r * 0.95, lighter(c, 0.1), true);
    k.live('jet', C, C - 0.1, 0.35, 0.6, '214,244,255');
    k.live('bubbles', C + 0.05, C + 0.35, 0.06, 0.5, '220,250,255');
    k.light(C, C + 0.2, 3, glow);
  },
  divine_gate(k, _up, glow, locked) {
    const c: RGB = [234, 228, 216];
    k.foot(C, C, 1.4, 0.35);
    k.lathe(C, C, [[1.4, 0], [1.4, 0.13], [1.15, 0.13], [1.15, 0.26], [0.92, 0.26], [0.92, 0.39]], c, { bands: [[0.33, GOLD], [0.07, GOLD]] });
    const z = 0.39;
    if (!locked) k.halo(C, C, 1.6, 1.8, glow, 0.6);
    // the veil hangs between two columns; wings and a sun carry the arch
    k.south(C, C, z);
    const d = arch(0.62, 2.1);
    if (locked) k.fill(d, 'rgba(70,72,96,.55)');
    else {
      const gr = k.g.createLinearGradient(0, 0, 0, 2.1);
      gr.addColorStop(0, `rgba(${glow},.95)`);
      gr.addColorStop(1, 'rgba(255,255,250,.75)');
      k.g.fillStyle = gr;
      k.g.fill(new Path2D(d));
      k.glow.fillStyle = `rgba(${glow},.9)`;
      k.glow.fill(new Path2D(d));
      k.hasGlow = true;
      for (let i = 0; i < 7; i++) k.emit(`M${-0.5 + i * 0.165} .05Q${-0.42 + i * 0.165} 1 ${-0.5 + i * 0.165} 1.75`, '255,255,255', 0.5, 0.03);
    }
    for (const s of [-1, 1]) k.lathe(C + s * 0.78, C, [[0.24, z], [0.24, z + 0.12], [0.16, z + 0.18], [0.14, z + 1.7], [0.23, z + 1.8], [0.23, z + 1.92]], c, { flutes: 7, bands: [[z + 0.22, GOLD], [z + 1.66, GOLD]] });
    archStones(k, C, C + 0.06, 0.62, 2.1, 0.17, c, z);
    k.up(C, C + 0.1, z + 2.4);
    for (const s of [-1, 1]) {
      k.up(C, C + 0.1, z + 2.35, 1.5 * s, 1.5);
      k.vol('M.05 -.02C.2 .18 .42 .34 .72 .36C.66 .24 .62 .2 .56 .16C.54 .06 .48 .02 .42 0C.36 -.08 .3 -.1 .24 -.1Q.14 -.12 .05 -.1Z', s > 0 ? darker(GOLD, 0.12) : lighter(GOLD, 0.1), s > 0 ? 0 : 0.7, s > 0 ? 0.7 : 0, 0.014);
      k.ink('M.14 .02Q.36 .16 .62 .28M.2 -.04Q.38 .06 .54 .15', css(darker(GOLD, 0.45), 0.7), 0.014);
    }
    k.orb(C, C + 0.12, z + 2.42, 0.17, locked ? '170,170,186' : '255,236,160');
    if (!locked) {
      k.live('veil', C, C, z, 0.62, glow);
      k.live('motes', C, C, z + 1, 1.2, '255,244,200');
    }
    k.light(C, C + 0.4, locked ? 2 : 5, glow);
  },
};
const LINK_GLOW: Record<LinkKind, [string, string]> = {
  cave: ['255,186,96', '236,238,214'],
  stairs: ['255,176,90', '255,226,166'],
  tree_lift: ['206,250,140', '206,250,140'],
  crypt_door: ['120,236,206', '196,232,240'],
  mountain_pass: ['255,150,64', '255,150,64'],
  portal: ['190,130,255', '190,130,255'],
  dive: ['110,214,255', '196,240,255'],
  vent: ['130,226,255', '130,226,255'],
  divine_gate: ['255,226,140', '255,226,140'],
};
const LINK_TOP: Record<LinkKind, number> = { cave: 2.8, stairs: 2.6, tree_lift: 4.8, crypt_door: 3, mountain_pass: 3.4, portal: 2.9, dive: 3.4, vent: 2.2, divine_gate: 4 };

export function linkSprite(kind: LinkKind, up: boolean, locked: boolean): ObjectSprite | null {
  const glow = locked ? '150,154,176' : LINK_GLOW[kind][up ? 1 : 0];
  return objectSprite(`link_${kind}${up ? '_up' : ''}${locked ? '_locked' : ''}`, 3, 3, LINK_TOP[kind], (k) => {
    LINKS[kind](k, up, glow, locked);
    if (locked) {
      // a chain with a lock where the way in is
      const z = kind === 'divine_gate' ? 0.9 : kind === 'portal' ? 0.75 : 0.45;
      k.up(C, C + 0.85, z, 0.5);
      k.ink('M-1.1 .45Q0 -.1 1.1 .45', 'rgba(24,20,36,.95)', 0.17);
      k.g.setLineDash([0.13, 0.09]);
      k.ink('M-1.1 .45Q0 -.1 1.1 .45', '#aab0be', 0.1);
      k.g.setLineDash([]);
      k.ink('M-.13 .1L-.13 .26A.13 .13 0 0 0 .13 .26L.13 .1', '#c8ccd8', 0.075);
      k.vol('M-.25 -.32L.25 -.32L.25 .12L-.25 .12Z', GOLD, -0.25, 0.25, 0.04);
      k.fill('M0 .02A.07 .07 0 1 0 0 -.12A.07 .07 0 1 0 0 .02ZM-.03 -.08L.03 -.08L.045 -.22L-.045 -.22Z', '#2a2018');
    }
  });
}

// ---------------------------------------------------------------- shrines

interface GodLook {
  stone: RGB;
  gild: RGB;
  aura: string;
  fig: FigureLook;
  deco(k: OKit, front: boolean): void;
}
const pair = (k: OKit, front: boolean, f: (x: number, y: number) => void): void => {
  if (front) f(C + 0.95, C + 0.62);
  else f(C + 0.98, C - 0.75);
  if (front) f(C - 0.7, C + 1.0);
  else f(C - 0.98, C - 0.3);
};
const GOD_LOOK: Record<GodId, GodLook> = {
  solara: {
    stone: [226, 212, 180], gild: GOLD, aura: '255,214,96', fig: { body: 'dress', head: 'sun', hold: 'bowl' },
    deco: (k, front) => pair(k, front, (x, y) => {
      if (front) blossoms(k, x, y, 0.14, 0.32, ['#ffd23e', '#ffb020', '#fff0a0'], 12, 0.07, 0.6);
      else {
        k.lathe(x, y, [[0.12, 0], [0.08, 0.1], [0.07, 0.9], [0.2, 1.04], [0.18, 1.04]], GOLD);
        k.live('flame', x, y, 1.04, 0.34, '255,206,90');
        k.halo(x, y, 1.2, 0.5, '255,214,96', 0.5);
      }
    }),
  },
  thalor: {
    stone: [126, 160, 172], gild: [210, 226, 220], aura: '110,206,255', fig: { body: 'tail', head: 'crown', beard: true, hold: 'trident' },
    deco: (k, front) => pair(k, front, (x, y) => {
      if (front) k.leaves(x, y, 0.16, 0.2, [226, 112, 104], 26, 0.05, 0.8);
      else k.lathe(x, y, [[0.22, 0], [0.12, 0.2], [0.24, 0.55], [0.2, 0.55]], [176, 200, 204], { top: [60, 150, 200] });
    }),
  },
  sylvara: {
    stone: [134, 148, 108], gild: [226, 214, 130], aura: '190,255,120', fig: { body: 'dress', head: 'long', ears: true, hold: 'staff' },
    deco: (k, front) => {
      if (!front) {
        k.branch([[C - 0.6, C - 0.6, 0], [C - 1.05, C - 0.7, 1.2], [C - 0.6, C - 0.5, 2.5], [C + 0.05, C - 0.3, 2.85]], 0.24, 0.08, WOOD);
        k.branch([[C + 0.75, C - 0.75, 0], [C + 1.1, C - 0.6, 1.2], [C + 0.6, C - 0.5, 2.45], [C, C - 0.3, 2.8]], 0.24, 0.08, WOOD);
        for (const [a, z, r] of [[-0.75, 2.4, 0.42], [0.75, 2.35, 0.42], [0, 2.85, 0.5], [-0.4, 2.7, 0.4], [0.42, 2.7, 0.4]] as const) k.leaves(C + a, C - 0.4, z, r, [98, 160, 62], 60, 0.08);
      } else pair(k, true, (x, y) => (k.leaves(x, y, 0.1, 0.24, [92, 150, 60], 30, 0.06, 0.6), blossoms(k, x, y, 0.18, 0.24, ['#ffffff', '#ffc4e4', '#fff2a8'], 9, 0.05, 0.6)));
    },
  },
  durgrim: {
    stone: [120, 110, 104], gild: BRONZE, aura: '255,150,60', fig: { body: 'armor', head: 'helm', beard: true, hold: 'hammer' },
    deco: (k, front) => pair(k, front, (x, y) => {
      if (front) heap(k, x, y, 0, 0.26, [[206, 150, 70], [150, 146, 150], [214, 178, 84]], 14, 0.07);
      else {
        k.box(x - 0.2, y - 0.2, x + 0.2, y + 0.2, 0, 0.5, [106, 98, 94]);
        k.lathe(x, y, [[0.16, 0.5], [0.26, 0.76], [0.22, 0.76]], BRONZE, { top: [96, 40, 20] });
        k.live('flame', x, y, 0.76, 0.46, '255,150,60');
        k.halo(x, y, 1, 0.55, '255,150,60', 0.55);
      }
    }),
  },
  nyxara: {
    stone: [84, 80, 118], gild: [206, 210, 236], aura: '170,150,255', fig: { body: 'robe', head: 'moon', cape: true, hold: 'lantern' },
    deco: (k, front) => pair(k, front, (x, y) => {
      k.crystal(x, y, 0.13, front ? 0.42 : 1.1, [120, 104, 206], 0.05, 0, 0.6);
      k.crystal(x + 0.16, y + 0.1, 0.08, front ? 0.26 : 0.6, [150, 136, 230], 0.08, 0, 0.6);
    }),
  },
  vaelor: {
    stone: [112, 124, 142], gild: [196, 214, 230], aura: '140,216,255', fig: { body: 'armor', head: 'crown', wings: 'feather', hold: 'spear', cape: true },
    deco: (k, front) => pair(k, front, (x, y) => {
      if (front) return rock(k, x, y, 0.18, 0.26, [104, 112, 128], false);
      k.lathe(x, y, [[0.16, 0], [0.1, 0.12], [0.05, 1.9], [0.0, 2.2]], [152, 164, 182], { bands: [[0.5, GOLD], [1.1, GOLD]] });
      k.up(x, y, 1.75, 0.5);
      k.emit('M.06 .5L-.16 .02L.02 .04L-.1 -.42L.2 .12L.02 .1L.18 .5Z', '170,226,255');
      k.halo(x, y, 1.8, 0.5, '140,216,255', 0.5);
    }),
  },
  morrigan: {
    stone: [106, 106, 116], gild: [176, 176, 188], aura: '206,226,240', fig: { body: 'robe', head: 'hood', hold: 'lantern', wings: 'feather' },
    deco: (k, front) => pair(k, front, (x, y) => {
      for (const [a, b, h] of [[-0.14, 0.05, 0.3], [0.05, -0.1, 0.42], [0.14, 0.12, 0.2]] as const) {
        k.lathe(x + a, y + b, [[0.06, 0], [0.055, h]], [232, 226, 210]);
        k.halo(x + a, y + b, h + 0.08, 0.2, '255,226,160', 0.5);
        k.live('flame', x + a, y + b, h, 0.14, '255,220,150');
      }
    }),
  },
  ssethis: {
    stone: [176, 154, 104], gild: GOLD, aura: '196,240,90', fig: { body: 'tail', head: 'long', hold: 'bowl' },
    deco: (k, front) => pair(k, front, (x, y) => {
      if (front) {
        k.lathe(x, y, [[0.14, 0], [0.2, 0.16], [0.17, 0.3], [0.1, 0.36], [0.13, 0.4]], [78, 142, 104], { top: [150, 220, 70], bands: [[0.16, GOLD]] });
        k.live('steam', x, y, 0.42, 0.3, '196,240,90');
      } else {
        k.box(x - 0.2, y - 0.2, x + 0.2, y + 0.2, 0, 0.3, [176, 154, 104]);
        cobra(k, x, y, 0.36, 0.9, [96, 140, 66], '255,226,90');
      }
    }),
  },
};

export function shrineSprite(god: GodId | undefined): ObjectSprite | null {
  const G = GOD_LOOK[god ?? 'solara'];
  return objectSprite(`shrine_${god ?? 'any'}`, 3, 3, 3.8, (k) => {
    k.foot(C, C, 1.3, 0.4);
    G.deco(k, false);
    k.lathe(C, C, [[1.02, 0], [1.02, 0.12], [0.8, 0.12], [0.8, 0.24]], G.stone, { bands: [[0.18, G.gild]] });
    k.lathe(C, C, [[0.52, 0.24], [0.46, 0.34], [0.42, 0.74], [0.52, 0.82], [0.52, 0.92]], lighter(G.stone, 0.04), { bands: [[0.4, G.gild], [0.86, G.gild]] });
    k.halo(C, C, 1.9, 1.3, G.aura, 0.4);
    figure(k, C, C, 0.92, 1.75, mixRgb(G.stone, [240, 236, 228], 0.25), G.gild, G.fig, G.aura);
    // the offering bowl people stand at
    k.lathe(C + 0.5, C + 0.5, [[0.12, 0.12], [0.07, 0.2], [0.07, 0.42], [0.24, 0.6], [0.2, 0.6]], G.gild, { top: darker(G.gild, 0.6) });
    k.halo(C + 0.5, C + 0.5, 0.68, 0.36, G.aura, 0.7);
    k.live('flame', C + 0.5, C + 0.5, 0.6, 0.26, G.aura);
    G.deco(k, true);
    k.live('motes', C, C, 1.4, 1, G.aura);
    k.light(C, C + 0.3, 4, G.aura);
  });
}

/** Ground where a god tests people: rune circle with four standing stones in the god's colour. */
export function trialSprite(god: GodId | undefined): ObjectSprite | null {
  const G = GOD_LOOK[god ?? 'solara'];
  return objectSprite(`trial_${god ?? 'any'}`, 3, 3, 2, (k) => {
    const c = G.stone;
    k.lathe(C, C, [[1.35, 0], [1.35, 0.07]], c, { top: lighter(c, 0.1) });
    k.flat(0.075);
    const ring = (r: number): string => `M${C + r} ${C}A${r} ${r} 0 1 0 ${C - r} ${C}A${r} ${r} 0 1 0 ${C + r} ${C}`;
    k.emit(ring(1.15), G.aura, 0.9, 0.035);
    k.emit(ring(0.72), G.aura, 0.9, 0.028);
    let d = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      const p = (b: number, r: number): string => `${(C + Math.cos(a + b) * r).toFixed(3)} ${(C + Math.sin(a + b) * r).toFixed(3)}`;
      d += i % 2 ? `M${p(-0.08, 0.82)}L${p(0, 1.05)}L${p(0.08, 0.82)}` : `M${p(0, 0.82)}L${p(0, 1.05)}M${p(0, 0.94)}L${p(0.1, 0.88)}`;
    }
    for (let i = 0; i < 4; i++) d += `M${C + Math.cos(i * 1.571 + 0.785) * 0.7} ${C + Math.sin(i * 1.571 + 0.785) * 0.7}L${C + Math.cos(i * 1.571 + 2.356) * 0.7} ${C + Math.sin(i * 1.571 + 2.356) * 0.7}`;
    k.emit(d, G.aura, 0.9, 0.026);
    for (const [dx, dy, h] of [[-0.98, -0.98, 1.35], [1.0, -0.95, 1.15], [-0.95, 1.0, 1.15], [1.0, 1.0, 0.75]] as const) {
      k.foot(C + dx, C + dy, 0.24, 0.35);
      k.up(C + dx, C + dy, 0);
      k.vol(`M-.2 0L-.17 ${h * 0.8}L-.02 ${h}L.15 ${h * 0.86}L.2 0Q0 -.06 -.2 0Z`, darker(c, 0.1), -0.2, 0.2, 0.02);
      k.emit(`M0 ${h * 0.3}L0 ${h * 0.72}M-.07 ${h * 0.6}L0 ${h * 0.72}L.07 ${h * 0.6}M-.06 ${h * 0.42}L.06 ${h * 0.42}`, G.aura, 1, 0.026);
      k.mark(C + dx, C + dy, h, 0.2);
    }
    k.live('motes', C, C, 0.5, 1.1, G.aura);
    k.light(C, C, 3.2, G.aura);
  });
}

/** Cleansing altar, open to everybody. */
export function altarSprite(): ObjectSprite | null {
  return objectSprite('altar', 3, 3, 2.4, (k) => {
    const c: RGB = [214, 208, 196];
    const glow = '200,240,255';
    k.foot(C, C, 1.25, 0.35);
    k.lathe(C, C, [[1.2, 0], [1.2, 0.1], [0.98, 0.1], [0.98, 0.2]], c, { bands: [[0.15, GOLD]] });
    for (const [dx, dy] of [[0.7, -0.7], [-0.7, 0.7]] as const) {
      k.lathe(C + dx, C + dy, [[0.15, 0.2], [0.1, 0.28], [0.09, 1.3], [0.16, 1.38], [0.16, 1.46]], c, { flutes: 5 });
      k.orb(C + dx, C + dy, 1.62, 0.12, glow);
    }
    k.lathe(C, C, [[0.3, 0.2], [0.2, 0.34], [0.2, 0.6], [0.62, 0.92], [0.62, 1.02], [0.54, 1.02]], lighter(c, 0.05), { bands: [[0.97, GOLD], [0.42, GOLD]] });
    water(k, C, C, 1.0, 0.52, [90, 180, 226], glow);
    k.halo(C, C, 1.1, 0.8, glow, 0.6);
    k.live('drip', C, C, 1.02, 0.4, glow);
    k.live('motes', C, C, 1.3, 0.8, glow);
    k.light(C, C, 3.4, glow);
  });
}

const FALLEN: Record<FallenGodId, { stone: RGB; glow: string; sign: string }> = {
  morvath: { stone: [108, 84, 96], glow: '255,70,110', sign: 'M0 -.42L-.4 .02Q-.42 .36 -.16 .36Q-.02 .34 0 .2Q.02 .34 .16 .36Q.42 .36 .4 .02Z' },
  ishkara: { stone: [98, 78, 70], glow: '255,130,40', sign: 'M0 -.42Q-.4 -.34 -.3 0Q-.24 .14 -.14 .16Q-.16 .34 .04 .46Q0 .28 .14 .16Q.36 0 .28 -.24Q.2 -.4 0 -.42Z' },
  belthas: { stone: [92, 100, 112], glow: '150,200,220', sign: 'M.4 0A.4 .4 0 1 0 0 .4A.32 .32 0 0 0 0 -.24A.2 .2 0 0 0 0 .16A.1 .1 0 0 0 0 -.02A.24 .24 0 0 1 0 .3A.3 .3 0 0 1 .4 0Z' },
};
/** Seal of a fallen god: a great disc in a claw of stone; broken = cracked open and leaking. */
export function sealSprite(who: FallenGodId, whole: boolean): ObjectSprite | null {
  const F = FALLEN[who];
  return objectSprite(`seal_${who}${whole ? '' : '_broken'}`, 3, 3, 3, (k) => {
    const c = F.stone;
    const gild: RGB = whole ? GOLD : [116, 100, 80];
    const glow = whole ? '255,236,170' : F.glow;
    k.foot(C, C, 1.3, 0.5);
    k.lathe(C, C, [[1.18, 0], [1.18, 0.14], [0.92, 0.14], [0.92, 0.28]], c, { bands: [[0.21, gild]] });
    if (!whole) {
      k.flat(0.285);
      k.emit(`M${C} ${C}l.3 .3l.05 .3l.3 .1M${C} ${C}l-.25 .35l-.35 .05M${C} ${C}l.4 -.2l.25 .05M${C} ${C}l-.3 -.3l-.2 -.3`, F.glow, 0.95, 0.045);
    }
    // claws around the disc
    const claw = (dx: number, dy: number): void => k.branch([[C + dx, C + dy, 0.2], [C + dx * 1.22, C + dy * 1.22, 1.0], [C + dx * 1.05, C + dy * 1.05, 1.8], [C + dx * 0.55, C + dy * 0.55, 2.35]], 0.3, 0.04, darker(c, 0.12));
    claw(0.62, -0.62);
    claw(-0.62, 0.62);
    claw(-0.55, -0.55);
    k.halo(C, C, 1.35, 1.3, glow, whole ? 0.45 : 0.6);
    k.up(C, C, 1.35, 1);
    const disc = 'M0 .72A.72 .72 0 1 0 0 -.72A.72 .72 0 1 0 0 .72Z';
    k.vol(disc, mixRgb(c, [230, 226, 220], whole ? 0.45 : 0.12), -0.72, 0.72, 0.03);
    k.ink('M0 .6A.6 .6 0 1 0 0 -.6A.6 .6 0 1 0 0 .6', css(gild), 0.07);
    k.g.save();
    k.glow.save();
    for (const g of [k.g, k.glow]) g.scale(0.95, 0.95);
    k.emit(F.sign, glow, whole ? 0.95 : 0.6);
    k.g.restore();
    k.glow.restore();
    if (!whole) {
      const crack = 'M-.2 .72L-.08 .34L-.24 .06L.06 -.2L-.06 -.44L.14 -.72M-.24 .06L-.7 .14M.06 -.2L.62 -.06';
      k.ink(crack, '#0e0a16', 0.09);
      k.emit(crack, F.glow, 1, 0.032);
      heap(k, C + 0.55, C + 0.75, 0.05, 0.3, [c, darker(c, 0.2)], 10, 0.08);
    }
    k.mark(C, C, 2.1, 0.72);
    k.live(whole ? 'motes' : 'steam', C, C, whole ? 1.4 : 1.9, whole ? 1 : 0.7, glow);
    k.light(C, C + 0.3, whole ? 3.4 : 3, glow);
  });
}

