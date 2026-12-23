/**
 * Minimap (bottom-right HUD corner) and the big map (M), atlas 2026-12-18.
 *
 * - Both maps are turned 45° like the iso game view (screen up = world (−1, −1)); markers and labels stay upright.
 * - The terrain is rendered once into an offscreen canvas (BASE_PX px per tile, colors per Terrain); the fog of war
 *   (game.atlas.explored, one bit per EXPLORE_CELL² cell) is a small canvas drawn scaled over it, rebuilt only when
 *   atlas.version changes. Unexplored cells are dark parchment; known locations still show their icon and label.
 * - The big map has a camera (center + pixels per tile): drag / one finger pans, wheel / pinch / buttons zoom (from
 *   "whole world" to MAX_PPT px per tile), click / tap on a location or lair opens an info card. Its static layers are
 *   cached in a canvas and redrawn only when atlas.version, the landmarks, the cores or the camera change; the
 *   moving markers (you, players, pulses) are drawn on top at ~10 Hz.
 * - The corner minimap is the same layers around the player at a fixed zoom.
 * - On a dungeon / lair floor (scene.dungeon) the map is that floor: walls, floor, exit and stairs; no fog.
 * Hidden places are never drawn before they are in game.atlas (the server does not send them).
 */
import { currentGuide, setGuide } from '../game/guide';
import {
  DUNGEON_FLOORS,
  lairLevel,
  EARLY_DAYS,
  EXPLORE_CELL,
  HOME_CLAIM_RADIUS,
  LOCATION_KINDS,
  LAIR_THEMES,
  NPC_ROLES,
  REGIONS,
  SAFE_RADIUS,
  TREASURES,
  Terrain,
  getBit,
  regionAt,
  CELESTIAL_RADIUS,
  RING_ORDER,
  START_FRAC,
  ZONES,
  gateLevelAt,
  zoneAt,
} from '../../../shared/index';
import { PALETTES, ZONE_TERRAIN_MAP, zoneGrid, zoneOfTile } from '../game/zonePalette';
import { ZONE_ORDER as ZONE_ORDER_IDS } from '../../../shared/index';
import type { BiomeId, DungeonView, LairState, LocationKind, MapLocation, NpcState, QuestView } from '../../../shared/index';
import { PARTY_COLOR, partySpots } from '../game/party';
import { gateLeft, type Scene } from '../game/render';
import { emojiSprite } from '../game/sprites';
import { TIER_COLOR, type Treasures } from '../game/treasures';
import { nameColor, tileHash } from '../util/color';
import { el } from '../util/dom';
import type { LiveNpcs } from '../game/npcs';
import type { ClientAtlas } from './atlasUi';
import { clockText, lairObjectiveText, powerText } from './dungeon';
import { Panel } from './panel';
import './minimap.css';
import './atlas.css';

/** What the map reads from the game (Game satisfies it; `atlas` is C1's game.atlas, missing on old builds). */
export type MapScene = Pick<
  Scene,
  'world' | 'self' | 'players' | 'landmarks' | 'time' | 'username' | 'townId' | 'home' | 'nameOf' | 'dungeon' | 'landmarkAt' | 'zone' | 'party' | 'partyKeys'
> & { readonly atlas?: ClientAtlas | null; readonly live?: LiveNpcs };

type RGB = [number, number, number];
type G = CanvasRenderingContext2D;

/** Pixels per tile of the pre-rendered terrain (big worlds: fewer, 768² × 2² px ≈ 9 MB instead of 38 MB). */
const BASE_PX = 4;
const BASE_PX_BIG = 2;
function basePx(world: { w: number; h: number }): number {
  return Math.max(world.w, world.h) > 512 ? BASE_PX_BIG : BASE_PX;
}
const REDRAW_MS = 100;
/** Big map zoom, CSS px per tile. */
const MAX_PPT = 12;
const MIN_PPT_CAP = 2;
/** Corner minimap zoom, CSS px per tile (about 100 tiles across). */
const MINI_PPT = 1.7;
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const SEA = '#17283a';
const FOG_RGB = [26, 21, 15] as const;

export const BIOME_TINT: Record<BiomeId, string> = { forest: '#56b84a', rocky: '#c2b49c', meadow: '#ecd55a' };
const OWN_HOUSE = '#ffd24a';
const MATE_HOUSE = '#8be07a';
const GATE_FILL = 'rgba(70,20,120,0.85)';
const GATE_STROKE = '#c48aff';
const EXIT_COLOR = '#6ab4ff';
const STAIRS_OPEN = '#ffd24a';
const STAIRS_LOCKED = '#8a8296';
const LAIR_RED = '#e0402e';
const GOLD = '#ffd24a';

/** Map colors per Terrain (all 17). */
export const MAP_PAL: Record<number, RGB> = {
  [Terrain.Grass]: [96, 150, 64],
  [Terrain.Water]: [50, 100, 156],
  [Terrain.Sand]: [214, 196, 138],
  [Terrain.Forest]: [50, 92, 38],
  [Terrain.Rocky]: [138, 128, 112],
  [Terrain.DungeonFloor]: [104, 96, 112],
  [Terrain.DungeonWall]: [30, 26, 36],
  [Terrain.Mountain]: [104, 92, 84],
  [Terrain.Shallow]: [96, 156, 186],
  [Terrain.Road]: [176, 156, 120],
  [Terrain.Pavement]: [128, 126, 132],
  [Terrain.Floor]: [156, 128, 92],
  [Terrain.Wall]: [56, 46, 40],
  [Terrain.Bridge]: [150, 108, 66],
  [Terrain.BrokenBridge]: [176, 64, 50],
  [Terrain.Farmland]: [134, 112, 64],
};
const DEEP_WATER: RGB = [38, 78, 130];

/** The Minimap of each scene (openMap finds it from the game). */
const registry = new WeakMap<object, Minimap>();
export function minimapOf(sc: object): Minimap | undefined {
  return registry.get(sc);
}

// ---------------------------------------------------------------- camera

interface Cam {
  /** World tile at the canvas center. */
  cx: number;
  cy: number;
  /** Device px per tile. */
  ppt: number;
  /** Canvas size, device px. */
  W: number;
  H: number;
}
const C45 = Math.SQRT1_2;
function sx(c: Cam, x: number, y: number): number {
  return c.W / 2 + c.ppt * C45 * (x - c.cx - (y - c.cy));
}
function sy(c: Cam, x: number, y: number): number {
  return c.H / 2 + c.ppt * C45 * (x - c.cx + (y - c.cy));
}
/** Device px → world tile. */
function toWorld(c: Cam, px: number, py: number): { x: number; y: number } {
  const dx = (px - c.W / 2) / (c.ppt * C45);
  const dy = (py - c.H / 2) / (c.ppt * C45);
  return { x: c.cx + (dx + dy) / 2, y: c.cy + (dy - dx) / 2 };
}
function worldMatrix(g: G, c: Cam): void {
  const k = c.ppt * C45;
  g.setTransform(k, k, -k, k, sx(c, 0, 0), sy(c, 0, 0));
}

/** A clickable marker of the big map (device px). */
interface Hit {
  x: number;
  y: number;
  r: number;
  kind: 'loc' | 'lair' | 'npc';
  id: string;
}

// ---------------------------------------------------------------- Minimap

export class Minimap {
  /** Corner widget: add with hud.addOverlay(). */
  readonly root: HTMLElement;
  /** Big map panel: put it in the game's panels record. */
  readonly panel: MapPanel;
  private readonly mini: HTMLCanvasElement;
  private readonly coords: HTMLElement;
  private readonly base: HTMLCanvasElement;
  private fog: HTMLCanvasElement | null = null;
  private fogVersion = -1;
  private lastDraw = -1e9;
  private lastFull = -1e9;
  private coordText = '';

