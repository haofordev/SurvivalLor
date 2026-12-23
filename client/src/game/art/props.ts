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
import type { BuildingState, BuildingType, FixtureKind, ItemId, NodeKind, NodeState } from '../../../../shared/index';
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
  /** Forge: picture 0..4 by building level (forgeStage). */
  art: number;
}

const LOOK: PropLook = { lit: false, inN: 0, outN: 0, busy: false, crop: 0, stage: 0, wet: false, fert: false, inKind: 0, outKind: 0, art: 0 };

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
  L.art = b.type === 'forge' ? forgeStage(b.lvl ?? 1) : 0;
  return L;
}

/** Which picture a forge of this level has: level 1–3, 4–5, 6, 7–8, 9–10. */
function forgeStage(lvl: number): number {
  return lvl >= 9 ? 4 : lvl >= 7 ? 3 : lvl >= 6 ? 2 : lvl >= 4 ? 1 : 0;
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
  'fridge',
  // Agent S, fix round 2026-12-18: preservation and electricity.
  'clay_jar',
  'insulated_box',
  'generator',
  'solar_panel',
  'battery',
  // The crafting buildings (stations.ts).
  'workbench',
  'forge',
  'carpenter_shop',
  'tailor_shop',
  'alchemy_lab',
  'cook_station',
  'enchant_table',
  'jewel_bench',
  'summon_altar',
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
    case 'forge':
      keys.add(L.art, 3);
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
  const sp = R.finish(0, 1.6, true);
  cache.store(key, sp);
  return sp;
}

/** Plain sprite for a type (placement ghost, previews): the empty / idle look. */
export function structureIdle(type: BuildingType, lvl = 1): PixelSprite | null {
  const L: PropLook = { lit: type === 'campfire', inN: 0, outN: 0, busy: false, crop: 0, stage: 0, wet: false, fert: false, inKind: 0, outKind: 0, art: type === 'forge' ? forgeStage(lvl) : 0 };
  return structureSprite(type, L, null);
}

