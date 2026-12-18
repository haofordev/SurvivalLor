/**
 * Canvas 2D world renderer.
 * Passes: terrain chunks → water shimmer → ground (nests, lair, dungeon gates, dungeon exit / stairs, safe zone, flat
 * buildings) → y-sorted nodes / houses / fence segments / players / monsters → night layer (always dark on a dungeon
 * floor) → night fog haze → world-space overlay (nest glow, hover, telegraphs, shots) → screen-space labels, bars,
 * armor, floating text, edge arrows.
 */
import { isTouchDevice } from './touch';
import {
  BUILDINGS,
  DUNGEON_FLOORS,
  DUNGEON_LIGHT,
  EARLY_DAYS,
  GEAR_TIERS,
  INTERACT_RANGE,
  ITEMS,
  MONSTER_RADIUS,
  MONSTERS,
  NEST_RADIUS,
  NEST_TIER_BONUS,
  NODES,
  PLAYER_RADIUS,
  coreLevelDef,
  darkness,
  fenceRadius,
  rangedOf,
  safeRadius,
} from '../../../shared/index';
import type { BuildingState, BuildingType, DungeonView, Landmark, MonsterKind, NodeKind, NodeState, TimeState, TreasureState } from '../../../shared/index';
import { clockText, powerText } from '../ui/dungeon';
import { hashString, nameColor, rng } from '../util/color';
import type { MonsterView, PlayerView, RemotePlayer } from './entities';
import type { FxLayer } from './fx';
import { Lighting, type Light } from './lighting';
import { HOUSE_SCALE, TILE, buildingSprite, circle, drawEmoji, drawFlame, ellipse, houseTier, nodeSprite, rrect } from './sprites';
import { TerrainLayer } from './terrain';
import { drawTreasure, type Treasures } from './treasures';
import type { ClientWorld } from './world';

/** Why a monster in reach cannot be hit: melee across an intact fence, or a bow without arrows. */
export type HitBlock = 'fence' | 'ammo';

export type Hover =
  | { kind: 'node'; node: NodeState; inRange: boolean }
  | { kind: 'monster'; m: MonsterView; inRange: boolean; blocked: HitBlock | null }
  /** Chest or house that opens with E / right click (own house: house panel; town member's: storage). */
  | { kind: 'building'; b: BuildingState; inRange: boolean };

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
  readonly landmarks: ReadonlyMap<string, Landmark>;
  readonly username: string;
  readonly townId: string | null;
  /** Own house (null for a moment before the server places it). */
  readonly home: BuildingState | null;
  /** Display name (nickname if known) for a username. */
  nameOf(username: string): string;
  /** Hidden treasure chests in see range, own opening progress (FE-map, treasures.ts). */
  readonly treasures: Treasures;
  /** Night fog (màn sương) haze over the screen, 0..1 (eased: the own player is outside every fence at night). */
  readonly fog: number;
  /** The dungeon floor shown (welcome.dungeon, updated by S2C dungeon); null in the open world. */
  readonly dungeon: DungeonView | null;
  /** performance.now() when each landmark was last received (dungeon gates count `sec` down from there). */
  readonly landmarkAt: ReadonlyMap<string, number>;
}

/** Seconds left before dungeon gate `lm` closes, counted down locally from Landmark.sec. */
export function gateLeft(sc: Pick<Scene, 'landmarkAt'>, lm: Landmark, now: number): number {
  const at = sc.landmarkAt.get(lm.id) ?? now;
  return Math.max(0, (lm.sec ?? 0) - Math.max(0, now - at) / 1000);
}

/** Darkness of a dungeon floor (always night underground; DUNGEON_LIGHT circles around players and portals). */
const DUNGEON_DARK = 0.94;
/** Dungeon gate (purple), exit portal (blue) and open stairs (gold) colours. */
const GATE_RGB: [number, number, number] = [176, 96, 255];
const EXIT_RGB: [number, number, number] = [90, 170, 255];
const STAIRS_RGB: [number, number, number] = [255, 205, 90];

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
/** Fence post spacing in tiles. */
const POST_STEP = 0.8;
/** Other players' house armor is shown within this distance. */
const ARMOR_LABEL_RANGE = 16;

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

/** Eye positions (forward, sideways offsets) per monster kind, for drawing and night glow. */
const EYES: Record<MonsterKind, { fwd: number; side: number; r: number; color: [number, number, number] }> = {
  zombie: { fwd: 0.17, side: 0.1, r: 0.045, color: [255, 60, 50] },
  wolf: { fwd: 0.31, side: 0.07, r: 0.032, color: [255, 215, 70] },
  brute: { fwd: 0.32, side: 0.09, r: 0.05, color: [255, 50, 40] },
  guardian: { fwd: 0.6, side: 0.11, r: 0.06, color: [255, 210, 80] },
  nest_lord: { fwd: 0.35, side: 0.09, r: 0.055, color: [255, 40, 30] },
  skeleton: { fwd: 0.2, side: 0.065, r: 0.034, color: [120, 220, 255] },
  bat: { fwd: 0.13, side: 0.04, r: 0.022, color: [255, 70, 90] },
  dungeon_lord: { fwd: 0.4, side: 0.085, r: 0.05, color: [210, 110, 255] },
};

interface FencePost {
  x: number;
  y: number;
  /** Broken fence: no rail from this post to the next. */
  gap: boolean;
  /** Broken fence: the post lies on the ground (angle), or stands (null). */
  fallen: number | null;
  /** Small random lean, radians. */
  lean: number;
}

interface FenceGeom {
  key: string;
  posts: FencePost[];
}

type DrawItem =
  | { y: number; k: 0; n: NodeState }
  | { y: number; k: 1; b: BuildingState }
  | { y: number; k: 2; p: PlayerView; self: boolean }
  | { y: number; k: 3; m: MonsterView }
  | { y: number; k: 4; f: FenceGeom; i: number; broken: boolean }
  | { y: number; k: 5; t: TreasureState };

/**
 * The game view is a square (1:1), side = the shorter side of the window, centered (user request 2026-12-17).
 * The canvas, HUD, minimap, chat and hotbar live inside it; the rest of the window is black.
 * Touch devices (phones, iPad: game/touch.ts) use the whole window instead: a square on a phone is too small for
 * the HUD, and the touch controls need the room. `side` is the shorter side either way.
 */
