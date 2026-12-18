/**
 * Pixel-art props on the same Raster pipeline as people and monsters (survival round 1, 2026-12-18): the survival
 * structures (BuildingDef.place) and the survival resource nodes (herb, mushroom, clay, sand).
 *
 * Props are modelled in world tiles: the raster faces π/4 so model f = world +x (screen right-down) and r = world +y
 * (screen left-down), u = up; PROP_K makes one model unit exactly one tile on the ground grid when the sprite is drawn
 * with the figures' VIEW_PER_PX (characters.ts). A prop's foot point (the sprite anchor) is its tile center.
 * State that changes the look (lit fire, water level, crop stage, meat on the rack…) is packed into a small number
 * (propState) and is part of the cache key, so each look is rasterized once. Animated bits (flames, steam, drips,
 * glints) are drawn live by the renderer on top.
 */
import type { BuildingState, BuildingType, ItemId, NodeKind, NodeState } from '../../../../shared/index';
import { BUILDINGS, CROPS } from '../../../../shared/index';
import { KeyPacker, SpriteCache } from './cache';
import { RASTER, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

/** Model scale: one model unit = one tile on screen (see the header). */
export const PROP_K = 0.8505;
const FACING = Math.PI / 4;
const BW = 96;
const BH = 120;
const BAX = 48;
const BAY = 92;

type V3 = [number, number, number];

// ---------------------------------------------------------------- materials

const P = {
  wood: mat('#8a5a32'),
  woodDark: mat('#5d3f24'),
  plank: mat('#a8784a'),
  plankLight: mat('#c49a62'),
  log: mat('#6b4a2b'),
  bark: mat('#4a3220'),
  stone: mat('#8d8d94'),
  stoneLight: mat('#a8a8ae'),
  stoneDark: mat('#66666e'),
  ash: mat('#3a3330'),
  ember: mat('#ff7a2a', { emissive: true }),
  emberDim: mat('#7a3018'),
  clay: mat('#b06a44'),
  clayDark: mat('#84492c'),
  water: mat('#3d86c6', { shiny: true }),
  waterDeep: mat('#24527e', { shiny: true }),
  waterDirty: mat('#7d7444', { shiny: true }),
  waterPure: mat('#a8ecff', { shiny: true }),
  cloth: mat('#d8ccae'),
  clothDark: mat('#a89a7a'),
  rope: mat('#c8b07a'),
  metal: mat('#8f949c', { shiny: true }),
  metalDark: mat('#5a5f68', { shiny: true }),
  copper: mat('#c07a3a', { shiny: true }),
  glass: mat('#9ad4f0', { shiny: true }),
  cyan: mat('#6af0ff', { emissive: true }),
  sand: mat('#e0cf8f'),
  sandDark: mat('#c4ae6a'),
  gravel: mat('#8a8478'),
  charcoal: mat('#2e2a2a'),
  soil: mat('#6b4a2b'),
  soilDry: mat('#8a6a44'),
  soilWet: mat('#4a3020'),
  leaf: mat('#4f9a3a'),
  leafLight: mat('#7cc850'),
  leafDark: mat('#356e28'),
  carrot: mat('#f08a24'),
  potatoFlower: mat('#f0e8ff'),
  herbFlower: mat('#c88aff'),
  herbFlowerW: mat('#fff6d0'),
  meat: mat('#b8483a'),
  meatFat: mat('#e8b0a0'),
  dried: mat('#7a4228'),
  fish: mat('#8aa8b8', { shiny: true }),
  smoked: mat('#a8743a'),
  compost: mat('#3e2c1c'),
  white: mat('#eef0f2'),
  red: mat('#d8322e'),
  redBlanket: mat('#b84a46'),
  pillow: mat('#f2eee2'),
  mushCap: mat('#c8382c'),
  mushCapBrown: mat('#8a5a32'),
  mushStem: mat('#efe4cc'),
  mushDot: mat('#fff8ee', { flat: true }),
  clayNode: mat('#b0704a'),
  clayNodeWet: mat('#8e5236', { shiny: true }),
  pebble: mat('#9a948a'),
};

// ---------------------------------------------------------------- primitives

function box(R: Raster, f0: number, f1: number, r0: number, r1: number, u0: number, u1: number, m: Mat, fx?: (s: Sample) => Mat | null | undefined): void {
  const a: V3 = [f0, r0, u0];
  const b: V3 = [f1, r0, u0];
  const c: V3 = [f1, r1, u0];
  const d: V3 = [f0, r1, u0];
  const A: V3 = [f0, r0, u1];
  const B: V3 = [f1, r0, u1];
  const C: V3 = [f1, r1, u1];
  const D: V3 = [f0, r1, u1];
  R.quad(A, B, C, D, m, fx); // top
  R.quad(b, c, C, B, m, fx); // +f
  R.quad(d, c, C, D, m, fx); // +r
  R.quad(a, b, B, A, m, fx); // −r
  R.quad(a, d, D, A, m, fx); // −f
}

/** Vertical cylinder (flat-faceted sides + top disc). top: material of the top disc, null = open (no top). */
function cyl(R: Raster, cf: number, cr: number, u0: number, u1: number, rad: number, m: Mat, top: Mat | null, fx?: (s: Sample) => Mat | null | undefined, n = 14, rTop = rad): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const v0 = i / n;
    const v1 = (i + 1) / n;
    R.tri(cf + c0 * rad, cr + s0 * rad, u0, cf + c1 * rad, cr + s1 * rad, u0, cf + c1 * rTop, cr + s1 * rTop, u1, m, [v0, 0, v1, 0, v1, 1], fx);
    R.tri(cf + c0 * rad, cr + s0 * rad, u0, cf + c1 * rTop, cr + s1 * rTop, u1, cf + c0 * rTop, cr + s0 * rTop, u1, m, [v0, 0, v1, 1, v0, 1], fx);
  }
  if (top) R.disc([cf, cr, u1], [1, 0, 0], [0, 1, 0], rTop, top, undefined, n);
}

