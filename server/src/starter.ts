/**
 * Free starter tools (2026-12-17, user: "khi vào game phát miễn phí 1 cuốc 1 rìu để chặt"): trees and rocks need a
 * tool (NodeDef.tool), so every character gets STARTER_TOOLS once, on entering the world. Characters from before
 * (saves without `kit`) get them on their next entry too. A tool the character already owns (bag, house storage) is
 * skipped; with a full bag the rest waits for the next entry.
 */
import { ITEMS, STARTER_TOOLS, addItem, ownsItem, type ItemId } from '../../shared/index';
import type { Player } from './players';

/** Gives the missing starter tools; returns the ones given and whether some did not fit (p.kit stays false then). */
export function giveStarterTools(p: Player, stored: readonly ItemId[]): { given: ItemId[]; full: boolean } {
  const given: ItemId[] = [];
  if (p.kit) return { given, full: false };
  for (const item of STARTER_TOOLS) {
    if (ownsItem(p.inv, stored, item, p.equip)) continue;
    if (addItem(p.inv, item, 1) > 0) return { given, full: true };
    given.push(item);
  }
  p.kit = true;
  return { given, full: false };
}

/** "🪓 Rìu đá, ⛏️ Cuốc đá" */
export function itemList(items: readonly ItemId[]): string {
  return items.map((i) => `${ITEMS[i].icon} ${ITEMS[i].name}`).join(', ');
}