const iconUrls = new Map<string, string | null>();
/** Picture of a crafting building at a level, for panels (null = no canvas export). */
export function stationIconUrl(type: BuildingType, lvl: number): string | null {
  const key = type === 'forge' ? `forge${forgeStage(lvl)}` : type;
  let u = iconUrls.get(key);
  if (u === undefined) {
    const c = structureIdle(type, lvl)?.c;
    u = c instanceof HTMLCanvasElement ? c.toDataURL() : null;
    iconUrls.set(key, u);
  }
  return u;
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

  workbench(R) {
    // a heavy plank table: vise at the front corner, a saw, a mallet and a tool rail at the back
    for (const [f, r] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(R, f - 0.05, f + 0.05, r - 0.05, r + 0.05, 0, 0.4, P.woodDark);
    box(R, -0.34, 0.34, -0.34, 0.34, 0.12, 0.16, P.woodDark);
    box(R, -0.2, 0.08, 0.0, 0.26, 0.16, 0.3, P.plankLight, (s) => (Math.abs(s.u - 0.23) < 0.02 ? P.woodDark : undefined));
    box(R, -0.44, 0.44, -0.44, 0.44, 0.4, 0.5, P.plank, (s) => (s.nu > 0.5 ? (Math.abs((((s.r + 0.44) * 4) % 1) - 0.5) > 0.44 ? P.wood : undefined) : s.u < 0.43 ? P.woodDark : undefined));
    box(R, -0.44, -0.38, -0.44, 0.44, 0.5, 0.86, P.wood, (s) => (s.u > 0.8 ? P.plankLight : undefined));
    stick(R, [-0.35, -0.3, 0.56], [-0.35, -0.3, 0.74], 0.02, P.metal);
    stick(R, [-0.35, -0.16, 0.56], [-0.35, -0.16, 0.68], 0.018, P.plankLight);
    R.sphere(-0.34, -0.16, 0.74, 0.045, P.metalDark);
    stick(R, [-0.35, 0.02, 0.58], [-0.35, 0.02, 0.76], 0.014, P.copper);
    // saw on the table
    R.quad([-0.22, 0.02, 0.515], [-0.12, 0.02, 0.515], [-0.06, 0.36, 0.515], [-0.22, 0.36, 0.515], P.metal);
    stick(R, [-0.17, -0.04, 0.53], [-0.17, -0.12, 0.53], 0.035, P.woodDark);
    // mallet
    stick(R, [0.1, -0.28, 0.53], [0.18, -0.02, 0.53], 0.018, P.woodDark);
    R.capsule(0.03, -0.27, 0.55, 0.18, -0.32, 0.55, 0.05, 0.05, P.log);
    // vise
    box(R, 0.26, 0.46, 0.14, 0.34, 0.5, 0.56, P.metalDark);
    box(R, 0.28, 0.33, 0.14, 0.34, 0.56, 0.66, P.metal);
    box(R, 0.4, 0.45, 0.14, 0.34, 0.56, 0.66, P.metal);
    stick(R, [0.45, 0.24, 0.58], [0.54, 0.24, 0.58], 0.016, P.metalDark);
  },

  forge(R, L) {
    FORGES[L.art](R);
  },

  carpenter_shop(R) {
    // tool rack at the back with a bow and a saw, a log on two trestles being cut, a stack of planks and chips
    for (const r of [-0.42, 0.36]) box(R, -0.45, -0.38, r - 0.04, r + 0.04, 0, 1.02, P.woodDark);
    box(R, -0.43, -0.39, -0.46, 0.4, 0.42, 0.96, P.plank, (s) => (Math.abs((((s.u - 0.42) * 5.6) % 1) - 0.5) > 0.43 ? P.wood : undefined));
    box(R, -0.47, -0.34, -0.5, 0.44, 1.0, 1.06, P.wood);
    // bow on the rack
    let a: V3 = [-0.36, -0.36, 0.52];
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const b: V3 = [-0.36, -0.36 + Math.sin(t * Math.PI) * 0.17, 0.52 + t * 0.4];
      stick(R, a, b, 0.022, P.woodDark, i > 1);
      a = b;
    }
    stick(R, [-0.36, -0.36, 0.52], [-0.36, -0.36, 0.92], 0.008, P.pillow);
    // hand saw on the rack
    R.newPart();
    R.quad([-0.375, 0.02, 0.84], [-0.375, 0.3, 0.76], [-0.375, 0.3, 0.7], [-0.375, 0.02, 0.62], P.metal);
    box(R, -0.38, -0.35, -0.07, 0.03, 0.62, 0.84, P.redBlanket);
    // trestles and the log
    for (const r of [-0.22, 0.26]) {
      stick(R, [-0.1, r, 0], [0.22, r, 0.42], 0.03, P.woodDark);
      stick(R, [0.22, r, 0], [-0.1, r, 0.42], 0.03, P.wood);
    }
    R.capsule(0.06, -0.38, 0.4, 0.06, 0.4, 0.4, 0.1, 0.1, P.log, (s) => (s.r > 0.36 ? (Math.hypot(s.f - 0.06, s.u - 0.4) < 0.045 ? P.plank : P.plankLight) : hn(s.f * 20, s.r * 9, s.u * 20) > 0.8 ? P.bark : undefined));
    // frame saw in the cut
    box(R, -0.12, 0.26, 0.03, 0.045, 0.42, 0.56, P.metal, (s) => (s.u > 0.52 ? P.metalDark : undefined));
    stick(R, [0.28, 0.04, 0.42], [0.28, 0.04, 0.66], 0.028, P.redBlanket);
    // planks and chips
    for (let i = 0; i < 3; i++) box(R, 0.28, 0.44, -0.44, 0.1, 0.005 + i * 0.055, 0.05 + i * 0.055, i % 2 ? P.plankLight : P.plank);
    for (let i = 0; i < 6; i++) R.dot(0.3 + Math.sin(i * 2.1) * 0.12, 0.3 + Math.cos(i * 1.7) * 0.1, 0.02, P.plankLight, 1, 1);
  },

  tailor_shop(R) {
    // a dress form with a rose coat, a cutting table with cloth bolts, scissors and thread
    box(R, -0.44, 0.02, -0.44, 0.42, 0.36, 0.43, P.plank, (s) => (s.u < 0.38 ? P.woodDark : undefined));
    for (const [f, r] of [[-0.4, -0.4], [-0.02, -0.4], [-0.4, 0.38], [-0.02, 0.38]]) box(R, f - 0.03, f + 0.03, r - 0.03, r + 0.03, 0, 0.36, P.woodDark);
    // bolts of cloth lying at the back, one unrolled over the front edge
    const bolts: [number, number, Mat][] = [[-0.34, 0.5, C_ROSE], [-0.2, 0.5, C_TEAL], [-0.27, 0.62, C_CREAM]];
    for (const [f, u, m] of bolts) R.capsule(f, -0.3, u, f, 0.2, u, 0.072, 0.072, m, (s) => (s.r > 0.18 && Math.hypot(s.f - f, s.u - u) < 0.03 ? P.plankLight : undefined));
    R.newPart();
    box(R, -0.12, 0.035, 0.0, 0.3, 0.2, 0.445, C_TEAL, (s) => (s.u < 0.24 ? C_CREAM : undefined));
    // scissors
    stick(R, [-0.06, 0.08, 0.465], [-0.02, 0.22, 0.465], 0.014, P.metal);
    stick(R, [-0.02, 0.08, 0.465], [-0.06, 0.22, 0.465], 0.014, P.metal, true);
    R.sphere(-0.07, 0.05, 0.465, 0.025, P.red);
    R.sphere(-0.01, 0.05, 0.465, 0.025, P.red);
    // thread spools
    for (const [r, m] of [[-0.36, P.red], [-0.27, S_GOLD]] as [number, Mat][]) cyl(R, -0.05, r, 0.43, 0.53, 0.035, m, P.plankLight, (s) => (s.u < 0.445 || s.u > 0.515 ? P.plankLight : undefined), 10);
    // dress form
    cyl(R, 0.3, 0.0, 0, 0.04, 0.14, P.woodDark, P.wood, undefined, 12);
    stick(R, [0.3, 0, 0.04], [0.3, 0, 0.4], 0.024, P.metalDark);
    cyl(R, 0.3, 0, 0.3, 0.6, 0.2, C_ROSE, null, (s) => (s.u < 0.35 ? S_GOLD : s.f > 0.3 && Math.abs(s.r - (s.f - 0.3)) < 0.02 ? C_CREAM : undefined), 14, 0.105);
    cyl(R, 0.3, 0, 0.6, 0.64, 0.115, S_LEATHER, null, undefined, 14);
    cyl(R, 0.3, 0, 0.64, 0.84, 0.105, C_ROSE, C_ROSE, (s) => (s.f > 0.3 && Math.abs(s.r - (s.f - 0.3)) < 0.018 ? C_CREAM : undefined), 14, 0.15);
    R.sphere(0.3, 0, 0.82, 0.145, C_ROSE, (s) => (s.u < 0.82 ? null : undefined));
    cyl(R, 0.3, 0, 0.92, 1.02, 0.045, P.pillow, P.woodDark, undefined, 10);
    R.sphere(0.3, 0, 1.04, 0.04, P.wood);
  },

  alchemy_lab(R) {
    // a bench with a copper still over a small burner, bubbling flasks in three colors and a shelf of bottles
    box(R, -0.44, 0.3, -0.44, 0.44, 0.34, 0.42, P.wood, (s) => (s.nu > 0.5 && Math.abs((((s.r + 0.44) * 4) % 1) - 0.5) > 0.44 ? P.woodDark : undefined));
    for (const [f, r] of [[-0.4, -0.4], [0.26, -0.4], [-0.4, 0.4], [0.26, 0.4]]) box(R, f - 0.04, f + 0.04, r - 0.04, r + 0.04, 0, 0.34, P.woodDark);
    // shelf with bottles
    for (const r of [-0.4, 0.4]) box(R, -0.44, -0.38, r - 0.03, r + 0.03, 0.42, 1.02, P.woodDark);
    box(R, -0.46, -0.3, -0.44, 0.44, 0.78, 0.82, P.plank);
    box(R, -0.46, -0.34, -0.44, 0.44, 1.02, 1.07, P.wood);
    const tints = [C_GREEN, C_VIOLET, P.waterPure, P.red, S_GOLD];
    for (let i = 0; i < 5; i++) {
      const r = -0.32 + i * 0.16;
      cyl(R, -0.38, r, 0.82, 0.92, 0.045, tints[i], tints[i], undefined, 8);
      cyl(R, -0.38, r, 0.92, 0.97, 0.018, P.glass, P.plankLight, undefined, 6);
    }
    // copper still, burner and spout
    cyl(R, -0.1, -0.22, 0.42, 0.5, 0.09, P.metalDark, P.ember, undefined, 10);
    R.glowAt(-0.02, -0.16, 0.48, 6, P.ember);
    R.sphere(-0.1, -0.22, 0.62, 0.15, P.copper);
    cyl(R, -0.1, -0.22, 0.72, 0.84, 0.06, P.copper, P.copper, undefined, 10, 0.045);
    stick(R, [-0.1, -0.22, 0.85], [0.02, 0.02, 0.8], 0.024, P.copper);
    stick(R, [0.02, 0.02, 0.8], [0.06, 0.1, 0.62], 0.02, P.copper, true);
    // round flask under the spout, a tall one, a small one
    R.sphere(0.08, 0.13, 0.53, 0.11, P.glass, (s) => (s.u < 0.56 ? C_GREEN : undefined));
    cyl(R, 0.08, 0.13, 0.62, 0.7, 0.032, P.glass, null, undefined, 8);
    R.glowAt(0.12, 0.17, 0.52, 7, C_GREEN);
    cyl(R, 0.06, 0.34, 0.42, 0.6, 0.085, C_VIOLET, null, undefined, 12, 0.025);
    cyl(R, 0.06, 0.34, 0.6, 0.68, 0.025, P.glass, P.plankLight, undefined, 8);
    // herbs on the table, a sack on the ground
    R.capsule(0.16, -0.3, 0.44, 0.22, -0.12, 0.44, 0.035, 0.02, P.leaf, (s) => (hn(s.f * 40, s.r * 40, 2) > 0.6 ? P.leafLight : undefined));
    R.capsule(0.4, 0.1, 0.08, 0.4, 0.1, 0.16, 0.11, 0.06, P.clothDark);
    R.sphere(0.4, 0.1, 0.23, 0.06, P.herbFlower);
  },

  cook_station(R) {
    // a clay-brick range: fire below, a big pot of stew and a pan with an egg on top, a chopping board with a carrot
    box(R, -0.46, 0.24, -0.46, 0.46, 0, 0.42, C_BRICK, (s) => {
      const m = mouth(s, -0.14, 0.14, F_HOT, F_FIRE);
      return m === undefined ? masonry(s, 10, P.clothDark, C_BRICKD) : m;
    });
    R.glowAt(0.25, -0.14, 0.18, 9, F_FIRE);
    box(R, -0.48, 0.28, -0.48, 0.48, 0.42, 0.48, P.stoneLight);
    // back wall with hanging ladle and spatula
    box(R, -0.46, -0.38, -0.46, 0.46, 0.48, 0.86, C_BRICK, (s) => masonry(s, 10, P.clothDark, C_BRICKD));
    box(R, -0.48, -0.36, -0.48, 0.48, 0.86, 0.91, P.wood);
    stick(R, [-0.35, 0.3, 0.6], [-0.35, 0.3, 0.8], 0.014, P.metal);
    R.sphere(-0.35, 0.3, 0.59, 0.045, P.metal);
    stick(R, [-0.35, 0.16, 0.66], [-0.35, 0.16, 0.8], 0.014, P.plankLight);
    box(R, -0.36, -0.34, 0.12, 0.2, 0.56, 0.66, P.metalDark);
    // stew pot
    cyl(R, -0.08, -0.18, 0.48, 0.74, 0.18, P.metalDark, null, (s) => (s.u > 0.7 ? P.metal : undefined), 16, 0.21);
    disc(R, -0.08, -0.18, 0.71, 0.19, C_STEW);
    R.sphere(-0.14, -0.22, 0.71, 0.04, P.carrot);
    R.sphere(-0.03, -0.12, 0.71, 0.04, P.leafLight);
    R.sphere(-0.02, -0.25, 0.71, 0.035, P.pillow);
    stick(R, [-0.1, -0.1, 0.72], [-0.2, 0.04, 0.96], 0.018, P.plankLight);
    // pan with a fried egg
    cyl(R, -0.02, 0.24, 0.48, 0.54, 0.13, P.charcoal, P.metalDark, undefined, 14, 0.145);
    disc(R, -0.02, 0.24, 0.545, 0.085, P.white);
    R.sphere(-0.02, 0.24, 0.55, 0.035, S_GOLD);
    stick(R, [0.1, 0.3, 0.53], [0.3, 0.42, 0.55], 0.022, P.woodDark);
    // chopping block
    cyl(R, 0.38, 0.12, 0, 0.26, 0.11, P.log, P.plankLight, undefined, 12);
    R.capsule(0.34, 0.06, 0.29, 0.42, 0.17, 0.29, 0.035, 0.014, P.carrot);
    stick(R, [0.33, 0.06, 0.29], [0.3, 0.01, 0.31], 0.018, P.leafLight, true);
  },

  enchant_table(R) {
    // a dark table under a violet cloth, an open glowing book, a crystal ball on a gold foot and candles
    for (const [f, r] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) box(R, f - 0.05, f + 0.05, r - 0.05, r + 0.05, 0, 0.42, S_NIGHT);
    box(R, -0.42, 0.42, -0.42, 0.42, 0.42, 0.5, S_NIGHTL);
    box(R, -0.44, 0.44, -0.44, 0.44, 0.24, 0.515, C_VIOLETD, (s) => {
      if (s.nu > 0.5) return Math.abs(Math.abs(s.f) - 0.36) < 0.02 || Math.abs(Math.abs(s.r) - 0.36) < 0.02 ? S_GOLD : undefined;
      const h = s.nf > 0.5 ? s.r : s.f;
      const drop = 0.3 + 0.07 * Math.abs((((h + 0.44) * 4.5) % 1) - 0.5) * 2;
      return s.u < drop ? null : s.u < drop + 0.03 ? S_GOLD : undefined;
    });
    // open book: two pages rising from the spine
    R.newPart();
    box(R, 0.02, 0.36, -0.1, 0.34, 0.515, 0.535, S_LEATHER);
    R.quad([0.04, 0.12, 0.545], [0.34, 0.12, 0.545], [0.34, -0.08, 0.6], [0.04, -0.08, 0.6], P.pillow, (s) => (Math.abs((((s.f - 0.04) * 13) % 1) - 0.5) < 0.17 && s.r > -0.05 && s.r < 0.09 ? S_RUNE : undefined));
    R.quad([0.04, 0.12, 0.545], [0.34, 0.12, 0.545], [0.34, 0.32, 0.6], [0.04, 0.32, 0.6], P.pillow, (s) => (Math.abs((((s.f - 0.04) * 13) % 1) - 0.5) < 0.17 && s.r > 0.15 && s.r < 0.29 ? S_CRYSTAL : undefined));
    R.glowAt(0.19, 0.12, 0.6, 9, S_RUNE);
    // crystal ball
    cyl(R, -0.2, -0.14, 0.515, 0.62, 0.12, S_GOLD, S_GOLD, undefined, 12, 0.07);
    R.sphere(-0.2, -0.14, 0.78, 0.18, S_CRYSTAL, (s) => (Math.sin(s.f * 24 + s.u * 18) > 0.6 ? S_RUNE : undefined));
    R.glowAt(-0.2, -0.14, 0.8, 16, S_CRYSTAL);
    // candles
    for (const [f, r, h] of [[-0.32, 0.26, 0.2], [-0.22, 0.34, 0.13], [0.3, -0.32, 0.16]]) {
      cyl(R, f, r, 0.515, 0.515 + h, 0.035, P.pillow, P.pillow, undefined, 8);
      R.capsule(f, r, 0.54 + h, f, r, 0.6 + h, 0.022, 0.006, F_FIRE);
      R.glowAt(f, r, 0.57 + h, 5, F_FIRE);
    }
  },

  jewel_bench(R) {
    // a neat drawer bench: a big cut gem on a gold stand, a lens on a brass arm, a velvet tray of rings and stones
    box(R, -0.4, 0.4, -0.4, 0.4, 0, 0.46, P.wood, (s) => {
      const h = s.nf > 0.5 ? s.r : s.f;
      if (s.nu > 0.5) return undefined;
      const v = (s.u * 6.4) % 1;
      if (v < 0.12 || Math.abs(h) < 0.02 || s.u < 0.05) return P.woodDark;
      return Math.abs(v - 0.55) < 0.14 && Math.abs(Math.abs(h) - 0.2) < 0.035 ? S_GOLD : undefined;
    });
    box(R, -0.45, 0.45, -0.45, 0.45, 0.46, 0.53, P.plankLight, (s) => (s.nu < 0.5 ? P.plank : undefined));
    // velvet tray
    box(R, 0.04, 0.4, -0.38, 0.12, 0.53, 0.57, P.redBlanket, (s) => (s.nu > 0.5 && (s.f > 0.37 || s.f < 0.07 || s.r > 0.09 || s.r < -0.35) ? S_GOLD : undefined));
    const stones: [number, number, Mat][] = [[0.13, -0.27, S_JADE], [0.13, -0.12, P.cyan], [0.13, 0.02, S_STAR], [0.29, -0.27, C_VIOLET]];
    for (const [f, r, m] of stones) gemUp(R, f, r, 0.575, 0.05, 0.08, m);
    for (const r of [-0.12, 0.02]) {
      R.disc([0.29, r, 0.63], [0.7, -0.7, 0], [0, 0, 1], 0.055, S_GOLD, (s) => (Math.hypot(s.r - r, s.u - 0.63) < 0.03 ? null : undefined));
      R.sphere(0.29, r, 0.69, 0.024, P.waterPure);
    }
    // the show piece
    cyl(R, -0.2, -0.16, 0.53, 0.62, 0.13, S_GOLD, S_GOLD, undefined, 12, 0.06);
    gemUp(R, -0.2, -0.16, 0.82, 0.17, 0.12, C_GEM);
    gemUp(R, -0.2, -0.16, 0.82, 0.17, -0.2, C_GEMD);
    R.glowAt(-0.2, -0.16, 0.86, 12, C_GEM);
    // lens on an arm
    cyl(R, -0.28, 0.3, 0.53, 0.57, 0.08, S_GOLD, S_GOLD, undefined, 10);
    stick(R, [-0.28, 0.3, 0.57], [-0.24, 0.3, 0.92], 0.02, S_GOLD);
    stick(R, [-0.24, 0.3, 0.92], [0.06, 0.26, 0.98], 0.018, S_GOLD, true);
    R.disc([0.12, 0.26, 0.9], [0.7, -0.7, 0], [0, 0, 1], 0.12, S_GOLD);
    R.disc([0.13, 0.27, 0.9], [0.7, -0.7, 0], [0, 0, 1], 0.092, P.glass, (s) => (s.u - 0.9 + (s.r - 0.27) > 0.05 ? P.white : undefined));
  },

  summon_altar(R) {
    // a round dais with a violet summoning circle, two horned pillars at the back, a skull, and a spirit rising
    cyl(R, 0, 0, 0, 0.1, 0.49, P.stoneDark, P.stoneDark, (s) => (hn(Math.atan2(s.r, s.f) * 5, 1, 2) > 0.7 && s.u < 0.05 ? P.stone : undefined), 18);
    disc(R, 0, 0, 0.103, 0.47, P.stone);
    disc(R, 0, 0, 0.106, 0.4, C_SPIRIT);
    disc(R, 0, 0, 0.109, 0.36, S_OBS);
    disc(R, 0, 0, 0.112, 0.2, C_SPIRIT);
    disc(R, 0, 0, 0.115, 0.165, S_OBS);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      stick(R, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.115], [Math.cos(a) * 0.37, Math.sin(a) * 0.37, 0.115], 0.012, C_SPIRIT);
    }
    R.glowAt(0.3, 0.1, 0.12, 9, C_SPIRIT);
    // horned pillars
    for (const [f, r] of [[-0.36, 0.14], [0.14, -0.36]]) {
      box(R, f - 0.09, f + 0.09, r - 0.09, r + 0.09, 0.1, 0.72, P.stoneDark, (s) => (Math.abs(s.u - 0.42) < 0.1 && Math.abs(s.nf > 0.5 ? s.r - r : s.f - f) < 0.022 && s.nu < 0.5 ? C_SPIRIT : masonry(s, 7, S_OBS, P.stone)));
      box(R, f - 0.11, f + 0.11, r - 0.11, r + 0.11, 0.72, 0.78, S_OBS);
      for (const k of [-1, 1]) {
        R.capsule(f + k * 0.07, r - k * 0.07, 0.8, f + k * 0.17, r - k * 0.17, 0.94, 0.04, 0.03, P.pillow);
        R.capsule(f + k * 0.17, r - k * 0.17, 0.94, f + k * 0.13, r - k * 0.13, 1.14, 0.03, 0.008, P.pillow, undefined, true);
      }
    }
    // skull and candles
    R.sphere(0.32, 0.22, 0.2, 0.09, P.pillow);
    box(R, 0.33, 0.4, 0.18, 0.27, 0.1, 0.17, P.pillow);
    for (const [f, r] of [[0.41, 0.2], [0.38, 0.27]]) R.sphere(f - 0.01, r, 0.2, 0.024, P.charcoal);
    for (const [f, r, h] of [[0.02, 0.42, 0.16], [0.42, -0.06, 0.11]]) {
      cyl(R, f, r, 0.1, 0.1 + h, 0.035, P.pillow, P.pillow, undefined, 8);
      R.capsule(f, r, 0.12 + h, f, r, 0.18 + h, 0.022, 0.006, F_FIRE);
      R.glowAt(f, r, 0.15 + h, 5, F_FIRE);
    }
    // the spirit
    R.capsule(0, 0, 0.18, -0.03, 0.02, 0.52, 0.03, 0.12, C_SPIRIT);
    R.sphere(-0.03, 0.02, 0.6, 0.13, C_SPIRITL);
    for (const [f, r] of [[0.09, 0.02], [0.02, 0.1]]) R.sphere(f, r, 0.62, 0.028, S_OBS);
    R.glowAt(-0.02, 0.02, 0.55, 17, C_SPIRIT);
  },
};