/** Inner wall of an open container (seen over the rim). */
function cylInner(R: Raster, cf: number, cr: number, u0: number, u1: number, rad: number, m: Mat, n = 14): void {
  cyl(R, cf, cr, u0, u1, rad * 0.94, m, null, undefined, n);
}

function disc(R: Raster, cf: number, cr: number, u: number, rad: number, m: Mat, bias = 0.5): void {
  R.disc([cf, cr, u], [1, 0, 0], [0, 1, 0], rad, m, undefined, 14, bias);
}

/** A mound: a sphere sunk into the ground (pixels below the ground are cut). */
function mound(R: Raster, f: number, r: number, rad: number, sink: number, m: Mat, fx?: (s: Sample) => Mat | null | undefined): void {
  R.sphere(f, r, -sink, rad, m, (s) => (s.u < 0 ? null : fx ? fx(s) : undefined));
}

function stick(R: Raster, a: V3, b: V3, rad: number, m: Mat, same = false): void {
  R.capsule(a[0], a[1], a[2], b[0], b[1], b[2], rad, rad, m, undefined, same);
}

/** Stable small noise for shaders. */
function hn(a: number, b: number, c: number): number {
  let h = Math.imul(Math.floor(a), 374761393) ^ Math.imul(Math.floor(b), 668265263) ^ Math.imul(Math.floor(c), 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- state

/** What changes a structure's look (packed into the cache key by propState). */
export interface PropLook {
  /** Fire burning (campfire, boiling pot). */
  lit: boolean;
  /** Input waiting (0 none, else 1..3 by amount); food dryer: strips of raw. */
  inN: number;
  /** Output ready (0 none, 1..3 by amount); rain collector / well: water level 0..4. */
  outN: number;
  /** Working right now (prog > 0). */
  busy: boolean;
  /** Farm plot: crop 0 none, 1.. = CROPS index + 1; stage 0 sprout, 1 growing, 2 ripe; wet; fertilized. */
  crop: number;
  stage: number;
  wet: boolean;
  fert: boolean;
  /** Input item kind for the dryer / campfire spit: 0 meat, 1 fish, 2 other. */
  inKind: number;
  outKind: number;
}

const LOOK: PropLook = { lit: false, inN: 0, outN: 0, busy: false, crop: 0, stage: 0, wet: false, fert: false, inKind: 0, outKind: 0 };

function bucket(qty: number, cap: number): number {
  if (qty <= 0) return 0;
  const f = qty / Math.max(1, cap);
  return f < 0.34 ? 1 : f < 0.75 ? 2 : 3;
}

function kindOf(item: ItemId | undefined): number {
  if (!item) return 0;
  if (item === 'raw_meat' || item === 'dried_meat' || item === 'cooked_meat') return 0;
  if (item === 'fish_raw' || item === 'smoked_fish' || item === 'fish_cooked') return 1;
  return 2;
}

/** The look of a structure from its state (reused object). */
export function propLook(b: BuildingState): PropLook {
  const L = LOOK;
  const p = b.proc;
  const def = BUILDINGS[b.type];
  const cap = def.process?.capacity ?? def.rain?.capacity ?? def.produce?.capacity ?? 10;
  L.lit = !!p && ((p.fuel ?? 0) > 0 || ((p.prog ?? 0) > 0 && !!def.fire));
  L.inN = p?.in ? bucket(p.in.qty, cap) : 0;
  L.busy = !!p && (p.prog ?? 0) > 0;
  L.inKind = kindOf(p?.in?.item);
  L.outKind = kindOf(p?.out?.item);
  if (b.type === 'rain_collector' || b.type === 'well') {
    const q = p?.out?.qty ?? 0;
    L.outN = q <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((q / Math.max(1, cap)) * 4)));
  } else L.outN = p?.out ? bucket(p.out.qty, cap) : 0;
  const ci = p?.crop ? CROPS.findIndex((c) => c.seed === p.crop) : -1;
  L.crop = ci + 1;
  const g = p?.grow ?? 0;
  L.stage = ci < 0 ? 0 : g >= 1 ? 2 : g >= 0.4 ? 1 : 0;
  L.wet = (p?.water ?? 0) > 0;
  L.fert = !!p?.fert;
  // Electricity (agent S): busy = running / powered; a battery's charge as outN 0..3.
  if (def.power) {
    L.busy = (p?.pw ?? 0) > 0;
    L.lit = b.type === 'generator' && L.busy;
    if (def.power.store) L.outN = bucket(p?.chg ?? 0, def.power.store);
  }
  return L;
}

/** Packs a look into bits (with the type index); 0 bits unused by a type stay 0 so looks share sprites. */
const PROP_TYPES: BuildingType[] = [
  'campfire',
  'bed',
  'water_filter',
  'charcoal_filter',
  'rain_collector',
  'water_barrel',
  'boiling_pot',
  'purifier',
  'well',
  'food_dryer',
  'farm_plot',
  'compost_bin',
  'medical_station',
  'fridge',
  // Agent S, fix round 2026-12-18: preservation and electricity.
  'clay_jar',
  'insulated_box',
  'generator',
  'solar_panel',
  'battery',
];
const PROP_INDEX = new Map<BuildingType, number>(PROP_TYPES.map((t, i) => [t, i]));

/** Structures drawn by this module (pixel props). */
export function isPixelProp(type: BuildingType): boolean {
  return PROP_INDEX.has(type);
}

const keys = new KeyPacker();

