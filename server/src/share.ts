/**
 * Sharing one building and building together (rework phase 8, rules in shared/party.ts). Every "may this person use it" question of
 * the server goes through canUse; house rights alone (build, move, demolish) stay with buildings.ts sharedWith.
 *
 * - withAccess wraps every change of who may use what (share, party, town, house rights): it tells exactly the viewers whose answer
 *   changed, shows out visitors who may not stay, and closes chests that are no longer theirs to open.
 * - The fund of the next level lives in Building.fund. Everything here checks, takes and gives in one step, so a repeated message or a
 *   lost connection never pays twice.
 */
import {
  BUILDINGS,
  DEFAULT_ACCESS,
  HOUSE_LEVELS,
  HOUSE_MAX_LEVEL,
  ITEMS,
  SHARE_GUESTS_MAX,
  SHARE_MODE_NAME,
  STATIONS,
  STATION_RANGE,
  canAfford,
  countItem,
  fundMissing,
  fundXp,
  houseFloors,
  houseRoom,
  isCraftStation,
  mayUse,
  removeCost,
  stationUpgradeCost,
  type BuildingShare,
  type BuildingType,
  type Cost,
  type ItemId,
  type ShareMode,
} from '../../shared/index';
import { displayName } from './auth';
import { sharedWith } from './buildings';
import { checkChestViewers } from './chests';
import type { Game, Session } from './game';
import { log } from './log';
import { atHouse, houseChanged } from './playerHouse';
import { refreshPower, type Player } from './players';
import { inRangeOf, sameMap } from './rooms';
import { hasKey, isInt, isItemId, itemLabel } from './util';
import type { Building } from './world';
import { giveXp } from './xp';

type Msg = Record<string, unknown>;

/** Buildings somebody can use, so sharing them means something (the house has its own rights). */
export function shareable(type: BuildingType): boolean {
  const d = BUILDINGS[type];
  return type !== 'core' && (isCraftStation(type) || !!d.container || !!d.place || type === 'home_chest' || type === 'bed');
}

/** May `key` use `b` (craft, open, put, take, sleep, cook)? */
export function canUse(game: Game, b: Building, key: string): boolean {
  return mayUse(b.share, b.ownerKey, key, sharedWith(game, b, key, 'use'), game.party.sameParty(b.ownerKey, key));
}

/** canUse, and what the admin may open anywhere. */
export function usableBy(game: Game, b: Building, p: Player): boolean {
  if (canUse(game, b, p.key)) return true;
  const d = BUILDINGS[b.type];
  return p.isAdmin && (b.type === 'core' || b.type === 'home_chest' || !!d.container || !!d.place);
}

/** Something inside the house of `core` was opened to `key`: they may come in. */
export function openInside(game: Game, core: Building, key: string): boolean {
  for (const f of houseFloors(core.lvl)) for (const b of game.world.inRoom(houseRoom(core.id, f))) if (b.share && canUse(game, b, key)) return true;
  return false;
}

// ---------------------------------------------------------------- Changes of access

/**
 * Runs `change`, which changes who may use the buildings of `owners`, and brings everybody up to date.
 */
export function withAccess(game: Game, owners: Iterable<string>, change: () => void): void {
  const keys = new Set(owners);
  const list = [...game.world.buildings.values()].filter((b) => b.type !== 'core' && keys.has(b.ownerKey));
  const viewers = [...game.sessions.values()].filter((s) => s.inWorld && s.player);
  const before = viewers.map((s) => list.map((b) => sameMap(s.player!, b) && usableBy(game, b, s.player!)));
  change();
  viewers.forEach((s, i) =>
    list.forEach((b, j) => {
      if (sameMap(s.player!, b) && usableBy(game, b, s.player!) !== before[i]![j]) game.send(s, { t: 'building', b: game.bState(b, s.player) });
    }),
  );
  for (const key of keys) {
    const core = game.world.coreOf(key);
    if (!core) continue;
    for (const q of game.rooms.peopleIn(core, true)) {
      const qs = game.sessionOf(q.key);
      if (q.isAdmin || sharedWith(game, core, q.key, 'visit')) continue;
      game.rooms.takeOut(q);
      if (qs) game.toast(qs, 'Chủ nhà không cho bạn ở lại');
    }
    game.rooms.pushViews(core, false);
    houseChanged(game, core);
  }
  checkChestViewers(game);
}

/** The owner's view of who may use `b`. */
export function shareView(game: Game, b: Building): (BuildingShare & { names: Record<string, string> }) | undefined {
  if (!b.share) return undefined;
  const names: Record<string, string> = {};
  for (const key of b.share.guests) names[key] = nameOf(game, key);
  return { mode: b.share.mode, guests: [...b.share.guests], names };
}

function nameOf(game: Game, key: string): string {
  const acc = game.accounts?.find(key);
  return game.players.get(key)?.display ?? (acc ? displayName(acc) : key);
}

