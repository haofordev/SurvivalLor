/** Hair of the portraits: 17 styles made of a front mass with pointed locks, an optional back mass and shine. */
import { HEAD_W } from './face';
import { alpha, circle, inkOf, join, light, luma, mix, path, shadow, type Pen } from './pen';

type Back = 'none' | 'bob' | 'long' | 'wavy' | 'mid' | 'ponyHigh' | 'ponyLow' | 'bun' | 'braid' | 'topknot' | 'tail';
/** A lock of the fringe, listed right to left: tip x, y, then the valley to its left. */
type Lock = [number, number, number, number];

export interface HairStyle {
  id: string;
  /** Extra volume of the crown. */
  vol: number;
  /** Lower end of the side locks; under 90 = sideburns only (ears visible). */
  side: number;
  /** Width of the side locks at the temples. */
  sideW: number;
  locks: Lock[];
  /** Parting: where the strands start. */
  part: [number, number];
  /** Curl of the locks: + bend right, − bend left. */
  bend: number;
  tufts?: string;
  back: Back;
  /** Swept back: the hairline shows, strands run upward. */
  up?: boolean;
  /** Very short. */
  buzz?: boolean;
  bald?: boolean;
}

const S = (id: string, vol: number, side: number, sideW: number, part: [number, number], bend: number, locks: Lock[], back: Back, x: Partial<HairStyle> = {}): HairStyle => ({ id, vol, side, sideW, part, bend, locks, back, ...x });

const SWEEP: Lock[] = [[128, 82, 121, 65], [116, 77, 107, 61], [102, 71, 90, 55], [75, 77, 73, 70]];
const CURTAIN: Lock[] = [[130, 92, 123, 71], [117, 76, 101, 50], [83, 76, 77, 71]];
const BLUNT: Lock[] = [[126, 79, 120, 73], [115, 79, 109, 73], [104, 80, 98, 73], [92, 79, 86, 73], [81, 79, 75, 74]];
const MESSY: Lock[] = [[129, 83, 122, 66], [117, 79, 111, 64], [106, 81, 97, 62], [91, 77, 86, 64], [79, 81, 73, 68]];
const LINE: Lock[] = [[126, 71, 122, 62], [112, 56, 102, 54], [84, 56, 78, 62]];
const WISPS: Lock[] = [[130, 90, 123, 63], [112, 57, 98, 52], [84, 56, 77, 62]];

const TUFT_SPIKY = 'M67 62Q60 54 53 50Q62 50 67 47Q62 37 55 31Q68 33 75 35Q75 26 72 17Q84 23 91 29Q97 20 106 13Q107 23 109 29Q118 22 131 20Q126 28 126 36Q136 35 147 38Q138 44 135 62Z';
const TUFT_MESSY = 'M67 70Q60 66 56 58Q62 58 65 54Q58 48 58 40Q67 43 71 39Q72 30 80 26Q84 31 91 30Q99 23 109 25Q110 30 114 32Q124 29 130 33Q128 38 130 42Q139 43 142 51Q136 53 135 57Q140 61 141 68Q136 69 133 72Z';
const TUFT_CROP = 'M68 52Q64 44 66 37Q73 40 78 37Q80 30 88 27Q92 32 98 31Q105 26 113 28Q113 33 117 35Q124 33 130 37Q129 42 133 46Q134 50 133 54Z';

