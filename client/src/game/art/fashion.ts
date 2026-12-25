/**
 * Clothes that are not a class outfit (character rework 2026-12-25): the cuts of shared/appearance.ts OutfitCut and the drawers of every
 * cosmetic shape (CosShape). Colours always come from the data, so a new costume of a known cut or shape needs no code here.
 *
 * A cut = an Outfit (materials per body part, torso pattern) plus optional extra geometry drawn over the finished body.
 */
import type { ClassArt, CosmeticDef, OutfitArt } from '../../../../shared/index';
import { classOutfit, dim, lit, mix } from './classOutfit';
import { add, lerpV, type ExtraCtx, type Outfit, type TorsoCtx, type V3 } from './human';
import { hexRgb, mat, type Mat, type Raster, type Sample } from './raster';

const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const PEARL = mat('#fbf4f0', { shiny: true });
const cuts = new Set(['tunic', 'coat', 'gown', 'noble', 'wrap', 'leaf', 'shell', 'shroud']);

const cache = new Map<string, Outfit>();
export function fashionOutfit(a: OutfitArt, fem: boolean): Outfit {
  if (!cuts.has(a.body)) return classOutfit(a as ClassArt, 0);
  const key = [a.body, a.main, a.trim, a.under, a.pat, a.shoulders, a.back, fem].join();
  let o = cache.get(key);
  if (!o) cache.set(key, (o = cut(a, fem)));
  return o;
}

const fuzz = (s: Sample): number => Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71));
/** Row of teeth 0..1 around the body: scalloped, torn and leafy hems. */
const teeth = (s: Sample, n: number): number => Math.abs((((Math.atan2(s.r, s.f + 0.01) / Math.PI) * n) % 1 + 1) % 1 - 0.5) * 2;

