/**
 * Bodies of the twelve races (shared/races.ts) on the human rig (art/human.ts): proportions, skin, eyes, and the parts that make the
 * silhouette: ears, horns, tails, wings, collar, halo, serpent coils, gel foot, mermaid tail. A race is one BODY line plus the part
 * drawers below; outfits, hats and weapons are the same as for humans.
 *
 * Every race shares the outfits, so nothing here covers the chest or the hands. Humans take none of these paths.
 */
import { LOOK_HAIR_COLORS, LOOK_SKINS, RACES, type RaceId } from '../../../../shared/index';
import { mix } from './classOutfit';
import { add, lerpV, type ExtraCtx, type V3 } from './human';
import { mat, type Mat, type Raster, type Sample, type Shader } from './raster';

export type LowerBody = 'legs' | 'blob' | 'serpent' | 'fish';

export interface RaceBody {
  /** Model scale. */
  k: number;
  /** Leg length added (tiles); the whole upper body moves with it. */
  dz: number;
  /** Factors: shoulder width, torso radius, limb radius, head radius. */
  sh: number;
  tr: number;
  limb: number;
  head: number;
  lower: LowerBody;
  /** Bent forward while standing. */
  stoop: number;
}
const B = (k: number, dz = 0, sh = 1, tr = 1, limb = 1, head = 1, lower: LowerBody = 'legs', stoop = 0): RaceBody => ({ k, dz, sh, tr, limb, head, lower, stoop });
export const RACE_BODY: Record<RaceId, RaceBody> = {
  human: B(1),
  elf: B(1.02, 0.025, 0.95, 0.92, 0.88, 0.97),
  dwarf: B(0.9, -0.125, 1.26, 1.3, 1.3, 1.1),
  goblin: B(0.8, -0.06, 0.96, 0.95, 0.9, 1.24, 'legs', 0.05),
  slime: B(0.96, -0.02, 0.98, 1, 1.02, 1.06, 'blob'),
  dragonkin: B(1.07, 0, 1.12, 1.08, 1.12, 1),
  undead: B(1, 0, 0.96, 0.84, 0.72, 0.97, 'legs', 0.02),
  vampire: B(1.03, 0.005, 1, 0.95, 0.95, 0.98),
  demon: B(1.03, 0.01, 1.02, 0.96, 0.97, 0.99),
  lamia: B(1, 0.05, 0.98, 0.96, 0.96, 0.98, 'serpent'),
  atlantean: B(1.02, 0, 1.03, 0.98, 0.98, 0.99),
  celestial: B(1.07, 0.01, 1.02, 0.98, 0.97, 0.97),
};

/** Top of the figure above its foot in tiles, with horns and halo (labels, bars, pick boxes). Human = 1.12. */
export const RACE_TOP: Record<RaceId, number> = {
  human: 1.12, elf: 1.17, dwarf: 0.94, goblin: 0.93, slime: 1.07, dragonkin: 1.26, undead: 1.12, vampire: 1.16, demon: 1.28, lamia: 1.17, atlantean: 1.18, celestial: 1.36,
};
/** Half width on screen in tiles (pick boxes). Human = 0.3. */
export const RACE_HALF_W: Record<RaceId, number> = {
  human: 0.3, elf: 0.3, dwarf: 0.34, goblin: 0.32, slime: 0.36, dragonkin: 0.4, undead: 0.3, vampire: 0.34, demon: 0.38, lamia: 0.46, atlantean: 0.32, celestial: 0.44,
};
/** Sprite size a preview has to fit (px). */
export const RACE_FIT: Record<RaceId, [number, number]> = {
  human: [44, 66], elf: [46, 68], dwarf: [48, 56], goblin: [46, 54], slime: [48, 64], dragonkin: [58, 72], undead: [44, 66], vampire: [50, 68], demon: [58, 72], lamia: [58, 70], atlantean: [48, 68], celestial: [68, 80],
};

// ---------------------------------------------------------------- colours

/** Skin colours of a race: Look.skin is an index into this list. */
export const raceSkins = (r: RaceId): readonly string[] => (r === 'human' ? LOOK_SKINS : RACES[r].skins);
export const raceSkin = (r: RaceId, i: number): string => raceSkins(r)[i] ?? raceSkins(r)[0]!;

