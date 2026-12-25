/**
 * Street furniture of the civilizations (shared/decor.ts): one picture per kind, style, direction and variant. (x, y) of the picture is
 * the north-west corner of the footprint. Pictures are painted once (objectKit.ts objectSprite); null = not painted yet this frame.
 */
import { DECOR, type DecorKind } from '../../../../shared/decor';
import type { ArchStyle } from '../../../../shared/races';
import { css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';
import { DLOOK, GOLD, IRON, T, blossoms, block, heap, lamp, skin, statueLook, statueScale, torus, water, type DecorLook } from './decorLooks';
import type { V3 } from './exteriorKit';
import { rock, skull } from './landmarks';
import { MONUMENTS } from './monuments';
import { figure, objectSprite, type OKit, type ObjectSprite } from './objectKit';

type Rot = 0 | 1;
type Draw = (k: OKit, L: DecorLook, s: ArchStyle, v: number, rot: Rot, mask: number) => void;

const WALL_H = 1.45;
const A = 0.24;
const B = 0.76;

/** Burning or shining at a point: fire where there is air for it. */
function fireAt(k: OKit, L: DecorLook, x: number, y: number, z: number, s: number): void {
  if (L.fire) k.live('flame', x, y, z, s, L.glow);
  else {
    k.halo(x, y, z + s * 0.35, s * 1.3, L.glow, 0.75);
    k.live('motes', x, y, z, s, L.glow);
  }
}

// ---------------------------------------------------------------- walls

/** What stands on top of a wall, every half tile. */
function topper(k: OKit, s: ArchStyle, L: DecorLook, x: number, y: number, z: number, i: number): void {
  const c = L.stone;
  switch (s) {
    case 'human':
      block(k, x - 0.15, y - 0.15, x + 0.15, y + 0.15, z, z + 0.28, skin(k, L), lighter(c, 0.2));
      break;
    case 'dwarfhall':
      k.lathe(x, y, [[0.2, z], [0.2, z + 0.12], [0.12, z + 0.3]], c, { bands: [[z + 0.13, L.metal]] });
      break;
    case 'dragonstone': {
      const t: V3 = [x - 0.06, y - 0.06, z + 0.46];
      k.poly([[x + 0.15, y + 0.15, z], [x + 0.15, y - 0.15, z], t], css(darker(c, 0.42)));
      k.poly([[x - 0.15, y + 0.15, z], [x + 0.15, y + 0.15, z], t], css(lighter(c, 0.1)));
      break;
    }
    case 'treehouse':
      k.leaves(x, y, z + 0.1, 0.24, L.leaf, 26, 0.07);
      if (i % 2) blossoms(k, x, y, z + 0.16, 0.16, L.bloom, 3, 0.03);
      break;
    case 'burrow':
      if (i % 2) k.branch([[x, y, z - 0.1], [x + 0.03, y, z + 0.2], [x, y, z + 0.5]], 0.13, 0.02, L.wood);
      else k.cyl(x, y, 0.1, z, z + 0.22, L.metal, { top: [40, 30, 28], bands: [[z + 0.16, darker(L.metal, 0.4)]] });
      break;
    case 'crystal':
      k.crystal(x, y, 0.1 + (i % 2) * 0.03, 0.4 + (i % 2) * 0.16, L.leaf, 0, 0, 0.6, z);
      break;
    case 'crypt':
      if (i % 2) skull(k, x, y, z);
      else {
        k.line(T(x, y, z), T(x, y, z + 0.42), css(L.metal), 0.035);
        k.line(T(x, y, z + 0.36), T(x, y, z + 0.52), css(lighter(L.metal, 0.4)), 0.016);
      }
      break;
    case 'gothic':
      k.lathe(x, y, [[0.13, z], [0.13, z + 0.08], [0.07, z + 0.14], [0.004, z + 0.56]], c);
      break;
    case 'infernal':
      k.branch([[x, y, z], [x + 0.1, y - 0.02, z + 0.22], [x - 0.02, y + 0.05, z + 0.5]], 0.17, 0.02, darker(c, 0.1));
      break;
    case 'serpent':
      k.lathe(x, y, [[0.17, z], [0.17, z + 0.08], [0.1, z + 0.12], [0.13, z + 0.22], [0.06, z + 0.32], [0.01, z + 0.42]], i % 2 ? L.trim : c, { bands: [[z + 0.12, GOLD]] });
      break;
    case 'coral':
      if (i % 2) k.lathe(x, y, [[0.15, z], [0.17, z + 0.1], [0.1, z + 0.2], [0.03, z + 0.24]], [240, 232, 226]);
      else for (const [dx, dy, h] of [[-0.09, 0, 0.32], [0.05, -0.07, 0.42], [0.06, 0.08, 0.26]] as const) k.branch([[x, y, z], [x + dx * 0.6, y + dy, z + h * 0.6], [x + dx * 1.4, y + dy * 1.4, z + h]], 0.09, 0.05, L.leaf);
      break;
    case 'divine':
      k.lathe(x, y, [[0.1, z], [0.07, z + 0.06], [0.12, z + 0.16], [0.05, z + 0.26], [0.02, z + 0.3]], i % 2 ? GOLD : c);
      break;
  }
}

/** Corner and gate tower, r = half width. */
function tower(k: OKit, s: ArchStyle, L: DecorLook, x: number, y: number, r: number, h: number, lit = true): void {
  const c = L.stone;
  const win = (z: number): void => {
    if (!lit) return;
    for (const p of ['south', 'east'] as const) {
      if (p === 'south') k.south(x, y + r + 0.004, z);
      else k.east(x + r + 0.004, y, z);
      k.fill('M-.1 0L.1 0L.1 .24Q.1 .34 0 .38Q-.1 .34 -.1 .24Z', css(darker(c, 0.7)));
      k.emit('M-.07 .03L.07 .03L.07 .23Q.07 .31 0 .34Q-.07 .31 -.07 .23Z', L.glow, p === 'south' ? 0.95 : 0.8);
      k.ink('M0 .03L0 .33M-.07 .17L.07 .17', css(darker(c, 0.7)), 0.018);
    }
  };
  const sq = (r1: number, z0: number, z1: number, col = c): void => block(k, x - r1, y - r1, x + r1, y + r1, z0, z1, skin(k, L, col), lighter(col, 0.18));
  switch (s) {
    case 'treehouse':
      k.lathe(x, y, [[r * 1.15, 0], [r * 0.82, 0.3], [r * 0.7, h * 0.6], [r * 0.95, h]], L.wood);
      for (const a of [0.4, 1.5, 2.6]) k.branch([[x, y, 0.4], [x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9, 0.12], [x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35, 0]], 0.16, 0.05, L.wood);
      k.up(x + r * 0.6, y + r * 0.6, h * 0.45);
      if (lit) k.emit('M-.09 0Q-.11 .24 0 .3Q.11 .24 .09 0Z', L.glow, 0.95);
      for (const [dx, dy, z, q] of [[-0.2, -0.2, 0.2, 0.42], [0.25, -0.22, 0.24, 0.38], [-0.24, 0.22, 0.22, 0.38], [0.1, 0.1, 0.42, 0.46]] as const) k.leaves(x + dx, y + dy, h + z, q, L.leaf, 60, 0.075);
      blossoms(k, x, y, h + 0.35, 0.4, L.bloom, 9, 0.035);
      return;
    case 'burrow':
      sq(r * 0.86, 0, h * 0.72);
      sq(r * 1.02, h * 0.72, h, mixRgb(c, L.metal, 0.4));
      win(h * 0.76);
      k.cone(x, y, r * 1.45, h, h + 0.55, L.metal);
      k.line(T(x + 0.12, y, h + 0.3), T(x + 0.12, y, h + 0.78), css(darker(L.metal, 0.3)), 0.07);
      k.orb(x + 0.16, y + 0.04, h + 0.8, 0.07, L.glow);
      return;
    case 'crystal':
      sq(r * 0.92, 0, h * 0.5);
      k.crystal(x - r * 0.5, y + r * 0.1, r * 0.4, h * 0.62, mixRgb(L.leaf, L.cloth, 0.4), -0.1, 0, 0.6, h * 0.5);
      k.crystal(x, y - r * 0.1, r * 0.72, h * 0.95, L.leaf, 0, 0, 0.7, h * 0.5);
      k.crystal(x + r * 0.45, y + r * 0.4, r * 0.36, h * 0.5, lighter(L.leaf, 0.2), 0.12, 0.06, 0.7, h * 0.5);
      return;
    case 'crypt':
      sq(r * 0.95, 0, h * 0.82);
      win(h * 0.4);
      k.box(x - r * 1.08, y - r * 1.08, x + r * 1.08, y + r * 1.08, h * 0.82, h * 0.9, lighter(c, 0.08));
      k.lathe(x, y, [[r * 0.9, h * 0.9], [r * 0.84, h * 0.9 + 0.2], [r * 0.6, h * 0.9 + 0.42], [r * 0.24, h * 0.9 + 0.54], [0.05, h * 0.9 + 0.6], [0.02, h * 0.9 + 0.86]], L.trim);
      return;
    case 'gothic':
      sq(r * 0.9, 0, h * 0.95);
      win(h * 0.42);
      k.box(x - r, y - r, x + r, y + r, h * 0.95, h, lighter(c, 0.1));
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1]] as const) k.lathe(x + dx * r * 0.85, y + dy * r * 0.85, [[0.09, h], [0.07, h + 0.16], [0.004, h + 0.5]], c);
      k.cone(x, y, r * 1.1, h, h + 1.25, L.trim);
      k.line(T(x, y, h + 1.2), T(x, y, h + 1.42), css(L.cloth2), 0.03);
      k.lathe(x + r * 0.85, y + r * 0.85, [[0.09, h], [0.07, h + 0.16], [0.004, h + 0.5]], c);
      return;
    case 'infernal':
      sq(r * 0.95, 0, h * 0.86);
      k.box(x - r * 1.05, y - r * 1.05, x + r * 1.05, y + r * 1.05, h * 0.86, h * 0.94, L.trim);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.branch([[x + dx * r * 0.8, y + dy * r * 0.8, h * 0.94], [x + dx * r * 1.25, y + dy * r * 1.25, h * 0.94 + 0.35], [x + dx * r * 0.45, y + dy * r * 0.45, h * 0.94 + 0.85]], 0.2, 0.02, darker(c, 0.05));
      if (lit) k.live('flame', x, y, h * 0.95, 0.55, L.glow);
      return;
    case 'serpent':
      sq(r * 0.95, 0, h * 0.86);
      win(h * 0.2);
      k.box(x - r * 1.05, y - r * 1.05, x + r * 1.05, y + r * 1.05, h * 0.86, h * 0.95, L.trim);
      k.lathe(x, y, [[r * 0.8, h * 0.95], [r * 0.95, h * 0.95 + 0.22], [r * 0.72, h * 0.95 + 0.5], [r * 0.25, h * 0.95 + 0.7], [0.03, h * 0.95 + 0.95]], GOLD, { flutes: 7 });
      return;
    case 'coral':
      k.lathe(x, y, [[r * 1.02, 0], [r * 0.9, 0.18], [r * 0.82, h * 0.8], [r, h * 0.9], [r, h]], c, { flutes: 6 });
      k.up(x + r * 0.62, y + r * 0.62, h * 0.4);
      if (lit) k.emit('M0 0A.12 .12 0 1 0 .001 0Z', L.glow, 0.95);
      // a spiral shell for a roof
      k.lathe(x, y, [[r * 1.12, h], [r * 0.96, h + 0.2], [r * 0.9, h + 0.22], [r * 0.7, h + 0.42], [r * 0.64, h + 0.44], [r * 0.42, h + 0.64], [r * 0.36, h + 0.66], [0.02, h + 1]], mixRgb(L.leaf, [250, 226, 214], 0.55), { bands: [[h + 0.21, L.leaf], [h + 0.43, L.leaf], [h + 0.65, L.leaf]] });
      return;
    case 'divine':
      k.lathe(x, y, [[r, 0], [r, 0.14], [r * 0.84, 0.2], [r * 0.76, h * 0.82], [r * 0.9, h * 0.88], [r, h * 0.9], [r, h]], c, { flutes: 8, bands: [[0.2, GOLD], [h * 0.86, GOLD]] });
      k.lathe(x, y, [[r * 0.82, h], [r * 0.8, h + 0.14], [r * 0.6, h + 0.36], [r * 0.2, h + 0.5], [0.03, h + 0.54]], GOLD);
      k.orb(x, y, h + 0.68, 0.09, L.glow);
      return;
    case 'dwarfhall':
      sq(r, 0, h * 0.84);
      win(h * 0.4);
      k.box(x - r * 1.12, y - r * 1.12, x + r * 1.12, y + r * 1.12, h * 0.84, h * 0.93, L.metal);
      sq(r * 0.96, h * 0.93, h + 0.1);
      k.lathe(x, y, [[r * 0.7, h + 0.1], [r * 0.5, h + 0.2], [r * 0.72, h + 0.36]], L.metal, { top: [60, 34, 26] });
      if (lit) k.live('flame', x, y, h + 0.34, 0.46, L.glow);
      return;
    case 'dragonstone':
      sq(r * 0.95, 0, h * 0.9);
      win(h * 0.42);
      k.box(x - r * 1.08, y - r * 1.08, x + r * 1.08, y + r * 1.08, h * 0.9, h, darker(c, 0.1));
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1]] as const) k.branch([[x + dx * r * 0.85, y + dy * r * 0.85, h], [x + dx * r * 1.2, y + dy * r * 1.2, h + 0.32], [x + dx * r, y + dy * r, h + 0.66]], 0.17, 0.02, [226, 208, 176]);
      k.lathe(x, y, [[r * 0.4, h], [r * 0.7, h + 0.22]], GOLD, { top: [70, 30, 20] });
      if (lit) k.live('flame', x, y, h + 0.2, 0.5, L.glow);
      k.branch([[x + r * 0.85, y + r * 0.85, h], [x + r * 1.2, y + r * 1.2, h + 0.32], [x + r, y + r, h + 0.66]], 0.17, 0.02, [226, 208, 176]);
      return;
    default:
      sq(r * 0.96, 0, h * 0.88);
      win(h * 0.42);
      k.box(x - r * 1.06, y - r * 1.06, x + r * 1.06, y + r * 1.06, h * 0.88, h * 0.95, L.trim);
      for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [1, -1], [-1, 1], [1, 0], [0, 1], [1, 1]] as const) block(k, x + dx * r * 0.84 - 0.1, y + dy * r * 0.84 - 0.1, x + dx * r * 0.84 + 0.1, y + dy * r * 0.84 + 0.1, h * 0.95, h * 0.95 + 0.24, skin(k, L), lighter(c, 0.25));
      k.line(T(x, y, h * 0.95), T(x, y, h + 0.95), css(L.wood), 0.04);
      k.flag(x, y, h + 0.6, h + 0.92, L.cloth);
  }
}

