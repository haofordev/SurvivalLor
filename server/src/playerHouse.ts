/**
 * The player house (rules in shared/interiors.ts): levels, repairs, access, moving furniture, and raiders breaking in.
 * Rooms, doors and stairs: rooms.ts. The house itself is the owner's `core` building (houses.ts).
 *
 * - Upgrading and access are the owner's alone; repairing is for anyone with 'use'. Everything is checked here, paid and done in
 *   one step, so a double click or a lost connection never pays twice or loses an object.
 * - Raiders (monsters.ts hitBuilding) hit the house down to 1 hp at most. At HOUSE_BREACH of its hp a raider goes in when a living
 *   player is on any floor (raiderAtHouse), else it leaves. Inside it hunts people on the ground floor and leaves at dawn, when
 *   nobody is left, or after BREACH_STAY_SEC (updateBreaches).
 */
import {
  BREACH_MAX_INSIDE,
  BREACH_STAY_SEC,
  DEFAULT_ACCESS,
  DOOR_RANGE,
  HOUSE_BREACH,
  HOUSE_GUESTS_MAX,
  HOUSE_LEVELS,
  HOUSE_MAX_LEVEL,
  HOUSE_REPAIR,
  HOUSE_ROOM_H,
  HOUSE_ROOM_W,
  HOUSE_STARTER,
  ITEMS,
  PLAYER_RADIUS,
  circleHitsTile,
  furnitureBlocks,
  furnitureTiles,
  houseApron,
  houseFloors,
  houseRoom,
  isNight,
  parseRoom,
  removeCost,
  canAfford,
  roomPlacementError,
  type BuildingType,
  type Cost,
  type HouseAccess,
  type HouseRight,
  type HouseState,
  type ItemId,
  type Slot,
} from '../../shared/index';
import { displayName } from './auth';
import { REPAIR_HP_PER_XP, sharedWith } from './buildings';
import { classRepairMult } from './classes';
import { featAdd } from './feats';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log, warn } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import { payWithFund, withAccess } from './share';
import { addSlot, isInt, sanitizeSlots } from './util';
import { sanitizeProc, type Building, type BuildingSave, type World } from './world';
import { giveXp } from './xp';

type Msg = Record<string, unknown>;

// ---------------------------------------------------------------- State for the owner

export function isBreached(core: Building): boolean {
  return core.hp <= core.maxHp * HOUSE_BREACH;
}

export function houseState(game: Game, core: Building): HouseState {
  const access = core.access ?? DEFAULT_ACCESS;
  const names: Record<string, string> = {};
  for (const key of Object.keys(access.guests)) {
    const acc = game.accounts?.find(key);
    names[key] = game.players.get(key)?.display ?? (acc ? displayName(acc) : key);
  }
  return {
    core: core.id,
    level: core.lvl,
    hp: Math.ceil(core.hp),
    maxHp: core.maxHp,
    breached: isBreached(core),
    access: { visit: access.visit, town: access.town, guests: { ...access.guests } },
    names,
    inside: game.rooms.peopleIn(core).map((p) => p.display),
    ...(core.fund ? { fund: core.fund } : {}),
  };
}

/** S2C house to one session (null = no house). */
export function sendHouse(game: Game, s: Session, p: Player): void {
  const core = game.world.coreOf(p.key);
  game.send(s, { t: 'house', h: core ? houseState(game, core) : null });
}

/** hp, level, access or visitors changed: the house to everybody outdoors, its state to the owner. */
export function houseChanged(game: Game, core: Building): void {
  if (!game.world.buildings.has(core.id)) return;
  game.broadcastBuilding(core);
  const s = game.sessionOf(core.ownerKey);
  if (s?.inWorld && s.player) sendHouse(game, s, s.player);
}

// ---------------------------------------------------------------- Furniture

/** A player or monster in the way of furniture that blocks. */
export function furnitureInTheWay(game: Game, roomId: string, type: BuildingType, x: number, y: number, rot: number): boolean {
  if (!furnitureBlocks(type)) return false;
  const zone = game.rooms.get(roomId)?.zone;
  const tiles = furnitureTiles({ type, x, y, rot });
  const hit = (e: { x: number; y: number }, r: number) => tiles.some((t) => circleHitsTile(e.x, e.y, r, t.x, t.y));
  if (game.rooms.playersIn(roomId).some((q) => hit(q, PLAYER_RADIUS))) return true;
  return !!zone && [...(game.dungeons.monstersOf(zone)?.values() ?? [])].some((m) => hit(m, 0.4));
}

