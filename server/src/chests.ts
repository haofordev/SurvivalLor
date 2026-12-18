/**
 * Containers: chests and house storage (the `core` building, CORE_LEVELS[level].storage slots).
 * Access rules, open-container viewers, put / take.
 */
import { BUILDINGS, INTERACT_RANGE, INV_SIZE, ITEMS } from '../../shared/index';
import type { Game, Session } from './game';
import type { Player } from './players';
import { addSlot, isInt } from './util';
import type { Building } from './world';

type Msg = Record<string, unknown>;

/** Owner, the owner's town members, and the admin may use a chest or house storage. */
export function canAccessContainer(game: Game, s: Session, b: Building): boolean {
  if (s.isAdmin || b.ownerKey === s.key) return true;
  const town = game.towns.townOf(s.key);
  return !!town && town.members.includes(b.ownerKey);
}

function chestById(game: Game, id: unknown): Building | undefined {
  if (typeof id !== 'string') return undefined;
  const b = game.world.buildings.get(id);
  return b && b.slots && (b.type === 'core' || BUILDINGS[b.type].container) ? b : undefined;
}

/** A chest: within INTERACT_RANGE. A house: inside its fence or within INTERACT_RANGE. */
function inRange(game: Game, p: Player, b: Building, extra = 0): boolean {
  if (b.type === 'core') return game.houses.inReach(p, b, extra);
  return Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) <= INTERACT_RANGE + extra;
}

function sendContainer(game: Game, s: Session, b: Building): void {
  game.send(s, { t: 'container', id: b.id, slots: b.slots! });
}

/** Re-sends the chest contents to everyone who has it open. */
export function pushContainer(game: Game, b: Building): void {
  for (const s of game.sessions.values()) if (s.openChest === b.id) sendContainer(game, s, b);
}

export function closeChestFor(game: Game, s: Session): void {
  if (!s.openChest) return;
  game.send(s, { t: 'containerClosed', id: s.openChest });
  s.openChest = null;
}

/** Closes a chest for all viewers (chest destroyed / demolished). */
export function closeChestViewers(game: Game, chestId: string): void {
  for (const s of game.sessions.values()) if (s.openChest === chestId) closeChestFor(game, s);
}

/** Periodic check: viewers that walked away, lost access, or whose chest is gone. */
export function checkChestViewers(game: Game): void {
  for (const s of game.sessions.values()) {
    if (!s.openChest) continue;
    const b = chestById(game, s.openChest);
    const p = s.player;
    if (!b || !p || !s.inWorld || p.dungeon || !inRange(game, p, b, 1) || !canAccessContainer(game, s, b)) closeChestFor(game, s);
  }
}

/** Common checks for open / put / take; toasts the reason on failure. */
function usableChest(game: Game, s: Session, p: Player, id: unknown): Building | undefined {
  const b = chestById(game, id);
  if (!b || p.dead) return undefined;
  const house = b.type === 'core';
  if (!canAccessContainer(game, s, b)) {
    game.toast(s, house ? 'Bạn không có quyền mở kho của nhà này' : 'Bạn không có quyền mở rương này', 'error');
    return undefined;
  }
  if (!inRange(game, p, b)) {
    game.toast(s, house ? 'Hãy về gần nhà hơn' : 'Hãy đến gần rương hơn', 'error');
    return undefined;
  }
  return b;
}

export function handleChestOpen(game: Game, s: Session, p: Player, m: Msg): void {
  const b = usableChest(game, s, p, m.id);
  if (!b) return;
  s.openChest = b.id;
  sendContainer(game, s, b);
}

export function handleChestClose(s: Session): void {
  s.openChest = null;
}

export function handleChestPut(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isInt(m.invSlot) || m.invSlot < 0 || m.invSlot >= INV_SIZE) return;
  const b = usableChest(game, s, p, m.id);
  const stack = p.inv[m.invSlot];
  if (!b || !stack) return;
  // Survival containers with `accepts` (water barrel: bottles only).
  const accepts = b.type === 'core' ? undefined : BUILDINGS[b.type].accepts;
  if (accepts && !accepts.includes(stack.item)) {
    game.toast(s, `${BUILDINGS[b.type].name} chỉ chứa: ${accepts.map((i) => ITEMS[i].name).join(', ')}`, 'error');
    return;
  }
  const left = addSlot(b.slots!, stack); // an upgraded item keeps its level
  if (left === stack.qty) {
    game.toast(s, b.type === 'core' ? 'Kho nhà đã đầy' : 'Rương đã đầy', 'error');
    return;
  }
  if (left > 0) stack.qty = left;
  else p.inv[m.invSlot] = null;
  pushContainer(game, b);
}

export function handleChestTake(game: Game, s: Session, p: Player, m: Msg): void {
  const b = usableChest(game, s, p, m.id);
  if (!b || !isInt(m.chestSlot) || m.chestSlot < 0 || m.chestSlot >= b.slots!.length) return;
  const stack = b.slots![m.chestSlot];
  if (!stack) return;
  const left = addSlot(p.inv, stack); // an upgraded item keeps its level
  if (left === stack.qty) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  if (left > 0) b.slots![m.chestSlot] = { ...stack, qty: Math.min(left, ITEMS[stack.item].maxStack) };
  else b.slots![m.chestSlot] = null;
  pushContainer(game, b);
}
