/**
 * Pixel-art people (players): class outfits, body m/f, skin, 8 hair styles, worn armor tier, held weapon, and the
 * animation poses (idle, walk, run, attack per weapon, cast, hurt, death, reach). Built into PixelSprites by Raster.
 */
import { LOOK_HAIR_COLORS, LOOK_SKINS } from '../../../../shared/index';
import type { ClassId, ItemId } from '../../../../shared/index';
import { RASTER, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

export type V3 = [number, number, number];

export type WeaponKind = 'none' | 'sword' | 'greatsword' | 'knife' | 'spear' | 'bow' | 'staff' | 'axe' | 'pick' | 'hammer' | 'scepter' | 'item' | 'rod';
/** sleep (survival 2026-12-18): lying on the back, breathing (2 frames). */
export type HumanAnim = 'idle' | 'walk' | 'run' | 'attack' | 'cast' | 'hurt' | 'death' | 'reach' | 'sleep';
export const HUMAN_ANIMS: HumanAnim[] = ['idle', 'walk', 'run', 'attack', 'cast', 'hurt', 'death', 'reach', 'sleep'];
export const HUMAN_FRAMES: Record<HumanAnim, number> = { idle: 4, walk: 8, run: 8, attack: 6, cast: 4, hurt: 1, death: 6, reach: 4, sleep: 2 };

const WEAPON_OF: Partial<Record<ItemId, WeaponKind>> = {
  stone_sword: 'sword',
  guardian_sword: 'greatsword',
  hunter_knife: 'knife',
  spear: 'spear',
  bow: 'bow',
  wood_staff: 'staff',
  stone_axe: 'axe',
  stone_pickaxe: 'pick',
  crystal_hammer: 'hammer',
  royal_scepter: 'scepter',
  fishing_rod: 'rod',
};
export const WEAPON_KINDS: WeaponKind[] = ['none', 'sword', 'greatsword', 'knife', 'spear', 'bow', 'staff', 'axe', 'pick', 'hammer', 'scepter', 'item', 'rod'];

export function weaponKind(held: ItemId | null | undefined): WeaponKind {
  if (!held) return 'none';
  return WEAPON_OF[held] ?? 'item';
}

export interface HumanSpec {
  cls: ClassId | null;
  body: 'm' | 'f';
  skin: number;
  hair: number;
  hairColor: number;
  /** Worn armor gear tier 0 (none) .. 3. */
  tier: number;
  weapon: WeaponKind;
  /** Worn cloak (gear part 'cloak', survival 2026-12-18): 0 none, 1 warm cloak, 2 raincoat, 3 winter coat. Missing = 0. */
  cloak?: number;
}

// ---------------------------------------------------------------- vector helpers

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Two-bone IK: elbow / knee between root a and end b, bending toward `hint`. Returns [joint, clampedEnd]. */
export function ik(a: V3, b: V3, l1: number, l2: number, hint: V3): [V3, V3] {
  let d = sub(b, a);
  let dl = len(d);
  const max = (l1 + l2) * 0.999;
  if (dl > max) {
    d = mul(d, max / dl);
    b = add(a, d);
    dl = max;
  }
  dl = Math.max(1e-4, dl);
  const axis = mul(d, 1 / dl);
  const along = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  let perp = sub(hint, mul(axis, dot3(hint, axis)));
  if (len(perp) < 1e-4) perp = [0, 0, 1];
  perp = norm(perp);
  return [add(add(a, mul(axis, along)), mul(perp, h)), b];
}

/** Keyframe track: [time, value…]; returns the eased interpolation at e. */
export function track<T extends V3 | number>(keys: [number, T][], e: number): T {
  if (e <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (e <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const t = smooth((e - t0) / Math.max(1e-6, t1 - t0));
      if (typeof v0 === 'number') return lerp(v0, v1 as number, t) as T;
      return lerpV(v0 as V3, v1 as V3, t) as T;
    }
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- palettes

const DARK = mat('#1c1418', { flat: true });
const WHITE_EYE = mat('#f4efe6', { flat: true });
const STEEL = mat('#a9b3c0', { shiny: true });
const STEEL_DARK = mat('#6f7986', { shiny: true });
const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const WOOD = mat('#8a5a32');
const WOOD_DARK = mat('#5e3a20');
const STONE = mat('#8e8a82', { shiny: true });
const STRING = mat('#e8e2d0', { flat: true });
const CRYSTAL = mat('#4fc3f7', { shiny: true });
const CRYSTAL_GLOW = mat('#9ff0ff', { emissive: true });
const ROYAL = mat('#ffc940', { shiny: true });
const STAFF_ORB = mat('#7dff8a', { emissive: true });
const SCEPTER_ORB = mat('#ffe27a', { emissive: true });
const RUNE = mat('#8fd8ff', { emissive: true });
const FLETCH = mat('#f0ece0');
const FLETCH_RED = mat('#c83a2a');
const CHAIN = mat('#7d858f', { shiny: true });
const PLAID = mat('#a85a2a');
const SCARF = mat('#a83a2a');
const MOUTH = mat('#9a4a44', { flat: true });

interface Outfit {
  shirt: Mat;
  sleeve: Mat;
  forearm: Mat | null; // null = skin
  glove: Mat | null; // null = bare hand
  pants: Mat;
  shin: Mat;
  boots: Mat;
  belt: Mat;
  buckle: Mat;
  pauldron: Mat | null;
  pauldronR: number;
  cape: Mat | null;
  capeTrim: Mat | null;
  capeLen: number; // bottom u
  hood: Mat | null;
  helmet: boolean;
  robe: Mat | null;
  skirt: Mat | null;
  circlet: boolean;
  quiver: boolean;
  shield: boolean;
  /** Torso detail shader (class look). */
  torso: (s: Sample, sh: TorsoCtx) => Mat | undefined;
  sleeveWide: number;
  // ---- round B (2026-12-18) extras; missing = the round 1 look (druid colors for robe / cuffs, green hood rim).
  /** Hood rim color. */
  hoodRim?: Mat;
  /** Robe hem band and front seam. */
  robeHem?: Mat;
  robeSeam?: Mat;
  /** Cuff of wide sleeves. */
  cuff?: Mat;
  /** Short mantle over the shoulders (druid: green). */
  mantle?: Mat;
  /** Accessories drawn on top (see drawExtras). */
  extras?: Extra[];
}

/**
 * Accessories of the round B classes: hardhat (gatherer), goggles + toolbelt (engineer), mask (assassin), wizard hat
 * + flame in hand (elementalist), wisps (summoner), leaves on shoulders + leaf crown (forest saint), lantern (night
 * warden), fur collar (hunter), traveler hat + backpack (wanderer), healer cross badge.
 */
type Extra = 'hardhat' | 'goggles' | 'toolbelt' | 'mask' | 'wizhat' | 'flame' | 'wisps' | 'leaves' | 'lantern' | 'fur' | 'hat' | 'pack';

interface TorsoCtx {
  beltU: number;
  chestU: number;
  tier: number;
  base: Mat;
}

const CLOTH = {
  linen: mat('#bfa47a'),
  linenDark: mat('#8f7656'),
  brownPants: mat('#5b4634'),
  red: mat('#b3302a'),
  redDark: mat('#7a1e1e'),
  green: mat('#4f7a36'),
  greenDark: mat('#36572a'),
  hood: mat('#3f6230'),
  rangerPants: mat('#5c4630'),
  blue: mat('#2f5fae'),
  blueDark: mat('#22447e'),
  purple: mat('#6d3f92'),
  purpleDark: mat('#4a2a66'),
  mantle: mat('#4e7a3a'),
  vest: mat('#8a5a32'),
  royalVest: mat('#7a2440'),
  crystalPlate: mat('#3f9fd8', { shiny: true }),
};

function tierTorso(s: Sample, c: TorsoCtx, cls: ClassId | null): Mat | undefined {
  if (c.tier === 3) {
    if (s.u > c.chestU + 0.035) return ROYAL; // gold collar
    if (Math.abs(s.u - c.beltU) < 0.024) return ROYAL; // gold waist trim
  }
  if (c.tier === 1 && cls) {
    // leather bandolier across the chest
    if (Math.abs(s.u - (c.chestU - 0.06) + s.r * 1.1) < 0.02) return LEATHER;
  }
  if (c.tier === 2 && cls) {
    if (s.nf > 0.4 && s.u > c.chestU - 0.12 && s.u < c.chestU + 0.02 && Math.abs(s.r) < 0.06) return CRYSTAL;
  }
  return undefined;
}

function outfitOf(cls: ClassId | null, tier: number): Outfit {
  const beltFx = (s: Sample, c: TorsoCtx): Mat | undefined => {
    if (Math.abs(s.u - c.beltU) < 0.018) return s.nf > 0.8 && Math.abs(s.r) < 0.022 ? (c.tier === 3 ? ROYAL : GOLD) : LEATHER_DARK;
    return undefined;
  };
  switch (cls) {
    case 'warrior':
      return {
        shirt: STEEL, sleeve: CHAIN, forearm: STEEL, glove: STEEL_DARK, pants: mat('#3a2c28'), shin: STEEL, boots: STEEL_DARK,
        belt: LEATHER_DARK, buckle: GOLD, pauldron: STEEL, pauldronR: 0.075, cape: CLOTH.red, capeTrim: GOLD, capeLen: 0.2,
        hood: null, helmet: false, robe: null, skirt: CLOTH.redDark, circlet: false, quiver: false, shield: false, sleeveWide: 0,
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (s.nf > 0.25 && Math.abs(s.r) < 0.04 && s.u < c.chestU + 0.02) return CLOTH.red; // tabard stripe
          if (s.u > c.chestU + 0.04) return CHAIN;
          return undefined;
        },
      };
    case 'ranger':
      return {
        shirt: CLOTH.green, sleeve: LEATHER, forearm: LEATHER_DARK, glove: LEATHER_DARK, pants: CLOTH.rangerPants, shin: CLOTH.rangerPants,
        boots: mat('#3e2a1c'), belt: LEATHER_DARK, buckle: GOLD, pauldron: null, pauldronR: 0, cape: CLOTH.greenDark, capeTrim: null,
        capeLen: 0.32, hood: CLOTH.hood, helmet: false, robe: null, skirt: null, circlet: false, quiver: true, shield: false, sleeveWide: 0,
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r * 1.0) < 0.017) return LEATHER; // quiver strap
          if (s.nf > 0.5 && Math.abs(s.r) < 0.012 && s.u > c.chestU - 0.04) return CLOTH.greenDark; // laces
          return undefined;
        },
      };
    case 'guardian':
      return {
        shirt: STEEL, sleeve: STEEL, forearm: STEEL, glove: STEEL_DARK, pants: STEEL_DARK, shin: STEEL, boots: STEEL_DARK,
        belt: LEATHER_DARK, buckle: GOLD, pauldron: STEEL, pauldronR: 0.09, cape: CLOTH.blueDark, capeTrim: null, capeLen: 0.12,
        hood: null, helmet: true, robe: null, skirt: CLOTH.blue, circlet: false, quiver: false, shield: true, sleeveWide: 0.008,
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          // blue surcoat front with a gold cross
          if (s.nf > 0.2 && Math.abs(s.r) < 0.065 && s.u < c.chestU + 0.03) {
            if ((Math.abs(s.r) < 0.012 && s.u > c.beltU + 0.04) || (Math.abs(s.u - (c.chestU - 0.04)) < 0.012 && Math.abs(s.r) < 0.04)) return GOLD;
            return CLOTH.blue;
          }
          return undefined;
        },
      };
    case 'druid':
      return {
        shirt: CLOTH.purple, sleeve: CLOTH.purple, forearm: CLOTH.purple, glove: null, pants: CLOTH.purpleDark, shin: CLOTH.purpleDark,
        boots: LEATHER_DARK, belt: CLOTH.mantle, buckle: GOLD, pauldron: null, pauldronR: 0, cape: null, capeTrim: null, capeLen: 0,
        hood: null, helmet: false, robe: CLOTH.purple, skirt: null, circlet: true, quiver: false, shield: false, sleeveWide: 0.03, mantle: CLOTH.mantle,
        torso: (s, c) => {
          const t = tierTorso(s, c, cls);
          if (t) return t;
          if (Math.abs(s.u - (c.chestU - 0.02) + s.r * 1.3) < 0.02) return CLOTH.mantle; // green sash
          if (Math.abs(s.u - c.beltU) < 0.016) return CLOTH.mantle;
          if (s.nf > 0.4 && Math.abs(s.r) < 0.014) return CLOTH.purpleDark; // robe seam
          return undefined;
        },
      };
    // ---------------------------------------------------------------- round B classes (2026-12-18)
    case 'hunter': {
      // fur and leather: brown jerkin, fur shoulders and collar, short pelt cape, quiver; bow is the starter weapon
      const jerkin = mat('#7a5232');
      const fur = mat('#a08a6a');
      return {
        shirt: jerkin, sleeve: LEATHER, forearm: LEATHER_DARK, glove: LEATHER_DARK, pants: mat('#4a4030'), shin: mat('#4a4030'),
        boots: mat('#3e2a1c'), belt: LEATHER_DARK, buckle: mat('#e8dcc0'), pauldron: fur, pauldronR: 0.08, cape: mat('#8a6e4e'),
        capeTrim: fur, capeLen: 0.36, hood: null, helmet: false, robe: null, skirt: null, circlet: false, quiver: true, shield: false,
        sleeveWide: 0, extras: ['fur'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r * 1.0) < 0.017) return LEATHER_DARK; // quiver strap
          if (s.nf > 0.3 && Math.abs(Math.sin(s.u * 160 + s.r * 40)) > 0.94) return fur; // fur patches
          return undefined;
        },
      };
    }
    case 'gatherer': {
      // work clothes: orange work shirt with rolled sleeves, denim overalls, work gloves, yellow hard hat
      const shirt = mat('#c8783a');
      const denim = mat('#3a5a8a');
      return {
        shirt, sleeve: shirt, forearm: null, glove: mat('#c8a060'), pants: denim, shin: denim, boots: mat('#5a3a1c'),
        belt: LEATHER_DARK, buckle: STEEL, pauldron: null, pauldronR: 0, cape: null, capeTrim: null, capeLen: 0, hood: null,
        helmet: false, robe: null, skirt: null, circlet: false, quiver: false, shield: false, sleeveWide: 0, extras: ['hardhat'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls);
          if (t) return t;
          // overall bib and straps
          if (s.nf > 0.1 && Math.abs(s.r) < 0.05 && s.u < c.chestU - 0.01) return s.nf > 0.7 && Math.abs(s.r) < 0.012 && Math.abs(s.u - (c.chestU - 0.06)) < 0.015 ? STEEL : denim;
          if (Math.abs(Math.abs(s.r) - 0.045) < 0.012 && s.u >= c.chestU - 0.01) return denim;
          if (s.u < c.beltU + 0.01) return denim;
          if (Math.abs(Math.sin(s.u * 90)) > 0.93 || Math.abs(Math.sin(s.r * 90)) > 0.95) return PLAID; // plaid
          return undefined;
        },
      };
    }
    case 'engineer': {
      // steel-blue work coat, leather apron, tool belt with pouches, brass goggles on the forehead
      const coat = mat('#4a5a6a');
      const apron = mat('#7a5232');
      return {
        shirt: coat, sleeve: coat, forearm: LEATHER, glove: LEATHER_DARK, pants: mat('#3a3a40'), shin: mat('#3a3a40'), boots: LEATHER_DARK,
        belt: LEATHER_DARK, buckle: GOLD, pauldron: STEEL_DARK, pauldronR: 0.06, cape: null, capeTrim: null, capeLen: 0, hood: null,
        helmet: false, robe: null, skirt: apron, circlet: false, quiver: false, shield: false, sleeveWide: 0, extras: ['goggles', 'toolbelt'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (s.nf > 0.35 && Math.abs(s.r) < 0.055 && s.u < c.chestU + 0.01) return Math.abs(s.u - (c.chestU - 0.08)) < 0.02 && s.nf > 0.8 ? LEATHER_DARK : apron; // apron + pocket
          if (Math.abs(Math.abs(s.r) - 0.05) < 0.01 && s.nf > 0 && s.u >= c.chestU + 0.01) return LEATHER_DARK; // apron straps
          return undefined;
        },
      };
    }
    case 'healer': {
      // white robe with teal trim, teal cross on the chest, teal mantle
      const white = mat('#eae6dc');
      const teal = mat('#3fb0a0');
      const tealDark = mat('#2a7a70');
      return {
        shirt: white, sleeve: white, forearm: white, glove: null, pants: mat('#cfc8b8'), shin: mat('#cfc8b8'), boots: mat('#8a6a4a'),
        belt: teal, buckle: GOLD, pauldron: null, pauldronR: 0, cape: null, capeTrim: null, capeLen: 0, hood: null, helmet: false,
        robe: white, skirt: null, circlet: false, quiver: false, shield: false, sleeveWide: 0.03, robeHem: teal, robeSeam: tealDark, cuff: teal,
        mantle: teal,
        torso: (s, c) => {
          const t = tierTorso(s, c, cls);
          if (t) return t;
          if (Math.abs(s.u - c.beltU) < 0.016) return teal;
          // teal cross
          if (s.nf > 0.55 && ((Math.abs(s.r) < 0.012 && Math.abs(s.u - (c.chestU - 0.08)) < 0.05) || (Math.abs(s.u - (c.chestU - 0.07)) < 0.012 && Math.abs(s.r) < 0.04))) return teal;
          return undefined;
        },
      };
    }
    case 'assassin': {
      // dark leathers, purple sash, dark hood and a face mask, short scarf
      const dark = mat('#2a2530');
      const purple = mat('#5a2a6a');
      return {
        shirt: dark, sleeve: dark, forearm: LEATHER_DARK, glove: mat('#1a1418'), pants: mat('#24202a'), shin: mat('#24202a'), boots: mat('#18141a'),
        belt: purple, buckle: STEEL, pauldron: null, pauldronR: 0, cape: purple, capeTrim: null, capeLen: 0.46, hood: mat('#2a2230'),
        helmet: false, robe: null, skirt: null, circlet: false, quiver: false, shield: false, sleeveWide: 0, hoodRim: purple, extras: ['mask'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (Math.abs(s.u - (c.chestU - 0.03) + s.r * 1.2) < 0.02) return purple; // sash
          if (s.nf > 0.5 && Math.abs(s.r - 0.03) < 0.008 && s.u < c.chestU) return STEEL_DARK; // knife sheath
          return undefined;
        },
      };
    }
    case 'elementalist': {
      // orange-red robe, glowing ember hem, gold sash, pointed hat, a flame in the left hand
      const robe = mat('#c8401a');
      const dark = mat('#7a1e10');
      return {
        shirt: robe, sleeve: robe, forearm: robe, glove: null, pants: dark, shin: dark, boots: LEATHER_DARK, belt: GOLD, buckle: ROYAL,
        pauldron: null, pauldronR: 0, cape: null, capeTrim: null, capeLen: 0, hood: null, helmet: false, robe, skirt: null, circlet: false,
        quiver: false, shield: false, sleeveWide: 0.03, robeHem: mat('#ffb040', { emissive: true }), robeSeam: dark, cuff: GOLD, extras: ['wizhat', 'flame'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls);
          if (t) return t;
          if (Math.abs(s.u - c.beltU) < 0.016) return GOLD;
          if (s.nf > 0.4 && Math.abs(Math.abs(s.r) * 1.4 - (c.chestU + 0.04 - s.u)) < 0.016 && s.u > c.beltU) return GOLD; // V collar
          return undefined;
        },
      };
    }
    case 'summoner': {
      // pale blue robe and hood, glowing rune hem, spirit wisps by the hands
      const pale = mat('#a8d4f0');
      const deep = mat('#5a8ab0');
      return {
        shirt: pale, sleeve: pale, forearm: pale, glove: null, pants: deep, shin: deep, boots: mat('#3a4a6a'), belt: deep, buckle: mat('#c8f0ff', { emissive: true }),
        pauldron: null, pauldronR: 0, cape: null, capeTrim: null, capeLen: 0, hood: pale, helmet: false, robe: pale, skirt: null, circlet: false,
        quiver: false, shield: false, sleeveWide: 0.03, hoodRim: deep, robeHem: mat('#c8f0ff', { emissive: true }), robeSeam: deep, cuff: deep, extras: ['wisps'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls);
          if (t) return t;
          if (Math.abs(s.u - c.beltU) < 0.016) return deep;
          if (s.nf > 0.6 && Math.abs(s.r) < 0.02 && Math.abs(s.u - (c.chestU - 0.06)) < 0.02) return RUNE; // soul gem
          return undefined;
        },
      };
    }
    case 'forest_saint': {
      // green armor, leaves on the shoulders, leaf crown, moss cape with gold trim
      const armor = mat('#3f8a4a', { shiny: true });
      const armorDark = mat('#2a5a32', { shiny: true });
      return {
        shirt: armor, sleeve: armorDark, forearm: armor, glove: armorDark, pants: mat('#2a4a2a'), shin: armor, boots: mat('#4a3420'),
        belt: LEATHER_DARK, buckle: GOLD, pauldron: mat('#5fae4a', { shiny: true }), pauldronR: 0.085, cape: mat('#2f6a30'), capeTrim: GOLD,
        capeLen: 0.18, hood: null, helmet: false, robe: null, skirt: mat('#3f7a36'), circlet: false, quiver: false, shield: false, sleeveWide: 0,
        extras: ['leaves'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          // gold leaf emblem
          if (s.nf > 0.6 && Math.abs(s.r) < 0.03 - Math.abs(s.u - (c.chestU - 0.06)) * 0.6 && Math.abs(s.u - (c.chestU - 0.06)) < 0.045) return GOLD;
          if (s.u > c.chestU + 0.04) return armorDark;
          return undefined;
        },
      };
    }
    case 'night_warden': {
      // dark blue plate, silver trim, night cape, a lantern at the hip
      const plate = mat('#2a3a6a', { shiny: true });
      const plateDark = mat('#1a2448', { shiny: true });
      const silver = mat('#c8d0e8', { shiny: true });
      return {
        shirt: plate, sleeve: plateDark, forearm: plate, glove: STEEL_DARK, pants: mat('#1a2040'), shin: plate, boots: plateDark,
        belt: LEATHER_DARK, buckle: silver, pauldron: mat('#3a4a8a', { shiny: true }), pauldronR: 0.085, cape: mat('#141a3a'), capeTrim: silver,
        capeLen: 0.14, hood: null, helmet: false, robe: null, skirt: plateDark, circlet: false, quiver: false, shield: false, sleeveWide: 0, extras: ['lantern'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          // silver crescent moon on the chest
          const du = s.u - (c.chestU - 0.06);
          const d1 = Math.hypot(s.r, du);
          const d2 = Math.hypot(s.r - 0.014, du + 0.004);
          if (s.nf > 0.55 && d1 < 0.032 && d2 > 0.026) return silver;
          if (Math.abs(s.u - (c.chestU + 0.035)) < 0.01) return silver;
          return undefined;
        },
      };
    }
    case 'wanderer': {
      // sand traveler cloak and mantle, wide hat, scarf, backpack with a bedroll
      const sand = mat('#c8a870');
      const sandDark = mat('#8a6a40');
      return {
        shirt: mat('#d8c08a'), sleeve: sand, forearm: LEATHER, glove: LEATHER_DARK, pants: mat('#7a6448'), shin: mat('#7a6448'), boots: LEATHER_DARK,
        belt: LEATHER_DARK, buckle: GOLD, pauldron: null, pauldronR: 0, cape: sand, capeTrim: sandDark, capeLen: 0.1, hood: null, helmet: false,
        robe: null, skirt: null, circlet: false, quiver: false, shield: false, sleeveWide: 0, mantle: sand, extras: ['hat', 'pack'],
        torso: (s, c) => {
          const t = tierTorso(s, c, cls) ?? beltFx(s, c);
          if (t) return t;
          if (Math.abs(s.u - (c.chestU - 0.05) + s.r * 1.1) < 0.016) return LEATHER_DARK; // pack strap
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r * 1.1) < 0.016) return LEATHER_DARK;
          if (s.u > c.chestU + 0.02) return SCARF; // red scarf
          return undefined;
        },
      };
    }
    default: {
      // survivor clothes; worn armor changes the vest
      const vest = tier === 1 ? CLOTH.vest : tier === 2 ? CLOTH.crystalPlate : tier === 3 ? CLOTH.royalVest : null;
      return {
        shirt: CLOTH.linen, sleeve: CLOTH.linen, forearm: null, glove: null, pants: CLOTH.brownPants, shin: CLOTH.brownPants,
        boots: LEATHER_DARK, belt: LEATHER_DARK, buckle: mat('#c8b070'), pauldron: tier >= 2 ? (tier === 2 ? CRYSTAL : ROYAL) : null,
        pauldronR: 0.055, cape: null, capeTrim: null, capeLen: 0, hood: null, helmet: false, robe: null, skirt: null, circlet: false,
        quiver: false, shield: false, sleeveWide: 0,
        torso: (s, c) => {
          const t = tierTorso(s, c, null) ?? beltFx(s, c);
          if (t) return t;
          if (vest && Math.abs(s.r) > 0.028 - (s.nf < 0 ? 1 : 0)) {
            if (tier === 3 && Math.abs(Math.abs(s.r) - 0.034) < 0.009 && s.nf > 0.2) return ROYAL;
            return vest;
          }
          if (s.nf > 0.6 && Math.abs(s.r) < 0.01 && s.u > c.chestU - 0.04) return CLOTH.linenDark; // collar slit
          return undefined;
        },
      };
    }
  }
}

