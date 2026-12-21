/**
 * Outfits and accessories of the settlement NPCs (living NPCs, 2026-12-21), one per NpcRole, on the same pixel rig as
 * the players (art/human.ts). None repeats a class outfit: guard = kettle helmet, mail and burgundy tabard; smith =
 * full leather apron, bare arms, head wrap; medic = white coat with red crosses, cap, satchel; farmer = straw hat and
 * green dungarees; hunter = feathered cap, fur and quiver; engineer = orange hi-vis vest, blue hard hat, tool belt;
 * innkeeper = waistcoat, long white apron, chef hat; elder = grey robe, white beard, shawl; trader = turban, teal
 * coat, big pack; scout = mustard hood, short cloak and quiver; radio = headphones and antenna pack; quest = blue
 * coat with gold trim, plumed hat and scroll case.
 */
import type { NpcRole } from '../../../../shared/index';
import type { ExtraCtx, Outfit, V3 } from './human';
import { mat, type Mat, type Raster } from './raster';

const STEEL = mat('#a9b3c0', { shiny: true });
const STEEL_DARK = mat('#6f7986', { shiny: true });
const CHAIN = mat('#7d858f', { shiny: true });
const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const BURGUNDY = mat('#8a2432');
const BURGUNDY_DARK = mat('#5e1822');
const CREAM = mat('#e8dcc0');
const WHITE = mat('#eeeae0');
const WHITE_SHADE = mat('#c8c2b4');
const CROSS = mat('#d02a2a');
const STRAW = mat('#e0c060');
const STRAW_DARK = mat('#b08a38');
const DUNGAREE = mat('#4f7a46');
const FUR = mat('#b09a74');
const FUR_DARK = mat('#7e6a4a');
const CAP_GREEN = mat('#3f6a34');
const FEATHER = mat('#d84a2e');
const HIVIS = mat('#f07a20');
const HIVIS_STRIPE = mat('#f4f080');
const HAT_BLUE = mat('#2f6ac0', { shiny: true });
const HAT_BLUE_DARK = mat('#234e92', { shiny: true });
const BEARD = mat('#e4e0d8');
const SHAWL = mat('#8a5a6a');
const TEAL = mat('#1f7a78');
const TEAL_DARK = mat('#155452');
const TURBAN = mat('#7a3a94');
const TURBAN_DARK = mat('#c89a3a');
const RUBY = mat('#e83a4a', { shiny: true });
const PACK = mat('#8a5a32');
const ROLL = mat('#3a7a9a');
const HOOD = mat('#a8843a');
const HOOD_DARK = mat('#7a5e26');
const RADIO = mat('#3c4650');
const RADIO_CASE = mat('#5a6a52');
const LAMP = mat('#ff5a3a', { emissive: true });
const ROYAL = mat('#2f4a9a');
const ROYAL_DARK = mat('#22346e');
const SCROLL = mat('#efe2bc');

const BASE: Omit<Outfit, 'shirt' | 'sleeve' | 'pants' | 'shin' | 'torso'> = {
  forearm: null, glove: null, boots: LEATHER_DARK, belt: LEATHER_DARK, buckle: GOLD, pauldron: null, pauldronR: 0, cape: null, capeTrim: null,
  capeLen: 0, hood: null, helmet: false, robe: null, skirt: null, circlet: false, quiver: false, shield: false, sleeveWide: 0,
};

const cache = new Map<NpcRole, Outfit>();
/** The outfit of a profession (built once; shared by every NPC of it). */
export function npcOutfit(role: NpcRole): Outfit {
  let o = cache.get(role);
  if (!o) {
    o = make(role);
    cache.set(role, o);
  }
  return o;
}

/** Hats that cover the hair cap (drawn by drawNpcExtras). */
export function npcHatted(role: NpcRole): boolean {
  return role !== 'elder' && role !== 'radio';
}

