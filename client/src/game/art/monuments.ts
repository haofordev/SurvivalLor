/** One landmark per people (decor kind 'monument', 3 × 3 tiles): the thing a city is recognised by. */
import type { ArchStyle } from '../../../../shared/races';
import { css, darker, lighter, mixRgb } from '../groundArt';
import type { RGB } from '../zonePalette';
import { cobra, dragonHead, gearPath, mushroom, shell } from './cityDecor';
import { BRONZE, GOLD, T, blossoms, block, heap, lamp, skin, torus, water, type DecorLook } from './decorLooks';
import { skull } from './landmarks';
import { figure, type OKit } from './objectKit';

const C = 1.5;

/** Two or three broad steps under a monument. */
function steps(k: OKit, L: DecorLook, round: boolean, n = 2, r = 1.42): number {
  k.foot(C, C, 1.4, 0.4);
  for (let i = 0; i < n; i++) {
    const q = r - i * 0.24;
    if (round) k.lathe(C, C, [[q, i * 0.16], [q, i * 0.16 + 0.16]], L.stone, { flutes: 0, bands: i === n - 1 ? [[i * 0.16 + 0.1, L.metal]] : [] });
    else block(k, C - q, C - q, C + q, C + q, i * 0.16, i * 0.16 + 0.16, skin(k, { ...L, face: L.face === 'crack' ? 'crack' : 'block' }), lighter(L.stone, 0.18));
  }
  return n * 0.16;
}

