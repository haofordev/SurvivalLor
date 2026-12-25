/**
 * The zone world (rework phase 5, 2026-12-22; contract shared/zones.ts). One MAP_W × MAP_H map:
 *
 * 1. Start zone: the old generator (mapgen.ts Gen) runs at START_MAP × START_MAP and is pasted into the middle
 *    square, every place shifted by the offset. Its sea border becomes beach (lakes and rivers stay).
 * 2. Ring zones (RING_ORDER, one 45° sector each) are painted with their own terrain mix: forest (greenwood), rock and
 *    mountain blobs (stonefall), bog and pools (swamp), snow fields (frozen), dunes and oases (desert), a shore that
 *    runs into the sea (coast), lava rivers and pools (volcano), dark forest (shadow). Unreachable pockets are filled
 *    or joined to the zone's main area.
 * 3. Celestial sea (outside CELESTIAL_RADIUS): deep water with 3–5 islands in the corners, each ringed by a ZoneGate
 *    beach line (level 85 to land).
 * 4. Borders: a Mountain ridge on every land zone border (2 tiles each side; the coast's sea side is open water),
 *    broken by GATES_PER_BORDER (3 on long borders) openings: ZoneGate tiles on the side of the zone they open (the
 *    zone with the higher gate level), plain ground on the other side, the corridor carved until both zones' main
 *    areas. Each opening is a 'zone_gate' location.
 * 5. Per non-start zone: an 'outpost' (friendly: quest giver, trader, medic, smith, 2 guards, and 3–4 newcomers by
 *    zone, mapgen.ts NEWCOMERS, each with a building around the square), a 'waystone' near it,
 *    a 'zone_boss' arena (r 6, deep in the zone), 2–3 lairs (danger from the zone level), 2 hidden cabins / ruins,
 *    chests, the zone's own node and the usual trees / rocks / bushes of its feel. The start zone gets a waystone near
 *    the spawn town; the coast 2–3 'dock's, every island one (each with a captain, mapgen.ts newcomersPlace). Celestial: outpost + waystone on the biggest island,
 *    the boss arena on the next one.
 *
 * Deterministic from the seed (streams g.rng(200 + …)). Region of ring and sea tiles: 'wild' (zones.ts is the zone
 * identity: zoneAt).
 */
import {
  CELESTIAL_RADIUS,
  GATES_PER_BORDER,
  NODES,
  ORE_DENSITY,
  PURPOSES,
  RING_ORDER,
  START_MAP,
  SURFACE_ZONES,
  SURVIVAL_NODE_DENSITY,
  Terrain,
  ZONES,
  ZONE_ORDER,
  zoneAt,
  zoneDepth,
  zoneLevelAt,
  type LairTheme,
  type LocationKind,
  type NodeKind,
  type NpcRole,
  type RegionId,
  type TreasureTier,
  type ZoneId,
} from '../../shared/index';
import {
  DIRS4,
  Gen,
  OUTPOST_BUILDINGS,
  OCC_BLD,
  OCC_KEEP,
  OCC_LOC,
  OCC_NOBLOCK,
  OCC_ROAD,
  SURVIVAL_KINDS,
  WK_LAKE,
  WK_SEA,
  bfsReach,
  fbm,
  groundTerrain,
  nodeTerrainFits,
  regionNodeDensity,
  tileDist,
  valueNoise,
  type GeneratedMap,
  type Loc,
  type SiteSpec,
  type TerrainView,
  type Tile,
} from './mapgen';

const ZI = Object.fromEntries(ZONE_ORDER.map((z, i) => [z, i])) as Record<ZoneId, number>;
const START = ZI.start;
const CEL = ZI.celestial;
const COAST = ZI.coast;
/** Water kind marker for lava and bog (blocks buildings and open-tile lists like water does). */
const WK_HAZARD = 4;
/** Ridge half width on each side of a zone border (Chebyshev distance to the other zone). */
const BAND = 2;
/** Gate openings: at least this far from a third zone (triple points) and from the start square's corners. */
const GATE_TRIPLE_GAP = 14;
const GATE_CORNER_GAP = 10;
/** Walkable pockets smaller than this are filled with Mountain; bigger ones get a path to the zone's main area. */
const POCKET_FILL = 150;
/** Zone node density per 100 land tiles. */
const ZONE_NODE_DENSITY = 1.6;
const OUTPOST_R = 12;
/** Celestial island radii (biggest first); 3–5 of them. */
const ISLAND_R = [46, 34, 30, 24, 20];

/** Trees / rocks / bushes per 100 land tiles of a ring zone (survival kinds come on top). */
const ZONE_FEEL: Record<ZoneId, Partial<Record<NodeKind, number>>> = {
  start: {},
  greenwood: { tree: 12, rock: 0.6, bush: 3 },
  stonefall: { tree: 1, rock: 7, bush: 0.8, ...ORE_DENSITY },
  swamp: { tree: 3, rock: 0.5, bush: 6 },
  frozen: { tree: 3, rock: 3, bush: 1 },
  desert: { tree: 0.3, rock: 2, bush: 0.6 },
  coast: { tree: 2, rock: 2, bush: 3 },
  volcano: { tree: 0.3, rock: 4, bush: 0.3 },
  shadow: { tree: 6, rock: 1.5, bush: 3 },
  celestial: { tree: 4, rock: 2.5, bush: 3 },
  // Layer regions (mapgenLayers.ts): everything that grows there besides the region's own node, other zones' nodes included.
  canopy: { tree: 2.5, bush: 4, herb: 1.5, mushroom: 0.8 },
  ironroot: { mushroom: 3, rock: 1.5, iron_vein: 0.9, copper_vein: 0.9 },
  stonehalls: { rock: 2, iron_vein: 1.6, copper_vein: 1, silver_vein: 0.4 },
  grotto: { mushroom: 1.5, rock: 1.2, herb: 0.8, bog_lotus: 0.4 },
  serpent: { herb: 2, bush: 1.5, rock: 0.8, sun_cactus: 0.4, sand: 0.5 },
  crypts: { rock: 1.2, mushroom: 1, tree: 0.6, shadow_bloom: 0.3 },
  abyss: { rock: 1.8, obsidian_vein: 0.6 },
  reef: { rock: 1.2, coral: 1.6 },
  atlantis: { rock: 0.8, coral: 0.6 },
  dragonsky: { rock: 3, tree: 1.2, bush: 1, silver_vein: 0.5 },
  divine: { tree: 2.5, bush: 3, herb: 1.5, star_crystal: 0.4 },
  fallen: { rock: 1.5, star_crystal: 0.3 },
};

/** Where ordinary kinds stand on the ground of the layers (on surface ground the usual rules hold). */
const LAYER_GROUND: Partial<Record<NodeKind, Terrain[]>> = {
  tree: [Terrain.Moss],
  bush: [Terrain.Moss],
  herb: [Terrain.Moss],
  mushroom: [Terrain.Moss, Terrain.CaveFloor],
  rock: [Terrain.CaveFloor, Terrain.Seabed, Terrain.Corrupt],
  iron_vein: [Terrain.CaveFloor],
  copper_vein: [Terrain.CaveFloor],
  silver_vein: [Terrain.CaveFloor],
  obsidian_vein: [Terrain.CaveFloor],
  bog_lotus: [Terrain.Moss],
  coral: [Terrain.Seabed],
  shadow_bloom: [Terrain.Moss, Terrain.CaveFloor],
  star_crystal: [Terrain.Marble, Terrain.Corrupt],
};
const SURFACE_SET = new Set<ZoneId>(SURFACE_ZONES);

