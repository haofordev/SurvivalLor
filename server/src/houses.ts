/**
 * Home cores (build mode 2026-12-18, shared/build.ts, shared/house.ts): every player owns one `core` building (Lõi
 * nhà), placed by the server on first entry at a home site (sites.ts), far from other cores. It is never damaged,
 * upgraded or demolished: no fence, armor or levels any more. It is the respawn point (an own bed nearer to the death
 * spot is preferred), storage (HOME_STORAGE slots: owner, town, admin), a place to sleep (HOME_SLEEP_RANGE) and the
 * centre of the owner's claim (HOME_CLAIM_RADIUS). Night raiders walk to it and break the buildings in their way.
 */
import {
  BUILDINGS,
  HOME_CLAIM_RADIUS,
  HOME_SLEEP_RANGE,
  HOME_STORAGE,
  INTERACT_RANGE,
  ITEMS,
  houseDist,
  insideClaim,
  type Cost,
  type HouseLike,
  type ItemId,
} from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { findFreeSpot, tileHasEntity, worldSpawnPoint, type Player } from './players';
import { nodeState, type Building } from './world';

export function houseLike(b: Building): HouseLike {
  return { x: b.x, y: b.y };
}

export function costLabel(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, qty]) => `${qty} ${ITEMS[item].icon}`).join(' ');
}

export class HouseSystem {
  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Queries

  houseOf(key: string): Building | undefined {
    return this.game.world.coreOf(key);
  }

  all(): Building[] {
    return [...this.game.world.byType('core')];
  }

  /**
   * Defended = the owner or one of the owner's town members is in the open world (game.present: a player down in a
   * dungeon counts as away). Only defended homes get night raiders.
   */
  defended(b: Building): boolean {
    const game = this.game;
    if (game.present(b.ownerKey)) return true;
    const town = game.towns.townOf(b.ownerKey);
    return !!town && town.members.some((k) => game.present(k));
  }

  /** (x, y) lies within HOME_CLAIM_RADIUS + extra of some core (spawn gaps, quiet zone, chest placement). */
  nearAnyHouse(x: number, y: number, extra = 0): boolean {
    for (const b of this.game.world.byType('core')) if (houseDist(houseLike(b), x, y) < HOME_CLAIM_RADIUS + extra) return true;
    return false;
  }

  /** The core whose claim (x, y) lies in, if any. */
  claimAt(x: number, y: number): Building | undefined {
    for (const b of this.game.world.byType('core')) if (insideClaim(houseLike(b), x, y)) return b;
    return undefined;
  }

  /** A player can use core `b` (storage, sleep) within max(HOME_SLEEP_RANGE, INTERACT_RANGE) + extra of it. */
  inReach(p: Player, b: Building, extra = 0): boolean {
    return houseDist(houseLike(b), p.x, p.y) <= Math.max(HOME_SLEEP_RANGE, INTERACT_RANGE) + extra;
  }

  /** Free spot right next to a core. */
  spotNear(b: Building): { x: number; y: number } {
    const world = this.game.world;
    return findFreeSpot(world, b.x + 0.5, b.y + 1.5, 4) ?? findFreeSpot(world, b.x + 0.5, b.y + 0.5, 12) ?? worldSpawnPoint(world);
  }

  /** Respawn: the owner's bed nearest to the death spot (a free spot next to it), else next to the core. */
  respawnSpot(p: Player): { x: number; y: number } {
    const world = this.game.world;
    let bed: Building | undefined;
    let bestD = Infinity;
    for (const b of world.byType('bed')) {
      if (b.ownerKey !== p.key || !BUILDINGS[b.type].spawn) continue;
      const d = Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y);
      if (d < bestD) {
        bed = b;
        bestD = d;
      }
    }
    if (bed) {
      const spot = findFreeSpot(world, bed.x + 0.5, bed.y + 0.5, 3);
      if (spot) return spot;
    }
    const b = this.houseOf(p.key);
    return b ? this.spotNear(b) : worldSpawnPoint(world);
  }

  // ---------------------------------------------------------------- Placement

  /**
   * Gives the player a core if they have none (first entry into a world) and puts them next to it.
   * The site comes from the SiteManager (a free pre-shaped home site, else a dynamic spot).
   * Returns true if a core was created. Call before the player is marked in-world.
   */
  ensureHouse(p: Player): boolean {
    const game = this.game;
    const world = game.world;
    const existing = this.houseOf(p.key);
    if (existing) {
      this.fixStorage(existing);
      return false;
    }
    // A variable (not a literal) so the context type may lose or gain fields (sites.ts is world generation's).
    const ctx = {
      houses: this.all().map((b) => ({ x: b.x, y: b.y })),
      nests: [] as { x: number; y: number }[],
      blocked: (x: number, y: number) => game.treasures.occupies(x, y) || tileHasEntity(game, x, y, true, true),
    };
    const site = game.sites.claim(world, p.key, ctx);
    const gone = new Set(site.removedNodes);
    const added = new Map(site.addedNodes.map((n) => [n.id, n]));
    // Clear the core tile and its 8 neighbours for good (no regrowth there).
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = world.nodeObjAt(site.x + dx, site.y + dy);
        if (!n) continue;
        world.removeNode(n);
        if (added.has(n.id)) added.delete(n.id);
        else gone.add(n.id);
      }
    }
    world.regrow = world.regrow.filter((r) => Math.abs(r.x - site.x) > 1 || Math.abs(r.y - site.y) > 1);
    const blocker = world.buildingObjAt(site.x, site.y);
    if (blocker) throw new Error(`home site ${site.x},${site.y} is taken by ${blocker.id}`);
    const b = world.addBuilding('core', site.x, site.y, p.name, { biome: site.biome });
    this.fixStorage(b);
    for (const id of gone) game.broadcastWorld({ t: 'nodeGone', id });
    for (const n of added.values()) if (world.nodes.get(n.id) === n) game.broadcastWorld({ t: 'node', node: nodeState(n) });
    game.broadcastBuilding(b);
    const spot = this.spotNear(b);
    p.x = spot.x;
    p.y = spot.y;
    p.lastPosAt = performance.now();
    log(`Home core for ${p.name} at ${site.x},${site.y} (${site.biome})`);
    return true;
  }

  /** A core always has HOME_STORAGE slots, hp = maxHp = 1 (never damaged). */
  private fixStorage(b: Building): void {
    b.hp = b.maxHp = 1;
    b.level = 1;
    b.reinforce = undefined;
    if (!b.slots) b.slots = [];
    while (b.slots.length < HOME_STORAGE) b.slots.push(null);
  }
}