export const MEN: Record<number, HairStyle[]> = {
  0: [S('sidepart', 2, 86, 4, [82, 44], 5, SWEEP, 'none'), S('crop', 1, 84, 3.5, [100, 40], -2, [[125, 73, 119, 65], [113, 71, 107, 63], [101, 72, 94, 63], [88, 71, 82, 64], [77, 73, 74, 68]], 'none', { tufts: TUFT_CROP })],
  1: [S('buzz', -3, 82, 2.5, [100, 40], 0, LINE, 'none', { buzz: true, up: true })],
  2: [S('messy', 3, 92, 6, [96, 40], -4, MESSY, 'none', { tufts: TUFT_MESSY }), S('spiky', 1, 88, 5, [100, 42], 3, [[127, 76, 120, 62], [113, 74, 104, 58], [96, 76, 88, 60], [79, 75, 74, 66]], 'none', { tufts: TUFT_SPIKY })],
  3: [S('lowtail', 0, 90, 4, [100, 40], 3, WISPS, 'tail', { up: true })],
  4: [S('swept', 3, 122, 7, [92, 42], 5, [[131, 94, 123, 68], [115, 72, 98, 52], [80, 74, 75, 70]], 'mid')],
  5: [S('topknot', -1, 84, 3, [100, 40], 0, LINE, 'topknot', { up: true })],
  6: [S('mbraid', 0, 88, 4, [100, 40], 2, LINE, 'braid', { up: true })],
  7: [S('bald', 0, 0, 0, [100, 40], 0, [], 'none', { bald: true })],
};
export const WOMEN: Record<number, HairStyle[]> = {
  0: [S('bob', 4, 118, 8, [84, 43], 5, SWEEP, 'bob'), S('bluntbob', 4, 114, 9, [100, 40], 0, BLUNT, 'bob')],
  1: [S('pixie', 2, 96, 6, [80, 44], 5, SWEEP, 'none', { tufts: TUFT_CROP })],
  2: [S('shaggy', 4, 112, 8, [96, 40], -4, MESSY, 'mid', { tufts: TUFT_MESSY })],
  3: [S('ponytail', 2, 106, 5, [90, 42], 4, SWEEP, 'ponyHigh'), S('lowpony', 2, 104, 5, [100, 44], 2, CURTAIN, 'ponyLow')],
  4: [S('long', 4, 128, 8, [84, 43], 5, SWEEP, 'long'), S('wavy', 5, 126, 9, [100, 43], 3, CURTAIN, 'wavy')],
  5: [S('bun', 1, 104, 4.5, [100, 43], 2, CURTAIN, 'bun')],
  6: [S('braid', 2, 104, 6, [86, 43], 4, SWEEP, 'braid')],
  7: [S('pixie', 2, 96, 6, [80, 44], 5, SWEEP, 'none', { tufts: TUFT_CROP })],
};

/** The style adapted to a covered head: flat crown, nothing on top. */
export function underHat(s: HairStyle): HairStyle {
  if (s.bald) return s;
  const back: Back = s.back === 'topknot' || s.back === 'bun' ? 'none' : s.back === 'ponyHigh' ? 'ponyLow' : s.back;
  return { ...s, vol: Math.min(s.vol, 0), tufts: undefined, back };
}

export function frontPath(s: HairStyle): Path2D {
  const L = 100 - HEAD_W;
  const R = 100 + HEAD_W;
  const v = s.vol;
  const o = s.buzz ? 0.6 : 2.2 + Math.max(0, v) * 0.6;
  const y = s.side;
  const long = y >= 100;
  const topY = 37 - v;
  // outer contour, left bottom → crown → right bottom
  let d = `M${L + (long ? 1.5 : 0.6)} ${y}`;
  d += long ? `C${L - o - 4} ${y - 14} ${L - o - 2} 80 ${L - o} 66` : `Q${L - o * 0.8} ${y - 8} ${L - o} 66`;
  d += `C${L - o + 1} ${topY + 5} 84 ${topY} 100 ${topY}`;
  d += `C116 ${topY} ${R + o - 1} ${topY + 5} ${R + o} 66`;
  d += long ? `C${R + o + 2} 80 ${R + o + 4} ${y - 14} ${R - 1.5} ${y}` : `Q${R + o * 0.8} ${y - 8} ${R - 0.6} ${y}`;
  // inside of the right side lock up to the temple
  const w = s.sideW;
  d += long ? `Q${R - 0.5} ${y - 16} ${R - w} 82` : `L${R - w * 0.7} ${y - 3}`;
  let px = R - w;
  let py = s.up ? 72 : 74;
  d += `L${px} ${py}`;
  // fringe
  for (const [tx, ty, vx, vy] of s.locks) {
    d += `Q${(px + tx) / 2 + s.bend * 0.6 + 1} ${(py + ty) / 2} ${tx} ${ty}`;
    d += `Q${(tx + vx) / 2 + s.bend * 0.3 - 2.4} ${(ty + vy) / 2 + 1} ${vx} ${vy}`;
    px = vx;
    py = vy;
  }
  d += `Q${L + w + 1} 70 ${L + w} ${s.up ? 72 : 78}`;
  d += long ? `Q${L + 0.5} ${y - 16} ${L + 1.5} ${y}Z` : `L${L + w * 0.7} ${y - 3}Z`;
  return path(d);
}