/** The forge by building level (PropLook.art): fieldstone hearth, steel furnace, rune ring, gold shrine, dragon pool. */
const FORGES: ((R: Raster) => void)[] = [
  (R) => {
    // fieldstone hearth with an arched fire mouth, one stubby chimney, an anvil on a log
    box(R, -0.46, 0.2, -0.46, 0.22, 0, 0.56, P.stone, (s) => {
      const m = mouth(s, -0.12, 0.17, F_FIRE, P.ember);
      return m === undefined ? masonry(s, 9, P.stoneDark, P.clay) : m;
    });
    box(R, -0.4, 0.06, -0.4, 0.14, 0.56, 0.68, P.stoneDark, (s) => masonry(s, 9, P.metalDark, P.stone));
    cyl(R, -0.2, -0.16, 0.68, 1.08, 0.15, P.stone, P.charcoal, (s) => masonry(s, 10, P.stoneDark, P.clay), 10);
    cyl(R, -0.2, -0.16, 1.04, 1.1, 0.18, P.stoneDark, P.charcoal, undefined, 10);
    R.glowAt(0.21, -0.12, 0.2, 10, F_FIRE);
    anvil(R, 0.3, 0.38, P.metal, P.metalDark);
  },

  (R) => {
    // a riveted steel blast furnace: bellows on the side, copper pipe, twin smokestacks, a pressure gauge
    const plate = (s: Sample): Mat | undefined => {
      const h = s.nf > 0.5 ? s.r : s.f;
      if (s.u < 0.06 || Math.abs(s.u - 0.68) < 0.025) return P.metalDark;
      const v = Math.abs((((h + 1) * 5) % 1) - 0.5);
      return (Math.abs(s.u - 0.1) < 0.02 || Math.abs(s.u - 0.63) < 0.02) && v < 0.16 && s.nu < 0.5 ? P.stoneLight : undefined;
    };
    box(R, -0.46, 0.24, -0.46, 0.18, 0, 0.74, S_STEEL, (s) => {
      const m = mouth(s, -0.14, 0.2, F_HOT, F_FIRE);
      return m === undefined ? plate(s) : m;
    });
    box(R, 0.24, 0.28, -0.38, 0.1, 0.02, 0.08, P.metalDark);
    box(R, -0.4, 0.14, -0.4, 0.12, 0.74, 0.82, P.metalDark);
    for (const [f, r, h] of [[-0.24, -0.26, 1.42], [0.0, -0.06, 1.2]]) {
      cyl(R, f, r, 0.82, h, 0.105, S_STEEL, P.charcoal, (s) => (Math.abs(((s.u * 4) % 1) - 0.5) > 0.42 ? P.metalDark : undefined), 10);
      cyl(R, f, r, h - 0.05, h + 0.02, 0.135, P.copper, P.charcoal, undefined, 10);
    }
    // copper pipe around the corner, gauge
    stick(R, [0.27, 0.14, 0.12], [0.27, 0.14, 0.6], 0.032, P.copper);
    stick(R, [0.27, 0.14, 0.6], [-0.3, 0.22, 0.6], 0.032, P.copper);
    R.sphere(0.27, 0.14, 0.6, 0.05, P.copper);
    R.sphere(0.27, -0.34, 0.52, 0.065, P.white, (s) => (Math.abs(s.u - 0.52 - (s.r + 0.34)) < 0.014 ? P.red : undefined));
    // leather bellows on the +r side
    for (let i = 0; i < 4; i++) box(R, -0.38, -0.06 - i * 0.02, 0.2, 0.44 - i * 0.03, 0.04 + i * 0.075, 0.09 + i * 0.075, i % 2 ? S_LEATHER : P.woodDark);
    box(R, -0.4, -0.08, 0.2, 0.42, 0.34, 0.39, P.wood);
    R.glowAt(0.25, -0.14, 0.26, 13, F_HOT);
    anvil(R, 0.32, 0.38, S_STEEL, P.metalDark);
  },

  (R) => {
    // midnight stone ring around a floating blue flame, four rune pylons, a crystal cluster
    cyl(R, 0, 0, 0, 0.1, 0.47, S_NIGHT, S_NIGHTL, (s) => (Math.abs(s.u - 0.05) < 0.018 ? S_RUNE : undefined), 16);
    R.glowAt(0.4, 0.2, 0.05, 8, S_RUNE);
    cyl(R, 0, 0, 0.1, 0.42, 0.27, S_NIGHT, S_RUNE, (s) => {
      const a = Math.atan2(s.r, s.f);
      const c = Math.floor((a + Math.PI) * 3.2);
      return s.u > 0.36 ? S_SILVER : hn(c, Math.floor(s.u * 16), 4) > 0.74 ? S_RUNE : undefined;
    }, 14, 0.32);
    disc(R, 0, 0, 0.43, 0.25, S_FLAME);
    for (const [f, r] of [[-0.34, -0.34], [0.36, -0.3], [-0.3, 0.36], [0.35, 0.35]]) {
      const h = f + r < -0.3 ? 1.12 : f + r > 0.3 ? 0.42 : 0.78;
      box(R, f - 0.07, f + 0.07, r - 0.07, r + 0.07, 0.08, h, S_NIGHTL, (s) => (Math.abs(s.nu) < 0.5 && Math.abs((((s.u + 0.04) * 6) % 1) - 0.5) < 0.2 && Math.abs((s.nf > 0.5 ? s.r - r : s.f - f)) < 0.028 ? S_RUNE : undefined));
      gemUp(R, f, r, h + 0.03, 0.055, 0.17, S_CRYSTAL);
      R.glowAt(f, r, h + 0.12, 6, S_CRYSTAL);
    }
    // blue flame
    R.capsule(0, 0, 0.45, 0.02, -0.02, 0.86, 0.15, 0.015, S_FLAME);
    R.capsule(0, 0, 0.45, 0, 0, 0.66, 0.085, 0.01, S_FLAMEW, undefined, false);
    R.capsule(0.12, 0.08, 0.45, 0.14, 0.1, 0.66, 0.05, 0.008, S_FLAME);
    R.glowAt(0, 0, 0.6, 16, S_FLAME);
  },

  (R) => {
    // a sandstone shrine: stepped base, two gold-banded columns under a lintel, a jade fire bowl between them
    box(R, -0.48, 0.48, -0.48, 0.48, 0, 0.09, S_SAND, (s) => (s.nu < 0.5 && Math.abs((((s.f + s.r) * 5) % 1) - 0.5) > 0.44 ? S_SANDD : undefined));
    box(R, -0.4, 0.38, -0.4, 0.38, 0.09, 0.18, S_SANDL, (s) => (s.nu < 0.5 && s.u < 0.12 ? S_SANDD : undefined));
    for (const r of [-0.32, 0.3]) {
      cyl(R, -0.24, r, 0.18, 0.24, 0.13, S_GOLD, S_GOLD, undefined, 12);
      cyl(R, -0.24, r, 0.24, 0.98, 0.095, S_SANDL, null, (s) => (Math.abs(((Math.atan2(s.r - r, s.f + 0.24) * 2.2 + 7) % 1) - 0.5) > 0.36 ? S_SANDD : Math.abs(s.u - 0.6) < 0.035 ? S_GOLD : undefined), 12);
      cyl(R, -0.24, r, 0.96, 1.03, 0.14, S_GOLD, S_GOLD, undefined, 12);
    }
    box(R, -0.38, -0.1, -0.47, 0.45, 1.03, 1.2, S_SAND, (s) => {
      if (s.u > 1.16) return S_GOLD;
      if (s.nf > 0.5 && Math.abs((((s.r + 0.01) * 5.5 + 10) % 1) - 0.5) < 0.2 && Math.abs(s.u - 1.1) < 0.03) return S_JADE;
      return undefined;
    });
    // pediment with the sun disc
    R.quad([-0.12, -0.42, 1.2], [-0.12, 0.4, 1.2], [-0.12, 0.06, 1.42], [-0.12, -0.08, 1.42], S_SANDL);
    R.sphere(-0.08, -0.01, 1.3, 0.075, S_GOLD, (s) => (Math.hypot(s.r + 0.01, s.u - 1.3) < 0.035 ? S_JADE : undefined));
    R.glowAt(-0.08, -0.01, 1.3, 6, S_JADE);
    // bowl with jade fire
    cyl(R, 0.1, 0, 0.18, 0.34, 0.09, S_SANDD, null, undefined, 10);
    cyl(R, 0.1, 0, 0.34, 0.46, 0.13, S_GOLD, F_FIRE, (s) => (Math.abs(s.u - 0.42) < 0.02 ? S_JADE : undefined), 14, 0.22);
    R.capsule(0.1, 0, 0.47, 0.1, 0, 0.8, 0.13, 0.012, S_JADE);
    R.capsule(0.1, 0, 0.47, 0.1, 0, 0.64, 0.07, 0.01, S_JADEW);
    R.glowAt(0.1, 0, 0.6, 14, S_JADE);
  },

  (R) => {
    // obsidian and gold: a molten pool on a stepped dais with lava cracks, dragon-horn arches and a floating star
    const lava = (s: Sample): Mat | undefined => {
      const h = s.nf > 0.5 ? s.r : s.f;
      const y = s.u * 9 + Math.sin(h * 13) * 0.7;
      return s.nu < 0.5 && Math.abs(y - Math.round(y)) < 0.1 && hn(Math.floor(h * 6), Math.round(y), 9) > 0.42 ? F_FIRE : undefined;
    };
    box(R, -0.48, 0.48, -0.48, 0.48, 0, 0.13, S_OBS, lava);
    box(R, -0.485, 0.485, -0.485, 0.485, 0.13, 0.16, S_GOLD);
    box(R, -0.36, 0.36, -0.36, 0.36, 0.16, 0.42, S_OBS, lava);
    cyl(R, 0, 0, 0.42, 0.5, 0.3, S_GOLD, S_GOLD, undefined, 16, 0.33);
    disc(R, 0, 0, 0.505, 0.27, P.ember);
    disc(R, 0.02, 0.02, 0.51, 0.18, F_FIRE);
    disc(R, 0.04, 0.04, 0.515, 0.08, F_HOT);
    R.glowAt(0, 0, 0.52, 20, F_FIRE);
    R.glowAt(0.4, 0, 0.1, 9, P.ember);
    R.glowAt(0, 0.4, 0.1, 9, P.ember);
    // four horns curving over the pool
    for (const [f, r] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const k = f + r > 0 ? 0.62 : 1;
      const at = (d: number): [number, number] => [f * d, r * d];
      const [a, b] = at(0.4);
      const [c, d] = at(0.41);
      const [g, h] = at(0.26);
      R.capsule(a, b, 0.14, c, d, 0.14 + 0.62 * k, 0.07, 0.052, S_OBS);
      R.capsule(c, d, 0.14 + 0.62 * k, g, h, 0.14 + 1.05 * k, 0.05, 0.012, S_GOLD, undefined, false);
      R.sphere(c, d, 0.14 + 0.62 * k, 0.065, S_GOLD);
    }
    // the floating star core
    gemUp(R, 0, 0, 0.92, 0.1, 0.28, S_STAR);
    gemUp(R, 0, 0, 0.92, 0.1, -0.16, S_STAR);
    R.glowAt(0, 0, 0.98, 13, S_STAR);
  },
];

