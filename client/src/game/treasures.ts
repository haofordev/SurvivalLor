/**
 * Hidden treasure chests (rương báu), client side.
 * - `visible`: chests the server reports in the latest snapshot (only within TREASURE_SEE_RANGE).
 * - `known`: chests discovered this session, for the map. One is forgotten when the player is back within
 *   see range and the server no longer reports it (someone opened it).
 * - `opening`: own channeling progress from S2C `opening`.
 * Drawing: a half-buried chest per tier (an upright billboard depth-sorted with the world), sparkles drawn above the
 * night layer, the "E: mở …" prompt and the opening progress bar in screen space. Iso view since 2026-12-17: every
 * screen position comes from TreasureView.project.
 */
import { INTERACT_RANGE, TREASURES, TREASURE_SEE_RANGE } from '../../../shared/index';
import type { TreasureState, TreasureTier } from '../../../shared/index';
import { hashString } from '../util/color';
import { PLAYER_TOP } from './characters';
import type { PlayerView } from './entities';
import { ISO_H, ISO_W, UPRIGHT_SCALE } from './iso';
import { TILE, circle, ellipse, rrect } from './sprites';

/** What the screen-space passes need from the renderer (Renderer satisfies it). */
export interface TreasureView {
  readonly s: number; // device px per view unit
  readonly dpr: number;
  visible(x: number, y: number, margin: number): boolean;
  /** World tiles (+ height in tiles) → CSS px. */
  project(wx: number, wy: number, h?: number): [number, number];
}

interface Opening {
  id: string;
  tier: TreasureTier;
  x: number;
  y: number;
  t0: number;
  dur: number; // ms
}

interface Burst {
  x: number;
  y: number;
  tier: TreasureTier;
  t0: number;
}

const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
/** A finished bar stays this long if the server's `opening dur 0` is late. */
const OPEN_GRACE_MS = 1500;
const BURST_MS = 700;
/** Hysteresis when forgetting a known chest that is no longer reported. */
const FORGET_MARGIN = 0.75;

/** Tier tint (bar fill, map markers). */
export const TIER_COLOR: Record<TreasureTier, string> = {
  common: '#c08a4a', supply: '#9a8a5a', cache: '#7f9a6a', medical: '#e8e4dc', food: '#d89a4a',
  tools: '#d84a3a', industrial: '#e0b030', police: '#4a6ad0', water: '#4ab0e0',
};
/** Prompt / progress text colours (lighter, readable on grass and gravel). */
const TEXT_COLOR: Record<TreasureTier, string> = {
  common: '#ffe2b0', supply: '#f0e4b8', cache: '#d8f0c8', medical: '#ffffff', food: '#ffe0b0',
  tools: '#ffd0c8', industrial: '#ffe890', police: '#d0dcff', water: '#c8f0ff',
};
const GLINT_RGB: Record<TreasureTier, string> = {
  common: '255,246,220', supply: '255,246,220', cache: '230,255,220', medical: '255,255,255', food: '255,236,200',
  tools: '255,220,210', industrial: '255,236,150', police: '210,224,255', water: '200,240,255',
};
/** Kinds with a faint glow and more glints (rarer, better loot). */
const GLOWS: Record<TreasureTier, boolean> = {
  common: false, supply: false, cache: false, medical: true, food: false, tools: true, industrial: false, police: true, water: true,
};
const GLINTS: Record<TreasureTier, number> = {
  common: 1, supply: 1, cache: 2, medical: 2, food: 1, tools: 2, industrial: 2, police: 3, water: 2,
};

export class Treasures {
  /** In see range right now (latest snapshot). */
  readonly visible = new Map<string, TreasureState>();
  /** Discovered this session (for the minimap / full map). */
  readonly known = new Map<string, TreasureState>();
  /** Bumped whenever `known` changes. */
  version = 0;
  private opening: Opening | null = null;
  private bursts: Burst[] = [];

