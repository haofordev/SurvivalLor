/**
 * Panel of a crafting building (E on one of the nine CRAFT_STATIONS, shared/stations.ts):
 * - head: picture, level, hp, and what the next level opens with its cost, character level and the upgrade button;
 * - tab "Chế tạo": search, category / tier / "only what I can make" filters, the recipes by building level (locked ones dimmed
 *   with the reason) and the detail of the picked one with every missing requirement (crafting.ts entryBlocks);
 * - tab "Nâng cấp & sửa đồ": the items this building made (ui/upgrade.ts);
 * - tab "Góp & chia sẻ": materials for its next level (ui/fund.ts) and, for the owner, who may use it (ui/share.ts).
 * It also shows a rented NPC workshop (SelfState.workshop, npcSocial.ts): no building behind it, so no hp, upgrade or demolish.
 * Rows and controls are created once per opening and only their texts change afterwards, so typing, scrolling and pressing
 * are never interrupted by the 10 Hz state. The server decides everything.
 */
import {
  CRAFT_CATEGORIES,
  EQ_TIERS,
  EQ_TIER_IDS,
  ITEMS,
  RECIPES,
  SKILLS,
  skillOf,
  SMITH_MAX,
  STATIONS,
  STATION_ENTRIES,
  STATION_RANGE,
  TIERS,
  WORKSHOP_RANGE,
  countItem,
  craftOnce,
  entryBlocks,
  entryCost,
  eqOf,
  ownsItem,
  refineRecipe,
  refineSec,
  refineXp,
  scrollCraftable,
  smithCraftXp,
  altText,
  smithRecipe,
  stationLevel,
  stationUpgradeCost,
  stationUpgradeLevel,
  tierIndex,
} from '../../../shared/index';
import type { BuildingState, CraftCategory, CraftEntry, CraftStation, CraftView, ItemId, SkillId, SmithBlock, WorkshopPass } from '../../../shared/index';
import { stationIconUrl } from '../game/art/props';
import { el } from '../util/dom';
import { inlineIcon, itemCard, setItemIcon } from './itemCard';
import { itemTip } from './items';
import { Panel } from './panel';
import { JobBar, STATE_ICON, craftViewOf, matRows, nameOf, oddsBar, reasonList, resultCard, stateOf } from './smith';
import type { CraftState, SmithDeps, SmithDone } from './smith';
import { skillTip } from './skills';
import { tierBadge } from './tier';
import { bindTip } from './tooltip';
import type { TipContent } from './tooltip';
import { UpgradeList } from './upgrade';
import { FundBox, withFund } from './fund';
import { ShareBox, type ShareDeps } from './share';
import { fold } from './where';
import './station.css';

export interface StationDeps {
  smith: SmithDeps;
  building(id: string): BuildingState | undefined;
  /** Own or a town member's. */
  usable(b: BuildingState): boolean;
  /** Tiles from the player to the building. */
  dist(b: BuildingState): number;
  nameOf(username: string): string;
  /** The rented NPC workshop, whose it is and how far; null = none. */
  pass(): { pass: WorkshopPass; name: string; dist: number } | null;
  share: ShareDeps;
}

/** Walked this far away: the panel closes (nearer it only says to come closer). */
const CLOSE_RANGE = STATION_RANGE + 3;

type RowState = CraftState | 'owned';
interface Row {
  e: CraftEntry;
  root: HTMLElement;
  why: HTMLElement;
  key: string;
  /** Name and category without accents, for the search. */
  hay: string;
  /** Building level of its group here (tier-1 equipment counts as level 1 at the workbench). */
  group: number;
  tier: number;
  state: RowState | null;
}
type StTab = 'craft' | 'work' | 'share';
interface Group {
  lv: number;
  root: HTMLElement;
  mark: HTMLElement;
}
/** Remembered per building kind while the game runs. */
interface View {
  cat: CraftCategory | '';
  tier: number;
  can: boolean;
  search: string;
  pick: string;
  scroll: number;
  qty: number;
}

const keyOf = (e: CraftEntry): string => `${e.kind}:${e.id}`;
const setText = (n: HTMLElement, t: string): void => {
  if (n.textContent !== t) n.textContent = t;
};
/** Narrow screen: the detail covers the list. */
const narrow = (): boolean => window.innerWidth <= 720;

export class StationPanel extends Panel {
  private id = '';
  /** Showing the rented workshop of this NPC ('' = a building). */
  private passNpc = '';
  private type: CraftStation = 'workbench';
  private tab: StTab = 'craft';
  private readonly views = new Map<CraftStation, View>();
  private readonly title = this.root.querySelector('.panel-title') as HTMLElement;