function cut(a: OutfitArt, fem: boolean): Outfit {
  const p = a.pat ?? 0;
  const under = a.under ?? mix(a.trim, '#efe6d4', 0.6);
  const M = mat(a.main);
  const D = mat(dim(a.main, 0.66));
  const L = mat(lit(a.main, 0.22));
  const T = mat(a.trim, { shiny: true });
  const U = mat(under);
  const UD = mat(dim(under, 0.8));
  const legs = mat(mix(dim(a.main, 0.5), '#4a4038', 0.5));
  const metal = mat(mix(a.trim, '#9aa2ae', 0.35), { shiny: true });
  const sh = a.shoulders ?? 'none';
  const base: Outfit = {
    shirt: M, sleeve: U, forearm: U, glove: null, pants: legs, shin: legs, boots: LEATHER_DARK, belt: LEATHER_DARK, buckle: T,
    pauldron: sh === 'none' ? null : metal, pauldronR: sh === 'big' ? 0.09 : 0.066, pauldronTrim: T,
    cape: a.back === 'cape' ? D : null, capeTrim: T, capeLen: 0.16, hood: null, robe: null, skirt: null, skirtTrim: T, quiver: false, sleeveWide: 0,
    robeHem: T, robeSeam: D, cuff: T, torso: () => undefined,
  };
  const belt = (s: Sample, c: TorsoCtx, m: Mat = LEATHER_DARK): Mat | undefined => (Math.abs(s.u - c.beltU) < 0.02 ? (s.nf > 0.85 && Math.abs(s.r) < 0.02 ? T : m) : undefined);
  const front = (s: Sample, w: number): boolean => s.nf > 0.25 && Math.abs(s.r) < w;
  const open = (s: Sample, c: TorsoCtx, w0: number, k: number): number => Math.abs(s.r) - (w0 + Math.max(0, s.u - c.beltU) * k);

  switch (a.body) {
    case 'tunic': {
      const long = p === 1 && fem ? 0.27 : p === 2 ? 0.17 : 0.13;
      const patch = mat(mix(a.trim, a.main, 0.45));
      return {
        ...base, sleeve: p === 0 ? U : p === 3 ? patch : M, forearm: p === 2 ? U : p === 1 ? U : null, glove: p === 2 ? LEATHER : null, knee: p === 2 ? metal : undefined,
        boots: p === 2 ? mat('#3a281c') : p === 1 ? mat('#5a3a24') : LEATHER_DARK, sleeveWide: p === 1 ? 0.016 : 0, cuff: p === 1 ? U : T,
        legsFrom: p === 1 && fem ? long : undefined,
        skirt: M, skirtLen: long, skirtFlare: p === 1 && fem ? 0.17 : 0.125, skirtFull: p !== 0,
        skirtFx: (s, k) => {
          if (p === 1 && front(s, 0.052)) return k > 0.92 ? T : U; // apron
          if (p === 2 && front(s, 0.062)) return k > 0.9 || Math.abs(Math.abs(s.r) - 0.054) < 0.009 ? T : LEATHER; // heavy apron
          if (p === 3) return k > 0.62 + 0.3 * teeth(s, 7) ? null : Math.sin(s.r * 40 + 1) > 0.6 && k > 0.2 ? patch : undefined;
          if (p === 0 && s.nf > 0.6 && Math.abs(s.r) < 0.014 + k * 0.03) return null; // slit
          return k > 0.86 ? T : undefined;
        },
        torso: (s, c) => {
          const b = belt(s, c, p === 1 ? T : LEATHER_DARK);
          if (b) return b;
          if (p === 0) {
            const d = open(s, c, 0.012, 0.2);
            if (s.nf > 0.2 && d < 0) return Math.abs(Math.sin(s.u * 78)) < 0.3 && s.u > c.beltU + 0.05 && s.u < c.chestU ? LEATHER : U; // laced vest over a shirt
            if (s.nf > 0.2 && d < 0.012) return T;
          }
          if (p === 1) {
            if (s.nf > 0.3 && Math.abs(s.r) < 0.045 && s.u > c.beltU + 0.12) return U; // square neck
            if (s.nf > 0 && Math.abs(Math.abs(s.r) - 0.052) < 0.009 && s.u > c.beltU) return T;
          }
          if (p === 2) {
            if (front(s, 0.066) && s.u < c.chestU) return Math.abs(Math.abs(s.r) - 0.058) < 0.009 ? T : LEATHER;
            if (Math.abs(Math.abs(s.r) - 0.056) < 0.014) return LEATHER_DARK;
            if (s.u > c.chestU + 0.04) return T;
          }
          if (p === 3) {
            if (Math.abs(s.u - (c.chestU - 0.05) - s.r) < 0.016) return LEATHER;
            if (s.r > 0.03 && s.u < c.chestU - 0.04 && s.nf > 0) return patch;
          }
          return undefined;
        },
        extra: p === 3 ? (R, x) => scarf(R, x, T, D) : p === 0 ? (R, x) => pouch(R, x, LEATHER, T) : undefined,
      };
    }
    case 'coat': {
      const lining = mat(dim(under, 0.7));
      return {
        ...base, sleeve: M, forearm: M, sleeveWide: 0.012, cuff: T, glove: p === 1 ? LEATHER_DARK : null, pants: p === 2 ? mat('#e4dcc8') : legs, shin: p === 2 ? mat('#e4dcc8') : legs, boots: mat('#2e2018'), bootTop: 0.2,
        skirt: M, skirtLen: p === 1 ? 0.27 : 0.23, skirtFlare: 0.155, skirtFull: true,
        skirtFx: (s, k) => {
          if (s.nf > 0.15 && Math.abs(s.r - (p === 1 ? 0.03 : 0)) < 0.026 + k * 0.05) return null; // open in front
          if (p === 1 && k > 0.8 && k > 1.2 - 0.4 * (0.5 + s.r * 3)) return null;
          if (s.nf < -0.9 && Math.abs(s.r) < 0.008 && k > 0.4) return D; // back slit
          if (p === 3) return k > 0.8 ? (fuzz(s) > 0.8 ? D : T) : undefined;
          return k > 0.93 || (s.nf > 0.15 && Math.abs(s.r - (p === 1 ? 0.03 : 0)) < 0.038 + k * 0.05) ? T : undefined;
        },
        torso: (s, c) => {
          const cx = p === 1 ? 0.024 : 0;
          const d = Math.abs(s.r - cx) - (0.016 + Math.max(0, s.u - c.beltU) * 0.24);
          if (s.nf > 0.15 && d < 0) return Math.abs(s.u - c.beltU) < 0.02 ? LEATHER_DARK : s.u > c.chestU + 0.02 && p === 2 ? lining : U;
          if (s.nf > 0.1 && d < 0.02) return p === 3 ? (fuzz(s) > 0.8 ? D : T) : p === 2 ? T : D; // lapels
          if (p === 2 && s.nf > 0.2 && Math.abs(d - 0.034) < 0.007 && Math.sin(s.u * 100) > 0.35) return GOLD; // buttons
          return belt(s, c, p === 1 ? T : LEATHER_DARK);
        },
        extra: (R, x) => {
          if (p === 3) ring(R, x, T, 0.03);
          else collar(R, x, p === 1 ? D : M, p === 1 ? 0.12 : 0.055, T);
          if (p === 0) strap(R, x, LEATHER);
        },
      };
    }
    case 'gown': {
      const veil = mat(lit(a.main, 0.34));
      return {
        ...base, sleeve: p === 1 ? M : U, forearm: p === 1 ? U : U, sleeveWide: p === 1 ? 0.03 : 0.034, cuff: T, belt: T, legsFrom: 0.3, robe: M, robeR: p === 0 || p === 3 ? 0.2 : 0.175, boots: mat(dim(a.trim, 0.7)),
        robeFx: (s, k) => {
          if (p === 0) return k > 0.93 ? T : k > 0.62 && k < 0.66 + 0.05 * teeth(s, 8) ? T : k > 0.62 ? U : k > 0.3 && k < 0.335 + 0.05 * teeth(s, 8) ? T : k > 0.3 ? veil : undefined; // tiers
          if (p === 1) return s.nf > 0.2 && Math.abs(s.r) < 0.02 + k * 0.075 ? (Math.abs(Math.sin(s.u * 42)) < 0.16 ? T : U) : k > 0.92 ? T : undefined; // split over an underskirt
          if (p === 2) return Math.abs(Math.abs(s.r) - 0.04) < 0.017 && s.nf > 0.2 ? T : k > 0.9 ? T : k > 0.84 && k < 0.87 ? T : undefined; // stole
          return k > 0.92 ? T : k > 0.45 && Math.sin(s.r * 60 + s.u * 13) * Math.sin(s.u * 58 + s.f * 21) > 0.7 ? T : undefined; // flowers
        },
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU - 0.01) < 0.026) return p === 1 ? D : T; // sash
          if (p === 1 && s.nf > 0.4 && Math.abs(s.r) < 0.034 && s.u < c.chestU) return Math.abs(Math.sin(s.u * 85 + Math.abs(s.r) * 40)) < 0.3 ? T : U; // laced bodice
          if (p === 2) return s.nf > 0.1 && Math.abs(Math.abs(s.r) - 0.04) < 0.017 ? T : front(s, 0.02) && s.u > c.chestU ? U : undefined;
          if (s.u > c.chestU + 0.02 && s.nf > 0 && Math.abs(s.r) < 0.07) return U;
          if (s.nf > 0.2 && Math.abs(s.u - (c.chestU + 0.02) + Math.abs(s.r) * 0.25) < 0.012) return T;
          return undefined;
        },
        mantle: p === 2 ? M : undefined,
        extra: p === 1 ? (R, x) => collar(R, x, D, 0.09, T) : p === 3 ? (R, x) => bow(R, [x.pelvis[0] - 0.12, 0, x.hipU + 0.1], T, 0.8) : undefined,
      };
    }
    case 'noble':
      return {
        ...base, sleeve: M, forearm: M, sleeveWide: 0.018, cuff: U, glove: p === 1 ? mat('#f0ecf0') : null, pants: mat(p ? dim(a.main, 0.45) : mix(under, '#8a8078', 0.25)), shin: mat('#231b20'), boots: mat('#231b20'),
        skirt: M, skirtLen: p === 1 ? 0.33 : 0.24, skirtFlare: 0.13, skirtFull: true,
        skirtFx: (s, k) => (s.nf > -0.12 - k * 0.45 && s.nf > -0.75 ? (k < 0.14 ? undefined : null) : k > 0.92 || (Math.abs(s.r) < 0.007 && k > 0.25) ? T : undefined), // tails
        torso: (s, c) => {
          const d = Math.abs(s.r) - (0.03 + Math.max(0, s.u - c.beltU) * 0.17);
          if (s.nf > 0.15 && d < 0) return Math.abs(s.r) < 0.006 && Math.sin(s.u * 110) > 0.3 ? T : s.u > c.chestU + 0.025 ? U : s.u < c.beltU + 0.12 ? (p ? T : D) : D; // waistcoat
          if (s.nf > 0.1 && d < 0.016) return T;
          return p === 0 && s.nf > 0.1 && Math.abs(d - 0.032) < 0.006 && Math.sin(s.u * 90) > 0.4 ? T : undefined;
        },
        extra: (R, x) => {
          // cravat and a stand-up collar
          collar(R, x, M, 0.07, T);
          R.sphere(x.chest[0] + 0.085, 0, x.chestU + 0.052, 0.034, U);
          R.capsule(x.chest[0] + 0.095, 0, x.chestU + 0.03, x.chest[0] + 0.1, 0, x.chestU - 0.04, 0.026, 0.034, U, (s) => (s.t > 0.85 ? UD : undefined), true);
          R.sphere(x.chest[0] + 0.122, 0, x.chestU + 0.046, 0.014, T);
        },
      };
    case 'wrap': {
      const right = p % 2 ? -1 : 1;
      return {
        ...base, sleeve: p === 2 || p === 3 ? null! : M, forearm: p === 1 ? LEATHER : null, glove: null, pants: U, shin: p === 1 ? LEATHER : U, boots: p === 0 ? mat(dim(under, 0.6)) : LEATHER, belt: T, bareArm: p >= 2,
        skirt: M, skirtLen: p === 0 ? 0.2 : 0.24, skirtFlare: 0.145, skirtFull: true, armband: p >= 1 ? T : undefined,
        skirtFx: (s, k) => {
          const pan = s.nf > 0.3 && Math.abs(s.r) < 0.042;
          if (pan) return k > 0.9 || Math.abs(Math.abs(s.r) - 0.035) < 0.008 ? T : p >= 2 ? U : D; // hanging panel
          if (k > 0.72 - 0.35 * s.r * right * 3) return null; // slanted hem
          return k > 0.62 - 0.35 * s.r * right * 3 ? T : undefined;
        },
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU - 0.004) < 0.034) return Math.abs(Math.sin(s.u * 90)) < 0.25 ? D : T; // wide sash
          const d = (s.u - (c.chestU + 0.015)) - s.r * right * 0.95;
          if (s.nf > 0) {
            if (Math.abs(d) < 0.014) return T;
            if (d > 0) return p === 0 || p === 1 ? U : L;
            if (Math.sin(d * 105) > 0.9) return D; // folds
          }
          return undefined;
        },
        extra: (R, x) => {
          if (p >= 2) broadCollar(R, x, T, mat(under, { shiny: true }));
          else if (p === 0) scarf(R, x, M, T);
          R.sphere(x.pelvis[0] + 0.115, 0.0, x.hipU + 0.085, 0.024, p >= 2 ? mat(under, { shiny: true }) : T);
        },
      };
    }
    case 'leaf': {
      const vein = mat(lit(a.main, 0.32));
      return {
        ...base, sleeve: U, forearm: p % 2 ? U : LEATHER, sleeveWide: p % 2 ? 0.026 : 0, cuff: T, pants: mat(mix(under, a.main, 0.35)), shin: mat(mix(LEATHER_RGB, a.main, 0.3)), boots: mat(mix(LEATHER_RGB, a.main, 0.3)), belt: T,
        skirt: M, skirtLen: p % 2 ? 0.27 : 0.19, skirtFlare: p >= 2 ? 0.18 : 0.15, skirtFull: true,
        skirtFx: (s, k) => {
          const t = teeth(s, 5);
          if (k > 1 - 0.4 * t) return null; // pointed leaves
          if (k > 0.9 - 0.4 * t) return T;
          return t < 0.1 ? vein : k < 0.4 && k > 0.4 - 0.12 * (1 - teeth(s, 5.5)) ? D : undefined;
        },
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.016 + 0.01 * Math.sin(s.r * 60)) return T; // vine belt
          const d = Math.abs(s.r) * 0.9 + (s.u - c.chestU);
          if (s.nf > 0.2 && s.u > c.chestU - 0.015 && d > 0.035 - 0.02) return Math.abs(d - 0.03) < 0.014 ? T : U;
          if (s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.035 - 0.012 * Math.sin(s.u * 60)) < 0.006) return T; // embroidery
          return Math.abs(Math.sin(s.u * 40 + Math.abs(s.r) * 34)) < 0.09 ? D : undefined;
        },
        extra: (R, x) => {
          // leaves over the shoulders
          for (const [sp, s] of [[x.shL, -1], [x.shR, 1]] as [V3, number][])
            for (const [df, dr, du, m] of [[0.05, 0.085, -0.055, M], [-0.05, 0.085, -0.055, M], [0, 0.1, -0.035, L]] as [number, number, number, Mat][]) {
              const b = add(sp, [0, -s * 0.025, 0.05]);
              const w = add(sp, [df * 0.6, s * dr * 0.45, 0.035]);
              const t = add(sp, [df, s * dr, du]);
              R.capsule(...b, ...w, 0.02, 0.042, m);
              R.capsule(...w, ...t, 0.042, 0.004, m, (q) => (q.t > 0.75 ? T : undefined), true);
            }
        },
      };
    }
    case 'shell': {
      const scale = mat(mix(a.main, under, 0.35), { shiny: true });
      return {
        ...base, sleeve: null!, bareArm: true, forearm: M, glove: null, pants: D, shin: M, boots: mat(dim(a.main, 0.5)), belt: T, armband: T, pauldron: null,
        skirt: M, skirtLen: p ? 0.27 : 0.19, skirtFlare: 0.15, skirtFull: true,
        skirtFx: (s, k) => {
          const t = teeth(s, 6);
          if (k > 0.82 + 0.18 * t) return null; // scallops
          if (k > 0.72 + 0.18 * t) return T;
          return t < 0.12 ? U : undefined;
        },
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return Math.sin(s.r * 130) > 0.2 ? PEARL : T;
          if (s.u > c.chestU + 0.035) return s.nf > 0 ? U : undefined;
          if (s.nf > -0.2 && s.u > c.chestU - 0.075) {
            // breastplate in the shape of a shell: ribs from the middle
            return Math.abs(Math.sin(Math.atan2(s.r, s.u - c.chestU + 0.12) * 9)) < 0.22 ? D : s.u < c.chestU - 0.062 ? T : scale;
          }
          return Math.sin(s.u * 120) * Math.sin((s.r + s.f) * 120) > 0.35 ? scale : undefined;
        },
        extra: (R, x) => {
          for (const [sp, s] of [[x.shL, -1], [x.shR, 1]] as [V3, number][]) {
            // half a shell on each shoulder
            R.sphere(sp[0], sp[1] + s * 0.012, sp[2] + 0.012, 0.07, T, (q) => (q.nu < -0.15 ? null : Math.abs(Math.sin(Math.atan2(q.nf, q.nu + 0.4) * 6)) < 0.24 ? mat(dim(a.trim, 0.72)) : undefined));
          }
          R.newPart();
          for (let i = -3; i <= 3; i++) R.sphere(x.chest[0] + 0.088 - Math.abs(i) * 0.012, i * 0.024, x.chestU + 0.02 + Math.abs(i) * 0.013, 0.013, PEARL, undefined, true);
        },
      };
    }
    default: {
      // shroud: wrapped strips under old, torn cloth
      const rag = mat(dim(under, 0.68));
      const lum = mat(a.trim, { emissive: true });
      return {
        ...base, sleeve: p ? M : U, forearm: U, forearmFx: (s) => (Math.abs(Math.sin(s.t * 14 + s.nr * 2)) < 0.25 ? rag : undefined), glove: null, pants: rag, shin: U, boots: mat('#3a342e'), belt: T, sleeveWide: p ? 0.026 : 0, cuff: D,
        robe: M, robeR: 0.165,
        robeFx: (s, k) => {
          const t = teeth(s, 6) * 0.22 + 0.06 * Math.sin(s.r * 90 + s.f * 40);
          if (k > 0.98 - t) return null;
          if (k > 0.9 - t) return D;
          if (s.nf > 0.2 && Math.abs(s.r) < 0.014 + k * 0.045) return Math.abs(Math.sin(s.u * 70)) < 0.25 ? rag : U;
          return s.nf > 0.2 && Math.abs(Math.abs(s.r) - 0.03 - k * 0.05) < 0.008 && Math.sin(s.u * 50) > -0.2 ? lum : undefined;
        },
        torso: (s, c) => {
          if (Math.abs(s.u - c.beltU) < 0.02) return T;
          if (s.nf > 0.1 && Math.abs(s.r) < 0.034 + Math.max(0, s.u - c.beltU) * 0.12) return Math.abs(Math.sin(s.u * 72 + s.r * 24)) < 0.24 ? rag : U;
          return s.nf > 0.1 && Math.abs(Math.abs(s.r) - 0.062) < 0.007 && Math.sin(s.u * 60) > 0 ? lum : undefined;
        },
        extra: (R, x) => {
          const old = mat(mix(a.trim, '#6a6458', 0.6), { shiny: true });
          R.sphere(...add(x.shL, [0, -0.012, 0.012]), 0.072, old, (s) => (s.nu < -0.15 ? null : fuzz(s) > 0.93 ? rag : s.nu < 0.05 ? mat(dim(a.trim, 0.45)) : undefined));
          if (p) crownBand(R, x, old, lum);
        },
      };
    }
  }
}
const LEATHER_RGB = '#6b4426';

