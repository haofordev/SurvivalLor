/**
 * What the client knows about each layer, kept in a module variable because Game (and the Minimap) is rebuilt at every layer change. The
 * layer the player is on registers its live atlas; the others are asked for with C2S mapLayer while the big map is open.
 */
import { EXPLORE_CELL, LAYERS, LAYER_ORDER, LAYER_REGIONS, WORLD_H, WORLD_W, ZONES, decodeBits } from '../../../../shared/index';
import type { BuildingState, C2S, Landmark, LayerId, QuestView, S2C, SiteBuilding } from '../../../../shared/index';
import { groundStore } from '../../game/groundStore';
import type { ClientAtlas } from '../atlasUi';
import type { MapScene } from '../minimap';
import type { Rect } from './cam';
import { Fog, layerRect, renderSketch } from './terrainImage';

export type MapLayerMsg = Extract<S2C, { t: 'mapLayer' }>;

export interface LayerEntry {
  layer: LayerId;
  win: Rect;
  base: HTMLCanvasElement;
  fog: Fog;
  atlas: ClientAtlas;
  sites: SiteBuilding[];
  cores: Map<string, BuildingState>;
  landmarks: Map<string, Landmark>;
  landmarkAt: Map<string, number>;
  /** performance.now() of the data; 0 = only a sketch, nothing known yet. */
  at: number;
}

/** Everything drawing one layer needs: a scene whose world and atlas are that layer's. */
export interface MapSource {
  layer: LayerId | null;
  live: boolean;
  sc: MapScene;
  win: Rect;
  base: HTMLCanvasElement;
  fog: Fog;
  known: boolean;
}

/** Older answers are asked for again when the layer is opened. */
const STALE_MS = 20_000;
/** The server drops requests closer than 400 ms; ask again when nothing came. */
const RETRY_MS = 1500;
const GAP_MS = 600;

const entries = new Map<LayerId, LayerEntry>();
let owner = '';
let clock = 0;
let asked: { layer: LayerId; at: number } | null = null;
/** Bumps on every answer: the map redraws. */
export let dataVersion = 0;

/** True when the map of this scene has layers (not a room, dungeon or old small map). */
export function layered(sc: MapScene): boolean {
  return !sc.dungeon && !!sc.world.layer && sc.world.h >= WORLD_H;
}

/** Paints map pictures that wait (new ground) for at most `ms`. */
export function paintMaps(ms: number): void {
  if (groundStore()?.paintMaps(ms)) dataVersion++;
}

/** Called by the Minimap of every new Game. */
export function rememberLive(sc: MapScene, base: HTMLCanvasElement, fog: Fog): void {
  // Another account, or the clock went back (the world was reset): nothing cached is true any more.
  const t = sc.time.day + sc.time.t;
  if (sc.username !== owner || t < clock - 0.01) entries.clear();
  owner = sc.username;
  clock = t;
  liveAsked = -1e9;
  const layer = sc.world.layer;
  if (!layered(sc) || !layer || !sc.atlas) return;
  entries.set(layer, {
    layer,
    win: sc.world.win,
    base,
    fog,
    atlas: sc.atlas,
    sites: [...sc.world.sites],
    cores: sc.world.cores,
    landmarks: sc.landmarks as Map<string, Landmark>,
    landmarkAt: sc.landmarkAt as Map<string, number>,
    at: performance.now(),
  });
}

export function entryOf(layer: LayerId): LayerEntry | null {
  return entries.get(layer) ?? null;
}

const sketches = new Map<LayerId, LayerEntry>();
/** Regions only: what a layer looks like before the first answer. */
function sketch(layer: LayerId): LayerEntry {
  let e = sketches.get(layer);
  if (!e) {
    const win = layerRect(layer);
    e = { layer, win, base: renderSketch(layer), fog: new Fog(win, WORLD_W), atlas: emptyAtlas(), sites: [], cores: new Map(), landmarks: new Map(), landmarkAt: new Map(), at: 0 };
    sketches.set(layer, e);
  }
  return e;
}
export function entryOrSketch(layer: LayerId): LayerEntry {
  return entries.get(layer) ?? sketch(layer);
}

function emptyAtlas(): ClientAtlas {
  const cellsW = Math.ceil(WORLD_W / EXPLORE_CELL);
  const cellsH = Math.ceil(WORLD_H / EXPLORE_CELL);
  return { regions: '', cellsW, cellsH, explored: new Uint8Array(Math.ceil((cellsW * cellsH) / 8)), locations: new Map(), lairs: new Map(), npcs: new Map(), bridges: new Map(), notes: new Map(), links: new Map(), quests: [], version: 0 };
}

