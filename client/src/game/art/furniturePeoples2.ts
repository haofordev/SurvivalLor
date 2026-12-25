/**
 * More furniture of the civilizations (2026-12-25): their beds, machines, idols and sea growth. Same rules as furniturePeoples.ts.
 */
import type { ArchStyle } from '../../../../shared/index';
import { archFire } from './archStyles';
import { C, bottle, candle, crystal, hn, legs, oakU, oakX, planks, stones, type Draw, type FurnKind, type LFx, type Pen } from './furnKit';
import type { FurnFx } from './furniture';
import { mat } from './raster';

const K = {
  nest: mat('#c3a35c'), nestD: mat('#8d7038'), gel: mat('#86c8ee', { shiny: true }), gelL: mat('#b9e4fa', { shiny: true }),
  shell: mat('#f0c9bc'), shellD: mat('#cf9488'), shellL: mat('#fbe6dc'), pearl: mat('#f8f3ea', { shiny: true }), pearlG: mat('#fff3dc', { flat: true }),
  coral: [mat('#e8806f'), mat('#f0a45f'), mat('#d9648c'), mat('#9a7ad0')], coralL: mat('#ffd2bd'),
  snake: mat('#2f8a68'), snakeD: mat('#1f6249'), snakeL: mat('#d9c878'), eye: mat('#ffcf4a', { flat: true }),
  silver: mat('#aebfd6', { shiny: true }), silverL: mat('#d5e2f0', { shiny: true }), night: mat('#2b3c74'), star: mat('#ffe9a0', { flat: true }),
};
/** A row of balls and a disc: a rounded rim around an oval. */
function oval(p: Pen, X: number, Y: number, u: number, r: number, m: Parameters<Pen['ball']>[4], n = 22, fx?: LFx): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    p.cap(Math.cos(a) * X, Math.sin(a) * Y, u, Math.cos(b) * X, Math.sin(b) * Y, u, r, m, r, fx);
  }
}
/** Flat oval at height u. */
function pad(p: Pen, X: number, Y: number, u: number, m: Parameters<Pen['quad']>[4], fx?: LFx): void {
  p.quad([-X, -Y, u], [X, -Y, u], [X, Y, u], [-X, Y, u], m, (s) => ((s.x / X) ** 2 + (s.y / Y) ** 2 > 1 ? null : fx?.(s)));
}
const pillow = (p: Pen, w: number, y: number, u = 0.44): void => p.cap(-w * 0.2, y, u, w * 0.2, y, u, 0.1, C.cream);