/** C2S furnMove {id, x, y, rot}: position and rotation only; contents, level and progress stay. */
export function handleFurnMove(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  const info = game.rooms.roomOf(p);
  if (p.dead || !info?.core || typeof m.id !== 'string' || !isInt(m.x) || !isInt(m.y) || !isInt(m.rot)) return;
  const b = game.world.buildings.get(m.id);
  if (!b || b.room !== info.id) return err('Món này không ở trong phòng');
  if (!s.isAdmin && !sharedWith(game, info.core, p.key, 'build')) return err('Bạn không có quyền sắp xếp nhà này');
  const rot = m.rot & 3;
  if (b.x === m.x && b.y === m.y && (b.rot ?? 0) === rot) return;
  const why = roomPlacementError(info.core.lvl, info.floor ?? 0, game.rooms.furniture(info.id), b.type, m.x, m.y, rot, b.id);
  if (why) return err(why);
  if (furnitureInTheWay(game, info.id, b.type, m.x, m.y, rot)) return err('Có người đang đứng ở đó');
  game.world.moveFurniture(b, m.x, m.y, rot);
  game.broadcastBuilding(b);
}

/** First place in the house where `type` fits, or null. */
function freePlace(world: World, core: Building, type: BuildingType): { room: string; x: number; y: number; rot: number } | null {
  for (const floor of houseFloors(core.lvl)) {
    const room = houseRoom(core.id, floor);
    const objs = [...world.inRoom(room)];
    for (let rot = 0; rot < 2; rot++) {
      for (let y = 0; y < HOUSE_ROOM_H; y++) for (let x = 0; x < HOUSE_ROOM_W; x++) if (!roomPlacementError(core.lvl, floor, objs, type, x, y, rot)) return { room, x, y, rot };
    }
  }
  return null;
}

/** The free pieces of a new house; later only the home chest is put back when it is missing. */
export function furnishHouse(world: World, core: Building, fresh: boolean): Building[] {
  const room = houseRoom(core.id, 0);
  const out: Building[] = [];
  for (const st of HOUSE_STARTER) {
    if (st.type !== 'home_chest' && !fresh) continue;
    if ([...world.byType(st.type)].some((b) => parseRoomCore(b) === core.id)) continue;
    const at = roomPlacementError(core.lvl, 0, world.inRoom(room), st.type, st.x, st.y, st.rot) ? freePlace(world, core, st.type) : { room, x: st.x, y: st.y, rot: st.rot };
    if (at) out.push(world.addBuilding(st.type, at.x, at.y, core.owner, { room: at.room, rot: at.rot, paid: {} }));
  }
  return out;
}

export function parseRoomCore(b: Building): string | undefined {
  const r = b.room ? parseRoom(b.room) : null;
  return r?.kind === 'house' ? r.core : undefined;
}

/**
 * After loading: furniture that does not fit its floor any more, and every saved building that could not be put back
 * (World.lost), goes to the owner: contents and what was paid into the home chest, then the bag, the rest is held (Player.owed).
 */
export function recoverLost(world: World, players: Map<string, Player>): number {
  const lost: Partial<BuildingSave>[] = world.lost.splice(0);
  const owners = new Map([...world.byType('core')].map((c) => [c.id, c]));
  const seen = new Map<string, Building[]>();
  for (const b of [...world.buildings.values()]) {
    if (!b.room) continue;
    const r = parseRoom(b.room);
    const core = r?.kind === 'house' ? owners.get(r.core) : undefined;
    const list = seen.get(b.room) ?? [];
    const why = !core || r?.kind !== 'house' ? 'no such house' : b.type === 'core' ? 'not furniture' : roomPlacementError(core.lvl, r.floor, list, b.type, b.x, b.y, b.rot ?? 0);
    // A wall piece whose wall opened up in a later level stays where it is.
    if (!why || (core && (b.type === 'painting' || b.type === 'trophy'))) {
      list.push(b);
      seen.set(b.room, list);
      continue;
    }
    world.removeBuilding(b);
    lost.push(b);
  }
  for (const core of owners.values()) furnishHouse(world, core, false);
  for (const b of lost) {
    const key = String(b.owner ?? '').toLowerCase();
    const items: Slot[] = [];
    for (const [item, qty] of [...Object.entries(b.paid ?? {}), ...Object.entries(b.fund ?? {})] as [ItemId, number][]) if (ITEMS[item] && qty > 0) items.push({ item, qty });
    const pr = sanitizeProc(b.proc);
    if (pr?.in) items.push({ ...pr.in });
    if (pr?.out) items.push({ ...pr.out });
    if (pr?.crop) items.push({ item: pr.crop, qty: 1 });
    for (const st of sanitizeSlots(b.slots, Array.isArray(b.slots) ? b.slots.length : 0)) if (st) items.push(st);
    const left: string[] = [];
    for (const it of items) {
      const rest = addSlot(world.coreOf(key)?.slots ?? [], it);
      const over = rest > 0 ? addSlot(players.get(key)?.inv ?? [], { ...it, qty: rest }) : 0;
      if (over <= 0) continue;
      const owner = players.get(key);
      owner?.owed.push({ ...it, qty: over });
      left.push(`${over} ${it.item}${owner ? ' (held)' : ''}`);
    }
    warn(`${b.type} ${b.id} of ${b.owner} could not stand at ${b.room ?? 'outdoors'} ${b.x},${b.y}: ${items.length} stack(s) given back${left.length ? `, NO ROOM for ${left.join(', ')}` : ''}`);
  }
  return lost.length;
}

