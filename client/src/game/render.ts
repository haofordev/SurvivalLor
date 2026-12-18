/**
 * Canvas 2D world renderer, isometric 2.5D (2026-12-17; top-down before). Positions stay world tiles everywhere
 * else; iso.ts holds the projection.
 *
 * Passes:
 *  1. ground: terrain chunk canvases through the ground matrix (isoMatrix: tiles become 2:1 diamonds), water shimmer;
 *  2. ground decorations in the same matrix: nests, boss lair, dungeon gates / exit (pit + standing stones), stairs,
 *     the days 1–2 safe zone, flat legacy buildings; soft shadows under characters;
 *  3. one depth-sorted list (key = world x + y of the foot) of upright things: resource nodes, houses, fence segments,
 *     players, monsters (dying ones too), treasures and raised dungeon wall blocks. Sprites are billboards anchored at
 *     their projected foot (UPRIGHT_SCALE · s device px per sprite tile); characters are procedural rigs
 *     (characters.ts). Tall things in front of the own player turn see-through;
 *  4. night layer (always dark on a dungeon floor), night fog;
 *  5. world-space flat overlays (ground matrix): nest glow, safe zone at night, bow range, hover ring, fx.drawWorld
 *     (telegraphs); monster eye glow and treasure glints over the dark;
 *  6. screen space (CSS px): fx.draw (projectiles, floating text), HP bars, names, labels, edge-of-screen arrows.
 * Every drawn object with a sprite also leaves a screen box for pick() (topmost first).
 */
import { isTouchDevice } from './touch';
import {
  BUILDINGS,
  CROPS,
  DUNGEON_FLOORS,
  DUNGEON_LIGHT,
  EARLY_DAYS,
  INTERACT_RANGE,
  MONSTER_RADIUS,
  MONSTERS,
  MONSTER_MODS,
  MONSTER_TIERS,
  NEST_RADIUS,
  STATUSES,
  NEST_TIER_BONUS,
  ITEMS,
  NODES,
  PLAYER_RADIUS,
  coreLevelDef,
  darkness,
  fenceRadius,
  rangedOf,
  safeRadius,
} from '../../../shared/index';
import type { BuildingState, BuildingType, DungeonView, ItemId, Landmark, MonsterKind, NodeKind, NodeState, StatusId, TimeState, TreasureState } from '../../../shared/index';
import { ICON, itemIcon } from './art/icons';
import { PROP_K, isPixelNode, isPixelProp, pixelNodeSprite, propLook, propsFrame, structureIdle, structureSprite } from './art/props';
import { tintOf, type PixelSprite } from './art/raster';
import { WeatherFx } from './weather';
import { clockText, powerText } from '../ui/dungeon';
import { hashString, rng } from '../util/color';
import { WallBlocks, WALL_H } from './blocks';
import { FLY_HEIGHT, Figures, MONSTER_HALF_W, MONSTER_TOP, PLAYER_TOP, VIEW_PER_PX, monsterTop, tierScale, type EyeSink } from './characters';
import type { MonsterView, PlayerView, RemotePlayer } from './entities';
import type { FxLayer } from './fx';
import { ISO_H, ISO_LIFT, ISO_W, UPRIGHT_SCALE, isoMatrix, isoX, isoY, unIso } from './iso';
import { Lighting, type Light } from './lighting';
import { HOUSE_SCALE, buildingSprite, circle, drawEmoji, drawFlame, ellipse, houseTier, nodeSprite, rrect, type Sprite } from './sprites';
import { TerrainLayer, type ViewRect } from './terrain';
import { CHEST_BOX, drawTreasure, type Treasures } from './treasures';
import type { ClientWorld } from './world';

/** Why a monster in reach cannot be hit: melee across an intact fence, or a bow without arrows. */
export type HitBlock = 'fence' | 'ammo';

export type Hover =
  | { kind: 'node'; node: NodeState; inRange: boolean }
  | { kind: 'monster'; m: MonsterView; inRange: boolean; blocked: HitBlock | null }
  /** Chest or house that opens with E / right click (own house: house panel; town member's: storage). */
  | { kind: 'building'; b: BuildingState; inRange: boolean };

/** What pick() returns: the topmost object drawn last frame under a screen point. */
export interface Picked {
  kind: 'monster' | 'player' | 'node' | 'treasure' | 'building';
  id: string;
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
const GROUND: Partial<Record<BuildingType, true>> = { floor_wood: true, spikes: true };
/** Foot line of each building sprite (sprite tile units from the tile's top): where it stands on the ground. */
/** Survival structures (pixel props, art/props.ts) are anchored at their tile center and need no entry. */
const BUILDING_FOOT: Partial<Record<BuildingType, number>> = {
  core: 1,
  wall_wood: 1,
  wall_stone: 1,
  door_wood: 1,
  chest: 0.88,
  campfire: 0.75,
  torch: 0.88,
  workbench: 0.92,
  tower: 0.97,
  floor_wood: 1,
  bed: 1,
  spikes: 1,
};
/** Foot line of each node sprite (its baked shadow). */
const NODE_FOOT: Partial<Record<NodeKind, number>> = { tree: 0.88, rock: 0.8, bush: 0.78 };
/** Top of each node above the ground, tiles (labels, bars). */
export const NODE_TOP: Record<NodeKind, number> = { tree: 1.72, rock: 0.78, bush: 0.72, herb: 0.4, mushroom: 0.35, clay: 0.35, sand: 0.4 };
/** Houses are drawn this much bigger in the iso view (the fence ellipse is wide). */
const HOUSE_ISO = 1.2;
const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
/** Fence post spacing in tiles. */
const POST_STEP = 0.8;
/** Fence post height (tiles). */
const POST_H = 0.56;
/** Other players' house armor is shown within this distance. */
const ARMOR_LABEL_RANGE = 16;
/** Alpha of tall things in front of the own player. */
const SEE_THROUGH = 0.42;

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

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

const K_NODE = 0;
const K_BUILDING = 1;
const K_PLAYER = 2;
const K_MONSTER = 3;
const K_FENCE = 4;
const K_TREASURE = 5;
const K_WALL = 6;
const K_DYING = 7;

/** One upright thing to draw this frame (pooled: reused every frame). */
interface Item {
  key: number;
  k: number;
  ref: NodeState | BuildingState | PlayerView | MonsterView | FenceGeom | TreasureState | null;
  /** fence: post index; wall: tile index; player: 1 = own player. */
  i: number;
  /** fence: broken; dying: death progress 0..1. */
  f: number;
}

/** Screen box (CSS px) of a pickable object drawn last frame. */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  kind: Picked['kind'];
  id: string;
}

interface Eye {
  x: number;
  y: number;
  r: number;
  rgb: string;
}

const byKey = (a: Item, b: Item): number => a.key - b.key;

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

export class Renderer implements EyeSink {
  readonly ctx: CanvasRenderingContext2D;
  dpr = 1;
  cssW = 1;
  cssH = 1;
  /** Device px per view unit (a tile diamond is ISO_W view units wide); world origin at device px (ox, oy). */
  s = 64;
  ox = 0;
  oy = 0;
  /** World tile bounds that can show on screen (with room for tall things below the bottom edge). */
  private tx0 = 0;
  private ty0 = 0;
  private tx1 = 0;
  private ty1 = 0;
  private readonly view: ViewRect = { s: 64, ox: 0, oy: 0, cw: 1, ch: 1 };
  private readonly terrain: TerrainLayer;
  private readonly lighting = new Lighting();
  private readonly figures = new Figures();
  private readonly walls: WallBlocks | null;
  private readonly pool: Item[] = [];
  private nItems = 0;
  private readonly order: Item[] = [];
  private readonly boxes: Box[] = [];
  private nBoxes = 0;
  private readonly damagedNodes: NodeState[] = [];
  private readonly damagedBuildings: BuildingState[] = [];
  private readonly lights: Light[] = [];
  private nLights = 0;
  private readonly eyes: Eye[] = [];
  private nEyes = 0;
  private readonly fences = new Map<string, FenceGeom>();
  private readonly nestImages = new Map<string, HTMLCanvasElement>();
  /** Own player's body box (device px) and depth key this frame, for the see-through test. */
  private readonly selfBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private selfKey = 0;
  private readonly hb = { x0: 0, y0: 0, x1: 0, y1: 0, u: 0, ax: 0, ay: 0 };
  /** Last pixel-prop sprite per structure (fallback while the build budget is spent; top height for labels). */
  private readonly propLast = new WeakMap<BuildingState, PixelSprite>();
  /** Placement ghost (agent C: setGhost), drawn over the night layer so it reads at night. */
  private ghost: { type: BuildingType; x: number; y: number; ok: boolean } | null = null;
  private readonly weatherFx = new WeatherFx();
  /** project() bound once (fx.draw callback). */
  private readonly projectFn = (x: number, y: number, h = 0): [number, number] => this.project(x, y, h);

  /** dungeon: the world is a dungeon floor map (dark background, no water, raised walls). */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly world: ClientWorld,
    private readonly dungeon = false,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.terrain = new TerrainLayer(world, dungeon);
    this.walls = dungeon ? new WallBlocks(world) : null;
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

