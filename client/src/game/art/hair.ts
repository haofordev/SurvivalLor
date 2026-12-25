/**
 * Hair (character rework 2026-12-25): one entry per style of LOOK_HAIRS. A style is a cap over the skull whose lower edge is a line in the
 * angle around the head (fringe, sides, nape), plus locks, spikes, tails and braids hung on it. Under a hat only the cap and what hangs
 * below it is drawn, so nothing sticks through.
 */
import { blend } from './face';
import type { V3 } from './human';
import { mat, type Mat, type Raster, type Sample } from './raster';

interface Cap {
  /** Height (radians) of the hair's edge: middle of the forehead, temples, nape. */
  front: number;
  side: number;
  back: number;
  /** Fringe teeth: how deep, how many over the forehead. */
  teeth?: number;
  n?: number;
  /** Where the parting is (radians, 0 = middle); the fringe is highest there. */
  part?: number;
  /** Thickness over the skull (tiles). */
  r?: number;
  /** Shaved below this height, shown as a shadow. */
  shave?: number;
}
interface Kit {
  R: Raster;
  c: V3;
  q: number;
  fem: boolean;
  sway: number;
  m: Mat;
  tie: Mat;
  /** Nothing on the head: spikes and buns may stand up. */
  open: boolean;
  cap(o: Cap): void;
  /** Hangs down from the head at angle a, height e. out = swing away from the body, wave = curls. */
  lock(a: number, e: number, len: number, w: number, o?: { out?: number; wave?: number; tip?: number; same?: boolean }): void;
  /** Stands out of the head. */
  spike(a: number, e: number, len: number, w: number, up?: number, same?: boolean): void;
  puff(a: number, e: number, dist: number, r: number, same?: boolean): void;
  braid(a: number, e: number, len: number, w: number, fwd?: number): void;
  both(f: (s: number) => void): void;
}

const tri = (x: number): number => Math.abs((((x % 1) + 1) % 1) * 2 - 1);
const ease = (t: number): number => t * t * (3 - 2 * t);