const wall: Draw = (k, L, s, v, _r, mask) => {
  const tex = skin(k, L);
  const top = lighter(L.stone, 0.14);
  const ew = (mask & 10) !== 0 || mask === 0;
  const ns = (mask & 5) !== 0;
  const pts: [number, number][] = [];
  if (mask & 1) block(k, A, 0, B, A, 0, WALL_H, tex, top);
  block(k, mask & 8 ? 0 : A, A, mask & 2 ? 1 : B, B, 0, WALL_H, tex, top);
  if (mask & 4) block(k, A, B, B, 1, 0, WALL_H, tex, top);
  // walkway line
  k.poly([[mask & 8 ? 0 : A, 0.4, WALL_H + 0.002], [mask & 2 ? 1 : B, 0.4, WALL_H + 0.002], [mask & 2 ? 1 : B, 0.6, WALL_H + 0.002], [mask & 8 ? 0 : A, 0.6, WALL_H + 0.002]], css(darker(top, 0.12)));
  if (ew) for (const x of [0.25, 0.75]) if ((x < 0.5 ? mask & 8 : mask & 2) || !ns) pts.push([x, 0.5]);
  if (ns) for (const y of [0.25, 0.75]) if ((y < 0.5 ? mask & 1 : mask & 4) || !ew) pts.push([0.5, y]);
  if (ew && ns) pts.push([0.5, 0.5]);
  pts.sort((p, q) => p[0] + p[1] - q[0] - q[1]);
  for (const [x, y] of pts) topper(k, s, L, x, y, WALL_H, Math.round((x + y) * 4) % 4 === 1 ? 0 : 1);
  if (v === 2 && s !== 'treehouse') {
    // a banner now and then
    if (ew) k.south(0.5, B + 0.01, 0);
    else k.east(B + 0.01, 0.5, 0);
    k.cloth(0, 1.32, 0.34, 0.82, L.cloth, L.cloth2, s === 'burrow' || s === 'crypt' ? 'torn' : 'point');
    k.g.save();
    k.g.translate(0, 0.98);
    k.g.scale(0.22, 0.22);
    k.fill(L.mark, css(L.cloth2));
    k.g.restore();
  }
};

/** Long face at depth `d` across the way: list of (u along, z). The first two points must be its lowest edge from low u to high u. */
function longFace(k: OKit, rot: Rot, d: number, pts: readonly [number, number][], paint: (w: number, h: number) => void): void {
  if (rot === 0) k.face(pts.map(([u, z]): V3 => [u, d, z]), paint);
  else {
    const [a, b, ...rest] = pts;
    k.face([b, a, ...rest.reverse()].map(([u, z]): V3 => [d, u, z]), paint);
  }
}

const gate: Draw = (k, L, s, _v, rot) => {
  const P = (u: number, d: number): [number, number] => (rot ? [d, u] : [u, d]);
  const H = 2.5;
  tower(k, s, L, ...P(0.5, 0.5), 0.46, H);
  // street under the arch
  k.flat(0.003);
  k.g.fillStyle = 'rgba(16,14,34,0.28)';
  if (rot) k.g.fillRect(0.1, 0.95, 0.85, 3.1);
  else k.g.fillRect(0.95, 0.1, 3.1, 0.85);
  const zs = 1.35;
  const zt = 2.72;
  const organic = s === 'treehouse' || s === 'coral' || s === 'infernal' || s === 'burrow';
  if (organic) {
    const col = s === 'coral' ? L.leaf : s === 'infernal' ? L.stone : L.wood;
    for (const [d, w] of [[0.3, 0.26], [0.72, 0.34]] as const) {
      const at = (u: number, z: number): V3 => T(...P(u, d), z);
      k.branch([at(0.85, 0.7), at(1.15, 1.6), at(1.8, 2.25), at(2.5, 2.5), at(3.2, 2.25), at(3.85, 1.6), at(4.15, 0.7)], w, w, col);
      k.branch([at(0.9, 1.5), at(1.5, 2.35), at(2.5, 2.85), at(3.5, 2.35), at(4.1, 1.5)], w * 0.8, w * 0.8, lighter(col, 0.08));
    }
    if (s === 'treehouse') {
      for (const [u, z, q] of [[1.2, 2.15, 0.34], [3.8, 2.15, 0.34], [1.8, 2.7, 0.4], [3.2, 2.7, 0.4], [2.5, 2.95, 0.46]] as const) k.leaves(...P(u, 0.5), z, q, L.leaf, 56, 0.075);
      blossoms(k, ...P(2.5, 0.6), 2.85, 0.9, L.bloom, 22, 0.04, 0.4);
    } else if (s === 'coral') {
      for (const u of [1.4, 1.9, 2.5, 3.1, 3.6]) {
        const z = 2.95 - Math.abs(u - 2.5) * 0.5;
        for (const q of [-0.14, 0.02, 0.16]) k.branch([T(...P(u, 0.6), z - 0.1), T(...P(u + q, 0.6), z + 0.2), T(...P(u + q * 1.8, 0.6), z + 0.42)], 0.11, 0.07, q > 0 ? [240, 170, 90] : L.leaf);
      }
    } else if (s === 'infernal') {
      for (const u of [1.35, 2, 3, 3.65]) k.branch([T(...P(u, 0.65), 2.85 - Math.abs(u - 2.5) * 0.45), T(...P(u + (u - 2.5) * 0.12, 0.65), 3.1), T(...P(u + (u - 2.5) * 0.02, 0.65), 3.5 - Math.abs(u - 2.5) * 0.3)], 0.17, 0.02, darker(L.stone, 0.05));
    } else {
      for (const [u, z, r] of [[1.7, 2.75, 0.24], [2.35, 3, 0.3], [3.15, 2.78, 0.26]] as const) {
        k.up(...P(u, 0.8), z, r);
        k.vol(gearPath(9), L.metal, -1, 1, 0.08);
        k.fill('M0 .34A.34 .34 0 1 0 0 -.34A.34 .34 0 1 0 0 .34Z', css(darker(L.metal, 0.6)));
      }
    }
  } else {
    const arch: [number, number][] = [];
    const point = s === 'gothic' || s === 'crypt' || s === 'serpent';
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const u = 1.02 + t * 2.96;
      const q = Math.abs(t - 0.5) * 2;
      arch.push([u, zs + (point ? 0.86 * (1 - q ** 1.6) : s === 'dwarfhall' ? Math.min(0.62, (1 - q) * 1.9) : 0.74 * Math.sqrt(1 - q * q))]);
    }
    const peak = s === 'gothic' || s === 'divine' || s === 'dragonstone' ? 0.42 : 0;
    const out: [number, number][] = [[0.94, zs], [1.0, zs], ...arch, [4.0, zs], [4.06, zs], [4.06, zt], [2.5, zt + peak], [0.94, zt]];
    longFace(k, rot, 0.8, out, (w, h) => {
      skin(k, L)(w, h);
      // voussoirs round the opening
      k.g.save();
      if (rot) {
        k.g.translate(w, 0);
        k.g.scale(-1, 1);
      }
      const d = `M${arch.map(([u, z]) => `${(u - 0.94).toFixed(3)} ${(z - zs).toFixed(3)}`).join('L')}`;
      k.ink(d, css(darker(L.trim, 0.3)), 0.3, 'butt');
      k.ink(d, css(L.metal === IRON || s === 'crypt' || s === 'gothic' ? lighter(L.trim, 0.14) : L.metal), 0.2, 'butt');
      k.g.setLineDash([0.018, 0.2]);
      k.ink(d, css(darker(L.trim, 0.55)), 0.24, 'butt');
      k.g.setLineDash([]);
      k.g.restore();
    });
    // top of the passage
    const ridge = (a: [number, number], b: [number, number]): void => k.poly([T(...P(a[0], 0.8), a[1]), T(...P(b[0], 0.8), b[1]), T(...P(b[0], 0.2), b[1]), T(...P(a[0], 0.2), a[1])], css(lighter(L.stone, 0.18)));
    ridge([0.94, zt], [2.5, zt + peak]);
    ridge([2.5, zt + peak], [4.06, zt]);
    for (const u of rot ? [1.25, 1.75, 2.25, 2.75, 3.25, 3.75] : [1.25, 1.75, 2.25, 2.75, 3.25, 3.75]) topper(k, s, L, ...P(u, 0.62), zt + peak * (1 - Math.abs(u - 2.5) / 1.56), Math.round(u * 2) % 2);
  }
  // emblem over the way and lamps at both sides
  k.up(...P(2.5, 0.86), organic ? 2.62 : 2.42, 0.62);
  if (!organic) k.vol('M0 .56A.56 .56 0 1 0 0 -.56A.56 .56 0 1 0 0 .56Z', L.cloth, -0.5, 0.5, 0.05);
  else k.fill('M0 .5A.5 .5 0 1 0 0 -.5A.5 .5 0 1 0 0 .5Z', css(darker(L.stone, 0.6), 0.75));
  k.g.save();
  k.g.scale(0.82, 0.82);
  k.fill(L.mark, css(organic ? lighter(L.cloth2, 0.1) : L.cloth2));
  k.g.restore();
  if (organic) k.emit(L.mark, L.glow, 0.25);
  tower(k, s, L, ...P(4.5, 0.5), 0.46, H);
  for (const u of [1.22, 3.78]) lamp(k, ...P(u, 0.92), 1.02, 0.26, L.metal, L.glow);
  k.light(...P(1.22, 1.1), 2.6, L.glow);
  k.light(...P(3.78, 1.1), 2.6, L.glow);
};

export function gearPath(n: number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283;
    const p = (b: number, q: number): string => `${(Math.cos(a + b) * q).toFixed(3)} ${(Math.sin(a + b) * q).toFixed(3)}`;
    const w = 3.14 / n;
    d += `${i ? 'L' : 'M'}${p(-w * 0.9, 0.78)}L${p(-w * 0.45, 1)}L${p(w * 0.45, 1)}L${p(w * 0.9, 0.78)}`;
  }
  return `${d}Z`;
}

const arch: Draw = (k, L, s, _v, rot) => {
  const P = (u: number, d = 0.5): [number, number] => (rot ? [d, u] : [u, d]);
  const at = (u: number, z: number, d = 0.5): V3 => T(...P(u, d), z);
  const bow = (w: number, col: RGB, up = 0): void => k.branch([at(0.42, 0), at(0.4, 0.9), at(0.75, 1.75 + up), at(1.5, 2.2 + up), at(2.25, 1.75 + up), at(2.6, 0.9), at(2.58, 0)], w, w, col);
  k.foot(...P(0.45), 0.3);
  k.foot(...P(2.55), 0.3);
  switch (s) {
    case 'treehouse':
      bow(0.24, darker(L.wood, 0.12), 0.08);
      bow(0.17, L.wood, -0.05);
      for (const [u, z, q] of [[0.5, 1.4, 0.24], [0.9, 1.98, 0.3], [1.5, 2.3, 0.36], [2.1, 1.98, 0.3], [2.5, 1.4, 0.24]] as const) k.leaves(...P(u), z, q, L.leaf, 40, 0.07);
      blossoms(k, ...P(1.5), 2.1, 0.95, L.bloom, 20, 0.04, 0.4);
      break;
    case 'coral':
      bow(0.25, L.leaf);
      for (const u of [0.42, 0.7, 1.1, 1.5, 1.9, 2.3, 2.58]) {
        const z = 2.2 - Math.abs(u - 1.5) ** 2 * 1.05;
        for (const q of [-0.12, 0.1]) k.branch([at(u, z - 0.05), at(u + q, z + 0.2), at(u + q * 2 + (u - 1.5) * 0.1, z + 0.38)], 0.1, 0.06, q > 0 ? [246, 190, 104] : mixRgb(L.leaf, [220, 120, 200], 0.4));
      }
      break;
    case 'divine': {
      // a great marble ring standing in the street
      for (const u of [0.45, 2.55]) k.lathe(...P(u), [[0.3, 0], [0.3, 0.12], [0.22, 0.18], [0.18, 0.4]], L.stone, { bands: [[0.18, GOLD]] });
      k.branch([at(0.5, 0.3), at(0.32, 1.1), at(0.72, 1.95), at(1.5, 2.3), at(2.28, 1.95), at(2.68, 1.1), at(2.5, 0.3)], 0.27, 0.27, L.stone);
      k.branch([at(0.52, 0.4, 0.62), at(0.36, 1.1, 0.62), at(0.74, 1.93, 0.62), at(1.5, 2.27, 0.62), at(2.26, 1.93, 0.62), at(2.64, 1.1, 0.62), at(2.48, 0.4, 0.62)], 0.07, 0.07, GOLD);
      for (const u of [0.6, 1.05, 1.5, 1.95, 2.4]) k.orb(...P(u, 0.6), 2.46 - Math.abs(u - 1.5) ** 2 * 0.86, 0.05, L.glow);
      break;
    }
    case 'serpent':
      for (const m of [-1, 1]) {
        const u = (q: number): number => 1.5 + m * q;
        k.lathe(...P(u(1.05)), [[0.3, 0], [0.3, 0.2], [0.24, 0.24]], L.stone, { bands: [[0.2, GOLD]] });
        k.branch([at(u(1.25), 0.25), at(u(0.85), 0.45), at(u(1.2), 0.8), at(u(0.9), 1.4), at(u(0.75), 1.95), at(u(0.25), 2.12)], 0.24, 0.17, L.trim);
        k.up(...P(u(0.24)), 2.12, 0.36 * -m, 0.36);
        k.vol('M-.5 .3Q0 .6 .5 .22L.8 0Q.5 -.2 .1 -.2Q-.3 -.3 -.5 -.1Z', L.trim, -0.5, 0.8, 0.05);
        k.emit('M.3 .16A.08 .08 0 1 0 .3 0A.08 .08 0 1 0 .3 .16Z', L.glow);
      }
      k.orb(...P(1.5), 2.32, 0.11, L.glow);
      break;
    case 'dragonstone':
      for (const m of [-1, 1]) {
        const u = (q: number): number => 1.5 + m * q;
        block(k, ...boxAt(P(u(1.05)), 0.24), 0, 0.5, skin(k, L), lighter(L.stone, 0.2));
        k.branch([at(u(1.05), 0.45), at(u(1.3), 1.2), at(u(0.85), 2), at(u(0.06), 2.3)], 0.3, 0.05, [230, 214, 184]);
        for (const [q, z] of [[1.22, 0.85], [1.24, 1.3], [1.05, 1.72]]) k.branch([at(u(q), z), at(u(q + 0.22), z + 0.12), at(u(q + 0.3), z + 0.32)], 0.1, 0.01, [214, 190, 150]);
      }
      break;
    case 'crypt':
      for (const m of [-1, 1]) {
        const u = (q: number): number => 1.5 + m * q;
        k.branch([at(u(1.05), 0), at(u(1.25), 0.9), at(u(0.9), 1.75), at(u(0.1), 2.1)], 0.2, 0.09, [222, 214, 192]);
        k.branch([at(u(1.05), 0, 0.72), at(u(1.12), 0.9, 0.72), at(u(0.75), 1.6, 0.72), at(u(0.1), 1.9, 0.72)], 0.13, 0.06, [200, 192, 172]);
      }
      skull(k, ...P(1.5, 0.6), 2);
      break;
    case 'infernal':
      for (const m of [-1, 1]) {
        const u = (q: number): number => 1.5 + m * q;
        block(k, ...boxAt(P(u(1.05)), 0.22), 0, 0.7, skin(k, L), lighter(L.stone, 0.12));
        k.branch([at(u(1.05), 0.65), at(u(1.35), 1.4), at(u(0.9), 2.1), at(u(0.35), 2.05)], 0.3, 0.03, darker(L.stone, 0.05));
        k.live('flame', ...P(u(1.05), 0.6), 0.72, 0.26, L.glow);
      }
      break;
    case 'burrow':
      k.branch([at(0.45, 0), at(0.47, 1), at(0.42, 1.95)], 0.15, 0.13, L.wood);
      k.branch([at(2.55, 0), at(2.5, 1), at(2.58, 2.05)], 0.15, 0.13, L.wood);
      k.cyl(...P(1.5), 0.01, 1.9, 1.91, L.metal);
      k.branch([at(0.25, 1.86), at(1.5, 1.98), at(2.8, 1.9)], 0.2, 0.17, L.metal);
      for (const [u, r] of [[1.05, 0.2], [1.55, 0.28], [2.05, 0.19]] as const) {
        k.up(...P(u, 0.62), 2.1, r);
        k.vol(gearPath(8), lighter(L.metal, 0.08), -1, 1, 0.09);
        k.fill('M0 .3A.3 .3 0 1 0 0 -.3A.3 .3 0 1 0 0 .3Z', css(darker(L.metal, 0.6)));
      }
      break;
    default: {
      const h = 1.85;
      for (const u of [0.45, 2.55]) {
        block(k, ...boxAt(P(u), 0.23), 0, h, skin(k, L), lighter(L.stone, 0.2));
        if (s === 'crystal') k.crystal(...P(u), 0.15, 0.7, L.leaf, 0, 0, 0.65, h);
        else topper(k, s, L, ...P(u), h, 0);
      }
      const pts: [number, number][] = [[0.62, 1.25], [0.7, 1.25]];
      for (let i = 1; i < 10; i++) {
        const q = Math.abs(i / 10 - 0.5) * 2;
        pts.push([0.7 + i * 0.16, 1.25 + 0.42 * (s === 'gothic' ? 1 - q ** 1.5 : Math.sqrt(1 - q * q))]);
      }
      pts.push([2.3, 1.25], [2.38, 1.25], [2.38, 1.95], [1.5, 2.22], [0.62, 1.95]);
      longFace(k, rot, 0.68, pts, skin(k, L));
      const lid = (a: number, za: number, b: number, zb: number): void => k.poly([at(a, za, 0.68), at(b, zb, 0.68), at(b, zb, 0.32), at(a, za, 0.32)], css(lighter(L.stone, 0.24)));
      lid(0.62, 1.95, 1.5, 2.22);
      lid(1.5, 2.22, 2.38, 1.95);
      k.up(...P(1.5, 0.74), 1.9, 0.3);
      k.fill(L.mark, css(L.metal === IRON ? L.cloth : lighter(L.metal, 0.1)));
    }
  }
  if (s !== 'divine' && s !== 'serpent') lamp(k, ...P(1.5, 0.6), s === 'human' || s === 'dwarfhall' || s === 'gothic' || s === 'crystal' ? 1.22 : 1.5, 0.3, L.metal, L.glow);
  k.light(...P(1.5, 0.7), 2.4, L.glow);
};
const boxAt = ([x, y]: [number, number], r: number): [number, number, number, number] => [x - r, y - r, x + r, y + r];

