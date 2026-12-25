/**
 * Pixel-art bestiary (rework phase 6, 2026-12-22): one parametric builder per MonsterShape of shared/bestiary.ts,
 * coloured by MonsterDef.art (color = body, accent = belly / armour trim / crystals, glow = eyes, cores, auras) and
 * sized by art.scale (1 = a wolf; bosses are squeezed a little so a scale-3 titan does not hide the fight).
 * Same Raster pipeline, poses and animations as art/monsters.ts (idle 4, move 8, wind 3, hurt 1, death 6), 8 facings.
 * A few traits of the data change the look, never the kind id: `shield` = a big front plate, ranged skeletons hold a
 * bow, rare monsters carry gold, bosses get a crown / crest and glowing cracks.
 * The layer monsters (canopy, underground, underwater, sky, crypts, abyss; layerArt.ts) have their own drawing each and win over the shape.
 * Kinds without art in the data (until the server agent's MONSTERS land) use FALLBACK_ART below.
 */
import { MONSTERS } from '../../../../shared/index';
import type { MonsterArt, MonsterDef, MonsterKind, MonsterShape } from '../../../../shared/index';
import { hashString } from '../../util/color';
import { dim, lit } from './classOutfit';
import { add, ik, lerpV, mul, norm, cross, smooth, type V3 } from './human';
import { layerArt } from './layerArt';
import type { LayerArt } from './layerKit';
import { biped, eyes, noise, poseFor, skeleton as legacySkeleton, M, type MPose, type MonsterAnim } from './monsters';
import { RASTER, hexRgb, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- art lookup

/** Client-side recipes used while a def has no `art` (the server agent writes the real ones in data.ts). */
export const FALLBACK_ART: Partial<Record<MonsterKind, MonsterArt>> = {
  boar: { shape: 'boar', color: '#7a5636', accent: '#c9b08a', scale: 1.05 },
  forest_wolf: { shape: 'wolf', color: '#6f6a56', accent: '#a8a184', scale: 1 },
  dire_wolf: { shape: 'wolf', color: '#3b3a40', accent: '#7c7a86', glow: '#ff5a3a', scale: 1.35 },
  venom_spider: { shape: 'spider', color: '#3a2f2a', accent: '#b8ff4a', glow: '#b8ff4a', scale: 0.95 },
  forest_goblin: { shape: 'goblin', color: '#6f9a3e', accent: '#7a5232', scale: 0.85 },
  mushroom_creature: { shape: 'mushroom', color: '#c0392b', accent: '#f4ead2', scale: 0.9 },
  ancient_treant: { shape: 'treant', color: '#6a4a2c', accent: '#4f8f3a', glow: '#b8ff7a', scale: 2.6 },
  stone_golem: { shape: 'golem', color: '#8a8378', accent: '#6c8a4a', scale: 1.4 },
  mountain_troll: { shape: 'troll', color: '#7a8a6a', accent: '#5a4a3a', scale: 1.5 },
  crystal_spider: { shape: 'spider', color: '#4a5a7a', accent: '#8fe8ff', glow: '#8fe8ff', scale: 1.05 },
  rock_drake: { shape: 'drake', color: '#7d6f5e', accent: '#b8a888', glow: '#ffb04a', scale: 1.3 },
  mountain_ogre: { shape: 'ogre', color: '#9a7a5a', accent: '#5a3a2a', glow: '#ff7a3a', scale: 2.6 },
  poison_slime: { shape: 'slime', color: '#6fbf3a', accent: '#c8ff7a', glow: '#b8ff4a', scale: 0.95 },
  slimeling: { shape: 'slime', color: '#7fcf4a', accent: '#d8ff9a', scale: 0.55 },
  swamp_lizard: { shape: 'lizard', color: '#4f6a3a', accent: '#b0a860', scale: 1.1 },
  undead_soldier: { shape: 'soldier', color: '#7a8a6a', accent: '#6a5a4a', glow: '#8fe0ff', scale: 1 },
  marsh_witch: { shape: 'witch', color: '#3e4a2e', accent: '#8a9a5a', glow: '#b8ff4a', scale: 1 },
  giant_leech: { shape: 'leech', color: '#4a2e3a', accent: '#8a4a5a', scale: 1.1 },
  hydra: { shape: 'hydra', color: '#3f6a4a', accent: '#b0c080', glow: '#b8ff4a', scale: 2.6 },
  frost_wolf: { shape: 'wolf', color: '#c8d8e8', accent: '#ffffff', glow: '#8fd4ff', scale: 1.05 },
  ice_elemental: { shape: 'elemental', color: '#8fc8ff', accent: '#e8f8ff', glow: '#8fd4ff', scale: 1.1 },
  snow_troll: { shape: 'troll', color: '#dfe8ee', accent: '#9aaab8', glow: '#8fd4ff', scale: 1.55 },
  frost_wyvern: { shape: 'wyvern', color: '#8aaed0', accent: '#e8f4ff', glow: '#8fd4ff', scale: 2.5 },
  ice_golem: { shape: 'golem', color: '#9ac0de', accent: '#e8f8ff', glow: '#8fd4ff', scale: 1.45 },
  frozen_knight: { shape: 'knight', color: '#7a90a8', accent: '#cfe8ff', glow: '#8fd4ff', scale: 1.1 },
  sand_scorpion: { shape: 'scorpion', color: '#c09a5a', accent: '#8a6a3a', glow: '#ffb04a', scale: 1.05 },
  desert_bandit: { shape: 'bandit', color: '#b0703a', accent: '#e8d8b0', scale: 1 },
  sand_worm: { shape: 'worm', color: '#c8a46a', accent: '#f0e0c0', scale: 1.7 },
  sun_elemental: { shape: 'elemental', color: '#ffc84a', accent: '#fff3b0', glow: '#ffe066', scale: 1.1 },
  desert_guardian: { shape: 'guardian', color: '#c8a050', accent: '#3a6ab0', glow: '#ffe066', scale: 2.5 },
  reef_crab: { shape: 'crab', color: '#d0603a', accent: '#f0c0a0', scale: 1 },
  drowned_sailor: { shape: 'soldier', color: '#5a8a8a', accent: '#3a4a5a', glow: '#6affe0', scale: 1 },
  siren: { shape: 'siren', color: '#4aa0a0', accent: '#a060c0', glow: '#c8a0ff', scale: 1.05 },
  sea_serpent: { shape: 'serpent', color: '#2a6a7a', accent: '#a0e0c0', glow: '#6affe0', scale: 1.6 },
  abyss_kraken: { shape: 'kraken', color: '#5a2a6a', accent: '#d08aa0', glow: '#ff6af0', scale: 2.7 },
  fire_elemental: { shape: 'elemental', color: '#ff6a2a', accent: '#ffd27a', glow: '#ffb04a', scale: 1.15 },
  lava_slime: { shape: 'slime', color: '#3a2a2a', accent: '#ff7a2a', glow: '#ff7a2a', scale: 1 },
  magma_golem: { shape: 'golem', color: '#3a3030', accent: '#ff7a2a', glow: '#ff7a2a', scale: 1.5 },
  infernal_hound: { shape: 'hound', color: '#3a1e1e', accent: '#ff7a2a', glow: '#ffb04a', scale: 1.1 },
  fire_drake: { shape: 'drake', color: '#a0301e', accent: '#ffb04a', glow: '#ff7a2a', scale: 1.5 },
  volcano_titan: { shape: 'titan', color: '#3a2a26', accent: '#ff7a2a', glow: '#ff7a2a', scale: 3 },
  shadow_creature: { shape: 'shade', color: '#2b2540', accent: '#4c3f72', glow: '#d68aff', scale: 1 },
  skeleton_warrior: { shape: 'skeleton', color: '#e6e0cc', accent: '#6a6a7a', glow: '#8fe0ff', scale: 1 },
  skeleton_archer: { shape: 'skeleton', color: '#e6e0cc', accent: '#5a4636', glow: '#8fe0ff', scale: 1 },
  dark_mage: { shape: 'mage', color: '#2a1e3c', accent: '#9a5aff', glow: '#c882ff', scale: 1 },
  death_knight: { shape: 'knight', color: '#2a2230', accent: '#8a2a3a', glow: '#ff3a4a', scale: 1.35 },
  lich_king: { shape: 'lich', color: '#2a2440', accent: '#8fe8ff', glow: '#6affc8', scale: 2.4 },
  celestial_guardian: { shape: 'guardian', color: '#e8e0c8', accent: '#e0b040', glow: '#fff3b0', scale: 1.3 },
  astral_spirit: { shape: 'spirit', color: '#b8c8ff', accent: '#ffffff', glow: '#c8d8ff', scale: 1 },
  divine_sentinel: { shape: 'sentinel', color: '#d8d0b8', accent: '#e0b040', glow: '#fff3b0', scale: 1.25 },
  celestial_titan: { shape: 'titan', color: '#d8d8f0', accent: '#e0b040', glow: '#fff3b0', scale: 3 },
  crystal_dragon: { shape: 'dragon', color: '#7ac0e8', accent: '#e8f8ff', glow: '#b8f0ff', scale: 3.2 },
  treasure_goblin: { shape: 'goblin', color: '#c8a040', accent: '#7a4a2a', glow: '#ffe066', scale: 0.85 },
  trial_wraith: { shape: 'wraith', color: '#3a4a5a', accent: '#8a9aaa', glow: '#8affd0', scale: 1.3 },
};

/** Art recipe of a kind: the data's, else the client fallback; null = it has a hand-made sprite (or nothing). */
export function beastArt(kind: MonsterKind): MonsterArt | null {
  return MONSTERS[kind]?.art ?? FALLBACK_ART[kind] ?? null;
}

export const isBossDef = (d: MonsterDef | undefined): boolean => !!(d && (d.boss || d.nestBoss || d.dungeonBoss || d.zoneBoss || d.worldBoss));

/** Shape box at scale 1 (model units ≈ tiles): top above the foot, horizontal half extent, half width on screen, hover. */
const SHAPE_BOX: Record<MonsterShape, { top: number; ext: number; half: number; fly?: number }> = {
  boar: { top: 0.62, ext: 0.55, half: 0.48 },
  wolf: { top: 0.72, ext: 0.6, half: 0.48 },
  hound: { top: 0.78, ext: 0.62, half: 0.5 },
  lizard: { top: 0.48, ext: 0.75, half: 0.52 },
  drake: { top: 0.85, ext: 0.75, half: 0.6 },
  dragon: { top: 1.05, ext: 0.95, half: 0.75 },
  hydra: { top: 1.05, ext: 0.75, half: 0.7 },
  spider: { top: 0.55, ext: 0.55, half: 0.5 },
  scorpion: { top: 0.7, ext: 0.6, half: 0.5 },
  crab: { top: 0.5, ext: 0.55, half: 0.52 },
  goblin: { top: 1.05, ext: 0.45, half: 0.36 },
  troll: { top: 1.1, ext: 0.5, half: 0.45 },
  ogre: { top: 1.15, ext: 0.55, half: 0.5 },
  soldier: { top: 1.1, ext: 0.45, half: 0.36 },
  knight: { top: 1.18, ext: 0.5, half: 0.4 },
  bandit: { top: 1.1, ext: 0.45, half: 0.36 },
  witch: { top: 1.25, ext: 0.45, half: 0.36 },
  mage: { top: 1.1, ext: 0.45, half: 0.36 },
  lich: { top: 1.3, ext: 0.5, half: 0.4 },
  skeleton: { top: 1.1, ext: 0.45, half: 0.34 },
  siren: { top: 0.95, ext: 0.55, half: 0.4 },
  titan: { top: 1.2, ext: 0.55, half: 0.48 },
  guardian: { top: 1.35, ext: 0.5, half: 0.42 },
  sentinel: { top: 1.25, ext: 0.5, half: 0.42 },
  golem: { top: 1.15, ext: 0.55, half: 0.5 },
  slime: { top: 0.55, ext: 0.35, half: 0.36 },
  mushroom: { top: 0.75, ext: 0.35, half: 0.36 },
  leech: { top: 0.35, ext: 0.55, half: 0.42 },
  worm: { top: 1.15, ext: 0.45, half: 0.42 },
  serpent: { top: 0.95, ext: 0.75, half: 0.5 },
  kraken: { top: 0.95, ext: 0.75, half: 0.7 },
  treant: { top: 1.45, ext: 0.55, half: 0.5 },
  bat: { top: 0.3, ext: 0.5, half: 0.45, fly: 0.72 },
  wyvern: { top: 1.0, ext: 0.85, half: 0.7, fly: 0.2 },
  elemental: { top: 1.05, ext: 0.45, half: 0.4, fly: 0.12 },
  spirit: { top: 1.05, ext: 0.4, half: 0.34, fly: 0.15 },
  shade: { top: 1.05, ext: 0.45, half: 0.4 },
  wraith: { top: 1.0, ext: 0.45, half: 0.4, fly: 0.15 },
};

const squeeze = (sc: number): number => (sc > 1.5 ? 1.5 + (sc - 1.5) * 0.8 : sc);

/** Model scale on screen (data scale; the biggest squeezed a little). */
export function beastScale(kind: MonsterKind): number {
  return squeeze(beastArt(kind)?.scale ?? 1);
}
export function beastTop(kind: MonsterKind): number {
  const a = beastArt(kind);
  if (!a) return 1;
  const b = layerArt(kind) ?? SHAPE_BOX[a.shape];
  return (b.top + (b.fly ?? 0)) * beastScale(kind);
}
export function beastHalfW(kind: MonsterKind): number {
  const a = beastArt(kind);
  return (a ? (layerArt(kind) ?? SHAPE_BOX[a.shape]).half : 0.4) * beastScale(kind);
}
/** Hover height (tiles) of flying shapes, for shadows; 0 on the ground. */
export function beastFly(kind: MonsterKind): number {
  const a = beastArt(kind);
  return a ? ((layerArt(kind) ?? SHAPE_BOX[a.shape]).fly ?? 0) * beastScale(kind) : 0;
}
/** ms per frame of kinds that never stand still (wings, swimmers), 0 = none. */
export function beastLoop(kind: MonsterKind): number {
  const own = layerArt(kind);
  if (own) return own.loop ?? 0;
  const shape = beastArt(kind)?.shape;
  return shape === 'bat' || shape === 'wyvern' ? 55 : 0;
}
/** Walk cycles per tile (before the scale) of kinds with their own drawing; undefined = by shape. */
export const beastStride = (kind: MonsterKind): number | undefined => {
  const own = layerArt(kind);
  return own ? (own.stride ?? 3) : undefined;
};

// ---------------------------------------------------------------- look

interface BL {
  shape: MonsterShape;
  main: Mat;
  dark: Mat;
  light: Mat;
  acc: Mat;
  accDark: Mat;
  glow: Mat;
  eye: Mat;
  magic: boolean;
  boss: boolean;
  big: boolean;
  ranged: boolean;
  shield: boolean;
  rare: boolean;
  /** 0..3, stable per kind. */
  v: number;
}

const INK = mat('#1a1420', { flat: true });
const IVORY = mat('#e8dcbc');
const STEEL = mat('#a9b3c0', { shiny: true });
const STEEL_DARK = mat('#5f6976', { shiny: true });
const WOOD = mat('#6a4a2c');
const GOLD = mat('#e0b040', { shiny: true });
const COIN = mat('#ffd24a', { emissive: true });
const DIRT = mat('#7a5a38');
const EYE_RED = mat('#ff3a2a', { emissive: true });

const looks = new Map<string, BL>();
function lookOf(key: string, art: MonsterArt, def: MonsterDef | undefined): BL {
  let l = looks.get(key);
  if (l) return l;
  const [r, g, b] = hexRgb(art.color);
  const metal = Math.max(r, g, b) - Math.min(r, g, b) < 40 && b >= r - 8;
  const o = { shiny: metal && ['knight', 'guardian', 'sentinel', 'soldier'].includes(art.shape) };
  const accHex = art.accent ?? lit(art.color, 0.35);
  l = {
    shape: art.shape,
    main: mat(art.color, o),
    dark: mat(dim(art.color, 0.62), o),
    light: mat(lit(art.color, 0.35), o),
    acc: mat(accHex, { shiny: o.shiny }),
    accDark: mat(dim(accHex, 0.65)),
    glow: mat(art.glow ?? lit(accHex, 0.3), { emissive: true }),
    eye: art.glow ? mat(art.glow, { emissive: true }) : EYE_RED,
    magic: !!art.glow,
    boss: isBossDef(def),
    big: art.scale >= 1.8,
    ranged: def?.behavior === 'ranged' || def?.behavior === 'caster' || def?.behavior === 'healer' || !!def?.ranged,
    shield: !!def?.shield,
    rare: !!def?.rare,
    v: hashString(key) % 4,
  };
  looks.set(key, l);
  return l;
}

// ---------------------------------------------------------------- shared parts

/** Flat blade from a hand along d (faces the viewer). */
function blade(R: Raster, hand: V3, d: V3, len: number, w: number, m: Mat, edge?: Mat, curve = 0): V3 {
  const view: V3 = [R.toward * 0.87, R.side * 0.87, 0.5];
  let side = cross(d, view);
  side = norm(Math.hypot(...side) < 0.1 ? [0, 1, 0] : side);
  const at = (k: number, s = 0): V3 => add(add(add(hand, mul(d, k)), mul(side, s)), [0, 0, -curve * k * k]);
  R.capsule(...at(-0.05), ...at(0.03), 0.018, 0.018, mat('#3a2a20'));
  R.capsule(...at(0.04, -w * 1.6), ...at(0.04, w * 1.6), 0.014, 0.014, GOLD);
  R.quad(at(0.05, -w), at(0.05, w), at(len, w * 0.8), at(len, -w * 0.8), m, edge ? (s) => (s.v < 0.18 ? edge : undefined) : undefined);
  R.tri(...at(len, w * 0.8), ...at(len, -w * 0.8), ...at(len + w * 2.2), m);
  return at(len);
}

function club(R: Raster, hand: V3, d: V3, len: number, m: Mat, spikes = false): V3 {
  const a = add(hand, mul(d, -0.06));
  const b = add(hand, mul(d, len));
  R.capsule(...a, ...b, 0.025, 0.075, m, (s) => (noise(s.f, s.r, s.u, 30) < 0.15 ? WOOD : undefined));
  if (spikes) for (let i = 0; i < 4; i++) R.capsule(...add(b, [0, 0, -0.02 * i]), ...add(b, [0.07 * Math.cos(i * 1.6), 0.07 * Math.sin(i * 1.6), 0.03]), 0.012, 0.004, IVORY);
  return b;
}

function staff(R: Raster, hand: V3, lean: number, len: number, orbM: Mat, orbR: number, shaft: Mat = WOOD): V3 {
  const d = norm([lean, 0, 1]);
  const a = add(hand, mul(d, -len * 0.45));
  const b = add(hand, mul(d, len * 0.55));
  R.capsule(...a, ...b, 0.017, 0.015, shaft);
  const o = add(b, mul(d, orbR * 1.2));
  R.sphere(...o, orbR, orbM);
  R.glowAt(...o, orbR * 110, orbM);
  return o;
}

/** A round or kite plate in front of the body (frontal shield). */
function frontShield(R: Raster, c: V3, rad: number, m: Mat, trim: Mat, kite: boolean): void {
  R.disc(c, [0, 1, 0], [0, 0, 1], rad, m, (s) => (s.t > 0.82 || s.t < 0.18 ? trim : undefined), 16, 0.5);
  if (kite) R.tri(c[0], c[1] - rad * 0.8, c[2] - rad * 0.4, c[0], c[1] + rad * 0.8, c[2] - rad * 0.4, c[0], c[1], c[2] - rad * 1.55, m, undefined, undefined, 0.5);
}

/** Leathery wing (bat, drake, wyvern, dragon). */
function wingSkin(R: Raster, l: BL, root: V3, s: number, span: number, flap: number, membrane: Mat): void {
  const wrist: V3 = [root[0] + 0.04, root[1] + s * span * 0.45, root[2] + 0.1 + flap * span * 0.3];
  const tip: V3 = [root[0] - 0.12, root[1] + s * span, root[2] + 0.02 + flap * span * 0.62];
  const t2: V3 = [root[0] - 0.26, root[1] + s * span * 0.66, root[2] - 0.08 + flap * span * 0.3];
  const t3: V3 = [root[0] - 0.24, root[1] + s * span * 0.25, root[2] - 0.1];
  const m1 = lerpV(lerpV(tip, t2, 0.5), wrist, 0.22);
  const m2 = lerpV(lerpV(t2, t3, 0.5), wrist, 0.22);
  R.newPart();
  R.tri(...wrist, ...tip, ...m1, membrane);
  R.tri(...wrist, ...m1, ...t2, membrane);
  R.tri(...wrist, ...t2, ...m2, membrane);
  R.tri(...wrist, ...m2, ...t3, membrane);
  R.tri(...wrist, ...t3, ...root, membrane);
  R.capsule(...root, ...wrist, 0.03, 0.022, l.main);
  R.capsule(...wrist, ...tip, 0.02, 0.008, l.main, undefined, true);
  R.capsule(...wrist, ...t2, 0.012, 0.006, l.main);
}

function spineSpikes(R: Raster, f0: number, f1: number, u: (f: number) => number, n: number, h: number, m: Mat): void {
  for (let i = 0; i < n; i++) {
    const f = f0 + ((f1 - f0) * i) / Math.max(1, n - 1);
    const uu = u(f);
    R.newPart();
    R.tri(f - 0.035, -0.02, uu - 0.02, f + 0.04, 0.02, uu - 0.02, f - 0.04, 0, uu + h * (0.8 + 0.4 * (i % 2)), m);
  }
}

function crown(R: Raster, h: V3, rad: number, m: Mat, n = 5): void {
  R.newPart();
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.6 + (i * 0.8) / Math.max(1, n - 1));
    R.capsule(h[0] + Math.cos(a) * rad, Math.sin(a) * rad, h[2], h[0] + Math.cos(a) * rad * 1.08, Math.sin(a) * rad * 1.08, h[2] + rad * 0.85, 0.016, 0.007, m, undefined, true);
  }
}