  constructor(
    private readonly sc: MapScene,
    private readonly treasures: Treasures,
    openFull: () => void,
    onClose: () => void,
  ) {
    registry.set(sc, this);
    this.base = renderTerrain(sc.world);
    this.mini = el('canvas', { class: 'minimap-canvas' });
    this.coords = el('span', { class: 'minimap-coords' });
    const dg = sc.dungeon;
    const title = dg ? (dg.lair ? `Bản đồ ổ quái ([[map]])` : 'Bản đồ tầng hầm ngục ([[map]])') : 'Bản đồ thế giới ([[map]])';
    this.root = el('div', { class: 'minimap', title, onclick: () => openFull() }, [
      this.mini,
      el('div', { class: 'minimap-cap' }, [el('span', {}, [el('kbd', { text: 'M' }), dg ? (dg.lair ? ' Ổ quái' : ` Tầng ${dg.floor}`) : ' Bản đồ']), this.coords]),
    ]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panel = new MapPanel(this, onClose, dg);
  }

  get scene(): MapScene {
    return this.sc;
  }

  /** Every frame; the minimap redraws at most every REDRAW_MS, the big map right away when its camera moved. */
  update(now: number): void {
    if (this.panel.isOpen && (this.panel.camDirty || now - this.lastFull >= REDRAW_MS)) {
      this.lastFull = now;
      this.panel.draw(now);
    }
    if (now - this.lastDraw < REDRAW_MS) return;
    this.lastDraw = now;
    const self = this.sc.self;
    const zi = this.sc.dungeon || !zoneGrid(this.sc.world) ? null : ZONES[zoneOfTile(this.sc.world, Math.floor(self.x), Math.floor(self.y))];
    const ct = `${zi ? `${zi.icon} ` : ''}${Math.floor(self.x)}, ${Math.floor(self.y)}`;
    if (ct !== this.coordText) {
      this.coordText = ct;
      this.coords.textContent = ct;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const css = this.mini.clientWidth || 172;
    const D = Math.round(css * dpr);
    if (D <= 0) return;
    if (this.mini.width !== D || this.mini.height !== D) {
      this.mini.width = D;
      this.mini.height = D;
    }
    const g = this.mini.getContext('2d');
    if (!g) return;
    const w = this.sc.world;
    const ppt = this.sc.dungeon ? (D / (Math.max(w.w, w.h) * Math.SQRT2)) * 1.0 : MINI_PPT * dpr;
    const cam: Cam = this.sc.dungeon ? { cx: w.w / 2, cy: w.h / 2, ppt, W: D, H: D } : { cx: self.x, cy: self.y, ppt, W: D, H: D };
    this.drawStatic(g, cam, dpr, false, now, null);
    this.drawDynamic(g, cam, dpr, false, now);
  }

  /** In a room: there is no map of it, the big map stays closed. */
  get indoors(): boolean {
    return !!this.sc.world.room;
  }

  /** Has the player (or the town) seen this tile? */
  private seen(x: number, y: number): boolean {
    const a = this.scene.atlas;
    return !a || getBit(a.explored, Math.floor(y / EXPLORE_CELL) * Math.ceil(this.scene.world.w / EXPLORE_CELL) + Math.floor(x / EXPLORE_CELL));
  }

  /** The fog canvas (one px per explore cell; unexplored = dark), rebuilt when atlas.version changes. */
  fogCanvas(): HTMLCanvasElement | null {
    const a = this.sc.atlas;
    if (!a || this.sc.dungeon || !a.cellsW) return null;
    if (this.fog && this.fogVersion === a.version) return this.fog;
    const c = this.fog ?? document.createElement('canvas');
    const cw = a.cellsW;
    const ch = a.cellsH || a.cellsW;
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(cw, ch);
      for (let i = 0; i < cw * ch; i++) {
        const o = i * 4;
        img.data[o] = FOG_RGB[0];
        img.data[o + 1] = FOG_RGB[1];
        img.data[o + 2] = FOG_RGB[2];
        img.data[o + 3] = getBit(a.explored, i) ? 0 : 236;
      }
      g.putImageData(img, 0, 0);
    }
    this.fog = c;
    this.fogVersion = a.version;
    return c;
  }

  /**
   * Terrain, fog, claims, locations, lairs, gates, bridges, NPCs, quests, cores: everything that only changes with
   * atlas.version / landmarks / cores / the camera. hits (big map) collects the clickable markers.
   */
  drawStatic(g: G, cam: Cam, dpr: number, full: boolean, now: number, hits: Hit[] | null): void {
    const sc = this.sc;
    const world = sc.world;
    const u = dpr;
    const cssPpt = cam.ppt / dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = sc.dungeon ? '#0b0a10' : SEA;
    g.fillRect(0, 0, cam.W, cam.H);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = cssPpt > basePx(world) ? 'low' : 'high';
    worldMatrix(g, cam);
    g.drawImage(this.base, 0, 0, world.w, world.h);
    const fog = this.fogCanvas();
    if (fog) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(fog, 0, 0, fog.width * EXPLORE_CELL, fog.height * EXPLORE_CELL);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const X = (x: number, y: number) => sx(cam, x, y);
    const Y = (x: number, y: number) => sy(cam, x, y);

    if (sc.dungeon) {
      this.drawDungeonMarks(g, sc.dungeon, X, Y, u, full, now);
      return;
    }
    const atlas = sc.atlas ?? null;
    /** p: priority when labels collide (higher wins; lower ones are skipped). */
    const labels: { x: number; y: number; t: string; sub?: string; color: string; size: number; p?: number }[] = [];
    if (zoneGrid(world)) drawZoneOverlay(g, cam, u, full, cssPpt, world, labels);

    // Own core: claim circle; days 1..EARLY_DAYS also the safe ring.
    const home = sc.home;
    if (home) {
      const cx = X(home.x + 0.5, home.y + 0.5);
      const cy = Y(home.x + 0.5, home.y + 0.5);
      const R = HOME_CLAIM_RADIUS * cam.ppt;
      g.fillStyle = 'rgba(255,210,74,0.12)';
      g.strokeStyle = 'rgba(255,210,74,0.75)';
      g.lineWidth = 1.2 * u;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (sc.time.day <= EARLY_DAYS) {
        g.setLineDash([4 * u, 3 * u]);
        g.strokeStyle = 'rgba(255,80,64,0.9)';
        g.lineWidth = 1.4 * u;
        g.beginPath();
        g.arc(cx, cy, SAFE_RADIUS * cam.ppt, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
    }

    // Broken bridges.
    if (atlas) {
      for (const b of atlas.bridges.values()) {
        if (!b.broken) continue;
        const bx = X(b.x + 0.5, b.y + 0.5);
        const by = Y(b.x + 0.5, b.y + 0.5);
        if (!onCanvas(cam, bx, by, 20 * u)) continue;
        const s = Math.max(3 * u, Math.min(7 * u, cssPpt * 1.5 * u));
        g.strokeStyle = '#ff4a3a';
        g.lineWidth = 2.2 * u;
        g.beginPath();
        g.moveTo(bx - s, by - s);
        g.lineTo(bx + s, by + s);
        g.moveTo(bx + s, by - s);
        g.lineTo(bx - s, by + s);
        g.stroke();
        if (full && cssPpt >= 3) labels.push({ x: bx, y: by + s + 11 * u, t: `${b.name} (gãy)`, color: '#ffb0a0', size: 10 * u, p: 70 });
      }
    }

    // Locations: icons (always) and labels (by rank vs zoom).
    const minRank = !full ? 6 : cssPpt < 1.4 ? 4 : cssPpt < 2.4 ? 3 : cssPpt < 4.5 ? 2 : cssPpt < 7 ? 1 : 0;
    if (atlas) {
      const locs = [...atlas.locations.values()].sort((a, b) => LOCATION_KINDS[a.kind].rank - LOCATION_KINDS[b.kind].rank);
      for (const loc of locs) {
        const kd = LOCATION_KINDS[loc.kind];
        if (!kd) continue;
        const lx = X(loc.x + 0.5, loc.y + 0.5);
        const ly = Y(loc.x + 0.5, loc.y + 0.5);
        if (!onCanvas(cam, lx, ly, 60 * u)) continue;
        // Districts and small places only when zoomed in enough on the minimap.
        if (!full && kd.rank < 3 && cssPpt < 2.5) continue;
        if (full && loc.kind === 'district' && cssPpt < 1.8) continue;
        const size = (full ? 10 + kd.rank * 2.2 + Math.min(6, cssPpt) : 8 + kd.rank * 1.4) * u;
        if (full && (kd.rank >= 3 || cssPpt >= 3)) {
          // Area of the place.
          g.fillStyle = loc.hostile ? 'rgba(200,40,30,0.10)' : loc.friendly ? 'rgba(120,220,120,0.10)' : 'rgba(255,240,200,0.07)';
          g.strokeStyle = loc.hostile ? 'rgba(255,90,70,0.35)' : loc.friendly ? 'rgba(140,230,140,0.4)' : 'rgba(255,240,200,0.25)';
          g.lineWidth = u;
          g.beginPath();
          g.arc(lx, ly, Math.max(4 * u, loc.r * cam.ppt), 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
        // Zone places (rework phase 5): an attuned waystone glows blue, a gate is red / teal by the own level.
        const ws = loc.kind === 'waystone' ? sc.zone.attuned.has(zoneAt(loc.x + 0.5, loc.y + 0.5, world.w, world.h)) : null;
        const gateNeed = loc.kind === 'zone_gate' ? gateLevelAt(loc.x, loc.y, world.w, world.h) : 0;
        const gateOk = loc.kind === 'zone_gate' ? sc.zone.level >= gateNeed : null;
        g.fillStyle = ws ? 'rgba(14,40,70,0.9)' : loc.friendly ? 'rgba(20,60,24,0.82)' : loc.hostile ? 'rgba(70,14,10,0.82)' : 'rgba(20,16,10,0.78)';
        g.strokeStyle = ws ? '#7ac8ff' : gateOk === false ? '#ff6a50' : gateOk ? '#6ae0c0' : loc.friendly ? '#8be07a' : loc.hostile ? '#ff6a50' : 'rgba(255,240,200,0.75)';
        g.lineWidth = 1.2 * u;
        g.beginPath();
        g.arc(lx, ly, size * 0.62, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        emoji(g, kd.icon, lx, ly, size * 0.92);
        if (hits) hits.push({ x: lx, y: ly, r: size * 0.62, kind: 'loc', id: loc.id });
        if (ws !== null && full && cssPpt >= 1.2) labels.push({ x: lx, y: ly + size * 0.62 + 24 * u, t: ws ? '✨ đã kết nối' : 'chưa kết nối', color: ws ? '#a8dcff' : '#bdb4a4', size: 10 * u, p: 30 });
        if (loc.kind === 'zone_gate') {
          if (full && cssPpt >= 2) labels.push({ x: lx, y: ly + size * 0.62 + 11 * u, t: `Cấp ${gateNeed}`, color: gateOk ? '#a8ffe8' : '#ff9a8a', size: (full ? 11 : 9) * u, p: 75 });
        } else if (full && kd.rank >= minRank) {
          labels.push({ x: lx, y: ly + size * 0.62 + 12 * u, t: loc.name, color: loc.friendly ? '#c8f5b8' : loc.hostile ? '#ffc0b0' : '#f6ecd4', size: (kd.rank >= 4 ? 13 : 11) * u, p: 20 + kd.rank * 10 });
        }
      }

      // Buildings you can enter (zoomed in, explored ground only): a small roof, the name closer still.
      if (full && cssPpt >= 6) {
        for (const b of world.sites) {
          const bx = X(b.x + b.w / 2, b.y + b.h / 2);
          const by = Y(b.x + b.w / 2, b.y + b.h / 2);
          if (!onCanvas(cam, bx, by, 40 * u) || !this.seen(b.apron.x, b.apron.y)) continue;
          const s = Math.min(9, 3 + cssPpt * 0.5) * u;
          houseGlyph(g, bx, by, s, '#c9a27c', 'rgba(20,14,8,0.8)', u * 0.8);
          if (cssPpt >= 9) labels.push({ x: bx, y: by - s * 0.9, t: b.name, color: '#efd9b8', size: 10 * u, p: 4 });
        }
      }

      // NPCs (zoomed in).
      if (full && cssPpt >= 4) {
        for (const n of atlas.npcs.values()) {
          const nx = X(n.x, n.y);
          const ny = Y(n.x, n.y);
          if (!onCanvas(cam, nx, ny, 20 * u)) continue;
          const r = 6 * u;
          g.fillStyle = 'rgba(30,40,60,0.9)';
          g.strokeStyle = '#a8d4ff';
          g.lineWidth = u;
          g.beginPath();
          g.arc(nx, ny, r, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          emoji(g, NPC_ROLES[n.role]?.icon ?? '🙂', nx, ny, r * 1.5);
          if (n.mark) emoji(g, n.mark === 'offer' ? '❗' : '❓', nx + r, ny - r * 1.3, 11 * u);
          if (hits) hits.push({ x: nx, y: ny, r: r + 2 * u, kind: 'npc', id: n.id });
          if (cssPpt >= 7 && !(n.at && cssPpt >= 9)) labels.push({ x: nx, y: ny + r + 10 * u, t: n.name, color: '#cfe6ff', size: 10 * u, p: 5 });
        }
      }

      // Lairs: active red with danger skulls, cleared grey cross + dungeon icon, claimable gold.
      for (const lr of atlas.lairs.values()) {
        const lx = X(lr.x + 0.5, lr.y + 0.5);
        const ly = Y(lr.x + 0.5, lr.y + 0.5);
        if (!onCanvas(cam, lx, ly, 40 * u)) continue;
        const r = (full ? 8 + Math.min(4, cssPpt * 0.5) : 4.5) * u;
        lairGlyph(g, lx, ly, r, u, lr);
        if (hits) hits.push({ x: lx, y: ly, r: r + 3 * u, kind: 'lair', id: lr.id });
        if (full) {
          if (lr.status === 'active' && cssPpt >= 2) text(g, '💀'.repeat(Math.max(1, Math.min(5, lr.danger))), lx, ly - r - 4 * u, '#ffb0a0', 9 * u, 700);
          if (cssPpt >= 3.5 || lr.claimable) labels.push({ x: lx, y: ly + r + 12 * u, t: lr.status === 'cleared' ? (lr.dungeonName ?? lr.name) : lr.name, color: lr.claimable ? '#ffe08a' : lr.status === 'cleared' ? '#cdb8f0' : '#ffb0a0', size: 10 * u, p: lr.claimable ? 95 : 15 });
        }
      }
    }

    // Boss lair and dungeon gates (a cleared lair's permanent gate sits by the lair: only the admin / old gates here).
    for (const lm of sc.landmarks.values()) {
      const cx = X(lm.x + 0.5, lm.y + 0.5);
      const cy = Y(lm.x + 0.5, lm.y + 0.5);
      if (!onCanvas(cam, cx, cy, 30 * u)) continue;
      if (lm.kind === 'dungeon') {
        if (lm.lair && atlas?.lairs.has(lm.lair)) continue;
        const r = (full ? 9 : 4) * u;
        gateGlyph(g, cx, cy, r, u, 0, lm.active);
        if (full) {
          const p = powerText(lm.rank);
          text(g, `⛓ ${lm.name || 'Cổng hầm ngục'}${p ? ` ${p}` : ''}`, cx, cy - r - 5 * u, '#e0c8ff', 11 * u, 700);
          if (!lm.permanent) text(g, `⏳ ${clockText(gateLeft(sc, lm, now))}`, cx, cy + r + 12 * u, '#cdb8f0', 10 * u, 700);
        }
        continue;
      }
      if (lm.kind === 'event') {
        // World event (agent W, events.ts): red pulse + its icon, name / timer / monsters left on the big map.
        const s = (full ? 22 : 12) * u;
        const pulse = 0.55 + 0.25 * Math.sin(now * 0.006);
        g.fillStyle = `rgba(255,70,50,${pulse.toFixed(2)})`;
        g.beginPath();
        g.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
        g.fill();
        emoji(g, [...lm.name][0] ?? '!', cx, cy, s * 0.8);
        if (full) {
          const left = lm.left !== undefined && lm.total ? ` · còn ${lm.left}/${lm.total}` : '';
          labels.push({ x: cx, y: cy + s * 0.5 + 12 * u, t: lm.name, color: '#ffb0a0', size: 11 * u, p: 80 });
          text(g, `⏳ ${clockText(gateLeft(sc, lm, now))}${left}`, cx, cy + s * 0.5 + 25 * u, '#ffd0c0', 10 * u, 700);
        }
        continue;
      }
      const s = (full ? 24 : 13) * u;
      g.fillStyle = lm.active ? 'rgba(255,120,60,0.35)' : 'rgba(150,150,150,0.3)';
      g.beginPath();
      g.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
      g.fill();
      emoji(g, lm.active ? '👹' : '💤', cx, cy, s);
      if (full) labels.push({ x: cx, y: cy + s * 0.5 + 12 * u, t: lm.name, color: lm.active ? '#ffd27a' : '#c8c8c8', size: 11 * u, p: 40 });
    }

    // Cores: own gold, town mates green, others by biome.
    for (const b of world.cores.values()) {
      const own = b.owner === sc.username;
      const mate = !own && !!sc.townId && b.town === sc.townId;
      const cx = X(b.x + 0.5, b.y + 0.5);
      const cy = Y(b.x + 0.5, b.y + 0.5);
      if (!onCanvas(cam, cx, cy, 30 * u)) continue;
      const tint = own ? OWN_HOUSE : mate ? MATE_HOUSE : b.biome ? BIOME_TINT[b.biome] : '#d8d0c0';
      const s = (full ? (own ? 16 : 13) : own ? 11 : 8) * u;
      houseGlyph(g, cx, cy, s, tint, 'rgba(20,14,8,0.9)', u);
      if (full && (own || mate || cssPpt >= 3)) labels.push({ x: cx, y: cy + s * 0.55 + 12 * u, t: own ? 'Nhà của bạn' : sc.nameOf(b.owner), color: own ? '#ffe9a8' : mate ? '#c8f5b8' : '#f1eadb', size: 11 * u, p: own ? 100 : mate ? 60 : 10 });
    }

    // Quest markers: active → target, ready → giver.
    if (atlas) {
      for (const q of atlas.quests) {
        const p = questMarkPos(q, atlas);
        if (!p) continue;
        const qx = X(p.x + 0.5, p.y + 0.5);
        const qy = Y(p.x + 0.5, p.y + 0.5);
        if (!onCanvas(cam, qx, qy, 20 * u)) continue;
        questGlyph(g, qx, qy - (full ? 14 : 7) * u, (full ? 9 : 5) * u, u, q.status === 'ready');
      }
    }

    // Labels: highest priority first, skip any that would overlap one already placed (towns full of NPCs, a lair
    // named like its location).
    labels.sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const l of labels) {
      g.font = `700 ${l.size}px ${FONT}`;
      const w = g.measureText(l.t).width / 2 + 2 * u;
      const box = { x0: l.x - w, y0: l.y - l.size, x1: l.x + w, y1: l.y + l.size * 0.25 };
      if (placed.some((o) => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0)) continue;
      placed.push(box);
      text(g, l.t, l.x, l.y, l.color, l.size, 700);
    }
  }

  /** Players, yourself, discovered treasures and pulses (every redraw). */
  drawDynamic(g: G, cam: Cam, dpr: number, full: boolean, now: number): void {
    const sc = this.sc;
    const u = dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const X = (x: number, y: number) => sx(cam, x, y);
    const Y = (x: number, y: number) => sy(cam, x, y);
    const atlas = sc.atlas ?? null;
    if (!sc.dungeon) {
      // Claimable lairs pulse gold, active ones with people inside pulse red.
      if (atlas) {
        for (const lr of atlas.lairs.values()) {
          if (!lr.claimable && !(lr.status === 'active' && lr.inside > 0)) continue;
          const lx = X(lr.x + 0.5, lr.y + 0.5);
          const ly = Y(lr.x + 0.5, lr.y + 0.5);
          if (!onCanvas(cam, lx, ly, 30 * u)) continue;
          const p = (now % 1300) / 1300;
          g.strokeStyle = lr.claimable ? `rgba(255,210,74,${(0.9 * (1 - p)).toFixed(3)})` : `rgba(255,74,58,${(0.8 * (1 - p)).toFixed(3)})`;
          g.lineWidth = 1.6 * u;
          g.beginPath();
          g.arc(lx, ly, (full ? 10 : 5) * u + p * (full ? 12 : 6) * u, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // Settlements under attack: a red (threat: orange) pulsing bell, kept on the edge of the corner minimap.
      for (const al of sc.live?.alerts.values() ?? []) {
        let ax = X(al.x, al.y);
        let ay = Y(al.x, al.y);
        const m = 9 * u;
        const off = !onCanvas(cam, ax, ay, -m);
        if (off) {
          if (full) continue;
          const k = Math.min((cam.W / 2 - m) / Math.max(1, Math.abs(ax - cam.W / 2)), (cam.H / 2 - m) / Math.max(1, Math.abs(ay - cam.H / 2)));
          ax = cam.W / 2 + (ax - cam.W / 2) * k;
          ay = cam.H / 2 + (ay - cam.H / 2) * k;
        }
        const rgb = al.kind === 'raid' ? '255,74,58' : '255,176,74';
        const p = (now % 1100) / 1100;
        const r = (full ? 12 : 7) * u;
        g.strokeStyle = `rgba(${rgb},${(1 - p).toFixed(3)})`;
        g.lineWidth = 2 * u;
        g.beginPath();
        g.arc(ax, ay, r + p * r * 1.2, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = `rgba(${rgb},0.95)`;
        g.beginPath();
        g.arc(ax, ay, r, 0, Math.PI * 2);
        g.fill();
        emoji(g, '🔔', ax, ay, r * 1.25);
        if (full) text(g, `${al.name}: 👹 ${al.left}${al.kind === 'raid' && al.total ? `/${al.total}` : ''}`, ax, ay - r - 6 * u, '#ffd0c0', 11 * u, 800);
      }
      for (const t of this.treasures.known.values()) {
        const cx = X(t.x + 0.5, t.y + 0.5);
        const cy = Y(t.x + 0.5, t.y + 0.5);
        if (!onCanvas(cam, cx, cy, 20 * u)) continue;
        const color = TIER_COLOR[t.tier] ?? '#c08a4a';
        if (full) {
          g.fillStyle = 'rgba(0,0,0,0.5)';
          g.strokeStyle = color;
          g.lineWidth = 1.5 * u;
          g.beginPath();
          g.arc(cx, cy, 9 * u, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          emoji(g, TREASURES[t.tier]?.icon ?? '🧰', cx, cy, 16 * u);
        } else chestGlyph(g, cx, cy, 5 * u, color, u);
      }
    }
    const mates = new Set<string>();
    if (sc.townId) for (const b of sc.world.cores.values()) if (b.town === sc.townId) mates.add(b.owner);
    for (const p of sc.players.values()) {
      if (!p.npc && sc.partyKeys.has(p.state.name.toLowerCase())) continue; // drawn as a party member below
      const cx = X(p.x, p.y);
      const cy = Y(p.x, p.y);
      if (!onCanvas(cam, cx, cy, 20 * u)) continue;
      const mate = mates.has(p.state.name);
      const r = (full ? 4.5 : 2.8) * u;
      g.fillStyle = p.state.dead ? '#8a8a8a' : mate ? MATE_HOUSE : nameColor(p.state.name);
      g.strokeStyle = mate ? '#ffffff' : 'rgba(0,0,0,0.85)';
      g.lineWidth = (mate ? 1.5 : 1) * u;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (full) text(g, p.state.nick || p.state.name, cx + r + 3 * u, cy + 4 * u, mate ? '#c8f5b8' : '#ffffff', 11 * u, 600, 'left');
    }
    // Party members: wherever they are; kept on the edge of the corner minimap.
    if (!sc.world.room)
      for (const m of partySpots(sc, !!sc.dungeon)) {
        let mx = X(m.x, m.y);
        let my = Y(m.x, m.y);
        const pad = 7 * u;
        if (!onCanvas(cam, mx, my, full ? 20 * u : -pad)) {
          if (full) continue;
          const k = Math.min((cam.W / 2 - pad) / Math.max(1, Math.abs(mx - cam.W / 2)), (cam.H / 2 - pad) / Math.max(1, Math.abs(my - cam.H / 2)));
          mx = cam.W / 2 + (mx - cam.W / 2) * k;
          my = cam.H / 2 + (my - cam.H / 2) * k;
        }
        const r = (full ? 6 : 3.8) * u;
        g.fillStyle = m.dead ? '#8a8a8a' : PARTY_COLOR;
        g.strokeStyle = '#06302b';
        g.lineWidth = 1.6 * u;
        g.beginPath();
        g.arc(mx, my, r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (full) {
          text(g, `${m.dead ? '💀 ' : ''}${m.name}`, mx, my - r - 4 * u, '#a8fff0', 12 * u, 800);
          if (m.place) text(g, m.place, mx, my + r + 12 * u, '#d8fff6', 10 * u, 600);
        }
      }
    const self = sc.self;
    selfArrow(g, X(self.x, self.y), Y(self.x, self.y), self.a + Math.PI / 4, (full ? 10 : 6.5) * u, u, now, self.state.dead);
  }

  /** Exit portal (blue ring) and stairs (locked: grey; open: pulsing gold) of a dungeon floor. */
  private drawDungeonMarks(g: G, d: DungeonView, X: (x: number, y: number) => number, Y: (x: number, y: number) => number, u: number, full: boolean, now: number): void {
    const ex = X(d.exit.x + 0.5, d.exit.y + 0.5);
    const ey = Y(d.exit.x + 0.5, d.exit.y + 0.5);
    exitGlyph(g, ex, ey, (full ? 9 : 4.5) * u, u, now);
    if (full) text(g, d.lair ? '🌀 Cửa ổ' : '🌀 Lối ra', ex, ey + 22 * u, '#a8d4ff', 12 * u, 700);
    if (!d.stairs) return;
    const sxp = X(d.stairs.x + 0.5, d.stairs.y + 0.5);
    const syp = Y(d.stairs.x + 0.5, d.stairs.y + 0.5);
    stairsGlyph(g, sxp, syp, (full ? 9 : 4.5) * u, u, now, d.cleared);
    if (full) {
      text(g, d.cleared ? `⬇ Xuống tầng ${d.floor + 1}` : '🔒 Cầu thang', sxp, syp + 22 * u, d.cleared ? '#ffe08a' : '#bdb4c8', 12 * u, 700);
      if (!d.cleared) text(g, 'hạ Chúa hầm ngục để mở', sxp, syp + 34 * u, '#a89cb8', 10 * u, 600);
    }
  }
}

function onCanvas(c: Cam, x: number, y: number, m: number): boolean {
  return x > -m && y > -m && x < c.W + m && y < c.H + m;
}

/** Where a quest's map marker goes: active → its target, ready → its giver. */
export function questMarkPos(q: QuestView, atlas: ClientAtlas): { x: number; y: number } | null {
  if (q.status === 'ready') {
    const n = atlas.npcs.get(q.giver);
    return n ? { x: Math.floor(n.x), y: Math.floor(n.y) } : q.tx !== undefined && q.ty !== undefined ? { x: q.tx, y: q.ty } : null;
  }
  if (q.status !== 'active') return null;
  return q.tx !== undefined && q.ty !== undefined ? { x: q.tx, y: q.ty } : null;
}

// ---------------------------------------------------------------- big map panel

/** Big map (M). Lives in the game's panels record, so Esc / closePanels() closes it. */
export class MapPanel extends Panel {
  readonly canvas: HTMLCanvasElement = el('canvas', { class: 'bigmap-canvas' });
  private readonly stage = el('div', { class: 'bigmap-stage' });
  private readonly top = el('div', { class: 'bigmap-top' });
  private readonly hover = el('div', { class: 'bigmap-hover' });
  private readonly card = el('div', { class: 'map-card hidden' });
  private readonly legendBox: HTMLElement;
  private readonly cache = document.createElement('canvas');
  private readonly cam: Cam = { cx: 0, cy: 0, ppt: 3, W: 1, H: 1 };
  private hits: Hit[] = [];
  private staticSig = '';
  private staticAt = 0;
  private topSig = '';
  /** The camera moved: redraw now (Minimap.update checks it). */
  camDirty = true;
  private positioned = false;
  private selected: { kind: Hit['kind']; id: string } | null = null;
  private cardSig = '';
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pinch: { d: number } | null = null;

  constructor(
    private readonly mm: Minimap,
    onClose: () => void,
    dg: DungeonView | null,
  ) {
    super(dg ? (dg.lair ? `🗺️ ${dg.lair.name}` : `🗺️ Hầm ngục · Tầng ${dg.floor}/${DUNGEON_FLOORS}`) : '🗺️ Bản đồ', 'panel-map', onClose);
    this.legendBox = el('div', { class: 'map-legend hidden' }, dg ? dungeonLegend() : legend());
    const btn = (text: string, title: string, fn: () => void) => {
      const b = el('button', { class: 'bigmap-btn', text, title, onclick: fn });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      return b;
    };
    const tools = el('div', { class: 'bigmap-tools' }, [
      btn('＋', 'Phóng to', () => this.zoomBy(1.4)),
      btn('－', 'Thu nhỏ', () => this.zoomBy(1 / 1.4)),
      btn('⤢', 'Cả thế giới', () => this.fit()),
      btn('◎', 'Về chỗ bạn', () => this.centerOn(this.mm.scene.self.x, this.mm.scene.self.y)),
      btn('📖', 'Chú thích', () => this.legendBox.classList.toggle('hidden')),
    ]);
    this.stage.append(this.canvas, this.top, this.hover, tools, this.legendBox, this.card);
    this.body.append(this.stage);
    this.bindInput();
  }

  override show(): void {
    super.show();
    if (!this.positioned) {
      this.positioned = true;
      const s = this.mm.scene;
      this.cam.ppt = s.dungeon ? 0 : 3 * dpr();
      this.cam.cx = s.self.x;
      this.cam.cy = s.self.y;
      if (s.dungeon) this.fit();
    }
    this.camDirty = true;
  }

  override hide(): void {
    super.hide();
    this.closeCard();
  }

  override refresh(force = false): void {
    if (force) this.camDirty = true;
  }

  /** Center on a tile (and zoom in a little if far out). */
  centerOn(x: number, y: number, ppt?: number): void {
    this.cam.cx = x;
    this.cam.cy = y;
    if (ppt) this.cam.ppt = ppt * dpr();
    this.clampCam();
    this.camDirty = true;
  }

  /** Open centered on (x, y) at a readable zoom (quest log 📍). */
  focus(x: number, y: number): void {
    this.positioned = true;
    this.centerOn(x, y, Math.max(4, this.cam.ppt / dpr()));
  }

  private minPpt(): number {
    const w = this.mm.scene.world;
    const fit = Math.min(this.cam.W, this.cam.H) / (Math.max(w.w, w.h) * Math.SQRT2);
    return Math.min(fit, MIN_PPT_CAP * dpr());
  }

  private fit(): void {
    const w = this.mm.scene.world;
    this.cam.cx = w.w / 2;
    this.cam.cy = w.h / 2;
    this.cam.ppt = this.minPpt() || 1;
    this.camDirty = true;
  }

  private zoomBy(f: number, px = this.cam.W / 2, py = this.cam.H / 2): void {
    const before = toWorld(this.cam, px, py);
    this.cam.ppt = Math.max(this.minPpt(), Math.min(MAX_PPT * dpr(), this.cam.ppt * f));
    const after = toWorld(this.cam, px, py);
    this.cam.cx += before.x - after.x;
    this.cam.cy += before.y - after.y;
    this.clampCam();
    this.camDirty = true;
  }

  private clampCam(): void {
    const w = this.mm.scene.world;
    this.cam.cx = Math.max(0, Math.min(w.w, this.cam.cx));
    this.cam.cy = Math.max(0, Math.min(w.h, this.cam.cy));
  }

  private bindInput(): void {
    const c = this.canvas;
    const pos = (e: PointerEvent | WheelEvent) => {
      const r = c.getBoundingClientRect();
      const d = dpr();
      return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d };
    };
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = pos(e);
      this.zoomBy(Math.pow(1.0015, -e.deltaY), p.x, p.y);
    }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      c.setPointerCapture(e.pointerId);
      const p = pos(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) this.drag = { x: p.x, y: p.y, moved: false };
      else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
        if (this.drag) this.drag.moved = true;
      }
    });
    c.addEventListener('pointermove', (e) => {
      const p = pos(e);
      if (!this.pointers.has(e.pointerId)) {
        this.hoverAt(p.x, p.y);
        return;
      }
      const prev = this.pointers.get(e.pointerId)!;
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size >= 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch.d > 0) this.zoomBy(d / this.pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        this.pinch.d = d;
        return;
      }
      if (!this.drag) return;
      if (!this.drag.moved && Math.hypot(p.x - this.drag.x, p.y - this.drag.y) > 6 * dpr()) this.drag.moved = true;
      if (this.drag.moved) {
        const a = toWorld(this.cam, prev.x, prev.y);
        const b = toWorld(this.cam, p.x, p.y);
        this.cam.cx -= b.x - a.x;
        this.cam.cy -= b.y - a.y;
        this.clampCam();
        this.camDirty = true;
        c.classList.add('dragging');
      }
    });
    const up = (e: PointerEvent) => {
      const p = pos(e);
      const was = this.pointers.has(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (!was) return;
      if (this.pointers.size === 0) {
        const d = this.drag;
        this.drag = null;
        c.classList.remove('dragging');
        if (d && !d.moved && e.type === 'pointerup') this.clickAt(p.x, p.y);
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => this.hover.classList.add('hidden'));
  }

  private hitAt(px: number, py: number): Hit | null {
    let best: Hit | null = null;
    let bd = Infinity;
    const slack = 6 * dpr();
    for (const h of this.hits) {
      const d = Math.hypot(h.x - px, h.y - py) - h.r;
      if (d <= slack && d < bd) {
        best = h;
        bd = d;
      }
    }
    return best;
  }

  private hoverAt(px: number, py: number): void {
    const h = this.hitAt(px, py);
    this.canvas.style.cursor = h ? 'pointer' : 'grab';
    const s = this.mm.scene;
    const a = s.atlas;
    if (!a || s.dungeon) {
      this.hover.classList.add('hidden');
      return;
    }
    const w = toWorld(this.cam, px, py);
    if (w.x < 0 || w.y < 0 || w.x >= s.world.w || w.y >= s.world.h) {
      this.hover.classList.add('hidden');
      return;
    }
    const ci = Math.floor(w.y / EXPLORE_CELL) * a.cellsW + Math.floor(w.x / EXPLORE_CELL);
    const known = getBit(a.explored, ci);
    const rg = REGIONS[regionAt(a.regions, a.cellsW, w.x, w.y)];
    let t = known ? `${rg.icon} ${rg.name}` : '❔ Chưa khám phá';
    if (h) t = this.hitName(h) ?? t;
    this.hover.textContent = `${t} · (${Math.floor(w.x)}, ${Math.floor(w.y)})`;
    this.hover.classList.remove('hidden');
  }

  private hitName(h: Hit): string | null {
    const a = this.mm.scene.atlas;
    if (!a) return null;
    if (h.kind === 'loc') {
      const l = a.locations.get(h.id);
      return l ? `${LOCATION_KINDS[l.kind]?.icon ?? ''} ${l.name}` : null;
    }
    if (h.kind === 'lair') {
      const l = a.lairs.get(h.id);
      return l ? `${l.status === 'cleared' ? '⛓' : '☠️'} ${l.status === 'cleared' ? (l.dungeonName ?? l.name) : l.name}` : null;
    }
    const n = a.npcs.get(h.id);
    return n ? `${NPC_ROLES[n.role]?.icon ?? ''} ${n.name} · ${NPC_ROLES[n.role]?.name ?? ''}` : null;
  }

  private clickAt(px: number, py: number): void {
    const h = this.hitAt(px, py);
    if (!h) {
      this.closeCard();
      return;
    }
    this.selected = { kind: h.kind, id: h.id };
    this.cardSig = '';
    this.renderCard();
  }

  private closeCard(): void {
    this.selected = null;
    this.cardSig = '';
    this.card.classList.add('hidden');
  }

  /** Called by Minimap.update while open. */
  draw(now: number): void {
    const s = this.mm.scene;
    const d = dpr();
    const W = Math.max(50, Math.round((this.stage.clientWidth || 600) * d));
    const H = Math.max(50, Math.round((this.stage.clientHeight || 500) * d));
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
      this.cache.width = W;
      this.cache.height = H;
      if (s.dungeon) {
        this.cam.W = W;
        this.cam.H = H;
        this.fit();
      }
      this.camDirty = true;
    }
    this.cam.W = W;
    this.cam.H = H;
    if (this.cam.ppt < this.minPpt()) this.cam.ppt = this.minPpt();
    const a = s.atlas;
    let lmSig = '';
    for (const lm of s.landmarks.values()) lmSig += `${lm.id}${lm.active ? 1 : 0}${lm.reached ?? ''},`;
    const coreSig = `${s.world.cores.size}|${s.townId}|${s.time.day <= EARLY_DAYS}`;
    const sig = `${a?.version ?? -1}|${this.cam.cx.toFixed(2)},${this.cam.cy.toFixed(2)},${this.cam.ppt.toFixed(3)}|${W}x${H}|${lmSig}|${coreSig}`;
    const g = this.canvas.getContext('2d');
    const cg = this.cache.getContext('2d');
    if (!g || !cg) return;
    // Gate countdowns tick: refresh the static layer every few seconds anyway.
    if (sig !== this.staticSig || now - this.staticAt > 3000) {
      this.staticSig = sig;
      this.staticAt = now;
      this.hits = [];
      this.mm.drawStatic(cg, this.cam, d, true, now, this.hits);
    }
    this.camDirty = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.cache, 0, 0);
    this.mm.drawDynamic(g, this.cam, d, true, now);
    this.renderTop();
    if (this.selected) this.renderCard();
  }

  /** Region name, position, day, places known (top bar). */
  private renderTop(): void {
    const s = this.mm.scene;
    const dg = s.dungeon;
    let t: string;
    if (dg) {
      if (dg.lair) t = `🕳️ ${dg.lair.name} · ${lairObjectiveText(dg.lair.objective)} · còn ${dg.left}/${dg.total}`;
      else {
        const last = dg.floor >= DUNGEON_FLOORS;
        const state = dg.cleared ? (last ? '🏆 đã chinh phục' : `✔ cầu thang xuống tầng ${dg.floor + 1} đã mở`) : '👑 Chúa hầm ngục còn sống';
        t = `⛓ Tầng ${dg.floor}/${DUNGEON_FLOORS} · quái còn ${dg.left}/${dg.total} · ${state}`;
      }
    } else {
      const a = s.atlas;
      const rg = a ? REGIONS[regionAt(a.regions, a.cellsW, s.self.x, s.self.y)] : null;
      const known = a ? a.locations.size : 0;
      const lairs = a ? [...a.lairs.values()] : [];
      const cleared = lairs.filter((l) => l.status === 'cleared').length;
      t = `${rg ? `${rg.icon} ${rg.name} · ` : ''}📍 (${Math.floor(s.self.x)}, ${Math.floor(s.self.y)}) · Ngày ${s.time.day} · ${known} nơi đã biết · ${lairs.length} ổ quái${cleared ? ` (${cleared} đã phá)` : ''}`;
    }
    if (t === this.topSig) return;
    this.topSig = t;
    this.top.textContent = t;
  }

  /** The info card of the selected location / lair / NPC (re-rendered when its data changes). */
  private renderCard(): void {
    const sel = this.selected;
    const s = this.mm.scene;
    const a = s.atlas;
    if (!sel || !a) return;
    const sig = `${sel.kind}|${sel.id}|${a.version}|${currentGuide()?.id ?? ''}`;
    if (sig === this.cardSig) return;
    this.cardSig = sig;
    let content: HTMLElement[] | null = null;
    if (sel.kind === 'loc') {
      const l = a.locations.get(sel.id);
      if (l) content = locationCard(l, a, s);
    } else if (sel.kind === 'lair') {
      const l = a.lairs.get(sel.id);
      if (l) content = lairCard(l, a, s);
    } else {
      const n = a.npcs.get(sel.id);
      if (n) content = npcCard(n, a, s);
    }
    if (!content) {
      this.closeCard();
      return;
    }
    const close = el('button', { class: 'map-card-close', text: '✕', title: 'Đóng', onclick: () => this.closeCard() });
    this.card.replaceChildren(close, ...content);
    this.card.classList.remove('hidden');
  }
}

function dpr(): number {
  return Math.min(window.devicePixelRatio || 1, 2);
}

// ---------------------------------------------------------------- info cards

function dangerText(d: number): string {
  return d <= 0 ? '🕊️ An toàn' : `${'💀'.repeat(Math.min(5, d))} Nguy hiểm ${d}/5`;
}

function questsAt(a: ClientAtlas, locId: string, lairs: string[]): QuestView[] {
  return a.quests.filter((q) => {
    if (q.status === 'done') return false;
    if (q.target === locId || (q.target && lairs.includes(q.target))) return true;
    const n = a.npcs.get(q.giver);
    return !!n && n.loc === locId;
  });
}

function questLine(q: QuestView): HTMLElement {
  const st = q.status === 'offer' ? '❗ Có thể nhận' : q.status === 'ready' ? '❓ Xong, về trả' : `⏳ ${Math.min(q.progress, q.count)}/${q.count}`;
  return el('div', { class: `map-card-quest q-${q.status}` }, [el('b', { text: `${q.story ? '📻 ' : '📜 '}${q.title}` }), el('span', { class: 'muted', text: ` · ${st} · ${q.giverName}` })]);
}

function cardHead(icon: string, name: string, sub: string): HTMLElement {
  return el('div', { class: 'map-card-head' }, [el('span', { class: 'map-card-icon', text: icon }), el('div', {}, [el('div', { class: 'map-card-name', text: name }), el('div', { class: 'muted', text: sub })])]);
}

function row(label: string, value: string, cls = ''): HTMLElement {
  return el('div', { class: `map-card-row ${cls}` }, [el('span', { class: 'muted', text: label }), el('span', { text: value })]);
}

function locationCard(l: MapLocation, a: ClientAtlas, s: MapScene): HTMLElement[] {
  const kd = LOCATION_KINDS[l.kind as LocationKind];
  const rg = REGIONS[l.region] ?? REGIONS.wild;
  const ci = Math.floor(l.y / EXPLORE_CELL) * a.cellsW + Math.floor(l.x / EXPLORE_CELL);
  const been = getBit(a.explored, ci);
  const out: HTMLElement[] = [
    cardHead(kd?.icon ?? '📍', l.name, `${kd?.name ?? l.kind} · ${rg.icon} ${rg.name}`),
    row('Mức nguy hiểm', dangerText(l.danger), l.danger >= 3 ? 'bad' : ''),
    row('Khám phá', l.hidden ? '📍 Bạn (hoặc thị trấn) đã tìm thấy' : been ? '📍 Đã tới' : '❔ Biết từ trước, chưa tới'),
  ];
  if (l.parent) {
    const p = a.locations.get(l.parent);
    if (p) out.push(row('Thuộc', p.name));
  }
  if (zoneGrid(s.world)) {
    const z = ZONES[zoneAt(l.x + 0.5, l.y + 0.5, s.world.w, s.world.h)];
    out.push(row('Vùng', `${z.icon} ${z.name} · cấp ${z.min}–${z.max}`));
    if (l.kind === 'waystone') {
      const on = s.zone.attuned.has(z.id);
      out.push(row('Cột dịch chuyển', on ? '✨ Đã kết nối' : s.zone.level < z.gate ? `🔒 Cần cấp ${z.gate}` : 'Chưa kết nối: tới gần bấm [[interact]]', on ? 'good' : ''));
    }
    if (l.kind === 'zone_gate') {
      const need = gateLevelAt(l.x, l.y, s.world.w, s.world.h);
      out.push(row('Cổng vùng', s.zone.level >= need ? `✔ Cấp ${need}: bạn đi qua được` : `🔒 Cần cấp ${need} (bạn cấp ${s.zone.level})`, s.zone.level >= need ? 'good' : 'bad'));
    }
  }
  if (l.friendly) out.push(row('Người', '🤝 Có người sống sót', 'good'));
  if (l.hostile) out.push(row('Quái', '⚠ Nhiều quái', 'bad'));
  const dist = Math.round(Math.hypot(l.x + 0.5 - s.self.x, l.y + 0.5 - s.self.y));
  out.push(row('Cách bạn', `${dist} ô`));
  if (l.resources?.length) out.push(row('Tài nguyên', l.resources.join(', ')));
  const npcs = [...a.npcs.values()].filter((n) => n.loc === l.id);
  if (npcs.length) out.push(row('NPC', npcs.map((n) => `${NPC_ROLES[n.role]?.icon ?? ''} ${n.name}`).join(', ')));
  const lairs = (l.lairs ?? []).map((id) => a.lairs.get(id)).filter((x): x is LairState => !!x);
  for (const lr of lairs) out.push(row(lr.status === 'cleared' ? '⛓ Hầm ngục' : '☠️ Ổ quái', lr.status === 'cleared' ? `${lr.dungeonName ?? lr.name}${lr.claimable ? ' · 🎁 thưởng đang chờ' : ''}` : `${lr.name} (${lr.danger}/5)`, lr.claimable ? 'gold' : ''));
  const qs = questsAt(a, l.id, l.lairs ?? []);
  if (qs.length) out.push(el('div', { class: 'map-card-sub', text: '📜 Nhiệm vụ ở đây' }), ...qs.map(questLine));
  if (l.desc) out.push(el('div', { class: 'map-card-desc', text: l.desc }));
  const led = currentGuide()?.id === l.id;
  out.push(el('button', { class: 'btn btn-small', type: 'button', text: led ? '✖ Bỏ dẫn đường' : '📍 Dẫn đường tới đây', onclick: () => setGuide(led ? null : l) }));
  return out;
}

function lairCard(lr: LairState, a: ClientAtlas, s: MapScene): HTMLElement[] {
  const th = LAIR_THEMES[lr.theme];
  const loc = a.locations.get(lr.loc);
  const rg = loc ? REGIONS[loc.region] : null;
  const cleared = lr.status === 'cleared';
  const out: HTMLElement[] = [
    cardHead(cleared ? '⛓' : (th?.icon ?? '☠️'), cleared ? (lr.dungeonName ?? th?.dungeon ?? lr.name) : lr.name, `${cleared ? 'Hầm ngục (ổ quái đã phá)' : 'Ổ quái'}${loc ? ` · ${loc.name}` : ''}${rg ? ` · ${rg.icon} ${rg.name}` : ''}`),
    row('Mức nguy hiểm', dangerText(lr.danger), lr.danger >= 3 ? 'bad' : ''),
    row('Cấp quái', `khoảng cấp ${lairLevel(lr.danger)}`),
  ];
  if (cleared) {
    out.push(row('Trạng thái', '✔ Đã phá · cổng hầm ngục mở mãi mãi', 'good'));
    const gate = lr.dungeon ? s.landmarks.get(lr.dungeon) : undefined;
    if (gate?.reached) out.push(row('Sâu nhất', `tầng ${gate.reached}/${DUNGEON_FLOORS}`));
    if (gate?.inside) out.push(row('Bên trong', `👥 ${gate.inside}`));
  } else {
    out.push(row('Trạng thái', lr.inside > 0 ? `⚔ Đang có ${lr.inside} người đánh` : '🔥 Còn hoạt động', 'bad'));
    out.push(row('Mục tiêu', lairObjectiveText(lr.objective)));
    if (lr.left !== undefined && lr.total !== undefined) out.push(row('Còn lại', `${lr.left}/${lr.total}`));
  }
  if (lr.claimable) out.push(row('Phần thưởng', '🎁 Đang chờ bạn ở cửa ổ ([[interact]])', 'gold'));
  else if (lr.claimed) out.push(row('Phần thưởng', '✔ Bạn đã nhận'));
  else if (cleared) out.push(row('Phần thưởng', 'Chỉ người góp sức khi phá ổ'));
  const qs = a.quests.filter((q) => q.status !== 'done' && q.target === lr.id);
  if (qs.length) out.push(el('div', { class: 'map-card-sub', text: '📜 Nhiệm vụ' }), ...qs.map(questLine));
  out.push(el('div', { class: 'map-card-desc', text: cleared ? (th?.reveal ?? '') : '[[interact]] ở cửa ổ để vào. Hoàn thành mục tiêu và hạ Chúa ổ để phá ổ: ai góp sức đều nhận thưởng riêng.' }));
  return out;
}

function npcCard(n: NpcState, a: ClientAtlas, s: MapScene): HTMLElement[] {
  const r = NPC_ROLES[n.role];
  const loc = a.locations.get(n.loc);
  const out = [cardHead(r?.icon ?? '🙂', n.name, `${r?.name ?? ''}${loc ? ` · ${loc.name}` : ''}`)];
  const qs = a.quests.filter((q) => q.giver === n.id && q.status !== 'done');
  if (qs.length) out.push(...qs.map(questLine));
  const at = n.at ? s.world.siteById.get(n.at) : undefined;
  out.push(el('div', { class: 'map-card-desc', text: at ? `Đang ở trong ${at.name}: vào nhà để gặp.` : 'Lại gần và bấm [[interact]] để nói chuyện.' }));
  return out;
}

// ---------------------------------------------------------------- legend

function legendIcon(draw: (g: G, c: number, u: number) => void): HTMLElement {
  const d = dpr();
  const c = el('canvas', { class: 'legend-ico' });
  c.width = c.height = Math.round(20 * d);
  const g = c.getContext('2d');
  if (g) {
    g.lineJoin = 'round';
    draw(g, 10 * d, d);
  }
  return c;
}
function legendRow(ico: HTMLElement, label: string, sub?: string): HTMLElement {
  return el('div', { class: 'legend-row' }, [ico, el('div', {}, [el('div', { text: label }), sub ? el('div', { class: 'legend-sub', text: sub }) : null])]);
}
function swatch(rgb: RGB): HTMLElement {
  const s = el('span', { class: 'legend-ico legend-sw' });
  s.style.background = `rgb(${rgb.join(',')})`;
  return s;
}
const emo = (e: string) => el('span', { class: 'legend-ico legend-emoji', text: e });

function legend(): HTMLElement[] {
  const fakeLair = (status: LairState['status'], claimable: boolean): LairState => ({ id: '', loc: '', name: '', theme: 'cave', x: 0, y: 0, danger: 3, objective: 'core', status, hidden: false, dungeon: null, inside: 0, claimable });
  const kinds = el(
    'div',
    { class: 'legend-kinds' },
    (Object.keys(LOCATION_KINDS) as LocationKind[]).map((k) => el('span', { title: LOCATION_KINDS[k].name }, [el('span', { class: 'legend-emoji', text: LOCATION_KINDS[k].icon }), LOCATION_KINDS[k].name])),
  );
  return [
    el('h4', { text: 'Chú thích' }),
    legendRow(legendIcon((g, c, u) => selfArrow(g, c, c, -Math.PI / 4, 7 * u, u, 0, false)), 'Bạn'),
    legendRow(
      legendIcon((g, c, u) => {
        g.fillStyle = MATE_HOUSE;
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5 * u;
        g.beginPath();
        g.arc(c, c, 4.5 * u, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }),
      'Người cùng thị trấn',
      'người khác chỉ thấy khi ở gần',
    ),
    legendRow(legendIcon((g, c, u) => houseGlyph(g, c, c + 2 * u, 15 * u, OWN_HOUSE, 'rgba(20,14,8,0.9)', u)), 'Nhà của bạn', `vòng vàng: đất riêng ${HOME_CLAIM_RADIUS} ô`),
    legendRow(legendIcon((g, c, u) => lairGlyph(g, c, c, 7 * u, u, fakeLair('active', false))), '☠️ Ổ quái', '💀 = mức nguy hiểm; E ở cửa để vào'),
    legendRow(legendIcon((g, c, u) => lairGlyph(g, c, c, 7 * u, u, fakeLair('cleared', false))), '⛓ Ổ đã phá', 'cổng hầm ngục mở mãi mãi'),
    legendRow(legendIcon((g, c, u) => lairGlyph(g, c, c, 7 * u, u, fakeLair('cleared', true))), '🎁 Thưởng đang chờ', 'về cửa ổ bấm [[interact]] để nhận'),
    legendRow(legendIcon((g, c, u) => questGlyph(g, c, c + 2 * u, 7 * u, u, false)), 'Mục tiêu nhiệm vụ', '❓ = về trả nhiệm vụ'),
    legendRow(emo('✖'), 'Cầu gãy', 'sửa bằng gỗ, đá, quặng sắt; hoặc đi thuyền'),
    legendRow(emo('👹'), 'Hang Hộ vệ cổ đại'),
    legendRow(swatch([FOG_RGB[0] + 20, FOG_RGB[1] + 18, FOG_RGB[2] + 14]), 'Chưa khám phá', 'đi tới để mở bản đồ; thị trấn dùng chung'),
    el('h4', { text: 'Địa điểm' }),
    kinds,
    el('h4', { text: 'Địa hình' }),
    el('div', { class: 'legend-terrain' }, [
      el('span', {}, [swatch(MAP_PAL[Terrain.Grass]), 'Cỏ']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Forest]), 'Rừng']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Rocky]), 'Sỏi đá']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Mountain]), 'Núi']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Water]), 'Nước sâu']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Shallow]), 'Chỗ lội']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Road]), 'Đường']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Pavement]), 'Phố']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Wall]), 'Nhà cửa']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Farmland]), 'Ruộng']),
      el('span', {}, [swatch(MAP_PAL[Terrain.Sand]), 'Cát']),
      el('span', {}, [swatch(ZONE_TERRAIN_MAP[Terrain.Lava]), 'Dung nham']),
      el('span', {}, [swatch(ZONE_TERRAIN_MAP[Terrain.Bog]), 'Bùn đầm']),
      el('span', {}, [swatch(ZONE_TERRAIN_MAP[Terrain.ZoneGate]), 'Cổng vùng']),
    ]),
    el('h4', { text: 'Vùng' }),
    el(
      'div',
      { class: 'legend-kinds' },
      ZONE_ORDER_IDS.map((id) => el('span', { title: ZONES[id].desc }, [el('span', { class: 'legend-emoji', text: ZONES[id].icon }), `${ZONES[id].name} ${ZONES[id].min}–${ZONES[id].max}`])),
    ),
    el('div', { class: 'legend-sub', text: 'Đường nét đứt: ranh giới vùng. ⛩️ Cổng vùng chỉ mở cho người đủ cấp (đỏ: chưa đủ). 🗿 viền xanh: cột dịch chuyển đã kết nối.' }),
    el('div', { class: 'legend-sub legend-foot', text: 'Kéo để di chuyển · lăn chuột / chụm 2 ngón để phóng to · bấm một địa điểm để xem · M hoặc Esc để đóng' }),
  ];
}