const rail: Draw = (k, L, s, _v, rot) => {
  const at = (u: number, z: number): V3 => (rot ? [0.95, 1 - u, z] : [u, 0.95, z]);
  const xy = (u: number): [number, number] => [at(u, 0)[0], at(u, 0)[1]];
  const wood = s === 'human' || s === 'treehouse' || s === 'burrow' || s === 'dragonstone';
  const col = wood ? L.wood : s === 'divine' || s === 'coral' || s === 'serpent' ? L.stone : L.metal;
  if (s === 'gothic' || s === 'crypt' || s === 'infernal') {
    for (let i = 0; i < 6; i++) {
      const u = (i + 0.5) / 6;
      k.line(at(u, 0), at(u, 0.52), css(col), 0.03);
      k.line(at(u, 0.5), at(u, 0.64), css(s === 'infernal' ? [214, 92, 50] : lighter(col, 0.35)), 0.018);
    }
    for (const z of [0.12, 0.46]) k.line(at(0, z), at(1, z), css(lighter(col, 0.12)), 0.035);
    return;
  }
  if (s === 'divine' || s === 'coral' || s === 'serpent') {
    k.line(at(0, 0.03), at(1, 0.03), css(darker(col, 0.25)), 0.09);
    for (let i = 3; i >= 0; i--) k.lathe(...xy((i + 0.5) / 4), [[0.06, 0], [0.035, 0.08], [0.075, 0.2], [0.03, 0.36], [0.055, 0.44]], col);
    k.line(at(0, 0.48), at(1, 0.48), css(darker(col, 0.4)), 0.12);
    k.line(at(0, 0.5), at(1, 0.5), css(lighter(col, 0.2)), 0.08);
    if (s !== 'coral') k.line(at(0, 0.45), at(1, 0.45), css(GOLD), 0.02);
    return;
  }
  const post = (u: number): void => {
    if (s === 'crystal') k.crystal(...xy(u), 0.07, 0.72, L.leaf, 0, 0, 0.6);
    else k.lathe(...xy(u), [[0.07, 0], [0.06, 0.6], [0.075, 0.62], [0.02, 0.7]], col);
  };
  if (rot === 0) post(0.12);
  else post(0.88);
  if (s === 'treehouse') {
    for (const [z, d] of [[0.5, 0.1], [0.28, 0.08]]) k.branch([at(0, z), at(0.12, z + 0.02), at(0.5, z - d), at(0.88, z + 0.02), at(1, z)], 0.045, 0.045, [168, 142, 92]);
    k.leaves(...xy(0.88), 0.46, 0.1, L.leaf, 12, 0.05);
  } else {
    for (const z of [0.26, 0.5]) {
      k.line(at(0, z), at(1, z), css(darker(col, 0.4)), 0.07);
      k.line(at(0, z + 0.015), at(1, z + 0.015), css(lighter(col, 0.2)), 0.035);
    }
  }
  if (rot === 0) post(0.88);
  else post(0.12);
};

// ---------------------------------------------------------------- lights

const lampPost: Draw = (k, L, s) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.26);
  k.light(x, y, DECOR.lamp.light, L.glow);
  switch (s) {
    case 'treehouse':
      k.leaves(x - 0.05, y + 0.05, 0.05, 0.2, L.leaf, 22, 0.06, 0.45);
      k.branch([[x - 0.1, y + 0.1, 0], [x - 0.16, y + 0.12, 0.7], [x - 0.02, y, 1.5], [x + 0.18, y - 0.16, 1.62], [x + 0.26, y - 0.22, 1.42]], 0.13, 0.035, L.wood);
      k.branch([[x - 0.1, y + 0.1, 1.05], [x - 0.24, y + 0.22, 1.28], [x - 0.32, y + 0.3, 1.2]], 0.05, 0.02, L.wood);
      for (const [dx, z, q] of [[0.26, 1.12, 0.3], [-0.32, 1, 0.2]] as const) {
        k.halo(x + dx, y - dx * 0.85, z + q * 0.4, q * 1.7, L.glow, 0.6);
        k.up(x + dx, y - dx * 0.85, z, q);
        // a hanging blossom that holds the light
        k.vol('M0 1Q-.42 .8 -.44 .2Q-.3 .3 -.24 .02Q-.1 .22 0 -.06Q.1 .22 .24 .02Q.3 .3 .44 .2Q.42 .8 0 1Z', [214, 236, 160], -0.45, 0.45, 0.05, 0.2);
        k.emit('M0 .82Q-.28 .66 -.28 .26Q0 .1 .28 .26Q.28 .66 0 .82Z', L.glow, 0.9);
      }
      k.leaves(x + 0.02, y, 1.62, 0.16, L.leaf, 18, 0.06);
      break;
    case 'dwarfhall':
      block(k, x - 0.24, y - 0.24, x + 0.24, y + 0.24, 0, 0.16, skin(k, L), lighter(L.stone, 0.2));
      block(k, x - 0.16, y - 0.16, x + 0.16, y + 0.16, 0.16, 0.86, skin(k, L), L.stone);
      k.box(x - 0.23, y - 0.23, x + 0.23, y + 0.23, 0.86, 0.94, L.metal);
      k.halo(x, y, 1.15, 0.6, L.glow, 0.6);
      k.live('flame', x, y, 0.96, 0.36, L.glow);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.line(T(x + dx * 0.18, y + dy * 0.18, 0.94), T(x + dx * 0.16, y + dy * 0.16, 1.36), css(L.metal), 0.04);
      k.lathe(x, y, [[0.27, 1.36], [0.25, 1.42], [0.08, 1.56], [0.02, 1.62]], L.metal);
      break;
    case 'burrow':
      k.branch([[x, y, 0], [x + 0.03, y, 0.75], [x - 0.05, y, 1.3], [x + 0.14, y - 0.12, 1.55], [x + 0.28, y - 0.24, 1.42]], 0.09, 0.07, L.metal);
      for (const z of [0.3, 0.85]) k.lathe(x + (z > 0.5 ? 0.01 : 0.02), y, [[0.085, z], [0.085, z + 0.07]], darker(L.metal, 0.25));
      k.halo(x + 0.28, y - 0.24, 1.18, 0.5, L.glow, 0.7);
      k.up(x + 0.28, y - 0.24, 0.96, 0.44);
      // a jar of glowing mushrooms
      k.vol('M-.36 .08Q-.4 0 -.3 0L.3 0Q.4 0 .36 .08L.36 .7Q.36 .86 .2 .88L-.2 .88Q-.36 .86 -.36 .7Z', [150, 190, 160], -0.4, 0.4, 0.05, 0.3);
      k.emit('M-.26 .06L-.24 .34L-.34 .34Q-.3 .56 -.14 .56Q0 .54 .02 .34L-.08 .34L-.08 .06ZM.06 .06L.08 .22L0 .22Q.04 .4 .16 .4Q.3 .38 .3 .22L.2 .22L.2 .06Z', L.glow, 0.95);
      k.vol('M-.26 .86L.26 .86L.26 1.02L-.26 1.02Z', L.metal, -0.3, 0.3, 0.04);
      k.ink('M-.26 .2L-.28 .7', 'rgba(255,255,255,.7)', 0.05);
      break;
    case 'crystal':
      k.lathe(x, y, [[0.28, 0], [0.26, 0.12], [0.18, 0.2]], L.stone);
      k.halo(x, y, 0.9, 0.75, L.glow, 0.5);
      k.crystal(x - 0.12, y + 0.02, 0.07, 0.62, mixRgb(L.leaf, L.cloth, 0.55), -0.12, 0.04, 0.8, 0.16);
      k.crystal(x, y, 0.13, 1.35, L.leaf, 0.03, -0.03, 0.95, 0.16);
      k.crystal(x + 0.1, y + 0.12, 0.07, 0.5, lighter(L.leaf, 0.25), 0.1, 0.08, 0.9, 0.16);
      break;
    case 'dragonstone':
      k.lathe(x, y, [[0.24, 0], [0.22, 0.12], [0.1, 0.2], [0.075, 1.2], [0.11, 1.24]], L.stone, { bands: [[0.22, GOLD], [1.18, GOLD]] });
      for (const a of [2.6, -0.9, 0.8]) k.branch([[x, y, 1.22], [x + Math.cos(a) * 0.24, y + Math.sin(a) * 0.24, 1.32], [x + Math.cos(a) * 0.16, y + Math.sin(a) * 0.16, 1.66]], 0.08, 0.015, GOLD);
      k.orb(x, y, 1.44, 0.14, L.glow);
      k.live('flame', x, y, 1.5, 0.2, L.glow);
      break;
    case 'crypt':
      block(k, x - 0.24, y - 0.2, x + 0.24, y + 0.2, 0, 0.14, skin(k, L), lighter(L.stone, 0.2));
      block(k, x - 0.13, y - 0.13, x + 0.13, y + 0.13, 0.14, 0.62, skin(k, L), L.stone);
      k.box(x - 0.22, y - 0.22, x + 0.22, y + 0.22, 0.62, 0.7, lighter(L.stone, 0.1));
      k.halo(x, y, 0.92, 0.55, L.glow, 0.75);
      k.live('flame', x, y, 0.72, 0.32, L.glow);
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box(x + dx * 0.16 - 0.03, y + dy * 0.16 - 0.03, x + dx * 0.16 + 0.03, y + dy * 0.16 + 0.03, 0.7, 1.1, L.stone);
      k.hip(x - 0.18, y - 0.18, x + 0.18, y + 0.18, 1.1, 0.24, 'slate', L.trim, L.trim, 0.08);
      k.leaves(x - 0.12, y + 0.24, 0.03, 0.1, L.leaf, 12, 0.05, 0.5);
      break;
    case 'gothic':
      k.lathe(x, y, [[0.2, 0], [0.18, 0.1], [0.07, 0.16], [0.04, 0.3], [0.035, 1.45], [0.06, 1.48], [0.004, 1.78]], L.metal);
      for (const m of [-1, 1]) {
        k.branch([[x, y, 1.12], [x + m * 0.16, y - m * 0.16, 1.02], [x + m * 0.28, y - m * 0.28, 1.2], [x + m * 0.24, y - m * 0.24, 1.36]], 0.04, 0.03, L.metal);
        lamp(k, x + m * 0.25, y - m * 0.25, 0.92, 0.25, L.metal, L.glow);
      }
      lamp(k, x, y + 0.02, 1.42, 0.32, L.metal, L.glow);
      break;
    case 'infernal': {
      const f = (z: number): number => 0.2 - z * 0.055;
      k.box(x - 0.27, y - 0.27, x + 0.27, y + 0.27, 0, 0.12, L.trim);
      k.halo(x, y, 0.9, 0.8, L.glow, 0.35);
      const sideOf = (east: boolean): void => {
        const pts: V3[] = east ? [[x + f(0), y + f(0), 0.12], [x + f(0), y - f(0), 0.12], [x + f(1.6), y - f(1.6), 1.62], [x + f(1.6), y + f(1.6), 1.62]] : [[x - f(0), y + f(0), 0.12], [x + f(0), y + f(0), 0.12], [x + f(1.6), y + f(1.6), 1.62], [x - f(1.6), y + f(1.6), 1.62]];
        k.face(pts, (w, h) => {
          k.g.fillStyle = css(L.stone);
          k.g.fillRect(0, 0, w, h);
          k.worn(L.stone, 0.4, 6)(w, h);
          for (const [z, d] of [[0.22, 'M-.09 0L0 .11L.09 0L0 -.11Z'], [0.52, 'M-.08 .1L.08 .1M0 .1L0 -.1M-.07 -.02L.07 -.02'], [0.84, 'M-.08 -.1L0 .1L.08 -.1M-.05 -.02L.05 -.02'], [1.16, 'M0 .09A.07 .07 0 1 0 .001 .09M0 .02L0 -.13']] as const) {
            for (const q of [k.g, k.glow]) {
              q.save();
              q.translate(w / 2, z);
            }
            k.emit(d, L.glow, 0.35, 0.07);
            k.emit(d, '255,210,150', 1, 0.022);
            k.g.restore();
            k.glow.restore();
          }
        });
      };
      sideOf(true);
      sideOf(false);
      k.crystal(x, y, 0.12, 0.34, [226, 88, 60], 0, 0, 0.9, 1.6);
      break;
    }
    case 'serpent':
      k.lathe(x, y, [[0.25, 0], [0.25, 0.12], [0.13, 0.18], [0.11, 1.25], [0.17, 1.32], [0.17, 1.38]], L.stone, { flutes: 5, bands: [[0.18, GOLD], [1.32, GOLD]] });
      // a snake winding up the column
      for (let i = 0; i < 3; i++) {
        const z = 0.3 + i * 0.34;
        k.branch([[x - 0.15, y + 0.1, z], [x, y + 0.19, z + 0.04], [x + 0.14, y + 0.12, z + 0.12], [x + 0.15, y - 0.08, z + 0.22]], 0.09, 0.09, L.trim);
      }
      k.branch([[x - 0.14, y + 0.12, 1.32], [x - 0.02, y + 0.3, 1.42], [x + 0.06, y + 0.26, 1.62]], 0.08, 0.07, L.trim);
      k.up(x + 0.07, y + 0.26, 1.62, 0.2);
      k.vol('M-.4 0Q-.4 .5 .1 .5Q.6 .4 .7 .1Q.4 -.1 0 -.1Z', L.trim, -0.4, 0.7, 0.07);
      k.orb(x, y, 1.54, 0.13, L.glow);
      break;
    case 'coral':
      rock(k, x, y, 0.24, 0.16, [150, 160, 160], false);
      k.branch([[x, y, 0.05], [x - 0.06, y + 0.04, 0.6], [x + 0.04, y - 0.02, 1.15]], 0.15, 0.1, L.leaf);
      for (const [dx, z, h] of [[-0.3, 0.45, 0.5], [0.28, 0.6, 0.5], [-0.2, 0.85, 0.42]] as const) k.branch([[x, y, z], [x + dx * 0.7, y - dx * 0.7, z + h * 0.35], [x + dx, y - dx, z + h]], 0.085, 0.05, dxCol(dx, L));
      k.up(x + 0.04, y - 0.02, 1.12, 0.5);
      k.vol('M-.5 .2Q-.4 -.1 0 -.1Q.4 -.1 .5 .2Q.3 .1 0 .1Q-.3 .1 -.5 .2Z', [250, 226, 214], -0.5, 0.5, 0.03, 0.3);
      k.orb(x + 0.04, y - 0.02, 1.28, 0.13, L.glow);
      break;
    case 'divine':
      k.lathe(x, y, [[0.24, 0], [0.24, 0.1], [0.12, 0.16], [0.09, 1.1], [0.16, 1.18], [0.16, 1.22]], L.stone, { flutes: 6, bands: [[0.17, GOLD], [1.16, GOLD]] });
      k.orb(x, y, 1.58, 0.1, L.glow);
      k.up(x, y, 1.58);
      k.ink('M.24 0A.24 .24 0 1 0 -.24 0A.24 .24 0 1 0 .24 0', css(darker(GOLD, 0.4)), 0.06);
      k.ink('M.24 0A.24 .24 0 1 0 -.24 0A.24 .24 0 1 0 .24 0', css(lighter(GOLD, 0.2)), 0.035);
      k.ink('M0 -.24L0 -.34', css(GOLD), 0.05);
      break;
    default:
      k.lathe(x, y, [[0.19, 0], [0.17, 0.1], [0.07, 0.18], [0.045, 0.3], [0.04, 1.28], [0.075, 1.32]], L.metal);
      k.line(T(x - 0.16, y + 0.16, 1.14), T(x + 0.16, y - 0.16, 1.14), css(lighter(L.metal, 0.15)), 0.035);
      lamp(k, x, y, 1.32, 0.42, L.metal, L.glow);
  }
};
const dxCol = (d: number, L: DecorLook): RGB => (d > 0 ? [246, 184, 100] : mixRgb(L.leaf, [214, 110, 200], 0.5));

