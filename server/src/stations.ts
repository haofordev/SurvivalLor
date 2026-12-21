/**
 * Crafting buildings on the server (rework phase 2, 2026-12-21; rules in shared/stations.ts and shared/crafting.ts).
 *
 * - levelNear / craftView: the best level of each of the nine buildings within STATION_RANGE that the player may use (own or a
 *   town member's); nothing in a dungeon. Every craft, smithing job, scroll, upgrade, repair and reforge asks here.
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
  canAfford,
  countItem,
  isCraftStation,
  itemStation,
  removeCost,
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
import { sharedWith } from './buildings';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import { refreshPower, type Player } from './players';
import type { Building } from './world';

type Msg = Record<string, unknown>;

function inRange(p: Player, b: Building): boolean {
  return Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) <= STATION_RANGE;
}

/** Crafting buildings within STATION_RANGE that `p` may use, nearest first (none in a dungeon). */
function stationsNear(game: Game, p: Player): Building[] {
  if (p.dungeon) return [];
  return [...game.world.buildingsNear(p.x, p.y, STATION_RANGE + 1)]
    .filter((b) => isCraftStation(b.type) && inRange(p, b) && sharedWith(game, b, p.key))
    .sort((a, b) => Math.hypot(a.x + 0.5 - p.x, a.y + 0.5 - p.y) - Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y));
}

/** Best usable level per building kind near `p` (0 = none). */
export function levelNear(game: Game, p: Player): (st: CraftStation) => number {
  const best = new Map<string, number>();
  for (const b of stationsNear(game, p)) best.set(b.type, Math.max(best.get(b.type) ?? 0, b.lvl));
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
export function buildingServes(b: Building, at: MadeAt): boolean {
  return stationServes(at, (st) => (st === b.type ? b.lvl : 0));
}

/** The nearest usable building that does a recipe made at `at`. */
export function servingBuilding(game: Game, p: Player, at: MadeAt): Building | undefined {
  return stationsNear(game, p).find((b) => buildingServes(b, at));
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
  for (const b of game.world.byType(need.station)) if (b.lvl >= need.lv && sharedWith(game, b, p.key)) return null;
  const d = STATIONS[need.station];
  return `Cần có ${d.icon} ${d.name}${need.lv > 1 ? ` cấp ${need.lv}` : ''} trước khi dựng ${BUILDINGS[type].name}`;
}

/** C2S stationUpgrade { id }. */
export function handleStationUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (p.dead) return err('Bạn đã gục ngã');
  if (p.dungeon) return err('Không nâng cấp công trình trong hầm ngục');
  const b = typeof m.id === 'string' ? game.world.buildings.get(m.id) : undefined;
  if (!b) return err('Công trình không còn nữa');
  const type = b.type;
  if (!isCraftStation(type)) return err('Công trình này không nâng cấp được');
  const def = STATIONS[type];
  if (!sharedWith(game, b, p.key)) return err('Đây không phải công trình của bạn');
  if (!inRange(p, b)) return err(`Đứng gần ${def.name} hơn để nâng cấp`);
  const to = b.lvl + 1;
  const cost = stationUpgradeCost(type, to) as Cost | null;
  if (!cost) return err(`${def.name} đã đạt cấp tối đa (${def.maxLevel})`);
  const need = stationUpgradeLevel(type, to);
  if (p.level < need) return err(`Cần nhân vật cấp ${need} để nâng ${def.name} lên cấp ${to} (bạn đang cấp ${p.level})`);
  if (!canAfford(p.inv, cost)) return err(`Thiếu nguyên liệu: cần ${costLabel(cost)}`);
  removeCost(p.inv, cost);
  refreshPower(p);
  for (const [item, n] of Object.entries(cost) as [ItemId, number][]) b.paid[item] = (b.paid[item] ?? 0) + n;
  const share = b.maxHp > 0 ? b.hp / b.maxHp : 1;
  b.lvl = stationLevel(type, to);
  b.maxHp = stationMaxHp(type, b.lvl);
  b.hp = Math.max(1, Math.min(b.maxHp, b.maxHp * share));
  game.broadcastBuilding(b);
  game.toast(s, `⬆️ ${def.icon} ${def.name} lên cấp ${b.lvl}: mở ${def.levels[b.lvl - 1]}`);
  log(`${p.name} upgraded ${type} ${b.id} to level ${b.lvl}`);
}