  // head
  private readonly icon = el('div', { class: 'st-icon' });
  private readonly level = el('b', { class: 'st-level' });
  private readonly desc = el('div', { class: 'st-desc' });
  private readonly hp = el('span', { class: 'st-hp' });
  private readonly facts = el('span', { class: 'st-smith' });
  private readonly upNext = el('div', { class: 'st-up-next' });
  private readonly upCost = el('div', { class: 'craft-cost' });
  private readonly upBtn = el('button', { class: 'btn btn-small btn-primary st-up-btn', onclick: () => this.smith.send({ t: 'stationUpgrade', id: this.id }) });
  private readonly upWhy = el('small', { class: 'st-up-why' });
  private readonly up = el('div', { class: 'st-up' }, [this.upNext, this.upCost, el('div', { class: 'st-up-go' }, [this.upBtn, this.upWhy])]);
  /** Narrow screens fold the upgrade box behind this button. */
  private readonly upToggle = el('button', { class: 'btn btn-small st-up-toggle', onclick: () => this.up.classList.toggle('open') });
  private readonly notice = el('div', { class: 'st-notice hidden' });
  private readonly job: JobBar;

  // craft tab
  private readonly tabs = el('div', { class: 'craft-tabs st-tabs' });
  private readonly tabBtns: Record<StTab, HTMLButtonElement>;
  private readonly search = el('input', { type: 'search', class: 'st-search', placeholder: '🔍 Tìm món…', autocomplete: 'off', spellcheck: false });
  private readonly tierSel = el('select', { class: 'st-tier', title: 'Lọc theo bậc trang bị' });
  private readonly canBtn = el('button', { class: 'st-chip st-can', text: '✔ Chỉ món làm được' });
  private readonly cats = el('div', { class: 'st-cats' });
  private readonly list = el('div', { class: 'st-list' });
  private readonly none = el('div', { class: 'st-none muted hidden', text: 'Không có món nào khớp.' });
  private readonly craftView: HTMLElement;
  private readonly work: UpgradeList;
  private readonly fund: FundBox;
  private readonly share: ShareBox;
  private readonly together: HTMLElement;
  private rows: Row[] = [];
  private groups: Group[] = [];

  // detail
  private readonly dDone = el('div', { class: 'st-done hidden' });
  private readonly dCard = el('div', { class: 'st-card' });
  private readonly dWhy = el('div');
  private readonly dMats = el('div');
  private readonly dMore = el('div', { class: 'st-more' });
  private readonly scroller: HTMLElement;
  private readonly qtyIn = el('input', { type: 'number', class: 'st-qty-in', min: '1', step: '1', inputmode: 'numeric', title: 'Số lần làm' });
  private readonly qtyMax = el('button', { class: 'btn btn-small', onclick: () => this.setQty(this.most) });
  private readonly qtyBox: HTMLElement;
  private readonly actFacts = el('div', { class: 'sm-facts' });
  private readonly go = el('button', { class: 'btn btn-primary sm-craft st-go', onclick: () => this.craft() });
  private readonly detail: HTMLElement;
  private cardSig = '';
  private matSig = '';
  private whySig = '';
  private factSig = '';
  private headSig = '';
  private listSig = '';
  private shownLvl = 0;
  private most = 1;
  /** An instant craft sent and not yet seen in the bag. */
  private waiting: { key: string; item: ItemId; have: number; at: number } | null = null;

