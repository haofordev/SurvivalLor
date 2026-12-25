/**
 * Shop (Cửa hàng, key B) at a trader NPC. Economy round 2026-12-18 (shared/traders.ts, server traders.ts): no more
 * global shop. Opening (B, the 🛍️ menu, the trader's "Mua bán" service) sends C2S traderOpen for the nearest trader
 * within NPC_TALK_RANGE; the panel shows once S2C trader arrives (name, region, stock). Prices follow the stock
 * (traderBuyTotal / traderSellTotal × the multipliers of S2C trader), the same helpers the server uses.
 * The panel closes when the player walks away from the trader. The server is authoritative.
 */
import {
  ITEMS,
  NPC_TALK_RANGE,
  REGIONS,
  SHOP_MAX_QTY,
  TRADER_OVERSTOCK,
  addItem,
  countItem,
  removeItem,
  repRank,
  REP_RANKS,
  traderBasePrice,
  traderBuyTotal,
  traderBuyUnit,
  traderSellTotal,
  traderSellUnit,
} from '../../../shared/index';
import type { C2S, Inventory, ItemId, NpcState, S2C, TraderStockEntry } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip } from './items';
import { setItemIcon } from './itemCard';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';
import './shop.css';

export type TraderMsg = Extract<S2C, { t: 'trader' }>;

export interface ShopDeps {
  getInv(): Inventory;
  send(msg: C2S): void;
  /** Reputation with the trader's people (null = they answer to nobody). */
  rep?(npc: string): number | null;
  /** Known NPCs (atlas). */
  npcs(): Iterable<NpcState>;
  /** Own position (tiles). */
  pos(): { x: number; y: number };
  /** Open the panel through Game (closes the others). */
  open(): void;
}

/** Quick quantities for the buy / sell buttons. */
const QUICK = [1, 10];
const COIN = ITEMS.coin.icon;
/** Client-side range (a bit of slack over NPC_TALK_RANGE so the panel does not flicker). */
const RANGE = NPC_TALK_RANGE + 0.5;

interface Row {
  item: ItemId;
  entry: TraderStockEntry;
  base: number;
  have: HTMLElement;
  stock: HTMLElement;
  buyBtns: HTMLButtonElement[];
  qty: HTMLInputElement;
  buyQty: HTMLButtonElement;
  sellBtns: HTMLButtonElement[];
  sellAll: HTMLButtonElement;
  buyLabel: HTMLElement;
  sellLabel: HTMLElement;
}

function cloneInv(inv: Inventory): Inventory {
  return inv.map((s) => (s ? { ...s } : null));
}

/** Keeps game keys out of the quantity field; Esc blurs, Enter runs `onEnter`. */
function guardKeys(input: HTMLInputElement, onEnter: () => void): void {
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') input.blur();
    else if (e.key === 'Enter') {
      e.preventDefault();
      onEnter();
    }
  });
}

function setBtn(b: HTMLButtonElement, err: string | null, okTitle: string): void {
  b.disabled = !!err;
  b.title = err ?? okTitle;
}

export class ShopPanel extends Panel {
  private rows: Row[] = [];
  private trader: TraderMsg | null = null;
  private readonly title = el('div', { class: 'shop-trader' });
  private readonly coins = el('span', { class: 'shop-coins' });
  private readonly list = el('div', { class: 'shop-list' });
  private sig = '';
  /** show() called by setTrader: display without asking the server again. */
  private direct = false;
  /** A traderOpen was sent: the next S2C trader opens the panel (later updates never reopen it). */
  private pending = false;

  constructor(
    private readonly deps: ShopDeps,
    onClose: () => void,
  ) {
    super('🛍️ Thương nhân', 'panel-shop', onClose);
    this.body.append(
      this.title,
      el('div', { class: 'shop-head' }, [
        this.coins,
        el('span', { class: 'shop-note', text: 'Hàng càng ít càng đắt; thương nhân càng nhiều hàng càng mua rẻ. Hàng về dần theo thời gian.' }),
      ]),
      this.list,
      el('div', {
        class: 'hint',
        text: `Mỗi thương nhân bán đồ của vùng mình: đi nhiều nơi để có giá tốt. Mỗi lần mua hoặc bán tối đa ${SHOP_MAX_QTY} cái. Mua bán với người chơi khác thì vào Chợ ([[market]]).`,
      }),
    );
  }

