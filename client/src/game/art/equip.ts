/**
 * Equipment art on the pixel rig (equipment rework 2026-12-21): the look of the 10 tiers (materials, gem, glow, how
 * much ornament) and the held models of the 12 weapon categories and the shield. One silhouette per category; the
 * tier only changes materials and small ornaments (gem → runes → fins → crown of shards), so a weapon is always
 * recognized by its shape first.
 */
import type { EqBase, EqTier } from '../../../../shared/equipment';
import { mat, type Mat, type Raster, type Sample } from './raster';

type V3 = [number, number, number];

export interface TierLook {
  metal: Mat;
  dark: Mat;
  trim: Mat;
  grip: Mat;
  wood: Mat;
  gem: Mat | null;
  /** Ornament stage: 0 plain (T1–3), 1 gem and bands (T4–5), 2 runes (T6–7), 3 fins (T8–9), 4 shard crown (T10). */
  stage: 0 | 1 | 2 | 3 | 4;
  /** Colors for the flat icons (art/eqIcons.ts). */
  hex: { m: string; M: string; d: string; t: string; g: string; x: string };
}

const T = (metal: string, light: string, dark: string, trim: string, grip: string, gem: string | null, stage: TierLook['stage'], shiny = true): TierLook => ({
  metal: mat(metal, { shiny }),
  dark: mat(dark, { shiny }),
  trim: mat(trim, { shiny }),
  grip: mat(grip),
  wood: mat(stage >= 3 ? dark : stage === 2 ? '#5a4a5e' : stage === 1 ? '#6b4226' : '#8a5a32'),
  gem: gem ? mat(gem, { emissive: stage >= 2 }) : null,
  stage,
  hex: { m: metal, M: light, d: dark, t: trim, g: grip, x: gem ?? trim },
});

export const TIER_LOOK: Record<EqTier, TierLook> = {
  1: T('#9a948a', '#c4beb2', '#66605a', '#7a5636', '#5a3a22', null, 0, false),
  2: T('#c8773c', '#f0aa70', '#874620', '#a35c2c', '#4a2e1a', null, 0),
  3: T('#a4acb6', '#dde3ea', '#646d78', '#7c8590', '#4a2e1a', null, 0),
  4: T('#b9cbe2', '#f2f8ff', '#5f7796', '#3f6ea8', '#33405a', '#5aa0ff', 1),
  5: T('#7c9c86', '#bcd8c2', '#3f5c4a', '#d0a850', '#3a2a1c', '#6fe08a', 1),
  6: T('#8094ea', '#ccd8ff', '#3b479c', '#c8d4ff', '#2a2f5c', '#8fe4ff', 2),
  7: T('#d2ac50', '#fff0b0', '#7c5c1e', '#3f8f82', '#3a2c14', '#5cf0c8', 2),
  8: T('#a878e4', '#e6d0ff', '#4c2482', '#e8c860', '#2c1648', '#f09aff', 3),
  9: T('#ff9a34', '#ffe6a4', '#a43e10', '#fff0c0', '#5a1e0c', '#ffe066', 3),
  10: T('#f2dfe8', '#ffffff', '#a01c46', '#ff4d6d', '#4a0c24', '#ff7ab0', 4),
};

/** Weapon skin (cosmetic) of the figure being drawn: other metal and light, same shape. */
let skin: { main: string; trim: string } | null = null;
const skinned = new Map<string, TierLook>();
export const useWeaponSkin = (s: { main: string; trim: string } | null): void => void (skin = s);
export function weaponLook(tier: EqTier): TierLook {
  if (!skin) return TIER_LOOK[tier];
  const key = `${skin.main}${skin.trim}${tier}`;
  let l = skinned.get(key);
  if (!l) {
    const t = TIER_LOOK[tier];
    skinned.set(key, (l = { ...T(skin.main, skin.trim, blendHex(skin.main, '#120c18', 0.45), skin.trim, t.hex.g, skin.trim, t.stage), gem: mat(skin.trim, { emissive: true }) }));
  }
  return l;
}
const blendHex = (a: string, b: string, k: number): string => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/** Weapon categories that fill both hands (pose, no shield in front). */
export const TWO_HANDED = new Set<string>(['greatsword', 'spear', 'hammer', 'bow', 'crossbow', 'staff', 'holystaff', 'dual']);

