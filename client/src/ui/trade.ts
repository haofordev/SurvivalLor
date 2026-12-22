/**
 * Direct trade window (giao dịch, shared/trade.ts): own offer (editable) and the other side's (read-only), each
 * with its ready flag, and the own bag to pick from. The server's TradeState is the truth: every edit sends the
 * whole offer (tradeOffer) and the window shows the next state. Closing the window cancels the trade
 * (tradeCancel), except when the server ended it (`trade: null` → serverClosed).
 */
import { INV_MAX, ITEMS, TRADE_MAX_QTY, TRADE_MAX_SLOTS, addSlot, countVariant, holdsOffer, itemLabel, mergeOffer, offerLevel, removeVariant, slotRarity } from '../../../shared/index';
import type { C2S, Inventory, Slot, TradeState } from '../../../shared/index';
import { el } from '../util/dom';
import { setItemIcon } from './itemCard';
import { itemTip, renderSlot, showInvCell, setDurBar, setTierBadge, setLevelBadge, setRarity, slotNameEl } from './items';
import { Panel } from './panel';
import { toast } from './toast';
import { bindTip } from './tooltip';
import './trade.css';

export interface TradeDeps {
  getInv(): Inventory;
  send(msg: C2S): void;
}

/** Typing a quantity sends the offer this long after the last keystroke. */
const TYPE_DEBOUNCE_MS = 250;
/** A sent offer the server never confirmed (refused with an error toast): show the server's offer again after this. */
const PENDING_TIMEOUT_MS = 1500;

/** Offer entry identity: item + upgrade level. */
// Identity = item + level + rarity + affixes (sameVariant in shared/trade.ts): two swords of different rarity are two rows.
const keyOf = (s: Slot): string => `${s.item}:${offerLevel(s)}:${s.rar ?? 0}:${(s.aff ?? []).map((a) => `${a.id}${a.v}`).sort().join('.')}`;
const offerSig = (o: readonly Slot[]): string => o.map((s) => `${keyOf(s)}x${s.qty}`).join(',');
const cloneOffer = (o: readonly Slot[]): Slot[] => o.map((s) => ({ ...s }));

interface OfferRow {
  root: HTMLElement;
  input: HTMLInputElement;
  held: HTMLElement;
}

interface Cell {
  root: HTMLElement;
  icon: HTMLElement;
  qty: HTMLElement;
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

export class TradePanel extends Panel {
  private state: TradeState | null = null;
  /** Own offer edited here but not yet confirmed by a state: shown instead of state.mine. */
  private pending: Slot[] | null = null;
  /** Signature of the last offer sent and not yet seen in a state. */
  private sentSig: string | null = null;
  private sentAt = 0;
  private sendTimer = 0;
  /** A trade this player closed: late states for it are ignored. */
  private cancelledId: string | null = null;
  /** True while the server ends the trade: hide() must not send tradeCancel. */
  private silent = false;
  private theirSig: string | null = null;
  private sig = '';

  private readonly withLine = el('div', { class: 'tr-with' });
  private readonly myCol: HTMLElement;
  private readonly theirCol: HTMLElement;
  private readonly myBadge = el('span', { class: 'tr-ready' });
  private readonly theirBadge = el('span', { class: 'tr-ready' });
  private readonly theirTitle = el('span', { class: 'tr-col-title' });
  private readonly myList = el('div', { class: 'tr-list' });
  private readonly myEmpty = el('div', { class: 'tr-empty', text: 'Bấm vào một ô trong túi đồ bên dưới để đưa vào giao dịch.' });
  private readonly myCount = el('div', { class: 'tr-count' });
  private readonly theirList = el('div', { class: 'tr-list' });
  private readonly rows = new Map<string, OfferRow>();
  private readonly cells: Cell[] = [];
  private readonly status = el('div', { class: 'tr-status' });
  private readonly warn = el('div', { class: 'tr-warn hidden' });
  private readonly readyBtn: HTMLButtonElement;

