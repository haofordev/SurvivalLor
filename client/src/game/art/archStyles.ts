/**
 * What the peoples build their furniture from (civilizations, 2026-12-23): material swaps for every model of furniture.ts and
 * furniturePeoples.ts, and the colour of their fires.
 */
import type { ArchStyle } from '../../../../shared/index';
import { C } from './furnKit';
import { mat, type Mat } from './raster';

/** wood (base, dark, light), stone (dark, base, light), cloth (base, dark), metal of the fittings. */
interface Look {
  wood: [string, string, string];
  stone: [string, string, string];
  cloth: [string, string];
  trim: string;
  fire: [number, number, number];
}
const LOOKS: Record<Exclude<ArchStyle, 'human'>, Look> = {
  treehouse: { wood: ['#b08a55', '#7d6238', '#cdaa70'], stone: ['#6d7a5c', '#8b9a74', '#a9b88c'], cloth: ['#4f8f5a', '#33633f'], trim: '#c9d489', fire: [190, 255, 150] },
  dwarfhall: { wood: ['#6f4a30', '#4b3020', '#8d6242'], stone: ['#54565e', '#70737c', '#8d9099'], cloth: ['#8f3230', '#662224'], trim: '#e0ad42', fire: [255, 165, 80] },
  burrow: { wood: ['#8a6a44', '#5f472c', '#a78557'], stone: ['#5d5244', '#7a6c58', '#94856d'], cloth: ['#8a7a33', '#5f5523'], trim: '#b2743f', fire: [255, 190, 90] },
  crystal: { wood: ['#6f8fc0', '#4b6796', '#96b4dc'], stone: ['#5b6f9c', '#7f95c2', '#a9bce0'], cloth: ['#7a6ad0', '#5146a0'], trim: '#a9ecf5', fire: [130, 210, 255] },
  dragonstone: { wood: ['#4d3a38', '#332625', '#6a504c'], stone: ['#3b3638', '#544d50', '#70676a'], cloth: ['#a8431f', '#752b16'], trim: '#e2a33c', fire: [255, 130, 60] },
  crypt: { wood: ['#59524c', '#3b3632', '#766d64'], stone: ['#5f625c', '#7e8078', '#a3a396'], cloth: ['#4b5a52', '#313d37'], trim: '#9aa88f', fire: [130, 255, 190] },
  gothic: { wood: ['#4a2a2c', '#2f1a1d', '#683c3d'], stone: ['#3d3a44', '#56525f', '#736e7e'], cloth: ['#92202f', '#631521'], trim: '#c9b27a', fire: [255, 110, 100] },
  infernal: { wood: ['#46283a', '#2c1826', '#633a52'], stone: ['#352c3a', '#4d4153', '#685970'], cloth: ['#8a2a66', '#5c1a45'], trim: '#e07a3a', fire: [255, 90, 140] },
  serpent: { wood: ['#96693a', '#694625', '#b58752'], stone: ['#a08657', '#c0a572', '#d9c190'], cloth: ['#2f8a72', '#1f5f50'], trim: '#e0bb4a', fire: [150, 255, 140] },
  coral: { wood: ['#c98a7e', '#96605a', '#e3ada0'], stone: ['#6f97a0', '#93bac0', '#bcd9da'], cloth: ['#2f7f9c', '#1f576e'], trim: '#f0d9c0', fire: [120, 235, 255] },
  divine: { wood: ['#d9c79c', '#ab9768', '#efe2bf'], stone: ['#b3b0a8', '#d8d5cc', '#f0eee6'], cloth: ['#5a7fc4', '#3d5a94'], trim: '#e8bf52', fire: [255, 236, 170] },
};
const SWAPS = new Map<ArchStyle, ReadonlyMap<Mat, Mat>>();

/** null = human: everything as it is. */
export function archSwap(a?: ArchStyle): ReadonlyMap<Mat, Mat> | null {
  if (!a || a === 'human') return null;
  let m = SWAPS.get(a);
  if (!m) {
    const l = LOOKS[a];
    const [w, wd, wl] = l.wood.map((c) => mat(c));
    const [sd, s, sl] = l.stone.map((c) => mat(c));
    const [c, cd] = l.cloth.map((h) => mat(h));
    m = new Map<Mat, Mat>([
      [C.oak, w], [C.oakD, wd], [C.oakL, wl], [C.pine, wl], [C.pineD, w], [C.pineL, wl], [C.wal, w], [C.walD, wd], [C.walL, wl],
      [C.stone, s], [C.stoneD, sd], [C.stoneL, sl], [C.slate, sd], [C.brick, s], [C.brickD, sd], [C.brickL, sl], [C.mortar, sd],
      [C.red, c], [C.redD, cd], [C.gold, mat(l.trim, { shiny: true })], [C.brass, mat(l.trim, { shiny: true })],
    ]);
    SWAPS.set(a, m);
  }
  return m;
}

const HUMAN_FIRE: [number, number, number] = [255, 180, 90];
export function archFire(a?: ArchStyle): { light: [number, number, number]; rgb: string } {
  const light = a && a !== 'human' ? LOOKS[a].fire : HUMAN_FIRE;
  return { light, rgb: light.join(',') };
}
