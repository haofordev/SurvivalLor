/**
 * Class outfits from the class data (ClassArt): body family, main and trim colours, head piece, back piece, shoulders, aura. No
 * class id anywhere: a new class only needs its `art` line. Small details (chest pattern, emblem) are picked from the recipe itself.
 * An ascension stage (4..6) makes the trim glow, then adds shoulder gems, then a fan of light shards behind the shoulders.
 */
import type { ClassArt } from '../../../../shared/index';
import type { EqTier } from '../../../../shared/equipment';
import { hashString } from '../../util/color';
import { TIER_LOOK } from './equip';
import { add, lerpV, type ExtraCtx, type Outfit, type TorsoCtx, type V3 } from './human';
import { hexRgb, mat, type Mat, type Raster, type Sample } from './raster';
import { SKINS } from './skins';

const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const DARK = mat('#1c1418', { flat: true });
const STEEL_DARK = mat('#6f7986', { shiny: true });
const PAPER = mat('#efe2bc');
const FLETCH = mat('#f0ece0');
const IVORY = '#e8dcbc';

/** Blend of two #hex colours. */
export function mix(a: string, b: string, k: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
}
export const dim = (h: string, k: number) => mix(h, '#0c0a14', 1 - k);
export const lit = (h: string, k: number) => mix(h, '#ffffff', k);
const lum = (h: string) => {
  const [r, g, b] = hexRgb(h);
  return (r * 0.3 + g * 0.59 + b * 0.11) / 255;
};

/** Materials of the head, back and shoulder pieces (drawClassGear). */
export interface ClassGear {
  art: ClassArt;
  /** Main colour used (near-black ones are lifted a little). */
  main: string;
  metal: Mat;
  metalDark: Mat;
  trim: Mat;
  /** Glowing accent: aura colour. */
  glow: Mat;
  asc: number;
}

const cache = new Map<string, Outfit>();

const fuzz = (s: Sample) => Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71));

/** Outfit of a class (its art) at an ascension stage (0, 4, 5, 6). */
export function classOutfit(a: ClassArt, asc: number): Outfit {
  const key = [a.body, a.main, a.trim, a.head, a.back, a.shoulders, a.aura, asc].join();
  let o = cache.get(key);
  if (!o) cache.set(key, (o = make(a, asc)));
  return o;
}