// ---------------------------------------------------------------- shared pieces

/** Standing collar around the neck, open in front. */
function collar(R: Raster, x: ExtraCtx, m: Mat, h: number, trim: Mat): void {
  const u0 = x.chestU + 0.055;
  R.newPart();
  const N = 7;
  const at = (i: number, up: number): V3 => {
    const a = 0.75 + (i / N) * (Math.PI * 2 - 1.5);
    const k = 1 + up * 0.35;
    return [x.chest[0] + Math.cos(a) * 0.075 * k, Math.sin(a) * 0.1 * k, u0 + up * h * (0.75 + 0.25 * -Math.cos(a))];
  };
  for (let i = 0; i < N; i++) {
    const [a, b, c, d] = [at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1)] as [V3, V3, V3, V3];
    const fx = (s: Sample) => (s.v > 0.8 ? trim : undefined);
    R.tri(...a, ...b, ...c, m, [0, 0, 1, 0, 1, 1], fx);
    R.tri(...a, ...c, ...d, m, [0, 0, 1, 1, 0, 1], fx);
  }
}
/** Fur or cloth roll around the shoulders. */
function ring(R: Raster, x: ExtraCtx, m: Mat, r: number): void {
  R.newPart();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    R.sphere(x.chest[0] + Math.cos(a) * 0.09, Math.sin(a) * 0.115, x.chestU + 0.058 + 0.012 * -Math.cos(a), r + 0.006 * Math.sin(i * 2.4), m, undefined, true);
  }
}
function broadCollar(R: Raster, x: ExtraCtx, m: Mat, gem: Mat): void {
  // a wide jewelled collar lying on the shoulders
  R.capsule(...add(x.shL, [0.005, 0.03, -0.005]), ...add(x.shR, [0.005, -0.03, -0.005]), 0.084, 0.084, m, (s) => {
    const q = Math.hypot((s.f - x.chest[0]) * 1.1, s.r);
    if (s.nu < 0.05 && s.u < x.chestU - 0.02) return null;
    return Math.abs(Math.sin(q * 90)) < 0.3 ? gem : undefined;
  });
}
function scarf(R: Raster, x: ExtraCtx, m: Mat, trim: Mat): void {
  R.newPart();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    R.sphere(x.chest[0] + Math.cos(a) * 0.068, Math.sin(a) * 0.082, x.chestU + 0.075 + 0.01 * Math.sin(a * 3), 0.032, m, undefined, true);
  }
  const s = x.sway;
  R.capsule(x.chest[0] - 0.07, 0.06, x.chestU + 0.07, x.chest[0] - 0.13 - s * 0.1, 0.08, x.chestU - 0.1 + s * 0.08, 0.028, 0.036, m, (q) => (q.t > 0.82 ? trim : undefined));
}
function pouch(R: Raster, x: ExtraCtx, m: Mat, clasp: Mat): void {
  R.sphere(x.pelvis[0] + 0.03, x.hipW + 0.055, x.hipU + 0.045, 0.04, m, (s) => (s.nu > 0.35 ? LEATHER_DARK : undefined));
  R.sphere(x.pelvis[0] + 0.062, x.hipW + 0.075, x.hipU + 0.05, 0.011, clasp);
}
function strap(R: Raster, x: ExtraCtx, m: Mat): void {
  R.capsule(x.pelvis[0], x.hipW + 0.075, x.hipU + 0.03, x.pelvis[0] - 0.02, x.hipW + 0.08, x.hipU - 0.03, 0.05, 0.052, m, (s) => (s.nu > 0.3 ? LEATHER_DARK : undefined)); // satchel
}
function bow(R: Raster, c: V3, m: Mat, k: number): void {
  R.newPart();
  for (const s of [-1, 1]) {
    R.tri(...c, c[0] - 0.04 * k, s * 0.13 * k, c[2] + 0.075 * k, c[0] - 0.04 * k, s * 0.13 * k, c[2] - 0.045 * k, m);
    R.capsule(...c, c[0] - 0.03, s * 0.055 * k, c[2] - 0.2 * k, 0.014, 0.024, m, undefined, s > 0);
  }
  R.sphere(c[0] - 0.005, c[1], c[2], 0.026 * k, m);
}
function crownBand(R: Raster, x: ExtraCtx, m: Mat, gem: Mat): void {
  if (x.helm || x.hat) return;
  const [hf, hr, hu] = x.head;
  const q = x.headR + 0.024;
  R.sphere(hf, hr, hu, q, m, (s) => (Math.abs(s.nu - 0.42) < 0.075 ? undefined : null));
  R.newPart();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    R.capsule(hf + Math.cos(a) * q * 0.88, hr + Math.sin(a) * q * 0.88, hu + q * 0.46, hf + Math.cos(a) * q * 0.94, hr + Math.sin(a) * q * 0.94, hu + q * 0.46 + (i % 2 ? 0.05 : 0.085), 0.018, 0.005, m, undefined, true);
  }
  R.sphere(hf + q * 0.92, hr, hu + q * 0.42, 0.017, gem);
}