export type EqWeaponKind = 'sword' | 'greatsword' | 'knife' | 'waraxe' | 'spear' | 'hammer' | 'bow' | 'crossbow' | 'staff' | 'wand' | 'holystaff' | 'grimoire' | 'dual';

export const KIND_OF_BASE: Partial<Record<EqBase, EqWeaponKind>> = {
  sword: 'sword',
  greatsword: 'greatsword',
  axe: 'waraxe',
  spear: 'spear',
  hammer: 'hammer',
  dagger: 'knife',
  bow: 'bow',
  crossbow: 'crossbow',
  staff: 'staff',
  wand: 'wand',
  holy_staff: 'holystaff',
  grimoire: 'grimoire',
  dual: 'dual',
};

/**
 * Draws a held weapon at grip g along unit direction d; side = the flat axis facing the camera. charge 0..1 brightens
 * magic heads. Returns the tip.
 */
export function drawEqWeapon(R: Raster, w: EqWeaponKind, tier: EqTier, g: V3, d: V3, side: V3, charge: number): V3 | null {
  const L = weaponLook(tier);
  const st = L.stage;
  const at = (k: number, s = 0): V3 => [g[0] + d[0] * k + side[0] * s, g[1] + d[1] * k + side[1] * s, g[2] + d[2] * k + side[2] * s];
  const cap = (a: V3, b: V3, ra: number, rb: number, m: Mat, same = false) => R.capsule(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, m, undefined, same);
  const tri = (a: V3, b: V3, c: V3, m: Mat) => {
    R.newPart();
    R.tri(...a, ...b, ...c, m);
  };
  const gem = (p: V3, r: number, glow = 3) => {
    if (!L.gem) return;
    R.sphere(...p, r, L.gem);
    if (st >= 2) R.glowAt(...p, glow + charge * 4, L.gem);
  };
  /** Glowing runes along the blade from k0 to k1. */
  const runes = (k0: number, k1: number, step: number, s = 0) => {
    if (st < 2 || !L.gem) return;
    for (let k = k0; k <= k1; k += step) R.dot(...at(k, s), L.gem, 1, 1, 3);
    R.glowAt(...at((k0 + k1) / 2, s), st >= 3 ? 5 : 3.5, L.gem);
  };
  /** Shards floating around the head (tier 10). */
  const crown = (k: number, rad: number) => {
    if (st < 4 || !L.gem) return;
    for (const s of [-1, 1]) {
      R.sphere(...at(k, s * rad), 0.013, L.gem);
      R.sphere(...at(k + rad * 0.8, s * rad * 0.62), 0.01, L.gem);
    }
  };
  switch (w) {
    case 'sword': {
      const len = 0.43;
      const bw = 0.028;
      cap(at(-0.07), at(0.04), 0.016, 0.016, L.grip);
      if (L.gem) gem(at(-0.085), 0.024, 2);
      else R.sphere(...at(-0.08), 0.022, L.dark);
      cap(at(0.05, -0.078), at(0.05, 0.078), 0.016, 0.016, L.trim);
      if (st >= 3) for (const s of [-1, 1]) cap(at(0.05, s * 0.078), at(0.1, s * 0.1), 0.014, 0.006, L.trim, true);
      R.quad(at(0.06, -bw), at(0.06, bw), at(len, bw * 0.85), at(len, -bw * 0.85), L.metal, (s: Sample) => (Math.abs(s.v - 0.5) < 0.1 && s.t < 0.85 ? L.dark : undefined));
      const tip = at(len + 0.06);
      tri(at(len, bw * 0.85), at(len, -bw * 0.85), tip, L.metal);
      runes(0.14, len - 0.04, 0.08);
      crown(len, 0.06);
      return tip;
    }
    case 'greatsword': {
      const len = 0.64;
      const bw = 0.05;
      cap(at(-0.16), at(0.05), 0.018, 0.018, L.grip);
      if (L.gem) gem(at(-0.175), 0.03, 2);
      else R.sphere(...at(-0.17), 0.028, L.dark);
      cap(at(0.06, -0.115), at(0.06, 0.115), 0.021, 0.021, L.trim);
      // broad blade with a dark fuller and a waist above the guard
      R.quad(at(0.07, -bw * 0.75), at(0.07, bw * 0.75), at(0.2, bw), at(0.2, -bw), L.metal, (s: Sample) => (Math.abs(s.v - 0.5) < 0.14 ? L.dark : undefined));
      R.quad(at(0.2, -bw), at(0.2, bw), at(len, bw), at(len, -bw), L.metal, (s: Sample) => (Math.abs(s.v - 0.5) < 0.14 && s.t < 0.8 ? L.dark : undefined));
      const tip = at(len + 0.09);
      tri(at(len, bw), at(len, -bw), tip, L.metal);
      if (st >= 1) for (const s of [-1, 1]) tri(at(0.16, s * bw * 0.8), at(0.25, s * bw), at(0.24, s * (bw + 0.045)), L.trim);
      if (st >= 3) for (const s of [-1, 1]) tri(at(0.42, s * bw), at(0.52, s * bw), at(0.54, s * (bw + 0.04)), L.trim);
      runes(0.16, len - 0.06, 0.1);
      crown(len, 0.09);
      return tip;
    }
    case 'dual':
    case 'knife': {
      const len = w === 'dual' ? 0.25 : 0.21;
      const bw = 0.022;
      cap(at(-0.06), at(0.03), 0.016, 0.016, L.grip);
      R.sphere(...at(-0.07), 0.018, L.dark);
      cap(at(0.035, -0.042), at(0.035, 0.042), 0.013, 0.013, L.trim);
      // a slightly curved single-edged blade
      R.quad(at(0.045, -bw), at(0.045, bw), at(len, bw * 1.5), at(len, 0), L.metal, (s: Sample) => (s.v < 0.25 ? L.dark : undefined));
      const tip = at(len + 0.075, bw * 2.2);
      tri(at(len, bw * 1.5), at(len, 0), tip, L.metal);
      if (st >= 3) tri(at(0.08, -bw), at(0.14, -bw * 0.6), at(0.07, -bw * 2.6), L.trim);
      runes(0.1, len, 0.06, 0.008);
      crown(len, 0.045);
      return tip;
    }
    case 'waraxe': {
      cap(at(-0.12), at(0.4), 0.017, 0.017, L.wood);
      cap(at(-0.02), at(0.04), 0.021, 0.021, L.grip);
      const top = 0.31;
      const blade = (s: number, k: number) => {
        // bearded crescent: neck, then the flared edge
        R.newPart();
        R.tri(...at(top + 0.035, s * 0.015), ...at(top + 0.1 * k, s * 0.125 * k), ...at(top - 0.125 * k, s * 0.125 * k), L.metal);
        R.tri(...at(top + 0.035, s * 0.015), ...at(top - 0.125 * k, s * 0.125 * k), ...at(top - 0.04, s * 0.015), L.metal);
        cap(at(top + 0.1 * k, s * 0.125 * k), at(top, s * 0.155 * k), 0.012, 0.014, L.trim);
        cap(at(top, s * 0.155 * k), at(top - 0.125 * k, s * 0.125 * k), 0.014, 0.012, L.trim, true);
      };
      blade(1, st >= 3 ? 1.15 : 1);
      if (st >= 3) blade(-1, 0.85);
      else tri(at(top + 0.03, -0.015), at(top - 0.03, -0.015), at(top + 0.005, -0.09), L.dark);
      cap(at(top - 0.045), at(top + 0.045), 0.024, 0.024, L.dark);
      if (st >= 1) tri(at(0.4, 0.018), at(0.4, -0.018), at(0.47), L.metal);
      gem(at(top), 0.022, 4);
      crown(top + 0.12, 0.12);
      return at(top, 0.15);
    }
    case 'spear': {
      cap(at(-0.46), at(0.62), 0.015, 0.015, L.wood);
      cap(at(0.55), at(0.62), 0.022, 0.02, L.trim);
      R.sphere(...at(-0.47), 0.02, L.dark);
      // long leaf blade
      const tip = at(0.88);
      R.newPart();
      R.tri(...at(0.62, 0), ...at(0.7, 0.045), ...tip, L.metal);
      R.tri(...at(0.62, 0), ...tip, ...at(0.7, -0.045), L.dark);
      if (st >= 1) for (const s of [-1, 1]) cap(at(0.6, 0), at(0.64, s * 0.075), 0.012, 0.007, L.trim);
      if (st >= 3) for (const s of [-1, 1]) tri(at(0.62, s * 0.06), at(0.65, s * 0.09), at(0.78, s * 0.085), L.metal);
      gem(at(0.61), 0.02, 3);
      // a cloth ribbon under the head
      cap(at(0.53, 0.012), at(0.44, 0.045), 0.014, 0.007, L.gem ?? L.trim);
      crown(0.78, 0.08);
      return tip;
    }
    case 'hammer': {
      cap(at(-0.2), at(0.42), 0.02, 0.02, L.wood);
      cap(at(-0.18), at(-0.02), 0.023, 0.023, L.grip);
      // a long square-ish head across the shaft
      const u = 0.43;
      cap(at(u, -0.1), at(u, 0.1), 0.068, 0.068, L.metal);
      cap(at(u, -0.125), at(u, -0.105), 0.078, 0.078, L.dark);
      cap(at(u, 0.105), at(u, 0.125), 0.078, 0.078, L.dark);
      cap(at(u - 0.07), at(u + 0.07), 0.028, 0.028, L.trim);
      if (st >= 1) gem(at(u + 0.02), 0.03, 5);
      if (st >= 2) tri(at(u + 0.07, 0.024), at(u + 0.07, -0.024), at(u + 0.16), L.trim);
      if (st >= 3) for (const s of [-1, 1]) tri(at(u + 0.05, s * 0.13), at(u - 0.05, s * 0.13), at(u, s * 0.215), L.trim);
      crown(u + 0.1, 0.12);
      return at(u);
    }
    case 'staff': {
      cap(at(-0.46), at(0.5), 0.019, 0.017, L.wood);
      cap(at(0.4), at(0.47), 0.023, 0.023, L.trim);
      // a claw holding an orb
      for (const s of [-1, 1]) {
        cap(at(0.49, s * 0.012), at(0.57, s * 0.062), 0.014, 0.012, L.dark);
        cap(at(0.57, s * 0.062), at(0.66, s * 0.038), 0.012, 0.006, L.dark, true);
      }
      const orb = L.gem ?? ORB[tier];
      R.sphere(...at(0.6), 0.04 + charge * 0.008, orb);
      R.glowAt(...at(0.6), 5 + st * 0.6 + charge * 5, orb);
      if (st >= 3) for (const s of [-1, 1]) tri(at(0.52, s * 0.05), at(0.6, s * 0.07), at(0.63, s * 0.14), L.metal);
      crown(0.66, 0.1);
      return at(0.61);
    }
    case 'wand': {
      cap(at(-0.07), at(0.03), 0.019, 0.016, L.grip);
      cap(at(0.03), at(0.24), 0.014, 0.009, st >= 1 ? L.metal : L.wood);
      cap(at(0.04), at(0.055), 0.022, 0.022, L.trim);
      const orb = L.gem ?? ORB[tier];
      // a four-pointed star at the end
      const c = 0.285;
      R.newPart();
      const r = 0.05 + st * 0.005;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        R.tri(...at(c + a * r, b * r), ...at(c + (a ? 0 : 0.016), a ? 0.016 : 0), ...at(c - (a ? 0 : 0.016), a ? -0.016 : 0), L.trim);
      }
      R.sphere(...at(c), 0.022 + charge * 0.006, orb);
      R.glowAt(...at(c), 3.5 + charge * 4, orb);
      crown(c, 0.075);
      return at(c);
    }
    case 'holystaff': {
      cap(at(-0.46), at(0.46), 0.018, 0.016, st >= 2 ? L.trim : HOLY_WOOD);
      cap(at(0.38), at(0.44), 0.024, 0.024, L.metal);
      // a sun: ring with rays around a warm core
      const c = 0.56;
      const n = 12;
      const rr = 0.075;
      R.newPart();
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        R.capsule(...at(c + Math.sin(a0) * rr, Math.cos(a0) * rr), ...at(c + Math.sin(a1) * rr, Math.cos(a1) * rr), 0.014, 0.014, L.metal, undefined, true);
      }
      const rays = st >= 3 ? 8 : 4;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2 + (rays === 4 ? 0 : 0);
        const len = i % 2 && rays === 8 ? 0.13 : 0.15;
        cap(at(c + Math.sin(a) * rr, Math.cos(a) * rr), at(c + Math.sin(a) * len, Math.cos(a) * len), 0.013, 0.005, L.trim);
      }
      const core = st >= 2 && L.gem ? L.gem : SUN;
      R.sphere(...at(c), 0.036 + charge * 0.008, core);
      R.glowAt(...at(c), 5.5 + charge * 5, SUN);
      return at(c);
    }
    case 'grimoire': {
      // an open book held in front of the chest: two covers and pages, the letters glow
      const orb = L.gem ?? ORB[tier];
      const o: V3 = [g[0] + 0.05, g[1] - 0.05, g[2] + 0.05];
      const p = (f: number, r: number, u: number): V3 => [o[0] + f, o[1] + r, o[2] + u];
      const cover = st >= 1 ? L.dark : mat('#7a3a24');
      const letters = (s: Sample) => (s.t > 0.15 && s.t < 0.85 && s.v > 0.15 && s.v < 0.85 && Math.abs(((s.v * 4) % 1) - 0.5) < 0.22 ? (st >= 2 ? orb : INK) : undefined);
      // covers slightly larger and below the pages
      R.quad(p(-0.075, -0.155, 0.045), p(0.1, -0.155, 0.085), p(0.1, 0, 0.035), p(-0.075, 0, -0.005), cover);
      R.quad(p(-0.075, 0.155, 0.045), p(0.1, 0.155, 0.085), p(0.1, 0, 0.035), p(-0.075, 0, -0.005), cover);
      R.quad(p(-0.06, -0.14, 0.062), p(0.085, -0.14, 0.097), p(0.085, 0, 0.05), p(-0.06, 0, 0.012), PAGE, letters, 1);
      R.quad(p(-0.06, 0.14, 0.062), p(0.085, 0.14, 0.097), p(0.085, 0, 0.05), p(-0.06, 0, 0.012), PAGE, letters, 1);
      for (const s of [-1, 1]) for (const f of [-0.075, 0.1]) R.sphere(...p(f, s * 0.155, f < 0 ? 0.045 : 0.085), 0.016, L.trim);
      const tip = p(0.02, 0, 0.2);
      R.sphere(...tip, 0.02 + st * 0.003 + charge * 0.012, orb);
      R.glowAt(...tip, 4 + charge * 5, orb);
      if (st >= 3) for (const s of [-1, 1]) R.sphere(...p(0.02, s * 0.09, 0.17), 0.012, orb);
      return tip;
    }
    case 'crossbow': {
      // stock along d, limbs across, bolt on the rail
      cap(at(-0.16), at(0.28), 0.024, 0.02, L.wood);
      cap(at(-0.2), at(-0.13), 0.034, 0.028, L.wood);
      cap(at(0.0), at(0.02), 0.03, 0.03, L.dark);
      const f = 0.27;
      for (const s of [-1, 1]) {
        cap(at(f, 0), at(f - 0.015, s * 0.12), 0.021, 0.017, L.metal);
        cap(at(f - 0.015, s * 0.12), at(f - 0.075, s * 0.215), 0.017, 0.01, L.metal, true);
        cap(at(f - 0.075, s * 0.215), at(0.06, 0), 0.005, 0.005, STRING);
        if (st >= 3) tri(at(f, s * 0.1), at(f - 0.03, s * 0.16), at(f + 0.075, s * 0.16), L.trim);
        else if (st >= 1) R.sphere(...at(f - 0.075, s * 0.215), 0.017, L.trim);
      }
      cap(at(f - 0.02), at(f + 0.03), 0.026, 0.026, L.trim);
      const up: V3 = [0, 0, 0.026];
      const q = (k: number): V3 => {
        const a = at(k);
        return [a[0] + up[0], a[1] + up[1], a[2] + up[2]];
      };
      cap(q(0.05), q(0.34), 0.009, 0.009, L.dark);
      R.sphere(...q(0.35), 0.016, L.gem ?? L.metal);
      gem(at(f), 0.02, 3);
      return at(0.36);
    }
    case 'bow':
      return null; // drawEqBow
  }
}