/** Hair colours of the races that do not share the human ones (Look.hairColor, same length). Index 6 stays the grey of old age. */
const HAIR: Partial<Record<RaceId, string[]>> = {
  elf: ['#e8dca0', '#c89a4a', '#8a5a2b', '#6f9a56', '#f0ead0', '#b8643a', '#dfe4e6', '#3f6a5a'],
  goblin: ['#2a2430', '#5a3820', '#c8642a', '#a03a5a', '#d8c048', '#b23a2a', '#c8c8c0', '#4a6a3a'],
  dragonkin: ['#2a1d1d', '#7a2a1c', '#a8542a', '#d8a040', '#f0dcb0', '#c8302a', '#c8ccd0', '#2f4a7a'],
  undead: ['#3a3a40', '#6a6458', '#8a8a78', '#b0a888', '#dcd8c8', '#7a4a44', '#e8e8e8', '#5a6488'],
  vampire: ['#1c1620', '#4a2030', '#6a4a3a', '#d8b878', '#f0ece4', '#a01c30', '#d8d8e0', '#3a3460'],
  demon: ['#241824', '#5a2040', '#7a4a6a', '#e08a5a', '#f4d8e0', '#c02848', '#d8d0dc', '#5a3a9a'],
  lamia: ['#1c2420', '#4a3018', '#2f6a4a', '#d8a83a', '#e8dcb0', '#a83a3a', '#d4dcd4', '#2a5a7a'],
  atlantean: ['#1f4a5a', '#2f8a8a', '#3fb0a0', '#f0a07a', '#f4e8d0', '#d8506a', '#dce8ec', '#3a5ac0'],
  celestial: ['#c8a050', '#e0c070', '#a8703a', '#f4d890', '#fbf4dc', '#d88a5a', '#eef2f8', '#8aa4d8'],
};
/** Hair colours to choose from; gel hair follows the skin. */
export const raceHairColors = (r: RaceId): readonly string[] => HAIR[r] ?? LOOK_HAIR_COLORS;
export function raceHair(r: RaceId, i: number, skin: number): string {
  if (r === 'slime') return mix(raceSkin(r, skin), LOOK_HAIR_COLORS[i] ?? '#ffffff', 0.22);
  return raceHairColors(r)[i] ?? raceHairColors(r)[0]!;
}

export interface RaceMats {
  skin: Mat;
  dark: Mat;
  /** Belly scutes, wing skin, inner ear. */
  soft: Mat;
  /** Tail and fin colour. */
  tail: Mat;
  tailDark: Mat;
  fin: Mat;
  horn: Mat;
  hornTip: Mat;
  eye: Mat;
  eyeGlow: number;
}
const TAILS: Partial<Record<RaceId, string[]>> = {
  lamia: ['#a8702a', '#7a3a24', '#4a7a32', '#2a7478'],
  atlantean: ['#2fa0a0', '#2a78b0', '#3a58b8', '#d8705a'],
};
const EYES: Partial<Record<RaceId, [string, number]>> = {
  goblin: ['#ffe05a', 0], dragonkin: ['#ffb020', 0], undead: ['#7af0e0', 2.2], vampire: ['#ff3040', 1.6], demon: ['#ffd23a', 1.4], lamia: ['#f4e040', 0], celestial: ['#fff0a0', 1.8],
};
const matCache = new Map<string, RaceMats>();
export function raceMats(r: RaceId, skin: number): RaceMats {
  const key = `${r}${skin}`;
  let m = matCache.get(key);
  if (m) return m;
  const s = raceSkin(r, skin);
  const gel = r === 'slime';
  const tail = TAILS[r]?.[skin] ?? s;
  const eye = EYES[r];
  m = {
    skin: gel ? mat(s, { shiny: true, alpha: 0.82 }) : mat(s),
    dark: gel ? mat(mix(s, '#1a2a6a', 0.34), { shiny: true, alpha: 0.86 }) : mat(mix(s, '#24141c', 0.32)),
    soft: mat(r === 'goblin' ? mix(s, '#e08a7a', 0.5) : r === 'lamia' ? mix(tail, '#f4e4b0', 0.68) : mix(s, '#fff2d8', 0.45)),
    tail: mat(tail, { shiny: r === 'lamia' || r === 'atlantean' }),
    tailDark: mat(mix(tail, '#160c18', 0.42)),
    fin: mat(mix(tail, '#c8fff4', 0.42), { alpha: 0.86 }),
    horn: mat(r === 'demon' ? '#4a3040' : r === 'dragonkin' ? '#d8c49a' : '#e8dcbc'),
    hornTip: mat(r === 'demon' ? '#d8a0a0' : '#7a6248'),
    eye: eye ? mat(eye[0], { emissive: true }) : mat(gel ? mix(s, '#10104a', 0.78) : '#1c1418', { flat: true }),
    eyeGlow: eye?.[1] ?? 0,
  };
  matCache.set(key, m);
  return m;
}

const DARK = mat('#1c1418', { flat: true });
const BONE = mat('#e8e0c8');
const BONE_DARK = mat('#7a7058');
const SOCKET = mat('#201a22', { flat: true });

