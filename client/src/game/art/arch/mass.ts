/**
 * Massing for the peoples that build in blocks: which volumes a trade gets (plan), battered blocks, bays of windows,
 * steep roofs, statues, chains. The style files decide how a volume looks.
 */
import { fp, frontOf, onFront, type Front, type Kit, type RGB, type V3 } from './parts';
import { css, darker, lighter, limb, lit, vary } from './parts';
import { stall, type Ctx } from './common';

export interface Vol {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  h: number;
  kind: 'main' | 'wing' | 'tower' | 'upper' | 'forge' | 'drum' | 'yard';
  /** Holds the entrance. */
  door: boolean;
  /** Another volume stands on it. */
  under: boolean;
  i: number;
}
export const top = (v: Vol): number => v.z0 + v.h;
export const mid = (v: Vol): [number, number] => [(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2];

/** Free front left and right of the door, and how deep the building goes. */
export function reach(c: Ctx, inset = 0.28): { l: number; r: number; back: number } {
  const len = c.f.side === 'S' ? c.W : c.D;
  const a = c.f.side === 'S' ? c.f.c : len - c.f.c;
  return { l: a - inset, r: len - a - inset, back: c.f.at - inset };
}

/** Box given along the front (u, right on screen) and outward (d). */
export function vol(f: Front, u0: number, u1: number, d0: number, d1: number, z0: number, h: number, kind: Vol['kind'] = 'main', door = false): Vol {
  const [ax, ay] = fp(f, u0, d0);
  const [bx, by] = fp(f, u1, d1);
  return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by), z0, h, kind, door, under: false, i: 0 };
}

/** Far volumes first; what stands on something comes after it. */
export function order(list: Vol[]): Vol[] {
  const e = 0.001;
  const over = (a: Vol, b: Vol): boolean => a.x0 < b.x1 - e && a.x1 > b.x0 + e && a.y0 < b.y1 - e && a.y1 > b.y0 + e;
  const before = (a: Vol, b: Vol): boolean => (over(a, b) ? a.z0 < b.z0 : a.x1 <= b.x0 + e || a.y1 <= b.y0 + e);
  for (const a of list) a.under = list.some((b) => b !== a && over(a, b) && b.z0 > a.z0 + e);
  const rest = [...list];
  const out: Vol[] = [];
  while (rest.length) {
    let i = rest.findIndex((v) => !rest.some((q) => q !== v && before(q, v) && !before(v, q)));
    if (i < 0) i = 0;
    out.push(...rest.splice(i, 1));
  }
  out.forEach((v, i) => (v.i = i));
  return out;
}

