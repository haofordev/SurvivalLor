/**
 * Pixel-art people (players): outfits from the class data (classOutfit.ts), body m/f, skin, 8 hair styles, worn armor tier, held weapon, and the
 * animation poses (idle, walk, run, attack per weapon, cast, hurt, death, reach). Built into PixelSprites by Raster.
 */
import { CLASSES, LOOK_HAIR_COLORS, LOOK_SKINS } from '../../../../shared/index';
import { eqOf, type EqTier } from '../../../../shared/equipment';
import { KIND_OF_BASE, TIER_LOOK, TWO_HANDED, drawEqBow, drawEqShield, drawEqWeapon } from './equip';
import type { ClassId, ItemId, NpcRole, RaceId } from '../../../../shared/index';
import { classOutfit, drawClassGear, headCover, type ClassGear } from './classOutfit';
import { drawNpcExtras, npcHatted, npcOutfit } from './npcOutfits';
import { RACE_BODY, VAMPIRE_CAPE, drawArmParts, drawBlob, drawFishTail, drawHipWrap, drawRaceParts, drawSerpent, faceShader, raceHair, raceMats, ribShader, skinShader, type LowerCtx } from './raceBody';
import { RASTER, mat, type Mat, type PixelSprite, type Raster, type Sample } from './raster';

export type V3 = [number, number, number];

export type WeaponKind = 'none' | 'sword' | 'greatsword' | 'knife' | 'spear' | 'bow' | 'staff' | 'axe' | 'pick' | 'hammer' | 'waraxe' | 'crossbow' | 'wand' | 'holystaff' | 'grimoire' | 'item' | 'rod' | 'mallet' | 'hoe' | 'sack' | 'dual';
/** sleep (survival 2026-12-18): lying on the back, breathing (2 frames). swim, float: moving and resting under water. */
/**
 * back / sweep / chop / thrust (combat rework 2026-12-23): the other swings of shared/action.ts MOVESET, with whatever weapon is held; 'attack' is
 * the weapon's own first motion. seat / eat: on a chair (hips at its seat, the foot point under it). talk / tend: standing people's gestures. dodge: a low lunge. guard: the weapon, shield or staff raised.
 */
export type HumanAnim = 'idle' | 'walk' | 'run' | 'attack' | 'cast' | 'hurt' | 'death' | 'reach' | 'sleep' | 'sit' | 'back' | 'sweep' | 'chop' | 'thrust' | 'dodge' | 'guard' | 'seat' | 'eat' | 'talk' | 'tend' | 'swim' | 'float';
export const HUMAN_ANIMS: HumanAnim[] = ['idle', 'walk', 'run', 'attack', 'cast', 'hurt', 'death', 'reach', 'sleep', 'sit', 'back', 'sweep', 'chop', 'thrust', 'dodge', 'guard', 'seat', 'eat', 'talk', 'tend', 'swim', 'float'];
export const HUMAN_FRAMES: Record<HumanAnim, number> = { idle: 4, walk: 8, run: 8, attack: 6, cast: 4, hurt: 1, death: 6, reach: 4, sleep: 2, sit: 2, back: 6, sweep: 6, chop: 6, thrust: 6, dodge: 4, guard: 1, seat: 2, eat: 4, talk: 4, tend: 4, swim: 8, float: 4 };
/** Swings: e runs 0..1 over their frames; wind-up up to about 0.3, the blow around 0.55, then the recovery. */
const SWINGS = new Set<HumanAnim>(['attack', 'back', 'sweep', 'chop', 'thrust']);

/** Tools on the hand; weapons are equipment (KIND_OF_BASE by eqOf, with their tier). */
const TOOL_OF: Partial<Record<string, { kind: WeaponKind; tier: EqTier }>> = {
  stone_axe: { kind: 'axe', tier: 1 },
  stone_pickaxe: { kind: 'pick', tier: 1 },
  iron_axe: { kind: 'axe', tier: 3 },
  iron_pickaxe: { kind: 'pick', tier: 3 },
  fishing_rod: { kind: 'rod', tier: 1 },
};
export const WEAPON_KINDS: WeaponKind[] = [
  'none', 'sword', 'greatsword', 'knife', 'spear', 'bow', 'staff', 'axe', 'pick', 'hammer', 'waraxe', 'crossbow', 'wand', 'holystaff', 'grimoire', 'item', 'rod', 'mallet', 'hoe', 'sack', 'dual',
];

export function weaponKind(held: ItemId | null | undefined): WeaponKind {
  if (!held) return 'none';
  const e = eqOf(held);
  if (e) return KIND_OF_BASE[e.base] ?? 'item';
  return TOOL_OF[held]?.kind ?? 'item';
}

/** Equipment (or tool) tier of an item for its look, 1..10. */
export function weaponTier(held: ItemId | null | undefined): EqTier {
  return eqOf(held)?.tier ?? (held ? (TOOL_OF[held]?.tier ?? 1) : 1);
}