// ---------------------------------------------------------------- pose

interface HumanPose {
  lean: number;
  bob: number;
  twist: number;
  fall: number;
  hr: V3;
  hl: V3;
  fl: V3;
  fr: V3;
  /** Weapon direction (model) from the right hand. */
  wd: V3;
  /** Bow: string drawn to the right hand. */
  draw: boolean;
  /** Arrow nocked. */
  nock: boolean;
  /** Cape / hair sway backwards (0..1). */
  sway: number;
  /** Head tilt forward (−back). */
  nod: number;
  /** Staff orb brightness boost 0..1. */
  charge: number;
}

const IDLE_WD: Record<WeaponKind, V3> = {
  none: [0.3, 0, -1],
  item: [0.4, 0.3, 0.5],
  sword: [0.3, 0.32, 0.9],
  greatsword: [0.25, 0.3, 0.92],
  knife: [0.45, 0.45, 0.6],
  spear: [0.12, 0.05, 1],
  bow: [1, 0, 0],
  staff: [0.1, 0.06, 1],
  axe: [-0.3, 0.22, 0.93],
  pick: [-0.3, 0.22, 0.93],
  hammer: [-0.25, 0.22, 0.94],
  scepter: [0.35, 0.1, 0.9],
  rod: [0.75, 0.12, 0.66],
};

