/**
 * Home sites (atlas 2026-12-18; zones 2026-12-22: only in the start zone, the middle square of zones.ts): pre-computed places for players' home cores (mapgen.ts placeHomes), each with the
 * resource biome of its region. A player claims one the first time they enter the world: a free site far from the
 * other cores (preferring the biome fewest players have, so neighbours trade). When every site is taken, a new site is
 * placed dynamically with the generation rules (regions forest / mountain / grassland / riverlands, never the city,
 * clear ground, HOME_MIN_DISTANCE from cores, LAIR_HOME_MIN from lairs and the boss lair, outside every no-build circle
 * and building), relaxed to "as far as possible" when the map is full. Terrain and nodes are not reshaped any more
 * (the region decides the resources); only blocking nodes on the ground of the house (HOUSE_CLEAR: footprint, door step, 1 tile margin) are removed.
 */
import { BIOMES, BIOME_ORDER, HOME_CLAIM_RADIUS, HOME_EDGE_MARGIN, HOME_LAIR_MIN, HOME_MIN_DISTANCE, LAIR_HOME_MIN, MAP_H, NODES, START_FRAC, zoneAt, type BiomeId, type RegionId } from '../../shared/index';
import { log } from './log';
import { HOUSE_CLEAR, minTileDist, regionBiome, siteTerrainOk, tileDist, type HomeSite, type Tile } from './mapgen';
import { hasKey, isInt } from './util';
import type { ResourceNode, World } from './world';

export type { HomeSite } from './mapgen';

/** Random tiles tried when placing a dynamic site. */
const DYNAMIC_SAMPLES = 4000;
/** A free site counts as "far" if its distance to the nearest core is at least this share of the best one. */
const FAR_SHARE = 0.75;
/** Regions a home may stand in. */
const HOME_REGIONS: ReadonlySet<RegionId> = new Set<RegionId>(['forest', 'mountain', 'grassland', 'riverlands']);
/** Dynamic sites stay this far outside buildings of atlas locations. */
const BUILDING_GAP = HOME_CLAIM_RADIUS + 2;

export interface ClaimContext {
  /** All existing cores (tiles). */
  houses: readonly Tile[];
  /** @deprecated (nests are gone; lairs come from world.atlas). Ignored. */
  nests?: readonly Tile[];
  /** Tiles that must stay as they are (treasures, players, monsters). */
  blocked?: (x: number, y: number) => boolean;
}

export interface SiteClaim {
  x: number;
  y: number;
  biome: BiomeId;
  /** Ids of nodes removed around a new dynamic site (broadcast nodeGone). */
  removedNodes: string[];
  /** Always empty now (kept for the caller). */
  addedNodes: ResourceNode[];
}

export interface SitesSave {
  sites: HomeSite[];
}

export class SiteManager {
  private sites: HomeSite[] = [];

  // ---------------------------------------------------------------- Persistence

  /** Fresh world: the sites from generateMap (all free). */
  init(sites: readonly HomeSite[]): void {
    this.sites = sites.map((s) => ({ x: s.x, y: s.y, biome: s.biome, owner: s.owner ? s.owner.toLowerCase() : null }));
  }

  /** Saved sites; anything malformed is skipped (missing / garbage = no sites: every core is placed dynamically). */
  load(raw: unknown): void {
    const d = raw as Partial<SitesSave> | null | undefined;
    if (!d || typeof d !== 'object' || !Array.isArray(d.sites)) return;
    const owners = new Set<string>();
    const out: HomeSite[] = [];
    for (const s of d.sites as unknown[]) {
      const r = s as Partial<HomeSite> | null;
      if (!r || typeof r !== 'object' || !isInt(r.x) || !isInt(r.y) || !hasKey(BIOMES, r.biome)) continue;
      let owner = typeof r.owner === 'string' && r.owner ? r.owner.toLowerCase() : null;
      if (owner && owners.has(owner)) owner = null; // one site per player
      if (owner) owners.add(owner);
      out.push({ x: r.x, y: r.y, biome: r.biome, owner });
    }
    this.sites = out;
  }

