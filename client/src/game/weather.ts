/**
 * Weather over the open world (survival round 1, 2026-12-18; TimeState.weather, survival.ts WEATHERS). Screen space,
 * device px, identity transform; drawn after the night layer so it stays readable at night, never in dungeons.
 *
 * - rain / heavy rain / storm: slanted streaks from one pooled particle array (capped), shifted with the camera so
 *   they fall through the world rather than stick to the screen;
 * - storm: darker sky, an occasional lightning flash (double flicker);
 * - fog (and the haze of rain / storm): a veil that closes in from the edges down to WEATHERS[k].view of the view;
 * - cold snap: a pale blue tint and a few snowflakes; heat wave: a warm tint and a faint rising shimmer.
 * Each kind fades in and out (levels eased toward the current weather), so changes are never abrupt.
 */
import { WEATHERS } from '../../../shared/index';
import type { WeatherKind } from '../../../shared/index';

const KINDS: WeatherKind[] = ['clear', 'rain', 'heavy_rain', 'fog', 'storm', 'cold', 'heat'];
/** Level change per second while fading. */
const FADE = 0.35;
const MAX_DROPS = 280;
const MAX_FLAKES = 80;
/** Veil colour per weather kind (rgb). */
const VEIL_RGB: Record<WeatherKind, [number, number, number]> = {
  clear: [220, 226, 236],
  rain: [168, 180, 198],
  heavy_rain: [138, 150, 170],
  fog: [228, 232, 238],
  storm: [70, 80, 100],
  cold: [210, 228, 250],
  heat: [255, 230, 200],
};

export class WeatherFx {
  private readonly level: Record<WeatherKind, number> = { clear: 1, rain: 0, heavy_rain: 0, fog: 0, storm: 0, cold: 0, heat: 0 };
  private last = -1;
  private lastOx = 0;
  private lastOy = 0;
  // rain drops and snowflakes: normalized screen positions 0..1, per-particle speed / length factor
  private readonly dx = new Float32Array(MAX_DROPS);
  private readonly dy = new Float32Array(MAX_DROPS);
  private readonly dk = new Float32Array(MAX_DROPS);
  private readonly fx = new Float32Array(MAX_FLAKES);
  private readonly fy = new Float32Array(MAX_FLAKES);
  private readonly fk = new Float32Array(MAX_FLAKES);
  private seed = 12345;
  /** Lightning: time (ms) of the current flash and when the next one may come. */
  private flashAt = -1e9;
  private nextFlash = 0;