function goldSack(R: Raster, at: V3): void {
  R.sphere(...at, 0.13, mat('#8a6a3a'), (s) => (s.nu > 0.55 ? COIN : undefined));
  for (let i = 0; i < 3; i++) R.dot(at[0] + 0.02 * i, -0.05 + 0.05 * i, at[2] + 0.14, COIN, 2, 1, 4, undefined, undefined, undefined, 1.2);
  R.glowAt(at[0], 0, at[2] + 0.12, 4, COIN);
}

/** Glow shader: thin bright lines on a body (lava veins, star lines, ice cracks). */
function veins(m: Mat, w = 0.28) {
  return (s: Sample): Mat | undefined => {
    const v = Math.sin(s.f * 41 + s.u * 23) + Math.sin(s.r * 37 - s.u * 29) + Math.sin(s.f * 17 - s.r * 19);
    return Math.abs(v) < w ? m : undefined;
  };
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// ---------------------------------------------------------------- four legs

interface QuadO {
  bulk: number;
  legU: number;
  len: number;
  headR: number;
  headU: number;
  snout: number;
  ears: 'point' | 'none';
  tusks?: boolean;
  horns?: boolean;
  spikes?: Mat | null;
  tail: 'wolf' | 'thin' | 'long' | 'flame';
  wings?: number;
  heads?: number;
  neck?: number;
  sprawl?: boolean;
  ruff?: boolean;
  flap?: boolean;
}

function quad(R: Raster, l: BL, p: MPose, o: QuadO): void {
  const sw = p.sw * Math.max(0.15, p.amp);
  const crouch = p.wind;
  const low = crouch * 0.06 + p.hurt * 0.03;
  const bob = Math.abs(p.cw) * 0.02 * p.amp + p.breath;
  const pelt = (s: Sample): Mat | undefined => (s.nu > 0.62 ? l.dark : s.nu < -0.45 ? l.acc : undefined);
  const B = o.bulk;
  const legs: [number, number, number][] = [
    [o.len * 0.75, -0.085, sw],
    [o.len * 0.75, 0.085, -sw],
    [-o.len * 0.85, -0.085, -sw],
    [-o.len * 0.85, 0.085, sw],
  ];
  for (const [f, r, s] of legs) {
    const front = f > 0;
    const top: V3 = [f, r * B, o.legU - low + bob];
    if (o.sprawl) {
      const knee: V3 = [f + s * 0.05, r * B * 2.6, o.legU * 0.9 + Math.max(0, s) * 0.06];
      const foot: V3 = [f + s * 0.14 + (front ? 0.05 : -0.05), r * B * 3.3, 0.02];
      R.capsule(...top, ...knee, 0.045 * B, 0.035 * B, l.main, pelt);
      R.capsule(...knee, ...foot, 0.035 * B, 0.028 * B, l.dark);
      R.sphere(foot[0] + 0.02, foot[1], foot[2], 0.03 * B, l.dark);
      continue;
    }
    const paw: V3 = [f + s * 0.13 + crouch * (front ? 0.04 : -0.03), r * B, 0.03 + Math.max(0, s) * 0.05 * p.amp];
    const [kn, pw] = ik(top, paw, o.legU * 0.52, o.legU * 0.52, front ? [-1, 0, 0] : [1, 0, 0]);
    R.capsule(...top, ...kn, 0.05 * B, 0.036 * B, l.main, pelt);
    R.capsule(...kn, ...pw, 0.036 * B, 0.03 * B, l.dark);
    R.sphere(pw[0] + 0.02, pw[1], pw[2], 0.032 * B, o.tusks ? INK : l.dark);
  }
  const bodyU = o.legU + 0.05 * B - low + bob;
  const back: V3 = [-o.len, 0, bodyU];
  const chest: V3 = [o.len * 0.8, 0, bodyU + 0.03 * B - low * 0.4];
  R.capsule(...back, ...chest, 0.125 * B, 0.14 * B, l.main, pelt);
  if (o.tusks) R.sphere(0.04, 0, chest[2] + 0.07, 0.12 * B, l.main, pelt, true);
  const wag = Math.sin(p.e * TAU) * 0.08;
  if (o.tail === 'thin') R.capsule(back[0] - 0.13, 0, back[2] + 0.02, back[0] - 0.22, wag, back[2] - 0.08, 0.02, 0.014, l.dark);
  else if (o.tail === 'long') {
    const t1: V3 = [back[0] - 0.22, wag * 0.6, back[2] - 0.08];
    const t2: V3 = [back[0] - 0.45, wag * 1.4, Math.max(0.05, back[2] - 0.18)];
    R.capsule(back[0] - 0.05, 0, back[2], ...t1, 0.1 * B, 0.06 * B, l.main, pelt);
    R.capsule(...t1, ...t2, 0.06 * B, 0.02 * B, l.main, pelt, true);
  } else {
    const tip: V3 = [back[0] - 0.2, wag, back[2] + 0.08 - crouch * 0.1];
    R.capsule(back[0] - 0.1, 0, back[2] + 0.03, ...tip, 0.05 * B, 0.03 * B, l.main, pelt);
    if (o.tail === 'flame') {
      R.newPart();
      R.tri(tip[0] - 0.03, tip[1] - 0.04, tip[2], tip[0] - 0.03, tip[1] + 0.04, tip[2], tip[0] - 0.1, tip[1], tip[2] + 0.18 + 0.04 * Math.sin(p.e * TAU * 2), l.glow);
      R.glowAt(...tip, 4, l.glow);
    }
  }
  const n = o.heads ?? 1;
  const neck = o.neck ?? 0;
  for (let i = 0; i < n; i++) {
    const spread = n > 1 ? (i - (n - 1) / 2) * 0.55 : 0;
    const sway = n > 1 ? Math.sin(p.e * TAU + i * 1.7) * 0.04 : 0;
    const hf = chest[0] + 0.18 + neck * Math.cos(spread) * 0.8 + crouch * 0.05;
    const head: V3 = [hf, Math.sin(spread) * (0.2 + neck), o.headU + neck * 0.9 + bob - low * 1.6 + sway - (n > 1 ? Math.abs(spread) * 0.12 : 0)];
    qhead(R, l, p, o, chest, head);
  }
  if (o.spikes) spineSpikes(R, back[0] + 0.05, chest[0] - 0.05, (f) => bodyU + 0.12 * B + (o.tusks ? 0.06 * Math.max(0, 1 - Math.abs(f) * 3) : 0), 6, 0.08 * B, o.spikes);
  if (o.ruff) R.capsule(chest[0] - 0.02, 0, chest[2] + 0.06, chest[0] + 0.12, 0, chest[2] + 0.12, 0.15 * B, 0.13 * B, l.light, (s) => (s.nf > 0.75 ? null : undefined));
  if (o.wings) {
    const fl = o.flap ? Math.sin(p.e * TAU) : 0.5 + 0.12 * Math.sin(p.e * TAU) + crouch * 0.3;
    for (const s of [-1, 1]) wingSkin(R, l, [0.02, s * 0.08 * B, bodyU + 0.12 * B], s, o.wings, fl, l.dark);
  }
  R.mark('hit', chest[0] + 0.35, 0, o.headU - low);
}

function qhead(R: Raster, l: BL, p: MPose, o: QuadO, chest: V3, head: V3): void {
  const hr = o.headR;
  R.capsule(...chest, ...head, Math.min(0.1 * o.bulk, hr * 1.05), hr * 0.85, l.main, (s) => (s.nu < -0.45 ? l.acc : undefined));
  R.sphere(...head, hr, l.main, (s) => (s.nu > 0.7 ? l.dark : undefined));
  const dir: V3 = norm([head[0] - chest[0], head[1] - chest[1], 0]);
  const open = p.wind * 0.05;
  const snoutEnd: V3 = add(head, add(mul(dir, o.snout), [0, 0, -hr * 0.35 + open * 0.3]));
  R.capsule(...head, ...snoutEnd, hr * 0.62, hr * 0.42, o.tusks ? l.main : l.acc);
  R.sphere(...add(snoutEnd, mul(dir, 0.02)), hr * (o.tusks ? 0.34 : 0.22), o.tusks ? l.dark : INK);
  if (open > 0.01) {
    R.capsule(head[0], head[1], head[2] - hr * 0.6, snoutEnd[0], snoutEnd[1], snoutEnd[2] - 0.05 - open, hr * 0.34, hr * 0.24, l.dark);
    R.dot(snoutEnd[0] - 0.04 * dir[0], snoutEnd[1], snoutEnd[2] - 0.035, IVORY, 1, 1, 3);
  }
  const side: V3 = [-dir[1], dir[0], 0];
  for (const s of [-1, 1]) {
    if (o.ears === 'point') {
      R.newPart();
      const b0 = add(head, add(mul(side, s * hr * 0.35), [0, 0, hr * 0.7]));
      const b1 = add(head, add(mul(side, s * hr * 0.85), [0, 0, hr * 0.6]));
      const t = add(head, add(add(mul(side, s * hr * 0.85), mul(dir, -hr * 0.4)), [0, 0, hr * 1.8]));
      R.tri(...b0, ...t, ...b1, l.dark);
    }
    if (o.horns) {
      const b = add(head, add(mul(side, s * hr * 0.5), [0, 0, hr * 0.6]));
      const t = add(b, add(add(mul(dir, -hr * 1.6), mul(side, s * hr * 0.6)), [0, 0, hr * 1.2]));
      R.capsule(...b, ...t, hr * 0.22, hr * 0.06, l.boss || l.magic ? l.acc : IVORY);
    }
    if (o.tusks) {
      const b = add(snoutEnd, add(mul(side, s * hr * 0.4), [0, 0, -hr * 0.2]));
      R.capsule(...b, ...add(b, add(mul(dir, hr * 0.4), [0, s * 0.01, hr * 0.65])), 0.018, 0.006, IVORY);
    }
  }
  eyes(R, add(head, mul(dir, hr * 0.25)), hr * 0.85, l.eye, 0.55, hr * 0.15);
  R.mark('head', head[0], head[1], head[2] + hr * 1.6);
}

function boar(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1.3, legU: 0.26, len: 0.2, headR: 0.12, headU: 0.36, snout: 0.17, ears: 'point', tusks: true, spikes: l.dark, tail: 'thin' });
}
function wolf(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1, legU: 0.33, len: 0.2, headR: 0.105, headU: 0.52, snout: 0.17, ears: 'point', tail: 'wolf', ruff: l.big || l.magic, spikes: l.magic && l.v % 2 ? l.acc : null });
}
function hound(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1.05, legU: 0.36, len: 0.21, headR: 0.1, headU: 0.56, snout: 0.16, ears: 'point', horns: true, spikes: l.glow, tail: 'flame' });
  R.glowAt(0, 0, 0.55, 5, l.glow);
}
function lizard(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1, legU: 0.16, len: 0.24, headR: 0.09, headU: 0.24, snout: 0.16, ears: 'none', tail: 'long', sprawl: true, spikes: l.acc });
}
function drake(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1.15, legU: 0.28, len: 0.24, headR: 0.1, headU: 0.5, snout: 0.16, ears: 'none', horns: true, spikes: l.magic ? l.glow : l.acc, tail: 'long', wings: 0.38 });
}
function dragon(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1.3, legU: 0.3, len: 0.26, headR: 0.11, headU: 0.62, snout: 0.18, ears: 'none', horns: true, spikes: l.glow, tail: 'long', wings: 0.75, flap: true, neck: 0.12 });
  for (let i = 0; i < 4; i++) {
    const f = -0.2 + i * 0.12;
    R.newPart();
    R.tri(f - 0.05, -0.05, 0.52, f + 0.05, 0.05, 0.52, f, (i % 2 ? 1 : -1) * 0.04, 0.72 + (i % 2) * 0.06, l.glow);
  }
  R.glowAt(0, 0, 0.6, 7, l.glow);
}
function hydra(R: Raster, l: BL, p: MPose): void {
  quad(R, l, p, { bulk: 1.5, legU: 0.24, len: 0.22, headR: 0.1, headU: 0.55, snout: 0.15, ears: 'none', horns: l.boss, spikes: l.acc, tail: 'long', heads: l.boss ? 5 : 3, neck: 0.22 });
}