// ---------------------------------------------------------------- crafting buildings (materials and parts)

const F_HOT = mat('#fff2b0', { emissive: true });
const S_STEEL = mat('#7a8696', { shiny: true });
const S_LEATHER = mat('#9a5a34');
const S_NIGHT = mat('#2c3060');
const S_NIGHTL = mat('#424a8a');
const S_SILVER = mat('#c8d0ec', { shiny: true });
const S_RUNE = mat('#7ae0ff', { emissive: true });
const S_CRYSTAL = mat('#9a8cff', { emissive: true });
const S_FLAME = mat('#4aa8ff', { emissive: true });
const S_FLAMEW = mat('#d8f4ff', { emissive: true });
const S_SAND = mat('#c8a468');
const S_SANDL = mat('#e2c88c');
const S_SANDD = mat('#94744a');
const S_GOLD = mat('#f0c040', { shiny: true });
const S_JADE = mat('#3ce0a8', { emissive: true });
const S_JADEW = mat('#dcfff0', { emissive: true });
const S_OBS = mat('#33283c', { shiny: true });
const S_STAR = mat('#ff6a9a', { emissive: true });
const C_ROSE = mat('#c8587e');
const C_TEAL = mat('#3f8f96');
const C_CREAM = mat('#f0e2c0');
const C_GREEN = mat('#7ce04a', { emissive: true });
const C_VIOLET = mat('#a45ae0', { shiny: true });
const C_VIOLETD = mat('#5c3596');
const C_BRICK = mat('#c0683e');
const C_BRICKD = mat('#a04e2c');
const C_STEW = mat('#b8602a', { shiny: true });
const C_GEM = mat('#7af0ff', { emissive: true });
const C_GEMD = mat('#3aa8d8', { shiny: true });
const C_SPIRIT = mat('#b46aff', { emissive: true });
const C_SPIRITL = mat('#e6ccff', { emissive: true });