  /** The nearest trader NPC within talk range, if any. */
  private nearestTrader(): NpcState | null {
    const p = this.deps.pos();
    let best: NpcState | null = null;
    let bd = Infinity;
    for (const n of this.deps.npcs()) {
      if (n.role !== 'trader') continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d <= RANGE && d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  private traderPos(): { x: number; y: number } | null {
    if (!this.trader) return null;
    for (const n of this.deps.npcs()) if (n.id === this.trader.npc) return n;
    return null;
  }

  /** B / menu / NPC service: ask the nearest trader for its shop; the panel opens when S2C trader arrives. */
  override show(): void {
    if (this.direct) {
      this.direct = false;
      super.show();
      return;
    }
    const n = this.nearestTrader();
    if (!n) {
      toast('Tìm 💰 thương nhân ở làng / trại / thành phố để mua bán', 'error');
      return;
    }
    this.pending = true;
    this.deps.send({ t: 'traderOpen', npc: n.id });
    if (this.trader?.npc === n.id) super.show();
  }

  /** S2C trader: (re)build the rows and open the panel when it is closed. */
  setTrader(m: TraderMsg): void {
    const same = this.trader?.npc === m.npc && this.trader.stock.map((e) => e.item).join() === m.stock.map((e) => e.item).join();
    this.trader = m;
    if (!same) this.build();
    else for (const r of this.rows) r.entry = m.stock.find((e) => e.item === r.item) ?? r.entry;
    if (!this.isOpen) {
      if (!this.pending) return;
      this.pending = false;
      this.direct = true;
      this.deps.open();
      this.direct = false;
    } else this.refresh(true);
  }

  private build(): void {
    const m = this.trader!;
    const r = REGIONS[m.region];
    this.title.replaceChildren(
      el('span', { class: 'shop-trader-name', text: `💰 ${m.name}` }),
      el('span', { class: 'shop-trader-loc', text: `${r.icon} ${r.name}${m.locName ? ` · ${m.locName}` : ''}` }),
    );
    this.rows = [];
    this.list.replaceChildren();
    for (const entry of m.stock) {
      const base = traderBasePrice(entry.item);
      if (base === null) continue;
      const item = entry.item;
      const d = ITEMS[item];
      const buyLabel = el('span', { class: 'shop-price buy' });
      const sellLabel = el('span', { class: 'shop-price sell' });
      const icon = el('div', { class: 'shop-icon' });
      setItemIcon(icon, item);
      bindTip(icon, () => itemTip({ item, qty: 1 }));
      const have = el('span', { class: 'shop-have' });
      const stock = el('span', { class: 'shop-stock' });
      const buyBtns = QUICK.map((n) => el('button', { class: 'btn btn-small', text: `×${n}`, onclick: () => this.buy(item, n) }));
      const qty = el('input', { type: 'number', min: 1, max: SHOP_MAX_QTY, value: 1, class: 'shop-qty', title: 'Số lượng muốn mua' });
      const buyQty = el('button', { class: 'btn btn-primary btn-small', onclick: () => this.buy(item, this.inputQty(qty)) });
      guardKeys(qty, () => this.buy(item, this.inputQty(qty)));
      qty.addEventListener('input', () => this.refresh(true));
      const sellBtns = QUICK.map((n) => el('button', { class: 'btn btn-small', text: `×${n}`, onclick: () => this.sell(item, n) }));
      const sellAll = el('button', { class: 'btn btn-small', text: 'Bán hết', onclick: () => this.sell(item, this.sellAllQty(item)) });
      this.list.append(
        el('div', { class: 'shop-row' }, [
          icon,
          el('div', { class: 'shop-info' }, [el('span', { class: 'shop-name', text: d.name }), stock, have]),
          el('div', { class: 'shop-actions' }, [
            el('div', { class: 'shop-group' }, [buyLabel, ...buyBtns, qty, buyQty]),
            el('div', { class: 'shop-group' }, [sellLabel, ...sellBtns, sellAll]),
          ]),
        ]),
      );
      this.rows.push({ item, entry, base, have, stock, buyBtns, qty, buyQty, sellBtns, sellAll, buyLabel, sellLabel });
    }
    if (!this.rows.length) this.list.append(el('div', { class: 'hint', text: 'Thương nhân này chưa có hàng.' }));
    this.sig = '';
  }

  private inputQty(input: HTMLInputElement): number {
    return Math.floor(Number(input.value));
  }

  private row(item: ItemId): Row | undefined {
    return this.rows.find((r) => r.item === item);
  }

  /** Why the trader's people do not sell this to the player yet, or null. */
  private locked(e: TraderStockEntry): string | null {
    if (!e.rank) return null;
    const need = REP_RANKS.find((r) => r.id === e.rank)!;
    return repRank(this.deps.rep?.(this.trader!.npc) ?? 0).at >= need.at ? null : `Chỉ bán cho người có danh tiếng ${need.icon} ${need.name} trở lên`;
  }

  /** Coins to buy qty units now, or null when qty is not valid / not in stock. */
  private buyCost(r: Row, qty: number): number | null {
    if (!(qty >= 1) || qty > SHOP_MAX_QTY || qty > r.entry.stock) return null;
    return traderBuyTotal(r.base, r.entry.stock, r.entry.max, qty, this.trader!.buy);
  }

  private sellGain(r: Row, qty: number): number {
    return traderSellTotal(r.base, r.entry.stock, r.entry.max, qty, this.trader!.sell);
  }

  /** Units the trader still buys (up to TRADER_OVERSTOCK × max). */
  private room(r: Row): number {
    return Math.max(0, Math.floor(r.entry.max * TRADER_OVERSTOCK - r.entry.stock));
  }

  private sellAllQty(item: ItemId): number {
    const r = this.row(item);
    if (!r) return 0;
    return Math.min(SHOP_MAX_QTY, countItem(this.deps.getInv(), item), this.room(r));
  }

  /** Why buying qty units would fail, or null when it would succeed. */
  private buyError(inv: Inventory, r: Row, qty: number): string | null {
    if (!(qty >= 1)) return 'Số lượng phải từ 1 trở lên';
    if (qty > SHOP_MAX_QTY) return `Mỗi lần mua tối đa ${SHOP_MAX_QTY}`;
    const no = this.locked(r.entry);
    if (no) return no;
    if (qty > r.entry.stock) return r.entry.stock > 0 ? `Chỉ còn ${r.entry.stock}` : 'Hết hàng, chờ hàng về';
    const cost = this.buyCost(r, qty)!;
    const coins = countItem(inv, 'coin');
    if (coins < cost) return `Không đủ xu: cần ${cost} ${COIN}, bạn có ${coins}`;
    const next = cloneInv(inv);
    removeItem(next, 'coin', cost);
    if (addItem(next, r.item, qty) > 0) return 'Túi đồ không đủ chỗ';
    return null;
  }

  /** Why selling qty units would fail, or null when it would succeed. */
  private sellError(inv: Inventory, r: Row, qty: number): string | null {
    const name = ITEMS[r.item].name;
    if (!(qty >= 1)) return `Bạn không có ${name}`;
    if (r.entry.noBuy) return 'Người này chỉ bán, không mua lại món đó';
    const have = countItem(inv, r.item);
    if (have < qty) return `Bạn chỉ có ${have} ${name}`;
    const room = this.room(r);
    if (room < qty) return room > 0 ? `Thương nhân chỉ mua thêm ${room}` : 'Thương nhân không cần thêm';
    const next = cloneInv(inv);
    removeItem(next, r.item, qty);
    if (addItem(next, 'coin', this.sellGain(r, qty)) > 0) return 'Túi đồ không đủ chỗ cho xu';
    return null;
  }

  private buy(item: ItemId, qty: number): void {
    const r = this.row(item);
    if (!r || !this.trader) return;
    const err = this.buyError(this.deps.getInv(), r, qty);
    if (err) {
      toast(err, 'error');
      return;
    }
    this.deps.send({ t: 'shopBuy', item, qty, npc: this.trader.npc });
  }

  private sell(item: ItemId, qty: number): void {
    const r = this.row(item);
    if (!r || !this.trader) return;
    const err = this.sellError(this.deps.getInv(), r, qty);
    if (err) {
      toast(err, 'error');
      return;
    }
    this.deps.send({ t: 'shopSell', item, qty, npc: this.trader.npc });
  }

  refresh(force = false): void {
    if (!this.isOpen || !this.trader) return;
    // Walked away from the trader: close.
    const tp = this.traderPos();
    const p = this.deps.pos();
    if (!tp || Math.hypot(tp.x - p.x, tp.y - p.y) > RANGE + 1) {
      this.hide();
      toast('Đã rời xa thương nhân', 'info');
      return;
    }
    const inv = this.deps.getInv();
    let sig = '';
    for (const s of inv) sig += s ? `${s.item}:${s.qty},` : '-,';
    for (const r of this.rows) sig += `|${r.qty.value}:${r.entry.stock}`;
    const { buy, sell } = this.trader;
    sig += `|${buy}|${sell}|${this.deps.rep?.(this.trader.npc)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.coins.textContent = `${COIN} Xu của bạn: ${countItem(inv, 'coin')}${Math.abs(buy - 1) > 0.004 ? ` · mua ${buy < 1 ? 'rẻ' : 'đắt'} hơn ${Math.round(Math.abs(buy - 1) * 100)}%` : ''}`;
    for (const r of this.rows) {
      const name = ITEMS[r.item].name;
      const e = r.entry;
      const unitBuy = Math.max(1, Math.ceil(traderBuyUnit(r.base, e.stock, e.max) * buy - 1e-9));
      const unitSell = Math.max(1, Math.floor(traderSellUnit(r.base, e.stock, e.max) * sell + 1e-9));
      r.stock.textContent = `Kho: ${e.stock}/${e.max}`;
      r.stock.classList.toggle('low', e.stock < e.max * 0.25);
      r.buyLabel.textContent = this.locked(e) ? `🔒 ${unitBuy} ${COIN}` : e.stock > 0 ? `Mua ${unitBuy} ${COIN}` : 'Hết hàng';
      r.buyLabel.title = `Giá gốc ${r.base} ${COIN}. Hàng càng ít càng đắt (tối đa gấp đôi).${buy < 1 ? ' Rẻ hơn nhờ thân quen, danh tiếng hoặc thiên phú.' : buy > 1 ? ' Đắt hơn vì tộc này chưa tin bạn.' : ''}`;
      r.buyLabel.classList.toggle('pricey', unitBuy > r.base);
      r.sellLabel.parentElement!.classList.toggle('hidden', !!e.noBuy);
      r.sellLabel.textContent = `Bán ${unitSell} ${COIN}`;
      r.sellLabel.title = `Thương nhân trả tối đa một nửa giá gốc, ít hơn khi kho đã nhiều.${sell > 1 ? ' Đắt hơn nhờ thiên phú Thương nhân.' : sell < 1 ? ' Ít hơn vì tộc này chưa tin bạn.' : ''}`;
      const have = countItem(inv, r.item);
      r.have.textContent = `Đang có: ${have}`;
      QUICK.forEach((n, i) => {
        const c = this.buyCost(r, n);
        setBtn(r.buyBtns[i]!, this.buyError(inv, r, n), `Mua ${n} ${name}: ${c ?? '?'} ${COIN}`);
        setBtn(r.sellBtns[i]!, this.sellError(inv, r, n), `Bán ${n} ${name}: +${this.sellGain(r, n)} ${COIN}`);
      });
      const q = this.inputQty(r.qty);
      const c = this.buyCost(r, q);
      r.buyQty.textContent = c !== null ? `Mua (${c} ${COIN})` : 'Mua';
      setBtn(r.buyQty, this.buyError(inv, r, q), c !== null ? `Mua ${q} ${name}: ${c} ${COIN}` : '');
      const all = this.sellAllQty(r.item);
      setBtn(r.sellAll, all > 0 ? this.sellError(inv, r, all) : have > 0 ? 'Thương nhân không cần thêm' : `Bạn không có ${name}`, `Bán ${all} ${name}: +${this.sellGain(r, all)} ${COIN}`);
    }
  }
}
