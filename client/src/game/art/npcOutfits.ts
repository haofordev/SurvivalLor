/**
 * Clothes and tools of the settlement NPCs. What somebody wears (cut, colours, hat, apron, jewellery) comes from shared/npcLooks.ts NpcDress,
 * different for every person; this file adds what makes the trade readable on top of it, the same for everybody of that trade:
 *
 * - trade(): marks on the clothes: leather apron and gloves (smith), white tabard with a red cross (medic), dungarees (farmer), hi-vis vest
 *   (engineer), stole (instructor), sash (trader), vial belt (alchemist), stars (enchanter), runes (summoner), quiver (hunter, scout)…
 * - hat(): one drawer per NpcHat, in the colours of the dress.
 * - drawNpcExtras(): the tools: tongs, satchel, wrench, pack, spyglass, radio, scroll case, saw, flask, pan, book, rope, crystals, lantern.
 *
 * Guards are the exception: mail and a tabard in the livery of their place, whatever the cut of the dress says.
 */
import { npcDress, type NpcDress, type NpcHat, type NpcRole, type OutfitArt } from '../../../../shared/index';
import { dim, lit, mix } from './classOutfit';
import { drawPiece, fashionOutfit } from './fashion';
import type { ExtraCtx, Outfit, TorsoCtx, V3 } from './human';
import { mat, type Mat, type Raster, type Sample } from './raster';

const STEEL = mat('#a9b3c0', { shiny: true });
const STEEL_DARK = mat('#6f7986', { shiny: true });
const CHAIN = mat('#7d858f', { shiny: true });
const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const BURGUNDY = mat('#8a2432');
const WHITE = mat('#eeeae0');
const CROSS = mat('#d02a2a');
const FUR = mat('#b09a74');
const FUR_DARK = mat('#7e6a4a');
const HIVIS_STRIPE = mat('#f4f080');
const PACK = mat('#8a5a32');
const ROLL = mat('#3a7a9a');
const RADIO = mat('#3c4650');
const RADIO_CASE = mat('#5a6a52');
const LAMP = mat('#ff5a3a', { emissive: true });
const SCROLL = mat('#efe2bc');
const WOOD = mat('#a8743e');
const MOSS = mat('#55683a');
const AMBER = mat('#d89a34');
const LENS = mat('#8fe0d8', { shiny: true });
const FLASK = mat('#6df06a', { emissive: true });
const VIAL_RED = mat('#e0506a', { shiny: true });
const VIAL_BLUE = mat('#58a0f0', { shiny: true });
const BLACK_CLOTH = mat('#2c2a32');
const ROPE = mat('#d8c08a');
const STAR = mat('#f6dc7a');
const CRYSTAL = mat('#c08aff', { emissive: true });
const RUNE = mat('#4af0d0', { emissive: true });
const BONE = mat('#e6dcc0');
const FLAME = mat('#ffc860', { emissive: true });

type Clothes = OutfitArt | NpcDress | null | undefined;
const plain = new Map<NpcRole, NpcDress>();
/** The dress itself; for callers without one a standard set of the trade. */
function dressOf(role: NpcRole, d: Clothes): NpcDress {
  if (d && 'hat' in d) return d;
  let p = plain.get(role);
  if (!p) plain.set(role, (p = npcDress({ id: role, name: role, role, look: 0 })));
  return p;
}

const cache = new WeakMap<NpcDress, Partial<Record<'m' | 'f', Outfit>>>();
/** The clothes of one NPC. */
export function npcOutfit(role: NpcRole, dress?: Clothes, fem = false): Outfit {
  const d = dressOf(role, dress);
  let c = cache.get(d);
  if (!c) cache.set(d, (c = {}));
  return (c[fem ? 'f' : 'm'] ??= trade(role, d, fashionOutfit(d, fem)));
}

const OPEN_HATS = new Set<NpcHat>(['none', 'headband', 'circlet', 'crown', 'goggles', 'phones', 'flowers']);
/** Does the hat cover the top of the hair? */
export function npcHatted(role: NpcRole, dress?: Clothes): boolean {
  return !OPEN_HATS.has(dressOf(role, dress).hat);
}

// ---------------------------------------------------------------- the trade on the clothes