// ---------------------------------------------------------------- cosmetics

/** Hats that hide the crown of the hair (like NPC hats); ribbons, flowers and tiaras do not. */
const HATS = new Set(['beret', 'tricorn', 'tophat', 'straw', 'cap', 'veil', 'hood', 'santa']);
export const cosHat = (c: CosmeticDef | undefined): boolean => !!c && HATS.has(c.shape!);

/** What a cosmetic changes in the clothes themselves: gloves, boots, capes. */
export function dressCos(o: Outfit, cos: Partial<Record<string, CosmeticDef>>): Outfit {
  const { hands, feet, cloak } = cos;
  if (!hands && !feet && !cloak) return o;
  const n = { ...o };
  if (hands) {
    n.glove = mat(hands.main!, { shiny: hands.shape === 'gauntlets' });
    if (hands.shape === 'gauntlets') {
      n.forearm = n.glove;
      n.sleeveWide = Math.max(0.022, n.sleeveWide * 0.5);
      n.cuff = mat(hands.trim!, { shiny: true });
      n.forearmFx = undefined;
    }
  }
  if (feet) {
    n.boots = mat(feet.main!, { shiny: feet.shape !== 'boots' });
    n.bootTop = feet.shape === 'heels' ? 0.09 : 0.23;
    n.bootTrim = mat(feet.trim!, { shiny: true });
    if (feet.shape === 'greaves') n.knee = n.bootTrim;
  }
  if (cloak) {
    n.cape = mat(cloak.main!);
    n.capeTrim = mat(cloak.trim!);
    n.capeLen = cloak.shape === 'shortcape' ? 0.42 : 0.12;
    if (cloak.shape === 'furcape') n.collar = n.capeTrim;
    if (cloak.shape === 'shortcape') n.mantle = n.cape;
  }
  return n;
}