// ---------------------------------------------------------------- Upgrade, repair, access

/** At the front door outside, or on any floor inside. */
export function atHouse(game: Game, p: Player, core: Building): boolean {
  const info = game.rooms.roomOf(p);
  if (p.dungeon) return info?.core?.id === core.id;
  const a = houseApron(core);
  return Math.hypot(p.x - (a.x + 0.5), p.y - (a.y + 0.5)) <= DOOR_RANGE + 0.5;
}

/** C2S houseUpgrade: one level, owner only. Nothing inside moves. */
export function handleHouseUpgrade(game: Game, s: Session, p: Player): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (p.dead) return;
  const core = game.world.coreOf(p.key);
  if (!core) return err('Bạn chưa có nhà');
  if (!atHouse(game, p, core)) return err('Đứng ở cửa nhà hoặc trong nhà để nâng cấp');
  if (core.lvl >= HOUSE_MAX_LEVEL) return err('Nhà đã đạt cấp tối đa');
  const next = HOUSE_LEVELS[core.lvl + 1];
  if (p.level < next.level) return err(`Cần nhân vật cấp ${next.level} để nâng lên ${next.name}`);
  const missing = payWithFund(p, core, next.cost); // the fund first (share.ts)
  if (missing) return err(`Thiếu nguyên liệu: cần ${core.fund ? 'thêm ' : ''}${costLabel(missing)}`);
  core.lvl++;
  core.hp = Math.min(next.hp, core.hp + (next.hp - core.maxHp));
  core.maxHp = next.hp;
  game.rooms.relayout(core);
  game.rooms.pushViews(core, true);
  houseChanged(game, core);
  game.toast(s, `🏠 Nhà lên cấp ${core.lvl}: ${next.name}. ${next.adds}`);
  log(`${p.name} upgraded the house to level ${core.lvl}`);
  game.story.check(p);
}

/** The house `p` can repair from here: at its door outside, or on its ground floor. */
export function repairableHouse(game: Game, p: Player): Building | undefined {
  const info = game.rooms.roomOf(p);
  if (p.dungeon) return info?.core;
  for (const b of game.world.byType('core')) if (atHouse(game, p, b)) return b;
  return undefined;
}

function houseRepairCost(p: Player, hp: number): Cost {
  const mult = p.eff.repairCostMult * classRepairMult(p);
  const out: Cost = {};
  for (const [item, qty] of Object.entries(HOUSE_REPAIR) as [ItemId, number][]) out[item] = Math.max(1, Math.ceil((qty * hp * mult) / 100));
  return out;
}

/** C2S houseRepair (and R at the house): as much hp as the bag pays for. */
export function handleHouseRepair(game: Game, s: Session, p: Player): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (p.dead) return;
  const core = repairableHouse(game, p);
  if (!core) return err('Đứng ở cửa nhà hoặc trong nhà để sửa');
  if (!s.isAdmin && !sharedWith(game, core, p.key)) return err('Đây không phải nhà của bạn');
  const missing = Math.ceil(core.maxHp - core.hp);
  if (missing <= 0) return err('Nhà còn nguyên vẹn');
  let lo = 0;
  let hi = missing;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (canAfford(p.inv, houseRepairCost(p, mid))) lo = mid;
    else hi = mid - 1;
  }
  if (lo <= 0) return err(`Thiếu nguyên liệu: cần ${costLabel(houseRepairCost(p, missing))} để sửa hết`);
  const cost = houseRepairCost(p, lo);
  removeCost(p.inv, cost);
  core.hp = Math.min(core.maxHp, core.hp + lo);
  featAdd(p, 'repairs', 1);
  houseChanged(game, core);
  game.sendNear(core.x + 0.5, core.y + 0.5, { t: 'fx', kind: 'heal', x: core.x + 0.5, y: core.y + 0.5, amount: lo });
  game.toast(s, `🔨 Đã sửa nhà +${lo} (${Math.ceil(core.hp)}/${core.maxHp}), tốn ${costLabel(cost)}`);
  const xp = Math.floor(lo / REPAIR_HP_PER_XP);
  if (xp > 0) giveXp(game, p, xp);
  game.story.onRepair(p);
  game.gods.deed(p, 'repair');
}

