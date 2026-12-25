/**
 * Canvas 2D world renderer, isometric 2.5D (2026-12-17; top-down before). Positions stay world tiles everywhere
 * else; iso.ts holds the projection.
 *
 * Passes:
 *  1. ground: terrain chunk canvases through the ground matrix (isoMatrix: tiles become 2:1 diamonds), water shimmer;
 *  2. ground decorations in the same matrix: boss lair, dungeon gates / exit (pit + standing stones), stairs,
 *     the days 1–2 safe zone and home claims, flat buildings; soft shadows under characters;
 *  3. one depth-sorted list (key = world x + y of the foot) of upright things: resource nodes, home cores, buildings,
 *     players, NPCs, monsters (dying ones too), treasures, lair entrances, lore notes and raised blocks (WallBlocks:
 *     mountains, city walls, dungeon walls, player walls and doors). Sprites are billboards anchored at
 *     their projected foot (UPRIGHT_SCALE · s device px per sprite tile); characters are procedural rigs
 *     (characters.ts). Tall things in front of the own player turn see-through;
 *  4. night layer (always dark on a dungeon floor);
 *  5. world-space flat overlays (ground matrix): safe zone at night, bow range, hover ring, fx.drawWorld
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
  FIXTURES,
  INTERACT_RANGE,
  LINK_KINDS,
  MINIONS,
  MONSTER_RADIUS,
  MONSTERS,
  MONSTER_MODS,
  MONSTER_TIERS,
  STATUSES,
  ITEMS,
  isCraftStation,
  stationLevel,
  NODES,
  HOME_CLAIM_RADIUS,
  LAIR_THEMES,
  NPC_ROLES,
  NPC_STATES,
  NPC_TALK_RANGE,
  SAFE_RADIUS,
  Terrain,
  darkness,
  rangedOf,
  milestoneAt,
  DARK_SIGHT,
  WAYSTONE_RANGE,
  ZONES,
  gateLevelAt,
  zoneAt,
} from '../../../shared/index';
import type {
  BuildingState,
  BuildingType,
  DungeonView,
  FixtureState,
  ItemId,
  LairState,
  Landmark,
  MapLocation,
  MonsterKind,
  NodeState,
  NoteState,
  NpcState,
  SiteBuilding,
  StatusId,
  TimeState,
  TreasureState,
} from '../../../shared/index';
import { withKeys } from './bindings';
import { drawWindups } from './telegraph';
import { drawBoat, drawGateBarrier, drawNote, drawWaystoneGlow } from './atlasArt';
import { FLAME_Z, LAIR_TOP, STRUCT_TOP, arenaSprite, dockSprite, floorTile, lairSprite, rewardChestSprite, structSprite, waystoneSprite, type LandmarkSprite } from './art/landmarks';
import type { ZoneScene } from './zoneHud';
import { zoneOfTile } from './zonePalette';
import type { LiveNpcs } from './npcs';
import { ICON, itemIcon } from './art/icons';
import { FIXTURE_TOP, PROP_K, fixtureSprite, fixtureStage, isPixelNode, isPixelProp, pixelNodeSprite, propLook, propsFrame, structureIdle, structureSprite } from './art/props';
import { furnSprite } from './art/furniture';
import { currentGuide } from './guide';
import { minionHalfW, minionTop } from './art/minions';
import { beastIcon } from './art/beasts';
import { tintOf, type PixelSprite } from './art/raster';
import { WeatherFx } from './weather';
import { clockText, powerText } from '../ui/dungeon';
import { hashString } from '../util/color';
import { BUILD_MAT, CRYSTAL_BOX, Mat, WallBlocks, crystalSprite } from './blocks';
import { FLY_HEIGHT, Figures, MONSTER_HALF_W, PLAYER_TOP, VIEW_PER_PX, monsterTop, tierScale, type EyeSink } from './characters';
import type { MinionView, MonsterView, PlayerView, RemotePlayer } from './entities';
import { Crags } from './crags';
import { ExteriorLayer, type Exterior } from './exteriorLayer';
import type { FxLayer } from './fx';
import { ISO_H, ISO_LIFT, ISO_W, UPRIGHT_SCALE, isoMatrix, isoX, isoY, unIso } from './iso';
import { Lighting, type Light } from './lighting';
import { paintClock } from './paintClock';
import { drawFlora, floraShadow, floraSprite, floraTop, isTallFlora } from './art/flora';
import { glowProp } from './art/floraProps';
import { layerAt, type ArchStyle, type CityDecor, type LayerLink } from '../../../shared/index';
import { ObjectLayer } from './objectLayer';
import { wayTo } from '../ui/map/route';
import { civ } from './civ';
import { drawBackdrop, layerEnv } from './layerEnv';
import { circle, drawEmoji, drawFlame, ellipse, rrect } from './sprites';
import { TerrainLayer, type ViewRect } from './terrain';
import { CHEST_BOX, drawTreasure, type Treasures } from './treasures';
import type { ClientWorld } from './world';
import { PARTY_COLOR, partySpots, type PartyScene } from './party';
import { hudPrefs } from '../ui/hud/prefs';

/** Why a monster in reach cannot be hit: a bow without arrows. (Fences are gone, 2026-12-18.) */
export type HitBlock = 'ammo';

export type Hover =
  | { kind: 'node'; node: NodeState; inRange: boolean }
  | { kind: 'monster'; m: MonsterView; inRange: boolean; blocked: HitBlock | null }
  /** Chest or house that opens with E / right click (own house: house panel; town member's: storage). */
  | { kind: 'building'; b: BuildingState; inRange: boolean }
  /** An enterable building of a settlement or city (interiors.ts). */
  | { kind: 'site'; site: SiteBuilding; inRange: boolean };

/** What pick() returns: the topmost object drawn last frame under a screen point. */
export interface Picked {
  kind: 'monster' | 'player' | 'node' | 'treasure' | 'building' | 'npc' | 'lair' | 'note' | 'fixture' | 'site';
  id: string;
}

/** Everything the renderer reads from the game. */
export interface Scene extends PartyScene {
  readonly world: ClientWorld;
  readonly self: PlayerView;
  readonly players: ReadonlyMap<string, RemotePlayer>;
  readonly monsters: ReadonlyMap<string, MonsterView>;
  readonly dying: readonly { m: MonsterView; at: number }[];
  /** Summoned minions in view (friendly, never a target). */
  readonly minions: ReadonlyMap<string, MinionView>;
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
  /** Atlas state (lair entrances, NPCs, lore notes); null before the welcome. */
  readonly atlas: {
    /** Known places (waystones, docks, outposts, zone boss arenas are drawn in the world). */
    readonly locations: ReadonlyMap<string, MapLocation>;
    readonly lairs: ReadonlyMap<string, LairState>;
    readonly npcs: ReadonlyMap<string, NpcState>;
    readonly notes: ReadonlyMap<string, NoteState>;
    readonly links?: ReadonlyMap<string, LayerLink>;
    readonly decor?: readonly CityDecor[];
  } | null;
  /** Live NPC positions / actions, settlement fixtures and alerts (npcs.ts). */
  readonly live: LiveNpcs;
  /** What E / R does for a wounded NPC or a damaged fixture in reach, and whether the materials are there. */
  readonly careHint: { id: string; text: string; ok: boolean } | null;
  /** Lore ids already read (SelfState.lore): read notes stop glowing. */
  readonly loreRead: ReadonlySet<string>;
  /** Somebody else's building: whose, and whether we may use it ('' for own ones). */
  useNote(b: BuildingState): string;
  /** Site or core id of the door E would use now. */
  readonly doorHint?: string | null;
  /** Draw home claims (placing a building, or standing in a claim). */
  readonly showClaims: boolean;
  /** The dungeon floor shown (welcome.dungeon, updated by S2C dungeon); null in the open world. */
  readonly dungeon: DungeonView | null;
  /** performance.now() when each landmark was last received (dungeon gates count `sec` down from there). */
  readonly landmarkAt: ReadonlyMap<string, number>;
  /** Own level, attuned waystones, Shadowlands darkness (rework phase 5, zoneHud.ts). */
  readonly zone: ZoneScene;
}

/** Seconds left before dungeon gate `lm` closes, counted down locally from Landmark.sec. */
export function gateLeft(sc: Pick<Scene, 'landmarkAt'>, lm: Landmark, now: number): number {
  const at = sc.landmarkAt.get(lm.id) ?? now;
  return Math.max(0, (lm.sec ?? 0) - Math.max(0, now - at) / 1000);
}

/** Darkness of a dungeon floor (always night underground; DUNGEON_LIGHT circles around players and portals). */
const DUNGEON_DARK = 0.94;
/** Darkness of the Shadowlands without a light (zones.ts hazard 'dark'). */
const SHADOW_DARK = 0.92;
/** Dungeon gate (purple), exit portal (blue) and open stairs (gold) colours. */
const GATE_RGB: [number, number, number] = [176, 96, 255];
const EXIT_RGB: [number, number, number] = [90, 170, 255];
const STAIRS_RGB: [number, number, number] = [255, 205, 90];

/** Buildings drawn flat under everything else. */
const GROUND: Partial<Record<BuildingType, true>> = { floor_wood: true, spikes: true };
const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
/** Building names show within this distance of the door (or hovered); other players' names within PLAYER_NAME_RANGE. */
const DOOR_NAME_RANGE = 3;
/** Opacity of the deepest open-air night: a moonlit blue in which shapes still read. */
const NIGHT_DEPTH = 0.8;
const PLAYER_NAME_RANGE = 9;
/** Alpha of tall things in front of the own player. */
const SEE_THROUGH = 0.42;

/** Colored light of the magic crafting buildings and of the forge by its picture (missing = warm like a fire). */
const STATION_LIGHT: Partial<Record<BuildingType, [number, number, number]>> = { enchant_table: [130, 130, 255], summon_altar: [180, 100, 255], jewel_bench: [130, 220, 255] };
const FORGE_LIGHT: ([number, number, number] | undefined)[] = [undefined, undefined, [90, 160, 255], [70, 230, 170], [255, 130, 90]];

export function monsterRadius(kind: MonsterKind): number {
  return MONSTERS[kind].radius ?? MONSTER_RADIUS;
}

const K_NODE = 0;
const K_BUILDING = 1;
const K_PLAYER = 2;
const K_MONSTER = 3;
const K_LAIR = 4;
const K_TREASURE = 5;
const K_WALL = 6;
const K_DYING = 7;
const K_NPC = 8;
const K_NOTE = 9;
const K_FIXTURE = 10;
const K_MINION = 11;
/** Zone gate tile (torii posts + barrier) and zone places (waystone, dock, boss arena), rework phase 5. */
const K_GATE = 12;
const K_ZPLACE = 13;
/** One upright strip of a building's outside (exteriorLayer.ts); i = index in the list × 64 + strip. */
const K_SITE = 14;
/** Street furniture, layer links, shrines (objectLayer.ts); i = its index. */
const K_OBJECT = 15;
/** Names of the ways between layers show within this distance. */
const LINK_NAME_RANGE = 7;
/** Zone places with a picture of their own: height for labels, tiles. */
const ZPLACE: Partial<Record<MapLocation['kind'], number>> = { waystone: 2.8, dock: 0.4, zone_boss: 2.7 };
/** Standing stones around a zone boss arena. */
const ARENA_STONES = 8;
const ARENA_R = 3.4;
/** Zone gate level labels show within this distance. */
const GATE_LABEL_RANGE = 7;
/** Edge arrow toward an alerted settlement up to this far (tiles). */
const SETTLE_ARROW_RANGE = 150;
/** NPC name plates are shown within this distance (always when hurt, marked or hovered): towns are full of people. */
const NPC_NAME_RANGE = 5;