/** Bed of the people: leaf cradle, nest, gel, clam, cushions in a coil. The sleeper lies at u 0.45 with the head at -y. */
const podBed: Draw = (p, { w, h, arch }) => {
  const X = w / 2 - 0.1;
  const Y = h / 2 - 0.1;
  switch (arch) {
    case 'burrow': {
      for (const [k, u, r] of [[1, 0.1, 0.12], [0.98, 0.24, 0.11], [0.96, 0.36, 0.09]] as const) oval(p, X * k, Y * k, u, r, K.nest, 26, (s) => (hn(s.x * 26 + s.u * 30, s.y * 26, 3) > 0.66 ? K.nestD : undefined));
      pad(p, X, Y, 0.38, C.linenD, (s) => (hn(s.x * 9, s.y * 9, 2) > 0.8 ? K.nest : undefined));
      pillow(p, w * 0.8, -Y + 0.3);
      return;
    }
    case 'crystal': {
      p.cyl(0, 0, 0, 0.12, X, C.stoneD, null, X * 0.96);
      for (let i = 0; i < 5; i++) crystal(p, (i - 2) * X * 0.42, -Y + 0.04 + Math.abs(i - 2) * 0.05, 0, 0.1 - Math.abs(i - 2) * 0.012, i & 1 ? C.runeA : C.runeC);
      p.box(-X, X, -Y + 0.12, Y, 0.05, 0.3, K.gel);
      oval(p, X * 0.94, Y * 0.92, 0.3, 0.13, K.gel, 26);
      pad(p, X, Y * 0.95, 0.42, K.gelL, (s) => (hn(s.x * 7, s.y * 7, 4) > 0.86 ? K.gel : undefined));
      return;
    }
    case 'coral': {
      // the raised half of a clam behind the head, the other half holds the bed
      const fan: LFx = (s) => ((Math.atan2(s.x, s.u - 0.1) * 4.4 + 40) % 1 < 0.16 ? K.shellD : undefined);
      const hi = p.rot === 1 || p.rot === 2 ? 0.66 : 1.12; // low on the near side
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI;
        const a1 = ((i + 1) / 12) * Math.PI;
        const e = (a: number): [number, number, number] => [Math.cos(a) * (w / 2 - 0.03), -h / 2 + 0.08, 0.2 + Math.sin(a) * (hi - 0.2)];
        p.quad([0, -h / 2 + 0.2, 0.2], e(a0), e(a1), [0, -h / 2 + 0.2, 0.2], K.shell, fan);
      }
      oval(p, X, Y, 0.16, 0.15, K.shellD, 26);
      oval(p, X * 0.98, Y * 0.98, 0.3, 0.09, K.shellL, 26);
      pad(p, X, Y, 0.37, C.linen);
      pillow(p, w * 0.8, -Y + 0.3);
      return;
    }
    case 'serpent': {
      // a stone snake coils around the cushions
      p.box(-X, X, -Y, Y, 0, 0.2, C.stone, (s) => (s.u > 0.15 ? C.gold : undefined));
      p.box(-X + 0.06, X - 0.06, -Y + 0.06, Y - 0.06, 0.2, 0.4, C.red, (s) => (s.nu < 0.5 && Math.abs(s.u - 0.3) < 0.02 ? C.redD : undefined));
      const c: LFx = (s) => (s.u > 0.32 ? undefined : K.snakeL);
      oval(p, X, Y, 0.27, 0.075, K.snake, 26, c);
      p.cap(X, Y * 0.6, 0.28, X - 0.05, Y + 0.02, 0.46, 0.07, K.snake, 0.08);
      p.ball(X - 0.05, Y + 0.04, 0.48, 0.095, K.snake);
      p.dot(X - 0.1, Y + 0.12, 0.52, K.eye, 1, 1);
      p.cap(-w * 0.22, -Y + 0.26, 0.45, w * 0.22, -Y + 0.26, 0.45, 0.11, C.gold);
      return;
    }
    default: {
      // leaf cradle hung between two bent branches
      for (const s of [-1, 1]) {
        p.cap(0, s * (h / 2 - 0.06), 0, 0, s * (h / 2 - 0.05), 0.5, 0.06, C.oakD);
        if (s < 0 && p.rot !== 1 && p.rot !== 2) {
          p.cap(0, s * (h / 2 - 0.05), 0.5, 0.24, s * (h / 2 - 0.1), 0.95, 0.05, C.oakD, 0.03);
          p.cap(0, s * (h / 2 - 0.05), 0.5, -0.26, s * (h / 2 - 0.1), 0.86, 0.045, C.oakD, 0.025);
          for (let i = 0; i < 9; i++) p.ball((hn(i, 1) - 0.5) * 0.66, s * (h / 2 - 0.12) + (hn(i, 2) - 0.5) * 0.2, 0.84 + hn(i, 3) * 0.24, 0.07, i & 1 ? C.leaf : C.leafL);
        }
      }
      const rib: LFx = (s) => (Math.abs(s.x) < 0.025 || (Math.abs(s.x) * 1.4 + s.y * 3 + 30) % 1 < 0.13 ? C.leafD : undefined);
      p.box(-X * 0.7, X * 0.7, -Y * 0.86, Y * 0.86, 0.14, 0.32, C.leafD);
      oval(p, X * 0.94, Y * 0.97, 0.34, 0.1, C.leaf, 26);
      pad(p, X, Y, 0.36, C.leafL, rib);
      p.box(-X * 0.72, X * 0.72, -Y * 0.8, Y * 0.82, 0.32, 0.4, C.linen);
      pillow(p, w * 0.8, -Y + 0.28);
    }
  }
};