type TorsoFx = (s: Sample, c: TorsoCtx) => Mat | undefined;
type LowerFx = (s: Sample, k: number) => Mat | undefined;
/** The outfit with more drawn over torso and skirt or robe (k = 0 waist .. 1 hem). */
function over(o: Outfit, more: Partial<Outfit>, torso?: TorsoFx, lower?: LowerFx): Outfit {
  const n = { ...o, ...more };
  if (torso) n.torso = (s, c) => torso(s, c) ?? o.torso(s, c);
  if (lower) {
    if (o.skirtFx) n.skirtFx = (s, k) => lower(s, k) ?? o.skirtFx!(s, k);
    // an apron ends at the knee, also over a long robe
    if (o.robeFx) n.robeFx = (s, k) => lower(s, k * 1.45) ?? o.robeFx!(s, k);
  }
  return n;
}
const near = (a: number, b: number, w: number): boolean => Math.abs(a - b) < w;
/** Apron panel on skirt or robe. */
const panel = (m: Mat, edge: Mat, w: number, end = 1.01): LowerFx => (s, k) => {
  const e = w + k * 0.05;
  return s.nf > 0.05 && Math.abs(s.r) < e && k < end ? (k > end - 0.09 || Math.abs(s.r) > e - 0.011 ? edge : m) : undefined;
};
/** Bib with shoulder straps. */
const bib = (m: Mat, edge: Mat, w: number): TorsoFx => (s, c) => {
  if (near(s.u, c.beltU, 0.014)) return edge;
  if (s.nf > 0 && Math.abs(s.r) < w && s.u < c.chestU + 0.01) return Math.abs(s.r) > w - 0.01 || s.u > c.chestU - 0.004 ? edge : m;
  return near(Math.abs(s.r), w - 0.012, 0.011) && s.u >= c.chestU ? edge : undefined;
};
const strap = (m: Mat, dir: 1 | -1, w = 0.016): TorsoFx => (s, c) => (s.u > c.beltU && near(s.u - (c.chestU - 0.05), s.r * dir, w) ? m : undefined);
const cross = (s: Sample, r: number, u: number, k: number): boolean => (near(s.r, r, 0.015 * k) && near(s.u, u, 0.044 * k)) || (near(s.u, u, 0.015 * k) && near(s.r, r, 0.044 * k));

function trade(role: NpcRole, d: NpcDress, o: Outfit): Outfit {
  const A = mat(d.apron ?? d.trim);
  const E = mat(dim(d.apron ?? d.trim, 0.72));
  const T = mat(d.trim, { shiny: true });
  const hooded: Partial<Outfit> = d.hat === 'hood' ? { hood: mat(d.hatMain), hoodRim: mat(d.hatTrim) } : {};
  switch (role) {
    case 'guard':
      return guard(d, o);
    case 'smith':
      return over(o, { forearm: null, glove: LEATHER_DARK, cuff: LEATHER_DARK, sleeveWide: 0, forearmFx: undefined }, bib(A, E, 0.078), panel(A, E, 0.078));
    case 'medic': {
      const b = bib(A, E, 0.074);
      const p = panel(A, E, 0.066);
      return over(o, {}, (s, c) => (s.nf > 0.3 && cross(s, 0, c.chestU - 0.062, 1.15) ? CROSS : b(s, c)), (s, k) => (s.nf > 0.05 && k > 0.8 && k < 0.88 && Math.abs(s.r) < 0.066 + k * 0.05 ? CROSS : p(s, k)));
    }
    case 'farmer':
      return over(o, { pants: A, shin: o.robe ? o.shin : A, boots: mat('#5a3a1c') }, bib(A, E, 0.062), panel(A, E, 0.056));
    case 'carpenter': {
      const b = bib(A, E, 0.07);
      return over(o, { boots: LEATHER }, (s, c) => (s.nf > 0.3 && s.r > 0.008 && s.r < 0.05 && near(s.u, c.chestU - 0.055, 0.022) ? (near(s.r, 0.03, 0.006) ? AMBER : E) : b(s, c)), panel(A, E, 0.07));
    }
    case 'cook':
      return over(o, { forearm: null, sleeveWide: 0, forearmFx: undefined }, bib(A, E, 0.07), panel(A, E, 0.082));
    case 'innkeeper':
      return over(o, {}, (s, c) => (near(s.u, c.beltU, 0.02) ? E : undefined), panel(A, E, 0.082));
    case 'alchemist':
      return over(o, { glove: mat('#7a3c2a') }, (s, c) => {
        if (s.nf > 0 && near(s.u - (c.chestU - 0.05), -s.r, 0.023)) return Math.abs(Math.sin(s.r * 60)) > 0.6 ? (s.r > 0.02 ? VIAL_RED : s.r < -0.03 ? VIAL_BLUE : LENS) : LEATHER;
        return bib(A, E, 0.064)(s, c);
      }, panel(A, E, 0.06));
    case 'engineer':
      return over(o, { glove: mat('#c8a060') }, (s, c) => {
        if (near(s.u, c.beltU, 0.02)) return LEATHER_DARK;
        if (s.u < c.beltU) return undefined;
        if (near(s.u, c.chestU - 0.09, 0.018) || near(Math.abs(s.r), 0.05, 0.012)) return HIVIS_STRIPE;
        return s.nf > 0.85 && Math.abs(s.r) < 0.01 ? STEEL_DARK : A;
      });
    case 'instructor': {
      const stole: TorsoFx = (s, c) => (s.nf > 0.15 && near(Math.abs(s.r), 0.046, 0.018) ? (near(Math.abs(s.r), 0.046, 0.012) ? A : E) : near(s.u, c.beltU, 0.012) ? E : undefined);
      return over(o, {}, stole, (s, k) => (s.nf > 0.15 && near(Math.abs(s.r), 0.05 + k * 0.012, 0.019) && k < 0.86 ? (k > 0.74 ? E : A) : undefined));
    }
    case 'trader':
      return over(o, {}, (s, c) => (near(s.u, c.beltU + 0.004, 0.034) ? (s.nf > 0.8 && Math.abs(s.r) < 0.026 ? GOLD : Math.abs(Math.sin(s.u * 90)) < 0.25 ? E : A) : undefined));
    case 'hunter':
      return over(o, { quiver: true, pauldron: FUR, pauldronR: 0.07, pauldronTrim: FUR_DARK, glove: LEATHER_DARK }, strap(LEATHER_DARK, 1, 0.018));
    case 'scout':
      return over(o, { quiver: true, glove: LEATHER_DARK, ...hooded, ...(o.cape || !hooded.hood ? {} : { cape: hooded.hood, capeTrim: hooded.hoodRim, capeLen: 0.42 }) }, strap(LEATHER_DARK, 1));
    case 'radio':
      return over(o, {}, (s) => (near(Math.abs(s.r), 0.055, 0.013) ? RADIO : undefined));
    case 'explorer':
      return over(o, {}, (s, c) => (s.u > c.chestU + 0.028 ? T : strap(LEATHER, -1)(s, c)));
    case 'captain':
      return over(o, { pauldron: GOLD, pauldronR: 0.052, pauldronTrim: mat('#a87a20', { shiny: true }), glove: WHITE, cuff: GOLD, sleeveWide: Math.max(0.02, o.sleeveWide) });
    case 'enchanter': {
      const star = (s: Sample): Mat | undefined => (Math.sin(s.r * 83 + 1) * Math.sin(s.u * 77) > 0.86 ? STAR : undefined);
      return over(o, { sleeveWide: Math.max(0.03, o.sleeveWide), bareArm: false, sleeve: o.sleeve ?? o.shirt, forearm: o.forearm ?? o.shirt }, (s, c) => (near(s.u, c.beltU, 0.018) ? (s.nf > 0.8 && Math.abs(s.r) < 0.02 ? CRYSTAL : T) : star(s)), star);
    }
    case 'summoner':
      return over(o, { ...hooded, glove: BONE }, (s, c) => (near(s.u, c.beltU, 0.016) ? BONE : s.nf > 0.3 && Math.abs(s.r) < 0.03 && Math.abs(Math.sin(s.u * 55 + Math.abs(s.r) * 60)) > 0.9 ? RUNE : undefined));
    case 'quest':
      return over(o, hooded, strap(LEATHER, -1));
    default:
      return hooded.hood ? over(o, hooded) : o;
  }
}

