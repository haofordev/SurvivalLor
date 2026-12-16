/**
 * Canvas 2D world renderer.
 * Passes: terrain chunks → water shimmer → ground buildings / landmarks → y-sorted nodes / tall buildings / players / monsters
 * → night layer → world-space overlay (claims, hover, build ghost, telegraphs, shots) → screen-space labels, bars, text, compass.
 */
import {
  BUILD_RANGE,
  BUILDINGS,
  ITEMS,
  MONSTER_RADIUS,
  MONSTERS,
  NODES,
  PLAYER_RADIUS,
  claimRadius,
  darkness,
  sharesClaim,
} from '../../../shared/index';
import type { BuildingState, BuildingType, Landmark, MonsterKind, NodeKind, NodeState, TimeState } from '../../../shared/index';
import { nameColor } from '../util/color';
import type { MonsterView, PlayerView, RemotePlayer } from './entities';
import type { FxLayer } from './fx';
import { Lighting, type Light } from './lighting';
import { TILE, buildingSprite, circle, drawEmoji, drawFlame, drawSprite, ellipse, nodeSprite, rrect } from './sprites';
import { TerrainLayer } from './terrain';
import type { ClientWorld } from './world';

export type Mode = { kind: 'none' } | { kind: 'build'; type: BuildingType } | { kind: 'demolish' };

export type Hover =
  | { kind: 'node'; node: NodeState; inRange: boolean }
  | { kind: 'monster'; m: MonsterView; inRange: boolean }
  /** Chest / own core that can be opened with E. */
  | { kind: 'building'; b: BuildingState; inRange: boolean };

export interface BuildGhost {
  type: BuildingType;
  tx: number;
  ty: number;
  /** null = valid; otherwise why it cannot be placed (shown under the ghost). */
  reason: string | null;
}

export interface DemolishHover {
  b: BuildingState;
  inRange: boolean;
}

/** Everything the renderer reads from the game. */
export interface Scene {
  readonly world: ClientWorld;
  readonly self: PlayerView;
  readonly players: ReadonlyMap<string, RemotePlayer>;
  readonly monsters: ReadonlyMap<string, MonsterView>;
  readonly dying: readonly { m: MonsterView; at: number }[];
  /** Last time a node / building lost hp (wobble). */
  readonly hitAt: ReadonlyMap<string, number>;
  readonly time: TimeState;
  readonly dayFraction: number;
  readonly fx: FxLayer;
  readonly hover: Hover | null;
  readonly ghost: BuildGhost | null;
  readonly demolish: DemolishHover | null;
  readonly mode: Mode;
  readonly landmarks: ReadonlyMap<string, Landmark>;
  readonly username: string;
  readonly townId: string | null;
}

/** Buildings drawn flat under everything else. */
const GROUND: Partial<Record<BuildingType, true>> = { floor_wood: true, bed: true, spikes: true };
/** Y-sort offset from the tile's top edge. */
const BUILDING_SORT: Record<BuildingType, number> = {
  core: 1,
  wall_wood: 1,
  wall_stone: 1,
  door_wood: 0.35, // passable: a player inside the doorway draws on top
  chest: 0.85,
  campfire: 0.8,
  torch: 0.6,
  workbench: 0.85,
  tower: 1,
  floor_wood: 0,
  bed: 0,
  spikes: 0,
};
const NODE_SORT: Record<NodeKind, number> = { tree: 0.9, rock: 0.85, bush: 0.5 };
const SWING_MS = 220;
const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

/** Eye positions (forward, sideways offsets) per monster kind, for drawing and night glow. */
const EYES: Record<MonsterKind, { fwd: number; side: number; r: number; color: [number, number, number] }> = {
  zombie: { fwd: 0.17, side: 0.1, r: 0.045, color: [255, 60, 50] },
  wolf: { fwd: 0.31, side: 0.07, r: 0.032, color: [255, 215, 70] },
  brute: { fwd: 0.32, side: 0.09, r: 0.05, color: [255, 50, 40] },
  guardian: { fwd: 0.6, side: 0.11, r: 0.06, color: [255, 210, 80] },
};

