/**
 * The 19 effect families of the class data (SkillFx): colours, particle picture and motion. One table for skill effects (fx.ts),
 * class auras and gems (classOutfit.ts, characters.ts) and minion puffs, so a fire mage, its robe and its fireball agree.
 */
import type { SkillFx } from '../../../../shared/index';
import { SKILLS } from '../../../../shared/index';
import { pix } from './icons';
import { hexRgb } from './raster';

/** How particles move: rise (float up), fall (rain down), fly (thrown out, gravity), swirl (circle), strike (flash in place). */
export type SkinMove = 'rise' | 'fall' | 'fly' | 'swirl' | 'strike';
/** Ground texture of a lasting area. */
export type SkinGround = 'rune' | 'blot' | 'crack' | 'flame' | 'swirl';

export interface Skin {
  id: SkillFx;
  /** #hex: bright core, main colour, dark edge. */
  hex: [string, string, string];
  /** The same as "r,g,b". */
  core: string;
  mid: string;
  dark: string;
  move: SkinMove;
  ground: SkinGround;
  /** Runes only: points of the inscribed star (0 = a cross). */
  points: number;
  /** Particle picture (built once). */
  bit: () => HTMLCanvasElement;
}

/** Particle pictures: k dark edge, m main, c core. */
const BITS = {
  spark: ['....c', '...m.', '..c..', '.m...', 'm....'],
  drop: ['..k..', '.kmk.', 'kmcmk', 'kmmmk', '.kkk.'],
  shard: ['..k..', '.kck.', 'kcmmk', '.kmk.', '..k..'],
  plus: ['..m..', '..c..', 'mcccm', '..c..', '..m..'],
  dart: ['.k.', 'kmk', 'kmk', 'kmk', '.c.', 'ccc', '.c.'],
  smoke: ['.kkk.', 'kmmmk', 'kmcmk', 'kmmkk', '.kk..'],
  flame: ['..m...', '..mm..', '.mcm..', 'mmccm.', 'mcccmk', '.mcmk.'],
  ice: ['..c..', '.kck.', '.kmk.', 'kcmmk', 'kcmmk', '.kmk.', '..k..'],
  zig: ['..cc', '.cc.', 'cccc', '.mc.', 'mc..', 'm...'],
  rock: ['.kkk.', 'kcmmk', 'kmmmk', 'kmmkk', '.kkk.'],
  rune: ['..c..', '.c.c.', 'c.m.c', '.c.c.', '..c..'],
  leaf: ['...kk', '..kck', '.kcmk', 'kcmk.', 'kkk..'],
  bubble: ['.kkk.', 'kccmk', 'kcmmk', 'kmmmk', '.kkk.'],
  wisp: ['..m..', '..mm.', '.mcm.', 'mcccm', 'mcccm', '.mmm.'],
  bone: ['kk...', 'kck..', '.kck.', '..kck', '...kk'],
  fang: ['m...m', 'mm.mm', 'mcmcm', '.mmm.', '..m..'],
  curl: ['.ccc.', 'c...c', '..c.c', '...cm', '.mmm.'],
  star: ['...c...', '...c...', '.cccm..', 'ccccccm', '..ccm..', '...m...', '...m...'],
  flask: ['.kk.', '.cc.', 'kmmk', 'mccm', 'mmmm', '.mm.'],
};

const skin = (id: SkillFx, hex: [string, string, string], shape: keyof typeof BITS, move: SkinMove, ground: SkinGround, points = 5): Skin => ({
  id, hex, move, ground, points,
  core: hexRgb(hex[0]).join(','),
  mid: hexRgb(hex[1]).join(','),
  dark: hexRgb(hex[2]).join(','),
  bit: () => pix(`skin_${id}`, BITS[shape], { c: hex[0], m: hex[1], k: hex[2] }),
});

export const SKINS: Record<SkillFx, Skin> = {
  slash: skin('slash', ['#ffffff', '#ffe2a8', '#8a6a3a'], 'spark', 'fly', 'swirl'),
  blood: skin('blood', ['#ff8a7a', '#d0202c', '#4a0810'], 'drop', 'fly', 'blot'),
  steel: skin('steel', ['#ffffff', '#b4c4d8', '#48566a'], 'shard', 'swirl', 'swirl'),
  holy: skin('holy', ['#fffbe0', '#ffd45a', '#a8741a'], 'plus', 'rise', 'rune', 0),
  arrow: skin('arrow', ['#f4ecd8', '#c8e07a', '#5a4020'], 'dart', 'fall', 'crack'),
  shadow: skin('shadow', ['#b89aff', '#5a3a9a', '#1a1030'], 'smoke', 'rise', 'blot'),
  fire: skin('fire', ['#fff0a0', '#ff7a22', '#8a1c08'], 'flame', 'rise', 'flame'),
  ice: skin('ice', ['#f4fdff', '#7ed0ff', '#2a62a8'], 'ice', 'fall', 'crack'),
  lightning: skin('lightning', ['#ffffe0', '#ffe040', '#7a5ae0'], 'zig', 'strike', 'crack'),
  earth: skin('earth', ['#e0c090', '#a87840', '#4a3018'], 'rock', 'fly', 'crack'),
  arcane: skin('arcane', ['#ffe0ff', '#c860ff', '#4a1a8a'], 'rune', 'swirl', 'rune', 6),
  nature: skin('nature', ['#e0ffb0', '#6acc48', '#1e5a1c'], 'leaf', 'swirl', 'blot'),
  poison: skin('poison', ['#e8ff8a', '#9ad02a', '#2e4a0c'], 'bubble', 'rise', 'blot'),
  spirit: skin('spirit', ['#f0fffc', '#66dcd0', '#1c6470'], 'wisp', 'rise', 'rune', 4),
  bone: skin('bone', ['#fffbec', '#d8cca8', '#5e5238'], 'bone', 'fly', 'crack'),
  demon: skin('demon', ['#ffb0c8', '#e01a5a', '#3a0420'], 'fang', 'rise', 'rune', 5),
  wind: skin('wind', ['#ffffff', '#a8ecd8', '#3a8a80'], 'curl', 'swirl', 'swirl'),
  star: skin('star', ['#ffffff', '#a0b0ff', '#3a3aa8'], 'star', 'fall', 'rune', 5),
  potion: skin('potion', ['#ffe0f4', '#f070b0', '#7a2058'], 'flask', 'rise', 'blot'),
};

/** Effect family of a skill: its own, else by what it does. */
export function skinOfSkill(id: string): Skin {
  const d = SKILLS[id];
  if (d?.fx) return SKINS[d.fx];
  return d?.heal ? SKINS.holy : d?.dmgType === 'ranged' ? SKINS.arrow : d?.dmgType === 'magic' ? SKINS.arcane : SKINS.slash;
}