/** Scales on the forearms, cheeks and neck of the scaled races. */
export function skinShader(r: RaceId, m: RaceMats): Shader | undefined {
  if (r === 'dragonkin' || r === 'lamia') return (s) => (Math.sin(s.u * 170) * Math.sin((s.r + s.f) * 170) > 0.42 ? m.dark : undefined);
  if (r === 'atlantean') return (s) => (Math.sin(s.u * 150) * Math.sin((s.r + s.f) * 150) > 0.62 ? m.tail : undefined);
  if (r === 'undead') return (s) => (Math.abs(s.t - 0.5) > 0.38 ? undefined : s.nr * s.nf > 0.2 ? BONE_DARK : undefined);
  return undefined;
}
/** A torn shirt over bare ribs. */
export function ribShader(chestU: number): (s: Sample) => Mat | undefined {
  return (s) => {
    if (s.nf < 0.3 || s.r > -0.008) return undefined;
    const d = chestU - s.u;
    const edge = 0.012 * Math.sin(s.u * 160);
    if (d < -0.02 + edge || d > 0.1 + edge || s.r < -0.085 + edge) return undefined;
    return Math.sin(d * 210) > -0.1 ? BONE : SOCKET;
  };
}
/** The face keeps clean skin; only its sides carry scales. */
export function faceShader(r: RaceId, m: RaceMats): Shader | undefined {
  if (r === 'dragonkin' || r === 'lamia' || r === 'atlantean') {
    const c = r === 'atlantean' ? m.tail : m.dark;
    return (s) => (s.nf < 0.72 && s.nf > -0.3 && s.nu < 0.25 && Math.sin(s.u * 160) * Math.sin(s.f * 160 + 1) > 0.1 ? c : undefined);
  }
  if (r === 'undead')
    return (s) => {
      if (s.nf < 0.2) return undefined;
      const a = Math.abs(s.nr);
      if (a > 0.17 && a < 0.62 && s.nu > -0.3 && s.nu < 0.26) return SOCKET;
      if (a < 0.1 && s.nu < -0.26 && s.nu > -0.46) return SOCKET;
      if (a < 0.42 && s.nu < -0.58 && s.nu > -0.84) return Math.abs(Math.sin(s.nr * 15)) < 0.4 ? SOCKET : BONE; // teeth
      if (a > 0.6 && s.nu < -0.36) return BONE_DARK; // hollow cheek
      return undefined;
    };
  if (r === 'slime') return (s) => (s.nu < -0.75 ? m.dark : undefined);
  return undefined;
}

// ---------------------------------------------------------------- lower bodies

export interface LowerCtx {
  hipU: number;
  pelvis: V3;
  /** Animation phase (radians) and what the body does. */
  ph: number;
  move: boolean;
  /** 0 standing .. 1 lying on the back. */
  fall: number;
  /** Under water: nothing touches the ground. */
  wet: boolean;
  swim: boolean;
}

/** Chain of capsules through points, a new contour part every `every` links. */
function chain(R: Raster, pts: V3[], rad: (t: number) => number, m: Mat, fx?: (t: number) => Shader | undefined, every = 3): void {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) R.capsule(...pts[i]!, ...pts[i + 1]!, rad(i / n), rad((i + 1) / n), m, fx?.((i + 0.5) / n), i % every !== 0);
}

/** Serpent body: a trunk down from the hips, then coils on the ground (idle) or a winding trail (moving). */
export function drawSerpent(R: Raster, m: RaceMats, x: LowerCtx): void {
  const N = 40;
  const T0 = 0.24; // end of the trunk
  const rad = (t: number) => (t < T0 ? 0.108 + 0.012 * Math.sin((t / T0) * Math.PI) : 0.1 * (1 - ((t - T0) / (1 - T0)) ** 1.5) + 0.016);
  const pts: V3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let p: V3;
    if (t <= T0) {
      const k = t / T0;
      const sway = x.move ? Math.sin(x.ph) * 0.045 * Math.sin(k * Math.PI) : 0;
      p = [x.pelvis[0] * (1 - k) + 0.075 * Math.sin(k * Math.PI) - 0.03 * k, sway, x.hipU + 0.03 - (x.hipU - 0.07) * k];
    } else {
      const k = (t - T0) / (1 - T0);
      if (x.swim) p = [-0.03 + Math.sin(x.ph - k * 6.5) * 0.12 * k ** 0.6, 0, 0.07 - 0.6 * k];
      else if (x.move) {
        const w = Math.min(1, k * 2.4) * (1 - 0.35 * k) * 0.17;
        p = [-0.03 - 0.95 * k, Math.sin(x.ph - k * 8.2) * w + Math.sin(x.ph) * 0.02, rad(t)];
      } else {
        // one loop round the foot of the trunk, the tip lifted
        const a = Math.PI * 0.92 + k * Math.PI * 1.92;
        const q = 0.1 + 0.25 * Math.min(1, k * 2.2) - 0.04 * k;
        p = [Math.cos(a) * q, Math.sin(a) * q * 1.04, rad(t) + Math.max(0, k - 0.76) * (0.62 + 0.2 * Math.sin(x.ph))];
      }
    }
    if (x.fall > 0) p = lerpV(p, [0.05 * Math.sin(t * 7), 0.13 * Math.sin(t * 8.5) * t, x.hipU + 0.03 - 0.95 * t], x.fall);
    pts.push(p);
  }
  chain(R, pts, rad, m.tail, (t) => {
    const band = Math.floor(t * N) % 5 === 0;
    return (s: Sample) => {
      if (t < T0 + 0.03 ? s.nf > 0.45 : s.nu < -0.35) return Math.abs(Math.sin(s.u * 85)) < 0.28 ? m.tailDark : m.soft; // belly scutes
      if (t < T0) return s.nf < 0.1 && Math.sin(s.u * 80) * Math.sin(s.r * 60 + 1.5) > 0.35 ? m.tailDark : undefined;
      return band && s.nu > 0.1 ? m.tailDark : undefined;
    };
  }, 4);
}

