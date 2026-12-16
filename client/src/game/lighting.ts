/**
 * Night layer: a half-resolution offscreen canvas filled with dark blue, with radial lights cut out
 * using destination-out, then composited over the world (under names / UI).
 */

export interface Light {
  x: number; // CSS px
  y: number;
  r: number; // CSS px
  warm: boolean;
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
   * alpha = darkness × ~0.9; dpr converts CSS px to device px.
   */
  render(ctx: CanvasRenderingContext2D, alpha: number, lights: Light[], dpr: number, bloodMoon = false): void {
    const g = this.g;
    const w = this.c.width;
    const h = this.c.height;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = bloodMoon ? `rgba(32,2,6,${alpha.toFixed(3)})` : `rgba(6,10,30,${alpha.toFixed(3)})`;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (const l of lights) {
      const x = l.x * SCALE;
      const y = l.y * SCALE;
      const r = l.r * SCALE;
      if (x + r < 0 || y + r < 0 || x - r > w || y - r > h) continue;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.85)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.4)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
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

    // Warm additive glow around fires.
    ctx.globalCompositeOperation = 'lighter';
    const glow = Math.min(1, alpha) * 0.22;
    for (const l of lights) {
      if (!l.warm) continue;
      const x = l.x * dpr;
      const y = l.y * dpr;
      const r = l.r * dpr * 0.75;
      if (x + r < 0 || y + r < 0 || x - r > ctx.canvas.width || y - r > ctx.canvas.height) continue;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(255,150,60,${glow.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