function attackKind(w: WeaponKind): 'slash' | 'thrust' | 'bow' | 'staff' | 'punch' | 'chop' | 'reach' {
  switch (w) {
    case 'sword':
    case 'greatsword':
    case 'knife':
      return 'slash';
    case 'spear':
      return 'thrust';
    case 'bow':
      return 'bow';
    case 'staff':
    case 'scepter':
      return 'staff';
    case 'axe':
    case 'pick':
    case 'hammer':
      return 'chop';
    case 'item':
    case 'rod':
      return 'reach';
    default:
      return 'punch';
  }
}

function poseOf(anim: HumanAnim, e: number, w: WeaponKind, spec: HumanSpec): HumanPose {
  const p: HumanPose = {
    lean: 0, bob: 0, twist: 0, fall: 0,
    hr: [0.03, 0.2, 0.44], hl: [0.03, -0.2, 0.44], fl: [0, -0.075, 0], fr: [0, 0.075, 0],
    wd: IDLE_WD[w], draw: false, nock: w === 'bow', sway: 0, nod: 0, charge: 0,
  };
  // weapon ready poses
  if (w === 'sword' || w === 'knife' || w === 'axe' || w === 'pick' || w === 'hammer' || w === 'item') p.hr = [0.12, 0.17, 0.47];
  else if (w === 'greatsword') p.hr = [0.12, 0.16, 0.5];
  else if (w === 'spear' || w === 'staff' || w === 'scepter') p.hr = [0.08, 0.19, 0.52];
  else if (w === 'rod') p.hr = [0.16, 0.14, 0.52];
  if (w === 'bow') {
    p.hl = [0.14, -0.17, 0.5];
    p.nock = false;
  }
  if (spec.cls === 'guardian') p.hl = [0.14, -0.16, 0.52];
  const ph = e * Math.PI * 2;
  switch (anim) {
    case 'idle': {
      const b = Math.sin(ph);
      p.bob = -0.012 * (0.5 + 0.5 * b);
      p.hr[2] += 0.006 * b;
      p.hl[2] += 0.006 * b;
      p.sway = 0.05;
      break;
    }
    case 'walk':
    case 'run': {
      const run = anim === 'run';
      const amp = run ? 1.35 : 1;
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      p.fl = [s * 0.15 * amp, -0.075, Math.max(0, c) * 0.06 * amp];
      p.fr = [-s * 0.15 * amp, 0.075, Math.max(0, -c) * 0.06 * amp];
      p.bob = -Math.abs(c) * 0.018 * amp + 0.008;
      p.lean = run ? 0.09 : 0.025;
      p.sway = run ? 0.9 : 0.45;
      const armSw = (run ? 0.16 : 0.11) * s;
      const holding = w !== 'none';
      if (!holding || w === 'bow') p.hr = run ? [0.06 - armSw, 0.19, 0.55 + Math.abs(armSw) * 0.3] : [0.03 - armSw, 0.2, 0.45];
      else p.hr = [p.hr[0] - armSw * 0.3, p.hr[1], p.hr[2]];
      if (spec.cls !== 'guardian' && w !== 'bow') p.hl = run ? [0.06 + armSw, -0.19, 0.55 + Math.abs(armSw) * 0.3] : [0.03 + armSw, -0.2, 0.45];
      else p.hl = [p.hl[0] + armSw * 0.3, p.hl[1], p.hl[2]];
      break;
    }
    case 'attack': {
      const k = attackKind(w);
      p.sway = 0.4;
      if (k === 'slash') {
        p.hr = track<V3>([[0, [-0.04, 0.2, 0.92]], [0.3, [0.1, 0.24, 0.92]], [0.55, [0.36, 0.03, 0.62]], [0.8, [0.24, -0.15, 0.46]], [1, [0.14, 0.14, 0.5]]], e);
        p.wd = track<V3>([[0, [-0.35, 0.25, 0.9]], [0.3, [0.3, 0.3, 0.9]], [0.55, [0.9, -0.3, -0.05]], [0.8, [0.45, -0.7, -0.5]], [1, IDLE_WD[w]]], e);
        p.twist = track<number>([[0, 0.35], [0.3, 0.25], [0.55, -0.25], [0.8, -0.4], [1, 0]], e);
        p.lean = track<number>([[0, -0.03], [0.5, 0.07], [1, 0.02]], e);
        p.fl = [0.09, -0.08, 0];
        p.fr = [-0.07, 0.08, 0];
      } else if (k === 'thrust') {
        p.hr = track<V3>([[0, [-0.08, 0.14, 0.64]], [0.35, [0.36, 0.06, 0.68]], [0.6, [0.34, 0.06, 0.68]], [1, [0.06, 0.16, 0.6]]], e);
        p.wd = [1, -0.08, 0.06];
        p.hl = add(p.hr, [0.2, -0.08, 0.02]);
        p.lean = track<number>([[0, -0.04], [0.35, 0.12], [1, 0.02]], e);
        p.twist = track<number>([[0, 0.25], [0.35, -0.1], [1, 0.1]], e);
        p.fl = [0.11, -0.08, 0];
        p.fr = [-0.08, 0.08, 0];
      } else if (k === 'bow') {
        p.hl = [0.31, -0.05, 0.74];
        p.hr = track<V3>([[0, [0.24, 0.0, 0.74]], [0.5, [-0.02, 0.1, 0.78]], [0.62, [-0.07, 0.17, 0.8]], [1, [0.08, 0.14, 0.62]]], e);
        p.draw = e < 0.6;
        p.nock = e < 0.6;
        p.twist = -0.35;
        p.fl = [0.08, -0.09, 0];
        p.fr = [-0.06, 0.09, 0];
      } else if (k === 'staff') {
        p.hr = track<V3>([[0, [0.08, 0.19, 0.55]], [0.35, [0.3, 0.12, 0.8]], [0.7, [0.3, 0.12, 0.8]], [1, [0.08, 0.19, 0.55]]], e);
        p.wd = track<V3>([[0, IDLE_WD[w]], [0.35, [0.55, 0, 0.85]], [0.7, [0.55, 0, 0.85]], [1, IDLE_WD[w]]], e);
        if (spec.cls !== 'guardian') p.hl = track<V3>([[0, [0.03, -0.2, 0.45]], [0.35, [0.27, -0.14, 0.76]], [0.7, [0.27, -0.14, 0.76]], [1, [0.03, -0.2, 0.45]]], e);
        p.lean = track<number>([[0, 0], [0.35, 0.06], [1, 0]], e);
        p.charge = Math.sin(Math.min(1, e / 0.7) * Math.PI);
      } else if (k === 'chop') {
        p.hr = track<V3>([[0, [-0.02, 0.12, 0.98]], [0.4, [0.04, 0.1, 1.02]], [0.65, [0.34, 0.05, 0.5]], [1, [0.22, 0.1, 0.46]]], e);
        p.wd = track<V3>([[0, [-0.45, 0, 0.9]], [0.4, [-0.1, 0, 1]], [0.65, [0.7, 0, -0.7]], [1, [0.75, 0.1, -0.5]]], e);
        if (spec.cls !== 'guardian') p.hl = add(p.hr, [-0.04, -0.1, -0.05]);
        p.lean = track<number>([[0, -0.05], [0.4, -0.06], [0.65, 0.1], [1, 0.04]], e);
        p.fl = [0.08, -0.08, 0];
        p.fr = [-0.05, 0.08, 0];
      } else if (k === 'reach') {
        p.hr = track<V3>([[0, p.hr], [0.45, [0.3, 0.1, 0.56]], [1, p.hr]], e);
        p.lean = 0.05 * Math.sin(e * Math.PI);
      } else {
        p.hr = track<V3>([[0, [0.06, 0.13, 0.66]], [0.35, [0.4, 0.05, 0.7]], [0.6, [0.38, 0.05, 0.7]], [1, [0.06, 0.13, 0.62]]], e);
        if (spec.cls !== 'guardian') p.hl = [0.13, -0.1, 0.68];
        p.twist = track<number>([[0, 0.2], [0.35, -0.3], [1, 0]], e);
        p.lean = 0.05;
        p.fl = [0.08, -0.08, 0];
        p.fr = [-0.06, 0.08, 0];
      }
      break;
    }
    case 'cast': {
      const b = Math.sin(ph);
      p.hr = [0.18, 0.2, 0.86 + 0.03 * b];
      if (spec.cls !== 'guardian' && w !== 'bow') p.hl = [0.18, -0.2, 0.86 - 0.03 * b];
      else p.hl = [0.24, -0.14, 0.72];
      p.wd = [0.25, 0.05, 1];
      p.lean = -0.03;
      p.nod = -0.15;
      p.charge = 1;
      p.sway = 0.3 + 0.2 * b;
      break;
    }
    case 'hurt':
      p.lean = -0.12;
      p.hr = [-0.02, 0.24, 0.58];
      if (spec.cls !== 'guardian') p.hl = [-0.02, -0.24, 0.58];
      p.nod = -0.3;
      p.sway = 0.6;
      p.fl = [0.06, -0.08, 0];
      break;
    case 'reach':
      p.hr = track<V3>([[0, p.hr], [0.5, [0.3, 0.1, 0.56]], [1, p.hr]], e);
      p.lean = 0.05 * Math.sin(e * Math.PI);
      break;
    case 'sleep': {
      // lying on the back, arms by the sides, chest rising and falling
      p.fall = (Math.PI / 2) * 0.97;
      p.bob = 0.006 * Math.sin(ph);
      p.hr = [0.02, 0.21, 0.4];
      p.hl = [0.02, -0.21, 0.4];
      p.fl = [0.02, -0.07, 0];
      p.fr = [0.02, 0.07, 0];
      p.nod = 0.1;
      break;
    }
    case 'death': {
      const t = smooth(Math.min(1, e * 1.25));
      p.fall = t * (Math.PI / 2) * 0.97;
      p.hr = lerpV([0.0, 0.24, 0.62], [-0.05, 0.34, 0.68], t);
      p.hl = lerpV([0.0, -0.24, 0.62], [-0.05, -0.34, 0.68], t);
      p.fl = [0.05 * t, -0.1, 0];
      p.fr = [0.12 * t, 0.1, 0];
      p.nod = -0.2 * t;
      p.sway = 0.2;
      break;
    }
  }
  return p;
}