/** Everything behind the neck and the body. */
export function drawBackHair(p: Pen, s: HairStyle, col: string, hat: boolean): void {
  if (s.bald) return;
  const dark = shadow(col, 0.85);
  const ink = inkOf(col);
  const L = 100 - HEAD_W;
  const R = 100 + HEAD_W;
  const strands = (x: number[], y0: number, y1: number, k: number) => {
    for (const a of x) p.swoosh(a, y0, a + (a - 100) * 0.18, (y0 + y1) / 2, 100 + (a - 100) * k, y1, 1.6, alpha(ink, 0.5));
  };
  switch (s.back) {
    case 'bob': {
      p.shape(path(`M${L + 2} 54C${L - 13} 72 ${L - 13} 118 ${L - 3} 133Q76 137 84 132L116 132Q124 137 ${R + 3} 133C${R + 13} 118 ${R + 13} 72 ${R - 2} 54Z`), dark, { ink });
      strands([72, 78, 124, 130], 108, 131, 0.96);
      break;
    }
    case 'long': {
      p.shape(path(`M${L + 2} 52C${L - 15} 78 ${L - 14} 140 ${L - 17} 176Q${L - 6} 184 ${L + 10} 182L${R - 10} 182Q${R + 6} 184 ${R + 17} 176C${R + 14} 140 ${R + 15} 78 ${R - 2} 52Z`), dark, { ink });
      strands([64, 72, 80, 120, 128, 136], 104, 178, 1.12);
      break;
    }
    case 'wavy': {
      p.shape(path(`M${L + 2} 52C${L - 20} 76 ${L - 6} 100 ${L - 17} 118C${L - 25} 134 ${L - 11} 142 ${L - 18} 158Q${L - 16} 172 ${L - 4} 170Q${L + 10} 176 100 170Q${R - 10} 176 ${R + 4} 170Q${R + 16} 172 ${R + 18} 158C${R + 11} 142 ${R + 25} 134 ${R + 17} 118C${R + 6} 100 ${R + 20} 76 ${R - 2} 52Z`), dark, { ink });
      strands([66, 74, 126, 134], 100, 164, 1.18);
      break;
    }
    case 'mid': {
      p.shape(path(`M${L + 2} 54C${L - 11} 78 ${L - 11} 122 ${L - 12} 140L${L - 3} 136L${L + 3} 147L${L + 13} 138L100 144L${R - 13} 138L${R - 3} 147L${R + 3} 136L${R + 12} 140C${R + 11} 122 ${R + 11} 78 ${R - 2} 54Z`), dark, { ink });
      strands([68, 76, 124, 132], 104, 138, 1.05);
      break;
    }
    case 'ponyHigh': {
      const t = path('M120 38C140 18 166 34 164 70C163 96 152 112 156 138C142 128 138 108 142 86C145 66 136 52 122 52Z');
      p.shape(t, col, { ink, sh: 'M150 30C158 60 146 90 150 140L180 140L180 20Z' });
      p.swoosh(130, 42, 154, 44, 150, 84, 1.8, alpha(ink, 0.55));
      p.swoosh(140, 34, 162, 52, 151, 108, 1.4, alpha(light(col, 0.4), 0.7));
      break;
    }
    case 'bun': {
      const b = circle(104, hat ? 34 : 29, 15.5, 13.5);
      p.shape(b, col, { ink, sh: 'M104 14Q122 26 112 44L130 44L130 12Z' });
      p.swoosh(92, 32, 100, 18, 114, 24, 1.6, alpha(ink, 0.55));
      p.swoosh(95, 37, 107, 26, 117, 33, 1.4, alpha(ink, 0.5));
      p.swoosh(94, 26, 98, 19, 106, 18.5, 2, alpha(light(col, 0.5), 0.8));
      break;
    }
    case 'topknot': {
      p.shape(path('M91 42Q84 30 93 23Q104 16 114 25Q120 33 110 42Z'), col, { ink, sh: 'M106 16Q118 30 106 44L128 44L128 14Z' });
      p.swoosh(94, 34, 100, 24, 110, 25, 1.6, alpha(ink, 0.55));
      p.shape(path('M91 39Q100 43 110 39L109 44Q100 47 92 44Z'), '#7a3a2a', { w: 0.6 });
      break;
    }
    case 'tail': {
      p.shape(path(`M${R - 4} 104C142 112 144 132 138 156C134 148 128 146 124 128Z`), dark, { ink });
      break;
    }
    default:
      if (s.side >= 90) p.fill(path(`M${L - 2} 70L${L + 1} 96Q${L + 8} 108 ${L + 16} 112L${R - 16} 112Q${R - 8} 108 ${R - 1} 96L${R + 2} 70Z`), dark);
      else p.fill(path(`M${L + 3} 86L${L + 14} 112L${R - 14} 112L${R - 3} 86Z`), dark);
      break;
  }
}