/** The volumes of a home or a hall by trade. h = height of one storey. */
export function plan(c: Ctx, h: number): Vol[] {
  const { f, v } = c;
  const q = reach(c);
  const m = q.r >= q.l - 0.01;
  const near = m ? q.l : q.r;
  const far = m ? q.r : q.l;
  const len = near + far;
  const B = -q.back;
  const out: Vol[] = [];
  const add = (u0: number, u1: number, d0: number, d1: number, z0: number, hh: number, kind: Vol['kind'], door = false): void => {
    out.push(vol(f, m ? u0 : -u1, m ? u1 : -u0, d0, d1, z0, hh, kind, door));
  };
  const cut = Math.max(0.85, -near + len * 0.63);
  switch (c.b.purpose) {
    case 'inn':
      add(-near, far, B, 0, 0, h, 'main', true);
      add(-near + 0.2, far - 0.2, B + 0.15, -0.35, h, h * 0.85, 'upper');
      break;
    case 'townhall':
    case 'community':
      add(-near, -1, B, -0.3, 0, h * 1.1, 'main');
      add(1, far, B, -0.3, 0, h * 1.1, 'main');
      add(-1, 1, B * 0.62, 0, 0, h * 2.1, 'tower', true);
      break;
    case 'barracks':
      add(-near + 1.1, far - 1.1, B, 0, 0, h * 1.1, 'main', true);
      add(-near, -near + 1.1, -1.15, 0.08, 0, h * 1.75, 'tower');
      add(far - 1.1, far, -1.15, 0.08, 0, h * 1.75, 'tower');
      break;
    case 'library':
      add(-near, far - 1.75, B, 0, 0, h * 1.15, 'main', true);
      add(far - 1.75, far, B * 0.78, -0.35, 0, h * 2.3, 'tower');
      break;
    case 'theatre':
      add(-near, far, B, -1.7, 0, h * 1.9, 'drum');
      add(-near + 0.35, far - 0.35, -1.7, 0, 0, h * 1.1, 'main', true);
      break;
    case 'guild':
      add(-near, cut, B, 0, 0, h * 1.05, 'main', true);
      add(-near + 0.18, cut - 0.18, B + 0.15, -0.3, h * 1.05, h * 0.8, 'upper');
      add(cut, far, B + 0.2, -0.45, 0, h * 0.8, 'wing');
      break;
    case 'storage':
    case 'warehouse':
      add(-near, far, B, 0, 0, h * 1.1, 'main', true);
      break;
    case 'training':
      add(-near, cut * 0.75, B, 0, 0, h * 1.05, 'main', true);
      add(cut * 0.75, far, B, -0.1, 0, 0.5, 'yard');
      break;
    case 'forge_hall':
      add(-near, cut * 0.8, B, 0, 0, h * 1.05, 'main', true);
      add(cut * 0.8, far, B, -0.35, 0, h * 0.8, 'forge');
      break;
    default:
      if (v === 1) {
        add(-near, cut, B, 0, 0, h, 'main', true);
        add(cut, far, B + 0.3, -0.35, 0, h * 0.68, 'wing');
      } else if (v === 2) {
        add(-near, far, B, 0, 0, h, 'main', true);
        add(-near + 0.25, -near + 0.25 + len * 0.62, B + 0.2, -0.65, h, h * 0.75, 'upper');
      } else if (v === 3) {
        add(-near, cut, B, 0, 0, h, 'main', true);
        const s = Math.min(far - cut + 0.05, 1.4);
        add(cut, cut + s, B * 0.75, B * 0.75 + Math.max(1.2, s), 0, h * 1.75, 'tower');
      } else add(-near, far, B, 0, 0, h, 'main', true);
  }
  return order(out);
}

// ---------------------------------------------------------------- walls

/** Block with walls leaning in by `bat` tiles at the top. paint gets the side ('S' | 'E'). */
export function block(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1' | 'z0' | 'h'>, bat: number, paint: (w: number, h: number, side: 'S' | 'E') => void, cap: RGB | null): void {
  const { x0, y0, x1, y1, z0 } = v;
  const z1 = z0 + v.h;
  const foot = (w: number, h: number, side: 'S' | 'E'): void => {
    paint(w, h, side);
    const { g } = k;
    const s = g.createLinearGradient(0, 0, 0, 0.6);
    s.addColorStop(0, `rgba(18,18,44,${z0 < 0.4 ? 0.42 : 0.2})`);
    s.addColorStop(1, 'rgba(18,18,44,0)');
    g.fillStyle = s;
    g.fillRect(0, 0, w, 0.6);
  };
  k.face([[x1, y1, z0], [x1, y0, z0], [x1 - bat, y0 + bat, z1], [x1 - bat, y1 - bat, z1]], (w, h) => foot(w, h, 'E'));
  k.face([[x0, y1, z0], [x1, y1, z0], [x1 - bat, y1 - bat, z1], [x0 + bat, y1 - bat, z1]], (w, h) => foot(w, h, 'S'));
  if (cap) {
    k.poly([[x0 + bat, y0 + bat, z1], [x1 - bat, y0 + bat, z1], [x1 - bat, y1 - bat, z1], [x0 + bat, y1 - bat, z1]], css(cap));
    k.line([x1, y1, z0 + 0.02], [x1 - bat, y1 - bat, z1], css(lighter(cap, 0.25), 0.55), 0.016);
  }
}