const STRING = mat('#e8e2d0', { flat: true });
const PAGE = mat('#f0e4c4');
const INK = mat('#5a4632', { flat: true });
const SUN = mat('#ffe08a', { emissive: true });
const HOLY_WOOD = mat('#d8c8a0');
const FLETCH = mat('#f0ece0');
const ORB: Record<EqTier, Mat> = Object.fromEntries(
  ['#7dff8a', '#ffb070', '#bfe4ff', '#5aa0ff', '#6fe08a', '#8fe4ff', '#5cf0c8', '#f09aff', '#ffe066', '#ff7ab0'].map((c, i) => [i + 1, mat(c, { emissive: true })]),
) as Record<EqTier, Mat>;

const vadd = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** The bow at `hand`, aim and up unit vectors; stringTo = where the string is pulled to (null = at rest). */
export function drawEqBow(R: Raster, tier: EqTier, hand: V3, aim: V3, up: V3, stringTo: V3 | null): void {
  const L = weaponLook(tier);
  const st = L.stage;
  const N = 8;
  const pts: V3[] = [];
  const h = 0.3 + st * 0.012;
  const pull = stringTo ? 0.03 : 0;
  for (let i = 0; i <= N; i++) {
    const a = -1 + (2 * i) / N;
    // recurved tips
    const bend = 0.085 * (1 - a * a) - 0.02 + (Math.abs(a) > 0.9 ? 0.02 : 0) - pull * a * a;
    pts.push(vadd(vadd(hand, up, a * h), aim, bend));
  }
  const limb = st >= 1 ? L.metal : L.wood;
  R.newPart();
  for (let i = 0; i < N; i++) {
    const mid = i === 3 || i === 4;
    const end = i === 0 || i === N - 1;
    R.capsule(...pts[i], ...pts[i + 1], end ? 0.012 : 0.018, end ? 0.012 : 0.018, mid ? L.grip : end ? L.trim : limb, undefined, true);
  }
  for (const i of [2, N - 2]) R.sphere(...pts[i], 0.02, L.trim);
  if (st >= 3) {
    for (const [i, s] of [[1, -1], [N - 1, 1]]) {
      R.newPart();
      R.tri(...pts[i], ...vadd(pts[i], up, -s * 0.06), ...vadd(vadd(pts[i], aim, 0.09), up, s * 0.03), L.trim);
    }
  }
  if (L.gem) {
    R.sphere(...vadd(pts[N / 2], aim, 0.018), 0.018, L.gem);
    if (st >= 2) R.glowAt(...pts[N / 2], 4, L.gem);
  }
  const top = pts[0];
  const bot = pts[N];
  const mid: V3 = stringTo ?? vadd([(top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, (top[2] + bot[2]) / 2], aim, -0.02);
  R.capsule(...top, ...mid, 0.004, 0.004, STRING);
  R.capsule(...mid, ...bot, 0.004, 0.004, STRING, undefined, true);
  if (stringTo) {
    const head = vadd(stringTo, aim, 0.42);
    R.capsule(...stringTo, ...head, 0.007, 0.007, L.wood);
    R.newPart();
    R.tri(...vadd(head, up, 0.022), ...vadd(head, up, -0.022), ...vadd(head, aim, 0.055), st >= 2 && L.gem ? L.gem : L.metal);
    R.sphere(...vadd(stringTo, aim, 0.03), 0.014, FLETCH);
  }
}

/** A shield centered at c with outward normal n (model, horizontal) and side axis sd. T1–3 round, T4–7 kite, T8+ winged. */
export function drawEqShield(R: Raster, tier: EqTier, c: V3, n: V3, sd: V3): void {
  const L = TIER_LOOK[tier];
  const st = L.stage;
  const P = (a: number, b: number, o = 0): V3 => [c[0] + sd[0] * a + n[0] * o, c[1] + sd[1] * a + n[1] * o, c[2] + sd[2] * a + n[2] * o + b];
  if (tier <= 3) {
    const e2: V3 = [0, 0, 1];
    const plank = tier === 1;
    R.disc(P(0, 0), sd, e2, 0.155, L.trim);
    R.disc(P(0, 0, 0.012), sd, e2, 0.128, plank ? L.wood : L.metal, (s) => (plank && Math.abs(Math.sin(s.v * Math.PI * 4)) < 0.16 ? L.trim : undefined), 14, 1);
    R.sphere(...P(0, 0, 0.03), 0.04, L.dark);
    return;
  }
  const shape = (k: number, m: Mat, bias: number) => {
    R.newPart();
    const a = P(-0.135 * k, 0.15 * k);
    const t = P(0, 0.18 * k);
    const b = P(0.135 * k, 0.15 * k);
    const cc = P(0.13 * k, -0.04 * k);
    const d = P(-0.13 * k, -0.04 * k);
    const tip = P(0, -0.23 * k);
    R.tri(...a, ...t, ...b, m, undefined, undefined, bias);
    R.tri(...a, ...b, ...cc, m, undefined, undefined, bias);
    R.tri(...a, ...cc, ...d, m, undefined, undefined, bias);
    R.tri(...d, ...cc, ...tip, m, undefined, undefined, bias);
  };
  if (st >= 3)
    for (const s of [-1, 1]) {
      R.newPart();
      R.tri(...P(s * 0.11, 0.12), ...P(s * 0.13, -0.02), ...P(s * 0.215, 0.2), L.trim);
      R.tri(...P(s * 0.11, 0.0), ...P(s * 0.1, -0.11), ...P(s * 0.19, 0.05), L.trim);
    }
  shape(1, L.trim, 0);
  shape(0.82, L.metal, 0.9);
  shape(0.5, L.dark, 1.5);
  if (L.gem) {
    R.sphere(...P(0, 0.02, 0.03), 0.036, L.gem);
    if (st >= 2) R.glowAt(...P(0, 0.02, 0.03), 4.5, L.gem);
  }
}