const basin: Draw = (p, { w, h }) => {
  const R = Math.min(w, h) / 2 - 0.08;
  p.cyl(0, 0, 0, 0.14, R, C.stoneD, C.stone, R * 0.96, undefined, 26);
  p.cyl(0, 0, 0.14, 0.42, R * 0.88, C.stone, C.stoneL, R * 0.92, (s) => ((s.t * 14) % 1 < 0.12 ? C.stoneD : s.u > 0.36 ? C.gold : undefined), 26);
  p.disc(0, 0, 0.425, R * 0.78, C.waterF, (s) => {
    const r = Math.hypot(s.x, s.y) / R;
    return Math.abs(r - 0.34) < 0.018 || Math.abs(r - 0.6) < 0.014 ? C.runeC : undefined;
  });
  p.cyl(0, 0, 0.4, 0.78, 0.09, C.stoneL, C.stoneL, 0.06);
  p.cyl(0, 0, 0.76, 0.86, 0.12, C.stone, C.waterF, 0.24);
  p.cap(0, 0, 0.84, 0, 0, 1.02, 0.045, C.runeC, 0.02);
};
const bonePile: Draw = (p, { seed }) => {
  for (let i = 0; i < 13; i++) {
    const a = hn(i, 1, seed * 50) * 6.28;
    const r = 0.34 * Math.sqrt(hn(i, 2, seed * 50));
    const u = 0.05 + 0.2 * (1 - r / 0.36) * hn(i, 3);
    const b = hn(i, 4, seed * 50) * 3.14;
    const [dx, dy] = [Math.cos(b) * 0.13, Math.sin(b) * 0.13];
    p.cap(Math.cos(a) * r - dx, Math.sin(a) * r - dy, u, Math.cos(a) * r + dx, Math.sin(a) * r + dy, u + 0.04, 0.026, i % 4 ? C.bone : C.linenD);
  }
  for (const [x, y, u] of [[0.02, 0.06, 0.3], [-0.24, 0.2, 0.11], [0.25, 0.19, 0.12]] as const) {
    p.ball(x, y, u, 0.1, C.bone);
    p.box(x - 0.05, x + 0.05, y + 0.04, y + 0.1, u - 0.12, u - 0.04, C.bone);
    for (const k of [-1, 1]) p.dot(x + k * 0.04, y + 0.1, u + 0.01, C.dark, 1, 2, 0, 5);
  }
};
const chains: Draw = (p, { h, seed }) => {
  const y = -h / 2 + 0.05;
  for (const [x, len] of [[-0.24, 0.62 + seed * 0.2], [0.02, 0.9], [0.27, 0.5]] as const) {
    p.box(x - 0.05, x + 0.05, y - 0.03, y + 0.03, 1.66, 1.76, C.ironD);
    for (let k = 0; k * 0.09 < len; k++) p.cap(x + (k & 1 ? 0.018 : -0.018), y + 0.04, 1.66 - k * 0.09, x + (k & 1 ? -0.018 : 0.018), y + 0.04, 1.6 - k * 0.09, 0.021, k & 1 ? C.iron : C.ironL);
    const e = 1.62 - len;
    p.cap(x, y + 0.05, e, x + 0.07, y + 0.1, e - 0.09, 0.022, C.ironL);
    p.cap(x + 0.07, y + 0.1, e - 0.09, x, y + 0.14, e - 0.13, 0.02, C.ironL);
  }
};
/** Upright cog facing the front. */
function cog(p: Pen, x: number, y: number, u: number, r: number, m: typeof C.brass, dark: typeof C.brass): void {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    p.cap(x, y, u, x + Math.cos(a) * r * 1.16, y, u + Math.sin(a) * r * 1.16, r * 0.15, m);
  }
  p.plate(x, y + r * 0.17, u, r, m, (s) => {
    const d = Math.hypot(s.x - x, s.u - u) / r;
    return d < 0.2 || (d > 0.5 && d < 0.72 && (Math.atan2(s.u - u, s.x - x) * 0.955 + 9) % 1 < 0.72) ? dark : undefined;
  }, 1);
}
const gearMachine: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.08;
  const Y = h / 2 - 0.14;
  p.box(-X, X, -Y, Y, 0, 0.14, C.oakD, oakX);
  p.box(-X + 0.04, X - 0.5, -Y, Y - 0.12, 0.14, 0.95, C.copper, (s) => (Math.abs(s.u - 0.3) < 0.02 || Math.abs(s.u - 0.82) < 0.02 ? C.brass : hn(s.x * 9, s.u * 9, 5) > 0.93 ? C.ironD : undefined));
  p.cyl(X - 0.28, -0.06, 0.14, 0.76, 0.22, C.iron, C.ironL, 0.2, (s) => (Math.abs(s.u - 0.62) < 0.025 || Math.abs(s.u - 0.28) < 0.025 ? C.brass : undefined));
  p.cap(X - 0.28, -0.06, 0.76, X - 0.28, -0.06, 1.24, 0.075, C.copper);
  p.cap(X - 0.28, -0.06, 1.22, X - 0.1, 0.06, 1.42, 0.08, C.copper, 0.11);
  p.cap(-X + 0.2, -0.1, 0.95, -X + 0.2, -0.1, 1.3, 0.05, C.ironD);
  p.ball(-X + 0.2, -0.1, 1.34, 0.08, C.btnR);
  cog(p, -X + 0.42, Y - 0.08, 0.6, 0.27, C.brass, C.ironD);
  cog(p, -X + 0.9, Y - 0.06, 0.36, 0.17, C.ironL, C.ironD);
  p.plate(X - 0.27, 0.17, 0.46, 0.09, C.white, (s) => (Math.abs(s.x - X + 0.27 - (s.u - 0.46) * 0.6) < 0.014 && s.u > 0.46 ? C.btnR : undefined), 1.4);
};
const pearlShell: Draw = (p) => {
  const fan: LFx = (s) => ((Math.atan2(s.x, s.u - 0.12) * 4 + 40) % 1 < 0.17 ? K.shellD : undefined);
  p.cyl(0, 0, 0, 0.1, 0.3, C.stoneD, C.stone, 0.27);
  for (let i = 0; i < 12; i++) {
    const e = (a: number): [number, number, number] => [Math.cos(a) * 0.42, -0.3 + 0.05 * Math.sin(a), 0.16 + Math.sin(a) * 0.62];
    p.quad([0, -0.16, 0.14], e((i / 12) * Math.PI), e(((i + 1) / 12) * Math.PI), [0, -0.16, 0.14], K.shell, fan);
  }
  oval(p, 0.36, 0.26, 0.15, 0.075, K.shellD, 20);
  pad(p, 0.36, 0.27, 0.17, K.shellL);
  p.ball(0, 0.02, 0.33, 0.16, K.pearlG, (s) => (s.nu < -0.1 ? K.pearl : undefined));
  p.glow(0, 0.02, 0.33, 15, K.pearlG);
};
const coralGrowth: Draw = (p, { seed }) => {
  const m = K.coral[Math.floor(seed * 4) % 4]!;
  p.cyl(0, 0, 0, 0.12, 0.3, C.stoneD, C.stone, 0.22);
  const branch = (x: number, y: number, u: number, a: number, len: number, r: number, d: number): void => {
    const x2 = x + Math.cos(a) * len * 0.5;
    const y2 = y + Math.sin(a) * len * 0.36;
    const u2 = u + len * 0.86;
    p.cap(x, y, u, x2, y2, u2, r, m, r * 0.78);
    if (!d) return p.ball(x2, y2, u2, r * 0.95, K.coralL);
    for (const k of [-0.75, 0.8]) branch(x2, y2, u2, a + k + (hn(d, a * 9, seed * 30) - 0.5), len * 0.76, r * 0.78, d - 1);
  };
  for (let i = 0; i < 4; i++) branch(0, 0, 0.08, i * 1.57 + seed * 5, 0.32 + 0.12 * hn(i, 4, seed * 20), 0.066, 2);
};
const snakeIdol: Draw = (p) => {
  p.box(-0.32, 0.32, -0.32, 0.32, 0, 0.2, C.stone, stones);
  p.box(-0.27, 0.27, -0.27, 0.27, 0.2, 0.28, C.gold);
  const skin: LFx = (s) => (s.ny > 0.45 ? ((s.u * 11) % 1 < 0.3 ? K.snakeD : K.snakeL) : undefined);
  for (const [u, r] of [[0.36, 0.2], [0.49, 0.15]] as const) oval(p, r, r, u, 0.075, K.snake, 16);
  p.cap(0, -0.1, 0.5, 0, -0.06, 0.98, 0.09, K.snake, 0.08, skin);
  // hood
  p.plate(0, -0.03, 1.13, 0.24, K.snake, (s) => {
    const d = Math.abs(s.x);
    return Math.abs(s.u - 1.13) > 0.24 - d * 0.6 ? null : d < 0.07 ? ((s.u * 11) % 1 < 0.3 ? K.snakeD : K.snakeL) : Math.hypot(d - 0.14, s.u - 1.15) < 0.035 ? K.eye : undefined;
  });
  p.cap(0, -0.04, 1.28, 0, 0.12, 1.3, 0.085, K.snake, 0.06);
  for (const k of [-1, 1]) p.dot(k * 0.055, 0.1, 1.36, K.eye, 1, 2, 5, 4);
  p.cap(0, 0.17, 1.27, 0, 0.23, 1.24, 0.012, C.btnR);
  p.ball(0, -0.05, 1.42, 0.05, C.gold);
};
const organ: Draw = (p, { w, h }) => {
  const X = w / 2 - 0.1;
  const y0 = -h / 2 + 0.06;
  p.box(-X, X, y0, y0 + 0.36, 0, 0.72, C.walD, (s) => (s.ny > 0.7 && Math.abs(Math.abs(s.x) - X * 0.5) < X * 0.38 && s.u > 0.12 && s.u < 0.56 ? C.wal : undefined));
  const n = Math.round(w * 7);
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const x = -X + 0.08 + k * (X * 2 - 0.16);
    const top = 1.12 + 0.5 * Math.abs(k * 2 - 1) ** 1.4 + (Math.abs(k - 0.5) < 0.1 ? 0.4 : 0);
    p.cap(x, y0 + 0.16, 0.72, x, y0 + 0.16, top, 0.05, i % 2 ? C.gold : C.steel);
    p.dot(x, y0 + 0.22, 0.84, C.dark, 1, 1, 0, 5);
  }
  p.box(-X, X, y0 + 0.08, y0 + 0.26, 0.92, 0.97, C.wal);
  p.box(-X * 0.6, X * 0.6, y0 + 0.36, y0 + 0.58, 0.44, 0.5, C.wal, (s) => (s.nu > 0.5 && s.y > y0 + 0.42 ? ((s.x * 13 + 20) % 1 < 0.2 ? C.ink : C.cream) : undefined));
  for (const s of [-1, 1]) {
    p.box(s * X * 0.55 - 0.03, s * X * 0.55 + 0.03, y0 + 0.36, y0 + 0.54, 0, 0.44, C.walD);
    candle(p, s * X * 0.72, y0 + 0.4, 0.72);
  }
  p.box(-0.24, 0.24, h / 2 - 0.26, h / 2 - 0.08, 0.24, 0.31, C.red);
  legs(p, 0.52, 0.3, 0.24, C.walD, 0.03, 0.05);
};
const mirror: Draw = (p, { h }) => {
  const y = -h / 2 + 0.02;
  const X = 0.27;
  p.quad([-X, y + 0.03, 0.62], [X, y + 0.03, 0.62], [X, y + 0.03, 1.62], [-X, y + 0.03, 1.62], C.gold, (s) => {
    const d = Math.hypot(s.x / X, (s.u - 1.12) / 0.5);
    if (d > 1) return null;
    if (d > 0.84) return (Math.atan2(s.x, s.u - 1.12) * 3.2 + 30) % 1 < 0.3 ? C.brass : undefined;
    const k = s.x * 1.5 + (s.u - 1.12);
    return (k > 0.1 && k < 0.19) || (k > 0.23 && k < 0.26) ? K.silverL : K.silver;
  });
  p.ball(0, y + 0.05, 1.63, 0.06, C.gold);
};
const scales: Draw = (p) => {
  p.cyl(0, 0, 0, 0.3, 0.27, C.stone, C.stoneL, 0.22, (s) => (s.u > 0.24 ? C.gold : undefined));
  p.cap(0, 0, 0.3, 0, 0, 1.3, 0.035, C.gold, 0.025);
  p.ball(0, 0, 1.36, 0.06, C.gold);
  p.cap(-0.36, 0, 1.18, 0.36, 0, 1.28, 0.022, C.gold);
  for (const [x, u] of [[-0.36, 1.18], [0.36, 1.28]] as const) {
    for (const k of [-0.1, 0.1]) p.cap(x, 0, u, x + k, 0.02, u - 0.4, 0.009, C.brass);
    p.cyl(x, 0, u - 0.46, u - 0.4, 0.07, C.gold, C.brass, 0.14);
  }
  crystal(p, -0.36, 0, 0.76, 0.05, C.runeV);
  p.ball(0.36, 0, 0.92, 0.05, C.cream);
};
const starGlobe: Draw = (p, { seed }) => {
  p.cyl(0, 0, 0, 0.1, 0.28, C.stoneD, C.stone, 0.24);
  p.cap(0, 0, 0.1, 0, 0, 0.46, 0.05, C.gold, 0.03);
  p.ball(0, 0, 0.82, 0.24, K.night, (s) => (hn(s.x * 24, s.u * 24, s.y * 9 + seed * 9) > 0.93 ? K.star : hn(s.x * 5, s.u * 7, 2) > 0.8 ? C.blue : undefined));
  // two tilted rings
  for (const [tx, tu] of [[0.36, 0.14], [0.3, -0.24]] as const) {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const q = (a: number): [number, number, number] => [Math.cos(a) * tx, Math.sin(a) * 0.34, 0.82 + Math.cos(a) * tu];
      p.cap(...q((i / n) * 6.2832), ...q(((i + 1) / n) * 6.2832), 0.015, C.gold);
    }
  }
  p.dot(0.36, 0.02, 0.98, K.star, 2, 2, 6, 5);
};
const scrollShelf: Draw = (p, { w, h, seed }) => {
  const X = w / 2 - 0.06;
  const y0 = -h / 2 + 0.03;
  const y1 = y0 + 0.42;
  p.box(-X, X, y0, y0 + 0.04, 0, 1.5, C.walD);
  for (const s of [-1, 1]) p.box(s * X - 0.03, s * X + 0.03, y0, y1, 0, 1.54, C.wal, oakU);
  for (let r = 0; r <= 4; r++) p.box(-X, X, y0, y1, 0.08 + r * 0.355, 0.115 + r * 0.355, C.wal);
  const n = Math.max(3, Math.round(X * 2 / 0.13));
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < n; i++) {
      const v = hn(i, r, seed * 60);
      if (v > 0.86) continue;
      const x = -X + 0.1 + ((i + 0.0) * (X * 2 - 0.2)) / (n - 1);
      const u = 0.18 + r * 0.355;
      const m = v > 0.6 ? C.paperD : C.paper;
      for (const [dx, du] of v < 0.45 ? [[0, 0], [0.05, 0.095]] : [[0, 0]]) {
        p.cap(x + dx!, y0 + 0.08, u + du!, x + dx!, y1 - 0.03 - v * 0.08, u + du!, 0.048, m);
        p.dot(x + dx!, y1 + 0.03 - v * 0.08, u + du!, v < 0.25 ? C.redD : C.leatherD, 1, 1, 0, 6);
      }
    }
  }
  p.box(-X - 0.04, X + 0.04, y0, y1 + 0.02, 1.5, 1.57, C.walL);
};
const vat: Draw = (p, { arch }) => {
  const liquid = arch === 'crystal' ? C.runeC : arch === 'serpent' ? C.venomF : arch === 'gothic' ? C.btnR : C.venomL;
  p.cyl(0, 0, 0, 0.18, 0.34, C.ironD, C.iron, 0.32, (s) => (s.u > 0.13 ? C.brass : undefined));
  p.cyl(0, 0, 0.18, 0.88, 0.27, liquid, null, 0.27, (s) => {
    const a = s.t * Math.PI * 2;
    return s.u > 0.8 ? C.glass : hn(s.t * 26, s.u * 15, 3) > 0.94 ? C.white : Math.abs(Math.sin(a * 0.5 + 0.4)) > 0.985 ? C.white : undefined;
  }, 22);
  p.cyl(0, 0, 0.88, 1.0, 0.32, C.iron, C.ironL, 0.26, (s) => (s.u < 0.92 ? C.brass : undefined));
  p.cap(0, 0, 1.0, 0, 0, 1.12, 0.05, C.copper);
  p.cap(0, 0, 1.12, 0.3, 0.06, 1.12, 0.045, C.copper);
  p.cap(0.32, 0.06, 1.12, 0.36, 0.08, 0.16, 0.04, C.copper);
  p.glow(0, 0, 0.5, 13, liquid);
};
const bar: Draw = (p, { w, h, seed }) => {
  const X = w / 2 - 0.03;
  const Y = h / 2 - 0.16;
  const wood = planks(C.walD, C.walL, 'u', 0.16);
  p.box(-X, X, -Y, Y, 0, 0.74, C.wal, (s) => (s.u < 0.07 || s.u > 0.66 ? C.walD : wood(s)));
  p.box(-X - 0.02, X + 0.02, -Y - 0.05, Y + 0.09, 0.74, 0.81, C.walL, (s) => (s.ny > 0.7 ? C.gold : undefined));
  p.cap(-X, Y + 0.1, 0.18, X, Y + 0.1, 0.18, 0.025, C.brass);
  const n = Math.round(w * 3);
  for (let i = 0; i < n; i++) {
    const x = -X + 0.16 + (i * (X * 2 - 0.32)) / Math.max(1, n - 1);
    const k = hn(i, 5, seed * 80);
    if (k < 0.35) bottle(p, x, -0.12, 0.81, [C.green, C.red, C.mustard, C.purple][Math.floor(k * 11) % 4]!, 1.2);
    else if (k < 0.7) {
      p.cyl(x, 0.08, 0.81, 0.97, 0.06, C.oak, C.white, 0.055, (s) => (Math.abs(s.u - 0.85) < 0.012 || Math.abs(s.u - 0.94) < 0.012 ? C.ironD : undefined), 12);
      p.cap(x + 0.06, 0.08, 0.93, x + 0.1, 0.08, 0.86, 0.014, C.oakD);
    }
  }
};