const brazier: Draw = (k, L, s) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.34);
  k.light(x, y, DECOR.brazier.light, L.glow);
  let z = 0.62;
  if (s === 'burrow') {
    k.cyl(x, y, 0.27, 0, 0.62, L.metal, { bands: [[0.14, darker(L.metal, 0.4)], [0.48, darker(L.metal, 0.4)]], top: [40, 26, 22] });
    k.up(x + 0.19, y + 0.19, 0.2);
    k.emit('M-.05 0L.05 0L.05 .1L-.05 .1ZM-.16 .06L-.1 .05L-.1 .13L-.16 .14ZM.1 .05L.16 .06L.16 .14L.1 .13Z', L.glow, 0.9);
  } else if (s === 'crystal' || s === 'coral' || s === 'divine' || s === 'treehouse') {
    const c = s === 'treehouse' ? L.wood : s === 'divine' ? GOLD : L.stone;
    k.lathe(x, y, [[0.24, 0], [0.2, 0.08], [0.09, 0.18], [0.09, 0.34], [0.33, 0.58], [0.35, 0.66], [0.28, 0.66]], c, { top: [255, 255, 236] });
    if (s === 'treehouse') blossoms(k, x, y, 0.66, 0.28, L.bloom, 7, 0.04, 0.5);
    if (s === 'crystal') for (const [dx, dy, h] of [[-0.12, 0, 0.4], [0.02, -0.06, 0.62], [0.12, 0.08, 0.36]] as const) k.crystal(x + dx, y + dy, 0.07, h, L.leaf, dx * 0.5, dy * 0.5, 1, 0.6);
    else k.orb(x, y, 0.82, 0.13, L.glow);
    z = 0.7;
  } else {
    const c = s === 'dragonstone' || s === 'serpent' ? GOLD : L.metal;
    for (const a of [2.5, -0.95, 0.785]) k.branch([[x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.42], [x + Math.cos(a) * 0.17, y + Math.sin(a) * 0.17, 0.2], [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 0]], 0.07, 0.05, c);
    k.lathe(x, y, [[0.1, 0.34], [0.3, 0.5], [0.34, 0.64], [0.28, 0.64]], c, { top: [70, 26, 16], bands: [[0.6, lighter(c, 0.25)]] });
    heap(k, x, y, 0.62, 0.2, [[60, 40, 38], [214, 86, 36], [120, 52, 34]], 12, 0.055);
    if (s === 'infernal' || s === 'crypt') skull(k, x + 0.2, y + 0.2, 0.36);
  }
  k.halo(x, y, z + 0.1, 0.55, L.glow, 0.6);
  fireAt(k, L, x, y, z, 0.62);
};

const banner: Draw = (k, L, s, v) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.22);
  const c = s === 'coral' || s === 'divine' ? L.stone : L.wood;
  if (s === 'crystal' || s === 'human' || s === 'burrow') rock(k, x, y, 0.2, 0.16, L.stone, false);
  else k.lathe(x, y, [[0.21, 0], [0.19, 0.12], [0.08, 0.18]], L.stone, { bands: [[0.12, L.metal]] });
  k.lathe(x, y, [[0.045, 0.1], [0.035, 2.5]], c);
  const g2 = css(darker(L.metal, 0.2));
  k.up(x, y, 0);
  k.ink('M-.36 2.3L.36 2.3', g2, 0.055);
  k.ink('M-.36 2.31L.36 2.31', css(lighter(L.metal, 0.3)), 0.02);
  const cut = s === 'burrow' || s === 'crypt' || s === 'infernal' ? 'torn' : s === 'dragonstone' || s === 'human' ? 'swallow' : s === 'coral' || s === 'treehouse' ? 'round' : 'point';
  const col = v % 2 ? L.cloth2 : L.cloth;
  const col2 = v % 2 ? L.cloth : L.cloth2;
  k.cloth(0, 2.3, 0.62, 1.5, col, col2, cut);
  k.g.save();
  k.g.translate(0, 1.68);
  k.g.scale(0.5, 0.5);
  k.fill(L.mark, css(col2));
  k.g.restore();
  if (s === 'dragonstone') k.branch([[x - 0.02, y, 2.44], [x + 0.14, y - 0.14, 2.62], [x + 0.06, y - 0.06, 2.82]], 0.08, 0.01, [230, 214, 184]);
  else if (s === 'crypt') skull(k, x, y, 2.42);
  else k.orb(x, y, 2.56, 0.07, s === 'human' ? '232,190,90' : L.glow);
  k.mark(x, y, 2.3, 0.45);
};

// ---------------------------------------------------------------- green things

const planter: Draw = (k, L, s, v) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.4);
  const soil: RGB = s === 'infernal' ? [60, 28, 30] : s === 'coral' ? [212, 196, 150] : [78, 56, 42];
  if (s === 'treehouse' || s === 'coral' || s === 'burrow' || s === 'crystal') {
    // a ring of stones, a stump, half a barrel
    if (s === 'burrow') k.cyl(x, y, 0.38, 0, 0.3, L.wood, { bands: [[0.08, L.metal], [0.24, L.metal]], top: soil });
    else k.lathe(x, y, [[0.42, 0], [0.43, 0.14], [0.38, 0.26], [0.32, 0.26]], s === 'treehouse' ? L.wood : L.stone, { top: soil });
  } else {
    block(k, x - 0.38, y - 0.38, x + 0.38, y + 0.38, 0, 0.26, skin(k, L), lighter(L.stone, 0.22));
    k.poly([[x - 0.3, y - 0.3, 0.262], [x + 0.3, y - 0.3, 0.262], [x + 0.3, y + 0.3, 0.262], [x - 0.3, y + 0.3, 0.262]], css(soil));
  }
  const z = 0.28;
  if (s === 'crystal') {
    for (const [dx, dy, h] of [[-0.18, -0.12, 0.4], [0.05, -0.18, 0.6], [0.2, 0, 0.36], [-0.12, 0.14, 0.3], [0.08, 0.16, 0.44]] as const) k.crystal(x + dx, y + dy, 0.075, h, dx * dy > 0 ? L.leaf : mixRgb(L.leaf, L.cloth, 0.6), dx * 0.4, dy * 0.4, 0.8, z - 0.03);
    k.light(x, y, 1.3, L.glow);
  } else if (s === 'coral') {
    for (const [dx, dy, h, c] of [[-0.18, -0.1, 0.5, 0], [0.06, -0.16, 0.62, 1], [0.2, 0.04, 0.42, 2], [-0.08, 0.14, 0.36, 1], [0.1, 0.2, 0.3, 0]] as const) {
      const col = ([L.leaf, [246, 184, 100], [206, 116, 208]] as RGB[])[c];
      for (const q of [-0.1, 0, 0.1]) k.branch([[x + dx, y + dy, z - 0.04], [x + dx + q * 0.6, y + dy - q * 0.4, z + h * 0.5], [x + dx + q * 1.3, y + dy - q, z + h * (1 - Math.abs(q))]], 0.07, 0.05, col);
    }
  } else if (s === 'burrow') {
    for (const [dx, dy, h, r] of [[-0.16, -0.1, 0.42, 0.17], [0.14, -0.12, 0.56, 0.2], [0.04, 0.16, 0.28, 0.14]] as const) mushroom(k, x + dx, y + dy, z - 0.04, h, r, v % 2 ? [206, 96, 60] : [96, 170, 150], v % 2 ? '' : L.glow);
  } else if (s === 'crypt') {
    for (const [dx, dy] of [[-0.18, 0.02], [0.02, -0.16], [0.18, -0.02], [0, 0.18]] as const) {
      k.branch([[x + dx, y + dy, z], [x + dx + 0.03, y + dy, z + 0.2], [x + dx - 0.02, y + dy, z + 0.4]], 0.025, 0.02, [96, 120, 104]);
      blossoms(k, x + dx - 0.02, y + dy, z + 0.43, 0.06, L.bloom, 4, 0.045, 0.8, L.glow);
    }
    skull(k, x + 0.2, y + 0.26, z - 0.02);
  } else {
    const col = s === 'infernal' ? L.leaf : L.leaf;
    k.leaves(x - 0.12, y - 0.1, z + 0.12, 0.22, col, 30, 0.07);
    k.leaves(x + 0.14, y - 0.06, z + 0.14, 0.2, col, 28, 0.07);
    k.leaves(x + 0.02, y + 0.14, z + 0.1, 0.24, col, 30, 0.07);
    if (s === 'infernal' || s === 'gothic') for (const [dx, q] of [[-0.2, 0.42], [0.22, 0.36], [0.02, 0.54]] as const) k.branch([[x + dx * 0.6, y, z], [x + dx, y - 0.03, z + q * 0.6], [x + dx * 0.8, y, z + q]], 0.035, 0.015, darker(L.wood, 0.2));
    blossoms(k, x, y + 0.02, z + 0.24, 0.32, s === 'human' ? [L.bloom[v % 3], '#ffffff'] : L.bloom, 15, 0.045, 0.62, s === 'infernal' ? L.glow : '');
  }
  k.tall = Math.max(k.tall, 0.7);
};

export function mushroom(k: OKit, x: number, y: number, z: number, h: number, r: number, cap: RGB, glow = ''): void {
  k.branch([[x, y, z], [x + 0.02, y, z + h * 0.5], [x, y, z + h]], r * 0.6, r * 0.42, [226, 212, 180]);
  if (glow) k.halo(x, y, z + h, r * 1.8, glow, 0.5);
  k.lathe(x, y, [[r * 0.5, z + h - r * 0.12], [r, z + h], [r * 0.86, z + h + r * 0.4], [r * 0.45, z + h + r * 0.68], [r * 0.08, z + h + r * 0.76]], cap);
  k.up(x, y, z + h, r);
  const d = 'M-.5 .3A.13 .1 0 1 0 -.24 .3A.13 .1 0 1 0 -.5 .3ZM.1 .16A.15 .1 0 1 0 .4 .16A.15 .1 0 1 0 .1 .16ZM-.08 .56A.1 .07 0 1 0 .12 .56A.1 .07 0 1 0 -.08 .56Z';
  if (glow) k.emit(d, glow, 0.9);
  else k.fill(d, 'rgba(255,240,214,.85)');
}