/** Hair falling in front of the shoulders: drawn after the clothes. */
export function drawFrontFall(p: Pen, s: HairStyle, col: string, band: string): void {
  const ink = inkOf(col);
  switch (s.back) {
    case 'long':
    case 'wavy': {
      const wv = s.back === 'wavy';
      for (const k of [-1, 1]) {
        const X = (u: number) => 100 + k * u;
        const d = wv
          ? `M${X(29)} 98C${X(25)} 114 ${X(37)} 122 ${X(31)} 138C${X(27)} 150 ${X(35)} 156 ${X(29)} 172Q${X(36)} 169 ${X(39)} 163Q${X(40)} 170 ${X(38)} 176Q${X(48)} 164 ${X(44)} 146C${X(50)} 130 ${X(41)} 114 ${X(39)} 98Z`
          : `M${X(29)} 96C${X(27)} 118 ${X(33)} 140 ${X(30)} 172Q${X(34)} 170 ${X(36)} 164Q${X(38)} 174 ${X(37)} 182Q${X(41)} 176 ${X(42)} 168Q${X(45)} 172 ${X(46)} 176C${X(48)} 146 ${X(41)} 118 ${X(38)} 96Z`;
        p.shape(path(d), col, { ink, sh: k > 0 ? 'M142 90Q136 140 146 190L170 190L170 90Z' : 'M71 96Q62 140 70 190L78 190L82 96Z' });
        p.swoosh(X(34), 106, X(36), 140, X(40), 168, 1.5, alpha(ink, 0.5));
      }
      break;
    }
    case 'ponyLow': {
      p.shape(path('M128 112C142 118 146 138 141 154C139 166 142 172 137 184C126 176 124 160 127 146C130 134 126 124 122 120Z'), col, { ink, sh: 'M140 112Q134 150 138 190L160 190L160 110Z' });
      p.swoosh(131, 122, 137, 144, 134, 174, 1.6, alpha(ink, 0.55));
      p.shape(path('M121 114Q130 111 134 116L132 123Q125 119 120 121Z'), band, { w: 0.7 });
      break;
    }
    case 'braid': {
      const pts: [number, number, number][] = [[129, 116, 8.5], [134, 127, 9], [137, 139, 9], [138, 151, 8.5], [137, 162, 7.8], [135, 172, 6.6]];
      const tail = path('M131 174Q128 184 134 193Q140 184 139 174Z');
      const lobes = pts.map(([x, y, r]) => join(circle(x - r * 0.42, y, r * 0.72, r * 0.95, 0.7), circle(x + r * 0.42, y + 1.4, r * 0.72, r * 0.95, -0.7)));
      for (const l of [...lobes, tail]) p.outline(l, ink);
      p.fill(tail, col);
      lobes.forEach((l, i) => {
        const [x, y, r] = pts[i]!;
        p.fill(l, col);
        p.fill(circle(x + r * 0.62, y + 3, r * 0.4, r * 0.66, -0.7), shadow(col));
        p.swoosh(x - r * 0.9, y - r * 0.5, x - r * 0.1, y + r * 0.1, x + r * 0.1, y + r * 0.85, 1.4, alpha(ink, 0.8));
        p.swoosh(x + r * 0.95, y - r * 0.3, x + r * 0.3, y + r * 0.1, x + r * 0.1, y + r * 0.85, 1.2, alpha(ink, 0.7));
      });
      p.shape(path('M130 171Q135 174 140.5 171L140 176.5Q135 179 130.5 176.5Z'), band, { w: 0.7 });
      break;
    }
    default:
      break;
  }
}