// ---------------------------------------------------------------- weapon drawing

/** Draws a weapon held at grip g along direction d; returns the tip. side = blade-flat axis (faces the camera). */
function drawWeapon(R: Raster, w: WeaponKind, g: V3, d: V3, side: V3, pose: HumanPose): V3 | null {
  d = norm(d);
  const at = (k: number, s = 0): V3 => [g[0] + d[0] * k + side[0] * s, g[1] + d[1] * k + side[1] * s, g[2] + d[2] * k + side[2] * s];
  const cap = (a: V3, b: V3, ra: number, rb: number, m: Mat, same = false) => R.capsule(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, m, undefined, same);
  switch (w) {
    case 'sword':
    case 'greatsword':
    case 'knife': {
      const big = w === 'greatsword';
      const L = big ? 0.56 : w === 'knife' ? 0.2 : 0.42;
      const bw = big ? 0.034 : w === 'knife' ? 0.02 : 0.026;
      cap(at(-0.075), at(0.04), 0.017, 0.017, LEATHER_DARK);
      R.sphere(...at(-0.08), 0.024, big ? GOLD : STEEL_DARK);
      cap(at(0.05, -(big ? 0.09 : 0.07)), at(0.05, big ? 0.09 : 0.07), 0.017, 0.017, big ? GOLD : w === 'knife' ? LEATHER : STEEL_DARK);
      const blade = big ? mat('#c9d6e6', { shiny: true }) : w === 'knife' ? mat('#b8bec6', { shiny: true }) : mat('#c6ccd4', { shiny: true });
      R.quad(at(0.06, -bw), at(0.06, bw), at(L, bw * 0.8), at(L, -bw * 0.8), blade, (s) => (Math.abs(s.v - 0.5) < 0.08 && s.t < 0.85 ? STEEL_DARK : undefined));
      const tip = at(L + bw * 2.2);
      R.tri(...at(L, bw * 0.8), ...at(L, -bw * 0.8), ...tip, blade);
      if (big) {
        for (let k = 0.15; k < L - 0.05; k += 0.12) R.dot(...at(k), RUNE, 1, 1, 3, undefined, undefined, undefined, 0);
        R.glowAt(...at(L * 0.6), 4, RUNE);
      }
      return tip;
    }
    case 'spear': {
      cap(at(-0.42), at(0.62), 0.016, 0.016, WOOD);
      cap(at(0.54), at(0.58), 0.021, 0.021, LEATHER_DARK);
      const tip = at(0.8);
      R.newPart();
      R.tri(...at(0.6, -0.04), ...at(0.6, 0.04), ...tip, STONE);
      return tip;
    }
    case 'staff': {
      cap(at(-0.44), at(0.5), 0.02, 0.018, WOOD);
      // gnarled head
      cap(at(0.48, 0.0), at(0.56, -0.05), 0.017, 0.012, WOOD_DARK);
      cap(at(0.48, 0.0), at(0.57, 0.05), 0.017, 0.012, WOOD_DARK);
      R.sphere(...at(0.6), 0.034 + pose.charge * 0.008, STAFF_ORB);
      R.glowAt(...at(0.6), 5 + pose.charge * 5, STAFF_ORB);
      R.capsule(...at(0.3, 0.02), ...at(0.36, 0.05), 0.012, 0.006, mat('#5fae4a'));
      return at(0.6);
    }
    case 'scepter': {
      cap(at(-0.1), at(0.34), 0.016, 0.014, ROYAL);
      R.sphere(...at(0.39), 0.034, SCEPTER_ORB);
      R.glowAt(...at(0.39), 5, SCEPTER_ORB);
      for (const s of [-1, 1]) cap(at(0.34, 0.03 * s), at(0.42, 0.04 * s), 0.01, 0.008, GOLD);
      return at(0.39);
    }
    case 'axe': {
      cap(at(-0.06), at(0.33), 0.016, 0.016, WOOD);
      const top = 0.28;
      R.quad(at(top + 0.045, 0.015), at(top + 0.075, 0.12), at(top - 0.085, 0.12), at(top - 0.045, 0.015), STONE);
      cap(at(top + 0.07, 0.12), at(top - 0.08, 0.12), 0.012, 0.012, mat('#c4c0b6', { shiny: true }));
      return at(top, 0.12);
    }
    case 'pick': {
      cap(at(-0.06), at(0.33), 0.016, 0.016, WOOD);
      const top = at(0.3);
      const dn = mul(d, -0.05);
      cap(top, add(add(top, mul(side, 0.15)), dn), 0.022, 0.009, STONE);
      cap(top, add(add(top, mul(side, -0.13)), dn), 0.022, 0.011, STONE, true);
      return add(add(top, mul(side, 0.15)), dn);
    }
    case 'hammer': {
      cap(at(-0.08), at(0.34), 0.017, 0.017, WOOD_DARK);
      cap(at(0.34, -0.08), at(0.34, 0.08), 0.05, 0.05, CRYSTAL);
      R.dot(...at(0.34), CRYSTAL_GLOW, 2, 2, 4, undefined, undefined, undefined, 3);
      return at(0.34);
    }
    case 'item':
      R.sphere(...at(0.03), 0.04, mat('#c87a3a'));
      return null;
    case 'rod': {
      // fishing rod: a long thin pole with a reel; the line is drawn live from the tip (characters.ts)
      cap(at(-0.1), at(0.25), 0.016, 0.013, WOOD);
      cap(at(0.25), at(0.78), 0.011, 0.006, mat('#c8a46a'), true);
      R.sphere(...at(0.05, 0.03), 0.026, STEEL_DARK);
      return at(0.79);
    }
    default:
      return null;
  }
}