const RIGHTS: HouseRight[] = ['visit', 'use', 'build'];

/** C2S houseAccess: the owner's alone. Visitors who lose 'visit' are shown out. */
export function handleHouseAccess(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  const core = game.world.coreOf(p.key);
  if (!core) return err('Bạn chưa có nhà');
  const old = core.access ?? DEFAULT_ACCESS;
  const next: HouseAccess = { visit: old.visit, town: old.town, guests: { ...old.guests } };
  if (m.visit === 'all' || m.visit === 'town' || m.visit === 'guests') next.visit = m.visit;
  if (typeof m.town === 'boolean') next.town = m.town;
  const g = m.guest as { name?: unknown; right?: unknown } | undefined;
  if (g && typeof g === 'object') {
    const name = typeof g.name === 'string' ? g.name.trim().toLowerCase() : '';
    const right = g.right === null ? null : RIGHTS.find((r) => r === g.right);
    if (!name || right === undefined) return;
    if (name === p.key) return err('Đây là nhà của bạn');
    if (right === null) delete next.guests[name];
    else {
      if (!game.accounts.find(name)) return err(`Không có tài khoản "${String(g.name).trim().slice(0, 20)}"`);
      if (!Object.prototype.hasOwnProperty.call(next.guests, name) && Object.keys(next.guests).length >= HOUSE_GUESTS_MAX) return err(`Tối đa ${HOUSE_GUESTS_MAX} khách`);
      next.guests[name] = right;
    }
  }
  withAccess(game, [p.key], () => (core.access = next));
}

// ---------------------------------------------------------------- Breach

/** Raiders inside houses: simTime until which each stays. */
const inside = new WeakMap<Game, Map<Monster, { core: Building; until: number }>>();
function insideOf(game: Game): Map<Monster, { core: Building; until: number }> {
  let m = inside.get(game);
  if (!m) inside.set(game, (m = new Map()));
  return m;
}

export function raidersInside(game: Game, core: Building): number {
  let n = 0;
  for (const v of insideOf(game).values()) if (v.core === core) n++;
  return n;
}

/**
 * A raider stands at a house whose hp is at the breach line: it goes in when someone alive is inside (true), waits outside while
 * BREACH_MAX_INSIDE are in already (false: it keeps hitting), and leaves when it senses nobody (true).
 */
export function raiderAtHouse(game: Game, m: Monster, core: Building): boolean {
  if (!isBreached(core)) return false;
  if (!game.rooms.peopleIn(core).length) {
    game.mobs.startLeaving(m, core);
    return true;
  }
  if (raidersInside(game, core) >= BREACH_MAX_INSIDE) return false;
  const info = game.rooms.get(houseRoom(core.id, 0));
  if (!info || !game.monsters.delete(m.id)) return false;
  game.mobs.cancelWindup(m);
  game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: m.x, y: m.y - 0.8, text: '🚪💥' });
  m.zone = info.zone;
  m.x = m.homeX = info.exit.x + 0.5;
  m.y = m.homeY = info.exit.y + 0.5;
  m.targetKey = undefined;
  m.raidCoreId = core.id;
  game.dungeons.monstersOf(info.zone)!.set(m.id, m);
  insideOf(game).set(m, { core, until: game.world.simTime + BREACH_STAY_SEC });
  for (const p of game.rooms.peopleIn(core)) {
    const s = game.sessionOf(p.key);
    if (s) game.toast(s, `⚠ ${m.name ?? 'Quái'} đã phá cửa vào nhà!`, 'error');
  }
  log(`${m.kind} ${m.id} broke into the house of ${core.owner}`);
  return true;
}

/** Every tick: raiders inside leave at dawn, when nobody is left, or after their time; then they walk away outside. */
export function updateBreaches(game: Game): void {
  const list = insideOf(game);
  if (!list.size) return;
  const night = isNight(game.world.t, game.dayFraction);
  for (const [m, v] of [...list]) {
    const floor = m.zone ? game.dungeons.monstersOf(m.zone) : undefined;
    if (floor?.get(m.id) !== m) {
      list.delete(m); // killed
      continue;
    }
    if (night && game.world.simTime < v.until && game.world.buildings.has(v.core.id) && game.rooms.peopleIn(v.core).length) continue;
    list.delete(m);
    floor.delete(m.id);
    game.mobs.cancelWindup(m);
    const a = houseApron(v.core);
    m.zone = undefined;
    m.homeX = m.homeY = undefined;
    m.x = a.x + 0.5;
    m.y = a.y + 0.5;
    game.monsters.set(m.id, m);
    game.mobs.startLeaving(m, v.core);
  }
}