  constructor(
    private readonly deps: StationDeps,
    onClose: () => void,
  ) {
    super('Công trình', 'panel-station', onClose);
    this.job = new JobBar((m) => deps.smith.send(m));
    this.work = new UpgradeList(deps.smith);
    this.fund = new FundBox({ getInv: () => deps.smith.me().inv, send: (m) => deps.smith.send(m) });
    this.share = new ShareBox(deps.share, false);
    this.together = el('div', { class: 'st-together' }, [el('section', {}, [el('h4', { text: '🤝 Góp nguyên liệu' }), this.fund.root]), this.share.root]);
    const tab = (id: StTab, text: string) => el('button', { class: 'mk-tab', 'data-tab': id, text, onclick: () => this.setTab(id) });
    this.tabBtns = { craft: tab('craft', '🛠️ Chế tạo'), work: tab('work', '⬆️ Nâng cấp & sửa đồ'), share: tab('share', '') };
    this.tabs.append(this.tabBtns.craft, this.tabBtns.work, this.tabBtns.share);

    this.search.addEventListener('input', () => {
      this.view.search = this.search.value;
      this.list.scrollTop = 0;
      this.filter();
    });
    // Keys typed here must not reach the game (Escape still closes the panel).
    for (const c of [this.search, this.qtyIn]) {
      c.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') e.stopPropagation();
        if (e.key === 'Enter') c.blur();
      });
    }
    this.tierSel.append(el('option', { value: '0', text: 'Mọi bậc' }), ...EQ_TIER_IDS.map((t) => el('option', { value: String(t), text: `Bậc ${t} · ${EQ_TIERS[t].name}` })));
    this.tierSel.addEventListener('change', () => {
      this.view.tier = Number(this.tierSel.value);
      this.tierSel.blur();
      this.list.scrollTop = 0;
      this.filter();
    });
    this.canBtn.addEventListener('click', () => {
      this.view.can = !this.view.can;
      this.filter();
    });
    const step = (d: number) => el('button', { class: 'btn btn-small st-step', text: d < 0 ? '−' : '+', title: d < 0 ? 'Bớt một' : 'Thêm một', onclick: () => this.setQty(this.view.qty + d) });
    this.qtyIn.addEventListener('input', () => {
      this.view.qty = Math.max(1, Math.min(this.entry?.max ?? 1, Math.floor(Number(this.qtyIn.value) || 1)));
      this.refreshDetail(craftViewOf(this.smith));
    });
    this.qtyIn.addEventListener('blur', () => this.setQty(this.view.qty));
    this.qtyBox = el('div', { class: 'st-qty' }, [step(-1), this.qtyIn, step(1), this.qtyMax]);

    this.scroller = el('div', { class: 'st-scroll' }, [
      this.dDone, this.dCard, this.dWhy, el('div', { class: 'sm-h', text: 'Nguyên liệu' }), this.dMats, this.dMore,
    ]);
    this.detail = el('div', { class: 'st-detail' }, [
      el('button', { class: 'btn btn-small st-back', text: '‹ Danh sách', onclick: () => this.showDetail(false) }),
      this.scroller,
      el('div', { class: 'st-act' }, [this.actFacts, el('div', { class: 'st-act-row' }, [this.qtyBox, this.go])]),
    ]);
    this.craftView = el('div', { class: 'st-craft' }, [
      el('div', { class: 'st-filters' }, [this.search, this.tierSel, this.canBtn]),
      this.cats,
      el('div', { class: 'st-split' }, [el('div', { class: 'st-left' }, [this.none, this.list]), this.detail]),
    ]);
    this.body.append(
      el('div', { class: 'st-head' }, [
        this.icon,
        el('div', { class: 'st-info' }, [el('div', { class: 'st-line' }, [this.level, this.hp, this.facts]), this.desc, this.upToggle]),
        this.up,
        this.tabs,
      ]),
      this.notice,
      this.job.root,
      this.craftView,
      this.work.root,
      this.together,
    );
  }

  private get smith(): SmithDeps {
    return this.deps.smith;
  }

  private get view(): View {
    let v = this.views.get(this.type);
    if (!v) this.views.set(this.type, (v = { cat: '', tier: 0, can: false, search: '', pick: '', scroll: 0, qty: 1 }));
    return v;
  }

  private get entry(): CraftEntry | null {
    return this.rows.find((r) => r.key === this.view.pick)?.e ?? null;
  }

  /** The building shown (null when closed). */
  get openId(): string | null {
    return this.isOpen ? this.id : null;
  }

  openFor(b: BuildingState): void {
    this.passNpc = '';
    this.start(b.id, b.type as CraftStation);
  }

  /** The NPC workshop rented now. */
  openPass(): void {
    const p = this.deps.pass();
    if (!p) return;
    this.passNpc = p.pass.npc;
    this.start('', p.pass.station);
    setText(this.title, `${STATIONS[this.type].icon} ${STATIONS[this.type].name} của ${p.name}`);
  }

  /** Building level here, own or rented. */
  private get lvl(): number {
    return this.passNpc ? this.deps.pass()?.pass.level ?? 1 : stationLevel(this.type, this.deps.building(this.id)?.lvl);
  }

  private start(id: string, type: CraftStation): void {
    this.id = id;
    this.type = type;
    this.tab = 'craft';
    this.up.classList.remove('open');
    this.dDone.classList.add('hidden');
    this.waiting = null;
    this.shownLvl = 0;
    this.cardSig = this.matSig = this.whySig = this.factSig = this.headSig = this.listSig = '';
    const scroll = this.view.scroll;
    this.share.set(id);
    this.build();
    this.show();
    this.list.scrollTop = scroll;
  }

  override hide(): void {
    if (!this.craftView.classList.contains('detail')) this.view.scroll = this.list.scrollTop;
    // The focused search box must not keep the game's keys.
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    super.hide();
  }

  serverClosed(id: string): void {
    if (this.openId === id) this.hide();
  }

  setTab(t: StTab): void {
    this.tab = t;
    this.refresh(true);
  }

  // ---------------------------------------------------------------- building the rows (once per opening)

  private build(): void {
    const st = this.type;
    const me = this.smith.me();
    const def = STATIONS[st];
    const line = me.line ?? (me.cls ? [me.cls] : []);
    setText(this.title, `${def.icon} ${def.name}`);
    setText(this.desc, def.desc);
    const entries = STATION_ENTRIES[st].filter((e) => e.kind !== 'scroll' || scrollCraftable(e.id as SkillId, line));
    if (st === 'summon_altar') entries.sort((a, b) => a.lv - b.lv || tierIndex(SKILLS[a.id as SkillId].tier) - tierIndex(SKILLS[b.id as SkillId].tier));
    this.rows = entries.map((e) => this.makeRow(e));
    this.groups = [];
    const kids: HTMLElement[] = [];
    let last = 0;
    for (const r of this.rows) {
      if (r.group !== last) {
        last = r.group;
        const mark = el('span', { class: 'st-group-mark' });
        const root = el('div', { class: 'st-group' }, [el('b', { text: `Cấp ${last}` }), el('span', { class: 'st-group-name', text: def.levels[last - 1] ?? '' }), mark]);
        this.groups.push({ lv: last, root, mark });
        kids.push(root);
      }
      kids.push(r.root);
    }
    this.list.replaceChildren(...kids);

    const v = this.view;
    this.search.value = v.search;
    this.tierSel.value = String(v.tier);
    this.tierSel.classList.toggle('hidden', !this.rows.some((r) => r.tier > 0));
    const cats = [...new Set(entries.map((e) => e.cat))];
    const chip = (id: CraftCategory | '', text: string) =>
      el('button', {
        class: 'st-chip', 'data-cat': id, text,
        onclick: () => {
          this.view.cat = id;
          this.list.scrollTop = 0;
          this.filter();
        },
      });
    this.cats.replaceChildren(...(cats.length > 1 ? [chip('', 'Tất cả'), ...cats.map((c) => chip(c, `${CRAFT_CATEGORIES[c].icon} ${CRAFT_CATEGORIES[c].name}`))] : []));
    this.cats.classList.toggle('hidden', cats.length < 2);
    if (!this.rows.some((r) => r.key === v.pick)) {
      v.pick = this.rows[0]?.key ?? '';
      v.qty = 1;
    }
    this.craftView.classList.remove('detail');
  }

  private makeRow(e: CraftEntry): Row {
    const key = keyOf(e);
    const ico = el('div', { class: 'sm-ico' });
    const why = el('small');
    const sk = e.kind === 'scroll' ? SKILLS[e.id as SkillId] : null;
    if (sk) ico.textContent = sk.icon;
    else setItemIcon(ico, e.out);
    const name = sk ? sk.name : ITEMS[e.out].name;
    const root = el('button', { class: 'sm-entry st-row', 'data-recipe': e.id, onclick: () => this.choose(key) }, [
      ico,
      el('div', {}, [el('b', { text: e.qty > 1 ? `${name} ×${e.qty}` : name }), why]),
      sk ? tierBadge(sk.tier) : null,
    ]);
    return { e, root, why, key, hay: fold(`${name} ${CRAFT_CATEGORIES[e.cat].name}`), group: e.station === this.type ? e.lv : 1, tier: eqOf(e.out)?.tier ?? 0, state: null };
  }

  private tipOf(e: CraftEntry): TipContent | null {
    if (e.kind === 'scroll') {
      const me = this.smith.me();
      return skillTip(skillOf(e.id as SkillId, me.line ?? []), me.skills?.[e.id as SkillId] ?? 0);
    }
    return itemTip({ item: e.out, qty: 1 }, undefined, { noCompare: true });
  }

  // ---------------------------------------------------------------- picking and quantity

  private choose(key: string): void {
    const v = this.view;
    if (v.pick !== key) {
      v.pick = key;
      v.qty = 1;
      this.dDone.classList.add('hidden');
      this.scroller.scrollTop = 0;
    }
    this.showDetail(true);
    this.refreshDetail(craftViewOf(this.smith));
  }

  /** Narrow screens show the list or the detail (wide ones both). */
  private showDetail(on: boolean): void {
    const was = this.craftView.classList.contains('detail');
    if (on && !was) this.view.scroll = this.list.scrollTop;
    this.craftView.classList.toggle('detail', on);
    if (!on && was) this.list.scrollTop = this.view.scroll;
  }

  private setQty(n: number): void {
    this.view.qty = Math.max(1, Math.min(this.entry?.max ?? 1, Math.floor(n)));
    this.qtyIn.value = String(this.view.qty);
    if (this.isOpen) this.refreshDetail(craftViewOf(this.smith));
  }

  private craft(): void {
    const e = this.entry;
    if (!e) return;
    const qty = Math.min(e.max, this.view.qty);
    this.dDone.classList.add('hidden');
    if (e.kind === 'instant') this.smith.send({ t: 'craft', recipe: e.id, qty });
    else if (e.kind === 'scroll') this.smith.send({ t: 'scrollCraft', id: e.id as SkillId });
    else this.smith.send({ t: 'smithCraft', recipe: e.id, qty });
    if (e.kind === 'instant' || e.kind === 'scroll') this.waiting = { key: keyOf(e), item: e.out, have: this.have(e.out), at: performance.now() };
  }

  private have(item: ItemId): number {
    return countItem(this.smith.me().inv, item);
  }

  /** S2C smithDone: the made item on top of its recipe. */
  onDone(m: SmithDone): void {
    this.dDone.replaceChildren(resultCard(m, this.smith.me(), () => this.dDone.classList.add('hidden')));
    this.dDone.classList.remove('hidden');
    const row = this.rows.find((r) => r.e.out === m.slot.item);
    if (row && this.isOpen && this.tab === 'craft') {
      if (this.view.pick !== row.key) {
        this.view.pick = row.key;
        this.view.qty = 1;
      }
      this.showDetail(true);
      this.flash(row);
      this.refresh(true);
    }
    this.scroller.scrollTop = 0;
  }

  private flash(row: Row): void {
    for (const n of [row.root, this.dCard]) {
      n.classList.remove('st-flash');
      void n.offsetWidth;
      n.classList.add('st-flash');
    }
  }

  // ---------------------------------------------------------------- refresh (numbers in place)

  override refresh(force = false): void {
    if (!this.isOpen) return;
    let usable = true;
    let far = false;
    if (this.passNpc) {
      const p = this.deps.pass();
      if (!p || p.pass.npc !== this.passNpc || p.pass.station !== this.type || p.dist > WORKSHOP_RANGE + 3) {
        this.hide();
        return;
      }
      far = p.dist > WORKSHOP_RANGE;
      setText(this.notice, `🚶 Lại gần ${p.name} để dùng xưởng.`);
      this.renderHead(null, true, far);
      const sec = Math.max(0, Math.ceil(p.pass.sec));
      setText(this.hp, `⏳ Còn ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
      this.hp.classList.toggle('bad', sec < 60);
    } else {
      const b = this.deps.building(this.id);
      const dist = b ? this.deps.dist(b) : Infinity;
      if (!b || b.type !== this.type || dist > CLOSE_RANGE) {
        this.hide();
        return;
      }
      usable = this.deps.usable(b);
      far = dist > STATION_RANGE;
      setText(this.notice, usable ? '🚶 Lại gần công trình để dùng.' : `🔒 Công trình của ${this.deps.nameOf(b.owner)}. Chủ chưa chia sẻ với bạn.`);
      this.renderHead(b, usable, far);
    }
    this.notice.classList.toggle('hidden', usable && !far);
    this.job.render(usable ? this.smith.me().smithJob : undefined);
    this.tabs.classList.toggle('hidden', !usable);
    this.craftView.classList.toggle('hidden', !usable || this.tab !== 'craft');
    this.work.root.classList.toggle('hidden', !usable || this.tab !== 'work');
    if (this.passNpc && this.tab === 'share') this.tab = 'craft';
    this.together.classList.toggle('hidden', !usable || this.tab !== 'share');
    this.tabBtns.share.classList.toggle('hidden', !!this.passNpc);
    this.root.classList.toggle('st-foreign', !usable);
    for (const t of ['craft', 'work', 'share'] as const) this.tabBtns[t].classList.toggle('active', this.tab === t);
    if (!usable) return;
    const b = this.passNpc ? undefined : this.deps.building(this.id);
    if (b) {
      const own = b.owner === this.deps.share.username;
      setText(this.title, `${STATIONS[this.type].icon} ${STATIONS[this.type].name}${own ? '' : ` · 🤝 của ${this.deps.nameOf(b.owner)}`}`);
      setText(this.tabBtns.share, own ? '👥 Góp & chia sẻ' : '🤝 Góp nguyên liệu');
      if (this.tab === 'share') {
        this.fund.set({ id: b.id, to: this.lvl + 1, cost: stationUpgradeCost(this.type, this.lvl + 1), fund: b.fund, own, why: far ? 'Lại gần công trình để góp.' : '' });
        this.share.refresh();
        return;
      }
    }
    if (this.tab === 'work') {
      this.work.setStation(this.type);
      this.work.refresh(force);
      return;
    }
    this.checkMade();
    const me = this.smith.me();
    const view = craftViewOf(this.smith);
    const lvl = this.lvl;
    const inv = me.inv.map((s) => (s ? `${s.item}${s.qty}` : '')).join();
    const sig = `${lvl}|${view.level(this.type)}|${view.level('workbench')}|${me.level}|${view.smith}|${me.plans?.length}|${me.blueprints?.length}|${me.stored?.join()}|${Object.values(me.equip ?? {}).map((s) => s?.item).join()}|${inv}`;
    if (force || sig !== this.listSig) {
      this.listSig = sig;
      for (const r of this.rows) this.updateRow(r, view);
      for (const g of this.groups) {
        setText(g.mark, g.lv > lvl ? `🔒 cần cấp ${g.lv}` : '');
        g.root.classList.toggle('locked', g.lv > lvl);
      }
      this.filter();
    }
    this.refreshDetail(view);
  }

  /** `b` null = a rented workshop. */
  private renderHead(b: BuildingState | null, usable: boolean, far: boolean): void {
    const me = this.smith.me();
    const def = STATIONS[this.type];
    const lvl = this.lvl;
    const to = lvl + 1;
    const cost = stationUpgradeCost(this.type, to) as Partial<Record<ItemId, number>> | null;
    const need = stationUpgradeLevel(this.type, to);
    const bag = withFund(me.inv, b?.fund);
    const got = (i: ItemId) => countItem(bag, i);
    const sm = me.smith ?? { level: 1, xp: 0, next: 0 };
    const items = Object.entries(cost ?? {}) as [ItemId, number][];
    const sig = `${this.passNpc}|${lvl}|${b?.hp}/${b?.maxHp}|${usable}|${far}|${me.level}|${sm.level}|${Math.floor(sm.xp)}|${items.map(([i]) => got(i)).join()}|${JSON.stringify(b?.fund ?? 0)}|${this.have('skill_fragment')}`;
    if (sig === this.headSig) return;
    this.headSig = sig;
    if (this.shownLvl !== lvl) {
      const url = stationIconUrl(this.type, lvl);
      this.icon.replaceChildren(url ? el('img', { src: url, alt: '', draggable: false }) : def.icon);
      if (this.shownLvl) {
        this.icon.classList.remove('st-flash');
        void this.icon.offsetWidth;
        this.icon.classList.add('st-flash');
      }
      this.shownLvl = lvl;
    }
    setText(this.level, b ? `Cấp ${lvl} / ${def.maxLevel}` : `Cấp ${lvl} · xưởng mượn`);
    if (b) {
      setText(this.hp, `❤️ ${Math.ceil(b.hp)}/${b.maxHp}`);
      this.hp.classList.toggle('bad', b.hp < b.maxHp * 0.5);
    }
    const smithy = this.rows.some((r) => r.e.kind === 'smith' || r.e.kind === 'refine');
    setText(this.facts, this.type === 'summon_altar'
      ? `${ITEMS.skill_fragment.icon} ${this.have('skill_fragment')} mảnh kỹ năng`
      : smithy ? `⚒ Thợ rèn cấp ${sm.level}${sm.level >= SMITH_MAX ? ' (tối đa)' : ` · ${Math.floor(sm.xp)}/${sm.next} XP`}` : '');
    this.up.classList.toggle('hidden', !usable || !b);
    this.upToggle.classList.toggle('hidden', !usable || !cost || !b);
    if (!b) return;
    this.up.classList.toggle('max', !cost);
    if (!cost) {
      setText(this.upNext, '⭐ Đã đạt cấp tối đa');
      return;
    }
    this.upNext.replaceChildren(el('small', { text: `Cấp ${to} mở` }), ` ${def.levels[to - 1]}`);
    this.upCost.replaceChildren(...items.map(([i, n]) => el('span', { class: `chip ${got(i) >= n ? 'ok' : 'bad'}`, title: `${nameOf(i)}${b.fund?.[i] ? ` (trong quỹ góp: ${b.fund[i]})` : ''}` }, [inlineIcon(i), ` ${got(i)}/${n}${b.fund?.[i] ? ' 🤝' : ''}`])));
    const lack = items.filter(([i, n]) => got(i) < n).map(([i, n]) => `${n - got(i)} ${nameOf(i)}`);
    const why = [far ? 'Lại gần công trình' : '', me.level < need ? `Cần nhân vật cấp ${need} (bạn cấp ${me.level})` : '', lack.length ? `Thiếu ${lack.join(', ')}` : ''].filter(Boolean).join(' · ');
    setText(this.upBtn, `⬆️ Nâng lên cấp ${to}`);
    this.upBtn.disabled = !!why;
    setText(this.upWhy, why || '✔ Đủ điều kiện');
    this.upWhy.classList.toggle('ok', !why);
    setText(this.upToggle, `⬆️ Nâng công trình lên cấp ${to}${why ? '' : ' ✔'}`);
  }

  private owned(e: CraftEntry): boolean {
    const me = this.smith.me();
    return e.kind === 'instant' && craftOnce(e.out) && ownsItem(me.inv, me.stored, e.out, me.equip);
  }

  private updateRow(r: Row, view: CraftView): void {
    const owned = this.owned(r.e);
    const b = entryBlocks(r.e, 1, view, nameOf);
    const st = stateOf(b);
    const now: RowState = owned ? 'owned' : st;
    if (r.state !== now) {
      if (r.state) r.root.classList.remove(`s-${r.state}`);
      r.root.classList.add(`s-${now}`);
      r.root.dataset.state = now;
      r.state = now;
    }
    setText(r.why, owned ? '✔ Đã có' : st === 'ok' ? '✔ Làm được ngay' : `${STATE_ICON[st]} ${this.shortWhy(r.e, st, b)}`);
  }

  private shortWhy(e: CraftEntry, st: CraftState, b: SmithBlock[]): string {
    const first = b.find((x) => x.kind === st);
    if (!first) return '';
    if (st === 'material') {
      const n = b.filter((x) => x.kind === 'material').length;
      return n > 1 ? `Thiếu ${n} nguyên liệu` : first.text;
    }
    if (st === 'station' && e.station === this.type) return `Cần công trình cấp ${e.lv}`;
    if (st === 'smith') return `Cần thợ rèn cấp ${first.need}`;
    if (st === 'plan') return e.kind === 'instant' ? 'Chưa biết bản thiết kế' : 'Chưa biết bản vẽ';
    return first.text;
  }

  /** Search and filters: hides rows and empty groups; nothing is rebuilt. */
  private filter(): void {
    const v = this.view;
    const words = fold(v.search).split(/\s+/).filter(Boolean);
    const seen = new Set<number>();
    for (const r of this.rows) {
      const show = (!v.cat || r.e.cat === v.cat) && (!v.tier || r.tier === v.tier) && (!v.can || r.state === 'ok') && words.every((w) => r.hay.includes(w));
      r.root.classList.toggle('hidden', !show);
      if (show) seen.add(r.group);
    }
    for (const g of this.groups) g.root.classList.toggle('hidden', !seen.has(g.lv));
    this.none.classList.toggle('hidden', seen.size > 0);
    this.canBtn.classList.toggle('active', v.can);
    for (const c of this.cats.children) c.classList.toggle('active', (c as HTMLElement).dataset.cat === v.cat);
  }

  // ---------------------------------------------------------------- the picked recipe

  private refreshDetail(view: CraftView): void {
    const v = this.view;
    const row = this.rows.find((r) => r.key === v.pick);
    this.detail.classList.toggle('hidden', !row);
    if (!row) return;
    const me = this.smith.me();
    const e = row.e;
    for (const r of this.rows) r.root.classList.toggle('active', r === row);
    v.qty = Math.max(1, Math.min(e.max, v.qty));
    const cardSig = `${row.key}|${me.level}|${me.cls}|${view.smith}|${me.skills?.[e.id as SkillId] ?? 0}|${this.smith.qualityBonus()}`;
    if (cardSig !== this.cardSig) {
      this.cardSig = cardSig;
      this.renderCard(e, view);
    }
    const cost = entryCost(e, v.qty, view.count);
    const matSig = `${row.key}|${v.qty}|${Object.keys(cost).map((i) => `${i}:${view.count(i)}`).join()}`;
    if (matSig !== this.matSig) {
      this.matSig = matSig;
      this.dMats.replaceChildren(matRows(cost, view.count));
    }
    this.most = Math.max(1, Math.min(e.max, ...Object.entries(entryCost(e, 1, view.count)).map(([i, n]) => Math.floor(view.count(i) / Math.max(1, n)))));
    this.qtyBox.classList.toggle('hidden', e.max <= 1);
    if (document.activeElement !== this.qtyIn && this.qtyIn.value !== String(v.qty)) this.qtyIn.value = String(v.qty);
    this.qtyIn.max = String(e.max);
    setText(this.qtyMax, `Tối đa ${this.most}`);

    // Every missing requirement, not only the first.
    const blocks = entryBlocks(e, v.qty, view, nameOf);
    const owned = this.owned(e);
    const lvl = this.lvl;
    const whySig = `${row.key}|${owned}|${lvl}|${blocks.map((x) => x.text).join('|')}`;
    if (whySig !== this.whySig) {
      this.whySig = whySig;
      if (owned) this.dWhy.replaceChildren(el('div', { class: 'st-owned', text: `✔ Bạn đã có ${ITEMS[e.out].name}. Dụng cụ và áo khoác mỗi loại chỉ làm một lần; nâng cấp ở thẻ ⬆️.` }));
      else {
        const own = e.station === this.type && e.lv > lvl;
        const shown = blocks.map((x) => (x.kind === 'station' && own ? { ...x, text: `Cần ${STATIONS[this.type].name} cấp ${e.lv}` } : x));
        const list = reasonList(shown, e.kind === 'smith' ? eqOf(e.out)?.tier : undefined, own ? (this.passNpc ? `Xưởng này cấp ${lvl}. Thân với chủ xưởng hơn thì được dùng cấp cao hơn` : `Công trình này đang cấp ${lvl}: nâng cấp để mở`) : undefined);
        this.dWhy.replaceChildren(...(list ? [list] : []));
      }
    }
    const facts: string[] = [];
    if (e.kind === 'smith') {
      const r = smithRecipe(e.id)!;
      facts.push(`⏳ ${r.sec} giây`, `📈 +${smithCraftXp(r.tier, view.smith)} XP thợ rèn`);
    } else if (e.kind === 'refine') {
      const r = refineRecipe(e.id)!;
      facts.push(`⏳ ${refineSec(r, v.qty)} giây`, `📈 +${refineXp(r, v.qty, view.smith)} XP thợ rèn`);
    } else facts.push('⚡ Làm ngay');
    facts.push(`🎒 Đang có ${view.count(e.out)}`);
    if (facts.join() !== this.factSig) {
      this.factSig = facts.join();
      this.actFacts.replaceChildren(...facts.map((t) => el('span', { text: t })));
    }

    const busy = (e.kind === 'smith' || e.kind === 'refine') && !!me.smithJob;
    const st = stateOf(blocks);
    const n = v.qty * e.qty;
    const label = `${e.kind === 'smith' ? '⚒ Rèn' : e.kind === 'refine' ? '🔥 Nấu' : e.kind === 'scroll' ? '📃 Viết cuộn' : '🛠️ Chế tạo'}${n > 1 ? ` ×${n}` : ''}`;
    const why = owned ? '✔ Đã có' : blocks.length ? `${STATE_ICON[st]} ${this.shortWhy(e, st, blocks)}` : busy ? '⏳ Đang làm món khác' : '';
    this.go.disabled = !!why;
    this.go.title = blocks.map((x) => x.text).join(' · ');
    setText(this.go, why || label);
    const cls = `btn btn-primary sm-craft st-go${!owned && blocks.length ? ` s-${st}` : ''}`;
    if (this.go.className !== cls) this.go.className = cls;
  }

  /** The item's card, quality odds and what each unit gives back: rebuilt only when these facts change. */
  private renderCard(e: CraftEntry, view: CraftView): void {
    const me = this.smith.me();
    const more: HTMLElement[] = [];
    if (eqOf(e.out)) this.dCard.replaceChildren(itemCard({ item: e.out, qty: 1 }, { noCraft: true, recipe: true, level: me.level, cls: me.cls }));
    else {
      const t = this.tipOf(e);
      const ico = el('div', { class: 'ic-icon' });
      const sk = e.kind === 'scroll' ? SKILLS[e.id as SkillId] : null;
      if (sk) ico.textContent = sk.icon;
      else setItemIcon(ico, e.out);
      const name = el('div', { class: 'ic-name', text: sk ? `Cuộn: ${sk.name}` : ITEMS[e.out].name });
      if (sk) name.style.color = TIERS[sk.tier].color;
      this.dCard.replaceChildren(
        el('div', { class: 'item-card' }, [
          el('div', { class: 'ic-head' }, [ico, el('div', {}, [name, el('div', { class: 'ic-kind', text: t?.sub ?? '' })])]),
          ...(t?.lines ?? []).map((l) => (typeof l === 'string' ? el('div', { class: 'tip-line', text: l }) : el('div', { class: `tip-line${l.cls ? ` tip-${l.cls}` : ''}`, text: l.text }))),
        ]),
      );
    }
    if (e.kind === 'smith') {
      const r = smithRecipe(e.id)!;
      more.push(
        el('div', { class: 'sm-h', text: view.smith < r.smith ? `Chất lượng khi đủ thợ rèn cấp ${r.smith}` : `Chất lượng có thể ra (thợ rèn cấp ${view.smith})` }),
        oddsBar(Math.max(view.smith, r.smith), r.smith, this.smith.qualityBonus()),
      );
      if (r.alts.length) more.push(el('div', { class: 'muted', text: `🔁 ${altText(r, nameOf)}` }));
    }
    const back = e.kind === 'instant' ? RECIPES.find((r) => r.id === e.id)?.returns : undefined;
    if (back) more.push(el('div', { class: 'muted', text: `↩ Trả lại mỗi lần: ${Object.entries(back).map(([i, n]) => `${n} ${nameOf(i)}`).join(', ')}` }));
    this.dMore.replaceChildren(...more);
  }

  /** An instant craft arrived in the bag: flash it. */
  private checkMade(): void {
    const w = this.waiting;
    if (!w) return;
    if (this.have(w.item) > w.have) {
      const row = this.rows.find((r) => r.key === w.key);
      if (row) this.flash(row);
      this.waiting = null;
    } else if (performance.now() - w.at > 3000) this.waiting = null;
  }
}
