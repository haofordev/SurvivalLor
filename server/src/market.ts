/** Player market: barter listings with server-held escrow; sales complete while the seller is offline. */
import {
  ITEMS,
  marketOrderLimit,
  MARKET_MAX_QTY,
  addItem,
  canFit,
  countItem,
  countPlain,
  removeItem,
  minFresh,
  perishable,
  type MarketListing,
  type Slot,
} from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { cloneInventory, type Player } from './players';
import { idNumber, isInt, itemLabel, parseSlot } from './util';

interface Listing {
  id: string;
  sellerKey: string;
  seller: string;
  give: Slot;
  want: Slot;
  created: number;
  status: 'open' | 'sold';
  buyer?: string;
  buyerKey?: string;
}

interface MarketSave {
  nextId: number;
  listings: Listing[];
}

type Msg = Record<string, unknown>;

function shortLabel(s: Slot): string {
  return `${s.qty} ${ITEMS[s.item].icon} ${ITEMS[s.item].name}`;
}

export class Market {
  private readonly listings = new Map<string, Listing>();
  private nextId = 1;

  constructor(private readonly game: Game) {}

  load(raw: unknown): void {
    const d = raw as Partial<MarketSave> | undefined;
    if (!d || typeof d !== 'object') return;
    let maxId = 0;
    for (const l of Array.isArray(d.listings) ? d.listings : []) {
      if (!l || typeof l.id !== 'string' || this.listings.has(l.id) || typeof l.sellerKey !== 'string' || typeof l.seller !== 'string') continue;
      const give = parseSlot(l.give);
      const want = parseSlot(l.want);
      if (!give || !want || (l.status !== 'open' && l.status !== 'sold')) continue;
      // Freshness (agent S): escrow keeps it, it does not tick.
      for (const [dst, src] of [[give, l.give], [want, l.want]] as const) {
        const f = (src as { fresh?: unknown } | undefined)?.fresh;
        if (perishable(dst.item) && typeof f === 'number' && Number.isFinite(f) && f >= 0) dst.fresh = f;
      }
      const listing: Listing = {
        id: l.id,
        sellerKey: l.sellerKey.toLowerCase(),
        seller: l.seller,
        give,
        want,
        created: isInt(l.created) ? l.created : Date.now(),
        status: l.status,
      };
      if (l.status === 'sold') {
        listing.buyer = typeof l.buyer === 'string' ? l.buyer : '?';
        if (typeof l.buyerKey === 'string') listing.buyerKey = l.buyerKey;
      }
      this.listings.set(listing.id, listing);
      maxId = Math.max(maxId, idNumber(listing.id) || 0);
    }
    this.nextId = Math.max(isInt(d.nextId) ? d.nextId : 1, maxId + 1);
  }

  toSave(): MarketSave {
    return { nextId: this.nextId, listings: [...this.listings.values()] };
  }

  private wire(l: Listing): MarketListing {
    const out: MarketListing = { id: l.id, seller: l.seller, give: l.give, want: l.want, created: l.created, status: l.status };
    if (l.buyer) out.buyer = l.buyer;
    return out;
  }

  private dirty(): void {
    this.game.broadcastAll({ t: 'marketDirty' });
  }

  private openCount(key: string): number {
    let n = 0;
    for (const l of this.listings.values()) if (l.sellerKey === key && l.status === 'open') n++;
    return n;
  }

  handleList(s: Session): void {
    const listings = [...this.listings.values()]
      .filter((l) => l.status === 'open' || l.sellerKey === s.key)
      .sort((a, b) => b.created - a.created || idNumber(b.id) - idNumber(a.id))
      .map((l) => this.wire(l));
    this.game.send(s, { t: 'market', listings });
  }