export function viewSquare(): { side: number; w: number; h: number; left: number; top: number } {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const side = Math.min(w, h);
  if (isTouchDevice()) return { side, w, h, left: 0, top: 0 };
  return { side, w: side, h: side, left: Math.floor((w - side) / 2), top: Math.floor((h - side) / 2) };
}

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
  private readonly fences = new Map<string, FenceGeom>();
  private readonly nestImages = new Map<string, HTMLCanvasElement>();

  /** dungeon: the world is a dungeon floor map (dark background, no water). */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly world: ClientWorld,
    private readonly dungeon = false,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = new TerrainLayer(world, dungeon);
    this.resize();
  }

  /** The canvas fills the square game view (viewSquare); Game lays out the `.game` box with the same numbers. */
  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = viewSquare();
    this.cssW = w;
    this.cssH = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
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
    ctx.fillStyle = this.dungeon ? '#0a080d' : '#28568a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const tx0 = Math.max(0, Math.floor(this.vx0) - 1);
    const ty0 = Math.max(0, Math.floor(this.vy0) - 1);
    const tx1 = Math.min(world.w - 1, Math.floor(this.vx1) + 1);
    const ty1 = Math.min(world.h - 1, Math.floor(this.vy1) + 3); // tall things below the edge reach up into view

    this.terrain.draw(ctx, this, tx0, ty0, tx1, ty1);
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    this.terrain.drawShimmer(ctx, tx0, ty0, tx1, ty1, now);

    // Ground layer (dungeon gates over the burnt nest they opened on).
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'nest') {
        if (this.visible(lm.x, lm.y, NEST_RADIUS + 1)) this.drawNest(lm);
      } else if (lm.kind === 'boss_lair' && this.visible(lm.x, lm.y, 4)) this.drawLair(lm, now);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'dungeon' && this.visible(lm.x, lm.y, 3)) this.drawVortex(lm.x + 0.5, lm.y + 0.5, 1.1, GATE_RGB, lm.active, now, hashString(lm.id));
    }
    const dg = sc.dungeon;
    if (dg) {
      if (dg.stairs && this.visible(dg.stairs.x, dg.stairs.y, 3)) this.drawStairs(dg.stairs.x, dg.stairs.y, dg.cleared, now);
      if (this.visible(dg.exit.x, dg.exit.y, 3)) this.drawVortex(dg.exit.x + 0.5, dg.exit.y + 0.5, 0.95, EXIT_RGB, true, now, 7);
    }
    const early = !dg && sc.time.day <= EARLY_DAYS && !!sc.home;
    if (early) this.drawSafeZone(sc.home!, now, 1);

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
          if (b.hp < b.maxHp && b.type !== 'core') this.damagedBuildings.push(b);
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
    for (const h of world.cores.values()) this.pushFence(h, items);
    if (this.visible(sc.self.x, sc.self.y, 2)) items.push({ y: sc.self.y + 0.25, k: 2, p: sc.self, self: true });
    for (const p of sc.players.values()) if (this.visible(p.x, p.y, 2)) items.push({ y: p.y + 0.25, k: 2, p, self: false });
    for (const m of sc.monsters.values()) if (this.visible(m.x, m.y, 3)) items.push({ y: m.y + monsterRadius(m.state.kind) * 0.8, k: 3, m });
    for (const t of sc.treasures.visible.values()) if (this.visible(t.x + 0.5, t.y + 0.5, 2)) items.push({ y: t.y + 0.75, k: 5, t });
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
        case 4:
          this.drawFenceSegment(it.f, it.i, it.broken);
          break;
        case 5:
          drawTreasure(ctx, it.t, now, sc.treasures.isOpening(it.t.id));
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

    // Night (a dungeon floor is always dark: only players and portals light it).
    const dark = dg ? DUNGEON_DARK : darkness(sc.time.t, sc.dayFraction);
    if (dark > 0.01) {
      this.collectLights(sc, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.lighting.render(ctx, dg ? dark : dark * 0.9, this.lights, this.dpr, !dg && sc.time.bloodMoon, !!dg);
    }
    // Night fog: outside every fence at night (eyes, hover and labels below stay on top of it).
    if (sc.fog > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.drawFog(sc.fog, now);
    }

    // World-space overlay (stays readable at night).
    ctx.setTransform(this.s, 0, 0, this.s, this.ox, this.oy);
    if (dark > 0.05 && !dg) {
      this.drawNestGlow(sc, now, dark);
      if (early) this.drawSafeZone(sc.home!, now, 0.55 * dark);
    }
    if (dark > 0.25) this.drawEyeGlow(sc, dark);
    sc.treasures.drawGlints(ctx, this, now, dark);
    this.drawBowRange(sc);
    this.drawInteraction(sc, now);
    sc.fx.drawWorld(ctx, now);

    // Screen-space overlay.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawLabels(sc, now);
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
    const wob = this.wobble(sc, b.id, now);
    if (b.type === 'core') {
      this.drawHouse(sc, b, wob, now);
      return;
    }
    const sp = buildingSprite(b.type);
    // Tall buildings fade when the own player stands right behind them.
    let alpha = 1;
    if (b.type === 'tower') {
      const s = sc.self;
      if (s.y < b.y + 0.9 && s.y > b.y + sp.oy - 0.3 && s.x > b.x + sp.ox - 0.2 && s.x < b.x + sp.ox + sp.w + 0.2) alpha = 0.55;
    }
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, b.x + sp.ox + wob, b.y + sp.oy, sp.w, sp.h);
    const seed = b.x * 12.9898 + b.y * 78.233;
    if (b.type === 'campfire') drawFlame(ctx, b.x + 0.5 + wob, b.y + 0.64, 0.44, now, seed);
    else if (b.type === 'torch') drawFlame(ctx, b.x + 0.5 + wob, b.y - 0.13, 0.27, now, seed);
    else if (b.type === 'tower') drawFlame(ctx, b.x + 0.5 + wob, b.y - 1.06, 0.16, now, seed);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  /** The house whose sprite covers world point (x, y), if any (hover / right click). */
  houseAt(x: number, y: number): BuildingState | null {
    for (const b of this.world.cores.values()) {
      const r = this.houseRect(b);
      if (x >= r.left + 0.05 && x <= r.left + r.w - 0.05 && y >= r.top + r.h * 0.12 && y <= b.y + 1) return b;
    }
    return null;
  }

  /** Scaled house rectangle (the sprite grows around the tile's bottom center). */
  private houseRect(b: BuildingState): { left: number; top: number; w: number; h: number; k: number; tier: number } {
    const level = b.level ?? 1;
    const tier = houseTier(level);
    const k = HOUSE_SCALE[tier];
    const sp = buildingSprite('core', level);
    return { left: b.x + 0.5 + (sp.ox - 0.5) * k, top: b.y + 1 + (sp.oy - 1) * k, w: sp.w * k, h: sp.h * k, k, tier };
  }

  private drawHouse(sc: Scene, b: BuildingState, wob: number, now: number): void {
    const ctx = this.ctx;
    const level = b.level ?? 1;
    const sp = buildingSprite('core', level);
    const r = this.houseRect(b);
    const s = sc.self;
    const behind = s.y < b.y + 0.9 && s.y > r.top - 0.3 && s.x > r.left - 0.2 && s.x < r.left + r.w + 0.2;
    if (behind) ctx.globalAlpha = 0.55;
    ctx.drawImage(sp.c, r.left + wob, r.top, r.w, r.h);
    const seed = b.x * 12.9898 + b.y * 78.233;
    const cx = b.x + 0.5 + wob;
    if (r.tier === 5) this.drawFlag(cx, b.y + 1 - 2.13 * r.k, now, seed);
    const turret = coreLevelDef(level).turret;
    if (turret) {
      const tx = r.tier === 5 ? cx - 0.42 * r.k : cx;
      const ty = r.tier === 5 ? r.top + 0.62 * r.k : r.top + 0.1 * r.k;
      this.drawTurret(sc, b, tx, ty, r.k, now, seed);
    }
    if (b.hp <= 0) {
      // Broken fence: smoke over the house.
      for (let i = 0; i < 3; i++) {
        const t = ((now * 0.0004 + i / 3 + seed) % 1 + 1) % 1;
        ctx.fillStyle = `rgba(60,55,55,${(0.35 * (1 - t)).toFixed(3)})`;
        circle(ctx, cx + Math.sin(t * 6 + i) * 0.15, r.top + 0.3 - t * 1.2, 0.14 + t * 0.25);
        ctx.fill();
      }
    }
    if (behind) ctx.globalAlpha = 1;
  }

  /** House turret (level 4+): a small stone platform with a crossbow that tracks the nearest monster in range. */
  private drawTurret(sc: Scene, b: BuildingState, x: number, y: number, k: number, now: number, seed: number): void {
    const ctx = this.ctx;
    const hx = b.x + 0.5;
    const hy = b.y + 0.5;
    const range = fenceRadius(b.level ?? 1) + 2;
    let best = range * range;
    let aim = Math.sin(now * 0.0007 + seed) * 1.2 - Math.PI / 2;
    for (const m of sc.monsters.values()) {
      const d = (m.x - hx) ** 2 + (m.y - hy) ** 2;
      if (d < best) {
        best = d;
        aim = Math.atan2(m.y - y, m.x - x);
      }
    }
    const s = 0.9 * Math.min(1.25, k);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = '#77736b';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.03;
    rrect(ctx, -0.2, -0.12, 0.4, 0.26, 0.04);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8d8a82';
    for (const cx of [-0.15, 0, 0.15]) {
      ctx.fillRect(cx - 0.05, -0.2, 0.1, 0.09);
    }
    ctx.rotate(aim);
    ctx.strokeStyle = '#3b2a1a';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-0.05, 0);
    ctx.lineTo(0.32, 0);
    ctx.stroke();
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0.16, 0, 0.16, -1.2, 1.2);
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------- fences

  private fenceFor(h: BuildingState): FenceGeom {
    const level = h.level ?? 1;
    const key = `${h.x},${h.y},${level}`;
    let f = this.fences.get(h.id);
    if (f && f.key === key) return f;
    const R = fenceRadius(level);
    const n = Math.max(16, Math.round((2 * Math.PI * R) / POST_STEP));
    const rand = rng(hashString(h.id));
    const cx = h.x + 0.5;
    const cy = h.y + 0.5;
    const posts: FencePost[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      posts.push({
        x: cx + Math.cos(a) * R,
        y: cy + Math.sin(a) * R,
        gap: rand() < 0.4,
        fallen: rand() < 0.3 ? rand() * Math.PI * 2 : null,
        lean: (rand() - 0.5) * 0.7,
      });
    }
    f = { key, posts };
    this.fences.set(h.id, f);
    return f;
  }

  private pushFence(h: BuildingState, items: DrawItem[]): void {
    const R = fenceRadius(h.level ?? 1);
    if (!this.visible(h.x + 0.5, h.y + 0.5, R + 1)) return;
    const f = this.fenceFor(h);
    const broken = h.hp <= 0;
    const n = f.posts.length;
    for (let i = 0; i < n; i++) {
      const p = f.posts[i];
      const q = f.posts[(i + 1) % n];
      if (!this.visible((p.x + q.x) / 2, (p.y + q.y) / 2, 1)) continue;
      items.push({ y: (p.y + q.y) / 2 + 0.02, k: 4, f, i, broken });
    }
  }

  /** One fence segment: rails from post i to post i+1, then post i. */
  private drawFenceSegment(f: FenceGeom, i: number, broken: boolean): void {
    const ctx = this.ctx;
    const n = f.posts.length;
    const p = f.posts[i];
    const q = f.posts[(i + 1) % n];
    ctx.lineCap = 'round';
    if (!(broken && p.gap)) {
      const sag = broken ? 0.1 : 0;
      for (const hh of [0.17, 0.37]) {
        ctx.strokeStyle = broken ? '#6a3a2c' : '#7a5530';
        ctx.lineWidth = 0.075;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh);
        ctx.lineTo(q.x, q.y - hh + sag);
        ctx.stroke();
        ctx.strokeStyle = broken ? 'rgba(255,140,120,0.25)' : 'rgba(255,225,170,0.3)';
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh - 0.02);
        ctx.lineTo(q.x, q.y - hh - 0.02 + sag);
        ctx.stroke();
      }
    }
    if (broken && p.fallen !== null) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.fallen);
      ctx.fillStyle = '#6e3a2c';
      ctx.fillRect(-0.28, -0.05, 0.56, 0.1);
      ctx.restore();
      return;
    }
    const H = 0.56;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(broken ? p.lean : p.lean * 0.12);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ellipse(ctx, 0.02, 0.01, 0.1, 0.04);
    ctx.fill();
    ctx.fillStyle = broken ? '#7c4232' : '#916b3f';
    ctx.beginPath();
    ctx.moveTo(-0.065, 0);
    ctx.lineTo(-0.065, -H);
    ctx.lineTo(0, -H - 0.09);
    ctx.lineTo(0.065, -H);
    ctx.lineTo(0.065, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.025;
    ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------------- nests, safe zone

  /** Pre-rendered corrupted ground of a nest (dark blotches, cracks, bones, skulls, claw marks). */
  private nestImage(lm: Landmark): HTMLCanvasElement {
    let c = this.nestImages.get(lm.id);
    if (c) return c;
    const R = NEST_RADIUS;
    const PX = 48;
    const size = (R + 1) * 2;
    c = document.createElement('canvas');
    c.width = c.height = size * PX;
    const g = c.getContext('2d')!;
    g.scale(PX, PX);
    g.translate(size / 2, size / 2);
    const rand = rng(hashString(lm.id) ^ 0x5bd1e995);
    const inDisc = (maxR: number): [number, number] => {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * maxR;
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    // Corrupted soil: overlapping dark blotches, denser in the middle, ragged at the edge.
    for (let i = 0; i < 70; i++) {
      const [x, y] = inDisc(R * 0.92);
      const d = Math.hypot(x, y) / R;
      g.fillStyle = `rgba(${30 + rand() * 20},${8 + rand() * 8},${18 + rand() * 14},${(0.22 * (1 - d * 0.5)).toFixed(3)})`;
      circle(g, x, y, 0.5 + rand() * 1.3 * (1 - d * 0.4));
      g.fill();
    }
    const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.55);
    core.addColorStop(0, 'rgba(20,4,10,0.75)');
    core.addColorStop(1, 'rgba(20,4,10,0)');
    g.fillStyle = core;
    circle(g, 0, 0, R * 0.55);
    g.fill();
    // Blood-red cracks running out from the center.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      let a = rand() * Math.PI * 2;
      let x = Math.cos(a) * 0.4;
      let y = Math.sin(a) * 0.4;
      g.strokeStyle = `rgba(${130 + rand() * 50},20,25,0.55)`;
      g.lineWidth = 0.05 + rand() * 0.04;
      g.beginPath();
      g.moveTo(x, y);
      const steps = 4 + Math.floor(rand() * 4);
      for (let s = 0; s < steps; s++) {
        a += (rand() - 0.5) * 0.9;
        x += Math.cos(a) * 0.55;
        y += Math.sin(a) * 0.55;
        if (Math.hypot(x, y) > R * 0.95) break;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // Claw marks.
    for (let i = 0; i < 6; i++) {
      const [x, y] = inDisc(R * 0.85);
      const a = rand() * Math.PI * 2;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.strokeStyle = 'rgba(70,8,12,0.75)';
      g.lineWidth = 0.06;
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(-0.35, k * 0.13);
        g.quadraticCurveTo(0, k * 0.13 + 0.1, 0.35, k * 0.13 - 0.02);
        g.stroke();
      }
      g.restore();
    }
    // Bones.
    for (let i = 0; i < 12; i++) {
      const [x, y] = inDisc(R * 0.9);
      const a = rand() * Math.PI;
      const len = 0.22 + rand() * 0.2;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.strokeStyle = '#d9d0bc';
      g.lineWidth = 0.07;
      g.beginPath();
      g.moveTo(-len, 0);
      g.lineTo(len, 0);
      g.stroke();
      g.fillStyle = '#e4dccb';
      for (const ex of [-len, len]) {
        circle(g, ex, -0.04, 0.05);
        g.fill();
        circle(g, ex, 0.04, 0.05);
        g.fill();
      }
      g.restore();
    }
    // Skulls.
    for (let i = 0; i < 5; i++) {
      const [x, y] = inDisc(R * 0.8);
      const sc = 0.8 + rand() * 0.5;
      g.save();
      g.translate(x, y);
      g.scale(sc, sc);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      ellipse(g, 0.02, 0.16, 0.17, 0.05);
      g.fill();
      g.fillStyle = '#e8e0cf';
      circle(g, 0, -0.02, 0.16);
      g.fill();
      g.fillRect(-0.09, 0.06, 0.18, 0.1);
      g.fillStyle = '#2a1a1a';
      circle(g, -0.06, -0.02, 0.045);
      g.fill();
      circle(g, 0.06, -0.02, 0.045);
      g.fill();
      g.fillRect(-0.06, 0.1, 0.025, 0.05);
      g.fillRect(-0.012, 0.1, 0.025, 0.05);
      g.fillRect(0.035, 0.1, 0.025, 0.05);
      g.restore();
    }
    this.nestImages.set(lm.id, c);
    return c;
  }

  /** A destroyed nest: the same ground, desaturated and covered in ash (burnt out). */
  private burntNestImage(lm: Landmark): HTMLCanvasElement {
    const key = `${lm.id}|burnt`;
    let c = this.nestImages.get(key);
    if (c) return c;
    const src = this.nestImage(lm);
    c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d')!;
    g.drawImage(src, 0, 0);
    // Grey out (saturation blend with a grey fill), then put the original alpha back.
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080';
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(150,145,140,0.35)';
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    this.nestImages.set(key, c);
    return c;
  }

  private drawNest(lm: Landmark): void {
    const size = (NEST_RADIUS + 1) * 2;
    const ctx = this.ctx;
    if (!lm.active) ctx.globalAlpha = 0.6;
    ctx.drawImage(lm.active ? this.nestImage(lm) : this.burntNestImage(lm), lm.x + 0.5 - size / 2, lm.y + 0.5 - size / 2, size, size);
    if (!lm.active) ctx.globalAlpha = 1;
  }

  /** Red pulsing glow over standing nests at night (drawn after the darkness layer); stronger while its boss is out. */
  private drawNestGlow(sc: Scene, now: number, dark: number): void {
    const ctx = this.ctx;
    for (const lm of sc.landmarks.values()) {
      if (lm.kind !== 'nest' || !lm.active || !this.visible(lm.x, lm.y, NEST_RADIUS + 1)) continue;
      const cx = lm.x + 0.5;
      const cy = lm.y + 0.5;
      const pulse = 0.5 + 0.5 * Math.sin(now * (lm.lord ? 0.007 : 0.003) + lm.x);
      const k = lm.lord ? 1.6 : 1;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, NEST_RADIUS + 0.5);
      g.addColorStop(0, `rgba(255,30,20,${Math.min(1, dark * k * (0.3 + 0.2 * pulse)).toFixed(3)})`);
      g.addColorStop(0.6, `rgba(200,10,10,${Math.min(1, dark * k * (0.14 + 0.1 * pulse)).toFixed(3)})`);
      g.addColorStop(1, 'rgba(150,0,0,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      circle(ctx, cx, cy, NEST_RADIUS + 0.5);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** Days 1..EARLY_DAYS: dashed red circle where monster territory starts around the own house. */
  private drawSafeZone(home: BuildingState, now: number, alpha: number): void {
    const R = safeRadius(home.level ?? 1);
    const cx = home.x + 0.5;
    const cy = home.y + 0.5;
    if (!this.visible(cx, cy, R + 1)) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.setLineDash([0.7, 0.45]);
    ctx.lineDashOffset = -now * 0.0006;
    ctx.strokeStyle = 'rgba(255,70,60,0.85)';
    ctx.lineWidth = 0.1;
    circle(ctx, cx, cy, R);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,70,60,0.18)';
    ctx.lineWidth = 0.6;
    circle(ctx, cx, cy, R + 0.35);
    ctx.stroke();
    ctx.restore();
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

  /**
   * A portal on the ground at (cx, cy), radius R: a ring of standing stones with glowing runes around a swirling
   * vortex in `rgb` (dungeon gate: purple; dungeon exit: blue). Inactive: dim, no swirl.
   */
  private drawVortex(cx: number, cy: number, R: number, rgb: [number, number, number], active: boolean, now: number, seed: number): void {
    const ctx = this.ctx;
    const [r, g, b] = rgb;
    const t = now * 0.001;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + seed);
    ctx.save();
    if (!active) ctx.globalAlpha = 0.5;
    // Outer pulse ring on the ground.
    if (active) {
      ctx.strokeStyle = `rgba(${r},${g},${b},${(0.18 + 0.25 * pulse).toFixed(3)})`;
      ctx.lineWidth = 0.08;
      circle(ctx, cx, cy, R + 0.42 + 0.12 * pulse);
      ctx.stroke();
    }
    // Pit with the vortex: near black in the middle, bright at the rim.
    const pit = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    pit.addColorStop(0, 'rgba(3,0,8,0.98)');
    pit.addColorStop(0.5, `rgba(${Math.round(r * 0.25)},${Math.round(g * 0.12)},${Math.round(b * 0.35)},0.96)`);
    pit.addColorStop(0.86, `rgba(${r},${g},${b},0.85)`);
    pit.addColorStop(1, `rgba(${r},${g},${b},0.25)`);
    ctx.fillStyle = pit;
    circle(ctx, cx, cy, R);
    ctx.fill();
    // Spiral arms turning inward.
    ctx.lineCap = 'round';
    const arms = 4;
    for (let i = 0; i < arms; i++) {
      const a0 = (active ? t * 1.7 : 0) + (i / arms) * Math.PI * 2 + seed;
      ctx.strokeStyle = `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 60)},${Math.min(255, b + 40)},${active ? 0.55 : 0.25})`;
      ctx.lineWidth = 0.055;
      ctx.beginPath();
      for (let k = 0; k <= 10; k++) {
        const f = k / 10;
        const rr = R * (0.92 - 0.78 * f);
        const a = a0 + f * 2.6;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    // Ring of stones, every other one with a glowing rune.
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      const x = cx + Math.cos(a) * (R + 0.18);
      const y = cy + Math.sin(a) * (R + 0.18);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ellipse(ctx, x + 0.03, y + 0.06, 0.16, 0.08);
      ctx.fill();
      ctx.fillStyle = i % 2 ? '#4a4452' : '#575060';
      rrect(ctx, x - 0.13, y - 0.22, 0.26, 0.3, 0.07);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 0.025;
      ctx.stroke();
      ctx.fillStyle = 'rgba(200,190,215,0.25)';
      ctx.fillRect(x - 0.1, y - 0.2, 0.2, 0.04);
      if (i % 2 === 0) {
        const k = active ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i)) : 0.25;
        ctx.fillStyle = `rgba(${r},${g},${b},${k.toFixed(3)})`;
        ctx.fillRect(x - 0.03, y - 0.14, 0.06, 0.14);
      }
    }
    ctx.restore();
  }

  /**
   * Stairs down on a dungeon floor (tile x, y): steps sinking into the dark inside a stone frame. Locked (boss alive):
   * dim, crossed chains and a padlock. Open: a pulsing gold rim.
   */
  private drawStairs(x: number, y: number, open: boolean, now: number): void {
    const ctx = this.ctx;
    const cx = x + 0.5;
    const cy = y + 0.5;
    const S = 1.4;
    const left = cx - S / 2;
    const top = cy - S / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    rrect(ctx, left - 0.1, top - 0.02, S + 0.2, S + 0.2, 0.14);
    ctx.fill();
    ctx.fillStyle = '#3e3746';
    rrect(ctx, left - 0.12, top - 0.12, S + 0.24, S + 0.24, 0.14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 0.035;
    ctx.stroke();
    // Steps, darker the deeper they go (top = highest).
    const steps = 5;
    const sh = S / steps;
    for (let i = 0; i < steps; i++) {
      const v = 128 - i * 24;
      ctx.fillStyle = `rgb(${Math.round(v * 0.72)},${Math.round(v * 0.66)},${Math.round(v * 0.8)})`;
      ctx.fillRect(left, top + i * sh, S, sh);
      ctx.fillStyle = `rgba(230,220,245,${(0.28 - i * 0.05).toFixed(3)})`;
      ctx.fillRect(left, top + i * sh, S, 0.035);
    }
    const deep = ctx.createLinearGradient(0, top + S * 0.45, 0, top + S);
    deep.addColorStop(0, 'rgba(0,0,0,0)');
    deep.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = deep;
    ctx.fillRect(left, top, S, S);
    if (open) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
      ctx.strokeStyle = `rgba(${STAIRS_RGB.join(',')},${(0.55 + 0.4 * pulse).toFixed(3)})`;
      ctx.lineWidth = 0.07;
      rrect(ctx, left - 0.08, top - 0.08, S + 0.16, S + 0.16, 0.12);
      ctx.stroke();
      ctx.strokeStyle = `rgba(${STAIRS_RGB.join(',')},${(0.25 * (1 - pulse)).toFixed(3)})`;
      ctx.lineWidth = 0.05;
      rrect(ctx, left - 0.2 - pulse * 0.15, top - 0.2 - pulse * 0.15, S + 0.4 + pulse * 0.3, S + 0.4 + pulse * 0.3, 0.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(left, top, S, S);
      // Two chains crossing the opening.
      for (const [x0, y0, x1, y1] of [
        [left - 0.05, top + 0.05, left + S + 0.05, top + S - 0.05],
        [left + S + 0.05, top + 0.05, left - 0.05, top + S - 0.05],
      ]) {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const a = Math.atan2(y1 - y0, x1 - x0);
        const links = Math.floor(len / 0.13);
        for (let i = 0; i <= links; i++) {
          const f = i / links;
          ctx.save();
          ctx.translate(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
          ctx.rotate(a);
          ctx.strokeStyle = 'rgba(0,0,0,0.6)';
          ctx.lineWidth = 0.05;
          if (i % 2) ellipse(ctx, 0, 0, 0.085, 0.022);
          else ellipse(ctx, 0, 0, 0.085, 0.05);
          ctx.stroke();
          ctx.strokeStyle = '#a8a6b2';
          ctx.lineWidth = 0.028;
          ctx.stroke();
          ctx.restore();
        }
      }
      drawEmoji(ctx, '🔒', cx, cy, 0.55);
    }
    ctx.restore();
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
    // Worn body armor (PlayerState.armor): a ring and shoulder plates in its set's colour (GEAR_TIERS).
    const tier = st.armor && !st.dead ? ITEMS[st.armor]?.gear?.tier : undefined;
    if (tier) {
      const color = GEAR_TIERS[tier].color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.05;
      circle(ctx, 0, 0, PLAYER_RADIUS - 0.04);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 0.025;
      for (const sgn of [-1, 1]) {
        const a = p.a + sgn * Math.PI * 0.5;
        circle(ctx, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.075);
        ctx.fill();
        ctx.stroke();
      }
    }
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
    if (kind === 'nest_lord') {
      // Chúa ổ (nest boss): a crimson brute with a red aura, bone claws, curved horns and a bone crown.
      const bob = Math.sin(phase * 0.7) * 0.05;
      const glow = 0.55 + 0.45 * Math.sin(now * 0.006 + phase * 0.3);
      const aura = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.5);
      aura.addColorStop(0, `rgba(210,20,20,${(0.32 * glow).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(210,20,20,0)');
      ctx.fillStyle = aura;
      circle(ctx, 0, 0, R * 1.5);
      ctx.fill();
      const armW = 0.17;
      const armL = 0.66;
      const armY = R - 0.02;
      for (const sgn of [-1, 1]) {
        const y0 = sgn < 0 ? -armY + bob : armY - armW - bob;
        ctx.fillStyle = '#5a1c1c';
        rrect(ctx, 0.04, y0, armL, armW, 0.05);
        ctx.fill();
        ctx.stroke();
        // bone claws at the fist
        ctx.fillStyle = '#e8dcc4';
        for (const k of [0.25, 0.75]) {
          const cy = y0 + armW * k;
          ctx.beginPath();
          ctx.moveTo(0.04 + armL - 0.02, cy - 0.035);
          ctx.lineTo(0.04 + armL + 0.11, cy);
          ctx.lineTo(0.04 + armL - 0.02, cy + 0.035);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.fillStyle = def.color;
      circle(ctx, 0, 0, R - 0.02);
      ctx.fill();
      ctx.lineWidth = 0.06;
      ctx.stroke();
      ctx.fillStyle = 'rgba(40,4,6,0.45)';
      circle(ctx, -R * 0.3, R * 0.15, R * 0.45);
      ctx.fill();
      // spine ridge
      ctx.fillStyle = '#d9ccb0';
      ctx.lineWidth = 0.025;
      for (const x of [-0.36, -0.22, -0.08]) {
        ctx.beginPath();
        ctx.moveTo(x - 0.06, -0.045);
        ctx.lineTo(x - 0.16, 0);
        ctx.lineTo(x - 0.06, 0.045);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // horns, curving forward and out from the head
      for (const sgn of [-1, 1]) {
        ctx.fillStyle = '#d9ccb0';
        ctx.beginPath();
        ctx.moveTo(0.12, sgn * 0.13);
        ctx.quadraticCurveTo(0.18, sgn * 0.4, 0.44, sgn * 0.37);
        ctx.quadraticCurveTo(0.27, sgn * 0.28, 0.26, sgn * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 0.03;
        ctx.stroke();
      }
      ctx.fillStyle = '#8e3a32';
      circle(ctx, 0.2, 0, 0.21);
      ctx.fill();
      ctx.lineWidth = 0.04;
      ctx.stroke();
      // bone crown: a band round the head with spikes on its back half
      ctx.fillStyle = '#efe4cc';
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.6 + i * 0.2);
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(0.2 + c * 0.14 - s * 0.045, s * 0.14 + c * 0.045);
        ctx.lineTo(0.2 + c * 0.29, s * 0.29);
        ctx.lineTo(0.2 + c * 0.14 + s * 0.045, s * 0.14 - c * 0.045);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 0.02;
        ctx.stroke();
      }
      ctx.strokeStyle = '#efe4cc';
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      ctx.arc(0.2, 0, 0.14, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      // eye halo (the eyes themselves are drawn below, like every monster's)
      ctx.fillStyle = `rgba(255,60,40,${(0.35 * glow).toFixed(3)})`;
      for (const sgn of [-1, 1]) {
        circle(ctx, eye.fwd, sgn * eye.side, eye.r * 2.2);
        ctx.fill();
      }
    } else if (kind === 'zombie' || kind === 'brute') {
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
    } else if (kind === 'skeleton') {
      // Bộ xương: bone arms reaching forward, a ribcage along the spine, a skull with dark sockets.
      const bob = Math.sin(phase * 1.1) * 0.04;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const sgn of [-1, 1]) {
        const pts: [number, number][] = [
          [-0.02, sgn * 0.2],
          [0.16, sgn * 0.3 + bob * sgn],
          [0.4, sgn * 0.19 - bob * sgn],
        ];
        for (const [w, c] of [
          [0.08, 'rgba(0,0,0,0.55)'],
          [0.045, '#e6e0cc'],
        ] as const) {
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
          ctx.lineTo(pts[2][0], pts[2][1]);
          ctx.stroke();
        }
        ctx.fillStyle = '#e6e0cc';
        circle(ctx, pts[2][0], pts[2][1], 0.045);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(30,26,22,0.55)';
      ellipse(ctx, -0.07, 0, 0.22, 0.25);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(-0.3, 0);
      ctx.lineTo(0.08, 0);
      ctx.stroke();
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 0.045;
      ctx.stroke();
      for (const x of [-0.2, -0.11, -0.02]) {
        for (const sgn of [-1, 1]) {
          ctx.strokeStyle = 'rgba(0,0,0,0.5)';
          ctx.lineWidth = 0.06;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.quadraticCurveTo(x + 0.03, sgn * 0.22, x - 0.07, sgn * 0.25);
          ctx.stroke();
          ctx.strokeStyle = def.color;
          ctx.lineWidth = 0.035;
          ctx.stroke();
        }
      }
      // skull + jaw
      ctx.fillStyle = '#d6cfba';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.03;
      rrect(ctx, 0.22, -0.075, 0.12, 0.15, 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ece6d2';
      circle(ctx, 0.17, 0, 0.15);
      ctx.fill();
      ctx.lineWidth = 0.035;
      ctx.stroke();
      ctx.fillStyle = '#1a1420';
      for (const sgn of [-1, 1]) {
        circle(ctx, eye.fwd, sgn * eye.side, eye.r * 1.7);
        ctx.fill();
      }
    } else if (kind === 'bat') {
      // Dơi hang: small dark body, flapping membrane wings, pointed ears.
      const flap = 0.5 + 0.5 * Math.sin(phase * 3.4);
      const span = 0.3 + 0.2 * flap;
      ctx.lineJoin = 'round';
      for (const sgn of [-1, 1]) {
        ctx.fillStyle = '#2b2138';
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(0.05, sgn * 0.05);
        ctx.lineTo(0.12, sgn * span * 0.72);
        ctx.lineTo(-0.02, sgn * span);
        ctx.quadraticCurveTo(-0.06, sgn * span * 0.76, -0.12, sgn * span * 0.62);
        ctx.quadraticCurveTo(-0.15, sgn * span * 0.4, -0.2, sgn * span * 0.36);
        ctx.quadraticCurveTo(-0.15, sgn * span * 0.18, -0.08, sgn * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(140,112,170,0.55)';
        ctx.lineWidth = 0.018;
        ctx.beginPath();
        ctx.moveTo(0.04, sgn * 0.05);
        ctx.lineTo(-0.02, sgn * span);
        ctx.moveTo(0.04, sgn * 0.05);
        ctx.lineTo(-0.12, sgn * span * 0.62);
        ctx.moveTo(0.04, sgn * 0.05);
        ctx.lineTo(-0.2, sgn * span * 0.36);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.025;
      ctx.fillStyle = def.color;
      ellipse(ctx, -0.02, 0, 0.13, 0.085);
      ctx.fill();
      ctx.stroke();
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0.1, sgn * 0.025);
        ctx.lineTo(0.2, sgn * 0.085);
        ctx.lineTo(0.08, sgn * 0.075);
        ctx.closePath();
        ctx.fill();
      }
      circle(ctx, 0.1, 0, 0.07);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'dungeon_lord') {
      // Chúa hầm ngục: a hulking black-armored king in violet: aura, tattered cape, spiked pauldrons, a horned helm
      // with a golden crown and a runic greatsword.
      const bob = Math.sin(phase * 0.6) * 0.04;
      const glow = 0.55 + 0.45 * Math.sin(now * 0.005 + phase * 0.3);
      const aura = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.65);
      aura.addColorStop(0, `rgba(150,60,255,${(0.36 * glow).toFixed(3)})`);
      aura.addColorStop(1, 'rgba(150,60,255,0)');
      ctx.fillStyle = aura;
      circle(ctx, 0, 0, R * 1.65);
      ctx.fill();
      // cape, behind
      const wave = Math.sin(phase * 0.8) * 0.05;
      ctx.fillStyle = '#1b0e28';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.moveTo(-0.05, -R * 0.86);
      ctx.quadraticCurveTo(-R * 1.05, -R * 0.95 + wave, -R * 1.2, -R * 0.5);
      for (let i = 0; i <= 6; i++) {
        const f = i / 6;
        const yy = -R * 0.5 + f * R;
        ctx.lineTo(-R * (1.2 + (i % 2 ? 0.12 : 0)) + (i % 2 ? wave : -wave), yy);
      }
      ctx.quadraticCurveTo(-R * 1.05, R * 0.95 - wave, -0.05, R * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // greatsword in the right hand
      ctx.save();
      ctx.translate(0.12, R * 0.74 - bob);
      ctx.rotate(-0.14 + Math.sin(phase * 0.6) * 0.07);
      ctx.fillStyle = '#2a2338';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(0, -0.055);
      ctx.lineTo(0.86, -0.04);
      ctx.lineTo(0.98, 0);
      ctx.lineTo(0.86, 0.04);
      ctx.lineTo(0, 0.055);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = `rgba(200,130,255,${glow.toFixed(3)})`;
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(0.12, 0);
      ctx.lineTo(0.8, 0);
      ctx.stroke();
      ctx.fillStyle = '#c9a640';
      ctx.fillRect(-0.035, -0.14, 0.07, 0.28);
      ctx.restore();
      // gauntlets
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.04;
      for (const sgn of [-1, 1]) {
        ctx.fillStyle = '#251a31';
        rrect(ctx, 0.02, sgn < 0 ? -R + 0.02 + bob : R - 0.2 - bob, 0.44, 0.18, 0.06);
        ctx.fill();
        ctx.stroke();
      }
      // body: violet under black plate armor
      ctx.fillStyle = def.color;
      circle(ctx, 0, 0, R - 0.02);
      ctx.fill();
      ctx.lineWidth = 0.07;
      ctx.stroke();
      ctx.fillStyle = '#1d1427';
      circle(ctx, -0.04, 0, R * 0.78);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,110,215,0.5)';
      ctx.lineWidth = 0.03;
      for (const rr of [R * 0.42, R * 0.6]) {
        ctx.beginPath();
        ctx.arc(-0.04, 0, rr, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();
      }
      // spiked pauldrons
      for (const sgn of [-1, 1]) {
        ctx.fillStyle = '#2d2139';
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = 0.035;
        circle(ctx, -0.04, sgn * R * 0.6, 0.2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#9b8bb2';
        for (const dx of [-0.12, 0, 0.12]) {
          ctx.beginPath();
          ctx.moveTo(-0.04 + dx - 0.04, sgn * (R * 0.6 + 0.12));
          ctx.lineTo(-0.04 + dx, sgn * (R * 0.6 + 0.3));
          ctx.lineTo(-0.04 + dx + 0.04, sgn * (R * 0.6 + 0.12));
          ctx.closePath();
          ctx.fill();
        }
      }
      // horns
      for (const sgn of [-1, 1]) {
        ctx.fillStyle = '#c4b6da';
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 0.03;
        ctx.beginPath();
        ctx.moveTo(0.18, sgn * 0.13);
        ctx.quadraticCurveTo(0.12, sgn * 0.44, 0.48, sgn * 0.46);
        ctx.quadraticCurveTo(0.3, sgn * 0.31, 0.32, sgn * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // helm
      ctx.fillStyle = '#2a1f36';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 0.04;
      circle(ctx, 0.25, 0, 0.21);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(200,120,255,${(0.35 * glow).toFixed(3)})`;
      for (const sgn of [-1, 1]) {
        circle(ctx, eye.fwd, sgn * eye.side, eye.r * 2.3);
        ctx.fill();
      }
      // golden crown on the back of the helm, with a violet gem
      ctx.fillStyle = '#e8c050';
      ctx.strokeStyle = 'rgba(60,40,0,0.8)';
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.6 + i * 0.2);
        const c = Math.cos(a);
        const sn = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(0.25 + c * 0.15 - sn * 0.05, sn * 0.15 + c * 0.05);
        ctx.lineTo(0.25 + c * 0.31, sn * 0.31);
        ctx.lineTo(0.25 + c * 0.15 + sn * 0.05, sn * 0.15 - c * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 0.018;
        ctx.stroke();
      }
      ctx.strokeStyle = '#e8c050';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(0.25, 0, 0.15, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
      ctx.fillStyle = `rgba(190,90,255,${(0.6 + 0.4 * glow).toFixed(3)})`;
      circle(ctx, 0.25 - 0.15, 0, 0.045);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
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
    const dg = sc.dungeon;
    if (dg) {
      // Underground: DUNGEON_LIGHT tiles around every player and both portals; nothing else gives light.
      const flick = 1 + 0.02 * Math.sin(now * 0.006);
      L.push({ x: this.sx(self.x), y: this.sy(self.y), r: DUNGEON_LIGHT * tp * flick, warm: false });
      for (const p of sc.players.values()) {
        if (p.state.dead || !this.visible(p.x, p.y, DUNGEON_LIGHT)) continue;
        L.push({ x: this.sx(p.x), y: this.sy(p.y), r: DUNGEON_LIGHT * tp * flick, warm: false });
      }
      const pulse = 1 + 0.05 * Math.sin(now * 0.003);
      if (this.visible(dg.exit.x, dg.exit.y, DUNGEON_LIGHT)) {
        L.push({ x: this.sx(dg.exit.x + 0.5), y: this.sy(dg.exit.y + 0.5), r: DUNGEON_LIGHT * tp * pulse, warm: false, glow: EXIT_RGB });
      }
      const st = dg.stairs;
      if (st && this.visible(st.x, st.y, DUNGEON_LIGHT)) {
        L.push({
          x: this.sx(st.x + 0.5),
          y: this.sy(st.y + 0.5),
          r: DUNGEON_LIGHT * (dg.cleared ? 1 : 0.6) * tp * pulse,
          warm: false,
          glow: dg.cleared ? STAIRS_RGB : [130, 110, 160],
        });
      }
      return;
    }
    L.push({ x: this.sx(self.x), y: this.sy(self.y), r: 3.5 * tp * (1 + 0.015 * Math.sin(now * 0.004)), warm: false });
    for (const p of sc.players.values()) {
      if (p.state.dead || !this.visible(p.x, p.y, 3)) continue;
      L.push({ x: this.sx(p.x), y: this.sy(p.y), r: 2.5 * tp, warm: false });
    }
    for (const b of this.world.buildings.values()) {
      // Houses light their whole yard: fence radius + 1.
      const radius = b.type === 'core' ? fenceRadius(b.level ?? 1) + 1 : BUILDINGS[b.type].light;
      if (!radius) continue;
      const cx = b.x + 0.5;
      const cy = b.type === 'torch' ? b.y + 0.05 : b.type === 'tower' ? b.y - 0.9 : b.type === 'core' ? b.y + 0.5 : b.y + 0.55;
      if (!this.visible(cx, cy, radius)) continue;
      const seed = b.x * 1.7 + b.y * 3.1;
      const f = 1 + 0.04 * Math.sin(now * 0.011 + seed) + 0.02 * Math.sin(now * 0.027 + seed * 1.7);
      L.push({ x: this.sx(cx), y: this.sy(cy), r: radius * tp * f, warm: b.type !== 'core' || (b.level ?? 1) < 4 });
    }
    for (const lm of sc.landmarks.values()) {
      if (!lm.active || lm.kind === 'nest' || !this.visible(lm.x, lm.y, 4)) continue;
      if (lm.kind === 'dungeon') L.push({ x: this.sx(lm.x + 0.5), y: this.sy(lm.y + 0.5), r: 3 * tp * (1 + 0.06 * Math.sin(now * 0.003)), warm: false, glow: GATE_RGB });
      else L.push({ x: this.sx(lm.x + 0.5), y: this.sy(lm.y + 0.5), r: 3 * tp, warm: true });
    }
  }

  // ---------------------------------------------------------------- overlays

  private buildingTop(b: BuildingState): number {
    if (b.type === 'core') return this.houseRect(b).top;
    return b.y + Math.min(0, buildingSprite(b.type).oy);
  }

  /** Holding a ranged weapon (bow): faint dashed circle of its range around the own player. */
  private drawBowRange(sc: Scene): void {
    const p = sc.self;
    const ranged = p.state.dead ? null : rangedOf(p.state.held);
    if (!ranged) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.setLineDash([0.3, 0.25]);
    circle(ctx, p.x, p.y, ranged.range);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Night fog (màn sương), device px with an identity transform: a pale wash, thicker toward the screen edges,
   * plus a few big mist banks that are anchored to the world (they slide past as the player walks) and drift.
   * Only a handful of gradient fills: no per-pixel work.
   */
  private drawFog(level: number, now: number): void {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const M = Math.max(W, H);
    ctx.fillStyle = `rgba(188,194,206,${(0.16 * level).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.12, W / 2, H / 2, M * 0.72);
    v.addColorStop(0, 'rgba(206,211,222,0)');
    v.addColorStop(1, `rgba(206,211,222,${(0.55 * level).toFixed(3)})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    const t = now * 0.001;
    for (let i = 0; i < 4; i++) {
      const r = M * (0.24 + 0.05 * i);
      // Wrap inside [-r, size + r]: a bank jumps only while it is fully off screen.
      const spanX = W + 2 * r;
      const spanY = H + 2 * r;
      const x = mod(spanX * (0.23 + 0.31 * i) + this.ox + t * (12 + 5 * i) * this.dpr, spanX) - r;
      const y = mod(spanY * (0.61 + 0.37 * i) + this.oy + Math.sin(t * 0.25 + i * 1.7) * 30 * this.dpr, spanY) - r;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(226,229,236,${(0.16 * level).toFixed(3)})`);
      g.addColorStop(0.6, `rgba(226,229,236,${(0.07 * level).toFixed(3)})`);
      g.addColorStop(1, 'rgba(226,229,236,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  private drawInteraction(sc: Scene, now: number): void {
    const h = sc.hover;
    if (!h) return;
    const ctx = this.ctx;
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
      if (h.b.type === 'core') {
        const r = this.houseRect(h.b);
        rrect(ctx, r.left + 0.02, r.top + 0.02, r.w - 0.04, h.b.y + 1 - r.top - 0.04, 0.15);
      } else {
        const top = this.buildingTop(h.b);
        rrect(ctx, h.b.x + 0.02, top + 0.02, 0.96, h.b.y + 1 - top - 0.04, 0.12);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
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

  /** Armor bar "🛡 hp/max" (+ owner line) above a house. */
  private drawHouseArmor(sc: Scene, b: BuildingState, own: boolean): void {
    const x = this.sx(b.x + 0.5);
    const y = this.sy(this.houseRect(b).top) - 8;
    const broken = b.hp <= 0;
    const ratio = b.hp / Math.max(1, b.maxHp);
    const w = 56;
    this.bar(x - w / 2, y, w, ratio, broken ? '#e85040' : ratio > 0.35 ? '#6fa8dc' : '#e8a040');
    const text = broken ? `🛡 0/${b.maxHp} · Hàng rào vỡ!` : `🛡 ${Math.ceil(b.hp)}/${b.maxHp}`;
    this.label(text, x, y - 4, broken ? '#ff7a6a' : '#cfe4ff', 11, 700);
    const owner = own ? `🏠 Nhà của bạn · Cấp ${b.level ?? 1}` : `🏠 ${sc.nameOf(b.owner)} · Cấp ${b.level ?? 1}`;
    this.label(owner, x, y - 18, own ? '#ffe9a8' : sc.townId && b.town === sc.townId ? '#9be08a' : '#e8e0d0', 11, 600);
  }

  private drawLabels(sc: Scene, now: number): void {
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
      const def = MONSTERS[m.state.kind];
      if (def.boss || !this.visible(m.x, m.y, 1)) continue;
      const R = monsterRadius(m.state.kind);
      const y = this.sy(m.y - R) - 10;
      const lord = !!(def.nestBoss || def.dungeonBoss);
      // Attacking the own house: a bobbing red marker over its head (the compass points at it when off-screen).
      if (this.raidsHome(sc, m)) this.drawRaidMarker(this.sx(m.x), y - (m.state.hp < m.state.maxHp || lord ? 14 : 0), now);
      // A nest / dungeon boss always shows its bar and a crown label; other monsters only once hurt.
      if (m.state.hp >= m.state.maxHp && !lord) continue;
      const w = R > 0.4 ? 44 : 30;
      this.bar(this.sx(m.x) - w / 2, y, w, m.state.hp / m.state.maxHp, def.dungeonBoss ? '#b060ff' : '#e85040');
      if (def.dungeonBoss) {
        const last = !!sc.dungeon && sc.dungeon.floor >= DUNGEON_FLOORS;
        this.label(`👑 ${def.name}${last ? ' · trùm cuối' : ''}`, this.sx(m.x), y - 4, '#e0b8ff', 12, 800);
      } else if (def.nestBoss) this.label(`👑 ${def.name}`, this.sx(m.x), y - 4, '#ffb4a0', 12, 800);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'nest') {
        if (!this.visible(lm.x, lm.y, NEST_RADIUS)) continue;
        const x = this.sx(lm.x + 0.5);
        const y = this.sy(lm.y + 0.5 - NEST_RADIUS + 0.4);
        if (!lm.active) {
          this.label('Ổ quái đã bị diệt · sáng mai mọc lại', x, y, '#b8b8b8', 13, 700);
        } else if (lm.lord) {
          const p = 0.5 + 0.5 * Math.sin(now * 0.009 + lm.y);
          this.label('👑 Chúa ổ đã xuất hiện!', x, y, `rgba(255,${Math.round(50 + 90 * p)},${Math.round(40 + 70 * p)},1)`, 15, 800);
        } else {
          const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + lm.y);
          // rank = times destroyed: its monsters are +NEST_TIER_BONUS each (see nestPower).
          const name = lm.rank ? `☠ Ổ quái +${Math.round(lm.rank * NEST_TIER_BONUS * 100)}%` : '☠ Ổ quái';
          const text =
            lm.left === 0
              ? `${name} · Chúa ổ sắp ra`
              : lm.left === undefined
                ? name
                : `${name} · còn ${lm.left}${lm.total !== undefined ? `/${lm.total}` : ''}`;
          this.label(text, x, y, `rgba(255,${Math.round(90 * pulse)},${Math.round(80 * pulse)},1)`, 14, 800);
        }
        continue;
      }
      if (lm.kind === 'dungeon') {
        if (!this.visible(lm.x, lm.y, 3)) continue;
        this.drawGateLabel(sc, lm, now);
        continue;
      }
      if (!this.visible(lm.x, lm.y, 3)) continue;
      this.label(lm.name, this.sx(lm.x + 0.5), this.sy(lm.y + 0.5 - 2.9), lm.active ? '#ffd27a' : '#b8b8b8', 13, 700);
    }
    if (sc.dungeon) this.drawDungeonLabels(sc, sc.dungeon, now);
    for (const h of this.world.cores.values()) {
      const own = h.owner === sc.username;
      if (!this.visible(h.x + 0.5, h.y, 2)) continue;
      if (!own && Math.hypot(h.x + 0.5 - sc.self.x, h.y + 0.5 - sc.self.y) > ARMOR_LABEL_RANGE) continue;
      this.drawHouseArmor(sc, h, own);
    }

    for (const p of sc.players.values()) this.drawPlayerLabel(p);
    this.drawPlayerLabel(sc.self);
    sc.treasures.drawScreen(ctx, this, sc.self, now);

    const h = sc.hover;
    if (h) {
      if (h.kind === 'node') {
        const top = h.node.kind === 'tree' ? h.node.y - 0.6 : h.node.y;
        this.label(NODES[h.node.kind].name, this.sx(h.node.x + 0.5), this.sy(top) - 12, h.inRange ? '#ffffff' : '#ffb0b0', 11);
      } else if (h.kind === 'monster') {
        const R = monsterRadius(h.m.state.kind);
        const why = h.blocked === 'fence' ? ' · 🚧 bên kia rào' : h.blocked === 'ammo' ? ' · hết mũi tên' : '';
        const def = MONSTERS[h.m.state.kind];
        // Above the crown label of a nest / dungeon boss.
        this.label(def.name + why, this.sx(h.m.x), this.sy(h.m.y - R) - (def.nestBoss || def.dungeonBoss ? 30 : 16), h.inRange ? '#ffdddd' : '#ffb0b0', 11);
      } else {
        let name: string;
        if (h.b.type === 'core') name = h.b.owner === sc.username ? '🏠 Nhà của bạn' : `📦 Kho nhà ${sc.nameOf(h.b.owner)}`;
        else name = `${BUILDINGS[h.b.type].icon} ${BUILDINGS[h.b.type].name}`;
        const text = h.inRange ? `${name} — E để mở` : `${name} — lại gần để mở`;
        const y = h.b.type === 'core' ? this.sy(this.houseRect(h.b).top) - 40 : this.sy(this.buildingTop(h.b)) - 12;
        this.label(text, this.sx(h.b.x + 0.5), y, h.inRange ? '#ffe9a8' : '#ffb0b0', 11);
      }
    }
  }

  /** Own player within INTERACT_RANGE of tile (x, y) (same measure as Game.distToTile). */
  private inReach(sc: Scene, x: number, y: number): boolean {
    return Math.hypot(x + 0.5 - sc.self.x, y + 0.5 - sc.self.y) <= INTERACT_RANGE;
  }

  /** Dungeon gate: name (+ strength), time left, deepest floor, players inside; "E" prompt in reach. */
  private drawGateLabel(sc: Scene, lm: Landmark, now: number): void {
    const x = this.sx(lm.x + 0.5);
    const y = this.sy(lm.y + 0.5 - 1.75);
    const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + lm.x);
    const p = powerText(lm.rank);
    this.label(`⛓ Cổng hầm ngục${p ? ` ${p}` : ''}`, x, y - 14, `rgba(${Math.round(215 * pulse)},${Math.round(170 * pulse)},255,1)`, 14, 800);
    const reached = lm.reached ?? 0;
    const parts = [`⏳ ${clockText(gateLeft(sc, lm, now))}`, reached > 0 ? `sâu nhất tầng ${reached}/${DUNGEON_FLOORS}` : 'chưa ai vào'];
    if (lm.inside) parts.push(`👥 ${lm.inside}`);
    this.label(parts.join(' · '), x, y, '#e2d4ff', 11, 700);
    if (lm.active && this.inReach(sc, lm.x, lm.y)) this.label('E: vào hầm ngục', x, this.sy(lm.y + 0.5 + 1.75) + 12, '#fff2a8', 12, 800);
  }

  /** Dungeon floor: exit portal and stairs labels, "E" prompts in reach. */
  private drawDungeonLabels(sc: Scene, d: DungeonView, now: number): void {
    const ex = d.exit;
    if (this.visible(ex.x, ex.y, 3)) {
      const x = this.sx(ex.x + 0.5);
      this.label('🌀 Lối ra', x, this.sy(ex.y + 0.5 - 1.55), '#a8d4ff', 13, 800);
      if (this.inReach(sc, ex.x, ex.y)) this.label('E: rời hầm ngục', x, this.sy(ex.y + 0.5 + 1.55) + 12, '#d8ecff', 12, 800);
    }
    const st = d.stairs;
    if (st && this.visible(st.x, st.y, 3)) {
      const x = this.sx(st.x + 0.5);
      const y = this.sy(st.y + 0.5 - 1.1);
      if (d.cleared) {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.006);
        this.label(`⬇ Xuống tầng ${d.floor + 1}`, x, y, `rgba(255,${Math.round(214 * pulse)},${Math.round(110 * pulse)},1)`, 14, 800);
        if (this.inReach(sc, st.x, st.y)) this.label(`E: xuống tầng ${d.floor + 1}`, x, this.sy(st.y + 0.5 + 1.1) + 12, '#fff2a8', 12, 800);
      } else {
        this.label('🔒 Cầu thang · hạ Chúa hầm ngục để mở', x, y, '#bdb4c8', 12, 700);
      }
    }
  }

  /** The monster is attacking the own house (MonsterState.raid). */
  private raidsHome(sc: Scene, m: MonsterView): boolean {
    return !!sc.home && m.state.raid === sc.home.id;
  }

  /** Bobbing red "⚔ + ▼" over a monster attacking the own house; (x, y) = screen point just above its head. */
  private drawRaidMarker(x: number, y: number, now: number): void {
    const ctx = this.ctx;
    const bob = Math.sin(now * 0.008) * 3;
    const pulse = 0.65 + 0.35 * Math.sin(now * 0.012);
    const ty = y - 6 + bob;
    ctx.save();
    ctx.fillStyle = `rgba(255,60,45,${pulse.toFixed(3)})`;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, ty);
    ctx.lineTo(x - 9, ty - 12);
    ctx.lineTo(x + 9, ty - 12);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    drawEmoji(ctx, '⚔️', x, ty - 25, 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  }

  /**
   * Edge-of-screen arrows: the boss lair, the own house whenever it is off-screen, and every monster
   * attacking the own house (red, pulsing) so you know which side of the fence to shoot at.
   */
  private drawCompass(sc: Scene): void {
    const dg = sc.dungeon;
    if (dg) {
      // Open stairs (or, once the last floor is cleared, the exit) when off-screen.
      if (dg.cleared && dg.stairs) this.edgeArrow(sc, dg.stairs.x + 0.5, dg.stairs.y + 0.5, '⬇️', '#ffd24a', 'Cầu thang · ');
      else if (dg.cleared) this.edgeArrow(sc, dg.exit.x + 0.5, dg.exit.y + 0.5, '🌀', '#7ab8ff', 'Lối ra · ');
      return;
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind !== 'boss_lair') continue;
      this.edgeArrow(sc, lm.x + 0.5, lm.y + 0.5, lm.active ? '👹' : '💤', lm.active ? '#ff5a4a' : '#9a9a9a', '');
    }
    const home = sc.home;
    if (home) this.edgeArrow(sc, home.x + 0.5, home.y + 0.5, '🏠', home.hp <= 0 ? '#ff7a5a' : '#7fe07a', 'Nhà · ');
    if (!home) return;
    const now = performance.now();
    const red = `rgba(255,${Math.round(60 + 40 * Math.sin(now * 0.012))},45,1)`;
    for (const m of sc.monsters.values()) {
      if (this.raidsHome(sc, m)) this.edgeArrow(sc, m.x, m.y, RAID_EMOJI[m.state.kind], red, '⚔ ');
    }
  }

  private edgeArrow(sc: Scene, wx: number, wy: number, emoji: string, color: string, prefix: string): void {
    const ctx = this.ctx;
    const W = this.cssW;
    const H = this.cssH;
    const lx = this.sx(wx);
    const ly = this.sy(wy);
    if (lx > 20 && lx < W - 20 && ly > 20 && ly < H - 20) return;
    const cx = W / 2;
    const cy = H / 2;
    const dx = lx - cx;
    const dy = ly - cy;
    const a = Math.atan2(dy, dx);
    // clamp onto an inset rectangle
    const mx = W / 2 - 70;
    const my = H / 2 - 80;
    let k = Math.min(mx / Math.max(1e-6, Math.abs(dx)), my / Math.max(1e-6, Math.abs(dy)));
    // Slide toward the center (same direction) while the badge would sit on a HUD block:
    // stat bars + story card, clock + countdown, side menu, hotbar, minimap (the HUD lives in the square view).
    const avoid: [number, number, number, number][] = [
      [0, 0, 300, 250],
      [W - 300, 0, W, sc.dungeon ? 340 : 170], // + the dungeon box under the top-right buttons
      [W - 170, H / 2 - 150, W, H / 2 + 150],
      [W / 2 - 220, H - 110, W / 2 + 220, H],
      [W - 210, H - 230, W, H],
    ];
    const blocked = (x: number, y: number) => avoid.some(([x0, y0, x1, y1]) => x > x0 - 22 && x < x1 + 22 && y > y0 - 22 && y < y1 + 44);
    for (let i = 0; i < 40 && blocked(cx + dx * k, cy + dy * k); i++) k *= 0.95;
    const px = cx + dx * k;
    const py = cy + dy * k;
    const dist = Math.round(Math.hypot(wx - sc.self.x, wy - sc.self.y));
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
    drawEmoji(ctx, emoji, px, py, 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    this.label(`${prefix}${dist} m`, px, py + 34, color, 11, 700);
  }
}

/** Edge-arrow emoji for a monster attacking the own house. */
const RAID_EMOJI: Record<MonsterKind, string> = {
  zombie: '🧟',
  wolf: '🐺',
  brute: '👹',
  guardian: '🗿',
  nest_lord: '👑',
  skeleton: '💀',
  bat: '🦇',
  dungeon_lord: '☠️',
};

/** Always-positive remainder. */
function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}
