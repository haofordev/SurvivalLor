/**
 * Faces (character rework 2026-12-25): eyes, brows, nose, mouth, blush, marks and short beards, painted onto the head as a function of two
 * angles seen from the middle of the head: a (0 = straight ahead, + = the person's right) and e (up). No hand-placed pixels, so a face is
 * right in all eight directions and at any resolution. A new face type is one line in FACES.
 */
import { LOOK_EYES, type RaceId } from '../../../../shared/index';
import { hexRgb, mat, type Mat, type Sample } from './raster';

export const blend = (a: string, b: string, k: number): string => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * k).toString(16).padStart(2, '0')).join('')}`;
};

interface FaceType {
  /** Eye half height and half width (radians), slant (+ = outer corner up), how far the lid hangs (0..1). */
  h: number;
  w: number;
  slant: number;
  lid: number;
  /** Brow slant (+ = stern). */
  brow: number;
  mouth: 'line' | 'smile' | 'frown' | 'grin' | 'small';
}
/** In the order of LOOK_FACES. */
const FACES: FaceType[] = [
  { h: 0.225, w: 0.235, slant: 0.05, lid: 0.12, brow: 0.1, mouth: 'line' },
  { h: 0.18, w: 0.25, slant: 0.5, lid: 0.05, brow: 0.6, mouth: 'line' },
  { h: 0.24, w: 0.235, slant: -0.25, lid: 0.05, brow: -0.5, mouth: 'smile' },
  { h: 0.18, w: 0.23, slant: 0.2, lid: 0.3, brow: 0.9, mouth: 'frown' },
  { h: 0.235, w: 0.24, slant: 0.2, lid: 0, brow: -0.2, mouth: 'grin' },
  { h: 0.23, w: 0.24, slant: -0.1, lid: 0.45, brow: -0.3, mouth: 'small' },
];

/** Eye colours of the peoples whose eyes are not human ones (same length as LOOK_EYES). */
const RACE_EYES: Partial<Record<RaceId, string[]>> = {
  goblin: ['#e8c02a', '#f07a2a', '#b8d83a', '#d8a020', '#e85a3a', '#c8e060', '#f0e060', '#ffb040', '#8ad04a', '#d04a6a'],
  dragonkin: ['#ffb020', '#ff6a20', '#5ad07a', '#4ac0f0', '#c070f0', '#ff4040', '#f0e080', '#ffd840', '#40e0c0', '#e8f0ff'],
  undead: ['#7af0e0', '#6ab0ff', '#8aff8a', '#c0a0ff', '#ff9a5a', '#ff6a8a', '#e8f4ff', '#ffe070', '#50e0a0', '#a0d8ff'],
  vampire: ['#ff3040', '#d02070', '#ff7030', '#c040c0', '#f0a030', '#ff5070', '#e8c8d0', '#ff9040', '#a060ff', '#b01020'],
  demon: ['#ffd23a', '#ff6a3a', '#ff4a80', '#c060ff', '#7af07a', '#ff3030', '#f8e8ff', '#ffa030', '#50d8ff', '#e040e0'],
  lamia: ['#f4e040', '#7ae060', '#40d0b0', '#ffa030', '#f07040', '#c0e8a0', '#e8d8a0', '#ffc840', '#50b0f0', '#d060c0'],
  celestial: ['#ffd860', '#8ac8ff', '#a0f0d0', '#ffc0d8', '#d0b0ff', '#fff0a0', '#c8e0ff', '#ffb070', '#7af0f0', '#f0f4ff'],
};
export const raceEyes = (r: RaceId): readonly string[] => RACE_EYES[r] ?? LOOK_EYES;
const GLOW: Partial<Record<RaceId, number>> = { undead: 2.4, vampire: 1.3, demon: 1.2, celestial: 1.4 };
export const eyeGlow = (r: RaceId): number => GLOW[r] ?? 0;
const SLIT = new Set<RaceId>(['dragonkin', 'lamia']);

export interface FaceSpec {
  race: RaceId;
  fem: boolean;
  skin: string;
  hair: string;
  eyes: number;
  face: number;
  mark: number;
  beard: number;
  /** Asleep, dead. */
  closed: boolean;
  /** Hurt. */
  squint?: boolean;
  /** Scales on the cheeks and brows (scaled races). */
  scale?: Mat;
  /** Glowing lines (Atlanteans, undead cracks, demon marks): painted where the function says so. */
  sign?: (a: number, e: number) => Mat | undefined;
}
export type FacePaint = (a: number, e: number) => Mat | null | undefined;

/** Where the eyes sit. A little high, because the camera looks down on everybody. */
export const EYE_A = 0.42;
export const EYE_E = 0.03;

const INK = '#241820';
export function facePaint(o: FaceSpec): FacePaint {
  const t = FACES[o.face] ?? FACES[0]!;
  const gel = o.race === 'slime';
  const h = t.h * (o.fem ? 1.1 : 0.94) * (o.race === 'goblin' || o.race === 'fairy' ? 1.12 : 1);
  const w = t.w * (o.fem ? 1.04 : 1);
  const hex = raceEyes(o.race)[o.eyes] ?? raceEyes(o.race)[0]!;
  const lit = !!GLOW[o.race];
  const flat = { flat: true };
  const iris = mat(hex, lit ? { emissive: true } : flat);
  const irisUp = mat(blend(hex, INK, lit ? 0.25 : 0.42), flat);
  const irisLo = mat(blend(hex, '#ffffff', 0.38), flat);
  const pupil = mat(blend(hex, '#120a14', 0.86), flat);
  const white = mat(o.race === 'demon' ? '#3a2630' : blend('#ffffff', o.skin, 0.22), flat);
  const shine = mat('#ffffff', flat);
  const lash = mat(gel ? blend(o.skin, '#10104a', 0.75) : blend(INK, o.hair, 0.22), flat);
  const brow = mat(blend(o.hair, INK, 0.35), flat);
  const shade = mat(blend(o.skin, '#a03a3a', 0.3), flat);
  const deep = mat(blend(o.skin, '#5a1820', 0.62), flat);
  const lip = mat(o.fem ? blend(o.skin, '#d03a50', 0.62) : blend(o.skin, '#7a2a2a', 0.55), flat);
  const blush = mat(blend(o.skin, '#ff6a7a', 0.34), flat);
  const inkMark = mat(blend(o.skin, '#204a8a', 0.7), flat);
  const paintMark = mat('#c8382e', flat);
  const freckle = mat(blend(o.skin, '#8a4a20', 0.5), flat);
  const scar = mat(blend(o.skin, '#ffe0d8', 0.45), flat);
  const stubble = mat(blend(o.skin, o.hair, 0.3), flat);
  const beard = mat(o.hair, { shiny: true });
  const beardLo = mat(blend(o.hair, INK, 0.35));
  const px = 0.082; // about one pixel
  const mouth = (a: number, e: number): boolean => {
    const m = Math.abs(a);
    const d = e + 0.4;
    switch (t.mouth) {
      case 'smile':
        return m < 0.17 && Math.abs(d - m * m * 2.4) < 0.04;
      case 'grin':
        return a > -0.12 && a < 0.2 && Math.abs(d - Math.max(0, a) ** 2 * 3.2) < 0.045;
      case 'frown':
        return m < 0.16 && Math.abs(d + m * m * 2.2) < 0.04;
      case 'small':
        return m < 0.07 && Math.abs(d) < 0.05;
      default:
        return m < 0.12 && Math.abs(d) < 0.038;
    }
  };
  return (a, e) => {
    const m = Math.abs(a);
    if (m > 1.5) return undefined;
    // --- eyes
    const x = (m - EYE_A) / w;
    const c = EYE_E + t.slant * 0.05 * x;
    const y = (e - c) / h;
    if (x > -1.12 && x < (o.fem ? 1.34 : 1.15)) {
      if (o.closed || o.squint) {
        if (Math.abs(y + 0.35 - 0.4 * x * x * (o.squint ? -1 : 1)) < (px * 0.55) / h && Math.abs(x) < 1.05) return lash;
      } else if (gel) {
        // two dark drops with a light in them
        const k = Math.hypot(x * 1.45, y);
        if (k < 1) return (a - Math.sign(a) * EYE_A) / w < 0.05 && y > 0.1 && y < 0.75 && Math.abs(x) < 0.42 ? shine : y < -0.45 ? irisLo : lash;
      } else {
        const top = 1 - t.lid - 0.38 * x * x;
        const bot = -1 + 0.5 * x * x;
        if (y > top && y <= top + (px * 1.05) / h && x > -1.02) return lash;
        if (o.fem && x > 0.95 && y > top - 0.2 && y < top + 0.55) return lash; // outer lashes
        if (y <= top && y > bot && Math.abs(x) <= 1) {
          const ix = x + 0.06;
          const hx = (a - Math.sign(a) * EYE_A) / w;
          if (Math.abs(ix) < 0.74) {
            if (hx > -0.62 && hx < -0.08 && y > top - 0.62 && y < top - 0.02) return shine;
            if (SLIT.has(o.race) ? Math.abs(ix) < 0.17 : Math.abs(ix) < 0.27 && y < 0.4 && y > -0.55) return pupil;
            return y > 0.3 ? irisUp : y < -0.45 ? irisLo : iris;
          }
          return white;
        }
        if (y <= bot && y > bot - (px * 0.6) / h && Math.abs(x) < 0.7) return shade;
      }
      // --- brows
      const be = c + h + 0.13 + t.brow * 0.05 * x;
      if (!gel && Math.abs(x + 0.02) < 0.98 && Math.abs(e - be) < (o.fem ? 0.036 : 0.052) * (1.1 - 0.3 * x)) return brow;
    }
    // --- marks
    switch (o.mark) {
      case 1:
        if (m < 0.75 && m > 0.12 && Math.abs(e + 0.1) < 0.09 && Math.sin(a * 47 + 1) * Math.sin(e * 61 + a * 13) > 0.62) return freckle;
        break;
      case 2:
        if (Math.abs(a - EYE_A - (e - EYE_E) * 0.22) < 0.04 && e > -0.2 && e < 0.5) return scar;
        break;
      case 3:
        if (Math.abs(e + 0.17 - (a - 0.62) * 0.5) < 0.036 && a > 0.4 && a < 0.92) return deep;
        break;
      case 4:
        if (Math.hypot(a + 0.52, e + 0.2) < 0.055) return deep;
        break;
      case 5:
        if (m > 0.34 && m < 0.95 && (Math.abs(e + 0.11) < 0.034 || Math.abs(e + 0.25) < 0.034)) return paintMark;
        break;
      case 6:
        if (a < -0.3 && a > -1.1 && e < 0 && Math.abs(Math.sin((e + 0.2) * 14 + Math.cos(a * 5) * 1.6)) < 0.3 && Math.hypot(a + 0.72, e + 0.2) < 0.36) return inkMark;
        break;
      default:
        break;
    }
    const sg = o.sign?.(a, e);
    if (sg) return sg;
    // --- mouth, beard, nose
    if (mouth(a, e)) return gel ? lash : lip;
    if (o.beard && !o.fem) {
      const jaw = e < -0.2 - 0.12 * Math.cos(m * 1.5) && m < 1.45;
      const lipU = e > -0.36 + m * 0.1 && e < -0.26 - m * 0.28 && m < 0.36;
      const chin = m < 0.26 && e < -0.49;
      if (o.beard === 1 && (jaw || lipU) && e < 0.05) return stubble;
      if (o.beard === 2 && lipU) return beard;
      if (o.beard === 3 && (chin || (lipU && m > 0.1))) return beard;
      if (o.beard >= 4 && ((e < -0.47 && m < 1.45) || (m > 0.5 && m < 1.45 && e < 0.02 - (1.45 - m) * 0.42) || lipU)) return Math.abs(Math.sin(a * 19)) < 0.2 ? beardLo : beard;
    }
    if (m < 0.05 && e < -0.12 && e > -0.2) return gel ? undefined : shade;
    if ((o.fem || o.mark === 7) && !o.scale && Math.hypot((m - 0.66) / (o.mark === 7 ? 0.2 : 0.15), (e + 0.24) / 0.075) < 1) return blush;
    if (o.scale && ((m > 0.8 && e < 0.45) || (m < 0.3 && e > 0.42)) && Math.sin(a * 19) * Math.sin(e * 19 + 1) > 0.05) return o.scale;
    return undefined;
  };
}

/** Angles of a surface point seen from the head's middle. */
export function headShader(head: [number, number, number], paint: FacePaint): (s: Sample) => Mat | null | undefined {
  return (s) => {
    const f = s.f - head[0];
    const r = s.r - head[1];
    const u = s.u - head[2];
    return paint(Math.atan2(r, f), Math.atan2(u, Math.hypot(f, r)));
  };
}
