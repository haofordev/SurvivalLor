/**
 * "🤝 Góp nguyên liệu" (shared/party.ts): what the next level of a house or crafting building needs, what is in its fund, and
 * buttons that put more in from the bag. Rows are kept while the numbers change, so repeated presses never miss.
 */
import { ITEMS, countItem, fundXp } from '../../../shared/index';
import type { C2S, Cost, Inventory, ItemId } from '../../../shared/index';
import { el } from '../util/dom';
import { inlineIcon } from './itemCard';
import './party.css';

export interface FundView {
  /** Building the fund belongs to (house: the core). */
  id: string;
  /** Level it is for. */
  to: number;
  /** null = highest level reached. */
  cost: Cost | null;
  fund: Cost | undefined;
  own: boolean;
  /** Why nothing can be given now ('' = it can). */
  why: string;
}

interface Row {
  item: ItemId;
  root: HTMLElement;
  num: HTMLElement;
  fill: HTMLElement;
  bag: HTMLElement;
  one: HTMLButtonElement;
  all: HTMLButtonElement;
}

export class FundBox {
  readonly root = el('div', { class: 'fd' });
  private readonly head = el('div', { class: 'fd-head' });
  private readonly list = el('div', { class: 'fd-list' });
  private readonly note = el('div', { class: 'muted' });
  private rows: Row[] = [];
  private view: FundView | null = null;
  private key = '';

  constructor(private readonly d: { getInv(): Inventory; send(msg: C2S): void }) {
    this.root.append(this.head, this.list, this.note);
  }

  set(v: FundView | null): void {
    this.view = v;
    this.root.classList.toggle('hidden', !v);
    if (!v) return;
    const items = Object.entries(v.cost ?? {}) as [ItemId, number][];
    const key = `${v.id}|${v.to}|${items.map(([i]) => i).join()}`;
    if (key !== this.key) {
      this.key = key;
      this.rows = items.map(([i]) => this.row(i));
      this.list.replaceChildren(...this.rows.map((r) => r.root));
    }
    const text = (n: HTMLElement, t: string) => {
      if (n.textContent !== t) n.textContent = t;
    };
    text(this.head, v.cost ? `Quỹ để lên cấp ${v.to}` : '👑 Đã đạt cấp cao nhất, không cần góp nữa');
    const inv = this.d.getInv();
    for (const r of this.rows) {
      const need = v.cost?.[r.item] ?? 0;
      const got = Math.min(need, v.fund?.[r.item] ?? 0);
      const bag = countItem(inv, r.item);
      const can = Math.min(need - got, bag);
      r.root.classList.toggle('full', got >= need);
      text(r.num, `${got}/${need}`);
      r.fill.style.width = `${(100 * got) / Math.max(1, need)}%`;
      text(r.bag, got >= need ? '✔ Đủ' : `túi có ${bag}`);
      r.one.disabled = r.all.disabled = can <= 0 || !!v.why;
      text(r.all, can > 1 ? `Góp ${can}` : 'Góp hết');
      r.one.classList.toggle('hidden', got >= need);
      r.all.classList.toggle('hidden', got >= need);
    }
    text(this.note, !v.cost ? '' : v.why || (v.own ? 'Người được dùng công trình góp được vào đây. Khi nâng cấp, quỹ được dùng trước, thiếu bao nhiêu mới lấy trong túi.' : `Đồ đã góp không lấy lại được. Bạn được XP: cứ ${Math.round(100 / fundXp(100))} món được 1 XP (không tính xu).`));
  }

  private give(item: ItemId, all: boolean): void {
    const v = this.view;
    if (!v?.cost) return;
    const left = (v.cost[item] ?? 0) - (v.fund?.[item] ?? 0);
    const qty = Math.min(left, countItem(this.d.getInv(), item), all ? Infinity : 1);
    if (qty > 0) this.d.send({ t: 'fundGive', id: v.id, item, qty });
  }

  private row(item: ItemId): Row {
    const num = el('b', { class: 'fd-num' });
    const fill = el('i');
    const bag = el('small', { class: 'fd-bag' });
    const one = el('button', { class: 'btn btn-small', type: 'button', text: '+1', onclick: () => this.give(item, false) });
    const all = el('button', { class: 'btn btn-small btn-primary', type: 'button', onclick: () => this.give(item, true) });
    const root = el('div', { class: 'fd-row', 'data-item': item }, [
      el('span', { class: 'fd-name' }, [inlineIcon(item), ` ${ITEMS[item].name}`]),
      el('div', { class: 'fd-mid' }, [el('div', { class: 'fd-track' }, [fill]), num]),
      bag,
      el('div', { class: 'fd-btns' }, [one, all]),
    ]);
    return { item, root, num, fill, bag, one, all };
  }
}

/** Bag plus fund, for the cost checks of the upgrade buttons. */
export function withFund(inv: Inventory, fund: Cost | undefined): Inventory {
  return fund ? [...inv, ...(Object.entries(fund) as [ItemId, number][]).map(([item, qty]) => ({ item, qty }))] : inv;
}
