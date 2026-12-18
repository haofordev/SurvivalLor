/**
 * NPC shop (shopBuy / shopSell: resources for coins, usable anywhere, buys back at half price) and
 * tool / weapon / gear upgrades (itemUpgrade: Slot.lvl +1 at the workbench; worn gear: gear.ts). Rules and numbers: shared/shop.ts.
 */
import {
  INV_SIZE,
  ITEMS,
  ITEM_MAX_LEVEL,
  ITEM_UPGRADE_XP,
  NODES,
  SHOP_MAX_QTY,
  addItem,
  canAfford,
  countItem,
  gatherPowerWith,
  gearPieceStats,
  hitDamage,
  isUpgradeable,
  itemLabel,
  itemUpgradeCostFor,
  removeCost,
  removeItem,
  shopBuyPrice,
  shopBuyPriceFor,
  shopSellPriceFor,
  slotLevel,
  type ItemId,
  type NodeKind,
  type Slot,
} from '../../shared/index';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import { cloneInventory, nearStation, type Player } from './players';
import { isInt, isItemId } from './util';
import { giveXpWithFx } from './xp';

type Msg = Record<string, unknown>;

function qtyLabel(item: ItemId, qty: number): string {
  return `${qty} ${ITEMS[item].icon} ${ITEMS[item].name}`;
}

/** Validated item and quantity of a shopBuy / shopSell message, or null (after an error toast). */
function parseTrade(game: Game, s: Session, p: Player, m: Msg): { item: ItemId; qty: number } | null {
  if (p.dead) return null;
  if (!isItemId(m.item) || shopBuyPrice(m.item) === null) {
    game.toast(s, 'Cửa hàng không mua bán vật phẩm này', 'error');
    return null;
  }
  if (!isInt(m.qty) || m.qty < 1 || m.qty > SHOP_MAX_QTY) {
    game.toast(s, `Số lượng phải từ 1 đến ${SHOP_MAX_QTY}`, 'error');
    return null;
  }
  return { item: m.item, qty: m.qty };
}

export function handleShopBuy(game: Game, s: Session, p: Player, m: Msg): void {
  const t = parseTrade(game, s, p, m);
  if (!t) return;
  // Round B: bargainer talent (shopBuyPriceFor, same price as the client shows).
  const cost = shopBuyPriceFor(t.item, p.eff)! * t.qty;
  const coins = countItem(p.inv, 'coin');
  if (coins < cost) {
    game.toast(s, `Không đủ xu: cần ${cost} 🪙, bạn có ${coins} 🪙`, 'error');
    return;
  }
  // Simulate on a copy: paying may free the slot the goods need; nothing changes unless all of it fits.
  const next = cloneInventory(p.inv);
  removeItem(next, 'coin', cost);
  if (addItem(next, t.item, t.qty) > 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv.splice(0, p.inv.length, ...next);
  game.toast(s, `Đã mua ${qtyLabel(t.item, t.qty)} (−${cost} 🪙)`);
  log(`Shop: ${p.name} bought ${t.qty} ${t.item} for ${cost} coins`);
}

export function handleShopSell(game: Game, s: Session, p: Player, m: Msg): void {
  const t = parseTrade(game, s, p, m);
  if (!t) return;
  if (ITEMS[t.item].bound) {
    game.toast(s, 'Vật phẩm khóa theo nhân vật không bán được', 'error');
    return;
  }
  const have = countItem(p.inv, t.item);
  if (have < t.qty) {
    game.toast(s, `Không đủ ${ITEMS[t.item].icon} ${ITEMS[t.item].name} để bán (bạn có ${have})`, 'error');
    return;
  }
  // Round B: merchant talent (shopSellPriceFor).
  const gain = shopSellPriceFor(t.item, p.eff)! * t.qty;
  const next = cloneInventory(p.inv);
  removeItem(next, t.item, t.qty);
  if (addItem(next, 'coin', gain) > 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv.splice(0, p.inv.length, ...next);
  game.toast(s, `Đã bán ${qtyLabel(t.item, t.qty)} (+${gain} 🪙)`);
  log(`Shop: ${p.name} sold ${t.qty} ${t.item} for ${gain} coins`);
}

export function handleItemUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isInt(m.slot) || m.slot < 0 || m.slot >= INV_SIZE) return;
  const slot = p.inv[m.slot];
  if (!slot) return;
  upgradeItem(game, s, p, slot);
}

/**
 * Upgrades a tool / weapon / gear piece one level in place (an inventory slot, or a worn piece: gear.ts), paying
 * itemUpgradeCost(next, item) at the workbench. Toasts the result. Returns true on success (the caller refreshes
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
  // Needs the workbench, like crafting: near one, or inside your own / a town member's house fence.
  if (p.dungeon || (!nearStation(game.world, p, 'workbench') && !game.houses.insideHomeFence(p))) {
    game.toast(s, 'Cần đứng trong hàng rào nhà (hoặc gần bàn chế tạo) để nâng cấp', 'error');
    return false;
  }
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
