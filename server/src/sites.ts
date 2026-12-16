/**
 * Home sites (v3): pre-computed places for players' houses (mapgen.ts), each with a resource biome.
 * A player claims one the first time they enter the world: a free site far from the other houses
 * (preferring the biome fewest players have, so neighbours trade). When every site is taken, a new
 * site is placed dynamically with the same distance rules (relaxed to "as far as possible" if the map is
 * full); terrain cannot change after clients got it, so only its NODES are reshaped to its biome.
 */
import { BIOMES, BIOME_ORDER, HOME_EDGE_MARGIN, HOME_LAIR_MIN, HOME_MIN_DISTANCE, NEST_HOME_MIN, type BiomeId } from '../../shared/index';
import { log } from './log';
import { minTileDist, regionTiles, shapeRegionNodes, siteTerrainOk, tileDist, type HomeSite, type NodeStore, type Tile } from './mapgen';
import { hasKey, isInt } from './util';
import type { ResourceNode, World } from './world';

export type { HomeSite } from './mapgen';

/** Random tiles tried when placing a dynamic site. */
const DYNAMIC_SAMPLES = 2500;
/** A free site counts as "far" if its distance to the nearest house is at least this share of the best one. */
const FAR_SHARE = 0.75;
/** Nodes are never added this close to the boss lair (boss.ts clears it). */
const LAIR_CLEAR = 4;

export interface ClaimContext {
  /** All existing houses (tiles). */
  houses: readonly Tile[];
  /** All monster nests (tiles). */
  nests: readonly Tile[];
  /** Tiles where reshaping must not add a node (treasures, players, monsters). */
  blocked?: (x: number, y: number) => boolean;
}

export interface SiteClaim {
  x: number;
  y: number;
  biome: BiomeId;
  /** Ids of nodes removed while reshaping (broadcast nodeGone first)... */
  removedNodes: string[];
  /** ...then the nodes added (broadcast node). Both are empty unless a dynamic site was created. */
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

  /** Saved sites; anything malformed is skipped (missing / garbage = no sites: every house is placed dynamically). */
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

  /**
   * The site for a player's house: the one they already own, else a free site, else a new dynamic one
   * (whose nodes are reshaped in `world`; regrowth inside its region is dropped). Marks it owned.
   */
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

  /** A free site can still take a house: land and no building on its 3×3, far enough from houses and nests. */
  private siteUsable(world: World, s: Tile, ctx: ClaimContext): boolean {
    if (!this.tileClear(world, s.x, s.y)) return false;
    return minTileDist(s.x, s.y, ctx.houses) >= HOME_MIN_DISTANCE && minTileDist(s.x, s.y, ctx.nests) >= NEST_HOME_MIN;
  }

  private tileClear(world: World, x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!world.inBounds(x + dx, y + dy) || world.buildingObjAt(x + dx, y + dy)) return false;
      }
    }
    return true;
  }

  /** Far from the other houses ("each in their own corner"), then the biome fewest players have, then random. */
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
    const used: Record<BiomeId, number> = { forest: 0, rocky: 0, meadow: 0 };
    for (const s of this.sites) if (!ownedOnly || s.owner) used[s.biome]++;
    return used;
  }

  private claimDynamic(world: World, key: string, ctx: ClaimContext): SiteClaim {
    const spot = this.dynamicSpot(world, ctx);
    const used = this.biomeUse(false);
    const minUse = Math.min(...BIOME_ORDER.map((b) => used[b]));
    const options = BIOME_ORDER.filter((b) => used[b] === minUse);
    const biome = options[Math.floor(Math.random() * options.length)];
    const site: HomeSite = { x: spot.x, y: spot.y, biome, owner: key };
    this.sites.push(site);
    const { removed, added } = this.reshapeNodes(world, this.sites.length - 1, ctx);
    log(`Dynamic home site at ${site.x},${site.y} (${biome}) for ${key}: ${removed.length} nodes removed, ${added.length} added`);
    return { x: site.x, y: site.y, biome, removedNodes: removed, addedNodes: added };
  }

  /**
   * A random tile with the site rules (terrain, HOME_MIN_DISTANCE from every home, HOME_LAIR_MIN from the
   * lair, NEST_HOME_MIN from nests). If none is left: keep the lair / nest rules if possible and maximise
   * the distance to the nearest home.
   */
  private dynamicSpot(world: World, ctx: ClaimContext): Tile {
    const homes: Tile[] = [...this.sites, ...ctx.houses];
    const lair = world.lair;
    const m = HOME_EDGE_MARGIN;
    const valid: Tile[] = [];
    let best: { x: number; y: number; score: number } | null = null;
    for (let i = 0; i < DYNAMIC_SAMPLES; i++) {
      const x = m + Math.floor(Math.random() * (world.w - 2 * m));
      const y = m + Math.floor(Math.random() * (world.h - 2 * m));
      if (!siteTerrainOk(world, x, y) || !this.tileClear(world, x, y)) continue;
      const minHome = minTileDist(x, y, homes);
      const lairOk = tileDist(x, y, lair.x, lair.y) >= HOME_LAIR_MIN;
      const nestOk = minTileDist(x, y, ctx.nests) >= NEST_HOME_MIN;
      if (minHome >= HOME_MIN_DISTANCE && lairOk && nestOk) {
        valid.push({ x, y });
        continue;
      }
      const score = (lairOk ? 2000 : 0) + (nestOk ? 1000 : 0) + Math.min(minHome, 999);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (valid.length) return valid[Math.floor(Math.random() * valid.length)];
    if (best) {
      log(`No home site left with the full distance rules: using ${best.x},${best.y} (relaxed)`);
      return { x: best.x, y: best.y };
    }
    return { x: Math.floor(world.spawn.x), y: Math.floor(world.spawn.y) };
  }

  /** Makes the nodes of site `index`'s region (as generateMap would) match its biome. Terrain stays. */
  private reshapeNodes(world: World, index: number, ctx: ClaimContext): { removed: string[]; added: ResourceNode[] } {
    const site = this.sites[index];
    const tiles = regionTiles(world, index, this.sites, world.seed);
    const inRegion = new Set(tiles.map((t) => t.y * world.w + t.x));
    world.regrow = world.regrow.filter((r) => !inRegion.has(r.y * world.w + r.x));
    const removed: string[] = [];
    const added: ResourceNode[] = [];
    const store: NodeStore = {
      kindAt: (x, y) => world.nodeAt(x, y),
      remove: (x, y) => {
        const n = world.nodeObjAt(x, y);
        if (!n) return;
        world.removeNode(n);
        const i = added.indexOf(n);
        if (i >= 0) added.splice(i, 1);
        else removed.push(n.id);
      },
      add: (kind, x, y) => {
        added.push(world.addNode(kind, x, y));
      },
    };
    const blocked = (x: number, y: number): boolean => {
      if (world.buildingObjAt(x, y)) return true;
      if (tileDist(x, y, world.lair.x, world.lair.y) <= LAIR_CLEAR) return true;
      for (const n of ctx.nests) if (Math.abs(n.x - x) <= 1 && Math.abs(n.y - y) <= 1) return true;
      return !!ctx.blocked?.(x, y);
    };
    shapeRegionNodes(tiles, site, site.biome, store, Math.random, world.seed, blocked);
    return { removed, added };
  }
}