function drawBow(R: Raster, hand: V3, aim: V3, up: V3, pose: HumanPose, stringTo: V3): void {
  aim = norm(aim);
  up = norm(up);
  const pts: V3[] = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const a = -1 + (2 * i) / N;
    pts.push(add(add(hand, mul(up, a * 0.3)), mul(aim, 0.075 * (1 - a * a) - 0.02)));
  }
  R.newPart();
  for (let i = 0; i < N; i++) {
    const r0 = i === 0 || i === N - 1 ? 0.013 : 0.018;
    R.capsule(...pts[i], ...pts[i + 1], r0, r0, i === 3 || i === 2 ? LEATHER_DARK : WOOD, undefined, true);
  }
  const top = pts[0];
  const bot = pts[N];
  const mid = pose.draw ? stringTo : add(lerpV(top, bot, 0.5), mul(aim, -0.04));
  R.capsule(...top, ...mid, 0.004, 0.004, STRING);
  R.capsule(...mid, ...bot, 0.004, 0.004, STRING, undefined, true);
  if (pose.nock) {
    const tail = pose.draw ? stringTo : mid;
    const head = add(tail, mul(aim, 0.42));
    R.capsule(...tail, ...head, 0.007, 0.007, WOOD);
    R.newPart();
    R.tri(...add(head, mul(up, 0.022)), ...add(head, mul(up, -0.022)), ...add(head, mul(aim, 0.05)), STONE);
    R.sphere(...add(tail, mul(aim, 0.03)), 0.014, FLETCH);
  }
}

// ---------------------------------------------------------------- hair

function drawHair(R: Raster, spec: HumanSpec, hc: V3, hr: number, covered: 'none' | 'hood' | 'helmet', sway: number, now: number): void {
  const hm = mat(LOOK_HAIR_COLORS[spec.hair === 7 ? 0 : spec.hairColor] ?? '#3a2416', { shiny: true });
  const style = spec.hair;
  const f = spec.body === 'f';
  const [cf, cr, cu] = hc;
  const capFx = (front: number, sides: number, back: number) => (s: Sample): Mat | null | undefined => {
    const thr = s.nf >= 0 ? sides + (front - sides) * s.nf : sides + (sides - back) * s.nf;
    return s.nu > thr ? undefined : null;
  };
  const cap = covered === 'none';
  void now;
  switch (style) {
    case 0: // short (women: bob)
      if (cap) R.sphere(cf - 0.012, cr, cu + 0.018, hr + 0.016, hm, capFx(0.42, f ? -0.45 : -0.08, f ? -0.85 : -0.68));
      break;
    case 1: // buzz
      if (cap) R.sphere(cf - 0.008, cr, cu + 0.012, hr + 0.008, hm, capFx(0.5, 0.12, -0.45));
      break;
    case 2: // messy
      if (cap) {
        R.sphere(cf - 0.012, cr, cu + 0.02, hr + 0.018, hm, capFx(0.32, -0.1, -0.7));
        const tufts: V3[] = [[0.05, -0.06, 0.12], [0.02, 0.07, 0.12], [-0.06, 0.0, 0.13], [-0.09, -0.07, 0.06], [-0.09, 0.08, 0.05], [0.1, 0.02, 0.09], [0.0, -0.11, 0.05], [0.0, 0.11, 0.06]];
        for (const t of tufts) R.sphere(cf + t[0], cr + t[1], cu + t[2], 0.04, hm, undefined, true);
      }
      break;
    case 3: {
      // ponytail
      if (cap) R.sphere(cf - 0.012, cr, cu + 0.018, hr + 0.014, hm, capFx(0.4, -0.05, -0.55));
      const base: V3 = [cf - hr * 0.95, cr, cu + 0.02];
      const tip: V3 = [cf - hr - 0.08 - 0.12 * sway, cr, cu - 0.24 + 0.08 * sway];
      R.sphere(...base, 0.032, LEATHER_DARK);
      R.capsule(...base, ...tip, 0.04, 0.02, hm);
      break;
    }
    case 4: {
      // long
      if (cap) R.sphere(cf - 0.012, cr, cu + 0.018, hr + 0.018, hm, capFx(0.38, -0.7, -0.75));
      const back = 0.07 + 0.06 * sway;
      R.capsule(cf - hr * 0.6, cr, cu + 0.02, cf - hr * 0.6 - back, cr, cu - 0.34, 0.075, 0.055, hm);
      for (const s of [-1, 1]) R.capsule(cf - hr * 0.2, cr + s * hr * 0.75, cu - 0.02, cf - hr * 0.3 - back * 0.5, cr + s * hr * 0.8, cu - 0.26, 0.04, 0.03, hm, undefined, true);
      break;
    }
    case 5: // bun
      if (cap) R.sphere(cf - 0.012, cr, cu + 0.018, hr + 0.014, hm, capFx(0.42, -0.08, -0.5));
      if (covered !== 'helmet') R.sphere(cf - hr * 0.55, cr, cu + hr * 0.9 + (covered === 'hood' ? 0.04 : 0), 0.056, hm);
      break;
    case 6: {
      // braid
      if (cap) R.sphere(cf - 0.012, cr, cu + 0.018, hr + 0.014, hm, capFx(0.4, -0.12, -0.6));
      R.newPart();
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        R.sphere(cf - hr * 0.98 - 0.02 - sway * 0.08 * k, cr + (i % 2 ? 0.006 : -0.006), cu - 0.05 - i * 0.055, 0.034 - i * 0.003, hm, undefined, true);
      }
      R.sphere(cf - hr - 0.03 - sway * 0.08, cr, cu - 0.3, 0.02, LEATHER_DARK);
      break;
    }
    default: // bald
      break;
  }
}