/** Dressed stone in rows; every block with a lit upper edge. */
export function ashlar(k: Kit, w: number, h: number, col: RGB, bw = 0.42, bh = 0.24, va = 0.09, joint = 0.62): void {
  const { g } = k;
  g.fillStyle = css(darker(col, joint));
  g.fillRect(-0.05, -0.05, w + 0.1, h + 0.1);
  for (let y = 0, r = 0; y < h; y += bh, r++) {
    let x = r % 2 ? -bw * 0.5 : 0;
    while (x < w) {
      const q = bw * (0.75 + k.r() * 0.5);
      const c = vary(k, col, va);
      g.fillStyle = css(c);
      g.fillRect(x + 0.008, y + 0.008, q - 0.016, bh - 0.016);
      g.fillStyle = css(lit(c, 0.3), 0.6);
      g.fillRect(x + 0.008, y + bh - 0.026, q - 0.016, 0.016);
      g.fillRect(x + 0.008, y + 0.008, 0.012, bh - 0.016);
      g.fillStyle = css(darker(c, 0.5), 0.45);
      g.fillRect(x + 0.008, y + 0.008, q - 0.016, 0.016);
      if (k.r() < 0.2) {
        g.fillStyle = css(darker(c, 0.35), 0.4);
        g.fillRect(x + q * k.r() * 0.7, y + bh * (0.25 + k.r() * 0.5), 0.05 + k.r() * 0.08, 0.014);
      }
      x += q;
    }
  }
}

/** Runs over the bays of the two visible sides: the plane is set, u is the middle of the bay, v = 0 at the foot of the volume. */
export function bays(c: Ctx, v: Vol, step: number, fn: (u: number, dim: number, i: number, n: number, front: boolean) => void, o: { edge?: number; d?: number; gap?: number; only?: 'front' | 'flank' } = {}): void {
  const { k, f } = c;
  const d = o.d ?? 0.012;
  for (const side of ['E', 'S'] as const) {
    const front = f.side === side;
    if (o.only && (o.only === 'front') !== front) continue;
    const w = (side === 'S' ? v.x1 - v.x0 : v.y1 - v.y0) - (o.edge ?? 0.2) * 2;
    const [mx, my] = mid(v);
    const n = Math.max(1, Math.round(w / step));
    if (w < 0.3) continue;
    const door = front && v.door ? (side === 'S' ? f.c - mx : my - f.c) : NaN;
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * w;
      if (Math.abs(u - door) < (o.gap ?? 0.95)) continue;
      if (side === 'S') k.south(mx, v.y1 + d, v.z0);
      else k.east(v.x1 + d, my, v.z0);
      fn(u, side === 'E' ? 0.24 : 0, i, n, front);
    }
  }
}

// ---------------------------------------------------------------- roofs

/** Hipped roof (inset = how far the ridge ends lie in; 0 gives gables, half the width a point). paint = the covering. */
export function hip(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, rise: number, inset: number, ov: number, paint: (w: number, h: number) => void, edge: RGB, end: (w: number, h: number) => void = paint, far = false): V3[] {
  const [x0, y0, x1, y1] = [v.x0 - ov, v.y0 - ov, v.x1 + ov, v.y1 + ov];
  const alongX = x1 - x0 >= y1 - y0;
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const i = Math.min(inset + ov, (alongX ? x1 - x0 : y1 - y0) / 2);
  const zr = z + rise;
  const a: V3 = alongX ? [x0 + i, my, zr] : [mx, y0 + i, zr];
  const b: V3 = alongX ? [x1 - i, my, zr] : [mx, y1 - i, zr];
  k.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], css(darker(edge, 0.6)));
  const back = css(darker(edge, 0.35));
  if (alongX) {
    if (far) k.face([[x1, y0, z], [x0, y0, z], a, b], paint); // low roofs show their far slope
    else k.poly([[x0, y0, z], [x1, y0, z], b, a], back);
    k.poly([[x0, y1, z], [x0, y0, z], a], back);
    k.face([[x1, y1, z], [x1, y0, z], b], end);
    k.face([[x0, y1, z], [x1, y1, z], b, a], paint);
  } else {
    if (far) k.face([[x0, y0, z], [x0, y1, z], b, a], paint);
    else k.poly([[x0, y1, z], [x0, y0, z], a, b], back);
    k.poly([[x0, y0, z], [x1, y0, z], a], back);
    k.face([[x1, y1, z], [x1, y0, z], a, b], paint);
    k.face([[x0, y1, z], [x1, y1, z], b], end);
  }
  const hi = css(lit(edge, 0.12));
  k.line([x1, y1, z], b, hi, 0.045);
  if (alongX) k.line([x0, y1, z], a, hi, 0.04);
  else k.line([x1, y0, z], a, hi, 0.04);
  k.line(a, b, hi, 0.06);
  k.line([x0, y1, z], [x1, y1, z], css(darker(edge, 0.3)), 0.04);
  k.line([x1, y1, z], [x1, y0, z], css(darker(edge, 0.45)), 0.04);
  return [a, b];
}

