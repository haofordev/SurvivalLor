/**
 * Shop (Cửa hàng, key B): buy SHOP_ITEMS for coins and sell them back at half price (shopSellPrice).
 * Round B (2026-12-18): prices shown and checked are the player's own (shopBuyPriceFor / shopSellPriceFor with the
 * Trả giá / Thương nhân talents), the same helpers the server uses. Usable anywhere. The server is authoritative; buttons are disabled when the request could not succeed.
 */
import { ITEMS, SHOP_ITEMS, SHOP_MAX_QTY, addItem, countItem, removeItem, shopBuyPriceFor, shopSellPriceFor } from '../../../shared/index';
import type { C2S, Inventory, ItemId, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { itemTip } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';
import './shop.css';

export interface ShopDeps {
  getInv(): Inventory;
  send(msg: C2S): void;
  /** Own talent effects (shop prices: shopBuyMult, shopSellMult). Missing = list prices. */
  getEffects?(): Pick<TalentEffects, 'shopBuyMult' | 'shopSellMult'>;
}

const NO_TALENTS = { shopBuyMult: 1, shopSellMult: 1 };

/** Quick quantities for the buy / sell buttons. */
const QUICK = [1, 10, 100];
const COIN = ITEMS.coin.icon;

interface Row {
  item: ItemId;
  /** Coins per unit to buy. */
  buy: number;
  /** Coins per unit the shop pays. */
  sell: number;
  have: HTMLElement;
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

/** Why buying qty units would fail, or null when it would succeed (coins held, the result fits the bag). */
function buyError(inv: Inventory, item: ItemId, qty: number, price: number): string | null {
  if (!(qty >= 1)) return 'Số lượng phải từ 1 trở lên';
  if (qty > SHOP_MAX_QTY) return `Mỗi lần mua tối đa ${SHOP_MAX_QTY}`;
  const cost = qty * price;
  const coins = countItem(inv, 'coin');
  if (coins < cost) return `Không đủ xu: cần ${cost} ${COIN}, bạn có ${coins}`;
  const next = cloneInv(inv);
  removeItem(next, 'coin', cost);
  if (addItem(next, item, qty) > 0) return 'Túi đồ không đủ chỗ';
  return null;
}

/** Why selling qty units would fail, or null when it would succeed (items held, the coins fit the bag). */
function sellError(inv: Inventory, item: ItemId, qty: number, price: number): string | null {
  if (!(qty >= 1)) return `Bạn không có ${ITEMS[item].name}`;
  const have = countItem(inv, item);
  if (have < qty) return `Bạn chỉ có ${have} ${ITEMS[item].name}`;
  const next = cloneInv(inv);
  removeItem(next, item, qty);
  if (addItem(next, 'coin', qty * price) > 0) return 'Túi đồ không đủ chỗ cho xu';
  return null;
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
  private readonly rows: Row[] = [];
  private readonly coins = el('span', { class: 'shop-coins' });
  private sig = '';

  constructor(
    private readonly deps: ShopDeps,
    onClose: () => void,
  ) {
    super('🛍️ Cửa hàng', 'panel-shop', onClose);
    const list = el('div', { class: 'shop-list' });
    for (const entry of SHOP_ITEMS) {
      const d = ITEMS[entry.item];
      const sell = shopSellPriceFor(entry.item, NO_TALENTS) ?? 0;
      const buyLabel = el('span', { class: 'shop-price buy' });
      const sellLabel = el('span', { class: 'shop-price sell' });
      const icon = el('div', { class: 'shop-icon', text: d.icon });
      bindTip(icon, () => itemTip({ item: entry.item, qty: 1 }));
      const have = el('span', { class: 'shop-have' });
      const buyBtns = QUICK.map((n) => el('button', { class: 'btn btn-small', text: `×${n}`, onclick: () => this.buy(entry.item, n) }));
      const qty = el('input', { type: 'number', min: 1, max: SHOP_MAX_QTY, value: 1, class: 'shop-qty', title: 'Số lượng muốn mua' });
      const buyQty = el('button', { class: 'btn btn-primary btn-small', onclick: () => this.buy(entry.item, this.inputQty(qty)) });
      guardKeys(qty, () => this.buy(entry.item, this.inputQty(qty)));
      qty.addEventListener('input', () => this.refresh(true));
      const sellBtns = QUICK.map((n) => el('button', { class: 'btn btn-small', text: `×${n}`, onclick: () => this.sell(entry.item, n) }));
      const sellAll = el('button', {
        class: 'btn btn-small',
        text: 'Bán hết',
        onclick: () => this.sell(entry.item, Math.min(SHOP_MAX_QTY, countItem(this.deps.getInv(), entry.item))),
      });
      list.append(
        el('div', { class: 'shop-row' }, [
          icon,
          el('div', { class: 'shop-info' }, [el('span', { class: 'shop-name', text: d.name }), have]),
          el('div', { class: 'shop-actions' }, [
            el('div', { class: 'shop-group' }, [buyLabel, ...buyBtns, qty, buyQty]),
            el('div', { class: 'shop-group' }, [sellLabel, ...sellBtns, sellAll]),
          ]),
        ]),
      );
      this.rows.push({ item: entry.item, buy: entry.price, sell, have, buyBtns, qty, buyQty, sellBtns, sellAll, buyLabel, sellLabel });
    }
    this.body.append(
      el('div', { class: 'shop-head' }, [this.coins, el('span', { class: 'shop-note', text: 'Cửa hàng mua lại bằng một nửa giá bán' })]),
      list,
      el('div', { class: 'hint', text: `Dùng được ở mọi nơi. Mỗi lần mua hoặc bán tối đa ${SHOP_MAX_QTY} cái. Mua bán với người chơi khác thì vào Chợ (K).` }),
    );
  }

  private inputQty(input: HTMLInputElement): number {
    return Math.floor(Number(input.value));
  }

  private buy(item: ItemId, qty: number): void {
    const price = this.rows.find((r) => r.item === item)?.buy ?? 0;
    const err = buyError(this.deps.getInv(), item, qty, price);
    if (err) {
      toast(err, 'error');
      return;
    }
    this.deps.send({ t: 'shopBuy', item, qty });
  }

  private sell(item: ItemId, qty: number): void {
    const price = this.rows.find((r) => r.item === item)?.sell ?? 0;
    const err = sellError(this.deps.getInv(), item, qty, price);
    if (err) {
      toast(err, 'error');
      return;
    }
    this.deps.send({ t: 'shopSell', item, qty });
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    // Whether a request fits depends on the slot layout, not only on the counts.
    let sig = '';
    for (const s of inv) sig += s ? `${s.item}:${s.qty},` : '-,';
    for (const r of this.rows) sig += `|${r.qty.value}`;
    const eff = this.deps.getEffects?.() ?? NO_TALENTS;
    sig += `|${eff.shopBuyMult}|${eff.shopSellMult}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.coins.textContent = `${COIN} Xu của bạn: ${countItem(inv, 'coin')}`;
    for (const r of this.rows) {
      const name = ITEMS[r.item].name;
      const list = SHOP_ITEMS.find((e) => e.item === r.item)?.price ?? r.buy;
      r.buy = shopBuyPriceFor(r.item, eff) ?? list;
      r.sell = shopSellPriceFor(r.item, eff) ?? 0;
      r.buyLabel.textContent = `Mua ${r.buy} ${COIN}/cái`;
      r.buyLabel.classList.toggle('discount', r.buy < list);
      r.buyLabel.title = r.buy < list ? `Giá gốc ${list} ${COIN}, rẻ hơn nhờ thiên phú Trả giá` : '';
      const base = shopSellPriceFor(r.item, NO_TALENTS) ?? 0;
      r.sellLabel.textContent = `Bán ${r.sell} ${COIN}/cái`;
      r.sellLabel.classList.toggle('discount', r.sell > base);
      r.sellLabel.title = r.sell > base ? `Giá gốc ${base} ${COIN}, đắt hơn nhờ thiên phú Thương nhân` : '';
      const have = countItem(inv, r.item);
      r.have.textContent = `Đang có: ${have}`;
      QUICK.forEach((n, i) => {
        setBtn(r.buyBtns[i], buyError(inv, r.item, n, r.buy), `Mua ${n} ${name}: ${n * r.buy} ${COIN}`);
        setBtn(r.sellBtns[i], sellError(inv, r.item, n, r.sell), `Bán ${n} ${name}: +${n * r.sell} ${COIN}`);
      });
      const q = this.inputQty(r.qty);
      const valid = q >= 1 && q <= SHOP_MAX_QTY;
      r.buyQty.textContent = valid ? `Mua (${q * r.buy} ${COIN})` : 'Mua';
      setBtn(r.buyQty, buyError(inv, r.item, q, r.buy), valid ? `Mua ${q} ${name}: ${q * r.buy} ${COIN}` : '');
      const all = Math.min(SHOP_MAX_QTY, have);
      setBtn(r.sellAll, all > 0 ? sellError(inv, r.item, all, r.sell) : `Bạn không có ${name}`, `Bán ${all} ${name}: +${all * r.sell} ${COIN}`);
    }
  }
}
