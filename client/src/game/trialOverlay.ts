/**
 * Marks over the world for the gods (shared/trials.ts): the floor marks of a running trial (S2C trial: circles, sight cones, lines,
 * icons, bars) and what a sensing blessing shows for a while (S2C sense: ore, chests, a path). Its own canvas over the game view, redrawn
 * only while there is something to show; tile coordinates go through the renderer's project().
 */
import { GODS, TRIAL_ACT_RANGE } from '../../../shared/index';
import type { MarkLook, SenseView, TrialMark, TrialView } from '../../../shared/index';
import { el } from '../util/dom';
import { keyOf } from './bindings';

type Project = (x: number, y: number, h?: number) => [number, number];
const LOOK: Record<Exclude<MarkLook, 'idle'>, string> = { good: '#7ee08a', bad: '#ff6a5a', hot: '#ffa040', cold: '#7ac8ff', off: '#9a968c' };
const FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

export class TrialOverlay {
  readonly canvas = el('canvas', { class: 'trial-overlay' });
  trial: TrialView | null = null;
  private trialAt = 0;
  private sense: SenseView | null = null;
  private senseAt = 0;
  private drawn = false;
  /** Shown position of each mark: the server sends about 5 a second, so they glide. */
  private readonly at = new Map<string, { x: number; y: number }>();

  setTrial(v: TrialView | null, now: number): void {
    this.trial = v;
    this.trialAt = now;
    if (!v) this.at.clear();
  }

  setSense(v: SenseView, now: number): void {
    this.sense = v;
    this.senseAt = now;
  }

  left(now: number): number | null {
    return this.trial?.left === undefined ? null : Math.max(0, this.trial.left - (now - this.trialAt) / 1000);
  }