// ---------------------------------------------------------------- many legs

function spider(R: Raster, l: BL, p: MPose): void {
  const sw = p.sw * Math.max(0.2, p.amp);
  const rear = p.wind;
  const bob = p.breath * 0.5;
  const abd: V3 = [-0.2, 0, 0.3 + bob];
  const tho: V3 = [0.06, 0, 0.22 + rear * 0.08 + bob];
  const head: V3 = [0.17, 0, 0.21 + rear * 0.12 + bob];
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      const ph = (i % 2 === 0 ? 1 : -1) * s * sw;
      const front = i === 0 && rear > 0.3;
      const root: V3 = [0.1 - i * 0.05, s * 0.06, 0.22 + bob];
      const knee: V3 = [0.18 - i * 0.13 + ph * 0.05, s * 0.28, 0.44 + Math.max(0, ph) * 0.05 + (front ? 0.12 : 0)];
      const foot: V3 = front ? [0.34, s * 0.22, 0.32] : [0.26 - i * 0.18 + ph * 0.09, s * 0.42, 0.0];
      R.capsule(...root, ...knee, 0.024, 0.02, l.dark);
      R.capsule(...knee, ...foot, 0.02, 0.008, l.dark, (smp) => (smp.t > 0.7 ? l.main : undefined), true);
    }
  }
  R.sphere(...abd, 0.2, l.main, (s) => {
    if (s.nu > 0.55 && Math.abs(s.r) < 0.035 + Math.abs(s.f - abd[0]) * 0.3) return l.acc;
    return s.nu < -0.4 ? l.dark : noise(s.f, s.r, s.u, 28) < 0.08 ? l.light : undefined;
  });
  if (l.magic)
    for (let i = 0; i < 3; i++) {
      const a = -0.6 + i * 0.6;
      R.newPart();
      R.tri(abd[0] - 0.05, a * 0.12 - 0.04, abd[2] + 0.12, abd[0] + 0.05, a * 0.12 + 0.04, abd[2] + 0.12, abd[0] - 0.02 + a * 0.04, a * 0.18, abd[2] + 0.3, l.glow);
    }
  R.sphere(...tho, 0.12, l.main);
  R.sphere(...head, 0.08, l.dark);
  for (const s of [-1, 1]) R.capsule(head[0] + 0.05, s * 0.025, head[2] - 0.03, head[0] + 0.1, s * (0.015 + rear * 0.03), head[2] - 0.09, 0.016, 0.005, IVORY);
  for (const [dr, du] of [[-0.03, 0.03], [0.03, 0.03], [-0.055, 0.0], [0.055, 0.0]]) R.dot(head[0] + 0.075, dr, head[2] + du, l.eye, 1, 1, 3, 1, dr * 6, 0.2, 1.2);
  R.mark('head', 0, 0, 0.62);
  R.mark('hit', head[0] + 0.12, 0, head[2]);
}

function scorpion(R: Raster, l: BL, p: MPose): void {
  const sw = p.sw * Math.max(0.2, p.amp);
  const strike = p.wind;
  const bob = p.breath * 0.5;
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const ph = (i % 2 === 0 ? 1 : -1) * s * sw;
      const root: V3 = [0.06 - i * 0.08, s * 0.07, 0.15 + bob];
      const knee: V3 = [0.08 - i * 0.12 + ph * 0.05, s * 0.24, 0.24];
      const foot: V3 = [0.1 - i * 0.16 + ph * 0.08, s * 0.32, 0];
      R.capsule(...root, ...knee, 0.022, 0.018, l.dark);
      R.capsule(...knee, ...foot, 0.018, 0.008, l.dark, undefined, true);
    }
  }
  const seg = (s: Sample) => (Math.abs(Math.sin(s.f * 45)) < 0.2 ? l.accDark : s.nu > 0.5 ? l.light : undefined);
  R.capsule(-0.14, 0, 0.16 + bob, 0.14, 0, 0.15 + bob, 0.11, 0.1, l.main, seg);
  for (const s of [-1, 1]) {
    const sh: V3 = [0.16, s * 0.08, 0.15];
    const el: V3 = [0.26, s * 0.2, 0.18];
    const cl: V3 = [0.4 + strike * 0.05, s * 0.18, 0.16];
    R.capsule(...sh, ...el, 0.03, 0.028, l.main);
    R.capsule(...el, ...cl, 0.03, 0.05, l.main, seg);
    const open = 0.03 + strike * 0.04;
    R.capsule(...cl, cl[0] + 0.1, cl[1] - s * open, cl[2], 0.03, 0.01, l.dark);
    R.capsule(...cl, cl[0] + 0.09, cl[1] + s * open, cl[2] + 0.01, 0.022, 0.008, l.dark, undefined, true);
  }
  const pts: V3[] = [
    [-0.16, 0, 0.18],
    [-0.32, 0, 0.3],
    [-0.34, 0, 0.5],
    lerpV([-0.22, 0, 0.64], [-0.12, 0, 0.66], strike),
    lerpV([-0.08, 0, 0.6], [0.12, 0, 0.5], strike),
  ];
  for (let i = 0; i < pts.length - 1; i++) R.capsule(...pts[i], ...pts[i + 1], 0.07 - i * 0.01, 0.06 - i * 0.012, l.main, seg, i > 0);
  const st = pts[pts.length - 1];
  R.capsule(...st, st[0] + 0.07, 0, st[2] - 0.07, 0.035, 0.006, l.glow);
  R.glowAt(...st, 3, l.glow);
  eyes(R, [0.15, 0, 0.2], 0.09, l.eye, 0.4, 0.03);
  R.mark('head', 0, 0, 0.75);
  R.mark('hit', 0.42, 0, 0.16);
}

