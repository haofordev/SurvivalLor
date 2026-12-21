/**
 * Build mode (2026-12-18, shared/build.ts): players build walls, doors, floors, torches, stations, chests, beds,
 * spikes and towers (C2S build, BUILD_MENU) anywhere allowed, demolish their own (C2S demolish, DEMOLISH_REFUND of
 * what was paid) and repair damaged ones (C2S buildRepair). Survival structures (C2S place, structures.ts) follow the
 * same placement rules (placementError). Night raiders break buildings (monsters.ts, combat.ts damageBuilding).
 */
import {
  BUILDINGS,
  BUILD_LIMIT,
  BUILD_MENU,
  BUILD_RANGE,
  DEMOLISH_REFUND,
  ITEMS,
  NO_BUILD_NEAR_ENTRANCE,
  REPAIR_COST_FRACTION,
  REPAIR_RANGE,
  STATION_RANGE,
  STATION_RANK,
  XP_REWARDS,
  addItem,
  adjustedBuildCost,
  blockingClaim,
  buildRestriction,
  canAfford,
  canPlaceOnTile,
  inClaim,
  removeCost,
  repairCost,
  type BuildingType,
  type ClaimCore,
  type Cost,
  type ItemId,
  type StationType,
} from '../../shared/index';
import { noteWallDown } from './alerts';
import { buildSpotsOf } from './buildSpots';
import { closeChestViewers } from './chests';
import { classRepairBonus } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import { tileHasEntity, type Player } from './players';
import { hasKey, isInt } from './util';
import type { Building } from './world';
import { giveXp } from './xp';

type Msg = Record<string, unknown>;

/** No building within this many tiles of the world boss lair tile. */
export const BOSS_LAIR_NO_BUILD = 6;
/** NPCs and lore notes keep this tile radius free of buildings (their tile and the 8 around it). */
const ENTITY_NO_BUILD = 1;
/** XP for a repair: 1 per this much HP restored. */
export const REPAIR_HP_PER_XP = 20;

/** Every core as a claim, with the owner's current town id. */
export function claimCores(game: Game): ClaimCore[] {
  const out: ClaimCore[] = [];
  for (const b of game.world.byType('core')) out.push({ x: b.x, y: b.y, owner: b.owner, town: game.towns.townIdOf(b.ownerKey) });
  return out;
}

/** `b` belongs to `key` or to a member of `key`'s town. */
export function sharedWith(game: Game, b: Building, key: string): boolean {
  if (b.ownerKey === key) return true;
  const town = game.towns.townOf(key);
  return !!town && town.members.includes(b.ownerKey);
}

/** Own buildings except the core (BUILD_LIMIT, SelfState.built). */
export function builtCount(game: Game, key: string): number {
  return Math.max(0, game.world.buildingCount(key) - (game.world.coreOf(key) ? 1 : 0));
}

/** A real station of this kind within STATION_RANGE (any owner). Crafting needs one: there is no "home counts". */
export function stationNear(game: Game, p: Player, station: StationType): boolean {
  if (p.dungeon) return false;
  return !!stationBuildingNear(game, p, station);
}

/** Building type `t` does the job of `station`: the same one, or a better smithing station (STATION_RANK, 2026-12-21). */
function servesAs(t: StationType | undefined, station: StationType): boolean {
  if (!t || t === station) return t === station;
  return hasKey(STATION_RANK, t) && hasKey(STATION_RANK, station) && STATION_RANK[t] >= STATION_RANK[station];
}