function make(a: ClassArt, asc: number): Outfit {
  // Near-black cloth keeps a little of its trim so its folds still read on dark ground.
  const main = lum(a.main) < 0.17 ? mix(a.main, a.trim, 0.13) : a.main;
  const shiny = a.body === 'plate' || a.body === 'mail';
  const M = mat(main, { shiny });
  const D = mat(dim(main, 0.62), { shiny });
  const L = mat(lit(main, 0.2), { shiny });
  const T = mat(a.trim, { shiny: true });
  const glow = mat(a.aura ? SKINS[a.aura].hex[1] : a.trim, { emissive: true });
  const hem = asc >= 4 ? glow : T;
  const variant = hashString(a.main + a.trim) % 4;
  const metal = mat(shiny ? lit(main, 0.12) : mix(main, '#9aa2ae', 0.5), { shiny: true });
  const metalDark = mat(dim(shiny ? main : mix(main, '#9aa2ae', 0.4), 0.6), { shiny: true });
  const gear: ClassGear = { art: a, main, metal, metalDark, trim: T, glow, asc };
  const sh = a.shoulders ?? 'none';
  const soft = a.body === 'robe' || a.body === 'cloth';
  const base: Outfit = {
    shirt: M, sleeve: M, forearm: M, glove: null, pants: D, shin: D, boots: LEATHER_DARK, belt: LEATHER_DARK, buckle: T,
    pauldron: sh === 'none' ? null : a.body === 'fur' ? mat(mix(main, IVORY, 0.35)) : soft ? L : metal,
    pauldronR: sh === 'big' ? 0.096 : sh === 'spikes' ? 0.084 : 0.066,
    pauldronTrim: hem,
    cape: a.back === 'cape' ? mat(mix(dim(main, 0.72), a.trim, shiny ? 0.22 : 0.06)) : null,
    capeTrim: hem,
    capeLen: a.body === 'leather' || a.body === 'cloth' ? 0.34 : 0.14,
    hood: a.head === 'hood' ? mat(dim(main, 0.85)) : null,
    hoodRim: hem,
    robe: null, skirt: null, skirtTrim: hem, quiver: false, sleeveWide: 0, robeHem: hem, robeSeam: D, cuff: hem, gear,
    torso: () => undefined,
  };
  const belt = (s: Sample, c: TorsoCtx): Mat | undefined => (Math.abs(s.u - c.beltU) < 0.019 ? (s.nf > 0.8 && Math.abs(s.r) < 0.024 ? glow : base.belt) : undefined);
  /** Small glowing sign on the chest: its outline follows the aura. */
  const sign = (s: Sample, c: TorsoCtx): Mat | undefined => {
    if (!a.aura || s.nf < 0.5) return undefined;
    const r = Math.abs(s.r);
    const u = s.u - (c.chestU - 0.055);
    const v = Math.abs(u);
    const k = SKINS[a.aura];
    let hit: boolean;
    switch (k.ground) {
      case 'rune': // diamond, or a cross
        hit = k.points ? r + v < 0.036 && r + v > 0.012 : (r < 0.012 && v < 0.042) || (v < 0.012 && r < 0.034);
        break;
      case 'blot': // drop
        hit = Math.hypot(r, u + 0.008) < 0.026 || (r < 0.01 && u > 0 && u < 0.036);
        break;
      case 'crack': // bolt
        hit = Math.abs(s.r - Math.sign(u) * 0.014) < 0.013 && v < 0.04;
        break;
      case 'flame':
        hit = r < 0.028 - Math.max(0, u) * 0.7 && u > -0.024 && u < 0.042;
        break;
      default: // two bars
        hit = Math.abs(r - 0.022) < 0.009 && v < 0.026;
    }
    return hit ? glow : undefined;
  };
  const paint = (f: (s: Sample, c: TorsoCtx) => Mat | undefined) => (s: Sample, c: TorsoCtx) => tierTorso(s, c) ?? sign(s, c) ?? f(s, c) ?? belt(s, c);

  switch (a.body) {
    case 'plate':
      return {
        ...base, sleeve: metalDark, forearm: metal, glove: metalDark, pants: metalDark, shin: metal, boots: metalDark, knee: hem,
        skirt: variant % 2 ? D : mat(mix(dim(main, 0.6), a.trim, 0.25)), sleeveWide: 0.008,
        torso: paint((s, c) => {
          if (s.u > c.chestU + 0.045) return T; // gorget
          if (variant === 0 && s.nf > 0.3 && Math.abs(s.r) < 0.014) return T; // keel
          if (variant === 1 && s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.05) < 0.011) return T; // edged surcoat
          if (variant === 2 && s.nf > 0 && Math.abs(s.u - (c.chestU - 0.09) - Math.abs(s.r) * 0.8) < 0.013) return T; // chevron
          if (variant === 3 && s.u < c.chestU - 0.06 && Math.abs(Math.sin(s.u * 75)) < 0.3) return metalDark; // lames
          return undefined;
        }),
      };
    case 'mail': {
      const chain = mat(mix('#7d858f', main, 0.18), { shiny: true });
      return {
        ...base, shirt: chain, sleeve: chain, forearm: LEATHER, glove: LEATHER_DARK, pants: mat(dim(main, 0.5)), shin: metal, skirt: M,
        torso: paint((s, c) => {
          if (Math.abs(s.r) < 0.062 || s.nf < -0.5) {
            if (Math.abs(s.r) > 0.05 && s.nf > 0) return T;
            return variant >= 2 && s.r > 0 && s.nf > 0 ? L : M; // tabard, sometimes halved
          }
          return Math.sin(s.u * 190) * Math.sin((s.r + s.f) * 190) > 0.25 ? STEEL_DARK : undefined; // rings
        }),
      };
    }
    case 'leather': {
      const legs = mat(mix(dim(main, 0.6), '#4a4038', 0.5));
      return {
        ...base, sleeve: variant % 2 ? D : mat(mix(main, '#c8b08a', 0.45)), forearm: LEATHER_DARK, glove: LEATHER_DARK, pants: legs, shin: legs,
        boots: mat('#3a281c'), skirt: a.back === 'cape' || variant === 2 ? D : null,
        torso: paint((s, c) => {
          if (Math.abs(s.u - (c.chestU - 0.05) - s.r * (variant < 2 ? 1 : -1)) < 0.017) return LEATHER; // strap
          if (variant === 1 && Math.abs(s.u - (c.chestU - 0.05) + s.r) < 0.015) return LEATHER;
          if (s.u > c.chestU + 0.035) return T; // collar
          if (variant === 3 && s.nf > 0 && Math.sin(s.u * 120) * Math.sin(s.r * 120) > 0.8) return T; // studs
          if (s.nf > 0.5 && Math.abs(s.r) < 0.011) return D; // laces
          return undefined;
        }),
      };
    }
    case 'robe':
      return {
        ...base, robe: M, belt: T, sleeveWide: 0.032, mantle: variant === 0 || variant === 3 ? D : undefined, robeSeam: variant === 1 ? T : D,
        torso: paint((s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.016) return T;
          if (variant === 0 && s.nf > 0.4 && Math.abs(s.r) < 0.016) return T; // front band
          if (variant === 1 && s.nf > 0.2 && s.u > c.beltU && Math.abs(Math.abs(s.r) * 1.4 - (c.chestU + 0.04 - s.u)) < 0.017) return T; // V collar
          if (variant === 2 && Math.abs(s.u - (c.chestU - 0.02) + s.r * 1.3) < 0.021) return T; // sash
          if (variant === 3 && s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.042) < 0.014) return T; // stole
          return undefined;
        }),
      };
    case 'fur': {
      const pelt = mat(mix(main, IVORY, 0.35));
      const peltDark = mat(mix(main, '#2a2018', 0.35));
      return {
        ...base, sleeve: variant % 2 ? M : pelt, forearm: null, glove: LEATHER_DARK, pants: mat(mix(dim(main, 0.6), '#4a3424', 0.5)), shin: pelt, skirt: M,
        collar: pelt,
        torso: paint((s, c) => {
          if (Math.abs(Math.abs(s.r) - Math.abs(s.u - (c.chestU - 0.05)) * 0.8) < 0.012) return LEATHER_DARK; // crossed straps
          return fuzz(s) > 0.88 ? peltDark : undefined;
        }),
      };
    }
    case 'cloth': {
      const inner = mat(mix(a.trim, '#e8e0d0', 0.5));
      const legs = mat(mix(dim(main, 0.5), '#5a5048', 0.4));
      return {
        ...base, sleeve: variant % 2 ? inner : M, forearm: variant < 2 ? null : variant === 3 ? inner : M, pants: legs, shin: legs, boots: mat('#4a3424'),
        belt: T, skirt: a.back === 'cape' ? null : M, sleeveWide: variant >= 2 ? 0.014 : 0,
        torso: paint((s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.024) return T; // sash
          const open = Math.max(0, s.u - c.beltU) * 0.22; // the coat opens toward the collar
          if (s.nf > 0.3 && Math.abs(s.r) < 0.022 + open) return Math.abs(s.r) > 0.012 + open ? T : inner;
          return undefined;
        }),
      };
    }
    case 'bone': {
      const pale = lum(a.main) > 0.5;
      const bone = mat(pale ? main : mix(a.trim, IVORY, 0.4));
      const cloth = mat(pale ? dim(a.trim, 0.55) : main);
      return {
        ...base, shirt: cloth, sleeve: cloth, forearm: bone, glove: bone, pants: cloth, shin: bone, boots: mat('#2a2220'), skirt: cloth, robeSeam: bone, knee: bone,
        pauldron: base.pauldron && bone, belt: bone,
        torso: paint((s, c) =>
          s.nf > -0.2 && s.u > c.beltU + 0.03 && s.u < c.chestU + 0.04 && (Math.abs(s.r) < 0.012 || Math.sin((s.u + Math.abs(s.r) * 0.4) * 150) > 0.35) ? bone : undefined, // ribs
        ),
      };
    }
  }
}