  constructor(
    private readonly deps: TradeDeps,
    onClose: () => void,
  ) {
    super('🤝 Giao dịch', 'panel-trade', onClose);

    this.myCol = el('div', { class: 'tr-col' }, [
      el('div', { class: 'tr-col-head' }, [el('span', { class: 'tr-col-title', text: 'Bạn đưa' }), this.myBadge]),
      this.myList,
      this.myEmpty,
      this.myCount,
    ]);
    this.theirCol = el('div', { class: 'tr-col' }, [el('div', { class: 'tr-col-head' }, [this.theirTitle, this.theirBadge]), this.theirList]);

    const bag = el('div', { class: 'tr-bag' });
    for (let i = 0; i < INV_MAX; i++) {
      const icon = el('span', { class: 'slot-icon' });
      const qty = el('span', { class: 'slot-qty' });
      const root = el('div', { class: 'slot' }, [icon, qty]);
      root.addEventListener('click', () => this.addFromBag(i));
      bindTip(root, () => itemTip(this.deps.getInv()[i], 'Bấm để đưa vào giao dịch'));
      bag.append(root);
      this.cells.push({ root, icon, qty });
    }

    this.readyBtn = el('button', { class: 'btn btn-primary', onclick: () => this.toggleReady() });
    this.body.append(
      this.withLine,
      el('div', { class: 'tr-cols' }, [this.myCol, this.theirCol]),
      el('div', { class: 'section-title', text: 'Túi đồ của bạn' }),
      bag,
      this.status,
      this.warn,
      el('div', { class: 'tr-actions' }, [el('button', { class: 'btn btn-danger', text: 'Hủy giao dịch', onclick: onClose }), this.readyBtn]),
      el('div', {
        class: 'hint',
        text: 'Mọi thay đổi đều bỏ dấu sẵn sàng của cả hai. Giao dịch chỉ xong khi cả hai cùng bấm Sẵn sàng. Đóng bảng này là hủy giao dịch.',
      }),
    );
  }

  /** Whether a state from the server should open / update the window (not one this player just cancelled). */
  wants(t: TradeState): boolean {
    return t.id !== this.cancelledId;
  }

  /** New or updated trade state: shows the window if hidden. */
  setTrade(t: TradeState): void {
    if (!this.state || this.state.id !== t.id) {
      this.resetLocal();
      this.rows.clear();
      this.myList.replaceChildren();
    }
    this.state = t;
    const mine = offerSig(t.mine);
    if (this.sentSig !== null && mine === this.sentSig) {
      this.sentSig = null;
      // Confirmed, and nothing newer is waiting to be sent.
      if (!this.sendTimer && this.pending && offerSig(this.pending) === mine) this.pending = null;
    }
    const theirs = offerSig(t.theirs);
    if (this.theirSig !== null && theirs !== this.theirSig) this.flashTheirs();
    this.theirSig = theirs;
    if (this.isOpen) this.refresh(true);
    else this.show();
  }

  /** The server ended the trade (done, cancelled, the other side left): close without sending tradeCancel. */
  serverClosed(): void {
    if (!this.isOpen) {
      this.state = null;
      this.resetLocal();
      return;
    }
    this.silent = true;
    this.hide();
    this.silent = false;
  }

  hide(): void {
    super.hide();
    if (this.state && !this.silent) {
      this.cancelledId = this.state.id;
      this.deps.send({ t: 'tradeCancel' });
    }
    this.state = null;
    this.resetLocal();
  }

  private resetLocal(): void {
    window.clearTimeout(this.sendTimer);
    this.sendTimer = 0;
    this.pending = null;
    this.sentSig = null;
    this.theirSig = null;
    this.theirCol.classList.remove('flash');
  }

  /** The own offer as the player sees it: the edit in flight, else the server's. */
  private get offer(): Slot[] {
    return this.pending ?? this.state?.mine ?? [];
  }