export const MONUMENTS: Record<ArchStyle, (k: OKit, L: DecorLook) => void> = {
  human(k, L) {
    const z = steps(k, L, false, 3);
    block(k, C - 0.52, C - 0.52, C + 0.52, C + 0.52, z, z + 1.05, skin(k, L), L.stone);
    k.box(C - 0.62, C - 0.62, C + 0.62, C + 0.62, z + 1.05, z + 1.17, lighter(L.stone, 0.08));
    for (const p of [0, 1]) {
      if (p) k.east(C + 0.53, C, z + 0.16);
      else k.south(C, C + 0.53, z + 0.16);
      k.vol('M-.32 0L.32 0L.32 .7L-.32 .7Z', [176, 146, 92], -0.35, 0.35, 0.015);
      k.g.save();
      k.g.translate(0, 0.36);
      k.g.scale(0.56, 0.56);
      k.fill(L.mark, css([92, 66, 40]));
      k.g.restore();
    }
    // four lamps on the corners, the near one last
    const corner = (dx: number, dy: number): void => {
      k.lathe(C + dx, C + dy, [[0.11, 0.32], [0.09, 0.62]], L.stone);
      lamp(k, C + dx, C + dy, 0.62, 0.3, L.metal, L.glow);
    };
    figure(k, C, C, z + 1.17, 2, [186, 180, 166], [206, 176, 104], { body: 'armor', head: 'helm', hold: 'sword', cape: true, shield: false }, L.glow);
    corner(0.78, -0.78);
    corner(-0.78, 0.78);
    corner(0.78, 0.78);
    k.light(C, C, 4.5, L.glow);
  },
  treehouse(k, L) {
    k.foot(C, C, 1.5, 0.4);
    // roots as thick as people, a hollow with light, a crown over the square
    for (const a of [3.6, 4.6, 2.5, 5.7, 1.7, 0.1, 0.9]) {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      k.branch([[C + c * 0.3, C + s * 0.3, 0.75], [C + c * 0.72, C + s * 0.72, 0.3], [C + c * 1.1, C + s * 1.1, 0.16], [C + c * 1.42, C + s * 1.42, 0]], 0.42, 0.08, c + s > 0.4 ? L.wood : darker(L.wood, 0.15));
    }
    k.lathe(C, C, [[0.72, 0.1], [0.56, 0.55], [0.46, 1.3], [0.5, 1.9], [0.62, 2.2]], L.wood, { flutes: 9 });
    k.halo(C + 0.4, C + 0.4, 0.75, 0.6, L.glow, 0.7);
    k.up(C + 0.42, C + 0.42, 0.42);
    k.vol('M-.24 0Q-.34 .5 0 .74Q.34 .5 .24 0Z', darker(L.wood, 0.5), -0.3, 0.3, 0.04);
    k.emit('M-.16 .04Q-.24 .42 0 .6Q.24 .42 .16 .04Z', L.glow, 0.9);
    for (const [dx, dy, z] of [[-0.9, 0.5, 2.7], [0.95, -0.6, 2.8], [-0.4, -0.9, 3], [0.7, 0.6, 2.55]] as const) k.branch([[C, C, 1.9], [C + dx * 0.5, C + dy * 0.5, 2.3], [C + dx, C + dy, z]], 0.24, 0.1, L.wood);
    const crown: [number, number, number, number][] = [[-0.8, -0.7, 2.95, 0.74], [0.75, -0.95, 2.95, 0.74], [-1.05, 0.55, 2.7, 0.7], [1.1, -0.1, 2.75, 0.7], [0, 0, 3.5, 0.95], [-0.35, 0.95, 2.72, 0.66], [0.75, 0.7, 2.68, 0.7], [-0.45, 0.1, 3.15, 0.8], [0.4, 0.15, 3.1, 0.8]];
    for (const [dx, dy, z, r] of crown) k.leaves(C + dx, C + dy, z, r, L.leaf, Math.round(170 * r), 0.085);
    blossoms(k, C, C, 3, 1.35, L.bloom, 46, 0.045, 0.62);
    for (const [dx, dy, z] of [[-0.85, 0.7, 1.7], [0.95, 0.35, 1.8], [0.2, 1.05, 1.55]] as const) {
      k.line(T(C + dx, C + dy, z + 0.75), T(C + dx, C + dy, z + 0.2), css(L.cloth2), 0.014);
      k.orb(C + dx, C + dy, z + 0.1, 0.1, L.glow);
    }
    k.leaves(C - 0.7, C + 0.85, 0.12, 0.28, L.leaf, 34, 0.06, 0.5);
    k.leaves(C + 0.9, C + 0.6, 0.1, 0.24, L.leaf, 30, 0.06, 0.5);
    k.live('motes', C, C, 1.6, 1.4, L.glow);
    k.light(C, C + 0.3, 4.5, L.glow);
  },
  dwarfhall(k, L) {
    const z = steps(k, L, false, 2);
    // the great anvil: stump, waist, face with its horn, and the founder's hammer
    block(k, C - 0.8, C - 0.55, C + 0.8, C + 0.55, z, z + 0.42, skin(k, L), L.stone);
    const iron: RGB = [92, 94, 104];
    k.face([[C + 0.36, C + 0.32, z + 0.42], [C + 0.36, C - 0.32, z + 0.42], [C + 0.36, C - 0.32, z + 1.02], [C + 0.36, C + 0.32, z + 1.02]], (w, h) => (k.fill(`M-1 -1L9 -1L9 9L-1 9Z`, css(iron)), k.worn(iron, 0.3, 5)(w, h)));
    k.face([[C - 0.62, C + 0.34, z + 0.42], [C + 0.62, C + 0.34, z + 0.42], [C + 0.36, C + 0.34, z + 0.6], [C + 0.36, C + 0.34, z + 0.86], [C + 0.62, C + 0.34, z + 1.02], [C - 0.62, C + 0.34, z + 1.02], [C - 0.36, C + 0.34, z + 0.86], [C - 0.36, C + 0.34, z + 0.6]], (w, h) => {
      k.fill('M-1 -1L9 -1L9 9L-1 9Z', css(iron));
      k.worn(iron, 0.35, 7)(w, h);
    });
    const top = z + 1.02;
    k.branch([[C - 0.75, C, top + 0.24], [C - 1.1, C, top + 0.3], [C - 1.4, C, top + 0.42]], 0.42, 0.05, iron);
    k.box(C - 0.8, C - 0.42, C + 0.95, C + 0.42, top, top + 0.44, iron, (w, h) => {
      k.worn(iron, 0.3, 7)(w, h);
      k.ink(`M0 ${h - 0.03}L${w} ${h - 0.03}M0 .03L${w} .03`, css(BRONZE), 0.05, 'butt');
      const d = [...Array(Math.max(1, Math.floor(w / 0.26))).keys()].map((i) => { const x = 0.16 + i * 0.26; return i % 2 ? `M${x} .1L${x} .33M${x} .3L${x + 0.08} .22M${x} .22L${x + 0.08} .14` : `M${x - 0.05} .1L${x + 0.04} .33L${x + 0.09} .1M${x - 0.02} .18L${x + 0.07} .18`; }).join('');
      k.emit(d, L.glow, 0.35, 0.055);
      k.emit(d, '255,226,160', 1, 0.02);
    });
    // hammer resting on the face
    k.branch([[C + 0.75, C + 0.75, z + 0.3], [C + 0.5, C + 0.35, top + 0.6], [C + 0.2, C - 0.1, top + 1.35]], 0.13, 0.13, L.wood);
    k.up(C + 0.2, C - 0.1, top + 1.4, 0.95);
    k.g.rotate(0.5);
    k.glow.rotate(0.5);
    k.vol('M-.5 -.2L-.42 -.26L.42 -.26L.5 -.2L.5 .2L.42 .26L-.42 .26L-.5 .2Z', BRONZE, -0.5, 0.5, 0.025);
    k.fill('M-.5 .1L.5 .1L.5 .2L.42 .26L-.42 .26L-.5 .2Z', css(lighter(BRONZE, 0.35), 0.7));
    k.ink('M-.3 -.25L-.3 .25M.3 -.25L.3 .25', css(darker(BRONZE, 0.5)), 0.04);
    k.emit('M-.12 -.12L0 .15L.12 -.12Z', L.glow, 0.95, 0.045);
    k.mark(C + 0.2, C - 0.1, top + 1.8, 0.5);
    for (const [dx, dy] of [[1.05, -0.95], [-0.95, 1.05]] as const) {
      k.lathe(C + dx, C + dy, [[0.16, 0.16], [0.12, 0.3], [0.26, 0.58], [0.22, 0.58]], BRONZE, { top: [80, 34, 20] });
      k.halo(C + dx, C + dy, 0.75, 0.5, L.glow, 0.6);
      k.live('flame', C + dx, C + dy, 0.58, 0.45, L.glow);
      k.light(C + dx, C + dy, 3.4, L.glow);
    }
  },
  burrow(k, L) {
    k.foot(C, C, 1.3, 0.4);
    heap(k, C, C + 0.1, 0, 1.2, [L.metal, darker(L.metal, 0.25), [140, 136, 130], L.wood], 70, 0.12);
    const m = L.metal;
    const dark = darker(m, 0.35);
    // the scrap colossus: legs, boiler belly, bucket head, one lifted arm holding a lamp
    for (const s of [-1, 1]) {
      const [x, y] = [C + s * 0.34, C - s * 0.34];
      k.lathe(x, y, [[0.3, 0.3], [0.26, 0.5], [0.16, 0.54], [0.16, 1.05], [0.21, 1.08], [0.21, 1.24]], s > 0 ? darker(m, 0.1) : m, { bands: [[0.52, dark], [0.8, dark]] });
    }
    k.branch([[C - 0.55, C + 0.55, 2.15], [C - 0.95, C + 0.95, 1.85], [C - 0.9, C + 0.9, 1.35]], 0.2, 0.17, m);
    k.up(C - 0.9, C + 0.9, 1.22, 0.3);
    k.vol(gearPath(7), [150, 148, 146], -1, 1, 0.08);
    k.lathe(C, C, [[0.42, 1.2], [0.62, 1.36], [0.66, 1.75], [0.6, 2.15], [0.36, 2.34]], m, { bands: [[1.4, dark], [2.1, lighter(m, 0.3)]] });
    k.up(C + 0.45, C + 0.45, 1.72, 0.3);
    k.vol('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', dark, -1, 1, 0.08);
    k.emit('M0 .8A.8 .8 0 1 0 0 -.8A.8 .8 0 1 0 0 .8Z', '255,150,60', 0.9);
    k.ink('M-.8 0L.8 0M0 -.8L0 .8M-.55 -.55L.55 .55M-.55 .55L.55 -.55', css(dark), 0.12);
    // head
    k.lathe(C, C, [[0.26, 2.3], [0.34, 2.36], [0.38, 2.8], [0.3, 2.94]], lighter(m, 0.1), { bands: [[2.42, dark]] });
    k.up(C + 0.24, C + 0.24, 2.62, 0.42);
    k.fill('M-.56 -.02L.56 -.02L.56 .3L-.56 .3Z', '#2a2020');
    k.emit('M-.3 .14m-.11 0a.11 .11 0 1 0 .22 0a.11 .11 0 1 0 -.22 0ZM.3 .14m-.11 0a.11 .11 0 1 0 .22 0a.11 .11 0 1 0 -.22 0Z', L.glow);
    k.ink('M-.34 -.24L.34 -.24M-.2 -.32L-.2 -.16M0 -.32L0 -.16M.2 -.32L.2 -.16', '#2a2020', 0.05);
    for (const s of [-1, 1]) k.branch([[C + s * 0.26, C - s * 0.26, 2.8], [C + s * 0.5, C - s * 0.5, 2.95], [C + s * 0.62, C - s * 0.62, 3.2]], 0.12, 0.02, [150, 148, 146]);
    // lifted arm
    k.branch([[C + 0.55, C - 0.55, 2.15], [C + 0.95, C - 0.95, 2.4], [C + 0.95, C - 0.95, 3.0]], 0.2, 0.16, m);
    lamp(k, C + 0.95, C - 0.95, 3.0, 0.5, dark, L.glow);
    k.up(C, C + 0.1, 0);
    k.cloth(-0.02, 1.32, 0.5, 0.72, L.cloth, L.cloth2, 'torn');
    mushroom(k, C + 0.85, C + 0.95, 0.05, 0.3, 0.17, [96, 170, 150], L.glow);
    k.live('steam', C - 0.1, C - 0.2, 2.95, 0.5, '220,220,214');
    k.light(C + 0.5, C, 4.5, L.glow);
  },
  crystal(k, L) {
    const z = steps(k, L, true, 2);
    water(k, C, C, z + 0.01, 1.0, L.water, L.glow);
    const violet = mixRgb(L.leaf, L.cloth, 0.62);
    k.halo(C, C, 1.9, 1.9, L.glow, 0.42);
    const ring: [number, number, number, number, RGB][] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + 0.3;
      ring.push([Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0.85 + ((i * 7) % 4) * 0.22, 0.14 + ((i * 3) % 3) * 0.02, i % 3 ? L.leaf : violet]);
    }
    ring.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [x, y, h, r, c] of ring) if (x + y < 0) k.crystal(C + x, C + y, r, h, c, x * 0.6, y * 0.6, 0.75, z);
    k.crystal(C, C, 0.44, 3.2, L.leaf, 0.06, -0.06, 0.85, z);
    // the beating heart inside
    k.halo(C + 0.02, C + 0.02, 1.7, 0.75, '255,180,240', 0.85);
    k.up(C + 0.05, C + 0.05, 1.7, 0.5);
    k.emit('M0 -.42C-.62 0 -.44 .46 -.16 .42Q-.02 .4 0 .24Q.02 .4 .16 .42C.44 .46 .62 0 0 -.42Z', '255,214,246', 0.9);
    for (const [x, y, h, r, c] of ring) if (x + y >= 0) k.crystal(C + x, C + y, r, h * 0.8, c, x * 0.6, y * 0.6, 0.75, z);
    k.live('motes', C, C, 1.5, 1.4, L.glow);
    k.light(C, C, 5, L.glow);
  },
  dragonstone(k, L) {
    const z = steps(k, L, false, 2);
    k.lathe(C, C, [[0.95, z], [0.85, z + 0.35], [0.7, z + 0.55]], L.trim, { bands: [[z + 0.3, GOLD]] });
    const c = lighter(L.stone, 0.06);
    const b = z + 0.5;
    // Long Mẫu with her wings raised over the square
    k.branch([[C - 0.2, C - 0.2, b + 0.3], [C + 0.9, C - 0.9, b + 0.15], [C + 1.25, C - 0.35, b - 0.2], [C + 0.95, C + 0.6, b - 0.35]], 0.34, 0.06, darker(c, 0.1));
    for (const s of [-1, 1]) {
      k.up(C - 0.12, C - 0.12, b + 0.95, 2.05 * s, 2.05);
      k.vol('M.06 0C.16 .34 .3 .62 .46 .8L.52 .92L.56 .8C.72 .72 .86 .52 .9 .3Q.74 .38 .68 .16Q.54 .26 .46 0Q.34 .12 .28 -.12Q.16 -.02 .06 -.1Z', s > 0 ? darker(c, 0.26) : lighter(L.cloth, 0.06), s > 0 ? 0 : 0.9, s > 0 ? 0.9 : 0, 0.012, 0.35);
      k.ink('M.5 .84Q.56 .4 .46 .02M.52 .84Q.68 .5 .68 .18M.54 .82Q.8 .6 .9 .32M.48 .82Q.38 .4 .28 -.1', css(darker(c, 0.5), 0.8), 0.022);
      k.ink('M.06 -.04C.16 .34 .3 .62 .5 .84', css(s > 0 ? darker(c, 0.1) : c), 0.055);
    }
    k.mark(C, C, b + 2.5, 1.5);
    k.up(C, C, b, 1.35);
    k.vol('M-.36 0C-.5 .4 -.34 .8 -.12 1L.16 1C.34 .8 .48 .4 .34 0Z', c, -0.42, 0.42, 0.014);
    k.vol('M-.14 .04C-.2 .4 -.12 .74 .0 .94C.14 .74 .2 .4 .14 .04Z', mixRgb(c, GOLD, 0.45), -0.18, 0.18, 0.008);
    k.ink('M-.15 .2Q0 .26 .15 .2M-.16 .36Q0 .42 .16 .36M-.14 .52Q0 .58 .14 .52M-.1 .68Q0 .74 .11 .68', css(darker(c, 0.45), 0.7), 0.014);
    for (const s of [-1, 1]) {
      k.vol(`M${s * 0.2} .34C${s * 0.5} .4 ${s * 0.54} .1 ${s * 0.44} -.02L${s * 0.2} -.02Z`, darker(c, s > 0 ? 0.2 : 0.02), -0.5, 0.5, 0.014);
      for (const q of [0.24, 0.33, 0.42]) k.vol(`M${s * q - 0.035} .03L${s * q} -.09L${s * q + 0.035} .03Z`, [240, 226, 196], -0.5, 0.5, 0.006);
    }
    dragonHead(k, C - 0.02, C - 0.02, b + 1.05, 1.3, c, [236, 216, 176], L.glow);
    for (const [dx, dy] of [[1.05, -0.2], [-0.2, 1.05]] as const) {
      k.lathe(C + dx, C + dy, [[0.12, 0.32], [0.24, 0.56], [0.2, 0.56]], GOLD, { top: [80, 30, 20] });
      k.halo(C + dx, C + dy, 0.75, 0.5, L.glow, 0.5);
      k.live('flame', C + dx, C + dy, 0.56, 0.45, L.glow);
      k.light(C + dx, C + dy, 3.2, L.glow);
    }
  },
  crypt(k, L) {
    const z = steps(k, L, false, 2);
    // the ossuary: niches of skulls, an eternal pale fire, the one who keeps the names
    block(k, C - 0.85, C - 0.85, C + 0.85, C + 0.85, z, z + 0.95, skin(k, L), lighter(L.stone, 0.12));
    for (const p of [0, 1]) {
      if (p) k.east(C + 0.86, C, z + 0.14);
      else k.south(C, C + 0.86, z + 0.14);
      for (const u of [-0.54, 0, 0.54]) {
        const d = `M${u - 0.2} 0L${u - 0.2} .46Q${u - 0.2} .66 ${u} .7Q${u + 0.2} .66 ${u + 0.2} .46L${u + 0.2} 0Z`;
        k.fill(d, '#15151f');
        k.ink(d, css(lighter(L.stone, 0.25)), 0.03);
      }
    }
    for (const u of [-0.54, 0, 0.54]) {
      for (const [dz, n] of [[0.14, 2], [0.36, 1]] as const) for (let i = 0; i < n; i++) {
        skull(k, C + u + (i - (n - 1) / 2) * 0.17 + 0.03, C + 0.9, z + dz);
        skull(k, C + 0.9, C + u + (i - (n - 1) / 2) * 0.17 + 0.03, z + dz);
      }
    }
    k.box(C - 0.95, C - 0.95, C + 0.95, C + 0.95, z + 0.95, z + 1.07, L.trim);
    for (const [dx, dy] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) k.lathe(C + dx, C + dy, [[0.12, z + 1.07], [0.09, z + 1.3], [0.004, z + 1.85]], L.trim);
    k.lathe(C, C, [[0.42, z + 1.07], [0.36, z + 1.2]], L.stone);
    figure(k, C - 0.06, C - 0.06, z + 1.2, 1.75, L.stone, lighter(L.metal, 0.25), { body: 'robe', head: 'hood', hold: 'lantern', cape: true }, L.glow);
    k.lathe(C + 0.45, C + 0.45, [[0.1, z + 1.07], [0.24, z + 1.24], [0.2, z + 1.24]], L.metal);
    k.halo(C + 0.45, C + 0.45, z + 1.5, 0.9, L.glow, 0.65);
    k.live('flame', C + 0.45, C + 0.45, z + 1.22, 0.55, L.glow);
    k.live('motes', C, C, 1.4, 1.2, L.glow);
    k.light(C + 0.4, C + 0.4, 4.5, L.glow);
  },
  gothic(k, L) {
    const z = steps(k, L, false, 3);
    // the blood moon held between two black spires
    const spire = (dx: number): void => {
      const [x, y] = [C + dx, C - dx];
      block(k, x - 0.22, y - 0.22, x + 0.22, y + 0.22, z, z + 0.9, skin(k, L), L.stone);
      k.branch([[x, y, z + 0.85], [x + dx * 0.4, y - dx * 0.4, z + 1.7], [x + dx * 0.24, y - dx * 0.24, z + 2.7], [x - dx * 0.3, y + dx * 0.3, z + 3.5]], 0.34, 0.03, L.trim);
      for (const [q, h] of [[0.38, 1.4], [0.4, 1.95], [0.26, 2.5]]) k.branch([[x + dx * q, y - dx * q, z + h], [x + dx * (q + 0.24), y - dx * (q + 0.24), z + h + 0.12], [x + dx * (q + 0.3), y - dx * (q + 0.3), z + h + 0.36]], 0.09, 0.01, L.trim);
    };
    spire(-0.72);
    k.halo(C, C, z + 2.25, 1.7, '255,60,70', 0.55);
    k.up(C, C, z + 2.25, 0.82);
    k.vol('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', [186, 30, 44], -1, 1, 0.02, 0.3);
    k.emit('M0 1A1 1 0 1 0 0 -1A1 1 0 1 0 0 1Z', '255,70,70', 0.5);
    k.fill('M-.5 .4A.2 .17 0 1 0 -.1 .4A.2 .17 0 1 0 -.5 .4ZM.2 .1A.26 .22 0 1 0 .72 .1A.26 .22 0 1 0 .2 .1ZM-.4 -.36A.24 .2 0 1 0 .08 -.36A.24 .2 0 1 0 -.4 -.36ZM.2 -.6A.12 .1 0 1 0 .44 -.6A.12 .1 0 1 0 .2 -.6Z', 'rgba(110,8,26,.55)');
    k.ink('M-.93 .1A.94 .94 0 0 1 .1 .93', 'rgba(255,214,190,.8)', 0.05);
    figure(k, C + 0.05, C + 0.05, z, 1.55, lighter(L.stone, 0.18), L.cloth2, { body: 'dress', head: 'long', wings: 'bat', hold: 'bowl' }, '255,90,90');
    spire(0.72);
    for (const [dx, dy] of [[1.1, 0.35], [0.35, 1.1]] as const) {
      k.leaves(C + dx, C + dy, 0.24, 0.24, L.leaf, 28, 0.055, 0.7);
      blossoms(k, C + dx, C + dy, 0.32, 0.2, L.bloom, 8, 0.05, 0.6);
    }
    k.light(C, C, 4.8, '255,80,80');
  },
  infernal(k, L) {
    const z = steps(k, L, true, 2);
    // a sigil that burns, claws around a captive sun
    k.flat(z + 0.004);
    const star = [...Array(6).keys()].map((i) => { const a = ((i * 2) / 5) * 6.283 - 0.4; return `${i ? 'L' : 'M'}${(C + Math.cos(a) * 0.98).toFixed(3)} ${(C + Math.sin(a) * 0.98).toFixed(3)}`; }).join('');
    for (const [w, a, c] of [[0.13, 0.35, L.glow], [0.04, 1, '255,214,150']] as const) {
      k.emit(star, c, a, w);
      k.emit(`M${C + 1.04} ${C}A1.04 1.04 0 1 0 ${C - 1.04} ${C}A1.04 1.04 0 1 0 ${C + 1.04} ${C}`, c, a, w);
    }
    const claw = (a: number): void => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      k.branch([[C + c * 0.9, C + s * 0.9, z], [C + c * 1.2, C + s * 1.2, 1.2], [C + c * 0.95, C + s * 0.95, 2.4], [C + c * 0.3, C + s * 0.3, 3.35]], 0.42, 0.03, c + s > 0 ? L.stone : darker(L.stone, 0.12));
      for (const [q, h] of [[1.17, 0.9], [1.2, 1.5], [1.02, 2.15]]) k.branch([[C + c * q, C + s * q, h], [C + c * (q + 0.22), C + s * (q + 0.22), h + 0.1], [C + c * (q + 0.26), C + s * (q + 0.26), h + 0.32]], 0.11, 0.01, L.trim);
    };
    for (const a of [3.93, 2.36, 5.5]) claw(a);
    k.halo(C, C, 1.75, 1.7, L.glow, 0.75);
    k.orb(C, C, 1.75, 0.48, L.glow);
    k.live('flame', C, C, 1.95, 0.7, L.glow);
    for (const [dx, dy] of [[0.9, -0.9], [-0.9, 0.9]] as const) for (let i = 0; i < 6; i++) {
      k.up(C + dx * (0.55 + i * 0.09), C + dy * (0.55 + i * 0.09), 1.75 + i * 0.05, 0.07, i % 2 ? 0.04 : 0.06);
      k.ink('M1 0A1 1 0 1 0 -1 0A1 1 0 1 0 1 0', css(lighter(L.metal, 0.15)), 0.45);
    }
    claw(1.3);
    claw(0.28);
    k.light(C, C, 5, L.glow);
  },
  serpent(k, L) {
    const z = steps(k, L, false, 2);
    for (const [dx, dy] of [[-1.02, -1.02]] as const) k.lathe(C + dx, C + dy, [[0.18, 0.16], [0.13, 0.26], [0.12, 1.2], [0.2, 1.3]], L.stone, { bands: [[1.22, GOLD]] });
    torus(k, C, C, z + 0.26, 0.82, 0.52, L.trim, GOLD);
    torus(k, C, C, z + 0.68, 0.64, 0.46, lighter(L.trim, 0.04), GOLD);
    torus(k, C, C, z + 1.04, 0.44, 0.42, lighter(L.trim, 0.08), GOLD);
    k.halo(C, C, z + 2.4, 1.2, L.glow, 0.3);
    cobra(k, C, C, z + 1.05, 2.25, lighter(L.trim, 0.06), L.glow);
    for (const [dx, dy] of [[1.08, -0.7], [-0.7, 1.08], [1.05, 1.05]] as const) {
      k.lathe(C + dx, C + dy, [[0.14, 0.16], [0.09, 0.3], [0.24, 0.55], [0.2, 0.55]], GOLD, { top: [70, 40, 20] });
      k.halo(C + dx, C + dy, 0.7, 0.45, L.glow, 0.5);
      k.live('flame', C + dx, C + dy, 0.55, 0.4, L.glow);
    }
    k.light(C, C + 0.4, 4.5, L.glow);
  },
  coral(k, L) {
    const z = steps(k, L, true, 2);
    for (const [dx, dy, h, c] of [[-0.8, -0.4, 1.5, 0], [0.5, -0.85, 1.7, 1], [-0.95, 0.35, 1, 1], [0.95, -0.2, 1.05, 0]] as const) {
      const col: RGB = c ? [246, 180, 98] : L.leaf;
      for (const q of [-0.26, -0.08, 0.12, 0.3]) k.branch([[C + dx, C + dy, z - 0.05], [C + dx + q * 0.6, C + dy - q * 0.5, z + h * 0.5], [C + dx + q * 1.4, C + dy - q * 1.2, z + h * (1 - Math.abs(q) * 0.8)]], 0.14, 0.09, q > 0 ? lighter(col, 0.1) : col);
    }
    // the trident that pinned the city to the seabed, over the shell of the first queen
    k.lathe(C - 0.16, C - 0.16, [[0.08, z], [0.065, 2.7]], GOLD, { bands: [[1.4, lighter(GOLD, 0.4)], [1.5, lighter(GOLD, 0.4)]] });
    k.up(C - 0.16, C - 0.16, 2.6, 1.15);
    k.vol('M-.05 0L-.08 .16Q-.4 .16 -.42 .5L-.42 .8L-.52 .72L-.38 1.12L-.27 .74L-.33 .8L-.33 .52Q-.32 .28 -.05 .27L-.045 .86L-.13 .8L0 1.28L.13 .8L.045 .86L.05 .27Q.32 .28 .33 .52L.33 .8L.27 .74L.38 1.12L.52 .72L.42 .8L.42 .5Q.4 .16 .08 .16L.05 0Z', GOLD, -0.5, 0.5, 0.016);
    k.emit('M0 .27m-.07 0a.07 .07 0 1 0 .14 0a.07 .07 0 1 0 -.14 0Z', L.glow);
    k.mark(C - 0.16, C - 0.16, 3.9, 0.5);
    k.halo(C + 0.2, C + 0.2, z + 0.7, 1.4, L.glow, 0.4);
    shell(k, C + 0.2, C + 0.2, z + 0.16, 1.55);
    for (const [dx, dy, r] of [[0.95, 0.85, 0.16], [-0.3, 1.1, 0.13], [1.12, 0.3, 0.1]] as const) k.lathe(C + dx, C + dy, [[r, 0.16], [r * 1.15, 0.16 + r * 0.7], [r * 0.6, 0.16 + r * 1.5], [0.01, 0.16 + r * 2.4]], [250, 220, 206], { flutes: 5 });
    k.live('bubbles', C, C, 0.8, 1.6, '214,246,255');
    k.light(C + 0.2, C + 0.3, 4.8, L.glow);
  },
  divine(k, L) {
    const z = steps(k, L, true, 3);
    k.lathe(C, C, [[0.42, z], [0.42, z + 0.12], [0.27, z + 0.2], [0.23, z + 0.95], [0.38, z + 1.08], [0.38, z + 1.16]], L.stone, { flutes: 9, bands: [[z + 0.2, GOLD], [z + 1.04, GOLD]] });
    // armillary sphere: the eight courts turning around one light
    const cz = z + 2.15;
    k.halo(C, C, cz, 1.8, L.glow, 0.6);
    const ring = (rx: number, ry: number, rot: number, w: number, col: RGB, front: boolean): void => {
      k.up(C, C, cz);
      for (const g of [k.g, k.glow]) g.rotate(rot);
      const d = front ? `M${-rx} 0A${rx} ${ry} 0 0 0 ${rx} 0` : `M${-rx} 0A${rx} ${ry} 0 0 1 ${rx} 0`;
      k.ink(d, css(darker(col, 0.5)), w + 0.025);
      k.ink(d, css(front ? col : darker(col, 0.25)), w);
      if (front) k.ink(d, css(lighter(col, 0.6)), w * 0.3);
    };
    const R: [number, number, number, number, RGB][] = [[0.98, 0.98, 0, 0.09, GOLD], [0.92, 0.3, 0.5, 0.075, lighter(GOLD, 0.12)], [0.92, 0.3, -0.6, 0.075, L.stone], [0.86, 0.12, 0.05, 0.065, GOLD]];
    for (const r of R) ring(...r, false);
    k.orb(C, C, cz, 0.26, L.glow);
    k.up(C, C, cz);
    k.emit('M0 .62L.06 .1L.62 0L.06 -.1L0 -.62L-.06 -.1L-.62 0L-.06 .1Z', '255,250,226', 0.85);
    for (const r of R) ring(...r, true);
    k.mark(C, C, cz + 1, 0.9);
    for (const [i, col] of ['240,192,64', '80,160,230', '110,200,96', '224,140,70'].entries()) {
      const a = 0.785 + (i - 1.5) * 0.62;
      k.orb(C + Math.cos(a) * 1.18, C + Math.sin(a) * 1.18, 0.3, 0.07, col);
    }
    k.live('motes', C, C, 2, 1.4, L.glow);
    k.light(C, C, 5, L.glow);
  },
};
