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
 * - Layers (layers.ts, 2026-12-23): both maps draw one layer (its rectangle of the grid). The big map also has a world overview (all
 *   layers as a stack), a rail of layers, a breadcrumb (world > layer > region > city) and a city directory: ui/map/*.ts.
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
  FACTIONS,
  HAZARDS,
  ITEMS,
  LAYERS,
  LINK_KINDS,
  PURPOSES,
  ZONES,
  factionOfZone,
  layerAt,
  layerOfZone,
  gateLevelAt,
  zoneAt,
} from '../../../shared/index';
import { ZONE_TERRAIN_MAP, zoneGrid, zoneOfTile } from '../game/zonePalette';
import { ZONE_ORDER as ZONE_ORDER_IDS } from '../../../shared/index';
import type { BiomeId, C2S, DungeonView, LairState, LayerId, LayerLink, LocationKind, MapLocation, NpcState, QuestView, SiteBuilding, ZoneId } from '../../../shared/index';
import { PARTY_COLOR, partySpots } from '../game/party';
import { gateLeft, type Scene } from '../game/render';
import { TIER_COLOR, type Treasures } from '../game/treasures';
import { nameColor } from '../util/color';
import { el } from '../util/dom';
import type { LiveNpcs } from '../game/npcs';
import type { ClientAtlas } from './atlasUi';
import { clockText, lairObjectiveText, powerText } from './dungeon';
import { emoji, onCanvas, questGlyph, sx, sy, text, toWorld, worldMatrix, FONT } from './map/cam';
import type { Cam, G, Hit, Label, RGB, Rect } from './map/cam';
import { CITY_PPT, cityAt, cityDirectory, drawBuildings, keeperOf, openNow } from './map/city';
import { dataVersion, layerSource, layered, liveSource, paintMaps, reachable, rememberLive, wantLayers } from './map/layerData';
import type { MapSource } from './map/layerData';
import { drawLinks, linkGlyph, linkRows } from './map/links';
import { Crumbs, LayerRail, QuestList } from './map/nav';
import type { Crumb } from './map/nav';
import { Overview } from './map/overview';
import { mapPrefs, prefSig, setMapPref } from './map/prefs';
import type { MapPrefs } from './map/prefs';
import { linkZone, questMarkOn, questSpot, route, stepText } from './map/route';
import { FOG_RGB, Fog, LAYER_BG, MAP_PAL, layerRect, renderTerrain } from './map/terrainImage';
import { drawZones, routeLine, spanning, zoneCenters, zoneRect } from './map/zoneShapes';
import { Panel } from './panel';
import { turnInIds } from './quests';
import './minimap.css';
import './atlas.css';
import './map/map.css';

/** What the map reads from the game (Game satisfies it; `atlas` is C1's game.atlas, missing on old builds). */
export type MapScene = Pick<
  Scene,
  'world' | 'self' | 'players' | 'landmarks' | 'time' | 'username' | 'townId' | 'home' | 'nameOf' | 'dungeon' | 'landmarkAt' | 'zone' | 'party' | 'partyKeys' | 'dayFraction'
> & { readonly atlas?: ClientAtlas | null; readonly live?: LiveNpcs };

/** Big enough to be cut into zones (dungeon and lair floors are not). */
const zoned = (w: { w: number; h: number }): boolean => w.w >= 200 && w.h >= 200;
const REDRAW_MS = 100;
/** Painting new ground on the map pictures, per frame. */
const MAP_PAINT_MS = 1.5;
const MAP_PAINT_OPEN_MS = 6;
/** Big map zoom, CSS px per tile. */
const MAX_PPT = 12;
const MIN_PPT_CAP = 2;
/** Corner minimap zoom, CSS px per tile (about 100 tiles across). */
const MINI_PPT = 1.7;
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

/** The Minimap of each scene (openMap finds it from the game). */
const registry = new WeakMap<object, Minimap>();
export function minimapOf(sc: object): Minimap | undefined {
  return registry.get(sc);
}

// ---------------------------------------------------------------- Minimap