function crab(R: Raster, l: BL, p: MPose): void {
  const sw = p.sw * Math.max(0.2, p.amp);
  const snap = p.wind;
  const bob = p.breath * 0.5 + Math.abs(p.cw) * 0.01;
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const ph = (i % 2 === 0 ? 1 : -1) * s * sw;
      const root: V3 = [0.04 - i * 0.08, s * 0.14, 0.18 + bob];
      const knee: V3 = [0.04 - i * 0.1 + ph * 0.06, s * 0.34, 0.26];
      const foot: V3 = [0.04 - i * 0.12 + ph * 0.1, s * 0.44, 0];
      R.capsule(...root, ...knee, 0.026, 0.02, l.dark);
      R.capsule(...knee, ...foot, 0.02, 0.008, l.dark, undefined, true);
    }
  }
  R.capsule(-0.02, -0.17, 0.22 + bob, -0.02, 0.17, 0.22 + bob, 0.15, 0.15, l.main, (s) =>
    (s.nu > 0.5 && noise(s.f, s.r, s.u, 22) < 0.18) || s.nu < -0.3 ? l.acc : undefined,
  );
  for (const s of [-1, 1]) {
    const sh: V3 = [0.1, s * 0.14, 0.2];
    const el: V3 = [0.24, s * 0.26, 0.26 + snap * 0.08];
    const cl: V3 = [0.36 + snap * 0.06, s * 0.2, 0.24 + snap * 0.1];
    R.capsule(...sh, ...el, 0.035, 0.035, l.main);
    R.capsule(...el, ...cl, 0.035, 0.03, l.main);
    R.sphere(...cl, 0.075, l.main, (smp) => (smp.nu > 0.6 ? l.light : undefined));
    const open = 0.04 + snap * 0.06;
    R.capsule(cl[0] + 0.04, cl[1], cl[2] + 0.02, cl[0] + 0.15, cl[1], cl[2] + open, 0.03, 0.01, l.dark);
    R.capsule(cl[0] + 0.04, cl[1], cl[2] - 0.02, cl[0] + 0.14, cl[1], cl[2] - open * 0.6, 0.026, 0.008, l.dark, undefined, true);
    R.capsule(0.1, s * 0.05, 0.32 + bob, 0.13, s * 0.06, 0.42 + bob, 0.012, 0.012, l.dark);
    R.sphere(0.13, s * 0.06, 0.43 + bob, 0.024, INK);
  }
  R.mark('head', 0, 0, 0.55);
  R.mark('hit', 0.45, 0, 0.26);
}

// ---------------------------------------------------------------- two legs

function goblin(R: Raster, l: BL, p: MPose): void {
  const stab = p.wind;
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.dark, pants: l.accDark, torso: l.acc,
    torsoFx: (s) => (noise(s.f, s.r, s.u, 26) < 0.08 ? l.accDark : undefined),
    headR: 0.13, bodyW: 0.85, limb: 0.85, hunch: 0.16, eyes: mat('#ffd24a', { emissive: true }),
    hands: [[0.12, -0.16, 0.48], lerpV([0.2, 0.17, 0.5], [0.4, 0.12, 0.62], stab)],
  }, p);
  const h = o.head;
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(h[0] - 0.02, s * 0.08, h[2] + 0.03, h[0] - 0.08, s * 0.3, h[2] + 0.1, h[0] - 0.01, s * 0.12, h[2] - 0.05, l.main);
  }
  R.capsule(h[0] + 0.1, 0, h[2] - 0.01, h[0] + 0.19, 0, h[2] - 0.05, 0.035, 0.02, l.main);
  blade(R, o.hr, norm(lerpV([0.4, 0.1, 0.6], [1, 0, -0.1], stab)), 0.18, 0.018, STEEL);
  if (l.rare) goldSack(R, [-0.18, 0, 0.7]);
  else R.sphere(-0.12, 0, 0.58, 0.08, mat('#6a4a2c'));
  R.mark('head', h[0], 0, h[2] + 0.18);
  R.mark('hit', ...o.hr);
}

function troll(R: Raster, l: BL, p: MPose): void {
  const sm = p.wind;
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.dark, pants: l.accDark, torso: l.main,
    torsoFx: (s) => (s.nu < -0.3 && s.u < 0.55 ? l.light : noise(s.f, s.r, s.u, 18) < 0.12 ? l.dark : undefined),
    armFx: (s) => (noise(s.f, s.r, s.u, 18) < 0.12 ? l.dark : undefined),
    headR: 0.1, bodyW: 1.5, limb: 1.5, hunch: 0.24, eyes: l.eye,
    hands: [lerpV([0.18, -0.32, 0.12], [0.3, -0.26, 0.95], sm), lerpV([0.2, 0.32, 0.14], [0.3, 0.26, 0.98], sm)],
  }, p);
  const h = o.head;
  for (const s of [-1, 1]) R.capsule(h[0] + 0.08, s * 0.045, h[2] - 0.06, h[0] + 0.12, s * 0.06, h[2] + 0.02, 0.016, 0.006, IVORY);
  R.sphere(h[0] - 0.03, 0, h[2] + 0.07, 0.07, l.acc, (s) => (s.nu < 0.2 ? null : undefined));
  R.capsule(h[0] + 0.09, 0, h[2], h[0] + 0.15, 0, h[2] - 0.04, 0.03, 0.02, l.main);
  R.mark('head', h[0], 0, h[2] + 0.16);
  R.mark('hit', ...o.hr);
}

function ogre(R: Raster, l: BL, p: MPose): void {
  const sm = p.wind;
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.dark, pants: l.accDark, torso: l.main,
    torsoFx: (s) => (Math.abs(s.u - 0.5) < 0.03 ? l.accDark : undefined),
    headR: 0.1, bodyW: 1.75, limb: 1.6, hunch: 0.1, eyes: l.eye,
    hands: [[0.2, -0.3, 0.42], lerpV([0.22, 0.3, 0.42], [-0.05, 0.25, 1.05], sm)],
  }, p);
  R.sphere(o.chest[0] + 0.1, 0, 0.5, 0.2, l.light, (s) => (s.nf < 0.1 ? null : undefined));
  const h = o.head;
  R.capsule(h[0] - 0.02, 0, h[2] + 0.08, h[0] + 0.03, 0, h[2] + 0.2, 0.03, 0.008, IVORY);
  if (l.boss) crown(R, [h[0], 0, h[2] + 0.09], 0.1, GOLD);
  club(R, o.hr, sm > 0.2 ? norm([-0.2 + sm * 0.2, 0.05, 1]) : norm([0.5, 0.15, 0.6]), 0.5, mat('#7a5232'), l.boss);
  R.mark('head', h[0], 0, h[2] + 0.2);
  R.mark('hit', ...o.hr);
}

function soldier(R: Raster, l: BL, p: MPose): void {
  const sw = p.wind;
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.dark, pants: l.accDark, torso: l.acc,
    torsoFx: (s) => (Math.abs(Math.sin(s.u * 50)) < 0.18 ? l.accDark : noise(s.f, s.r, s.u, 24) < 0.06 ? M.rot : undefined),
    armFx: (s) => (s.t < 0.4 ? l.acc : undefined),
    headR: 0.12, bodyW: 1, limb: 0.95, hunch: 0.08, eyes: l.eye,
    hands: [[0.24, -0.16, 0.56], lerpV([0.18, 0.2, 0.5], [-0.02, 0.2, 0.92], sw)],
  }, p);
  const h = o.head;
  R.sphere(h[0] - 0.01, 0, h[2] + 0.02, 0.135, STEEL_DARK, (s) => (s.nu < 0.05 ? null : noise(s.f, s.r, s.u, 30) < 0.15 ? M.rot : undefined));
  blade(R, o.hr, norm(lerpV([0.6, 0.1, 0.4], [-0.2, 0.05, 1], sw)), 0.36, 0.025, STEEL_DARK);
  frontShield(R, [0.3, -0.18, 0.55], l.shield ? 0.2 : 0.13, l.accDark, STEEL_DARK, false);
  R.mark('head', h[0], 0, h[2] + 0.16);
  R.mark('hit', ...o.hr);
}

function knight(R: Raster, l: BL, p: MPose): void {
  const sw = p.wind;
  const capeSway = 0.05 + p.amp * 0.1 + Math.sin(p.e * TAU) * 0.02;
  R.quad([-0.05, -0.17, 0.74], [-0.05, 0.17, 0.74], [-0.22 - capeSway, 0.24, 0.1], [-0.22 - capeSway, -0.24, 0.1], l.accDark, undefined, -1);
  const o = biped(R, {
    skin: l.dark, arm: l.main, hand: l.light, pants: l.main, torso: l.main,
    torsoFx: (s) => ((s.nf > 0.6 && Math.abs(s.r) < 0.025) || Math.abs(s.u - 0.5) < 0.02 ? l.acc : undefined),
    headR: 0.12, bodyW: 1.15, limb: 1.15, hunch: 0.03, eyes: null,
    hands: [[0.26, -0.18, 0.56], lerpV([0.18, 0.21, 0.48], [-0.04, 0.2, 0.98], sw)],
  }, p);
  const h = o.head;
  R.sphere(h[0], 0, h[2], 0.14, l.light, (s) => (s.nf > 0.55 && s.nu > -0.15 && s.nu < 0.05 ? INK : undefined));
  eyes(R, h, 0.13, l.eye, 0.3, -0.04, 2, 1);
  R.capsule(h[0] - 0.04, 0, h[2] + 0.13, h[0] - 0.2, 0, h[2] + 0.2, 0.04, 0.02, l.acc);
  for (const sh of [o.shL, o.shR]) R.sphere(sh[0], sh[1] * 1.12, sh[2] + 0.02, 0.085, l.light);
  if (l.boss) crown(R, [h[0], 0, h[2] + 0.11], 0.1, GOLD);
  const tip = blade(R, o.hr, norm(lerpV([0.6, 0.1, 0.5], [-0.3, 0.05, 1], sw)), 0.55, 0.03, l.magic ? l.glow : STEEL, STEEL);
  if (l.magic) R.glowAt(...tip, 4, l.glow);
  frontShield(R, [0.32, -0.17, 0.58], l.shield ? 0.2 : 0.16, l.main, l.acc, true);
  R.mark('head', h[0], 0, h[2] + 0.22);
  R.mark('hit', ...tip);
}

function bandit(R: Raster, l: BL, p: MPose): void {
  const sw = p.wind;
  const o = biped(R, {
    skin: mat('#c08a5a'), arm: l.main, hand: mat('#a8744a'), pants: l.accDark, torso: l.main,
    torsoFx: (s) => (Math.abs(s.u - 0.45) < 0.025 ? l.acc : undefined),
    headR: 0.12, bodyW: 1, limb: 0.95, hunch: 0.08, eyes: null,
    hands: [[0.14, -0.18, 0.46], lerpV([0.22, 0.2, 0.5], [0.0, 0.2, 0.95], sw)],
  }, p);
  const h = o.head;
  R.sphere(h[0] - 0.01, 0, h[2] + 0.01, 0.14, l.acc, (s) => (s.nf > 0.5 && s.nu > -0.1 && s.nu < 0.3 ? null : undefined));
  R.capsule(h[0] - 0.08, 0, h[2] + 0.04, h[0] - 0.22, 0.03, h[2] - 0.1, 0.04, 0.02, l.acc);
  for (const s of [-1, 1]) R.dot(h[0] + 0.12, s * 0.045, h[2] + 0.02, INK, 2, 1, 3, 1, s * 0.4, 0);
  blade(R, o.hr, norm(lerpV([0.6, 0.1, 0.5], [-0.2, 0.05, 1], sw)), 0.34, 0.03, STEEL, undefined, 0.6);
  R.sphere(0.06, -0.12, 0.42, 0.05, mat('#8a6a3a'), (s) => (s.nu > 0.6 ? COIN : undefined));
  R.mark('head', h[0], 0, h[2] + 0.16);
  R.mark('hit', ...o.hr);
}