const tree: Draw = (k, L, s, v) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.5, 0.3);
  const crown = (z: number, r: number, col: RGB, n = 5): void => {
    const pts: [number, number, number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + 0.5 + v;
      pts.push([x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, z + ((i * 7) % 3) * r * 0.16, r * (0.62 + ((i * 5) % 3) * 0.06)]);
    }
    pts.push([x, y, z + r * 0.62, r * 0.76]);
    pts.sort((a, b) => a[0] + a[1] + a[2] * 1.4 - b[0] - b[1] - b[2] * 1.4);
    for (const [a, b, c, q] of pts) k.leaves(a, b, c, q, col, Math.round(110 * q), 0.085);
  };
  switch (s) {
    case 'burrow':
      mushroom(k, x + 0.24, y + 0.16, 0, 0.5, 0.2, [212, 128, 60], '');
      mushroom(k, x, y, 0, 1.55, 0.66, v % 2 ? [196, 84, 58] : [92, 158, 142], v % 2 ? '' : L.glow);
      mushroom(k, x - 0.2, y + 0.28, 0, 0.32, 0.15, [212, 128, 60], '');
      if (!(v % 2)) k.light(x, y, 1.8, L.glow);
      return;
    case 'crystal':
      k.branch([[x, y, 0], [x + 0.04, y, 0.6], [x - 0.02, y, 1.2]], 0.2, 0.12, L.trim);
      for (const [dx, dy, z, h, l] of [[-0.05, -0.1, 1, 0.9, 0], [-0.3, 0.1, 0.85, 0.75, -0.3], [0.26, -0.2, 0.9, 0.8, 0.3], [-0.14, 0.22, 0.7, 0.6, -0.12], [0.2, 0.16, 0.75, 0.7, 0.2]] as const) k.crystal(x + dx * 0.5, y + dy * 0.5, 0.13, h, l > 0 ? L.leaf : mixRgb(L.leaf, L.cloth, 0.55), l, -l * 0.6 + dy, 0.75, z);
      k.light(x, y, 1.8, L.glow);
      return;
    case 'coral':
      rock(k, x, y, 0.3, 0.16, [150, 160, 160], false);
      for (const [dx, dy, h, c] of [[-0.42, 0.3, 1.2, 0], [0.4, -0.34, 1.35, 1], [-0.12, -0.05, 1.7, 0], [0.2, 0.16, 1.25, 1], [-0.24, 0.42, 0.8, 0]] as const) {
        const col = v % 2 ? ([[206, 116, 208], [240, 150, 190]] as RGB[])[c] : ([L.leaf, [246, 170, 96]] as RGB[])[c];
        k.branch([[x, y, 0.1], [x + dx * 0.6, y + dy * 0.6, h * 0.5], [x + dx, y + dy, h]], 0.17, 0.09, col);
        for (const q of [-0.2, 0.2]) k.branch([[x + dx * 0.7, y + dy * 0.7, h * 0.6], [x + dx + q * 0.7, y + dy - q * 0.7, h * 0.75], [x + dx + q, y + dy - q, h * 1.02]], 0.09, 0.07, lighter(col, 0.08));
      }
      return;
    case 'crypt':
    case 'infernal': {
      const c = s === 'crypt' ? ([112, 104, 100] as RGB) : ([58, 40, 44] as RGB);
      for (const a of [0.2, 1.9, 3.6]) k.branch([[x, y, 0.3], [x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, 0.08], [x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42, 0]], 0.12, 0.03, c);
      k.branch([[x, y, 0], [x - 0.08, y + 0.05, 0.7], [x + 0.06, y - 0.05, 1.35], [x - 0.04, y, 2.05]], 0.27, 0.05, c);
      for (const [z, dx, h] of [[0.8, -0.5, 0.75], [1.05, 0.55, 0.7], [1.4, -0.36, 0.6], [1.6, 0.34, 0.5]] as const) {
        k.branch([[x, y, z], [x + dx * 0.55, y - dx * 0.55, z + h * 0.3], [x + dx, y - dx, z + h]], 0.1, 0.02, c);
        k.branch([[x + dx * 0.6, y - dx * 0.6, z + h * 0.4], [x + dx * 1.05, y - dx * 0.5, z + h * 0.45], [x + dx * 1.2, y - dx * 0.7, z + h * 0.7]], 0.045, 0.012, c);
        if (s === 'infernal') blossoms(k, x + dx, y - dx, z + h, 0.16, L.bloom, 5, 0.04, 0.9, L.glow);
        else if (dx > 0) lamp(k, x + dx * 0.9, y - dx * 0.9, z + h * 0.35, 0.22, L.metal, L.glow);
      }
      k.light(x, y, 1.6, L.glow);
      return;
    }
    case 'serpent':
      k.branch([[x, y, 0], [x + 0.08, y - 0.06, 0.8], [x - 0.02, y + 0.02, 1.7]], 0.2, 0.13, L.wood);
      for (let i = 0; i < 8; i++) k.lathe(x + 0.03 + Math.sin(i * 0.4) * 0.04, y - 0.02, [[0.115 - i * 0.004, 0.15 + i * 0.2], [0.09 - i * 0.004, 0.2 + i * 0.2]], lighter(L.wood, 0.1));
      for (const a of [3.9, 3, 4.8, 2.2, 5.6, 1.4, 0.2, 0.8]) {
        const [c, d] = [Math.cos(a), Math.sin(a)];
        k.branch([[x - 0.02, y + 0.02, 1.7], [x + c * 0.4, y + d * 0.4, 2.05], [x + c * 0.85, y + d * 0.85, 1.72]], 0.17, 0.02, c + d > 0 ? L.leaf : darker(L.leaf, 0.25));
      }
      heap(k, x - 0.02, y + 0.04, 1.6, 0.13, [[206, 132, 48], [178, 98, 40]], 8, 0.055);
      return;
    case 'dragonstone':
      k.branch([[x, y, 0], [x + 0.18, y - 0.12, 0.5], [x - 0.12, y + 0.08, 1.05], [x + 0.1, y - 0.06, 1.6]], 0.25, 0.09, L.wood);
      k.branch([[x + 0.02, y, 0.75], [x - 0.3, y + 0.28, 0.95], [x - 0.46, y + 0.42, 1.12]], 0.1, 0.04, L.wood);
      for (const [dx, dy, z, r] of [[0.1, -0.1, 1.72, 0.5], [-0.48, 0.42, 1.2, 0.36], [0.4, -0.36, 1.35, 0.34], [-0.1, 0.1, 2.02, 0.34]] as const) k.leaves(x + dx, y + dy, z, r, v % 2 ? [196, 92, 48] : L.leaf, Math.round(150 * r), 0.07, 0.5);
      return;
    case 'gothic':
      k.lathe(x, y, [[0.12, 0], [0.08, 0.3]], L.wood);
      // clipped cypress, dark roses climbing
      for (let i = 0; i < 6; i++) k.leaves(x, y, 0.42 + i * 0.34, 0.4 - i * 0.05, L.leaf, 46 - i * 4, 0.06, 0.85);
      k.leaves(x, y, 2.4, 0.1, L.leaf, 12, 0.05, 1.6);
      blossoms(k, x, y + 0.1, 0.9, 0.36, L.bloom, 12, 0.045, 1.3);
      return;
    case 'dwarfhall':
      // little daylight here: a tree of beaten bronze with ember fruit
      k.lathe(x, y, [[0.34, 0], [0.34, 0.14], [0.26, 0.2]], L.stone, { bands: [[0.14, L.metal]] });
      k.branch([[x, y, 0.15], [x + 0.04, y, 0.8], [x, y, 1.5]], 0.15, 0.08, L.metal);
      for (const [dx, z, h] of [[-0.46, 0.7, 0.6], [0.46, 0.85, 0.6], [-0.32, 1.15, 0.6], [0.3, 1.3, 0.55], [0, 1.4, 0.7]] as const) {
        k.branch([[x, y, z], [x + dx * 0.7, y - dx * 0.7, z + h * 0.4], [x + dx, y - dx, z + h]], 0.07, 0.03, L.metal);
        for (let i = 0; i < 5; i++) {
          k.up(x + dx * (0.5 + i * 0.13), y - dx * (0.5 + i * 0.13), z + h * (0.3 + i * 0.17), 0.13 * (i % 2 ? 1 : -1), 0.13);
          k.vol('M0 0Q.5 .5 1.1 .3Q.7 -.2 0 0Z', lighter(L.metal, 0.15), 0, 1, 0.06);
        }
        k.orb(x + dx, y - dx, z + h, 0.06, L.glow);
      }
      k.light(x, y, 1.8, L.glow);
      return;
    case 'divine':
      k.branch([[x, y, 0], [x - 0.06, y + 0.04, 0.6], [x + 0.03, y, 1.2]], 0.2, 0.13, [232, 220, 200]);
      crown(1.42, 0.62, v % 2 ? [236, 200, 110] : [240, 232, 214], 5);
      blossoms(k, x, y, 1.6, 0.6, L.bloom, 18, 0.045, 0.9, '');
      return;
    case 'treehouse':
      for (const a of [0.3, 1.8, 3.4]) k.branch([[x, y, 0.35], [x + Math.cos(a) * 0.22, y + Math.sin(a) * 0.22, 0.1], [x + Math.cos(a) * 0.46, y + Math.sin(a) * 0.46, 0]], 0.13, 0.03, L.wood);
      k.branch([[x, y, 0], [x + 0.07, y - 0.04, 0.6], [x - 0.02, y, 1.25]], 0.26, 0.16, L.wood);
      crown(1.45, 0.68, v % 2 ? [214, 150, 190] : L.leaf, 6);
      blossoms(k, x, y, 1.65, 0.62, L.bloom, v % 2 ? 30 : 12, 0.04, 0.9);
      return;
    default:
      block(k, x - 0.36, y - 0.36, x + 0.36, y + 0.36, 0, 0.14, skin(k, L), [92, 68, 48]);
      k.branch([[x, y, 0.1], [x + 0.03, y, 0.6], [x, y, 1.15]], 0.17, 0.12, L.wood);
      crown(1.35, 0.58, v % 2 ? [196, 140, 54] : L.leaf, 5);
  }
};

// ---------------------------------------------------------------- street things

const bench: Draw = (k, L, s, _v, rot) => {
  const at = (u: number, d: number, z: number): V3 => (rot ? [d, 1 - u, z] : [u, d, z]);
  const bx = (u0: number, u1: number, d0: number, d1: number, z0: number, z1: number, c: RGB): void => {
    const [a, b] = [at(u0, d0, 0), at(u1, d1, 0)];
    k.box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), z0, z1, c, k.worn(c));
  };
  k.foot(0.5, 0.5, 0.42, 0.3);
  const wood = s === 'human' || s === 'treehouse' || s === 'burrow' || s === 'gothic';
  const seat = wood ? L.wood : L.stone;
  if (wood) {
    for (const z of [0.42, 0.56]) bx(0.08, 0.92, 0.28, 0.33, z, z + 0.1, z > 0.5 ? lighter(seat, 0.08) : seat);
    for (const u of rot ? [0.86, 0.14] : [0.14, 0.86]) bx(u - 0.04, u + 0.04, 0.3, 0.7, 0, 0.26, L.metal === GOLD ? darker(L.wood, 0.3) : L.metal);
    for (const d of [0.36, 0.5, 0.64]) bx(0.06, 0.94, d, d + 0.11, 0.26, 0.32, lighter(seat, (d - 0.36) * 0.5));
    if (s === 'treehouse') blossoms(k, 0.5, 0.3, 0.6, 0.3, L.bloom, 6, 0.03, 0.4);
  } else {
    for (const u of rot ? [0.82, 0.18] : [0.18, 0.82]) bx(u - 0.1, u + 0.1, 0.34, 0.66, 0, 0.26, darker(seat, 0.15));
    bx(0.04, 0.96, 0.28, 0.74, 0.26, 0.36, lighter(seat, 0.06));
    const p = at(0.5, 0.745, 0.31);
    k.line(at(0.06, 0.745, 0.31), at(0.94, 0.745, 0.31), css(s === 'crypt' ? lighter(L.metal, 0.2) : L.metal), 0.03);
    if (s === 'crystal') k.crystal(p[0] - 0.4 * (1 - rot), p[1] - 0.3 - 0.3 * rot, 0.06, 0.32, L.leaf, 0, 0, 0.7, 0.3);
  }
};

const FOOD: Record<ArchStyle, RGB[][]> = {
  human: [[[206, 52, 44], [226, 142, 44], [132, 172, 60]], [[214, 164, 92], [190, 130, 70]]],
  treehouse: [[[146, 80, 170], [226, 120, 150], [120, 176, 70]], [[222, 186, 96], [236, 226, 190]]],
  dwarfhall: [[[206, 210, 218], [214, 148, 76], [120, 124, 134]], [[196, 140, 74], [226, 192, 120]]],
  burrow: [[[212, 128, 60], [96, 170, 150], [226, 212, 180]], [[152, 96, 62], [150, 150, 152]]],
  crystal: [[[120, 214, 230], [180, 130, 226], [222, 246, 250]], [[240, 160, 196], [150, 226, 190]]],
  dragonstone: [[[222, 178, 74], [190, 56, 40], [240, 210, 130]], [[196, 108, 60], [236, 160, 80]]],
  crypt: [[[222, 214, 192], [110, 200, 180], [90, 96, 120]], [[150, 120, 170], [200, 204, 196]]],
  gothic: [[[150, 24, 46], [210, 90, 100], [70, 50, 66]], [[196, 164, 110], [120, 30, 60]]],
  infernal: [[[226, 92, 40], [150, 40, 110], [240, 180, 90]], [[90, 50, 60], [210, 70, 50]]],
  serpent: [[[240, 180, 60], [180, 60, 130], [80, 160, 110]], [[214, 132, 48], [236, 214, 150]]],
  coral: [[[250, 222, 214], [240, 150, 130], [120, 200, 214]], [[206, 116, 208], [250, 200, 110]]],
  divine: [[[250, 240, 220], [230, 190, 90], [180, 214, 236]], [[240, 206, 214], [226, 196, 120]]],
};

const stall: Draw = (k, L, s, v, rot) => {
  // built along u (2 tiles), front at d = 1
  const at = (u: number, d: number, z: number): V3 => (rot ? [d, 2 - u, z] : [u, d, z]);
  const xy = (u: number, d: number): [number, number] => [at(u, d, 0)[0], at(u, d, 0)[1]];
  const bx = (u0: number, u1: number, d0: number, d1: number, z0: number, z1: number, c: RGB): void => {
    const [a, b] = [xy(u0, d0), xy(u1, d1)];
    k.box(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), z0, z1, c, k.worn(c, 0.3, 5));
  };
  k.flat(0.004);
  k.g.fillStyle = 'rgba(18,16,40,0.32)';
  k.g.fillRect(0.06, 0.1, rot ? 0.98 : 1.98, rot ? 1.98 : 0.98);
  const c1 = v % 2 ? L.cloth2 : L.cloth;
  const c2 = v % 2 ? L.cloth : lighter(L.cloth2, 0.1);
  const leg = s === 'divine' || s === 'coral' || s === 'crystal' ? L.stone : L.wood;
  const post = (u: number, d: number, h: number): void => {
    if (s === 'treehouse' || s === 'burrow') k.branch([at(u, d, 0), at(u + 0.03, d, h * 0.5), at(u, d, h)], 0.09, 0.07, leg);
    else k.lathe(...xy(u, d), [[0.05, 0], [0.04, h]], leg);
  };
  const ends = rot ? [1.92, 0.08] : [0.08, 1.92];
  for (const u of ends) post(u, 0.14, 1.62);
  // counter with goods
  bx(0.1, 1.9, 0.5, 0.86, 0, 0.5, s === 'dwarfhall' || s === 'crypt' || s === 'infernal' ? L.stone : darker(L.wood, 0.05));
  bx(0.04, 1.96, 0.44, 0.92, 0.5, 0.56, lighter(leg, 0.15));
  if (rot) k.east(0.925, 1.0, 0);
  else k.south(1, 0.925, 0);
  for (let i = -3; i <= 3; i++) k.cloth(i * 0.26, 0.54, 0.26, 0.26, i % 2 ? c1 : c2, i % 2 ? c1 : c2, 'round');
  const goods = FOOD[s];
  for (let i = 0; i < 4; i++) {
    const u = 0.32 + (rot ? 3 - i : i) * 0.45;
    const set = goods[(i + (v >> 1)) % 2];
    const p = xy(u, 0.68);
    if ((i + v) % 4 === 3) {
      if (s === 'crystal') k.crystal(...p, 0.07, 0.32, L.leaf, 0, 0, 0.6, 0.56);
      else k.lathe(...p, [[0.06, 0.56], [0.1, 0.66], [0.09, 0.76], [0.04, 0.82], [0.055, 0.87]], set[0]);
    } else {
      k.lathe(...p, [[0.12, 0.56], [0.17, 0.64], [0.14, 0.64]], s === 'burrow' || s === 'dwarfhall' ? L.metal : [176, 134, 82]);
      heap(k, ...p, 0.64, 0.11, [set[i % set.length], lighter(set[i % set.length], 0.15)], 9, 0.05);
    }
  }
  for (const u of ends) post(u, 0.86, 1.36);
  // awning from the high back to the low front
  const n = 7;
  const lo = 1.36;
  const hi = 1.72;
  if (s === 'coral') {
    k.face([at(-0.06, 1.0, lo), at(2.06, 1.0, lo), at(2.0, 0.06, hi), at(0, 0.06, hi)], (w, h) => {
      k.fill(`M0 0L${w} 0L${w} ${h}L0 ${h}Z`, css([246, 222, 212]));
      for (let i = 0; i <= 10; i++) k.ink(`M${(w * i) / 10} 0L${w / 2 + (i - 5) * w * 0.05} ${h}`, css(L.leaf, 0.7), 0.05);
    });
  } else {
    k.face([at(-0.06, 1.0, lo), at(2.06, 1.0, lo), at(2.03, 0.06, hi), at(-0.03, 0.06, hi)], (w, h) => {
      if (s === 'treehouse') {
        k.fill(`M0 0L${w} 0L${w} ${h}L0 ${h}Z`, css(darker(L.leaf, 0.3)));
        for (let j = 5; j >= 0; j--) for (let i = 0; i < 12; i++) k.vol(`M${((i + (j % 2) / 2) * w) / 11 - 0.12} ${(j * h) / 5 + 0.05}Q${((i + (j % 2) / 2) * w) / 11} ${(j * h) / 5 - 0.24} ${((i + (j % 2) / 2) * w) / 11 + 0.12} ${(j * h) / 5 + 0.05}Q${((i + (j % 2) / 2) * w) / 11} ${(j * h) / 5 + 0.22} ${((i + (j % 2) / 2) * w) / 11 - 0.12} ${(j * h) / 5 + 0.05}Z`, lighter(L.leaf, ((i * 7 + j * 3) % 5) * 0.06), ((i - 1) * w) / 11, ((i + 1) * w) / 11, 0.01);
        return;
      }
      for (let i = 0; i < n; i++) {
        k.fill(`M${(w * i) / n} 0L${(w * (i + 1)) / n + 0.004} 0L${(w * (i + 1)) / n + 0.004} ${h}L${(w * i) / n} ${h}Z`, css(i % 2 ? c2 : c1));
        k.fill(`M${(w * (i + 0.72)) / n} 0L${(w * (i + 1)) / n} 0L${(w * (i + 1)) / n} ${h}L${(w * (i + 0.72)) / n} ${h}Z`, 'rgba(20,14,44,.12)');
      }
      if (s === 'burrow') for (const [a, b, c] of [[0.3, 0.3, c2], [1.3, 0.55, L.metal], [1.7, 0.15, c1]] as const) k.vol(`M${a} ${b}l.3 .03l-.02 .28l-.3 -.04Z`, c, a, a + 0.3, 0.02);
    });
  }
  if (rot) k.east(1.0, 1.0, 0);
  else k.south(1, 1.0, 0);
  if (s !== 'treehouse') {
    for (let i = 0; i < n; i++) {
      const w = 2.12 / n;
      const a = -1.06 + i * w;
      k.vol(`M${a} ${lo + 0.01}L${a + w} ${lo + 0.01}L${a + w} ${lo - 0.1}Q${a + w / 2} ${lo - 0.24} ${a} ${lo - 0.1}Z`, s === 'coral' ? (i % 2 ? L.leaf : [246, 222, 212]) : i % 2 ? c2 : c1, a - 0.2, a + w + 0.2, 0.008, 0.25);
    }
  }
  const p = xy(rot ? 0.2 : 1.8, 1.02);
  lamp(k, ...p, 0.94, 0.24, L.metal, L.glow);
  k.light(...p, 1.9, L.glow);
  k.mark(...xy(1, 0.1), hi, 1.0);
};