/** Mermaid tail: hips to a wide fluke, waving front to back. */
export function drawFishTail(R: Raster, m: RaceMats, x: LowerCtx): void {
  const N = 12;
  const pts: V3[] = [];
  const amp = x.swim ? 0.13 : 0.06;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const wave = Math.sin(x.ph - t * 3) * amp * t;
    pts.push([x.pelvis[0] * (1 - t) - (x.swim ? 0 : 0.2 * t * t) + wave, 0, x.hipU + 0.04 - 0.54 * t]);
  }
  chain(R, pts, (t) => 0.106 * (1 - t) ** 0.8 + 0.03, m.tail, () => (s) => (Math.sin(s.u * 95) * Math.sin(s.r * 95 + 1.5) > 0.4 ? m.tailDark : undefined), 20);
  const e = pts[N]!;
  const d = add(e, [-(x.swim ? 0 : 0.09) + Math.sin(x.ph - 3.6) * amp * 0.9, 0, 0]);
  const vein = (s: Sample): Mat | undefined => (Math.abs(Math.sin(s.v * 9)) < 0.3 ? m.tail : undefined);
  for (const s of [-1, 1]) {
    R.newPart();
    R.tri(...e, d[0] - 0.01, s * 0.24, d[2] - 0.17, d[0], s * 0.075, d[2] - 0.115, m.fin, [0, 0, 1, 1, 1, 0], vein);
    R.tri(...e, e[0] - 0.005, s * 0.13, e[2] - 0.02, d[0] - 0.01, s * 0.24, d[2] - 0.17, m.fin, [0, 0, 1, 0.4, 1, 1], vein);
  }
  // hip fins
  for (const s of [-1, 1]) R.tri(pts[1]![0], s * 0.09, x.hipU, pts[1]![0] - 0.06, s * 0.2, x.hipU - 0.13, pts[2]![0] - 0.02, s * 0.08, x.hipU - 0.13, m.fin);
}

/** Gel foot: the body melts into a wobbling bell with a rim, bubbles and a bright core inside. */
export function drawBlob(R: Raster, m: RaceMats, x: LowerCtx): void {
  const [cr, cg, cb] = m.skin.rgb.split(',').map(Number) as V3;
  const core = mat(mix(`#${[cr, cg, cb].map((v) => v.toString(16).padStart(2, '0')).join('')}`, '#ffffff', 0.62), { emissive: true });
  const lean = x.move ? -0.05 : 0;
  R.capsule(x.pelvis[0], 0, x.hipU + 0.05, lean * 0.6, 0, 0.12, 0.105, 0.185, m.skin, (s) => (s.u < 0.02 ? null : s.nf < -0.1 && s.nu < 0.1 ? m.dark : undefined));
  R.newPart();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const back = Math.max(0, -Math.cos(a));
    const q = 0.185 + 0.018 * Math.sin(a * 3 + x.ph) + (x.move ? back * (0.13 + 0.04 * Math.sin(x.ph)) : 0);
    R.sphere(lean + Math.cos(a) * q, Math.sin(a) * q * (x.move ? 0.94 : 1.06), 0.055, 0.072 + 0.01 * Math.sin(a * 5 - x.ph), m.skin, (s) => (s.u < 0 ? null : undefined), true);
  }
  // a drop left behind while moving
  if (x.move) R.sphere(-0.36 - 0.03 * Math.sin(x.ph), 0.03, 0.035, 0.04, m.skin, (s) => (s.u < 0 ? null : undefined));
  // seen through the gel: core and bubbles (decals ignore what is in front of them)
  const cu = x.hipU - 0.16 + 0.012 * Math.sin(x.ph);
  R.dot(0, 0, cu, core, 3, 2, 30);
  R.glowAt(0, 0, cu, 2.2, core);
  for (const [f, r, u] of [[0.06, 0.11, 0.1], [0.02, -0.12, 0.17], [-0.06, 0.05, 0.25], [0.05, -0.05, 0.08]] as V3[]) R.dot(f, r, u + 0.02 * Math.sin(x.ph + r * 40), GEL_LIGHT, 1, 1, 24);
}
const GEL_LIGHT = mat('#f4ffff', { flat: true, alpha: 0.9 });

/** A short wrap at the hips of the races without legs, in the outfit's trouser colour. */
export function drawHipWrap(R: Raster, pelvis: V3, hipU: number, cloth: Mat, trim: Mat): void {
  R.capsule(pelvis[0], 0, hipU + 0.07, pelvis[0], 0, hipU - 0.05, 0.1, 0.128, cloth, (s) => (s.u < hipU - 0.085 - 0.05 * Math.max(0, s.nf) ? null : s.u < hipU - 0.06 - 0.05 * Math.max(0, s.nf) ? trim : undefined));
}

// ---------------------------------------------------------------- upper parts

export interface PartCtx extends ExtraCtx {
  race: RaceId;
  m: RaceMats;
  hair: Mat;
  hairStyle: number;
  fem: boolean;
  /** 0 = bare head, 1 = cloth or helmet, 2 = closed helmet. */
  cover: number;
  /** The outfit already has wings / a cape / horns. */
  hasWings: boolean;
  hasHorns: boolean;
  low: LowerCtx;
  /** Own beard drawn by the outfit (elder, smith). */
  bearded: boolean;
}