  toSave(): SitesSave {
    return { sites: this.sites.map((s) => ({ ...s })) };
  }

  // ---------------------------------------------------------------- Queries

  list(): readonly HomeSite[] {
    return this.sites;
  }

  siteOf(ownerKey: string): HomeSite | undefined {
    const key = ownerKey.toLowerCase();
    return this.sites.find((s) => s.owner === key);
  }

  /** Frees the player's site (e.g. account deleted). The site stays for someone else. */
  release(ownerKey: string): void {
    const s = this.siteOf(ownerKey);
    if (s) s.owner = null;
  }

  // ---------------------------------------------------------------- Claiming

  /** The site for a player's core: the one they already own, else a free site, else a new dynamic one. Marks it owned. */
  claim(world: World, ownerKey: string, ctx: ClaimContext): SiteClaim {
    const key = ownerKey.toLowerCase();
    const own = this.siteOf(key);
    if (own) return { x: own.x, y: own.y, biome: own.biome, removedNodes: [], addedNodes: [] };
    const free = this.sites.filter((s) => !s.owner && this.siteUsable(world, s, ctx));
    if (free.length) {
      const site = this.pickFree(free, ctx);
      site.owner = key;
      return { x: site.x, y: site.y, biome: site.biome, removedNodes: [], addedNodes: [] };
    }
    return this.claimDynamic(world, key, ctx);
  }

  /** A free site can still take a core: no building on its ground (HOUSE_CLEAR), far enough from the other cores. */
  private siteUsable(world: World, s: Tile, ctx: ClaimContext): boolean {
    if (!this.tileClear(world, s.x, s.y)) return false;
    return minTileDist(s.x, s.y, ctx.houses) >= HOME_MIN_DISTANCE;
  }

  private tileClear(world: World, x: number, y: number): boolean {
    for (let dy = HOUSE_CLEAR.dy0; dy <= HOUSE_CLEAR.dy1; dy++) {
      for (let dx = HOUSE_CLEAR.dx0; dx <= HOUSE_CLEAR.dx1; dx++) {
        if (!world.inBounds(x + dx, y + dy) || world.buildingObjAt(x + dx, y + dy)) return false;
      }
    }
    return true;
  }