  /** World point (x, y) at the canvas center; about `tilesAcross` tile diamonds fit across the canvas width. */
  setCamera(x: number, y: number, tilesAcross: number): void {
    const W = this.canvas.width;
    const H = this.canvas.height;
    // Across the shorter side (the square on desktop; touch views can be wide or tall).
    this.s = Math.min(W, H) / (Math.max(1, tilesAcross) * ISO_W);
    this.ox = Math.round(W / 2 - isoX(x, y) * this.s);
    this.oy = Math.round(H / 2 - isoY(x, y) * this.s);
    const v = this.view;
    v.s = this.s;
    v.ox = this.ox;
    v.oy = this.oy;
    v.cw = W;
    v.ch = H;
    // The screen is a rotated rectangle in the world: x is smallest at the top-left corner, largest bottom-right;
    // y smallest top-right, largest bottom-left. Tall things standing below the bottom edge still reach into view.
    const [minX] = this.toWorld(0, 0);
    const [maxX] = this.toWorld(W, H);
    const [, minY] = this.toWorld(W, 0);
    const [, maxY] = this.toWorld(0, H);
    this.tx0 = Math.max(0, Math.floor(minX) - 2);
    this.ty0 = Math.max(0, Math.floor(minY) - 2);
    this.tx1 = Math.min(this.world.w - 1, Math.ceil(maxX) + 4);
    this.ty1 = Math.min(this.world.h - 1, Math.ceil(maxY) + 4);
  }

  /** Device px → world ground point. */
  private toWorld(dx: number, dy: number): [number, number] {
    return unIso((dx - this.ox) / this.s, (dy - this.oy) / this.s);
  }

  /** CSS px (relative to canvas) → world ground point (h = 0). */
  screenToWorld(sx: number, sy: number): [number, number] {
    return this.toWorld(sx * this.dpr, sy * this.dpr);
  }

  /** World (+ height in tiles) → CSS px relative to the canvas. */
  project(wx: number, wy: number, h = 0): [number, number] {
    return [(isoX(wx, wy) * this.s + this.ox) / this.dpr, (isoY(wx, wy, h) * this.s + this.oy) / this.dpr];
  }

  /** World → device px (no allocation). */
  private dx(wx: number, wy: number): number {
    return isoX(wx, wy) * this.s + this.ox;
  }

  private dy(wx: number, wy: number, h = 0): number {
    return isoY(wx, wy, h) * this.s + this.oy;
  }

  /** World point (x, y) projects on screen, give or take `margin` tiles (more below: tall things reach up). */
  visible(x: number, y: number, margin: number): boolean {
    const px = this.dx(x, y);
    const py = this.dy(x, y);
    const m = margin * this.s * 0.75;
    return px > -m && px < this.canvas.width + m && py > -m && py < this.canvas.height + m + 1.6 * this.s;
  }

  /** The topmost object drawn last frame whose screen box contains CSS point (sx, sy); the own player is skipped. */
  pick(sx: number, sy: number): Picked | null {
    for (let i = this.nBoxes - 1; i >= 0; i--) {
      const b = this.boxes[i];
      if (sx >= b.x0 && sx <= b.x1 && sy >= b.y0 && sy <= b.y1) return { kind: b.kind, id: b.id };
    }
    return null;
  }

  /**
   * Placement ghost for a survival structure (C2S place): a see-through sprite on tile (tx, ty) with a green (ok) or
   * red (refused) tint and tile outline. type null hides it. Cheap to call every frame.
   */
  setGhost(type: BuildingType | null, tx = 0, ty = 0, ok = true): void {
    if (!type) {
      this.ghost = null;
      return;
    }
    const g = this.ghost ?? (this.ghost = { type, x: tx, y: ty, ok });
    g.type = type;
    g.x = Math.floor(tx);
    g.y = Math.floor(ty);
    g.ok = ok;
  }

  /** EyeSink: monster eye positions (device px) for the glow over the night layer. */
  add(x: number, y: number, r: number, rgb: string): void {
    let e = this.eyes[this.nEyes];
    if (!e) {
      e = { x: 0, y: 0, r: 0, rgb: '' };
      this.eyes.push(e);
    }
    e.x = x;
    e.y = y;
    e.r = r;
    e.rgb = rgb;
    this.nEyes++;
  }

  private pushBox(kind: Picked['kind'], id: string, x0: number, y0: number, x1: number, y1: number): void {
    let b = this.boxes[this.nBoxes];
    if (!b) {
      b = { x0: 0, y0: 0, x1: 0, y1: 0, kind, id };
      this.boxes.push(b);
    }
    const d = this.dpr;
    b.x0 = x0 / d;
    b.y0 = y0 / d;
    b.x1 = x1 / d;
    b.y1 = y1 / d;
    b.kind = kind;
    b.id = id;
    this.nBoxes++;
  }

  private push(key: number, k: number, ref: Item['ref'], i = 0, f = 0): void {
    let it = this.pool[this.nItems];
    if (!it) {
      it = { key: 0, k: 0, ref: null, i: 0, f: 0 };
      this.pool.push(it);
    }
    it.key = key;
    it.k = k;
    it.ref = ref;
    it.i = i;
    it.f = f;
    this.nItems++;
  }

  /** Ground matrix: draw in world tile units on the ground plane. */
  private ground(lift = 0): void {
    this.ctx.setTransform(...isoMatrix(this.s, this.ox, this.oy - lift * ISO_LIFT * this.s));
  }

  /** Alpha for a tall thing with screen box (device px) and depth key: see-through when it hides the own player. */
  private seeThrough(key: number, x0: number, y0: number, x1: number, y1: number): number {
    const b = this.selfBox;
    if (key <= this.selfKey + 0.05) return 1;
    return x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0 ? SEE_THROUGH : 1;
  }