  private get syncing(): boolean {
    return this.pending !== null || this.sentSig !== null;
  }

  // ---------------------------------------------------------------- editing

  /** Replaces the own offer; clicks send at once, typing after TYPE_DEBOUNCE_MS. */
  private setOffer(next: Slot[], typing = false): void {
    if (!this.state) return;
    this.pending = mergeOffer(next);
    window.clearTimeout(this.sendTimer);
    this.sendTimer = 0;
    if (typing) this.sendTimer = window.setTimeout(() => this.flush(), TYPE_DEBOUNCE_MS);
    else this.flush();
    this.refresh(true);
  }

  private flush(): void {
    window.clearTimeout(this.sendTimer);
    this.sendTimer = 0;
    if (!this.state || !this.pending) return;
    const sig = offerSig(this.pending);
    // Same as what the server has (or is about to have): sending again would only clear both ready flags.
    if (sig === (this.sentSig ?? offerSig(this.state.mine))) {
      if (this.sentSig === null) this.pending = null;
      this.refresh(true);
      return;
    }
    this.sentSig = sig;
    this.sentAt = performance.now();
    this.deps.send({ t: 'tradeOffer', items: cloneOffer(this.pending) });
  }

  private addFromBag(i: number): void {
    if (!this.state) return;
    const inv = this.deps.getInv();
    const s = inv[i];
    if (!s) return;
    const lvl = offerLevel(s);
    const key = keyOf(s);
    const label = itemLabel(s.item, lvl);
    const offer = this.offer;
    const cur = offer.find((o) => keyOf(o) === key);
    const add = Math.min(TRADE_MAX_QTY, countVariant(inv, s)) - (cur?.qty ?? 0);
    if (add <= 0) {
      toast(`Đã đưa hết ${label} vào giao dịch`, 'info', 2000);
      return;
    }
    if (!cur && offer.length >= TRADE_MAX_SLOTS) {
      toast(`Mỗi bên đưa tối đa ${TRADE_MAX_SLOTS} loại vật phẩm`, 'error');
      return;
    }
    const entry: Slot = { item: s.item, qty: add };
    if (lvl > 0) entry.lvl = lvl;
    if (s.rar) entry.rar = s.rar;
    if (s.aff?.length) entry.aff = s.aff.map((a) => ({ ...a }));
    this.setOffer([...cloneOffer(offer), entry]);
  }

  private setQty(key: string, input: HTMLInputElement): void {
    const q = Math.floor(Number(input.value));
    if (!(q >= 1)) return; // empty or 0 while typing: wait (blur restores the offer's value)
    const entry = this.offer.find((o) => keyOf(o) === key);
    if (!entry) return;
    const held = countVariant(this.deps.getInv(), entry);
    const max = Math.max(1, Math.min(TRADE_MAX_QTY, held));
    const qty = Math.min(q, max);
    if (qty !== q) input.value = String(qty);
    if (qty === entry.qty) return;
    this.setOffer(
      this.offer.map((o) => (keyOf(o) === key ? { ...o, qty } : { ...o })),
      true,
    );
  }

  private remove(key: string): void {
    this.setOffer(this.offer.filter((o) => keyOf(o) !== key).map((o) => ({ ...o })));
  }

  private toggleReady(): void {
    const t = this.state;
    if (!t || this.syncing) return;
    this.deps.send({ t: 'tradeReady', ready: !t.myReady, rev: t.rev });
  }

  /** Their offer changed: make it impossible to miss (last-second swaps). */
  private flashTheirs(): void {
    this.theirCol.classList.remove('flash');
    void this.theirCol.offsetWidth; // restart the CSS animation
    this.theirCol.classList.add('flash');
  }

  // ---------------------------------------------------------------- rendering