/** Thin piers standing out from the two visible walls, between the bays. */
export function piers(c: Ctx, v: Vol, step: number, h: number, col: RGB, o: { d?: number; w?: number; cap?: (x: number, y: number, z: number) => void; tex?: (w: number, h: number) => void } = {}): void {
  const { k, f } = c;
  const d = o.d ?? 0.16;
  const w = (o.w ?? 0.2) / 2;
  const [mx, my] = mid(v);
  for (const side of ['E', 'S'] as const) {
    const len = side === 'S' ? v.x1 - v.x0 : v.y1 - v.y0;
    const n = Math.max(1, Math.round((len - 0.4) / step));
    const door = f.side === side && v.door ? (side === 'S' ? f.c - mx : my - f.c) : NaN;
    for (let i = 0; i <= n; i++) {
      const u = (i / n - 0.5) * (len - w * 2);
      if (Math.abs(u - door) < 0.8) continue;
      const z1 = v.z0 + h;
      if (side === 'S') {
        const [x, y] = [mx + u, v.y1];
        k.box(x - w, y - 0.02, x + w, y + d, v.z0, z1, col, o.tex);
        k.poly([[x - w, y + d, z1], [x + w, y + d, z1], [x + w, y, z1 + d * 1.5], [x - w, y, z1 + d * 1.5]], css(k.snow ? [232, 238, 250] : lit(col, 0.22)));
        o.cap?.(x, y + d / 2, z1);
      } else {
        const [x, y] = [v.x1, my - u];
        k.poly([[x, y + w, z1], [x + d, y + w, z1], [x, y + w, z1 + d * 1.5]], css(lit(col, 0.02)));
        k.box(x - 0.02, y - w, x + d, y + w, v.z0, z1, col, o.tex);
        k.poly([[x + d, y + w, z1], [x + d, y - w, z1], [x, y - w, z1 + d * 1.5], [x, y + w, z1 + d * 1.5]], css(k.snow ? [206, 214, 236] : lit(col, -0.1)));
        o.cap?.(x + d / 2, y, z1);
      }
    }
  }
}

/** Rows of slates or scales for a roof plane; round > 0 rounds the lower edge. */
export function slates(k: Kit, w: number, h: number, col: RGB, rh = 0.17, sw = 0.19, round = 0, va = 0.16): void {
  const { g } = k;
  g.fillStyle = css(darker(col, 0.5));
  g.fillRect(-0.1, -0.1, w + 0.2, h + 0.2);
  const rows = Math.ceil(h / rh);
  for (let r = rows; r >= 0; r--) {
    const y = r * rh;
    for (let x = r % 2 ? -sw / 2 : 0; x < w; x += sw) {
      const c = vary(k, col, va);
      g.fillStyle = css(darker(c, 0.6));
      g.beginPath();
      if (round) g.roundRect(x + 0.002, y - round * rh - 0.018, sw - 0.004, rh * (1.2 + round), [sw * 0.5, sw * 0.5, 0, 0]);
      else g.rect(x + 0.002, y - 0.018, sw - 0.004, rh);
      g.fill();
      g.fillStyle = css(c);
      g.beginPath();
      if (round) g.roundRect(x + 0.008, y - round * rh, sw - 0.016, rh * (1.2 + round), [sw * 0.48, sw * 0.48, 0, 0]);
      else g.rect(x + 0.008, y, sw - 0.016, rh);
      g.fill();
      g.fillStyle = css(lit(c, 0.32), 0.45);
      g.fillRect(x + sw * 0.25, y + 0.01, sw * 0.4, 0.018);
    }
  }
  if (k.snow) snowCap(k, w, h);
}
/** Snow lying on a roof plane, thick at the ridge and ragged below. */
export function snowCap(k: Kit, w: number, h: number, a = 0.95): void {
  const { g } = k;
  g.fillStyle = `rgba(238,244,255,${a})`;
  g.beginPath();
  g.moveTo(-0.1, h + 0.1);
  const n = Math.max(5, Math.round(w / 0.3));
  for (let i = 0; i <= n; i++) g.lineTo((w * i) / n, h * (0.3 + 0.2 * Math.sin(i * 2.3) + k.r() * 0.22));
  g.lineTo(w + 0.1, h + 0.1);
  g.fill();
  for (let i = 0; i < w * 4; i++) {
    g.beginPath();
    g.ellipse(k.r() * w, k.r() * h * 0.35, 0.08 + k.r() * 0.12, 0.02 + k.r() * 0.02, 0, 0, 7);
    g.fill();
  }
}

