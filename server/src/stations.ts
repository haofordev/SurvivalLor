/**
 * Crafting buildings on the server (rework phase 2, 2026-12-21; rules in shared/stations.ts and shared/crafting.ts).
 *
 * - levelNear / craftView: the best level of each of the nine buildings within STATION_RANGE that the player may use (own, or
 *   shared with them: share.ts canUse); nothing in a dungeon, in a room its own furniture. Every craft, smithing job, scroll, upgrade, repair and reforge asks here.
 *   A rented NPC workshop (social.ts workshopNear) counts like a building of its level.
 * - canWorkOn: where an existing item is upgraded, repaired and reforged (crafting.ts itemStation, or a smith NPC).
 * - handleStationUpgrade (C2S stationUpgrade): one level, in place, all or nothing. What was paid joins Building.paid, so
 *   demolishing gives DEMOLISH_REFUND of it back.
 * - needsError: BuildingDef.needs (a building that must stand somewhere before another can be placed).
 */
import {
  BUILDINGS,
  ITEMS,
  STATIONS,
  STATION_RANGE,
  countItem,
  isCraftStation,
  itemStation,
  stationLevel,
  stationMaxHp,
  stationNeedText,
  stationServes,
  stationUpgradeCost,
  stationUpgradeLevel,
  type BuildingType,
  type Cost,
  type CraftStation,
  type CraftView,
  type ItemId,
  type MadeAt,
  type SmithBlock,
} from '../../shared/index';
import { noteNoStation } from './alerts';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import type { Player } from './players';
import { buildingDist, inRangeOf, sameMap } from './rooms';
import { canUse, payWithFund } from './share';
import type { Building } from './world';

type Msg = Record<string, unknown>;

/** Crafting buildings within STATION_RANGE that `p` may use, nearest first (none in a dungeon). */
function stationsNear(game: Game, p: Player): Building[] {
  return game.rooms
    .buildingsAround(p, STATION_RANGE)
    .filter((b) => isCraftStation(b.type) && canUse(game, b, p.key))
    .sort((a, b) => buildingDist(a, p.x, p.y) - buildingDist(b, p.x, p.y));
}

/** Best usable level per building kind near `p` (0 = none). */
export function levelNear(game: Game, p: Player): (st: CraftStation) => number {
  const best = new Map<string, number>();
  for (const b of stationsNear(game, p)) best.set(b.type, Math.max(best.get(b.type) ?? 0, b.lvl));
  const w = game.social.workshopNear(p);
  if (w) best.set(w.station, Math.max(best.get(w.station) ?? 0, w.level));
  // Field Alchemy (blessings.ts): the player's best own alchemy lab, anywhere.
  if (game.gods.bless.works(p, 'field_alchemy')) best.set('alchemy_lab', Math.max(best.get('alchemy_lab') ?? 0, game.gods.bless.alchemyLevel(p)));
  return (st) => best.get(st) ?? 0;
}

/** Everything the shared requirement checks (instantBlock, smithBlock, refineBlock) read about `p` here and now. */
export function craftView(game: Game, p: Player): CraftView {
  return {
    char: p.level,
    smith: p.smith.level,
    plans: p.plans,
    blueprints: new Set(p.surv.blueprints),
    level: levelNear(game, p),
    count: (item) => countItem(p.inv, item as ItemId),
  };
}

/** This one building does a recipe made at `at`. */
function buildingServes(b: Building, at: MadeAt): boolean {
  return stationServes(at, (st) => (st === b.type ? b.lvl : 0));
}

/** Prefix of a SmithJob.station that is a rented NPC workshop (then the NPC id). */
const NPC_STATION = 'npc:';

function workshopServes(game: Game, p: Player, at: MadeAt, npc?: string): string | undefined {
  const w = game.social.workshopNear(p);
  return w && (!npc || w.npc === npc) && stationServes(at, (st) => (st === w.station ? w.level : 0)) ? NPC_STATION + w.npc : undefined;
}

/** Where a recipe made at `at` is worked on: the nearest usable building, else the rented workshop (SmithJob.station). */
export function servingStation(game: Game, p: Player, at: MadeAt): string | undefined {
  return stationsNear(game, p).find((b) => buildingServes(b, at))?.id ?? workshopServes(game, p, at);
}

