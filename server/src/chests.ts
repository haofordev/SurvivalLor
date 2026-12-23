/**
 * Containers: chests, shelves… and the home chest, which opens the storage of its house (the slots of the `core`).
 * Access rules, open-container viewers, put / take.
 */
import { BUILDINGS, INTERACT_RANGE, ITEMS, type Slot } from '../../shared/index';
import { sharedWith } from './buildings';
import type { Game, Session } from './game';
import { parseRoomCore } from './playerHouse';
import type { Player } from './players';
import { inRangeOf } from './rooms';
import { addSlot, isInt } from './util';
import type { Building } from './world';

type Msg = Record<string, unknown>;

/** The owner, whoever has the 'use' right with the owner's things (town, guests), and the admin. */
export function canAccessContainer(game: Game, s: Session, b: Building): boolean {
  return s.isAdmin || sharedWith(game, b, s.key);
}

/** What a container building opens: its own slots, the home chest the storage of its house. */
function slotsOf(game: Game, b: Building): (Slot | null)[] | undefined {
  if (b.type !== 'home_chest') return b.slots;
  return game.world.buildings.get(parseRoomCore(b) ?? '')?.slots;
}

/** The house itself (core) is no container from outside: its storage opens at the home chest. */
function chestById(game: Game, id: unknown): Building | undefined {
  if (typeof id !== 'string') return undefined;
  const b = game.world.buildings.get(id);
  return b && b.type !== 'core' && (b.type === 'home_chest' || BUILDINGS[b.type].container) && slotsOf(game, b) ? b : undefined;
}

function inRange(p: Player, b: Building, extra = 0): boolean {
  return inRangeOf(p, b, INTERACT_RANGE + extra);
}

function sendContainer(game: Game, s: Session, b: Building): void {
  game.send(s, { t: 'container', id: b.id, slots: slotsOf(game, b)! });
}

/** Re-sends the contents to everyone who has them open (a core: at its home chest). */
export function pushContainer(game: Game, b: Building): void {
  const slots = slotsOf(game, b);
  for (const s of game.sessions.values()) {
    const open = s.openChest ? chestById(game, s.openChest) : undefined;
    if (open && slotsOf(game, open) === slots) sendContainer(game, s, open);
  }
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
    if (!b || !p || !s.inWorld || !inRange(p, b, 1) || !canAccessContainer(game, s, b)) closeChestFor(game, s);
  }
}

/** Common checks for open / put / take; toasts the reason on failure. */
function usableChest(game: Game, s: Session, p: Player, id: unknown): Building | undefined {
  const b = chestById(game, id);
  if (!b || p.dead) return undefined;
  const house = b.type === 'home_chest';
  if (!canAccessContainer(game, s, b)) {
    game.toast(s, house ? 'Bạn không có quyền mở kho của nhà này' : 'Bạn không có quyền mở rương này', 'error');
    return undefined;
  }
  if (!inRange(p, b)) {
    game.toast(s, 'Hãy đến gần rương hơn', 'error');
    return undefined;
  }
  return b;
}

export function handleChestOpen(game: Game, s: Session, p: Player, m: Msg): void {
  const b = usableChest(game, s, p, m.id);
  if (!b) {
    // The client already shows the panel: close it.
    if (typeof m.id === 'string') game.send(s, { t: 'containerClosed', id: m.id });
    return;
  }
  s.openChest = b.id;
  sendContainer(game, s, b);
}

export function handleChestClose(s: Session): void {
  s.openChest = null;
}

export function handleChestPut(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isInt(m.invSlot) || m.invSlot < 0 || m.invSlot >= p.inv.length) return;
  const b = usableChest(game, s, p, m.id);
  const stack = p.inv[m.invSlot];
  if (!b || !stack) return;
  // Survival containers with `accepts` (water barrel: bottles only).
  const accepts = BUILDINGS[b.type].accepts;
  if (accepts && !accepts.includes(stack.item)) {
    game.toast(s, `${BUILDINGS[b.type].name} chỉ chứa: ${accepts.map((i) => ITEMS[i].name).join(', ')}`, 'error');
    return;
  }
  const left = addSlot(slotsOf(game, b)!, stack); // an upgraded item keeps its level
  if (left === stack.qty) {
    game.toast(s, b.type === 'home_chest' ? 'Kho nhà đã đầy' : 'Rương đã đầy', 'error');
    return;
  }
  if (left > 0) stack.qty = left;
  else p.inv[m.invSlot] = null;
  pushContainer(game, b);
}

export function handleChestTake(game: Game, s: Session, p: Player, m: Msg): void {
  const b = usableChest(game, s, p, m.id);
  const slots = b && slotsOf(game, b);
  if (!b || !slots || !isInt(m.chestSlot) || m.chestSlot < 0 || m.chestSlot >= slots.length) return;
  const stack = slots[m.chestSlot];
  if (!stack) return;
  const left = addSlot(p.inv, stack); // an upgraded item keeps its level
  if (left === stack.qty) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  if (left > 0) slots[m.chestSlot] = { ...stack, qty: Math.min(left, ITEMS[stack.item].maxStack) };
  else slots[m.chestSlot] = null;
  pushContainer(game, b);
}