/** Stone courses: joints in `gap`, some stones in `alt`. */
function masonry(s: Sample, rows: number, gap: Mat, alt: Mat): Mat | undefined {
  const row = Math.floor(s.u * rows);
  const col = (s.f + s.r + (row % 2) * 0.08) * 6;
  if (s.u * rows - row < 0.16 || Math.abs(col - Math.floor(col)) < 0.12) return gap;
  return hn(row, Math.floor(col), 3) > 0.74 ? alt : undefined;
}

/** The arched fire mouth on the +f face, centered at r = c with half width w; undefined outside. */
function mouth(s: Sample, c: number, w: number, hot: Mat, warm: Mat): Mat | undefined {
  if (s.nf <= 0.5) return undefined;
  const dr = s.r - c;
  const in1 = (k: number) => Math.abs(dr) < w * k && s.u > 0.1 && (s.u < 0.1 + w ? true : Math.hypot(dr, s.u - 0.1 - w) < w * k);
  if (!in1(1.28)) return undefined;
  if (!in1(1)) return P.metalDark;
  const h = s.u - 0.1 + 0.03 * Math.sin(dr * 45);
  return h < w * 0.75 ? hot : h < w * 1.25 ? warm : P.charcoal;
}

function anvil(R: Raster, f: number, r: number, m: Mat, dark: Mat): void {
  cyl(R, f, r, 0, 0.17, 0.1, P.log, P.plankLight, undefined, 10);
  box(R, f - 0.05, f + 0.05, r - 0.04, r + 0.04, 0.17, 0.23, dark);
  box(R, f - 0.11, f + 0.1, r - 0.06, r + 0.06, 0.23, 0.31, m);
  R.capsule(f + 0.1, r, 0.28, f + 0.2, r, 0.29, 0.045, 0.01, m);
}

