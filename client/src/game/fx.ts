/**
 * Visual effects from `fx` messages:
 * - dmg / heal / text: floating text rising and fading over ~1 s (screen space, above the night layer);
 * - telegraph: warning circle that fills up over `dur` seconds, then flashes (boss slam);
 * - shot: fast projectile from (x, y) to (x2, y2) (tower).
 */
import type { S2C } from '../../../shared/index';

type FxMsg = Extract<S2C, { t: 'fx' }>;

const LIFE_MS = 1000;
const FLASH_MS = 260;
const SHOT_SPEED = 40; // tiles per second
const FONT = '"Segoe UI", system-ui, sans-serif';

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  t0: number;
}

interface Telegraph {
  x: number;
  y: number;
  r: number;
  t0: number;
  dur: number; // ms
}

interface Shot {
  x: number;
  y: number;
  x2: number;
  y2: number;
  t0: number;
  dur: number; // ms
}

export class FxLayer {
  private items: FloatText[] = [];
  private telegraphs: Telegraph[] = [];
  private shots: Shot[] = [];

  add(m: FxMsg): void {
    const now = performance.now();
    if (m.kind === 'telegraph') {
      this.telegraphs.push({ x: m.x, y: m.y, r: m.r ?? 2.5, t0: now, dur: Math.max(100, (m.dur ?? 1.2) * 1000) });
      if (this.telegraphs.length > 20) this.telegraphs.shift();
      return;
    }
    if (m.kind === 'shot') {
      const x2 = m.x2 ?? m.x;
      const y2 = m.y2 ?? m.y;
      const dist = Math.hypot(x2 - m.x, y2 - m.y);
      this.shots.push({ x: m.x, y: m.y, x2, y2, t0: now, dur: Math.max(80, Math.min(300, (dist / SHOT_SPEED) * 1000)) });
      if (this.shots.length > 60) this.shots.shift();
      return;
    }
    let s: string;
    let color: string;
    let size = 15;
    if (m.kind === 'dmg') {
      s = m.amount !== undefined ? `-${Math.round(m.amount)}` : m.text ?? '';
      color = '#ff5a4a';
    } else if (m.kind === 'heal') {
      s = m.amount !== undefined ? `+${Math.round(m.amount)}` : m.text ?? '';
      color = '#6cff7a';
    } else {
      s = m.text ?? (m.amount !== undefined ? String(m.amount) : '');
      color = s.includes('XP') ? '#8fd0ff' : '#ffffff';
      size = 14;
    }
    if (!s) return;
    this.items.push({ x: m.x + (Math.random() - 0.5) * 0.35, y: m.y, text: s, color, size, t0: now });
    if (this.items.length > 80) this.items.shift();
  }

  /** Telegraphs and shots, in world tile units (ctx already transformed). */
  drawWorld(ctx: CanvasRenderingContext2D, now: number): void {
    if (this.telegraphs.length) {
      this.telegraphs = this.telegraphs.filter((t) => now - t.t0 < t.dur + FLASH_MS);
      for (const t of this.telegraphs) {
        const e = Math.max(0, (now - t.t0) / t.dur);
        if (e < 1) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.025);
          ctx.fillStyle = `rgba(255,40,30,${(0.1 + 0.08 * e).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,70,40,0.35)';
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r * e, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(255,60,40,${(0.65 + 0.35 * pulse).toFixed(3)})`;
          ctx.lineWidth = 0.08;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const f = (now - t.t0 - t.dur) / FLASH_MS;
          ctx.strokeStyle = `rgba(255,220,180,${(1 - f).toFixed(3)})`;
          ctx.lineWidth = 0.2 * (1 - f) + 0.02;
          ctx.beginPath();
          ctx.arc(t.x, t.y, t.r * (1 + 0.15 * f), 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,120,60,${(0.35 * (1 - f)).toFixed(3)})`;
          ctx.fill();
        }
      }
    }
    if (this.shots.length) {
      this.shots = this.shots.filter((s) => now - s.t0 < s.dur + 120);
      ctx.lineCap = 'round';
      for (const s of this.shots) {
        const e = Math.max(0, (now - s.t0) / s.dur);
        if (e <= 1) {
          const hx = s.x + (s.x2 - s.x) * e;
          const hy = s.y + (s.y2 - s.y) * e;
          const te = Math.max(0, e - 0.3);
          const tx = s.x + (s.x2 - s.x) * te;
          const ty = s.y + (s.y2 - s.y) * te;
          ctx.strokeStyle = 'rgba(255,200,80,0.3)';
          ctx.lineWidth = 0.2;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,245,190,0.95)';
          ctx.lineWidth = 0.07;
          ctx.stroke();
        } else {
          const f = (now - s.t0 - s.dur) / 120;
          ctx.fillStyle = `rgba(255,230,150,${(1 - f).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x2, s.y2, 0.12 + 0.2 * f, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  /** Floating text. toSx / toSy convert world tiles to CSS pixels; ctx must be in CSS-pixel space. */
  draw(ctx: CanvasRenderingContext2D, toSx: (x: number) => number, toSy: (y: number) => number, now: number): void {
    if (this.items.length === 0) return;
    this.items = this.items.filter((f) => now - f.t0 < LIFE_MS);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    for (const f of this.items) {
      const e = Math.max(0, (now - f.t0) / LIFE_MS);
      const rise = 1 - (1 - e) * (1 - e); // ease out
      const alpha = e < 0.6 ? 1 : 1 - (e - 0.6) / 0.4;
      const pop = e < 0.12 ? 0.75 + (e / 0.12) * 0.25 : 1;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `bold ${Math.round(f.size * pop)}px ${FONT}`;
      const sx = toSx(f.x);
      const sy = toSy(f.y - 0.45 - rise * 1.0);
      ctx.strokeText(f.text, sx, sy);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