type DrawItem =
  | { y: number; k: 0; n: NodeState }
  | { y: number; k: 1; b: BuildingState }
  | { y: number; k: 2; p: PlayerView; self: boolean }
  | { y: number; k: 3; m: MonsterView };

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  dpr = 1;
  cssW = 1;
  cssH = 1;
  /** World transform: device px = tile * s + (ox, oy). */
  s = TILE;
  ox = 0;
  oy = 0;
  private vx0 = 0;
  private vy0 = 0;
  private vx1 = 0;
  private vy1 = 0;
  private readonly terrain: TerrainLayer;
  private readonly lighting = new Lighting();
  private readonly items: DrawItem[] = [];
  private readonly damagedNodes: NodeState[] = [];
  private readonly damagedBuildings: BuildingState[] = [];
  private readonly lights: Light[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly world: ClientWorld,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = new TerrainLayer(world);
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cssW = Math.max(1, window.innerWidth);
    this.cssH = Math.max(1, window.innerHeight);
    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);
    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
    this.lighting.resize(this.cssW, this.cssH);
  }

  setCamera(x: number, y: number, zoom: number): void {
    this.s = TILE * zoom * this.dpr;
    this.ox = Math.round(this.canvas.width / 2 - x * this.s);
    this.oy = Math.round(this.canvas.height / 2 - y * this.s);
    this.vx0 = -this.ox / this.s;
    this.vy0 = -this.oy / this.s;
    this.vx1 = (this.canvas.width - this.ox) / this.s;
    this.vy1 = (this.canvas.height - this.oy) / this.s;
  }

  /** CSS px (relative to canvas) → world tiles. */
  screenToWorld(sx: number, sy: number): [number, number] {
    return [(sx * this.dpr - this.ox) / this.s, (sy * this.dpr - this.oy) / this.s];
  }

  /** World tiles → CSS px. */
  sx(wx: number): number {
    return (wx * this.s + this.ox) / this.dpr;
  }

  sy(wy: number): number {
    return (wy * this.s + this.oy) / this.dpr;
  }

  visible(x: number, y: number, margin: number): boolean {
    return x > this.vx0 - margin && x < this.vx1 + margin && y > this.vy0 - margin && y < this.vy1 + margin;
  }

  draw(sc: Scene, now: number): void {
    const ctx = this.ctx;
    const world = this.world;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#28568a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const tx0 = Math.max(0, Math.floor(this.vx0) - 1);
    const ty0 = Math.max(0, Math.floor(this.vy0) - 1);
    const tx1 = Math.min(world.w - 1, Math.floor(this.vx1) + 1);
    const ty1 = Math.min(world.h - 1, Math.floor(this.vy1) + 3); // tall things below the edge reach up into view

    this.terrain.draw(ctx, this, tx0, ty0, tx1, ty1);
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    this.terrain.drawShimmer(ctx, tx0, ty0, tx1, ty1, now);

    for (const lm of sc.landmarks.values()) if (this.visible(lm.x, lm.y, 4)) this.drawLair(lm, now);

    // Ground buildings now; everything with height goes into the y-sorted list.
    const items = this.items;
    items.length = 0;
    this.damagedNodes.length = 0;
    this.damagedBuildings.length = 0;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * world.w + tx;
        const b = world.buildingGrid[i];
        if (b) {
          if (b.hp < b.maxHp) this.damagedBuildings.push(b);
          if (GROUND[b.type]) this.drawBuilding(sc, b, now);
          else items.push({ y: b.y + BUILDING_SORT[b.type], k: 1, b });
        }
        const n = world.nodeGrid[i];
        if (n) {
          if (n.hp < n.maxHp) this.damagedNodes.push(n);
          items.push({ y: n.y + NODE_SORT[n.kind], k: 0, n });
        }
      }
    }
    if (this.visible(sc.self.x, sc.self.y, 2)) items.push({ y: sc.self.y + 0.25, k: 2, p: sc.self, self: true });
    for (const p of sc.players.values()) if (this.visible(p.x, p.y, 2)) items.push({ y: p.y + 0.25, k: 2, p, self: false });
    for (const m of sc.monsters.values()) if (this.visible(m.x, m.y, 3)) items.push({ y: m.y + monsterRadius(m.state.kind) * 0.8, k: 3, m });
    items.sort((a, b) => a.y - b.y);

    for (const it of items) {
      switch (it.k) {
        case 0:
          this.drawNode(sc, it.n, now);
          break;
        case 1:
          this.drawBuilding(sc, it.b, now);
          break;
        case 2:
          this.drawPlayer(it.p, now);
          break;
        case 3:
          this.drawMonster(it.m, now);
          break;
      }
    }
    for (const d of sc.dying) {
      const e = (now - d.at) / 300;
      if (e >= 1) continue;
      ctx.globalAlpha = Math.min(1, 1 - e);
      this.drawMonster(d.m, now);
      ctx.globalAlpha = 1;
    }

    // Night.
    const dark = darkness(sc.time.t, sc.dayFraction);
    if (dark > 0.01) {
      this.collectLights(sc, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.lighting.render(ctx, dark * 0.9, this.lights, this.dpr, sc.time.bloodMoon);
    }

    // World-space overlay (stays readable at night).
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    if (dark > 0.25) this.drawEyeGlow(sc, dark);
    this.drawInteraction(sc, now);
    sc.fx.drawWorld(ctx, now);

    // Screen-space overlay.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawLabels(sc);
    sc.fx.draw(
      ctx,
      (x) => this.sx(x),
      (y) => this.sy(y),
      now,
    );
    this.drawCompass(sc);
  }

  // ---------------------------------------------------------------- world objects

  private wobble(sc: Scene, id: string, now: number): number {
    const t = sc.hitAt.get(id);
    if (t === undefined) return 0;
    const e = now - t;
    if (e < 0 || e > 250) return 0;
    return Math.sin(e * 0.08) * 0.07 * (1 - e / 250);
  }

  private drawNode(sc: Scene, n: NodeState, now: number): void {
    const ctx = this.ctx;
    const sp = nodeSprite(n.kind, this.world.hash[n.y * this.world.w + n.x]);
    const wob = this.wobble(sc, n.id, now);
    let alpha = 1;
    if (n.kind === 'tree') {
      // See-through canopy when the own player stands behind it.
      const s = sc.self;
      if (s.y < n.y + 0.9 && s.y > n.y - 1.25 && Math.abs(s.x - (n.x + 0.5)) < 0.85) alpha = 0.5;
    }
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, n.x + sp.ox + wob, n.y + sp.oy, sp.w, sp.h);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  private drawBuilding(sc: Scene, b: BuildingState, now: number): void {
    const ctx = this.ctx;
    const sp = buildingSprite(b.type, b.level ?? 1);
    const wob = this.wobble(sc, b.id, now);
    // Big buildings fade when the own player stands right behind them.
    let alpha = 1;
    if (b.type === 'core' || b.type === 'tower') {
      const s = sc.self;
      if (s.y < b.y + 0.9 && s.y > b.y + sp.oy - 0.3 && s.x > b.x + sp.ox - 0.2 && s.x < b.x + sp.ox + sp.w + 0.2) alpha = 0.55;
    }
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, b.x + sp.ox + wob, b.y + sp.oy, sp.w, sp.h);
    const seed = b.x * 12.9898 + b.y * 78.233;
    if (b.type === 'campfire') drawFlame(ctx, b.x + 0.5 + wob, b.y + 0.64, 0.44, now, seed);
    else if (b.type === 'torch') drawFlame(ctx, b.x + 0.5 + wob, b.y - 0.13, 0.27, now, seed);
    else if (b.type === 'tower') drawFlame(ctx, b.x + 0.5 + wob, b.y - 1.06, 0.16, now, seed);
    else if (b.type === 'core' && (b.level ?? 1) >= 5) this.drawFlag(b.x + 0.5 + wob, b.y - 1.13, now, seed);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  private drawFlag(x: number, y: number, now: number, seed: number): void {
    const ctx = this.ctx;
    const w = 0.5;
    const h = 0.28;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const n = 6;
    for (let i = 1; i <= n; i++) {
      const fx = x + (w * i) / n;
      ctx.lineTo(fx, y + Math.sin(now * 0.008 + seed + i * 0.9) * 0.04 * (i / n));
    }
    for (let i = n; i >= 0; i--) {
      const fx = x + (w * i) / n;
      ctx.lineTo(fx, y + h + Math.sin(now * 0.008 + seed + i * 0.9) * 0.04 * (i / n));
    }
    ctx.closePath();
    ctx.fillStyle = '#c03030';
    ctx.fill();
    ctx.strokeStyle = '#e8c860';
    ctx.lineWidth = 0.025;
    ctx.stroke();
  }

  private drawLair(lm: Landmark, now: number): void {
    const ctx = this.ctx;
    const cx = lm.x + 0.5;
    const cy = lm.y + 0.5;
    ctx.fillStyle = 'rgba(40,32,24,0.35)';
    ellipse(ctx, cx, cy, 3.1, 2.6);
    ctx.fill();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.003);
    ctx.strokeStyle = lm.active ? `rgba(230,180,70,${(0.45 + 0.35 * pulse).toFixed(3)})` : 'rgba(150,150,150,0.35)';
    ctx.lineWidth = 0.08;
    circle(ctx, cx, cy, 2.2);
    ctx.stroke();
    ctx.lineWidth = 0.04;
    circle(ctx, cx, cy, 1.7);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = cx + Math.cos(a) * 2.75;
      const y = cy + Math.sin(a) * 2.35;
      ctx.fillStyle = '#6e6658';
      rrect(ctx, x - 0.18, y - 0.45, 0.36, 0.55, 0.08);
      ctx.fill();
      ctx.fillStyle = lm.active ? `rgba(255,200,90,${(0.5 + 0.5 * pulse).toFixed(3)})` : 'rgba(120,120,120,0.6)';
      ctx.fillRect(x - 0.04, y - 0.32, 0.08, 0.2);
    }
  }

  private drawPlayer(p: PlayerView, now: number): void {
    const ctx = this.ctx;
    const st = p.state;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(ctx, 0, 0.25, 0.3, 0.11);
    ctx.fill();
    if (st.dead) ctx.globalAlpha *= 0.6;

    const se = now - p.swingAt;
    const sw = se >= 0 && se < SWING_MS ? se / SWING_MS : -1;
    const ease = sw >= 0 ? 1 - (1 - sw) * (1 - sw) : 0;
    const handA = p.a + (sw >= 0 ? -1.25 + 2.3 * ease : 0.6);
    const body = st.dead ? '#8a8a8a' : nameColor(st.name);

    if (sw >= 0 && !st.dead) {
      ctx.strokeStyle = `rgba(255,255,255,${(0.6 * (1 - sw)).toFixed(3)})`;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.arc(0, 0, 0.68, p.a - 1.25, p.a - 1.25 + 2.3 * ease);
      ctx.stroke();
    }

    ctx.lineWidth = 0.04;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    const offA = p.a - 0.75;
    ctx.fillStyle = body;
    circle(ctx, Math.cos(offA) * 0.31, Math.sin(offA) * 0.31, 0.085);
    ctx.fill();
    ctx.stroke();
    circle(ctx, 0, 0, PLAYER_RADIUS);
    ctx.fill();
    ctx.lineWidth = 0.045;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    circle(ctx, -0.08, -0.09, 0.12);
    ctx.fill();
    const fe = now - p.flashAt;
    if (fe >= 0 && fe < 180) {
      ctx.fillStyle = `rgba(255,50,50,${(0.6 * (1 - fe / 180)).toFixed(3)})`;
      circle(ctx, 0, 0, PLAYER_RADIUS);
      ctx.fill();
    }
    const fx = Math.cos(p.a);
    const fy = Math.sin(p.a);
    if (!st.dead) {
      ctx.fillStyle = '#1b1b1b';
      for (const sgn of [-1, 1]) {
        circle(ctx, fx * 0.16 - fy * 0.1 * sgn, fy * 0.16 + fx * 0.1 * sgn, 0.045);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 0.03;
      for (const sgn of [-1, 1]) {
        const ex = fx * 0.14 - fy * 0.1 * sgn;
        const ey = fy * 0.14 + fx * 0.1 * sgn;
        ctx.beginPath();
        ctx.moveTo(ex - 0.04, ey - 0.04);
        ctx.lineTo(ex + 0.04, ey + 0.04);
        ctx.moveTo(ex + 0.04, ey - 0.04);
        ctx.lineTo(ex - 0.04, ey + 0.04);
        ctx.stroke();
      }
    }
    if (st.held && ITEMS[st.held]) drawEmoji(ctx, ITEMS[st.held].icon, Math.cos(handA) * 0.47, Math.sin(handA) * 0.47, 0.5, handA + Math.PI / 4);
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.04;
    circle(ctx, Math.cos(handA) * 0.33, Math.sin(handA) * 0.33, 0.085);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMonster(m: MonsterView, now: number): void {
    const ctx = this.ctx;
    const kind = m.state.kind;
    const def = MONSTERS[kind];
    const R = monsterRadius(kind);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ellipse(ctx, 0, R * 0.75, R, R * 0.35);
    ctx.fill();
    ctx.rotate(m.a);
    ctx.lineWidth = 0.04;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    const phase = now * 0.009 + (m.id.charCodeAt(m.id.length - 1) || 0);
    const eye = EYES[kind];
    const eyeColor = `rgb(${eye.color.join(',')})`;
    if (kind === 'zombie' || kind === 'brute') {
      const big = kind === 'brute';
      const bob = Math.sin(phase * (big ? 0.7 : 1)) * (big ? 0.05 : 0.035);
      const armW = big ? 0.16 : 0.1;
      const armL = big ? 0.62 : 0.46;
      const armY = big ? R - 0.02 : 0.31;
      ctx.fillStyle = big ? '#3d5637' : '#55724a';
      rrect(ctx, 0.04, -armY + bob, armL, armW, 0.05);
      ctx.fill();
      ctx.stroke();
      rrect(ctx, 0.04, armY - armW - bob, armL, armW, 0.05);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = def.color;
      circle(ctx, 0, 0, R - 0.02);
      ctx.fill();
      ctx.lineWidth = big ? 0.06 : 0.04;
      ctx.stroke();
      ctx.fillStyle = 'rgba(30,42,28,0.4)';
      circle(ctx, -R * 0.3, R * 0.15, R * 0.45);
      ctx.fill();
      if (big) {
        ctx.fillStyle = '#5a7a50';
        circle(ctx, 0.2, 0, 0.2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (kind === 'wolf') {
      const wag = Math.sin(phase * 1.6) * 0.25;
      ctx.fillStyle = '#5f5f68';
      ctx.save();
      ctx.translate(-0.3, 0);
      ctx.rotate(wag);
      ellipse(ctx, -0.14, 0, 0.17, 0.06);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = def.color;
      ellipse(ctx, -0.06, 0, 0.34, 0.21);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.16, -0.1);
      ctx.lineTo(0.2, -0.26);
      ctx.lineTo(0.28, -0.12);
      ctx.moveTo(0.16, 0.1);
      ctx.lineTo(0.2, 0.26);
      ctx.lineTo(0.28, 0.12);
      ctx.fillStyle = '#6a6a72';
      ctx.fill();
      ctx.fillStyle = def.color;
      circle(ctx, 0.26, 0, 0.16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a2a2aa';
      ellipse(ctx, 0.42, 0, 0.1, 0.07);
      ctx.fill();
      ctx.fillStyle = '#151515';
      circle(ctx, 0.51, 0, 0.03);
      ctx.fill();
    } else {
      // guardian: octagonal stone colossus, gold-banded fists, glowing runes and a golden aura
      const sway = Math.sin(phase * 0.5) * 0.05;
      const glow = 0.55 + 0.45 * Math.sin(now * 0.005);
      const aura = ctx.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 1.4);
      aura.addColorStop(0, `rgba(255,200,90,${(0.28 * glow).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = aura;
      circle(ctx, 0, 0, R * 1.4);
      ctx.fill();
      for (const sgn of [-1, 1]) {
        const fx = 0.55 + sway * sgn;
        const fy = sgn * (R - 0.1);
        ctx.fillStyle = '#6f6d68';
        rrect(ctx, fx - 0.27, fy - 0.23, 0.54, 0.46, 0.1);
        ctx.fill();
        ctx.lineWidth = 0.05;
        ctx.stroke();
        ctx.fillStyle = '#d9ae45';
        ctx.fillRect(fx - 0.12, fy - 0.23, 0.08, 0.46);
      }
      ctx.fillStyle = '#8d8b84';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const x = Math.cos(a) * (R - 0.04);
        const y = Math.sin(a) * (R - 0.04);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 0.07;
      ctx.stroke();
      ctx.fillStyle = '#6c6a64';
      circle(ctx, -R * 0.18, 0, R * 0.52);
      ctx.fill();
      ctx.strokeStyle = '#e0b040';
      ctx.lineWidth = 0.07;
      circle(ctx, 0, 0, R * 0.8);
      ctx.stroke();
      ctx.strokeStyle = `rgba(120,235,255,${glow.toFixed(3)})`;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const y = (i - 1) * 0.24;
        const x = -R * 0.22;
        ctx.moveTo(x - 0.1, y - 0.06);
        ctx.lineTo(x, y + 0.06);
        ctx.lineTo(x + 0.1, y - 0.06);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(120,235,255,${(0.3 * glow).toFixed(3)})`;
      circle(ctx, -R * 0.18, 0, R * 0.3);
      ctx.fill();
      ctx.fillStyle = '#a19e95';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.05;
      rrect(ctx, 0.3, -0.25, 0.42, 0.5, 0.1);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = eyeColor;
    circle(ctx, eye.fwd, -eye.side, eye.r);
    ctx.fill();
    circle(ctx, eye.fwd, eye.side, eye.r);
    ctx.fill();
    const fe = now - m.flashAt;
    if (fe >= 0 && fe < 150) {
      ctx.fillStyle = `rgba(255,255,255,${(0.7 * (1 - fe / 150)).toFixed(3)})`;
      circle(ctx, 0, 0, R);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Monster eyes glowing through the dark. */
  private drawEyeGlow(sc: Scene, dark: number): void {
    const ctx = this.ctx;
    for (const m of sc.monsters.values()) {
      if (!this.visible(m.x, m.y, 1)) continue;
      const eye = EYES[m.state.kind];
      const [r, g, b] = eye.color;
      const c = Math.cos(m.a);
      const s = Math.sin(m.a);
      for (const sgn of [-1, 1]) {
        const ex = m.x + c * eye.fwd - s * eye.side * sgn;
        const ey = m.y + s * eye.fwd + c * eye.side * sgn;
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.3 * dark).toFixed(3)})`;
        circle(ctx, ex, ey, eye.r * 2.2);
        ctx.fill();
        ctx.fillStyle = `rgba(${r},${g},${b},${dark.toFixed(3)})`;
        circle(ctx, ex, ey, eye.r);
        ctx.fill();
      }
    }
  }

  private collectLights(sc: Scene, now: number): void {
    const L = this.lights;
    L.length = 0;
    const tp = this.s / this.dpr;
    const self = sc.self;
    L.push({ x: this.sx(self.x), y: this.sy(self.y), r: 3.5 * tp * (1 + 0.015 * Math.sin(now * 0.004)), warm: false });
    for (const p of sc.players.values()) {
      if (p.state.dead || !this.visible(p.x, p.y, 3)) continue;
      L.push({ x: this.sx(p.x), y: this.sy(p.y), r: 2.5 * tp, warm: false });
    }
    for (const b of this.world.buildings.values()) {
      const radius = BUILDINGS[b.type].light;
      if (!radius) continue;
      const cx = b.x + 0.5;
      const cy = b.type === 'torch' ? b.y + 0.05 : b.type === 'tower' ? b.y - 0.9 : b.type === 'core' ? b.y + 0.3 : b.y + 0.55;
      if (!this.visible(cx, cy, radius)) continue;
      const seed = b.x * 1.7 + b.y * 3.1;
      const f = 1 + 0.05 * Math.sin(now * 0.011 + seed) + 0.03 * Math.sin(now * 0.027 + seed * 1.7);
      L.push({ x: this.sx(cx), y: this.sy(cy), r: radius * tp * f, warm: true });
    }
    for (const lm of sc.landmarks.values()) {
      if (!lm.active || !this.visible(lm.x, lm.y, 4)) continue;
      L.push({ x: this.sx(lm.x + 0.5), y: this.sy(lm.y + 0.5), r: 3 * tp, warm: true });
    }
  }

  // ---------------------------------------------------------------- overlays

  private buildingTop(b: BuildingState): number {
    return b.y + Math.min(0, buildingSprite(b.type, b.level ?? 1).oy);
  }

  private drawInteraction(sc: Scene, now: number): void {
    const ctx = this.ctx;
    const mode = sc.mode;
    if (mode.kind === 'build') {
      this.drawClaims(sc);
      ctx.setLineDash([0.25, 0.2]);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 0.04;
      circle(ctx, sc.self.x, sc.self.y, BUILD_RANGE);
      ctx.stroke();
      ctx.setLineDash([]);
      const g = sc.ghost;
      if (g) {
        const valid = g.reason === null;
        ctx.globalAlpha = 0.55;
        drawSprite(ctx, buildingSprite(g.type, 1), g.tx, g.ty);
        ctx.globalAlpha = 1;
        ctx.fillStyle = valid ? 'rgba(80,255,120,0.22)' : 'rgba(255,60,60,0.3)';
        ctx.fillRect(g.tx, g.ty, 1, 1);
        ctx.strokeStyle = valid ? 'rgba(120,255,150,0.95)' : 'rgba(255,90,90,0.95)';
        ctx.lineWidth = 0.05;
        ctx.strokeRect(g.tx + 0.025, g.ty + 0.025, 0.95, 0.95);
        if (g.type === 'core') {
          // preview of the claim this core would create
          ctx.setLineDash([0.3, 0.2]);
          ctx.strokeStyle = valid ? 'rgba(120,255,150,0.6)' : 'rgba(255,90,90,0.5)';
          circle(ctx, g.tx + 0.5, g.ty + 0.5, claimRadius(1));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    } else if (mode.kind === 'demolish') {
      const d = sc.demolish;
      if (d) {
        const top = this.buildingTop(d.b);
        ctx.fillStyle = d.inRange ? 'rgba(255,40,40,0.4)' : 'rgba(255,40,40,0.15)';
        ctx.fillRect(d.b.x, top, 1, d.b.y + 1 - top);
        ctx.strokeStyle = d.inRange ? 'rgba(255,80,80,1)' : 'rgba(255,80,80,0.5)';
        ctx.lineWidth = 0.05;
        ctx.strokeRect(d.b.x + 0.025, top + 0.025, 0.95, d.b.y + 1 - top - 0.05);
      }
    } else if (sc.hover) {
      const h = sc.hover;
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = h.inRange ? 'rgba(255,255,255,0.9)' : 'rgba(255,150,150,0.6)';
      if (!h.inRange) ctx.setLineDash([0.15, 0.12]);
      if (h.kind === 'node') {
        rrect(ctx, h.node.x + 0.04, h.node.y + 0.04, 0.92, 0.92, 0.15);
        ctx.stroke();
      } else if (h.kind === 'monster') {
        circle(ctx, h.m.x, h.m.y, monsterRadius(h.m.state.kind) + 0.12);
        ctx.stroke();
      } else {
        const pulse = 0.6 + 0.4 * Math.sin(now * 0.008);
        if (h.inRange) ctx.strokeStyle = `rgba(255,225,130,${pulse.toFixed(3)})`;
        const top = this.buildingTop(h.b);
        rrect(ctx, h.b.x + 0.02, top + 0.02, 0.96, h.b.y + 1 - top - 0.04, 0.12);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
  }

  /** Land claims of cores near the view: own / town green, others red. */
  private drawClaims(sc: Scene): void {
    const ctx = this.ctx;
    for (const c of this.world.claimCores()) {
      const r = claimRadius(c.level);
      const cx = c.x + 0.5;
      const cy = c.y + 0.5;
      if (!this.visible(cx, cy, r)) continue;
      const mine = sharesClaim(c, sc.username, sc.townId);
      ctx.fillStyle = mine ? 'rgba(90,220,110,0.09)' : 'rgba(255,70,60,0.12)';
      circle(ctx, cx, cy, r);
      ctx.fill();
      ctx.strokeStyle = mine ? 'rgba(110,240,130,0.65)' : 'rgba(255,90,80,0.75)';
      ctx.lineWidth = 0.06;
      ctx.setLineDash([0.4, 0.2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private bar(x: number, y: number, w: number, ratio: number, color?: string): void {
    const ctx = this.ctx;
    const r = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = color ?? (r > 0.5 ? '#5fd35f' : r > 0.25 ? '#e8c840' : '#e85040');
    ctx.fillRect(x, y, w * r, 4);
  }

  private label(text: string, x: number, y: number, color: string, size = 12, weight = 600): void {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${UI_FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  private drawPlayerLabel(p: PlayerView): void {
    if (!this.visible(p.x, p.y, 2)) return;
    const ctx = this.ctx;
    const tp = this.s / this.dpr;
    const x = this.sx(p.x);
    const barY = this.sy(p.y - PLAYER_RADIUS) - Math.max(8, tp * 0.22);
    this.bar(x - 17, barY, 34, p.state.hp / Math.max(1, p.state.maxHp));
    const shown = p.state.nick || p.state.name;
    const name = p.state.admin ? `👑 ${shown}` : shown;
    const lv = `Lv${p.state.level ?? 1}`;
    ctx.font = `600 12px ${UI_FONT}`;
    const nameW = ctx.measureText(name).width;
    ctx.font = `700 10px ${UI_FONT}`;
    const lvW = ctx.measureText(lv).width;
    const total = lvW + 4 + nameW;
    const left = x - total / 2;
    const baseY = barY - 4;
    ctx.textAlign = 'left';
    this.label(lv, left, baseY, '#8fd0ff', 10, 700);
    this.label(name, left + lvW + 4, baseY, p.state.dead ? '#aaaaaa' : p.state.admin ? '#ffd76a' : '#ffffff');
    ctx.textAlign = 'center';
    if (p.state.town) this.label(`«${p.state.town}»`, x, baseY - 14, '#9be08a', 10, 600);
  }

  private drawLabels(sc: Scene): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';

    for (const b of this.damagedBuildings) {
      this.bar(this.sx(b.x + 0.5) - 14, this.sy(this.buildingTop(b)) - 7, 28, b.hp / b.maxHp, '#d0a060');
    }
    for (const n of this.damagedNodes) {
      const top = n.kind === 'tree' ? n.y - 0.55 : n.y + 0.1;
      this.bar(this.sx(n.x + 0.5) - 14, this.sy(top) - 6, 28, n.hp / n.maxHp, '#9ad06a');
    }
    for (const m of sc.monsters.values()) {
      if (m.state.hp >= m.state.maxHp || !this.visible(m.x, m.y, 1) || MONSTERS[m.state.kind].boss) continue;
      const R = monsterRadius(m.state.kind);
      const w = R > 0.4 ? 44 : 30;
      this.bar(this.sx(m.x) - w / 2, this.sy(m.y - R) - 10, w, m.state.hp / m.state.maxHp, '#e85040');
    }
    for (const lm of sc.landmarks.values()) {
      if (!this.visible(lm.x, lm.y, 3)) continue;
      this.label(lm.name, this.sx(lm.x + 0.5), this.sy(lm.y + 0.5 - 2.9), lm.active ? '#ffd27a' : '#b8b8b8', 13, 700);
    }

    for (const p of sc.players.values()) this.drawPlayerLabel(p);
    this.drawPlayerLabel(sc.self);

    const h = sc.hover;
    if (h && sc.mode.kind === 'none') {
      if (h.kind === 'node') {
        const top = h.node.kind === 'tree' ? h.node.y - 0.6 : h.node.y;
        this.label(NODES[h.node.kind].name, this.sx(h.node.x + 0.5), this.sy(top) - 12, h.inRange ? '#ffffff' : '#ffb0b0', 11);
      } else if (h.kind === 'monster') {
        const R = monsterRadius(h.m.state.kind);
        this.label(MONSTERS[h.m.state.kind].name, this.sx(h.m.x), this.sy(h.m.y - R) - 16, h.inRange ? '#ffdddd' : '#ffb0b0', 11);
      } else {
        const d = BUILDINGS[h.b.type];
        const text = h.inRange ? `${d.icon} ${d.name} — E để mở` : `${d.icon} ${d.name} — lại gần để mở`;
        this.label(text, this.sx(h.b.x + 0.5), this.sy(this.buildingTop(h.b)) - 12, h.inRange ? '#ffe9a8' : '#ffb0b0', 11);
      }
    }
    const g = sc.ghost;
    if (sc.mode.kind === 'build' && g && g.reason) {
      this.label(g.reason, this.sx(g.tx + 0.5), this.sy(g.ty + 1) + 16, '#ffb0a0', 12, 700);
    }
  }

  /** Edge-of-screen arrows pointing at off-screen landmarks. */
  private drawCompass(sc: Scene): void {
    const ctx = this.ctx;
    const W = this.cssW;
    const H = this.cssH;
    const cx = W / 2;
    const cy = H / 2;
    for (const lm of sc.landmarks.values()) {
      const lx = this.sx(lm.x + 0.5);
      const ly = this.sy(lm.y + 0.5);
      if (lx > 20 && lx < W - 20 && ly > 20 && ly < H - 20) continue;
      const dx = lx - cx;
      const dy = ly - cy;
      const a = Math.atan2(dy, dx);
      // clamp onto an inset rectangle
      const mx = W / 2 - 70;
      const my = H / 2 - 80;
      const k = Math.min(mx / Math.max(1e-6, Math.abs(dx)), my / Math.max(1e-6, Math.abs(dy)));
      const px = cx + dx * k;
      const py = cy + dy * k;
      const dist = Math.round(Math.hypot(lm.x + 0.5 - sc.self.x, lm.y + 0.5 - sc.self.y));
      const color = lm.active ? '#ff5a4a' : '#9a9a9a';
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      circle(ctx, 0, 0, 19);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.rotate(a);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(21, -7);
      ctx.lineTo(21, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      drawEmoji(ctx, lm.active ? '👹' : '💤', px, py, 22);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      this.label(`${dist} m`, px, py + 34, color, 11, 700);
    }
  }
}