/**
 * Tree / rock / bush / ore / survival density of `kind` at a tile of `zone` (regrowth, nodes.ts). Start: the old
 * region rules. Zone nodes: ZONE_NODE_DENSITY in their own zone only.
 */
export function zoneNodeDensity(zone: ZoneId, region: RegionId, kind: NodeKind): number {
  const owner = zoneOfNode(kind);
  if (owner) return owner === zone ? ZONE_NODE_DENSITY : (ZONE_FEEL[zone][kind] ?? 0);
  if (zone === 'start') return SURVIVAL_KINDS.includes(kind) ? (region === 'city' ? 0 : (SURVIVAL_NODE_DENSITY[kind] ?? 0)) : regionNodeDensity(region, kind);
  if (SURFACE_SET.has(zone) && SURVIVAL_KINDS.includes(kind)) return (SURVIVAL_NODE_DENSITY[kind] ?? 0) * 0.6;
  return ZONE_FEEL[zone][kind] ?? 0;
}

/** The zone a zone node kind belongs to (ZONES[].node), null for ordinary kinds. */
export function zoneOfNode(kind: NodeKind): ZoneId | null {
  for (const z of ZONE_ORDER) if (ZONES[z].node === kind) return z;
  return null;
}

/** Default ground of zone nodes whose NodeDef has no `on` (data.ts may set its own). */
const ZONE_NODE_GROUND: Partial<Record<NodeKind, Terrain[]>> = {
  elder_tree: [Terrain.Forest, Terrain.Grass],
  silver_vein: [Terrain.Rocky],
  bog_lotus: [Terrain.Grass, Terrain.Forest],
  frost_crystal: [Terrain.Rocky, Terrain.Grass],
  sun_cactus: [Terrain.Sand],
  coral: [Terrain.Sand],
  obsidian_vein: [Terrain.Rocky],
  shadow_bloom: [Terrain.Forest, Terrain.Grass],
  star_crystal: [Terrain.Rocky, Terrain.Grass],
};

/** A node of `kind` fits the terrain at (x, y): NodeDef.on when set, else the zone node default ground. */
export function zoneNodeFits(v: TerrainView, kind: NodeKind, x: number, y: number): boolean {
  const def = NODES[kind];
  if (!def) return false;
  if (def.ground) return def.ground.includes(v.terrainAt(x, y));
  if (LAYER_GROUND[kind]?.includes(v.terrainAt(x, y))) return true;
  if (def.on || !zoneOfNode(kind)) return nodeTerrainFits(v, kind, x, y);
  const t = v.terrainAt(x, y);
  return (ZONE_NODE_GROUND[kind] ?? [Terrain.Grass]).includes(t);
}

/** Plain ground of a zone (flattened places, carved paths). */
export function groundOf(z: number): Terrain {
  const id = ZONE_ORDER[z];
  return id === 'stonefall' || id === 'volcano' ? Terrain.Rocky : id === 'desert' ? Terrain.Sand : Terrain.Grass;
}

function walk(t: number): boolean {
  return t !== Terrain.Mountain && t !== Terrain.Water && t !== Terrain.Wall && t !== Terrain.DungeonWall && t !== Terrain.BrokenBridge && t !== Terrain.Building;
}

/** Danger 1–5 of a lair from its zone level. */
export function dangerOfLevel(lvl: number): number {
  return lvl < 8 ? 1 : lvl < 18 ? 2 : lvl < 33 ? 3 : lvl < 52 ? 4 : 5;
}

interface Island {
  x: number;
  y: number;
  r: number;
  id: number;
}

class ZoneBuilder {
  readonly w: number;
  readonly h: number;
  readonly Z: Uint8Array;
  readonly band: Uint8Array;
  /** Island id + 1 per tile (celestial land). */
  readonly isle: Uint8Array;
  readonly islands: Island[] = [];
  /** Main component label per tile (pocket fix) and the main label of each zone. */
  private comp!: Int32Array;
  private mainLabel: number[] = [];
  private startReach!: Uint8Array;
  reach!: Uint8Array;
  reachBoat!: Uint8Array;
  readonly zoneLocs: Map<number, Loc[]> = new Map();