function dungeonLegend(): HTMLElement[] {
  return [
    el('h4', { text: 'Chú thích' }),
    legendRow(legendIcon((g, c, u) => selfArrow(g, c, c, -Math.PI / 4, 7 * u, u, 0, false)), 'Bạn'),
    legendRow(legendIcon((g, c, u) => exitGlyph(g, c, c, 7.5 * u, u, 0)), '🌀 Lối ra', '[[interact]] (bấm 2 lần) để ra'),
    legendRow(legendIcon((g, c, u) => stairsGlyph(g, c, c, 7.5 * u, u, 0, false)), '🔒 Cầu thang (khóa)', 'hạ Chúa hầm ngục 👑 để mở'),
    legendRow(legendIcon((g, c, u) => stairsGlyph(g, c, c, 7.5 * u, u, 0, true)), '⬇ Cầu thang (mở)', 'E để xuống tầng sau'),
    el('h4', { text: 'Địa hình' }),
    el('div', { class: 'legend-terrain' }, [el('span', {}, [swatch(MAP_PAL[Terrain.DungeonFloor]), 'Sàn hầm']), el('span', {}, [swatch(MAP_PAL[Terrain.DungeonWall]), 'Tường'])]),
  ];
}

// ---------------------------------------------------------------- drawing helpers (device px)