export interface HumanSpec {
  cls: ClassId | null;
  /** Ascension stage 0 (none), 4, 5, 6: glowing trim, shoulder gems, light shards. */
  asc?: number;
  body: 'm' | 'f';
  skin: number;
  hair: number;
  hairColor: number;
  /** Worn armor tier 0 (none) .. 10 (equipment.ts): shoulder caps, chest piece and trim in the tier's metal. */
  tier: number;
  weapon: WeaponKind;
  /** Tier of the held weapon 1..10 (missing = 1). */
  wt?: number;
  /** Shield tier 0 (none) .. 10; on the back while a two-handed weapon is held. */
  shield?: number;
  /** Worn cloak (gear part 'cloak', survival 2026-12-18): 0 none, 1 warm cloak, 2 raincoat, 3 winter coat. Missing = 0. */
  cloak?: number;
  /** Worn helmet tier 0 (none) .. 10 (phase 4): replaces the class head piece. Missing = 0. */
  helm?: number;
  /** Worn bag tier 0 (none) .. 10 (phase 4), drawn on the back. Missing = 0. */
  bag?: number;
  /** Settlement NPC: the profession's outfit (art/npcOutfits.ts) instead of a class outfit. */
  npc?: NpcRole | null;
  /** Missing = human (raceBody.ts). */
  race?: RaceId;
  /** Atlanteans of the reef: a mermaid tail instead of legs. */
  tail?: boolean;
  /** Under water: feet off the ground in every pose. */
  wet?: boolean;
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
const STEEL_DARK = mat('#6f7986', { shiny: true });
const GOLD = mat('#e0b040', { shiny: true });
const LEATHER = mat('#6b4426');
const LEATHER_DARK = mat('#4a2e1a');
const WOOD = mat('#8a5a32');
const WOOD_DARK = mat('#5e3a20');
const FLETCH = mat('#f0ece0');
const FLETCH_RED = mat('#c83a2a');
const MOUTH = mat('#9a4a44', { flat: true });

export interface Outfit {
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
  /** Rim of the shoulder caps. */
  pauldronTrim?: Mat;
  /** Knee caps (plate, bone). */
  knee?: Mat;
  cape: Mat | null;
  capeTrim: Mat | null;
  capeLen: number; // bottom u
  hood: Mat | null;
  robe: Mat | null;
  skirt: Mat | null;
  skirtTrim?: Mat;
  quiver: boolean;
  /** Torso detail shader (class look). */
  torso: (s: Sample, sh: TorsoCtx) => Mat | undefined;
  sleeveWide: number;
  /** Hood rim color. */
  hoodRim?: Mat;
  /** Robe hem band and front seam (robes only). */
  robeHem?: Mat;
  robeSeam?: Mat;
  /** Cuff of wide sleeves. */
  cuff?: Mat;
  /** Short mantle over the shoulders. */
  mantle?: Mat;
  /** Fur collar. */
  collar?: Mat;
  /** Class head, back and shoulder pieces (classOutfit.ts). */
  gear?: ClassGear;
}

export interface TorsoCtx {
  beltU: number;
  chestU: number;
  tier: number;
}

const LINEN = mat('#bfa47a');
const LINEN_DARK = mat('#8f7656');
const BROWN = mat('#5b4634');
const VEST = mat('#8a5a32');

/** Survivor clothes (no class yet); worn armor changes the vest. */
function survivorOutfit(tier: number): Outfit {
  const look = tier >= 2 ? TIER_LOOK[tier as EqTier] : null;
  const vest = look?.metal ?? (tier === 1 ? VEST : null);
  return {
    shirt: LINEN, sleeve: LINEN, forearm: null, glove: null, pants: BROWN, shin: BROWN, boots: LEATHER_DARK, belt: LEATHER_DARK, buckle: mat('#c8b070'),
    pauldron: look?.metal ?? null, pauldronR: 0.055, cape: null, capeTrim: null, capeLen: 0, hood: null, robe: null, skirt: null, quiver: false, sleeveWide: 0,
    torso: (s, c) => {
      if (look && tier >= 8 && (s.u > c.chestU + 0.035 || Math.abs(s.u - c.beltU) < 0.024)) return look.metal; // collar, waist trim
      if (Math.abs(s.u - c.beltU) < 0.018) return s.nf > 0.8 && Math.abs(s.r) < 0.022 ? GOLD : LEATHER_DARK;
      if (vest && Math.abs(s.r) > 0.028 - (s.nf < 0 ? 1 : 0)) return look && Math.abs(Math.abs(s.r) - 0.034) < 0.009 && s.nf > 0.2 ? look.trim : vest;
      if (s.nf > 0.6 && Math.abs(s.r) < 0.01 && s.u > c.chestU - 0.04) return LINEN_DARK; // collar slit
      return undefined;
    },
  };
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
  /** Dual blades: direction of the left-hand blade. */
  wdL: V3;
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
  /** Animation phase (radians) of tails, coils and wings. */
  ph: number;
  move: boolean;
  /** Lying forward in the water. */
  swim: boolean;
  /** Height factor of gel bodies. */
  squash: number;
}

const IDLE_WD: Record<WeaponKind, V3> = {
  none: [0.3, 0, -1],
  item: [0.4, 0.3, 0.5],
  sword: [0.3, 0.32, 0.9],
  greatsword: [-0.62, 0.22, 0.75],
  knife: [0.72, 0.4, 0.35],
  dual: [0.72, 0.4, 0.35],
  spear: [0.12, 0.05, 1],
  bow: [1, 0, 0],
  staff: [0.1, 0.06, 1],
  axe: [-0.3, 0.22, 0.93],
  waraxe: [0.2, 0.36, 0.9],
  crossbow: [0.9, -0.28, -0.35],
  wand: [0.6, 0.2, 0.7],
  holystaff: [0.1, 0.06, 1],
  grimoire: [1, 0, 0],
  pick: [-0.3, 0.22, 0.93],
  hammer: [-0.55, 0.2, 0.8],
  rod: [0.75, 0.12, 0.66],
  mallet: [-0.25, 0.22, 0.94],
  hoe: [0.1, 0.06, 1],
  sack: [1, 0, 0],
};

function attackKind(w: WeaponKind): 'slash' | 'thrust' | 'bow' | 'shoot' | 'staff' | 'punch' | 'chop' | 'reach' {
  switch (w) {
    case 'sword':
    case 'greatsword':
    case 'knife':
    case 'dual':
      return 'slash';
    case 'spear':
      return 'thrust';
    case 'bow':
      return 'bow';
    case 'crossbow':
      return 'shoot';
    case 'staff':
    case 'holystaff':
    case 'wand':
    case 'grimoire':
      return 'staff';
    case 'axe':
    case 'waraxe':
    case 'pick':
    case 'hammer':
    case 'mallet':
    case 'hoe':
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
    wd: IDLE_WD[w], wdL: [0.72, -0.4, 0.35], draw: false, nock: w === 'bow', sway: 0, nod: 0, charge: 0, ph: e * Math.PI * 2, move: anim === 'walk' || anim === 'run', swim: false, squash: 1,
  };
  // a shield arm: a worn shield with a one-handed weapon
  const guard = shieldInHand(spec);
  // weapon ready poses
  if (w === 'sword' || w === 'knife' || w === 'axe' || w === 'waraxe' || w === 'pick' || w === 'wand' || w === 'mallet' || w === 'item') p.hr = [0.12, 0.17, 0.47];
  else if (w === 'greatsword' || w === 'hammer') p.hr = [0.12, 0.15, 0.62]; // resting on the shoulder
  else if (w === 'crossbow') {
    p.hr = [0.1, 0.15, 0.52];
    p.hl = [0.27, -0.03, 0.5];
  } else if (w === 'grimoire') {
    p.hr = [0.19, 0.1, 0.56];
    p.hl = [0.19, -0.13, 0.56];
  } else if (w === 'spear' || w === 'staff' || w === 'holystaff' || w === 'hoe') p.hr = [0.08, 0.19, 0.52];
  else if (w === 'rod') p.hr = [0.16, 0.14, 0.52];
  if (w === 'bow') {
    p.hl = [0.14, -0.17, 0.5];
    p.nock = false;
  }
  if (w === 'dual') p.hl = [0.12, -0.17, 0.47];
  if (guard) p.hl = [0.14, -0.16, 0.52];
  const both = w === 'bow' || w === 'crossbow' || w === 'grimoire' || w === 'dual'; // the left hand is busy too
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
      if (!guard && !both) p.hl = run ? [0.06 + armSw, -0.19, 0.55 + Math.abs(armSw) * 0.3] : [0.03 + armSw, -0.2, 0.45];
      else p.hl = [p.hl[0] + armSw * 0.3, p.hl[1], p.hl[2]];
      break;
    }
    case 'attack':
    case 'back':
    case 'sweep':
    case 'chop':
    case 'thrust': {
      const k = anim === 'attack' ? attackKind(w) : anim;
      p.sway = 0.4;
      if (k === 'sweep' || k === 'back') {
        // Level cuts at arm's length: from the right side across (sweep), or back from the left (back).
        const f = k === 'sweep' ? 1 : -1;
        p.hr = track<V3>([[0, [-0.04, f > 0 ? 0.27 : -0.14, 0.7]], [0.3, [0.08, f > 0 ? 0.3 : -0.2, 0.72]], [0.55, [0.38, 0.03, 0.62]], [0.8, [0.2, f > 0 ? -0.18 : 0.28, 0.56]], [1, p.hr]], e);
        p.wd = track<V3>([[0, [-0.5, 0.8 * f, 0.35]], [0.3, [0.05, 0.98 * f, 0.2]], [0.55, [1, 0, 0]], [0.8, [0.3, -0.95 * f, -0.1]], [1, IDLE_WD[w]]], e);
        p.twist = track<number>([[0, 0.45 * f], [0.3, 0.35 * f], [0.55, -0.15 * f], [0.8, -0.45 * f], [1, 0]], e);
        if (w === 'dual') {
          p.hl = track<V3>([[0, [-0.04, f > 0 ? 0.1 : -0.27, 0.62]], [0.3, [0.1, f > 0 ? 0.12 : -0.3, 0.64]], [0.55, [0.36, -0.08, 0.58]], [0.8, [0.18, f > 0 ? -0.3 : 0.12, 0.54]], [1, [0.12, -0.17, 0.47]]], e);
          p.wdL = p.wd;
        } else if (!guard && TWO_HANDED.has(w)) p.hl = add(p.hr, mul(norm(p.wd), -0.13));
        p.lean = track<number>([[0, -0.02], [0.5, 0.08], [1, 0.02]], e);
        p.fl = f > 0 ? [0.1, -0.09, 0] : [-0.07, -0.09, 0];
        p.fr = f > 0 ? [-0.08, 0.09, 0] : [0.1, 0.09, 0];
      } else if (k === 'slash') {
        p.hr = track<V3>([[0, [-0.04, 0.2, 0.92]], [0.3, [0.1, 0.24, 0.92]], [0.55, [0.36, 0.03, 0.62]], [0.8, [0.24, -0.15, 0.46]], [1, [0.14, 0.14, 0.5]]], e);
        p.wd = track<V3>([[0, [-0.35, 0.25, 0.9]], [0.3, [0.3, 0.3, 0.9]], [0.55, [0.9, -0.3, -0.05]], [0.8, [0.45, -0.7, -0.5]], [1, IDLE_WD[w]]], e);
        p.twist = track<number>([[0, 0.35], [0.3, 0.25], [0.55, -0.25], [0.8, -0.4], [1, 0]], e);
        if (w === 'greatsword') {
          // wide two-handed sweep from behind the shoulder
          p.hr = track<V3>([[0, [-0.06, 0.16, 0.9]], [0.3, [0.06, 0.2, 0.94]], [0.55, [0.34, 0.04, 0.58]], [0.8, [0.22, -0.1, 0.42]], [1, [0.12, 0.15, 0.6]]], e);
          p.wd = track<V3>([[0, [-0.75, 0.35, 0.5]], [0.3, [-0.2, 0.6, 0.8]], [0.55, [0.95, 0, -0.15]], [0.8, [0.35, -0.85, -0.3]], [1, IDLE_WD[w]]], e);
          p.hl = add(p.hr, mul(norm(p.wd), -0.12));
        } else if (w === 'dual') {
          // right blade cuts across, then the left one follows
          p.hr = track<V3>([[0, [0.02, 0.22, 0.6]], [0.3, [0.38, 0.06, 0.62]], [0.5, [0.3, -0.06, 0.56]], [1, [0.12, 0.17, 0.47]]], e);
          p.wd = track<V3>([[0, [0.6, 0.6, 0.2]], [0.3, [1, -0.1, 0]], [0.5, [0.6, -0.8, 0]], [1, IDLE_WD[w]]], e);
          p.hl = track<V3>([[0, [0.12, -0.17, 0.47]], [0.4, [0.02, -0.22, 0.6]], [0.7, [0.38, -0.06, 0.62]], [0.88, [0.3, 0.06, 0.56]], [1, [0.12, -0.17, 0.47]]], e);
          p.wdL = track<V3>([[0, [0.72, -0.4, 0.35]], [0.4, [0.6, -0.6, 0.2]], [0.7, [1, 0.1, 0]], [0.88, [0.6, 0.8, 0]], [1, [0.72, -0.4, 0.35]]], e);
          p.twist = track<number>([[0, 0.3], [0.3, -0.25], [0.7, 0.3], [1, 0]], e);
        } else if (w === 'knife') {
          // quick low stab across
          p.hr = track<V3>([[0, [0.02, 0.22, 0.6]], [0.35, [0.38, 0.06, 0.62]], [0.65, [0.3, -0.1, 0.56]], [1, [0.12, 0.17, 0.47]]], e);
          p.wd = track<V3>([[0, [0.6, 0.6, 0.2]], [0.35, [1, -0.1, 0]], [0.65, [0.6, -0.8, 0]], [1, IDLE_WD[w]]], e);
        }
        p.lean = track<number>([[0, -0.03], [0.5, 0.07], [1, 0.02]], e);
        p.fl = [0.09, -0.08, 0];
        p.fr = [-0.07, 0.08, 0];
      } else if (k === 'thrust') {
        p.hr = track<V3>([[0, [-0.08, 0.14, 0.64]], [0.35, [0.36, 0.06, 0.68]], [0.6, [0.34, 0.06, 0.68]], [1, [0.06, 0.16, 0.6]]], e);
        p.wd = [1, -0.08, 0.06];
        if (w === 'spear') p.hl = add(p.hr, [0.2, -0.08, 0.02]);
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
      } else if (k === 'shoot') {
        // shouldered: aim, kick back, lower to reload
        p.hr = track<V3>([[0, [0.1, 0.1, 0.76]], [0.25, [0.04, 0.1, 0.78]], [0.5, [0.1, 0.1, 0.76]], [1, [0.1, 0.15, 0.55]]], e);
        p.wd = track<V3>([[0, [1, -0.06, 0]], [0.25, [1, -0.06, 0.2]], [0.5, [1, -0.06, 0]], [1, IDLE_WD[w]]], e);
        p.hl = add(p.hr, mul(norm(p.wd), 0.2));
        p.twist = -0.2;
        p.lean = track<number>([[0, 0.04], [0.25, -0.05], [1, 0]], e);
        p.fl = [0.08, -0.09, 0];
        p.fr = [-0.07, 0.09, 0];
      } else if (k === 'staff' && w === 'grimoire') {
        p.hr = track<V3>([[0, p.hr], [0.35, [0.26, 0.1, 0.7]], [0.7, [0.26, 0.1, 0.7]], [1, p.hr]], e);
        p.hl = track<V3>([[0, p.hl], [0.35, [0.34, -0.12, 0.86]], [0.7, [0.34, -0.12, 0.86]], [1, p.hl]], e);
        p.charge = Math.sin(Math.min(1, e / 0.7) * Math.PI);
      } else if (k === 'staff' && w === 'wand') {
        p.hr = track<V3>([[0, [0.02, 0.2, 0.76]], [0.35, [0.36, 0.06, 0.72]], [0.7, [0.34, 0.08, 0.68]], [1, [0.12, 0.17, 0.47]]], e);
        p.wd = track<V3>([[0, [-0.2, 0.3, 0.9]], [0.35, [1, 0, 0.1]], [0.7, [1, 0, 0]], [1, IDLE_WD[w]]], e);
        p.charge = Math.sin(Math.min(1, e / 0.7) * Math.PI);
      } else if (k === 'staff') {
        p.hr = track<V3>([[0, [0.08, 0.19, 0.55]], [0.35, [0.3, 0.12, 0.8]], [0.7, [0.3, 0.12, 0.8]], [1, [0.08, 0.19, 0.55]]], e);
        p.wd = track<V3>([[0, IDLE_WD[w]], [0.35, [0.55, 0, 0.85]], [0.7, [0.55, 0, 0.85]], [1, IDLE_WD[w]]], e);
        if (!guard) p.hl = track<V3>([[0, [0.03, -0.2, 0.45]], [0.35, [0.27, -0.14, 0.76]], [0.7, [0.27, -0.14, 0.76]], [1, [0.03, -0.2, 0.45]]], e);
        p.lean = track<number>([[0, 0], [0.35, 0.06], [1, 0]], e);
        p.charge = Math.sin(Math.min(1, e / 0.7) * Math.PI);
      } else if (k === 'chop') {
        p.hr = track<V3>([[0, [-0.02, 0.12, 0.98]], [0.4, [0.04, 0.1, 1.02]], [0.65, [0.34, 0.05, 0.5]], [1, [0.22, 0.1, 0.46]]], e);
        p.wd = track<V3>([[0, [-0.45, 0, 0.9]], [0.4, [-0.1, 0, 1]], [0.65, [0.7, 0, -0.7]], [1, [0.75, 0.1, -0.5]]], e);
        if (!guard) p.hl = add(p.hr, [-0.04, -0.1, -0.05]);
        p.lean = track<number>([[0, -0.05], [0.4, -0.06], [0.65, 0.1], [1, 0.04]], e);
        p.fl = [0.08, -0.08, 0];
        p.fr = [-0.05, 0.08, 0];
      } else if (k === 'reach') {
        p.hr = track<V3>([[0, p.hr], [0.45, [0.3, 0.1, 0.56]], [1, p.hr]], e);
        p.lean = 0.05 * Math.sin(e * Math.PI);
      } else {
        p.hr = track<V3>([[0, [0.06, 0.13, 0.66]], [0.35, [0.4, 0.05, 0.7]], [0.6, [0.38, 0.05, 0.7]], [1, [0.06, 0.13, 0.62]]], e);
        if (!guard) p.hl = [0.13, -0.1, 0.68];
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
      if (!guard && !both) p.hl = [0.18, -0.2, 0.86 - 0.03 * b];
      else p.hl = [0.24, -0.14, 0.72];
      p.wd = [0.25, 0.05, 1];
      p.lean = -0.03;
      p.nod = -0.15;
      p.charge = 1;
      p.sway = 0.3 + 0.2 * b;
      break;
    }
    case 'dodge': {
      // A low lunge: deep knees, arms trailing, up again at the end.
      const t = Math.sin(Math.min(1, e * 1.15 + 0.2) * Math.PI);
      p.bob = -0.17 * t;
      p.lean = 0.3 * t;
      p.fl = [0.24 * t, -0.09, 0];
      p.fr = [-0.26 * t, 0.09, 0.05 * t];
      p.hr = lerpV(p.hr, [-0.14, 0.24, 0.42], t);
      if (!both) p.hl = lerpV(p.hl, [-0.1, -0.24, 0.44], t);
      p.nod = 0.25 * t;
      p.sway = 1.1 * t;
      break;
    }
    case 'guard': {
      p.bob = -0.035;
      p.lean = -0.02;
      p.fl = [0.1, -0.1, 0];
      p.fr = [-0.09, 0.1, 0];
      if (guard) {
        p.hl = [0.26, -0.06, 0.66];
        p.hr = [0.02, 0.22, 0.5];
        p.twist = 0.2;
      } else if (w === 'bow') {
        p.hl = [0.31, -0.05, 0.74];
        p.hr = [-0.02, 0.1, 0.78];
        p.draw = p.nock = true;
        p.twist = -0.35;
      } else if (w === 'crossbow') {
        p.hr = [0.1, 0.1, 0.76];
        p.wd = [1, -0.06, 0];
        p.hl = add(p.hr, [0.2, -0.01, 0]);
        p.twist = -0.2;
      } else if (attackKind(w) === 'staff') {
        p.hr = [0.28, 0.08, 0.72];
        p.wd = w === 'grimoire' ? p.wd : [0.1, -0.05, 1];
        p.hl = w === 'grimoire' ? [0.3, -0.12, 0.8] : [0.27, -0.12, 0.62];
        p.charge = 1;
      } else if (w === 'dual') {
        p.hr = [0.26, 0.09, 0.62];
        p.wd = [0.2, -0.75, 0.65];
        p.hl = [0.27, -0.09, 0.62];
        p.wdL = [0.2, 0.75, 0.65];
      } else {
        // the weapon held level across the chest
        p.hr = [0.27, 0.13, 0.66];
        p.wd = [0.12, -0.9, 0.4];
        if (TWO_HANDED.has(w)) p.hl = add(p.hr, mul(norm(p.wd), 0.24));
      }
      break;
    }
    case 'hurt':
      p.lean = -0.12;
      p.hr = [-0.02, 0.24, 0.58];
      if (!guard) p.hl = [-0.02, -0.24, 0.58];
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
    case 'sit': {
      // on the ground, knees up, hands on the knees
      p.bob = -0.27 + 0.004 * Math.sin(ph);
      p.fl = [0.3, -0.1, 0];
      p.fr = [0.3, 0.1, 0];
      p.hl = [0.2, -0.12, 0.3];
      p.hr = [0.2, 0.12, 0.3];
      p.nod = 0.15;
      break;
    }
    case 'swim': {
      // breast stroke with a flutter kick
      p.fall = -0.98;
      p.swim = true;
      const glide = 0.5 + 0.5 * Math.cos(ph);
      const h: V3 = [0.12, 0.09 + 0.2 * (1 - glide), 0.7 + 0.36 * glide];
      p.hr = [...h];
      p.hl = guard || both ? [0.16, -0.14, 0.62] : [h[0], -h[1], h[2]];
      if (w !== 'none') p.hr = [0.14, 0.2, 0.52];
      p.wd = [0.25, 0.1, 1];
      p.fl = [-0.03 + 0.11 * Math.sin(ph * 2), -0.07, -0.05];
      p.fr = [-0.03 - 0.11 * Math.sin(ph * 2), 0.07, -0.05];
      p.nod = 0.6;
      p.sway = 0.75 + 0.15 * Math.sin(ph);
      break;
    }
    case 'float': {
      // treading water
      const s = Math.sin(ph);
      p.bob = 0.018 * s;
      p.lean = 0.05;
      p.hr = [p.hr[0] + 0.05, p.hr[1] + 0.05, p.hr[2] + 0.08 + 0.02 * s];
      if (!guard && !both) p.hl = [0.09, -0.27, 0.55 - 0.03 * s];
      p.sway = 0.35 + 0.15 * s;
      break;
    }
    case 'seat':
    case 'eat': {
      // hips on the seat, thighs forward, feet on the floor
      p.bob = -0.05 + 0.004 * Math.sin(ph);
      p.fl = [0.26, -0.085, 0];
      p.fr = [0.26, 0.085, 0];
      p.hl = [0.2, -0.11, 0.44];
      p.hr = [0.2, 0.11, 0.44];
      p.nod = 0.1;
      if (anim === 'eat') {
        const up = 0.5 - 0.5 * Math.cos(ph); // plate to mouth
        p.hr = [0.24 - 0.06 * up, 0.12 - 0.09 * up, 0.5 + 0.26 * up];
        p.hl = [0.25, -0.1, 0.48];
        p.nod = 0.3 - 0.2 * up;
      }
      break;
    }
    case 'talk': {
      const b = Math.sin(ph);
      p.bob = -0.006 * (0.5 + 0.5 * b);
      p.hr = [0.2 + 0.03 * b, 0.2 + 0.05 * Math.cos(ph), 0.56 + 0.07 * b];
      p.hl = [0.12, -0.18, 0.47 - 0.03 * b];
      p.nod = 0.12 * b;
      p.sway = 0.05;
      break;
    }
    case 'tend': {
      // both hands busy at the height of a table
      p.lean = 0.07;
      p.hr = [0.28 + 0.05 * Math.cos(ph), 0.1 + 0.07 * Math.sin(ph), 0.54];
      p.hl = [0.27, -0.12, 0.5 + 0.02 * Math.sin(ph)];
      p.nod = 0.3;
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
  if (spec.wet && anim !== 'swim' && anim !== 'sleep' && anim !== 'sit' && anim !== 'death') {
    // no ground under the feet
    const k = Math.sin(ph) * 0.05;
    p.fl = [-0.05 + k, -0.07, 0.03 + k * 0.4];
    p.fr = [0.06 - k, 0.075, 0.09 - k * 0.4];
  }
  if (spec.race && spec.race !== 'human') fitRace(p, spec.race, anim, e);
  if (w === 'sack' && anim !== 'death') {
    // both arms around a load in front of the chest
    p.hr = [0.22, 0.1, 0.56 + p.bob];
    p.hl = [0.22, -0.1, 0.56 + p.bob];
    p.lean -= 0.03;
  }
  return p;
}

// ---------------------------------------------------------------- weapon drawing

/** Draws a weapon held at grip g along direction d; returns the tip. side = blade-flat axis (faces the camera). */
function drawWeapon(R: Raster, w: WeaponKind, g: V3, d: V3, side: V3, pose: HumanPose, tier: EqTier): V3 | null {
  d = norm(d);
  const look = TIER_LOOK[tier];
  const at = (k: number, s = 0): V3 => [g[0] + d[0] * k + side[0] * s, g[1] + d[1] * k + side[1] * s, g[2] + d[2] * k + side[2] * s];
  const cap = (a: V3, b: V3, ra: number, rb: number, m: Mat, same = false) => R.capsule(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, m, undefined, same);
  switch (w) {
    case 'sword':
    case 'greatsword':
    case 'knife':
    case 'dual':
    case 'waraxe':
    case 'spear':
    case 'hammer':
    case 'staff':
    case 'wand':
    case 'holystaff':
    case 'grimoire':
    case 'crossbow':
      return drawEqWeapon(R, w, tier, g, d, side, pose.charge);
    case 'mallet': {
      // smith's / builder's hammer
      cap(at(-0.08), at(0.3), 0.015, 0.015, WOOD);
      cap(at(0.31, -0.085), at(0.31, 0.085), 0.045, 0.045, STEEL_DARK);
      return at(0.36);
    }
    case 'hoe': {
      cap(at(-0.3), at(0.6), 0.015, 0.015, WOOD);
      R.quad(at(0.6, -0.02), at(0.56, -0.02), at(0.5, 0.16), at(0.56, 0.17), STEEL_DARK);
      cap(at(0.6, -0.02), at(0.56, 0.14), 0.02, 0.016, STEEL_DARK);
      return at(0.6);
    }
    case 'sack': {
      // a crate held in both arms
      const f0 = g[0] + 0.0;
      const u0 = g[2] - 0.09;
      const q = (f: number, r: number, u: number): V3 => [f0 + f, r, u0 + u];
      const crate = (s: Sample) => (s.t < 0.12 || s.t > 0.88 || s.v < 0.14 || s.v > 0.86 ? WOOD_DARK : undefined);
      R.quad(q(0, -0.15, 0.22), q(0.24, -0.15, 0.22), q(0.24, 0.15, 0.22), q(0, 0.15, 0.22), WOOD, crate);
      R.quad(q(0.24, -0.15, 0), q(0.24, 0.15, 0), q(0.24, 0.15, 0.22), q(0.24, -0.15, 0.22), WOOD, crate);
      R.quad(q(0, -0.15, 0), q(0.24, -0.15, 0), q(0.24, -0.15, 0.22), q(0, -0.15, 0.22), WOOD, crate);
      R.quad(q(0, 0.15, 0), q(0.24, 0.15, 0), q(0.24, 0.15, 0.22), q(0, 0.15, 0.22), WOOD, crate);
      return null;
    }
    case 'axe': {
      cap(at(-0.06), at(0.33), 0.016, 0.016, WOOD);
      const top = 0.28;
      R.quad(at(top + 0.045, 0.015), at(top + 0.075, 0.12), at(top - 0.085, 0.12), at(top - 0.045, 0.015), look.metal);
      cap(at(top + 0.07, 0.12), at(top - 0.08, 0.12), 0.012, 0.012, look.trim === TIER_LOOK[1].trim ? mat('#c4c0b6', { shiny: true }) : look.metal);
      return at(top, 0.12);
    }
    case 'pick': {
      cap(at(-0.06), at(0.33), 0.016, 0.016, WOOD);
      const top = at(0.3);
      const dn = mul(d, -0.05);
      cap(top, add(add(top, mul(side, 0.15)), dn), 0.022, 0.009, look.metal);
      cap(top, add(add(top, mul(side, -0.13)), dn), 0.022, 0.011, look.metal, true);
      return add(add(top, mul(side, 0.15)), dn);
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

/** Moves a human pose onto a race's proportions. */
function fitRace(p: HumanPose, race: RaceId, anim: HumanAnim, e: number): void {
  const b = RACE_BODY[race];
  p.hr = [p.hr[0], p.hr[1] * b.sh, p.hr[2] + b.dz];
  p.hl = [p.hl[0], p.hl[1] * b.sh, p.hl[2] + b.dz];
  if (anim !== 'sleep' && anim !== 'death' && anim !== 'swim') p.lean += b.stoop;
  if (b.lower === 'blob') {
    if (anim === 'idle') p.squash = 1 + 0.025 * Math.sin(p.ph);
    else if (p.move) p.squash = 1 + 0.06 * Math.sin(p.ph * 2);
    else if (anim === 'death') {
      // melts into a puddle instead of falling over
      p.fall = 0;
      p.squash = 1 - 0.8 * smooth(Math.min(1, e * 1.2));
      p.hr = [0.05, 0.26, 0.42];
      p.hl = [0.05, -0.26, 0.42];
    } else if (anim === 'sleep') {
      p.fall = 0;
      p.squash = 0.52 + 0.02 * Math.sin(p.ph);
    } else if (anim === 'sit') p.squash = 0.8;
  } else if (b.lower === 'serpent' && anim === 'sit') {
    // rests low on the coils
    p.bob = -0.13;
    p.hl = [0.14, -0.16, 0.38];
    p.hr = [0.14, 0.16, 0.38];
  }
}

/** A worn shield is on the arm when the left hand is free, else on the back. */
function shieldInHand(spec: HumanSpec): boolean {
  return !spec.npc && !!spec.shield && !TWO_HANDED.has(spec.weapon) && spec.weapon !== 'grimoire' && spec.weapon !== 'sack' && spec.weapon !== 'rod';
}

// ---------------------------------------------------------------- hair

function drawHair(R: Raster, spec: HumanSpec, hc: V3, hr: number, covered: 'none' | 'hood' | 'helmet', sway: number): void {
  const race = spec.race ?? 'human';
  const hm = race === 'human' ? mat(LOOK_HAIR_COLORS[spec.hair === 7 ? 0 : spec.hairColor] ?? '#3a2416', { shiny: true }) : mat(raceHair(race, spec.hairColor, spec.skin), { shiny: true, alpha: race === 'slime' ? 0.92 : undefined });
  const style = spec.hair;
  const f = spec.body === 'f';
  const [cf, cr, cu] = hc;
  const capFx = (front: number, sides: number, back: number) => (s: Sample): Mat | null | undefined => {
    const thr = s.nf >= 0 ? sides + (front - sides) * s.nf : sides + (sides - back) * s.nf;
    return s.nu > thr ? undefined : null;
  };
  const cap = covered === 'none';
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
const RACE_W = 168;
const RACE_H = 148;
const RACE_AX = 84;
const RACE_AY = 104;

export function buildHuman(spec: HumanSpec, dir: number, anim: HumanAnim, frame: number): PixelSprite {
  const n = HUMAN_FRAMES[anim];
  const e = anim === 'death' ? frame / (n - 1) : frame / n;
  const pose = poseOf(anim, SWINGS.has(anim) || anim === 'reach' || anim === 'dodge' ? frame / (n - 1) : e, spec.weapon, spec);
  const R = RASTER;
  const race = spec.race ?? 'human';
  if (race === 'human' && !spec.wet) {
    // who lies with the head toward the viewer needs room below the foot point
    R.begin(HUMAN_W, HUMAN_H + (pose.fall ? 22 : 0), HUMAN_AX, HUMAN_AY, dirAngle(dir), 1, pose.fall);
    drawHumanInto(R, spec, pose);
    return R.finish();
  }
  // Tails, wings and swimmers need more room; under water the body hangs above its foot point.
  const lift = !spec.wet || anim === 'sleep' || anim === 'sit' || anim === 'death' ? 0 : pose.swim ? 18 : 7;
  R.begin(RACE_W, RACE_H + (pose.fall && !pose.swim ? 22 : 0), RACE_AX, RACE_AY - lift, dirAngle(dir), RACE_BODY[race].k, pose.fall);
  R.squash = pose.squash;
  if (pose.swim) R.offU = -0.52; // turns around the hips
  drawHumanInto(R, spec, pose);
  const sp = R.finish();
  sp.oy += lift;
  return sp;
}

export function rotZ(v: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

function drawHumanInto(R: Raster, spec: HumanSpec, pose: HumanPose): void {
  const fem = spec.body === 'f';
  const art = spec.cls && !spec.npc ? CLASSES[spec.cls]?.art : undefined;
  const race = spec.race ?? 'human';
  const alien = race !== 'human';
  const body = RACE_BODY[race];
  const lower = spec.tail && race === 'atlantean' ? 'fish' : body.lower;
  const rm = alien ? raceMats(race, spec.skin) : null;
  const armFx = rm ? skinShader(race, rm) : undefined;
  let out = spec.npc ? npcOutfit(spec.npc) : art ? classOutfit(art, spec.asc ?? 0) : survivorOutfit(spec.tier);
  if (race === 'vampire' && !out.cape) out = { ...out, ...VAMPIRE_CAPE };
  const skin = rm ? rm.skin : mat(LOOK_SKINS[spec.skin] ?? LOOK_SKINS[0]);
  const hipU = 0.41 + pose.bob + body.dz;
  const chestU = 0.68 + pose.bob + body.dz;
  const legK = alien ? hipU / 0.41 : 1;
  const lean = pose.lean;
  const tw = pose.twist;
  const lk = body.limb;
  const shW = (fem ? 0.125 : 0.145) * body.sh;
  const hipW = (fem ? 0.08 : 0.07) * Math.min(1.2, body.tr);
  const headR = (fem ? 0.126 : 0.13) * body.head;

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
    const bone = 0.205 + body.dz * 0.5;
    const footR = alien ? Math.max(0.85, lk) : 1;
    const bootU = alien ? foot[2] + 0.17 * legK : 0.17;
    const [knee, ank] = ik(hip, ankle, bone, bone, [1, s * 0.1, 0]);
    R.capsule(...hip, ...knee, 0.058 * lk, 0.046 * lk, out.pants);
    R.capsule(...knee, ...ank, 0.046 * lk, 0.04 * lk, out.shin, (smp) => (smp.u < bootU ? out.boots : undefined));
    R.capsule(...ank, ank[0] + 0.075, ank[1], ank[2] - 0.025, 0.042 * footR, 0.036 * footR, out.boots);
    if (out.knee) R.sphere(...add(knee, [0.012, 0, 0]), 0.043, out.knee);
  };
  const low: LowerCtx = { hipU, pelvis, ph: pose.ph, move: pose.move, fall: Math.max(0, pose.fall) / (Math.PI / 2), wet: !!spec.wet, swim: pose.swim };
  if (lower === 'legs') {
    drawLeg(-1, pose.fl);
    drawLeg(1, pose.fr);
  } else if (lower === 'serpent') drawSerpent(R, rm!, low);
  else if (lower === 'fish') drawFishTail(R, rm!, low);
  else drawBlob(R, rm!, low);

  // torso
  const tctx: TorsoCtx = { beltU: hipU + 0.08, chestU, tier: spec.tier };
  const ribs = race === 'undead' && !out.robe ? ribShader(chestU) : null;
  const tfx = ribs ? (s: Sample) => ribs(s) ?? out.torso(s, tctx) : (s: Sample) => out.torso(s, tctx);
  const tk = body.tr;
  const tr = (fem ? 0.082 : 0.092) * tk;
  R.capsule(...pelvis, ...chest, tr * 0.95, tr, out.shirt, tfx);
  for (const s of [-1, 1]) {
    const hp: V3 = [pelvis[0], s * (fem ? 0.05 : 0.042) * tk, pelvis[2]];
    const cp: V3 = add(chest, rotZ([0, s * (fem ? 0.055 : 0.068) * tk, 0.01], tw));
    R.capsule(...hp, ...cp, (fem ? 0.072 : 0.07) * tk, (fem ? 0.07 : 0.08) * tk, out.shirt, tfx, true);
  }
  const cloakKind = spec.cloak ?? 0;
  if (cloakKind > 0) drawCloak(R, cloakKind, pelvis, chest, shL, shR, tr, chestU, hipU, shW, tw, pose.sway, fem, body);

  // hips / pants top
  if (lower === 'legs') R.capsule(pelvis[0], -hipW, hipU, pelvis[0], hipW, hipU, 0.07 * tk, 0.07 * tk, out.pants);
  else drawHipWrap(R, pelvis, hipU, out.skirt ?? out.pants, out.skirtTrim ?? out.belt);
  if (out.skirt && lower === 'legs') {
    R.capsule(pelvis[0], 0, hipU + 0.06, pelvis[0] - 0.01, 0, hipU - 0.14, 0.095 * tk, 0.12 * tk, out.skirt, (s) => (s.nf < -0.35 || s.u < hipU - 0.16 ? null : Math.abs(s.u - (hipU - 0.12)) < 0.018 ? (out.skirtTrim ?? GOLD) : undefined));
  }
  if (out.robe) {
    const sw = (pose.fl[0] - pose.fr[0]) * 0.2;
    // Races without legs wear it down to the knees.
    const cut = lower === 'legs' ? 0 : hipU * 0.52;
    R.capsule(pelvis[0], 0, hipU + 0.1, pelvis[0] - 0.03 + sw, 0, 0.07 + cut * 0.6, 0.1 * tk, 0.165 * Math.max(1, tk), out.robe, (s) => {
      if (s.u < 0.035 + cut) return null;
      if (s.u < 0.085 + cut) return out.robeHem;
      if (s.nf > 0.5 && Math.abs(s.r) < 0.014) return out.robeSeam;
      return undefined;
    });
  }

  // neck, head, face
  R.capsule(...neck, ...head, 0.045 * lk, 0.045 * lk, skin, armFx);
  R.sphere(...head, headR, skin, rm ? faceShader(race, rm) : undefined);
  const helm = spec.helm && !spec.npc ? (spec.helm as EqTier) : 0;
  const covered0 = art ? headCover(art) : out.hood || (!!spec.npc && npcHatted(spec.npc)) ? 'hood' : 'none';
  // A worn helmet hides the hair cap but keeps the face (the class full helm is replaced by it).
  const covered = helm ? 'hood' : covered0;
  // eyes / mouth (only on the side facing the viewer: dot() tests the normal)
  for (const s of [-1, 1]) {
    const a = s * 0.42;
    const nf = Math.cos(a);
    const nr = Math.sin(a);
    const ef = head[0] + headR * 0.9 * nf;
    const er = head[1] + headR * 0.92 * nr;
    if (covered !== 'helmet') {
      R.dot(ef, er, head[2] - 0.012, rm ? rm.eye : DARK, 1, race === 'undead' ? 1 : 2, 2.5, nf, nr, 0, rm?.eyeGlow ?? 0);
      if (fem && race !== 'undead') R.dot(ef, er + s * 0.02, head[2] + 0.02, DARK, 1, 1, 2.5, nf, nr, 0.1);
    }
  }
  if (covered !== 'helmet' && race !== 'undead') R.dot(head[0] + headR * 0.97, head[1], head[2] - 0.07, fem ? mat('#b4484a', { flat: true }) : MOUTH, fem ? 2 : 1, 1, 2.5, 1, 0, -0.3);
  drawHair(R, spec, head, headR, covered, pose.sway);
  if (helm) drawWornHelmet(R, helm, head, headR, pose.sway);
  if (out.hood && !helm) {
    R.sphere(head[0] - 0.018, head[1], head[2] + 0.012, headR + 0.032, out.hood, (s) => {
      if (s.nf > 0.28 && s.nu < 0.52 && s.nu > -0.8) return null;
      if (s.nf > 0.28 && s.nu < 0.6) return out.hoodRim; // hood rim
      return undefined;
    });
    // hood tip
    R.capsule(head[0] - headR * 0.7, 0, head[2] + headR * 0.6, head[0] - headR - 0.06 - pose.sway * 0.04, 0, head[2] + headR * 0.2, 0.05, 0.02, out.hood, undefined, true);
    // mantle
    R.capsule(...add(shL, [-0.01, 0.02, 0.01]), ...add(shR, [-0.01, -0.02, 0.01]), 0.075, 0.075, out.hood, (s) => (s.u < chestU - 0.04 && s.nf > 0 ? null : undefined));
  }
  // arms
  const arm3 = spec.tier >= 1 && !spec.npc ? TIER_LOOK[spec.tier as EqTier] : null;
  const arm = (s: number, hand: V3): V3 => {
    const shp = s < 0 ? shL : shR;
    const [elbow, hd] = ik(shp, hand, 0.165, 0.165, hint(s));
    R.capsule(...shp, ...elbow, 0.045 * lk, 0.04 * lk, out.sleeve);
    R.capsule(...elbow, ...hd, 0.038 * lk + out.sleeveWide * 0.4, 0.034 * lk + out.sleeveWide, out.forearm ?? skin, (smp) =>
      out.sleeveWide > 0.02 && smp.t > 0.82 ? out.cuff : armFx && !out.forearm ? armFx(smp) : undefined,
    );
    R.sphere(...hd, 0.036 * (alien ? Math.max(0.9, lk) : 1), out.glove ?? skin);
    if (rm) drawArmParts(R, race, rm, elbow, hd, s);
    if (out.pauldron) R.sphere(...add(shp, [-0.005, s * 0.012, 0.012]), out.pauldronR, out.pauldron, (smp) => (smp.nu < -0.2 ? out.pauldronTrim : arm3 && smp.nu < 0.15 ? arm3.metal : undefined));
    else if (arm3 && spec.cls) R.sphere(...add(shp, [0, s * 0.01, 0.012]), 0.054, spec.tier === 1 ? LEATHER : arm3.metal, (smp) => (spec.tier > 1 && smp.nu < -0.1 ? arm3.trim : undefined));
    if (arm3 && arm3.stage >= 3) {
      // winged shoulder caps
      const b = add(shp, [-0.01, s * 0.03, 0.04]);
      R.newPart();
      R.tri(...add(b, [0.035, 0, 0]), ...add(b, [-0.035, 0, 0]), ...add(b, [-0.02, s * 0.055, 0.085]), arm3.trim);
    }
    return hd;
  };
  const handL = arm(-1, pose.hl);
  const handR = arm(1, pose.hr);
  if (out.mantle) {
    R.capsule(...add(shL, [-0.01, 0.01, 0.0]), ...add(shR, [-0.01, -0.01, 0.0]), 0.06, 0.06, out.mantle, (s) => (s.u < chestU - 0.02 ? null : undefined));
  }
  if (out.collar)
    R.capsule(...add(shL, [-0.015, 0.025, 0.03]), ...add(shR, [-0.015, -0.025, 0.03]), 0.062, 0.062, out.collar, (s) => (Math.abs(Math.sin(s.f * 97 + s.u * 131 + s.r * 71)) > 0.85 ? LEATHER : undefined));
  const ctx: ExtraCtx = { head, headR, shL, shR, chest, pelvis, chestU, hipU, hipW, handL, handR, sway: pose.sway, cloak: cloakKind > 0, helm: !!helm };
  if (out.gear) drawClassGear(R, out.gear, ctx);
  if (spec.npc) drawNpcExtras(R, spec.npc, ctx, fem, mat(alien ? raceHair(race, spec.hairColor, spec.skin) : (LOOK_HAIR_COLORS[spec.hairColor] ?? '#3a2416')));
  if (spec.bag && !spec.npc) drawWornBag(R, ctx, spec.bag);
  if (rm)
    drawRaceParts(R, {
      ...ctx, race, m: rm, fem, hairStyle: spec.hair, low,
      hair: mat(raceHair(race, spec.hairColor, spec.skin), { shiny: true }),
      cover: covered === 'helmet' ? 2 : covered === 'hood' ? 1 : 0,
      hasWings: !!art && art.back === 'wings',
      hasHorns: !helm && ((!!art && (art.head === 'horns' || art.head === 'antlers')) || spec.npc === 'summoner'),
      bearded: spec.npc === 'elder',
    });

  // cape (two panels folding toward a center line)
  if (out.cape && !cloakKind) {
    const sway = pose.sway;
    const topF = chest[0] - 0.095;
    const botF = -0.13 - sway * 0.16 - (race === 'vampire' && out.robe ? 0.08 : 0);
    const botU = out.capeLen * legK + sway * 0.1;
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

  // worn shield: on the left forearm, or on the back with a two-handed weapon
  const eqShield = spec.shield && !spec.npc ? (spec.shield as EqTier) : 0;
  if (eqShield) {
    if (shieldInHand(spec)) {
      const fwd = rotZ([1, 0, 0], tw);
      const n = norm(rotZ([0.85, -0.5, 0], tw));
      drawEqShield(R, eqShield, add(add(handL, mul(fwd, 0.05)), [0, -0.02, 0.05]), n, norm(cross(n, [0, 0, 1])));
    } else drawEqShield(R, eqShield, [chest[0] - 0.15, 0, chestU - 0.03], [-1, 0, 0], [0, 1, 0]);
  }

  // held weapon
  const w = spec.weapon;
  if (w === 'bow') {
    const fwd = rotZ([1, 0, 0], tw);
    const up = norm(add([0, 0, 1], mul(fwd, pose.draw ? 0.05 : 0.25)));
    drawEqBow(R, (spec.wt ?? 1) as EqTier, handL, fwd, up, pose.draw ? handR : null);
    R.mark('tip', ...add(handL, mul(fwd, 0.08)));
    R.mark('grip', ...handL);
  } else if (w !== 'none') {
    const view = viewDir(R);
    let side = cross(norm(pose.wd), view);
    if (len(side) < 0.1) side = [0, 1, 0];
    side = norm(side);
    const tip = drawWeapon(R, w, handR, pose.wd, side, pose, (spec.wt ?? 1) as EqTier);
    if (tip) R.mark('tip', ...tip);
    if (w === 'dual') {
      let sideL = cross(norm(pose.wdL), view);
      if (len(sideL) < 0.1) sideL = [0, 1, 0];
      drawWeapon(R, w, handL, pose.wdL, norm(sideL), pose, (spec.wt ?? 1) as EqTier);
    }
    R.mark('grip', ...handR);
  }
  R.mark('hand', ...handR);
  R.mark('lhand', ...handL);
  R.mark('head', head[0], head[1], head[2] + headR + 0.05);
}

// ---------------------------------------------------------------- accessories context

/** Body points for the accessory drawers (classOutfit.ts, npcOutfits.ts). */
export interface ExtraCtx {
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
  /** A worn helmet (phase 4): the class head piece is not drawn. */
  helm?: boolean;
}

// ---------------------------------------------------------------- cloaks (survival 2026-12-18)

const CLOAKS = [
  null,
  { body: mat('#7a4a2a'), trim: mat('#d8c8a8'), fur: true, len: 0.3 }, // warm cloak: brown with a fur collar
  { body: mat('#f0c030'), trim: mat('#c89a18'), fur: false, len: 0.22 }, // raincoat: yellow
  { body: mat('#eae6dc'), trim: mat('#ffffff'), fur: true, len: 0.16 }, // winter coat: white fur
  { body: mat('#33424f'), trim: mat('#e0a030'), fur: false, len: 0.36 }, // diving suit: dark, brass collar
  { body: mat('#1f8f9f'), trim: mat('#e8dcae'), fur: false, len: 0.12 }, // tide mantle
];

/** A coat over the torso (open at the front for the warm cloak), a back panel down to the knees, and a collar. */
function drawCloak(R: Raster, kind: number, pelvis: V3, chest: V3, shL: V3, shR: V3, tr: number, chestU: number, hipU: number, shW: number, tw: number, sway: number, fem: boolean, body: { dz: number; sh: number }): void {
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
  const botU = c.len * (1 + body.dz / 0.41) + sway * 0.08;
  const tl: V3 = add([topF, 0, chestU + 0.03], rotZ([0, -shW * 1.05, 0], tw));
  const trr: V3 = add([topF, 0, chestU + 0.03], rotZ([0, shW * 1.05, 0], tw));
  const tc: V3 = [topF - 0.02, 0, chestU + 0.03];
  const bl: V3 = [botF, -0.21 * body.sh, botU];
  const bc: V3 = [botF - 0.05, 0, botU - 0.02];
  const br: V3 = [botF, 0.21 * body.sh, botU];
  const hem = (s: Sample) => (s.v > 0.92 ? c.trim : undefined);
  R.quad(tl, tc, bc, bl, c.body, hem, -1);
  R.quad(tc, trr, br, bc, c.body, hem, -1);
  // collar (fur ring for the warm / winter coats, hood bunched for the raincoat)
  R.capsule(...add(shL, [-0.015, 0.025, 0.035]), ...add(shR, [-0.015, -0.025, 0.035]), c.fur ? 0.06 : 0.05, c.fur ? 0.06 : 0.05, c.fur || kind === 4 ? c.trim : c.body);
}

/** The model-space direction toward the camera for the current raster facing (blade flats face it). */
function viewDir(R: Raster): V3 {
  // camera z in model space (fall ignored): toward = (cos30), up = sin30 → f/r from the facing
  const tow = Math.cos(Math.PI / 6);
  const s = R.toward;
  const c = R.side;
  return [tow * s, tow * c, Math.sin(Math.PI / 6)];
}

// ---------------------------------------------------------------- worn helmet and bag (phase 4)

const BAG_LEATHER = mat('#8a5a32');
const BAG_LEATHER_DARK = mat('#5e3a1c');

/** A helmet over the head in the tier's metal (tier 1 leather): open face, brow band, nose guard from tier 4, crest from tier 8. */
function drawWornHelmet(R: Raster, tier: EqTier, head: V3, headR: number, sway: number): void {
  const L = TIER_LOOK[tier];
  const metal = tier === 1 ? LEATHER : L.metal;
  const dark = tier === 1 ? LEATHER_DARK : L.dark;
  const trim = tier === 1 ? LEATHER_DARK : L.trim;
  const [hf, hr, hu] = head;
  R.newPart();
  R.sphere(hf - 0.006, hr, hu + 0.014, headR + 0.04, metal, (s) => {
    if (s.nf > 0.35 && s.nu < 0.16) return L.stage >= 1 && s.nu > -0.35 && s.nf > 0.75 && Math.abs(s.nr) < 0.07 ? dark : null; // open face, nose guard
    if (s.nu < -0.5) return null;
    if (Math.abs(s.nu - 0.2) < 0.08) return trim; // brow band
    return Math.abs(s.nr) < 0.09 && s.nu > 0.32 ? dark : undefined; // ridge
  });
  if (L.gem && L.stage >= 1) {
    R.sphere(hf + headR + 0.03, hr, hu + 0.04, 0.02, L.gem, undefined, true);
    if (L.stage >= 2) R.glowAt(hf + headR + 0.03, hr, hu + 0.04, 3, L.gem);
  }
  if (L.stage >= 3) {
    // crest along the top, swept back
    R.capsule(hf + 0.06, hr, hu + headR + 0.04, hf - 0.14 - sway * 0.04, hr, hu + headR - 0.02, 0.03, 0.02, trim);
    for (const k of [-1, 1]) R.capsule(hf, hr + k * (headR + 0.03), hu + 0.06, hf - 0.06, hr + k * (headR + 0.07), hu + 0.15, 0.018, 0.006, trim, undefined, true);
  }
  if (L.stage >= 4 && L.gem) for (const k of [-1, 0, 1]) R.sphere(hf - 0.02, hr + k * 0.07, hu + headR + 0.11 - Math.abs(k) * 0.03, 0.014, L.gem, undefined, true);
}

/** A leather pack on the back with a flap in the bag's tier color (tier 1 plain), and two shoulder straps. */
function drawWornBag(R: Raster, x: ExtraCtx, tier: number): void {
  const back = x.chest[0] - 0.15 - (x.cloak ? 0.04 : 0);
  const top = x.chestU + 0.02;
  const bot = x.hipU + 0.08;
  R.newPart();
  for (const s of [-1, 1]) R.capsule(back, s * 0.045, bot, back, s * 0.045, top, 0.075, 0.07, BAG_LEATHER, (smp) => (Math.abs(smp.u - (bot + top) / 2) < 0.012 ? BAG_LEATHER_DARK : undefined), s > 0);
  const flap = tier >= 2 ? TIER_LOOK[tier as EqTier].metal : BAG_LEATHER_DARK;
  R.capsule(back + 0.01, -0.07, top + 0.02, back + 0.01, 0.07, top + 0.02, 0.05, 0.05, flap);
  R.sphere(back + 0.075, 0, top - 0.04, 0.018, GOLD, undefined, true);
  // straps over the shoulders
  for (const sh of [x.shL, x.shR]) R.capsule(sh[0] - 0.02, sh[1] * 0.75, sh[2] + 0.03, back + 0.04, sh[1] * 0.6, top, 0.016, 0.016, BAG_LEATHER_DARK, undefined, true);
}
