/**
 * Renewable resource nodes (survival 2026-12-18). Replaces the old per-node regrowth (NODES_REGROW, still off):
 * - Every NodeKind with NodeDef.regrowSec keeps a target count (World.nodeTargets: the count when the world was
 *   created, or when the survival nodes were first backfilled into an older world). While a kind is below its target,
 *   one node comes back at a random fitting spot (mapgen nodeTerrainFits) every regrowSec / missing seconds of
 *   open-world time, never within REGROW_PLAYER_MIN of a player, inside any fence + REGROW_FENCE_GAP, near a nest or
 *   the boss lair, on a building, a node, a hidden chest or a creature.
 * - Older worlds (World.survivalV 0) get the survival nodes (herb, mushroom, clay, sand) once at SURVIVAL_NODE_DENSITY,
 *   away from houses and nests (backfillSurvivalNodes, run on the first open-world tick).
 */
import { NODES, REGROW_PLAYER_MIN, SURVIVAL_NODE_DENSITY, Terrain, fenceRadius, type NodeKind } from '../../shared/index';
import type { Game } from './game';
import { houseLike } from './houses';
import { log } from './log';
import { SURVIVAL_KINDS, SURVIVAL_NODE_NEST_GAP, SURVIVAL_NODE_SITE_GAP, minTileDist, nodeTerrainFits } from './mapgen';
import { tileHasEntity } from './players';
import { nodeState } from './world';

/** Regrown nodes stay this far outside every fence. */
export const REGROW_FENCE_GAP = 2;
/** Random tiles tried per regrowth attempt. */
const REGROW_TRIES = 60;
/** At most this much regrowth progress is banked per kind (seconds), so a long failure streak cannot flood later. */
const MAX_BANK_FACTOR = 2;
/** Regrowth runs this often (seconds). */
const REGROW_TICK = 1;

const accs = new WeakMap<Game, number>();

/** Every tick while the world is open (game.ts): backfill once, then regrowth once a second. */
export function updateNodeRegrowth(game: Game, dt: number): void {
  if (game.world.survivalV < 1) backfillSurvivalNodes(game);
  const acc = (accs.get(game) ?? 0) + dt;
  if (acc < REGROW_TICK) {
    accs.set(game, acc);
    return;
  }
  accs.set(game, 0);
  regrowNodes(game, acc);
}

/** A free tile where a node of `kind` may (re)appear now. `forBackfill` uses the generation gaps (houses, nests). */
export function nodeSpotOk(game: Game, kind: NodeKind, x: number, y: number, forBackfill = false): boolean {
  const world = game.world;
  if (x < 1 || y < 1 || x >= world.w - 1 || y >= world.h - 1) return false;
  if (world.terrainAt(x, y) === Terrain.Water || world.nodeObjAt(x, y) || world.buildingObjAt(x, y)) return false;
  if (!nodeTerrainFits(world, kind, x, y)) return false;
  const cx = x + 0.5;
  const cy = y + 0.5;
  for (const b of world.byType('core')) {
    const h = houseLike(b);
    const gap = forBackfill ? Math.max(SURVIVAL_NODE_SITE_GAP, fenceRadius(h.level) + REGROW_FENCE_GAP) : fenceRadius(h.level) + REGROW_FENCE_GAP;
    if (Math.hypot(cx - (h.x + 0.5), cy - (h.y + 0.5)) < gap) return false;
  }
  if (minTileDist(x, y, game.nests.list()) <= SURVIVAL_NODE_NEST_GAP) return false;
  if (Math.hypot(x - world.lair.x, y - world.lair.y) <= 4) return false;
  if (game.treasures.occupies(x, y)) return false;
  if (!forBackfill) {
    for (const p of game.worldPlayers()) if (Math.hypot(p.x - cx, p.y - cy) < REGROW_PLAYER_MIN) return false;
  }
  if (NODES[kind].blocks && tileHasEntity(game, x, y, true, true)) return false;
  return true;
}

/** Older world: adds the survival nodes at SURVIVAL_NODE_DENSITY once and records the renewable targets. */
export function backfillSurvivalNodes(game: Game): number {
  const world = game.world;
  let land = 0;
  for (let i = 0; i < world.terrain.length; i++) if (world.terrain[i] !== Terrain.Water) land++;
  const have = world.countRenewable();
  let added = 0;
  for (const kind of SURVIVAL_KINDS) {
    const want = Math.round(((SURVIVAL_NODE_DENSITY[kind] ?? 0) * land) / 100) - (have[kind] ?? 0);
    if (want <= 0) continue;
    const fit: number[] = [];
    for (let y = 1; y < world.h - 1; y++) for (let x = 1; x < world.w - 1; x++) if (nodeSpotOk(game, kind, x, y, true)) fit.push(y * world.w + x);
    for (let n = 0; n < want && fit.length; ) {
      const k = Math.floor(Math.random() * fit.length);
      const i = fit[k];
      fit[k] = fit[fit.length - 1];
      fit.pop();
      const x = i % world.w;
      const y = Math.floor(i / world.w);
      if (world.nodeObjAt(x, y)) continue;
      const node = world.addNode(kind, x, y);
      game.broadcastWorld({ t: 'node', node: nodeState(node) });
      n++;
      added++;
    }
  }
  world.nodeTargets = world.countRenewable();
  world.nodeRegrowAcc = {};
  world.survivalV = 1;
  log(`Survival nodes backfilled: +${added} (targets ${JSON.stringify(world.nodeTargets)})`);
  return added;
}

/** `sec` seconds of regrowth for every renewable kind below its target. Returns the nodes added. */
export function regrowNodes(game: Game, sec: number): number {
  const world = game.world;
  const counts = world.countRenewable();
  let added = 0;
  for (const [kind, target] of Object.entries(world.nodeTargets) as [NodeKind, number][]) {
    const every = NODES[kind].regrowSec;
    if (!every) continue;
    let missing = target - (counts[kind] ?? 0);
    if (missing <= 0) {
      delete world.nodeRegrowAcc[kind];
      continue;
    }
    let acc = (world.nodeRegrowAcc[kind] ?? 0) + sec;
    for (let guard = 0; missing > 0 && guard < 50; guard++) {
      const interval = every / missing;
      if (acc < interval) break;
      if (!spawnOne(game, kind)) {
        acc = Math.min(acc, interval * MAX_BANK_FACTOR); // no spot now: try again next second
        break;
      }
      acc -= interval;
      missing--;
      added++;
    }
    world.nodeRegrowAcc[kind] = missing > 0 ? acc : 0;
  }
  return added;
}

function spawnOne(game: Game, kind: NodeKind): boolean {
  const world = game.world;
  for (let i = 0; i < REGROW_TRIES; i++) {
    const x = 1 + Math.floor(Math.random() * (world.w - 2));
    const y = 1 + Math.floor(Math.random() * (world.h - 2));
    if (!nodeSpotOk(game, kind, x, y)) continue;
    const node = world.addNode(kind, x, y);
    game.broadcastWorld({ t: 'node', node: nodeState(node) });
    return true;
  }
  return false;
}