export function drawFrontHair(p: Pen, s: HairStyle, col: string, hat: boolean, streaks: boolean): void {
  if (s.bald) {
    // shine on the scalp, short hair at the temples
    p.fill(circle(88, 48, 9, 4.6, -0.5), 'rgba(255,255,255,0.34)');
    return;
  }
  const ink = inkOf(col);
  const f = frontPath(s);
  const tufts = s.tufts ? path(s.tufts) : null;
  if (tufts) p.outline(tufts, ink);
  p.outline(f, ink);
  if (tufts) p.fill(tufts, col);
  p.fill(f, col);
  const all = tufts ? join(f, tufts) : f;
  p.clip(all, () => {
    const sh = shadow(col);
    const hi = light(col, luma(col) < 0.25 ? 0.24 : 0.42);
    const [ax, ay] = s.part;
    // shaded far side and inner side of the locks
    p.fill(path('M150 20L126 34Q136 52 128 74Q133 96 129 130L160 130Z'), sh);
    if (s.side >= 100) p.fill(path(`M62 ${s.side + 4}Q74 ${s.side - 12} 73 82L80 78L84 ${s.side + 6}Z`), sh);
    if (!s.buzz)
      for (const [tx, ty, vx, vy] of s.locks) {
        // shadow wedge right of each lock, strand line from the valley to the part
        if (!s.up) p.fill(path(`M${tx} ${ty + 1}Q${tx + 5} ${(ty + vy) / 2} ${tx + 4 + (tx - ax) * 0.02} ${vy - 5}L${tx + 9} ${vy + 4}Z`), alpha(sh, 0.8));
        const mx = vx + (ax - vx) * 0.35 + (vx > ax ? 4 : -4);
        p.swoosh(vx, vy + 0.6, mx, vy - (vy - ay) * 0.62, ax + (vx - ax) * 0.3, ay + 1, 1.7, alpha(ink, 0.6), 'start');
      }
    // side locks: one strand each
    if (s.side >= 100) {
      p.swoosh(69, s.side - 6, 65, 92, 70, 66, 1.4, alpha(ink, 0.5));
      p.swoosh(132, s.side - 8, 136, 92, 131, 66, 1.4, alpha(ink, 0.5));
    }
    if (streaks) for (const k of [-1, 1]) {
      p.swoosh(100 + k * 31, 84, 100 + k * 34, 66, 100 + k * 25, 47, 3.4, alpha('#d6d2d2', 0.75));
      p.swoosh(100 + k * 26.5, 74, 100 + k * 28, 62, 100 + k * 20, 48, 1.8, alpha('#d6d2d2', 0.6));
    }
    if (hat) return;
    if (s.buzz) {
      p.fill(circle(88, 46, 13, 6, -0.45), alpha(hi, 0.5));
      return;
    }
    // angel ring: a band across the crown with a toothed lower edge
    const y = 47 - s.vol * 0.6;
    p.fill(
      path(`M68 ${y + 13}Q78 ${y - 2} 97 ${y - 4}Q111 ${y - 4.5} 121 ${y + 2}Q116 ${y + 1} 113 ${y + 5}Q109 ${y} 103 ${y + 0.6}Q100 ${y + 3} 99 ${y + 8}Q95 ${y + 2} 90 ${y + 3}Q85 ${y + 7} 83 ${y + 12}Q82 ${y + 7} 78 ${y + 9}Q74 ${y + 13} 72 ${y + 18}Q71 ${y + 13} 68 ${y + 13}Z`),
      hi,
    );
    p.fill(path(`M71 ${y + 8}Q80 ${y - 2} 95 ${y - 4}L86 ${y + 1}Z`), alpha(mix(hi, '#ffffff', 0.55), 0.7));
  });
  // loose strand beside the face
  if (s.up && !s.buzz && s.back !== 'topknot') p.swoosh(121, 60, 133, 72, 126, 90, 2, col, 'start');
}