function propKey(type: BuildingType, L: PropLook): number {
  keys.reset().add(PROP_INDEX.get(type) ?? 0, 5);
  switch (type) {
    case 'campfire':
      keys.add(L.lit ? 1 : 0, 1).add(L.inN > 0 ? 1 : 0, 1).add(L.inKind, 2);
      break;
    case 'boiling_pot':
      keys.add(L.lit ? 1 : 0, 1).add(L.inN > 0 || L.outN > 0 ? 1 : 0, 1).add(L.outN > 0 ? 1 : 0, 1);
      break;
    case 'water_filter':
    case 'charcoal_filter':
    case 'purifier':
      keys.add(L.inN > 0 ? 1 : 0, 1).add(L.outN, 2).add(L.busy ? 1 : 0, 1);
      break;
    case 'rain_collector':
    case 'well':
      keys.add(L.outN, 3);
      break;
    case 'food_dryer':
      keys.add(L.inN, 2).add(L.outN, 2).add(L.inKind, 2).add(L.outKind, 2);
      break;
    case 'farm_plot':
      keys.add(L.crop, 3).add(L.stage, 2).add(L.wet ? 1 : 0, 1).add(L.fert ? 1 : 0, 1);
      break;
    case 'compost_bin':
      keys.add(L.inN, 2).add(L.outN > 0 ? 1 : 0, 1);
      break;
    case 'fridge':
    case 'generator':
      keys.add(L.busy ? 1 : 0, 1);
      break;
    case 'battery':
      keys.add(L.outN, 2);
      break;
  }
  return keys.key;
}

const cache = new SpriteCache();
let frameId = 0;

/** Starts a frame for the prop cache (build budget). */
export function propsFrame(): void {
  cache.tick(++frameId);
}

/**
 * The sprite of a structure in its current state. `last` is the sprite drawn last time for this building (a fallback
 * while the per-frame build budget is spent); a missing fallback forces a build.
 */
export function structureSprite(type: BuildingType, L: PropLook, last: PixelSprite | null): PixelSprite | null {
  const key = propKey(type, L);
  const hit = cache.lookup(key);
  if (hit) return hit;
  if (!cache.allowBuild(!last)) return last;
  const R = RASTER;
  R.begin(BW, BH, BAX, BAY, FACING, PROP_K, 0);
  BUILD[type]?.(R, L);
  const sp = R.finish(0, 1.6);
  cache.store(key, sp);
  return sp;
}

/** Plain sprite for a type (placement ghost, previews): the empty / idle look. */
export function structureIdle(type: BuildingType): PixelSprite | null {
  const L: PropLook = { lit: type === 'campfire', inN: 0, outN: 0, busy: false, crop: 0, stage: 0, wet: false, fert: false, inKind: 0, outKind: 0 };
  return structureSprite(type, L, null);
}

// ---------------------------------------------------------------- builders

