/**
 * Houses outdoors (shared/interiors.ts, shared/house.ts): every player owns one `core` building (Nhà), placed by the server on
 * first entry at a home site (sites.ts), far from other houses, with its two free pieces of furniture. It cannot be demolished. It
 * is the respawn point (in front of its door), the storage (slots of the core, opened at the home chest inside) and the centre of
 * the owner's claim (HOME_CLAIM_RADIUS). The inside, levels, hp, access: playerHouse.ts, rooms.ts.
 */
import {
  HOME_CLAIM_RADIUS,
  ITEMS,
  buildableTerrain,
  houseApron,
  houseDist,
  houseTiles,
  insideClaim,
  type Cost,
  type HouseLike,
  type ItemId,
} from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { furnishHouse } from './playerHouse';
import { findFreeSpot, spotFree, tileHasEntity, worldSpawnPoint, type Player } from './players';
import { nodeState, type Building, type World } from './world';

/** A site whose footprint does not fit moves at most this far (tiles). */
const SITE_SHIFT_MAX = 14;

export function houseLike(b: Building): HouseLike {
  return { x: b.x, y: b.y };
}

export function costLabel(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, qty]) => `${qty} ${ITEMS[item].icon}`).join(' ');
}

/** The footprint and the apron stand on free building ground (trees and rocks are cleared later). */
function houseFits(world: World, x: number, y: number): boolean {
  return [...houseTiles({ x, y }), houseApron({ x, y })].every((t) => world.inBounds(t.x, t.y) && buildableTerrain(world.terrainAt(t.x, t.y)) && !world.buildingObjAt(t.x, t.y));
}

/** The place nearest to a site (SITE_SHIFT_MAX) where the house fits, or null. */
export function fitHouse(world: World, site: { x: number; y: number }): { x: number; y: number } | null {
  for (let r = 0; r <= SITE_SHIFT_MAX; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && houseFits(world, site.x + dx, site.y + dy)) return { x: site.x + dx, y: site.y + dy };
      }
    }
  }
  return null;
}

/** Removes the nodes on the footprint and one tile around it (the apron lies there). Returns their ids. */
export function clearHouseGround(world: World, at: { x: number; y: number }): string[] {
  const gone: string[] = [];
  for (const t of houseTiles(at)) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = world.nodeObjAt(t.x + dx, t.y + dy);
        if (!n) continue;
        world.removeNode(n);
        gone.push(n.id);
      }
    }
  }
  return gone;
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
   * Defended = the owner or one of the owner's town members is outdoors or in a building (game.present: a player down in a dungeon
   * or lair counts as away). Only defended homes get night raiders.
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

  /** In front of the door (or as near to it as is free). */
  spotNear(b: Building): { x: number; y: number } {
    const world = this.game.world;
    const a = houseApron(b);
    if (spotFree(world, a.x + 0.5, a.y + 0.5)) return { x: a.x + 0.5, y: a.y + 0.5 };
    return findFreeSpot(world, a.x + 0.5, a.y + 0.5, 12) ?? worldSpawnPoint(world);
  }

  /** Respawn: in front of the own door. */
  respawnSpot(p: Player): { x: number; y: number } {
    const world = this.game.world;
    const b = this.houseOf(p.key);
    return b ? this.spotNear(b) : worldSpawnPoint(world);
  }

  // ---------------------------------------------------------------- Placement

  /**
   * Gives the player a house if they have none (first entry into a world) and puts them at its door.
   * The site comes from the SiteManager (a free home site, else a dynamic spot), moved a little when the footprint does not fit.
   * Returns true if a core was created. Call before the player is marked in-world.
   */
  ensureHouse(p: Player): boolean {
    const game = this.game;
    const world = game.world;
    if (this.houseOf(p.key)) return false;
    // A variable (not a literal) so the context type may lose or gain fields (sites.ts is world generation's).
    const ctx = {
      houses: this.all().map((b) => ({ x: b.x, y: b.y })),
      nests: [] as { x: number; y: number }[],
      blocked: (x: number, y: number) => game.treasures.occupies(x, y) || tileHasEntity(game, x, y, true, true),
    };
    const site = game.sites.claim(world, p.key, ctx);
    const gone = new Set(site.removedNodes);
    const added = new Map(site.addedNodes.map((n) => [n.id, n]));
    const at = this.fitSite(site);
    if (at.x !== site.x || at.y !== site.y) {
      const own = game.sites.siteOf(p.key);
      if (own) Object.assign(own, at); // the site stays where the house stands
    }
    for (const id of clearHouseGround(world, at)) if (!added.delete(id)) gone.add(id);
    const blocker = houseTiles(at).map((t) => world.buildingObjAt(t.x, t.y)).find(Boolean);
    if (blocker) throw new Error(`home site ${at.x},${at.y} is taken by ${blocker.id}`);
    const b = world.addBuilding('core', at.x, at.y, p.name, { biome: site.biome });
    furnishHouse(world, b, true);
    for (const id of gone) game.broadcastWorld({ t: 'nodeGone', id });
    for (const n of added.values()) if (world.nodes.get(n.id) === n) game.broadcastWorld({ t: 'node', node: nodeState(n) });
    game.broadcastBuilding(b);
    const spot = this.spotNear(b);
    p.x = spot.x;
    p.y = spot.y;
    p.lastPosAt = performance.now();
    log(`House for ${p.name} at ${at.x},${at.y} (${site.biome})`);
    return true;
  }

  /** The place nearest to a site where the house fits (the site itself when nothing does). */
  private fitSite(site: { x: number; y: number }): { x: number; y: number } {
    const at = fitHouse(this.game.world, site);
    if (at) return at;
    log(`No room for the whole house near ${site.x},${site.y}`);
    return { x: site.x, y: site.y };
  }
}
