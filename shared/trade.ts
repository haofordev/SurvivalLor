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
import { QUALITIES, eqOf } from './equipment';
import { copyEqState, eqStatePlain, slotBroken, slotDur, slotQuality } from './eqslot';
import { minFresh, perishable } from './freshness';
import { RARITIES } from './rarity';
import { isUpgradeable, slotLevel } from './shop';
import type { Equipment, Inventory, ItemId, Rarity, Slot } from './types';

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

/**
 * Crafting `item` is limited to players who do not own one yet: tools and clothing. Equipment (equipment.ts) is free of
 * this rule since 2026-12-21: smiths make pieces for others.
 */
export function craftOnce(item: ItemId): boolean {
  return isUpgradeable(item) && !eqOf(item);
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

/** Distinct tools, weapons and gear among `slots`, in first-seen order: SelfState.stored (craftOnce and story checks). */
export function craftOnceItems(slots: readonly (Slot | null)[] | null | undefined): ItemId[] {
  const out: ItemId[] = [];
  for (const s of slots ?? []) if (s && s.qty > 0 && isUpgradeable(s.item) && !out.includes(s.item)) out.push(s.item);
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
 * Puts a whole slot's contents into `inv`: plain items stack like addItem; an upgraded or rare item keeps its level,
 * rarity and affixes (RPG overhaul 2026-12-18) and each copy takes an empty slot. Mutates inv. Returns the amount
 * that did not fit.
 */
export function addSlot(inv: Inventory, s: Slot): number {
  const lvl = slotLevel(s);
  const rar = s.rar && s.rar > 0 ? s.rar : 0;
  const aff = s.aff && s.aff.length ? s.aff : null;
  if (lvl <= 0 && !rar && !aff && eqStatePlain(s)) return addItem(inv, s.item, s.qty, s.fresh); // freshness travels with the stack
  let left = s.qty;
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (inv[i]) continue;
    const put: Slot = { item: s.item, qty: 1 };
    if (lvl > 0) put.lvl = lvl;
    if (rar) put.rar = rar;
    if (aff) put.aff = aff.map((a) => ({ ...a }));
    copyEqState(put, s); // quality and durability (2026-12-21)
    inv[i] = put;
    left--;
  }
  return left;
}

/**
 * Same item variant (RPG overhaul 2026-12-18): item, upgrade level, rarity and affixes all equal. Plain items of
 * one kind are one variant, so this is the old (item, level) identity for everything without rarity.
 */
export function sameVariant(a: Slot, b: Slot): boolean {
  if (a.item !== b.item || offerLevel(a) !== offerLevel(b) || (a.rar ?? 0) !== (b.rar ?? 0)) return false;
  if (slotQuality(a) !== slotQuality(b) || slotDur(a) !== slotDur(b)) return false; // 2026-12-21
  const fa = a.aff ?? [];
  const fb = b.aff ?? [];
  return fa.length === fb.length && fa.every((x, i) => x.id === fb[i].id && x.v === fb[i].v);
}

/** How many of exactly this variant (sameVariant) are in `inv`. */
export function countVariant(inv: Inventory, v: Slot): number {
  let n = 0;
  for (const s of inv) if (s && sameVariant(s, v)) n += s.qty;
  return n;
}

/** Removes `qty` of exactly this variant, last stacks first. Mutates inv. Returns the amount removed. */
export function removeVariant(inv: Inventory, v: Slot, qty: number): number {
  let left = qty;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (!s || !sameVariant(s, v)) continue;
    const take = Math.min(s.qty, left);
    s.qty -= take;
    left -= take;
    if (s.qty <= 0) inv[i] = null;
  }
  return qty - left;
}

// ---------------------------------------------------------------- Trade offers

/** The upgrade level an offer entry stands for (0 = plain; only upgradeable items have a level). */
export function offerLevel(s: Slot): number {
  return isUpgradeable(s.item) ? slotLevel(s) : 0;
}

/**
 * Normalizes an offer: merges entries of the same variant (sameVariant: item, level, rarity, affixes), drops entries with qty < 1, caps each at
 * TRADE_MAX_QTY, and keeps `lvl` only on upgraded tools / weapons. Does not check TRADE_MAX_SLOTS or ownership.
 */
export function mergeOffer(items: readonly Slot[]): Slot[] {
  const out: Slot[] = [];
  for (const s of items) {
    if (!s || !Number.isInteger(s.qty) || s.qty < 1) continue;
    const lvl = offerLevel(s);
    const same = out.find((o) => sameVariant(o, s));
    if (same) same.qty = Math.min(TRADE_MAX_QTY, same.qty + s.qty);
    else {
      const e: Slot = { item: s.item, qty: Math.min(TRADE_MAX_QTY, s.qty) };
      if (lvl > 0) e.lvl = lvl;
      // Rarity and affixes stay with the entry (RPG overhaul): holdsOffer checks the exact variant is in the bag.
      if (s.rar && s.rar > 0) e.rar = s.rar;
      if (s.aff && s.aff.length) e.aff = s.aff.map((a) => ({ id: a.id, v: a.v }));
      copyEqState(e, s);
      out.push(e);
    }
  }
  return out;
}

/** Whether `inv` holds every entry of the (merged) offer at its exact level. */
export function holdsOffer(inv: Inventory, offer: readonly Slot[]): boolean {
  return offer.every((s) => countVariant(inv, s) >= s.qty);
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
  // Freshness (agent S): perishables carry the lowest freshness the giver holds of that item.
  giveA = giveA.map((s) => (perishable(s.item) ? { ...s, fresh: minFresh(na, s.item) } : s));
  giveB = giveB.map((s) => (perishable(s.item) ? { ...s, fresh: minFresh(nb, s.item) } : s));
  for (const s of giveA) removeVariant(na, s, s.qty);
  for (const s of giveB) removeVariant(nb, s, s.qty);
  for (const s of giveB) if (addSlot(na, s) > 0) return { ok: false, error: 'full', side: 'a' };
  for (const s of giveA) if (addSlot(nb, s) > 0) return { ok: false, error: 'full', side: 'b' };
  return { ok: true, a: na, b: nb };
}

/** "3 🌳 Gỗ", "1 ⚔️ Kiếm đá +2", "1 ⚔️ Kiếm đá (Hiếm)". */
export function offerLabel(s: Slot): string {
  const lvl = offerLevel(s);
  const rar = s.rar && s.rar > 0 ? RARITIES[s.rar as Rarity]?.name : '';
  return `${s.qty} ${ITEMS[s.item].icon} ${ITEMS[s.item].name}${lvl > 0 ? ` +${lvl}` : ''}${rar ? ` (${rar})` : ''}${slotQuality(s) !== 1 ? ` · ${QUALITIES[slotQuality(s)].name}` : ''}${slotBroken(s) ? ' · hỏng' : ''}`;
}