const BUILD: Partial<Record<BuildingType, (R: Raster, L: PropLook) => void>> = {
  campfire(R, L) {
    disc(R, 0, 0, 0.005, 0.27, L.lit ? P.ash : P.ash);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      R.sphere(Math.cos(a) * 0.31, Math.sin(a) * 0.31, 0.02, 0.075, i % 3 === 0 ? P.stoneLight : P.stone, (s) => (s.u < 0 ? null : undefined));
    }
    // crossed logs
    stick(R, [-0.2, -0.12, 0.05], [0.18, 0.12, 0.09], 0.045, P.log);
    stick(R, [-0.18, 0.14, 0.06], [0.2, -0.12, 0.1], 0.045, P.bark);
    stick(R, [-0.05, -0.22, 0.05], [0.04, 0.2, 0.1], 0.04, P.log);
    if (L.lit) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.3;
        R.dot(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.08, P.ember, 2, 1, 3, undefined, undefined, undefined, i === 0 ? 5 : 0);
      }
    } else {
      for (let i = 0; i < 4; i++) R.dot(Math.cos(i * 1.7) * 0.1, Math.sin(i * 1.7) * 0.1, 0.06, P.emberDim, 1, 1);
    }
    if (L.inN > 0) {
      // spit: two forked posts and a skewer with the food
      for (const r of [-0.36, 0.36]) {
        stick(R, [0, r, 0], [0, r, 0.5], 0.025, P.woodDark);
        stick(R, [0, r, 0.5], [0.04, r * 0.9, 0.58], 0.015, P.woodDark, true);
        stick(R, [0, r, 0.5], [-0.04, r * 0.9, 0.58], 0.015, P.woodDark, true);
      }
      stick(R, [0, -0.42, 0.52], [0, 0.42, 0.52], 0.018, P.wood);
      if (L.inKind === 1) {
        R.capsule(0, -0.14, 0.5, 0, 0.12, 0.5, 0.05, 0.035, P.fish);
        R.newPart();
        R.tri(0, 0.12, 0.5, 0, 0.2, 0.56, 0, 0.2, 0.44, P.fish);
      } else {
        R.sphere(0, -0.06, 0.5, 0.085, P.meat, (s) => (s.nu > 0.5 ? P.meatFat : undefined));
        R.sphere(0, 0.08, 0.49, 0.07, P.meat);
      }
    }
  },

  bed(R) {
    const f0 = -0.44;
    const f1 = 0.44;
    const r0 = -0.27;
    const r1 = 0.27;
    for (const f of [f0 + 0.04, f1 - 0.04]) for (const r of [r0 + 0.04, r1 - 0.04]) box(R, f - 0.03, f + 0.03, r - 0.03, r + 0.03, 0, 0.12, P.woodDark);
    box(R, f0, f1, r0, r1, 0.08, 0.17, P.wood);
    box(R, f0 + 0.03, f1 - 0.03, r0 + 0.02, r1 - 0.02, 0.17, 0.24, P.cloth);
    // blanket over the foot two thirds, folded edge
    box(R, f0 + 0.3, f1 - 0.02, r0 + 0.005, r1 - 0.005, 0.18, 0.26, P.redBlanket, (s) => (s.f < f0 + 0.36 ? P.pillow : undefined));
    // pillow
    R.capsule(f0 + 0.14, -0.15, 0.28, f0 + 0.14, 0.15, 0.28, 0.055, 0.055, P.pillow);
    // headboard
    box(R, f0 - 0.04, f0 + 0.02, r0, r1, 0, 0.46, P.woodDark, (s) => (s.u > 0.4 ? P.wood : undefined));
  },

  water_filter(R, L) {
    // wooden stand, a cloth-wrapped bucket with layers (sand / gravel / charcoal), a jug under it
    for (const [f, r] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]] as [number, number][]) stick(R, [f, r, 0], [f * 0.7, r * 0.7, 0.86], 0.028, P.wood);
    box(R, -0.22, 0.22, -0.22, 0.22, 0.58, 0.62, P.plank, (s) => (Math.abs(s.f) < 0.15 && Math.abs(s.r) < 0.15 ? null : undefined));
    cyl(R, 0, 0, 0.6, 0.92, 0.16, P.cloth, P.sand, (s) => {
      const t = s.u;
      if (t < 0.68) return P.charcoal;
      if (t < 0.76) return P.gravel;
      if (t < 0.84) return P.sandDark;
      return undefined;
    }, 12, 0.2);
    if (L.inN > 0) disc(R, 0, 0, 0.925, 0.15, P.waterDirty);
    stick(R, [-0.21, 0, 0.88], [0.21, 0, 0.88], 0.012, P.rope);
    // jug
    cyl(R, 0, 0, 0, 0.22, 0.12, P.clay, null, (s) => (s.u > 0.18 ? P.clayDark : undefined), 12, 0.09);
    cylInner(R, 0, 0, 0.05, 0.22, 0.09, P.clayDark);
    if (L.outN > 0) disc(R, 0, 0, 0.08 + L.outN * 0.045, 0.085, P.water);
  },

  charcoal_filter(R, L) {
    // stone footing, a tall clay barrel with charcoal bands, a spigot, a jug
    box(R, -0.36, 0.36, -0.36, 0.36, 0, 0.12, P.stone, (s) => (hn(s.f * 9, s.r * 9, 1) > 0.8 ? P.stoneDark : undefined));
    cyl(R, -0.05, -0.05, 0.12, 0.84, 0.26, P.clayDark, null, (s) => {
      const k = (s.u - 0.12) / 0.72;
      if (Math.abs(k - 0.3) < 0.04 || Math.abs(k - 0.7) < 0.04) return P.metalDark;
      return undefined;
    });
    disc(R, -0.05, -0.05, 0.84, 0.25, L.inN > 0 ? P.waterDirty : P.charcoal);
    cyl(R, -0.05, -0.05, 0.84, 0.9, 0.27, P.metalDark, null);
    // spigot to the front
    stick(R, [0.16, 0.16, 0.3], [0.27, 0.27, 0.28], 0.025, P.copper);
    cyl(R, 0.28, 0.28, 0.12, 0.3, 0.1, P.clay, null, undefined, 12, 0.08);
    cylInner(R, 0.28, 0.28, 0.16, 0.3, 0.08, P.clayDark);
    if (L.outN > 0) disc(R, 0.28, 0.28, 0.17 + L.outN * 0.04, 0.072, P.water);
  },

  rain_collector(R, L) {
    // open barrel with a level gauge and a cloth catcher on two posts
    const r = 0.3;
    cyl(R, 0, 0, 0, 0.62, r, P.plank, null, (s) => {
      if (Math.abs(s.u - 0.12) < 0.025 || Math.abs(s.u - 0.5) < 0.025) return P.metalDark;
      // gauge strip facing the viewer (+f +r)
      if (s.nf + s.nr > 1.25) {
        const lvl = 0.06 + (L.outN / 4) * 0.5;
        if (s.u > 0.05 && s.u < 0.58) return s.u < lvl ? P.water : P.woodDark;
      }
      return hn(s.v * 14, 0, 0) > 0.5 ? P.plankLight : undefined;
    });
    cylInner(R, 0, 0, 0.02, 0.62, r, P.woodDark);
    if (L.outN > 0) disc(R, 0, 0, 0.06 + L.outN * 0.13, r * 0.9, P.water);
    // posts and a tilted cloth catcher over the back half
    for (const s of [-1, 1]) stick(R, [-0.34, s * 0.34, 0], [-0.34, s * 0.34, 0.98], 0.028, P.wood);
    R.quad([-0.38, -0.36, 0.98], [-0.38, 0.36, 0.98], [-0.06, 0.3, 0.72], [-0.06, -0.3, 0.72], P.cloth, (s) => (s.t < 0.08 ? P.clothDark : undefined));
  },

  water_barrel(R) {
    cyl(R, 0, 0, 0, 0.7, 0.3, P.wood, P.plank, (s) => {
      if (Math.abs(s.u - 0.12) < 0.03 || Math.abs(s.u - 0.58) < 0.03) return P.metal;
      return hn(s.v * 16, 0, 0) > 0.55 ? P.woodDark : undefined;
    }, 14, 0.27);
    box(R, -0.12, 0.12, -0.12, 0.12, 0.7, 0.73, P.woodDark);
    // tap and a cup
    stick(R, [0.2, 0.2, 0.18], [0.3, 0.3, 0.17], 0.024, P.copper);
    R.sphere(0.3, 0.3, 0.2, 0.02, P.copper);
    // water drop sign
    R.dot(0.21, 0.21, 0.45, P.water, 3, 4, 3, 0.7, 0.7, 0);
  },

  boiling_pot(R, L) {
    // stones and wood under a hanging pot on a tripod
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      R.sphere(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.02, 0.07, P.stone, (s) => (s.u < 0 ? null : undefined));
    }
    stick(R, [-0.14, -0.08, 0.04], [0.14, 0.08, 0.06], 0.035, P.log);
    stick(R, [-0.12, 0.12, 0.05], [0.12, -0.12, 0.05], 0.035, P.bark);
    if (L.lit) for (let i = 0; i < 5; i++) R.dot(Math.cos(i * 2.1) * 0.09, Math.sin(i * 2.1) * 0.09, 0.08, P.ember, 2, 1, 3, undefined, undefined, undefined, i === 0 ? 4 : 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      stick(R, [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [0, 0, 0.98], 0.022, P.woodDark);
    }
    stick(R, [0, 0, 0.96], [0, 0, 0.62], 0.008, P.metalDark);
    cyl(R, 0, 0, 0.26, 0.56, 0.2, P.metalDark, null, (s) => (s.u > 0.52 ? P.metal : undefined), 14, 0.22);
    cylInner(R, 0, 0, 0.3, 0.56, 0.22, P.metalDark);
    if (L.inN > 0) disc(R, 0, 0, 0.5, 0.2, L.outN > 0 && L.inN === 0 ? P.water : P.waterDirty);
    else if (L.outN > 0) disc(R, 0, 0, 0.5, 0.2, P.water);
    // handle
    stick(R, [0, -0.22, 0.56], [0, 0, 0.66], 0.008, P.metal);
    stick(R, [0, 0.22, 0.56], [0, 0, 0.66], 0.008, P.metal, true);
  },

  purifier(R, L) {
    // stone base, glass tank on a copper ring, pipe into a sealed pure-water flask
    box(R, -0.34, 0.34, -0.34, 0.34, 0, 0.16, P.stoneDark, (s) => (s.u > 0.14 ? P.stone : undefined));
    cyl(R, -0.08, -0.08, 0.16, 0.24, 0.24, P.copper, null);
    cyl(R, -0.08, -0.08, 0.24, 0.84, 0.2, P.glass, null, (s) => {
      const k = (s.u - 0.24) / 0.6;
      if (L.inN > 0 && k < 0.55) return k < 0.18 ? P.charcoal : P.waterDirty;
      return hn(s.v * 10, s.u * 20, 3) > 0.92 ? P.white : undefined;
    });
    cyl(R, -0.08, -0.08, 0.84, 0.92, 0.22, P.copper, P.copper);
    R.sphere(-0.08, -0.08, 0.96, 0.05, P.copper);
    // pipe and flask
    stick(R, [0.08, 0.08, 0.6], [0.24, 0.24, 0.6], 0.025, P.copper);
    stick(R, [0.24, 0.24, 0.6], [0.24, 0.24, 0.36], 0.025, P.copper, true);
    cyl(R, 0.24, 0.24, 0.16, 0.34, 0.1, P.glass, null, (s) => (L.outN > 0 && s.u < 0.18 + L.outN * 0.05 ? P.waterPure : undefined), 12, 0.07);
    // status light
    R.dot(0.14, 0.14, 0.1, L.busy ? P.cyan : P.stoneLight, 2, 2, 3, 0.7, 0.7, 0, L.busy ? 4 : 0);
  },

  well(R, L) {
    const rad = 0.4;
    cyl(R, 0, 0, 0, 0.36, rad, P.stone, null, (s) => {
      const row = Math.floor(s.u / 0.09);
      const col = Math.floor(s.v * 12 + (row % 2) * 0.5);
      if (Math.abs(s.u - row * 0.09) < 0.012) return P.stoneDark;
      return hn(col, row, 7) > 0.65 ? P.stoneLight : undefined;
    });
    cylInner(R, 0, 0, 0.0, 0.36, rad, P.stoneDark);
    disc(R, 0, 0, 0.1, rad * 0.88, P.waterDeep);
    cyl(R, 0, 0, 0.36, 0.42, rad + 0.03, P.stoneLight, null);
    // posts, crank and a small gable roof
    for (const s of [-1, 1]) stick(R, [0, s * 0.4, 0.36], [0, s * 0.4, 1.18], 0.03, P.wood);
    stick(R, [0, -0.44, 0.92], [0, 0.44, 0.92], 0.03, P.woodDark);
    stick(R, [0, 0.44, 0.92], [0.1, 0.5, 0.86], 0.015, P.metalDark);
    stick(R, [0, 0, 0.9], [0, 0, 0.6], 0.006, P.rope);
    cyl(R, 0, 0, 0.48, 0.62, 0.075, P.wood, null, (s) => (Math.abs(s.u - 0.58) < 0.015 ? P.metalDark : undefined), 10);
    if (L.outN > 0) disc(R, 0, 0, 0.6, 0.068, P.water);
    const roofM = P.redBlanket;
    R.quad([-0.34, -0.52, 1.08], [-0.34, 0.52, 1.08], [0, 0.52, 1.34], [0, -0.52, 1.34], roofM, (s) => (Math.floor(s.t * 6) % 2 ? mat('#9a3a36') : undefined));
    R.quad([0.34, -0.52, 1.08], [0.34, 0.52, 1.08], [0, 0.52, 1.34], [0, -0.52, 1.34], roofM, (s) => (Math.floor(s.t * 6) % 2 ? mat('#9a3a36') : undefined));
    // level marks: up to four stones lit on the rim
    for (let i = 0; i < 4; i++) R.dot(Math.cos(0.5 + i * 0.25) * (rad + 0.03), Math.sin(0.5 + i * 0.25) * (rad + 0.03), 0.43, i < L.outN ? P.water : P.stoneDark, 2, 1, 3);
  },

  food_dryer(R, L) {
    // two A-frames and two poles; strips hang from the front pole (raw: red; dried: brown)
    for (const r of [-0.4, 0.4]) {
      stick(R, [-0.3, r, 0], [0, r, 0.95], 0.025, P.wood);
      stick(R, [0.3, r, 0], [0, r, 0.95], 0.025, P.wood, true);
      stick(R, [-0.18, r, 0.4], [0.18, r, 0.4], 0.015, P.woodDark);
    }
    stick(R, [0, -0.46, 0.92], [0, 0.46, 0.92], 0.022, P.woodDark);
    stick(R, [0.12, -0.42, 0.62], [0.12, 0.42, 0.62], 0.018, P.wood);
    const strips: { m: Mat; fish: boolean }[] = [];
    const rawM = L.inKind === 1 ? P.fish : P.meat;
    const outM = L.outKind === 1 ? P.smoked : P.dried;
    for (let i = 0; i < L.inN * 2; i++) strips.push({ m: rawM, fish: L.inKind === 1 });
    for (let i = 0; i < L.outN * 2; i++) strips.push({ m: outM, fish: L.outKind === 1 });
    const n = Math.min(10, strips.length);
    for (let i = 0; i < n; i++) {
      const top = i % 2 === 0;
      const r = -0.34 + (Math.floor(i / 2) + (top ? 0 : 0.5)) * 0.15;
      const f = top ? 0 : 0.12;
      const u = top ? 0.9 : 0.6;
      const len = strips[i].fish ? 0.2 : 0.26;
      box(R, f - 0.012, f + 0.012, r - 0.035, r + 0.035, u - len, u, strips[i].m, (s) => (s.u < u - len + 0.03 ? mat('#5a2a1c') : undefined));
    }
  },

  farm_plot(R, L) {
    const soil = L.wet ? P.soilWet : P.soilDry;
    const furrowDark = L.wet ? mat('#2e1e12') : mat('#6e5236');
    // wooden border and the soil bed with furrows along world x
    box(R, -0.46, 0.46, -0.46, 0.46, 0, 0.08, P.wood, (s) => (s.nu > 0.5 ? undefined : P.woodDark));
    box(R, -0.42, 0.42, -0.42, 0.42, 0.06, 0.1, soil, (s) => {
      if (s.nu < 0.5) return undefined;
      const k = (((s.r + 0.42) / 0.84) * 3) % 1;
      if (k < 0.16) return furrowDark;
      if (L.fert && hn(s.f * 40, s.r * 40, 9) > 0.93) return P.white;
      return hn(s.f * 30, s.r * 30, 2) > 0.9 ? furrowDark : undefined;
    });
    if (L.crop <= 0) return;
    const crop = CROPS[L.crop - 1];
    const u0 = 0.1;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const f = -0.28 + col * 0.28;
        const r = -0.28 + row * 0.28;
        plant(R, crop.out, L.stage, f, r, u0, row * 3 + col);
      }
    }
  },

  compost_bin(R, L) {
    // slatted wooden box, contents at a level, a lid leaning on the back
    const h = 0.5;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const u = 0.04 + i * 0.12;
        box(R, -0.36, 0.36, s * 0.36 - 0.025, s * 0.36 + 0.025, u, u + 0.09, i % 2 ? P.plank : P.wood);
        box(R, s * 0.36 - 0.025, s * 0.36 + 0.025, -0.36, 0.36, u, u + 0.09, i % 2 ? P.wood : P.plank);
      }
    }
    for (const f of [-0.37, 0.37]) for (const r of [-0.37, 0.37]) box(R, f - 0.03, f + 0.03, r - 0.03, r + 0.03, 0, h + 0.04, P.woodDark);
    const lvl = 0.06 + (L.inN + (L.outN ? 1 : 0)) * 0.11;
    box(R, -0.33, 0.33, -0.33, 0.33, 0, lvl, P.compost, (s) => (s.nu > 0.5 && hn(s.f * 30, s.r * 30, 4) > 0.86 ? (L.outN ? P.leafDark : P.soilDry) : undefined));
    R.quad([-0.42, -0.36, 0.55], [-0.42, 0.36, 0.55], [-0.5, 0.36, 0.0], [-0.5, -0.36, 0.0], P.plank, (s) => (Math.floor(s.t * 5) % 2 ? P.wood : undefined));
  },

  fridge(R, L) {
    // a tall white-blue cabinet with two doors, a metal handle on each and a frosty cyan light (dark without power)
    box(R, -0.3, 0.3, -0.28, 0.28, 0, 0.98, mat('#dfe7ee'), (s) => {
      if (s.u < 0.04) return P.metalDark;
      if (Math.abs(s.u - 0.62) < 0.015) return P.metalDark; // door gap
      return undefined;
    });
    box(R, -0.31, 0.31, -0.29, 0.29, 0.98, 1.02, mat('#c8d4de'));
    for (const u of [0.72, 0.4]) stick(R, [0.31, 0.18, u], [0.31, 0.18, u + 0.16], 0.016, P.metal);
    R.dot(0.31, -0.16, 0.86, L.busy ? P.cyan : P.metalDark, 2, 2, 2, 0.6, 0.9, 1);
  },

  // ---- Preservation and electricity (agent S, fix round 2026-12-18)
  clay_jar(R) {
    // a round clay jar with a narrow neck, a wooden lid and a rope tie
    R.sphere(0, 0, 0.22, 0.24, P.clay, (s) => (s.u < 0 ? null : Math.abs(s.u - 0.3) < 0.02 ? P.clayDark : undefined));
    cyl(R, 0, 0, 0.4, 0.5, 0.11, P.clay, null, undefined, 12, 0.12);
    disc(R, 0, 0, 0.5, 0.13, P.plank);
    cyl(R, 0, 0, 0.42, 0.45, 0.125, P.rope, null, undefined, 12);
  },

  insulated_box(R) {
    // a wooden crate lined with straw and cloth, a thick lid, blue frost marks
    box(R, -0.34, 0.34, -0.26, 0.26, 0, 0.46, P.plank, (s) => {
      if (s.u < 0.04 || Math.abs(s.u - 0.23) < 0.02) return P.woodDark;
      if (s.nu < 0.5 && hn(s.f * 40, s.r * 40, s.u * 40) > 0.93) return P.glass;
      return undefined;
    });
    box(R, -0.36, 0.36, -0.28, 0.28, 0.46, 0.54, P.cloth, (s) => (hn(s.f * 30, s.r * 30, 3) > 0.8 ? P.clothDark : undefined));
    stick(R, [0.36, -0.1, 0.36], [0.36, 0.1, 0.36], 0.018, P.metal);
  },

  generator(R, L) {
    // a metal engine block on skids, a fuel tank on top, an exhaust pipe and a status light
    box(R, -0.38, 0.38, -0.24, 0.24, 0, 0.06, P.metalDark);
    box(R, -0.32, 0.3, -0.2, 0.2, 0.06, 0.48, mat('#c8a030'), (s) => (Math.abs(s.u - 0.27) < 0.02 ? P.metalDark : undefined));
    box(R, -0.24, 0.12, -0.15, 0.15, 0.48, 0.62, mat('#b03a2a'));
    stick(R, [0.22, 0.12, 0.48], [0.22, 0.12, 0.78], 0.03, P.metalDark);
    for (let i = 0; i < 4; i++) box(R, 0.3, 0.32, -0.15 + i * 0.09, -0.11 + i * 0.09, 0.12, 0.42, P.metal);
    R.dot(0.3, -0.18, 0.4, L.busy ? P.ember : P.emberDim, 2, 2, 2, 0.6, 0.9, 1);
  },

  solar_panel(R) {
    // a tilted dark-blue panel on a metal stand, cell grid lines
    stick(R, [0, 0, 0], [0, 0, 0.4], 0.03, P.metal);
    stick(R, [-0.2, 0, 0], [0.2, 0, 0], 0.025, P.metalDark);
    const blue = mat('#2a4a8a', { shiny: true });
    R.quad([-0.4, -0.34, 0.3], [-0.4, 0.34, 0.3], [0.3, 0.34, 0.62], [0.3, -0.34, 0.62], blue, (s) => (Math.abs(((s.t ?? 0) * 4) % 1) < 0.06 ? P.metal : undefined));
    R.quad([-0.4, -0.34, 0.28], [0.3, -0.34, 0.6], [0.3, 0.34, 0.6], [-0.4, 0.34, 0.28], P.metalDark);
  },

  battery(R, L) {
    // a squat dark box with two terminals and a charge gauge (green bars by charge)
    box(R, -0.26, 0.26, -0.2, 0.2, 0, 0.4, mat('#2e3a34'), (s) => (s.u < 0.04 ? P.metalDark : undefined));
    for (const r of [-0.1, 0.1]) cyl(R, 0.0, r, 0.4, 0.47, 0.04, r < 0 ? P.red : P.metal, r < 0 ? P.red : P.metal, undefined, 8);
    for (let i = 0; i < 3; i++) box(R, 0.26, 0.27, -0.12 + i * 0.09, -0.05 + i * 0.09, 0.14, 0.3, i < L.outN ? P.leafLight : P.metalDark);
  },

  medical_station(R) {
    // a white cabinet with red crosses, a first-aid box on top and herbs drying on a hook
    box(R, -0.34, 0.34, -0.3, 0.3, 0, 0.66, P.white, (s) => {
      if (s.u < 0.04) return P.stoneDark;
      // cross on the +f and +r faces
      if (s.nf > 0.5) {
        const a = Math.abs(s.r);
        const b = Math.abs(s.u - 0.36);
        if ((a < 0.05 && b < 0.15) || (a < 0.15 && b < 0.05)) return P.red;
      }
      if (s.nr > 0.5) {
        const a = Math.abs(s.f);
        const b = Math.abs(s.u - 0.36);
        if ((a < 0.05 && b < 0.15) || (a < 0.15 && b < 0.05)) return P.red;
      }
      return undefined;
    });
    box(R, -0.36, 0.36, -0.32, 0.32, 0.66, 0.7, mat('#c8d0d8'));
    box(R, -0.12, 0.16, -0.18, 0.12, 0.7, 0.84, P.red, (s) => {
      if (s.nu > 0.5) {
        const a = Math.abs(s.f - 0.02);
        const b = Math.abs(s.r + 0.03);
        if ((a < 0.025 && b < 0.08) || (a < 0.08 && b < 0.025)) return P.white;
      }
      return undefined;
    });
    // herb bundle hanging on the side
    stick(R, [-0.2, 0.3, 0.6], [-0.2, 0.38, 0.6], 0.01, P.metalDark);
    R.capsule(-0.2, 0.38, 0.56, -0.2, 0.4, 0.4, 0.035, 0.06, P.leaf, (s) => (hn(s.f * 50, s.u * 50, 1) > 0.7 ? P.leafLight : undefined));
  },
};