  draw(sc: Scene, now: number): void {
    const ctx = this.ctx;
    const world = this.world;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = this.dungeon ? '#0a080d' : '#28568a';
    ctx.fillRect(0, 0, W, H);
    const { tx0, ty0, tx1, ty1 } = this;
    this.nBoxes = 0;
    this.nEyes = 0;

    // 1. Ground.
    this.terrain.draw(ctx, this.view, tx0, ty0, tx1, ty1);
    this.ground();
    this.terrain.drawShimmer(ctx, tx0, ty0, tx1, ty1, now);

    // 2. Ground decorations (dungeon gates over the burnt nest they opened on).
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'nest') {
        if (this.visible(lm.x + 0.5, lm.y + 0.5, NEST_RADIUS + 1)) this.drawNest(lm);
      } else if (lm.kind === 'boss_lair' && this.visible(lm.x + 0.5, lm.y + 0.5, 4)) this.drawLair(lm, now);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'dungeon' && this.visible(lm.x + 0.5, lm.y + 0.5, 3)) this.drawVortex(lm.x + 0.5, lm.y + 0.5, 1.1, GATE_RGB, lm.active, now, hashString(lm.id));
    }
    const dg = sc.dungeon;
    if (dg) {
      if (dg.stairs && this.visible(dg.stairs.x + 0.5, dg.stairs.y + 0.5, 3)) {
        this.ground();
        this.drawStairs(dg.stairs.x, dg.stairs.y, dg.cleared, now);
      }
      if (this.visible(dg.exit.x + 0.5, dg.exit.y + 0.5, 3)) this.drawVortex(dg.exit.x + 0.5, dg.exit.y + 0.5, 0.95, EXIT_RGB, true, now, 7);
    }
    this.ground();
    const early = !dg && sc.time.day <= EARLY_DAYS && !!sc.home;
    if (early) this.drawSafeZone(sc.home!, now, 1);

    // Collect the upright things (flat legacy buildings are drawn right away).
    this.nItems = 0;
    this.damagedNodes.length = 0;
    this.damagedBuildings.length = 0;
    const walls = this.walls;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * world.w + tx;
        if (walls && walls.raised[i]) {
          if (this.visible(tx + 0.5, ty + 0.5, 1.5)) this.push(tx + ty + 1, K_WALL, null, i);
          continue;
        }
        const b = world.buildingGrid[i];
        if (b && b.type !== 'core' && this.visible(tx + 0.5, ty + 0.5, 2)) {
          if (b.hp < b.maxHp) this.damagedBuildings.push(b);
          if (GROUND[b.type]) {
            const sp = buildingSprite(b.type);
            ctx.drawImage(sp.c, b.x + sp.ox, b.y + sp.oy, sp.w, sp.h);
          } else this.push(tx + ty + 1, K_BUILDING, b);
        }
        const n = world.nodeGrid[i];
        if (n && this.visible(tx + 0.5, ty + 0.5, 2)) {
          if (n.hp < n.maxHp) this.damagedNodes.push(n);
          this.push(tx + ty + 1, K_NODE, n);
        }
      }
    }
    for (const h of world.cores.values()) {
      // Houses (cores) can be big: tested by their own screen box.
      this.houseBox(h);
      const hb = this.hb;
      if (hb.x1 > 0 && hb.x0 < W && hb.y1 > 0 && hb.y0 < H) this.push(h.x + h.y + 1, K_BUILDING, h);
      this.pushFence(h);
    }
    const self = sc.self;
    this.selfKey = self.x + self.y;
    {
      const fx = this.dx(self.x, self.y);
      const fy = this.dy(self.x, self.y);
      const b = this.selfBox;
      b.x0 = fx - 0.2 * this.s;
      b.x1 = fx + 0.2 * this.s;
      b.y0 = fy - PLAYER_TOP * ISO_LIFT * this.s;
      b.y1 = fy - 0.15 * this.s;
    }
    if (this.visible(self.x, self.y, 2)) this.push(self.x + self.y, K_PLAYER, self, 1);
    for (const p of sc.players.values()) if (this.visible(p.x, p.y, 2)) this.push(p.x + p.y, K_PLAYER, p);
    for (const m of sc.monsters.values()) {
      if (this.visible(m.x, m.y, 3)) this.push(m.x + m.y + (FLY_HEIGHT[m.state.kind] ? 0.6 : 0), K_MONSTER, m);
    }
    for (const d of sc.dying) {
      const e = (now - d.at) / 300;
      if (e < 1 && this.visible(d.m.x, d.m.y, 3)) this.push(d.m.x + d.m.y, K_DYING, d.m, 0, Math.max(0, e));
    }
    for (const t of sc.treasures.visible.values()) if (this.visible(t.x + 0.5, t.y + 0.5, 2)) this.push(t.x + t.y + 0.9, K_TREASURE, t);

    // Soft shadows under characters.
    this.ground();
    for (let i = 0; i < this.nItems; i++) {
      const it = this.pool[i];
      if (it.k === K_PLAYER) this.shadow((it.ref as PlayerView).x, (it.ref as PlayerView).y, 0.3, (it.ref as PlayerView).state.dead ? 0.12 : 0.22);
      else if (it.k === K_MONSTER) {
        const m = it.ref as MonsterView;
        const fly = FLY_HEIGHT[m.state.kind];
        this.shadow(m.x, m.y, Math.max(0.25, monsterRadius(m.state.kind)) * (fly ? 0.7 : 1.05), fly ? 0.14 : 0.24);
      }
    }

    // 3–7. Upright things, back to front.
    const order = this.order;
    order.length = this.nItems;
    for (let i = 0; i < this.nItems; i++) order[i] = this.pool[i];
    order.sort(byKey);
    this.figures.setEyes(this);
    propsFrame();
    for (let i = 0; i < order.length; i++) {
      const it = order[i];
      switch (it.k) {
        case K_NODE:
          this.drawNode(sc, it.ref as NodeState, it.key, now);
          break;
        case K_BUILDING:
          this.drawBuilding(sc, it.ref as BuildingState, it.key, now);
          break;
        case K_PLAYER:
          this.drawFigure(it.ref as PlayerView, it.i === 1, now);
          break;
        case K_MONSTER:
          this.drawMonsterFig(it.ref as MonsterView, -1, now);
          break;
        case K_DYING:
          this.drawMonsterFig(it.ref as MonsterView, it.f, now);
          break;
        case K_FENCE:
          this.drawFenceSegment(it.ref as FenceGeom, it.i, it.f === 1);
          break;
        case K_TREASURE:
          this.drawTreasureItem(sc, it.ref as TreasureState, now);
          break;
        case K_WALL:
          this.drawWall(it.i, it.key);
          break;
      }
    }
    for (let i = 0; i < order.length; i++) order[i].ref = null;
    ctx.globalAlpha = 1;

    // Night (a dungeon floor is always dark: only players and portals light it).
    const dark = dg ? DUNGEON_DARK : darkness(sc.time.t, sc.dayFraction);
    if (dark > 0.01) {
      this.collectLights(sc, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.lights.length = this.nLights;
      this.lighting.render(ctx, dg ? dark : dark * 0.9, this.lights, this.dpr, !dg && sc.time.bloodMoon, !!dg, LIGHT_SQUASH);
    }
    // Night fog: outside every fence at night (eyes, hover and labels below stay on top of it).
    if (sc.fog > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.drawFog(sc.fog, now);
    }

    // Weather (open world only), over the night so rain and fog stay readable.
    if (!dg) this.weatherFx.draw(ctx, sc.time.weather, W, H, now, dark, this.dpr, this.ox, this.oy);

    // World-space flat overlays (stay readable at night).
    this.ground();
    if (dark > 0.05 && !dg) {
      this.drawNestGlow(sc, now, dark);
      if (early) this.drawSafeZone(sc.home!, now, 0.55 * dark);
    }
    this.drawBowRange(sc);
    this.drawInteraction(sc, now);
    sc.fx.drawWorld(ctx, now);
    if (this.ghost) this.drawGhost(this.ghost);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (dark > 0.25) this.drawEyeGlow(dark);

    // Screen space (CSS px).
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    sc.treasures.drawGlints(ctx, this, now, dark);
    sc.fx.draw(ctx, this.projectFn, now);
    this.drawLabels(sc, now);
    this.drawStructMarks(sc, now);
    this.drawCompass(sc);
  }

  private shadow(x: number, y: number, r: number, a: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(0,0,0,${(a * 0.55).toFixed(3)})`;
    circle(ctx, x, y, r * 1.25);
    ctx.fill();
    ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
    circle(ctx, x, y, r * 0.85);
    ctx.fill();
  }

  // ---------------------------------------------------------------- world objects

  private wobble(sc: Scene, id: string, now: number): number {
    const t = sc.hitAt.get(id);
    if (t === undefined) return 0;
    const e = now - t;
    if (e < 0 || e > 250) return 0;
    return Math.sin(e * 0.08) * 0.07 * (1 - e / 250);
  }

  /** A sprite standing at device px (ax, ay): sprite tile coords with the foot at (0.5, foot); u = device px per tile. */
  private billboard(sp: Sprite, ax: number, ay: number, u: number, foot: number, alpha: number): void {
    const ctx = this.ctx;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, ax + (sp.ox - 0.5) * u, ay + (sp.oy - foot) * u, sp.w * u, sp.h * u);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  private drawNode(sc: Scene, n: NodeState, key: number, now: number): void {
    if (isPixelNode(n.kind)) {
      this.drawPixelNode(sc, n, now);
      return;
    }
    const sp = nodeSprite(n.kind, this.world.hash[n.y * this.world.w + n.x]);
    const u = UPRIGHT_SCALE * this.s;
    const ax = this.dx(n.x + 0.5, n.y + 0.5) + this.wobble(sc, n.id, now) * u;
    const ay = this.dy(n.x + 0.5, n.y + 0.5);
    const foot = NODE_FOOT[n.kind] ?? 0.8;
    const x0 = ax + (sp.ox - 0.5) * u;
    const y0 = ay + (sp.oy - foot) * u;
    const x1 = x0 + sp.w * u;
    const y1 = y0 + sp.h * u;
    const alpha = n.kind === 'tree' ? this.seeThrough(key, x0 + 0.2 * u, y0, x1 - 0.2 * u, y1 - 0.3 * u) : 1;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.billboard(sp, ax, ay, u, foot, alpha);
    // pick box: the visible body (not the empty sprite margins)
    this.pushBox('node', n.id, x0 + 0.12 * u, y0 + 0.05 * u, x1 - 0.12 * u, ay + 0.1 * u);
  }

  private drawBuilding(sc: Scene, b: BuildingState, key: number, now: number): void {
    const ctx = this.ctx;
    const wob = this.wobble(sc, b.id, now);
    if (b.type === 'core') {
      this.drawHouse(sc, b, key, wob, now);
      return;
    }
    if (isPixelProp(b.type)) {
      this.drawProp(b, key, wob, now);
      return;
    }
    const sp = buildingSprite(b.type);
    const u = UPRIGHT_SCALE * this.s;
    const foot = BUILDING_FOOT[b.type] ?? 1;
    const ax = this.dx(b.x + 0.5, b.y + 0.5) + wob * u;
    const ay = this.dy(b.x + 0.5, b.y + 0.5);
    const x0 = ax + (sp.ox - 0.5) * u;
    const y0 = ay + (sp.oy - foot) * u;
    const alpha = b.type === 'tower' ? this.seeThrough(key, x0, y0, x0 + sp.w * u, y0 + sp.h * u) : 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.billboard(sp, ax, ay, u, foot, alpha);
    this.pushBox('building', b.id, x0, y0, x0 + sp.w * u, ay + 0.1 * u);
    const seed = b.x * 12.9898 + b.y * 78.233;
    if (b.type === 'campfire' || b.type === 'torch' || b.type === 'tower') {
      if (alpha !== 1) ctx.globalAlpha = alpha;
      ctx.setTransform(u, 0, 0, u, ax, ay);
      if (b.type === 'campfire') drawFlame(ctx, 0, 0.64 - foot, 0.44, now, seed);
      else if (b.type === 'torch') drawFlame(ctx, 0, -0.13 - foot, 0.27, now, seed);
      else drawFlame(ctx, 0, -1.06 - foot, 0.16, now, seed);
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  // ---------------------------------------------------------------- survival structures and nodes (pixel props)

  /** Device px of model point (f, r, u) of a prop whose foot is at (ax, ay); into this.pt. */
  private readonly pt = { x: 0, y: 0 };
  private propPt(ax: number, ay: number, f: number, r: number, u: number): void {
    this.pt.x = ax + ((f - r) * ISO_W * this.s) / 2;
    this.pt.y = ay + ((f + r) * ISO_H * this.s) / 2 - u * PROP_K * ISO_LIFT * this.s;
  }

  /** A pixel sprite with its foot at device px (ax, ay); returns its box in this.hb. */
  private blitPixel(sp: PixelSprite, ax: number, ay: number, alpha: number): void {
    const d = this.s * VIEW_PER_PX;
    const x = Math.round(ax - sp.ox * d);
    const y = Math.round(ay - sp.oy * d);
    const w = Math.round(sp.w * d);
    const h = Math.round(sp.h * d);
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, x, y, w, h);
    if (alpha !== 1) ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    const hb = this.hb;
    hb.x0 = x;
    hb.y0 = y;
    hb.x1 = x + w;
    hb.y1 = y + h;
    // emissive points (embers, lamps) glow over the night layer
    const g = sp.glow;
    for (let i = 0, j = 0; i < g.length; i += 3, j++) this.add(x + g[i] * d, y + g[i + 1] * d, Math.max(1, g[i + 2] * d * 0.35), sp.glowRgb[j]);
  }

  private drawProp(b: BuildingState, key: number, wob: number, now: number): void {
    const L = propLook(b);
    const sp = structureSprite(b.type, L, this.propLast.get(b) ?? null);
    if (!sp) return;
    this.propLast.set(b, sp);
    const s = this.s;
    const ax = this.dx(b.x + 0.5, b.y + 0.5) + wob * UPRIGHT_SCALE * s;
    const ay = this.dy(b.x + 0.5, b.y + 0.5);
    const d = s * VIEW_PER_PX;
    // taller props turn see-through when they hide the own player
    const tall = sp.oy * d > 0.55 * s;
    const x0 = ax - sp.ox * d;
    const y0 = ay - sp.oy * d;
    const alpha = tall ? this.seeThrough(key, x0, y0, x0 + sp.w * d, ay - 0.15 * s) : 1;
    this.blitPixel(sp, ax, ay, alpha);
    const hb = this.hb;
    this.pushBox('building', b.id, hb.x0, hb.y0, hb.x1, Math.max(hb.y1, ay + 0.1 * s));
    this.propFx(b, L, ax, ay, alpha, now);
  }

  /** Live bits on top of a prop: flames, sparks, steam, drips, bubbles. */
  private propFx(b: BuildingState, L: ReturnType<typeof propLook>, ax: number, ay: number, alpha: number, now: number): void {
    const ctx = this.ctx;
    const s = this.s;
    const u = UPRIGHT_SCALE * s;
    const k = Math.max(1, Math.round(s * VIEW_PER_PX));
    const seed = b.x * 12.9898 + b.y * 78.233;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    switch (b.type) {
      case 'campfire':
        if (L.lit) {
          ctx.setTransform(u, 0, 0, u, ax, ay);
          drawFlame(ctx, 0, -0.05, L.inN > 0 ? 0.36 : 0.46, now, seed);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          this.sparks(ax, ay - 0.25 * s, now, seed, k, 4);
        }
        break;
      case 'boiling_pot':
        if (L.lit) {
          ctx.setTransform(u, 0, 0, u, ax, ay);
          drawFlame(ctx, -0.07, -0.02, 0.2, now, seed);
          drawFlame(ctx, 0.08, -0.01, 0.17, now, seed + 2);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        if (L.busy) {
          this.propPt(ax, ay, 0, 0, 0.6);
          this.steam(this.pt.x, this.pt.y, now, seed, k);
        }
        break;
      case 'water_filter':
        if (L.busy || L.inN > 0) this.drip(ax, ay, 0, 0, 0.6, 0.24, now, seed, k);
        break;
      case 'charcoal_filter':
        if (L.busy || L.inN > 0) this.drip(ax, ay, 0.29, 0.29, 0.27, 0.2, now, seed, k);
        break;
      case 'purifier':
        if (L.busy) {
          ctx.fillStyle = 'rgba(190,250,255,0.9)';
          for (let i = 0; i < 4; i++) {
            const e = (now * 0.0006 + i / 4 + seed) % 1;
            this.propPt(ax, ay, -0.08 + Math.sin(i * 2.3) * 0.1, -0.08 + Math.cos(i * 1.7) * 0.1, 0.3 + e * 0.48);
            ctx.fillRect(Math.round(this.pt.x), Math.round(this.pt.y), k, k);
          }
        }
        break;
      case 'compost_bin':
        if (L.busy) {
          this.propPt(ax, ay, 0, 0, 0.5);
          ctx.fillStyle = 'rgba(30,30,30,0.85)';
          for (let i = 0; i < 2; i++) {
            const a = now * 0.004 * (i ? 1.3 : 1) + i * 3 + seed;
            ctx.fillRect(Math.round(this.pt.x + Math.cos(a) * 0.18 * s), Math.round(this.pt.y - 0.12 * s + Math.sin(a * 1.7) * 0.06 * s), k, k);
          }
        }
        break;
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  private sparks(x: number, y: number, now: number, seed: number, k: number, n: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const e = (now * 0.0008 + i / n + (seed % 1)) % 1;
      const sx = x + Math.sin(i * 2.7 + seed + e * 3) * 0.12 * this.s;
      const sy = y - e * 0.5 * this.s;
      ctx.fillStyle = e < 0.5 ? 'rgba(255,220,120,0.95)' : `rgba(255,120,40,${(1.6 * (1 - e)).toFixed(3)})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), k, k);
    }
  }

  private steam(x: number, y: number, now: number, seed: number, k: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < 4; i++) {
      const e = (now * 0.0005 + i / 4 + (seed % 1)) % 1;
      const r = (2 + 5 * e) * k;
      ctx.fillStyle = `rgba(240,244,250,${(0.5 * (1 - e)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x + Math.sin(e * 5 + i) * 0.08 * this.s, y - e * 0.55 * this.s, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** A falling water drop from model height u0 to u1 at (f, r). */
  private drip(ax: number, ay: number, f: number, r: number, u0: number, u1: number, now: number, seed: number, k: number): void {
    const e = (now * 0.0016 + (seed % 1)) % 1;
    this.propPt(ax, ay, f, r, u0 + (u1 - u0) * e * e);
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(150,210,255,0.95)';
    ctx.fillRect(Math.round(this.pt.x - k / 2), Math.round(this.pt.y), k, 2 * k);
  }

  private drawPixelNode(sc: Scene, n: NodeState, now: number): void {
    const sp = pixelNodeSprite(n, this.world.hash[n.y * this.world.w + n.x]);
    const ax = this.dx(n.x + 0.5, n.y + 0.5) + this.wobble(sc, n.id, now) * UPRIGHT_SCALE * this.s;
    const ay = this.dy(n.x + 0.5, n.y + 0.5);
    this.blitPixel(sp, ax, ay, 1);
    const hb = this.hb;
    // small nodes: a pick box at least half a tile wide
    const pad = Math.max(0, 0.22 * this.s - (hb.x1 - hb.x0) / 2);
    this.pushBox('node', n.id, hb.x0 - pad, Math.min(hb.y0, ay - 0.3 * this.s), hb.x1 + pad, ay + 0.12 * this.s);
  }

  /** Placement ghost (ground matrix on entry). */
  private drawGhost(g: { type: BuildingType; x: number; y: number; ok: boolean }): void {
    const ctx = this.ctx;
    this.ground();
    ctx.fillStyle = g.ok ? 'rgba(90,235,120,0.3)' : 'rgba(255,70,60,0.32)';
    ctx.fillRect(g.x, g.y, 1, 1);
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = g.ok ? 'rgba(140,255,160,0.95)' : 'rgba(255,120,110,0.95)';
    ctx.strokeRect(g.x + 0.03, g.y + 0.03, 0.94, 0.94);
    const ax = this.dx(g.x + 0.5, g.y + 0.5);
    const ay = this.dy(g.x + 0.5, g.y + 0.5);
    const sp = isPixelProp(g.type) ? structureIdle(g.type) : null;
    if (sp) {
      this.blitPixel(sp, ax, ay, 0.6);
      const hb = this.hb;
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.35;
      ctx.drawImage(tintOf(sp, g.ok ? '#5aff7a' : '#ff3a2a'), hb.x0, hb.y0, hb.x1 - hb.x0, hb.y1 - hb.y0);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = true;
    } else {
      const bs = buildingSprite(g.type);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.billboard(bs, ax, ay, UPRIGHT_SCALE * this.s, BUILDING_FOOT[g.type] ?? 1, 0.6);
    }
    this.ground();
  }

  /**
   * Screen space (CSS px): what a nearby structure has ready to take (bobbing item icon and count), and ripe crops.
   */
  private drawStructMarks(sc: Scene, now: number): void {
    const self = sc.self;
    const ctx = this.ctx;
    for (const b of this.world.buildings.values()) {
      const p = b.proc;
      if (!p || !isPixelProp(b.type)) continue;
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;
      if ((cx - self.x) ** 2 + (cy - self.y) ** 2 > 100 || !this.visible(cx, cy, 1)) continue;
      let item: ItemId | null = null;
      let qty = 0;
      if (b.type === 'farm_plot') {
        if (p.crop && (p.grow ?? 0) >= 1) item = (CROP_OUT.get(p.crop) ?? null) as ItemId | null;
      } else if (p.out && p.out.qty > 0) {
        item = p.out.item;
        qty = p.out.qty;
      }
      if (!item) continue;
      const top = this.buildingTop(b);
      const [px, py0] = this.project(cx, cy, top + 0.15);
      const py = py0 - 3 - Math.abs(Math.sin(now * 0.004 + b.x)) * 3;
      const sz = Math.max(14, Math.min(26, (this.s / this.dpr) * 0.3));
      const ic = itemIcon(item);
      // bubble
      ctx.fillStyle = 'rgba(20,16,28,0.7)';
      ctx.beginPath();
      ctx.arc(px, py, sz * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = b.type === 'farm_plot' ? 'rgba(160,255,120,0.9)' : 'rgba(255,230,140,0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (ic) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(ic, Math.round(px - sz / 2), Math.round(py - sz / 2), Math.round(sz), Math.round(sz));
        ctx.imageSmoothingEnabled = true;
      } else drawEmoji(ctx, ITEMS[item]?.icon ?? '❔', px, py, sz);
      if (qty > 1) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        this.label(`×${qty}`, px + sz * 0.55, py + sz * 0.45, '#fff', 10, 700);
      }
      if (b.type === 'farm_plot') {
        const sg = ICON.sparkleGold();
        const a = 0.5 + 0.5 * Math.sin(now * 0.006 + b.y);
        ctx.globalAlpha = a;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sg, Math.round(px + sz * 0.45), Math.round(py - sz * 0.8), 10, 10);
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = 1;
      }
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  }

  /** House sprite box into this.hb (device px), plus its scale u (device px per sprite tile) and foot (ax, ay). */
  private houseBox(b: BuildingState): void {
    const level = b.level ?? 1;
    const sp = buildingSprite('core', level);
    const u = UPRIGHT_SCALE * this.s * HOUSE_SCALE[houseTier(level)] * HOUSE_ISO;
    const ax = this.dx(b.x + 0.5, b.y + 0.5);
    const ay = this.dy(b.x + 0.5, b.y + 0.5);
    const hb = this.hb;
    hb.u = u;
    hb.ax = ax;
    hb.ay = ay;
    hb.x0 = ax + (sp.ox - 0.5) * u;
    hb.y0 = ay + (sp.oy - 1) * u;
    hb.x1 = hb.x0 + sp.w * u;
    hb.y1 = hb.y0 + sp.h * u;
  }

  /** Height of a house's top above the ground, tiles. */
  private houseTop(b: BuildingState): number {
    const level = b.level ?? 1;
    const sp = buildingSprite('core', level);
    return (1 - sp.oy) * HOUSE_SCALE[houseTier(level)] * HOUSE_ISO;
  }

  /** The house whose sprite covers world point (x, y) on screen, if any (hover / right click). */
  houseAt(x: number, y: number): BuildingState | null {
    const px = this.dx(x, y);
    const py = this.dy(x, y);
    for (const b of this.world.cores.values()) {
      this.houseBox(b);
      const hb = this.hb;
      const inset = (hb.x1 - hb.x0) * 0.08;
      if (px >= hb.x0 + inset && px <= hb.x1 - inset && py >= hb.y0 + (hb.y1 - hb.y0) * 0.12 && py <= hb.ay + 0.25 * hb.u) return b;
    }
    return null;
  }

  private drawHouse(sc: Scene, b: BuildingState, key: number, wob: number, now: number): void {
    const ctx = this.ctx;
    const level = b.level ?? 1;
    const tier = houseTier(level);
    const sp = buildingSprite('core', level);
    this.houseBox(b);
    const { x0, y0, x1, y1, u, ax, ay } = this.hb;
    const alpha = this.seeThrough(key, x0 + (x1 - x0) * 0.1, y0, x1 - (x1 - x0) * 0.1, y1 - 0.25 * u);
    this.pushBox('building', b.id, x0, y0 + (y1 - y0) * 0.1, x1, ay + 0.15 * u);
    ctx.globalAlpha = alpha;
    ctx.setTransform(u, 0, 0, u, ax + wob * u, ay);
    ctx.drawImage(sp.c, sp.ox - 0.5, sp.oy - 1, sp.w, sp.h);
    const seed = b.x * 12.9898 + b.y * 78.233;
    if (tier === 5) this.drawFlag(0, -2.13, now, seed);
    const turret = coreLevelDef(level).turret;
    if (turret) {
      const tx = tier === 5 ? -0.42 : 0;
      const ty = tier === 5 ? sp.oy - 1 + 0.62 : sp.oy - 1 + 0.1;
      const k = HOUSE_SCALE[tier];
      this.drawTurret(sc, b, tx, ty, (0.9 * Math.min(1.25, k)) / (k * HOUSE_ISO), ax + tx * u, ay + ty * u, now, seed);
    }
    if (b.hp <= 0) {
      // Broken fence: smoke over the house.
      for (let i = 0; i < 3; i++) {
        const t = ((now * 0.0004 + i / 3 + seed) % 1 + 1) % 1;
        ctx.fillStyle = `rgba(60,55,55,${(0.35 * (1 - t)).toFixed(3)})`;
        circle(ctx, Math.sin(t * 6 + i) * 0.15, sp.oy - 1 + 0.3 - t * 1.2, 0.14 + t * 0.25);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /**
   * House turret (level 4+): a small stone platform with a crossbow that tracks the nearest monster in range.
   * (x, y): position in the house's local sprite units (current transform); (dx, dy): the same point in device px.
   */
  private drawTurret(sc: Scene, b: BuildingState, x: number, y: number, size: number, dx: number, dy: number, now: number, seed: number): void {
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
        aim = Math.atan2(this.dy(m.x, m.y, 0.6) - dy, this.dx(m.x, m.y) - dx);
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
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

  private drawFigure(p: PlayerView, own: boolean, now: number): void {
    const ctx = this.ctx;
    const ax = this.dx(p.x, p.y);
    const ay = this.dy(p.x, p.y);
    const s = this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (p.state.fish && !p.state.dead) this.bobberTarget(p);
    else this.bob.ok = false;
    this.figures.drawPlayer(ctx, p, now, ax, ay, s, this.bob);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!own) this.pushBox('player', p.id, ax - 0.3 * s, ay - PLAYER_TOP * ISO_LIFT * s, ax + 0.3 * s, ay + 0.1 * s);
  }

  /** Fishing: where the bobber lands, the nearest lake tile within 3 tiles (world offset from the player). */
  private readonly bob = { ok: false, x: 0, y: 0 };
  private bobberTarget(p: PlayerView): void {
    const w = this.world;
    const tx0 = Math.floor(p.x);
    const ty0 = Math.floor(p.y);
    let best = 1e9;
    this.bob.ok = false;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = tx0 + dx;
        const ty = ty0 + dy;
        if (!w.inBounds(tx, ty) || w.terrain[ty * w.w + tx] !== 1) continue;
        const ox = tx + 0.5 - p.x;
        const oy = ty + 0.5 - p.y;
        const d = ox * ox + oy * oy;
        if (d < best) {
          best = d;
          this.bob.x = ox;
          this.bob.y = oy;
          this.bob.ok = true;
        }
      }
    }
    if (this.bob.ok) {
      // a little past the shore, at least 1.2 tiles out
      const len = Math.hypot(this.bob.x, this.bob.y) || 1;
      const k = Math.max(1.2, len + 0.6) / len;
      this.bob.x *= k;
      this.bob.y *= k;
    }
  }

  private drawMonsterFig(m: MonsterView, dying: number, now: number): void {
    const ctx = this.ctx;
    const ax = this.dx(m.x, m.y);
    const ay = this.dy(m.x, m.y);
    const s = this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.figures.drawMonster(ctx, m, now, dying, ax, ay, s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (dying < 0 && !m.state.hide) {
      const kind = m.state.kind;
      const ts = tierScale(m.state.tier);
      const hw = MONSTER_HALF_W[kind] * 0.75 * ts * s;
      const lift = (FLY_HEIGHT[kind] ?? 0) * 0.4;
      this.pushBox('monster', m.id, ax - hw, ay - (monsterTop(kind, m.state.tier) + lift) * ISO_LIFT * s, ax + hw, ay + 0.12 * s);
    }
  }

  private drawTreasureItem(sc: Scene, t: TreasureState, now: number): void {
    const u = UPRIGHT_SCALE * this.s;
    const ax = this.dx(t.x + 0.5, t.y + 0.5);
    const ay = this.dy(t.x + 0.5, t.y + 0.5);
    drawTreasure(this.ctx, t, now, sc.treasures.isOpening(t.id), ax, ay, u);
    this.pushBox('treasure', t.id, ax + CHEST_BOX.x * u, ay + CHEST_BOX.y * u, ax + (CHEST_BOX.x + CHEST_BOX.w) * u, ay + (CHEST_BOX.y + CHEST_BOX.h) * u);
  }

  /** A raised dungeon wall block (tile index i). */
  private drawWall(i: number, key: number): void {
    const walls = this.walls!;
    const tx = i % this.world.w;
    const ty = (i - tx) / this.world.w;
    const s = this.s;
    const x0 = this.dx(tx, ty + 1);
    const x1 = this.dx(tx + 1, ty);
    const y0 = this.dy(tx, ty, WALL_H);
    const y1 = this.dy(tx + 1, ty + 1);
    const a = this.seeThrough(key, x0, y0, x1, y1 - 0.2 * s);
    const ctx = this.ctx;
    if (a !== 1) ctx.globalAlpha = 0.5;
    walls.draw(ctx, s, this.ox, this.oy, tx, ty);
    if (a !== 1) ctx.globalAlpha = 1;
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

  private pushFence(h: BuildingState): void {
    const R = fenceRadius(h.level ?? 1);
    if (!this.visible(h.x + 0.5, h.y + 0.5, R + 1)) return;
    const f = this.fenceFor(h);
    const broken = h.hp <= 0 ? 1 : 0;
    const n = f.posts.length;
    for (let i = 0; i < n; i++) {
      const p = f.posts[i];
      const q = f.posts[(i + 1) % n];
      if (!this.visible((p.x + q.x) / 2, (p.y + q.y) / 2, 1)) continue;
      this.push((p.x + q.x + p.y + q.y) / 2 + 0.02, K_FENCE, f, i, broken);
    }
  }

  /** One fence segment: rails from post i to post i+1 (device px), then post i standing upright. */
  private drawFenceSegment(f: FenceGeom, i: number, broken: boolean): void {
    const ctx = this.ctx;
    const n = f.posts.length;
    const p = f.posts[i];
    const q = f.posts[(i + 1) % n];
    const u = UPRIGHT_SCALE * this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'round';
    if (!(broken && p.gap)) {
      const sag = broken ? 0.1 : 0;
      for (const hh of [0.17, 0.37]) {
        const x0 = this.dx(p.x, p.y);
        const y0 = this.dy(p.x, p.y, hh);
        const x1 = this.dx(q.x, q.y);
        const y1 = this.dy(q.x, q.y, hh - sag);
        ctx.strokeStyle = broken ? '#6a3a2c' : '#7a5530';
        ctx.lineWidth = 0.075 * u;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.strokeStyle = broken ? 'rgba(255,140,120,0.25)' : 'rgba(255,225,170,0.3)';
        ctx.lineWidth = 0.025 * u;
        ctx.beginPath();
        ctx.moveTo(x0, y0 - 0.02 * u);
        ctx.lineTo(x1, y1 - 0.02 * u);
        ctx.stroke();
      }
    }
    const ax = this.dx(p.x, p.y);
    const ay = this.dy(p.x, p.y);
    if (broken && p.fallen !== null) {
      // a post lying on the ground (ground matrix)
      this.ground();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.fallen);
      ctx.fillStyle = '#6e3a2c';
      ctx.fillRect(-0.28, -0.05, 0.56, 0.1);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return;
    }
    ctx.setTransform(u, 0, 0, u, ax, ay);
    ctx.rotate(broken ? p.lean : p.lean * 0.12);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ellipse(ctx, 0.02, 0.01, 0.12, 0.05);
    ctx.fill();
    ctx.fillStyle = broken ? '#7c4232' : '#916b3f';
    ctx.beginPath();
    ctx.moveTo(-0.065, 0);
    ctx.lineTo(-0.065, -POST_H);
    ctx.lineTo(0, -POST_H - 0.09);
    ctx.lineTo(0.065, -POST_H);
    ctx.lineTo(0.065, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.025;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,180,0.18)';
    ctx.fillRect(-0.065, -POST_H, 0.04, POST_H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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
    this.ground();
    if (!lm.active) ctx.globalAlpha = 0.6;
    ctx.drawImage(lm.active ? this.nestImage(lm) : this.burntNestImage(lm), lm.x + 0.5 - size / 2, lm.y + 0.5 - size / 2, size, size);
    if (!lm.active) ctx.globalAlpha = 1;
  }

  /** Red pulsing glow over standing nests at night (drawn after the darkness layer); stronger while its boss is out. */
  private drawNestGlow(sc: Scene, now: number, dark: number): void {
    const ctx = this.ctx;
    for (const lm of sc.landmarks.values()) {
      if (lm.kind !== 'nest' || !lm.active || !this.visible(lm.x + 0.5, lm.y + 0.5, NEST_RADIUS + 1)) continue;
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

  /** Days 1..EARLY_DAYS: dashed red circle (an ellipse on the iso ground) where monster territory starts. */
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
    ctx.lineWidth = 0.12;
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

  /** Upright standing stone at device px (ax, ay), u device px per tile; rune = rgba colour of its glowing rune. */
  private standingStone(ax: number, ay: number, u: number, fill: string, w: number, h: number, rune: string | null): void {
    const ctx = this.ctx;
    ctx.setTransform(u, 0, 0, u, ax, ay);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ellipse(ctx, 0.03, 0.01, w * 0.75, w * 0.32);
    ctx.fill();
    ctx.fillStyle = fill;
    rrect(ctx, -w / 2, -h, w, h + 0.02, Math.min(0.08, w * 0.3));
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.025;
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,210,235,0.22)';
    ctx.fillRect(-w / 2 + 0.02, -h + 0.02, w * 0.3, h - 0.04);
    if (rune) {
      ctx.fillStyle = rune;
      ctx.fillRect(-0.03, -h * 0.72, 0.06, h * 0.45);
    }
  }

  private drawLair(lm: Landmark, now: number): void {
    const ctx = this.ctx;
    const cx = lm.x + 0.5;
    const cy = lm.y + 0.5;
    this.ground();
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
    const u = UPRIGHT_SCALE * this.s;
    const rune = lm.active ? `rgba(255,200,90,${(0.5 + 0.5 * pulse).toFixed(3)})` : 'rgba(120,120,120,0.6)';
    // back pillars first (smaller x + y), then front ones
    for (const front of [false, true]) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const x = cx + Math.cos(a) * 2.75;
        const y = cy + Math.sin(a) * 2.75;
        if (x + y > cx + cy !== front) continue;
        this.standingStone(this.dx(x, y), this.dy(x, y), u, '#6e6658', 0.36, 0.75, rune);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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
    const u = UPRIGHT_SCALE * this.s;
    const n = 10;
    const stones = (front: boolean) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.2;
        const x = cx + Math.cos(a) * (R + 0.18);
        const y = cy + Math.sin(a) * (R + 0.18);
        if (x + y > cx + cy !== front) continue;
        const k = active ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i)) : 0.25;
        this.standingStone(this.dx(x, y), this.dy(x, y), u, i % 2 ? '#4a4452' : '#575060', 0.26, 0.36, i % 2 === 0 ? `rgba(${r},${g},${b},${k.toFixed(3)})` : null);
      }
    };
    ctx.save();
    if (!active) ctx.globalAlpha = 0.5;
    stones(false);
    this.ground();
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
    // A glow column rising from an active portal.
    if (active) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const px = this.dx(cx, cy);
      const py = this.dy(cx, cy);
      const hgt = 1.6 * ISO_LIFT * this.s;
      const wd = R * ISO_W * 0.7 * this.s;
      const col = ctx.createLinearGradient(0, py, 0, py - hgt);
      col.addColorStop(0, `rgba(${r},${g},${b},${(0.07 + 0.03 * pulse).toFixed(3)})`);
      col.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = col;
      // nested strips: brightest in the middle, fading out to the sides
      for (let i = 1; i <= 4; i++) {
        const w = (wd * i) / 4;
        ctx.fillRect(px - w, py - hgt * (1.15 - i * 0.1), w * 2, hgt * (1.15 - i * 0.1));
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    stones(true);
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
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

  /** Monster eyes glowing through the dark (positions recorded while drawing the figures; device px). */
  private drawEyeGlow(dark: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < this.nEyes; i++) {
      const e = this.eyes[i];
      ctx.fillStyle = `rgba(${e.rgb},${(0.3 * dark).toFixed(3)})`;
      circle(ctx, e.x, e.y, e.r * 2.4);
      ctx.fill();
      ctx.fillStyle = `rgba(${e.rgb},${dark.toFixed(3)})`;
      circle(ctx, e.x, e.y, e.r);
      ctx.fill();
    }
  }

  /** Adds a light: a pool of radius rTiles on the ground at (x, y) (an ellipse on screen). */
  private light(x: number, y: number, rTiles: number, warm: boolean, glow?: [number, number, number]): void {
    let l = this.lights[this.nLights];
    if (!l) {
      l = { x: 0, y: 0, r: 0, warm: false };
      this.lights[this.nLights] = l;
    }
    const [px, py] = this.project(x, y, 0.25);
    l.x = px;
    l.y = py;
    l.r = (rTiles * ISO_W * Math.SQRT1_2 * this.s * LIGHT_GROW) / this.dpr;
    l.warm = warm;
    l.glow = glow;
    this.nLights++;
  }

  private collectLights(sc: Scene, now: number): void {
    this.nLights = 0;
    const self = sc.self;
    const dg = sc.dungeon;
    if (dg) {
      // Underground: DUNGEON_LIGHT tiles around every player and both portals; nothing else gives light.
      const flick = 1 + 0.02 * Math.sin(now * 0.006);
      this.light(self.x, self.y, DUNGEON_LIGHT * flick, false);
      for (const p of sc.players.values()) {
        if (p.state.dead || !this.visible(p.x, p.y, DUNGEON_LIGHT)) continue;
        this.light(p.x, p.y, DUNGEON_LIGHT * flick, false);
      }
      const pulse = 1 + 0.05 * Math.sin(now * 0.003);
      if (this.visible(dg.exit.x + 0.5, dg.exit.y + 0.5, DUNGEON_LIGHT)) this.light(dg.exit.x + 0.5, dg.exit.y + 0.5, DUNGEON_LIGHT * pulse, false, EXIT_RGB);
      const st = dg.stairs;
      if (st && this.visible(st.x + 0.5, st.y + 0.5, DUNGEON_LIGHT)) {
        this.light(st.x + 0.5, st.y + 0.5, DUNGEON_LIGHT * (dg.cleared ? 1 : 0.6) * pulse, false, dg.cleared ? STAIRS_RGB : [130, 110, 160]);
      }
      return;
    }
    this.light(self.x, self.y, 3.5 * (1 + 0.015 * Math.sin(now * 0.004)), false);
    for (const p of sc.players.values()) {
      if (p.state.dead || !this.visible(p.x, p.y, 3)) continue;
      this.light(p.x, p.y, 2.5, false);
    }
    for (const b of this.world.buildings.values()) {
      // Houses light their whole yard: fence radius + 1.
      let radius = b.type === 'core' ? fenceRadius(b.level ?? 1) + 1 : BUILDINGS[b.type].light;
      // survival fires light only while burning (fuel left); the boiling pot's small fire too
      if (BUILDINGS[b.type].fire) radius = propLook(b).lit ? (radius ?? 2.2) : 0;
      if (!radius) continue;
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;
      if (!this.visible(cx, cy, radius)) continue;
      const seed = b.x * 1.7 + b.y * 3.1;
      const f = 1 + 0.04 * Math.sin(now * 0.011 + seed) + 0.02 * Math.sin(now * 0.027 + seed * 1.7);
      this.light(cx, cy, radius * f, b.type !== 'core' || (b.level ?? 1) < 4);
    }
    for (const lm of sc.landmarks.values()) {
      if (!lm.active || lm.kind === 'nest' || !this.visible(lm.x + 0.5, lm.y + 0.5, 4)) continue;
      if (lm.kind === 'dungeon') this.light(lm.x + 0.5, lm.y + 0.5, 3 * (1 + 0.06 * Math.sin(now * 0.003)), false, GATE_RGB);
      else this.light(lm.x + 0.5, lm.y + 0.5, 3, true);
    }
  }

  // ---------------------------------------------------------------- overlays

  /** Height of a building's top above the ground, tiles. */
  private buildingTop(b: BuildingState): number {
    if (b.type === 'core') return this.houseTop(b);
    if (isPixelProp(b.type)) {
      const ps = this.propLast.get(b);
      return ps ? (ps.oy * VIEW_PER_PX) / ISO_LIFT : 0.8;
    }
    const sp = buildingSprite(b.type);
    return (BUILDING_FOOT[b.type] ?? 1) - sp.oy;
  }

  /** Holding a ranged weapon (bow): faint dashed circle of its range around the own player (ground matrix). */
  private drawBowRange(sc: Scene): void {
    const p = sc.self;
    const ranged = p.state.dead ? null : rangedOf(p.state.held);
    if (!ranged) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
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

  /** Hover highlight on the ground (ground matrix): tile diamond, ring under a monster, ring around a house. */
  private drawInteraction(sc: Scene, now: number): void {
    const h = sc.hover;
    if (!h) return;
    const ctx = this.ctx;
    ctx.lineWidth = 0.06;
    ctx.strokeStyle = h.inRange ? 'rgba(255,255,255,0.9)' : 'rgba(255,150,150,0.6)';
    if (!h.inRange) ctx.setLineDash([0.15, 0.12]);
    if (h.kind === 'node') {
      rrect(ctx, h.node.x + 0.04, h.node.y + 0.04, 0.92, 0.92, 0.15);
      ctx.stroke();
    } else if (h.kind === 'monster') {
      circle(ctx, h.m.x, h.m.y, monsterRadius(h.m.state.kind) + 0.14);
      ctx.stroke();
    } else {
      const pulse = 0.6 + 0.4 * Math.sin(now * 0.008);
      if (h.inRange) ctx.strokeStyle = `rgba(255,225,130,${pulse.toFixed(3)})`;
      if (h.b.type === 'core') circle(ctx, h.b.x + 0.5, h.b.y + 0.5, 1.15 * HOUSE_SCALE[houseTier(h.b.level ?? 1)]);
      else rrect(ctx, h.b.x + 0.02, h.b.y + 0.02, 0.96, 0.96, 0.12);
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
    const [x, top] = this.project(p.x, p.y, p.state.dead || p.state.sleep ? 0.45 : PLAYER_TOP);
    const barY = top - 9;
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
    const [x, top] = this.project(b.x + 0.5, b.y + 0.5, this.houseTop(b));
    const y = top - 8;
    const broken = b.hp <= 0;
    const ratio = b.hp / Math.max(1, b.maxHp);
    const w = 56;
    this.bar(x - w / 2, y, w, ratio, broken ? '#e85040' : ratio > 0.35 ? '#6fa8dc' : '#e8a040');
    const text = broken ? `🛡 0/${b.maxHp} · Hàng rào vỡ!` : `🛡 ${Math.ceil(b.hp)}/${b.maxHp}`;
    this.label(text, x, y - 4, broken ? '#ff7a6a' : '#cfe4ff', 11, 700);
    const owner = own ? `🏠 Nhà của bạn · Cấp ${b.level ?? 1}` : `🏠 ${sc.nameOf(b.owner)} · Cấp ${b.level ?? 1}`;
    this.label(owner, x, y - 18, own ? '#ffe9a8' : sc.townId && b.town === sc.townId ? '#9be08a' : '#e8e0d0', 11, 600);
  }

  /** Monster name plate shown: bosses, elite / champion, hurt, hovered, or with statuses. */
  private plateShown(m: MonsterView, hovered: boolean): boolean {
    const def = MONSTERS[m.state.kind];
    if (!def) return false;
    if (def.nestBoss || def.dungeonBoss || def.boss) return true;
    return hovered || !!m.state.tier || m.state.hp < m.state.maxHp || !!(m.state.st && m.state.st.length);
  }

  /** A row of small status icons centered at (x, y) (CSS px). */
  private drawStatusIcons(st: StatusId[] | undefined, x: number, y: number): void {
    if (!st || !st.length) return;
    const ctx = this.ctx;
    const n = Math.min(6, st.length);
    const step = 15;
    let cx = x - ((n - 1) * step) / 2;
    for (let i = 0; i < n; i++) {
      const def = STATUSES[st[i]];
      if (!def) continue;
      ctx.fillStyle = 'rgba(10,8,14,0.72)';
      ctx.fillRect(cx - 7, y - 7, 14, 14);
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 6.5, y - 6.5, 13, 13);
      drawEmoji(ctx, def.icon, cx, y, 10);
      cx += step;
    }
  }

  private drawLabels(sc: Scene, now: number): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';

    for (const b of this.damagedBuildings) {
      if (b.type === 'core') continue;
      const [x, y] = this.project(b.x + 0.5, b.y + 0.5, this.buildingTop(b));
      this.bar(x - 14, y - 7, 28, b.hp / b.maxHp, '#d0a060');
    }
    for (const n of this.damagedNodes) {
      const [x, y] = this.project(n.x + 0.5, n.y + 0.5, NODE_TOP[n.kind]);
      this.bar(x - 14, y - 6, 28, n.hp / n.maxHp, '#9ad06a');
    }
    const hovered = sc.hover && sc.hover.kind === 'monster' ? sc.hover.m : null;
    for (const m of sc.monsters.values()) {
      const def = MONSTERS[m.state.kind];
      if (!def || !this.visible(m.x, m.y, 1) || m.state.hide) continue;
      const kind = m.state.kind;
      const [mx, top] = this.project(m.x, m.y, monsterTop(kind, m.state.tier) + (FLY_HEIGHT[kind] ?? 0) * 0.4);
      const y = top - 8;
      const lord = !!(def.nestBoss || def.dungeonBoss || def.boss);
      const plate = this.plateShown(m, hovered === m);
      // Attacking the own house: a bobbing red marker over its head (the compass points at it when off-screen).
      if (this.raidsHome(sc, m)) this.drawRaidMarker(mx, y - (plate ? (lord ? 30 : 26) : 0), now);
      if (!plate) continue;
      const ratio = m.state.hp / Math.max(1, m.state.maxHp);
      if (lord) {
        const w = 76;
        const color = def.dungeonBoss ? '#b060ff' : m.state.enraged ? '#ff2a1a' : '#e85040';
        this.bigBar(mx - w / 2, y, w, ratio, color);
        const ph = m.state.phase && m.state.phase > 1 ? ` · Giai đoạn ${m.state.phase}` : '';
        const lv = m.state.lv ? `Lv${m.state.lv} ` : '';
        if (def.dungeonBoss) {
          const last = !!sc.dungeon && sc.dungeon.floor >= DUNGEON_FLOORS;
          this.label(`👑 ${lv}${def.name}${last ? ' · trùm cuối' : ''}${ph}${m.state.enraged ? ' 😡' : ''}`, mx, y - 5, '#e0b8ff', 12, 800);
        } else this.label(`👑 ${lv}${def.name}${ph}${m.state.enraged ? ' 😡' : ''}`, mx, y - 5, '#ffb4a0', 12, 800);
        this.drawStatusIcons(m.state.st, mx, y - 22);
        continue;
      }
      const tier = m.state.tier;
      const tcol = tier ? MONSTER_TIERS[tier].color : '#f0e6d8';
      const w = MONSTER_HALF_W[kind] * tierScale(tier) > 0.45 ? 44 : 34;
      this.bar(mx - w / 2, y, w, ratio, tier ? tcol : ratio > 0.5 ? '#e85040' : '#ff6a4a');
      const lv = m.state.lv ? `Lv${m.state.lv} ` : '';
      const tierTag = tier ? `${tier === 'champion' ? '★' : '◆'} ` : '';
      let mods = '';
      if (m.state.mods) for (const md of m.state.mods) mods += MONSTER_MODS[md]?.icon ?? '';
      this.label(`${tierTag}${lv}${def.name}${mods ? ' ' + mods : ''}${m.state.minion ? ' ·' : ''}`, mx, y - 4, tcol, tier ? 11 : 10, tier ? 800 : 700);
      this.drawStatusIcons(m.state.st, mx, y - 19);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'nest') {
        if (!this.visible(lm.x + 0.5, lm.y + 0.5, NEST_RADIUS)) continue;
        // above the far (top) edge of the nest ellipse
        const [x, y] = this.project(lm.x + 0.5 - NEST_RADIUS * 0.6, lm.y + 0.5 - NEST_RADIUS * 0.6, 0.4);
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
        if (!this.visible(lm.x + 0.5, lm.y + 0.5, 3)) continue;
        this.drawGateLabel(sc, lm, now);
        continue;
      }
      if (!this.visible(lm.x + 0.5, lm.y + 0.5, 3)) continue;
      const [x, y] = this.project(lm.x + 0.5 - 2, lm.y + 0.5 - 2, 1.2);
      this.label(lm.name, x, y, lm.active ? '#ffd27a' : '#b8b8b8', 13, 700);
    }
    if (sc.dungeon) this.drawDungeonLabels(sc, sc.dungeon, now);
    for (const h of this.world.cores.values()) {
      const own = h.owner === sc.username;
      if (!this.visible(h.x + 0.5, h.y + 0.5, 3)) continue;
      if (!own && Math.hypot(h.x + 0.5 - sc.self.x, h.y + 0.5 - sc.self.y) > ARMOR_LABEL_RANGE) continue;
      this.drawHouseArmor(sc, h, own);
    }

    for (const p of sc.players.values()) this.drawPlayerLabel(p);
    this.drawPlayerLabel(sc.self);
    sc.treasures.drawScreen(ctx, this, sc.self, now);

    const h = sc.hover;
    if (h) {
      if (h.kind === 'node') {
        const [x, y] = this.project(h.node.x + 0.5, h.node.y + 0.5, NODE_TOP[h.node.kind]);
        this.label(NODES[h.node.kind].name, x, y - 12, h.inRange ? '#ffffff' : '#ffb0b0', 11);
      } else if (h.kind === 'monster') {
        const why = h.blocked === 'fence' ? ' · 🚧 bên kia rào' : h.blocked === 'ammo' ? ' · hết mũi tên' : '';
        const def = MONSTERS[h.m.state.kind];
        const lord = def.nestBoss || def.dungeonBoss || def.boss;
        const [x, y] = this.project(h.m.x, h.m.y, monsterTop(h.m.state.kind, h.m.state.tier) + (FLY_HEIGHT[h.m.state.kind] ?? 0) * 0.4);
        // The name plate already names it: only the reason it cannot be hit, above the plate.
        const plate = !h.m.state.hide && this.plateShown(h.m, true);
        if (!plate) this.label(def.name + why, x, y - 10, h.inRange ? '#ffdddd' : '#ffb0b0', 11);
        else if (why) this.label(why.replace(' · ', ''), x, y - (lord ? 50 : h.m.state.st?.length ? 46 : 34), h.inRange ? '#ffdddd' : '#ffb0b0', 11);
      } else {
        let name: string;
        if (h.b.type === 'core') name = h.b.owner === sc.username ? '🏠 Nhà của bạn' : `📦 Kho nhà ${sc.nameOf(h.b.owner)}`;
        else name = `${BUILDINGS[h.b.type].icon} ${BUILDINGS[h.b.type].name}`;
        const text = h.inRange ? `${name} — E để mở` : `${name} — lại gần để mở`;
        const [x, y] = this.project(h.b.x + 0.5, h.b.y + 0.5, this.buildingTop(h.b));
        this.label(text, x, y - (h.b.type === 'core' ? 40 : 12), h.inRange ? '#ffe9a8' : '#ffb0b0', 11);
      }
    }
  }

  /** Boss HP bar: taller, framed, with the percentage. */
  private bigBar(x: number, y: number, w: number, ratio: number, color: string): void {
    const ctx = this.ctx;
    const r = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(x - 2, y - 2, w + 4, 11);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, w, 7);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * r, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x, y, w * r, 2);
  }

  /** Own player within INTERACT_RANGE of tile (x, y) (same measure as Game.distToTile). */
  private inReach(sc: Scene, x: number, y: number): boolean {
    return Math.hypot(x + 0.5 - sc.self.x, y + 0.5 - sc.self.y) <= INTERACT_RANGE;
  }

  /** Dungeon gate: name (+ strength), time left, deepest floor, players inside; "E" prompt in reach. */
  private drawGateLabel(sc: Scene, lm: Landmark, now: number): void {
    const [x, y] = this.project(lm.x + 0.5, lm.y + 0.5, 2.1);
    const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + lm.x);
    const p = powerText(lm.rank);
    this.label(`⛓ Cổng hầm ngục${p ? ` ${p}` : ''}`, x, y - 14, `rgba(${Math.round(215 * pulse)},${Math.round(170 * pulse)},255,1)`, 14, 800);
    const reached = lm.reached ?? 0;
    const parts = [`⏳ ${clockText(gateLeft(sc, lm, now))}`, reached > 0 ? `sâu nhất tầng ${reached}/${DUNGEON_FLOORS}` : 'chưa ai vào'];
    if (lm.inside) parts.push(`👥 ${lm.inside}`);
    this.label(parts.join(' · '), x, y, '#e2d4ff', 11, 700);
    if (lm.active && this.inReach(sc, lm.x, lm.y)) {
      const [, by] = this.project(lm.x + 1.7, lm.y + 1.7, 0);
      this.label('E: vào hầm ngục', x, by + 12, '#fff2a8', 12, 800);
    }
  }

  /** Dungeon floor: exit portal and stairs labels, "E" prompts in reach. */
  private drawDungeonLabels(sc: Scene, d: DungeonView, now: number): void {
    const ex = d.exit;
    if (this.visible(ex.x + 0.5, ex.y + 0.5, 3)) {
      const [x, y] = this.project(ex.x + 0.5, ex.y + 0.5, 1.9);
      this.label('🌀 Lối ra', x, y, '#a8d4ff', 13, 800);
      if (this.inReach(sc, ex.x, ex.y)) {
        const [, by] = this.project(ex.x + 1.5, ex.y + 1.5, 0);
        this.label('E: rời hầm ngục', x, by + 12, '#d8ecff', 12, 800);
      }
    }
    const st = d.stairs;
    if (st && this.visible(st.x + 0.5, st.y + 0.5, 3)) {
      const [x, y] = this.project(st.x + 0.5, st.y + 0.5, 1.3);
      if (d.cleared) {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.006);
        this.label(`⬇ Xuống tầng ${d.floor + 1}`, x, y, `rgba(255,${Math.round(214 * pulse)},${Math.round(110 * pulse)},1)`, 14, 800);
        if (this.inReach(sc, st.x, st.y)) {
          const [, by] = this.project(st.x + 1.3, st.y + 1.3, 0);
          this.label(`E: xuống tầng ${d.floor + 1}`, x, by + 12, '#fff2a8', 12, 800);
        }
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
    const [lx, ly] = this.project(wx, wy, 0.4);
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

/** Light pools are drawn a bit larger than their radius in tiles, and a bit taller than the flat ground ellipse
 * (ISO_H / ISO_W) so that upright things near a light are lit too. */
const LIGHT_GROW = 1.15;
const LIGHT_SQUASH = (ISO_H / ISO_W) * 1.3;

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
  corrupted_wolf: '🐺',
  shadow_stalker: '👤',
  poison_crawler: '🕷️',
  necromancer: '🧙',
  rock_golem: '🪨',
  deer: '🦌',
};

/** Harvest item per planted seed (ripe-crop marker). */
const CROP_OUT = new Map<string, ItemId>(CROPS.map((c) => [c.seed, c.out]));

/** Always-positive remainder. */
function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}
