/** Market (Chợ): browse open listings, post an offer (barter: give X for Y), manage own listings. */
import { ITEMS, MARKET_MAX_QTY, countItem, isPlainSlot, marketOrderLimit } from '../../../shared/index';
import type { C2S, Inventory, ItemId, MarketListing, Slot } from '../../../shared/index';
import { nameColor } from '../util/color';
import { el } from '../util/dom';
import { inlineIcon } from './itemCard';
import { invCountsSig } from './items';
import { Panel } from './panel';
import { toast } from './toast';

/** Units of `item` the market accepts: plain copies only (no upgrade, rarity or affix: isPlainSlot). */
function countPlain(inv: Inventory, item: ItemId): number {
  let n = 0;
  for (const s of inv) if (s && s.item === item && isPlainSlot(s)) n += s.qty;
  return n;
}

export interface MarketDeps {
  username: string;
  getInv(): Inventory;
  send(msg: C2S): void;
  /** Open order limit (marketOrderLimit with the Sạp hàng talent). Missing = the base limit. */
  orderLimit?(): number;
}

type Tab = 'browse' | 'post' | 'mine';

const ALL_ITEMS = Object.keys(ITEMS) as ItemId[];

function slotChip(s: Slot): HTMLElement {
  const d = ITEMS[s.item];
  return el('span', { class: 'mk-item', title: d.name }, [
    el('span', { class: 'mk-icon' }, [inlineIcon(s.item)]),
    el('b', { text: `×${s.qty}` }),
    el('span', { class: 'mk-name', text: d.name }),
  ]);
}

function ago(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}

/** Keeps game keys out of form controls, Esc just blurs. */
function guardKeys(input: HTMLElement): void {
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if ((e as KeyboardEvent).key === 'Escape') (input as HTMLInputElement).blur();
  });
}

export class MarketPanel extends Panel {
  private tab: Tab = 'browse';
  private listings: MarketListing[] | null = null;
  private readonly tabBtns = new Map<Tab, HTMLButtonElement>();
  private readonly views = new Map<Tab, HTMLElement>();
  // browse
  private readonly filter: HTMLSelectElement;
  private readonly list = el('div', { class: 'mk-list' });
  // post
  private readonly giveItem: HTMLSelectElement;
  private readonly giveQty: HTMLInputElement;
  private readonly giveHave = el('span', { class: 'muted' });
  private readonly wantItem: HTMLSelectElement;
  private readonly wantQty: HTMLInputElement;
  private readonly postBtn: HTMLButtonElement;
  private readonly postInfo = el('div', { class: 'hint' });
  // mine
  private readonly mineList = el('div', { class: 'mk-list' });
  private sig = '';
  private giveSig = '';
  private dirtyTimer = 0;

  constructor(
    private readonly deps: MarketDeps,
    onClose: () => void,
  ) {
    super('🏪 Chợ', 'panel-market', onClose);

    const tabs = el('div', { class: 'mk-tabs' });
    const tabDefs: [Tab, string][] = [
      ['browse', '🛒 Đang bán'],
      ['post', '📝 Đăng bán'],
      ['mine', '📋 Đơn của tôi'],
    ];
    for (const [id, label] of tabDefs) {
      const b = el('button', { class: 'mk-tab', text: label, onclick: () => this.setTab(id) });
      this.tabBtns.set(id, b);
      tabs.append(b);
    }

    // --- browse
    this.filter = el('select', { class: 'mk-filter' }, [
      el('option', { value: '', text: 'Tất cả vật phẩm' }),
      ...ALL_ITEMS.map((id) => el('option', { value: id, text: `${ITEMS[id].icon} ${ITEMS[id].name}` })),
    ]);
    guardKeys(this.filter);
    this.filter.addEventListener('change', () => {
      this.filter.blur();
      this.refresh(true);
    });
    const browse = el('div', { class: 'mk-view' }, [
      el('div', { class: 'row mk-toolbar' }, [
        el('span', { class: 'muted', text: 'Lọc:' }),
        this.filter,
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn btn-small', text: '⟳ Làm mới', onclick: () => this.request() }),
      ]),
      this.list,
    ]);

    // --- post
    this.giveItem = el('select', { class: 'mk-select' });
    this.giveQty = el('input', { type: 'number', min: 1, max: MARKET_MAX_QTY, value: 1, class: 'mk-qty' });
    this.wantItem = el('select', { class: 'mk-select' }, ALL_ITEMS.map((id) => el('option', { value: id, text: `${ITEMS[id].icon} ${ITEMS[id].name}` })));
    this.wantQty = el('input', { type: 'number', min: 1, max: MARKET_MAX_QTY, value: 1, class: 'mk-qty' });
    for (const c of [this.giveItem, this.giveQty, this.wantItem, this.wantQty]) guardKeys(c);
    for (const s of [this.giveItem, this.wantItem]) {
      s.addEventListener('change', () => {
        s.blur();
        this.updatePostForm();
      });
    }
    for (const q of [this.giveQty, this.wantQty]) q.addEventListener('input', () => this.updatePostForm());
    this.postBtn = el('button', { class: 'btn btn-primary', text: '📤 Đăng bán', onclick: () => this.post() });
    const post = el('div', { class: 'mk-view mk-post' }, [
      el('div', { class: 'mk-form' }, [
        el('div', { class: 'mk-form-label', text: 'Bạn đưa' }),
        el('div', { class: 'row' }, [this.giveItem, this.giveQty, this.giveHave]),
        el('div', { class: 'mk-arrow', text: '⇅' }),
        el('div', { class: 'mk-form-label', text: 'Đổi lấy' }),
        el('div', { class: 'row' }, [this.wantItem, this.wantQty]),
      ]),
      el('div', { class: 'row' }, [this.postBtn]),
      this.postInfo,
      el('div', { class: 'hint', text: 'Vật phẩm bạn đưa được chợ giữ cho đến khi có người mua hoặc bạn hủy đơn. Khi bán xong, vào "Đơn của tôi" để nhận hàng.' }),
      el('div', { class: 'hint', text: '💎 Chợ chỉ nhận đồ thường: chưa nâng cấp, không có độ hiếm hay chỉ số phụ. Đồ hiếm, đồ đã nâng cấp: giao dịch trực tiếp ([[players]]), giữ nguyên chỉ số.' }),
    ]);

    // --- mine
    const mine = el('div', { class: 'mk-view' }, [this.mineList]);

    this.views.set('browse', browse);
    this.views.set('post', post);
    this.views.set('mine', mine);
    this.body.append(tabs, browse, post, mine);
    this.setTab('browse');
  }