const crate = (k: OKit, x: number, y: number, z: number, r: number, c: RGB, trim: RGB): void => {
  k.box(x - r, y - r, x + r, y + r, z, z + r * 1.7, c, (w, h) => {
    k.g.fillStyle = css(darker(c, 0.35), 0.6);
    for (let i = 1; i < 4; i++) k.g.fillRect(0, (h * i) / 4, w, 0.014);
    k.ink(`M.03 .03L${w - 0.03} ${h - 0.03}`, css(trim), 0.05, 'butt');
    k.ink(`M.025 .025L${w - 0.025} .025L${w - 0.025} ${h - 0.025}L.025 ${h - 0.025}Z`, css(trim), 0.05, 'butt');
  });
};
const barrel = (k: OKit, x: number, y: number, r: number, h: number, c: RGB, band: RGB, top?: RGB): void => k.lathe(x, y, [[r * 0.82, 0], [r, h * 0.3], [r, h * 0.7], [r * 0.82, h]], c, { flutes: 6, bands: [[h * 0.16, band], [h * 0.84, band]], top });

const goods: Draw = (k, L, s, v) => {
  k.foot(0.5, 0.5, 0.45);
  const w = s === 'coral' || s === 'crystal' ? mixRgb(L.wood, L.stone, 0.4) : L.wood;
  if (v === 0) {
    crate(k, 0.36, 0.34, 0, 0.24, w, lighter(w, 0.2));
    crate(k, 0.34, 0.36, 0.41, 0.19, lighter(w, 0.08), L.metal);
    crate(k, 0.72, 0.66, 0, 0.2, darker(w, 0.05), lighter(w, 0.2));
    heap(k, 0.72, 0.66, 0.36, 0.13, FOOD[s][0], 9, 0.055);
    return;
  }
  if (v === 1) {
    barrel(k, 0.32, 0.36, 0.23, 0.62, w, L.metal);
    barrel(k, 0.7, 0.3, 0.2, 0.52, darker(w, 0.08), L.metal, s === 'gothic' ? [110, 16, 36] : L.water);
    barrel(k, 0.62, 0.7, 0.21, 0.5, lighter(w, 0.05), L.metal);
    return;
  }
  if (v === 2) {
    if (s === 'serpent' || s === 'coral' || s === 'divine' || s === 'crypt' || s === 'crystal') {
      for (const [x, y, h, c] of [[0.34, 0.32, 0.86, L.stone], [0.7, 0.36, 0.7, L.trim], [0.52, 0.7, 0.62, mixRgb(L.stone, L.cloth, 0.35)]] as const) k.lathe(x, y, [[0.08, 0], [0.18, h * 0.35], [0.19, h * 0.6], [0.07, h * 0.82], [0.07, h * 0.92], [0.11, h]], c, { bands: [[h * 0.5, L.metal]], top: [40, 34, 44] });
      return;
    }
    for (const [x, y, q, c] of [[0.34, 0.36, 1, [196, 168, 120]], [0.7, 0.4, 0.86, [176, 146, 100]], [0.5, 0.72, 0.9, [208, 184, 138]]] as const) {
      k.up(x, y, 0, q);
      k.vol('M-.2 0Q-.28 .2 -.18 .36L-.06 .42L-.1 .54L.1 .54L.06 .42L.18 .36Q.28 .2 .2 0Q0 -.05 -.2 0Z', c as unknown as RGB, -0.24, 0.24);
      k.ink('M-.08 .43L.08 .43', css(L.cloth), 0.035);
      k.ink('M-.08 .34Q-.12 .2 -.1 .06M.08 .34Q.13 .2 .08 .05', 'rgba(60,40,30,.45)', 0.016);
      k.mark(x, y, 0.55 * q, 0.2);
    }
    return;
  }
  switch (s) {
    case 'burrow': {
      // scrap machine: boiler, gears, a pipe that puffs
      k.box(0.16, 0.2, 0.8, 0.74, 0, 0.2, darker(L.wood, 0.1), k.worn(L.wood));
      k.lathe(0.42, 0.44, [[0.23, 0.2], [0.25, 0.3], [0.25, 0.62], [0.16, 0.78], [0.05, 0.82]], L.metal, { bands: [[0.32, darker(L.metal, 0.4)], [0.6, lighter(L.metal, 0.3)]] });
      k.branch([[0.3, 0.3, 0.74], [0.24, 0.24, 1.05], [0.3, 0.2, 1.22]], 0.1, 0.12, darker(L.metal, 0.15));
      for (const [x, y, z, r, c] of [[0.74, 0.62, 0.46, 0.22, [150, 148, 146]], [0.5, 0.8, 0.26, 0.17, L.metal]] as const) {
        k.up(x, y, z, r);
        k.vol(gearPath(9), c as unknown as RGB, -1, 1, 0.09);
        k.fill('M0 .32A.32 .32 0 1 0 0 -.32A.32 .32 0 1 0 0 .32Z', css([44, 34, 32]));
      }
      k.up(0.58, 0.6, 0.48, 0.1);
      k.emit('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', L.glow, 0.95);
      k.ink('M0 0L.5 .6', '#3a2a20', 0.2);
      k.live('steam', 0.3, 0.2, 1.24, 0.3, '226,226,220');
      k.light(0.6, 0.6, 1.2, L.glow);
      break;
    }
    case 'dwarfhall':
      // rail cart full of ore
      k.flat(0.01);
      for (let i = 0; i < 5; i++) {
        k.g.fillStyle = css(darker(L.wood, 0.2));
        k.g.fillRect(0.02 + i * 0.21, 0.2, 0.1, 0.66);
      }
      k.g.fillStyle = '#a8a8b0';
      k.g.fillRect(0, 0.29, 1, 0.045);
      k.g.fillRect(0, 0.72, 1, 0.045);
      k.face([[0.88, 0.76, 0.16], [0.88, 0.28, 0.16], [0.96, 0.22, 0.6], [0.96, 0.82, 0.6]], (a, b) => skin(k, { ...L, face: 'block' }, L.metal)(a, b));
      k.face([[0.14, 0.76, 0.16], [0.88, 0.76, 0.16], [0.96, 0.82, 0.6], [0.06, 0.82, 0.6]], (a, b) => {
        k.fill(`M-1 -1L${a + 1} -1L${a + 1} ${b + 1}L-1 ${b + 1}Z`, css(darker(L.metal, 0.12)));
        k.worn(L.metal, 0.35, 6)(a, b);
        k.ink(`M-1 ${b - 0.04}L${a + 1} ${b - 0.04}`, css(lighter(L.metal, 0.4)), 0.05);
        k.ink(`M.2 0L.17 ${b}M.62 0L.65 ${b}`, css(darker(L.metal, 0.5)), 0.04);
      });
      k.poly([[0.06, 0.22, 0.6], [0.96, 0.22, 0.6], [0.96, 0.82, 0.6], [0.06, 0.82, 0.6]], css([52, 42, 40]));
      heap(k, 0.5, 0.5, 0.58, 0.34, [[206, 130, 66], [150, 146, 150], [222, 178, 74], [104, 98, 100]], 26, 0.085);
      for (const x of [0.28, 0.74]) {
        k.up(x, 0.8, 0.12, 0.13);
        k.vol('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', IRON, -1, 1, 0.12);
        k.fill('M0 .4A.4 .4 0 1 0 0 -.4A.4 .4 0 1 0 0 .4Z', css(lighter(IRON, 0.4)));
      }
      break;
    case 'crystal':
      crate(k, 0.5, 0.5, 0, 0.32, w, lighter(w, 0.25));
      for (const [x, y, h] of [[0.36, 0.4, 0.36], [0.56, 0.36, 0.5], [0.66, 0.56, 0.34], [0.46, 0.62, 0.4]] as const) k.crystal(x, y, 0.085, h, x > 0.5 ? L.leaf : mixRgb(L.leaf, L.cloth, 0.6), (x - 0.5) * 0.5, (y - 0.5) * 0.5, 0.8, 0.46);
      k.light(0.5, 0.5, 1.2, L.glow);
      break;
    case 'dragonstone':
    case 'infernal':
    case 'divine': {
      const c = s === 'divine' ? L.stone : s === 'infernal' ? ([96, 34, 44] as RGB) : L.wood;
      k.box(0.16, 0.3, 0.84, 0.76, 0, 0.36, c, (a, b) => {
        k.worn(c)(a, b);
        k.ink(`M0 .03L${a} .03M0 ${b - 0.03}L${a} ${b - 0.03}M.03 0L.03 ${b}M${a - 0.03} 0L${a - 0.03} ${b}`, css(GOLD), 0.05, 'butt');
      });
      k.face([[0.16, 0.3, 0.36], [0.84, 0.3, 0.36], [0.84, 0.14, 0.78], [0.16, 0.14, 0.78]], (a, b) => {
        k.fill(`M-1 -1L${a + 1} -1L${a + 1} ${b + 1}L-1 ${b + 1}Z`, css(darker(c, 0.35)));
        k.ink(`M.03 .03L${a - 0.03} .03L${a - 0.03} ${b - 0.03}L.03 ${b - 0.03}Z`, css(GOLD), 0.05);
      });
      if (s === 'infernal') for (const [x, y] of [[0.3, 0.44], [0.48, 0.52], [0.66, 0.44]] as const) k.branch([[x - 0.1, y + 0.1, 0.42], [x, y, 0.46], [x + 0.12, y - 0.1, 0.5]], 0.11, 0.11, [236, 214, 170]);
      else heap(k, 0.5, 0.52, 0.34, 0.27, [GOLD, lighter(GOLD, 0.25), [196, 60, 50]], 30, 0.05);
      if (s === 'infernal') k.up(0.5, 0.52, 0.44, 0.09);
      if (s === 'infernal') k.emit('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', L.glow, 0.8);
      break;
    }
    case 'crypt':
      k.box(0.12, 0.28, 0.9, 0.72, 0, 0.3, L.stone, k.worn(L.stone));
      k.box(0.1, 0.24, 0.92, 0.76, 0.3, 0.4, lighter(L.stone, 0.08));
      k.lathe(0.32, 0.5, [[0.05, 0.4], [0.12, 0.52], [0.1, 0.64], [0.05, 0.68], [0.02, 0.76]], L.metal);
      skull(k, 0.62, 0.54, 0.4);
      k.lathe(0.82, 0.44, [[0.04, 0.4], [0.035, 0.54]], [226, 220, 200]);
      k.live('flame', 0.82, 0.44, 0.55, 0.12, L.glow);
      k.light(0.8, 0.5, 1.1, L.glow);
      break;
    case 'gothic':
      for (const [x, y, z] of [[0.3, 0.36, 0.2], [0.72, 0.36, 0.2], [0.51, 0.36, 0.55]] as const) {
        k.box(x - 0.19, y - 0.2, x + 0.19, y + 0.36, z - 0.17, z + 0.12, darker(L.wood, 0.1));
        k.up(x + 0.02, y + 0.37, z, 0.21);
        k.vol('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', L.wood, -1, 1, 0.1);
        k.ink('M0 .8A.8 .8 0 1 0 0 -.8A.8 .8 0 1 0 0 .8M-.3 -.7L-.3 .7M.3 -.7L.3 .7', css(darker(L.wood, 0.5)), 0.08);
        k.fill('M0 .22A.22 .22 0 1 0 0 -.22A.22 .22 0 1 0 0 .22Z', css([140, 20, 44]));
      }
      k.mark(0.5, 0.4, 0.78, 0.3);
      break;
    case 'coral':
      rock(k, 0.3, 0.32, 0.2, 0.18, [150, 160, 160], false);
      for (const [x, y, q] of [[0.52, 0.52, 0.62], [0.78, 0.34, 0.36]] as const) {
        k.up(x, y, 0.1, q);
        k.vol('M-.6 .1Q-.66 .7 0 .86Q.66 .7 .6 .1Q0 -.06 -.6 .1Z', [240, 176, 168], -0.6, 0.6, 0.02, 0.3);
        k.ink('M0 .02L0 .84M-.16 .04L-.26 .78M.16 .04L.26 .78M-.34 .06L-.48 .58M.34 .06L.48 .58', css([200, 110, 120], 0.8), 0.025);
        k.vol('M-.62 .1Q-.5 -.18 0 -.18Q.5 -.18 .62 .1Q0 -.04 -.62 .1Z', [250, 226, 214], -0.6, 0.6, 0.02, 0.3);
        k.mark(x, y, 0.8 * q, q * 0.4);
      }
      k.orb(0.54, 0.54, 0.24, 0.1, '244,240,255');
      break;
    default:
      // baskets of the harvest
      for (const [x, y, q, i] of [[0.32, 0.34, 0.24, 0], [0.72, 0.36, 0.2, 1], [0.52, 0.7, 0.23, 0]] as const) {
        k.lathe(x, y, [[q * 0.78, 0], [q, 0.28], [q * 0.86, 0.28]], [178, 134, 82], { bands: [[0.09, [140, 100, 60]], [0.18, [206, 162, 104]], [0.27, [140, 100, 60]]] });
        heap(k, x, y, 0.28, q * 0.72, FOOD[s][i], 14, 0.06);
      }
  }
};