/** Worn armor on the torso: a bandolier, then a small breast plate in the tier's metal, over the class outfit. */
export function tierTorso(s: Sample, c: TorsoCtx): Mat | undefined {
  if (!c.tier) return undefined;
  const L = TIER_LOOK[c.tier as EqTier];
  if (c.tier >= 8 && (s.u > c.chestU + 0.035 || Math.abs(s.u - c.beltU) < 0.024)) return L.metal; // collar, waist
  if (c.tier <= 2) return Math.abs(s.u - (c.chestU - 0.06) + s.r * 1.1) < 0.02 ? (c.tier === 1 ? LEATHER : L.metal) : undefined;
  const u = s.u - (c.chestU - 0.045);
  const w = 0.062 - Math.max(0, -u) * 0.55;
  if (s.nf > 0.4 && u < 0.055 && u > -0.075 && Math.abs(s.r) < w) {
    if (L.gem && Math.abs(s.r) < 0.02 && Math.abs(u - 0.005) < 0.022) return L.gem;
    return Math.abs(s.r) > w - 0.016 || u > 0.038 ? L.trim : L.metal;
  }
  return undefined;
}

/** What the head piece hides of the hair. */
export function headCover(a: ClassArt): 'none' | 'hood' | 'helmet' {
  switch (a.head) {
    case 'fullhelm':
      return 'helmet';
    case 'helm':
    case 'hood':
    case 'hat':
    case 'skull':
      return 'hood';
    default:
      return 'none';
  }
}