function make(role: NpcRole): Outfit {
  switch (role) {
    case 'guard':
      return {
        ...BASE, shirt: CHAIN, sleeve: CHAIN, forearm: STEEL_DARK, glove: LEATHER_DARK, pants: mat('#4a4038'), shin: STEEL_DARK, boots: LEATHER_DARK,
        pauldron: STEEL, pauldronR: 0.072, skirt: BURGUNDY_DARK,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return s.nf > 0.8 && Math.abs(s.r) < 0.024 ? GOLD : LEATHER_DARK;
          if (Math.abs(s.r) < 0.075 && s.u < c.chestU + 0.035) return Math.abs(s.r) < 0.014 && s.nf > 0 ? CREAM : BURGUNDY; // tabard, cream stripe
          return undefined;
        },
      };
    case 'smith':
      return {
        ...BASE, shirt: mat('#b8ac94'), sleeve: mat('#b8ac94'), glove: LEATHER_DARK, pants: mat('#3a3230'), shin: mat('#3a3230'), skirt: LEATHER,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.016) return LEATHER_DARK;
          if (s.nf > 0 && Math.abs(s.r) < 0.078 && s.u < c.chestU + 0.02) return Math.abs(Math.abs(s.r) - 0.07) < 0.008 ? LEATHER_DARK : LEATHER;
          if (Math.abs(Math.abs(s.r) - 0.055) < 0.012 && s.u >= c.chestU + 0.01) return LEATHER_DARK;
          return undefined;
        },
      };
    case 'medic':
      return {
        ...BASE, shirt: WHITE, sleeve: WHITE, forearm: WHITE, pants: mat('#5a6a80'), shin: mat('#5a6a80'), boots: mat('#5a4636'), skirt: WHITE, belt: WHITE_SHADE,
        torso: (s, c) => {
          if (s.nf > 0.4 && ((Math.abs(s.r) < 0.014 && Math.abs(s.u - (c.chestU - 0.05)) < 0.052) || (Math.abs(s.u - (c.chestU - 0.05)) < 0.016 && Math.abs(s.r) < 0.05))) return CROSS;
          if (Math.abs(s.u - c.beltU) < 0.012) return WHITE_SHADE;
          if (Math.abs(s.u - (c.chestU - 0.04) + s.r * 1.2) < 0.012 && s.nf < 0.3) return LEATHER; // satchel strap (back)
          return undefined;
        },
      };
    case 'farmer':
      return {
        ...BASE, shirt: CREAM, sleeve: CREAM, pants: DUNGAREE, shin: DUNGAREE, boots: mat('#5a3a1c'),
        torso: (s, c) => {
          if (s.u > c.chestU + 0.035) return CROSS; // neckerchief
          if (s.nf > 0 && Math.abs(s.r) < 0.062 && s.u < c.chestU) return DUNGAREE;
          if (Math.abs(Math.abs(s.r) - 0.05) < 0.013) return DUNGAREE;
          if (s.u < c.beltU + 0.02) return DUNGAREE;
          return Math.abs(Math.sin(s.u * 95)) > 0.95 ? STRAW_DARK : undefined;
        },
      };
    case 'hunter':
      return {
        ...BASE, shirt: mat('#5a6a3a'), sleeve: mat('#8a6a42'), forearm: LEATHER_DARK, glove: LEATHER_DARK, pants: mat('#5c4630'), shin: LEATHER, boots: mat('#3e2a1c'),
        pauldron: FUR, pauldronR: 0.07, quiver: true,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return LEATHER_DARK;
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r) < 0.018) return LEATHER; // quiver strap
          if (s.u > c.chestU + 0.02) return Math.abs(Math.sin(s.r * 120 + s.f * 90)) > 0.8 ? FUR_DARK : FUR;
          return undefined;
        },
      };
    case 'engineer':
      return {
        ...BASE, shirt: mat('#5a6470'), sleeve: mat('#5a6470'), forearm: mat('#5a6470'), glove: mat('#c8a060'), pants: mat('#3e4650'), shin: mat('#3e4650'), boots: mat('#2e2620'),
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return LEATHER_DARK;
          if (s.u < c.beltU) return undefined;
          if (Math.abs(s.u - (c.chestU - 0.09)) < 0.018 || Math.abs(Math.abs(s.r) - 0.05) < 0.012) return HIVIS_STRIPE;
          if (s.nf > 0.85 && Math.abs(s.r) < 0.01) return STEEL_DARK; // zip
          return HIVIS;
        },
      };
    case 'innkeeper':
      return {
        ...BASE, shirt: WHITE, sleeve: WHITE, pants: mat('#3c3230'), shin: mat('#3c3230'), skirt: WHITE,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.018) return WHITE_SHADE;
          if (s.u < c.beltU) return WHITE;
          if (s.nf > 0.5 && Math.abs(s.r) < 0.02 + Math.max(0, s.u - c.chestU + 0.06) * 0.7) return Math.abs(Math.sin(s.u * 70)) > 0.96 ? GOLD : WHITE;
          return BURGUNDY; // waistcoat
        },
      };
    case 'elder':
      return {
        ...BASE, shirt: mat('#7a7468'), sleeve: mat('#7a7468'), forearm: mat('#7a7468'), pants: mat('#5a5448'), shin: mat('#5a5448'), robe: mat('#7a7468'),
        robeHem: SHAWL, robeSeam: mat('#5a5448'), cuff: SHAWL, sleeveWide: 0.028, mantle: SHAWL,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.015) return mat('#c8b07a'); // rope belt
          if (s.nf > 0.4 && Math.abs(s.r) < 0.012) return mat('#5a5448');
          return undefined;
        },
      };
    case 'trader':
      return {
        ...BASE, shirt: TEAL, sleeve: TEAL, forearm: TEAL_DARK, pants: mat('#d8c8a0'), shin: mat('#d8c8a0'), boots: mat('#7a3a24'), skirt: TEAL,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.03) return s.nf > 0.8 && Math.abs(s.r) < 0.025 ? GOLD : BURGUNDY; // wide sash
          if (s.nf > 0.3 && Math.abs(Math.abs(s.r) - 0.03) < 0.01) return GOLD;
          if (s.nf > 0.3 && Math.abs(s.r) < 0.02) return CREAM;
          return undefined;
        },
      };
    case 'scout':
      return {
        ...BASE, shirt: mat('#6a5a44'), sleeve: mat('#6a5a44'), forearm: LEATHER, glove: LEATHER_DARK, pants: mat('#4c4438'), shin: LEATHER, boots: LEATHER_DARK,
        cape: HOOD, capeTrim: HOOD_DARK, capeLen: 0.42, hood: HOOD, hoodRim: HOOD_DARK, quiver: true,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return LEATHER_DARK;
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r) < 0.016) return LEATHER_DARK;
          return undefined;
        },
      };
    case 'radio':
      return {
        ...BASE, shirt: mat('#4a6a7a'), sleeve: mat('#4a6a7a'), forearm: mat('#4a6a7a'), pants: mat('#4a4438'), shin: mat('#4a4438'),
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.016) return LEATHER_DARK;
          if (Math.abs(Math.abs(s.r) - 0.055) < 0.012) return RADIO; // pack straps
          if (s.nf > 0.7 && Math.abs(s.r) < 0.01) return HIVIS_STRIPE;
          return undefined;
        },
      };
    default: // quest
      return {
        ...BASE, shirt: ROYAL, sleeve: ROYAL, forearm: ROYAL, glove: CREAM, pants: CREAM, shin: CREAM, boots: mat('#3a2418'), skirt: ROYAL_DARK, cuff: GOLD,
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.016) return LEATHER_DARK;
          if (s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.032) < 0.009) return GOLD;
          if (Math.abs(s.u - (c.chestU - 0.04) + s.r * 1.2) < 0.014) return LEATHER;
          if (s.nf > 0.7 && s.u > c.chestU + 0.01) return WHITE;
          return undefined;
        },
      };
  }
}