/** Flat top with a raised rim of blocks; teeth > 0 adds merlons (pointed ones for spikes). */
export function parapet(k: Kit, v: Pick<Vol, 'x0' | 'y0' | 'x1' | 'y1'>, z: number, col: RGB, floor: RGB, o: { h?: number; teeth?: number; spike?: boolean; out?: number } = {}): void {
  const t = 0.13;
  const q = o.out ?? 0.05;
  const h = o.h ?? 0.16;
  const [x0, y0, x1, y1] = [v.x0 - q, v.y0 - q, v.x1 + q, v.y1 + q];
  k.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], css(floor));
  if (k.snow) k.poly([[x0 + 0.1, y0 + 0.1, z], [x1 - 0.1, y0 + 0.1, z], [x1 - 0.1, y1 - 0.1, z], [x0 + 0.1, y1 - 0.1, z]], 'rgba(236,242,252,0.9)');
  const teeth = (ax: number, ay: number, bx: number, by: number): void => {
    if (!o.teeth) return;
    const l = Math.hypot(bx - ax, by - ay);
    const n = Math.max(2, Math.round(l / o.teeth));
    for (let i = 0; i <= n; i++) {
      const [x, y] = [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n];
      const s = 0.09;
      if (o.spike) {
        const p: V3 = [x, y, z + h + 0.42];
        k.poly([[x + s, y + s, z + h], [x + s, y - s, z + h], p], css(lit(col, -0.32)));
        k.poly([[x - s, y + s, z + h], [x + s, y + s, z + h], p], css(lit(col, 0.12)));
      } else k.box(x - s, y - s, x + s, y + s, z + h, z + h + 0.2, col);
    }
  };
  k.box(x0, y0, x1, y0 + t, z, z + h, col);
  teeth(x0 + t / 2, y0 + t / 2, x1 - t / 2, y0 + t / 2);
  k.box(x0, y0, x0 + t, y1, z, z + h, col);
  teeth(x0 + t / 2, y0 + t / 2, x0 + t / 2, y1 - t / 2);
  k.box(x1 - t, y0, x1, y1, z, z + h, col);
  teeth(x1 - t / 2, y0 + t / 2, x1 - t / 2, y1 - t / 2);
  k.box(x0, y1 - t, x1, y1, z, z + h, col);
  teeth(x0 + t / 2, y1 - t / 2, x1 - t / 2, y1 - t / 2);
}

// ---------------------------------------------------------------- things

/** Chain sagging between two points. */
export function chain(k: Kit, a: V3, b: V3, sag: number, col: RGB, w = 0.05): void {
  const n = Math.max(5, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.1));
  k.screen();
  const { g } = k;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t - Math.sin(t * Math.PI) * sag;
    const X = k.px(x, y);
    const Y = k.py(x, y, z);
    const R = w * 96;
    g.lineWidth = R * 0.34;
    for (const [o, c] of [[0.8, darker(col, 0.6)], [0, i % 2 ? col : lit(col, 0.25)]] as const) {
      g.strokeStyle = css(c);
      g.beginPath();
      g.ellipse(X + o, Y + o, i % 2 ? R * 0.55 : R * 0.28, R * 0.42, 0, 0, 7);
      g.stroke();
    }
  }
}

