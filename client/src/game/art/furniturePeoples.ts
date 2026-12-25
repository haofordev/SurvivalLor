/**
 * Furniture of the civilizations (2026-12-23). Materials follow the people through Pen.swap (archStyles.ts).
 * More kinds: furniturePeoples2.ts.
 */
import type { ArchStyle } from '../../../../shared/index';
import { archFire } from './archStyles';
import { C, candle, crystal, hn, legs, oakX, runeRing, stones, type Draw, type FurnKind } from './furnKit';
import type { FurnFx } from './furniture';
import { mat, type Mat } from './raster';
import { PEOPLE_FX2, PEOPLE_LIGHTS2, PEOPLE_MODELS2 } from './furniturePeoples2';

const throne: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.1;
  const Y = h / 2 - 0.08;
  p.box(-X, X, -Y, Y, 0, 0.12, C.stone, stones);
  p.box(-X + 0.08, X - 0.08, -Y, Y - 0.14, 0.12, 0.42, C.stoneD);
  p.box(-X + 0.12, X - 0.12, -Y + 0.12, Y - 0.16, 0.42, 0.5, C.red);
  for (const s of [-1, 1]) {
    p.box(s * (X - 0.06) - 0.06, s * (X - 0.06) + 0.06, -Y, Y - 0.12, 0.12, 0.68, C.stoneL);
    p.ball(s * (X - 0.06), Y - 0.14, 0.7, 0.07, C.gold);
    p.cap(s * (X - 0.06), -Y + 0.06, 0.6, s * (X - 0.06), -Y + 0.06, 1.62, 0.05, C.gold, 0.02);
  }
  p.box(-X + 0.08, X - 0.08, -Y, -Y + 0.12, 0.42, 1.4, C.stoneL, (s) => (s.ny > 0.7 && Math.abs(s.x) < X - 0.18 && s.u < 1.26 ? C.red : undefined));
  p.ball(0, -Y + 0.1, 1.5, 0.1, C.gold);
};
const COALS = new Map<string, Mat>();
const brazier: Draw = (p, { arch }) => {
  let coal = C.coal;
  if (arch && arch !== 'human') {
    const { rgb } = archFire(arch);
    coal = COALS.get(rgb) ?? mat(`#${rgb.split(',').map((v) => Math.round(+v * 0.8).toString(16).padStart(2, '0')).join('')}`, { flat: true });
    COALS.set(rgb, coal);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    p.cap(Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.5, 0.03, C.ironD);
  }
  p.cyl(0, 0, 0.46, 0.68, 0.16, C.iron, coal, 0.3, (s) => (s.u > 0.64 ? C.gold : undefined));
};
const column: Draw = (p) => {
  p.box(-0.32, 0.32, -0.32, 0.32, 0, 0.12, C.stoneD);
  p.cyl(0, 0, 0.12, 1.9, 0.24, C.stone, null, 0.21, (s) => ((s.t * 12) % 1 < 0.2 ? C.stoneD : undefined), 24);
  p.box(-0.3, 0.3, -0.3, 0.3, 1.9, 2.05, C.stoneL, (s) => (s.u < 1.94 ? C.gold : undefined));
};
const statue: Draw = (p) => {
  p.box(-0.32, 0.32, -0.32, 0.32, 0, 0.34, C.stoneD, stones);
  p.cyl(0, 0, 0.34, 0.95, 0.2, C.stoneL, null, 0.13);
  p.cap(0, 0, 0.95, 0, 0, 1.2, 0.16, C.stoneL);
  p.ball(0, 0, 1.45, 0.11, C.stoneL);
  p.cap(-0.17, 0, 1.22, -0.12, 0.17, 0.98, 0.045, C.stoneL);
  p.cap(0.17, 0, 1.22, 0.12, 0.17, 0.98, 0.045, C.stoneL);
  p.cap(0, 0.2, 0.42, 0, 0.2, 1.16, 0.026, C.gold);
};
/** Two shapes with the same body: a stone lid makes it a sarcophagus. */
const casket = (stone: boolean): Draw => (p, { w, h }) => {
  const X = w / 2 - 0.12;
  const Y = h / 2 - 0.1;
  p.box(-X, X, -Y, Y, 0, 0.38, stone ? C.stone : C.wal, stone ? stones : undefined);
  p.box(-X - 0.03, X + 0.03, -Y - 0.03, Y + 0.03, 0.38, 0.48, stone ? C.stoneL : C.walL, (s) => (s.nu > 0.5 && (Math.abs(s.x) < 0.035 || (Math.abs(s.y + Y * 0.45) < 0.035 && Math.abs(s.x) < X * 0.55)) ? C.gold : undefined));
};
const pool: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.04;
  const Y = h / 2 - 0.04;
  p.quad([-X, -Y, 0.01], [X, -Y, 0.01], [X, Y, 0.01], [-X, Y, 0.01], C.waterF, (s) => (Math.min(X - Math.abs(s.x), Y - Math.abs(s.y)) < 0.14 ? C.stoneL : undefined));
};
const stage: Draw = (p, { w, h }) => {
  p.box(-w / 2 + 0.03, w / 2 - 0.03, -h / 2 + 0.03, h / 2 - 0.03, 0, 0.05, C.oak, oakX);
};
const longTable: Draw = (p, { w, h }) => {
  legs(p, w - 0.1, h - 0.16, 0.5, C.oakD, 0.05);
  p.box(-w / 2 + 0.04, w / 2 - 0.04, -h / 2 + 0.12, h / 2 - 0.12, 0.5, 0.58, C.oak, (s) => (s.nu > 0.5 && Math.abs(s.y) < 0.13 ? C.red : oakX(s)));
  candle(p, 0, 0, 0.58);
  for (let i = 0; i < Math.floor(w * 2); i++) p.disc(-w / 2 + 0.3 + i * 0.5, i % 2 ? 0.24 : -0.24, 0.585, 0.09, C.white);
};
const cluster: Draw = (p, { seed }) => {
  crystal(p, 0, 0, 0, 0.17 + seed * 0.05, C.runeC);
  crystal(p, -0.24, 0.12, 0, 0.1, C.runeA);
  crystal(p, 0.23, 0.15, 0, 0.12, C.runeC);
  p.glow(0, 0, 0.4, 16, C.cyan);
};
const mushrooms: Draw = (p, { seed }) => {
  for (const [x, y, k] of [[0, -0.06, 1], [-0.24, 0.15, 0.6], [0.23, 0.17, 0.7 - seed * 0.2]] as const) {
    p.cap(x, y, 0, x, y, 0.42 * k, 0.06 * k, C.cream);
    p.cyl(x, y, 0.38 * k, 0.6 * k, 0.24 * k, C.teal, C.runeC, 0.06 * k);
  }
};
/** Shiny gold bleaches on faces turned up: coins are painted flat. */
const COIN = [mat('#d9a02e', { flat: true }), mat('#f0c552', { flat: true }), mat('#a9741d', { flat: true })] as const;
const goldPile: Draw = (p) => {
  p.cyl(0, 0.04, 0, 0.32, 0.38, COIN[0], COIN[1], 0.06, (s) => { const v = hn(s.t * 26, s.u * 24, 3); return v > 0.7 ? COIN[1] : v < 0.26 ? COIN[2] : undefined; });
  for (let i = 0; i < 7; i++) p.dot(Math.cos(i * 0.9) * 0.24, Math.sin(i * 0.9) * 0.24, 0.16, i % 3 ? C.fire : C.runeC, 2, 1);
};
const sigil: Draw = (p, { w, h }) => runeRing(p, Math.min(w, h) / 2 - 0.05, C.runeV);