const well: Draw = (k, L, s) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.5);
  const wood = s === 'divine' || s === 'coral' || s === 'crystal' || s === 'crypt' || s === 'infernal' || s === 'dwarfhall' ? L.stone : L.wood;
  k.lathe(x, y, [[0.42, 0], [0.4, 0.36], [0.44, 0.37], [0.44, 0.46], [0.33, 0.46]], L.stone, { flutes: 7, top: [18, 24, 40] });
  water(k, x, y, 0.42, 0.29, darker(L.water, 0.2), L.face === 'facet' || s === 'infernal' || s === 'crypt' ? L.glow : '');
  for (const m of [-1, 1]) {
    if (s === 'treehouse') k.branch([[x + m * 0.36, y - m * 0.36, 0.3], [x + m * 0.4, y - m * 0.4, 0.8], [x + m * 0.2, y - m * 0.2, 1.3], [x, y, 1.42]], 0.1, 0.07, wood);
    else k.lathe(x + m * 0.35, y - m * 0.35, [[0.055, 0.44], [0.045, 1.24]], wood);
  }
  k.line(T(x - 0.35, y + 0.35, 1.04), T(x + 0.35, y - 0.35, 1.04), css(darker(L.wood, 0.2)), 0.075);
  k.line(T(x, y, 1.04), T(x, y, 0.72), css([196, 172, 120]), 0.025);
  k.lathe(x, y, [[0.09, 0.52], [0.12, 0.7]], L.wood, { bands: [[0.56, L.metal], [0.67, L.metal]], top: L.water });
  if (s === 'treehouse') {
    k.leaves(x, y, 1.46, 0.42, L.leaf, 60, 0.07, 0.55);
    blossoms(k, x, y, 1.52, 0.36, L.bloom, 9, 0.035, 0.5);
  } else if (s === 'coral' || s === 'divine' || s === 'serpent') k.lathe(x, y, [[0.5, 1.22], [0.48, 1.32], [0.34, 1.5], [0.12, 1.62], [0.02, 1.72]], s === 'coral' ? [240, 176, 168] : s === 'divine' ? GOLD : L.trim, { flutes: 7 });
  else if (s === 'crystal') for (const [dx, h] of [[-0.35, 0.4], [0.35, 0.4]] as const) k.crystal(x + dx, y - dx, 0.09, h, L.leaf, 0, 0, 0.7, 1.2);
  else k.cone(x, y, 0.62, 1.22, s === 'gothic' ? 1.95 : 1.66, s === 'burrow' ? L.metal : s === 'human' ? [158, 70, 48] : L.trim);
  k.tall = Math.max(k.tall, 1.7);
};

const statue: Draw = (k, L, s, v) => {
  const [x, y] = [0.5, 0.5];
  k.foot(x, y, 0.45);
  const h = 1.36 * (statueScale[s] ?? 1);
  const c = s === 'treehouse' ? L.stone : s === 'infernal' || s === 'gothic' ? lighter(L.stone, 0.16) : s === 'dwarfhall' ? mixRgb(L.stone, L.metal, 0.3) : L.stone;
  if (s === 'coral' || s === 'divine' || s === 'crystal' || s === 'treehouse') k.lathe(x, y, [[0.42, 0], [0.42, 0.1], [0.32, 0.14], [0.3, 0.5], [0.37, 0.56], [0.37, 0.62]], L.stone, { flutes: s === 'treehouse' ? 0 : 7, bands: [[0.14, L.metal], [0.55, L.metal]] });
  else {
    block(k, x - 0.38, y - 0.38, x + 0.38, y + 0.38, 0, 0.13, skin(k, L), lighter(L.stone, 0.2));
    block(k, x - 0.28, y - 0.28, x + 0.28, y + 0.28, 0.13, 0.54, skin(k, L), L.stone);
    k.box(x - 0.34, y - 0.34, x + 0.34, y + 0.34, 0.54, 0.62, lighter(L.stone, 0.06));
    k.south(x, y + 0.345, 0.2);
    k.vol('M-.17 0L.17 0L.17 .24L-.17 .24Z', L.metal, -0.2, 0.2, 0.012);
    k.ink('M-.11 .17L.11 .17M-.11 .11L.07 .11M-.11 .06L.1 .06', css(darker(L.metal, 0.55)), 0.014);
  }
  if (s === 'treehouse') k.leaves(x - 0.2, y + 0.3, 0.1, 0.2, L.leaf, 24, 0.055, 0.6);
  figure(k, x, y, 0.62, h, c, L.metal === IRON ? [168, 150, 110] : lighter(L.metal, 0.1), statueLook(s, v), L.glow);
  if (s === 'crypt' || s === 'treehouse') k.leaves(x + 0.22, y + 0.26, 0.62, 0.11, L.leaf, 14, 0.05, 0.6);
};

const fountain: Draw = (k, L, s) => {
  const [x, y] = [1.5, 1.5];
  k.foot(x, y, 1.4, 0.4);
  const lit = s === 'crystal' || s === 'infernal' || s === 'crypt' || s === 'coral' || s === 'divine';
  const glow = lit ? (s === 'coral' ? '150,232,255' : L.glow) : '';
  k.lathe(x, y, [[1.42, 0], [1.42, 0.1], [1.32, 0.12], [1.3, 0.36], [1.38, 0.4], [1.38, 0.5], [1.16, 0.5]], L.stone, { flutes: 14, bands: [[0.12, L.metal], [0.46, s === 'human' ? L.trim : L.metal]] });
  water(k, x, y, 0.44, 1.16, L.water, glow);
  const jet = (z: number, q: number): void => k.live('jet', x, y, z, q, s === 'infernal' ? '255,150,70' : s === 'crypt' ? '180,255,236' : '226,246,255');
  const bowl = (z: number, r: number, c = L.stone): void => {
    k.lathe(x, y, [[0.12, z - 0.4], [0.1, z - 0.24], [r, z], [r, z + 0.08], [r * 0.88, z + 0.08]], c, { bands: [[z + 0.05, L.metal]] });
    water(k, x, y, z + 0.07, r * 0.86, L.water, glow);
  };
  switch (s) {
    case 'crystal':
      for (const [dx, dy, h, r] of [[-0.5, -0.3, 1, 0.16], [0.3, -0.5, 1.2, 0.17], [-0.1, -0.1, 2.1, 0.27], [0.5, 0.1, 0.9, 0.15], [-0.42, 0.4, 0.75, 0.14], [0.2, 0.5, 0.66, 0.13]] as const) k.crystal(x + dx, y + dy, r, h, h > 1.1 ? L.leaf : mixRgb(L.leaf, L.cloth, 0.55), dx * 0.35, dy * 0.35, 0.8, 0.4);
      k.live('motes', x, y, 1.2, 1, L.glow);
      break;
    case 'treehouse':
      k.branch([[x, y, 0.4], [x - 0.1, y + 0.1, 0.9], [x + 0.06, y - 0.06, 1.4]], 0.34, 0.26, L.wood);
      for (const a of [0.5, 2.2, 4, 5.2]) k.branch([[x, y, 1.2], [x + Math.cos(a) * 0.4, y + Math.sin(a) * 0.4, 1.5], [x + Math.cos(a) * 0.62, y + Math.sin(a) * 0.62, 1.42]], 0.13, 0.06, L.wood);
      bowl(1.5, 0.55, L.wood);
      k.leaves(x - 0.45, y + 0.35, 1.5, 0.22, L.leaf, 24, 0.06);
      k.leaves(x + 0.5, y - 0.3, 1.55, 0.24, L.leaf, 24, 0.06);
      jet(1.58, 0.6);
      break;
    case 'dragonstone':
      k.lathe(x, y, [[0.42, 0.4], [0.36, 0.9], [0.44, 0.96], [0.44, 1.02]], L.stone, { bands: [[0.95, GOLD]] });
      dragonHead(k, x, y, 1.0, 1.25, L.stone, GOLD, L.glow);
      jet(1.5, 0.45);
      break;
    case 'serpent':
      torus(k, x, y, 0.62, 0.5, 0.3, L.trim, GOLD);
      torus(k, x, y, 0.86, 0.38, 0.28, L.trim, GOLD);
      cobra(k, x, y, 0.85, 1.25, L.trim, L.glow);
      jet(1.7, 0.4);
      break;
    case 'coral':
      for (const [dx, dy, h, c] of [[-0.55, -0.1, 0.9, 0], [0.4, -0.5, 1.1, 1], [-0.3, 0.55, 0.6, 1], [0.6, 0.3, 0.6, 0]] as const) for (const q of [-0.16, 0, 0.16]) k.branch([[x + dx, y + dy, 0.4], [x + dx + q * 0.6, y + dy - q * 0.6, 0.4 + h * 0.5], [x + dx + q * 1.3, y + dy - q * 1.3, 0.4 + h * (1 - Math.abs(q))]], 0.1, 0.07, c ? [246, 184, 100] : L.leaf);
      k.lathe(x, y, [[0.3, 0.4], [0.2, 0.7]], L.stone);
      shell(k, x, y, 0.72, 0.95);
      k.live('bubbles', x, y, 1, 1, '214,246,255');
      break;
    case 'burrow':
      k.lathe(x, y, [[0.34, 0.4], [0.38, 0.6], [0.38, 1], [0.24, 1.18]], L.metal, { bands: [[0.62, darker(L.metal, 0.4)], [0.98, lighter(L.metal, 0.3)]] });
      for (const a of [2.6, -0.7, 0.9]) k.branch([[x, y, 1.08], [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 1.42], [x + Math.cos(a) * 0.62, y + Math.sin(a) * 0.62, 1.2]], 0.12, 0.13, darker(L.metal, 0.12));
      k.up(x + 0.27, y + 0.27, 0.74, 0.17);
      k.vol(gearPath(8), [196, 150, 70], -1, 1, 0.09);
      jet(1.2, 0.5);
      break;
    case 'dwarfhall':
      block(k, x - 0.34, y - 0.34, x + 0.34, y + 0.34, 0.4, 0.95, skin(k, L), L.stone);
      figure(k, x, y, 0.95, 1.05, mixRgb(L.stone, L.metal, 0.35), L.metal, statueLook(s, 0));
      jet(0.95, 0.35);
      break;
    case 'crypt':
    case 'gothic':
    case 'infernal':
    case 'divine':
      bowl(0.98, 0.66);
      figure(k, x, y, 1.02, 1.3, s === 'gothic' || s === 'infernal' ? lighter(L.stone, 0.14) : L.stone, lighter(L.metal, 0.1), statueLook(s, s === 'divine' ? 1 : s === 'gothic' ? 1 : s === 'crypt' ? 3 : 2), L.glow);
      jet(1.05, 0.5);
      break;
    default:
      bowl(1, 0.68);
      bowl(1.5, 0.38);
      jet(1.56, 0.62);
  }
  if (glow) k.light(x, y, 3, glow);
  else k.light(x, y, DECOR.fountain.light, L.glow);
};

/** Opened giant shell with its pearl. */
export function shell(k: OKit, x: number, y: number, z: number, s: number, rgb = '236,240,255'): void {
  k.up(x, y, z, s);
  k.vol('M-.6 .16Q-.72 .72 -.4 .92L-.3 .84L-.16 1.02L0 .92L.16 1.02L.3 .84L.4 .92Q.72 .72 .6 .16Q0 0 -.6 .16Z', [240, 170, 164], -0.6, 0.6, 0.018, 0.35);
  k.ink('M0 .08L0 .9M-.14 .1L-.22 .9M.14 .1L.22 .9M-.3 .12L-.42 .82M.3 .12L.42 .82M-.44 .16L-.58 .62M.44 .16L.58 .62', css([206, 112, 124], 0.85), 0.022);
  k.vol('M-.62 .18Q-.56 -.14 0 -.16Q.56 -.14 .62 .18Q.3 .04 0 .04Q-.3 .04 -.62 .18Z', [252, 230, 218], -0.6, 0.6, 0.018, 0.35);
  k.mark(x, y, z + s, s * 0.5);
  k.orb(x, y, z + s * 0.2, s * 0.15, rgb);
}

/** A rearing cobra with its hood spread, facing the viewer; h = height above z. */
export function cobra(k: OKit, x: number, y: number, z: number, h: number, col: RGB, glow: string): void {
  k.up(x, y, z, h);
  k.vol('M-.13 -.05Q-.18 .2 -.1 .36L.1 .36Q.18 .2 .13 -.05Z', col, -0.18, 0.18);
  k.vol('M-.08 .24C-.4 .34 -.42 .78 -.12 .94L.12 .94C.42 .78 .4 .34 .08 .24Z', darker(col, 0.12), -0.4, 0.4);
  k.vol('M-.07 .26C-.24 .38 -.26 .74 -.08 .86L.08 .86C.26 .74 .24 .38 .07 .26Z', mixRgb(GOLD, col, 0.25), -0.25, 0.25, 0.008);
  k.ink('M-.13 .42L.13 .42M-.17 .5L.17 .5M-.18 .58L.18 .58M-.17 .66L.17 .66M-.13 .74L.13 .74', css(darker(col, 0.45), 0.7), 0.014);
  k.vol('M-.12 .84Q-.14 1.04 0 1.06Q.14 1.04 .12 .84Q.08 .76 0 .74Q-.08 .76 -.12 .84Z', lighter(col, 0.08), -0.14, 0.14);
  k.emit('M-.085 .93L-.03 .9L-.075 .88ZM.085 .93L.03 .9L.075 .88Z', glow);
  k.ink('M-.05 .8Q0 .78 .05 .8', css(darker(col, 0.6)), 0.012);
  k.vol('M-.045 .79L-.03 .7L-.02 .785ZM.045 .79L.03 .7L.02 .785Z', [246, 240, 220], -0.05, 0.05, 0.004);
  k.vol('M-.1 1L-.06 1.12L0 1.05L.06 1.12L.1 1Q0 .97 -.1 1Z', GOLD, -0.1, 0.1, 0.008);
  k.mark(x, y, z + h, h * 0.3);
}

/** Head and neck of a dragon carved in stone. */
export function dragonHead(k: OKit, x: number, y: number, z: number, h: number, col: RGB, horn: RGB, glow: string): void {
  k.up(x, y, z, h);
  k.vol('M-.24 0C-.34 .3 -.2 .5 -.1 .66L.06 .74C.2 .6 .14 .4 .24 0Z', col, -0.3, 0.26);
  k.ink('M-.12 .1Q.02 .16 .16 .1M-.15 .24Q0 .3 .13 .24M-.13 .38Q0 .44 .1 .4', css(darker(col, 0.5), 0.7), 0.02);
  for (const [a, b] of [[-0.27, 0.2], [-0.24, 0.36], [-0.18, 0.5]]) k.vol(`M${a} ${b}l-.12 .06l.13 .06Z`, darker(col, 0.2), a - 0.12, a, 0.008);
  k.vol('M-.14 .66C-.16 .84 .02 .94 .16 .86L.42 .74Q.48 .68 .42 .64L.2 .62L.4 .58L.36 .52L.1 .52Q-.06 .54 -.14 .66Z', lighter(col, 0.05), -0.16, 0.46);
  k.vol('M-.06 .84C-.2 .96 -.24 1.06 -.16 1.18C-.36 1.08 -.36 .86 -.12 .74ZM.05 .87C-.02 1 -.02 1.08 .06 1.18C-.12 1.12 -.12 .94 -.02 .84Z', horn, -0.35, 0.06, 0.01);
  k.emit('M.1 .78L.2 .77L.13 .72Z', glow);
  k.fill('M.22 .62L.25 .57L.28 .62ZM.32 .63L.345 .58L.37 .63Z', '#f4ead0');
  k.mark(x, y, z + h * 1.1, h * 0.35);
}

// ---------------------------------------------------------------- in the wild