/** Curved horn or tusk standing at p, leaning along (dx, dy). */
export function hornAt(k: Kit, x: number, y: number, z: number, dx: number, dy: number, h: number, w: number, col: RGB): void {
  limb(k, [[x, y, z], [x + dx * 0.7, y + dy * 0.7, z + h * 0.35], [x + dx, y + dy, z + h * 0.7], [x + dx * 0.75, y + dy * 0.75, z + h]], w, 0.02, col);
}

/** Stone figure standing at (x, y, z), s = scale (about 1.35 s tall), drawn upright toward the viewer. */
export function statue(k: Kit, x: number, y: number, z: number, s: number, col: RGB, tool: 'axe' | 'sword' | 'staff' | 'none' = 'none', o: { beard?: boolean; crown?: RGB; hood?: boolean; wide?: number; wings?: boolean; armour?: boolean; horns?: boolean } = {}): void {
  const w = o.wide ?? 1;
  k.facing(x, y, z);
  const { g } = k;
  const T = g.getTransform();
  k.glow.globalCompositeOperation = 'destination-out';
  k.glow.fillRect(-0.3 * s * w, 0, 0.6 * s * w, 1.2 * s);
  k.glow.globalCompositeOperation = 'source-over';
  g.save();
  g.setTransform(T);
  g.scale(s, s);
  const fill = (c: RGB, r: number, path: () => void, edge = 0.5): void => {
    const gr = g.createLinearGradient(-r, 0, r, 0);
    gr.addColorStop(0, css(lit(c, 0.2)));
    gr.addColorStop(0.45, css(c));
    gr.addColorStop(1, css(lit(c, -0.4)));
    g.beginPath();
    path();
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = css(darker(c, 0.62), edge);
    g.lineWidth = 0.016;
    g.stroke();
  };
  const poly = (...p: number[]) => (): void => {
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath();
  };
  const dark = darker(col, 0.6);
  if (o.wings) for (const q of [-1, 1]) for (let i = 6; i >= 0; i--) {
    const t = i / 6;
    const [ex, ey] = [q * (0.62 - t * 0.28), 1.5 - t * 1.05];
    fill(lit(col, 0.12 - t * 0.12), 0.5, () => {
      g.moveTo(q * 0.12, 0.98 - t * 0.1);
      g.quadraticCurveTo(q * 0.42, 1.3 - t * 0.6, ex, ey);
      g.quadraticCurveTo(q * 0.34, 1.0 - t * 0.6, q * 0.1, 0.84 - t * 0.12);
    });
  }
  // robe with folds
  fill(col, 0.3 * w, () => {
    g.moveTo(-0.3 * w, 0);
    g.quadraticCurveTo(-0.2 * w, 0.42, -0.25 * w, 0.9);
    g.quadraticCurveTo(0, 1.04, 0.25 * w, 0.9);
    g.quadraticCurveTo(0.2 * w, 0.42, 0.3 * w, 0);
    g.quadraticCurveTo(0, -0.07, -0.3 * w, 0);
  });
  g.strokeStyle = css(dark, 0.55);
  g.lineWidth = 0.014;
  for (const u of [-0.2, -0.1, 0.09, 0.2]) {
    g.beginPath();
    g.moveTo(u * 0.7 * w, 0.46);
    g.quadraticCurveTo(u * 0.85 * w, 0.2, u * 1.15 * w, 0.0);
    g.stroke();
  }
  g.fillStyle = css(darker(col, 0.25));
  g.fillRect(-0.205 * w, 0.47, 0.41 * w, 0.07);
  g.fillStyle = css(lit(o.crown ?? col, 0.1));
  g.fillRect(-0.045, 0.46, 0.09, 0.09);
  // tool before the body
  if (tool === 'axe') {
    g.fillStyle = css(darker(col, 0.32));
    g.fillRect(-0.025, 0, 0.05, 0.72);
    for (const q of [-1, 1]) fill(lit(col, q < 0 ? 0.24 : 0), 0.22, () => {
      g.moveTo(q * 0.02, 0.3);
      g.lineTo(q * 0.13, 0.36);
      g.quadraticCurveTo(q * 0.26, 0.21, q * 0.13, 0.05);
      g.lineTo(q * 0.02, 0.12);
      g.closePath();
    }, 0.7);
  } else if (tool === 'sword') {
    fill(lit(col, 0.22), 0.06, poly(-0.045, 0.62, 0.045, 0.62, 0.04, 0.1, 0, 0.0, -0.04, 0.1), 0.7);
    fill(lit(o.crown ?? col, 0.05), 0.15, poly(-0.14, 0.61, 0.14, 0.61, 0.14, 0.66, -0.14, 0.66), 0.7);
  } else if (tool === 'staff') {
    g.fillStyle = css(darker(col, 0.3));
    g.fillRect(-0.355 * w - 0.02, -0.02, 0.04, 1.35);
    fill(lit(o.crown ?? col, 0.12), 0.08, () => g.ellipse(-0.355 * w, 1.39, 0.075, 0.075, 0, 0, 7));
  }
  // arms: from the shoulder pieces to the hands
  const hand: [number, number][] = tool === 'staff' ? [[-0.34 * w, 0.72], [0.05, 0.6]] : tool === 'none' ? [[-0.03, 0.66], [0.04, 0.63]] : [[-0.03, 0.7], [0.03, 0.65]];
  [-1, 1].forEach((q, i) => {
    for (const [lw, c] of [[0.135, darker(col, 0.58)], [0.11, lit(col, q < 0 ? 0.1 : -0.2)]] as const) {
      g.strokeStyle = css(c);
      g.lineWidth = lw;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(q * 0.25 * w, 0.86);
      g.quadraticCurveTo(q * 0.35 * w, 0.62, hand[i][0], hand[i][1]);
      g.stroke();
      g.lineCap = 'butt';
    }
    fill(lit(col, q < 0 ? 0.14 : -0.1), 0.13, () => g.ellipse(hand[i][0], hand[i][1], 0.06, 0.055, 0, 0, 7));
    if (o.armour !== false) fill(lit(col, q < 0 ? 0.12 : -0.14), 0.32 * w, () => g.ellipse(q * 0.25 * w, 0.9, 0.12, 0.09, q * -0.5, 0, 7));
  });
  // head
  if (o.horns) for (const q of [-1, 1]) fill(lit(col, -0.08), 0.3, () => {
    g.moveTo(q * 0.05, 1.22);
    g.quadraticCurveTo(q * 0.26, 1.24, q * 0.2, 1.48);
    g.quadraticCurveTo(q * 0.15, 1.32, q * 0.03, 1.29);
  });
  fill(lit(col, 0.05), 0.13, () => g.ellipse(0, 1.1, 0.115, 0.145, 0, 0, 7));
  if (o.hood) {
    fill(lit(col, 0.02), 0.17, () => {
      g.moveTo(-0.17, 0.92);
      g.quadraticCurveTo(-0.19, 1.28, 0, 1.36);
      g.quadraticCurveTo(0.19, 1.28, 0.17, 0.92);
      g.quadraticCurveTo(0, 0.86, -0.17, 0.92);
    });
    g.fillStyle = css(darker(col, 0.78));
    g.beginPath();
    g.ellipse(0, 1.09, 0.095, 0.13, 0, 0, 7);
    g.fill();
  }
  g.fillStyle = css(darker(col, 0.72));
  for (const q of [-1, 1]) g.fillRect(q * 0.052 - 0.026, 1.095, 0.052, 0.026);
  if (!o.hood) {
    g.fillStyle = css(lit(col, 0.25));
    g.fillRect(-0.085, 1.128, 0.17, 0.022);
    g.fillStyle = css(lit(col, 0.18));
    g.fillRect(-0.017, 1.03, 0.022, 0.09);
  }
  if (o.beard) {
    fill(lit(col, 0.18), 0.14, () => {
      g.moveTo(-0.125, 1.1);
      g.quadraticCurveTo(-0.17, 0.92, -0.07, 0.78);
      g.lineTo(0, 0.7);
      g.lineTo(0.07, 0.78);
      g.quadraticCurveTo(0.17, 0.92, 0.125, 1.1);
      g.quadraticCurveTo(0, 0.98, -0.125, 1.1);
    });
    g.strokeStyle = css(dark, 0.6);
    g.lineWidth = 0.012;
    for (const u of [-0.06, 0, 0.06]) {
      g.beginPath();
      g.moveTo(u, 1.02);
      g.lineTo(u * 0.5, 0.78);
      g.stroke();
    }
  }
  if (o.crown) fill(o.crown, 0.14, () => {
    g.moveTo(-0.125, 1.16);
    for (let i = 0; i < 5; i++) {
      const u = -0.13 + i * 0.065;
      g.lineTo(u, i % 2 ? 1.27 : 1.36);
    }
    g.lineTo(0.125, 1.16);
    g.quadraticCurveTo(0, 1.12, -0.125, 1.16);
  }, 0.8);
  g.restore();
  const e = 0.18 * s * w;
  k.record([[x - e, y + e, z + s], [x, y, z + 1.35 * s], [x + e, y - e, z + s]]);
}