// ---------------------------------------------------------------- the build

/** Screen facing angle of sprite direction d (0 = right, clockwise, 2 = toward the viewer). */
export function dirAngle(d: number): number {
  return (d * Math.PI) / 4;
}

export const HUMAN_W = 104;
export const HUMAN_H = 92;
export const HUMAN_AX = 52;
export const HUMAN_AY = 78;

export function buildHuman(spec: HumanSpec, dir: number, anim: HumanAnim, frame: number): PixelSprite {
  const n = HUMAN_FRAMES[anim];
  const e = anim === 'death' ? frame / (n - 1) : frame / n;
  const pose = poseOf(anim, anim === 'attack' || anim === 'reach' ? frame / (n - 1) : e, spec.weapon, spec);
  const R = RASTER;
  R.begin(HUMAN_W, HUMAN_H, HUMAN_AX, HUMAN_AY, dirAngle(dir), 1, pose.fall);
  drawHumanInto(R, spec, pose);
  return R.finish();
}

export function rotZ(v: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

function drawHumanInto(R: Raster, spec: HumanSpec, pose: HumanPose): void {
  const fem = spec.body === 'f';
  const out = outfitOf(spec.cls, spec.tier);
  const skin = mat(LOOK_SKINS[spec.skin] ?? LOOK_SKINS[0]);
  const hipU = 0.41 + pose.bob;
  const chestU = 0.68 + pose.bob;
  const lean = pose.lean;
  const tw = pose.twist;
  const shW = fem ? 0.125 : 0.145;
  const hipW = fem ? 0.08 : 0.07;
  const headR = fem ? 0.126 : 0.13;

  const pelvis: V3 = [lean * 0.25, 0, hipU + 0.04];
  const chest: V3 = [lean, 0, chestU];
  const sh = (s: number): V3 => add(chest, rotZ([-0.01, s * shW, 0.045], tw));
  const shL = sh(-1);
  const shR = sh(1);
  const neck: V3 = [lean * 1.1, 0, chestU + 0.08];
  const head: V3 = [lean * 1.15 + pose.nod * 0.05, 0, chestU + 0.09 + headR * 0.95];
  const hint = (s: number): V3 => rotZ([-0.6, s * 0.5, -0.3], tw);

  // legs
  const legHip = (s: number): V3 => [pelvis[0], s * hipW, hipU];
  const drawLeg = (s: number, foot: V3) => {
    const hip = legHip(s);
    const ankle: V3 = [foot[0], foot[1], foot[2] + 0.05];
    const [knee, ank] = ik(hip, ankle, 0.205, 0.205, [1, s * 0.1, 0]);
    R.capsule(...hip, ...knee, 0.058, 0.046, out.pants);
    R.capsule(...knee, ...ank, 0.046, 0.04, out.shin, (smp) => (smp.u < 0.17 ? out.boots : undefined));
    R.capsule(...ank, ank[0] + 0.075, ank[1], ank[2] - 0.025, 0.042, 0.036, out.boots);
    if (out.shin === STEEL) R.sphere(...knee, 0.045, STEEL_DARK);
  };
  drawLeg(-1, pose.fl);
  drawLeg(1, pose.fr);

  // torso
  const tctx: TorsoCtx = { beltU: hipU + 0.08, chestU, tier: spec.tier, base: out.shirt };
  const tfx = (s: Sample) => out.torso(s, tctx);
  const tr = fem ? 0.082 : 0.092;
  R.capsule(...pelvis, ...chest, tr * 0.95, tr, out.shirt, tfx);
  for (const s of [-1, 1]) {
    const hp: V3 = [pelvis[0], s * (fem ? 0.05 : 0.042), pelvis[2]];
    const cp: V3 = add(chest, rotZ([0, s * (fem ? 0.055 : 0.068), 0.01], tw));
    R.capsule(...hp, ...cp, fem ? 0.072 : 0.07, fem ? 0.07 : 0.08, out.shirt, tfx, true);
  }
  const cloakKind = spec.cloak ?? 0;
  if (cloakKind > 0) drawCloak(R, cloakKind, pelvis, chest, shL, shR, tr, chestU, hipU, shW, tw, pose.sway, fem);

  // hips / pants top
  R.capsule(pelvis[0], -hipW, hipU, pelvis[0], hipW, hipU, 0.07, 0.07, out.pants);
  if (out.skirt) {
    R.capsule(pelvis[0], 0, hipU + 0.06, pelvis[0] - 0.01, 0, hipU - 0.14, 0.095, 0.12, out.skirt, (s) => (s.nf < -0.35 || s.u < hipU - 0.16 ? null : Math.abs(s.u - (hipU - 0.12)) < 0.018 ? GOLD : undefined));
  }
  if (out.robe) {
    const sw = (pose.fl[0] - pose.fr[0]) * 0.2;
    R.capsule(pelvis[0], 0, hipU + 0.1, pelvis[0] - 0.03 + sw, 0, 0.07, 0.1, 0.165, out.robe, (s) => {
      if (s.u < 0.035) return null;
      if (s.u < 0.085) return out.robeHem ?? CLOTH.mantle;
      if (s.nf > 0.5 && Math.abs(s.r) < 0.014) return out.robeSeam ?? CLOTH.purpleDark;
      return undefined;
    });
  }

  // neck, head, face
  R.capsule(...neck, ...head, 0.045, 0.045, skin);
  R.sphere(...head, headR, skin);
  const hatted = !!out.extras?.some((x) => x === 'hardhat' || x === 'wizhat' || x === 'hat');
  const covered: 'none' | 'hood' | 'helmet' = out.helmet ? 'helmet' : out.hood || hatted ? 'hood' : 'none';
  // eyes / mouth (only on the side facing the viewer: dot() tests the normal)
  for (const s of [-1, 1]) {
    const a = s * 0.42;
    const nf = Math.cos(a);
    const nr = Math.sin(a);
    const ef = head[0] + headR * 0.9 * nf;
    const er = head[1] + headR * 0.92 * nr;
    if (covered !== 'helmet') {
      R.dot(ef, er, head[2] - 0.012, DARK, 1, 2, 2.5, nf, nr, 0);
      if (fem) R.dot(ef, er + s * 0.02, head[2] + 0.02, DARK, 1, 1, 2.5, nf, nr, 0.1);
    }
  }
  if (covered !== 'helmet') R.dot(head[0] + headR * 0.97, head[1], head[2] - 0.07, fem ? mat('#b4484a', { flat: true }) : MOUTH, fem ? 2 : 1, 1, 2.5, 1, 0, -0.3);
  void WHITE_EYE;
  drawHair(R, spec, head, headR, covered, pose.sway, 0);
  if (out.hood) {
    R.sphere(head[0] - 0.018, head[1], head[2] + 0.012, headR + 0.032, out.hood, (s) => {
      if (s.nf > 0.28 && s.nu < 0.52 && s.nu > -0.8) return null;
      if (s.nf > 0.28 && s.nu < 0.6) return out.hoodRim ?? CLOTH.greenDark; // hood rim
      return undefined;
    });
    // hood tip
    R.capsule(head[0] - headR * 0.7, 0, head[2] + headR * 0.6, head[0] - headR - 0.06 - pose.sway * 0.04, 0, head[2] + headR * 0.2, 0.05, 0.02, out.hood, undefined, true);
    // mantle
    R.capsule(...add(shL, [-0.01, 0.02, 0.01]), ...add(shR, [-0.01, -0.02, 0.01]), 0.075, 0.075, out.hood, (s) => (s.u < chestU - 0.04 && s.nf > 0 ? null : undefined));
  }
  if (out.helmet) {
    R.sphere(head[0] - 0.006, head[1], head[2] + 0.006, headR + 0.026, STEEL, (s) => {
      if (s.nu < -0.72) return null;
      if (s.nf > 0.55 && s.nu > -0.22 && s.nu < 0.02) return Math.abs(s.nr) < 0.09 ? STEEL_DARK : DARK; // visor slit, nose guard
      if (Math.abs(s.nr) < 0.12 && s.nu > 0.3) return STEEL_DARK; // ridge
      return undefined;
    });
    // blue plume crest
    R.capsule(head[0] + 0.05, 0, head[2] + headR + 0.035, head[0] - 0.13 - pose.sway * 0.04, 0, head[2] + headR - 0.02, 0.03, 0.022, CLOTH.blue);
  }
  if (out.circlet) {
    // leaf circlet with small antlers
    R.newPart();
    const lm = mat('#5fae4a');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      R.sphere(head[0] + Math.cos(a) * (headR + 0.006), head[1] + Math.sin(a) * (headR + 0.006), head[2] + 0.055, 0.019, i % 3 === 0 ? mat('#8fd060') : lm, undefined, true);
    }
    const ant = mat('#d6c49a');
    for (const s of [-1, 1]) {
      const b: V3 = [head[0] - 0.01, head[1] + s * headR * 0.6, head[2] + headR * 0.75];
      const t1: V3 = [b[0] + 0.02, b[1] + s * 0.07, b[2] + 0.1];
      R.capsule(...b, ...t1, 0.012, 0.008, ant);
      R.capsule(b[0] + 0.01, b[1] + s * 0.035, b[2] + 0.05, b[0] + 0.07, b[1] + s * 0.05, b[2] + 0.085, 0.009, 0.006, ant, undefined, true);
    }
  }

  // arms
  const hint3 = (s: number): V3 => hint(s);
  const arm = (s: number, hand: V3): V3 => {
    const shp = s < 0 ? shL : shR;
    const [elbow, hd] = ik(shp, hand, 0.165, 0.165, hint3(s));
    R.capsule(...shp, ...elbow, 0.045, 0.04, out.sleeve);
    R.capsule(...elbow, ...hd, 0.038 + out.sleeveWide * 0.4, 0.034 + out.sleeveWide, out.forearm ?? skin, (smp) =>
      out.sleeveWide > 0.02 && smp.t > 0.82 ? (out.cuff ?? CLOTH.mantle) : undefined,
    );
    R.sphere(...hd, 0.036, out.glove ?? skin);
    if (out.pauldron) R.sphere(...add(shp, [-0.005, s * 0.012, 0.012]), out.pauldronR, out.pauldron, spec.tier === 3 ? (smp) => (smp.nu < -0.15 ? ROYAL : undefined) : undefined);
    else if (spec.tier >= 1 && spec.cls) R.sphere(...add(shp, [0, s * 0.01, 0.012]), 0.052, spec.tier === 1 ? LEATHER : spec.tier === 2 ? CRYSTAL : ROYAL);
    return hd;
  };
  const handL = arm(-1, pose.hl);
  const handR = arm(1, pose.hr);
  if (out.mantle) {
    // mantle over the shoulders (druid green, healer teal, wanderer sand)
    R.capsule(...add(shL, [-0.01, 0.01, 0.0]), ...add(shR, [-0.01, -0.01, 0.0]), 0.06, 0.06, out.mantle, (s) => (s.u < chestU - 0.02 ? null : undefined));
  }
  if (out.extras) drawExtras(R, out.extras, { head, headR, shL, shR, chest, pelvis, chestU, hipU, hipW, handL, handR, sway: pose.sway, cloak: cloakKind > 0 });

  // cape (two panels folding toward a center line)
  if (out.cape && !cloakKind) {
    const sway = pose.sway;
    const topF = chest[0] - 0.095;
    const botF = -0.13 - sway * 0.16;
    const botU = out.capeLen + sway * 0.1;
    const cm = out.cape;
    const trim = out.capeTrim;
    const cfx = (s: Sample) => (trim && s.v > 0.9 ? trim : undefined);
    const tl: V3 = add([topF, 0, chestU + 0.04], rotZ([0, -shW * 0.95, 0], tw));
    const trr: V3 = add([topF, 0, chestU + 0.04], rotZ([0, shW * 0.95, 0], tw));
    const tc: V3 = [topF - 0.015, 0, chestU + 0.04];
    const bl: V3 = [botF, -0.2, botU];
    const bc: V3 = [botF - 0.05, 0, botU - 0.02];
    const br: V3 = [botF, 0.2, botU];
    R.quad(tl, tc, bc, bl, cm, cfx, -1);
    R.quad(tc, trr, br, bc, cm, cfx, -1);
  }
  if (out.quiver) {
    const a: V3 = [chest[0] - 0.11, 0.07, chestU + 0.1];
    const b: V3 = [pelvis[0] - 0.11, -0.05, hipU + 0.02];
    R.capsule(...a, ...b, 0.038, 0.034, mat('#7a5232'), (s) => (s.t < 0.12 ? LEATHER_DARK : undefined));
    R.newPart();
    for (let i = 0; i < 3; i++) R.sphere(a[0] + 0.01 * i, a[1] - 0.02 + i * 0.02, a[2] + 0.05, 0.016, i === 1 ? FLETCH_RED : FLETCH, undefined, true);
  }

  // shield on the left forearm (guardian)
  if (out.shield) {
    const fwd = rotZ([1, 0, 0], tw);
    const c: V3 = add(add(handL, mul(fwd, 0.05)), [0, -0.02, 0.06]);
    const n = norm(rotZ([0.85, -0.5, 0], tw));
    const up: V3 = [0, 0, 1];
    const sd = norm(cross(n, up));
    const P = (a: number, b: number): V3 => add(add(c, mul(sd, a)), mul(up, b));
    const rim = GOLD;
    const face = CLOTH.blue;
    const shape = (k: number, m: Mat, bias: number) => {
      R.newPart();
      const a = P(-0.125 * k, 0.15 * k);
      const b = P(0.125 * k, 0.15 * k);
      const cc = P(0.125 * k, -0.03 * k);
      const d = P(-0.125 * k, -0.03 * k);
      const tip = P(0, -0.2 * k);
      R.tri(...a, ...b, ...cc, m, undefined, undefined, bias);
      R.tri(...a, ...cc, ...d, m, undefined, undefined, bias);
      R.tri(...d, ...cc, ...tip, m, undefined, undefined, bias);
    };
    shape(1, rim, 0);
    const off = mul(n, 0.004);
    void off;
    shape(0.82, face, 0.8);
    // emblem: gold cross
    R.capsule(...P(0, 0.1), ...P(0, -0.11), 0.014, 0.014, GOLD);
    R.capsule(...P(-0.07, 0.03), ...P(0.07, 0.03), 0.014, 0.014, GOLD, undefined, true);
  }

  // held weapon
  const w = spec.weapon;
  if (w === 'bow') {
    const fwd = rotZ([1, 0, 0], tw);
    const up = norm(add([0, 0, 1], mul(fwd, pose.draw ? 0.05 : 0.25)));
    drawBow(R, handL, fwd, up, pose, handR);
    R.mark('tip', ...add(handL, mul(fwd, 0.08)));
    R.mark('grip', ...handL);
  } else if (w !== 'none') {
    const view = viewDir(R);
    let side = cross(norm(pose.wd), view);
    if (len(side) < 0.1) side = [0, 1, 0];
    side = norm(side);
    const tip = drawWeapon(R, w, handR, pose.wd, side, pose);
    if (tip) R.mark('tip', ...tip);
    R.mark('grip', ...handR);
  }
  R.mark('hand', ...handR);
  R.mark('lhand', ...handL);
  R.mark('head', head[0], head[1], head[2] + headR + 0.05);
}