  constructor(
    readonly g: Gen,
    readonly ox: number,
    readonly oy: number,
  ) {
    this.w = g.w;
    this.h = g.h;
    const n = this.w * this.h;
    this.Z = new Uint8Array(n);
    this.band = new Uint8Array(n);
    this.isle = new Uint8Array(n);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.Z[y * this.w + x] = ZI[zoneAt(x + 0.5, y + 0.5, this.w, this.h)];
  }

  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  inb(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  run(): void {
    this.paint();
    this.placeIslands();
    this.ridges();
    this.startReach = bfsReach(this.g.ter, null, this.w, this.h, [this.idx(this.g.spawn.x, this.g.spawn.y)], false, false);
    this.pockets();
    this.gates();
    const s = this.idx(this.g.spawn.x, this.g.spawn.y);
    this.reach = bfsReach(this.g.ter, null, this.w, this.h, [s], false, false);
    this.reachBoat = bfsReach(this.g.ter, null, this.w, this.h, [s], true, false);
    this.content();
    this.chests();
    this.nodes();
    this.g.connect();
  }

  // ---------------------------------------------------------------- Terrain

  paint(): void {
    const { g, w, h } = this;
    const seed = g.seed;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const z = this.Z[i];
        if (z === START) continue;
        const t = this.paintTile(ZONE_ORDER[z], x, y, seed + z * 131);
        g.ter[i] = t;
        g.wk[i] = t === Terrain.Water || t === Terrain.Shallow ? WK_LAKE : t === Terrain.Lava || t === Terrain.Bog ? WK_HAZARD : 0;
      }
    }
  }

  paintTile(z: ZoneId, x: number, y: number, s: number): Terrain {
    if (z === 'celestial') return Terrain.Water;
    const n1 = fbm(x / 34, y / 34, s + 1, 3);
    const n2 = fbm(x / 11, y / 11, s + 2, 2);
    const n3 = fbm(x / 18, y / 18, s + 3, 2);
    const n4 = fbm(x / 26, y / 26, s + 4, 2);
    const T = Terrain;
    switch (z) {
      case 'greenwood':
        if (n4 > 0.72) return n4 > 0.75 ? T.Water : T.Shallow;
        if (n3 > 0.7) return T.Rocky;
        return n2 < 0.36 ? T.Grass : T.Forest;
      case 'stonefall':
        if (n1 > 0.64) return T.Mountain;
        if (n2 < 0.33) return T.Grass;
        if (n4 > 0.78) return T.Shallow;
        return T.Rocky;
      case 'swamp':
        if (n4 > 0.7) return n4 > 0.75 ? T.Water : T.Shallow;
        if (n2 > 0.6 || (n1 > 0.62 && n2 > 0.5)) return T.Bog;
        if (n3 < 0.34) return T.Forest;
        return T.Grass;
      case 'frozen':
        if (n1 > 0.7) return T.Mountain;
        if (n4 > 0.74) return T.Shallow;
        if (n2 > 0.62) return T.Rocky;
        if (n3 < 0.34) return T.Forest;
        return T.Grass;
      case 'desert': {
        if (n1 > 0.72) return T.Mountain;
        if (n4 > 0.78) return n4 > 0.81 ? T.Water : T.Shallow;
        if (n4 > 0.73) return T.Grass;
        if (n2 > 0.64) return T.Rocky;
        return T.Sand;
      }
      case 'volcano': {
        const river = Math.abs(fbm(x / 30, y / 30, s + 5, 2) - 0.5);
        if (river < 0.014) return T.Lava;
        if (n4 > 0.76) return T.Lava;
        if (n1 > 0.7) return T.Mountain;
        if (n2 < 0.32) return T.Sand;
        return T.Rocky;
      }
      case 'shadow':
        if (n1 > 0.73) return T.Mountain;
        if (n4 > 0.75) return T.Shallow;
        if (n3 > 0.7) return T.Bog;
        if (n2 < 0.38) return T.Grass;
        if (n2 > 0.66) return T.Rocky;
        return T.Forest;
      case 'coast': {
        const r = Math.hypot((x + 0.5 - this.w / 2) / this.w, (y + 0.5 - this.h / 2) / this.h);
        const shore = CELESTIAL_RADIUS - 0.04 + (n1 - 0.5) * 0.06;
        if (r > shore + 0.012) return T.Water;
        if (r > shore) return T.Shallow;
        if (r > shore - 0.014) return T.Sand;
        if (n2 > 0.68) return T.Rocky;
        if (n3 < 0.34) return T.Forest;
        if (n4 > 0.76) return T.Shallow;
        return T.Grass;
      }
      default:
        return T.Grass;
    }
  }

  /** 3–5 islands in the celestial corners, each ringed by a ZoneGate beach line. */
  placeIslands(): void {
    const { g, w, h } = this;
    const rng = g.rng(201);
    const count = 3 + Math.floor(rng() * 3);
    const cx = w / 2;
    const cy = h / 2;
    for (let k = 0; k < count; k++) {
      const R = ISLAND_R[k];
      let best: { x: number; y: number; s: number } | null = null;
      for (let t = 0; t < 3000; t++) {
        const x = R + 6 + rng() * (w - 2 * (R + 6));
        const y = R + 6 + rng() * (h - 2 * (R + 6));
        const d = Math.hypot((x - cx) / w, (y - cy) / h);
        if (d * w < CELESTIAL_RADIUS * w + R + 10) continue;
        if (this.islands.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + R + 14)) continue;
        // Spread: prefer far from the other islands (the first one: any corner).
        const s = this.islands.length ? Math.min(...this.islands.map((o) => Math.hypot(o.x - x, o.y - y))) : rng();
        if (!best || s > best.s) best = { x, y, s };
      }
      if (!best) break;
      this.islands.push({ x: best.x, y: best.y, r: R, id: this.islands.length + 1 });
    }
    for (const isl of this.islands) {
      const R = isl.r;
      for (let y = Math.floor(isl.y - R * 1.3); y <= isl.y + R * 1.3; y++) {
        for (let x = Math.floor(isl.x - R * 1.3); x <= isl.x + R * 1.3; x++) {
          if (!this.inb(x, y)) continue;
          const i = this.idx(x, y);
          if (this.Z[i] !== CEL) continue;
          const d = Math.hypot(x + 0.5 - isl.x, y + 0.5 - isl.y);
          const lim = R * (0.78 + 0.4 * fbm(x / 16, y / 16, g.seed + 211 + isl.id, 2));
          if (d > lim) continue;
          const n2 = fbm(x / 10, y / 10, g.seed + 221 + isl.id, 2);
          const n3 = fbm(x / 15, y / 15, g.seed + 231 + isl.id, 2);
          g.ter[i] = d > lim - 2.5 ? Terrain.Sand : n2 > 0.64 ? Terrain.Rocky : n3 < 0.4 ? Terrain.Forest : Terrain.Grass;
          g.wk[i] = 0;
          this.isle[i] = isl.id;
        }
      }
    }
    // Beach line: island land within one tile (8-neighbourhood) of water.
    for (let i = 0; i < w * h; i++) {
      if (!this.isle[i]) continue;
      const x = i % w;
      const y = (i - x) / w;
      let wet = false;
      for (let dy = -1; dy <= 1 && !wet; dy++) {
        for (let dx = -1; dx <= 1 && !wet; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!this.inb(nx, ny) || g.ter[ny * w + nx] === Terrain.Water) wet = true;
        }
      }
      if (wet) g.ter[i] = Terrain.ZoneGate;
    }
  }

  /** Mountain ridge on every land zone border (coast ↔ sea stays open water). */
  ridges(): void {
    const { g, w, h } = this;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const a = this.Z[i];
        if (a === CEL) continue;
        let edge = false;
        for (let dy = -BAND; dy <= BAND && !edge; dy++) {
          for (let dx = -BAND; dx <= BAND && !edge; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (!this.inb(nx, ny)) continue;
            const b = this.Z[ny * w + nx];
            if (b === a || (b === CEL && a === COAST)) continue;
            edge = true;
          }
        }
        if (!edge) continue;
        this.band[i] = 1;
        g.ter[i] = Terrain.Mountain;
        g.wk[i] = 0;
        g.nodes[i] = 0;
      }
    }
  }

  /** Per ring zone: the biggest walkable area is the main one; small pockets are filled, big ones get a path. */
  pockets(): void {
    const { g, w, h } = this;
    const n = w * h;
    const comp = new Int32Array(n).fill(-1);
    const q = new Int32Array(n);
    const sizes: number[] = [];
    const zoneOf: number[] = [];
    for (let s = 0; s < n; s++) {
      const z = this.Z[s];
      if (z === START || z === CEL || comp[s] >= 0 || this.band[s] || !walk(g.ter[s])) continue;
      const label = sizes.length;
      let qh = 0;
      let qt = 0;
      q[qt++] = s;
      comp[s] = label;
      while (qh < qt) {
        const i = q[qh++];
        const x = i % w;
        const y = (i - x) / w;
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx;
          const ny = y + dy;
          if (!this.inb(nx, ny)) continue;
          const j = ny * w + nx;
          if (comp[j] >= 0 || this.Z[j] !== z || this.band[j] || !walk(g.ter[j])) continue;
          comp[j] = label;
          q[qt++] = j;
        }
      }
      sizes.push(qt);
      zoneOf.push(z);
    }
    this.mainLabel = ZONE_ORDER.map(() => -1);
    sizes.forEach((sz, l) => {
      const z = zoneOf[l];
      if (this.mainLabel[z] < 0 || sz > sizes[this.mainLabel[z]]) this.mainLabel[z] = l;
    });
    const isMain = new Uint8Array(sizes.length);
    for (const l of this.mainLabel) if (l >= 0) isMain[l] = 1;
    // Small pockets: Mountain. Big: a path (BFS through anything in the zone but the ridge) to the main area.
    const members: number[][] = sizes.map(() => []);
    for (let i = 0; i < n; i++) if (comp[i] >= 0 && !isMain[comp[i]] ) members[comp[i]].push(i);
    const par = new Int32Array(n);
    for (let l = 0; l < sizes.length; l++) {
      if (isMain[l]) continue;
      const z = zoneOf[l];
      if (sizes[l] < POCKET_FILL) {
        for (const i of members[l]) {
          g.ter[i] = Terrain.Mountain;
          g.wk[i] = 0;
          comp[i] = -1;
        }
        continue;
      }
      // Multi-source BFS from the pocket.
      par.fill(-2);
      let qh = 0;
      let qt = 0;
      for (const i of members[l]) {
        par[i] = -1;
        q[qt++] = i;
      }
      let hit = -1;
      while (qh < qt && hit < 0) {
        const i = q[qh++];
        const x = i % w;
        const y = (i - x) / w;
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx;
          const ny = y + dy;
          if (!this.inb(nx, ny)) continue;
          const j = ny * w + nx;
          if (par[j] !== -2 || this.Z[j] !== z || this.band[j]) continue;
          par[j] = i;
          if (comp[j] >= 0 && isMain[comp[j]]) {
            hit = j;
            break;
          }
          q[qt++] = j;
        }
      }
      if (hit < 0) continue;
      for (let i = par[hit]; i >= 0; i = par[i]) {
        const t = g.ter[i];
        if (t === Terrain.Mountain) g.ter[i] = groundOf(z);
        else if (t === Terrain.Water) g.ter[i] = Terrain.Shallow;
        // A 2-wide path (collision circles need some room on diagonals).
        const x = i % w;
        const y = (i - x) / w;
        if (this.inb(x + 1, y)) {
          const j = i + 1;
          if (this.Z[j] === z && !this.band[j] && g.ter[j] === Terrain.Mountain) g.ter[j] = groundOf(z);
        }
      }
      for (const i of members[l]) comp[i] = this.mainLabel[z];
      isMain[l] = 1;
    }
    this.comp = comp;
  }

  inMain(z: number, i: number): boolean {
    if (z === START) return !!this.startReach[i];
    return this.comp[i] >= 0 && this.comp[i] === this.mainLabel[z];
  }

  /** ZoneGate openings on every land border. */
  gates(): void {
    const { g, w, h } = this;
    const rng = g.rng(202);
    const gateOf = (z: number) => ZONES[ZONE_ORDER[z]].gate;
    const lists = new Map<string, number[]>();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const a = this.Z[i];
        if (a === CEL) continue;
        for (const [dx, dy] of DIRS4) {
          const b = this.Z[i + dy * w + dx];
          if (b === a || b === CEL || gateOf(a) <= gateOf(b)) continue;
          const key = `${a}|${b}`;
          const list = lists.get(key) ?? [];
          if (list[list.length - 1] !== i) list.push(i);
          lists.set(key, list);
        }
      }
    }
    const cx = w / 2;
    const cy = h / 2;
    const corners: Tile[] = [
      { x: this.ox, y: this.oy },
      { x: this.ox + START_MAP, y: this.oy },
      { x: this.ox, y: this.oy + START_MAP },
      { x: this.ox + START_MAP, y: this.oy + START_MAP },
    ];
    const keys = [...lists.keys()].sort();
    for (const key of keys) {
      const [H, L] = key.split('|').map(Number);
      const raw = lists.get(key)!;
      const ok = raw.filter((i) => {
        const x = i % w;
        const y = (i - x) / w;
        if (corners.some((c) => Math.hypot(c.x - x, c.y - y) < GATE_CORNER_GAP + 4)) return false;
        for (const rr of [GATE_TRIPLE_GAP / 2, GATE_TRIPLE_GAP]) {
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            const nx = Math.round(x + Math.cos(a) * rr);
            const ny = Math.round(y + Math.sin(a) * rr);
            if (!this.inb(nx, ny)) return false;
            const z = this.Z[ny * w + nx];
            if (z !== H && z !== L) return false;
          }
        }
        return true;
      });
      if (!ok.length) continue;
      const along = (i: number) => {
        const x = i % w;
        const y = (i - x) / w;
        return L === START ? Math.atan2(y + 0.5 - cy, x + 0.5 - cx) : Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      };
      // Sort along the border; a border may wrap the angle (west side of the start square): unwrap by the biggest gap.
      const sorted = ok.map((i) => ({ i, a: along(i) })).sort((p, q) => p.a - q.a);
      if (L === START && sorted.length > 1) {
        let gapAt = -1;
        let gap = 0;
        for (let k = 0; k + 1 < sorted.length; k++) if (sorted[k + 1].a - sorted[k].a > gap) [gap, gapAt] = [sorted[k + 1].a - sorted[k].a, k];
        const wrapGap = sorted[0].a + Math.PI * 2 - sorted[sorted.length - 1].a;
        if (gap > wrapGap && gapAt >= 0) sorted.push(...sorted.splice(0, gapAt + 1));
      }
      const count = Math.max(GATES_PER_BORDER, raw.length > 150 ? 3 : 2);
      const placed: Tile[] = [];
      const n = sorted.length;
      for (let k = 0; k < count; k++) {
        const f = (k + 0.5 + (rng() - 0.5) * 0.4) / count;
        const base = Math.max(0, Math.min(n - 1, Math.floor(f * n)));
        // Try the quantile point, then points further and further away from it, until one carves.
        for (let j = 0; j < n; j += Math.max(1, Math.floor(n / 60))) {
          let done = false;
          for (const sgn of j ? [1, -1] : [1]) {
            const ii = base + sgn * j;
            if (ii < 0 || ii >= n) continue;
            const i = sorted[ii].i;
            const px = i % w;
            const py = (i - px) / w;
            if (placed.some((p) => Math.hypot(p.x - px, p.y - py) < 16)) continue;
            if (this.carveGate(px, py, H, L)) {
              placed.push({ x: px, y: py });
              done = true;
              break;
            }
          }
          if (done) break;
        }
      }
    }
  }

  /** One opening at border tile (px, py) of zone H (next to zone L). */
  carveGate(px: number, py: number, H: number, L: number): boolean {
    const { g, w } = this;
    // Normal L → H: away from the L tiles around.
    let nx = 0;
    let ny = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = px + dx;
        const y = py + dy;
        if (!this.inb(x, y)) continue;
        if (this.Z[y * w + x] === L) {
          nx -= dx;
          ny -= dy;
        }
      }
    }
    const len = Math.hypot(nx, ny);
    if (!len) return false;
    nx /= len;
    ny /= len;
    const mx = -ny;
    const my = nx;
    const at = (t: number) => {
      const x = Math.floor(px + 0.5 + nx * t);
      const y = Math.floor(py + 0.5 + ny * t);
      return this.inb(x, y) ? y * w + x : -1;
    };
    // Extend into H and into L until each zone's main area (non-ridge).
    const reachT = (sign: number, z: number): number => {
      for (let t = 1; t <= 40; t += 0.5) {
        const i = at(sign * t);
        if (i < 0) return -1;
        if (this.Z[i] !== z) {
          if (this.Z[i] === H || this.Z[i] === L) continue; // a wiggle of the border
          return -1;
        }
        if (!this.band[i] && this.inMain(z, i)) return t + 1;
      }
      return -1;
    };
    const tH = reachT(1, H);
    const tL = reachT(-1, L);
    if (tH < 0 || tL < 0) return false;
    const tiles = new Set<number>();
    for (let t = -tL; t <= tH; t += 0.4) {
      for (let s = -1.2; s <= 1.21; s += 0.4) {
        const x = Math.floor(px + 0.5 + nx * t + mx * s);
        const y = Math.floor(py + 0.5 + ny * t + my * s);
        if (this.inb(x, y)) tiles.add(y * w + x);
      }
    }
    for (const i of tiles) {
      const z = this.Z[i];
      if (z !== H && z !== L) continue;
      if (g.occ[i] & OCC_BLD) continue;
      const t = g.ter[i];
      if (this.band[i]) g.ter[i] = z === H ? Terrain.ZoneGate : groundOf(z);
      else if (t === Terrain.Mountain || t === Terrain.Lava || t === Terrain.Bog) g.ter[i] = groundOf(z);
      else if (t === Terrain.Water) g.ter[i] = Terrain.Shallow;
      if (g.ter[i] !== Terrain.Shallow) g.wk[i] = 0;
      g.nodes[i] = 0;
      g.occ[i] |= OCC_KEEP | OCC_NOBLOCK;
    }
    const zone = ZONES[ZONE_ORDER[H]];
    this.loc(H, 'zone_gate', `Cổng ${zone.name}`, px, py, 2, {
      hidden: false,
      danger: 0,
      desc: `Cổng vào ${zone.name}. Cần cấp ${zone.gate} để đi qua.`,
    });
    return true;
  }

  loc(z: number, kind: LocationKind, name: string, x: number, y: number, r: number, opts: Parameters<Gen['addLoc']>[5] = {}): Loc {
    const L = this.g.addLoc(kind, name, x, y, r, opts);
    this.track(z, L);
    return L;
  }

  track(z: number, L: Loc): void {
    const list = this.zoneLocs.get(z) ?? [];
    list.push(L);
    this.zoneLocs.set(z, list);
  }

  // ---------------------------------------------------------------- Places

  /** Tile usable for a place in zone z: reachable (by boat for celestial), plain ground, free. */
  usable(z: number, i: number): boolean {
    const r = z === CEL ? this.reachBoat : this.reach;
    if (!r[i] || this.Z[i] !== z || this.band[i]) return false;
    const t = this.g.ter[i] as Terrain;
    return groundTerrain(t) && t !== Terrain.Farmland && !(this.g.occ[i] & (OCC_LOC | OCC_BLD | OCC_ROAD));
  }

  /** A spot of radius r in zone z (circle mostly free land of the zone), best by score among up to 60 valid ones. */
  spot(z: number, r: number, rng: () => number, o: { pred?: (x: number, y: number) => boolean; score?: (x: number, y: number) => number; blocked?: number; gap?: number; tries?: number } = {}): Tile | null {
    const { w } = this;
    const cand = this.cands.get(z) ?? [];
    if (!cand.length) return null;
    let best: Tile | null = null;
    let bestS = -Infinity;
    let found = 0;
    const tries = o.tries ?? 4000;
    const gap = o.gap ?? 10;
    const locs = this.g.locs;
    for (let k = 0; k < tries; k++) {
      const i = cand[Math.floor(rng() * cand.length)];
      if (!this.usable(z, i)) continue;
      const x = i % w;
      const y = (i - x) / w;
      if (o.pred && !o.pred(x, y)) continue;
      if (locs.some((L) => L.loc.kind !== 'city' && Math.hypot(L.loc.x - x, L.loc.y - y) < L.loc.r + r + gap)) continue;
      let blocked = 0;
      let total = 0;
      let bad = false;
      for (let dy = -r; dy <= r && !bad; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dy * dy > r * r) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!this.inb(nx, ny)) {
            bad = true;
            break;
          }
          const j = ny * w + nx;
          if (this.Z[j] !== z || this.band[j]) {
            bad = true;
            break;
          }
          total++;
          const t = this.g.ter[j];
          if (!walk(t) || t === Terrain.ZoneGate || this.g.wk[j] || this.g.occ[j] & (OCC_LOC | OCC_BLD)) blocked++;
        }
      }
      if (bad || blocked > total * (o.blocked ?? 0.12)) continue;
      if (!o.score) return { x, y };
      const s = o.score(x, y) + rng() * 0.01;
      if (s > bestS) {
        bestS = s;
        best = { x, y };
      }
      if (++found >= 60) break;
    }
    return best;
  }

  private cands = new Map<number, number[]>();

  /** Plain ground for a place: water, lava, bog, mountain inside r become the zone's ground. */
  flatten(z: number, x: number, y: number, r: number, keep = false): void {
    const { g, w } = this;
    for (let yy = y - r; yy <= y + r; yy++) {
      for (let xx = x - r; xx <= x + r; xx++) {
        if (!this.inb(xx, yy) || (xx - x) ** 2 + (yy - y) ** 2 > r * r) continue;
        const i = yy * w + xx;
        if (this.Z[i] !== z || this.band[i] || g.occ[i] & OCC_BLD) continue;
        const t = g.ter[i];
        if (t === Terrain.Mountain || t === Terrain.Water || t === Terrain.Shallow || t === Terrain.Lava || t === Terrain.Bog) g.ter[i] = groundOf(z);
        else if (t === Terrain.Forest) g.ter[i] = Terrain.Grass;
        g.wk[i] = 0;
        g.nodes[i] = 0;
        g.occ[i] |= OCC_NOBLOCK | (keep ? OCC_KEEP : 0);
      }
    }
  }

  content(): void {
    const { g, w } = this;
    for (let i = 0; i < w * this.h; i++) {
      const z = this.Z[i];
      if (!this.usable(z, i)) continue;
      const list = this.cands.get(z) ?? [];
      list.push(i);
      this.cands.set(z, list);
    }
    // Start zone waystone, near the spawn town.
    {
      const rng = g.rng(203);
      const sp = g.spawn;
      let s: Tile | null = null;
      for (const far of [30, 45, 70]) {
        s = this.spot(START, 2, rng, { gap: 3, blocked: 0.05, pred: (x, y) => tileDist(x, y, sp.x, sp.y) <= far, score: (x, y) => -Math.abs(tileDist(x, y, sp.x, sp.y) - 20) });
        if (s) break;
      }
      if (s) this.waystone(START, s);
    }
    RING_ORDER.forEach((id, k) => this.ringZone(ZI[id], g.rng(210 + k)));
    this.docks(g.rng(230));
    this.celestial(g.rng(231));
  }

  waystone(z: number, s: Tile): Loc {
    this.flatten(z, s.x, s.y, 2, true);
    const zone = ZONES[ZONE_ORDER[z]];
    const L = this.loc(z, 'waystone', `Cột dịch chuyển ${zone.name}`, s.x, s.y, 2, { hidden: false, danger: 0 });
    this.g.collectOpen(L);
    return L;
  }

  outpost(z: number, s: Tile, rng: () => number): Loc {
    const g = this.g;
    const zone = ZONES[ZONE_ORDER[z]];
    this.flatten(z, s.x, s.y, OUTPOST_R + 3); // wider than the place: no mountain hugging its edge (settlement gates)
    const L = this.loc(z, 'outpost', `Tiền đồn ${zone.name}`, s.x, s.y, OUTPOST_R, {
      friendly: true,
      hidden: false,
      danger: 0,
      desc: `Tiền đồn của người sống sót ở ${zone.name}: lính gác, thương nhân, thầy thuốc, thợ rèn và vài người thạo nghề của vùng.`,
    });
    g.keep(s.x, s.y);
    const own = g.newcomers(zone.id).filter((r) => r !== 'captain').map((role): SiteSpec => ({ p: role === 'instructor' ? 'community' : 'house', w: role === 'instructor' ? 6 : 5, h: 4, role }));
    g.settle(L, [...OUTPOST_BUILDINGS, ...own], rng, 2);
    g.collectOpen(L);
    const roles: [NpcRole, 'npc' | 'guardsman'][] = [['quest', 'npc'], ['trader', 'npc'], ['medic', 'npc'], ['smith', 'npc'], ['guard', 'guardsman'], ['guard', 'guardsman']];
    for (const [role, pool] of roles) this.npc(L, role, pool, rng);
    return L;
  }

  npc(L: Loc, role: NpcRole, pool: 'npc' | 'guardsman', rng: () => number): void {
    const g = this.g;
    const { x: cx, y: cy, r } = L.loc;
    const taken = g.npcs.filter((n) => n.loc === L.loc.id).map((n) => ({ x: Math.floor(n.x), y: Math.floor(n.y) }));
    const want = role === 'guard' ? 0.7 * r : 0.35 * r;
    let best: Tile | null = null;
    let bs = Infinity;
    for (const o of L.open) {
      const i = this.idx(o.x, o.y);
      const d = tileDist(o.x, o.y, cx, cy);
      if (d < 1.5 || d > r - 1 || g.occ[i] & OCC_BLD || !walk(g.ter[i]) || g.ter[i] === Terrain.Shallow) continue;
      if (taken.some((t) => t.x === o.x && t.y === o.y)) continue;
      const near = taken.length ? Math.min(...taken.map((t) => Math.abs(t.x - o.x) + Math.abs(t.y - o.y))) : 9;
      const s = Math.abs(d - want) + (near < 3 ? 6 : 0) - Math.min(near, 8) * 0.3 + rng() * 0.5;
      if (s < bs) {
        bs = s;
        best = o;
      }
    }
    if (!best) return;
    g.keep(best.x, best.y);
    g.npcs.push({
      id: `np${g.npcs.length + 1}`,
      loc: L.loc.id,
      name: g.name(pool, rng),
      role,
      x: best.x + 0.5,
      y: best.y + 0.5,
      a: Math.atan2(cy - best.y, cx - best.x),
      look: Math.floor(rng() * 8),
    });
  }

  bossArena(z: number, s: Tile): Loc {
    const zone = ZONES[ZONE_ORDER[z]];
    this.flatten(z, s.x, s.y, 6, true);
    const lvl = zoneLevelAt(s.x + 0.5, s.y + 0.5, this.w, this.h) ?? zone.max;
    return this.loc(z, 'zone_boss', `Hang ${zone.boss ?? 'chúa vùng'}`, s.x, s.y, 6, {
      hidden: false,
      hostile: true,
      danger: dangerOfLevel(lvl),
      desc: `Nơi ${zone.boss ?? 'chúa vùng'} ngự trị. Chúa vùng của ${zone.name}.`,
    });
  }

  /** A hostile host with a lair at s (kind by zone), its lair records. */
  lair(z: number, s: Tile, rng: () => number): boolean {
    const g = this.g;
    const id = ZONE_ORDER[z];
    const roll = rng();
    let kind: 'cave' | 'ruin' | 'camp';
    if (id === 'stonefall' || id === 'frozen' || id === 'volcano') kind = roll < 0.6 ? 'cave' : 'ruin';
    else if (id === 'desert' || id === 'celestial') kind = roll < 0.6 ? 'ruin' : roll < 0.8 ? 'camp' : 'cave';
    else if (id === 'swamp' || id === 'coast') kind = roll < 0.4 ? 'camp' : roll < 0.8 ? 'ruin' : 'cave';
    else kind = roll < 0.35 ? 'cave' : roll < 0.7 ? 'ruin' : 'camp';
    const before = g.locs.length;
    this.flatten(z, s.x, s.y, kind === 'cave' ? 3 : 6);
    const L = kind === 'cave' ? g.stampCave(s, rng, true) : kind === 'ruin' ? g.stampRuin(s, rng, true) : g.stampCamp(s, false, rng);
    if (!L || g.locs.length === before) return false;
    this.track(z, L);
    const spots = L.lairSpots.slice();
    L.lairSpots = [];
    let made = 0;
    for (const sp0 of spots) {
      let sp = sp0;
      const t = g.ter[this.idx(sp.x, sp.y)];
      if (!walk(t) || t === Terrain.Shallow || g.wk[this.idx(sp.x, sp.y)] || (g.occ[this.idx(sp.x, sp.y)] & OCC_BLD && t !== Terrain.Floor)) {
        const alt = L.open.filter((o) => !(g.occ[this.idx(o.x, o.y)] & OCC_BLD) && groundTerrain(g.ter[this.idx(o.x, o.y)] as Terrain)).sort((a, b) => tileDist(a.x, a.y, sp.x, sp.y) - tileDist(b.x, b.y, sp.x, sp.y))[0];
        if (!alt) continue;
        sp = { x: alt.x, y: alt.y, theme: sp.theme };
      }
      const lair = g.makeLair(L, sp, rng);
      lair.danger = dangerOfLevel(zoneLevelAt(sp.x + 0.5, sp.y + 0.5, this.w, this.h) ?? 1);
      L.loc.danger = Math.max(L.loc.danger, lair.danger);
      made++;
    }
    return made > 0;
  }

  ringZone(z: number, rng: () => number): void {
    const w = this.w;
    const h = this.h;
    const depth = (x: number, y: number) => zoneDepth(x + 0.5, y + 0.5, w, h);
    const gatesHere = (this.zoneLocs.get(z) ?? []).filter((L) => L.loc.kind === 'zone_gate').map((L) => L.loc);
    // Outpost near the inner edge, not too close to a gate; waystone next to it.
    const out = this.spot(z, OUTPOST_R, rng, {
      gap: 12,
      blocked: 0.25,
      pred: (x, y) => depth(x, y) < 0.55 && gatesHere.every((gl) => tileDist(x, y, gl.x, gl.y) > 16),
      score: (x, y) => -Math.abs(depth(x, y) - 0.25) * 80 - Math.abs((gatesHere.length ? Math.min(...gatesHere.map((gl) => tileDist(x, y, gl.x, gl.y))) : 30) - 30) * 0.5,
    });
    let outL: Loc | null = null;
    if (out) {
      outL = this.outpost(z, out, rng);
      const ws = this.spot(z, 2, rng, { gap: 2, blocked: 0.05, pred: (x, y) => tileDist(x, y, out.x, out.y) >= OUTPOST_R + 2 && tileDist(x, y, out.x, out.y) <= OUTPOST_R + 9, score: (x, y) => -tileDist(x, y, out.x, out.y) });
      if (ws) this.waystone(z, ws);
    }
    const o = outL?.loc;
    // Boss arena deep in the zone.
    const b = this.spot(z, 6, rng, { gap: 14, blocked: 0.3, pred: (x, y) => depth(x, y) > 0.5 && (!o || tileDist(x, y, o.x, o.y) > 40), score: (x, y) => -Math.abs(depth(x, y) - 0.78) * 100 });
    if (b) this.bossArena(z, b);
    // Lairs.
    const want = 2 + (rng() < 0.5 ? 1 : 0);
    let made = 0;
    for (let guard = 0; guard < 12 && made < want; guard++) {
      const s = this.spot(z, 7, rng, { gap: 14, blocked: 0.25, pred: (x, y) => (!o || tileDist(x, y, o.x, o.y) > 28) && (!b || tileDist(x, y, b.x, b.y) > 22) });
      if (!s) break;
      if (this.lair(z, s, rng)) made++;
    }
    // Hidden places.
    for (let k = 0; k < 2; k++) {
      const s = this.spot(z, k ? 7 : 4, rng, { gap: 14, blocked: 0.2, pred: (x, y) => !o || tileDist(x, y, o.x, o.y) > 20 });
      if (!s) continue;
      this.flatten(z, s.x, s.y, k ? 7 : 4);
      const L = k ? this.g.stampRuin(s, rng, false) : this.g.stampCabin(s, rng);
      this.track(z, L);
    }
  }

  /** Coast docks: shore tiles next to water that leads out to the celestial sea. */
  docks(rng: () => number): void {
    const { g, w, h } = this;
    // Water connected to the open sea.
    const sea = new Uint8Array(w * h);
    const q: number[] = [];
    for (let i = 0; i < w * h; i++) {
      if (this.Z[i] === CEL && g.ter[i] === Terrain.Water && !this.isle[i]) {
        sea[i] = 1;
        q.push(i);
      }
    }
    for (let qh = 0; qh < q.length; qh++) {
      const i = q[qh];
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inb(nx, ny)) continue;
        const j = ny * w + nx;
        const t = g.ter[j];
        if (sea[j] || (t !== Terrain.Water && t !== Terrain.Shallow)) continue;
        sea[j] = 1;
        q.push(j);
      }
    }
    const coastCand = (this.cands.get(COAST) ?? []).filter((i) => {
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.inb(x + dx, y + dy) && sea[(y + dy) * w + x + dx]) return true;
      return false;
    });
    const names = ['Bến Đá', 'Bến Gió', 'Bến Ngọc'];
    const placed: Tile[] = [];
    for (let k = 0; k < 3 && coastCand.length; k++) {
      let best: Tile | null = null;
      let bs = -Infinity;
      for (let t = 0; t < 600; t++) {
        const i = coastCand[Math.floor(rng() * coastCand.length)];
        if (!this.usable(COAST, i)) continue;
        const x = i % w;
        const y = (i - x) / w;
        const d = placed.length ? Math.min(...placed.map((p) => tileDist(x, y, p.x, p.y))) : 100 + rng();
        if (d > bs) {
          bs = d;
          best = { x, y };
        }
      }
      if (!best || (placed.length >= 2 && bs < 40)) break;
      placed.push(best);
      g.keep(best.x, best.y);
      this.loc(COAST, 'dock', names[k], best.x, best.y, 2, { hidden: false, danger: 0, desc: 'Bến thuyền nhìn ra Quần Đảo Thiên Không. Cần thuyền và cấp 85 để lên đảo.' });
    }
  }

  celestial(rng: () => number): void {
    const { g, w } = this;
    const cx = w / 2;
    const cy = this.h / 2;
    const isles = this.islands.slice().sort((a, b) => b.r - a.r);
    // One dock per island: the beach tile nearest the map center.
    for (const isl of isles) {
      let best = -1;
      let bd = Infinity;
      for (let y = Math.floor(isl.y - isl.r * 1.3); y <= isl.y + isl.r * 1.3; y++) {
        for (let x = Math.floor(isl.x - isl.r * 1.3); x <= isl.x + isl.r * 1.3; x++) {
          if (!this.inb(x, y)) continue;
          const i = y * w + x;
          if (this.isle[i] !== isl.id || g.ter[i] !== Terrain.ZoneGate || !this.reachBoat[i]) continue;
          const d = Math.hypot(x - cx, y - cy);
          if (d < bd) [bd, best] = [d, i];
        }
      }
      if (best < 0) continue;
      const x = best % w;
      const y = (best - x) / w;
      g.occ[best] |= OCC_KEEP | OCC_NOBLOCK;
      this.loc(CEL, 'dock', `Bến đảo ${isl.id}`, x, y, 2, { hidden: false, danger: 0, desc: 'Bến đảo Thiên Không. Bờ đảo là cổng: cần cấp 85 để lên.' });
    }
    if (!isles.length) return;
    const onIsle = (id: number) => (x: number, y: number) => this.isle[this.idx(x, y)] === id;
    const main = isles[0];
    const out = this.spot(CEL, OUTPOST_R, rng, { gap: 6, blocked: 0.2, pred: onIsle(main.id), score: (x, y) => -tileDist(x, y, main.x, main.y) });
    if (out) {
      this.outpost(CEL, out, rng);
      const ws = this.spot(CEL, 2, rng, { gap: 2, blocked: 0.05, pred: (x, y) => onIsle(main.id)(x, y) && tileDist(x, y, out.x, out.y) >= OUTPOST_R + 2 && tileDist(x, y, out.x, out.y) <= OUTPOST_R + 11, score: (x, y) => -tileDist(x, y, out.x, out.y) });
      if (ws) this.waystone(CEL, ws);
    }
    const bi = isles[1] ?? main;
    const b = this.spot(CEL, 6, rng, { gap: 8, blocked: 0.25, pred: onIsle(bi.id), score: (x, y) => -tileDist(x, y, bi.x, bi.y) });
    if (b) this.bossArena(CEL, b);
    const want = 2 + (rng() < 0.5 ? 1 : 0);
    let made = 0;
    const order = [...isles.slice(2), ...isles.slice(0, 2)];
    for (let guard = 0; guard < 16 && made < want; guard++) {
      const isl = order[guard % order.length];
      const s = this.spot(CEL, 6, rng, { gap: 8, blocked: 0.25, pred: onIsle(isl.id) });
      if (s && this.lair(CEL, s, rng)) made++;
    }
    const s = this.spot(CEL, 4, rng, { gap: 8, blocked: 0.2 });
    if (s) {
      this.flatten(CEL, s.x, s.y, 4);
      this.track(CEL, this.g.stampCabin(s, rng));
    }
  }

  // ---------------------------------------------------------------- Chests, nodes

  chests(): void {
    const { g, w } = this;
    const rng = g.rng(240);
    const used = new Set<number>();
    for (const list of Object.values(g.chestSpots)) for (const c of list) if (!c.site) used.add(this.idx(c.x, c.y));
    const add = (kind: TreasureTier, x: number, y: number): boolean => {
      const i = this.idx(x, y);
      if (used.has(i)) return false;
      if (g.lairs.some((l) => Math.abs(l.x - x) <= 1 && Math.abs(l.y - y) <= 1)) return false;
      if (g.npcs.some((n) => Math.floor(n.x) === x && Math.floor(n.y) === y)) return false;
      used.add(i);
      g.keep(x, y);
      g.chestSpots[kind].push({ x, y });
      return true;
    };
    for (const [z, locs] of this.zoneLocs) {
      if (z === START) continue;
      g.siteChests(locs, 1);
      for (const L of locs) {
        for (const b of L.buildings) {
          const inner = g.interiorTiles(b);
          const caches = PURPOSES[b.purpose].caches.slice(0, 1) as TreasureTier[];
          for (const kind of caches) {
            const t = inner[Math.floor(rng() * inner.length)];
            if (t) add(kind, t.x, t.y);
          }
        }
        if (['camp', 'cabin', 'ruin', 'outpost'].includes(L.loc.kind)) {
          const open = L.open.filter((o) => !(g.occ[this.idx(o.x, o.y)] & (OCC_BLD | OCC_ROAD)) && groundTerrain(g.ter[this.idx(o.x, o.y)] as Terrain) && tileDist(o.x, o.y, L.loc.x, L.loc.y) >= 1.5);
          for (let k = 0; k < 2 && open.length; k++) {
            const t = open.splice(Math.floor(rng() * open.length), 1)[0];
            add('supply', t.x, t.y);
          }
        }
      }
      // Common chests in the open, spaced.
      const cand = this.cands.get(z) ?? [];
      const mine: Tile[] = [];
      const want = z === CEL ? 10 : 16;
      for (let k = 0; k < 6000 && mine.length < want && cand.length; k++) {
        const i = cand[Math.floor(rng() * cand.length)];
        if (!this.usable(z, i)) continue;
        const x = i % w;
        const y = (i - x) / w;
        if (mine.some((t) => Math.abs(t.x - x) < 12 && Math.abs(t.y - y) < 12)) continue;
        if (g.lairs.some((l) => tileDist(x, y, l.x, l.y) < 6)) continue;
        if (add('common', x, y)) mine.push({ x, y });
      }
    }
  }

  nodes(): void {
    const { g, w, h } = this;
    const rng = g.rng(250);
    const KINDS = Object.keys(NODES) as NodeKind[];
    const kindIdx = (k: NodeKind) => KINDS.indexOf(k) + 1;
    const view = g.view;
    for (const zid of [...RING_ORDER, 'celestial' as ZoneId]) {
      const z = ZI[zid];
      const reach = z === CEL ? this.reachBoat : this.reach;
      const tiles: number[] = [];
      for (let i = 0; i < w * h; i++) {
        if (this.Z[i] !== z || this.band[i] || !reach[i]) continue;
        const t = g.ter[i] as Terrain;
        if (!groundTerrain(t) || t === Terrain.Farmland) continue;
        tiles.push(i);
      }
      if (!tiles.length) continue;
      const free = (i: number, kind: NodeKind) => {
        if (g.nodes[i] || g.occ[i] & (OCC_KEEP | OCC_ROAD | OCC_BLD)) return false;
        if (NODES[kind].blocks && g.occ[i] & OCC_NOBLOCK) return false;
        if (NODES[kind].blocks && z === CEL) {
          // Islands: no blocking node right inside the beach (the way in).
          const x = i % w;
          const y = (i - x) / w;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.inb(x + dx, y + dy) && g.ter[(y + dy) * w + x + dx] === Terrain.ZoneGate) return false;
        }
        return true;
      };
      const kinds = Object.keys(NODES).filter((k) => zoneNodeDensity(zid, 'wild', k as NodeKind) > 0) as NodeKind[];
      for (const kind of kinds) {
        const want = Math.round((zoneNodeDensity(zid, 'wild', kind) * tiles.length) / 100);
        const salt = 901 + KINDS.indexOf(kind) * 97 + z * 13;
        const clumpy = kind.endsWith('vein') || kind === zoneOfNodeKind(zid);
        let need = want;
        for (let guard = 0; need > 0 && guard < want * 40 + 200; guard++) {
          const i = tiles[Math.floor(rng() * tiles.length)];
          const x = i % w;
          const y = (i - x) / w;
          if (!free(i, kind) || !zoneNodeFits(view, kind, x, y)) continue;
          const clump = fbm(x / (clumpy ? 4 : 5), y / (clumpy ? 4 : 5), g.seed + salt, 2);
          const p = clumpy ? (clump > 0.55 ? 1 : 0.06) : 0.2 + 0.8 * clump;
          if (rng() >= p) continue;
          g.nodes[i] = kindIdx(kind);
          need--;
        }
      }
    }
  }
}