/** C2S buildingShare {id, mode?, guest?: {name, on}}: the owner's alone. */
export function handleBuildingShare(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  const b = typeof m.id === 'string' ? game.world.buildings.get(m.id) : undefined;
  if (!b) return err('Công trình không còn nữa');
  if (b.ownerKey !== p.key) return err('Chỉ chủ công trình mới chia sẻ được');
  if (!shareable(b.type)) return err('Công trình này không có gì để dùng chung');
  const next: BuildingShare = { mode: b.share?.mode ?? 'house', guests: [...(b.share?.guests ?? [])] };
  if (hasKey(SHARE_MODE_NAME, m.mode)) next.mode = m.mode as ShareMode;
  const g = m.guest as { name?: unknown; on?: unknown } | undefined;
  if (g && typeof g === 'object') {
    const key = typeof g.name === 'string' ? g.name.trim().toLowerCase() : '';
    if (!key || typeof g.on !== 'boolean') return;
    if (!g.on) next.guests = next.guests.filter((k) => k !== key);
    else if (!next.guests.includes(key)) {
      if (key === p.key) return err('Đây là công trình của bạn');
      if (!game.accounts.find(key)) return err(`Không có tài khoản "${String(g.name).trim().slice(0, 20)}"`);
      if (next.guests.length >= SHARE_GUESTS_MAX) return err(`Tối đa ${SHARE_GUESTS_MAX} khách`);
      next.guests.push(key);
    }
  }
  const share = next.mode === 'house' && !next.guests.length ? undefined : next;
  if (JSON.stringify(share) === JSON.stringify(b.share)) return;
  withAccess(game, [p.key], () => {
    if (share) b.share = share;
    else delete b.share;
  });
  if (sameMap(p, b)) game.send(s, { t: 'building', b: game.bState(b, p) });
}

/** An account or character is gone: no guest list keeps its key (house rights too). */
export function forgetGuest(game: Game, key: string): void {
  const touched = new Set<string>();
  for (const b of game.world.buildings.values()) if (b.share?.guests.includes(key) || (b.access && Object.hasOwn(b.access.guests, key))) touched.add(b.ownerKey);
  if (!touched.size) return;
  withAccess(game, touched, () => {
    for (const b of game.world.buildings.values()) {
      if (b.share?.guests.includes(key)) {
        b.share.guests = b.share.guests.filter((k) => k !== key);
        if (b.share.mode === 'house' && !b.share.guests.length) delete b.share;
      }
      if (b.access && Object.hasOwn(b.access.guests, key)) {
        const guests = { ...b.access.guests };
        delete guests[key];
        b.access = { ...DEFAULT_ACCESS, ...b.access, guests };
      }
    }
  });
}

// ---------------------------------------------------------------- Fund of the next level

/** Price of the next level of a house or crafting building; null = none. */
export function nextCost(b: Building): Cost | null {
  if (b.type === 'core') return b.lvl < HOUSE_MAX_LEVEL ? HOUSE_LEVELS[b.lvl + 1]!.cost : null;
  return isCraftStation(b.type) ? (stationUpgradeCost(b.type, b.lvl + 1) as Cost | null) : null;
}

/**
 * Pays `cost` for the next level of `b`: the fund first, the rest from the bag. Returns null when paid, else what the bag still
 * lacks to have (nothing is taken then).
 */
export function payWithFund(p: Player, b: Building, cost: Cost): Cost | null {
  const rest = fundMissing(cost, b.fund);
  if (!canAfford(p.inv, rest)) return rest;
  removeCost(p.inv, rest);
  if (b.fund) {
    const left = fundMissing(b.fund, cost);
    if (Object.keys(left).length) b.fund = left;
    else delete b.fund;
  }
  refreshPower(p);
  return null;
}

/** C2S fundGive {id, item, qty}. */
export function handleFundGive(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (p.dead) return err('Bạn đã gục ngã');
  const b = typeof m.id === 'string' ? game.world.buildings.get(m.id) : undefined;
  if (!b) return err('Công trình không còn nữa');
  if (!isItemId(m.item) || !isInt(m.qty) || m.qty <= 0) return;
  const item: ItemId = m.item;
  const cost = nextCost(b);
  const house = b.type === 'core';
  const name = house ? 'nhà' : isCraftStation(b.type) ? STATIONS[b.type].name : BUILDINGS[b.type].name;
  if (!cost) return err(house || isCraftStation(b.type) ? `${house ? 'Nhà' : name} đã đạt cấp tối đa` : 'Công trình này không nâng cấp được');
  if (!usableBy(game, b, p)) return err('Bạn không có quyền dùng công trình này');
  if (house ? !atHouse(game, p, b) : !inRangeOf(p, b, STATION_RANGE)) return err(house ? 'Đứng ở cửa nhà hoặc trong nhà để góp' : `Đứng gần ${name} hơn để góp`);
  const need = fundMissing(cost, b.fund)[item] ?? 0;
  if (need <= 0) return err(cost[item] ? `Đã đủ ${ITEMS[item].name}` : `Không cần ${ITEMS[item].name}`);
  const n = Math.min(m.qty, need, countItem(p.inv, item));
  if (n <= 0) return err(`Bạn không có ${ITEMS[item].name}`);
  removeCost(p.inv, { [item]: n });
  b.fund = { ...b.fund, [item]: (b.fund?.[item] ?? 0) + n };
  refreshPower(p);
  const own = b.ownerKey === p.key;
  game.toast(s, `🤝 Góp ${itemLabel(item, n)} vào quỹ nâng cấp ${name}`);
  if (!own) {
    if (item !== 'coin') giveXp(game, p, fundXp(n));
    const os = game.sessionOf(b.ownerKey);
    if (os) game.toast(os, `🤝 ${p.display} góp ${itemLabel(item, n)} để nâng cấp ${name} của bạn`);
  }
  log(`${p.name} gave ${n} ${item} to the fund of ${b.type} ${b.id} of ${b.owner}`);
  fundChanged(game, b);
}

/** The fund of `b` to whoever may see it. */
export function fundChanged(game: Game, b: Building): void {
  if (b.type !== 'core') return game.broadcastBuilding(b);
  game.rooms.pushViews(b, false);
  houseChanged(game, b);
}