/** A crop plant at (f, r) on the soil top u0. stage 0 sprout, 1 growing, 2 ripe. */
function plant(R: Raster, out: ItemId, stage: number, f: number, r: number, u0: number, i: number): void {
  const j = (i * 0.37) % 1;
  if (stage === 0) {
    stick(R, [f, r, u0], [f, r, u0 + 0.05], 0.008, P.leafDark);
    R.sphere(f + 0.025, r, u0 + 0.06, 0.02, P.leafLight);
    R.sphere(f - 0.025, r, u0 + 0.06, 0.02, P.leaf, undefined, true);
    return;
  }
  const big = stage === 2;
  if (out === 'carrot') {
    const h = big ? 0.22 : 0.14;
    for (let k = 0; k < 4; k++) {
      const a = k * 1.6 + j * 3;
      stick(R, [f, r, u0], [f + Math.cos(a) * 0.05, r + Math.sin(a) * 0.05, u0 + h], 0.01, k % 2 ? P.leaf : P.leafLight);
      R.sphere(f + Math.cos(a) * 0.055, r + Math.sin(a) * 0.055, u0 + h, 0.025, P.leafLight, undefined, true);
    }
    if (big) R.sphere(f, r, u0 - 0.01, 0.06, P.carrot, (s) => (s.u < u0 - 0.005 ? null : undefined));
  } else if (out === 'potato') {
    const rad = big ? 0.1 : 0.07;
    R.sphere(f, r, u0 + rad * 0.8, rad, P.leaf, (s) => (hn(s.f * 60, s.r * 60, s.u * 60) > 0.6 ? P.leafDark : s.nu > 0.6 ? P.leafLight : undefined));
    if (big) for (let k = 0; k < 3; k++) R.dot(f + Math.cos(k * 2.1) * rad * 0.6, r + Math.sin(k * 2.1) * rad * 0.6, u0 + rad * 1.6, P.potatoFlower, 2, 2, 3);
  } else {
    // herb
    const h = big ? 0.2 : 0.13;
    for (let k = 0; k < 5; k++) {
      const a = k * 1.25 + j * 2;
      stick(R, [f, r, u0], [f + Math.cos(a) * 0.06, r + Math.sin(a) * 0.06, u0 + h * (0.7 + 0.3 * ((k + i) % 2))], 0.011, k % 2 ? P.leafDark : P.leaf);
    }
    if (big) for (let k = 0; k < 3; k++) R.dot(f + Math.cos(k * 2.1 + j) * 0.05, r + Math.sin(k * 2.1 + j) * 0.05, u0 + h + 0.01, k === 1 ? P.herbFlowerW : P.herbFlower, 2, 2, 3);
  }
}