function lairGlyph(g: G, x: number, y: number, r: number, u: number, lr: LairState): void {
  const cleared = lr.status === 'cleared';
  if (lr.claimable) {
    g.fillStyle = 'rgba(255,210,74,0.28)';
    g.beginPath();
    g.arc(x, y, r * 1.7, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = cleared ? 'rgba(70,64,80,0.92)' : 'rgba(120,16,12,0.9)';
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 2.4 * u;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = lr.claimable ? GOLD : cleared ? '#b8b0c8' : LAIR_RED;
  g.lineWidth = 1.4 * u;
  g.stroke();
  if (cleared) {
    g.strokeStyle = 'rgba(200,200,210,0.75)';
    g.lineWidth = Math.max(u, r * 0.18);
    const s = r * 0.55;
    g.beginPath();
    g.moveTo(x - s, y - s);
    g.lineTo(x + s, y + s);
    g.moveTo(x + s, y - s);
    g.lineTo(x - s, y + s);
    g.stroke();
    emoji(g, '⛓', x + r * 0.85, y - r * 0.8, Math.max(9 * u, r * 1.1));
  } else emoji(g, '☠️', x, y, r * 1.45);
}

function questGlyph(g: G, x: number, y: number, r: number, u: number, ready: boolean): void {
  g.fillStyle = ready ? '#4ab0e0' : GOLD;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 1.4 * u;
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r * 0.8, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r * 0.8, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#1a1208';
  g.font = `900 ${Math.round(r * 1.3)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ready ? '?' : '!', x, y + r * 0.05);
}

/** Dungeon gate: dark purple disc with a light rim and a pulse ring (now = 0: no pulse). */
function gateGlyph(g: G, x: number, y: number, r: number, u: number, now: number, active: boolean): void {
  if (active && now > 0) {
    const p = (now % 1400) / 1400;
    g.strokeStyle = `rgba(196,138,255,${(0.85 * (1 - p)).toFixed(3)})`;
    g.lineWidth = 1.5 * u;
    g.beginPath();
    g.arc(x, y, r + (1.5 + p * 6) * u, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = active ? 1 : 0.5;
  g.fillStyle = GATE_FILL;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 2.6 * u;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = GATE_STROKE;
  g.lineWidth = 1.4 * u;
  g.stroke();
  g.fillStyle = '#0a0410';
  g.beginPath();
  g.arc(x, y, r * 0.42, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
}

/** Dungeon exit portal: blue ring. */
function exitGlyph(g: G, x: number, y: number, r: number, u: number, now: number): void {
  if (now > 0) {
    const p = (now % 1600) / 1600;
    g.strokeStyle = `rgba(106,180,255,${(0.8 * (1 - p)).toFixed(3)})`;
    g.lineWidth = 1.4 * u;
    g.beginPath();
    g.arc(x, y, r + (1.5 + p * 6) * u, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = 'rgba(20,50,100,0.9)';
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 2.6 * u;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = EXIT_COLOR;
  g.lineWidth = 1.6 * u;
  g.stroke();
  g.beginPath();
  g.arc(x, y, r * 0.5, 0, Math.PI * 2);
  g.stroke();
}

/** Stairs down: a square of steps; gold and pulsing when open, grey with a cross when locked. */
function stairsGlyph(g: G, x: number, y: number, r: number, u: number, now: number, open: boolean): void {
  const s = r * 1.7;
  if (open && now > 0) {
    const p = (now % 1200) / 1200;
    g.strokeStyle = `rgba(255,210,74,${(0.85 * (1 - p)).toFixed(3)})`;
    g.lineWidth = 1.5 * u;
    const e = s / 2 + (1.5 + p * 6) * u;
    g.strokeRect(x - e, y - e, e * 2, e * 2);
  }
  g.fillStyle = open ? STAIRS_OPEN : STAIRS_LOCKED;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = 1.4 * u;
  g.fillRect(x - s / 2, y - s / 2, s, s);
  g.strokeRect(x - s / 2, y - s / 2, s, s);
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = Math.max(u, s * 0.08);
  g.beginPath();
  for (let i = 1; i < 4; i++) {
    const yy = y - s / 2 + (s * i) / 4;
    g.moveTo(x - s / 2, yy);
    g.lineTo(x + s / 2, yy);
  }
  g.stroke();
  if (!open) {
    g.strokeStyle = '#2a2430';
    g.lineWidth = Math.max(u, s * 0.12);
    g.beginPath();
    g.moveTo(x - s / 2, y - s / 2);
    g.lineTo(x + s / 2, y + s / 2);
    g.moveTo(x + s / 2, y - s / 2);
    g.lineTo(x - s / 2, y + s / 2);
    g.stroke();
  }
}

function emoji(g: G, ch: string, x: number, y: number, size: number): void {
  g.drawImage(emojiSprite(ch), x - size / 2, y - size / 2, size, size);
}

function text(g: G, t: string, x: number, y: number, color: string, size: number, weight: number, align: CanvasTextAlign = 'center'): void {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = align;
  g.lineWidth = size * 0.28;
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.strokeText(t, x, y);
  g.fillStyle = color;
  g.fillText(t, x, y);
}

/** Little house: square body + roof, centered on (x, y), s = width. */
function houseGlyph(g: G, x: number, y: number, s: number, fill: string, stroke: string, u: number): void {
  const w = s * 0.72;
  g.beginPath();
  g.moveTo(x - w / 2, y + s * 0.38);
  g.lineTo(x - w / 2, y - s * 0.05);
  g.lineTo(x - s * 0.58, y - s * 0.05);
  g.lineTo(x, y - s * 0.55);
  g.lineTo(x + s * 0.58, y - s * 0.05);
  g.lineTo(x + w / 2, y - s * 0.05);
  g.lineTo(x + w / 2, y + s * 0.38);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = stroke;
  g.lineWidth = Math.max(u, s * 0.11);
  g.stroke();
  if (s >= 10 * u) {
    g.fillStyle = 'rgba(40,24,10,0.85)';
    g.fillRect(x - s * 0.09, y + s * 0.1, s * 0.18, s * 0.28);
  }
}

/** Tiny chest for the minimap. */
function chestGlyph(g: G, x: number, y: number, s: number, fill: string, u: number): void {
  g.fillStyle = fill;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = u;
  g.beginPath();
  g.rect(x - s / 2, y - s * 0.35, s, s * 0.7);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - s / 2, y - s * 0.05);
  g.lineTo(x + s / 2, y - s * 0.05);
  g.stroke();
}

/** Own position: white arrow pointing along the facing angle, with a pulse ring. */
function selfArrow(g: G, x: number, y: number, a: number, s: number, u: number, now: number, dead: boolean): void {
  if (now > 0) {
    const p = (now % 1200) / 1200;
    g.strokeStyle = `rgba(255,255,255,${(0.7 * (1 - p)).toFixed(3)})`;
    g.lineWidth = 1.5 * u;
    g.beginPath();
    g.arc(x, y, s * (0.9 + p * 1.2), 0, Math.PI * 2);
    g.stroke();
  }
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const pt = (f: number, side: number): [number, number] => [x + c * f * s - sn * side * s, y + sn * f * s + c * side * s];
  g.beginPath();
  g.moveTo(...pt(1, 0));
  g.lineTo(...pt(-0.7, 0.62));
  g.lineTo(...pt(-0.35, 0));
  g.lineTo(...pt(-0.7, -0.62));
  g.closePath();
  g.fillStyle = dead ? '#9a9a9a' : '#ffffff';
  g.fill();
  g.strokeStyle = '#141414';
  g.lineWidth = 1.4 * u;
  g.stroke();
}

// ---------------------------------------------------------------- terrain base image

/** Terrain at BASE_PX px per tile (MAP_PAL), with a little texture, water depth and mountain relief. */
function renderTerrain(world: MapScene['world']): HTMLCanvasElement {
  const W = world.w;
  const H = world.h;
  const K = basePx(world);
  const zg = zoneGrid(world);
  const c = document.createElement('canvas');
  c.width = W * K;
  c.height = H * K;
  const g = c.getContext('2d');
  if (!g) return c;
  const img = g.createImageData(W * K, H * K);
  const d = img.data;
  const ter = world.terrain;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? Terrain.Water : ter[y * W + x]);
  const water = (x: number, y: number) => at(x, y) === Terrain.Water;
  const shoreTint: RGB = [150, 200, 228];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = ter[i];
      const zp = zg ? ZONES[ZONE_ORDER_IDS[zg[i]]].palette : 'start';
      let rgb: RGB = t === Terrain.ZoneGate && zp === 'sky' ? PALETTES.sky.ground[Terrain.Sand] ?? [236, 226, 196] : ZONE_TERRAIN_MAP[t] ?? (zp !== 'start' ? PALETTES[zp].ground[t] : undefined) ?? MAP_PAL[t] ?? MAP_PAL[Terrain.Grass];
      let shore = 0;
      let relief = 1;
      if (t === Terrain.Water) {
        let near = 3;
        for (let dy = -2; dy <= 2 && near > 1; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (!water(x + dx, y + dy)) near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
          }
        }
        if (near === 3) rgb = zp !== 'start' && PALETTES[zp].ground[Terrain.Water] ? darker(PALETTES[zp].ground[Terrain.Water]!) : DEEP_WATER;
        else if (near === 1) shore = 0.22;
        else shore = 0.08;
      } else if (t === Terrain.Mountain) {
        // Light from the top-left: brighter where the tile up-left is lower ground, darker below-right.
        const ul = at(x - 1, y - 1) !== Terrain.Mountain;
        const dr = at(x + 1, y + 1) !== Terrain.Mountain;
        relief = ul ? 1.25 : dr ? 0.78 : 0.95 + world.hash[i] * 0.12;
      }
      const f0 = (0.95 + world.hash[i] * 0.1) * relief;
      for (let py = 0; py < K; py++) {
        for (let px = 0; px < K; px++) {
          const n = tileHash(x * K + px, y * K + py);
          let f = f0;
          if (t === Terrain.Forest) f *= n < 0.3 ? 0.8 : 0.93 + n * 0.12;
          else if (t === Terrain.Rocky || t === Terrain.Mountain) f *= n > 0.9 ? 1.18 : n < 0.15 ? 0.84 : 0.96 + n * 0.06;
          else if (t === Terrain.Water || t === Terrain.Shallow) f *= 0.98 + n * 0.04;
          else if (t === Terrain.Farmland) f *= (py + (x & 1)) % 2 ? 0.86 : 1.06;
          else f *= 0.97 + n * 0.06;
          let r = rgb[0] * f;
          let gg = rgb[1] * f;
          let b = rgb[2] * f;
          if (shore) {
            r += (shoreTint[0] - r) * shore;
            gg += (shoreTint[1] - gg) * shore;
            b += (shoreTint[2] - b) * shore;
          }
          const o = ((y * K + py) * W * K + x * K + px) * 4;
          d[o] = r;
          d[o + 1] = gg;
          d[o + 2] = b;
          d[o + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}



function darker(c: RGB): RGB {
  return [Math.round(c[0] * 0.78), Math.round(c[1] * 0.8), Math.round(c[2] * 0.85)];
}

/**
 * Zone borders and names (rework phase 5, zones.ts zoneAt): the start square, the eight ring sectors (rays between
 * them) and the celestial circle; big map labels "Rừng Xanh Thẳm 10–20" at each zone's middle.
 */
function drawZoneOverlay(
  g: G,
  cam: Cam,
  u: number,
  full: boolean,
  cssPpt: number,
  world: { w: number; h: number },
  labels: { x: number; y: number; t: string; sub?: string; color: string; size: number; p?: number }[],
): void {
  const W = world.w;
  const H = world.h;
  const cx = W / 2;
  const cy = H / 2;
  const half = (W * START_FRAC) / 2;
  const R = CELESTIAL_RADIUS * W;
  const X = (x: number, y: number) => sx(cam, x, y);
  const Y = (x: number, y: number) => sy(cam, x, y);
  const path = (pts: [number, number][], close = false) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(X(x, y), Y(x, y)) : g.moveTo(X(x, y), Y(x, y))));
    if (close) g.closePath();
  };
  const stroke = (color: string, w: number, dash: number[] = []) => {
    g.setLineDash(dash.map((d) => d * u));
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = (w + 2) * u;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = w * u;
    g.stroke();
    g.setLineDash([]);
  };
  const lw = full ? 1.6 : 1.1;
  // Start square.
  path([[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half]], true);
  stroke('rgba(255,236,180,0.8)', lw);
  // Sector rays (boundaries at 157.5° + 45° k, screen angle, y down) from the square to the circle.
  for (let k = 0; k < 8; k++) {
    const a = ((157.5 + 45 * k) * Math.PI) / 180;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const t0 = half / Math.max(Math.abs(c), Math.abs(sn));
    path([[cx + c * t0, cy + sn * t0], [cx + c * R, cy + sn * R]]);
    stroke('rgba(255,236,180,0.65)', lw * 0.85, [6, 4]);
  }
  // Celestial circle.
  const ring: [number, number][] = [];
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * R, cy + Math.sin(a) * (R * H) / W]);
  }
  path(ring);
  stroke('rgba(190,215,255,0.75)', lw);
  if (!full && cssPpt < 1) return;
  // Names: ring sectors at their middle, the start zone near its top corner, the islands in the four corners.
  const size = (full ? Math.max(12, Math.min(17, 10 + cssPpt * 2)) : 10) * u;
  const put = (id: (typeof RING_ORDER)[number] | 'start' | 'celestial', x: number, y: number) => {
    const z = ZONES[id];
    const lx = X(x, y);
    const ly = Y(x, y);
    if (!onCanvas(cam, lx, ly, 80 * u)) return;
    labels.push({ x: lx, y: ly, t: `${z.icon} ${z.name} ${z.min}–${z.max}`, color: tintText(z.color), size, p: 90 });
    if (full && z.gate) labels.push({ x: lx, y: ly + size * 1.15, t: `⛩️ cổng cấp ${z.gate}`, color: '#e8dcc0', size: size * 0.72, p: 88 });
  };
  RING_ORDER.forEach((id, k) => {
    const a = ((180 + 45 * k) * Math.PI) / 180;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const t0 = half / Math.max(Math.abs(c), Math.abs(sn));
    const t = (t0 + R) / 2;
    put(id, cx + c * t, cy + sn * t);
  });
  put('start', cx - half * 0.72, cy - half * 0.72);
  const k = W * 0.07;
  for (const [x, y] of [[k, k], [W - k, H - k], [W - k, k], [k, H - k]] as const) put('celestial', x, y);
}

/** A readable light label color from a zone color. */
function tintText(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(v + (255 - v) * 0.55);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}