  /** The mark [E] works on. */
  actNear(x: number, y: number): TrialMark | null {
    let best: TrialMark | null = null;
    let bd = TRIAL_ACT_RANGE;
    for (const m of this.trial?.marks ?? []) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (m.act && d <= bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  draw(project: Project, now: number, dt: number, px: number, py: number): void {
    if (this.sense && now - this.senseAt > this.sense.sec * 1000) this.sense = null;
    if (!this.trial && !this.sense) {
      if (this.drawn) this.canvas.getContext('2d')!.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.drawn = false;
      return;
    }
    this.drawn = true;
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    g.textAlign = 'center';
    if (this.sense) this.drawSense(g, this.sense, project, now, w, h, px, py);
    if (this.trial) this.drawTrial(g, this.trial, project, now, dt, px, py);
  }

  private drawTrial(g: CanvasRenderingContext2D, v: TrialView, project: Project, now: number, dt: number, px: number, py: number): void {
    const act = this.actNear(px, py);
    const k = Math.min(1, dt * 9);
    const marks = v.marks.map((m) => {
      const p = this.at.get(m.id);
      if (!p || Math.hypot(p.x - m.x, p.y - m.y) > 3) {
        const q = { x: m.x, y: m.y };
        this.at.set(m.id, q);
        return { m, ...q };
      }
      p.x += (m.x - p.x) * k;
      p.y += (m.y - p.y) * k;
      return { m, x: p.x, y: p.y };
    });
    const col = (m: TrialMark): string => (m.look && m.look !== 'idle' ? LOOK[m.look] : GODS[v.god].color);
    const path = (pts: [number, number][]): void => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    };
    // Floor first: cones, circles, lines; then what stands up.
    for (const { m, x, y } of marks) {
      const color = col(m);
      if (m.cone) {
        const { a, half, len } = m.cone;
        const pts: [number, number][] = [project(x, y)];
        for (let i = 0; i <= 12; i++) {
          const t = a - half + (2 * half * i) / 12;
          pts.push(project(x + Math.cos(t) * len, y + Math.sin(t) * len));
        }
        path(pts);
        g.closePath();
        g.globalAlpha = 0.2;
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = 0.55;
        g.strokeStyle = color;
        g.lineWidth = 1.5;
        g.stroke();
      }
      if (m.r) {
        const pts: [number, number][] = [];
        for (let i = 0; i < 40; i++) pts.push(project(x + Math.cos((i / 40) * Math.PI * 2) * m.r, y + Math.sin((i / 40) * Math.PI * 2) * m.r));
        path(pts);
        g.closePath();
        g.globalAlpha = m.look === 'off' ? 0.08 : 0.15;
        g.fillStyle = color;
        g.fill();
        g.globalAlpha = m.look === 'off' ? 0.4 : 0.85;
        g.strokeStyle = color;
        g.lineWidth = 2.5;
        g.stroke();
      }
      if (m.to) {
        path([project(x, y, 0.3), project(m.to.x, m.to.y, 0.3)]);
        g.strokeStyle = color;
        g.globalAlpha = 0.35;
        g.lineWidth = 7;
        g.stroke();
        g.globalAlpha = 0.95;
        g.lineWidth = 2;
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    const unit = Math.hypot(...(([a, b], [c, d]) => [a - c, b - d] as [number, number])(project(px, py), project(px + 1, py)));
    for (const { m, x, y } of marks) {
      const [sx, sy] = project(x, y);
      let top = sy;
      if (m.icon) {
        const size = Math.round(Math.max(18, unit * 0.62));
        g.font = `${size}px ${FONT}`;
        g.globalAlpha = m.look === 'off' ? 0.55 : 1;
        g.fillStyle = '#fff';
        g.fillText(m.icon, sx, sy + size * 0.12);
        g.globalAlpha = 1;
        top = sy - size * 0.95;
      }
      if (m.bar !== undefined) {
        const bw = Math.max(34, unit * 0.9);
        g.fillStyle = 'rgba(0,0,0,0.7)';
        g.fillRect(sx - bw / 2 - 1, top - 9, bw + 2, 7);
        g.fillStyle = col(m);
        g.fillRect(sx - bw / 2, top - 8, bw * Math.max(0, Math.min(1, m.bar)), 5);
        top -= 12;
      }
      if (m.label) {
        this.text(g, m.label, sx, top - 4, 12, '#fff4d8');
        top -= 16;
      }
      if (m === act) {
        const bob = Math.sin(now / 180) * 2;
        this.text(g, `${keyOf('interact')}: ${m.act}`, sx, top - 6 + bob, 13, '#ffe08a');
      }
    }
  }

  private drawSense(g: CanvasRenderingContext2D, v: SenseView, project: Project, now: number, w: number, h: number, px: number, py: number): void {
    const fade = Math.min(1, (v.sec * 1000 - (now - this.senseAt)) / 1500);
    g.globalAlpha = Math.max(0, fade);
    if (v.path?.length) {
      // Skip the part already walked: start at the nearest point.
      let near = 0;
      let bd = Infinity;
      v.path.forEach((p, i) => {
        const d = Math.hypot(p.x - px, p.y - py);
        if (d < bd) {
          bd = d;
          near = i;
        }
      });
      g.beginPath();
      v.path.slice(near).forEach((p, i) => {
        const [x, y] = project(p.x, p.y);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.setLineDash([4, 12]);
      g.lineCap = 'round';
      g.lineDashOffset = -now / 40;
      g.strokeStyle = 'rgba(230, 240, 255, 0.9)';
      g.lineWidth = 5;
      g.stroke();
      g.setLineDash([]);
    }
    for (const m of v.marks) {
      const [x, y] = project(m.x, m.y, 0.4);
      // Out of view: an arrow at the edge.
      const M = 34;
      const cx = Math.max(M, Math.min(w - M, x));
      const cy = Math.max(M + 40, Math.min(h - M - 90, y));
      const off = Math.hypot(cx - x, cy - y) > 4;
      const r = off ? 13 : 17 + Math.sin(now / 260 + m.x) * 1.5;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(18, 16, 26, 0.72)';
      g.fill();
      g.strokeStyle = '#ffe9a8';
      g.lineWidth = off ? 1.5 : 2.5;
      g.stroke();
      g.font = `${off ? 14 : 19}px ${FONT}`;
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(m.icon, cx, cy + 1);
      g.textBaseline = 'alphabetic';
      if (off) {
        const a = Math.atan2(y - cy, x - cx);
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21);
        g.lineTo(cx + Math.cos(a + 0.4) * 14, cy + Math.sin(a + 0.4) * 14);
        g.lineTo(cx + Math.cos(a - 0.4) * 14, cy + Math.sin(a - 0.4) * 14);
        g.fillStyle = '#ffe9a8';
        g.fill();
        this.text(g, `${Math.round(Math.hypot(m.x - px, m.y - py))} m`, cx, cy + 27, 11, '#ffe9a8');
      } else if (m.label) this.text(g, m.label, cx, cy - r - 6, 12, '#ffe9a8');
    }
    g.globalAlpha = 1;
  }

  private text(g: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, color: string): void {
    g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    g.lineWidth = 3.5;
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.strokeText(t, x, y);
    g.fillStyle = color;
    g.fillText(t, x, y);
  }
}