const LINING = mat('#a81c34');
const BLACK = mat('#2a2030');
const FEATHER = mat('#f6f2e8');
const FEATHER_TIP = mat('#e4c67a');
const FEATHER_SOFT = mat('#d8dcec');
const HALO = mat('#ffe48a', { emissive: true });

/** Ears, horns, beard, crest, halo, tails and wings, over the finished body. */
export function drawRaceParts(R: Raster, x: PartCtx): void {
  const [hf, hr, hu] = x.head;
  const q = x.headR;
  const { m } = x;
  const both = (fn: (s: number) => void): void => {
    fn(-1);
    fn(1);
  };
  const out = x.cover ? 0.03 : 0;
  switch (x.race) {
    case 'elf':
      if (x.cover < 2)
        both((s) => {
          R.capsule(hf - 0.005, hr + s * (q * 0.92), hu - 0.012, hf - 0.05, hr + s * (q + 0.055 + out), hu + 0.02, 0.034, 0.025, m.skin, (p) => (p.nf > 0.45 && p.nu < 0.4 ? m.dark : undefined));
          R.capsule(hf - 0.05, hr + s * (q + 0.055 + out), hu + 0.02, hf - 0.11, hr + s * (q + 0.12 + out), hu + 0.075, 0.027, 0.006, m.skin, undefined, true);
        });
      return;
    case 'goblin':
      if (x.cover < 2)
        both((s) => {
          const mid: V3 = [hf - 0.03, hr + s * (q + 0.1 + out), hu + 0.03];
          R.capsule(hf, hr + s * q * 0.88, hu - 0.005, ...mid, 0.04, 0.052, m.skin, (p) => (p.nf > 0.3 ? m.soft : undefined));
          R.capsule(...mid, hf - 0.07, hr + s * (q + 0.26 + out), hu + 0.055 - x.sway * 0.05, 0.052, 0.007, m.skin, (p) => (p.nf > 0.42 && p.t < 0.6 ? m.soft : undefined), true);
          if (s > 0) R.sphere(mid[0] + 0.03, mid[1] + 0.03, mid[2] - 0.055, 0.017, HALO_RING, undefined, true);
        });
      R.capsule(hf + q * 0.86, hr, hu - 0.012, hf + q + 0.075, hr, hu - 0.052, 0.03, 0.026, m.skin); // long nose
      if (!x.fem) for (const s of [-1, 1]) R.dot(hf + q * 0.9, hr + s * 0.045, hu - 0.078, BONE, 1, 2, 5, 1, s * 0.3, 0); // tusks
      return;
    case 'dwarf': {
      const hair = x.hair;
      const gold = HALO_RING;
      if (x.fem) {
        // two thick braids in front of the shoulders
        both((s) => {
          R.newPart();
          for (let i = 0; i < 5; i++) R.sphere(hf + 0.03 + i * 0.012, hr + s * (q * 0.86 + 0.012 * i), hu - 0.05 - i * 0.055, 0.045 - i * 0.003, hair, undefined, true);
          R.sphere(hf + 0.085, hr + s * (q * 0.86 + 0.058), hu - 0.325, 0.03, gold);
        });
        return;
      }
      if (x.bearded) return;
      const v = x.hairStyle % 3;
      R.sphere(hf + 0.012, hr, hu - 0.012, q + 0.012, hair, (p) => (p.nf > 0.02 && p.nu < -0.3 && !(p.nf > 0.7 && Math.abs(p.nr) < 0.3 && p.nu > -0.44) ? undefined : null));
      if (v === 1) {
        // forked, with rings
        both((s) => {
          R.capsule(hf + q * 0.6, hr + s * 0.035, hu - q * 0.7, hf + q * 0.9, hr + s * 0.085, hu - q - 0.2, 0.066, 0.03, hair, (p) => (Math.abs(p.t - 0.74) < 0.08 ? gold : undefined), s > 0);
        });
      } else R.capsule(hf + q * 0.55, hr, hu - q * 0.7, hf + q * 0.9 - x.sway * 0.03, hr, hu - q - (v ? 0.13 : 0.22), 0.1, v ? 0.07 : 0.035, hair, (p) => (!v && Math.abs(p.t - 0.72) < 0.07 ? gold : Math.abs(Math.sin(p.r * 95)) < 0.16 ? strand(hair) : undefined));
      both((s) => R.capsule(hf + q * 0.95, hr + s * 0.012, hu - 0.05, hf + q * 0.78, hr + s * 0.105, hu - 0.105, 0.024, 0.013, hair, undefined, s > 0)); // moustache
      return;
    }
    case 'dragonkin':
      if (!x.hasHorns)
        both((s) => {
          const a: V3 = [hf - 0.01, hr + s * q * 0.62, hu + q * 0.7];
          const b: V3 = [hf - 0.11, hr + s * (q * 0.62 + 0.085), hu + q + 0.045];
          R.capsule(...a, ...b, 0.036, 0.028, m.horn);
          R.capsule(...b, hf - 0.28, hr + s * (q * 0.62 + 0.12), hu + q + 0.05, 0.028, 0.007, m.horn, (p) => (p.t > 0.5 ? m.hornTip : undefined), true);
        });
      if (x.cover < 2)
        both((s) => {
          // spiked ear frill
          R.newPart();
          for (const [f, u] of [[-0.09, 0.08], [-0.11, 0.0], [-0.07, -0.07]] as [number, number][]) R.tri(hf + 0.01, hr + s * q * 0.95, hu + 0.03, hf + 0.0, hr + s * q * 0.95, hu - 0.05, hf + f, hr + s * (q + 0.085 + out), hu + u, m.tail);
        });
      drawTail(R, x, 0.078, 0.62, (p, i) => {
        if (i % 2) return;
        R.tri(p[0] - 0.03, p[1], p[2] + 0.03, p[0] + 0.035, p[1], p[2] + 0.035, p[0] - 0.035, p[1], p[2] + 0.12 - i * 0.004, m.horn);
      });
      return;
    case 'undead': {
      // spine and collar bones at the neck
      both((s) => R.capsule(x.chest[0] + 0.06, s * 0.012, x.chestU + 0.075, x.chest[0] + 0.02, s * 0.12, x.chestU + 0.085, 0.014, 0.012, BONE, undefined, s > 0));
      return;
    }
    case 'vampire': {
      if (x.cover < 2)
        both((s) => R.capsule(hf - 0.005, hr + s * q * 0.93, hu, hf - 0.05, hr + s * (q + 0.05 + out), hu + 0.065, 0.026, 0.006, m.skin));
      for (const s of [-1, 1]) R.dot(hf + q * 0.96, hr + s * 0.022, hu - 0.088, BONE, 1, 1, 4, 1, s * 0.2, 0);
      // tall collar: black outside, red inside, open at the front
      const b = x.chest[0];
      const u0 = x.chestU + 0.06;
      const u1 = hu + q * 0.5;
      const ring: [number, number, number][] = [[0.075, 0.13, 0.02], [-0.06, 0.15, 0.1], [-0.12, 0, 0.06]];
      for (const [mt, o] of [[BLACK, 0], [LINING, 0.014]] as [Mat, number][])
        both((s) => {
          R.newPart();
          for (let i = 0; i < 2; i++) {
            const p = ring[i]!;
            const n = ring[i + 1]!;
            const lo = (v: [number, number, number]): V3 => [b + v[0] * (1 - o * 6) + (i ? o : 0), s * v[1] * (0.78 - o * 4), u0];
            const hi = (v: [number, number, number]): V3 => [b + v[0] * 1.25 + (v[0] < 0 ? o : 0), s * v[1] * (1.42 - o * 3), u1 - 0.1 + v[2] - o];
            R.tri(...lo(p), ...hi(p), ...hi(n), mt);
            R.tri(...lo(p), ...hi(n), ...lo(n), mt);
          }
        });
      return;
    }
    case 'demon': {
      if (!x.hasHorns)
        both((s) => {
          const a: V3 = [hf + 0.02, hr + s * q * 0.6, hu + q * 0.74];
          const b: V3 = [hf - 0.015, hr + s * (q + 0.055), hu + q + 0.05];
          const c: V3 = [hf + 0.0, hr + s * (q + 0.05), hu + q + 0.135];
          R.capsule(...a, ...b, 0.034, 0.028, m.horn);
          R.capsule(...b, ...c, 0.028, 0.018, m.horn, undefined, true);
          R.capsule(...c, hf + 0.045, hr + s * (q - 0.005), hu + q + 0.185, 0.018, 0.005, m.horn, (p) => (p.t > 0.3 ? m.hornTip : undefined), true);
        });
      if (x.cover < 2) both((s) => R.capsule(hf - 0.005, hr + s * q * 0.93, hu - 0.005, hf - 0.04, hr + s * (q + 0.075 + out), hu + 0.035, 0.026, 0.005, m.skin));
      const p = drawTail(R, x, 0.026, 0.74);
      const e = p[p.length - 1]!;
      R.newPart();
      R.tri(e[0] + 0.02, -0.055 + e[1], e[2] + 0.02, e[0] + 0.02, 0.055 + e[1], e[2] + 0.02, e[0] - 0.05, e[1], e[2] + 0.13, m.dark);
      R.tri(e[0] - 0.035, e[1], e[2] + 0.02, e[0] + 0.05, e[1], e[2] + 0.02, e[0] - 0.05, e[1], e[2] + 0.13, m.dark);
      if (!x.hasWings) skinWings(R, x, 0.62);
      return;
    }
    case 'lamia':
      if (x.cover < 2) {
        // cobra hood behind the hair, gold band
        both((s) => {
          R.newPart();
          const z: V3[] = [[hf - 0.05, hr, hu + q * 0.95], [hf - 0.06, hr + s * (q + 0.06), hu + q * 0.5], [hf - 0.07, hr + s * (q + 0.11), hu - 0.05], [hf - 0.07, hr + s * (q + 0.05), hu - 0.17], [x.chest[0] - 0.05, 0, x.chestU + 0.03]];
          for (let i = 1; i < 4; i++) R.tri(hf - 0.08, hr, hu - 0.03, ...z[i]!, ...z[i + 1]!, m.tail, undefined, (p) => (Math.abs(Math.sin(p.u * 62)) < 0.3 ? m.tailDark : undefined));
          R.tri(hf - 0.08, hr, hu - 0.03, ...z[0]!, ...z[1]!, m.tail);
        });
        if (!x.cover) {
          R.sphere(hf, hr, hu, q + 0.02, HALO_RING, (s) => (Math.abs(s.nu - 0.4) < 0.07 && s.nf > -0.2 ? undefined : null));
          R.sphere(hf + q + 0.012, hr, hu + 0.066, 0.022, m.tail, undefined, true);
        }
      }
      return;
    case 'atlantean': {
      if (x.cover < 2)
        both((s) => {
          // fan ears
          R.newPart();
          const o: V3 = [hf + 0.005, hr + s * q * 0.92, hu - 0.02];
          const tips: V3[] = [[-0.07, 0.07, 0.115], [-0.1, 0.12, 0.05], [-0.09, 0.115, -0.025], [-0.05, 0.075, -0.07]].map(([f, r, u]) => [hf + f!, hr + s * (q + r! + out), hu + u!]);
          for (let i = 0; i < 3; i++) {
            const n = lerpV(lerpV(tips[i]!, tips[i + 1]!, 0.5), o, 0.25);
            R.tri(...o, ...tips[i]!, ...n, m.fin);
            R.tri(...o, ...n, ...tips[i + 1]!, m.fin);
          }
          for (const t of tips) R.capsule(...o, ...t, 0.01, 0.005, m.tail, undefined, true);
        });
      if (!x.cover) {
        // crest fin
        R.newPart();
        const z: V3[] = [[0.07, 0, q * 0.86], [0.03, 0, q + 0.085], [-0.05, 0, q + 0.11], [-0.14, 0, q + 0.06], [-0.18, 0, q * 0.4]];
        for (let i = 0; i < z.length - 1; i++) {
          const a = z[i]!;
          const b = z[i + 1]!;
          const n = lerpV(lerpV(a, b, 0.5), [-0.03, 0, 0], 0.22);
          for (const [p, w] of [[a, n], [n, b]] as [V3, V3][]) R.tri(hf - 0.03, hr, hu + q * 0.5, hf + p[0], hr, hu + p[2], hf + w[0], hr, hu + w[2], m.fin);
        }
      }
      return;
    }
    case 'celestial': {
      if (!x.hasWings) featherWings(R, x);
      R.newPart();
      if (x.cover) {
        // over a hat: a standing ring behind the head
        for (let i = 0; i < 56; i++) {
          const a = (i / 56) * Math.PI * 2;
          R.sphere(hf - q - 0.05, hr + Math.cos(a) * 0.23, hu + 0.05 + Math.sin(a) * 0.23, 0.014, HALO, undefined, true);
        }
        R.glowAt(hf - q - 0.05, hr, hu + 0.05, 8, HALO);
        return;
      }
      const c: V3 = [hf - 0.035, hr, hu + q + 0.12];
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        R.sphere(c[0] + Math.cos(a) * 0.115, c[1] + Math.sin(a) * 0.125, c[2] + Math.cos(a) * -0.02, 0.014, HALO, undefined, true);
      }
      R.glowAt(...c, 6, HALO);
      return;
    }
    default:
      return;
  }
}
const HALO_RING = mat('#e0b040', { shiny: true });
/** Strand line of a beard: its own shadow tone. */
const strandCache = new Map<number, Mat>();
function strand(m: Mat): Mat {
  let d = strandCache.get(m.id);
  if (!d) {
    const [r, g, b] = m.rgb.split(',').map(Number) as V3;
    strandCache.set(m.id, (d = mat(`#${[r, g, b].map((v) => Math.round(v * 0.66).toString(16).padStart(2, '0')).join('')}`)));
  }
  return d;
}