/** A flat ring of small spheres (brims, crowns, halos). */
function ring(R: Raster, c: V3, rad: number, n: number, size: number, m: Mat | ((i: number) => Mat)): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    R.sphere(c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2], size, typeof m === 'function' ? m(i) : m, undefined, true);
  }
}

/** Head piece, shoulder spikes, back piece and ascension marks, on top of the drawn body. */
export function drawClassGear(R: Raster, g: ClassGear, x: ExtraCtx): void {
  drawHead(R, g, x);
  drawBack(R, g, x);
  for (const [sh, s] of [[x.shL, -1], [x.shR, 1]] as [V3, number][]) {
    if (g.art.shoulders === 'spikes') {
      R.newPart();
      for (const [df, dr, du] of [[0.02, 0.075, 0.15], [-0.05, 0.1, 0.11], [0.06, 0.1, 0.09]] as V3[])
        R.capsule(sh[0] + df * 0.6, sh[1] + s * 0.03, sh[2] + 0.05, sh[0] + df, sh[1] + s * dr, sh[2] + du, 0.026, 0.006, g.trim, undefined, true);
    }
    if (g.asc >= 5) {
      const p: V3 = add(sh, [0.05, s * 0.05, 0.05]);
      R.sphere(...p, 0.024, g.glow);
      R.glowAt(...p, 3.5, g.glow);
    }
  }
  if (g.asc >= 6) {
    // light shards standing behind the shoulders
    for (let i = -2; i <= 2; i++) {
      const b: V3 = [x.chest[0] - 0.2, i * 0.13, x.chestU + 0.2 - Math.abs(i) * 0.07];
      const t: V3 = [b[0] - 0.05, i * 0.2, b[2] + 0.2 - Math.abs(i) * 0.03];
      const m = lerpV(b, t, 0.35);
      R.capsule(...b, ...m, 0.008, 0.026, g.glow);
      R.capsule(...m, ...t, 0.026, 0.006, g.glow, undefined, true);
    }
    R.glowAt(x.chest[0] - 0.22, 0, x.chestU + 0.25, 5, g.glow);
  }
}

