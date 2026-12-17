/**
 * NPC shop (shopBuy / shopSell: resources for coins, usable anywhere, buys back at half price) and
 * tool / weapon upgrades (itemUpgrade: Slot.lvl +1 at the workbench). Rules and numbers: shared/shop.ts.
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
  hitDamage,
  isUpgradeable,
  itemLabel,
  itemUpgradeCost,
  removeCost,
  removeItem,
  shopBuyPrice,
  shopSellPrice,
  slotLevel,
  type ItemId,
  type NodeKind,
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
  const cost = shopBuyPrice(t.item)! * t.qty;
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
  const have = countItem(p.inv, t.item);
  if (have < t.qty) {
    game.toast(s, `Không đủ ${ITEMS[t.item].icon} ${ITEMS[t.item].name} để bán (bạn có ${have})`, 'error');
    return;
  }
  const gain = shopSellPrice(t.item)! * t.qty;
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
  if (!isUpgradeable(slot.item)) {
    game.toast(s, 'Chỉ nâng cấp được công cụ và vũ khí', 'error');
    return;
  }
  const from = slotLevel(slot);
  if (from >= ITEM_MAX_LEVEL) {
    game.toast(s, `Đã nâng cấp tối đa (+${ITEM_MAX_LEVEL})`, 'error');
    return;
  }
  // Needs the workbench, like crafting: near one, or inside your own / a town member's house fence.
  if (!nearStation(game.world, p, 'workbench') && !game.houses.insideHomeFence(p)) {
    game.toast(s, 'Cần đứng trong hàng rào nhà (hoặc gần bàn chế tạo) để nâng cấp', 'error');
    return;
  }
  const to = from + 1;
  const cost = itemUpgradeCost(to);
  if (!canAfford(p.inv, cost)) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
    return;
  }
  // The cost never includes the item itself (tools / weapons), so `slot` stays in place.
  removeCost(p.inv, cost);
  slot.lvl = to;
  const stats = [`sát thương ${hitDamage(slot.item, p.eff, from)} → ${hitDamage(slot.item, p.eff, to)}`];
  for (const kind of Object.keys(ITEMS[slot.item].gather ?? {}) as NodeKind[]) {
    stats.push(`thu thập ${NODES[kind].name.toLowerCase()} ${gatherPowerWith(slot.item, kind, p.eff, from)} → ${gatherPowerWith(slot.item, kind, p.eff, to)}`);
  }
  game.toast(s, `Đã nâng cấp ${itemLabel(slot.item, to)} (${stats.join(', ')})`);
  log(`${p.name} upgraded ${slot.item} to +${to}`);
  giveXpWithFx(game, p, ITEM_UPGRADE_XP * to);
}