// ---------------------------------------------------------------- resource nodes (survival kinds)

/** Node kinds drawn by this module. */
export function isPixelNode(kind: NodeKind): boolean {
  return kind === 'herb' || kind === 'mushroom' || kind === 'clay' || kind === 'sand';
}

const NODE_INDEX: Partial<Record<NodeKind, number>> = { herb: 0, mushroom: 1, clay: 2, sand: 3 };

/**
 * Sprite of a survival node: 3 variants by the tile hash, and a smaller look once it is more than half gathered.
 */
export function pixelNodeSprite(n: NodeState, hash: number): PixelSprite {
  const v = Math.floor(hash * 3) % 3;
  const half = n.hp < n.maxHp * 0.5 ? 1 : 0;
  const key = keys.reset().add(31, 5).add(NODE_INDEX[n.kind] ?? 0, 2).add(v, 2).add(half, 1).key;
  const hit = cache.lookup(key);
  if (hit) return hit;
  cache.allowBuild(true);
  const R = RASTER;
  R.begin(BW, BH, BAX, BAY, FACING, PROP_K, 0);
  const rnd = seeded(v * 977 + (NODE_INDEX[n.kind] ?? 0) * 131 + 7);
  const k = half ? 0.65 : 1;
  switch (n.kind) {
    case 'herb':
      herbNode(R, rnd, k);
      break;
    case 'mushroom':
      mushroomNode(R, rnd, k, v);
      break;
    case 'clay':
      clayNode(R, rnd, k);
      break;
    case 'sand':
      sandNode(R, rnd, k);
      break;
  }
  const sp = R.finish(0, 1.6);
  cache.store(key, sp);
  return sp;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function herbNode(R: Raster, rnd: () => number, k: number): void {
  const tufts = Math.round(4 * k) + 1;
  for (let t = 0; t < tufts; t++) {
    const cf = (rnd() - 0.5) * 0.5 * k;
    const cr = (rnd() - 0.5) * 0.5 * k;
    const h = (0.18 + rnd() * 0.12) * (0.6 + 0.4 * k);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + rnd();
      const lean = 0.06 + rnd() * 0.05;
      stick(R, [cf, cr, 0], [cf + Math.cos(a) * lean, cr + Math.sin(a) * lean, h * (0.7 + rnd() * 0.3)], 0.012, i % 3 === 0 ? P.leafLight : i % 3 === 1 ? P.leaf : P.leafDark);
    }
    const flower = t % 2 ? P.herbFlowerW : P.herbFlower;
    for (let i = 0; i < 2; i++) {
      const a = rnd() * 6.28;
      R.dot(cf + Math.cos(a) * 0.05, cr + Math.sin(a) * 0.05, h + 0.02, flower, 2, 2, 3);
    }
  }
}

