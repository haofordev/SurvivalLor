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
import type {
  BuildingPurpose,
  ItemId,
  LairObjective,
  LairTheme,
  MapLocation,
  NpcRole,
  RegionId,
  TreasureTier,
} from '../../shared/index';

export interface Tile {
  x: number;
  y: number;
}

/** A building of a location: Wall tiles around a Floor rectangle [x, x + w) × [y, y + h), with door gaps. */
export interface AtlasBuilding {
  id: string;
  loc: string;
  purpose: BuildingPurpose;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Door gap tiles (Floor or LockedDoor). */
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
}

export interface NoteSite {
  /** "nt<n>". */
  id: string;
  loc: string | null;
  lore: string; // shared/lore.ts LORE key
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

export interface DoorSite {
  x: number;
  y: number;
  key: ItemId;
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
  lairs: LairSite[];
  npcs: NpcSite[];
  notes: NoteSite[];
  bridges: BridgeSite[];
  doors: DoorSite[];
  /** Candidate chest spots per kind (walkable, reachable, not in lairs, not on roads inside buildings' doors). */
  chestSpots: Record<TreasureTier, Tile[]>;
  /** No-build circles (build.ts NO_BUILD_KINDS r + NO_BUILD_MARGIN, lair entrances NO_BUILD_NEAR_ENTRANCE). */
  noBuild: { x: number; y: number; r: number }[];
  /** Locations known to everyone from the start (non-hidden). */
  startKnown: string[];
}