/** Mail and a tabard: split, halved or with a cross; the padded coat below differs. */
function guard(d: NpcDress, o: Outfit): Outfit {
  const p = d.pat ?? 0;
  const L = mat(d.apron!);
  const D = mat(dim(d.apron!, 0.68));
  const S = mat(mix(lit(d.apron!, 0.5), '#f0e6cc', 0.6));
  const field = (s: Sample): Mat => (p === 1 && s.r > 0 ? S : L);
  const pad = mat(d.main);
  return {
    ...o, shirt: CHAIN, sleeve: p === 2 ? pad : CHAIN, bareArm: false, armband: undefined, forearm: STEEL_DARK, forearmFx: undefined, sleeveWide: 0, glove: LEATHER_DARK, pants: mat('#4a4038'), shin: STEEL_DARK, boots: LEATHER_DARK,
    belt: LEATHER_DARK, pauldron: STEEL, pauldronR: 0.072, pauldronTrim: STEEL_DARK, robe: null, robeFx: undefined, legsFrom: undefined, mantle: undefined, collar: undefined, extra: undefined, knee: p ? STEEL : undefined,
    cape: d.back === 'cape' ? D : null, capeTrim: S, skirt: pad, skirtLen: 0.19, skirtFlare: 0.135, skirtFull: true,
    skirtFx: (s, k) => (Math.abs(s.r) < 0.062 + k * 0.03 ? (k > 0.9 ? S : field(s)) : k > 0.8 ? null : undefined),
    torso: (s, c) => {
      if (near(s.u, c.beltU, 0.02)) return s.nf > 0.8 && Math.abs(s.r) < 0.024 ? GOLD : LEATHER_DARK;
      if (Math.abs(s.r) > 0.076 || s.u > c.chestU + 0.04) return undefined;
      if (p === 0 && Math.abs(s.r) < 0.014) return S;
      if (p === 2 && s.nf > 0 && cross(s, 0, c.chestU - 0.05, 1)) return S;
      return field(s);
    },
  };
}

// ---------------------------------------------------------------- hats

function brim(R: Raster, c: V3, rad: number, size: number, m: Mat, n = 18): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    R.sphere(c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad, c[2], size, m, undefined, true);
  }
}