const wreck: Draw = (k, L, s) => {
  const wood = mixRgb(L.wood, [92, 104, 96], 0.45);
  k.foot(2.5, 1.7, 1.7, 0.4);
  // far side of the hull: ribs, then planks, then the near side broken open
  const rib = (x: number, h: number, near: boolean): void => (near ? k.branch([[x, 1.7, 0.02], [x, 2.35, 0.22], [x + 0.06, 2.62, h]], 0.13, 0.06, wood) : k.branch([[x, 1.7, 0.02], [x, 0.8, 0.35], [x + 0.05, 0.5, h + 0.2]], 0.14, 0.07, darker(wood, 0.15)));
  k.face([[0.5, 0.62, 0.25], [4.3, 0.62, 0.25], [4.75, 0.45, 1.35], [0.25, 0.45, 1.05]], (w, h) => {
    k.fill(`M-1 -1L${w + 2} -1L${w + 2} ${h + 1}L-1 ${h + 1}Z`, css(darker(wood, 0.5)));
    for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) {
      if ((i * 5 + j * 3) % 7 === 0) continue;
      k.fill(`M${i * 1.15 + (j % 2) * 0.4 - 0.3} ${j * 0.17}l1.12 0l0 .145l-1.12 0Z`, css(darker(wood, 0.1 + ((i * 3 + j) % 4) * 0.07)));
    }
  });
  for (let i = 0; i < 6; i++) rib(0.8 + i * 0.66, 1 + (i % 3) * 0.12, false);
  k.line(T(0.35, 1.7, 0.1), T(4.6, 1.7, 0.12), css(darker(wood, 0.35)), 0.2);
  // broken mast with a torn sail
  k.branch([[2.3, 1.5, 0.1], [2.2, 1.35, 1.3], [1.9, 1.05, 2.5]], 0.17, 0.1, wood);
  k.branch([[1.35, 1.75, 1.75], [2.1, 1.15, 1.95], [2.9, 0.5, 2.2]], 0.07, 0.05, wood);
  k.up(2.05, 1.25, 0);
  k.cloth(0.02, 1.92, 1.3, 1.1, mixRgb([212, 206, 186], L.water, 0.25), [196, 188, 166], 'torn');
  // bow rising at the east end
  k.branch([[4.3, 1.75, 0.05], [4.75, 1.5, 0.7], [4.85, 1.3, 1.75]], 0.24, 0.12, wood);
  k.face([[3.0, 2.45, 0.08], [4.35, 2.2, 0.08], [4.8, 1.6, 1.3], [3.7, 2.5, 0.95], [3.2, 2.58, 0.6]], (w, h) => {
    k.fill(`M-1 -1L${w + 1} -1L${w + 1} ${h + 1}L-1 ${h + 1}Z`, css(darker(wood, 0.45)));
    for (let j = 0; j < 9; j++) k.fill(`M${-0.4 + ((j * 3) % 4) * 0.1} ${j * 0.16}l${w + 0.8} 0l0 .135l${-w - 0.8} 0Z`, css(lighter(wood, ((j * 5) % 4) * 0.05 - 0.02)));
  });
  for (let i = 0; i < 4; i++) rib(0.85 + i * 0.6, 0.55 + ((i * 2) % 3) * 0.18, true);
  barrel(k, 1.5, 2.75, 0.2, 0.42, wood, IRON);
  crate(k, 0.75, 2.6, 0, 0.19, wood, lighter(wood, 0.15));
  heap(k, 2.35, 2.75, 0, 0.26, [GOLD, lighter(GOLD, 0.2), [150, 160, 150]], 16, 0.06);
  if (s === 'coral') for (const [x, y, h, c] of [[0.4, 1.9, 0.6, 0], [3.4, 2.8, 0.5, 1], [4.6, 2.4, 0.7, 0], [2.7, 0.9, 0.9, 1]] as const) for (const q of [-0.13, 0, 0.13]) k.branch([[x, y, 0], [x + q * 0.6, y - q * 0.6, h * 0.5], [x + q * 1.4, y - q * 1.4, h * (1 - Math.abs(q))]], 0.09, 0.06, c ? [246, 184, 100] : L.leaf);
  k.leaves(1.1, 2.3, 0.1, 0.22, mixRgb(L.leaf, [70, 130, 90], 0.7), 24, 0.06, 0.5);
};

const ruinArch: Draw = (k, L, s, _v, rot) => {
  const P = (u: number, d = 0.5): [number, number] => (rot ? [d, u] : [u, d]);
  const old: DecorLook = { ...L, stone: mixRgb(L.stone, [120, 124, 110], 0.35), face: L.face === 'wood' || L.face === 'scrap' ? 'block' : L.face };
  const tex = skin(k, old);
  k.foot(...P(0.45), 0.4);
  k.foot(...P(2.55), 0.4);
  block(k, ...boxAt(P(0.45), 0.26), 0, 1.55, tex, lighter(old.stone, 0.2));
  const pts: [number, number][] = [[0.2, 1.55], [0.7, 1.55], [0.85, 1.85], [1.15, 2.1], [1.55, 2.2], [1.68, 2.36], [1.5, 2.6], [1.1, 2.55], [0.8, 2.62], [0.5, 2.4], [0.2, 2.45]];
  longFace(k, rot, 0.74, pts, tex);
  k.poly([T(...P(0.2, 0.74), 2.45), T(...P(1.5, 0.74), 2.58), T(...P(1.5, 0.3), 2.58), T(...P(0.2, 0.3), 2.45)], css(lighter(old.stone, 0.22)));
  block(k, ...boxAt(P(2.55), 0.26), 0, 0.95, tex, lighter(old.stone, 0.2));
  rock(k, ...P(2.5, 0.45), 0.2, 0.2, old.stone, true);
  rock(k, ...P(2.1, 0.86), 0.17, 0.2, old.stone, true);
  rock(k, ...P(1.7, 0.95), 0.1, 0.12, old.stone, true);
  k.leaves(...P(0.6, 0.6), 2.5, 0.24, L.leaf, 30, 0.06, 0.6);
  k.up(...P(0.62, 0.78), 1.6);
  k.ink('M0 .6Q.06 .3 -.02 0M.12 .7Q.2 .4 .12 .12M-.14 .62Q-.1 .36 -.18 .2', css(darker(L.leaf, 0.2)), 0.03);
  k.leaves(...P(0.4, 0.8), 0.06, 0.2, L.leaf, 22, 0.06, 0.5);
  if (s === 'divine' || s === 'dwarfhall') k.live('motes', ...P(1.4), 1.4, 0.5, L.glow);
  k.mark(...P(0.9), 2.5, 0.6);
};

const ruinColumn: Draw = (k, L, s, v) => {
  const c = mixRgb(L.stone, [120, 124, 110], 0.3);
  k.foot(0.5, 0.5, 0.42);
  const base: [number, number][] = [[0.36, 0], [0.36, 0.12], [0.27, 0.16], [0.25, 0.24]];
  if (v === 0) {
    k.lathe(0.5, 0.5, [...base, [0.2, 1.8], [0.3, 1.94], [0.32, 1.96], [0.32, 2.06]], c, { flutes: 8, bands: [[1.8, darker(c, 0.2)]] });
    k.leaves(0.38, 0.42, 2.12, 0.2, L.leaf, 26, 0.055, 0.6);
  } else if (v === 1) {
    k.lathe(0.5, 0.5, [...base, [0.225, 0.95]], c, { flutes: 8 });
    k.poly([[0.32, 0.6, 0.95], [0.44, 0.42, 1.18], [0.6, 0.36, 1.0], [0.68, 0.5, 0.96], [0.52, 0.68, 0.94]], css(lighter(c, 0.25)));
    rock(k, 0.84, 0.8, 0.13, 0.16, c);
    k.leaves(0.3, 0.72, 0.05, 0.15, L.leaf, 18, 0.05, 0.5);
  } else if (v === 2) {
    // drums lying where they fell
    for (const [x, y] of [[0.24, 0.62], [0.5, 0.5], [0.76, 0.38]] as const) {
      k.branch([[x - 0.12, y + 0.05, 0.2], [x, y, 0.2], [x + 0.12, y - 0.05, 0.2]], 0.42, 0.42, x === 0.5 ? darker(c, 0.05) : c);
      k.up(x - 0.13, y + 0.06, 0.2, 0.17, 0.2);
      k.vol('M0 1A.6 1 0 1 0 0 -1A.6 1 0 1 0 0 1Z', lighter(c, 0.15), -0.7, 0.6, 0.08);
      k.ink('M0 .5A.3 .5 0 1 0 0 -.5', css(darker(c, 0.3), 0.6), 0.06);
    }
    k.leaves(0.6, 0.8, 0.05, 0.16, L.leaf, 18, 0.05, 0.5);
  } else {
    rock(k, 0.5, 0.55, 0.34, 0.16, c);
    k.up(0.5, 0.55, 0.1, 1);
    k.g.rotate(-0.24);
    k.glow.rotate(-0.24);
    k.vol('M-.32 .04Q-.4 .4 -.3 .66Q-.16 .84 .06 .8Q.32 .74 .32 .42Q.32 .2 .2 .02Q0 -.08 -.32 .04Z', c, -0.36, 0.34);
    k.fill('M-.24 .46Q-.14 .54 -.04 .46Q-.14 .4 -.24 .46ZM.08 .46Q.16 .54 .25 .46Q.16 .4 .08 .46Z', css(darker(c, 0.65)));
    k.vol('M-.02 .5L-.06 .28Q.02 .22 .1 .28L.06 .5Z', lighter(c, 0.08), -0.08, 0.12, 0.008);
    k.ink('M-.12 .14Q.02 .1 .16 .14M-.28 .58Q-.14 .64 -.04 .56M.06 .56Q.16 .64 .28 .56M.2 .8L.12 .6L.2 .5', css(darker(c, 0.6)), 0.022);
    k.leaves(0.36, 0.42, 0.78, 0.2, L.leaf, 24, 0.055, 0.5);
    k.mark(0.5, 0.5, 0.9, 0.35);
    if (s === 'divine') k.live('motes', 0.5, 0.5, 0.7, 0.4, L.glow);
  }
};

const ruinWall: Draw = (k, L, _s, v, _r, mask) => {
  const old: DecorLook = { ...L, stone: mixRgb(L.stone, [120, 124, 110], 0.35), face: L.face === 'wood' || L.face === 'scrap' ? 'block' : L.face };
  const tex = skin(k, old);
  const top = lighter(old.stone, 0.16);
  const ns = (mask & 5) !== 0 && !(mask & 10);
  k.foot(0.5, 0.5, 0.5);
  const h = [0.95, 0.6, 1.2, 0.4][v % 4];
  const steps = [h, h * 0.62, h * 0.86];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [i / 3, (i + 1) / 3];
    if (ns) block(k, 0.28, a, 0.72, b, 0, steps[i], tex, top);
    else block(k, a, 0.28, b, 0.72, 0, steps[i], tex, top);
  }
  rock(k, 0.8, 0.86, 0.12, 0.14, old.stone);
  k.leaves(0.3, 0.5, h + 0.02, 0.16, L.leaf, 18, 0.05, 0.5);
  k.leaves(0.22, 0.82, 0.05, 0.15, L.leaf, 16, 0.05, 0.5);
};

const bones: Draw = (k) => {
  const c: RGB = [226, 216, 190];
  k.foot(1.5, 1, 1.2, 0.3);
  for (let i = 0; i < 4; i++) k.branch([[0.75 + i * 0.5, 1, 0.12], [0.72 + i * 0.5, 0.35, 0.5], [0.85 + i * 0.5, 0.35, 1.25 - Math.abs(i - 1.2) * 0.16], [0.95 + i * 0.5, 0.85, 1.55 - Math.abs(i - 1.2) * 0.2]], 0.14, 0.04, darker(c, 0.18));
  k.branch([[0.2, 1.15, 0.08], [1.2, 1, 0.16], [2.4, 0.95, 0.12], [2.9, 0.8, 0.05]], 0.22, 0.1, c);
  for (let i = 0; i < 6; i++) k.up(0.55 + i * 0.36, 1.04 - i * 0.02, 0.14, 0.1), k.vol('M-1 -.6L-.7 1.1L.7 1.1L1 -.6Z', c, -1, 1, 0.14);
  for (let i = 0; i < 4; i++) if (i !== 2) k.branch([[0.78 + i * 0.5, 1.05, 0.12], [0.8 + i * 0.5, 1.75, 0.45], [0.92 + i * 0.5, 1.72, 1.1 - i * 0.08], [1 + i * 0.5, 1.25, 1.42 - i * 0.08]], 0.15, 0.04, c);
  k.up(0.4, 1.45, 0, 0.72);
  k.vol('M-.5 .1Q-.56 .6 0 .72Q.46 .66 .42 .3L.2 .2L.22 0L-.3 -.02Z', lighter(c, 0.06), -0.5, 0.45, 0.02);
  k.fill('M-.26 .36A.12 .13 0 1 0 -.02 .36A.12 .13 0 1 0 -.26 .36ZM.14 .4A.09 .11 0 1 0 .32 .4A.09 .11 0 1 0 .14 .4ZM.02 .2L.08 .3L.12 .2Z', '#241c20');
  k.vol('M-.3 .02L-.26 -.1L-.22 .02ZM-.14 .02L-.1 -.1L-.06 .02ZM.02 .02L.06 -.1L.1 .02ZM.14 .02L.17 -.08L.2 .02Z', c, -0.3, 0.2, 0.012);
  k.mark(0.4, 1.45, 0.55, 0.4);
};

const monument: Draw = (k, L, s) => MONUMENTS[s](k, L);

const DRAW: Record<DecorKind, Draw> = {
  lamp: lampPost, banner, brazier, planter, bench, stall, goods, fountain, statue, well, monument, tree, wall,
  wall_tower: (k, L, s) => {
    k.foot(0.5, 0.5, 0.6);
    tower(k, s, L, 0.5, 0.5, 0.5, 2);
    k.light(0.5, 0.6, DECOR.wall_tower.light, L.glow);
  },
  gate, arch, rail, wreck, ruin_arch: ruinArch, ruin_column: ruinColumn, ruin_wall: ruinWall, bones,
};
/** Room above the ground each kind may use, and how many variants look different. */
const TOP: Record<DecorKind, [number, number]> = {
  lamp: [2.1, 1], banner: [3, 2], brazier: [1.6, 1], planter: [1.2, 3], bench: [0.9, 1], stall: [2.1, 4], goods: [1.6, 4], fountain: [3, 1], statue: [2.6, 4], well: [2.2, 1],
  monument: [4.8, 1], tree: [3.2, 2], wall: [2.2, 3], wall_tower: [3.7, 1], gate: [4.3, 1], arch: [2.9, 1], rail: [0.95, 1],
  wreck: [2.9, 1], ruin_arch: [3, 1], ruin_column: [2.5, 4], ruin_wall: [1.5, 4], bones: [1.9, 1],
};

/** Picture of a piece; mask = wall neighbours N1 E2 S4 W8 (wall, ruin_wall). */
export function decorSprite(kind: DecorKind, style: ArchStyle, rot: Rot = 0, v = 0, mask = 0, budget?: number): ObjectSprite | null {
  const D = DECOR[kind];
  const r: Rot = D.turn ? rot : 0;
  const [zMax, nv] = TOP[kind];
  const vv = (((kind === 'wall' && v !== 2 ? 0 : v) % 4) + 4) % 4 % (kind === 'wall' ? 4 : nv);
  const m = kind === 'wall' || kind === 'ruin_wall' ? mask : 0;
  const L = DLOOK[style] ?? DLOOK.human;
  return objectSprite(`decor_${kind}_${style}${r ? '_r' : ''}${vv ? `_${vv}` : ''}${m ? `_m${m}` : ''}`, r ? D.h : D.w, r ? D.w : D.h, zMax, (k) => DRAW[kind](k, L, style, vv, r, m), budget);
}
export function decorTop(kind: DecorKind): number {
  return TOP[kind][0] * 0.85;
}
export function decorLight(kind: DecorKind, style: ArchStyle): { r: number; rgb: [number, number, number] } | null {
  const r = DECOR[kind].light;
  return r ? { r, rgb: DLOOK[style].glow.split(',').map(Number) as [number, number, number] } : null;
}