/** A four-sided spike from height u up by h (negative = down). */
function gemUp(R: Raster, f: number, r: number, u: number, rad: number, h: number, m: Mat): void {
  R.newPart();
  const c: V3[] = [[f + rad, r, u], [f, r + rad, u], [f - rad, r, u], [f, r - rad, u]];
  for (let i = 0; i < 4; i++) R.tri(...c[i], ...c[(i + 1) % 4], f, r, u + h, m);
}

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
  const sp = R.finish(0, 1.6, true);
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

// ---------------------------------------------------------------- settlement fixtures (shared/npcAi.ts, 2026-12-21)

const FIXTURE_INDEX: Record<FixtureKind, number> = { barricade: 0, forge: 1, infirmary: 2, storehouse: 3 };
/** Top of each fixture above its tile, tiles (labels, bars, pick boxes). */
export const FIXTURE_TOP: Record<FixtureKind, number> = { barricade: 0.85, forge: 1.35, infirmary: 1.2, storehouse: 1.3 };
const F_CROSS = mat('#d02a2a');
const F_ROOF = mat('#9a4a32');
const F_ROOF_DARK = mat('#74321f');
const F_CANVAS = mat('#e6e0d0');
const F_CANVAS_SHADE = mat('#bdb5a2');
const F_BRICK = mat('#7a6a62');
const F_FIRE = mat('#ffb040', { emissive: true });