  handlePost(s: Session, p: Player, m: Msg): void {
    const give = parseSlot(m.give);
    const want = parseSlot(m.want);
    if (!give || !want || give.qty > MARKET_MAX_QTY || want.qty > MARKET_MAX_QTY) {
      this.game.toast(s, `Đơn hàng không hợp lệ (số lượng 1–${MARKET_MAX_QTY})`, 'error');
      return;
    }
    if (give.item === want.item) {
      this.game.toast(s, 'Hai món hàng phải khác nhau', 'error');
      return;
    }
    if (ITEMS[give.item].bound || ITEMS[want.item].bound) {
      this.game.toast(s, 'Vật phẩm khóa theo nhân vật không bán ở Chợ được', 'error');
      return;
    }
    if (countItem(p.inv, give.item) < give.qty) {
      this.game.toast(s, `Bạn không có đủ ${ITEMS[give.item].name}`, 'error');
      return;
    }
    // Listings carry no upgrade level, rarity or affixes: only plain copies may be sold (removeItem takes those first).
    if (countPlain(p.inv, give.item) < give.qty) {
      this.game.toast(s, 'Chợ chỉ nhận đồ thường: đồ đã nâng cấp hoặc có độ hiếm hãy bán bằng giao dịch trực tiếp ([[players]])', 'error');
      return;
    }
    // Round B: stall_keeper talent adds orders (marketOrderLimit).
    const limit = marketOrderLimit(p.eff);
    if (this.openCount(p.key) >= limit) {
      this.game.toast(s, `Bạn chỉ có thể đăng tối đa ${limit} đơn`, 'error');
      return;
    }
    if (perishable(give.item)) give.fresh = minFresh(p.inv, give.item); // freshness travels with the listing (agent S)
    removeItem(p.inv, give.item, give.qty);
    const listing: Listing = { id: `l${this.nextId++}`, sellerKey: p.key, seller: p.name, give, want, created: Date.now(), status: 'open' };
    this.listings.set(listing.id, listing);
    this.dirty();
    this.game.systemChat(`📢 ${p.display} bán ${shortLabel(give)} → lấy ${shortLabel(want)}`, 'trade');
    this.game.toast(s, 'Đã đăng đơn lên chợ');
  }

  handleBuy(s: Session, p: Player, m: Msg): void {
    const l = typeof m.id === 'string' ? this.listings.get(m.id) : undefined;
    if (!l || l.status !== 'open') {
      this.game.toast(s, 'Đơn hàng không còn nữa', 'error');
      return;
    }
    if (l.sellerKey === p.key) {
      this.game.toast(s, 'Không thể mua đơn của chính mình', 'error');
      return;
    }
    if (countItem(p.inv, l.want.item) < l.want.qty) {
      this.game.toast(s, `Bạn không có đủ ${itemLabel(l.want.item, l.want.qty)}`, 'error');
      return;
    }
    if (countPlain(p.inv, l.want.item) < l.want.qty) {
      this.game.toast(s, 'Không trả được bằng vật phẩm đã nâng cấp', 'error');
      return;
    }
    const next = cloneInventory(p.inv);
    if (perishable(l.want.item)) l.want.fresh = minFresh(next, l.want.item); // agent S
    removeItem(next, l.want.item, l.want.qty);
    if (addItem(next, l.give.item, l.give.qty, l.give.fresh) > 0) {
      this.game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    p.inv.splice(0, p.inv.length, ...next);
    l.status = 'sold';
    l.buyer = p.name;
    l.buyerKey = p.key;
    this.dirty();
    this.game.toast(s, `Đã mua ${shortLabel(l.give)}`);
    const seller = this.game.sessionOf(l.sellerKey);
    if (seller) this.game.toast(seller, `${p.display} đã mua đơn của bạn — vào Chợ để nhận`);
    log(`Market: ${p.name} bought ${l.id} from ${l.seller}`);
    this.game.story.onTrade(p);
    const sellerPlayer = this.game.players.get(l.sellerKey);
    if (sellerPlayer) this.game.story.onTrade(sellerPlayer);
  }

  handleCancel(s: Session, p: Player, m: Msg): void {
    const l = typeof m.id === 'string' ? this.listings.get(m.id) : undefined;
    if (!l || l.sellerKey !== p.key || l.status !== 'open') {
      this.game.toast(s, 'Không thể hủy đơn này', 'error');
      return;
    }
    if (!canFit(p.inv, l.give.item, l.give.qty)) {
      this.game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    addItem(p.inv, l.give.item, l.give.qty, l.give.fresh);
    this.listings.delete(l.id);
    this.dirty();
    this.game.toast(s, 'Đã hủy đơn, hàng đã trả về túi');
  }

  handleClaim(s: Session, p: Player, m: Msg): void {
    const l = typeof m.id === 'string' ? this.listings.get(m.id) : undefined;
    if (!l || l.sellerKey !== p.key || l.status !== 'sold') {
      this.game.toast(s, 'Không có gì để nhận', 'error');
      return;
    }
    if (!canFit(p.inv, l.want.item, l.want.qty)) {
      this.game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    addItem(p.inv, l.want.item, l.want.qty, l.want.fresh);
    this.listings.delete(l.id);
    this.dirty();
    this.game.toast(s, `Đã nhận ${shortLabel(l.want)}`);
  }
}
