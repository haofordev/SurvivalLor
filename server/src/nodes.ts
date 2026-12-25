/**
 * Renewable resource nodes (survival 2026-12-18, atlas 2026-12-18). Replaces the old per-node regrowth (NODES_REGROW, off):
 * - Every NodeKind with NodeDef.regrowSec keeps a target count (World.nodeTargets: the count when the world was
 *   created). While a kind is below its target, one node comes back at a random fitting spot every
 *   regrowSec / missing seconds of open-world time.
 * - A fitting spot: terrain fits the kind (mapgenZones zoneNodeFits), the tile's zone and region grow that kind
 *   (mapgenZones zoneNodeDensity: start zone as before, ore veins only on mountain Rocky, almost nothing in the city;
 *   ring zones their own mix; zone nodes only in their own zone). The node comes back in the zone that lost most of
 *   its generated share (World.nodeZoneGen), never within REGROW_PLAYER_MIN of a player, inside a home claim (HOME_CLAIM_RADIUS + REGROW_CLAIM_GAP
 *   around every core), in a no-build circle (locations, lair entrances), in or right next to an atlas building, near
 *   the boss lair, on a road / bridge / floor (terrain), a building, a node, a hidden chest or a creature.
 */
import { HOME_CLAIM_RADIUS, NODES, REGROW_PLAYER_MIN, ZONE_ORDER, type NodeKind } from '../../shared/index';
import type { Game } from './game';
import { zoneNodeDensity, zoneNodeFits } from './mapgenZones';
import { tileHasEntity } from './players';
import { nodeState, type World } from './world';

/** Regrown nodes stay this far outside every home claim. */
export const REGROW_CLAIM_GAP = 1;
/** Random tiles tried per regrowth attempt. */
const REGROW_TRIES = 80;
/** At most this much regrowth progress is banked per kind (seconds), so a long failure streak cannot flood later. */
const MAX_BANK_FACTOR = 2;
/** Regrowth runs this often (seconds). */
const REGROW_TICK = 1;
/** Nodes never (re)grow this close to the boss lair (boss.ts clears it). */
const BOSS_LAIR_CLEAR = 4;

const accs = new WeakMap<Game, number>();
/** Per world: 1 = static no-node tile (ruins and site buildings + 2 tiles, no-build circles). */
const forbidden = new WeakMap<World, Uint8Array>();

function forbiddenMask(world: World): Uint8Array {
  let m = forbidden.get(world);
  if (m) return m;
  m = new Uint8Array(world.w * world.h);
  const mark = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < world.w && y < world.h) m![y * world.w + x] = 1;
  };
  for (const b of [...world.atlas.buildings, ...world.atlas.sites]) {
    for (let y = b.y - 2; y <= b.y + b.h + 1; y++) for (let x = b.x - 2; x <= b.x + b.w + 1; x++) mark(x, y);
  }
  for (const c of world.atlas.noBuild) {
    const r = Math.ceil(c.r);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= c.r * c.r) mark(c.x + dx, c.y + dy);
  }
  forbidden.set(world, m);
  return m;
}

/** Every tick while the world is open (game.ts): regrowth once a second. */
export function updateNodeRegrowth(game: Game, dt: number): void {
  const acc = (accs.get(game) ?? 0) + dt;
  if (acc < REGROW_TICK) {
    accs.set(game, acc);
    return;
  }
  accs.set(game, 0);
  regrowNodes(game, acc);
}

/** The zone and region of (x, y) grow `kind` at all (zone nodes only in their own zone; mapgenZones zoneNodeDensity). */
function regionGrows(world: World, kind: NodeKind, x: number, y: number): boolean {
  return zoneNodeDensity(ZONE_ORDER[world.zoneIndex(x, y)], world.tileRegion(x, y), kind) > 0;
}

/** A free tile where a node of `kind` may (re)appear now. */
export function nodeSpotOk(game: Game, kind: NodeKind, x: number, y: number): boolean {
  const world = game.world;
  if (x < 1 || y < 1 || x >= world.w - 1 || y >= world.h - 1) return false;
  if (!world.nodeTerrainOk(kind, x, y) || world.nodeObjAt(x, y) || world.buildingObjAt(x, y)) return false;
  if (forbiddenMask(world)[y * world.w + x]) return false;
  if (!zoneNodeFits(world, kind, x, y) || !regionGrows(world, kind, x, y)) return false;
  const cx = x + 0.5;
  const cy = y + 0.5;
  const gap = HOME_CLAIM_RADIUS + REGROW_CLAIM_GAP;
  for (const b of world.byType('core')) {
    if (Math.hypot(cx - (b.x + 0.5), cy - (b.y + 0.5)) < gap) return false;
  }
  if (Math.hypot(x - world.lair.x, y - world.lair.y) <= BOSS_LAIR_CLEAR) return false;
  if (game.treasures.occupies(x, y)) return false;
  for (const p of game.worldPlayers()) if (Math.hypot(p.x - cx, p.y - cy) < REGROW_PLAYER_MIN) return false;
  if (NODES[kind].blocks && tileHasEntity(game, x, y, true, true)) return false;
  return true;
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

/**
 * The zone (ZONE_ORDER index) that lost most of its share of `kind` (world.nodeZoneGen × target / generated total),
 * or -1 for anywhere.
 */
function neediestZone(world: World, kind: NodeKind): number {
  const gen = world.nodeZoneGen[kind];
  const target = world.nodeTargets[kind] ?? 0;
  if (!gen || !target) return -1;
  const total = gen.reduce((a, b) => a + b, 0);
  if (!total) return -1;
  const now = ZONE_ORDER.map(() => 0);
  for (const n of world.nodes.values()) if (n.kind === kind) now[world.zoneIndex(n.x, n.y)]++;
  let best = -1;
  let bd = 0;
  gen.forEach((g, z) => {
    const d = (g * target) / total - now[z];
    if (d > bd) [bd, best] = [d, z];
  });
  return best;
}

function spawnOne(game: Game, kind: NodeKind): boolean {
  const world = game.world;
  const z = neediestZone(world, kind);
  const box = z >= 0 ? world.zoneBoxes[z] : null;
  const tries = box ? REGROW_TRIES * 3 : REGROW_TRIES;
  for (let i = 0; i < tries; i++) {
    const x = box ? box[0] + Math.floor(Math.random() * (box[2] - box[0] + 1)) : 1 + Math.floor(Math.random() * (world.w - 2));
    const y = box ? box[1] + Math.floor(Math.random() * (box[3] - box[1] + 1)) : 1 + Math.floor(Math.random() * (world.h - 2));
    if (box && world.zoneIndex(x, y) !== z) continue;
    if (!nodeSpotOk(game, kind, x, y)) continue;
    const node = world.addNode(kind, x, y);
    game.broadcastWorld({ t: 'node', node: nodeState(node) });
    return true;
  }
  return false;
}