function robe(R: Raster, l: BL, p: MPose, top: V3, w: number, m: Mat, trim: Mat, tatter = false): void {
  const sw = p.sw * p.amp;
  R.capsule(...top, -0.03 - sw * 0.04, 0, 0.08, 0.1 * w, 0.18 * w, m, (s) => {
    if (s.u < 0.035 + (tatter ? noise(s.f, s.r, 0, 26) * 0.14 : 0)) return null;
    if (!tatter && s.u < 0.09) return trim;
    if (s.nf > 0.5 && Math.abs(s.r) < 0.03) return Math.abs(s.r) < 0.012 ? trim : l.dark;
    return undefined;
  });
  R.capsule(top[0] - 0.03, -0.15 * w, top[2] - 0.03, top[0] - 0.03, 0.15 * w, top[2] - 0.03, 0.07, 0.07, l.dark);
}

function caster(R: Raster, l: BL, p: MPose, kind: 'witch' | 'mage' | 'lich'): void {
  const cast = p.wind;
  const lich = kind === 'lich';
  if (lich) R.offU += 0.08 + Math.sin(p.e * TAU) * 0.02;
  const bob = p.breath + Math.abs(p.cw) * 0.01 * p.amp;
  const hunch = kind === 'witch' ? 0.08 : 0.02;
  const top: V3 = [0.03 + hunch, 0, 0.7 + bob];
  robe(R, l, p, top, lich ? 1.15 : 1, l.main, l.acc, lich);
  const head: V3 = [0.06 + hunch * 1.5, 0, 0.83 + bob];
  if (lich) {
    R.sphere(...head, 0.12, IVORY, (s) => (s.nf > 0.5 && Math.abs(s.nu + 0.05) < 0.17 && Math.abs(Math.abs(s.nr) - 0.38) < 0.2 ? INK : undefined));
    R.sphere(head[0] - 0.015, 0, head[2] + 0.01, 0.15, l.dark, (s) => (s.nf > 0.3 && s.nu < 0.55 && s.nu > -0.9 ? null : undefined));
    crown(R, [head[0], 0, head[2] + 0.1], 0.11, l.glow, 7);
    for (let i = 0; i < 3; i++) R.capsule(0.12, -0.07, 0.55 + i * 0.05, 0.12, 0.07, 0.55 + i * 0.05, 0.015, 0.015, IVORY, undefined, i > 0);
  } else if (kind === 'witch') {
    R.sphere(...head, 0.11, mat('#9aaa6a'));
    R.capsule(head[0] + 0.09, 0, head[2] - 0.01, head[0] + 0.17, 0, head[2] - 0.06, 0.03, 0.012, mat('#8a9a5a'));
    R.disc([head[0] - 0.01, 0, head[2] + 0.07], [1, 0, 0], [0, 1, 0], 0.22, l.dark, undefined, 16);
    const base: V3 = [head[0] - 0.01, 0, head[2] + 0.09];
    const tip: V3 = [head[0] - 0.12, 0.02, head[2] + 0.42];
    const mid = lerpV(base, tip, 0.6);
    R.capsule(...base, ...mid, 0.12, 0.05, l.dark, (s) => (s.t < 0.15 ? l.acc : undefined));
    R.capsule(...mid, ...tip, 0.05, 0.01, l.dark, undefined, true);
    R.capsule(head[0] - 0.08, 0, head[2], head[0] - 0.14, 0, head[2] - 0.3, 0.06, 0.03, mat('#5a5a4a'));
  } else {
    R.sphere(...head, 0.1, INK);
    R.sphere(head[0] - 0.015, 0, head[2] + 0.01, 0.14, l.main, (s) => (s.nf > 0.35 && s.nu < 0.55 && s.nu > -0.8 ? null : s.nf > 0.25 && s.nu < 0.65 ? l.acc : undefined));
    R.capsule(head[0] - 0.08, 0, head[2] + 0.1, head[0] - 0.2, 0, head[2] + 0.02, 0.06, 0.02, l.main, undefined, true);
  }
  eyes(R, head, lich ? 0.11 : 0.1, l.eye, 0.38, -0.01, kind === 'mage' ? 2 : 1, 1);
  const hr: V3 = lerpV([0.1, 0.19, 0.5], [0.24, 0.16, 0.74], cast);
  const hl: V3 = lerpV([0.08, -0.19, 0.46], [0.32, -0.12, 0.8], cast);
  for (const [s, hh] of [[-1, hl], [1, hr]] as [number, V3][]) {
    const sh: V3 = [top[0] - 0.03, s * 0.15, 0.68 + bob];
    const [el, hd] = ik(sh, hh, 0.17, 0.17, [-0.6, s * 0.5, -0.3]);
    R.capsule(...sh, ...el, 0.048, 0.05, l.main);
    R.capsule(...el, ...hd, 0.05, 0.06, l.main, (smp) => (smp.t > 0.8 ? l.acc : undefined));
    R.sphere(...hd, 0.03, lich ? IVORY : kind === 'witch' ? mat('#9aaa6a') : l.dark);
  }
  let hit: V3;
  if (kind === 'mage') {
    hit = [0.36, 0, 0.66 + cast * 0.15];
    R.sphere(...hit, 0.05 + cast * 0.02, l.glow);
    R.glowAt(...hit, 6 + cast * 5, l.glow);
    for (let i = 0; i < 3; i++) {
      const a = p.e * TAU + (i * TAU) / 3;
      R.dot(hit[0] + Math.cos(a) * 0.12, Math.sin(a) * 0.12, hit[2] + Math.sin(a * 2) * 0.03, l.glow, 2, 2, 5, undefined, undefined, undefined, 1.5);
    }
  } else hit = staff(R, hr, 0.1 + cast * 0.3, lich ? 1.0 : 0.85, l.glow, lich ? 0.06 + cast * 0.015 : 0.04 + cast * 0.01);
  if (cast > 0.3) R.glowAt(...hl, 5 * cast, l.glow);
  R.mark('head', head[0], 0, head[2] + (kind === 'witch' ? 0.45 : 0.22));
  R.mark('hit', ...hit);
}

function skeletonWarrior(R: Raster, l: BL, p: MPose): void {
  if (l.ranged) {
    legacySkeleton(R, p);
    return;
  }
  const sw = p.wind;
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.main, pants: l.main, torso: l.main,
    torsoFx: (s) => (Math.abs(Math.sin(s.u * 70)) > 0.55 && s.u > 0.5 ? null : s.u <= 0.5 && Math.abs(s.r) < 0.02 ? l.dark : s.u <= 0.5 ? null : undefined),
    headR: 0.12, bodyW: 0.8, limb: 0.48, hunch: 0.05, eyes: l.eye,
    headFx: (s) => (s.nf > 0.55 && Math.abs(s.nu + 0.05) < 0.18 && Math.abs(Math.abs(s.nr) - 0.38) < 0.2 ? INK : s.nf > 0.6 && s.nu < -0.45 ? l.dark : undefined),
    hands: [[0.26, -0.16, 0.56], lerpV([0.18, 0.2, 0.5], [-0.04, 0.2, 0.95], sw)],
  }, p);
  for (let i = 0; i < 3; i++) R.capsule(o.chest[0] + 0.02, -0.075, 0.55 + i * 0.055, o.chest[0] + 0.02, 0.075, 0.55 + i * 0.055, 0.02, 0.02, l.main, undefined, i > 0);
  R.capsule(o.pelvis[0], 0, o.pelvis[2] - 0.02, o.chest[0], 0, o.chest[2], 0.022, 0.022, l.dark);
  R.sphere(o.head[0] + 0.07, 0, o.head[2] - 0.08, 0.06, l.dark);
  const tip = blade(R, o.hr, norm(lerpV([0.6, 0.1, 0.4], [-0.25, 0.05, 1], sw)), 0.4, 0.026, STEEL_DARK);
  frontShield(R, [0.3, -0.17, 0.55], l.shield ? 0.2 : 0.14, l.acc, STEEL_DARK, false);
  R.mark('head', o.head[0], 0, o.head[2] + 0.15);
  R.mark('hit', ...tip);
}

function siren(R: Raster, l: BL, p: MPose): void {
  const sing = p.wind;
  const sway = Math.sin(p.e * TAU) * 0.04 + p.sw * 0.04 * p.amp;
  const scale = (s: Sample) => (Math.sin(s.f * 60 + s.r * 40) > 0.6 ? l.light : s.nu < -0.3 ? l.acc : undefined);
  const t0: V3 = [0.02, 0, 0.16];
  const t1: V3 = [-0.18, sway, 0.08];
  const t2: V3 = [-0.36, sway * 2, 0.06];
  const t3: V3 = [-0.48, sway * 2.5, 0.16];
  R.capsule(...t0, ...t1, 0.12, 0.1, l.main, scale);
  R.capsule(...t1, ...t2, 0.1, 0.06, l.main, scale, true);
  R.capsule(...t2, ...t3, 0.06, 0.03, l.main, scale, true);
  R.newPart();
  R.tri(t3[0], t3[1], t3[2], t3[0] - 0.14, t3[1] - 0.12, t3[2] + 0.12, t3[0] - 0.08, t3[1], t3[2] - 0.04, l.acc);
  R.tri(t3[0], t3[1], t3[2], t3[0] - 0.14, t3[1] + 0.12, t3[2] + 0.12, t3[0] - 0.08, t3[1], t3[2] - 0.04, l.acc);
  const skin = mat('#c8e0d8');
  const chest: V3 = [0.06, 0, 0.52 + p.breath];
  R.capsule(...t0, ...chest, 0.1, 0.085, skin, (s) => (s.u > 0.42 && s.u < 0.5 && s.nf > 0 ? l.acc : undefined));
  const head: V3 = [0.09, 0, 0.7 + p.breath];
  R.sphere(...head, 0.1, skin);
  R.sphere(head[0] - 0.02, 0, head[2] + 0.02, 0.115, l.acc, (s) => (s.nf > 0.35 && s.nu < 0.5 ? null : undefined));
  R.capsule(head[0] - 0.06, 0, head[2], head[0] - 0.16, sway, 0.36, 0.09, 0.05, l.acc);
  eyes(R, head, 0.095, l.eye, 0.4, 0);
  for (const s of [-1, 1]) {
    const sh: V3 = [chest[0], s * 0.11, chest[2] + 0.03];
    const hd: V3 = lerpV([0.16, s * 0.2, 0.32], [0.2, s * 0.24, 0.9], sing);
    const [el, h2] = ik(sh, hd, 0.15, 0.15, [-0.5, s * 0.6, -0.2]);
    R.capsule(...sh, ...el, 0.03, 0.026, skin);
    R.capsule(...el, ...h2, 0.026, 0.022, skin);
  }
  if (sing > 0.3) R.glowAt(head[0] + 0.12, 0, head[2], 6 * sing, l.glow);
  R.mark('head', head[0], 0, head[2] + 0.16);
  R.mark('hit', head[0] + 0.15, 0, head[2]);
}

function titan(R: Raster, l: BL, p: MPose): void {
  const sm = p.wind;
  const v = veins(l.glow, p.phase >= 3 ? 0.4 : 0.26);
  const o = biped(R, {
    skin: l.main, arm: l.main, hand: l.dark, pants: l.dark, torso: l.main, torsoFx: v, armFx: v, legFx: v,
    headR: 0.1, bodyW: 1.6, limb: 1.6, hunch: 0.06, eyes: l.eye,
    hands: [lerpV([0.2, -0.32, 0.36], [0.2, -0.26, 1.05], sm), lerpV([0.2, 0.32, 0.36], [0.2, 0.26, 1.05], sm)],
  }, p);
  R.sphere(o.chest[0] + 0.13, 0, o.chest[2] - 0.02, 0.07, l.glow);
  R.glowAt(o.chest[0] + 0.13, 0, o.chest[2] - 0.02, 8, l.glow);
  for (const [sh, hd] of [[o.shL, o.hl], [o.shR, o.hr]]) {
    R.sphere(sh[0], sh[1] * 1.2, sh[2] + 0.03, 0.12, l.acc, v);
    R.sphere(...hd, 0.08, l.dark, v);
    R.glowAt(...hd, 4, l.glow);
  }
  const h = o.head;
  for (const s of [-1, 1]) R.capsule(h[0], s * 0.07, h[2] + 0.06, h[0] - 0.06, s * 0.16, h[2] + 0.2, 0.03, 0.01, l.acc);
  crown(R, [h[0], 0, h[2] + 0.08], 0.09, l.glow);
  R.mark('head', h[0], 0, h[2] + 0.26);
  R.mark('hit', ...o.hr);
}