function brim(R: Raster, c: V3, rad: number, size: number, m: Mat, n = 18): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    R.sphere(c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2], size, m, undefined, true);
  }
}

/** Hats, packs, beards and pouches of the professions. */
export function drawNpcExtras(R: Raster, role: NpcRole, x: ExtraCtx, fem: boolean): void {
  const { head, headR } = x;
  const [hf, hr, hu] = head;
  switch (role) {
    case 'guard':
      // kettle helmet: open face, wide brim, ridge
      R.sphere(hf - 0.004, hr, hu + 0.02, headR + 0.03, STEEL, (s) => (s.nu < 0.16 ? null : Math.abs(s.nr) < 0.1 && s.nu > 0.4 ? STEEL_DARK : undefined));
      brim(R, [hf, hr, hu + 0.045], headR + 0.045, 0.026, STEEL_DARK);
      R.capsule(hf + 0.01, hr - headR * 0.75, hu - 0.07, hf + 0.05, hr, hu - headR - 0.005, 0.01, 0.01, LEATHER_DARK); // chin strap
      R.capsule(hf + 0.01, hr + headR * 0.75, hu - 0.07, hf + 0.05, hr, hu - headR - 0.005, 0.01, 0.01, LEATHER_DARK, undefined, true);
      break;
    case 'smith':
      // soot-stained head wrap with a knot, short dark beard
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.02, CROSS, (s) => (s.nu < 0.2 ? null : undefined));
      R.capsule(hf - headR - 0.01, hr, hu + 0.03, hf - headR - 0.07, hr + 0.02, hu - 0.05, 0.022, 0.012, CROSS);
      if (!fem) R.sphere(hf + 0.012, hr, hu - 0.012, headR + 0.004, mat('#3a2418'), (s) => (s.nf > 0.05 && s.nu < -0.38 ? undefined : null));
      R.capsule(x.pelvis[0], x.hipW + 0.06, x.hipU + 0.08, x.pelvis[0], x.hipW + 0.07, x.hipU - 0.06, 0.012, 0.012, STEEL_DARK); // tongs
      break;
    case 'medic':
      // cap with a red cross, satchel with a red cross at the hip, red arm band
      R.sphere(hf - 0.01, hr, hu + 0.03, headR + 0.02, WHITE, (s) => {
        if (s.nu < 0.3) return null;
        return s.nf > 0.4 && s.nu < 0.75 && (Math.abs(s.nr) < 0.09 || Math.abs(s.nu - 0.52) < 0.08) && Math.abs(s.nr) < 0.24 ? CROSS : undefined;
      });
      R.capsule(x.pelvis[0] - 0.02, -(x.hipW + 0.08), x.hipU + 0.06, x.pelvis[0] - 0.02, -(x.hipW + 0.08), x.hipU - 0.03, 0.06, 0.06, LEATHER, (s) => (Math.abs(s.r + x.hipW + 0.14) < 0.03 && (Math.abs(s.u - x.hipU) < 0.012 || Math.abs(s.f - x.pelvis[0] + 0.02) < 0.012) ? WHITE : undefined));
      R.sphere(x.shR[0], x.shR[1] + 0.02, x.shR[2] - 0.075, 0.05, CROSS, (s) => (Math.abs(s.nu) > 0.5 ? null : undefined));
      break;
    case 'farmer':
      // wide straw hat
      R.sphere(hf - 0.006, hr, hu + 0.045, headR + 0.014, STRAW, (s) => (s.nu < 0.12 ? null : s.nu < 0.34 ? CROSS : Math.abs(Math.sin(s.nu * 26)) > 0.9 ? STRAW_DARK : undefined));
      brim(R, [hf, hr, hu + 0.06], headR + 0.05, 0.034, STRAW);
      brim(R, [hf, hr, hu + 0.055], headR + 0.115, 0.032, STRAW_DARK, 22);
      break;
    case 'hunter':
      // green cap with a peak and a red feather
      R.sphere(hf - 0.01, hr, hu + 0.03, headR + 0.022, CAP_GREEN, (s) => (s.nu < 0.22 ? null : s.nu < 0.36 ? LEATHER_DARK : undefined));
      R.capsule(hf + headR * 0.5, hr, hu + 0.065, hf + headR + 0.09, hr, hu + 0.05, 0.05, 0.02, CAP_GREEN);
      R.capsule(hf - 0.02, hr + headR + 0.01, hu + 0.08, hf - 0.12, hr + headR + 0.03, hu + 0.25, 0.018, 0.008, FEATHER);
      break;
    case 'engineer':
      R.sphere(hf - 0.004, hr, hu + 0.02, headR + 0.03, HAT_BLUE, (s) => (s.nu < 0.06 ? null : Math.abs(s.nr) < 0.12 && s.nu > 0.4 ? HAT_BLUE_DARK : undefined));
      R.capsule(hf + headR * 0.6, hr, hu + 0.05, hf + headR + 0.055, hr, hu + 0.04, 0.07, 0.03, HAT_BLUE_DARK);
      for (const k of [-1, 1]) R.sphere(x.pelvis[0] + 0.04, k * (x.hipW + 0.04), x.hipU + 0.06, 0.038, LEATHER, (s) => (s.nu > 0.55 ? LEATHER_DARK : undefined));
      R.capsule(x.pelvis[0] + 0.03, x.hipW + 0.06, x.hipU + 0.1, x.pelvis[0] + 0.04, x.hipW + 0.07, x.hipU - 0.05, 0.013, 0.013, STEEL);
      break;
    case 'innkeeper':
      // chef hat: band and puffy top
      R.capsule(hf - 0.01, hr, hu + headR * 0.55, hf - 0.012, hr, hu + headR + 0.02, headR * 0.9, headR * 0.95, WHITE, (s) => (s.t < 0.25 ? WHITE_SHADE : undefined));
      for (const [a, b] of [[0.07, 0.06], [-0.07, 0.07], [0.05, -0.08], [-0.06, -0.06], [0.0, 0.0]] as [number, number][]) R.sphere(hf - 0.012 + a, hr + b, hu + headR + 0.09, 0.095, WHITE, undefined, true);
      break;
    case 'elder':
      if (!fem) {
        // long white beard
        R.capsule(hf + headR * 0.5, hr, hu - headR * 0.55, hf + headR * 0.75 - x.sway * 0.02, hr, hu - headR - 0.15, 0.075, 0.022, BEARD);
        R.sphere(hf + 0.01, hr, hu - 0.01, headR + 0.004, BEARD, (s) => (s.nf > 0.05 && s.nu < -0.36 ? undefined : null));
      }
      break;
    case 'trader':
      // turban with a ruby, pack with bedroll, coin pouch
      R.sphere(hf - 0.012, hr, hu + 0.045, headR + 0.05, TURBAN, (s) => (s.nu < 0.1 ? null : Math.abs(Math.sin(s.nu * 11 + s.nr * 3)) > 0.86 ? TURBAN_DARK : undefined));
      brim(R, [hf - 0.012, hr, hu + 0.07], headR + 0.02, 0.05, TURBAN, 14);
      R.sphere(hf + headR + 0.06, hr, hu + 0.1, 0.026, RUBY);
      R.capsule(x.chest[0] - 0.15, 0, x.chestU + 0.02, x.pelvis[0] - 0.15, 0, x.hipU + 0.08, 0.1, 0.095, PACK, (s) => (Math.abs(s.u - (x.chestU - 0.08)) < 0.014 ? LEATHER_DARK : undefined));
      R.capsule(x.chest[0] - 0.15, -0.15, x.chestU + 0.13, x.chest[0] - 0.15, 0.15, x.chestU + 0.13, 0.05, 0.05, ROLL, (s) => (Math.abs(Math.abs(s.r) - 0.08) < 0.012 ? LEATHER_DARK : undefined));
      R.sphere(x.pelvis[0] + 0.07, x.hipW + 0.04, x.hipU + 0.02, 0.036, GOLD);
      break;
    case 'scout':
      // spyglass at the belt, scarf end
      R.capsule(x.pelvis[0] + 0.05, -(x.hipW + 0.05), x.hipU + 0.1, x.pelvis[0] + 0.07, -(x.hipW + 0.06), x.hipU - 0.04, 0.02, 0.026, GOLD, (s) => (s.t > 0.4 && s.t < 0.7 ? LEATHER_DARK : undefined));
      break;
    case 'radio': {
      // headphones, radio pack with an antenna and a lamp
      for (const k of [-1, 1]) R.sphere(hf, hr + k * (headR + 0.014), hu - 0.005, 0.044, RADIO, (s) => (Math.abs(s.nr) > 0.8 ? HIVIS : undefined));
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.032, RADIO, (s) => (Math.abs(s.nf) < 0.16 && s.nu > 0.05 ? undefined : null));
      const bf = x.chest[0] - 0.15;
      R.capsule(bf, 0, x.chestU + 0.01, x.pelvis[0] - 0.14, 0, x.hipU + 0.12, 0.09, 0.09, RADIO_CASE, (s) => (s.nf < -0.6 && Math.abs(s.r) < 0.04 && Math.abs(Math.sin(s.u * 120)) > 0.7 ? RADIO : undefined));
      R.capsule(bf, 0.07, x.chestU + 0.06, bf - 0.05, 0.09, x.chestU + 0.55, 0.008, 0.006, STEEL_DARK);
      const tip: V3 = [bf - 0.05, 0.09, x.chestU + 0.56];
      R.sphere(...tip, 0.018, LAMP);
      R.glowAt(...tip, 4, LAMP);
      break;
    }
    case 'quest':
      // wide blue hat with a long gold plume, scroll case across the back
      R.sphere(hf - 0.006, hr, hu + 0.045, headR + 0.014, ROYAL, (s) => (s.nu < 0.15 ? null : s.nu < 0.34 ? GOLD : undefined));
      brim(R, [hf, hr, hu + 0.055], headR + 0.055, 0.034, ROYAL_DARK, 20);
      R.capsule(hf, hr + headR + 0.02, hu + 0.09, hf - 0.16, hr + headR + 0.02, hu + 0.24, 0.03, 0.012, GOLD);
      R.capsule(x.chest[0] - 0.13, -0.14, x.hipU + 0.12, x.chest[0] - 0.13, 0.14, x.chestU + 0.08, 0.04, 0.04, SCROLL, (s) => (s.t < 0.12 || s.t > 0.88 ? BURGUNDY : undefined));
      break;
  }
}