export class Minimap {
  /** Corner widget: add with hud.addOverlay(). */
  readonly root: HTMLElement;
  /** Big map panel: put it in the game's panels record. */
  readonly panel: MapPanel;
  private readonly mini: HTMLCanvasElement;
  private readonly coords: HTMLElement;
  /** The layer (or floor) the player is on. */
  readonly live: MapSource;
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
    const w = sc.world;
    const base = w.ground && w.layer ? w.ground.mapOf(w.layer) : renderTerrain({ w: w.w, h: w.h, terrain: w.terrain, zones: zoneGrid(w) }, w.win, w.layer);
    const fog = new Fog(w.win, w.w);
    this.live = liveSource(sc, base, fog);
    rememberLive(sc, base, fog);
    this.mini = el('canvas', { class: 'minimap-canvas' });
    this.coords = el('span', { class: 'minimap-coords' });
    const dg = sc.dungeon;
    const title = dg ? (dg.lair ? `Bản đồ ổ quái ([[map]])` : 'Bản đồ tầng hầm ngục ([[map]])') : 'Bản đồ thế giới ([[map]])';
    this.root = el('div', { class: 'minimap', title, onclick: () => openFull() }, [
      this.mini,
      el('div', { class: 'minimap-cap' }, [el('span', {}, [el('kbd', { text: 'M' }), dg ? (dg.lair ? ' Ổ quái' : ` Tầng ${dg.floor}`) : ` ${w.layer && w.layer !== 'surface' ? LAYERS[w.layer].name : 'Bản đồ'}`]), this.coords]),
    ]);
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panel = new MapPanel(this, onClose, dg);
  }

  /** C2S for the map (mapLayer); atlasPanels sets it. */
  send: (m: C2S) => void = () => {};

  get scene(): MapScene {
    return this.sc;
  }

  /** Every frame; the minimap redraws at most every REDRAW_MS, the big map right away when its camera moved. */
  update(now: number): void {
    paintMaps(this.panel.isOpen ? MAP_PAINT_OPEN_MS : MAP_PAINT_MS);
    if (this.panel.isOpen && (this.panel.camDirty || now - this.lastFull >= REDRAW_MS)) {
      this.lastFull = now;
      this.panel.draw(now);
    }
    if (now - this.lastDraw < REDRAW_MS) return;
    this.lastDraw = now;
    const self = this.sc.self;
    const zi = this.sc.dungeon || !zoned(this.sc.world) ? null : ZONES[zoneOfTile(this.sc.world, Math.floor(self.x), Math.floor(self.y))];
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
    this.drawStatic(g, cam, dpr, false, now, null, this.live);
    this.drawDynamic(g, cam, dpr, false, now);
  }

  /** In a room: there is no map of it, the big map stays closed. */
  get indoors(): boolean {
    return !!this.sc.world.room;
  }

  /**
   * Terrain, fog, claims, locations, lairs, gates, bridges, NPCs, quests, cores: everything that only changes with
   * atlas.version / landmarks / cores / the camera. hits (big map) collects the clickable markers.
   */
  drawStatic(g: G, cam: Cam, dpr: number, full: boolean, now: number, hits: Hit[] | null, src: MapSource, picked: string | null = null): void {
    const sc = src.sc;
    const world = sc.world;
    const u = dpr;
    const cssPpt = cam.ppt / dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    const layer: LayerId | null = sc.dungeon ? null : (src.layer ?? (zoned(world) ? 'surface' : null));
    g.fillStyle = sc.dungeon ? '#0b0a10' : LAYER_BG[layer ?? 'surface'];
    g.fillRect(0, 0, cam.W, cam.H);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = cssPpt > src.base.width / (src.win.x1 - src.win.x0) ? 'low' : 'high';
    worldMatrix(g, cam);
    const win = src.win;
    g.drawImage(src.base, win.x0, win.y0, win.x1 - win.x0, win.y1 - win.y0);
    const known = sc.dungeon ? null : (sc.atlas ?? null);
    if (known && src.known) {
      const fog = src.fog.canvas(known.explored, known.version);
      g.imageSmoothingQuality = 'high';
      g.drawImage(fog, win.x0, win.y0, fog.width * EXPLORE_CELL, fog.height * EXPLORE_CELL);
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
    const labels: Label[] = [];
    if (layer && zoned(world)) drawZones(g, cam, u, full, cssPpt, layer, mapPrefs.land, labels, hits);
    if (full && atlas && layer && mapPrefs.routes) {
      const ws = [...atlas.locations.values()].filter((l) => l.kind === 'waystone' && sc.zone.attuned.has(zoneAt(l.x + 0.5, l.y + 0.5, world.w, world.h)));
      for (const [i, j] of spanning(ws)) routeLine(g, X(ws[i].x + 0.5, ws[i].y + 0.5), Y(ws[i].x + 0.5, ws[i].y + 0.5), X(ws[j].x + 0.5, ws[j].y + 0.5), Y(ws[j].x + 0.5, ws[j].y + 0.5), u);
    }
    const seen = (x: number, y: number) => seenTile(src, x, y);
    if (full) drawBuildings(g, cam, u, cssPpt, world.sites, seen, picked, labels, hits);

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
    const minRank = !full ? 6 : cssPpt < 0.9 ? 5 : cssPpt < 1.4 ? 4 : cssPpt < 2.4 ? 3 : cssPpt < 4.5 ? 2 : cssPpt < 7 ? 1 : 0;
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
        // The whole surface in one view: cities, waystones and the big places only.
        if (full && cssPpt < 0.9 && kd.rank < 4 && loc.kind !== 'waystone') continue;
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

      // People outdoors (zoomed in); those in a house are listed with it.
      if (full && cssPpt >= 6) {
        for (const n of atlas.npcs.values()) {
          if (n.at && !n.mark) continue;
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
          if (cssPpt >= 9 && !n.at) labels.push({ x: nx, y: ny + r + 10 * u, t: n.name, color: '#cfe6ff', size: 10 * u, p: 5 });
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

    if (atlas?.links) drawLinks(g, cam, u, full, cssPpt, atlas.links.values(), sc.zone.level, labels, hits);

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
        // A caravan on its way is no danger: gold and still, until somebody attacks it.
        const calm = lm.dip === 'caravan' && !lm.total;
        g.fillStyle = calm ? 'rgba(235,190,90,0.6)' : `rgba(255,70,50,${pulse.toFixed(2)})`;
        g.beginPath();
        g.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
        g.fill();
        emoji(g, [...lm.name][0] ?? '!', cx, cy, s * 0.8);
        if (full) {
          const left = lm.left !== undefined && lm.total ? ` · còn ${lm.left}/${lm.total}` : '';
          labels.push({ x: cx, y: cy + s * 0.5 + 12 * u, t: lm.name, color: calm ? '#ffe0a0' : '#ffb0a0', size: 11 * u, p: 80 });
          text(g, `⏳ ${calm ? 'tới nơi sau ' : ''}${clockText(gateLeft(sc, lm, now))}${left}`, cx, cy + s * 0.5 + 25 * u, calm ? '#f0dcb0' : '#ffd0c0', 10 * u, 700);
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
    if (atlas && (mapPrefs.quests || !full)) {
      for (const q of atlas.quests) {
        const p = questMarkOn(q, atlas, layer, sc.self);
        if (!p) continue;
        const qx = X(p.x + 0.5, p.y + 0.5);
        const qy = Y(p.x + 0.5, p.y + 0.5);
        if (!onCanvas(cam, qx, qy, 20 * u)) continue;
        questGlyph(g, qx, qy - (full ? 14 : 7) * u, (full ? 9 : 5) * u, u, q.status === 'ready');
        if (full && p.link) labels.push({ x: qx, y: qy - 28 * u, t: `Lối tới: ${q.title}`, color: '#ffe08a', size: 11 * u, p: 85 });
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
  drawDynamic(g: G, cam: Cam, dpr: number, full: boolean, now: number, sc: MapScene = this.sc): void {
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

/** Has the player (or the town) seen this tile? */
function seenTile(src: MapSource, x: number, y: number): boolean {
  const a = src.sc.atlas;
  return !a || getBit(a.explored, Math.floor(y / EXPLORE_CELL) * Math.ceil(src.sc.world.w / EXPLORE_CELL) + Math.floor(x / EXPLORE_CELL));
}

/** Where a quest's map marker goes: active → its target, ready → its giver. */
export const questMarkPos = questSpot;

// ---------------------------------------------------------------- big map panel

/** Big map (M). Lives in the game's panels record, so Esc / closePanels() closes it. */
export class MapPanel extends Panel {
  readonly canvas: HTMLCanvasElement = el('canvas', { class: 'bigmap-canvas' });
  private readonly stage = el('div', { class: 'bigmap-stage' });
  private readonly top = el('div', { class: 'bigmap-top' });
  private readonly hover = el('div', { class: 'bigmap-hover hidden' });
  private readonly card = el('div', { class: 'map-card hidden' });
  private readonly city = el('div', { class: 'map-city hidden' });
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
  // ---- layers
  /** The map has layers: overview, rail, breadcrumb. */
  private readonly deep: boolean;
  private overview = false;
  private readonly world = new Overview();
  private readonly crumbs = new Crumbs();
  private readonly rail = new LayerRail((l) => (l ? this.openLayer(l) : this.openWorld()));
  private readonly quests: QuestList;
  private view: LayerId | null;
  /** Fit this rectangle once the canvas has its size. */
  private pendingFit: Rect | null = null;
  private citySig = '';
  /** Settlement whose directory the player closed / opened by hand. */
  private cityShut: string | null = null;

  constructor(
    private readonly mm: Minimap,
    onClose: () => void,
    dg: DungeonView | null,
  ) {
    super(dg ? (dg.lair ? `🗺️ ${dg.lair.name}` : `🗺️ Hầm ngục · Tầng ${dg.floor}/${DUNGEON_FLOORS}`) : '🗺️ Bản đồ', 'panel-map', onClose);
    this.deep = layered(mm.scene);
    this.view = mm.live.layer;
    this.quests = new QuestList((p) => this.focus(p.x, p.y), window.innerWidth < 760);
    this.legendBox = el('div', { class: 'map-legend hidden' }, dg ? dungeonLegend() : legend(() => (this.camDirty = true)));
    const btn = (text: string, title: string, fn: () => void) => {
      const b = el('button', { class: 'bigmap-btn', text, title, onclick: fn });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      return b;
    };
    const tools = el('div', { class: 'bigmap-tools' }, [
      btn('＋', 'Phóng to', () => this.zoomBy(1.4)),
      btn('－', 'Thu nhỏ', () => this.zoomBy(1 / 1.4)),
      btn('⤢', this.deep ? 'Cả tầng này' : 'Cả thế giới', () => this.fit()),
      btn('◎', 'Về chỗ bạn', () => this.focus(this.mm.scene.self.x, this.mm.scene.self.y)),
      btn('📖', 'Chú thích, bật tắt lớp hiển thị', () => this.legendBox.classList.toggle('hidden')),
    ]);
    this.stage.append(this.canvas, this.hover, tools, this.city, this.legendBox, this.card);
    if (this.deep) {
      this.stage.append(this.rail.root, this.quests.root);
      this.stage.classList.add('layered');
      this.body.append(this.crumbs.root);
    } else this.stage.append(this.top);
    this.body.append(this.stage);
    this.bindInput();
  }

  /** What is drawn: the layer picked in the rail. */
  private get src(): MapSource {
    const live = this.mm.live;
    return !this.deep || !this.view || this.view === live.layer ? live : layerSource(this.mm.scene, this.view);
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

  // ---------------------------------------------------------------- levels: world > layer > region > city

  openWorld(): void {
    if (!this.deep) return;
    this.overview = true;
    this.world.hover = null;
    this.closeCard();
    this.camDirty = true;
    this.staticSig = '';
  }

  openLayer(l: LayerId): void {
    this.setView(l);
    this.fitRect(layerRect(l));
  }

  openZone(z: ZoneId): void {
    this.setView(layerOfZone(z));
    this.fitRect(zoneRect(z));
  }

  private setView(l: LayerId): void {
    if (this.overview || this.view !== l) this.closeCard();
    this.overview = false;
    this.view = l;
    this.staticSig = '';
    this.hover.classList.add('hidden');
    this.camDirty = true;
  }

  /** Center on a tile (and zoom in a little if far out). */
  centerOn(x: number, y: number, ppt?: number): void {
    this.pendingFit = null;
    this.cam.cx = x;
    this.cam.cy = y;
    if (ppt) this.cam.ppt = ppt * dpr();
    this.clampCam();
    this.camDirty = true;
  }

  /** Open centered on (x, y), on its layer, at a readable zoom (quest log 📍). */
  focus(x: number, y: number): void {
    const l = this.deep ? layerAt(x, y) : null;
    if (l) this.setView(l);
    this.positioned = true;
    this.centerOn(x, y, Math.max(4, this.cam.ppt / dpr()));
  }

  private fitRect(r: Rect): void {
    this.positioned = true;
    this.pendingFit = r;
    this.camDirty = true;
    if (this.cam.W > 50) this.applyFit();
  }
  private applyFit(): void {
    const r = this.pendingFit;
    if (!r) return;
    this.pendingFit = null;
    this.cam.cx = (r.x0 + r.x1) / 2;
    this.cam.cy = (r.y0 + r.y1) / 2;
    this.cam.ppt = Math.max(this.minPpt(), Math.min(MAX_PPT * dpr(), this.fitPpt(r) * 0.98));
  }
  /** Zoom at which a rectangle, turned 45°, fills the canvas. */
  private fitPpt(r: Rect): number {
    return Math.min(this.cam.W, this.cam.H) / ((r.x1 - r.x0 + r.y1 - r.y0) * Math.SQRT1_2);
  }

  private minPpt(): number {
    return Math.min(this.fitPpt(this.src.win), MIN_PPT_CAP * dpr());
  }

  private fit(): void {
    if (this.overview) return;
    const r = this.src.win;
    this.cam.cx = (r.x0 + r.x1) / 2;
    this.cam.cy = (r.y0 + r.y1) / 2;
    this.cam.ppt = this.minPpt() || 1;
    this.camDirty = true;
  }

  private zoomBy(f: number, px = this.cam.W / 2, py = this.cam.H / 2): void {
    if (this.overview) {
      // zooming into the overview opens the region under the pointer
      const o = f > 1 ? (this.world.hit(px, py) ?? null) : null;
      if (o) this.openZone(o.zone);
      return;
    }
    if (this.deep && f < 1 && this.cam.ppt <= this.minPpt() * 1.001) {
      if (++this.outTicks >= 4) this.openWorld();
      return;
    }
    this.outTicks = 0;
    const before = toWorld(this.cam, px, py);
    this.cam.ppt = Math.max(this.minPpt(), Math.min(MAX_PPT * dpr(), this.cam.ppt * f));
    const after = toWorld(this.cam, px, py);
    this.cam.cx += before.x - after.x;
    this.cam.cy += before.y - after.y;
    this.clampCam();
    this.camDirty = true;
  }
  /** Zoom-out steps past the whole layer: a few more lead to the world overview. */
  private outTicks = 0;

  private clampCam(): void {
    const r = this.src.win;
    this.cam.cx = Math.max(r.x0, Math.min(r.x1, this.cam.cx));
    this.cam.cy = Math.max(r.y0, Math.min(r.y1, this.cam.cy));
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
    if (this.overview) {
      const o = this.world.hit(px, py);
      this.canvas.style.cursor = o ? 'pointer' : 'default';
      if (o?.zone !== this.world.hover?.zone) {
        this.world.hover = o;
        this.camDirty = true;
        this.staticSig = '';
      }
      this.hover.textContent = o ? this.world.describe(o, this.mm.scene) : '';
      this.hover.classList.toggle('hidden', !o);
      return;
    }
    const h = this.hitAt(px, py);
    this.canvas.style.cursor = h ? 'pointer' : 'grab';
    const s = this.src.sc;
    const a = s.atlas;
    const w = toWorld(this.cam, px, py);
    const r = this.src.win;
    if (!a || s.dungeon || w.x < r.x0 || w.y < r.y0 || w.x >= r.x1 || w.y >= r.y1) {
      this.hover.classList.add('hidden');
      return;
    }
    const upper = !this.src.layer || this.src.layer === 'surface';
    const place = upper && a.regions ? REGIONS[regionAt(a.regions, a.cellsW, w.x, w.y)] : ZONES[zoneAt(w.x, w.y, s.world.w, s.world.h)];
    const t = (h && this.hitName(h)) ?? (seenTile(this.src, w.x, w.y) ? `${place.icon} ${place.name}` : '❔ Chưa khám phá');
    this.hover.textContent = `${t} · (${Math.floor(w.x)}, ${Math.floor(w.y)})`;
    this.hover.classList.remove('hidden');
  }

  private hitName(h: Hit): string | null {
    const a = this.src.sc.atlas;
    if (!a) return null;
    if (h.kind === 'zone') return `${ZONES[h.id as ZoneId].icon} ${ZONES[h.id as ZoneId].name}`;
    if (h.kind === 'site') {
      const b = this.src.sc.world.siteById.get(h.id);
      return b ? `${b.name} · ${PURPOSES[b.purpose].name}` : null;
    }
    if (h.kind === 'link') {
      const l = a.links?.get(h.id);
      return l ? `${LINK_KINDS[l.kind].icon} ${LINK_KINDS[l.kind].name} → ${l.to || ZONES[linkZone(l)].name}` : null;
    }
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
    if (this.overview) {
      const o = this.world.hit(px, py);
      if (o) this.openZone(o.zone);
      return;
    }
    const h = this.hitAt(px, py);
    if (h) this.select(h.kind, h.id);
    else this.closeCard();
  }

  private select(kind: Hit['kind'], id: string): void {
    this.selected = { kind, id };
    this.cardSig = '';
    this.staticSig = '';
    this.renderCard();
  }

  private closeCard(): void {
    if (this.selected?.kind === 'site') this.staticSig = '';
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
      this.staticSig = '';
    }
    this.cam.W = W;
    this.cam.H = H;
    this.applyFit();
    if (!this.overview && this.cam.ppt < this.minPpt()) this.cam.ppt = this.minPpt();
    if (this.deep) wantLayers(this.overview ? reachable(s) : [this.view ?? 'surface'], this.mm.live.layer, (m) => this.mm.send(m));
    const g = this.canvas.getContext('2d');
    const cg = this.cache.getContext('2d');
    if (!g || !cg) return;
    if (this.overview) this.drawWorld(g, cg, d, now);
    else this.drawLayer(g, cg, d, now);
    this.camDirty = false;
    this.renderNav();
    if (this.selected) this.renderCard();
  }

  private drawWorld(g: G, cg: G, d: number, now: number): void {
    const s = this.mm.scene;
    const layer = layerAt(s.self.x, s.self.y);
    const sig = `w|${dataVersion}|${s.atlas?.version}|${layer}|${s.zone.level}|${s.zone.attuned.size}|${prefSig()}|${this.world.hover?.zone}|${this.cam.W}x${this.cam.H}`;
    if (sig !== this.staticSig) {
      this.staticSig = sig;
      this.world.draw(cg, this.cam.W, this.cam.H, d, s);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.cache, 0, 0);
    this.world.drawSelf(g, d, s, now);
  }

  private drawLayer(g: G, cg: G, d: number, now: number): void {
    const src = this.src;
    const s = src.sc;
    let lmSig = '';
    for (const lm of s.landmarks.values()) lmSig += `${lm.id}${lm.active ? 1 : 0}${lm.reached ?? ''},`;
    const coreSig = `${s.world.cores.size}|${s.townId}|${s.time.day <= EARLY_DAYS}|${s.zone.level}|${s.zone.attuned.size}`;
    const sig = `${src.layer}|${dataVersion}|${prefSig()}|${s.atlas?.version ?? -1}|${this.mm.scene.atlas?.version}|${this.cam.cx.toFixed(2)},${this.cam.cy.toFixed(2)},${this.cam.ppt.toFixed(3)}|${this.cam.W}x${this.cam.H}|${lmSig}|${coreSig}`;
    // Gate countdowns tick: refresh the static layer every few seconds anyway.
    if (sig !== this.staticSig || now - this.staticAt > 3000) {
      this.staticSig = sig;
      this.staticAt = now;
      this.hits = [];
      this.mm.drawStatic(cg, this.cam, d, true, now, this.hits, src, this.selected?.kind === 'site' ? this.selected.id : null);
      if (!src.known) text(cg, 'Bạn chưa có bản đồ của tầng này', this.cam.W / 2, this.cam.H - 60 * d, '#f0e4c8', 14 * d, 700);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.cache, 0, 0);
    this.mm.drawDynamic(g, this.cam, d, true, now, s);
  }

  /** Breadcrumb, rail, quest list, city directory. */
  private renderNav(): void {
    this.stage.classList.toggle('overview', this.overview);
    if (!this.deep) {
      this.renderTop();
      this.renderCity(null);
      return;
    }
    const live = this.mm.scene;
    const list: Crumb[] = [{ text: '🌐 Thế giới', go: () => this.openWorld() }];
    let city: MapLocation | null = null;
    if (!this.overview) {
      const src = this.src;
      const L = LAYERS[src.layer ?? 'surface'];
      const z = ZONES[zoneAt(this.cam.cx, this.cam.cy, src.sc.world.w, src.sc.world.h)];
      list.push({ text: `${L.icon} ${L.name}`, go: () => this.openLayer(L.id) });
      if (src.sc.atlas && this.cam.ppt / dpr() >= CITY_PPT) city = cityAt(src.sc.atlas, this.cam.cx, this.cam.cy);
      if (city || this.cam.ppt > this.minPpt() * 1.45) list.push({ text: `${z.icon} ${z.name}`, go: () => this.openZone(z.id) });
      if (city) {
        const c = city;
        list.push({ text: `${LOCATION_KINDS[c.kind].icon} ${c.name}`, go: () => this.fitRect({ x0: c.x - c.r, y0: c.y - c.r, x1: c.x + c.r, y1: c.y + c.r }) });
      }
    }
    this.crumbs.set(list, this.infoText());
    this.rail.set(live, this.overview ? null : this.src.layer);
    this.quests.set(live, `${dataVersion}|${live.atlas?.links?.size}`);
    this.renderCity(city);
  }

  private renderCity(c: MapLocation | null): void {
    const src = this.src;
    const s = src.sc;
    const a = s.atlas;
    if (!c || !a) {
      this.city.classList.add('hidden');
      this.citySig = '';
      this.cityShut = null;
      return;
    }
    const narrow = this.stage.clientWidth < 760;
    const open = narrow ? this.cityShut === c.id : this.cityShut !== c.id;
    const picked = this.selected?.kind === 'site' ? this.selected.id : null;
    const sig = `${c.id}|${open}|${a.version}|${Math.floor(s.time.t * 100)}|${picked}`;
    this.city.classList.remove('hidden');
    if (sig === this.citySig) return;
    this.citySig = sig;
    const scroll = this.city.scrollTop;
    this.city.classList.toggle('shut', !open);
    const flip = el('button', {
      class: 'mapc-flip',
      text: open ? '✕' : `📋 Nhà cửa ở ${c.name}`,
      title: open ? 'Thu gọn' : 'Danh sách nhà và dịch vụ',
      onclick: () => {
        this.cityShut = open === narrow ? null : c.id;
        this.citySig = '';
        this.camDirty = true;
      },
    });
    const rows = open
      ? cityDirectory(c, a, s, s.world.sites, (x, y) => seenTile(src, x, y), picked, (b) => {
          if (narrow) this.cityShut = null;
          this.centerOn(b.x + b.w / 2, b.y + b.h / 2, Math.max(8, this.cam.ppt / dpr()));
          this.select('site', b.id);
        })
      : [];
    this.city.replaceChildren(flip, ...rows);
    this.city.scrollTop = scroll;
  }

  private infoText(): string {
    const s = this.mm.scene;
    const a = this.overview ? s.atlas : this.src.sc.atlas;
    const lairs = a ? [...a.lairs.values()] : [];
    const cleared = lairs.filter((l) => l.status === 'cleared').length;
    const parts = [`📍 (${Math.floor(s.self.x)}, ${Math.floor(s.self.y)})`, `Ngày ${s.time.day}`];
    if (!this.overview && a) parts.push(`${a.locations.size} nơi đã biết`, `${lairs.length} ổ quái${cleared ? ` (${cleared} đã phá)` : ''}`);
    return parts.join(' · ');
  }

  /** Dungeon and lair floors, old maps: one line on top. */
  private renderTop(): void {
    const s = this.mm.scene;
    const dg = s.dungeon;
    let t: string;
    if (!dg) t = this.infoText();
    else if (dg.lair) t = `🕳️ ${dg.lair.name} · ${lairObjectiveText(dg.lair.objective)} · còn ${dg.left}/${dg.total}`;
    else {
      const last = dg.floor >= DUNGEON_FLOORS;
      const state = dg.cleared ? (last ? '🏆 đã chinh phục' : `✔ cầu thang xuống tầng ${dg.floor + 1} đã mở`) : '👑 Chúa hầm ngục còn sống';
      t = `⛓ Tầng ${dg.floor}/${DUNGEON_FLOORS} · quái còn ${dg.left}/${dg.total} · ${state}`;
    }
    if (t === this.topSig) return;
    this.topSig = t;
    this.top.textContent = t;
  }

  /** The info card of the selected marker (re-rendered when its data changes). */
  private renderCard(): void {
    const sel = this.selected;
    const s = this.src.sc;
    const a = s.atlas;
    if (!sel || !a) return;
    const sig = `${sel.kind}|${sel.id}|${a.version}|${dataVersion}|${currentGuide()?.id ?? ""}|${sel.kind === 'site' ? Math.floor(s.time.t * 100) : ''}`;
    if (sig === this.cardSig) return;
    this.cardSig = sig;
    let content: HTMLElement[] | null = null;
    if (sel.kind === 'loc') {
      const l = a.locations.get(sel.id);
      if (l) content = locationCard(l, a, s);
    } else if (sel.kind === 'lair') {
      const l = a.lairs.get(sel.id);
      if (l) content = lairCard(l, a, s);
    } else if (sel.kind === 'zone') content = zoneCard(sel.id as ZoneId, s, () => this.openZone(sel.id as ZoneId));
    else if (sel.kind === 'link') {
      const l = a.links?.get(sel.id);
      if (l) content = linkCard(l, s, () => this.crossLink(l));
    } else if (sel.kind === 'site') {
      const b = s.world.siteById.get(sel.id);
      if (b) content = siteCard(b, a, s);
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

  /** The other end of a link: that very spot when it is known, else its region. */
  private crossLink(l: LayerLink): void {
    const z = linkZone(l);
    const o = layerSource(this.mm.scene, layerOfZone(z)).sc.atlas?.links?.get(l.other);
    if (o) this.focus(o.x, o.y);
    else this.openZone(z);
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
    return npcsOf(q).some((id) => a.npcs.get(id)?.loc === locId);
  });
}

/** Who the player has to see about `q` now. */
const npcsOf = (q: QuestView): string[] => (q.sides ? q.sides.map((o) => o.npc) : q.status === 'ready' ? turnInIds(q) : [q.giver]);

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
  if (zoned(s.world)) {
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
  if (l.faction) out.push(row('Thuộc về', `${FACTIONS[l.faction].icon} ${FACTIONS[l.faction].name}`));
  out.push(wayRow(l, s));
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

/** Distance on the same layer, else the first link to take. */
function wayRow(p: { x: number; y: number }, s: MapScene): HTMLElement {
  if (!layered(s) || layerAt(p.x, p.y) === layerAt(s.self.x, s.self.y)) return row('Cách bạn', `${Math.round(Math.hypot(p.x + 0.5 - s.self.x, p.y + 0.5 - s.self.y))} ô`);
  const steps = route(s.self, p);
  if (!steps?.length) return row('Lối đi', 'chưa biết');
  return row('Lối đi', `${steps.map(stepText).join(', rồi ')}`);
}

function zoneCard(z: ZoneId, s: MapScene, zoom: () => void): HTMLElement[] {
  const d = ZONES[z];
  const f = factionOfZone(z);
  const L = LAYERS[layerOfZone(z)];
  const c = zoneCenters(z)[0];
  const [x, y] = z === 'start' ? [LAYERS.surface.w / 2, LAYERS.surface.h / 2] : c;
  const out: HTMLElement[] = [
    cardHead(d.icon, d.name, `${L.icon} ${L.name}`),
    row('Cấp', `${d.min}–${d.max}`),
    row('Vào vùng', !d.gate ? 'Ai cũng vào được' : s.zone.level >= d.gate ? `✔ Cấp ${d.gate}` : `🔒 Cần cấp ${d.gate} (bạn cấp ${s.zone.level})`, s.zone.level >= d.gate ? 'good' : 'bad'),
  ];
  if (f) out.push(row('Thuộc về', `${FACTIONS[f].icon} ${FACTIONS[f].name}`), row('Người đứng đầu', FACTIONS[f].ruler));
  if (f && FACTIONS[f].zones[0] === z) out.push(row('Kinh đô', FACTIONS[f].capital));
  if (d.hazard !== 'none') out.push(row('Nguy hiểm', `${HAZARDS[d.hazard].icon} ${HAZARDS[d.hazard].name}`));
  if (d.material) out.push(row('Nguyên liệu', `${ITEMS[d.material]?.icon ?? ''} ${ITEMS[d.material]?.name ?? ''}`));
  if (d.boss) out.push(row('Chúa vùng', d.boss));
  out.push(row('Cột dịch chuyển', s.zone.attuned.has(z) ? '✨ Đã kết nối' : 'Chưa kết nối', s.zone.attuned.has(z) ? 'good' : ''));
  if (layered(s) && layerOfZone(z) !== layerAt(s.self.x, s.self.y)) out.push(wayRow({ x, y }, s));
  out.push(el('button', { class: 'btn map-card-btn', text: '🔍 Phóng to vùng này', onclick: zoom }), el('div', { class: 'map-card-desc', text: d.desc }));
  return out;
}

function linkCard(l: LayerLink, s: MapScene, cross: () => void): HTMLElement[] {
  const v = linkRows(l, s.zone.level);
  const other = LAYERS[layerOfZone(linkZone(l))];
  return [cardHead(v.icon, v.name, v.sub), ...v.rows.map(([a, b, c]) => row(a, b, c)), wayRow(l, s), el('button', { class: 'btn map-card-btn', text: `${other.icon} Xem đầu bên kia`, onclick: cross })];
}

function siteCard(b: SiteBuilding, a: ClientAtlas, s: MapScene): HTMLElement[] {
  const n = keeperOf(b, a);
  const o = openNow(b.role, n, s);
  const loc = a.locations.get(b.loc);
  const out = [cardHead(b.role ? NPC_ROLES[b.role].icon : '🏠', b.name, `${PURPOSES[b.purpose].name}${loc ? ` · ${loc.name}` : ''}`)];
  if (n) out.push(row('Người ở đây', `${n.name}, ${NPC_ROLES[n.role].name.toLowerCase()}`));
  if (o) out.push(row('Phục vụ', o.note, o.open ? 'good' : 'bad'));
  if (b.locked) out.push(row('Cửa', `🔒 Cần ${ITEMS[b.locked].icon} ${ITEMS[b.locked].name}`, 'bad'));
  out.push(wayRow(b.apron, s), el('div', { class: 'map-card-desc', text: 'Đứng trước cửa bấm [[interact]] để vào.' }));
  if (n) out.push(...a.quests.filter((q) => npcsOf(q).includes(n.id) && q.status !== 'done').map(questLine));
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
  const qs = a.quests.filter((q) => npcsOf(q).includes(n.id) && q.status !== 'done');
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

function legend(changed: () => void): HTMLElement[] {
  const fakeLair = (status: LairState['status'], claimable: boolean): LairState => ({ id: '', loc: '', name: '', theme: 'cave', x: 0, y: 0, danger: 3, objective: 'core', status, hidden: false, dungeon: null, inside: 0, claimable });
  const kinds = el(
    'div',
    { class: 'legend-kinds' },
    (Object.keys(LOCATION_KINDS) as LocationKind[]).map((k) => el('span', { title: LOCATION_KINDS[k].name }, [el('span', { class: 'legend-emoji', text: LOCATION_KINDS[k].icon }), LOCATION_KINDS[k].name])),
  );
  const toggle = (k: keyof MapPrefs, label: string) => {
    const box = el('input', { type: 'checkbox', checked: mapPrefs[k] });
    box.addEventListener('change', () => {
      setMapPref(k, box.checked);
      changed();
    });
    return el('label', { class: 'legend-toggle' }, [box, label]);
  };
  return [
    el('h4', { text: 'Hiển thị' }),
    toggle('land', 'Lãnh thổ các tộc'),
    toggle('routes', 'Đường nối các cột dịch chuyển đã kết nối'),
    toggle('quests', 'Mục tiêu nhiệm vụ'),
    el('h4', { text: 'Chú thích' }),
    legendRow(legendIcon((g, c, u) => selfArrow(g, c, c, -Math.PI / 4, 7 * u, u, 0, false)), 'Bạn'),
    legendRow(legendIcon((g, c, u) => linkGlyph(g, c, c, 7 * u, u, { kind: 'cave' }, true)), 'Lối sang tầng khác', 'viền đỏ: chưa đủ cấp; [[interact]] ở gần để đi'),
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
    legendRow(legendIcon((g, c, u) => lairGlyph(g, c, c, 7 * u, u, fakeLair('active', false))), '☠️ Ổ quái', '💀 = mức nguy hiểm; [[interact]] ở cửa để vào'),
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
    legendRow(legendIcon((g, c, u) => stairsGlyph(g, c, c, 7.5 * u, u, 0, true)), '⬇ Cầu thang (mở)', '[[interact]] để xuống tầng sau'),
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