function guardian(R: Raster, l: BL, p: MPose): void {
  const th = p.wind;
  R.disc([-0.12, 0, 1.0], [0, 1, 0], [0, 0, 1], 0.24, l.acc, (s) => (s.t > 0.75 ? l.glow : s.t < 0.6 ? null : undefined), 18, -1);
  const o = biped(R, {
    skin: l.light, arm: l.main, hand: l.light, pants: l.main, torso: l.main,
    torsoFx: (s) => (Math.abs(s.u - 0.52) < 0.025 || (s.nf > 0.6 && Math.abs(s.r) < 0.02) ? l.acc : undefined),
    legFx: (s) => (s.u < 0.2 ? l.acc : undefined),
    headR: 0.12, bodyW: 1.2, limb: 1.15, hunch: 0, eyes: null,
    hands: [[0.24, -0.18, 0.56], lerpV([0.14, 0.22, 0.6], [0.36, 0.16, 0.7], th)],
  }, p);
  const h = o.head;
  R.sphere(h[0], 0, h[2], 0.135, l.main, (s) => (s.nf > 0.55 && s.nu > -0.18 && s.nu < 0.04 ? INK : s.nu > 0.65 ? l.acc : undefined));
  eyes(R, h, 0.13, l.glow, 0.3, -0.07, 2, 1);
  R.capsule(h[0] - 0.02, 0, h[2] + 0.12, h[0] - 0.12, 0, h[2] + 0.28, 0.04, 0.012, l.acc);
  const d = norm(lerpV([0.08, 0, 1], [1, 0, 0.15], th));
  const a = add(o.hr, mul(d, -0.5));
  const b = add(o.hr, mul(d, 0.62));
  R.capsule(...a, ...b, 0.018, 0.018, l.acc);
  const tip = add(b, mul(d, 0.16));
  R.newPart();
  R.tri(b[0] - 0.03 * d[2], b[1] - 0.035, b[2] + 0.03 * d[0], b[0] + 0.03 * d[2], b[1] + 0.035, b[2] - 0.03 * d[0], ...tip, l.glow);
  R.glowAt(...b, 4, l.glow);
  if (l.shield || l.v % 2) frontShield(R, [0.3, -0.18, 0.58], 0.19, l.main, l.acc, false);
  R.mark('head', h[0], 0, h[2] + 0.3);
  R.mark('hit', ...tip);
}

function sentinel(R: Raster, l: BL, p: MPose): void {
  const sl = p.wind;
  R.offU += 0.15;
  const bob = p.breath * 2 + Math.sin(p.e * TAU) * 0.02;
  R.capsule(0.02, 0, 0.72 + bob, 0, 0, 0.18 + bob, 0.16, 0.03, l.main, (s) => (s.u < 0.32 ? l.glow : Math.abs(s.u - 0.55) < 0.025 || (s.nf > 0.6 && Math.abs(s.r) < 0.02) ? l.acc : undefined));
  R.glowAt(0, 0, 0.18 + bob, 5, l.glow);
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(-0.1, s * 0.1, 0.75 + bob, -0.3, s * 0.42, 1.05 + bob + sl * 0.1, -0.22, s * 0.2, 0.42 + bob, l.acc, undefined, (smp) => (Math.sin(smp.u * 60) > 0.7 ? l.glow : undefined));
    R.sphere(0.02, s * 0.2, 0.76 + bob, 0.075, l.light);
  }
  const head: V3 = [0.04, 0, 0.92 + bob];
  R.sphere(...head, 0.1, l.light, (s) => (s.nf > 0.55 && Math.abs(s.nu) < 0.12 ? l.glow : undefined));
  R.glowAt(head[0] + 0.1, 0, head[2], 3, l.glow);
  R.newPart();
  for (let i = 0; i < 14; i++) R.sphere(head[0] - 0.03 + Math.cos((i / 14) * TAU) * 0.13, Math.sin((i / 14) * TAU) * 0.13, head[2] + 0.17, 0.014, l.glow, undefined, true);
  const hr: V3 = lerpV([0.22, 0.26, 0.55 + bob], [0.3, 0.2, 0.95 + bob], sl);
  R.sphere(0.14, 0.24, 0.62 + bob, 0.04, l.main);
  R.sphere(...hr, 0.04, l.light);
  R.sphere(0.2, -0.24, 0.55 + bob, 0.04, l.light);
  const tip = blade(R, hr, norm(lerpV([0.5, 0.1, 0.7], [0.8, 0, -0.4], sl)), 0.42, 0.028, l.glow, l.acc);
  R.glowAt(...tip, 4, l.glow);
  R.mark('head', head[0], 0, head[2] + 0.22);
  R.mark('hit', ...tip);
}

function golem(R: Raster, l: BL, p: MPose): void {
  const slam = p.wind;
  const sw = p.sw * p.amp;
  const bob = p.breath + Math.abs(p.cw) * 0.02 * p.amp;
  const v = l.magic ? veins(l.glow, 0.18 + (p.phase >= 2 ? 0.12 : 0)) : null;
  const rock = (s: Sample): Mat | undefined => {
    const c = v?.(s);
    if (c) return c;
    const n = noise(s.f, s.r, s.u, 12);
    return n < 0.18 ? l.dark : n > 0.9 ? l.light : s.nu > 0.45 && !l.magic && noise(s.f, s.r, s.u, 9) < 0.45 ? l.acc : undefined;
  };
  for (const s of [-1, 1]) {
    const fs = s < 0 ? sw : -sw;
    R.capsule(0, s * 0.11, 0.34 + bob, fs * 0.12, s * 0.13, 0.08 + Math.max(0, s < 0 ? p.cw : -p.cw) * 0.04 * p.amp, 0.085, 0.095, l.main, rock);
  }
  const lean = 0.06 + slam * 0.1 - p.hurt * 0.06;
  R.sphere(lean * 0.5, 0, 0.5 + bob, 0.2, l.main, rock);
  R.sphere(lean, 0, 0.7 + bob, 0.23, l.main, rock);
  R.sphere(lean - 0.05, 0, 0.82 + bob, 0.18, l.dark, rock, true);
  const head: V3 = [lean + 0.12, 0, 0.9 + bob - slam * 0.05];
  R.sphere(...head, 0.1, l.main, rock);
  eyes(R, head, 0.095, l.eye, 0.4, 0, 2, 1);
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    const b: V3 = [lean - 0.12 - (i >> 1) * 0.08, s * (0.16 + (i >> 1) * 0.04), 0.86 + bob];
    R.newPart();
    R.tri(b[0] - 0.04, b[1] - 0.03, b[2], b[0] + 0.04, b[1] + 0.03, b[2], b[0] - 0.03, b[1] + s * 0.05, b[2] + 0.2 - (i >> 1) * 0.05, l.magic ? l.glow : l.acc);
  }
  for (const s of [-1, 1]) {
    const sh: V3 = [lean - 0.02, s * 0.27, 0.8 + bob];
    const fist: V3 = lerpV([lean + 0.1 + (s > 0 ? -sw : sw) * 0.08, s * 0.33, 0.28], [lean + 0.08, s * 0.24, 1.18], slam);
    const [el, hd] = ik(sh, fist, 0.27, 0.27, [-0.3, s * 0.8, -0.2]);
    R.sphere(...sh, 0.12, l.dark, rock);
    R.capsule(...sh, ...el, 0.09, 0.08, l.main, rock);
    R.capsule(...el, ...hd, 0.08, 0.1, l.main, rock);
    R.sphere(...hd, 0.12, l.dark, rock);
  }
  if (l.magic) R.glowAt(lean + 0.15, 0, 0.7 + bob, 5, l.glow);
  R.mark('head', head[0], 0, head[2] + 0.18);
  R.mark('hit', lean + 0.2, 0, 0.5);
}

// ---------------------------------------------------------------- blobs, worms, sea

function slime(R: Raster, l: BL, p: MPose): void {
  const hop = p.anim === 'move' ? Math.abs(Math.sin(p.e * TAU)) : 0;
  const squash = p.anim === 'move' ? 1 - hop : p.wind;
  const h = hop * 0.14;
  const w = 0.24 * (1 + 0.18 * squash);
  const top = 0.2 + h + (1 - squash) * 0.05 + p.breath * 2;
  const gel = (s: Sample): Mat | undefined => {
    if (s.nu > 0.55 && s.nf < 0.2 && s.nr < 0.1) return l.acc;
    if (noise(s.f, s.r, s.u, 26) < 0.05) return l.light;
    return s.nu < -0.3 ? l.dark : undefined;
  };
  R.capsule(0, -w * 0.3, 0.1 + h, 0, w * 0.3, 0.1 + h, w * 0.85, w * 0.85, l.main, gel);
  R.sphere(0, 0, top, w * 0.82, l.main, gel, true);
  if (l.magic) {
    R.sphere(-0.03, 0.04, top - 0.03, w * 0.32, l.glow);
    R.glowAt(-0.03, 0.04, top - 0.03, 4, l.glow);
  }
  const face: V3 = [w * 0.7, 0, top + 0.02];
  for (const s of [-1, 1]) R.dot(face[0], s * 0.06, face[2], INK, 2, 3, 4, 1, s * 0.3, 0);
  R.dot(face[0] + 0.01, 0, face[2] - 0.08, l.dark, 3, 1, 4, 1, 0, -0.2);
  R.mark('head', 0, 0, top + w);
  R.mark('hit', w, 0, top);
}

function mushroom(R: Raster, l: BL, p: MPose): void {
  const sw = p.sw * p.amp;
  const bounce = Math.abs(p.cw) * 0.02 * p.amp + p.breath;
  const puff = p.wind;
  const stem = l.acc;
  for (const s of [-1, 1]) {
    const fs = s < 0 ? sw : -sw;
    R.sphere(fs * 0.08, s * 0.07, 0.04 + Math.max(0, s < 0 ? p.cw : -p.cw) * 0.04 * p.amp, 0.05, l.accDark);
  }
  R.capsule(0, 0, 0.08 + bounce, 0.01, 0, 0.36 + bounce, 0.12, 0.1, stem, (s) => (s.nu < -0.4 ? l.accDark : undefined));
  for (const s of [-1, 1]) R.capsule(0.03, s * 0.11, 0.26 + bounce, 0.1 + puff * 0.08, s * 0.17, 0.2 + bounce + puff * 0.12, 0.025, 0.022, stem);
  const capU = 0.44 + bounce - puff * 0.04;
  R.sphere(0, 0, capU, 0.24, l.main, (s) => {
    if (s.nu < -0.05) return s.nu < -0.3 ? null : l.dark;
    return noise(s.f, s.r, s.u, 14) < 0.14 ? IVORY : undefined;
  });
  for (const s of [-1, 1]) R.dot(0.12, s * 0.045, 0.3 + bounce, INK, 2, 2, 4, 1, s * 0.3, 0);
  if (puff > 0.4) R.glowAt(0, 0, capU + 0.2, 6 * puff, l.glow);
  R.mark('head', 0, 0, capU + 0.28);
  R.mark('hit', 0.2, 0, 0.3);
}

function leech(R: Raster, l: BL, p: MPose): void {
  const n = 6;
  const lunge = p.wind * 0.12;
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const f = -0.38 + i * 0.13 + (i === n - 1 ? lunge : 0);
    const wave = Math.sin(p.e * TAU + i * 1.1) * (0.05 * p.amp + 0.015);
    pts.push([f, wave, 0.1 + (i === n - 1 ? lunge * 0.8 : 0) + Math.abs(Math.sin(p.e * TAU * 2 + i)) * 0.03 * p.amp]);
  }
  const slick = (s: Sample): Mat | undefined => (s.nu > 0.7 ? l.light : Math.abs(Math.sin(s.f * 52)) < 0.15 ? l.dark : s.nu < -0.3 ? l.acc : undefined);
  for (let i = 0; i < n - 1; i++) {
    const r0 = 0.07 + 0.05 * Math.sin((i / (n - 1)) * Math.PI);
    const r1 = 0.07 + 0.05 * Math.sin(((i + 1) / (n - 1)) * Math.PI);
    R.capsule(...pts[i], ...pts[i + 1], r0, r1, l.main, slick, i > 0);
  }
  const m = pts[n - 1];
  R.disc([m[0] + 0.06, m[1], m[2]], [0, 1, 0], [0, 0, 1], 0.07, l.accDark, (s) => (s.t < 0.45 ? INK : undefined), 12, 0.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    R.dot(m[0] + 0.065, m[1] + Math.cos(a) * 0.045, m[2] + Math.sin(a) * 0.045, IVORY, 1, 1, 4);
  }
  R.mark('head', 0, 0, 0.35);
  R.mark('hit', m[0] + 0.08, m[1], m[2]);
}