/** One upright thing to draw this frame (pooled: reused every frame). */
interface Item {
  key: number;
  k: number;
  ref: NodeState | BuildingState | PlayerView | MonsterView | MinionView | LairState | NpcState | NoteState | TreasureState | FixtureState | MapLocation | null;
  /** wall: tile index; player: 1 = own player; lair: 1 = the reward chest next to it. */
  i: number;
  /** dying: death progress 0..1. */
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

let shadeCanvas: HTMLCanvasElement | null = null;
/** A soft dark disc, drawn in ground units under trees and rocks. */
function softShade(): HTMLCanvasElement {
  if (!shadeCanvas) {
    shadeCanvas = document.createElement('canvas');
    shadeCanvas.width = shadeCanvas.height = 64;
    const g = shadeCanvas.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(14,18,40,0.5)');
    gr.addColorStop(0.45, 'rgba(14,18,40,0.36)');
    gr.addColorStop(1, 'rgba(14,18,40,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  return shadeCanvas;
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
  protected tx0 = 0;
  protected ty0 = 0;
  protected tx1 = 0;
  protected ty1 = 0;
  protected readonly view: ViewRect = { s: 64, ox: 0, oy: 0, cw: 1, ch: 1 };
  protected readonly terrain: TerrainLayer;
  protected readonly lighting = new Lighting();
  protected readonly figures = new Figures();
  protected readonly walls: WallBlocks;
  protected readonly crags: Crags;
  protected readonly exteriors: ExteriorLayer;
  protected readonly objects: ObjectLayer;
  /** The own player stands behind solid rock: drawn again as a faint figure on top. */
  protected selfHidden = false;
  protected readonly pool: Item[] = [];
  protected nItems = 0;
  protected readonly order: Item[] = [];
  protected readonly boxes: Box[] = [];
  protected nBoxes = 0;
  protected readonly damagedNodes: NodeState[] = [];
  protected readonly damagedBuildings: BuildingState[] = [];
  protected readonly lights: Light[] = [];
  protected nLights = 0;
  protected readonly eyes: Eye[] = [];
  protected nEyes = 0;
  protected readonly blk = { m: 0, h: 0 };
  /** Own player's body box (device px) and depth key this frame, for the see-through test. */
  protected readonly selfBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  protected selfKey = 0;
  protected readonly hb = { x0: 0, y0: 0, x1: 0, y1: 0, u: 0, ax: 0, ay: 0 };
  /** Last pixel-prop sprite per structure (fallback while the build budget is spent; top height for labels). */
  protected readonly propLast = new WeakMap<BuildingState, PixelSprite>();
  /** Placement ghost (agent C: setGhost), drawn over the night layer so it reads at night. */
  protected ghost: { type: BuildingType; x: number; y: number; ok: boolean } | null = null;
  protected readonly weatherFx = new WeatherFx();
  /** project() bound once (fx.draw callback). */
  protected readonly projectFn = (x: number, y: number, h = 0): [number, number] => this.project(x, y, h);

  /** dungeon: the world is a dungeon floor map (dark background, no water, raised walls). */
  constructor(
    readonly canvas: HTMLCanvasElement,
    protected readonly world: ClientWorld,
    protected readonly dungeon = false,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    // the streamed open world keeps what was painted: only the world it reads from is another one after a door
    const kept = world.ground?.kept ?? { terrain: new TerrainLayer(world, dungeon), walls: new WallBlocks(world), crags: new Crags(world) };
    kept.terrain.world = kept.walls.world = kept.crags.world = world;
    if (world.ground) world.ground.kept = kept;
    this.terrain = kept.terrain;
    this.walls = kept.walls;
    this.crags = kept.crags;
    this.exteriors = new ExteriorLayer(world);
    this.objects = new ObjectLayer(world);
    this.resize();
  }

  /** The ground and the rock on screen are painted (after a jump it takes a few frames; the fade waits for it). */
  get settled(): boolean {
    return !this.terrain.arriving && !this.crags.arriving && !paintClock.arriving;
  }

  // ---- Developer overlay (ui/perf.ts)
  get itemsDrawn(): number {
    return this.nItems;
  }
  get tileRect(): { x0: number; y0: number; x1: number; y1: number } {
    return { x0: this.tx0, y0: this.ty0, x1: this.tx1, y1: this.ty1 };
  }
  cacheStats(): { ground: number; rocks: number } {
    return { ground: this.terrain.size, rocks: this.crags.size };
  }

  /** Terrain tiles changed (S2C terrainPatch, world.setTerrain already done): redraw their chunks and blocks. */
  terrainChanged(tiles: readonly (readonly [number, number, number])[]): void {
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1;
    let y1 = -1;
    for (const [x, y] of tiles) {
      this.terrain.invalidate(x, y);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    if (x1 < 0) return;
    this.walls.rebuild(x0, y0, x1, y1);
    if (this.world.ground) this.crags.changed(x0, y0, x1, y1);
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
  protected toWorld(dx: number, dy: number): [number, number] {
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
  protected dx(wx: number, wy: number): number {
    return isoX(wx, wy) * this.s + this.ox;
  }

  protected dy(wx: number, wy: number, h = 0): number {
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
  setGhost(type: BuildingType | null, tx = 0, ty = 0, ok = true, _rot = 0): void {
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

  protected pushBox(kind: Picked['kind'], id: string, x0: number, y0: number, x1: number, y1: number): void {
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

  protected push(key: number, k: number, ref: Item['ref'], i = 0, f = 0): void {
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
  protected ground(lift = 0): void {
    this.ctx.setTransform(...isoMatrix(this.s, this.ox, this.oy - lift * ISO_LIFT * this.s));
  }

  /** Alpha for a tall thing with screen box (device px) and depth key: see-through when it hides the own player. */
  protected seeThrough(key: number, x0: number, y0: number, x1: number, y1: number): number {
    const b = this.selfBox;
    if (key <= this.selfKey + 0.05) return 1;
    return x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0 ? SEE_THROUGH : 1;
  }

  draw(sc: Scene, now: number): void {
    const ctx = this.ctx;
    const world = this.world;
    const W = this.canvas.width;
    const H = this.canvas.height;
    paintClock.frame();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (this.dungeon || !drawBackdrop(ctx, world.layer, W, H, this.ox, this.oy, this.s, now)) {
      ctx.fillStyle = this.dungeon ? '#0a080d' : '#28568a';
      ctx.fillRect(0, 0, W, H);
    }
    const { tx0, ty0, tx1, ty1 } = this;
    this.nBoxes = 0;
    this.nEyes = 0;

    const dg = sc.dungeon;
    // Night (a dungeon floor is always dark: only players and portals light it).
    // Shadowlands (rework phase 5) without a light: as dark as a dungeon all day, DARK_SIGHT tiles around the player.
    const shadow = !dg && sc.zone.dark;
    // Layers without a sky have their own fixed darkness.
    const env = layerEnv(dg ? null : world.layer);
    const day = env.dark ?? darkness(sc.time.t, sc.dayFraction);
    const dark = dg ? DUNGEON_DARK : shadow ? Math.max(SHADOW_DARK, day) : day;
    const night = dg ? 0 : dark;
    this.nightNow = night;
    if (night > 0.03) this.exteriors.beginMask(this.cssW, this.cssH);

    // 1. Ground.
    this.terrain.draw(ctx, this.view);
    this.ground();
    this.terrain.drawShimmer(ctx, tx0, ty0, tx1, ty1, now);

    // 2. Ground decorations (dungeon gates over the burnt nest they opened on).
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'boss_lair' && this.visible(lm.x + 0.5, lm.y + 0.5, 4)) this.drawLair(lm, now);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'dungeon' && this.visible(lm.x + 0.5, lm.y + 0.5, 3)) this.drawVortex(lm.x + 0.5, lm.y + 0.5, 1.1, GATE_RGB, lm.active, now, hashString(lm.id));
    }
    if (dg) {
      if (dg.stairs && this.visible(dg.stairs.x + 0.5, dg.stairs.y + 0.5, 3)) {
        this.ground();
        this.drawStairs(dg.stairs.x, dg.stairs.y, dg.cleared, now);
      }
      if (this.visible(dg.exit.x + 0.5, dg.exit.y + 0.5, 3)) this.drawVortex(dg.exit.x + 0.5, dg.exit.y + 0.5, 0.95, EXIT_RGB, true, now, 7);
    }
    this.ground();
    const early = !dg && sc.time.day <= EARLY_DAYS && !!sc.home;
    if (early) this.drawSafeZone(sc.home!, now, 0.6);
    if (!dg) this.drawClaims(sc);

    // Collect the upright things (flat legacy buildings are drawn right away).
    this.nItems = 0;
    this.damagedNodes.length = 0;
    this.damagedBuildings.length = 0;
    const walls = this.walls;
    const shade = softShade();
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * world.w + tx;
        if (walls.raised[i]) {
          if (this.visible(tx + 0.5, ty + 0.5, 3.5)) this.push(tx + ty + 1, K_WALL, null, i);
          continue;
        }
        if (world.terrain[i] === Terrain.ZoneGate && !dg && this.visible(tx + 0.5, ty + 0.5, 2.5) && this.gateBarrierAt(sc, i)) this.push(tx + ty + 1, K_GATE, null, i);
        const b = world.buildingGrid[i];
        if (b && b.type !== 'core' && this.visible(tx + 0.5, ty + 0.5, 2)) {
          if (b.hp < b.maxHp) this.damagedBuildings.push(b);
          if (BUILD_MAT[b.type]) this.push(tx + ty + 1, K_WALL, b, i);
          else if (GROUND[b.type]) {
            if (b.type === 'floor_wood') ctx.drawImage(floorTile(world.hash[i] * 4), b.x - 0.004, b.y - 0.004, 1.008, 1.008);
            else {
              const sp = structSprite(b.type, b, now);
              if (sp) this.drawLandmark(sp, b.x, b.y, 1);
              this.ground();
            }
          } else this.push(tx + ty + 1, K_BUILDING, b);
        }
        const n = world.nodeGrid[i];
        if (n && this.visible(tx + 0.5, ty + 0.5, 2)) {
          if (n.hp < n.maxHp) this.damagedNodes.push(n);
          if (!isPixelNode(n.kind)) {
            // soft shadow on the ground, falling away from the light
            const r = floraShadow(n.kind);
            if (r) ctx.drawImage(shade, tx + 0.5 - r * 0.9, ty + 0.5 - r * 1.1, r * 3.1, r * 2.3);
          }
          this.push(tx + ty + 1, K_NODE, n);
        }
      }
    }
    const atlas = sc.atlas;
    if (atlas && !dg) {
      for (const l of atlas.lairs.values()) {
        if (l.hidden || !this.visible(l.x + 0.5, l.y + 0.5, 3)) continue;
        this.push(l.x + l.y + 0.8, K_LAIR, l);
        if (l.status === 'cleared') this.push(l.x + l.y + 2.6, K_LAIR, l, 1);
      }
      for (const n of atlas.npcs.values()) {
        if (n.at) continue; // inside a building
        const v = sc.live.view(n);
        if (this.visible(v.x, v.y, 2)) this.push(v.x + v.y, K_NPC, n);
      }
      for (const f of sc.live.fixtures.values()) if (this.visible(f.x + 0.5, f.y + 0.5, 2)) this.push(f.x + f.y + (f.hp > 0 ? 1 : 0.7), K_FIXTURE, f);
      for (const n of atlas.notes.values()) if (this.visible(n.x + 0.5, n.y + 0.5, 1)) this.push(n.x + n.y + 0.9, K_NOTE, n);
      for (const l of atlas.locations.values()) {
        if (!ZPLACE[l.kind] || !this.visible(l.x + 0.5, l.y + 0.5, 6)) continue;
        if (l.kind === 'dock') {
          this.drawPier(l);
          this.ground();
          continue;
        }
        this.push(l.x + l.y + 1, K_ZPLACE, l);
        if (l.kind === 'zone_boss') {
          for (let i = 0; i < ARENA_STONES; i++) {
            const a = ((i + 0.5) / ARENA_STONES) * Math.PI * 2;
            this.push(l.x + l.y + 1 + (Math.cos(a) + Math.sin(a)) * ARENA_R, K_ZPLACE, l, i + 1);
          }
        }
      }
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
    const ext = this.exteriors;
    if (!dg) {
      ext.collect(this.view, now, self, this.selfBox, (id) => atlas?.locations.get(id)?.kind, (id) => this.wobble(sc, id, now));
      this.ground();
      ext.list.forEach((x, n) => {
        ext.drawShadow(ctx, x);
        for (let i = ext.strips(x) - 1; i >= 0; i--) this.push(ext.key(x, i), K_SITE, null, n * 64 + i);
      });
      if (atlas) {
        this.objects.sync(`${atlas.locations.size}|${atlas.links?.size}|${civ.spots.length}${civ.spots.map((o) => (o.restored ? 1 : 0)).join('')}|${sc.zone.level}`, atlas.locations.values(), atlas.decor ?? [], atlas.links?.values() ?? [], civ.spots, sc.zone.level);
        this.objects.collect(this.view, now, self, this.selfBox);
        this.objects.each((key, i) => this.push(key, K_OBJECT, null, i));
        this.objects.drawVents(ctx, tx0, ty0, tx1, ty1, this.view, now);
        this.ground();
      }
    }
    if (this.visible(self.x, self.y, 2)) this.push(self.x + self.y, K_PLAYER, self, 1);
    for (const p of sc.players.values()) if (this.visible(p.x, p.y, 2)) this.push(p.x + p.y, K_PLAYER, p);
    for (const m of sc.monsters.values()) {
      if (this.visible(m.x, m.y, 3)) this.push(m.x + m.y + (FLY_HEIGHT[m.state.kind] ? 0.6 : 0), K_MONSTER, m);
    }
    for (const m of sc.minions.values()) if (this.visible(m.x, m.y, 3)) this.push(m.x + m.y + (MINIONS[m.state.kind]?.flying ? 0.6 : 0), K_MINION, m);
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
      else if (it.k === K_NPC) {
        const v = sc.live.view(it.ref as NpcState);
        this.shadow(v.x, v.y, 0.3, v.state.dead || v.state.sleep ? 0.12 : 0.22);
      } else if (it.k === K_FIXTURE) this.shadow((it.ref as FixtureState).x + 0.5, (it.ref as FixtureState).y + 0.5, 0.55, 0.2);
      else if (it.k === K_MINION) {
        const m = it.ref as MinionView;
        const fly = MINIONS[m.state.kind]?.flying;
        this.shadow(m.x, m.y, Math.max(0.2, minionHalfW(m.state.kind) * (fly ? 0.55 : 0.75)), fly ? 0.14 : 0.22);
      } else if (it.k === K_MONSTER) {
        const m = it.ref as MonsterView;
        const fly = FLY_HEIGHT[m.state.kind];
        if (m.state.hide && MONSTERS[m.state.kind]?.burrow) continue;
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
    this.crags.frame((W / 2 - this.ox) / this.s, (H / 2 - this.oy) / this.s);
    this.selfHidden = false;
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
        case K_MINION: {
          const m = it.ref as MinionView;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          this.figures.drawMinion(ctx, m, now, this.dx(m.x, m.y), this.dy(m.x, m.y), this.s, m.state.owner === sc.self.id);
          break;
        }
        case K_DYING:
          this.drawMonsterFig(it.ref as MonsterView, it.f, now);
          break;
        case K_LAIR:
          this.drawLairItem(it.ref as LairState, it.i === 1, it.key, now);
          break;
        case K_NPC:
          this.drawNpc(sc, it.ref as NpcState, now);
          break;
        case K_FIXTURE:
          this.drawFixture(sc, it.ref as FixtureState, it.key, now);
          break;
        case K_NOTE:
          this.drawNoteItem(sc, it.ref as NoteState, now);
          break;
        case K_TREASURE:
          this.drawTreasureItem(sc, it.ref as TreasureState, now);
          break;
        case K_WALL:
          this.drawWall(it.i, it.key, it.ref as BuildingState | null);
          break;
        case K_GATE:
          this.drawZoneGate(sc, it.i, now);
          break;
        case K_SITE: {
          const x = ext.list[it.i >> 6];
          this.drawSiteStrip(x, it.i & 63, night, now);
          break;
        }
        case K_OBJECT:
          this.objects.draw(ctx, it.i, this.s, night, now, ext, this.dpr);
          break;
        case K_ZPLACE:
          this.drawZonePlace(sc, it.ref as MapLocation, it.i, it.key, now);
          break;
      }
    }
    for (let i = 0; i < order.length; i++) order[i].ref = null;
    if (this.selfHidden) {
      ctx.globalAlpha = 0.45;
      this.drawFigure(self, true, now);
    }
    ctx.globalAlpha = 1;

    if (dark > 0.01) {
      this.collectLights(sc, now);
      this.spellLights(sc, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.lights.length = this.nLights;
      this.lighting.render(ctx, dg || shadow || env.dark !== null ? dark : dark * NIGHT_DEPTH, this.lights, this.dpr, !dg && !shadow && env.dark === null && sc.time.bloodMoon, !!dg || shadow, LIGHT_SQUASH, night > 0.03 ? ext.windows : null, shadow || env.dark === null ? null : env.tone);
    }

    // Weather (open world only), over the night so rain and fog stay readable.
    if (!dg && env.dark === null) this.weatherFx.draw(ctx, sc.time.weather, W, H, now, dark, this.dpr, this.ox, this.oy);

    // World-space flat overlays (stay readable at night).
    this.ground();
    if (dark > 0.05 && !dg) {
      if (early) this.drawSafeZone(sc.home!, now, 0.4 * dark);
    }
    this.drawBowRange(sc);
    this.drawInteraction(sc, now);
    drawWindups(ctx, sc.monsters.values(), now);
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

  protected shadow(x: number, y: number, r: number, a: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(0,0,0,${(a * 0.55).toFixed(3)})`;
    circle(ctx, x, y, r * 1.25);
    ctx.fill();
    ctx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`;
    circle(ctx, x, y, r * 0.85);
    ctx.fill();
  }

  // ---------------------------------------------------------------- world objects

  protected wobble(sc: Scene, id: string, now: number): number {
    const t = sc.hitAt.get(id);
    if (t === undefined) return 0;
    const e = now - t;
    if (e < 0 || e > 250) return 0;
    return Math.sin(e * 0.08) * 0.07 * (1 - e / 250);
  }

  protected drawNode(sc: Scene, n: NodeState, key: number, now: number): void {
    if (isPixelNode(n.kind)) {
      this.drawPixelNode(sc, n, now);
      return;
    }
    const s = this.s;
    const sp = floraSprite(n.kind, this.world.hash[n.y * this.world.w + n.x], ZONES[zoneOfTile(this.world, n.x, n.y)].palette);
    if (!sp) return;
    const ax = this.dx(n.x + 0.5, n.y + 0.5) + this.wobble(sc, n.id, now) * s;
    const ay = this.dy(n.x + 0.5, n.y + 0.5);
    const x = ax + sp.x * s;
    const y = ay + sp.y * s;
    const tree = isTallFlora(n.kind);
    const alpha = tree ? this.seeThrough(key, x + sp.w * 0.24 * s, y + 0.1 * s, x + sp.w * 0.76 * s, ay - 0.3 * s) : 1;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    drawFlora(ctx, sp, ax, ay, s, now, this.world.hash[n.y * this.world.w + n.x]);
    if (alpha !== 1) ctx.globalAlpha = 1;
    this.exteriors.wipe(sp.c, x, y, sp.w * s, sp.h * s, this.dpr);
    if (sp.glow) for (const q of sp.glow) this.add(ax + q.x * s, ay + q.y * s, Math.max(1, q.r * 0.3 * s), q.rgb);
    this.pushBox('node', n.id, ax - sp.bw * s, ay - sp.bh * s, ax + sp.bw * s, ay + 0.12 * s);
  }

  protected drawBuilding(sc: Scene, b: BuildingState, key: number, now: number): void {
    const ctx = this.ctx;
    const wob = this.wobble(sc, b.id, now);
    if (isPixelProp(b.type)) {
      this.drawProp(b, key, wob, now);
      return;
    }
    const sp = structSprite(b.type, b, now);
    if (!sp) return;
    const s = this.s;
    const y0 = this.dy(b.x, b.y) - sp.ay * s;
    const top = (STRUCT_TOP[b.type] ?? 1) * ISO_LIFT * s;
    const ax = this.dx(b.x + 0.5, b.y + 0.5) + wob * s;
    const ay = this.dy(b.x + 0.5, b.y + 0.5);
    const alpha = b.type === 'tower' ? this.seeThrough(key, ax - 0.45 * s, ay - top, ax + 0.45 * s, ay) : 1;
    if (b.type !== 'animal_pen') this.contact(b.x + 0.5, b.y + 0.5, b.type === 'tower' ? 0.75 : 0.3);
    this.drawLandmark(sp, b.x, b.y, alpha, wob);
    const half = b.type === 'torch' ? 0.18 : 0.46;
    this.pushBox('building', b.id, ax - half * s, Math.max(y0, ay - top), ax + half * s, ay + 0.2 * s);
    const z = FLAME_Z[b.type as keyof typeof FLAME_Z];
    if (z) {
      const u = UPRIGHT_SCALE * s;
      ctx.setTransform(u, 0, 0, u, ax, this.dy(b.x + 0.5, b.y + 0.5, z));
      ctx.globalAlpha = alpha;
      drawFlame(ctx, 0, 0.02, b.type === 'torch' ? 0.32 : 0.26, now, b.x * 12.9898 + b.y * 78.233);
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  /** A picture of art/landmarks.ts whose own tile is (tx, ty). */
  protected drawLandmark(sp: LandmarkSprite, tx: number, ty: number, alpha: number, wob = 0): void {
    const ctx = this.ctx;
    const s = this.s;
    const x = this.dx(tx, ty) + (wob - sp.ax) * s;
    const y = this.dy(tx, ty) - sp.ay * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, x, y, sp.w * s, sp.h * s);
    ctx.globalAlpha = 1;
    this.exteriors.shine(ctx, sp.c, alpha < 1 ? null : sp.glow, x, y, sp.w * s, sp.h * s, this.nightNow, this.dpr);
  }

  /** Soft shadow under a thing at a world point, falling away from the light; r in tiles. */
  protected contact(x: number, y: number, r: number): void {
    this.ground();
    this.ctx.drawImage(softShade(), x - r * 0.9, y - r * 1.1, r * 3.1, r * 2.3);
  }

  // ---------------------------------------------------------------- survival structures and nodes (pixel props)

  /** Device px of model point (f, r, u) of a prop whose foot is at (ax, ay); into this.pt. */
  protected readonly pt = { x: 0, y: 0 };
  protected propPt(ax: number, ay: number, f: number, r: number, u: number): void {
    this.pt.x = ax + ((f - r) * ISO_W * this.s) / 2;
    this.pt.y = ay + ((f + r) * ISO_H * this.s) / 2 - u * PROP_K * ISO_LIFT * this.s;
  }

  /** A pixel sprite with its foot at device px (ax, ay); returns its box in this.hb. */
  protected blitPixel(sp: PixelSprite, ax: number, ay: number, alpha: number): void {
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

  protected drawProp(b: BuildingState, key: number, wob: number, now: number): void {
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
  protected propFx(b: BuildingState, L: ReturnType<typeof propLook>, ax: number, ay: number, alpha: number, now: number): void {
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
      case 'forge':
        if (L.art <= 1) {
          const steel = L.art === 1;
          this.propPt(ax, ay, steel ? 0.28 : 0.24, steel ? -0.14 : -0.12, 0.2);
          this.sparks(this.pt.x, this.pt.y, now, seed, k, steel ? 5 : 3);
          this.propPt(ax, ay, steel ? -0.24 : -0.2, steel ? -0.26 : -0.16, steel ? 1.46 : 1.12);
          this.smoke(this.pt.x, this.pt.y, now, seed, k, steel ? '58,58,66' : '70,66,66');
        } else if (L.art === 2) this.motes(ax, ay, 0.38, 0.45, 0.8, now, seed, k, '150,225,255');
        else if (L.art === 3) this.motes(ax, ay, 0.26, 0.5, 0.7, now, seed, k, '140,255,210');
        else {
          this.propPt(ax, ay, 0, 0, 0.55);
          this.sparks(this.pt.x, this.pt.y, now, seed, k, 7);
          this.motes(ax, ay, 0.34, 0.6, 0.8, now, seed, k, '255,150,190');
        }
        break;
      case 'cook_station':
        this.propPt(ax, ay, -0.08, -0.18, 0.78);
        this.steam(this.pt.x, this.pt.y, now, seed, k);
        break;
      case 'alchemy_lab':
        this.motes(ax, ay, 0.12, 0.6, 0.4, now, seed, k, '150,240,110');
        break;
      case 'enchant_table':
        this.motes(ax, ay, 0.3, 0.6, 0.6, now, seed, k, '160,170,255');
        break;
      case 'summon_altar':
        this.motes(ax, ay, 0.36, 0.15, 0.9, now, seed, k, '200,140,255');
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

  protected sparks(x: number, y: number, now: number, seed: number, k: number, n: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const e = (now * 0.0008 + i / n + (seed % 1)) % 1;
      const sx = x + Math.sin(i * 2.7 + seed + e * 3) * 0.12 * this.s;
      const sy = y - e * 0.5 * this.s;
      ctx.fillStyle = e < 0.5 ? 'rgba(255,220,120,0.95)' : `rgba(255,120,40,${(1.6 * (1 - e)).toFixed(3)})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), k, k);
    }
  }

  /** Dark chimney smoke. */
  protected smoke(x: number, y: number, now: number, seed: number, k: number, rgb: string): void {
    const ctx = this.ctx;
    for (let i = 0; i < 4; i++) {
      const e = (now * 0.00032 + i / 4 + (seed % 1)) % 1;
      const r = Math.round((2 + 4 * e) * k);
      ctx.fillStyle = `rgba(${rgb},${(0.55 * (1 - e)).toFixed(3)})`;
      ctx.fillRect(Math.round(x + (Math.sin(e * 4 + i) * 0.05 + e * 0.12) * this.s - r / 2), Math.round(y - e * 0.6 * this.s - r / 2), r, r);
    }
  }

  /** Magic motes rising in a spiral of model radius rad from height u0 by h. */
  protected motes(ax: number, ay: number, rad: number, u0: number, h: number, now: number, seed: number, k: number, rgb: string): void {
    const ctx = this.ctx;
    for (let i = 0; i < 7; i++) {
      const e = (now * 0.00035 + i / 7 + (seed % 1)) % 1;
      const a = e * 5 + i * 2.4;
      this.propPt(ax, ay, Math.cos(a) * rad, Math.sin(a) * rad, u0 + e * h);
      ctx.fillStyle = `rgba(${rgb},${Math.min(1, 1.8 * (1 - e)).toFixed(3)})`;
      ctx.fillRect(Math.round(this.pt.x), Math.round(this.pt.y), k, k);
    }
  }

  protected steam(x: number, y: number, now: number, seed: number, k: number): void {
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
  protected drip(ax: number, ay: number, f: number, r: number, u0: number, u1: number, now: number, seed: number, k: number): void {
    const e = (now * 0.0016 + (seed % 1)) % 1;
    this.propPt(ax, ay, f, r, u0 + (u1 - u0) * e * e);
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(150,210,255,0.95)';
    ctx.fillRect(Math.round(this.pt.x - k / 2), Math.round(this.pt.y), k, 2 * k);
  }

  protected drawPixelNode(sc: Scene, n: NodeState, now: number): void {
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
  protected drawGhost(g: { type: BuildingType; x: number; y: number; ok: boolean }): void {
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
      const m = BUILD_MAT[g.type];
      const ls = structSprite(g.type, null, 0);
      if (m) {
        ctx.globalAlpha = 0.6;
        this.walls.draw(ctx, this.s, this.ox, this.oy, g.x, g.y, m, STRUCT_TOP[g.type] ?? 1);
        ctx.globalAlpha = 1;
      } else if (ls) this.drawLandmark(ls, g.x, g.y, 0.65);
      else if (g.type === 'floor_wood') {
        ctx.globalAlpha = 0.65;
        ctx.drawImage(floorTile(0), g.x, g.y, 1, 1);
        ctx.globalAlpha = 1;
      }
    }
    this.ground();
  }

  /**
   * Screen space (CSS px): what a nearby structure has ready to take (bobbing item icon and count), and ripe crops.
   */
  protected drawStructMarks(sc: Scene, now: number): void {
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

  /** The house whose picture covers world point (x, y) on screen, if any (hover / right click). */
  houseAt(x: number, y: number): BuildingState | null {
    const hit = this.pick(this.dx(x, y) / this.dpr, this.dy(x, y) / this.dpr);
    return hit?.kind === 'building' ? this.exteriors.byId.get(hit.id)?.core ?? null : null;
  }

  protected drawSiteStrip(e: Exterior, i: number, night: number, now: number): void {
    const ext = this.exteriors;
    ext.drawStrip(this.ctx, e, i, this.s, night, this.dpr);
    this.pushBox(e.core ? 'building' : 'site', e.id, ...ext.box(e, i, this.s));
    if (i === e.w) ext.drawSmoke(this.ctx, e, this.s, now);
  }

  /** Name over the door of a building the player stands at or points at; nothing else floats over buildings. */
  protected drawDoorNames(sc: Scene): void {
    const h = sc.hover;
    const hovered = h?.kind === 'site' ? h.site.id : h?.kind === 'building' && h.b.type === 'core' ? h.b.id : null;
    for (const e of this.exteriors.list) {
      if (e.id !== hovered && e.id !== sc.doorHint && Math.hypot(e.apron.x + 0.5 - sc.self.x, e.apron.y + 0.5 - sc.self.y) > DOOR_NAME_RANGE) continue;
      const [x, y] = this.project(e.apron.x + (e.side === 'S' ? 0.5 : 0), e.apron.y + (e.side === 'S' ? 0 : 0.5), 1.85);
      if (e.core) {
        const own = e.core.owner === sc.username;
        this.label(own ? '🏠 Nhà của bạn' : `🏠 Nhà của ${sc.nameOf(e.core.owner)}`, x, y, own ? '#ffe9a8' : sc.townId && e.core.town === sc.townId ? '#9be08a' : '#e8e0d0', 12, 700);
        const r = e.core.hp / Math.max(1, e.core.maxHp);
        if (r < 1) this.bar(x - 30, y + 5, 60, r, r > 0.5 ? '#d0a060' : r > 0.25 ? '#e8a040' : '#e85040');
      } else this.label(`${e.site!.locked ? '🔒 ' : ''}${e.site!.name}`, x, y, '#ffe9c0', 12, 700);
    }
  }

  /** A soft golden frame around the door E would use now, and a chevron on the ground before it. */
  protected drawDoorHint(e: Exterior, now: number): void {
    const ctx = this.ctx;
    const p = 0.55 + 0.35 * Math.sin(now * 0.005);
    const { door: d, apron: a, side } = e;
    const hw = 0.55;
    // the wall stands 0.45 tiles back from the footprint's edge
    const pts: [number, number][] = side === 'S' ? [[d.x + 0.5 - hw, d.y + 0.55], [d.x + 0.5 + hw, d.y + 0.55]] : [[d.x + 0.55, d.y + 0.5 + hw], [d.x + 0.55, d.y + 0.5 - hw]];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.moveTo(this.dx(...pts[0]), this.dy(...pts[0], 0.12));
    ctx.lineTo(this.dx(...pts[0]), this.dy(...pts[0], 1.5));
    ctx.lineTo(this.dx(...pts[1]), this.dy(...pts[1], 1.5));
    ctx.lineTo(this.dx(...pts[1]), this.dy(...pts[1], 0.12));
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [w, al] of [[0.1, 0.16], [0.055, 0.3], [0.022, 0.95]]) {
      ctx.strokeStyle = `rgba(255,224,130,${(al * p).toFixed(3)})`;
      ctx.lineWidth = w * this.s;
      ctx.stroke();
    }
    this.ground();
    const [cx, cy, ux, uy] = side === 'S' ? [a.x + 0.5, a.y + 0.45, 0, -1] : [a.x + 0.45, a.y + 0.5, -1, 0];
    const bob = 0.08 * Math.sin(now * 0.005);
    ctx.lineWidth = 0.09;
    ctx.strokeStyle = `rgba(255,224,130,${(p + 0.1).toFixed(3)})`;
    ctx.beginPath();
    const tip = 0.2 + bob;
    ctx.moveTo(cx - ux * 0.02 + uy * 0.24 + ux * bob, cy - uy * 0.02 + ux * 0.24 + uy * bob);
    ctx.lineTo(cx + ux * tip, cy + uy * tip);
    ctx.lineTo(cx - ux * 0.02 - uy * 0.24 + ux * bob, cy - uy * 0.02 - ux * 0.24 + uy * bob);
    ctx.stroke();
    ctx.restore();
  }

  protected drawFigure(p: PlayerView, own: boolean, now: number): void {
    const ctx = this.ctx;
    const ax = this.dx(p.x, p.y);
    const ay = this.dy(p.x, p.y);
    const s = this.s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (p.state.fish && !p.state.dead) this.bobberTarget(p);
    else this.bob.ok = false;
    // Deep water (only walkable with a boat in the bag): a boat around the feet.
    const boat = this.onDeepWater(p.x, p.y);
    const ba = Math.atan2(Math.sin(p.a) + Math.cos(p.a), Math.cos(p.a) - Math.sin(p.a));
    const u = ISO_W * s;
    if (boat) {
      ctx.setTransform(u, 0, 0, u, ax, ay);
      drawBoat(ctx, ba, false, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    this.figures.drawPlayer(ctx, p, now, ax, ay - (boat ? 0.05 * s : 0), s, this.bob, own);
    if (boat) {
      ctx.setTransform(u, 0, 0, u, ax, ay);
      drawBoat(ctx, ba, true, now);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!own) this.pushBox('player', p.id, ax - 0.3 * s, ay - PLAYER_TOP * ISO_LIFT * s, ax + 0.3 * s, ay + 0.1 * s);
  }

  /** Tile under (x, y) is deep water (or a broken bridge gap): the player there is in a boat. */
  protected onDeepWater(x: number, y: number): boolean {
    const w = this.world;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (!w.inBounds(tx, ty)) return false;
    const t = w.terrain[ty * w.w + tx];
    return t === Terrain.Water || t === Terrain.BrokenBridge;
  }

  /** Fishing: where the bobber lands, the nearest lake tile within 3 tiles (world offset from the player). */
  protected readonly bob = { ok: false, x: 0, y: 0 };
  protected bobberTarget(p: PlayerView): void {
    const w = this.world;
    const tx0 = Math.floor(p.x);
    const ty0 = Math.floor(p.y);
    let best = 1e9;
    this.bob.ok = false;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = tx0 + dx;
        const ty = ty0 + dy;
        const tt = w.inBounds(tx, ty) ? w.terrain[ty * w.w + tx] : -1;
        if (tt !== Terrain.Water && tt !== Terrain.Shallow) continue;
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

  protected drawMonsterFig(m: MonsterView, dying: number, now: number): void {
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

  protected drawTreasureItem(sc: Scene, t: TreasureState, now: number): void {
    const u = UPRIGHT_SCALE * this.s;
    const ax = this.dx(t.x + 0.5, t.y + 0.5);
    const ay = this.dy(t.x + 0.5, t.y + 0.5);
    drawTreasure(this.ctx, t, now, sc.treasures.isOpening(t.id), ax, ay, u);
    this.pushBox('treasure', t.id, ax + CHEST_BOX.x * u, ay + CHEST_BOX.y * u, ax + (CHEST_BOX.x + CHEST_BOX.w) * u, ay + (CHEST_BOX.y + CHEST_BOX.h) * u);
  }

  /** A raised block on tile index i: terrain (mountain, city wall, locked door, dungeon wall) or a player wall / door b. */
  protected drawWall(i: number, key: number, b: BuildingState | null): void {
    const walls = this.walls;
    const tx = i % this.world.w;
    const ty = (i - tx) / this.world.w;
    const blk = this.blk;
    if (!walls.blockAt(tx, ty, blk)) return;
    const s = this.s;
    if (blk.m === Mat.Mountain) {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.crags.draw(this.ctx, s, this.ox, this.oy, tx, ty);
      if (key > this.selfKey + 0.05) {
        const sb = this.selfBox;
        const mx = (sb.x0 + sb.x1) / 2;
        if (mx > this.dx(tx, ty + 1) && mx < this.dx(tx + 1, ty) && this.dy(tx + 0.5, ty + 0.5, blk.h * 0.8) < (sb.y0 + sb.y1) / 2 + 0.2 * s) this.selfHidden = true;
      }
      return;
    }
    if (blk.m === Mat.Crystal) {
      const { c } = crystalSprite(ZONES[zoneOfTile(this.world, tx, ty)].palette, this.world.hash[i]);
      const [w, h] = [CRYSTAL_BOX.w * s, CRYSTAL_BOX.h * s];
      const x = this.dx(tx + 0.5, ty + 0.5) - w / 2;
      const y = this.dy(tx + 0.5, ty + 0.5) - CRYSTAL_BOX.foot * s;
      this.contact(tx + 0.5, ty + 0.5, 0.42);
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.globalAlpha = this.seeThrough(key, x + w * 0.2, y, x + w * 0.8, y + h * 0.8);
      this.ctx.drawImage(c, x, y, w, h);
      this.ctx.globalAlpha = 1;
      return;
    }
    const x0 = this.dx(tx, ty + 1);
    const x1 = this.dx(tx + 1, ty);
    const y0 = this.dy(tx, ty, blk.h);
    const y1 = this.dy(tx + 1, ty + 1);
    const a = this.seeThrough(key, x0, y0, x1, y1 - 0.2 * s);
    const ctx = this.ctx;
    if (a !== 1) ctx.globalAlpha = 0.5;
    const dmg = b ? Math.max(0, 1 - b.hp / Math.max(1, b.maxHp)) : 0;
    walls.draw(ctx, s, this.ox, this.oy, tx, ty, blk.m, blk.h, dmg > 0.15 ? dmg : 0);
    if (a !== 1) ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (b) this.pushBox('building', b.id, x0, y0, x1, y1);
  }

  // ---------------------------------------------------------------- atlas: lairs, NPCs, notes

  // ---------------------------------------------------------------- zones (rework phase 5)

  /** Island beach tiles near a dock or zone gate place (only those get a barrier); rebuilt when the places change. */
  protected islandGates: { n: number; set: Set<number> } | null = null;

  /**
   * Whether a ZoneGate tile draws the gate barrier. Ring-zone gate openings always do; the celestial islands' gate is
   * their whole 1-tile shore (mapgen), so only the shore by a dock / zone_gate place gets one, the rest is beach.
   */
  protected gateBarrierAt(sc: Scene, i: number): boolean {
    const w = this.world;
    const tx = i % w.w;
    const ty = (i - tx) / w.w;
    if (zoneAt(tx + 0.5, ty + 0.5, w.w, w.h) !== 'celestial') return true;
    const locs = sc.atlas?.locations;
    if (!locs) return false;
    if (!this.islandGates || this.islandGates.n !== locs.size) {
      const set = new Set<number>();
      for (const l of locs.values()) {
        if (l.kind !== 'dock' && l.kind !== 'zone_gate') continue;
        if (zoneAt(l.x + 0.5, l.y + 0.5, w.w, w.h) !== 'celestial') continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (w.inBounds(l.x + dx, l.y + dy)) set.add((l.y + dy) * w.w + l.x + dx);
      }
      this.islandGates = { n: locs.size, set };
    }
    return this.islandGates.set.has(i);
  }

  protected isGate(tx: number, ty: number): boolean {
    const w = this.world;
    return w.inBounds(tx, ty) && w.terrain[ty * w.w + tx] === Terrain.ZoneGate;
  }

  /** Blocks the way on either side of a gate opening (the ridge the gate cuts through). */
  protected isRidge(tx: number, ty: number): boolean {
    const w = this.world;
    if (!w.inBounds(tx, ty)) return true;
    const t = w.terrain[ty * w.w + tx];
    return t === Terrain.Mountain || t === Terrain.Water || t === Terrain.ZoneGate || t === Terrain.Wall;
  }

  /**
   * One zone gate tile: a glowing barrier across the opening (teal when the own level passes, red when not) under a
   * torii crossbar; posts stand at the ends of the opening. The barrier runs along the ridge the gate cuts through.
   */
  protected drawZoneGate(sc: Scene, i: number, now: number): void {
    const w = this.world;
    const tx = i % w.w;
    const ty = (i - tx) / w.w;
    const rx = (this.isRidge(tx - 1, ty) ? 1 : 0) + (this.isRidge(tx + 1, ty) ? 1 : 0);
    const ry = (this.isRidge(tx, ty - 1) ? 1 : 0) + (this.isRidge(tx, ty + 1) ? 1 : 0);
    const alongX = rx >= ry;
    const open = sc.zone.level >= gateLevelAt(tx, ty, w.w, w.h);
    const h = 1.5;
    const [ax, ay, bx, by] = alongX ? [tx, ty + 0.5, tx + 1, ty + 0.5] : [tx + 0.5, ty, tx + 0.5, ty + 1];
    const a: [number, number] = [this.dx(ax, ay), this.dy(ax, ay)];
    const b: [number, number] = [this.dx(bx, by), this.dy(bx, by)];
    const hp = this.dy(ax, ay) - this.dy(ax, ay, h);
    const postA = alongX ? !this.isGate(tx - 1, ty) : !this.isGate(tx, ty - 1);
    const postB = alongX ? !this.isGate(tx + 1, ty) : !this.isGate(tx, ty + 1);
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawGateBarrier(ctx, a, b, hp, open, now, postA, postB);
  }

  /** Darkness of this frame outdoors, 0–1. */
  protected nightNow = 0;
  private readonly piers = new Map<string, LandmarkSprite>();
  /** The pier of a dock: planks from its tile out over the nearest water. */
  protected drawPier(l: MapLocation): void {
    let sp = this.piers.get(l.id);
    if (!sp) {
      const w = this.world;
      let best: ['E' | 'W' | 'S' | 'N', number, number] = ['S', 0, 4];
      for (const [d, vx, vy] of [['W', -1, 0], ['S', 0, 1], ['E', 1, 0], ['N', 0, -1]] as const) {
        let wet = 0;
        let first = 0;
        for (let i = 1; i <= 6; i++) {
          const [x, y] = [l.x + vx * i, l.y + vy * i];
          const t = w.inBounds(x, y) ? w.terrain[y * w.w + x] : -1;
          if (t !== Terrain.Water && t !== Terrain.Shallow) continue;
          wet++;
          if (!first) first = i;
        }
        if (first && wet > best[1]) best = [d, wet, Math.min(6, first + 3)];
      }
      sp = dockSprite(best[0], best[2]);
      this.piers.set(l.id, sp);
    }
    this.drawLandmark(sp, l.x, l.y, 1);
  }

  /** A waystone, or the banner (i = 0) and standing stones of a zone boss arena. */
  protected drawZonePlace(sc: Scene, l: MapLocation, i: number, key: number, now: number): void {
    const ctx = this.ctx;
    const s = this.s;
    if (l.kind === 'zone_boss') {
      const a = ((i - 0.5) / ARENA_STONES) * Math.PI * 2;
      const x = i ? l.x + Math.cos(a) * ARENA_R : l.x;
      const y = i ? l.y + Math.sin(a) * ARENA_R : l.y;
      this.contact(x + 0.5, y + 0.5, 0.42);
      this.drawLandmark(arenaSprite(i ? (i * 5) % 3 : 3, !!l.hostile), x, y, 1);
      return;
    }
    const ax = this.dx(l.x + 0.5, l.y + 0.5);
    const ay = this.dy(l.x + 0.5, l.y + 0.5);
    const a = this.seeThrough(key, ax - 0.3 * s, ay - 2.7 * ISO_LIFT * s, ax + 0.3 * s, ay - 0.2 * s);
    const z = ZONES[zoneAt(l.x + 0.5, l.y + 0.5, this.world.w, this.world.h)];
    const on = sc.zone.attuned.has(z.id);
    this.contact(l.x + 0.5, l.y + 0.5, 0.8);
    this.drawLandmark(waystoneSprite(on), l.x, l.y, a);
    if (on) {
      const u = UPRIGHT_SCALE * s;
      ctx.setTransform(u, 0, 0, u, ax, ay);
      drawWaystoneGlow(ctx, now);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  /** Zone gate level ("⛩️ Cấp N") at the nearest gate tile in range; waystone / place names and E prompts. */
  protected drawZoneLabels(sc: Scene): void {
    const self = sc.self;
    const w = this.world;
    const R = GATE_LABEL_RANGE;
    let best = -1;
    let bd = Infinity;
    for (let ty = Math.max(0, Math.floor(self.y - R)); ty <= Math.min(w.h - 1, Math.ceil(self.y + R)); ty++) {
      for (let tx = Math.max(0, Math.floor(self.x - R)); tx <= Math.min(w.w - 1, Math.ceil(self.x + R)); tx++) {
        if (w.terrain[ty * w.w + tx] !== Terrain.ZoneGate) continue;
        const d = Math.hypot(tx + 0.5 - self.x, ty + 0.5 - self.y);
        if (d < bd) {
          bd = d;
          best = ty * w.w + tx;
        }
      }
    }
    if (best >= 0 && bd <= R) {
      const tx = best % w.w;
      const ty = (best - tx) / w.w;
      const need = gateLevelAt(tx, ty, w.w, w.h);
      const z = ZONES[zoneAt(tx + 0.5, ty + 0.5, w.w, w.h)];
      const ok = sc.zone.level >= need;
      const [x, y] = this.project(tx + 0.5, ty + 0.5, 1.9);
      this.label(`⛩️ Cấp ${need} · ${z.icon} ${z.name}`, x, y - 4, ok ? '#a8ffe8' : '#ff9a8a', 13, 800);
      this.label(ok ? `✔ Đi qua được (bạn cấp ${sc.zone.level})` : `🔒 Bạn cấp ${sc.zone.level}: chưa qua được`, x, y + 10, ok ? '#d8fff4' : '#ffc8c0', 11, 700);
    }
    const atlas = sc.atlas;
    if (!atlas) return;
    for (const l of atlas.locations.values()) {
      const top = ZPLACE[l.kind];
      if (!top || !this.visible(l.x + 0.5, l.y + 0.5, 2)) continue;
      const d = Math.hypot(l.x + 0.5 - self.x, l.y + 0.5 - self.y);
      if (d > 10) continue;
      const [x, y] = this.project(l.x + 0.5, l.y + 0.5, top + 0.2);
      if (l.kind === 'waystone') {
        const z = ZONES[zoneAt(l.x + 0.5, l.y + 0.5, w.w, w.h)];
        const on = sc.zone.attuned.has(z.id);
        this.label(`🗿 Cột dịch chuyển · ${z.name}`, x, y - 4, on ? '#a8dcff' : '#e8e0d0', 12, 800);
        const lock = sc.zone.level < z.gate;
        if (!on) this.label(lock && d <= WAYSTONE_RANGE ? `🔒 Cần cấp ${z.gate} để kết nối` : 'chưa kết nối', x, y + 9, lock ? '#ffb0a0' : '#bdb4a4', 10, 600);
      } else if (d <= 6) this.label(l.name, x, y - 4, l.kind === 'zone_boss' ? '#ffb4a0' : '#f0dcb4', 12, 800);
    }
  }

  protected drawLairItem(l: LairState, chest: boolean, key: number, now: number): void {
    const ctx = this.ctx;
    const u = UPRIGHT_SCALE * this.s;
    const seed = hashString(l.id) % 97;
    if (chest) {
      // reward chest one tile to the side of the entrance
      const ax = this.dx(l.x + 1.5, l.y + 1.3);
      const ay = this.dy(l.x + 1.5, l.y + 1.3);
      this.contact(l.x + 1.5, l.y + 1.3, 0.35);
      this.drawLandmark(rewardChestSprite(!!l.claimable), l.x + 1, l.y + 0.8, 1);
      if (l.claimable) this.motes(ax, ay, 0.3, 0.3, 0.8, now, seed, Math.max(1, Math.round(this.s * VIEW_PER_PX)), '255,232,140');
      this.pushBox('lair', l.id, ax - 0.35 * u, ay - 0.6 * u, ax + 0.35 * u, ay + 0.1 * u);
      return;
    }
    const ax = this.dx(l.x + 0.5, l.y + 0.5);
    const ay = this.dy(l.x + 0.5, l.y + 0.5);
    const s = this.s;
    const h = LAIR_TOP[l.theme] * ISO_LIFT * s;
    const alpha = h > 0.9 * s ? this.seeThrough(key, ax - 0.55 * s, ay - h, ax + 0.55 * s, ay - 0.1 * s) : 1;
    const active = l.status === 'active';
    const sp = lairSprite(l.theme, active);
    this.contact(l.x + 0.5, l.y + 0.5, 1.15);
    this.drawLandmark(sp, l.x, l.y, alpha);
    if (active && sp.glow && alpha === 1) {
      // something breathes in there
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(now * 0.003 + seed);
      ctx.drawImage(sp.glow, this.dx(l.x, l.y) - sp.ax * s, this.dy(l.x, l.y) - sp.ay * s, sp.w * s, sp.h * s);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    this.pushBox('lair', l.id, ax - 0.65 * s, ay - h, ax + 0.65 * s, ay + 0.35 * s);
  }

  /**
   * Somebody asleep, tucked in: `quarter` = which way the feet point (0 +x, 1 +y, 2 −x, 3 −y) from the middle (x, y) of the bed; without a
   * bed on a bedroll.
   */
  protected drawSleeper(v: PlayerView, own: boolean, now: number, x: number, y: number, quarter: number, bed: { w: number; h: number; seed: number; kind: 'bed' | 'art'; arch?: ArchStyle } | null): void {
    const rot = [3, 0, 1, 2][quarter];
    const look = { w: bed?.w ?? 1, h: bed?.h ?? 2, rot, stage: 0, lit: true, seed: bed?.seed ?? 0, arch: bed?.arch };
    const cx = this.dx(x, y);
    const cy = this.dy(x, y);
    if (!bed) this.blitPixel(furnSprite('bedroll', look), cx, cy, 1);
    // the foot point of the lying figure: the head comes to rest on the pillow
    const a = (quarter * Math.PI) / 2;
    const fx = x + Math.cos(a) * 0.36;
    const fy = y + Math.sin(a) * 0.36;
    const a0 = v.a;
    v.a = a;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    const figure = (): void => {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.figures.drawPlayer(this.ctx, v, now, this.dx(fx, fy), this.dy(fx, fy, (bed ? 0.5 : 0.12) * PROP_K), this.s, undefined, own);
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    figure();
    if (bed?.kind !== 'art') this.blitPixel(furnSprite(bed ? 'bed_cover' : 'bedroll_cover', look), cx, cy, 1);
    if (rot === 1 || rot === 2) {
      // the head is on the near side: it shows in front of the quilt
      const hx = x - Math.cos(a) * 0.76;
      const hy = y - Math.sin(a) * 0.76;
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.arc(this.dx(hx, hy), this.dy(hx, hy, (bed ? 0.55 : 0.17) * PROP_K), 0.31 * this.s, 0, Math.PI * 2);
      this.ctx.clip();
      figure();
      this.ctx.restore();
    }
    v.a = a0;
  }

  protected drawNpc(sc: Scene, n: NpcState, now: number): void {
    const v = sc.live.view(n);
    const ax = this.dx(v.x, v.y);
    const ay = this.dy(v.x, v.y);
    const s = this.s;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (v.state.sleep && !v.on) this.drawSleeper(v, false, now, v.x, v.y, ((Math.round(v.a / (Math.PI / 2)) % 4) + 4) % 4, null);
    else this.figures.drawPlayer(ctx, v, now, ax, ay, s);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (v.state.dead || v.state.sleep) this.pushBox('npc', n.id, ax - 0.6 * s, ay - 0.5 * s, ax + 0.6 * s, ay + 0.3 * s);
    else this.pushBox('npc', n.id, ax - 0.3 * s, ay - PLAYER_TOP * ISO_LIFT * s, ax + 0.3 * s, ay + 0.1 * s);
  }

  /** A settlement structure (art/props.ts fixtureSprite): shakes when hit, smokes when badly damaged. */
  protected drawFixture(sc: Scene, f: FixtureState, key: number, now: number): void {
    const stage = fixtureStage(f);
    const sp = fixtureSprite(f.kind, stage);
    const hit = sc.live.fixHitAt.get(f.id);
    const e = hit === undefined ? 1e9 : now - hit;
    const wob = e < 250 ? Math.sin(e * 0.08) * 0.05 * (1 - e / 250) : 0;
    const ax = this.dx(f.x + 0.5, f.y + 0.5) + wob * this.s;
    const ay = this.dy(f.x + 0.5, f.y + 0.5);
    const d = this.s * VIEW_PER_PX;
    const x0 = ax - sp.ox * d;
    const y0 = ay - sp.oy * d;
    this.blitPixel(sp, ax, ay, stage === 2 ? 1 : this.seeThrough(key, x0, y0, x0 + sp.w * d, ay - 0.2 * this.s));
    const hb = this.hb;
    this.pushBox('fixture', f.id, hb.x0, hb.y0, hb.x1, ay + 0.2 * this.s);
    const ctx = this.ctx;
    if (f.kind === 'forge' && stage < 2) {
      // fire flicker and chimney smoke
      const [gx, gy] = [this.dx(f.x + 0.66, f.y + 0.38), this.dy(f.x + 0.66, f.y + 0.38, 0.24)];
      const p = 0.5 + 0.3 * Math.sin(now * 0.011) + 0.2 * Math.sin(now * 0.027);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,140,40,${(0.14 + 0.1 * p).toFixed(3)})`;
      circle(ctx, gx, gy, this.s * 0.26);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if ((f.kind === 'forge' && stage === 0) || stage === 1) {
      const sx = f.kind === 'forge' ? f.x + 0.3 : f.x + 0.5;
      const sy = f.kind === 'forge' ? f.y + 0.32 : f.y + 0.5;
      const h0 = f.kind === 'forge' && stage === 0 ? 1.36 : 0.6;
      const px = Math.max(1, Math.round(d));
      for (let i = 0; i < 4; i++) {
        const t = (now * 0.00035 + i / 4 + f.x * 0.13) % 1;
        const q = Math.round((2 + t * 3) * px);
        ctx.fillStyle = `rgba(${stage === 1 ? '60,54,50' : '150,146,142'},${(0.4 * (1 - t)).toFixed(3)})`;
        ctx.fillRect(Math.round(this.dx(sx, sy) + Math.sin(t * 5 + i) * 3 * px - q / 2), Math.round(this.dy(sx, sy, h0 + t * 0.9) - q / 2), q, q);
      }
    }
  }

  protected drawNoteItem(sc: Scene, n: NoteState, now: number): void {
    const u = UPRIGHT_SCALE * this.s;
    const ax = this.dx(n.x + 0.5, n.y + 0.5);
    const ay = this.dy(n.x + 0.5, n.y + 0.5);
    const ctx = this.ctx;
    ctx.setTransform(u, 0, 0, u, ax, ay);
    drawNote(ctx, !sc.loreRead.has(n.lore), now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.pushBox('note', n.id, ax - 0.3 * u, ay - 0.4 * u, ax + 0.3 * u, ay + 0.15 * u);
  }

  // ---------------------------------------------------------------- safe zone, claims

  /** Days 1..EARLY_DAYS: subtle dashed red circle (an ellipse on the iso ground) SAFE_RADIUS around the own core. */
  protected drawSafeZone(home: BuildingState, now: number, alpha: number): void {
    const R = SAFE_RADIUS;
    const cx = home.x + 0.5;
    const cy = home.y + 0.5;
    if (!this.visible(cx, cy, R + 1)) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.setLineDash([0.7, 0.45]);
    ctx.lineDashOffset = -now * 0.0006;
    ctx.strokeStyle = 'rgba(255,90,70,0.7)';
    ctx.lineWidth = 0.08;
    circle(ctx, cx, cy, R);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,90,70,0.1)';
    ctx.lineWidth = 0.5;
    circle(ctx, cx, cy, R + 0.3);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Home claims (HOME_CLAIM_RADIUS around every known core), faint: own / town green, others' red. Shown while
   * placing a building (sc.showClaims) and, for a claim the own player stands in, always.
   */
  protected drawClaims(sc: Scene): void {
    const ctx = this.ctx;
    const R = HOME_CLAIM_RADIUS;
    const self = sc.self;
    for (const h of this.world.cores.values()) {
      const cx = h.x + 0.5;
      const cy = h.y + 0.5;
      const inside = (self.x - cx) ** 2 + (self.y - cy) ** 2 <= R * R;
      if (!sc.showClaims && !inside) continue;
      if (!this.visible(cx, cy, R + 1)) continue;
      const mine = h.owner === sc.username || (!!sc.townId && h.town === sc.townId);
      const rgb = mine ? '120,230,140' : '255,110,90';
      ctx.fillStyle = `rgba(${rgb},${sc.showClaims ? 0.07 : 0.035})`;
      circle(ctx, cx, cy, R);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},${sc.showClaims ? 0.55 : 0.28})`;
      ctx.lineWidth = 0.06;
      ctx.setLineDash([0.4, 0.3]);
      circle(ctx, cx, cy, R);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /** Upright standing stone at device px (ax, ay), u device px per tile; rune = rgba colour of its glowing rune. */
  protected standingStone(ax: number, ay: number, u: number, fill: string, w: number, h: number, rune: string | null): void {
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

  protected drawLair(lm: Landmark, now: number): void {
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
  protected drawVortex(cx: number, cy: number, R: number, rgb: [number, number, number], active: boolean, now: number, seed: number): void {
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
  protected drawStairs(x: number, y: number, open: boolean, now: number): void {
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
  protected drawEyeGlow(dark: number): void {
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
  protected light(x: number, y: number, rTiles: number, warm: boolean, glow?: [number, number, number]): void {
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

  /** Flying and bursting spells light up the night. */
  protected spellLights(sc: Scene, now: number): void {
    sc.fx.spells.lights(now, (x, y, r, rgb) => {
      if (this.visible(x, y, r)) this.light(x, y, r, false, rgb.split(',').map(Number) as [number, number, number]);
    });
  }

  protected collectLights(sc: Scene, now: number): void {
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
      // Lair objective targets (heart, eggs, totems) glow faintly so they can be found in the dark.
      for (const m of sc.monsters.values()) {
        const k = m.state.kind;
        if ((k !== 'lair_core' && k !== 'lair_egg' && k !== 'lair_totem') || !this.visible(m.x, m.y, 2)) continue;
        const rgb: [number, number, number] = k === 'lair_core' ? [255, 70, 60] : k === 'lair_egg' ? [210, 230, 120] : [170, 110, 255];
        this.light(m.x, m.y, (k === 'lair_core' ? 2.2 : 1.4) * pulse, false, rgb);
      }
      return;
    }
    const shadow = sc.zone.dark;
    this.light(self.x, self.y, (shadow ? DARK_SIGHT : Math.max(layerEnv(sc.world.layer).sight, self.state.glow ?? 0)) * (1 + 0.015 * Math.sin(now * 0.004)), false);
    for (const p of sc.players.values()) {
      if (p.state.dead || !this.visible(p.x, p.y, 3)) continue;
      this.light(p.x, p.y, shadow ? DARK_SIGHT * 0.7 : Math.max(2.5, p.state.glow ?? 0), false);
    }
    // Lava glows in the dark (a few tiles of it light their surroundings).
    const w = this.world;
    for (let ty = this.ty0; ty <= this.ty1; ty++) {
      for (let tx = this.tx0; tx <= this.tx1; tx++) {
        const i = ty * w.w + tx;
        if (w.layer && w.layer !== 'surface') {
          const n = w.nodeGrid[i];
          const lit = n && !isPixelNode(n.kind) ? floraSprite(n.kind, w.hash[i], ZONES[zoneOfTile(w, tx, ty)].palette)?.light : undefined;
          if (lit) this.light(tx + 0.5, ty + 0.5, lit.r, false, lit.rgb);
          if (w.terrain[i] === Terrain.Crystal && w.hash[i] < 0.6) this.light(tx + 0.5, ty + 0.5, 1.7 + w.hash[i], false, crystalSprite(ZONES[zoneOfTile(w, tx, ty)].palette, w.hash[i]).rgb);
          const g = glowProp(ZONES[zoneOfTile(w, tx, ty)].palette, w.terrain[i] as Terrain, w.hash[i]);
          if (g) this.light(tx + 0.5, ty + 0.5, g.r, false, g.rgb);
        }
        if (w.terrain[i] !== Terrain.Lava || w.hash[i] > 0.18) continue;
        this.light(tx + 0.5, ty + 0.5, 1.8 * (1 + 0.08 * Math.sin(now * 0.004 + w.hash[i] * 40)), false, [255, 120, 40]);
      }
    }
    for (const b of this.world.buildings.values()) {
      if (b.type === 'core') continue; // its lamps, below
      let radius = BUILDINGS[b.type].light;
      // survival fires light only while burning (fuel left); the boiling pot's small fire too
      if (BUILDINGS[b.type].fire) radius = propLook(b).lit ? (radius ?? 2.2) : 0;
      if (!radius) continue;
      const cx = b.x + 0.5;
      const cy = b.y + 0.5;
      if (!this.visible(cx, cy, radius)) continue;
      const seed = b.x * 1.7 + b.y * 3.1;
      const f = 1 + 0.04 * Math.sin(now * 0.011 + seed) + 0.02 * Math.sin(now * 0.027 + seed * 1.7);
      const tint = b.type === 'forge' ? FORGE_LIGHT[propLook(b).art] : STATION_LIGHT[b.type];
      this.light(cx, cy, radius * f, !tint, tint);
    }
    for (const e of this.exteriors.list) {
      for (const l of e.sp.lamps) {
        const f = 1 + 0.03 * Math.sin(now * 0.009 + e.x + l.x * 3);
        this.light(e.x + l.x, e.y + l.y, l.r * f * (e.core ? 1.35 : 1), !l.rgb, l.rgb);
      }
    }
    if (sc.atlas) {
      this.objects.lights((x, y, r, rgb) => this.light(x, y, r, false, rgb), now);
      for (const l of sc.atlas.lairs.values()) {
        if (l.hidden || !this.visible(l.x + 0.5, l.y + 0.5, 3)) continue;
        if (l.status === 'active') this.light(l.x + 0.5, l.y + 0.5, 2.2 * (1 + 0.08 * Math.sin(now * 0.004 + l.x)), false, [255, 60, 40]);
        else if (l.claimable) this.light(l.x + 1.5, l.y + 1.3, 1.6, true);
      }
      for (const n of sc.atlas.notes.values()) {
        if (!sc.loreRead.has(n.lore) && this.visible(n.x + 0.5, n.y + 0.5, 1)) this.light(n.x + 0.5, n.y + 0.5, 1, true);
      }
      for (const l of sc.atlas.locations.values()) {
        if (!ZPLACE[l.kind] || !this.visible(l.x + 0.5, l.y + 0.5, 3)) continue;
        if (l.kind === 'waystone') {
          const on = sc.zone.attuned.has(zoneAt(l.x + 0.5, l.y + 0.5, w.w, w.h));
          this.light(l.x + 0.5, l.y + 0.5, (on ? 3 : 1.6) * (1 + 0.05 * Math.sin(now * 0.003)), false, on ? [120, 200, 255] : [200, 190, 170]);
        } else if (l.kind === 'dock') this.light(l.x - 0.1, l.y + 0.3, 2, true);
      }
      for (const f of sc.live.fixtures.values()) {
        if (f.hp <= 0 || !this.visible(f.x + 0.5, f.y + 0.5, 4)) continue;
        const flick = 1 + 0.05 * Math.sin(now * 0.011 + f.x) + 0.03 * Math.sin(now * 0.027 + f.y);
        if (f.kind === 'forge') this.light(f.x + 0.8, f.y + 0.5, 3.4 * flick, true);
        else if (f.kind !== 'barricade') this.light(f.x + 0.5, f.y + 0.5, 1.8, true);
      }
      for (const n of sc.atlas.npcs.values()) {
        const v = sc.live.view(n);
        if (v.live && this.visible(v.x, v.y, 2)) this.light(v.x, v.y, 1.5, false);
      }
    }
    for (const lm of sc.landmarks.values()) {
      if (!lm.active || !this.visible(lm.x + 0.5, lm.y + 0.5, 4)) continue;
      if (lm.kind === 'dungeon') this.light(lm.x + 0.5, lm.y + 0.5, 3 * (1 + 0.06 * Math.sin(now * 0.003)), false, GATE_RGB);
      else this.light(lm.x + 0.5, lm.y + 0.5, 3, true);
    }
  }

  // ---------------------------------------------------------------- overlays

  /** Height of a building's top above the ground, tiles. */
  protected buildingTop(b: BuildingState): number {
    if (isPixelProp(b.type)) {
      const ps = this.propLast.get(b);
      return ps ? (ps.oy * VIEW_PER_PX) / ISO_LIFT : 0.8;
    }
    return STRUCT_TOP[b.type] ?? 1;
  }

  /** Holding a ranged weapon (bow): faint dashed circle of its range around the own player (ground matrix). */
  protected drawBowRange(sc: Scene): void {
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

  /** Hover highlight on the ground (ground matrix): tile diamond, ring under a monster, the tile before a hovered door. */
  protected drawInteraction(sc: Scene, now: number): void {
    const hint = sc.doorHint ? this.exteriors.byId.get(sc.doorHint) : undefined;
    if (hint) this.drawDoorHint(hint, now);
    const h = sc.hover;
    if (!h) return;
    const ctx = this.ctx;
    this.ground();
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
      const id = h.kind === 'site' ? h.site.id : h.b.type === 'core' ? h.b.id : null;
      if (id) {
        const e = this.exteriors.byId.get(id);
        if (e && id !== sc.doorHint) rrect(ctx, e.apron.x + 0.06, e.apron.y + 0.06, 0.88, 0.88, 0.16);
        else ctx.beginPath();
      } else if (h.kind === 'building') rrect(ctx, h.b.x + 0.02, h.b.y + 0.02, 0.96, 0.96, 0.12);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  protected bar(x: number, y: number, w: number, ratio: number, color?: string): void {
    const ctx = this.ctx;
    const r = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = color ?? (r > 0.5 ? '#5fd35f' : r > 0.25 ? '#e8c840' : '#e85040');
    ctx.fillRect(x, y, w * r, 4);
  }

  protected label(text: string, x: number, y: number, color: string, size = 12, weight = 600): void {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${UI_FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  /** Keys of the own party (name colour). */
  private mates: ReadonlySet<string> = new Set();

  /** Health (when hurt, or with the name) and name plate. The own character's name is never shown: it is in the HUD. */
  protected drawPlayerLabel(p: PlayerView, named = true): void {
    if (!this.visible(p.x, p.y, 2)) return;
    const ctx = this.ctx;
    const [x, top] = this.project(p.x, p.y, p.state.dead || p.state.sleep ? 0.45 : PLAYER_TOP);
    const barY = top - 9;
    if (named || p.state.hp < p.state.maxHp || p.state.sh) this.bar(x - 17, barY, 34, p.state.hp / Math.max(1, p.state.maxHp));
    if (p.state.sh) {
      ctx.fillStyle = '#7cc4ff';
      ctx.fillRect(x - 17, barY - 3, 34 * Math.min(1, p.state.sh), 2);
    }
    if (!named) return;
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
    const mile = p.npc ? null : milestoneAt(p.state.level ?? 1);
    this.label(lv, left, baseY, mile && mile.level >= 20 ? mile.color : '#8fd0ff', 10, 700);
    this.label(name, left + lvW + 4, baseY, p.state.dead ? '#aaaaaa' : !p.npc && this.mates.has(p.state.name.toLowerCase()) ? PARTY_COLOR : p.state.admin ? '#ffd76a' : '#ffffff');
    ctx.textAlign = 'center';
    if (p.state.town) this.label(`«${p.state.town}»`, x, baseY - 14, '#9be08a', 10, 600);
    // Level milestones from 20 on carry a title.
    if (mile && mile.level >= 20) this.label(`${mile.icon} ${mile.title}`, x, baseY - (p.state.town ? 27 : 14), mile.color, 10, 700);
  }

  /** Monster name plate shown: bosses, elite / champion, hurt, hovered, or with statuses. */
  protected plateShown(m: MonsterView, hovered: boolean): boolean {
    const def = MONSTERS[m.state.kind];
    if (!def) return false;
    if (def.nestBoss || def.dungeonBoss || def.boss) return true;
    if (!hudPrefs.enemyBars) return hovered; // HUD settings: "Thanh máu quái" off
    return hovered || !!m.state.tier || m.state.hp < m.state.maxHp || !!(m.state.st && m.state.st.length);
  }

  /** A row of small status icons centered at (x, y) (CSS px). */
  protected drawStatusIcons(st: StatusId[] | undefined, x: number, y: number): void {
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

  protected drawLabels(sc: Scene, now: number): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';

    for (const b of this.damagedBuildings) {
      if (b.type === 'core') continue;
      const r = b.hp / Math.max(1, b.maxHp);
      const [x, y] = this.project(b.x + 0.5, b.y + 0.5, this.buildingTop(b));
      this.bar(x - 14, y - 7, 28, r, r > 0.5 ? '#d0a060' : r > 0.25 ? '#e8a040' : '#e85040');
    }
    for (const n of this.damagedNodes) {
      const [x, y] = this.project(n.x + 0.5, n.y + 0.5, floraTop(n.kind));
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
        this.poiseBar(m, mx - w / 2, y + 10, w);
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
      this.poiseBar(m, mx - w / 2, y + 6, w);
      const lv = m.state.lv ? `Lv${m.state.lv} ` : '';
      const tierTag = tier ? `${tier === 'champion' ? '★' : '◆'} ` : '';
      let mods = '';
      if (m.state.mods) for (const md of m.state.mods) mods += MONSTER_MODS[md]?.icon ?? '';
      this.label(`${tierTag}${lv}${def.name}${mods ? ' ' + mods : ''}${m.state.minion ? ' ·' : ''}`, mx, y - 4, tcol, tier ? 11 : 10, tier ? 800 : 700);
      this.drawStatusIcons(m.state.st, mx, y - 19);
    }
    for (const lm of sc.landmarks.values()) {
      if (lm.kind === 'dungeon') {
        if (!this.visible(lm.x + 0.5, lm.y + 0.5, 3)) continue;
        // The gate of a cleared lair is described by the lair's own label (drawAtlasLabels): only its E prompt here.
        if (lm.permanent && lm.lair && sc.atlas?.lairs.has(lm.lair) && !sc.dungeon) {
          continue;
        }
        this.drawGateLabel(sc, lm, now);
        continue;
      }
      if (!this.visible(lm.x + 0.5, lm.y + 0.5, 3)) continue;
      const [x, y] = this.project(lm.x + 0.5 - 2, lm.y + 0.5 - 2, 1.2);
      this.label(lm.name, x, y, lm.active ? '#ffd27a' : '#b8b8b8', 13, 700);
    }
    if (sc.dungeon) this.drawDungeonLabels(sc.dungeon, now);
    if (sc.atlas && !sc.dungeon) this.drawAtlasLabels(sc, now);
    if (!sc.dungeon) this.drawZoneLabels(sc);
    this.drawDoorNames(sc);
    if (!sc.dungeon) {
      for (const { t, sp } of this.objects.list) {
        const l = t.link;
        if (!l || Math.hypot(l.x + 0.5 - sc.self.x, l.y + 0.5 - sc.self.y) > LINK_NAME_RANGE) continue;
        const [x, y] = this.project(l.x + 0.5, l.y + 0.5, sp.tall + 0.15);
        const ok = sc.zone.level >= l.level;
        this.label(`${LINK_KINDS[l.kind].icon} ${l.to}${ok ? '' : ` · 🔒 cấp ${l.level}`}`, x, y, ok ? '#ffe9c0' : '#ff9a88', 12, 700);
      }
    }

    for (const m of sc.minions.values()) {
      // Own minions always show their health, others only when hurt.
      const own = m.state.owner === sc.self.id;
      if ((!own && m.state.hp >= 1) || !MINIONS[m.state.kind] || !this.visible(m.x, m.y, 1)) continue;
      const [x, y] = this.project(m.x, m.y, minionTop(m.state.kind));
      this.bar(x - 11, y - 6, 22, m.state.hp, own ? '#6ee07a' : '#8ab890');
    }
    this.mates = sc.partyKeys;
    for (const p of sc.players.values()) this.drawPlayerLabel(p, Math.hypot(p.x - sc.self.x, p.y - sc.self.y) <= PLAYER_NAME_RANGE);
    this.drawPlayerLabel(sc.self, false);
    sc.treasures.drawScreen(ctx, this, sc.self, now);

    const h = sc.hover;
    if (h) {
      if (h.kind === 'node') {
        const [x, y] = this.project(h.node.x + 0.5, h.node.y + 0.5, floraTop(h.node.kind));
        this.label(NODES[h.node.kind].name, x, y - 12, h.inRange ? '#ffffff' : '#ffb0b0', 11);
      } else if (h.kind === 'monster') {
        const why = h.blocked === 'ammo' ? ' · hết mũi tên' : '';
        const def = MONSTERS[h.m.state.kind];
        const lord = def.nestBoss || def.dungeonBoss || def.boss;
        const [x, y] = this.project(h.m.x, h.m.y, monsterTop(h.m.state.kind, h.m.state.tier) + (FLY_HEIGHT[h.m.state.kind] ?? 0) * 0.4);
        // The name plate already names it: only the reason it cannot be hit, above the plate.
        const plate = !h.m.state.hide && this.plateShown(h.m, true);
        if (!plate) this.label(def.name + why, x, y - 10, h.inRange ? '#ffdddd' : '#ffb0b0', 11);
        else if (why) this.label(why.replace(' · ', ''), x, y - (lord ? 50 : h.m.state.st?.length ? 46 : 34), h.inRange ? '#ffdddd' : '#ffb0b0', 11);
      } else if (h.kind === 'building' && h.b.type !== 'core') {
        let text = `${BUILDINGS[h.b.type].icon} ${BUILDINGS[h.b.type].name}`;
        if (isCraftStation(h.b.type)) text += ` · Cấp ${stationLevel(h.b.type, h.b.lvl)}`;
        const [x, y] = this.project(h.b.x + 0.5, h.b.y + 0.5, this.buildingTop(h.b));
        const note = sc.useNote(h.b);
        this.label(text, x, y - (note ? 25 : 12), h.inRange ? '#ffe9a8' : '#ffb0b0', 11);
        if (note) this.label(note, x, y - 12, note.startsWith('🔒') ? '#ffb0b0' : '#a8f0dc', 10.5);
      }
    }
  }

  /** Boss HP bar: taller, framed, with the percentage. */
  /** Thin line under the health bar: poise left (white-gold); full and pulsing while staggered. */
  protected poiseBar(m: MonsterView, x: number, y: number, w: number): void {
    const st = m.state;
    if (!st.stg && (st.ps === undefined || st.ps >= 1)) return;
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x - 1, y - 1, w + 2, 4);
    ctx.fillStyle = st.stg ? `rgba(255,240,160,${(0.65 + 0.35 * Math.sin(performance.now() * 0.02)).toFixed(3)})` : '#ffe9a0';
    ctx.fillRect(x, y, w * (st.stg ? 1 : Math.max(0, st.ps ?? 1)), 2);
  }

  protected bigBar(x: number, y: number, w: number, ratio: number, color: string): void {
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
  protected inReach(sc: Scene, x: number, y: number): boolean {
    return Math.hypot(x + 0.5 - sc.self.x, y + 0.5 - sc.self.y) <= INTERACT_RANGE;
  }

  /** Dungeon gate: name (+ strength), time left, deepest floor, players inside; "E" prompt in reach. */
  protected drawGateLabel(sc: Scene, lm: Landmark, now: number): void {
    const [x, y] = this.project(lm.x + 0.5, lm.y + 0.5, 2.1);
    const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + lm.x);
    const p = powerText(lm.rank);
    this.label(`⛓ ${lm.permanent && lm.name ? lm.name : 'Cổng hầm ngục'}${p ? ` ${p}` : ''}`, x, y - 14, `rgba(${Math.round(215 * pulse)},${Math.round(170 * pulse)},255,1)`, 14, 800);
    const reached = lm.reached ?? 0;
    const parts = [lm.permanent ? '♾ mở mãi' : `⏳ ${clockText(gateLeft(sc, lm, now))}`, reached > 0 ? `sâu nhất tầng ${reached}/${DUNGEON_FLOORS}` : 'chưa ai vào'];
    if (lm.inside) parts.push(`👥 ${lm.inside}`);
    this.label(parts.join(' · '), x, y, '#e2d4ff', 11, 700);
  }

  /** Lair names (danger, status, progress), NPC name plates (role icon, quest mark), note prompts. */
  protected drawAtlasLabels(sc: Scene, now: number): void {
    const atlas = sc.atlas!;
    const self = sc.self;
    for (const l of atlas.lairs.values()) {
      if (l.hidden || !this.visible(l.x + 0.5, l.y + 0.5, 2)) continue;
      const theme = LAIR_THEMES[l.theme];
      const [x, y] = this.project(l.x + 0.5, l.y + 0.5, LAIR_TOP[l.theme] + 0.2);
      const danger = `Nguy hiểm ${Math.max(1, Math.min(5, l.danger))}/5`;
      const active = l.status === 'active';
      const pulse = 0.75 + 0.25 * Math.sin(now * 0.004 + l.x);
      this.label(`${theme?.icon ?? '⛓'} ${l.name}`, x, y - 16, active ? `rgba(255,${Math.round(120 * pulse)},${Math.round(100 * pulse)},1)` : '#c8d8b8', 13, 800);
      let sub = active ? `${danger} · đang bị chiếm` : '✔ Đã dọn sạch';
      if (!active) {
        const gate = sc.landmarks.get(l.dungeon ?? `dg_${l.id}`);
        if (gate) {
          const p = powerText(gate.rank);
          this.label(`⛓ ${l.dungeonName ?? gate.name}${p ? ` ${p}` : ''}`, x, y - 30, '#d7aaff', 12, 800);
          sub += ` · ${(gate.reached ?? 0) > 0 ? `sâu nhất tầng ${gate.reached}/${DUNGEON_FLOORS}` : 'chưa ai vào hầm'}${gate.inside ? ` · 👥 ${gate.inside}` : ''}`;
        }
      }
      if (active && l.total) sub += ` · còn ${l.left ?? l.total}/${l.total}`;
      if (l.inside) sub += ` · 👥 ${l.inside}`;
      this.label(sub, x, y - 2, active ? '#ffc8b8' : '#d8e8c8', 11, 700);
    }
    // Settlement structures: a bar while damaged, name and cost when close.
    for (const fx of sc.live.fixtures.values()) {
      if (fx.hp >= fx.maxHp || !this.visible(fx.x + 0.5, fx.y + 0.5, 1)) continue;
      const def = FIXTURES[fx.kind];
      const [x, top] = this.project(fx.x + 0.5, fx.y + 0.5, fx.hp > 0 ? FIXTURE_TOP[fx.kind] : 0.6);
      const r = fx.hp / Math.max(1, fx.maxHp);
      this.bar(x - 18, top - 8, 36, r, r > 0.5 ? '#d0a060' : r > 0.25 ? '#e8a040' : '#e85040');
      if (Math.hypot(fx.x + 0.5 - self.x, fx.y + 0.5 - self.y) <= NPC_NAME_RANGE) this.label(`${def.icon} ${def.name}${fx.hp > 0 ? '' : ' · đổ nát'}`, x, top - 12, fx.hp > 0 ? '#f0dcb4' : '#ff9a86', 11, 700);
      if (sc.careHint?.id === fx.id) {
        const [, by] = this.project(fx.x + 0.5, fx.y + 0.5, 0);
        this.label(withKeys(sc.careHint.text), x, by + 24, sc.careHint.ok ? '#fff2a8' : '#ffb0a0', 12, 800);
      }
    }
    // People: the nearest one in reach gets the prompt; a care prompt replaces it.
    let talk: string | null = null;
    if (!sc.careHint) {
      let bd = NPC_TALK_RANGE;
      for (const n of atlas.npcs.values()) {
        if (n.at && !this.world.room) continue;
        const d = Math.hypot(n.x - self.x, n.y - self.y);
        if (d <= bd && !sc.live.down(n.id)) {
          bd = d;
          talk = n.id;
        }
      }
    }
    for (const n of atlas.npcs.values()) {
      if (n.at && !this.world.room) continue;
      const v = sc.live.view(n);
      if (!this.visible(v.x, v.y, 2)) continue;
      const l = v.live;
      const lying = !!(v.state.dead || v.state.sleep);
      const [x, top] = this.project(v.x, v.y, lying ? 0.5 : PLAYER_TOP);
      const role = NPC_ROLES[n.role];
      const hurt = !!l && l.hp < l.maxHp;
      const care = sc.careHint?.id === n.id;
      const near = Math.hypot(v.x - self.x, v.y - self.y) <= NPC_NAME_RANGE;
      let y = top - 6;
      if (l && hurt) {
        this.bar(x - 17, top - 9, 34, l.hp / Math.max(1, l.maxHp));
        y = top - 13;
      }
      // State bubble: only states the player should react to (sleepers already breathe "z" bubbles).
      const icon = l && l.st !== 'REST' ? NPC_STATES[l.st].icon : '';
      // Names: calm people nearby; during a fight only the one in reach, so the bubbles stay readable. Role line in reach.
      const picked = care || talk === n.id;
      if (picked || (near && !icon)) {
        this.label(`${role?.icon ?? ''} ${n.name}`, x, y, v.state.dead ? '#ff9a86' : '#bfe8ff', 12, 700);
        y -= 14;
        if (picked) {
          this.label(role?.name ?? '', x, y, '#9ab8c8', 10, 600);
          y -= 14;
        }
      } else y -= 6;
      if (icon) {
        const pop = l!.st === 'DEAD' ? 1 + 0.12 * Math.sin(now * 0.008) : 1;
        this.npcBubble(icon, x, y - 8, l!.st === 'DEAD' || l!.st === 'ALERT' || l!.st === 'FLEE', pop);
        y -= 26;
      }
      if (n.mark && l?.st !== 'DEAD') {
        const bob = Math.sin(now * 0.006 + n.look) * 3;
        this.label(n.mark === 'offer' ? '❗' : '❓', x, y - 2 + bob, n.mark === 'offer' ? '#ffd24a' : '#8fe0ff', 20, 900);
      }
      // Talking is in the HUD's [E] line; only the first-aid hint stands by the figure.
      if (care) {
        const [, by] = this.project(v.x, v.y, 0);
        this.label(withKeys(sc.careHint!.text), x, by + (lying ? 28 : 18), sc.careHint!.ok ? '#fff2a8' : '#ffb0a0', 12, 800);
      }
    }
  }

  /** Small round speech bubble with a state icon, tail down; (x, y) = its center. */
  protected npcBubble(icon: string, x: number, y: number, urgent: boolean, k: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = urgent ? '#fff0e8' : '#f4efe2';
    ctx.strokeStyle = urgent ? '#d83a2a' : '#4a4038';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 11 * k, Math.PI * 0.62, Math.PI * 0.38 + Math.PI * 2);
    ctx.lineTo(x, y + 16 * k);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawEmoji(ctx, icon, x, y, 14 * k);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
  }

  /** Dungeon floor: exit portal and stairs labels. */
  protected drawDungeonLabels(d: DungeonView, now: number): void {
    const ex = d.exit;
    if (this.visible(ex.x + 0.5, ex.y + 0.5, 3)) {
      const [x, y] = this.project(ex.x + 0.5, ex.y + 0.5, 1.9);
      this.label('🌀 Lối ra', x, y, '#a8d4ff', 13, 800);
    }
    const st = d.stairs;
    if (st && this.visible(st.x + 0.5, st.y + 0.5, 3)) {
      const [x, y] = this.project(st.x + 0.5, st.y + 0.5, 1.3);
      if (d.cleared) {
        const pulse = 0.8 + 0.2 * Math.sin(now * 0.006);
        this.label(`⬇ Xuống tầng ${d.floor + 1}`, x, y, `rgba(255,${Math.round(214 * pulse)},${Math.round(110 * pulse)},1)`, 14, 800);
      } else {
        this.label('🔒 Cầu thang · hạ Chúa hầm ngục để mở', x, y, '#bdb4c8', 12, 700);
      }
    }
  }

  /** The monster is attacking the own house (MonsterState.raid). */
  protected raidsHome(sc: Scene, m: MonsterView): boolean {
    return !!sc.home && m.state.raid === sc.home.id;
  }

  /** Bobbing red "⚔ + ▼" over a monster attacking the own house; (x, y) = screen point just above its head. */
  protected drawRaidMarker(x: number, y: number, now: number): void {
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
   * attacking the own home (red, pulsing) so you know where the raid comes from.
   */
  protected drawCompass(sc: Scene): void {
    this.badges = [];
    this.goalArrows(sc);
    // Last, so they make room for the others.
    if (!sc.world.room) this.partyArrows(sc, !!sc.dungeon);
  }

  /** Edge badges drawn this frame (CSS px). */
  private badges: [number, number][] = [];

  private goalArrows(sc: Scene): void {
    const dg = sc.dungeon;
    if (dg) {
      // Open stairs (or, once the last floor is cleared, the exit) when off-screen.
      if (dg.cleared && dg.stairs) this.edgeArrow(sc, dg.stairs.x + 0.5, dg.stairs.y + 0.5, '⬇️', '#ffd24a', 'Cầu thang · ');
      else if (dg.cleared) this.edgeArrow(sc, dg.exit.x + 0.5, dg.exit.y + 0.5, '🌀', '#7ab8ff', 'Lối ra · ');
      return;
    }
    // A settlement under attack nearby, while its square is off-screen.
    const layer = layerAt(sc.self.x, sc.self.y);
    for (const al of sc.live.alerts.values()) {
      if (layerAt(al.x, al.y) !== layer) continue;
      if (Math.hypot(al.x - sc.self.x, al.y - sc.self.y) <= SETTLE_ARROW_RANGE) this.edgeArrow(sc, al.x, al.y, '🔔', al.kind === 'raid' ? '#ff5a46' : '#ffb04a', '');
    }
    const to = currentGuide();
    const way = to && wayTo('guide', sc.self, to);
    if (to && way) this.edgeArrow(sc, way.x + 0.5, way.y + 0.5, way.via ?? '📍', '#ffd24a', `${to.name.length > 18 ? `${to.name.slice(0, 17)}…` : to.name} · `);
    const home = sc.home;
    if (!home) return;
    const back = wayTo('home', sc.self, home);
    if (back) this.edgeArrow(sc, back.x + 0.5, back.y + 0.5, back.via ?? '🏠', '#7fe07a', 'Nhà · ');
    const now = performance.now();
    const red = `rgba(255,${Math.round(60 + 40 * Math.sin(now * 0.012))},45,1)`;
    for (const m of sc.monsters.values()) {
      if (this.raidsHome(sc, m)) this.edgeArrow(sc, m.x, m.y, RAID_EMOJI[m.state.kind] ?? beastIcon(m.state.kind), red, '⚔ ');
    }
  }

  /** Party members off-screen: a small badge at the edge with name and distance, pushed apart when two would cover each other. */
  private partyArrows(sc: Scene, sameMap: boolean): void {
    const layer = layerAt(sc.self.x, sc.self.y);
    for (const m of partySpots(sc, sameMap)) if (sameMap || layerAt(m.x, m.y) === layer) this.edgeArrow(sc, m.x, m.y, m.dead ? '💀' : m.icon, m.dead ? '#b8b8b8' : PARTY_COLOR, '', m.name);
  }

  /** `mate`: name of a party member (small badge). */
  protected edgeArrow(sc: Scene, wx: number, wy: number, emoji: string, color: string, prefix: string, mate?: string): void {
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
    const touchPortrait = H > W && isTouchDevice(); // hotbar lifted above the buttons
    const avoid: [number, number, number, number][] = [
      [0, 0, Math.min(300, W * 0.44), 370],
      [W - 300, 0, W, sc.dungeon ? 340 : 170], // + the dungeon box under the top-right buttons
      [W - 170, H / 2 - 150, W, H / 2 + 150],
      [W / 2 - 220, H - (touchPortrait ? 365 : 160), W / 2 + 220, H], // hotbar + skill bar
      [W - 210, H - 230, W, H],
    ];
    const blocked = (x: number, y: number) => avoid.some(([x0, y0, x1, y1]) => x > x0 - 22 && x < x1 + 22 && y > y0 - 22 && y < y1 + 44);
    // ...but never onto the player itself.
    const kMin = Math.min(k, 72 / Math.max(1, Math.hypot(dx, dy)));
    while (k > kMin && blocked(cx + dx * k, cy + dy * k)) k = Math.max(kMin, k * 0.95);
    let px = cx + dx * k;
    let py = cy + dy * k;
    // Small view: the story card reaches almost to the player; go below it.
    const [, , cardR, cardB] = avoid[0];
    if (px < cardR && py < cardB + 24 && cardB + 24 < H - 180) py = cardB + 24;
    const dist = Math.round(Math.hypot(wx - sc.self.x, wy - sc.self.y));
    const s = mate ? 0.72 : 1;
    if (mate) {
      const hit = () => this.badges.some(([ox, oy]) => Math.abs(ox - px) < 66 && Math.abs(oy - py) < 58);
      // Along the edge it sits on: sideways at the top and bottom, toward the middle at the sides.
      const flat = my * Math.abs(dx) < mx * Math.abs(dy);
      const step = flat ? (dx < 0 ? -33 : 33) : py < H / 2 ? 29 : -29;
      for (let i = 0; i < 6 && hit(); i++) flat ? (px += step) : (py += step);
    }
    this.badges.push([px, py]);
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(s, s);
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
    drawEmoji(ctx, emoji, px, py, 22 * s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    if (mate) {
      this.label(mate.length > 14 ? `${mate.slice(0, 13)}…` : mate, px, py + 26, color, 10.5, 700);
      this.label(`${dist} m`, px, py + 38, '#d8fff6', 10, 600);
    } else this.label(`${prefix}${dist} m`, px, py + 34, color, 11, 700);
  }
}

/** Light pools are drawn a bit larger than their radius in tiles, and a bit taller than the flat ground ellipse
 * (ISO_H / ISO_W) so that upright things near a light are lit too. */
const LIGHT_GROW = 1.15;
const LIGHT_SQUASH = (ISO_H / ISO_W) * 1.3;

/** Edge-arrow emoji for a monster attacking the own house. */
const RAID_EMOJI: Partial<Record<MonsterKind, string>> = {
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
  rock_golem: '🗿',
  deer: '🦌',
  lair_core: '💓',
  lair_egg: '🥚',
  lair_totem: '🗿',
};

/** Harvest item per planted seed (ripe-crop marker). */
const CROP_OUT = new Map<string, ItemId>(CROPS.map((c) => [c.seed, c.out]));