/** Head, face, back and jewel cosmetics over the finished figure. */
export function drawCosmetics(R: Raster, cos: Partial<Record<string, CosmeticDef>>, x: ExtraCtx): void {
  for (const slot of ['jewel', 'face', 'head', 'back'] as const) {
    const c = cos[slot];
    if (c?.shape) piece(R, c, x);
  }
}

/** One cosmetic shape in any colours (hats and jewellery of NPCs). */
export function drawPiece(R: Raster, shape: NonNullable<CosmeticDef['shape']>, main: string, trim: string, x: ExtraCtx): void {
  piece(R, { shape, main, trim }, x);
}

function piece(R: Raster, c: Pick<CosmeticDef, 'shape' | 'main' | 'trim'>, x: ExtraCtx): void {
  const [hf, hr, hu] = x.head;
  const q = x.headR;
  const m = mat(c.main!);
  const t = mat(c.trim!, { shiny: true });
  const d = mat(dim(c.main!, 0.7));
  const brim = (r: number, u: number, size: number, k: Mat, n = 24, up?: (a: number) => number): void => {
    R.newPart();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      R.sphere(hf + Math.cos(a) * r, hr + Math.sin(a) * r, hu + u + (up?.(a) ?? 0), size, k, undefined, true);
    }
  };
  const back = x.chest[0] - 0.11 - (x.cloak ? 0.04 : 0);
  const cu = x.chestU;
  switch (c.shape) {
    case 'beret':
      R.sphere(hf - 0.01, hr, hu + 0.012, q + 0.026, t, (s) => (Math.abs(s.nu - 0.42) < 0.09 ? undefined : null));
      R.capsule(hf - 0.02, hr - 0.03, hu + q * 0.82, hf - 0.05, hr + 0.07, hu + q * 0.86, q * 0.74, q * 0.7, m, (s) => (s.u < hu + q * 0.42 ? null : undefined));
      R.capsule(hf - 0.035, hr + 0.02, hu + q * 1.6, hf - 0.035, hr + 0.025, hu + q * 1.78, 0.009, 0.007, d);
      return;
    case 'straw':
      R.sphere(hf - 0.006, hr, hu + 0.045, q + 0.018, m, (s) => (s.nu < 0.15 ? null : s.nu < 0.38 ? t : Math.abs(Math.sin(s.nu * 26)) > 0.9 ? d : undefined));
      brim(q + 0.055, 0.055, 0.032, m);
      brim(q + 0.115, 0.048, 0.028, d, 28);
      return;
    case 'tricorn':
      R.sphere(hf - 0.006, hr, hu + 0.05, q + 0.018, m, (s) => (s.nu < 0.15 ? null : undefined));
      // the brim is turned up on three sides, a corner in front
      R.newPart();
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const k = Math.abs(Math.cos(1.5 * a)) ** 0.8;
        const r = q + 0.045 + 0.085 * k;
        for (const [j, mt] of [[0, m], [1, m], [2, t]] as [number, Mat][]) R.sphere(hf + Math.cos(a) * (r - j * 0.004), hr + Math.sin(a) * (r - j * 0.004), hu + 0.055 + j * 0.026 * (1.4 - k), 0.021, mt, undefined, true);
      }
      R.capsule(hf - 0.03, hr - q, hu + 0.1, hf - 0.15, hr - q - 0.05, hu + 0.22, 0.014, 0.03, t);
      return;
    case 'tophat':
      R.capsule(hf - 0.012, hr, hu + q * 0.75, hf - 0.03, hr, hu + q + 0.17, q * 0.8, q * 0.86, m, (s) => (s.u > hu + q + 0.2 ? d : s.u < hu + q * 0.95 && s.u > hu + q * 0.62 ? t : s.u < hu + q * 0.4 ? null : undefined));
      brim(q + 0.03, 0.072, 0.028, m);
      return;
    case 'ribbon':
      R.newPart();
      for (const s of [-1, 1]) {
        const o: V3 = [hf - q * 0.3, hr + q * 0.3, hu + q * 1.16];
        R.tri(...o, o[0] + 0.02, o[1] + s * 0.15, o[2] + 0.1, o[0] + 0.03, o[1] + s * 0.15, o[2] - 0.05, m, [0, 0, 1, 1, 1, 0], (p) => (p.t > 0.8 ? t : undefined));
        R.capsule(...o, o[0] - 0.06, o[1] + s * 0.05, o[2] - 0.1, 0.012, 0.018, m, undefined, true);
      }
      R.sphere(hf - q * 0.28, hr + q * 0.3, hu + q * 1.16, 0.03, d);
      return;
    case 'flowers': {
      const leaf = mat('#5a9a48');
      R.newPart();
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const r = q + 0.016;
        R.sphere(hf + Math.cos(a) * r, hr + Math.sin(a) * r, hu + q * 0.44, i % 3 ? 0.02 : 0.034, i % 3 ? leaf : i % 2 ? m : t, i % 3 ? undefined : (s) => (s.nf * Math.cos(a) + s.nr * Math.sin(a) > 0.86 ? (i % 2 ? t : m) : undefined), true);
      }
      return;
    }
    case 'tiara':
      crownBand(R, x, m, mat(c.trim!, { emissive: true }));
      return;
    case 'cap':
      R.sphere(hf - 0.01, hr, hu + 0.03, q + 0.024, m, (s) => (s.nu < 0.22 ? null : s.nu < 0.36 ? t : undefined));
      R.capsule(hf + q * 0.5, hr, hu + 0.065, hf + q + 0.09, hr, hu + 0.05, 0.05, 0.02, d);
      return;
    case 'veil': {
      const sheer = mat(c.main!, { alpha: 0.8 });
      R.sphere(hf - 0.012, hr, hu + 0.02, q + 0.03, sheer, (s) => (s.nf > 0.25 && s.nu < 0.5 ? null : s.nf > 0.1 && s.nu < 0.62 ? t : undefined));
      const w = q + 0.05;
      const y = cu - 0.12 + x.sway * 0.05;
      const b = hf - q - 0.05 - x.sway * 0.1;
      R.quad([hf - q * 0.5, hr - w * 0.9, hu], [hf - q * 0.5, hr + w * 0.9, hu], [b, hr + w * 1.25, y], [b, hr - w * 1.25, y], sheer, (s) => (s.v > 0.92 ? t : undefined));
      return;
    }
    case 'hood':
      R.sphere(hf - 0.018, hr, hu + 0.012, q + 0.036, m, (s) => (s.nf > 0.28 && s.nu < 0.5 && s.nu > -0.8 ? null : s.nf > 0.28 && s.nu < 0.6 ? t : undefined));
      R.capsule(hf - q * 0.7, hr, hu + q * 0.6, hf - q - 0.08 - x.sway * 0.04, hr, hu + q * 0.15, 0.055, 0.02, m, undefined, true);
      R.capsule(...add(x.shL, [-0.01, 0.02, 0.01]), ...add(x.shR, [-0.01, -0.02, 0.01]), 0.078, 0.078, m, (s) => (s.u < cu - 0.03 ? null : s.u < cu - 0.012 ? t : undefined));
      return;
    case 'santa': {
      const mid: V3 = [hf - 0.06, hr + 0.02, hu + q + 0.1];
      R.capsule(hf - 0.01, hr, hu + q * 0.5, ...mid, q * 0.92, 0.055, m);
      const tip: V3 = [mid[0] - 0.12 - x.sway * 0.04, mid[1] + 0.05, mid[2] - 0.03];
      R.capsule(...mid, ...tip, 0.055, 0.025, m, undefined, true);
      R.sphere(...tip, 0.04, t);
      brim(q + 0.006, q * 0.42, 0.036, t, 18);
      return;
    }
    case 'glasses':
      R.newPart();
      for (const s of [-1, 1])
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const az = s * 0.42 + Math.cos(a) * 0.27;
          const el = 0.02 + Math.sin(a) * 0.26;
          R.sphere(hf + Math.cos(el) * Math.cos(az) * (q + 0.024), hr + Math.cos(el) * Math.sin(az) * (q + 0.024), hu + Math.sin(el) * (q + 0.024), 0.0085, mat(c.main!, { shiny: true }), undefined, true);
        }
      R.sphere(hf + q + 0.012, hr, hu + 0.012, 0.009, m, undefined, true);
      return;
    case 'eyepatch':
      R.sphere(hf, hr, hu, q + 0.012, m, (s) => {
        const a = Math.atan2(s.nr, s.nf);
        const e = Math.asin(Math.max(-1, Math.min(1, s.nu)));
        if (Math.hypot((a - 0.42) / 0.3, (e - 0.03) / 0.27) < 1) return undefined;
        return Math.abs(e - 0.22 + a * 0.25) < 0.04 ? t : null; // strap round the head
      });
      return;
    case 'halfmask':
      R.sphere(hf, hr, hu, q + 0.014, m, (s) => {
        const a = Math.abs(Math.atan2(s.nr, s.nf));
        const e = Math.asin(Math.max(-1, Math.min(1, s.nu)));
        const top = 0.3 + 0.16 * Math.min(1, a / 0.9);
        const bot = -0.2 + 0.1 * a;
        if (a > 1.05 || e > top || e < bot) return null;
        if (Math.hypot((a - 0.42) / 0.25, (e - 0.03) / 0.19) < 1) return null;
        return e > top - 0.09 || a > 0.95 || e < bot + 0.06 ? t : undefined;
      });
      return;
    case 'scarf':
      scarf(R, x, m, t);
      return;
    case 'necklace':
    case 'pearls': {
      const p = c.shape === 'pearls';
      R.newPart();
      for (let i = -5; i <= 5; i++) R.sphere(x.chest[0] + 0.1 - Math.abs(i) * 0.014, i * 0.019, cu + 0.0 + (i * i) * 0.0032, p ? 0.014 : 0.009, mat(c.main!, { shiny: true }), undefined, true);
      R.sphere(x.chest[0] + 0.108, 0, cu - 0.018, p ? 0.018 : 0.02, t);
      return;
    }
    case 'earrings':
      for (const s of [-1, 1]) {
        R.capsule(hf - 0.004, hr + s * (q + 0.012), hu - q * 0.3, hf - 0.004, hr + s * (q + 0.016), hu - q * 0.62, 0.009, 0.008, mat(c.main!, { shiny: true }));
        R.sphere(hf - 0.004, hr + s * (q + 0.017), hu - q * 0.72, 0.018, t);
      }
      return;
    case 'butterfly':
      insectWings(R, x, c.main!, c.trim!, 0, 1);
      return;
    case 'angel': {
      const beat = x.sway * 0.1;
      for (const s of [-1, 1]) {
        const root: V3 = [back, s * 0.05, cu + 0.02];
        const wrist: V3 = [back - 0.13, s * (0.3 - beat * 0.4), cu + 0.27 + beat];
        for (let i = 0; i < 7; i++) {
          const k = i / 6;
          const a = lerpV(root, wrist, 0.2 + 0.8 * k);
          R.capsule(...a, a[0] - 0.05, s * (0.11 + 0.38 * k - beat * 0.6), cu - 0.32 + 0.34 * k * k, 0.032, 0.016, m, (p) => (p.t > 0.8 ? t : undefined), i % 2 === 1);
        }
        R.capsule(...root, ...wrist, 0.045, 0.04, m);
      }
      return;
    }
    case 'bat':
      for (const s of [-1, 1]) {
        const w: V3 = [back - 0.12, s * (0.27 - x.sway * 0.05), cu + 0.26];
        const z: V3[] = [[back - 0.18, s * 0.58, cu + 0.14], [back - 0.17, s * 0.47, cu - 0.14], [back - 0.12, s * 0.26, cu - 0.24], [back - 0.02, s * 0.06, cu - 0.16]];
        R.newPart();
        for (let i = 0; i < 3; i++) {
          const n = lerpV(lerpV(z[i]!, z[i + 1]!, 0.5), w, 0.2);
          R.tri(...w, ...z[i]!, ...n, m);
          R.tri(...w, ...n, ...z[i + 1]!, m);
        }
        R.tri(...w, ...z[3]!, back, s * 0.05, cu + 0.02, m);
        R.capsule(back, s * 0.05, cu + 0.02, ...w, 0.022, 0.016, t);
        for (let i = 0; i < 3; i++) R.capsule(...w, ...z[i]!, 0.012, 0.005, t, undefined, i > 0);
      }
      return;
    case 'satchel':
      R.capsule(...add(x.shL, [0.06, 0.03, 0.03]), x.pelvis[0] + 0.06, x.hipW + 0.04, x.hipU + 0.07, 0.013, 0.013, d);
      R.capsule(...add(x.shL, [-0.06, 0.03, 0.03]), x.pelvis[0] - 0.08, x.hipW + 0.04, x.hipU + 0.07, 0.013, 0.013, d);
      R.capsule(x.pelvis[0] + 0.02, x.hipW + 0.085, x.hipU + 0.04, x.pelvis[0] - 0.03, x.hipW + 0.09, x.hipU - 0.02, 0.055, 0.06, m, (s) => (s.nu > 0.2 ? d : undefined));
      R.sphere(x.pelvis[0] + 0.02, x.hipW + 0.145, x.hipU + 0.025, 0.013, t);
      return;
    case 'lute':
      R.capsule(back - 0.04, -0.06, x.hipU + 0.12, back - 0.04, 0.0, x.hipU + 0.24, 0.1, 0.066, m, (s) => (s.nf > -0.3 ? d : Math.hypot(s.r + 0.03, s.u - x.hipU - 0.17) < 0.026 ? LEATHER_DARK : Math.abs(s.r + 0.03 - (s.u - x.hipU - 0.17) * 0.5) < 0.007 ? t : undefined));
      R.capsule(back - 0.04, 0.01, x.hipU + 0.28, back - 0.03, 0.15, cu + 0.2, 0.02, 0.016, LEATHER_DARK);
      R.sphere(back - 0.03, 0.17, cu + 0.23, 0.028, m);
      return;
    case 'banner': {
      const h = cu + 0.62;
      R.capsule(back - 0.03, 0.1, x.hipU, back - 0.05, 0.12, h, 0.013, 0.011, LEATHER_DARK);
      const w = 0.24 + x.sway * 0.05;
      R.quad([back - 0.05, 0.12, h - 0.02], [back - 0.05 - x.sway * 0.14, 0.12 - w, h - 0.05], [back - 0.05 - x.sway * 0.16, 0.12 - w, h - 0.34], [back - 0.05, 0.12, h - 0.31], m, (s) =>
        s.v > 0.86 && Math.abs(s.t - 0.5) < (s.v - 0.86) * 2.6 ? null : s.t < 0.07 || s.t > 0.93 || s.v < 0.06 ? t : Math.abs(s.t - 0.5) + Math.abs(s.v - 0.42) < 0.2 ? t : undefined);
      R.sphere(back - 0.05, 0.12, h + 0.02, 0.022, t);
      return;
    }
    case 'bow':
      bow(R, [back - 0.02, 0, x.hipU + 0.13], m, 1.5);
      return;
    default: // gloves, boots, capes (dressCos), weapon tints and auras (characters.ts)
      return;
  }
}