  constructor() {
    for (let i = 0; i < MAX_DROPS; i++) {
      this.dx[i] = this.rand();
      this.dy[i] = this.rand();
      this.dk[i] = 0.7 + this.rand() * 0.6;
    }
    for (let i = 0; i < MAX_FLAKES; i++) {
      this.fx[i] = this.rand();
      this.fy[i] = this.rand();
      this.fk[i] = 0.6 + this.rand() * 0.8;
    }
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Current level 0..1 of a weather kind (eased). */
  levelOf(k: WeatherKind): number {
    return this.level[k];
  }

  /**
   * Draws the weather. W, H: canvas device px; dark: night darkness 0..1; dpr: device px per CSS px; (ox, oy): the
   * renderer's world origin in device px (camera motion moves the particles).
   */
  draw(ctx: CanvasRenderingContext2D, kind: WeatherKind | undefined, W: number, H: number, now: number, dark: number, dpr: number, ox: number, oy: number): void {
    const cur: WeatherKind = kind && kind in WEATHERS ? kind : 'clear';
    const dt = this.last < 0 ? 1 : Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    const first = this.last < 0;
    this.last = now;
    const lv = this.level;
    for (const k of KINDS) {
      const target = k === cur ? 1 : 0;
      lv[k] = first ? target : lv[k] + Math.max(-FADE * dt, Math.min(FADE * dt, target - lv[k]));
    }
    const camDx = first ? 0 : ox - this.lastOx;
    const camDy = first ? 0 : oy - this.lastOy;
    this.lastOx = ox;
    this.lastOy = oy;
    if (lv.clear > 0.995) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // tints
    const storm = lv.storm;
    if (storm > 0.01) {
      ctx.fillStyle = `rgba(12,16,30,${(0.26 * storm * (1 - 0.5 * dark)).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    const rainy = lv.rain * 0.6 + lv.heavy_rain;
    if (rainy > 0.01) {
      ctx.fillStyle = `rgba(40,52,70,${(0.1 * rainy * (1 - 0.5 * dark)).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (lv.cold > 0.01) {
      ctx.fillStyle = `rgba(170,212,255,${(0.13 * lv.cold).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (lv.heat > 0.01) {
      ctx.fillStyle = `rgba(255,160,70,${(0.1 * lv.heat * (1 - 0.6 * dark)).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      this.shimmer(ctx, W, H, now, lv.heat * (1 - dark), dpr);
    }

    // veil (fog; haze of rain and storm): the view closes in to WEATHERS[k].view
    let closeIn = 0;
    let vr = 0;
    let vg = 0;
    let vb = 0;
    for (const k of KINDS) {
      const c = lv[k] * (1 - WEATHERS[k].view);
      if (c <= 0) continue;
      const col = VEIL_RGB[k];
      closeIn += c;
      vr += col[0] * c;
      vg += col[1] * c;
      vb += col[2] * c;
    }
    if (closeIn > 0.005) this.veil(ctx, W, H, Math.min(0.6, closeIn), vr / closeIn, vg / closeIn, vb / closeIn, dark);

    // rain streaks
    const amount = Math.min(1, lv.rain * 0.4 + lv.heavy_rain * 0.75 + storm);
    if (amount > 0.01) this.rain(ctx, W, H, dt, amount, storm + lv.heavy_rain * 0.5, dark, dpr, camDx, camDy);

    // snow
    if (lv.cold > 0.01) this.snow(ctx, W, H, dt, lv.cold, now, dpr, camDx, camDy);

    // lightning
    if (storm > 0.3) {
      if (now >= this.nextFlash) {
        if (this.nextFlash > 0) this.flashAt = now;
        this.nextFlash = now + 6000 + this.rand() * 9000;
      }
    }
    const fe = now - this.flashAt;
    if (fe >= 0 && fe < 450) {
      const a = (fe < 80 ? 1 : fe < 140 ? 0.25 : fe < 220 ? 0.8 : Math.max(0, 1 - (fe - 220) / 230)) * 0.55 * Math.max(0.3, storm);
      ctx.fillStyle = `rgba(230,238,255,${a.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private veil(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, cr: number, cg: number, cb: number, dark: number): void {
    const cx = W / 2;
    const cy = H / 2;
    const M = Math.hypot(W, H) / 2;
    const view = 1 - k;
    // fog is white by day, blue-grey at night; rain haze grey-blue; storms dark
    const lum = 1 - 0.72 * dark;
    const r = Math.round(cr * lum);
    const g = Math.round(cg * lum);
    const b = Math.round(cb * lum);
    const strength = Math.min(0.92, 0.35 + 1.1 * k);
    ctx.fillStyle = `rgba(${r},${g},${b},${(0.14 * k * 2).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createRadialGradient(cx, cy, M * 0.42 * view, cx, cy, M * (0.62 + 0.4 * view));
    grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},${(strength * 0.6).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},${strength.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  private rain(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number, amount: number, wind: number, dark: number, dpr: number, camDx: number, camDy: number): void {
    const n = Math.min(MAX_DROPS, Math.round(MAX_DROPS * amount));
    const slant = 0.18 + 0.25 * wind; // x per y
    const speed = H * (1.6 + 0.6 * wind); // device px per second
    const len = (14 + 10 * wind) * dpr;
    const ux = -camDx / W;
    const uy = -camDy / H;
    ctx.strokeStyle = `rgba(${dark > 0.5 ? '190,205,230' : '214,226,244'},${Math.min(0.75, 0.38 + 0.2 * wind + 0.2 * dark).toFixed(3)})`;
    ctx.lineWidth = Math.max(1, dpr * (0.9 + 0.4 * wind));
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const k = this.dk[i];
      let y = this.dy[i] + (speed * k * dt) / H + uy;
      let x = this.dx[i] + (speed * k * dt * slant) / W + ux;
      if (y > 1.05) {
        y -= 1.1;
        x = this.rand();
      } else if (y < -0.05) y += 1.1;
      x = ((x % 1) + 1) % 1;
      this.dx[i] = x;
      this.dy[i] = y;
      const px = x * W;
      const py = y * H;
      const l = len * k;
      ctx.moveTo(px, py);
      ctx.lineTo(px - l * slant, py - l);
    }
    ctx.stroke();
  }

  private snow(ctx: CanvasRenderingContext2D, W: number, H: number, dt: number, lvl: number, now: number, dpr: number, camDx: number, camDy: number): void {
    const n = Math.round(MAX_FLAKES * lvl);
    const speed = H * 0.12;
    ctx.fillStyle = 'rgba(245,250,255,0.85)';
    for (let i = 0; i < n; i++) {
      const k = this.fk[i];
      let y = this.fy[i] + (speed * k * dt) / H - camDy / H;
      let x = this.fx[i] - camDx / W;
      if (y > 1.02) {
        y -= 1.04;
        x = this.rand();
      } else if (y < -0.02) y += 1.04;
      x = ((x % 1) + 1) % 1;
      this.fx[i] = x;
      this.fy[i] = y;
      const sz = Math.max(1, Math.round(dpr * (1.5 + k)));
      const sway = Math.sin(now * 0.0012 * k + i) * 10 * dpr;
      ctx.fillRect(Math.round(x * W + sway), Math.round(y * H), sz, sz);
    }
  }

  private shimmer(ctx: CanvasRenderingContext2D, W: number, H: number, now: number, a: number, dpr: number): void {
    if (a < 0.02) return;
    const t = now * 0.001;
    for (let i = 0; i < 6; i++) {
      const y = (((1 - ((t * 0.05 + i / 6) % 1)) * H) | 0) as number;
      const h = 5 * dpr;
      for (let x = 0; x < W; x += 24 * dpr) {
        const w = Math.sin(x * 0.01 + t * 2 + i) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(255,236,200,${(0.05 * a * w).toFixed(3)})`;
        ctx.fillRect(x, y + Math.sin(x * 0.02 + t * 3) * 3 * dpr, 24 * dpr, h);
      }
    }
  }
}