function hat(R: Raster, d: NpcDress, x: ExtraCtx): void {
  const { headR } = x;
  const [hf, hr, hu] = x.head;
  const M = mat(d.hatMain);
  const D = mat(dim(d.hatMain, 0.7));
  const T = mat(d.hatTrim);
  const steel = mat(d.hatMain, { shiny: true });
  const steelD = mat(dim(d.hatMain, 0.66), { shiny: true });
  const gem = mat(d.hatTrim, { emissive: true });
  switch (d.hat) {
    case 'none':
    case 'hood':
      return;
    case 'kettle': // open face, wide brim, ridge
      R.sphere(hf - 0.004, hr, hu + 0.02, headR + 0.03, steel, (s) => (s.nu < 0.16 ? null : Math.abs(s.nr) < 0.1 && s.nu > 0.4 ? steelD : undefined));
      brim(R, [hf, hr, hu + 0.045], headR + 0.045, 0.026, steelD);
      chinStrap(R, x);
      return;
    case 'nasal':
      R.sphere(hf - 0.004, hr, hu + 0.016, headR + 0.026, steel, (s) => (s.nu < 0.2 ? null : s.nu < 0.36 || Math.abs(s.nr) < 0.09 ? T : undefined));
      R.capsule(hf, hr, hu + headR + 0.02, hf, hr, hu + headR + 0.075, 0.05, 0.01, steel, undefined, true);
      R.capsule(hf + headR + 0.018, hr, hu + 0.06, hf + headR + 0.022, hr, hu - 0.012, 0.016, 0.012, T);
      chinStrap(R, x);
      return;
    case 'crest': // round helmet with cheek plates and a brush of the livery
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.028, steel, (s) => (s.nf > 0.2 && s.nu < 0.34 && Math.abs(s.nr) < 0.72 ? null : s.nu < -0.45 ? null : s.nf > 0.15 && s.nu < 0.44 && s.nu > 0.3 ? steelD : undefined));
      R.newPart();
      for (let i = 0; i < 11; i++) {
        const a = -0.5 + (i / 10) * 2.7;
        R.sphere(hf + Math.cos(a) * (headR + 0.055), hr, hu + 0.012 + Math.sin(a) * (headR + 0.055), 0.036, i % 2 ? T : mat(dim(d.hatTrim, 0.75)), (s) => (Math.sin(a) < 0.12 ? null : s.nr > 9 ? T : undefined), true);
      }
      return;
    case 'coif': // a hood of mail
      R.sphere(hf - 0.012, hr, hu + 0.006, headR + 0.026, steel, (s) => (s.nf > 0.3 && s.nu < 0.5 && s.nu > -0.72 ? null : Math.sin(s.r * 150) * Math.sin(s.u * 150) > 0.3 ? steelD : undefined));
      R.capsule(...x.shL, ...x.shR, 0.07, 0.07, steel, (s) => (s.u < x.chestU + 0.03 ? null : Math.sin(s.r * 150) * Math.sin(s.u * 150) > 0.3 ? steelD : undefined));
      return;
    case 'wrap': // a cloth round the head with a knot
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.02, M, (s) => (s.nu < 0.2 ? null : Math.abs(Math.sin(s.nu * 14 + s.nr * 2)) > 0.92 ? T : undefined));
      R.capsule(hf - headR - 0.01, hr, hu + 0.03, hf - headR - 0.07 - x.sway * 0.04, hr + 0.02, hu - 0.05, 0.022, 0.012, M);
      return;
    case 'kerchief': // tied at the nape, a border and dots
      R.sphere(hf - 0.008, hr, hu + 0.012, headR + 0.02, M, (s) => {
        if (s.nu < 0.3 + s.nf * 0.22 - (s.nf < 0 ? 0.5 * -s.nf : 0)) return null;
        if (s.nf > 0 && s.nu < 0.4 + s.nf * 0.22) return T;
        return Math.sin(s.r * 75) * Math.sin(s.f * 75) > 0.62 ? T : undefined;
      });
      for (const k of [-1, 1]) R.capsule(hf - headR - 0.005, hr, hu - 0.03, hf - headR - 0.05 - x.sway * 0.03, hr + k * 0.05, hu - 0.1, 0.018, 0.012, M);
      return;
    case 'headband':
      R.sphere(hf - 0.002, hr, hu + 0.01, headR + 0.024, M, (s) => (Math.abs(s.nu - 0.4) < 0.1 ? (s.nf > 0.9 ? T : undefined) : null));
      R.capsule(hf - headR - 0.005, hr, hu + 0.06, hf - headR - 0.08 - x.sway * 0.05, hr + 0.03, hu - 0.03, 0.016, 0.02, M);
      return;
    case 'circlet':
      R.sphere(hf, hr, hu + 0.004, headR + 0.024, steel, (s) => (Math.abs(s.nu - 0.42) < 0.05 ? undefined : null));
      R.sphere(hf + (headR + 0.026) * 0.91, hr, hu + 0.075, 0.021, gem);
      return;
    case 'crown': {
      const q = headR + 0.026;
      R.sphere(hf, hr, hu, q, steel, (s) => (Math.abs(s.nu - 0.45) < 0.085 ? undefined : null));
      R.newPart();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const h = i % 2 ? 0.05 : 0.095;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        R.capsule(hf + c * q * 0.87, hr + s * q * 0.87, hu + q * 0.5, hf + c * q * 0.97, hr + s * q * 0.97, hu + q * 0.5 + h, 0.022, 0.006, steel, undefined, true);
        if (i % 2 === 0) R.sphere(hf + c * q * 0.93, hr + s * q * 0.93, hu + q * 0.46, 0.017, gem, undefined, true);
      }
      return;
    }
    case 'goggles':
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.024, T, (s) => (Math.abs(s.nu - 0.45) < 0.09 ? undefined : null));
      for (const k of [-1, 1]) {
        const g: V3 = [hf + headR * 0.88, hr + k * 0.056, hu + 0.075];
        R.sphere(...g, 0.044, steel);
        R.sphere(g[0] + 0.02, g[1], g[2] + 0.006, 0.031, LENS);
      }
      return;
    case 'phones':
      for (const k of [-1, 1]) R.sphere(hf, hr + k * (headR + 0.014), hu - 0.005, 0.044, M, (s) => (Math.abs(s.nr) > 0.8 ? T : undefined));
      R.sphere(hf - 0.004, hr, hu + 0.012, headR + 0.032, M, (s) => (Math.abs(s.nf) < 0.16 && s.nu > 0.05 ? undefined : null));
      return;
    case 'nurse':
      R.sphere(hf - 0.01, hr, hu + 0.03, headR + 0.02, M, (s) => {
        if (s.nu < 0.3) return null;
        return s.nf > 0.4 && s.nu < 0.75 && (Math.abs(s.nr) < 0.09 || Math.abs(s.nu - 0.52) < 0.08) && Math.abs(s.nr) < 0.24 ? T : undefined;
      });
      return;
    case 'straw':
      R.sphere(hf - 0.006, hr, hu + 0.045, headR + 0.014, M, (s) => (s.nu < 0.12 ? null : s.nu < 0.34 ? T : Math.abs(Math.sin(s.nu * 26)) > 0.9 ? D : undefined));
      brim(R, [hf, hr, hu + 0.06], headR + 0.05, 0.034, M);
      brim(R, [hf, hr, hu + 0.055], headR + 0.115, 0.032, D, 22);
      return;
    case 'feathercap':
      R.sphere(hf - 0.01, hr, hu + 0.03, headR + 0.022, M, (s) => (s.nu < 0.22 ? null : s.nu < 0.36 ? LEATHER_DARK : undefined));
      R.capsule(hf + headR * 0.5, hr, hu + 0.065, hf + headR + 0.09, hr, hu + 0.05, 0.05, 0.02, D);
      R.capsule(hf - 0.02, hr + headR + 0.01, hu + 0.08, hf - 0.12, hr + headR + 0.03, hu + 0.25, 0.018, 0.008, T);
      return;
    case 'furhat': {
      const fur = (s: Sample) => (Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71)) > 0.75 ? D : undefined);
      R.capsule(hf - 0.008, hr, hu + 0.075, hf - 0.012, hr, hu + headR + 0.05, headR + 0.024, headR * 0.86, M, (s) => (s.u < hu + 0.05 ? null : fur(s)));
      R.newPart();
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        R.sphere(hf + Math.cos(a) * (headR + 0.012), hr + Math.sin(a) * (headR + 0.012), hu + 0.07, 0.038, T, undefined, true);
      }
      return;
    }
    case 'hardhat':
      R.sphere(hf - 0.004, hr, hu + 0.02, headR + 0.03, steel, (s) => (s.nu < 0.06 ? null : Math.abs(s.nr) < 0.12 && s.nu > 0.4 ? T : undefined));
      R.capsule(hf + headR * 0.6, hr, hu + 0.05, hf + headR + 0.055, hr, hu + 0.04, 0.07, 0.03, T);
      return;
    case 'toque': // band and puffy top
      R.capsule(hf - 0.01, hr, hu + headR * 0.55, hf - 0.012, hr, hu + headR + 0.02, headR * 0.9, headR * 0.95, M, (s) => (s.t < 0.25 ? T : undefined));
      for (const [a, b] of [[0.07, 0.06], [-0.07, 0.07], [0.05, -0.08], [-0.06, -0.06], [0, 0]] as [number, number][]) R.sphere(hf - 0.012 + a, hr + b, hu + headR + 0.09, 0.095, M, undefined, true);
      return;
    case 'roundcap':
      R.sphere(hf - 0.008, hr, hu + 0.02, headR + 0.024, M, (s) => (s.nu < 0.28 ? null : s.nu < 0.56 ? T : undefined));
      R.capsule(hf - 0.01, hr, hu + headR * 0.6, hf - 0.012, hr, hu + headR * 0.86, headR * 0.8, headR * 0.86, M, (s) => (s.u < hu + headR * 0.62 ? null : undefined), true);
      return;
    case 'turban':
      R.sphere(hf - 0.012, hr, hu + 0.045, headR + 0.05, M, (s) => (s.nu < 0.1 ? null : Math.abs(Math.sin(s.nu * 11 + s.nr * 3)) > 0.86 ? T : undefined));
      brim(R, [hf - 0.012, hr, hu + 0.07], headR + 0.02, 0.05, M, 14);
      R.sphere(hf + headR + 0.06, hr, hu + 0.1, 0.026, mat('#e83a4a', { shiny: true }));
      return;
    case 'fez':
      R.capsule(hf - 0.01, hr, hu + headR * 0.62, hf - 0.02, hr, hu + headR + 0.09, headR * 0.86, headR * 0.62, M, (s) => (s.u < hu + headR * 0.42 ? null : s.u < hu + headR * 0.62 ? T : s.u > hu + headR + 0.115 ? D : undefined));
      R.capsule(hf - 0.02, hr, hu + headR * 1.95, hf - 0.03, hr + headR * 0.85, hu + headR * 1.75, 0.01, 0.01, T);
      R.capsule(hf - 0.03, hr + headR * 0.85, hu + headR * 1.75, hf - 0.03 - x.sway * 0.04, hr + headR * 0.95, hu + headR * 1.05, 0.012, 0.024, T);
      return;
    case 'plumed':
      R.sphere(hf - 0.006, hr, hu + 0.045, headR + 0.014, M, (s) => (s.nu < 0.15 ? null : s.nu < 0.34 ? T : undefined));
      brim(R, [hf, hr, hu + 0.055], headR + 0.055, 0.034, D, 20);
      R.capsule(hf, hr + headR + 0.02, hu + 0.09, hf - 0.16, hr + headR + 0.02, hu + 0.24, 0.03, 0.012, T);
      return;
    case 'flatcap':
      R.sphere(hf - 0.012, hr, hu + 0.04, headR + 0.03, M, (s) => (s.nu < 0.2 ? null : Math.abs(Math.sin(s.f * 70)) > 0.93 || Math.abs(Math.sin(s.r * 70)) > 0.93 ? T : undefined));
      R.capsule(hf + headR * 0.62, hr - 0.03, hu + 0.094, hf + headR * 0.62, hr + 0.03, hu + 0.094, 0.058, 0.058, M, (s) => (s.nu < -0.25 ? T : undefined), true);
      return;
    case 'mortar': {
      R.sphere(hf - 0.008, hr, hu + 0.02, headR + 0.022, D, (s) => (s.nu < 0.24 ? null : undefined));
      const t = hu + headR + 0.05;
      const w = headR + 0.1;
      R.newPart();
      R.quad([hf + w, hr, t], [hf, hr + w, t], [hf - w, hr, t], [hf, hr - w, t], M, (s) => (s.v < 0.07 || s.v > 0.93 || s.t < 0.07 || s.t > 0.93 ? D : undefined));
      R.quad([hf + w, hr, t - 0.02], [hf, hr + w, t - 0.02], [hf - w, hr, t - 0.02], [hf, hr - w, t - 0.02], D);
      R.sphere(hf, hr, t + 0.012, 0.02, T);
      R.capsule(hf, hr, t + 0.012, hf + 0.09, hr + w * 0.62, t + 0.008, 0.01, 0.01, T);
      R.capsule(hf + 0.09, hr + w * 0.62, t, hf + 0.09, hr + w * 0.64, t - 0.15, 0.012, 0.024, T);
      return;
    }
    case 'pith':
      R.sphere(hf - 0.006, hr, hu + 0.04, headR + 0.026, M, (s) => (s.nu < 0.12 ? null : s.nu < 0.42 ? T : Math.abs(s.nr) < 0.07 && s.nu < 0.95 ? D : undefined));
      brim(R, [hf + 0.008, hr, hu + 0.066], headR + 0.032, 0.026, D, 20);
      R.sphere(hf - 0.006, hr, hu + 0.04 + headR + 0.03, 0.024, T);
      return;
    case 'peaked': {
      const band = mat('#141d36');
      R.sphere(hf - 0.008, hr, hu + 0.03, headR + 0.02, band, (s) => (s.nu < 0.22 ? null : undefined));
      R.sphere(hf - 0.012, hr, hu + 0.012, headR + 0.078, M, (s) => (s.nu < 0.52 ? null : s.nu < 0.64 ? D : undefined));
      R.capsule(hf + headR * 0.86, hr - 0.05, hu + 0.068, hf + headR * 0.86, hr + 0.05, hu + 0.068, 0.028, 0.028, BLACK_CLOTH);
      R.sphere(hf + headR + 0.035, hr, hu + headR * 0.86, 0.026, mat(d.hatTrim, { shiny: true }));
      return;
    }
    case 'pointed': // tall and bent, a band and a bauble
      brim(R, [hf, hr, hu + 0.092], headR + 0.045, 0.024, D, 22);
      R.capsule(hf - 0.006, hr, hu + 0.1, hf - 0.05, hr, hu + headR + 0.16, headR + 0.012, 0.055, M, (s) => (s.t < 0.16 ? T : undefined));
      R.capsule(hf - 0.05, hr, hu + headR + 0.16, hf - 0.19 - x.sway * 0.03, hr + 0.03, hu + headR + 0.22, 0.054, 0.014, M, undefined, true);
      R.sphere(hf - 0.2 - x.sway * 0.03, hr + 0.03, hu + headR + 0.22, 0.024, T);
      return;
    default: // beret, tricorn, tophat, flowers: the same as the costumes of players
      drawPiece(R, d.hat, d.hatMain, d.hatTrim, x);
  }
}
function chinStrap(R: Raster, x: ExtraCtx): void {
  const [hf, hr, hu] = x.head;
  const q = x.headR;
  R.capsule(hf + 0.01, hr - q * 0.75, hu - 0.07, hf + 0.05, hr, hu - q - 0.005, 0.01, 0.01, LEATHER_DARK);
  R.capsule(hf + 0.01, hr + q * 0.75, hu - 0.07, hf + 0.05, hr, hu - q - 0.005, 0.01, 0.01, LEATHER_DARK, undefined, true);
}