/** In the order of LOOK_HAIRS. */
const STYLES: ((k: Kit) => void)[] = [
  (k) => { // Ngắn (women: a short bob)
    k.cap({ front: 0.52, side: k.fem ? -0.3 : 0.02, back: k.fem ? -0.7 : -0.5, teeth: 0.3, n: 3.5, part: 0.35 });
    if (k.fem) k.both((s) => k.lock(s * 1.25, 0.05, 0.13, 0.036, { tip: 0.012 }));
    else k.both((s) => k.lock(s * 1.3, 0.12, 0.07, 0.022, { tip: 0.006 }));
  },
  (k) => k.cap({ front: 0.72, side: 0.3, back: -0.3, r: 0.006, shave: 0.62 }), // Cắt sát
  (k) => { // Rối
    k.cap({ front: 0.46, side: 0, back: -0.5, teeth: 0.36, n: 4.5, r: 0.022 });
    if (k.open) for (const [a, e, l] of [[0.5, 0.95, 0.09], [-0.7, 0.9, 0.1], [1.6, 0.7, 0.09], [-1.7, 0.75, 0.09], [2.6, 0.6, 0.1], [-2.5, 0.5, 0.1], [3.1, 1.0, 0.11], [0, 1.35, 0.1]] as V3[]) k.spike(a, e, l, 0.05, -0.2, true);
    k.both((s) => k.lock(s * 1.3, 0.1, 0.09, 0.028, { tip: 0.006, out: 0.02 }));
  },
  (k) => { // Đuôi ngựa
    k.cap({ front: 0.5, side: 0.12, back: -0.25, teeth: 0.28, n: 3, part: -0.2 });
    k.both((s) => k.lock(s * 1.12, 0.22, 0.17, 0.024, { tip: 0.006 }));
    tail(k, 0.42, 0.36, 0.05);
  },
  (k) => { // Dài
    k.cap({ front: 0.5, side: -0.35, back: -0.75, teeth: 0.3, n: 3.5, part: 0.15, r: 0.022 });
    k.both((s) => k.lock(s * 1.12, 0.1, 0.28, 0.034, { tip: 0.008 }));
    for (const [a, l] of [[Math.PI, 0.42], [2.5, 0.4], [-2.5, 0.4], [1.95, 0.36], [-1.95, 0.36]] as [number, number][]) k.lock(a, -0.1, l, 0.066, { tip: 0.018, same: a !== Math.PI });
  },
  (k) => { // Búi
    k.cap({ front: 0.58, side: 0.12, back: -0.3, teeth: 0.2, n: 2.5, part: 0.3 });
    k.both((s) => k.lock(s * 1.15, 0.16, 0.14, 0.02, { tip: 0.005 }));
    if (k.open) {
      k.puff(Math.PI, 1.0, 0.045, 0.072);
      k.puff(Math.PI, 0.86, 0.005, 0.05);
    } else k.puff(Math.PI, -0.35, 0.02, 0.055);
  },
  (k) => { // Bím
    k.cap({ front: 0.52, side: 0.02, back: -0.45, teeth: 0.24, n: 3, part: -0.3 });
    k.lock(-1.12, 0.2, 0.16, 0.024, { tip: 0.006 });
    k.lock(1.2, 0.1, 0.1, 0.02, { tip: 0.006 });
    k.braid(Math.PI, -0.35, 0.34, 0.044);
  },
  () => undefined, // Trọc
  (k) => { // Hai bím
    k.cap({ front: 0.44, side: -0.15, back: -0.45, teeth: 0.22, n: 4 });
    k.both((s) => k.braid(s * 1.55, -0.3, 0.3, 0.04, 0.05));
  },
  (k) => { // Mái ngang
    k.cap({ front: 0.33, side: -0.35, back: -0.75, teeth: 0.05, n: 6, r: 0.022 });
    k.both((s) => k.lock(s * 1.08, 0.05, 0.2, 0.04, { tip: 0.032 }));
    for (const a of [Math.PI, 2.45, -2.45, 1.9, -1.9]) k.lock(a, -0.1, 0.44, 0.068, { tip: 0.055, same: a !== Math.PI });
  },
  (k) => { // Xoăn bồng
    k.cap({ front: 0.5, side: -0.2, back: -0.6, teeth: 0.16, n: 4, r: 0.02 });
    k.R.newPart();
    const top = k.open ? 1.25 : 0.1;
    for (let i = 0; i < 34; i++) {
      const e = -0.55 + ((i * 0.618) % 1) * (top + 0.55);
      const a = 0.95 + ((i * 0.381966 * 7) % 1) * (Math.PI * 2 - 1.9);
      k.puff(a, e, 0.012, 0.05, true);
    }
    if (k.open) for (const a of [-0.7, -0.25, 0.25, 0.7]) k.puff(a, 0.75, 0.008, 0.044, true);
  },
  (k) => { // Vuốt ngược
    k.cap({ front: 0.72, side: 0.22, back: -0.5, r: 0.026 });
    if (k.open) for (const a of [-0.5, 0, 0.5]) k.spike(a + Math.PI * 0, 1.05, 0.08, 0.05, 0, true);
    for (const a of [2.6, Math.PI, -2.6]) k.lock(a, -0.15, 0.13, 0.05, { tip: 0.01, out: 0.03, same: a !== 2.6 });
  },
  (k) => { // Cạo hai bên
    k.cap({ front: 0.6, side: 0.62, back: 0.1, r: 0.02, shave: 0.62, teeth: 0.18, n: 2.5, part: 0.6 });
    if (k.open) for (const [a, e, l] of [[0.2, 0.95, 0.09], [-0.3, 1.1, 0.1], [0, 1.45, 0.11], [Math.PI, 1.15, 0.1], [Math.PI, 0.75, 0.08]] as V3[]) k.spike(a, e, l, 0.055, 0.3, true);
  },
  (k) => { // Hai búi
    k.cap({ front: 0.42, side: 0.02, back: -0.35, teeth: 0.18, n: 4.5 });
    k.both((s) => k.lock(s * 1.12, 0.12, 0.2, 0.026, { tip: 0.008 }));
    if (k.open) k.both((s) => k.puff(s * 1.75, 0.82, 0.045, 0.064));
    else k.both((s) => k.puff(s * 1.9, -0.35, 0.02, 0.05));
  },
  (k) => { // Rẽ lệch
    k.cap({ front: 0.4, side: 0.05, back: -0.5, teeth: 0.12, n: 2, part: 0.62, r: 0.024 });
    k.lock(-0.92, 0.34, 0.15, 0.034, { tip: 0.008 });
    k.lock(1.3, 0.1, 0.08, 0.022, { tip: 0.006 });
    if (k.open) k.spike(0.5, 0.95, 0.05, 0.06, 0.2, true);
  },
  (k) => { // Gợn sóng
    k.cap({ front: 0.52, side: -0.3, back: -0.7, teeth: 0.26, n: 2.5, part: -0.4, r: 0.026 });
    k.both((s) => k.lock(s * 1.1, 0.1, 0.32, 0.038, { tip: 0.014, wave: 0.028 }));
    for (const a of [Math.PI, 2.45, -2.45, 1.85, -1.85]) k.lock(a, -0.05, 0.42, 0.068, { tip: 0.03, wave: 0.034, same: a !== Math.PI });
  },
  (k) => { // Buộc thấp
    k.cap({ front: 0.56, side: 0.02, back: -0.6, teeth: 0.24, n: 2, part: 0.1 });
    k.both((s) => k.lock(s * 1.05, 0.24, 0.2, 0.024, { tip: 0.006 }));
    tail(k, -0.42, 0.34, 0.042);
  },
  (k) => { // Dựng đứng
    k.cap({ front: 0.6, side: 0.1, back: -0.4, teeth: 0.24, n: 4, r: 0.02 });
    if (k.open) {
      for (let i = 0; i < 7; i++) k.spike((i / 7) * Math.PI * 2 + 0.2, 0.72, 0.085, 0.054, 0.5, i > 0);
      for (let i = 0; i < 4; i++) k.spike((i / 4) * Math.PI * 2, 1.2, 0.1, 0.054, 0.4, true);
    }
    k.both((s) => k.lock(s * 1.3, 0.12, 0.07, 0.024, { tip: 0.004 }));
  },
  (k) => { // Nửa buộc
    k.cap({ front: 0.54, side: -0.3, back: -0.7, teeth: 0.24, n: 2.5, part: 0.2, r: 0.022 });
    k.both((s) => k.lock(s * 1.1, 0.12, 0.24, 0.028, { tip: 0.006 }));
    for (const a of [Math.PI, 2.45, -2.45, 1.95, -1.95]) k.lock(a, -0.15, 0.34, 0.06, { tip: 0.02, same: a !== Math.PI });
    if (k.open) k.puff(Math.PI, 0.8, 0.025, 0.046);
    if (k.open) k.R.sphere(k.c[0] - k.q * 0.86, k.c[1], k.c[2] + k.q * 0.5, 0.03, k.tie);
  },
  (k) => { // Bob cụp
    k.cap({ front: 0.36, side: -0.45, back: -0.8, teeth: 0.1, n: 5, r: 0.026 });
    for (const a of [1.1, 1.6, 2.1, 2.6, Math.PI, -2.6, -2.1, -1.6, -1.1]) k.lock(a, -0.15, 0.13, 0.05, { tip: 0.034, out: -0.015, same: a !== 1.1 });
  },
];