/** Plain pedestal. */
export function plinth(k: Kit, x: number, y: number, s: number, z0: number, h: number, col: RGB): void {
  k.box(x - s, y - s, x + s, y + s, z0, z0 + h, col);
  k.box(x - s * 1.12, y - s * 1.12, x + s * 1.12, y + s * 1.12, z0 + h, z0 + h + 0.06, lit(col, 0.06));
}
/** Market square: two rows of stalls with a lane from the entrance to the middle. cover() = the roof of one stall, heart() = what stands in the middle. */
export function fair(c: Ctx, cover: ((x: number, y: number, w: number, d: number, i: number) => void) | null, heart?: (x: number, y: number) => void): void {
  const { W, D, f, S } = c;
  const at = (x: number, y: number, i: number): void => S.add(x, y, () => {
    stall(c, x, y, 1.6, 0.95, i, cover ? 'none' : 'cloth');
    cover?.(x, y, 1.6, 0.95, i);
  });
  let i = c.v;
  if (f.side === 'S') {
    const n = Math.max(2, Math.floor((W - 0.4) / 2.05));
    for (let j = 0; j < n; j++) {
      const x = 0.2 + ((W - 0.4) * (j + 0.5)) / n;
      at(x, 0.95, i++);
      if (Math.abs(x - f.c) > 1.5) at(x, D * 0.62, i++);
    }
    if (heart) S.add(f.c, D * 0.5, () => heart(f.c, D * 0.5));
  } else {
    const n = Math.max(2, Math.floor((D - 0.4) / 1.7));
    for (let j = 0; j < n; j++) {
      const y = 0.35 + ((D - 0.5) * (j + 0.5)) / n;
      at(1.1, y, i++);
      if (Math.abs(y - f.c) > 1.3) at(W * 0.64, y, i++);
    }
    if (heart) S.add(W * 0.52, f.c, () => heart(W * 0.52, f.c));
  }
  S.run();
}


export interface Lobe { x: number; y: number; r: number }
/** Round plans: the big room behind the door and up to two smaller ones on the free ground beside it. back = drawn before the big one. */
export function lobes(c: Ctx, max = 2.2, share = 0.36): { x: number; y: number; r: number; side: (Lobe & { back: boolean; i: number })[] } {
  const { f, W, D } = c;
  const [len, deep] = f.side === 'S' ? [W, D] : [D, W];
  const r = Math.min(len * share, (deep - 0.6) * 0.5, max);
  const [x, y] = fp(f, 0, -r);
  const a = f.side === 'S' ? f.c : len - f.c;
  const out: (Lobe & { back: boolean; i: number })[] = [];
  for (const [q, room] of [[-1, a - r], [1, len - a - r]] as const) {
    if (room < 0.85) continue;
    const s = Math.min(1.15, r * 0.66, (room + 0.35) / 2);
    const [sx, sy] = fp(f, q * (r + room - s - 0.12), -deep * 0.5 + 0.1);
    out.push({ x: sx, y: sy, r: s, back: sx + sy < x + y, i: out.length });
  }
  return { x, y, r, side: out.sort((p, q) => p.x + p.y - q.x - q.y) };
}