  show(): void {
    super.show();
    this.request();
  }

  hide(): void {
    super.hide();
    window.clearTimeout(this.dirtyTimer);
  }

  setListings(listings: MarketListing[]): void {
    this.listings = listings;
    this.refresh(true);
  }

  /** Server said listings changed: re-request (debounced) while open. */
  dirty(): void {
    if (!this.isOpen) return;
    window.clearTimeout(this.dirtyTimer);
    this.dirtyTimer = window.setTimeout(() => this.request(), 300);
  }

  private request(): void {
    this.deps.send({ t: 'market' });
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === tab);
    for (const [id, v] of this.views) v.classList.toggle('hidden', id !== tab);
    this.refresh(true);
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const inv = this.deps.getInv();
    const invSig = invCountsSig(inv);
    const sig = `${this.tab}|${invSig}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const mineCount = this.listings?.filter((l) => l.seller === this.deps.username).length ?? 0;
    this.tabBtns.get('mine')!.textContent = mineCount ? `📋 Đơn của tôi (${mineCount})` : '📋 Đơn của tôi';
    if (this.tab === 'browse') this.renderBrowse(inv);
    else if (this.tab === 'post') this.renderPost(inv, invSig);
    else this.renderMine();
  }

  private renderBrowse(inv: Inventory): void {
    if (!this.listings) {
      this.list.replaceChildren(el('div', { class: 'muted', text: 'Đang tải…' }));
      return;
    }
    const f = this.filter.value as ItemId | '';
    const rows = this.listings.filter((l) => l.status === 'open' && (!f || l.give.item === f || l.want.item === f));
    if (!rows.length) {
      this.list.replaceChildren(el('div', { class: 'mk-empty muted', text: f ? 'Không có đơn nào với vật phẩm này.' : 'Chợ đang trống. Hãy là người đầu tiên đăng bán!' }));
      return;
    }
    this.list.replaceChildren(
      ...rows.map((l) => {
        const mine = l.seller === this.deps.username;
        const have = countItem(inv, l.want.item);
        const afford = have >= l.want.qty;
        const seller = el('span', { class: 'mk-seller', text: l.seller });
        seller.style.color = nameColor(l.seller);
        let action: HTMLElement;
        if (mine) action = el('span', { class: 'mk-own', text: 'Đơn của bạn' });
        else
          action = el('button', {
            class: 'btn btn-primary btn-small',
            text: 'Mua',
            disabled: !afford,
            title: afford ? `Trả ${l.want.qty} ${ITEMS[l.want.item].name}` : `Bạn có ${have}/${l.want.qty} ${ITEMS[l.want.item].name}`,
            onclick: () => this.deps.send({ t: 'marketBuy', id: l.id }),
          });
        return el('div', { class: `mk-row${mine ? ' own' : ''}` }, [
          el('div', { class: 'mk-who' }, [seller, el('span', { class: 'mk-time', text: ago(l.created) })]),
          el('div', { class: 'mk-deal' }, [slotChip(l.give), el('span', { class: 'mk-for', text: '→' }), slotChip(l.want)]),
          action,
        ]);
      }),
    );
  }

  private renderPost(inv: Inventory, invSig: string): void {
    if (invSig !== this.giveSig) {
      this.giveSig = invSig;
      const prev = this.giveItem.value;
      // Upgraded / rare items (lvl, rar, aff) cannot be listed: only plain copies count.
      const owned = ALL_ITEMS.filter((id) => countPlain(inv, id) > 0);
      this.giveItem.replaceChildren(
        ...(owned.length
          ? owned.map((id) => el('option', { value: id, text: `${ITEMS[id].icon} ${ITEMS[id].name} (${countPlain(inv, id)})` }))
          : [el('option', { value: '', text: 'Túi đồ trống' })]),
      );
      if (prev && owned.includes(prev as ItemId)) this.giveItem.value = prev;
    }
    this.updatePostForm();
  }

  private updatePostForm(): void {
    const inv = this.deps.getInv();
    const give = this.giveItem.value as ItemId | '';
    const owned = give ? countPlain(inv, give) : 0;
    this.giveQty.max = String(Math.min(MARKET_MAX_QTY, Math.max(1, owned)));
    this.giveHave.textContent = give ? `/ ${owned}` : '';
    const openCount = this.listings?.filter((l) => l.seller === this.deps.username && l.status === 'open').length ?? 0;
    const err = this.postError();
    const limit = this.deps.orderLimit?.() ?? marketOrderLimit({ marketSlots: 0 });
    this.postBtn.disabled = !!err || openCount >= limit;
    this.postInfo.textContent = err ?? `Đơn đang mở: ${openCount}/${limit}`;
    this.postInfo.classList.toggle('warn', !!err || openCount >= limit);
    if (!err && openCount >= limit) this.postInfo.textContent = `Bạn đã có tối đa ${limit} đơn đang mở`;
  }

  private postError(): string | null {
    const give = this.giveItem.value as ItemId | '';
    const want = this.wantItem.value as ItemId | '';
    const gq = Math.floor(Number(this.giveQty.value));
    const wq = Math.floor(Number(this.wantQty.value));
    if (!give) return 'Chọn vật phẩm muốn đưa';
    if (!want) return 'Chọn vật phẩm muốn nhận';
    if (give === want) return 'Không thể đổi một vật phẩm lấy chính nó';
    if (!(gq >= 1) || !(wq >= 1)) return 'Số lượng phải từ 1 trở lên';
    if (gq > MARKET_MAX_QTY || wq > MARKET_MAX_QTY) return `Số lượng tối đa ${MARKET_MAX_QTY}`;
    const owned = countPlain(this.deps.getInv(), give);
    if (gq > owned) return `Bạn chỉ có ${owned} ${ITEMS[give].name}${countItem(this.deps.getInv(), give) > owned ? ' chưa nâng cấp (Chợ không nhận đồ đã nâng cấp)' : ''}`;
    return null;
  }

  private post(): void {
    const err = this.postError();
    if (err) {
      toast(err, 'error');
      return;
    }
    const give: Slot = { item: this.giveItem.value as ItemId, qty: Math.floor(Number(this.giveQty.value)) };
    const want: Slot = { item: this.wantItem.value as ItemId, qty: Math.floor(Number(this.wantQty.value)) };
    this.deps.send({ t: 'marketPost', give, want });
    this.setTab('mine');
  }

  private renderMine(): void {
    if (!this.listings) {
      this.mineList.replaceChildren(el('div', { class: 'muted', text: 'Đang tải…' }));
      return;
    }
    const mine = this.listings.filter((l) => l.seller === this.deps.username);
    if (!mine.length) {
      this.mineList.replaceChildren(el('div', { class: 'mk-empty muted', text: 'Bạn chưa có đơn nào. Vào "Đăng bán" để tạo đơn.' }));
      return;
    }
    // Sold first: they are waiting to be claimed.
    mine.sort((a, b) => (a.status === b.status ? b.created - a.created : a.status === 'sold' ? -1 : 1));
    this.mineList.replaceChildren(
      ...mine.map((l) => {
        const sold = l.status === 'sold';
        return el('div', { class: `mk-row${sold ? ' sold' : ''}` }, [
          el('div', { class: 'mk-who' }, [
            el('span', { class: `mk-status ${sold ? 'sold' : 'open'}`, text: sold ? `✔ Đã bán${l.buyer ? ` cho ${l.buyer}` : ''}` : '⏳ Đang bán' }),
            el('span', { class: 'mk-time', text: ago(l.created) }),
          ]),
          el('div', { class: 'mk-deal' }, [slotChip(l.give), el('span', { class: 'mk-for', text: '→' }), slotChip(l.want)]),
          sold
            ? el('button', { class: 'btn btn-primary btn-small', text: 'Nhận', title: `Nhận ${l.want.qty} ${ITEMS[l.want.item].name}`, onclick: () => this.deps.send({ t: 'marketClaim', id: l.id }) })
            : el('button', { class: 'btn btn-small', text: 'Hủy', title: 'Hủy đơn, lấy lại hàng', onclick: () => this.deps.send({ t: 'marketCancel', id: l.id }) }),
        ]);
      }),
    );
  }
}