/** Forearm fins and claws, drawn with each arm. */
export function drawArmParts(R: Raster, race: RaceId, m: RaceMats, elbow: V3, hand: V3, s: number): void {
  if (race === 'atlantean') {
    const mid = lerpV(elbow, hand, 0.35);
    R.newPart();
    R.tri(...elbow, ...lerpV(elbow, hand, 0.7), mid[0] - 0.1, mid[1] + s * 0.07, mid[2] + 0.05, m.fin);
  } else if (race === 'dragonkin') R.tri(...lerpV(elbow, hand, -0.1), ...lerpV(elbow, hand, 0.3), elbow[0] - 0.09, elbow[1] + s * 0.03, elbow[2] + 0.03, m.horn);
}

/** Tail from the small of the back: hangs down, sweeps back and curls up. Returns its points. */
function drawTail(R: Raster, x: PartCtx, rad: number, length: number, each?: (p: V3, i: number) => void): V3[] {
  const N = 11;
  const w = x.low;
  const pts: V3[] = [];
  const thin = rad < 0.05;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const sw = Math.sin(w.ph - t * 2.6) * (w.move ? 0.12 : 0.07) * t;
    const u = thin ? x.hipU + 0.06 - 0.3 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) + 0.42 * Math.max(0, t - 0.5) ** 1.2 * 1.6 : x.hipU + 0.05 - (x.hipU - 0.04) * Math.sin(Math.min(1, t * 1.55) * Math.PI * 0.5) + 0.2 * Math.max(0, t - 0.6);
    let p: V3 = [x.pelvis[0] - 0.07 - length * (0.12 * t + 0.88 * t ** 1.15) * (thin ? 0.72 : 1), sw + (thin ? 0.1 * Math.sin(t * Math.PI) : 0), Math.max(rad * (1 - t * 0.7), u)];
    if (w.swim) p = [x.pelvis[0] - 0.07 - 0.12 * Math.sin(t * Math.PI) + Math.sin(w.ph - t * 3) * 0.07 * t, sw, x.hipU + 0.03 - length * t];
    if (w.fall > 0) p = lerpV(p, [-0.04, 0.12 * Math.sin(t * 4), x.hipU - length * t], w.fall);
    pts.push(p);
  }
  chain(R, pts, (t) => rad * (1 - t * (thin ? 0.45 : 0.82)), x.m.tail, thin ? undefined : () => (s) => (s.nu < -0.3 ? x.m.soft : Math.sin(s.f * 120) * Math.sin(s.r * 120 + 1) > 0.5 ? x.m.dark : undefined), 20);
  if (each) for (let i = 1; i < N - 1; i++) each(pts[i]!, i);
  return pts;
}