  /** Far from the other cores ("each in their own corner"), then the biome fewest players have, then random. */
  private pickFree(free: HomeSite[], ctx: ClaimContext): HomeSite {
    let pool = free;
    if (ctx.houses.length) {
      const scored = free.map((s) => ({ s, d: minTileDist(s.x, s.y, ctx.houses) }));
      const maxD = Math.max(...scored.map((e) => e.d));
      pool = scored.filter((e) => e.d >= maxD * FAR_SHARE).map((e) => e.s);
    }
    const used = this.biomeUse(true);
    const minUse = Math.min(...pool.map((s) => used[s.biome]));
    pool = pool.filter((s) => used[s.biome] === minUse);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Sites per biome (only owned ones if `ownedOnly`). */
  private biomeUse(ownedOnly: boolean): Record<BiomeId, number> {
    const used = Object.fromEntries(BIOME_ORDER.map((b) => [b, 0])) as Record<BiomeId, number>;
    for (const s of this.sites) if (!ownedOnly || s.owner) used[s.biome] = (used[s.biome] ?? 0) + 1;
    return used;
  }

  private claimDynamic(world: World, key: string, ctx: ClaimContext): SiteClaim {
    const spot = this.dynamicSpot(world, ctx);
    const biome = regionBiome(world.tileRegion(spot.x, spot.y));
    const site: HomeSite = { x: spot.x, y: spot.y, biome, owner: key };
    this.sites.push(site);
    const removed: string[] = [];
    for (let dy = HOUSE_CLEAR.dy0; dy <= HOUSE_CLEAR.dy1; dy++) {
      for (let dx = HOUSE_CLEAR.dx0; dx <= HOUSE_CLEAR.dx1; dx++) {
        const n = world.nodeObjAt(spot.x + dx, spot.y + dy);
        if (!n || !NODES[n.kind].blocks) continue;
        world.removeNode(n);
        removed.push(n.id);
      }
    }
    log(`Dynamic home site at ${site.x},${site.y} (${biome}) for ${key}: ${removed.length} nodes removed`);
    return { x: site.x, y: site.y, biome, removedNodes: removed, addedNodes: [] };
  }

  /** Generation rules that never relax: region, terrain, buildings, no-build circles. */
  private hardOk(world: World, x: number, y: number, ctx: ClaimContext): boolean {
    if (zoneAt(x + 0.5, y + 0.5, world.w, world.h) !== 'start') return false; // homes only in the start zone (zones.ts)
    if (!HOME_REGIONS.has(world.tileRegion(x, y))) return false;
    if (!siteTerrainOk(world, x, y) || !this.tileClear(world, x, y)) return false;
    for (let dy = HOUSE_CLEAR.dy0; dy <= HOUSE_CLEAR.dy1; dy++) {
      for (let dx = HOUSE_CLEAR.dx0; dx <= HOUSE_CLEAR.dx1; dx++) {
        if (ctx.blocked?.(x + dx, y + dy)) return false;
        const t = world.terrainAt(x + dx, y + dy);
        if (t === 9 || t === 16) return false; // Road, Farmland
      }
    }
    const atlas = world.atlas;
    for (const c of atlas.noBuild) if (tileDist(x, y, c.x, c.y) < c.r + HOME_CLAIM_RADIUS + 1) return false;
    for (const b of [...atlas.buildings, ...atlas.sites]) {
      const dx = Math.max(b.x - 1 - x, 0, x - (b.x + b.w));
      const dy = Math.max(b.y - 1 - y, 0, y - (b.y + b.h));
      if (Math.hypot(dx, dy) < BUILDING_GAP) return false;
    }
    return true;
  }

  /**
   * A random tile with the site rules (hardOk, HOME_MIN_DISTANCE from every home, LAIR_HOME_MIN from lairs,
   * HOME_LAIR_MIN from the boss lair). If none is left: keep the lair rules if possible and maximise the distance
   * to the nearest home.
   */
  private dynamicSpot(world: World, ctx: ClaimContext): Tile {
    const homes: Tile[] = [...this.sites, ...ctx.houses];
    const lairs: Tile[] = world.atlas.lairs;
    const boss = world.lair;
    const m = HOME_EDGE_MARGIN;
    const valid: Tile[] = [];
    let best: { x: number; y: number; score: number } | null = null;
    // Sample inside the start zone (the middle START_FRAC square), keeping the edge margin inside it.
    const sx0 = Math.ceil((world.w * (1 - START_FRAC)) / 2) + m;
    const rows = Math.min(world.h, MAP_H); // the surface
    const sy0 = Math.ceil((rows * (1 - START_FRAC)) / 2) + m;
    const sw = Math.max(1, world.w - 2 * sx0);
    const sh = Math.max(1, rows - 2 * sy0);
    for (let i = 0; i < DYNAMIC_SAMPLES; i++) {
      const x = sx0 + Math.floor(Math.random() * sw);
      const y = sy0 + Math.floor(Math.random() * sh);
      if (!this.hardOk(world, x, y, ctx)) continue;
      const minHome = minTileDist(x, y, homes);
      const lairOk = minTileDist(x, y, lairs) >= LAIR_HOME_MIN && tileDist(x, y, boss.x, boss.y) >= HOME_LAIR_MIN;
      if (minHome >= HOME_MIN_DISTANCE && lairOk) {
        valid.push({ x, y });
        continue;
      }
      const score = (lairOk ? 1000 : 0) + Math.min(minHome, 999);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (valid.length) return valid[Math.floor(Math.random() * valid.length)];
    if (best) {
      log(`No home site left with the full distance rules: using ${best.x},${best.y} (relaxed)`);
      return { x: best.x, y: best.y };
    }
    return { x: Math.floor(world.spawn.x), y: Math.floor(world.spawn.y) };
  }
}
