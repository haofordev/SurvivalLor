/**
 * Player list (danh sách người chơi, key P), direct trade between two players (giao dịch), and the
 * "one of each tool" crafting rule. Added 2026-12-17, same protocol version.
 *
 * Crafting rule: a recipe whose output is a tool or weapon (craftOnce = isUpgradeable) is refused while the
 * player already owns that item, in the bag or in their own house storage (SelfState.stored). Upgrade the one
 * you have instead (C → ⚒ Nâng cấp). Consumables (arrows, bandages, cooked meat) are crafted as before.
 * Copies from other sources (treasure, trades, admin gifts) are fine; the rule only stops crafting a second one.
 *
 * Player list: every character of the world, online ones first (C2S `players` → S2C `players`).
 *
 * Trade: A invites B (tradeInvite; B must be online in the world, anywhere on the map, and neither may be in a
 * trade). B accepts within TRADE_INVITE_SEC; both get a trade window (S2C `trade`). Each side sets its whole
 * offer (tradeOffer: at most TRADE_MAX_SLOTS entries of items it holds, coins included; upgraded tools keep
 * their level). Every offer change bumps `rev` and clears both ready flags. A side marks ready for the revision
 * it saw (tradeReady rev; a stale rev is ignored, so a last-second offer swap cannot slip through). When both
 * are ready on the same rev the server swaps the goods at once (applyTrade): both still hold their offers and
 * both bags have room, otherwise nothing moves and both ready flags clear. Either side may cancel at any time
 * (tradeCancel, closing the window, leaving the game, the world closing); a trade with no change for
 * TRADE_IDLE_SEC is cancelled. Items stay in the bags until the swap (no escrow), so nothing is ever lost.
 * A completed trade counts for the story goal "Trao đổi" for both sides.
 */
import { ITEMS } from './data';
import { addItem } from './inventory';
import { isUpgradeable, slotLevel } from './shop';
import type { Equipment, Inventory, ItemId, Slot } from './types';

/** Most entries (distinct item + level) in one side's offer. */
export const TRADE_MAX_SLOTS = 8;
/** Most units of one entry. */
export const TRADE_MAX_QTY = 9999;
/** An invitation expires after this many seconds. */
export const TRADE_INVITE_SEC = 30;
/** Seconds between two invitations sent by the same player. */
export const TRADE_INVITE_COOLDOWN_SEC = 2;
/** An open trade with no offer / ready change for this long is cancelled. */
export const TRADE_IDLE_SEC = 300;
/** The client re-requests the player list this often while the list panel is open. */
export const PLAYER_LIST_REFRESH_SEC = 2;

// ---------------------------------------------------------------- Crafting rule

/** Crafting `item` is limited to players who do not own one yet (tools and weapons). */
export function craftOnce(item: ItemId): boolean {
  return isUpgradeable(item);
}

/**
 * Whether a player owns `item`: in the bag, listed in `stored` (own house storage, SelfState.stored), or worn
 * (`equip`, gear.ts; since 2026-12-17 gear is crafted once like tools).
 */
export function ownsItem(inv: Inventory, stored: readonly ItemId[] | null | undefined, item: ItemId, equip?: Equipment | null): boolean {
  for (const s of inv) if (s && s.item === item && s.qty > 0) return true;
  if (equip) for (const s of Object.values(equip)) if (s && s.item === item) return true;
  return !!stored?.includes(item);
}

/** Distinct tools / weapons (craftOnce items) among `slots`, in first-seen order: SelfState.stored. */
export function craftOnceItems(slots: readonly (Slot | null)[] | null | undefined): ItemId[] {
  const out: ItemId[] = [];
  for (const s of slots ?? []) if (s && s.qty > 0 && craftOnce(s.item) && !out.includes(s.item)) out.push(s.item);
  return out;
}

// ---------------------------------------------------------------- Level-aware inventory helpers

/** How many of `item` at exactly upgrade level `lvl` (0 = plain) are in `inv`. */
export function countAtLevel(inv: Inventory, item: ItemId, lvl: number): number {
  let n = 0;
  for (const s of inv) if (s && s.item === item && slotLevel(s) === lvl) n += s.qty;
  return n;
}