// ---------------------------------------------------------------- round B class accessories (2026-12-18)

const HARDHAT = mat('#f0c020', { shiny: true });
const HARDHAT_RIDGE = mat('#d8a810', { shiny: true });
const FUR_DARK = mat('#8a7458');
const HAT_STRAW = mat('#b89a60');
const HAT_BAND = mat('#6a4a2a');
const WIZ_HAT = mat('#8a2010');
const LENS = mat('#9ff0ff', { emissive: true });
const FLAME = mat('#ffb040', { emissive: true });
const FLAME_CORE = mat('#fff2a0', { emissive: true });
const WISP = mat('#c8f0ff', { emissive: true });
const LANTERN = mat('#ffd27a', { emissive: true });
const LEAF = mat('#5fae4a');
const LEAF_LIGHT = mat('#8fd060');
const FUR = mat('#c8b490');
const MASK = mat('#1c1820');
const PACK = mat('#6a4a2a');
const BEDROLL = mat('#8a3a2a');

interface ExtraCtx {
  head: V3;
  headR: number;
  shL: V3;
  shR: V3;
  chest: V3;
  pelvis: V3;
  chestU: number;
  hipU: number;
  hipW: number;
  handL: V3;
  handR: V3;
  sway: number;
  /** A survival cloak is worn (hides the backpack). */
  cloak: boolean;
}

/** A flat ring of small spheres (hat brims, crowns). */
function ring(R: Raster, c: V3, rad: number, n: number, size: number, m: Mat | ((i: number) => Mat)): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    R.sphere(c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2], size, typeof m === 'function' ? m(i) : m, undefined, true);
  }
}