function zoneOfNodeKind(z: ZoneId): NodeKind | null {
  return ZONES[z].node;
}

/** The whole zone world of a seed (mapgen.ts generateMap calls it at MAP_W × MAP_H). */
export function generateZoneWorld(seed: number, w: number, h: number): GeneratedMap {
  return zoneWorldGen(seed, w, h).assemble();
}

/** The same before assembly (mapgenLayers.ts goes on from here). */
export function zoneWorldGen(seed: number, w: number, h: number): Gen {
  const S = START_MAP;
  const small = new Gen(seed, S, S);
  small.run(true);
  const big = new Gen(seed, w, h);
  const ox = (w - S) >> 1;
  const oy = (h - S) >> 1;
  embed(small, big, ox, oy);
  const zb = new ZoneBuilder(big, ox, oy);
  big.boatOnly = (x, y) => zb.Z[y * w + x] === CEL || Math.hypot(x + 0.5 - big.island.x, y + 0.5 - big.island.y) < big.island.r + 2;
  zb.run();
  big.newcomersPlace();
  big.namePeople();
  big.houses();
  return big;
}

/** Pastes the start world into the middle of the big one (every place shifted); its sea becomes beach. */
function embed(small: Gen, big: Gen, ox: number, oy: number): void {
  const S = small.w;
  const W = big.w;
  big.ridgeD.fill(999);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const si = y * S + x;
      const bi = (y + oy) * W + x + ox;
      big.ter[bi] = small.ter[si];
      big.wk[bi] = small.wk[si];
      big.occ[bi] = small.occ[si];
      big.region[bi] = small.region[si];
      big.ridgeD[bi] = small.ridgeD[si];
      big.ridgeT[bi] = small.ridgeT[si];
      big.nodes[bi] = small.nodes[si];
      if (small.wk[si] === WK_SEA) {
        big.wk[bi] = 0;
        big.ter[bi] = valueNoise((x + ox) * 0.12, (y + oy) * 0.12, small.seed + 9) > 0.45 ? Terrain.Sand : Terrain.Grass;
      }
    }
  }
  const sh = (t: { x: number; y: number }) => {
    t.x += ox;
    t.y += oy;
  };
  for (const L of small.locs) {
    sh(L.loc);
    for (const b of L.buildings) {
      sh(b);
      b.doors.forEach(sh);
    }
    for (const s of L.sites) [s, s.door, s.apron].forEach(sh);
    L.open.forEach(sh);
    L.lairSpots.forEach(sh);
    big.locs.push(L);
  }
  small.lairs.forEach(sh);
  small.npcs.forEach(sh);
  for (const n of small.notes) if (!n.site) sh(n);
  for (const b of small.bridges) {
    sh(b);
    b.tiles.forEach(sh);
  }
  for (const list of Object.values(small.chestSpots)) for (const c of list) if (!c.site) sh(c);
  small.homes.forEach(sh);
  small.ridge.forEach(sh);
  small.passes.forEach(sh);
  small.noBuild.forEach(sh);
  sh(small.boss);
  sh(small.spawn);
  sh(small.city);
  sh(small.lake);
  sh(small.island);
  big.lairs = small.lairs;
  big.npcs = small.npcs;
  big.notes = small.notes;
  big.bridges = small.bridges;
  big.chestSpots = small.chestSpots;
  big.homes = small.homes;
  big.homeRegions = small.homeRegions;
  big.ridge = small.ridge;
  big.passes = small.passes;
  big.noBuild = small.noBuild;
  big.boss = small.boss;
  big.spawn = small.spawn;
  big.city = small.city;
  big.lake = small.lake;
  big.island = small.island;
  big.rivers = small.rivers;
  for (const r of big.rivers) r.pts.forEach(sh);
  for (const [k, v] of small.usedNames) big.usedNames.set(k, v);
  big.nextBuilding = small.nextBuilding;
}
