/**
 * Server-side contract of the atlas world (2026-12-18; shared/atlas.ts, shared/build.ts). Written by the lead before
 * the agents split the work:
 * - W (world generation: mapgen.ts, world.ts, sites.ts, nodes.ts, persist.ts, ecology.ts) PRODUCES an Atlas and keeps
 *   it on `game.world.atlas` (generated from the seed; the mutable parts are saved by their owners as world extras).
 * - L (lairs.ts, dungeons.ts, dungeonmap.ts, treasures.ts) reads atlas.lairs / atlas.chestSpots.
 * - N (explore.ts, npcs.ts, quests.ts, notes.ts, bridges.ts, node streaming) reads atlas.locations / npcs / notes /
 *   bridges / regions and the doors; owns the per-player exploration state.
 * - H (build mode: houses.ts, buildings.ts, raids, combat without fog) reads atlas.noBuild and the core sites.
 *
 * Everything here is deterministic from the seed (so it is NOT saved): positions, names, themes, dangers. What
 * changes at runtime (lair status and claims, repaired bridges, quests taken, chests opened, known locations) is
 * saved by the system that changes it.
 */
import type { CityDecor } from '../../shared/decor';
import type {
  BuildingPurpose,
  FactionId,
  FallenGodId,
  GodId,
  ItemId,
  LairObjective,
  LairTheme,
  LayerLink,
  MapLocation,
  NpcRole,
  RaceId,
  RegionId,
  SiteBuilding,
  TreasureTier,
  ZoneId,
} from '../../shared/index';

export interface Tile {
  x: number;
  y: number;
}

/** A chest or note spot: a world tile, or with `site` a tile of that site building's room. */
export interface SpotTile extends Tile {
  site?: string;
}

/** An open ruin: broken Wall tiles around a Floor rectangle [x, x + w) × [y, y + h). Intact buildings are Atlas.sites. */
export interface AtlasBuilding {
  id: string;
  loc: string;
  purpose: BuildingPurpose;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Gaps in the wall (Floor). */
  doors: Tile[];
}

export interface LairSite {
  /** "lr<n>". */
  id: string;
  loc: string;
  name: string;
  theme: LairTheme;
  objective: LairObjective;
  danger: number;
  hidden: boolean;
  /** Entrance tile in the open world (walkable, reachable from a road or the wild). */
  x: number;
  y: number;
  /** Deterministic seed for its interior layout (dungeonmap). */
  seed: number;
  /** The story lair (hospital basement): its claim always gives a lab_keycard. */
  story?: boolean;
}

export interface NpcSite {
  /** "np<n>". */
  id: string;
  loc: string;
  name: string;
  role: NpcRole;
  x: number; // float tile center
  y: number;
  a: number;
  look: number;
  /** Site building they live in (every settlement NPC of a place with buildings). x, y stay the outdoor spot by its door. */
  home?: string;
  /** Site building they work IN; missing = they work outdoors (guards, farmers, hunters, scouts, quest givers…). */
  work?: string;
  /** People of the civilizations (cities.ts): ids "np_<city>_<slot>", names and ages are fixed by their race. */
  race?: RaceId;
  faction?: FactionId;
  g?: 'm' | 'f';
  ages?: 'young' | 'middle' | 'old';
  /** Shown job, e.g. "Vua". */
  title?: string;
  /** The ruler of a capital (role elder, in the palace) / its envoy, in the lodge outside the main gate. */
  ruler?: true;
  envoy?: true;
}

export interface NoteSite {
  /** "nt<n>". */
  id: string;
  loc: string | null;
  lore: string; // shared/lore.ts LORE key
  /** Inside this site building: x, y are tiles of its room. */
  site?: string;
  x: number;
  y: number;
}

export interface BridgeSite {
  /** "br<n>". */
  id: string;
  name: string;
  x: number;
  y: number;
  /** Every tile of the deck (Bridge, or BrokenBridge while broken). */
  tiles: Tile[];
  /** Starts broken (BrokenBridge tiles) in a fresh world. */
  broken: boolean;
}

/**
 * Things of the layers (2026-12-23) that are neither locations nor nodes. Each stands on a free walkable tile whose 8 neighbours are
 * walkable too, so it may be drawn / treated as a solid prop. `loc` = the location around it (shrines, trials, seals), null for altars
 * in the open.
 * - shrine: `god` (gods.ts) is worshipped here. trial: a trial ground of `god`. altar: cleansing altar (fallen realm).
 * - seal: broken seal of `fallen` (one per fallen god).
 */
export interface LayerSpot {
  /** "sp<n>". */
  id: string;
  kind: 'shrine' | 'trial' | 'altar' | 'seal';
  x: number;
  y: number;
  zone: ZoneId;
  loc: string | null;
  god?: GodId;
  fallen?: FallenGodId;
}

export interface Atlas {
  /** Region of each REGION_CELL² cell, index in REGION_ORDER, row-major; and the welcome string of it. */
  regions: Uint8Array;
  regionStr: string;
  cellsW: number;
  cellsH: number;
  regionAt(tx: number, ty: number): RegionId;
  locations: MapLocation[];
  locationById: Map<string, MapLocation>;
  buildings: AtlasBuilding[];
  /** Enterable buildings (interiors.ts); the furnished room: roomgen.ts sitePlan. */
  sites: SiteBuilding[];
  siteById: Map<string, SiteBuilding>;
  lairs: LairSite[];
  npcs: NpcSite[];
  notes: NoteSite[];
  bridges: BridgeSite[];
  /** Ways between layers, both ends of every pair (layers.ts). Maps without layers: empty. */
  links: LayerLink[];
  spots: LayerSpot[];
  /** Street furniture and ruins (shared/decor.ts), sent with the welcome of their layer. */
  decor?: CityDecor[];
  /** Candidate chest spots per kind (walkable, reachable, not in lairs, not on roads inside buildings' doors). */
  chestSpots: Record<TreasureTier, SpotTile[]>;
  /** No-build circles (build.ts NO_BUILD_KINDS r + NO_BUILD_MARGIN, lair entrances NO_BUILD_NEAR_ENTRANCE). */
  noBuild: { x: number; y: number; r: number }[];
  /** Locations known to everyone from the start (non-hidden). */
  startKnown: string[];
}