function mushroomNode(R: Raster, rnd: () => number, k: number, v: number): void {
  const n = Math.max(1, Math.round(3 * k));
  const capM = v === 2 ? P.mushCapBrown : P.mushCap;
  for (let i = 0; i < n; i++) {
    const a = i * 2.2 + rnd();
    const d = i === 0 ? 0 : 0.18 + rnd() * 0.08;
    const f = Math.cos(a) * d;
    const r = Math.sin(a) * d;
    const sz = (i === 0 ? 1 : 0.7) * (0.8 + 0.2 * k);
    const h = 0.16 * sz;
    R.capsule(f, r, 0, f, r, h, 0.035 * sz, 0.03 * sz, P.mushStem);
    const capR = 0.1 * sz;
    R.sphere(f, r, h, capR, capM, (s) => {
      if (s.u < h - 0.005) return null;
      if (capM === P.mushCap && hn(s.f * 70, s.r * 70, s.u * 70) > 0.82) return P.mushDot;
      return undefined;
    });
  }
}

function clayNode(R: Raster, rnd: () => number, k: number): void {
  mound(R, 0, 0, 0.34 * k, 0.2 * k, P.clayNode, (s) => (s.nu > 0.75 ? P.clayNodeWet : hn(s.f * 30, s.r * 30, s.u * 30) > 0.88 ? P.clayDark : undefined));
  for (let i = 0; i < 3; i++) {
    const a = rnd() * 6.28;
    mound(R, Math.cos(a) * 0.28 * k, Math.sin(a) * 0.28 * k, 0.12 * k, 0.06, i ? P.clayNode : P.clayDark);
  }
  // a wet puddle shine
  R.dot(-0.05, -0.08, 0.14 * k, P.water, 2, 1, 4);
}

function sandNode(R: Raster, rnd: () => number, k: number): void {
  mound(R, 0, 0, 0.36 * k, 0.24 * k, P.sand, (s) => (s.nu < 0.35 ? P.sandDark : hn(s.f * 40, s.r * 40, s.u * 40) > 0.9 ? P.sandDark : undefined));
  for (let i = 0; i < 4; i++) {
    const a = rnd() * 6.28;
    R.sphere(Math.cos(a) * 0.3 * k, Math.sin(a) * 0.3 * k, 0.015, 0.03, P.pebble, (s) => (s.u < 0 ? null : undefined));
  }
}

/** Sprite height above the foot, in sprite px (labels): the top of the cropped sprite. */
export function spriteTopPx(sp: PixelSprite): number {
  return sp.oy;
}