/** Removes `qty` of `item` at exactly level `lvl`, last stacks first. Mutates inv. Returns the amount removed. */
export function removeAtLevel(inv: Inventory, item: ItemId, lvl: number, qty: number): number {
  let left = qty;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (!s || s.item !== item || slotLevel(s) !== lvl) continue;
    const take = Math.min(s.qty, left);
    s.qty -= take;
    left -= take;
    if (s.qty <= 0) inv[i] = null;
  }
  return qty - left;
}

/**
 * Puts a whole slot's contents into `inv`: plain items stack like addItem; an upgraded item keeps its level
 * and each copy takes an empty slot. Mutates inv. Returns the amount that did not fit.
 */
export function addSlot(inv: Inventory, s: Slot): number {
  const lvl = slotLevel(s);
  if (lvl <= 0) return addItem(inv, s.item, s.qty);
  let left = s.qty;
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (inv[i]) continue;
    inv[i] = { item: s.item, qty: 1, lvl };
    left--;
  }
  return left;
}

// ---------------------------------------------------------------- Trade offers

/** The upgrade level an offer entry stands for (0 = plain; only upgradeable items have a level). */
export function offerLevel(s: Slot): number {
  return isUpgradeable(s.item) ? slotLevel(s) : 0;
}

/**
 * Normalizes an offer: merges entries with the same item and level, drops entries with qty < 1, caps each at
 * TRADE_MAX_QTY, and keeps `lvl` only on upgraded tools / weapons. Does not check TRADE_MAX_SLOTS or ownership.
 */
export function mergeOffer(items: readonly Slot[]): Slot[] {
  const out: Slot[] = [];
  for (const s of items) {
    if (!s || !Number.isInteger(s.qty) || s.qty < 1) continue;
    const lvl = offerLevel(s);
    const same = out.find((o) => o.item === s.item && offerLevel(o) === lvl);
    if (same) same.qty = Math.min(TRADE_MAX_QTY, same.qty + s.qty);
    else out.push(lvl > 0 ? { item: s.item, qty: Math.min(TRADE_MAX_QTY, s.qty), lvl } : { item: s.item, qty: Math.min(TRADE_MAX_QTY, s.qty) });
  }
  return out;
}

/** Whether `inv` holds every entry of the (merged) offer at its exact level. */
export function holdsOffer(inv: Inventory, offer: readonly Slot[]): boolean {
  return offer.every((s) => countAtLevel(inv, s.item, offerLevel(s)) >= s.qty);
}

export type TradeResult =
  | { ok: true; a: Inventory; b: Inventory }
  /** missing: that side no longer holds its offer. full: that side's bag has no room for what it gets. */
  | { ok: false; error: 'missing' | 'full'; side: 'a' | 'b' };

/**
 * Swaps two (merged) offers on copies of both bags: a gives `giveA` and gets `giveB`, b the other way round.
 * Pure: the inputs are not changed; on success the caller puts the returned bags in place.
 */
export function applyTrade(a: Inventory, giveA: readonly Slot[], b: Inventory, giveB: readonly Slot[]): TradeResult {
  const na = a.map((s) => (s ? { ...s } : null));
  const nb = b.map((s) => (s ? { ...s } : null));
  if (!holdsOffer(na, giveA)) return { ok: false, error: 'missing', side: 'a' };
  if (!holdsOffer(nb, giveB)) return { ok: false, error: 'missing', side: 'b' };
  for (const s of giveA) removeAtLevel(na, s.item, offerLevel(s), s.qty);
  for (const s of giveB) removeAtLevel(nb, s.item, offerLevel(s), s.qty);
  for (const s of giveB) if (addSlot(na, s) > 0) return { ok: false, error: 'full', side: 'a' };
  for (const s of giveA) if (addSlot(nb, s) > 0) return { ok: false, error: 'full', side: 'b' };
  return { ok: true, a: na, b: nb };
}

/** "3 🪵 Gỗ", "1 ⚔️ Kiếm đá +2". */
export function offerLabel(s: Slot): string {
  const lvl = offerLevel(s);
  return `${s.qty} ${ITEMS[s.item].icon} ${ITEMS[s.item].name}${lvl > 0 ? ` +${lvl}` : ''}`;
}