/** The nearest building giving `station` within STATION_RANGE, optionally only own / town ones. */
export function stationBuildingNear(game: Game, p: Player, station: StationType, ownOnly = false): Building | undefined {
  const range = STATION_RANGE;
  let best: Building | undefined;
  let bestD = Infinity;
  for (const b of game.world.buildingsNear(p.x, p.y, range + 1)) {
    if (!servesAs(BUILDINGS[b.type].station, station)) continue;
    if (ownOnly && !sharedWith(game, b, p.key)) continue;
    const d = Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y);
    if (d <= range && d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/** Item / gear upgrades: near an own / town workbench, or a smith NPC (atlas, npcs.ts). */
export function canUpgradeHere(game: Game, p: Player): boolean {
  if (p.dungeon) return false;
  if (stationBuildingNear(game, p, 'workbench', true)) return true;
  const npcs = (game as unknown as { npcs?: { nearSmith?(p: Player): boolean } }).npcs;
  return !!npcs?.nearSmith?.(p);
}

/** Atlas no-build circles (locations, lair entrances, gates), when the world has an atlas. */
function noBuildCircles(game: Game): { x: number; y: number; r: number }[] {
  const atlas = (game.world as unknown as { atlas?: { noBuild?: { x: number; y: number; r: number }[] } }).atlas;
  return atlas?.noBuild ?? [];
}

/** Atlas NPC and note positions (tiles), when the world has an atlas. */
function atlasEntities(game: Game): { x: number; y: number }[] {
  const atlas = (game.world as unknown as { atlas?: { npcs?: { x: number; y: number }[]; notes?: { x: number; y: number }[] } }).atlas;
  return [...(atlas?.npcs ?? []), ...(atlas?.notes ?? [])];
}

/**
 * Why `p` may not put a `type` building on tile (x, y), or null when allowed (shared by build and place).
 * Range, terrain, nothing on the tile (node, building, player, monster, chest, NPC, note), claims (own / town only),
 * atlas no-build circles, dungeon gates, the boss lair, BUILD_LIMIT. The admin skips claims and the limit.
 */
export function placementError(game: Game, p: Player, type: BuildingType, x: number, y: number, isAdmin = false): string | null {
  const world = game.world;
  if (p.dead) return 'Bạn đã gục ngã';
  if (p.dungeon) return 'Không xây được trong hầm ngục';
  if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > BUILD_RANGE) return 'Quá xa để xây';
  // Roads, bridges, fords, passes, settlements, NPCs, lair entrances, notes, chest spots, sealing a route (agent W, shared/buildRules.ts).
  const rule = buildRestriction(world, x, y, buildSpotsOf(game), !!BUILDINGS[type].blocksPlayer);
  if (rule) return rule;
  if (!canPlaceOnTile(world, x, y)) return 'Không xây được ở đây';
  if (tileHasEntity(game, x, y, true, true)) return 'Có người hoặc quái vật đang đứng ở đó';
  if (game.treasures.occupies(x, y)) return 'Không xây được ở đây';
  for (const e of atlasEntities(game)) {
    if (Math.abs(Math.floor(e.x) - x) <= ENTITY_NO_BUILD && Math.abs(Math.floor(e.y) - y) <= ENTITY_NO_BUILD) return 'Không xây được sát người hay vật ở đây';
  }
  if (!isAdmin) {
    const claim = blockingClaim(claimCores(game), x, y, p.name, game.towns.townIdOf(p.key));
    if (claim) return `Đất này thuộc nhà của ${game.players.get(claim.owner.toLowerCase())?.display ?? claim.owner}`;
  }
  const cx = x + 0.5;
  const cy = y + 0.5;
  for (const c of noBuildCircles(game)) if (Math.hypot(cx - c.x, cy - c.y) <= c.r) return 'Không xây được trong khu vực này';
  for (const lm of game.dungeons.landmarks()) {
    if (Math.hypot(cx - (lm.x + 0.5), cy - (lm.y + 0.5)) <= NO_BUILD_NEAR_ENTRANCE) return 'Không xây được sát cổng hầm ngục';
  }
  if (Math.hypot(x - world.lair.x, y - world.lair.y) <= BOSS_LAIR_NO_BUILD) return 'Không xây được ở hang boss';
  if (!isAdmin && builtCount(game, p.key) >= BUILD_LIMIT) return `Bạn đã xây tối đa ${BUILD_LIMIT} công trình: phá bớt để xây tiếp`;
  return null;
}

function costText(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, qty]) => `${qty} ${ITEMS[item].icon}`).join(' ');
}