/** Fairy and butterfly wings. kind 0 butterfly, 1 dragonfly, 2 leaf. */
export function insectWings(R: Raster, x: ExtraCtx, main: string, trim: string, kind: number, k: number, ph = 0): void {
  const back = x.chest[0] - 0.1 - (x.cloak ? 0.04 : 0);
  const cu = x.chestU;
  const web = mat(lit(main, 0.2), { alpha: 0.82, flat: true });
  const edge = mat(mix(main, trim, 0.7), { alpha: 0.94, flat: true });
  const spot = mat(trim, { emissive: true });
  const beat = x.sway * 0.12 + Math.sin(ph) * 0.05;
  /** A wing = a fan of triangles round a rim given as [r, u] points. */
  const wing = (s: number, rim: [number, number][], vein: number): void => {
    const o: V3 = [back, s * 0.035, cu + 0.0];
    const P = ([r, u]: [number, number]): V3 => [back - (0.1 + beat) * r * 1.2 * k, s * (0.035 + r * k * (1 - Math.abs(beat) * 0.8)), cu + u * k];
    R.newPart();
    for (let i = 0; i < rim.length - 1; i++)
      R.tri(...o, ...P(rim[i]!), ...P(rim[i + 1]!), web, [0, i, 1, i, 1, i + 1], (q) => (q.t > 0.86 ? edge : vein && Math.abs(q.v / Math.max(0.05, q.t) - Math.round(q.v / Math.max(0.05, q.t))) < 0.09 ? edge : kind === 0 && q.t > 0.6 && q.t < 0.75 && Math.sin(q.v * 5) > 0.72 ? spot : undefined));
  };
  for (const s of [-1, 1]) {
    if (kind === 1) {
      wing(s, [[0.1, 0.16], [0.32, 0.34], [0.55, 0.42], [0.62, 0.36], [0.5, 0.25], [0.15, 0.06]], 1);
      wing(s, [[0.14, 0.04], [0.42, 0.06], [0.54, 0], [0.46, -0.08], [0.12, -0.06]], 1);
    } else if (kind === 2) {
      wing(s, [[0.05, 0.12], [0.18, 0.32], [0.4, 0.46], [0.42, 0.28], [0.3, 0.1], [0.1, 0.02]], 1);
      wing(s, [[0.1, 0.0], [0.3, -0.04], [0.42, -0.22], [0.24, -0.2], [0.06, -0.08]], 1);
    } else {
      wing(s, [[0.04, 0.12], [0.16, 0.34], [0.36, 0.45], [0.5, 0.4], [0.5, 0.22], [0.36, 0.08], [0.12, 0]], 1);
      wing(s, [[0.12, 0.02], [0.34, 0.02], [0.42, -0.12], [0.34, -0.27], [0.2, -0.28], [0.05, -0.08]], 1);
    }
  }
}
export const LUMA = (hex: string): number => {
  const [r, g, b] = hexRgb(hex);
  return (r * 0.3 + g * 0.59 + b * 0.11) / 255;
};