// ---------------------------------------------------------------- tools

/** Hat, jewellery and the tools of the trade. */
export function drawNpcExtras(R: Raster, role: NpcRole, x: ExtraCtx, _fem: boolean, _hair: Mat, dress?: Clothes): void {
  const d = dressOf(role, dress);
  const [hf, hr, hu] = x.head;
  const { headR } = x;
  for (const a of d.acc ?? []) drawPiece(R, a.shape, a.main, a.trim, x);
  hat(R, d, x);
  switch (role) {
    case 'smith':
      R.capsule(x.pelvis[0], x.hipW + 0.06, x.hipU + 0.08, x.pelvis[0], x.hipW + 0.07, x.hipU - 0.06, 0.012, 0.012, STEEL_DARK); // tongs
      break;
    case 'medic':
      R.capsule(x.pelvis[0] - 0.02, -(x.hipW + 0.08), x.hipU + 0.06, x.pelvis[0] - 0.02, -(x.hipW + 0.08), x.hipU - 0.03, 0.06, 0.06, LEATHER, (s) => (Math.abs(s.r + x.hipW + 0.14) < 0.03 && (Math.abs(s.u - x.hipU) < 0.012 || Math.abs(s.f - x.pelvis[0] + 0.02) < 0.012) ? WHITE : undefined));
      R.sphere(x.shR[0], x.shR[1] + 0.02, x.shR[2] - 0.075, 0.05, CROSS, (s) => (Math.abs(s.nu) > 0.5 ? null : undefined));
      break;
    case 'engineer':
      for (const k of [-1, 1]) R.sphere(x.pelvis[0] + 0.04, k * (x.hipW + 0.04), x.hipU + 0.06, 0.038, LEATHER, (s) => (s.nu > 0.55 ? LEATHER_DARK : undefined));
      R.capsule(x.pelvis[0] + 0.03, x.hipW + 0.06, x.hipU + 0.1, x.pelvis[0] + 0.04, x.hipW + 0.07, x.hipU - 0.05, 0.013, 0.013, STEEL);
      break;
    case 'trader':
      // pack with bedroll, coin pouch
      R.capsule(x.chest[0] - 0.15, 0, x.chestU + 0.02, x.pelvis[0] - 0.15, 0, x.hipU + 0.08, 0.1, 0.095, PACK, (s) => (Math.abs(s.u - (x.chestU - 0.08)) < 0.014 ? LEATHER_DARK : undefined));
      R.capsule(x.chest[0] - 0.15, -0.15, x.chestU + 0.13, x.chest[0] - 0.15, 0.15, x.chestU + 0.13, 0.05, 0.05, ROLL, (s) => (Math.abs(Math.abs(s.r) - 0.08) < 0.012 ? LEATHER_DARK : undefined));
      R.sphere(x.pelvis[0] + 0.07, x.hipW + 0.04, x.hipU + 0.02, 0.036, GOLD);
      break;
    case 'scout':
      // spyglass at the belt, scarf end
      R.capsule(x.pelvis[0] + 0.05, -(x.hipW + 0.05), x.hipU + 0.1, x.pelvis[0] + 0.07, -(x.hipW + 0.06), x.hipU - 0.04, 0.02, 0.026, GOLD, (s) => (s.t > 0.4 && s.t < 0.7 ? LEATHER_DARK : undefined));
      break;
    case 'radio': {
      // radio pack with an antenna and a lamp
      const bf = x.chest[0] - 0.15;
      R.capsule(bf, 0, x.chestU + 0.01, x.pelvis[0] - 0.14, 0, x.hipU + 0.12, 0.09, 0.09, RADIO_CASE, (s) => (s.nf < -0.6 && Math.abs(s.r) < 0.04 && Math.abs(Math.sin(s.u * 120)) > 0.7 ? RADIO : undefined));
      R.capsule(bf, 0.07, x.chestU + 0.06, bf - 0.05, 0.09, x.chestU + 0.55, 0.008, 0.006, STEEL_DARK);
      const tip: V3 = [bf - 0.05, 0.09, x.chestU + 0.56];
      R.sphere(...tip, 0.018, LAMP);
      R.glowAt(...tip, 4, LAMP);
      break;
    }
    case 'quest':
      // scroll case across the back
      R.capsule(x.chest[0] - 0.13, -0.14, x.hipU + 0.12, x.chest[0] - 0.13, 0.14, x.chestU + 0.08, 0.04, 0.04, SCROLL, (s) => (s.t < 0.12 || s.t > 0.88 ? BURGUNDY : undefined));
      break;
    case 'carpenter': {
      // pencil behind the ear, handsaw across the back
      R.capsule(hf - 0.05, hr + headR + 0.012, hu + 0.0, hf + 0.09, hr + headR + 0.012, hu + 0.035, 0.012, 0.01, AMBER);
      const b = x.chest[0] - 0.13;
      R.quad([b, 0.15, x.chestU + 0.13], [b, 0.09, x.chestU + 0.17], [b - 0.01, -0.13, x.hipU + 0.1], [b - 0.01, -0.11, x.hipU + 0.05], STEEL);
      R.capsule(b, 0.13, x.chestU + 0.16, b, 0.17, x.chestU + 0.24, 0.026, 0.026, WOOD);
      break;
    }
    case 'alchemist': {
      // glowing flask on the back
      const b = x.chest[0] - 0.16;
      R.sphere(b, 0, x.chestU - 0.08, 0.1, FLASK, (s) => (s.nu > 0.35 ? LENS : undefined));
      R.capsule(b, 0, x.chestU + 0.02, b, 0, x.chestU + 0.1, 0.03, 0.036, LENS, (s) => (s.t > 0.75 ? WOOD : undefined));
      R.glowAt(b, 0, x.chestU - 0.08, 6, FLASK);
      break;
    }
    case 'cook':
      // frying pan on the back, ladle at the belt
      R.sphere(x.chest[0] - 0.14, 0.02, x.chestU - 0.06, 0.11, STEEL_DARK, (s) => (s.nf > 0.1 ? null : Math.hypot(s.nr, s.nu) < 0.72 ? BLACK_CLOTH : undefined));
      R.capsule(x.chest[0] - 0.15, 0.09, x.chestU + 0.02, x.chest[0] - 0.13, 0.19, x.chestU + 0.17, 0.018, 0.02, WOOD);
      R.capsule(x.pelvis[0] + 0.02, x.hipW + 0.06, x.hipU + 0.1, x.pelvis[0] + 0.02, x.hipW + 0.07, x.hipU - 0.05, 0.011, 0.011, STEEL);
      R.sphere(x.pelvis[0] + 0.03, x.hipW + 0.075, x.hipU - 0.07, 0.034, STEEL);
      break;
    case 'instructor': {
      // a red book on the back
      const b = x.chest[0] - 0.13;
      R.capsule(b, -0.04, x.chestU - 0.02, b, 0.04, x.chestU - 0.16, 0.06, 0.06, BURGUNDY, (s) => (Math.abs(s.t - 0.5) < 0.06 ? GOLD : undefined));
      break;
    }
    case 'explorer': {
      // pack with a rope coil, canteen
      R.capsule(x.chest[0] - 0.14, 0, x.chestU + 0.0, x.pelvis[0] - 0.14, 0, x.hipU + 0.1, 0.095, 0.1, MOSS, (s) => (Math.abs(s.u - (x.chestU - 0.1)) < 0.014 ? LEATHER_DARK : undefined));
      R.newPart();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        R.sphere(x.chest[0] - 0.24, Math.cos(a) * 0.075, x.chestU - 0.08 + Math.sin(a) * 0.075, 0.024, ROPE, undefined, true);
      }
      R.sphere(x.pelvis[0] + 0.02, -(x.hipW + 0.07), x.hipU + 0.01, 0.046, STEEL, (s) => (Math.abs(s.nu) < 0.2 ? LEATHER : undefined));
      break;
    }
    case 'captain':
      // spyglass at the belt
      R.capsule(x.pelvis[0] + 0.05, x.hipW + 0.05, x.hipU + 0.08, x.pelvis[0] + 0.08, x.hipW + 0.06, x.hipU - 0.08, 0.02, 0.028, GOLD, (s) => (s.t > 0.35 && s.t < 0.6 ? BURGUNDY : undefined));
      break;
    case 'enchanter': {
      // two floating crystals
      for (const k of [-1, 1]) {
        const g: V3 = [x.chest[0] - 0.06, k * 0.3, x.chestU + 0.12 + k * 0.05 + x.sway * 0.04];
        R.capsule(g[0], g[1], g[2] - 0.035, g[0], g[1], g[2] + 0.035, 0.022, 0.012, CRYSTAL);
        R.glowAt(...g, 4, CRYSTAL);
      }
      break;
    }
    case 'summoner': {
      // curved horns on the hood, bone necklace, candle lantern at the hip
      R.newPart();
      for (const k of [-1, 1]) {
        const a: V3 = [hf + 0.02, hr + k * (headR * 0.75), hu + headR * 0.85];
        const b: V3 = [hf + 0.0, hr + k * (headR + 0.09), hu + headR + 0.1];
        const c: V3 = [hf + 0.05, hr + k * (headR + 0.05), hu + headR + 0.21];
        R.capsule(...a, ...b, 0.032, 0.024, BONE, undefined, true);
        R.capsule(...b, ...c, 0.024, 0.008, BONE, undefined, true);
      }
      R.newPart();
      for (let i = -2; i <= 2; i++) R.sphere(x.chest[0] + 0.105 - Math.abs(i) * 0.012, i * 0.03, x.chestU + 0.0 + Math.abs(i) * 0.014, 0.016, BONE, undefined, true);
      const l: V3 = [x.pelvis[0] + 0.05, x.hipW + 0.1, x.hipU + 0.0];
      R.capsule(l[0], l[1], l[2] - 0.04, l[0], l[1], l[2] + 0.03, 0.034, 0.034, FLAME, (s) => (s.t < 0.15 || s.t > 0.85 || Math.abs(s.nr) > 0.85 ? STEEL_DARK : undefined));
      R.glowAt(...l, 5, FLAME);
      break;
    }
  }
}