/** Small bat wings. */
function skinWings(R: Raster, x: PartCtx, k: number): void {
  const flat = x.low.fall;
  const back = x.chest[0] - 0.1 - (x.cloak ? 0.05 : 0);
  const cu = x.chestU + 0.02;
  const beat = x.sway * 0.12 + Math.sin(x.low.ph) * 0.02;
  const f = (v: number) => back + v * (1 - flat);
  for (const s of [-1, 1]) {
    const P = (df: number, r: number, u: number): V3 => [f(df * k), s * (0.05 + r * k), cu + u * k];
    const root = P(0, 0, 0);
    const wrist = P(-0.18, 0.32 - beat, 0.34 + beat);
    const tips = [P(-0.26, 0.72 - beat, 0.2), P(-0.24, 0.6 - beat, -0.16), P(-0.16, 0.32, -0.32), P(-0.02, 0.06, -0.24)];
    R.newPart();
    for (let i = 0; i < 3; i++) {
      const notch = lerpV(lerpV(tips[i]!, tips[i + 1]!, 0.5), wrist, 0.2);
      R.tri(...wrist, ...tips[i]!, ...notch, x.m.dark);
      R.tri(...wrist, ...notch, ...tips[i + 1]!, x.m.dark);
    }
    R.tri(...wrist, ...tips[3]!, ...root, x.m.dark);
    R.capsule(...root, ...wrist, 0.02, 0.015, x.m.horn);
    for (let i = 0; i < 3; i++) R.capsule(...wrist, ...tips[i]!, 0.011, 0.005, x.m.horn, undefined, i > 0);
    R.capsule(...wrist, wrist[0], wrist[1], wrist[2] + 0.05, 0.012, 0.004, x.m.hornTip);
  }
}

