/**
 * Durability on the server (equipment rework 2026-12-21; rules in shared/equipment.ts, helpers in shared/eqslot.ts).
 *
 * - wearWeapon: −1 on the weapon or tool of an attack, skill or gather hit that landed (once per attack, however many
 *   monsters it hit). A projectile wears the weapon that shot it when it lands, wherever it lies in the bag by then.
 * - wearArmor: −1 on every worn defensive piece that counts (shield, armor, hands, feet) per monster hit taken.
 * - Reaching 0 breaks the item: its stats stop at once (refreshPower) and the player gets one toast. Nothing is destroyed.
 */
import { ITEMS, STATIONS, itemStation, setSlotDur, slotBroken, slotDur, slotMaxDur, wornActive, type EqPart, type Slot } from '../../shared/index';
import type { Game } from './game';
import { refreshPower, type Player } from './players';

const DEFENSIVE: EqPart[] = ['offhand', 'head', 'armor', 'hands', 'feet'];

/** −n durability in place; true when this broke it. */
export function wearSlot(slot: Slot, n = 1): boolean {
  if (slotMaxDur(slot) <= 0 || slotBroken(slot)) return false;
  setSlotDur(slot, slotDur(slot) - n);
  return slotBroken(slot);
}

function broke(game: Game, p: Player, slot: Slot): void {
  refreshPower(p);
  const s = game.sessionOf(p.key);
  const d = ITEMS[slot.item];
  const at = itemStation(slot.item);
  if (s) game.toast(s, `${d.icon} ${d.name} đã hỏng: sửa ở ${STATIONS[at.station].name}${at.lv > 1 ? ` cấp ${at.lv}` : ''} hoặc nhờ thợ rèn`, 'error');
}

/** Wears the weapon / tool `slot` of `p` (missing: the held one). */
export function wearWeapon(game: Game, p: Player, slot: Slot | null | undefined = p.inv[p.sel]): void {
  if (!slot) return;
  // Bags are rebuilt by some transactions: when the slot object is gone, wear the held or first copy of the same item.
  const at = p.inv.includes(slot) ? slot : [p.inv[p.sel], ...p.inv].find((x) => x && x.item === slot.item && !slotBroken(x));
  if (at && ITEMS[at.item].damage && wearSlot(at)) broke(game, p, at);
}

/** Wears the worn defensive pieces that count, after a monster hit that did damage. */
export function wearArmor(game: Game, p: Player): void {
  const active = wornActive(p.equip, { level: p.level, held: p.inv[p.sel] });
  for (const part of DEFENSIVE) {
    const slot = active[part];
    if (slot && wearSlot(slot)) broke(game, p, slot);
  }
}