  /** Call on every snapshot with snap.treasures and the own position. */
  onSnap(list: readonly TreasureState[] | undefined, selfX: number, selfY: number): void {
    const now = performance.now();
    const seen = new Set<string>();
    for (const t of list ?? []) {
      seen.add(t.id);
      this.visible.set(t.id, t);
      const k = this.known.get(t.id);
      if (!k || k.x !== t.x || k.y !== t.y || k.tier !== t.tier) {
        this.known.set(t.id, t);
        this.version++;
      }
    }
    for (const [id, t] of this.visible) {
      if (seen.has(id)) continue;
      this.visible.delete(id);
      // Our own chest vanished while (or right after) we opened it: a little burst.
      const o = this.opening;
      if (o && o.id === id) {
        if (now - o.t0 >= o.dur * 0.8) this.bursts.push({ x: t.x + 0.5, y: t.y + 0.45, tier: t.tier, t0: now });
        this.opening = null;
      }
    }
    for (const [id, t] of this.known) {
      if (seen.has(id)) continue;
      if (Math.hypot(t.x + 0.5 - selfX, t.y + 0.5 - selfY) < TREASURE_SEE_RANGE + this.extraRange - FORGET_MARGIN) {
        this.known.delete(id);
        this.version++;
      }
    }
  }

  /** Extra sight range from the treasure_sense talent (TalentEffects.treasureRange), set by Game. */
  extraRange = 0;

  /** S2C `opening`: dur seconds of channeling; 0 = finished or cancelled. */
  onOpening(id: string, dur: number): void {
    const now = performance.now();
    const t = this.visible.get(id) ?? this.known.get(id);
    if (dur <= 0) {
      const o = this.opening;
      if (o && o.id === id && now - o.t0 >= o.dur * 0.8 && !this.visible.has(id)) {
        this.bursts.push({ x: o.x + 0.5, y: o.y + 0.45, tier: o.tier, t0: now });
      }
      if (!o || o.id === id) this.opening = null;
      return;
    }
    if (!t) {
      this.opening = null;
      return;
    }
    this.opening = { id, tier: t.tier, x: t.x, y: t.y, t0: now, dur: dur * 1000 };
  }

  isOpening(id: string): boolean {
    return this.opening?.id === id;
  }

  /** Nearest visible chest within INTERACT_RANGE of (px, py) (player center to tile center). */
  nearest(px: number, py: number): { id: string; dist: number; tier: TreasureTier } | null {
    let best: TreasureState | null = null;
    let bestD = Infinity;
    for (const t of this.visible.values()) {
      const d = Math.hypot(t.x + 0.5 - px, t.y + 0.5 - py);
      if (d <= INTERACT_RANGE && d < bestD) {
        best = t;
        bestD = d;
      }
    }
    return best ? { id: best.id, dist: bestD, tier: best.tier } : null;
  }

