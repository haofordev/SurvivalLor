/**
 * Night layer: a half-resolution offscreen canvas filled with dark blue, with radial lights cut out
 * using destination-out, then composited over the world (under names / UI).
 * Iso view (2026-12-17): a light is a pool on the ground, so it is an ellipse: vertical radius = r × squash.
 */

export interface Light {
  x: number; // CSS px
  y: number;
  r: number; // CSS px (horizontal radius)
  warm: boolean;
  /** Coloured additive glow (RGB) instead of the warm fire glow, e.g. dungeon portals. */
  glow?: [number, number, number];
}

const SCALE = 0.5;

export class Lighting {
  private readonly c = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;

  constructor() {
    this.g = this.c.getContext('2d')!;
  }

  resize(cssW: number, cssH: number): void {
    this.c.width = Math.max(1, Math.ceil(cssW * SCALE));
    this.c.height = Math.max(1, Math.ceil(cssH * SCALE));
  }

  /**
   * Draws darkness with lights onto ctx (identity transform, device pixels).
   * alpha = darkness × ~0.9; dpr converts CSS px to device px. dungeon: a purple-black underground darkness;
   * tone: colour of the darkness of a world layer (layerEnv.ts).
   */
  render(ctx: CanvasRenderingContext2D, alpha: number, lights: readonly Light[], dpr: number, bloodMoon = false, dungeon = false, squash = 1, windows: HTMLCanvasElement | null = null, tone: readonly number[] | null = null): void {
    const g = this.g;
    const w = this.c.width;
    const h = this.c.height;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = tone
      ? `rgba(${tone[0]},${tone[1]},${tone[2]},${alpha.toFixed(3)})`
      : dungeon
      ? `rgba(6,3,10,${alpha.toFixed(3)})`
      : bloodMoon
        ? `rgba(32,2,6,${alpha.toFixed(3)})`
        : `rgba(9,16,50,${alpha.toFixed(3)})`;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    // lit windows of buildings (exteriorLayer.ts) stay bright
    if (windows) g.drawImage(windows, 0, 0, w, h);
    for (const l of lights) {
      const x = l.x * SCALE;
      const y = l.y * SCALE;
      const r = l.r * SCALE;
      if (x + r < 0 || y + r * squash < 0 || x - r > w || y - r * squash > h) continue;
      g.setTransform(1, 0, 0, squash, 0, y * (1 - squash));
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      if (dungeon) {
        // Torch light: bright close by, fading steadily, so the dark closes in well inside r.
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.3, 'rgba(0,0,0,0.92)');
        grad.addColorStop(0.6, 'rgba(0,0,0,0.5)');
        grad.addColorStop(0.85, 'rgba(0,0,0,0.14)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
      } else {
        // a long soft tail, so a pool of light has no visible rim
        grad.addColorStop(0, 'rgba(0,0,0,0.95)');
        grad.addColorStop(0.25, 'rgba(0,0,0,0.8)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0.46)');
        grad.addColorStop(0.75, 'rgba(0,0,0,0.16)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
      }
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';

    ctx.drawImage(this.c, 0, 0, ctx.canvas.width, ctx.canvas.height);

    if (bloodMoon) {
      // Blood-red cast over everything, strongest at the screen edges.
      const cw = ctx.canvas.width;
      const ch = ctx.canvas.height;
      const grad = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.2, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
      grad.addColorStop(0, `rgba(150,10,20,${(0.08 * alpha).toFixed(3)})`);
      grad.addColorStop(1, `rgba(120,0,10,${(0.28 * alpha).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
    }

    // Warm additive glow around fires (or the light's own colour).
    ctx.globalCompositeOperation = 'lighter';
    const glow = Math.min(1, alpha) * 0.3;
    for (const l of lights) {
      if (!l.warm && !l.glow) continue;
      const x = l.x * dpr;
      const y = l.y * dpr;
      const r = l.r * dpr * 0.75;
      if (x + r < 0 || y + r < 0 || x - r > ctx.canvas.width || y - r > ctx.canvas.height) continue;
      ctx.setTransform(1, 0, 0, squash, 0, y * (1 - squash));
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const [cr, cg, cb] = l.glow ?? [255, 150, 60];
      grad.addColorStop(0, `rgba(${cr},${cg},${cb},${glow.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }
}
