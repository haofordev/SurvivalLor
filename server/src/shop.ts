/**
 * NPC shop (shopBuy / shopSell: at trader NPCs since the economy round, server traders.ts) and
 * tool / weapon / gear upgrades (itemUpgrade: Slot.lvl +1 where the item is made; worn gear: gear.ts). Rules and numbers: shared/shop.ts.
 */
import {
  INV_SIZE,
  ITEMS,
  ITEM_MAX_LEVEL,
  ITEM_UPGRADE_XP,
  NODES,
  canAfford,
  gatherPowerWith,
  gearPieceStats,
  hitDamage,
  isUpgradeable,
  itemLabel,
  itemUpgradeCostFor,
  removeCost,
  slotLevel,
  type NodeKind,
  type Slot,
} from '../../shared/index';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import { canWorkOn } from './stations';
import type { Player } from './players';
import { isInt } from './util';
import { giveXpWithFx } from './xp';

type Msg = Record<string, unknown>;

/** C2S shopBuy at a trader NPC (economy round 2026-12-18: traders.ts; no more global shop). */
export function handleShopBuy(game: Game, s: Session, p: Player, m: Msg): void {
  game.traders.handleBuy(s, p, m);
}

/** C2S shopSell at a trader NPC (traders.ts). */
export function handleShopSell(game: Game, s: Session, p: Player, m: Msg): void {
  game.traders.handleSell(s, p, m);
}

export function handleItemUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  upgradeItem(game, s, p, slot);
}

/**
 * Upgrades a tool / weapon / gear piece one level in place (an inventory slot, or a worn piece: gear.ts), paying
 * itemUpgradeCost(next, item) at the building that makes it or a smith NPC (stations.ts canWorkOn). Toasts the result. Returns true on success (the caller refreshes
 * cached gear stats for a worn piece).
 */
export function upgradeItem(game: Game, s: Session, p: Player, slot: Slot): boolean {
  if (p.dead) return false;
  if (!isUpgradeable(slot.item)) {
    game.toast(s, 'Chỉ nâng cấp được công cụ, vũ khí và trang bị', 'error');
    return false;
  }
  const from = slotLevel(slot);
  if (from >= ITEM_MAX_LEVEL) {
    game.toast(s, `Đã nâng cấp tối đa (+${ITEM_MAX_LEVEL})`, 'error');
    return false;
  }
  if (!canWorkOn(game, s, p, slot.item)) return false;
  const to = from + 1;
  // Round B: smith talent (itemUpgradeCostFor, same cost as the client shows).
  const cost = itemUpgradeCostFor(to, slot.item, p.eff);
  if (!canAfford(p.inv, cost)) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
    return false;
  }
  // The cost never includes the item itself (tools / weapons / gear), so `slot` stays in place.
  removeCost(p.inv, cost);
  slot.lvl = to;
  const stats: string[] = [];
  if (ITEMS[slot.item].gear) {
    const a = gearPieceStats({ ...slot, lvl: from });
    const b = gearPieceStats(slot);
    if (a.atk || b.atk) stats.push(`công +${a.atk}% → +${b.atk}%`);
    if (a.def || b.def) stats.push(`thủ ${a.def} → ${b.def}`);
  } else {
    stats.push(`sát thương ${hitDamage(slot.item, p.eff, from)} → ${hitDamage(slot.item, p.eff, to)}`);
    for (const kind of Object.keys(ITEMS[slot.item].gather ?? {}) as NodeKind[]) {
      stats.push(`thu thập ${NODES[kind].name.toLowerCase()} ${gatherPowerWith(slot.item, kind, p.eff, from)} → ${gatherPowerWith(slot.item, kind, p.eff, to)}`);
    }
  }
  game.toast(s, `Đã nâng cấp ${itemLabel(slot.item, to)} (${stats.join(', ')})`);
  log(`${p.name} upgraded ${slot.item} to +${to}`);
  giveXpWithFx(game, p, ITEM_UPGRADE_XP * to);
  return true;
}