export const PEOPLE_MODELS2: Partial<Record<FurnKind, Draw>> = {
  basin, pod_bed: podBed, bone_pile: bonePile, chains, gear_machine: gearMachine, pearl_shell: pearlShell, coral_growth: coralGrowth, snake_idol: snakeIdol, organ, mirror, scales, star_globe: starGlobe, scroll_shelf: scrollShelf, vat, bar,
};
export const PEOPLE_LIGHTS2: Partial<Record<FurnKind, number>> = { pearl_shell: 3.4, vat: 1.8 };
export const PEOPLE_FX2: Partial<Record<FurnKind, (w: number, h: number, arch?: ArchStyle) => readonly FurnFx[]>> = {
  gear_machine: (w) => [{ k: 'steam', x: w / 2 - 0.18, y: 0.06, u: 1.45, size: 1, rgb: '' }],
  star_globe: (_w, _h, arch) => [{ k: 'motes', x: 0, y: 0, u: 0.9, size: 0.3, rgb: archFire(arch).rgb }],
  basin: () => [{ k: 'motes', x: 0, y: 0, u: 0.5, size: 0.4, rgb: '170,230,255' }],
};
/** Kinds somebody can lie in. */
export const BED_KINDS: ReadonlySet<FurnKind> = new Set<FurnKind>(['bed', 'pod_bed', 'coffin']);