/** C2S build {type, x, y}: a BUILD_MENU building, paid with adjustedBuildCost (carpenter). */
export function handleBuild(game: Game, s: Session, p: Player, m: Msg): Building | null {
  const { type, x, y } = m;
  if (!hasKey(BUILDINGS, type) || !isInt(x) || !isInt(y)) return null;
  if (!BUILD_MENU.includes(type)) {
    game.toast(s, 'Không xây được công trình này', 'error');
    return null;
  }
  const err = placementError(game, p, type, x, y, s.isAdmin);
  if (err) {
    game.toast(s, err, 'error');
    return null;
  }
  const def = BUILDINGS[type];
  // The forges (smithing.ts SMITH_STATIONS) need a blacksmith level; everyone in the town may use them then.
  if (def.smith && p.smith.level < def.smith) {
    game.toast(s, `Cần cấp thợ rèn ${def.smith} để xây ${def.name} (bạn đang cấp ${p.smith.level})`, 'error');
    return null;
  }
  const cost = adjustedBuildCost(def.cost, p.eff);
  if (!canAfford(p.inv, cost)) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costText(cost)}`, 'error');
    return null;
  }
  removeCost(p.inv, cost);
  const b = game.world.addBuilding(type, x, y, p.name, { paid: cost });
  game.broadcastBuilding(b);
  if (XP_REWARDS.build > 0) giveXp(game, p, XP_REWARDS.build);
  game.story.check(p);
  return b;
}

/**
 * C2S demolish {id}: an own building, or a town member's inside the own claim; DEMOLISH_REFUND of what was paid
 * comes back. Containers and working structures must be empty. Survival-only structures are picked up instead
 * (C2S struct pickup gives everything back). The core is never demolished. The admin removes any non-core building.
 */
export function handleDemolish(game: Game, s: Session, p: Player, m: Msg): void {
  if (typeof m.id !== 'string') return;
  const b = game.world.buildings.get(m.id);
  if (!b) return;
  const def = BUILDINGS[b.type];
  if (b.type === 'core') {
    game.toast(s, 'Không phá được Lõi nhà', 'error');
    return;
  }
  if (!s.isAdmin) {
    if (p.dead) return;
    if (b.ownerKey !== p.key) {
      const core = game.world.coreOf(p.key);
      const inOwnClaim = !!core && inClaim({ x: core.x, y: core.y, owner: core.owner }, b.x, b.y);
      if (!sharedWith(game, b, p.key) || !inOwnClaim) {
        game.toast(s, 'Đây không phải công trình của bạn', 'error');
        return;
      }
    }
    if (Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > BUILD_RANGE) {
      game.toast(s, 'Quá xa để phá dỡ', 'error');
      return;
    }
    if (def.place && !BUILD_MENU.includes(b.type)) {
      game.toast(s, 'Thu lại công trình này trong bảng của nó (E): được trả đủ nguyên liệu', 'error');
      return;
    }
  }
  if (b.slots?.some(Boolean) || b.proc?.in || b.proc?.out || b.proc?.crop) {
    game.toast(s, 'Lấy hết đồ bên trong ra trước khi phá', 'error');
    return;
  }
  let lost = false;
  const back: string[] = [];
  if (!s.isAdmin || b.ownerKey === p.key) {
    for (const [item, qty] of Object.entries(b.paid) as [ItemId, number][]) {
      const refund = Math.floor(qty * DEMOLISH_REFUND);
      if (refund <= 0) continue;
      const left = addItem(p.inv, item, refund);
      if (left > 0) lost = true;
      if (refund - left > 0) back.push(`${refund - left} ${ITEMS[item].icon}`);
    }
  }
  removeBuilding(game, b, 'demolish');
  if (s.isAdmin && b.ownerKey !== p.key) log(`Admin ${s.name} removed ${b.type} ${b.id} at ${b.x},${b.y}`);
  game.toast(s, `Đã phá ${def.name}${back.length ? `: +${back.join(' ')}` : ''}`);
  if (lost) game.toast(s, 'Túi đồ đã đầy, một phần vật liệu bị mất', 'error');
}

/** Damaged own / town buildings (not the core) within REPAIR_RANGE, most damaged first. */
function repairable(game: Game, p: Player): Building[] {
  const list: Building[] = [];
  for (const b of game.world.buildingsNear(p.x, p.y, REPAIR_RANGE + 1)) {
    if (b.type === 'core' || b.hp >= b.maxHp || !sharedWith(game, b, p.key)) continue;
    if (Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > REPAIR_RANGE) continue;
    list.push(b);
  }
  return list.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
}

/** Repair cost of `hp` points of `b` for `p` (talent architect; the engineer class repairs at 1 / (1 + bonus)). */
export function repairCostFor(p: Player, b: Building, hp: number): Cost {
  const bonus = classRepairBonus(p);
  const eff = bonus > 0 ? { ...p.eff, repairCostMult: p.eff.repairCostMult / (1 + bonus) } : p.eff;
  return repairCost(BUILDINGS[b.type].cost, hp, b.maxHp, eff, REPAIR_COST_FRACTION);
}

/**
 * C2S buildRepair {id?}: repair building `id` (own / town, within REPAIR_RANGE), or without id the most damaged one in
 * range (key R). Pays repairCostFor the HP restored; short of materials it restores as much as they pay for.
 */
export function handleBuildRepair(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || p.dungeon) return;
  let b: Building | undefined;
  if (typeof m.id === 'string') {
    b = game.world.buildings.get(m.id);
    if (!b || b.type === 'core') return;
    if (!sharedWith(game, b, p.key)) {
      game.toast(s, 'Đây không phải công trình của bạn', 'error');
      return;
    }
    if (Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > REPAIR_RANGE) {
      game.toast(s, 'Đứng gần hơn để sửa', 'error');
      return;
    }
    if (b.hp >= b.maxHp) {
      game.toast(s, 'Công trình còn nguyên vẹn', 'error');
      return;
    }
  } else {
    b = repairable(game, p)[0];
    if (!b) {
      game.toast(s, 'Không có công trình hư hỏng ở gần', 'error');
      return;
    }
  }
  const missing = Math.ceil(b.maxHp - b.hp);
  let lo = 0;
  let hi = missing;
  // Largest HP the bag pays for (the cost grows with the HP).
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (canAfford(p.inv, repairCostFor(p, b, mid))) lo = mid;
    else hi = mid - 1;
  }
  if (lo <= 0) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costText(repairCostFor(p, b, Math.min(missing, 1)))}`, 'error');
    return;
  }
  const cost = repairCostFor(p, b, lo);
  removeCost(p.inv, cost);
  b.hp = Math.min(b.maxHp, b.hp + lo);
  game.broadcastBuilding(b);
  game.sendNear(b.x + 0.5, b.y + 0.5, { t: 'fx', kind: 'heal', x: b.x + 0.5, y: b.y + 0.5, amount: lo });
  const xp = Math.floor(lo / REPAIR_HP_PER_XP);
  if (xp > 0) giveXp(game, p, xp);
  game.story.onRepair(p);
}

/**
 * Removes a building with all side effects (broadcast, chest viewers). `destroyed` (raiders): the owner gets the
 * wall_down alert; the contents are lost. The core is never removed.
 */
export function removeBuilding(game: Game, b: Building, cause: 'demolish' | 'destroyed' | 'admin' = 'admin'): void {
  if (b.type === 'core' || !game.world.removeBuilding(b)) return;
  game.broadcastWorld({ t: 'buildingGone', id: b.id });
  if (b.slots) closeChestViewers(game, b.id);
  if (cause === 'destroyed') {
    noteWallDown(game, b.ownerKey);
    log(`${b.owner}'s ${b.type} at ${b.x},${b.y} was destroyed (day ${game.world.day})`);
  }
}