/** Large feathered wings, half folded: long primaries, a second row, coverts along the arm. */
function featherWings(R: Raster, x: PartCtx): void {
  const flat = x.low.fall;
  const back = x.chest[0] - 0.11 - (x.cloak ? 0.05 : 0);
  const cu = x.chestU;
  const beat = x.sway * 0.1 + Math.sin(x.low.ph) * 0.02;
  const f = (v: number) => back + v * (1 - flat);
  for (const s of [-1, 1]) {
    const root: V3 = [f(0), s * 0.05, cu + 0.02];
    const wrist: V3 = [f(-0.14), s * (0.3 - beat * 0.4), cu + 0.3 + beat];
    for (let i = 0; i < 8; i++) {
      const k = i / 7;
      const a = lerpV(root, wrist, 0.2 + 0.8 * k);
      R.capsule(...a, a[0] - 0.05 * (1 - flat), s * (0.11 + 0.4 * k - beat * 0.6), cu - 0.36 + 0.36 * k * k, 0.03, 0.017, FEATHER, (p) => (p.t > 0.8 ? FEATHER_TIP : undefined), i % 2 === 1);
    }
    for (let i = 0; i < 6; i++) {
      const a = lerpV(root, wrist, 0.2 + 0.16 * i);
      R.capsule(a[0] - 0.012, a[1], a[2], a[0] - 0.05 * (1 - flat), s * (0.12 + 0.055 * i), cu - 0.05 + 0.055 * i, 0.03, 0.022, FEATHER_SOFT, undefined, i % 2 === 1);
    }
    R.capsule(...root, ...wrist, 0.042, 0.04, FEATHER);
  }
}

/** Cape of a vampire whose outfit has none. */
export const VAMPIRE_CAPE = { cape: BLACK, capeTrim: LINING, capeLen: 0.1 };

export { DARK as RACE_DARK, BONE };