/** A job started at `station` can still go on there (`at` missing: the recipe is gone, only the place counts). */
export function stationHolds(game: Game, p: Player, station: string, at?: MadeAt): boolean {
  if (station.startsWith(NPC_STATION)) return !at || !!workshopServes(game, p, at, station.slice(NPC_STATION.length));
  const b = game.world.buildings.get(station);
  return !!b && sameMap(p, b) && canUse(game, b, p.key) && (!at || buildingServes(b, at));
}

export const itemName = (item: string): string => ITEMS[item as ItemId]?.name ?? item;

/** Missing requirements → one error toast (and the no_station HUD alert). True = refused. */
export function refuseBlocks(game: Game, s: Session, p: Player, list: SmithBlock[]): boolean {
  if (!list.length) return false;
  if (list.some((b) => b.kind === 'station')) noteNoStation(game, p);
  game.toast(s, list.map((b) => b.text).join(' · '), 'error');
  return true;
}

/** An own / town building near `p` where `item` is upgraded and repaired (crafting.ts itemStation). */
export function atItemStation(game: Game, p: Player, item: ItemId): boolean {
  return stationServes(itemStation(item), levelNear(game, p));
}

/**
 * Upgrading (+1..+5) and reforging `item` here: the building that makes it, or a smith NPC at work; reforging also at any
 * enchanting table. Toasts what is missing.
 */
export function canWorkOn(game: Game, s: Session, p: Player, item: ItemId, reforge = false): boolean {
  if (atItemStation(game, p, item) || (reforge && levelNear(game, p)('enchant_table') >= 1) || game.npcs.nearSmith(p)) return true;
  const closed = game.npcs.smithClosed(p);
  if (closed) {
    game.toast(s, closed, 'error');
    return false;
  }
  noteNoStation(game, p);
  const table = reforge && itemStation(item).station !== 'enchant_table' ? `, ${STATIONS.enchant_table.name}` : '';
  game.toast(s, `${stationNeedText(itemStation(item))}${table} hoặc thợ rèn trong làng để ${reforge ? 'rèn lại' : 'nâng cấp'} món này`, 'error');
  return false;
}

/** BuildingDef.needs: why `p` may not place `type` yet (no own / town building of that kind and level standing), or null. */
export function needsError(game: Game, p: Player, type: BuildingType): string | null {
  const need = BUILDINGS[type].needs;
  if (!need) return null;
  for (const b of game.world.byType(need.station)) if (b.lvl >= need.lv && canUse(game, b, p.key)) return null;
  const d = STATIONS[need.station];
  return `Cần có ${d.icon} ${d.name}${need.lv > 1 ? ` cấp ${need.lv}` : ''} trước khi dựng ${BUILDINGS[type].name}`;
}

/** C2S stationUpgrade { id }. */
export function handleStationUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (p.dead) return err('Bạn đã gục ngã');
  const b = typeof m.id === 'string' ? game.world.buildings.get(m.id) : undefined;
  if (!b) return err('Công trình không còn nữa');
  const type = b.type;
  if (!isCraftStation(type)) return err('Công trình này không nâng cấp được');
  const def = STATIONS[type];
  if (!canUse(game, b, p.key)) return err('Đây không phải công trình của bạn');
  if (!inRangeOf(p, b, STATION_RANGE)) return err(`Đứng gần ${def.name} hơn để nâng cấp`);
  const to = b.lvl + 1;
  const cost = stationUpgradeCost(type, to) as Cost | null;
  if (!cost) return err(`${def.name} đã đạt cấp tối đa (${def.maxLevel})`);
  const need = stationUpgradeLevel(type, to);
  if (p.level < need) return err(`Cần nhân vật cấp ${need} để nâng ${def.name} lên cấp ${to} (bạn đang cấp ${p.level})`);
  const missing = payWithFund(p, b, cost);
  if (missing) return err(`Thiếu nguyên liệu: cần ${b.fund ? 'thêm ' : ''}${costLabel(missing)}`);
  for (const [item, n] of Object.entries(cost) as [ItemId, number][]) b.paid[item] = (b.paid[item] ?? 0) + n;
  const share = b.maxHp > 0 ? b.hp / b.maxHp : 1;
  b.lvl = stationLevel(type, to);
  b.maxHp = stationMaxHp(type, b.lvl);
  b.hp = Math.max(1, Math.min(b.maxHp, b.maxHp * share));
  game.broadcastBuilding(b);
  game.toast(s, `⬆️ ${def.icon} ${def.name} lên cấp ${b.lvl}: mở ${def.levels[b.lvl - 1]}`);
  log(`${p.name} upgraded ${type} ${b.id} to level ${b.lvl}`);
}