/** A tied tail at the back of the head, height e. */
function tail(k: Kit, e: number, len: number, w: number): void {
  const [cf, cr, cu] = k.c;
  const q = k.q + 0.02;
  const p0: V3 = [cf - Math.cos(e) * q, cr, cu + Math.sin(e) * q];
  const up = e > 0 ? 0.03 : -0.02;
  const p1: V3 = [p0[0] - 0.07 - 0.05 * k.sway, cr + 0.01, p0[2] + up - 0.03];
  const p2: V3 = [p1[0] - 0.02 - 0.1 * k.sway, cr - 0.01, p1[2] - len * 0.55 + 0.05 * k.sway];
  const p3: V3 = [p2[0] + 0.02 - 0.08 * k.sway, cr + 0.015, p2[2] - len * 0.45 + 0.06 * k.sway];
  k.R.sphere(...p0, 0.034, k.tie);
  k.R.capsule(...p0, ...p1, w * 0.6, w, k.m);
  k.R.capsule(...p1, ...p2, w, w * 0.95, k.m, undefined, true);
  k.R.capsule(...p2, ...p3, w * 0.95, 0.008, k.m, undefined, true);
}

/** cover: 0 bare head, 1 a hat, hood or open helmet, 2 a closed helmet. */
export function drawHairStyle(R: Raster, style: number, hex: string, c: V3, q: number, fem: boolean, sway: number, cover: number, tie: Mat, alpha?: number): void {
  const o = { alpha };
  const m = mat(hex, o);
  const dark = mat(blend(hex, '#1c1024', 0.4), alpha ? { alpha } : {});
  const lite = mat(blend(hex, '#fff4e0', 0.34), o);
  const shadow = mat(blend(hex, '#d8b09a', 0.45), {});
  const [cf, cr, cu] = c;
  const at = (a: number, e: number, d: number): V3 => [cf + Math.cos(e) * Math.cos(a) * d, cr + Math.cos(e) * Math.sin(a) * d, cu + Math.sin(e) * d];
  const k: Kit = {
    R, c, q, fem, sway, m, tie, open: cover === 0,
    both: (f) => {
      f(-1);
      f(1);
    },
    cap: (o) => {
      if (cover === 2) return;
      const line = (a: number): number => {
        const w = Math.abs(a);
        if (w > 1.25) return o.side + (o.back - o.side) * ease(Math.min(1, (w - 1.25) / 1.5));
        const off = a - (o.part ?? 0);
        // the fringe falls from the parting to the temples, in pointed teeth
        const base = o.front + (Math.min(o.side, o.front) + 0.12 - o.front) * ease(Math.min(1, Math.abs(off) / 1.35)) * (o.part === undefined ? (w > 0.85 ? 1 : 0.35) : 1);
        return Math.min(base, w > 1.05 ? o.side + (1.25 - w) * 1.2 : 9) - (o.teeth ?? 0) * (1 - tri(off * (o.n ?? 3) * 0.5)) * (w < 1.1 ? 1 : 0.3);
      };
      const paint = (s: Sample): Mat | null | undefined => {
        const f = s.f - cf;
        const r = s.r - cr;
        const a = Math.atan2(r, f);
        const e = Math.atan2(s.u - cu, Math.hypot(f, r));
        const l = line(a);
        if (e < l) return null;
        if (o.shave !== undefined && e < o.shave + (Math.abs(a) < 0.6 ? -0.2 : 0)) return shadow;
        if (e < l + 0.075) return dark;
        const st = Math.sin(a * 17 + Math.sin(a * 5) * 2 + e * 1.4);
        if (st > 0.93 && e < 1.05) return dark;
        if (Math.abs(e - 0.8 - 0.07 * Math.sin(a * 13)) < 0.085 && st < 0.5 && o.r !== 0.006) return lite;
        return undefined;
      };
      R.sphere(cf - 0.008, cr, cu + 0.01, q + (o.r ?? 0.018), m, paint);
    },
    lock: (a, e, len, w, o = {}) => {
      if (cover === 2 && e > -0.05 && len < 0.2) return;
      const p0 = at(a, e, q + 0.004);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const out = o.out ?? 0.02;
      const back = Math.max(0.2, 0.6 - ca * 0.6) * sway;
      const wv = o.wave ?? 0;
      const N = 4;
      let p = p0;
      for (let i = 1; i <= N; i++) {
        const t = i / N;
        const n: V3 = [p0[0] + ca * out * Math.sin(t * 2) - back * 0.2 * t * t * (len / 0.3), p0[1] + sa * (out * Math.sin(t * 2) + wv * Math.sin(t * 9)), p0[2] - len * t * (1 - 0.18 * back * t) ];
        const r0 = w * (i === 1 ? 0.75 : 1 - (1 - (o.tip ?? 0.02) / w) * ((i - 1) / N) ** 1.5);
        const r1 = w * (1 - (1 - (o.tip ?? 0.02) / w) * t ** 1.5);
        R.capsule(...p, ...n, r0, r1, m, w > 0.03 ? (s) => (Math.abs(Math.sin((ca > -0.4 && Math.abs(sa) > 0.75 ? s.f - p0[0] : s.r - p0[1]) * 62 + 0.6)) < 0.13 ? dark : undefined) : undefined, i > 1 || !!o.same);
        p = n;
      }
    },
    spike: (a, e, len, w, up = 0, same = false) => {
      const p0 = at(a, e, q * 0.86);
      const p1 = at(a, e, q + len);
      R.capsule(...p0, p1[0] - 0.02 * sway, p1[1], p1[2] + up * len, w, 0.004, m, undefined, same);
    },
    puff: (a, e, dist, r, same = false) => R.sphere(...at(a, e, q + dist), r, m, r > 0.045 ? (s) => (Math.abs(Math.sin(s.nr * 5 + s.nu * 4)) < 0.13 ? dark : undefined) : undefined, same),
    braid: (a, e, len, w, fwd = 0) => {
      const p0 = at(a, e, q + 0.012);
      const n = 6;
      R.newPart();
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        R.sphere(p0[0] + fwd * Math.min(1, t * 2) - 0.1 * sway * t, p0[1] + (i % 2 ? 0.008 : -0.008), p0[2] - len * t, w * (1 - 0.35 * t), m, (s) => (s.nu < -0.55 ? dark : undefined), true);
      }
      R.sphere(p0[0] + fwd - 0.1 * sway, p0[1], p0[2] - len - 0.02, w * 0.55, tie);
      R.capsule(p0[0] + fwd - 0.1 * sway, p0[1], p0[2] - len - 0.03, p0[0] + fwd - 0.12 * sway, p0[1], p0[2] - len - 0.075, w * 0.5, 0.006, m);
    },
  };
  STYLES[style]?.(k);
}