  refresh(force = false): void {
    if (!this.isOpen) return;
    const t = this.state;
    if (!t) return;
    // A sent offer the server refused (toast) never comes back: show the server's offer again.
    if (this.sentSig !== null && !this.sendTimer && performance.now() - this.sentAt > PENDING_TIMEOUT_MS) {
      this.sentSig = null;
      this.pending = null;
      force = true;
    }
    const inv = this.deps.getInv();
    const offer = this.offer;
    let invSig = '';
    for (const s of inv) invSig += s ? `${s.item}:${s.qty}:${s.lvl ?? 0}:${s.rar ?? 0},` : '-,';
    const sig = `${t.id}|${t.rev}|${t.myReady ? 1 : 0}${t.theirReady ? 1 : 0}|${offerSig(offer)}|${offerSig(t.theirs)}|${this.syncing ? 1 : 0}|${invSig}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.withLine.replaceChildren('Giao dịch với ', el('b', { text: t.withName }), t.withName !== t.with ? el('span', { class: 'muted', text: ` (${t.with})` }) : '');
    this.theirTitle.textContent = `${t.withName} đưa`;
    this.setBadge(this.myBadge, this.myCol, t.myReady);
    this.setBadge(this.theirBadge, this.theirCol, t.theirReady);

    this.renderMine(offer, inv);
    this.renderTheirs(t.theirs);
    this.renderBag(inv, offer);
    this.renderStatus(t, offer, inv);
  }

  private setBadge(badge: HTMLElement, col: HTMLElement, ready: boolean): void {
    badge.textContent = ready ? '✔ Sẵn sàng' : '⏳ Chưa sẵn sàng';
    badge.classList.toggle('on', ready);
    col.classList.toggle('ready', ready);
  }

  /** Own offer rows, keyed by item + level so the quantity field being typed in is never replaced. */
  private renderMine(offer: Slot[], inv: Inventory): void {
    const keys = offer.map(keyOf);
    for (const [k, r] of this.rows) {
      if (keys.includes(k)) continue;
      r.root.remove();
      this.rows.delete(k);
    }
    const order: HTMLElement[] = [];
    for (const s of offer) {
      const k = keyOf(s);
      let r = this.rows.get(k);
      if (!r) {
        r = this.makeRow(s, k);
        this.rows.set(k, r);
      }
      const held = countVariant(inv, s);
      r.input.max = String(Math.max(1, Math.min(TRADE_MAX_QTY, held)));
      if (document.activeElement !== r.input) r.input.value = String(s.qty);
      r.held.textContent = `/ ${held}`;
      const short = held < s.qty;
      r.root.classList.toggle('short', short);
      r.root.title = short ? `Bạn chỉ còn ${held} ${itemLabel(s.item, offerLevel(s))}: giảm số lượng hoặc bỏ ra` : '';
      order.push(r.root);
    }
    // Re-append only when the order changed: moving a focused input would blur it.
    const cur = Array.from(this.myList.children);
    if (cur.length !== order.length || cur.some((c, i) => c !== order[i])) this.myList.replaceChildren(...order);
    this.myEmpty.classList.toggle('hidden', offer.length > 0);
    this.myCount.textContent = `${offer.length}/${TRADE_MAX_SLOTS} loại`;
  }

  private makeRow(s: Slot, key: string): OfferRow {
    const lvl = offerLevel(s);
    const icon = el('span', { class: 'tr-icon' });
    setItemIcon(icon, s.item);
    setTierBadge(icon, s);
    setDurBar(icon, s);
    setLevelBadge(icon, lvl);
    setRarity(icon, slotRarity(s));
    bindTip(icon, () => itemTip({ ...s, qty: 1 }));
    const input = el('input', { type: 'number', min: 1, max: TRADE_MAX_QTY, value: s.qty, class: 'tr-qty', title: 'Số lượng đưa ra' });
    guardKeys(input, () => {
      this.setQty(key, input);
      this.flush();
      input.blur();
    });
    input.addEventListener('input', () => this.setQty(key, input));
    input.addEventListener('blur', () => {
      if (this.sendTimer) this.flush();
      this.refresh(true); // an empty / invalid field shows the offer's quantity again
    });
    const held = el('span', { class: 'tr-held' });
    const root = el('div', { class: 'tr-row' }, [
      icon,
      slotNameEl(s, 'tr-name'),
      input,
      held,
      el('button', { class: 'tr-del', text: '✕', title: 'Bỏ ra', onclick: () => this.remove(key) }),
    ]);
    return { root, input, held };
  }

  private renderTheirs(theirs: Slot[]): void {
    if (!theirs.length) {
      this.theirList.replaceChildren(el('div', { class: 'tr-empty', text: 'Chưa đưa gì.' }));
      return;
    }
    this.theirList.replaceChildren(
      ...theirs.map((s) => {
        const lvl = offerLevel(s);
        const icon = el('span', { class: 'tr-icon' });
    setItemIcon(icon, s.item);
    setTierBadge(icon, s);
    setDurBar(icon, s);
        setLevelBadge(icon, lvl);
        setRarity(icon, slotRarity(s));
        bindTip(icon, () => itemTip(s));
        return el('div', { class: 'tr-row' }, [icon, slotNameEl(s, 'tr-name'), el('span', { class: 'tr-amount', text: `×${s.qty}` })]);
      }),
    );
  }

  private renderBag(inv: Inventory, offer: Slot[]): void {
    const keys = new Set(offer.map(keyOf));
    this.cells.forEach((c, i) => {
      const s = inv[i];
      showInvCell(c.root, i, inv.length);
      renderSlot(c.icon, c.qty, s);
      c.root.classList.toggle('empty', !s);
      c.root.classList.toggle('in-offer', !!s && keys.has(keyOf(s)));
    });
  }

  private renderStatus(t: TradeState, offer: Slot[], inv: Inventory): void {
    const problems: string[] = [];
    if (!holdsOffer(inv, offer)) problems.push('⚠ Bạn không còn đủ đồ đã đưa ra (dòng đỏ): giảm số lượng hoặc bỏ ra.');
    // Own side of applyTrade: give the own offer, then take theirs.
    const after = inv.map((s) => (s ? { ...s } : null));
    for (const s of offer) removeVariant(after, s, s.qty);
    if (t.theirs.some((s) => addSlot(after, s) > 0)) problems.push('⚠ Túi đồ của bạn không đủ chỗ cho đồ nhận về: dọn bớt túi rồi mới bấm Sẵn sàng.');
    this.warn.replaceChildren(...problems.map((p) => el('div', { text: p })));
    this.warn.classList.toggle('hidden', !problems.length);

    const empty = !offer.length && !t.theirs.length;
    let status = '';
    if (t.myReady && t.theirReady) status = '✔ Cả hai đã sẵn sàng…';
    else if (t.myReady) status = `⏳ Đang chờ ${t.withName} bấm Sẵn sàng…`;
    else if (t.theirReady) status = `${t.withName} đã sẵn sàng: kiểm tra kỹ rồi bấm Sẵn sàng.`;
    else if (empty) status = 'Chọn đồ muốn đưa, hoặc chờ bên kia đưa ra.';
    this.status.textContent = status;
    this.status.classList.toggle('ok', t.myReady && t.theirReady);
    this.status.classList.toggle('hidden', !status);

    const b = this.readyBtn;
    if (this.syncing) {
      b.textContent = '⏳ Đang cập nhật…';
      b.className = 'btn';
      b.disabled = true;
      b.title = '';
    } else if (t.myReady) {
      b.textContent = 'Bỏ sẵn sàng';
      b.className = 'btn';
      b.disabled = false;
      b.title = 'Bỏ dấu sẵn sàng để sửa lại';
    } else {
      b.textContent = '✔ Sẵn sàng';
      b.className = 'btn btn-primary';
      b.disabled = empty;
      b.title = empty ? 'Chưa bên nào đưa gì' : 'Đồng ý với giao dịch như đang hiện';
    }
  }
}