export const PEOPLE_MODELS: Partial<Record<FurnKind, Draw>> = {
  throne, brazier, column, statue, coffin: casket(false), sarcophagus: casket(true), pool, stage, long_table: longTable, ...PEOPLE_MODELS2, crystal_cluster: cluster, mushrooms, gold_pile: goldPile, sigil,
};
export const PEOPLE_HANGING: readonly FurnKind[] = ['chains', 'mirror'];
export const PEOPLE_FLAT: readonly FurnKind[] = ['sigil', 'stage', 'pool'];
/** Light radius in tiles, in the fire colour of the people. */
export const PEOPLE_LIGHTS: Partial<Record<FurnKind, number>> = { brazier: 4.2, crystal_cluster: 2.6, sigil: 2.2, mushrooms: 1.8, ...PEOPLE_LIGHTS2 };
export const PEOPLE_FX: Partial<Record<FurnKind, (w: number, h: number, arch?: ArchStyle) => readonly FurnFx[]>> = {
  brazier: (_w, _h, arch) => [{ k: 'fire', x: 0, y: 0, u: 0.66, size: 0.42, rgb: arch && arch !== 'human' ? archFire(arch).rgb : '' }],
  sigil: (w, _h, arch) => [{ k: 'motes', x: 0, y: 0, u: 0.1, size: w * 0.4, rgb: archFire(arch).rgb }],
  ...PEOPLE_FX2,
};