function worm(R: Raster, l: BL, p: MPose): void {
  const lunge = p.wind;
  const sway = Math.sin(p.e * TAU) * 0.05 + p.sw * 0.04 * p.amp;
  const pts: V3[] = [
    [-0.08, 0, -0.05],
    [-0.08, sway * 0.5, 0.3],
    lerpV([0.0, sway, 0.62], [0.1, sway, 0.58], lunge),
    lerpV([0.12, sway * 0.6, 0.88], [0.34, 0, 0.6], lunge),
  ];
  const ring = (s: Sample): Mat | undefined => (Math.abs(Math.sin(s.u * 34 + s.f * 20)) < 0.16 ? l.dark : s.nu < -0.3 || s.nf < -0.5 ? l.acc : undefined);
  for (let i = 0; i < pts.length - 1; i++) R.capsule(...pts[i], ...pts[i + 1], 0.2 - i * 0.015, 0.19 - i * 0.02, l.main, ring, i > 0);
  const head = pts[pts.length - 1];
  const d = norm([pts[3][0] - pts[2][0] + 0.15, 0, pts[3][2] - pts[2][2]]);
  const mouth = add(head, mul(d, 0.12));
  R.disc(mouth, [0, 1, 0], norm(cross(d, [0, 1, 0])), 0.15, l.accDark, (s) => (s.t < 0.55 ? INK : undefined), 14, 0.5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const o: V3 = add(mouth, [-Math.sin(a) * 0.1 * d[2], Math.cos(a) * 0.1, Math.sin(a) * 0.1 * d[0]]);
    R.capsule(...o, ...add(o, add(mul(d, 0.05), mul(sub3(mouth, o), 0.5))), 0.014, 0.004, IVORY);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    R.sphere(Math.cos(a) * 0.24 - 0.08, Math.sin(a) * 0.24, 0.02, 0.07, DIRT);
  }
  R.mark('head', head[0], 0, head[2] + 0.2);
  R.mark('hit', ...mouth);
}

function serpent(R: Raster, l: BL, p: MPose): void {
  const strike = p.wind;
  const ph = p.e * TAU;
  const scale = (s: Sample): Mat | undefined => (s.nu < -0.3 ? l.acc : Math.sin(s.f * 50 + s.r * 30) > 0.75 ? l.light : undefined);
  for (let k = 0; k < 2; k++) {
    const f0 = -0.65 + k * 0.26;
    const a: V3 = [f0, Math.sin(ph + k) * 0.04, 0];
    const m: V3 = [f0 + 0.12, Math.sin(ph + k + 0.5) * 0.04, 0.2 + 0.03 * Math.sin(ph + k)];
    const b: V3 = [f0 + 0.24, Math.sin(ph + k + 1) * 0.04, 0];
    R.capsule(...a, ...m, 0.07, 0.09, l.main, scale);
    R.capsule(...m, ...b, 0.09, 0.07, l.main, scale, true);
    R.newPart();
    R.tri(m[0] - 0.06, m[1], m[2] + 0.07, m[0] + 0.06, m[1], m[2] + 0.07, m[0] - 0.02, m[1], m[2] + 0.18, l.acc);
  }
  const n0: V3 = [-0.1, 0, 0];
  const n1: V3 = lerpV([0.02, 0, 0.42], [0.12, 0, 0.36], strike);
  const head: V3 = lerpV([0.14, 0, 0.72], [0.42, 0, 0.42], strike);
  R.capsule(...n0, ...n1, 0.12, 0.1, l.main, scale);
  R.capsule(...n1, ...head, 0.1, 0.08, l.main, scale, true);
  R.sphere(...head, 0.1, l.main);
  const d = norm([head[0] - n1[0] + 0.2, 0, head[2] - n1[2] - 0.1]);
  const snout = add(head, mul(d, 0.16));
  R.capsule(...head, ...snout, 0.07, 0.04, l.main);
  if (strike > 0.3) R.capsule(head[0], 0, head[2] - 0.06, snout[0], 0, snout[2] - 0.08, 0.04, 0.02, l.dark);
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(head[0] - 0.02, s * 0.04, head[2] + 0.05, head[0] - 0.16, s * 0.15, head[2] + 0.16, head[0] - 0.1, s * 0.05, head[2] - 0.02, l.acc);
  }
  eyes(R, head, 0.095, l.eye, 0.55, 0.02);
  R.disc([-0.1, 0, 0.005], [1, 0, 0], [0, 1, 0], 0.22, mat('#6ab8d8', { flat: true }), (s) => (s.t < 0.72 ? null : undefined), 16);
  R.mark('head', head[0], 0, head[2] + 0.2);
  R.mark('hit', ...snout);
}

function kraken(R: Raster, l: BL, p: MPose): void {
  const lash = p.wind;
  const ph = p.e * TAU;
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2;
    const fr = i === 0 || i === n - 1;
    let prev: V3 = [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.22];
    for (let j = 1; j <= 4; j++) {
      const t = j / 4;
      const curl = Math.sin(ph + i * 1.3 + j) * 0.06;
      const lift = fr && lash > 0 ? lash * t * 0.6 : 0;
      const rr = 0.15 + t * 0.5;
      const pt: V3 = [Math.cos(a + curl) * rr, Math.sin(a + curl) * rr, Math.max(0.03, 0.2 - t * 0.2 + (j === 4 ? 0.12 + curl : 0) + lift)];
      R.capsule(...prev, ...pt, 0.07 * (1 - t * 0.6) + 0.02, 0.07 * (1 - t * 0.75) + 0.015, l.main, (s) => (s.nu < -0.2 && Math.sin(s.f * 70 + s.r * 70) > 0.3 ? l.acc : undefined), j > 1);
      prev = pt;
    }
  }
  const mantle: V3 = [-0.04, 0, 0.5 + p.breath * 2];
  const spots = (s: Sample): Mat | undefined => (noise(s.f, s.r, s.u, 16) < 0.1 ? l.acc : s.nu > 0.7 ? l.light : undefined);
  R.sphere(...mantle, 0.3, l.main, spots);
  R.capsule(mantle[0] - 0.05, 0, mantle[2] + 0.15, mantle[0] - 0.2, 0, mantle[2] + 0.38, 0.2, 0.06, l.main, spots, true);
  eyes(R, [mantle[0] + 0.02, 0, mantle[2] - 0.05], 0.3, l.eye, 0.45, 0, 3, 2);
  R.glowAt(mantle[0] + 0.28, 0, mantle[2] - 0.05, 6, l.eye);
  R.mark('head', 0, 0, 1.0);
  R.mark('hit', 0.5, 0, 0.3);
}

function treant(R: Raster, l: BL, p: MPose): void {
  const sw = p.sw * p.amp;
  const sm = p.wind;
  const bob = p.breath + Math.abs(p.cw) * 0.015 * p.amp;
  const bark = (s: Sample): Mat | undefined => (Math.abs(Math.sin(s.r * 60 + s.f * 40 + noise(s.f, 0, s.u, 8) * 3)) < 0.2 ? l.dark : noise(s.f, s.r, s.u, 20) < 0.06 ? l.acc : undefined);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const step = (i % 2 ? sw : -sw) * 0.1;
    R.capsule(0, Math.sin(a) * 0.08, 0.3 + bob, Math.cos(a) * 0.26 + step, Math.sin(a) * 0.26, 0.02, 0.09, 0.035, l.main, bark);
  }
  R.capsule(0, 0, 0.22 + bob, 0.03 + sm * 0.05, 0, 0.98 + bob, 0.2, 0.16, l.main, bark);
  const fu = 0.78 + bob;
  for (const s of [-1, 1]) R.dot(0.18 + sm * 0.03, s * 0.06, fu, l.eye, 2, 2, 5, 1, s * 0.3, 0, 1.6);
  R.dot(0.18, 0, fu - 0.12, INK, 3, 2, 5, 1, 0, -0.1);
  for (const s of [-1, 1]) {
    const sh: V3 = [0.02, s * 0.15, 0.78 + bob];
    const el: V3 = [0.12, s * 0.38, 0.62 + bob + sm * 0.3];
    const hd: V3 = lerpV([0.3, s * 0.34, 0.32 + (s > 0 ? sw : -sw) * 0.05], [0.24, s * 0.26, 1.2], sm);
    R.capsule(...sh, ...el, 0.07, 0.05, l.main, bark);
    R.capsule(...el, ...hd, 0.05, 0.03, l.main, bark);
    for (let c = -1; c <= 1; c++) R.capsule(...hd, hd[0] + 0.1, hd[1] + c * 0.05, hd[2] - 0.04 + c * 0.03, 0.02, 0.006, l.dark, undefined, c > -1);
    R.sphere(...el, 0.08, l.acc, (smp) => (noise(smp.f, smp.r, smp.u, 30) < 0.25 ? l.glow : undefined));
  }
  const leaf = (s: Sample): Mat | undefined => {
    const n = Math.sin(s.f * 53 + 1) * Math.sin(s.r * 49 + 2) * Math.sin(s.u * 51);
    return n > 0.5 ? l.glow : n < -0.3 || s.nu < -0.4 ? l.accDark : undefined;
  };
  for (const [f, r, u, q] of [[0, 0, 1.12, 0.24], [0.08, -0.2, 1.0, 0.17], [0.08, 0.2, 1.0, 0.17], [-0.16, 0, 1.02, 0.18], [0, 0, 1.3, 0.14]])
    R.sphere(f + sm * 0.04, r, u + bob, q, l.acc, leaf);
  R.mark('head', 0, 0, 1.45);
  R.mark('hit', 0.32, 0.3, 0.4);
}

// ---------------------------------------------------------------- flyers, spirits

function bat(R: Raster, l: BL, p: MPose): void {
  const flap = Math.sin(p.e * TAU);
  const dead = p.anim === 'death';
  R.offU = dead ? 0.72 * (1 - smooth(p.e)) + 0.08 : 0.72 + flap * 0.04;
  R.sphere(0, 0, 0, 0.1, l.main, (s) => (s.nu < -0.3 ? l.light : undefined));
  const head: V3 = [0.09, 0, 0.07];
  R.sphere(...head, 0.075, l.main);
  for (const s of [-1, 1]) {
    const ft = dead ? 0 : flap;
    const root: V3 = [0, s * 0.05, 0.03];
    const tip: V3 = [-0.03, s * 0.44, 0.07 + ft * 0.28];
    const mid: V3 = [-0.16, s * 0.27, -0.04 + ft * 0.13];
    R.newPart();
    R.tri(...root, ...tip, ...mid, l.dark);
    R.tri(...root, ...mid, -0.1, s * 0.08, -0.02, l.dark);
    R.capsule(...root, ...tip, 0.012, 0.008, l.main);
    R.newPart();
    R.tri(head[0] - 0.01, s * 0.03, head[2] + 0.04, head[0] - 0.02, s * 0.075, head[2] + 0.14, head[0] + 0.03, s * 0.06, head[2] + 0.04, l.main);
  }
  eyes(R, head, 0.07, l.eye, 0.45, 0.01);
  R.mark('head', 0, 0, 0.2);
  R.mark('hit', ...head);
}

function wyvern(R: Raster, l: BL, p: MPose): void {
  const flap = Math.sin(p.e * TAU);
  const dive = p.wind;
  R.offU += flap * 0.03 + (p.anim === 'death' ? 0 : 0.2);
  const belly = (s: Sample): Mat | undefined => (s.nu < -0.25 ? l.acc : s.nu > 0.85 ? l.dark : undefined);
  for (const s of [-1, 1]) {
    const hip: V3 = [-0.06, s * 0.08, 0.3];
    const foot: V3 = [0.02 + dive * 0.15, s * 0.1, 0.02];
    const [kn, an] = ik(hip, foot, 0.17, 0.17, [1, 0, 0]);
    R.capsule(...hip, ...kn, 0.05, 0.035, l.main);
    R.capsule(...kn, ...an, 0.035, 0.025, l.dark);
    for (let c = -1; c <= 1; c++) R.capsule(...an, an[0] + 0.07, an[1] + c * 0.03, an[2] - 0.02, 0.012, 0.005, IVORY, undefined, c > -1);
  }
  R.capsule(-0.2, 0, 0.36, 0.16, 0, 0.42, 0.11, 0.12, l.main, belly);
  const wag = Math.sin(p.e * TAU) * 0.08;
  R.capsule(-0.2, 0, 0.34, -0.45, wag, 0.3, 0.08, 0.04, l.main, belly);
  R.capsule(-0.45, wag, 0.3, -0.68, wag * 2, 0.36, 0.04, 0.012, l.main, belly, true);
  R.newPart();
  R.tri(-0.66, wag * 2 - 0.06, 0.36, -0.66, wag * 2 + 0.06, 0.36, -0.8, wag * 2, 0.4, l.glow);
  const neck: V3 = [0.3, 0, 0.6];
  const head: V3 = lerpV([0.4, 0, 0.7], [0.5, 0, 0.48], dive);
  R.capsule(0.14, 0, 0.44, ...neck, 0.08, 0.06, l.main, belly);
  R.capsule(...neck, ...head, 0.06, 0.07, l.main, belly, true);
  R.sphere(...head, 0.08, l.main);
  R.capsule(...head, head[0] + 0.15, 0, head[2] - 0.03, 0.055, 0.035, l.main);
  for (const s of [-1, 1]) R.capsule(head[0] - 0.03, s * 0.04, head[2] + 0.05, head[0] - 0.18, s * 0.08, head[2] + 0.14, 0.022, 0.006, l.acc);
  eyes(R, head, 0.08, l.eye, 0.65, 0.01);
  if (dive > 0.4) {
    R.sphere(head[0] + 0.2, 0, head[2] - 0.04, 0.05, l.glow);
    R.glowAt(head[0] + 0.2, 0, head[2] - 0.04, 5, l.glow);
  }
  spineSpikes(R, -0.2, 0.12, (f) => 0.5 + f * 0.1, 4, 0.08, l.acc);
  for (const s of [-1, 1]) wingSkin(R, l, [0.04, s * 0.09, 0.5], s, 0.72, flap, l.dark);
  R.mark('head', head[0], 0, head[2] + 0.2);
  R.mark('hit', head[0] + 0.18, 0, head[2]);
}