/** 0 intact, 1 damaged (60% hp or less), 2 wrecked. */
export function fixtureStage(f: { hp: number; maxHp: number }): number {
  return f.hp <= 0 ? 2 : f.hp <= f.maxHp * 0.6 ? 1 : 0;
}

export function fixtureSprite(kind: FixtureKind, stage: number): PixelSprite {
  const key = keys.reset().add(30, 5).add(FIXTURE_INDEX[kind] ?? 0, 2).add(stage, 2).key;
  const hit = cache.lookup(key);
  if (hit) return hit;
  cache.allowBuild(true);
  const R = RASTER;
  R.begin(BW, BH, BAX, BAY, FACING, PROP_K, 0);
  const rnd = seeded(FIXTURE_INDEX[kind] * 331 + 17);
  if (kind === 'barricade') barricade(R, stage, rnd);
  else if (kind === 'forge') forge(R, stage, rnd);
  else if (kind === 'infirmary') infirmary(R, stage, rnd);
  else storehouse(R, stage, rnd);
  const sp = R.finish(0, 1.6, true);
  cache.store(key, sp);
  return sp;
}

/** Broken pieces lying around a wreck. */
function debris(R: Raster, rnd: () => number, n: number, planks: Mat[], stones: Mat | null, rad = 0.5): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * rad;
    const f = Math.cos(a) * d;
    const r = Math.sin(a) * d;
    const b = rnd() * Math.PI;
    const L = 0.12 + rnd() * 0.16;
    if (stones && i % 2) mound(R, f, r, 0.07 + rnd() * 0.06, 0.01, stones);
    else stick(R, [f - Math.cos(b) * L, r - Math.sin(b) * L, 0.035], [f + Math.cos(b) * L, r + Math.sin(b) * L, 0.035 + rnd() * 0.16], 0.03, planks[i % planks.length]);
  }
}

function barricade(R: Raster, stage: number, rnd: () => number): void {
  if (stage === 2) {
    debris(R, rnd, 13, [P.wood, P.woodDark, P.plank], null, 0.52);
    stick(R, [-0.1, -0.36, 0], [0.02, -0.3, 0.3], 0.05, P.log);
    return;
  }
  // three crossed frames of sharpened stakes along r, held by rails
  const xs = [-0.44, 0, 0.44];
  xs.forEach((r, i) => {
    const broken = stage === 1 && i === 2;
    const top = broken ? 0.42 : 0.78;
    const k = top / 0.78;
    stick(R, [-0.26, r - 0.05, 0], [-0.26 + 0.52 * k, r - 0.05, top], 0.048, P.log);
    if (!broken) R.capsule(0.26, r - 0.05, 0.78, 0.33, r - 0.05, 0.89, 0.046, 0.006, P.plankLight);
    stick(R, [0.26, r + 0.05, 0], [0.26 - 0.52 * k, r + 0.05, top], 0.048, P.wood);
    if (!(stage === 1 && i > 0)) R.capsule(-0.26, r + 0.05, 0.78, -0.33, r + 0.05, 0.89, 0.046, 0.006, P.plankLight);
    R.sphere(0, r, 0.39, 0.075, P.rope);
  });
  if (stage === 0) stick(R, [0, -0.62, 0.42], [0, 0.62, 0.42], 0.055, P.bark);
  else {
    stick(R, [0, -0.62, 0.42], [0, 0.16, 0.42], 0.055, P.bark);
    stick(R, [0.05, 0.2, 0.36], [0.2, 0.62, 0.04], 0.05, P.bark);
  }
  // front planks with iron bands
  box(R, 0.2, 0.25, -0.6, stage ? 0.05 : 0.6, 0.16, 0.3, P.plank, (s) => (Math.abs(Math.abs(s.r) - 0.4) < 0.03 ? P.metalDark : undefined));
  if (stage) debris(R, rnd, 4, [P.wood, P.plank], null, 0.6);
}

function forge(R: Raster, stage: number, rnd: () => number): void {
  const brick = (s: Sample): Mat | undefined => {
    const row = Math.floor(s.u * 11);
    const col = (s.f + s.r + (row % 2) * 0.07) * 7;
    if (s.u * 11 - row < 0.16 || Math.abs(col - Math.floor(col)) < 0.12) return P.stoneDark;
    return hn(row, Math.floor(col), 3) > 0.72 ? F_BRICK : undefined;
  };
  if (stage === 2) {
    box(R, -0.42, 0.12, -0.42, 0.16, 0, 0.26, P.stone, brick);
    box(R, -0.42, -0.2, -0.42, -0.1, 0.26, 0.52, P.stone, brick);
    disc(R, -0.12, -0.12, 0.27, 0.16, P.ash);
    debris(R, rnd, 15, [P.woodDark, P.charcoal], P.stone, 0.58);
    stick(R, [0.3, 0.34, 0.05], [0.44, 0.44, 0.05], 0.06, P.metalDark);
    return;
  }
  const hurt = stage === 1;
  // furnace body with an arched mouth on the +f face, hood and chimney
  box(R, -0.44, 0.14, -0.44, 0.2, 0, 0.58, P.stone, (s) => {
    if (s.nf > 0.5) {
      const dr = s.r + 0.12;
      const arch = Math.abs(dr) < 0.17 && s.u > 0.12 && (s.u < 0.3 || Math.hypot(dr, s.u - 0.3) < 0.17);
      if (arch) return s.u < 0.24 + 0.05 * Math.sin(dr * 40) ? F_FIRE : s.u < 0.34 ? P.ember : P.charcoal;
    }
    if (hurt && hn(Math.floor(s.r * 16), Math.floor(s.u * 16), Math.floor(s.f * 16)) > 0.86) return P.charcoal;
    return brick(s);
  });
  box(R, -0.38, 0.02, -0.38, 0.12, 0.58, 0.72, P.stoneDark, brick);
  box(R, -0.32, -0.08, -0.32, -0.02, 0.72, hurt ? 0.98 : 1.3, P.stone, brick);
  if (!hurt) box(R, -0.35, -0.05, -0.35, 0.01, 1.3, 1.36, P.stoneDark);
  R.glowAt(0.15, -0.12, 0.24, 9, F_FIRE);
  // anvil on a block, water bucket
  cyl(R, 0.4, 0.4, 0, 0.18, 0.11, P.log, P.plankLight, undefined, 10);
  box(R, 0.27, 0.53, 0.33, 0.47, 0.24, 0.33, P.metal);
  box(R, 0.34, 0.46, 0.36, 0.44, 0.18, 0.24, P.metalDark);
  R.capsule(0.53, 0.4, 0.29, 0.64, 0.4, 0.3, 0.05, 0.012, P.metal);
  if (!hurt) {
    cyl(R, -0.12, 0.44, 0, 0.2, 0.1, P.plank, null, (s) => (Math.abs(s.u - 0.14) < 0.018 ? P.metalDark : undefined), 12);
    disc(R, -0.12, 0.44, 0.17, 0.09, P.water);
  } else debris(R, rnd, 6, [P.woodDark], P.stone, 0.6);
}