/** S2C mapLayer. */
export function storeLayer(m: MapLayerMsg, live: LayerId | null): void {
  if (asked?.layer === m.layer) asked = null;
  if (m.layer === live) return; // the live atlas is fresher
  const old = entries.get(m.layer);
  // the ground itself is in the store already (net/socket.ts)
  const base = groundStore()?.mapOf(m.layer);
  if (!base) return;
  const win = layerRect(m.layer);
  const atlas = emptyAtlas();
  atlas.version = ++dataVersion;
  atlas.explored = decodeBits(m.explored, atlas.explored.length);
  atlas.regions = old?.atlas.regions ?? '';
  atlas.bridges = old?.atlas.bridges ?? atlas.bridges;
  for (const l of m.locations) atlas.locations.set(l.id, l);
  for (const l of m.lairs) atlas.lairs.set(l.id, l);
  for (const l of m.links) atlas.links!.set(l.id, l);
  for (const n of m.npcs ?? []) if (!n.gone) atlas.npcs.set(n.id, n);
  entries.set(m.layer, {
    layer: m.layer,
    win,
    base,
    fog: new Fog(win, WORLD_W),
    atlas,
    sites: m.sites ?? old?.sites ?? [],
    cores: old?.cores ?? new Map(),
    landmarks: old?.landmarks ?? new Map(),
    landmarkAt: old?.landmarkAt ?? new Map(),
    at: performance.now(),
  });
}

/** The open map wants these layers, most wanted first: asks for one at a time. */
export function wantLayers(list: LayerId[], live: LayerId | null, send: (m: C2S) => void): void {
  const now = performance.now();
  // the explored ground of the own layer beyond what was streamed around the player
  if (live && now - liveAsked > STALE_MS && now - lastSend >= GAP_MS) {
    liveAsked = lastSend = now;
    send({ t: 'mapLayer', layer: live, have: true });
    return;
  }
  if (asked && now - asked.at < (entries.has(asked.layer) ? RETRY_MS * 2 : RETRY_MS)) return;
  if (now - lastSend < GAP_MS) return;
  for (const l of list) {
    if (l === live) continue;
    const e = entries.get(l);
    if (e && now - e.at < STALE_MS) continue;
    // a layer that does not answer waits behind the others
    if (asked?.layer === l && list.length > 1) {
      asked = null;
      continue;
    }
    asked = { layer: l, at: now };
    lastSend = now;
    send(e ? { t: 'mapLayer', layer: l, have: true } : { t: 'mapLayer', layer: l });
    return;
  }
}
let lastSend = -1e9;
let liveAsked = -1e9;

/** Layers worth knowing for the overview: those whose easiest region this level can enter, and any with an attuned waystone. */
export function reachable(sc: MapScene): LayerId[] {
  return LAYER_ORDER.filter((l) => l === 'surface' || LAYER_REGIONS.some((r) => r.layer === l && (ZONES[r.zone].gate <= sc.zone.level || sc.zone.attuned.has(r.zone)))).sort((a, b) => LAYERS[a].w * LAYERS[a].h - LAYERS[b].w * LAYERS[b].h);
}

export function liveSource(sc: MapScene, base: HTMLCanvasElement, fog: Fog): MapSource {
  return { layer: sc.world.layer ?? null, live: true, sc, win: sc.world.win, base, fog, known: true };
}

const ghosts = new WeakMap<LayerEntry, { sc: MapScene; ghost: MapSource }>();
/** The live scene seen from another layer: everything but the world, its places and the people near you stays the same. */
export function layerSource(sc: MapScene, layer: LayerId): MapSource {
  const e = entryOrSketch(layer);
  const had = ghosts.get(e);
  if (had && had.sc === sc) return had.ghost;
  const { win } = e;
  const world = { w: WORLD_W, h: WORLD_H, win, layer, room: null, sites: e.sites, siteById: new Map(e.sites.map((b) => [b.id, b])), cores: e.cores };
  // own places come from the entry, quests are always the live ones
  const atlas = Object.create(e.atlas, { quests: { get: (): QuestView[] => sc.atlas?.quests ?? [] } }) as ClientAtlas;
  const ghostSc = Object.create(sc, {
    world: { value: world },
    atlas: { value: atlas },
    players: { value: new Map() },
    landmarks: { value: e.landmarks },
    landmarkAt: { value: e.landmarkAt },
    live: { value: undefined },
    home: { value: ownCore(e.cores, sc.username) },
  }) as MapScene;
  const ghost: MapSource = { layer, live: false, sc: ghostSc, win, base: e.base, fog: e.fog, known: e.at > 0 };
  ghosts.set(e, { sc, ghost });
  return ghost;
}
function ownCore(cores: Map<string, BuildingState>, name: string): BuildingState | null {
  for (const b of cores.values()) if (b.owner === name) return b;
  return null;
}