function drawExtras(R: Raster, extras: Extra[], x: ExtraCtx): void {
  const { head, headR } = x;
  for (const e of extras) {
    switch (e) {
      case 'hardhat':
        // dome + brim + a small lamp in front
        R.sphere(head[0] - 0.004, head[1], head[2] + 0.02, headR + 0.03, HARDHAT, (s) => (s.nu < 0.02 ? null : Math.abs(s.nr) < 0.1 && s.nu > 0.4 ? HARDHAT_RIDGE : undefined));
        ring(R, [head[0] + 0.01, head[1], head[2] + 0.025], headR + 0.03, 14, 0.026, HARDHAT);
        R.sphere(head[0] + headR + 0.02, head[1], head[2] + 0.06, 0.02, LENS);
        break;
      case 'goggles': {
        // strap around the head, two brass lenses on the forehead
        // (outside the hair cap, which is up to headR + 0.018)
        R.sphere(head[0], head[1], head[2], headR + 0.026, LEATHER_DARK, (s) => (Math.abs(s.nu - 0.3) < 0.11 ? undefined : null));
        for (const k of [-1, 1]) {
          const a = k * 0.4;
          const p: V3 = [head[0] + Math.cos(a) * (headR + 0.025), head[1] + Math.sin(a) * (headR + 0.025), head[2] + 0.05];
          R.sphere(...p, 0.036, GOLD);
          R.sphere(p[0] + 0.02 * Math.cos(a), p[1] + 0.02 * Math.sin(a), p[2], 0.024, LENS, undefined, true);
        }
        break;
      }
      case 'toolbelt': {
        // pouches and a wrench on the belt
        for (const k of [-1, 1]) R.sphere(x.pelvis[0] + 0.05, k * (x.hipW + 0.035), x.hipU + 0.07, 0.035, LEATHER, (s) => (s.nu > 0.6 ? LEATHER_DARK : undefined));
        R.capsule(x.pelvis[0] + 0.03, x.hipW + 0.05, x.hipU + 0.1, x.pelvis[0] + 0.05, x.hipW + 0.06, x.hipU - 0.03, 0.012, 0.012, STEEL);
        break;
      }
      case 'mask':
        // cloth over nose and mouth, under the eyes
        R.sphere(head[0] + 0.004, head[1], head[2], headR + 0.008, MASK, (s) => (s.nf > 0.15 && s.nu < -0.14 && s.nu > -0.85 ? undefined : null));
        break;
      case 'wizhat': {
        const tip: V3 = [head[0] - 0.1 - x.sway * 0.05, head[1], head[2] + headR + 0.24];
        R.capsule(head[0] - 0.01, head[1], head[2] + headR * 0.55, ...tip, 0.12, 0.012, WIZ_HAT, (s) => (s.t < 0.12 ? GOLD : undefined));
        ring(R, [head[0], head[1], head[2] + headR * 0.45], headR + 0.05, 14, 0.03, WIZ_HAT);
        break;
      }
      case 'flame': {
        const p: V3 = add(x.handL, [0.02, 0, 0.07]);
        R.sphere(...p, 0.03, FLAME);
        R.sphere(p[0], p[1], p[2] + 0.035, 0.016, FLAME_CORE, undefined, true);
        R.glowAt(...p, 6, FLAME);
        break;
      }
      case 'wisps':
        for (const [h, k] of [[x.handL, -1], [x.handR, 1]] as [V3, number][]) {
          const p: V3 = add(h, [0.02, k * 0.04, 0.12]);
          R.sphere(...p, 0.022, WISP);
          R.glowAt(...p, 5, WISP);
        }
        break;
      case 'leaves':
        for (const sh of [x.shL, x.shR]) {
          const k = sh === x.shL ? -1 : 1;
          R.newPart();
          for (let i = 0; i < 3; i++) R.sphere(sh[0] - 0.02 + i * 0.02, sh[1] + k * (0.03 + i * 0.012), sh[2] + 0.06 + (i === 1 ? 0.02 : 0), 0.022, i === 1 ? LEAF_LIGHT : LEAF, undefined, true);
        }
        ring(R, [head[0] - 0.004, head[1], head[2] + 0.06], headR + 0.03, 10, 0.026, (i) => (i % 3 === 0 ? LEAF_LIGHT : LEAF));
        break;
      case 'lantern': {
        // hanging at the left hip, warm glow
        const top: V3 = [x.pelvis[0] + 0.03, -(x.hipW + 0.08), x.hipU + 0.04];
        const body: V3 = [top[0], top[1], top[2] - 0.07];
        R.capsule(...top, body[0], body[1], body[2] + 0.03, 0.008, 0.008, STEEL_DARK);
        R.sphere(...body, 0.036, LANTERN, (s) => (Math.abs(s.nu) > 0.75 ? DARK : undefined));
        R.glowAt(...body, 8, LANTERN);
        break;
      }
      case 'fur':
        R.capsule(...add(x.shL, [-0.015, 0.025, 0.03]), ...add(x.shR, [-0.015, -0.025, 0.03]), 0.062, 0.062, FUR, (s) =>
          Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71)) > 0.85 ? FUR_DARK : undefined,
        );
        break;
      case 'hat': {
        R.sphere(head[0] - 0.006, head[1], head[2] + 0.04, headR + 0.012, HAT_STRAW, (s) => (s.nu < 0.15 ? null : s.nu < 0.32 ? HAT_BAND : undefined));
        ring(R, [head[0], head[1], head[2] + 0.05], headR + 0.06, 16, 0.034, HAT_STRAW);
        break;
      }
      case 'pack': {
        if (x.cloak) break;
        const backF = x.chest[0] - 0.13;
        R.capsule(backF, 0, x.chestU - 0.01, x.pelvis[0] - 0.12, 0, x.hipU + 0.12, 0.08, 0.075, PACK, (s) => (Math.abs(s.u - (x.chestU - 0.08)) < 0.012 ? LEATHER_DARK : undefined));
        R.capsule(backF - 0.01, -0.12, x.chestU + 0.06, backF - 0.01, 0.12, x.chestU + 0.06, 0.05, 0.05, BEDROLL, (s) => (Math.abs(s.r) > 0.06 && Math.abs(s.r) < 0.075 ? LEATHER_DARK : undefined), true);
        break;
      }
    }
  }
}

// ---------------------------------------------------------------- cloaks (survival 2026-12-18)

const CLOAKS = [
  null,
  { body: mat('#7a4a2a'), trim: mat('#d8c8a8'), fur: true, len: 0.3 }, // warm cloak: brown with a fur collar
  { body: mat('#f0c030'), trim: mat('#c89a18'), fur: false, len: 0.22 }, // raincoat: yellow
  { body: mat('#eae6dc'), trim: mat('#ffffff'), fur: true, len: 0.16 }, // winter coat: white fur
];

/** A coat over the torso (open at the front for the warm cloak), a back panel down to the knees, and a collar. */
function drawCloak(R: Raster, kind: number, pelvis: V3, chest: V3, shL: V3, shR: V3, tr: number, chestU: number, hipU: number, shW: number, tw: number, sway: number, fem: boolean): void {
  const c = CLOAKS[kind];
  if (!c) return;
  const furFx = (s: Sample): Mat | undefined => (c.fur && Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71)) > 0.9 ? c.trim : undefined);
  // coat around the torso, a bit wider than the shirt; the warm cloak is open in front
  R.capsule(pelvis[0], 0, hipU - 0.05, ...chest, tr + 0.03, tr + 0.035, c.body, (s) => {
    if (kind === 1 && s.nf > 0.82 && s.u < chestU - 0.02) return null;
    if (kind === 2 && s.nf > 0.85 && Math.abs(s.r) < 0.012) return c.trim; // buttons line
    return furFx(s);
  });
  for (const s of [-1, 1]) {
    const hp: V3 = [pelvis[0], s * (fem ? 0.055 : 0.05), hipU - 0.04];
    const cp: V3 = add(chest, rotZ([0, s * (fem ? 0.07 : 0.08), 0.01], tw));
    R.capsule(...hp, ...cp, 0.085, 0.09, c.body, furFx, true);
  }
  // back panel to the knees
  const topF = chest[0] - 0.1;
  const botF = -0.14 - sway * 0.14;
  const botU = c.len + sway * 0.08;
  const tl: V3 = add([topF, 0, chestU + 0.03], rotZ([0, -shW * 1.05, 0], tw));
  const trr: V3 = add([topF, 0, chestU + 0.03], rotZ([0, shW * 1.05, 0], tw));
  const tc: V3 = [topF - 0.02, 0, chestU + 0.03];
  const bl: V3 = [botF, -0.21, botU];
  const bc: V3 = [botF - 0.05, 0, botU - 0.02];
  const br: V3 = [botF, 0.21, botU];
  const hem = (s: Sample) => (s.v > 0.92 ? c.trim : undefined);
  R.quad(tl, tc, bc, bl, c.body, hem, -1);
  R.quad(tc, trr, br, bc, c.body, hem, -1);
  // collar (fur ring for the warm / winter coats, hood bunched for the raincoat)
  R.capsule(...add(shL, [-0.015, 0.025, 0.035]), ...add(shR, [-0.015, -0.025, 0.035]), c.fur ? 0.06 : 0.05, c.fur ? 0.06 : 0.05, c.fur ? c.trim : c.body);
}

/** The model-space direction toward the camera for the current raster facing (blade flats face it). */
function viewDir(R: Raster): V3 {
  // camera z in model space (fall ignored): toward = (cos30), up = sin30 → f/r from the facing
  const tow = Math.cos(Math.PI / 6);
  const s = R.toward;
  const c = R.side;
  return [tow * s, tow * c, Math.sin(Math.PI / 6)];
}