function elemental(R: Raster, l: BL, p: MPose): void {
  const cast = p.wind;
  const bob = Math.sin(p.e * TAU) * 0.025 + p.breath;
  R.offU += 0.12;
  const flick = (s: Sample): Mat | undefined => {
    const n = Math.sin(s.u * 40 - p.e * TAU * 2 + s.r * 20) + Math.sin(s.f * 30 + s.u * 25);
    return Math.abs(n) < 0.22 ? l.glow : s.nu > 0.5 ? l.acc : s.nu < -0.4 ? l.dark : undefined;
  };
  R.sphere(0, 0, 0.12 + bob, 0.07, l.main, flick);
  R.sphere(0.01, 0, 0.32 + bob, 0.13, l.main, flick);
  R.sphere(0.02, 0, 0.56 + bob, 0.2, l.main, flick);
  R.sphere(0.12, 0, 0.56 + bob, 0.07, l.glow);
  R.glowAt(0.12, 0, 0.56 + bob, 7, l.glow);
  const head: V3 = [0.05, 0, 0.84 + bob];
  R.sphere(...head, 0.11, l.main, flick);
  eyes(R, head, 0.1, l.glow, 0.4, 0, 2, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const base: V3 = i < 3 ? [head[0] - 0.02 + Math.cos(a) * 0.06, Math.sin(a) * 0.07, head[2] + 0.07] : [0.0, (i === 3 ? -1 : 1) * 0.2, 0.7 + bob];
    R.newPart();
    R.tri(base[0] - 0.04, base[1] - 0.03, base[2], base[0] + 0.04, base[1] + 0.03, base[2], base[0] - 0.03, base[1], base[2] + 0.16 + 0.04 * Math.sin(p.e * TAU * 2 + i), l.acc, undefined, (s) => (s.v > 0.6 ? l.glow : undefined));
  }
  for (const s of [-1, 1]) {
    const sh: V3 = [0.02, s * 0.27, 0.68 + bob];
    const hd: V3 = lerpV([0.14, s * 0.32, 0.38 + bob], [0.36, s * 0.18, 0.75 + bob], cast);
    R.sphere(...sh, 0.075, l.main, flick);
    R.sphere(...lerpV(sh, hd, 0.55), 0.06, l.main, flick);
    R.sphere(...hd, 0.065, l.acc, flick);
    if (cast > 0.3) R.glowAt(...hd, 4 * cast, l.glow);
  }
  R.mark('head', head[0], 0, head[2] + 0.22);
  R.mark('hit', 0.36, 0.18, 0.75);
}

function spirit(R: Raster, l: BL, p: MPose): void {
  const bob = Math.sin(p.e * TAU) * 0.03 + p.breath;
  const reach = p.wind;
  R.offU += 0.15;
  const top: V3 = [0.04, 0, 0.74 + bob];
  R.capsule(...top, -0.06, 0, 0.08, 0.08, 0.17, l.main, (s) => {
    if (s.u < 0.06 + noise(s.f, s.r, 0, 22) * 0.18) return null;
    if (s.u < 0.24) return noise(s.f, s.r, s.u, 18) < 0.5 ? l.light : l.acc;
    return s.nu > 0.5 ? l.light : undefined;
  });
  const head: V3 = [0.06, 0, 0.88 + bob];
  R.sphere(...head, 0.11, l.light);
  eyes(R, head, 0.1, l.glow, 0.42, 0, 1, 2);
  R.newPart();
  for (let i = 0; i < 16; i++) R.sphere(head[0] + Math.cos((i / 16) * TAU) * 0.13, Math.sin((i / 16) * TAU) * 0.13, head[2] + 0.17, 0.013, l.glow, undefined, true);
  for (const s of [-1, 1]) {
    const sh: V3 = [0.03, s * 0.12, 0.7 + bob];
    const hd: V3 = lerpV([0.06, s * 0.24, 0.42 + bob], [0.32, s * 0.14, 0.78 + bob], reach);
    R.capsule(...sh, ...lerpV(sh, hd, 0.5), 0.04, 0.035, l.main);
    R.capsule(...lerpV(sh, hd, 0.5), ...hd, 0.035, 0.02, l.light);
    R.glowAt(...hd, 3, l.glow);
  }
  for (let i = 0; i < 3; i++) {
    const a = p.e * TAU + (i * TAU) / 3;
    R.dot(Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0.5 + Math.sin(a * 2) * 0.12 + bob, l.glow, 1, 1, 6, undefined, undefined, undefined, 1.4);
  }
  R.mark('head', head[0], 0, head[2] + 0.24);
  R.mark('hit', 0.32, 0.14, 0.78);
}

function cloaked(R: Raster, l: BL, p: MPose, wraith: boolean): void {
  const crouch = p.wind;
  const lean = 0.12 + crouch * 0.1;
  const sw = p.sw * p.amp;
  const bob = p.breath + (wraith ? Math.sin(p.e * TAU) * 0.03 : Math.abs(p.cw) * 0.012 * p.amp);
  if (wraith) R.offU += 0.15;
  const top: V3 = [lean, 0, 0.72 - crouch * 0.1 + bob];
  const bot: V3 = [-0.06 - sw * 0.05, 0, wraith ? 0.02 : 0.08];
  R.capsule(...top, ...bot, 0.1, 0.2, l.main, (s) => {
    if (s.u < (wraith ? 0.1 : 0.04) + noise(s.f, s.r, 0, 26) * (wraith ? 0.28 : 0.16)) return null;
    if (s.u < 0.24) return noise(s.f, s.r, s.u, 20) < 0.5 ? l.dark : l.acc;
    return s.nf > 0.6 && Math.abs(s.r) < 0.015 ? l.dark : undefined;
  });
  R.capsule(lean - 0.02, -0.15, 0.68 + bob, lean - 0.02, 0.15, 0.68 + bob, 0.07, 0.07, l.dark);
  const head: V3 = [lean + 0.06 + crouch * 0.05, 0, 0.84 - crouch * 0.12 + bob];
  R.sphere(...head, 0.135, l.main, (s) => (s.nf > 0.45 && s.nu < 0.45 && s.nu > -0.7 ? INK : undefined));
  R.capsule(head[0] - 0.08, 0, head[2] + 0.08, head[0] - 0.22, 0, head[2] + 0.02, 0.06, 0.02, l.main, undefined, true);
  eyes(R, [head[0] + 0.02, 0, head[2] - 0.01], 0.12, l.eye, 0.32, 0, 2, 1);
  for (const s of [-1, 1]) {
    const sh: V3 = [lean - 0.02, s * 0.15, 0.66 + bob];
    const hand: V3 = [lean + 0.22 + crouch * 0.15 + (s > 0 ? sw : -sw) * 0.05, s * 0.18, 0.42 + crouch * 0.35];
    const [el, hd] = ik(sh, hand, 0.18, 0.18, [-0.5, s * 0.6, -0.3]);
    R.capsule(...sh, ...el, 0.04, 0.032, l.dark);
    R.capsule(...el, ...hd, 0.032, 0.025, l.dark);
    for (let c = -1; c <= 1; c++) R.capsule(...hd, hd[0] + (wraith ? 0.13 : 0.08), hd[1] + c * 0.025, hd[2] - 0.05, 0.01, 0.004, l.light, undefined, c > -1);
    if (wraith) R.capsule(...el, el[0] - 0.05, el[1] + s * 0.04, el[2] - 0.25, 0.012, 0.012, STEEL_DARK, (smp) => (Math.sin(smp.t * 40) > 0 ? STEEL : undefined));
  }
  R.glowAt(head[0] + 0.1, 0, head[2], wraith ? 6 : 3, l.eye);
  R.mark('head', head[0], 0, head[2] + 0.17);
  R.mark('hit', lean + 0.3, 0.18, 0.5);
}

// ---------------------------------------------------------------- build

const DRAW: Record<MonsterShape, (R: Raster, l: BL, p: MPose) => void> = {
  boar, wolf, hound, lizard, drake, dragon, hydra, spider, scorpion, crab, goblin, troll, ogre, soldier, knight, bandit,
  witch: (R, l, p) => caster(R, l, p, 'witch'),
  mage: (R, l, p) => caster(R, l, p, 'mage'),
  lich: (R, l, p) => caster(R, l, p, 'lich'),
  skeleton: skeletonWarrior, siren, titan, guardian, sentinel, golem, slime, mushroom, leech, worm, serpent, kraken, treant,
  bat, wyvern, elemental, spirit,
  shade: (R, l, p) => cloaked(R, l, p, false),
  wraith: (R, l, p) => cloaked(R, l, p, true),
};

export const BEAST_SHAPES = Object.keys(DRAW) as MonsterShape[];

/** Builds a sprite from an art recipe (lookKey keys the material cache; def adds data traits: boss, shield, rare…). */
export function buildBeastArt(art: MonsterArt, lookKey: string, def: MonsterDef | undefined, dir: number, anim: MonsterAnim, frame: number, phase: number, ink: number): PixelSprite {
  const l = lookOf(lookKey, art, def);
  return rasterBeast((R, p) => DRAW[art.shape](R, l, p), SHAPE_BOX[art.shape], squeeze(art.scale), art.shape === 'bat', dir, anim, frame, phase, ink);
}

function rasterBeast(draw: (R: Raster, p: MPose) => void, box: Pick<LayerArt, 'top' | 'ext' | 'fly'>, sc: number, noFall: boolean, dir: number, anim: MonsterAnim, frame: number, phase: number, ink: number): PixelSprite {
  const pose = poseFor(anim, frame, phase);
  const fall = anim === 'death' && !noFall ? smooth(Math.min(1, pose.e * 1.3)) * (Math.PI / 2) * 0.95 : 0;
  const ppk = 44 * sc;
  const E = Math.max(box.ext, box.top) + 0.2;
  const W = Math.ceil(2 * E * ppk) + 14;
  const up = Math.ceil((box.top + (box.fly ?? 0) + 0.25) * 0.87 * ppk + E * 0.5 * ppk) + 10;
  const H = up + Math.ceil(E * 0.5 * ppk) + 12;
  const R = RASTER;
  R.begin(W, H, W >> 1, up, (dir * Math.PI) / 4, sc, fall);
  if (anim === 'hurt') R.offF = -0.06;
  draw(R, pose);
  return R.finish(ink);
}

export function buildBeast(kind: MonsterKind, dir: number, anim: MonsterAnim, frame: number, phase: number, ink: number): PixelSprite {
  const own = layerArt(kind);
  if (own) return rasterBeast(own.draw, own, beastScale(kind), !!own.noFall, dir, anim, frame, phase, ink);
  return buildBeastArt(beastArt(kind)!, kind, MONSTERS[kind], dir, anim, frame, phase, ink);
}

/** A small emoji per shape (edge arrows, bestiary list); Emoji ≤ 12.0 only (Windows 10). */
export const SHAPE_ICON: Record<MonsterShape, string> = {
  boar: '🐗', wolf: '🐺', hound: '🐺', spider: '🕷️', goblin: '👺', mushroom: '🍄', treant: '🌳', golem: '🗿', troll: '👹',
  bat: '🦇', drake: '🐉', ogre: '👹', slime: '🟢', lizard: '🦎', soldier: '💀', witch: '🧙', leech: '🐛', hydra: '🐉',
  elemental: '🔥', wyvern: '🐉', knight: '🛡️', scorpion: '🦂', bandit: '🗡️', worm: '🐛', crab: '🦀', siren: '🧜',
  serpent: '🐍', kraken: '🐙', titan: '👹', shade: '👤', skeleton: '💀', mage: '🧙', lich: '☠️', guardian: '🗿',
  spirit: '👻', dragon: '🐉', sentinel: '👼', wraith: '👻',
};
/** Emoji for any kind: the hand-made list's caller decides; beasts by shape. */
export function beastIcon(kind: MonsterKind): string {
  const a = beastArt(kind);
  return layerArt(kind)?.icon ?? (a ? SHAPE_ICON[a.shape] : '👹');
}