/** Red cross shader on a canvas slope: (a, b) = offsets along the slope from the cross center. */
const crossAt = (a: number, b: number): boolean => (Math.abs(a) < 0.045 && Math.abs(b) < 0.14) || (Math.abs(b) < 0.045 && Math.abs(a) < 0.14);

function infirmary(R: Raster, stage: number, rnd: () => number): void {
  if (stage === 2) {
    // collapsed canvas over broken poles
    R.sphere(-0.05, 0, -0.42, 0.62, F_CANVAS, (s) => (s.u < 0 ? null : crossAt(s.f + 0.02, s.r - 0.05) ? F_CROSS : hn(Math.floor(s.f * 14), Math.floor(s.r * 14), 5) > 0.75 ? F_CANVAS_SHADE : undefined));
    stick(R, [-0.3, 0.3, 0], [-0.1, 0.12, 0.55], 0.03, P.wood);
    debris(R, rnd, 9, [P.wood, P.plank], null, 0.6);
    return;
  }
  const hurt = stage === 1;
  const E = 0.52; // half length along f (the ridge)
  const Wd = 0.5;
  const eave = 0.4;
  const top = 1.1;
  // posts and bed under the canopy
  for (const f of [-E + 0.05, E - 0.05]) for (const r of [-Wd + 0.04, Wd - 0.04]) stick(R, [f, r, 0], [f, r, eave + 0.05], 0.03, P.wood);
  box(R, -0.38, 0.38, -0.1, 0.3, 0.1, 0.2, P.plank);
  box(R, -0.38, 0.38, -0.1, 0.3, 0.2, 0.27, P.white, (s) => (s.f > 0.2 ? P.pillow : s.f < 0.05 ? P.redBlanket : undefined));
  // back wall
  R.quad([-E, -Wd, 0], [E, -Wd, 0], [E, -Wd, eave], [-E, -Wd, eave], F_CANVAS_SHADE);
  R.quad([-E, -Wd, 0], [-E, Wd, 0], [-E, Wd, eave], [-E, -Wd, eave], F_CANVAS_SHADE);
  const torn = (s: Sample) => hurt && Math.hypot(s.f - 0.3, (s.r - 0.32) * 1.3) < 0.13 + 0.03 * Math.sin(s.f * 60);
  const slope = (s: Sample): Mat | null | undefined => {
    if (torn(s)) return null;
    if (crossAt(s.f + (hurt ? 0.1 : 0), (s.r - 0.25) * 1.45)) return F_CROSS;
    if (s.r > Wd - 0.03) return F_CROSS; // red hem
    if (hurt && hn(Math.floor(s.f * 12), Math.floor(s.r * 12), 9) > 0.8) return F_CANVAS_SHADE;
    return undefined;
  };
  const ridgeF = hurt ? top - 0.16 : top;
  R.quad([-E, 0, top], [E, 0, ridgeF], [E, Wd, eave], [-E, Wd, eave], F_CANVAS, slope);
  R.quad([-E, 0, top], [E, 0, ridgeF], [E, -Wd, eave], [-E, -Wd, eave], F_CANVAS);
  // gable on the +f side: open below, a red cross banner
  R.tri(E, -Wd, eave, E, Wd, eave, E, 0, ridgeF, F_CANVAS_SHADE, undefined, (s) => (crossAt(s.r * 1.3, (s.u - eave - 0.2) * 1.3) ? F_CROSS : undefined));
  if (hurt) debris(R, rnd, 5, [P.wood, P.woodDark], null, 0.62);
}

function storehouse(R: Raster, stage: number, rnd: () => number): void {
  if (stage === 2) {
    box(R, -0.44, -0.36, -0.44, 0.3, 0, 0.34, P.plank);
    box(R, -0.44, 0.1, -0.44, -0.36, 0, 0.22, P.plank);
    R.quad([-0.3, -0.3, 0.3], [0.38, -0.34, 0.06], [0.42, 0.24, 0.04], [-0.26, 0.28, 0.2], F_ROOF, (s) => (Math.abs(Math.sin(s.v * 14)) < 0.25 ? F_ROOF_DARK : undefined));
    debris(R, rnd, 13, [P.wood, P.woodDark, P.plank], null, 0.6);
    return;
  }
  const hurt = stage === 1;
  const planks = (s: Sample): Mat | null | undefined => {
    const a = s.nf > 0.5 ? s.r : s.f;
    const col = Math.floor((a + 1) * 9);
    if (hurt && s.u > 0.16 && s.u < 0.5 && s.nr > 0.5 && (col === 10 || col === 11)) return P.charcoal;
    if (Math.abs((a + 1) * 9 - col) < 0.12) return P.woodDark;
    return hn(col, 1, s.nf > 0.5 ? 1 : 2) > 0.6 ? P.plankLight : undefined;
  };
  // shed: door on +f, plank wall on +r
  box(R, -0.46, 0.34, -0.46, 0.3, 0, 0.72, P.plank, (s) => {
    if (s.nf > 0.5 && Math.abs(s.r + 0.08) < 0.17 && s.u < 0.56) {
      if (Math.abs(Math.abs(s.r + 0.08) - 0.16) < 0.02 || s.u > 0.535) return P.woodDark;
      return Math.hypot(s.r + 0.2, s.u - 0.28) < 0.022 ? P.metal : Math.abs(s.u - 0.12) < 0.02 || Math.abs(s.u - 0.44) < 0.02 ? P.metalDark : P.wood;
    }
    return planks(s);
  });
  const roof = (s: Sample): Mat | null | undefined => {
    if (hurt && Math.hypot(s.f - 0.05, s.r - 0.22) < 0.14) return P.charcoal;
    const row = Math.floor(s.v * 5);
    if (s.v * 5 - row < 0.2) return F_ROOF_DARK;
    return hn(Math.floor(s.f * 9 + (row % 2) * 0.5), row, 4) > 0.7 ? F_ROOF_DARK : undefined;
  };
  R.quad([-0.54, -0.08, 1.12], [0.42, -0.08, 1.12], [0.42, 0.4, 0.66], [-0.54, 0.4, 0.66], F_ROOF, roof);
  R.quad([-0.54, -0.08, 1.12], [0.42, -0.08, 1.12], [0.42, -0.54, 0.66], [-0.54, -0.54, 0.66], F_ROOF, roof);
  R.tri(0.35, -0.46, 0.72, 0.35, 0.3, 0.72, 0.35, -0.08, 1.06, P.plank, undefined, planks);
  // barrel and crate outside
  if (!hurt) box(R, 0.42, 0.68, -0.44, -0.16, 0, 0.26, P.plankLight, (s) => (s.t < 0.14 || s.t > 0.86 || s.v < 0.14 || s.v > 0.86 ? P.woodDark : undefined));
  cyl(R, 0.5, 0.36, 0, 0.36, 0.13, P.wood, P.plankLight, (s) => (Math.abs(s.u - 0.09) < 0.02 || Math.abs(s.u - 0.28) < 0.02 ? P.metalDark : undefined), 12);
  if (hurt) debris(R, rnd, 6, [P.wood, P.plank], null, 0.66);
}