function drawHead(R: Raster, g: ClassGear, x: ExtraCtx): void {
  const [hf, hr, hu] = x.head;
  const q = x.headR;
  const { trim, glow, metal, metalDark } = g;
  // A worn helmet (phase 4) takes the place of the class head piece; a halo still floats above it.
  if (x.helm && g.art.head !== 'halo') return;
  switch (g.art.head) {
    case 'none':
    case 'hood': // cloth: drawn with the body
      return;
    case 'helm':
      R.sphere(hf - 0.004, hr, hu + 0.01, q + 0.028, metal, (s) => {
        if (s.nf > 0.35 && s.nu < 0.14) return s.nu > -0.35 && s.nf > 0.75 && Math.abs(s.nr) < 0.07 ? metalDark : null; // open face, nose guard
        if (s.nu < -0.55) return null;
        if (Math.abs(s.nu - 0.22) < 0.09) return trim;
        return Math.abs(s.nr) < 0.1 && s.nu > 0.3 ? metalDark : undefined;
      });
      R.capsule(hf, 0, hu + q + 0.02, hf, 0, hu + q + 0.07, 0.022, 0.008, trim);
      return;
    case 'fullhelm':
      R.sphere(hf - 0.006, hr, hu + 0.006, q + 0.028, metal, (s) => {
        if (s.nu < -0.75) return null;
        if (s.nf > 0.5 && s.nu > -0.2 && s.nu < 0.04) return Math.abs(s.nr) < 0.09 ? trim : DARK; // visor slit
        if (s.nf > 0.6 && s.nu < -0.3 && Math.abs(Math.sin(s.nr * 14)) < 0.35) return DARK; // breaths
        return Math.abs(s.nr) < 0.12 && s.nu > 0.25 ? trim : undefined;
      });
      if (g.art.aura) for (const s of [-1, 1]) R.dot(hf + (q + 0.02) * 0.95, hr + s * 0.05, hu - 0.012, glow, 1, 1, 3, 1, s * 0.4, 0, 1.4);
      R.capsule(hf + 0.05, 0, hu + q + 0.035, hf - 0.14 - x.sway * 0.04, 0, hu + q - 0.02, 0.032, 0.022, trim); // plume
      return;
    case 'hat': {
      const cloth = mat(dim(g.main, 0.8));
      if (g.art.body === 'robe') {
        // pointed hat, tip bent back
        const mid: V3 = [hf - 0.05, hr, hu + q + 0.13];
        R.capsule(hf - 0.01, hr, hu + q * 0.55, ...mid, 0.118, 0.05, cloth, (s) => (s.t < 0.16 ? trim : undefined));
        R.capsule(...mid, mid[0] - 0.1 - x.sway * 0.05, hr, mid[2] + 0.07, 0.05, 0.012, cloth, undefined, true);
        ring(R, [hf, hr, hu + q * 0.45], q + 0.055, 16, 0.03, cloth);
      } else {
        // wide brim, round crown, band, a side plume
        R.sphere(hf - 0.006, hr, hu + 0.045, q + 0.012, cloth, (s) => (s.nu < 0.15 ? null : s.nu < 0.36 ? trim : undefined));
        ring(R, [hf, hr, hu + 0.052], q + 0.06, 18, 0.034, cloth);
        R.capsule(hf - 0.05, hr + q * 0.8, hu + 0.1, hf - 0.16, hr + q, hu + 0.21, 0.014, 0.028, trim);
      }
      return;
    }
    case 'crown':
      R.sphere(hf, hr, hu, q + 0.026, trim, (s) => (Math.abs(s.nu - 0.42) < 0.1 ? undefined : null));
      R.newPart();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const c = Math.cos(a);
        const d = Math.sin(a);
        const r = q * 0.95;
        R.capsule(hf + c * r, hr + d * r, hu + 0.075, hf + c * (r + 0.02), hr + d * (r + 0.02), hu + (i === 0 ? 0.225 : 0.175), 0.024, 0.008, trim, undefined, true);
      }
      R.dot(hf + q + 0.03, hr, hu + 0.075, glow, 2, 2, 4, 1, 0, 0.2, 2);
      return;
    case 'horns': {
      const horn = mat(mix(g.art.trim, IVORY, 0.55));
      const tip = mat(dim(g.art.trim, 0.6));
      R.sphere(hf, hr, hu, q + 0.024, metalDark, (s) => (Math.abs(s.nu - 0.36) < 0.11 ? undefined : null));
      for (const k of [-1, 1]) {
        const b: V3 = [hf + 0.02, hr + k * (q + 0.085), hu + 0.11];
        R.capsule(hf, hr + k * q, hu + 0.07, ...b, 0.036, 0.028, horn);
        R.capsule(...b, hf + 0.05, hr + k * (q + 0.09), hu + 0.24, 0.028, 0.008, horn, (s) => (s.t > 0.6 ? tip : undefined), true);
      }
      return;
    }
    case 'circlet':
      R.sphere(hf, hr, hu, q + 0.024, trim, (s) => (Math.abs(s.nu - 0.36) < 0.075 ? undefined : null));
      R.sphere(hf + q + 0.014, hr, hu + 0.058, 0.026, glow, undefined, true);
      R.glowAt(hf + q + 0.02, hr, hu + 0.058, 3, glow);
      return;
    case 'mask': {
      const wrap = mat(dim(g.main, 0.72));
      if (g.art.aura === 'poison' || g.art.aura === 'potion') {
        // plague mask: a beak and two round lenses
        R.sphere(hf + 0.003, hr, hu, q + 0.012, wrap, (s) => (s.nf > 0.1 && s.nu < 0.3 ? undefined : null));
        R.capsule(hf + q * 0.8, hr, hu - 0.03, hf + q + 0.13, hr, hu - 0.1, 0.05, 0.012, PAPER);
        for (const s of [-1, 1]) R.sphere(hf + q * 0.93, hr + s * 0.055, hu + 0.005, 0.025, glow);
      } else if (g.art.body === 'robe') {
        // full mask with burning eyes
        R.sphere(hf + 0.004, hr, hu, q + 0.014, trim, (s) => (s.nf > 0.12 && s.nu < 0.5 ? undefined : null));
        for (const s of [-1, 1]) R.dot(hf + q + 0.012, hr + s * 0.05, hu - 0.004, glow, 1, 2, 4, 1, s * 0.35, 0, 1.6);
      } else {
        // cloth over nose and mouth, head band with two tails
        R.sphere(hf + 0.004, hr, hu, q + 0.01, wrap, (s) => (s.nf > -0.2 && s.nu < -0.12 && s.nu > -0.9 ? undefined : null));
        R.sphere(hf, hr, hu, q + 0.022, trim, (s) => (Math.abs(s.nu - 0.36) < 0.09 ? undefined : null));
        for (const s of [-1, 1]) R.capsule(hf - q, hr + s * 0.015, hu + 0.05, hf - q - 0.12 - x.sway * 0.08, hr + s * 0.05, hu - 0.06 + x.sway * 0.07, 0.018, 0.022, trim, undefined, s > 0);
      }
      return;
    }
    case 'antlers': {
      const horn = mat(mix(IVORY, '#8a6a48', 0.35));
      const leaf = mat(mix(g.main, '#6fae4a', 0.45));
      ring(R, [hf - 0.004, hr, hu + 0.06], q + 0.02, 11, 0.024, (i) => (i % 3 === 0 ? trim : leaf));
      for (const s of [-1, 1]) {
        const b: V3 = [hf - 0.01, hr + s * q * 0.6, hu + q * 0.7];
        const m: V3 = [b[0] - 0.01, b[1] + s * 0.09, b[2] + 0.11];
        R.capsule(...b, ...m, 0.018, 0.014, horn);
        R.capsule(...m, m[0] + 0.02, m[1] + s * 0.03, m[2] + 0.13, 0.014, 0.007, horn, undefined, true);
        R.capsule(...m, m[0] + 0.09, m[1] + s * 0.02, m[2] + 0.07, 0.012, 0.006, horn, undefined, true);
        R.capsule(...lerpV(b, m, 0.5), b[0] + 0.08, b[1] + s * 0.03, b[2] + 0.1, 0.012, 0.006, horn, undefined, true);
      }
      return;
    }
    case 'feather': {
      R.sphere(hf, hr, hu, q + 0.022, metalDark, (s) => (Math.abs(s.nu - 0.34) < 0.09 ? undefined : null));
      const vane = mat(lit(g.art.trim, 0.1));
      const vane2 = mat(mix(g.main, g.art.trim, 0.4));
      for (const [dr, h, m] of [[0.05, 0.27, vane], [0, 0.2, vane2], [0.1, 0.19, vane2]] as [number, number, Mat][]) {
        const b: V3 = [hf - q * 0.75, hr + dr, hu + 0.07];
        const t: V3 = [b[0] - 0.1 - x.sway * 0.06, b[1] + dr * 0.8, b[2] + h];
        const w = lerpV(b, t, 0.6);
        R.capsule(...b, ...w, 0.012, 0.034, m);
        R.capsule(...w, ...t, 0.034, 0.008, m, (s) => (s.t > 0.6 ? DARK : undefined), true);
      }
      return;
    }
    case 'skull': {
      const bone = mat(mix(IVORY, g.art.trim, 0.15));
      R.sphere(hf + 0.01, hr, hu + 0.03, q + 0.03, bone, (s) => {
        if (s.nu < (s.nf > 0 ? 0.02 : -0.5)) return null;
        return s.nf > 0.4 && Math.abs(Math.abs(s.nr) - 0.42) < 0.17 && s.nu < 0.4 ? DARK : undefined; // eye holes
      });
      R.capsule(hf + q * 0.8, hr, hu + 0.075, hf + q + 0.1, hr, hu + 0.03, 0.055, 0.035, bone, (s) => (s.t > 0.8 && s.nu > 0 ? DARK : undefined), true);
      for (const s of [-1, 1]) {
        R.dot(hf + q + 0.02, hr + s * 0.062, hu + 0.07, glow, 1, 1, 6, 0.9, s * 0.4, 0.2, 1.6);
        R.capsule(hf - 0.01, hr + s * q, hu + 0.1, hf - 0.06, hr + s * (q + 0.1), hu + 0.19, 0.026, 0.006, bone);
      }
      return;
    }
    case 'halo':
      ring(R, [hf - 0.01, hr, hu + q + 0.1], 0.115, 18, 0.014, mat(mix(g.art.trim, '#fff0b0', 0.55), { emissive: true }));
      R.glowAt(hf - 0.01, hr, hu + q + 0.1, 4, glow);
      return;
  }
}