  /**
   * Sparkles, the epic glow and the opening burst, in CSS px (ctx at the plain dpr transform); drawn after the night
   * layer so the glints catch the eye in the dark too.
   */
  drawGlints(ctx: CanvasRenderingContext2D, view: TreasureView, now: number, dark: number): void {
    if (this.visible.size === 0 && this.bursts.length === 0) return;
    const u = (view.s / view.dpr) * UPRIGHT_SCALE; // CSS px per tile of an upright sprite
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const t of this.visible.values()) {
      const cx = t.x + 0.5;
      const cy = t.y + 0.5;
      if (!view.visible(cx, cy, 1.5)) continue;
      const [gx, gy] = view.project(cx, cy, 0.2);
      const seed = (hashString(t.id) % 1000) / 1000;
      const opening = this.opening?.id === t.id;
      if (GLOWS[t.tier] || dark > 0.05) {
        // Soft glow on the ground (an ellipse in the iso view): always for epic, faint for the others at night.
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.004 + seed * 6);
        const base = GLOWS[t.tier] ? 0.16 + 0.1 * pulse + 0.18 * dark : (0.05 + 0.04 * pulse) * dark;
        const r = (GLOWS[t.tier] ? 1.15 : 0.8) * u * 1.1;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.scale(1, ISO_H / ISO_W + 0.15);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, `rgba(${GLINT_RGB[t.tier]},${base.toFixed(3)})`);
        g.addColorStop(1, `rgba(${GLINT_RGB[t.tier]},0)`);
        ctx.fillStyle = g;
        circle(ctx, 0, 0, r);
        ctx.fill();
        ctx.restore();
      }
      const n = GLINTS[t.tier] + (opening ? 2 : 0);
      for (let i = 0; i < n; i++) {
        const period = (opening ? 0.7 : 1.7) + i * 0.37;
        const tt = now / 1000 / period + seed * (i + 1) * 3.17;
        const cycle = Math.floor(tt);
        const phase = tt - cycle;
        if (phase > 0.45) continue;
        const a = Math.sin((phase / 0.45) * Math.PI);
        const h = fract((cycle + 1) * 0.6180339 + seed * (i + 2) * 7.13);
        const h2 = fract((cycle + 3) * 0.381966 + seed * (i + 5) * 3.71);
        const x = gx + (-0.36 + h * 0.72) * u;
        const y = gy - (0.05 + h2 * 0.5) * u;
        const size = (GLINTS[t.tier] >= 3 ? 0.16 : GLINTS[t.tier] === 2 ? 0.13 : 0.1) * (0.6 + 0.4 * a) * u;
        const alpha = a * (t.tier === 'common' ? 0.55 : 0.85) * (1 + 0.3 * dark);
        star(ctx, x, y, size);
        ctx.fillStyle = `rgba(${GLINT_RGB[t.tier]},${Math.min(1, alpha).toFixed(3)})`;
        ctx.fill();
      }
    }
    // Opening bursts: a ring of rising sparks.
    if (this.bursts.length) {
      this.bursts = this.bursts.filter((b) => now - b.t0 < BURST_MS);
      for (const b of this.bursts) {
        const e = (now - b.t0) / BURST_MS;
        const a = 1 - e;
        const [bx, by] = view.project(b.x, b.y + 0.05, 0.3 + e * 0.6);
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 + e;
          const d = (0.2 + e * 0.9) * u;
          star(ctx, bx + Math.cos(ang) * d, by + Math.sin(ang) * d * 0.5, (0.13 * a + 0.04) * u);
          ctx.fillStyle = `rgba(${GLINT_RGB[b.tier]},${(a * 0.9).toFixed(3)})`;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /** "E: mở …" prompt over the nearest chest in range, and the opening bar over the own player. Screen transform (CSS px). */
  drawScreen(ctx: CanvasRenderingContext2D, view: TreasureView, self: PlayerView, now: number): void {
    const o = this.opening;
    if (o && now - o.t0 > o.dur + OPEN_GRACE_MS) this.opening = null;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    if (!this.opening && !self.state.dead) {
      const n = this.nearest(self.x, self.y);
      const t = n && this.visible.get(n.id);
      if (t) {
        ctx.globalAlpha = 0.8 + 0.2 * Math.sin(now * 0.006);
        const [lx, ly] = view.project(t.x + 0.5, t.y + 0.5, 0.75);
        label(ctx, `E: mở ${TREASURES[t.tier].name}`, lx, ly - 6, TEXT_COLOR[t.tier], 12, 700);
        ctx.globalAlpha = 1;
      }
    }
    const op = this.opening;
    if (op) {
      const [x, headY] = view.project(self.x, self.y, PLAYER_TOP);
      const nameY = headY - 12;
      const y = nameY - (self.state.town ? 40 : 26);
      const ratio = Math.max(0, Math.min(1, (now - op.t0) / op.dur));
      const w = 74;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      rrect(ctx, x - w / 2 - 2, y - 2, w + 4, 10, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      rrect(ctx, x - w / 2, y, w, 6, 3);
      ctx.fill();
      if (ratio > 0) {
        const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        g.addColorStop(0, shade(TIER_COLOR[op.tier], 0.7));
        g.addColorStop(1, TIER_COLOR[op.tier]);
        ctx.fillStyle = g;
        rrect(ctx, x - w / 2, y, Math.max(6, w * ratio), 6, 3);
        ctx.fill();
      }
      const left = Math.max(0, (op.dur - (now - op.t0)) / 1000);
      const text = ratio >= 1 ? `${TREASURES[op.tier].icon} Mở xong!` : `${TREASURES[op.tier].icon} Đang mở… ${left.toFixed(1)}s`;
      label(ctx, text, x, y - 5, TEXT_COLOR[op.tier], 11, 700);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- world sprite

const SS = 3;
const SPR = { ox: -0.15, oy: -0.1, w: 1.3, h: 1.05 };
const sprites = new Map<TreasureTier, HTMLCanvasElement>();

/** Foot of the chest sprite (sprite tile units): the soil line. */
export const CHEST_FOOT = 0.8;

/**
 * Half-buried chest as an upright billboard: (ax, ay) = device px of the tile center on the ground, u = device px per
 * sprite tile. Returns nothing; the box is [ax + (SPR.ox − 0.5)·u, ay + (SPR.oy − CHEST_FOOT)·u, SPR.w·u, SPR.h·u].
 */
export function drawTreasure(ctx: CanvasRenderingContext2D, t: TreasureState, now: number, opening: boolean, ax: number, ay: number, u: number): void {
  let c = sprites.get(t.tier);
  if (!c) {
    c = paintChest(t.tier);
    sprites.set(t.tier, c);
  }
  const flip = (hashString(t.id) & 1) === 1;
  const shake = opening ? Math.sin(now * 0.06) * 0.035 : 0;
  ctx.save();
  ctx.setTransform(flip ? -u : u, 0, 0, u, ax + shake * u, ay);
  ctx.drawImage(c, SPR.ox - 0.5, SPR.oy - CHEST_FOOT, SPR.w, SPR.h);
  ctx.restore();
}

/** Chest sprite box relative to the foot, in sprite tiles. */
export const CHEST_BOX = { x: SPR.ox - 0.5, y: SPR.oy - CHEST_FOOT, w: SPR.w, h: SPR.h };

function paintChest(tier: TreasureTier): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(SPR.w * TILE * SS);
  c.height = Math.ceil(SPR.h * TILE * SS);
  const g = c.getContext('2d')!;
  g.scale(TILE * SS, TILE * SS);
  g.translate(-SPR.ox, -SPR.oy);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const P = PAL[tier];

  // Dug-up soil behind the chest.
  g.fillStyle = 'rgba(0,0,0,0.22)';
  ellipse(g, 0.5, 0.8, 0.52, 0.16);
  g.fill();
  g.fillStyle = '#5a3f26';
  ellipse(g, 0.5, 0.7, 0.47, 0.17);
  g.fill();

  // The chest, tilted and sunk into the ground.
  g.save();
  g.translate(0.5, 0.68);
  g.rotate(-0.13);
  const W = 0.34; // half width
  const lidY = -0.27; // lid seam
  // body
  g.fillStyle = P.body;
  g.strokeStyle = P.outline;
  g.lineWidth = 0.035;
  g.beginPath();
  g.rect(-W, lidY, W * 2, 0.36);
  g.fill();
  g.stroke();
  // lid (rounded top)
  g.beginPath();
  g.moveTo(-W, lidY);
  g.ellipse(0, lidY, W, 0.17, 0, Math.PI, Math.PI * 2);
  g.closePath();
  g.fillStyle = P.lid;
  g.fill();
  g.stroke();
  // planks / panels
  g.strokeStyle = P.line;
  g.lineWidth = 0.018;
  g.beginPath();
  for (const yy of [-0.17, -0.07]) {
    g.moveTo(-W + 0.02, yy);
    g.lineTo(W - 0.02, yy);
  }
  g.moveTo(-W + 0.05, lidY - 0.09);
  g.quadraticCurveTo(0, lidY - 0.2, W - 0.05, lidY - 0.09);
  g.stroke();
  // highlight on the lid
  g.strokeStyle = P.hi;
  g.lineWidth = 0.03;
  g.beginPath();
  g.ellipse(0, lidY, W - 0.06, 0.12, 0, Math.PI * 1.15, Math.PI * 1.55);
  g.stroke();
  // straps
  g.fillStyle = P.strap;
  for (const sx of [-0.22, 0.22]) {
    g.fillRect(sx - 0.035, lidY - 0.15 + Math.abs(sx) * 0.25, 0.07, 0.42 - Math.abs(sx) * 0.25);
  }
  // rivets
  g.fillStyle = P.rivet;
  for (const sx of [-0.22, 0.22]) {
    for (const yy of [lidY - 0.04, -0.12, -0.02]) {
      circle(g, sx, yy, 0.018);
      g.fill();
    }
  }
  // seam + lock
  g.strokeStyle = P.outline;
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(-W, lidY);
  g.lineTo(W, lidY);
  g.stroke();
  g.fillStyle = P.lock;
  rrect(g, -0.055, lidY - 0.05, 0.11, 0.12, 0.02);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 0.015;
  g.stroke();
  g.fillStyle = '#1a1410';
  circle(g, 0, lidY + 0.005, 0.015);
  g.fill();
  g.fillRect(-0.007, lidY + 0.005, 0.014, 0.035);
  emblem(g, tier, lidY);
  g.restore();

  // Soil heaped in front: hides the lower half.
  g.fillStyle = '#6e4e30';
  g.beginPath();
  g.moveTo(0.0, 0.84);
  g.quadraticCurveTo(0.12, 0.6, 0.32, 0.66);
  g.quadraticCurveTo(0.5, 0.56, 0.7, 0.64);
  g.quadraticCurveTo(0.9, 0.6, 1.0, 0.84);
  g.quadraticCurveTo(0.5, 0.95, 0.0, 0.84);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(160,120,80,0.55)';
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(0.08, 0.74);
  g.quadraticCurveTo(0.2, 0.63, 0.32, 0.67);
  g.quadraticCurveTo(0.5, 0.58, 0.7, 0.65);
  g.quadraticCurveTo(0.86, 0.62, 0.93, 0.73);
  g.stroke();
  // clods and pebbles
  const clods: [number, number, number, string][] = [
    [0.18, 0.78, 0.045, '#5a3e24'],
    [0.42, 0.8, 0.035, '#80603e'],
    [0.66, 0.79, 0.05, '#5a3e24'],
    [0.84, 0.8, 0.03, '#8f8a80'],
    [0.3, 0.86, 0.025, '#9a948a'],
    [0.56, 0.87, 0.03, '#4e3520'],
  ];
  for (const [x, y, r, col] of clods) {
    g.fillStyle = col;
    circle(g, x, y, r);
    g.fill();
  }
  return c;
}

type ChestPal = { body: string; lid: string; line: string; hi: string; strap: string; rivet: string; lock: string; outline: string };
const WOOD: ChestPal = {
  body: '#7d5129', lid: '#8c5d30', line: '#4f3218', hi: 'rgba(230,190,130,0.45)',
  strap: '#5b4a3c', rivet: '#a0703c', lock: '#9b7a3e', outline: 'rgba(30,18,8,0.8)',
};
const METAL = (body: string, lid: string, line: string, strap: string): ChestPal => ({
  body, lid, line, hi: 'rgba(235,240,250,0.55)', strap, rivet: '#d0d6dc', lock: '#c9d3dc', outline: 'rgba(15,20,26,0.85)',
});
const PAL: Record<TreasureTier, ChestPal> = {
  common: WOOD,
  supply: { ...WOOD, body: '#a08a5a', lid: '#b09a68', line: '#6a5a38', strap: '#5a4a30' },
  cache: METAL('#5a6a4a', '#6a7a58', '#3a4630', '#2e3826'),
  medical: METAL('#e4e0d8', '#f0ece4', '#a8a49c', '#9a968e'),
  food: { ...WOOD, body: '#a86a34', lid: '#b87a40' },
  tools: METAL('#c03a2a', '#d04a36', '#7a2218', '#3a3a3a'),
  industrial: METAL('#c89a20', '#d8aa2c', '#806010', '#2a2a2a'),
  police: METAL('#2e3e78', '#3a4c8a', '#1a2448', '#1e2430'),
  water: METAL('#3a7aa0', '#4a8ab0', '#20506a', '#2a3a48'),
};

/** Kind emblem on the chest (drawn in chest space, lid seam at lidY). */
function emblem(g: CanvasRenderingContext2D, tier: TreasureTier, lidY: number): void {
  const cy = -0.11;
  switch (tier) {
    case 'medical':
      g.fillStyle = '#d82a2a';
      g.fillRect(-0.035, cy - 0.08, 0.07, 0.16);
      g.fillRect(-0.08, cy - 0.035, 0.16, 0.07);
      break;
    case 'food':
      g.fillStyle = '#c8c8c8';
      g.fillRect(-0.06, cy - 0.07, 0.12, 0.14);
      g.fillStyle = '#d83a2a';
      g.fillRect(-0.06, cy - 0.03, 0.12, 0.06);
      break;
    case 'tools':
      g.strokeStyle = '#e8e8e8';
      g.lineWidth = 0.03;
      g.beginPath();
      g.moveTo(-0.08, cy + 0.07);
      g.lineTo(0.06, cy - 0.06);
      g.stroke();
      circle(g, 0.07, cy - 0.07, 0.035);
      g.stroke();
      break;
    case 'industrial':
      g.fillStyle = '#1a1a1a';
      for (let k = -2; k <= 2; k++) {
        g.beginPath();
        g.moveTo(k * 0.12 - 0.03, cy + 0.08);
        g.lineTo(k * 0.12 + 0.03, cy + 0.08);
        g.lineTo(k * 0.12 + 0.09, cy - 0.08);
        g.lineTo(k * 0.12 + 0.03, cy - 0.08);
        g.closePath();
        g.fill();
      }
      break;
    case 'police':
      g.fillStyle = '#e8c840';
      g.beginPath();
      g.moveTo(0, cy - 0.09);
      g.lineTo(0.07, cy - 0.05);
      g.lineTo(0.06, cy + 0.05);
      g.lineTo(0, cy + 0.09);
      g.lineTo(-0.06, cy + 0.05);
      g.lineTo(-0.07, cy - 0.05);
      g.closePath();
      g.fill();
      break;
    case 'water':
      g.fillStyle = '#bfeaff';
      g.beginPath();
      g.moveTo(0, cy - 0.09);
      g.quadraticCurveTo(0.07, cy + 0.01, 0.05, cy + 0.05);
      g.arc(0, cy + 0.04, 0.05, 0.2, Math.PI - 0.2);
      g.quadraticCurveTo(-0.07, cy + 0.01, 0, cy - 0.09);
      g.fill();
      break;
    case 'supply':
      g.strokeStyle = '#4a3a20';
      g.lineWidth = 0.02;
      g.beginPath();
      g.moveTo(-0.3, lidY + 0.02);
      g.lineTo(0.3, 0.06);
      g.moveTo(0.3, lidY + 0.02);
      g.lineTo(-0.3, 0.06);
      g.stroke();
      break;
    case 'cache':
      g.fillStyle = 'rgba(230,240,210,0.8)';
      g.fillRect(-0.07, cy - 0.03, 0.14, 0.06);
      break;
    case 'common': {
      // moss and a cracked plank: it has been here a long time
      g.fillStyle = 'rgba(96,130,58,0.8)';
      const moss: [number, number, number][] = [
        [-0.27, lidY - 0.06, 0.04],
        [-0.2, lidY - 0.11, 0.03],
        [0.28, -0.04, 0.035],
      ];
      for (const [mx, my, r] of moss) {
        circle(g, mx, my, r);
        g.fill();
      }
      g.strokeStyle = 'rgba(40,24,10,0.8)';
      g.lineWidth = 0.015;
      g.beginPath();
      g.moveTo(0.06, -0.17);
      g.lineTo(0.1, -0.12);
      g.lineTo(0.08, -0.08);
      g.stroke();
      break;
    }
  }
}

// ---------------------------------------------------------------- helpers

function fract(v: number): number {
  return v - Math.floor(v);
}

/** Four-point sparkle path centered at (x, y). */
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const k = r * 0.18;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + k, y - k, x + r, y);
  g.quadraticCurveTo(x + k, y + k, x, y + r);
  g.quadraticCurveTo(x - k, y + k, x - r, y);
  g.quadraticCurveTo(x - k, y - k, x, y - r);
  g.closePath();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size: number, weight: number): void {
  ctx.font = `${weight} ${size}px ${UI_FONT}`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.78)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** '#rrggbb' darkened by factor f. */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}