function drawBack(R: Raster, g: ClassGear, x: ExtraCtx): void {
  const back = x.chest[0] - 0.11 - (x.cloak ? 0.04 : 0);
  const cu = x.chestU;
  switch (g.art.back) {
    case 'wings': {
      const sk = g.art.aura;
      const beat = x.sway * 0.1;
      for (const s of [-1, 1]) {
        const root: V3 = [back, s * 0.05, cu + 0.02];
        const wrist: V3 = [back - 0.12, s * (0.3 - beat * 0.5), cu + 0.27 + beat];
        if (sk === 'fire' || sk === 'demon' || sk === 'shadow' || sk === 'blood') {
          // skin wing: arm, three fingers, membrane between them
          const web = mat(mix(dim(g.main, 0.8), g.art.trim, 0.25));
          const arm = mat(dim(g.main, 0.55));
          const tips: V3[] = [[back - 0.18, s * 0.62, cu + 0.12], [back - 0.17, s * 0.5, cu - 0.17], [back - 0.12, s * 0.27, cu - 0.27], [back - 0.02, s * 0.08, cu - 0.2]];
          R.newPart();
          for (let i = 0; i < 3; i++) {
            const notch = lerpV(lerpV(tips[i], tips[i + 1], 0.5), wrist, 0.18);
            R.tri(...wrist, ...tips[i], ...notch, web);
            R.tri(...wrist, ...notch, ...tips[i + 1], web);
          }
          R.tri(...wrist, ...tips[3], ...root, web);
          R.capsule(...root, ...wrist, 0.026, 0.018, arm);
          for (let i = 0; i < 3; i++) R.capsule(...wrist, ...tips[i], 0.014, 0.006, arm, undefined, i > 0);
          R.capsule(...wrist, wrist[0], wrist[1], wrist[2] + 0.08, 0.014, 0.004, g.trim);
        } else {
          // feathers hang from the arm, a short covert row over them
          const long = mat(mix(g.art.trim, '#ffffff', 0.35));
          const short = mat(mix(g.main, g.art.trim, 0.55));
          for (let i = 0; i < 6; i++) {
            const k = i / 5;
            const a = lerpV(root, wrist, 0.25 + 0.75 * k);
            R.capsule(...a, a[0] - 0.07, s * (0.13 + 0.5 * k - beat), cu - 0.26 + 0.34 * k * k, 0.03, 0.022, long, (smp) => (smp.t > 0.86 ? short : undefined), i > 0 && i % 2 === 0);
          }
          R.capsule(...root, ...wrist, 0.05, 0.042, short);
        }
      }
      return;
    }
    case 'bones': {
      const bone = mat(mix(IVORY, g.art.trim, 0.2));
      R.capsule(back, 0, x.hipU + 0.1, back, 0, cu + 0.08, 0.024, 0.024, bone, (s) => (Math.sin(s.u * 110) > 0.6 ? DARK : undefined));
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const u = x.hipU + 0.17 + i * 0.075;
          const m: V3 = [back - 0.13, s * (0.15 + i * 0.03), u + 0.05 + i * 0.02];
          R.capsule(back, 0, u, ...m, 0.018, 0.017, bone, undefined, i > 0);
          R.capsule(...m, back - 0.12, s * (0.2 + i * 0.05), u + 0.17 + i * 0.03, 0.017, 0.005, bone, undefined, true);
        }
      }
      return;
    }
    case 'crystals': {
      const facet = (s: Sample) => (s.nr * s.nf > 0.1 ? g.trim : undefined);
      for (const [r, u, h] of [[-0.2, 0.05, 0.24], [0.2, 0.05, 0.24], [-0.09, 0.13, 0.3], [0.09, 0.13, 0.3]] as V3[]) {
        const b: V3 = [back - 0.07, r * 0.8, cu + u - 0.08];
        const t: V3 = [b[0] - 0.06, r * 1.5, b[2] + h];
        const w = lerpV(b, t, 0.6);
        R.capsule(...b, ...w, 0.014, 0.042, g.glow, facet);
        R.capsule(...w, ...t, 0.042, 0.004, g.glow, facet, true);
      }
      R.glowAt(back - 0.1, 0, cu + 0.2, 5, g.glow);
      return;
    }
    case 'scroll':
      R.capsule(back - 0.03, -0.17, cu - 0.17, back - 0.03, 0.19, cu + 0.13, 0.052, 0.052, PAPER, (s) => (s.t < 0.1 || s.t > 0.9 || Math.abs(s.t - 0.5) < 0.07 ? g.trim : undefined));
      R.sphere(back - 0.03, 0.225, cu + 0.16, 0.026, GOLD);
      R.sphere(back - 0.03, -0.205, cu - 0.2, 0.026, GOLD);
      return;
    case 'quiver': {
      const a: V3 = [back, 0.08, cu + 0.1];
      R.capsule(...a, x.pelvis[0] - 0.11, -0.05, x.hipU + 0.02, 0.042, 0.036, mat(mix(g.main, '#7a5232', 0.6)), (s) => (s.t < 0.14 || Math.abs(s.t - 0.55) < 0.05 ? g.trim : undefined));
      R.newPart();
      for (let i = 0; i < 4; i++) {
        const p: V3 = [a[0] + 0.012 * (i % 2), a[1] - 0.03 + i * 0.022, a[2] + 0.06 + (i % 2) * 0.02];
        R.capsule(...a, ...p, 0.008, 0.008, LEATHER_DARK, undefined, true);
        R.sphere(...p, 0.018, i % 2 ? g.trim : FLETCH, undefined, true);
      }
      return;
    }
    default: // cape: cloth, drawn with the body
      return;
  }
}
