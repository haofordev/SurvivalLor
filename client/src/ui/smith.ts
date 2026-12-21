/**
 * Blacksmithing UI (2026-12-21, shared/smithing.ts):
 * - ForgeView: the "⚒ Rèn" tab of the crafting panel. Smith level bar, the running job with cancel, the last result as a
 *   card, family + tier choice (or refining), the recipe list where every kind of missing requirement has its own look, and
 *   the detail pane: stats, materials have / need, quality odds, duration and every reason from smithBlock.
 * - repairBox: cost, reasons and button to repair one piece (bag or worn) at the own forge.
 * - SmithNpcPanel: the blacksmith NPC's window: repair for coins, forge tiers 1..NPC_SMITH_MAX_TIER, upgrades.
 * The server decides everything; this file only mirrors its rules with the shared functions.
 */
import {
  EQ_BASES,
  EQ_BASE_IDS,
  EQ_FAMILIES,
  EQ_PARTS,
  EQ_PART_INFO,
  EQ_TIERS,
  EQ_TIER_IDS,
  ITEMS,
  NPC_SMITH_MAX_TIER,
  PLAN_FAMILIES,
  PLAN_MIN_TIER,
  PLAN_SOURCES,
  QUALITIES,
  QUALITY_IDS,
  REFINE_MAX_QTY,
  REFINE_RECIPES,
  SMITH_MATERIALS,
  SMITH_MAX,
  SMITH_STATIONS,
  SMITH_STATION_IDS,
  STATION_RANGE,
  STATION_RANK,
  countItem,
  eqOf,
  npcRepairCoins,
  planId,
  qualityOdds,
  refineBlock,
  refineRecipe,
  refineSec,
  refineXp,
  repairMats,
  repairSmithLevel,
  slotDur,
  slotMaxDur,
  slotQuality,
  slotWear,
  smithBlock,
  smithCraftXp,
  smithRecipe,
  stationForTier,
} from '../../../shared/index';
import type { C2S, EqFamily, EqPart, EqTier, ItemId, S2C, SelfState, Slot, SmithBlock, SmithRecipe, SmithStation, SmithView } from '../../../shared/index';
import { el } from '../util/dom';
import { durColor, inlineIcon, itemCard, setItemIcon } from './itemCard';
import { itemTip, renderSlot, slotExtraSig, slotNameEl } from './items';
import { Panel } from './panel';
import { bindTip } from './tooltip';
import './smith.css';

export type SmithDone = Extract<S2C, { t: 'smithDone' }>;
type Mode = EqFamily | 'refine';

export interface SmithDeps {
  me(): SelfState;
  /** Best smithing station (own or town) in reach as STATION_RANK, −1 = none. */
  stationRank(): number;
  /** Extra quality odds from talents (qualityOdds bonus). */
  qualityBonus(): number;
  send(msg: C2S): void;
  /** In a dungeon or lair: no smithing. */
  underground(): boolean;
}

const nameOf = (id: string): string => ITEMS[id as ItemId]?.name ?? id;
const dec1 = (n: number): string => String(Math.max(0, Math.round(n * 10) / 10)).replace('.', ',');
const pct = (n: number): string => (n < 0.1 ? dec1(n * 100) : String(Math.round(n * 100)));

function viewOf(d: SmithDeps): SmithView {
  const me = d.me();
  return { smith: me.smith?.level ?? 1, plans: new Set<string>(me.plans ?? []), station: d.stationRank(), count: (i) => countItem(me.inv, i as ItemId) };
}

type State = 'ok' | 'material' | 'station' | 'plan' | 'smith';
/** The hardest missing requirement decides the look of a recipe. */
function stateOf(b: SmithBlock[]): State {
  for (const k of ['smith', 'plan', 'station', 'material'] as const) if (b.some((x) => x.kind === k)) return k;
  return 'ok';
}
const STATE_ICON: Record<State, string> = { ok: '✔', material: '🎒', station: '📍', plan: '📐', smith: '🔒' };
function stateText(st: State, r: { smith: number; station: SmithStation }, b: SmithBlock[]): string {
  if (st === 'ok') return 'Rèn được ngay';
  if (st === 'material') return `Thiếu ${b.filter((x) => x.kind === 'material').length} nguyên liệu`;
  if (st === 'station') return `Cần ${SMITH_STATIONS[r.station].name}`;
  if (st === 'plan') return 'Chưa biết bản vẽ';
  return `Cần thợ rèn cấp ${r.smith}`;
}

/** Material rows: icon, name, have / need with a small fill. */
function matRows(cost: Record<string, number>, count: (i: string) => number, extraCoin = 0): HTMLElement {
  const all: Record<string, number> = { ...cost };
  if (extraCoin) all.coin = (all.coin ?? 0) + extraCoin;
  return el('div', { class: 'sm-mats' }, Object.entries(all).map(([id, need]) => {
    const have = count(id);
    const row = el('div', { class: `sm-mat ${have >= need ? 'ok' : 'bad'}` }, [
      inlineIcon(id as ItemId),
      el('span', { class: 'sm-mat-name', text: nameOf(id) }),
      el('b', { text: `${have}/${need}` }),
      el('i', { style: `width:${Math.min(100, Math.round((have / Math.max(1, need)) * 100))}%` }),
    ]);
    bindTip(row, () => itemTip({ item: id as ItemId, qty: 1 }));
    return row;
  }));
}

/** Every missing requirement, each kind with its own icon and what to do about it. */
function reasonList(b: SmithBlock[], tier?: EqTier): HTMLElement | null {
  if (!b.length) return null;
  return el('div', { class: 'sm-reasons' }, b.map((x) => {
    let extra = '';
    const from = x.item ? SMITH_MATERIALS[x.item as keyof typeof SMITH_MATERIALS]?.from : undefined;
    if (x.kind === 'plan' && tier) extra = `Tìm ở: ${PLAN_SOURCES[tier] ?? '—'}`;
    else if (x.kind === 'smith') extra = `Bạn đang cấp ${x.have}. Rèn, nấu và sửa đồ để lên cấp`;
    else if (x.kind === 'station') extra = `Trong ${STATION_RANGE} ô, của bạn hoặc của thị trấn. Xây ở thẻ 🏗 Xây dựng`;
    else if (from) extra = `Từ: ${from}`;
    return el('div', { class: `sm-reason s-${x.kind}` }, [
      el('span', { class: 'sm-reason-ico', text: STATE_ICON[x.kind] }),
      el('div', {}, [el('b', { text: x.text }), extra ? el('small', { text: extra }) : null]),
    ]);
  }));
}

/** Quality odds as one split bar with a labelled legend. */
function oddsBar(level: number, need: number, bonus: number): HTMLElement {
  const odds = qualityOdds(level, need, bonus);
  return el('div', { class: 'sm-odds' }, [
    el('div', { class: 'sm-odds-bar' }, QUALITY_IDS.map((q) => el('i', { style: `flex:${Math.max(0.0001, odds[q])} 0 0;background:${QUALITIES[q].color}`, title: `${QUALITIES[q].name} ${pct(odds[q])}%` }))),
    el('div', { class: 'sm-odds-key' }, QUALITY_IDS.map((q) => el('span', {}, [el('i', { style: `background:${QUALITIES[q].color}` }), `${QUALITIES[q].name} `, el('b', { text: `${pct(odds[q])}%` })]))),
  ]);
}

// ---------------------------------------------------------------- repair

/** What the player needs to repair `s` alone; null when it is whole or never wears. */
function repairInfo(s: Slot, d: SmithDeps): { mats: Record<string, number>; blocks: SmithBlock[] } | null {
  if (!slotMaxDur(s) || slotWear(s) <= 0) return null;
  const v = viewOf(d);
  const e = eqOf(s.item);
  const station: SmithStation = e ? stationForTier(e.tier) : 'workbench';
  const level = e ? repairSmithLevel(e.tier) : 1;
  const mats = repairMats(s.item, slotWear(s));
  const blocks: SmithBlock[] = [];
  if (v.smith < level) blocks.push({ kind: 'smith', text: `Cần cấp thợ rèn ${level} để tự sửa`, have: v.smith, need: level });
  if (v.station < STATION_RANK[station]) blocks.push({ kind: 'station', text: `Đứng gần ${SMITH_STATIONS[station].name}` });
  for (const [item, need] of Object.entries(mats)) {
    const have = v.count(item);
    if (have < need) blocks.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf(item)}`, item, have, need });
  }
  return { mats, blocks };
}

function durText(s: Slot): HTMLElement {
  const max = slotMaxDur(s);
  const left = slotDur(s);
  return el('span', { class: `sm-dur${left <= 0 ? ' broken' : ''}`, style: `--c:${durColor(left / Math.max(1, max))}`, text: left <= 0 ? `💔 Hỏng 0/${max}` : `🔧 ${left}/${max}` });
}

/** "🔧 Sửa" with its cost, or null when there is nothing to repair. */
export function repairBox(target: { where: 'bag'; slot: number } | { where: 'worn'; part: EqPart }, d: SmithDeps): HTMLElement | null {
  const me = d.me();
  const s = target.where === 'bag' ? me.inv[target.slot] : me.equip?.[target.part];
  if (!s) return null;
  const info = repairInfo(s, d);
  if (!info) return null;
  const why = info.blocks.map((b) => b.text).join(' · ');
  return el('span', { class: 'repair-box' }, [
    durText(s),
    el('button', {
      class: 'btn btn-small btn-repair',
      disabled: !!why,
      title: why || 'Sửa đầy độ bền; giữ độ hiếm, chất lượng, cấp nâng và chỉ số phụ',
      onclick: () => d.send(target.where === 'bag' ? { t: 'repairItem', where: 'bag', slot: target.slot } : { t: 'repairItem', where: 'worn', part: target.part }),
    }, ['🔧 Sửa ', ...Object.entries(info.mats).map(([i, n]) => el('span', { class: 'rep-mat' }, [inlineIcon(i as ItemId), String(n)]))]),
    why ? el('small', { class: 'repair-why', text: `${why}, hoặc nhờ thợ rèn ⚒️ trong làng` }) : null,
  ]);
}

// ---------------------------------------------------------------- the running job

/** Item made by a job's recipe id. */
export function jobOut(recipe: string): ItemId | null {
  return (smithRecipe(recipe)?.out ?? refineRecipe(recipe)?.out ?? null) as ItemId | null;
}

/** SelfState.smithJob: what is being made, time left, and cancel. */
class JobBar {
  readonly root = el('div', { class: 'sm-job hidden' });
  private readonly icon = el('div', { class: 'sm-job-ico' });
  private readonly name = el('b');
  private readonly left = el('span', { class: 'sm-job-left' });
  private readonly fill = el('div', { class: 'sm-job-fill' });
  private sig = '';

  constructor(send: (m: C2S) => void) {
    this.root.append(
      this.icon,
      el('div', { class: 'sm-job-main' }, [
        el('div', { class: 'sm-job-top' }, [this.name, this.left]),
        el('div', { class: 'sm-job-track' }, [this.fill]),
        el('small', { class: 'muted', text: 'Đứng yên cạnh lò. Đi xa là dừng và trả lại nguyên liệu.' }),
      ]),
      el('button', { class: 'btn btn-small btn-danger sm-cancel', text: '✕ Hủy', title: 'Dừng rèn và nhận lại toàn bộ nguyên liệu', onclick: () => send({ t: 'smithCancel' }) }),
    );
  }

  render(job: SelfState['smithJob']): void {
    this.root.classList.toggle('hidden', !job);
    if (!job) {
      this.sig = '';
      return;
    }
    const out = jobOut(job.recipe);
    const sig = `${job.recipe}|${job.qty}`;
    if (sig !== this.sig) {
      this.sig = sig;
      setItemIcon(this.icon, out);
      this.name.textContent = `Đang rèn ${out ? ITEMS[out].name : ''}${job.qty > 1 ? ` ×${job.qty}` : ''}`;
    }
    this.left.textContent = `còn ${dec1(job.left)} giây`;
    this.fill.style.width = `${Math.max(0, Math.min(100, (1 - job.left / Math.max(0.1, job.sec)) * 100))}%`;
  }
}

// ---------------------------------------------------------------- pickers shared by the tab and the NPC window

function famChip(id: Mode, icon: string, name: string, active: boolean, pick: () => void): HTMLElement {
  return el('button', { class: `sm-fam${active ? ' active' : ''}`, 'data-fam': id, title: name, onclick: pick }, [el('span', { text: icon }), el('small', { text: name })]);
}

interface TierState {
  mark: string;
  cls?: string;
  title: string;
  disabled?: boolean;
}
function tierChip(t: EqTier, active: boolean, s: TierState, pick: () => void): HTMLElement {
  const d = EQ_TIERS[t];
  return el('button', { class: `sm-tier${active ? ' active' : ''}${s.cls ? ` ${s.cls}` : ''}`, 'data-tier': String(t), style: `--c:${d.color}`, disabled: !!s.disabled, title: s.title, onclick: pick }, [
    el('b', { text: String(t) }), el('small', { text: d.name }), el('i', { text: s.mark }),
  ]);
}

function entry(id: string, item: ItemId, st: State, text: string, active: boolean, pick: () => void): HTMLElement {
  const ico = el('div', { class: 'sm-ico' });
  setItemIcon(ico, item);
  return el('button', { class: `sm-entry s-${st}${active ? ' active' : ''}`, 'data-recipe': id, 'data-state': st, onclick: pick }, [
    ico,
    el('div', {}, [el('b', { text: ITEMS[item].name }), el('small', { text: `${STATE_ICON[st]} ${text}` })]),
  ]);
}

const recipesOf = (f: EqFamily, t: EqTier): SmithRecipe[] =>
  EQ_BASE_IDS.filter((b) => EQ_BASES[b].family === f).map((b) => smithRecipe(`sm_${b}_t${t}`)).filter((r): r is SmithRecipe => !!r);

// ---------------------------------------------------------------- the "⚒ Rèn" tab

export class ForgeView {
  readonly root = el('div', { class: 'craft-view sm-view' });
  private readonly head = el('div', { class: 'sm-head' });
  private readonly job: JobBar;
  private readonly result = el('div', { class: 'sm-result hidden' });
  private readonly famRow = el('div', { class: 'sm-fams' });
  private readonly tierRow = el('div', { class: 'sm-tiers' });
  private readonly list = el('div', { class: 'sm-list' });
  private readonly detail = el('div', { class: 'sm-detail' });
  private mode: Mode = 'blade';
  private tier: EqTier = 1;
  private pick = '';
  private qty = 1;
  private sig = '';

  constructor(private readonly d: SmithDeps) {
    this.job = new JobBar((m) => d.send(m));
    this.root.append(this.head, this.job.root, this.result, this.famRow, this.tierRow, el('div', { class: 'sm-split' }, [this.list, this.detail]));
  }

  /** S2C smithDone: the result card. */
  onDone(m: SmithDone): void {
    const e = eqOf(m.slot.item);
    const q = e ? slotQuality(m.slot) : 1;
    const title = !e ? '✔ Nấu xong' : q === 4 ? '🌟 KIỆT TÁC!' : q === 3 ? '✨ Tay nghề xuất sắc!' : '✔ Rèn xong';
    const xp = m.xp ? `+${m.xp} XP thợ rèn${m.levels ? ' · LÊN CẤP THỢ RÈN!' : ''}` : '';
    const me = this.d.me();
    this.result.className = `sm-result q${q}`;
    this.result.style.setProperty('--q', e ? QUALITIES[q].color : '#7ddc6a');
    this.result.replaceChildren(
      el('div', { class: 'sm-result-head' }, [
        el('b', { text: title }),
        el('span', { class: 'sm-xp', text: xp }),
        el('button', { class: 'panel-close', text: '✕', title: 'Đóng kết quả', onclick: () => this.result.classList.add('hidden') }),
      ]),
      e ? itemCard(m.slot, { noCraft: true, level: me.level, cls: me.cls }) : el('div', { class: 'sm-result-mat' }, [inlineIcon(m.slot.item), `${ITEMS[m.slot.item].name} ×${m.slot.qty}`]),
    );
    // The card sits above the pickers: bring it into view.
    if (this.root.offsetParent) this.result.scrollIntoView({ block: 'nearest' });
  }

  refresh(force = false): void {
    const me = this.d.me();
    this.job.render(me.smithJob);
    const v = viewOf(this.d);
    const sm = me.smith ?? { level: 1, xp: 0, next: 0 };
    const inv = me.inv.map((s) => (s ? `${s.item}${s.qty}` : '')).join(',');
    const sig = `${this.mode}|${this.tier}|${this.pick}|${this.qty}|${sm.level}|${sm.xp}|${v.station}|${(me.plans ?? []).length}|${me.smithJob ? 1 : 0}|${me.level}|${me.cls}|${this.d.underground()}|${this.d.qualityBonus()}|${inv}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.renderHead(sm, v);
    this.renderPickers(v);
    if (this.mode === 'refine') this.renderRefine(v, !!me.smithJob);
    else this.renderSmith(this.mode, v, !!me.smithJob);
  }

  private renderHead(sm: SelfState['smith'], v: SmithView): void {
    const max = sm.level >= SMITH_MAX;
    let where: string;
    if (this.d.underground()) where = '✘ Trong hầm không rèn được';
    else if (v.station < 0) where = '✘ Không ở cạnh bàn chế tạo hay lò rèn nào';
    else {
      const st = SMITH_STATIONS[SMITH_STATION_IDS.find((s) => STATION_RANK[s] === v.station) ?? 'workbench'];
      where = `✔ Đang ở: ${st.name} (rèn tới bậc ${Math.max(...st.tiers)})`;
    }
    this.head.replaceChildren(
      el('div', { class: 'sm-lvl', title: 'Cấp thợ rèn, tách riêng cấp nhân vật' }, [el('small', { text: 'THỢ RÈN' }), el('b', { text: String(sm.level) })]),
      el('div', { class: 'sm-xpbox' }, [
        el('div', { class: 'sm-xp-track' }, [
          el('div', { class: 'sm-xp-fill', style: `width:${max ? 100 : Math.min(100, (sm.xp / Math.max(1, sm.next)) * 100)}%` }),
          el('span', { text: max ? 'Tối đa' : `${Math.floor(sm.xp)} / ${sm.next} XP` }),
        ]),
        el('div', { class: `sm-station ${where.startsWith('✔') ? 'ok' : 'bad'}`, text: where }),
      ]),
    );
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.pick = '';
    this.qty = 1;
    this.refresh(true);
  }

  private choose(id: string): void {
    this.pick = id;
    this.refresh(true);
    if (window.innerWidth <= 720) this.detail.scrollIntoView({ block: 'nearest' });
  }

  private renderPickers(v: SmithView): void {
    this.famRow.replaceChildren(
      ...EQ_FAMILIES.map((f) => famChip(f, PLAN_FAMILIES[f].icon, PLAN_FAMILIES[f].name, this.mode === f, () => this.setMode(f))),
      famChip('refine', '🔥', 'Nấu luyện', this.mode === 'refine', () => this.setMode('refine')),
    );
    this.tierRow.classList.toggle('hidden', this.mode === 'refine');
    if (this.mode === 'refine') return;
    const f = this.mode;
    this.tierRow.replaceChildren(...EQ_TIER_IDS.map((t) => {
      const d = EQ_TIERS[t];
      const low = v.smith < d.smith;
      const noPlan = t >= PLAN_MIN_TIER && !v.plans.has(planId(f, t));
      return tierChip(t, this.tier === t, {
        mark: low ? `🔒${d.smith}` : noPlan ? '📐' : '✔',
        cls: low ? 'low' : noPlan ? 'noplan' : '',
        title: `Bậc ${t} · ${d.name} · thợ rèn cấp ${d.smith} · nhân vật cấp ${d.level} mới dùng được${noPlan ? ' · chưa biết bản vẽ' : ''}`,
      }, () => {
        this.tier = t;
        this.pick = '';
        this.refresh(true);
      });
    }));
  }

  /** Facts and the button; `b` empty and not busy = can start. */
  private goRow(facts: string[], r: { smith: number; station: SmithStation }, b: SmithBlock[], busy: boolean, label: string, go: () => void): HTMLElement {
    const st = stateOf(b);
    const why = this.d.underground() ? '⛔ Trong hầm không rèn được' : b.length ? `${STATE_ICON[st]} ${stateText(st, r, b)}` : busy ? '⏳ Đang rèn món khác' : '';
    return el('div', { class: 'sm-go' }, [
      el('div', { class: 'sm-facts' }, facts.map((t) => el('span', { text: t }))),
      el('button', { class: `btn btn-primary sm-craft${why ? ` s-${st}` : ''}`, disabled: !!why, title: b.map((x) => x.text).join(' · '), text: why || label, onclick: go }),
    ]);
  }

  private renderSmith(f: EqFamily, v: SmithView, busy: boolean): void {
    const recipes = recipesOf(f, this.tier);
    if (!recipes.some((r) => r.id === this.pick)) this.pick = recipes[0]?.id ?? '';
    this.list.replaceChildren(...recipes.map((r) => {
      const b = smithBlock(r, v, nameOf);
      const st = stateOf(b);
      return entry(r.id, r.out, st, stateText(st, r, b), r.id === this.pick, () => this.choose(r.id));
    }));
    const r = smithRecipe(this.pick);
    if (!r) return;
    const b = smithBlock(r, v, nameOf);
    const me = this.d.me();
    const why = reasonList(b, r.tier);
    this.detail.replaceChildren(
      itemCard({ item: r.out, qty: 1 }, { noCraft: true, recipe: true, level: me.level, cls: me.cls }),
      this.goRow([`⏳ ${r.sec} giây`, `📈 +${smithCraftXp(r.tier, v.smith)} XP thợ rèn`], r, b, busy, '⚒ Rèn', () => this.d.send({ t: 'smithCraft', recipe: r.id })),
      ...(why ? [why] : []),
      el('div', { class: 'sm-h', text: `Nguyên liệu · ${SMITH_STATIONS[r.station].name}` }),
      matRows(r.cost, v.count),
      el('div', { class: 'sm-h', text: v.smith < r.smith ? `Chất lượng khi đủ cấp ${r.smith}` : `Chất lượng có thể ra (thợ rèn ${v.smith})` }),
      oddsBar(Math.max(v.smith, r.smith), r.smith, this.d.qualityBonus()),
    );
  }

  private renderRefine(v: SmithView, busy: boolean): void {
    if (!REFINE_RECIPES.some((r) => r.id === this.pick)) this.pick = REFINE_RECIPES[0].id;
    this.list.replaceChildren(...REFINE_RECIPES.map((r) => {
      const b = refineBlock(r, 1, v, nameOf);
      const st = stateOf(b);
      return entry(r.id, r.out, st, st === 'ok' ? 'Nấu được ngay' : stateText(st, r, b), r.id === this.pick, () => this.choose(r.id));
    }));
    const r = refineRecipe(this.pick)!;
    const most = Math.max(1, Math.min(REFINE_MAX_QTY, ...Object.entries(r.cost).map(([i, n]) => Math.floor(v.count(i) / n))));
    this.qty = Math.max(1, Math.min(REFINE_MAX_QTY, this.qty));
    const b = refineBlock(r, this.qty, v, nameOf);
    const ico = el('div', { class: 'ic-icon' });
    setItemIcon(ico, r.out);
    const step = (text: string, n: number) => el('button', { class: 'btn btn-small', text, onclick: () => { this.qty = n; this.refresh(true); } });
    const why = reasonList(b);
    this.detail.replaceChildren(
      el('div', { class: 'ic-head' }, [ico, el('div', {}, [el('div', { class: 'ic-name', text: ITEMS[r.out].name }), el('div', { class: 'ic-kind', text: `Trong túi: ${v.count(r.out)} · thợ rèn cấp ${r.smith}` })])]),
      el('div', { class: 'sm-qty' }, [el('span', { text: 'Số lượng' }), step('−', this.qty - 1), el('b', { text: `×${this.qty * r.qty}` }), step('+', this.qty + 1), step('+5', this.qty + 5), step(`Tối đa ${most * r.qty}`, most)]),
      this.goRow([`⏳ ${refineSec(r, this.qty)} giây`, `📈 +${refineXp(r, this.qty, v.smith)} XP thợ rèn`], r, b, busy, '🔥 Nấu', () => this.d.send({ t: 'smithCraft', recipe: r.id, qty: this.qty })),
      ...(why ? [why] : []),
      el('div', { class: 'sm-h', text: `Nguyên liệu · ${SMITH_STATIONS[r.station].name}` }),
      matRows(Object.fromEntries(Object.entries(r.cost).map(([i, n]) => [i, n * this.qty])), v.count),
    );
  }
}

// ---------------------------------------------------------------- smith NPC

export class SmithNpcPanel extends Panel {
  private npc = '';
  private tab: 'repair' | 'forge' = 'repair';
  private family: EqFamily = 'blade';
  private tier: EqTier = 1;
  private pick = '';
  private sig = '';
  private readonly title: HTMLElement | null;
  private readonly tabs = el('div', { class: 'craft-tabs' });
  private readonly view = el('div', { class: 'craft-view' });

  constructor(
    private readonly d: Pick<SmithDeps, 'me' | 'send'> & { openUpgrade(): void },
    onClose: () => void,
  ) {
    super('⚒️ Thợ rèn', 'panel-smithnpc', onClose);
    this.title = this.root.querySelector('.panel-title');
    this.body.append(this.tabs, this.view);
  }

  get npcId(): string | null {
    return this.isOpen ? this.npc : null;
  }

  setNpc(id: string, name: string): void {
    this.npc = id;
    this.sig = '';
    if (this.title) this.title.textContent = `⚒️ ${name}`;
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.d.me();
    const inv = me.inv.map((s) => (s ? `${s.item}${s.qty}${slotExtraSig(s)}` : '')).join(',');
    const worn = EQ_PARTS.map((p) => (me.equip?.[p] ? me.equip[p]!.item + slotExtraSig(me.equip[p]!) : '')).join(',');
    const sig = `${this.tab}|${this.family}|${this.tier}|${this.pick}|${inv}|${worn}|${me.level}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const tab = (id: 'repair' | 'forge', text: string) => el('button', { class: `mk-tab${this.tab === id ? ' active' : ''}`, 'data-tab': id, text, onclick: () => { this.tab = id; this.refresh(true); } });
    this.tabs.replaceChildren(
      tab('repair', '🔧 Sửa đồ'),
      tab('forge', '⚒ Rèn thuê'),
      el('button', { class: 'mk-tab', text: '⬆️ Nâng cấp', onclick: () => this.d.openUpgrade() }),
      el('span', { class: 'sm-coins' }, [inlineIcon('coin'), String(countItem(me.inv, 'coin'))]),
    );
    if (this.tab === 'repair') this.renderRepair(me);
    else this.renderForge(me);
  }

  private renderRepair(me: SelfState): void {
    const coins = countItem(me.inv, 'coin');
    const rows: { s: Slot; where: string; cost: number; msg: C2S }[] = [];
    for (const part of EQ_PARTS) {
      const s = me.equip?.[part];
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push({ s, where: `đang mặc · ${EQ_PART_INFO[part].name}`, cost: npcRepairCoins(s.item, slotWear(s)), msg: { t: 'repairItem', where: 'worn', part, npc: this.npc } });
    }
    me.inv.forEach((s, slot) => {
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push({ s, where: 'trong túi', cost: npcRepairCoins(s.item, slotWear(s)), msg: { t: 'repairItem', where: 'bag', slot, npc: this.npc } });
    });
    if (!rows.length) {
      this.view.replaceChildren(el('div', { class: 'sm-empty', text: '✔ Đồ của bạn còn tốt, không có gì phải sửa.' }));
      return;
    }
    rows.sort((a, b) => slotWear(b.s) - slotWear(a.s));
    const total = rows.reduce((n, r) => n + r.cost, 0);
    this.view.replaceChildren(
      ...rows.map((r) => {
        const icon = el('span', { class: 'slot-icon' });
        const qty = el('span', { class: 'slot-qty' });
        const slot = el('div', { class: 'slot' }, [icon, qty]);
        renderSlot(icon, qty, r.s);
        bindTip(slot, () => itemTip(r.s, undefined, { noCompare: true }));
        const poor = coins < r.cost;
        return el('div', { class: 'craft-row' }, [
          slot,
          el('div', { class: 'craft-info' }, [el('div', { class: 'craft-name' }, [slotNameEl(r.s), el('span', { class: 'upg-slot', text: r.where })]), durText(r.s)]),
          el('button', { class: 'btn btn-primary btn-small btn-npcrepair', disabled: poor, title: poor ? `Thiếu ${r.cost - coins} xu` : 'Sửa đầy độ bền', onclick: () => this.d.send(r.msg) }, ['🔧 Sửa ', inlineIcon('coin'), String(r.cost)]),
        ]);
      }),
      el('button', {
        class: 'btn btn-block btn-repairall', disabled: coins < total, title: coins < total ? `Thiếu ${total - coins} xu` : '',
        onclick: () => { for (const r of rows) this.d.send(r.msg); },
      }, [`🔧 Sửa hết ${rows.length} món · `, inlineIcon('coin'), String(total)]),
      el('div', { class: 'hint', text: 'Thợ rèn sửa được mọi bậc, trả bằng xu. Tự sửa ở lò rèn thì tốn nguyên liệu nhưng được XP thợ rèn.' }),
    );
  }

  private renderForge(me: SelfState): void {
    // The NPC needs no smith level, plan or station from you: only materials and the fee.
    const count = (i: string) => countItem(me.inv, i as ItemId);
    const blocks = (r: SmithRecipe): SmithBlock[] => {
      const v: SmithView = { smith: SMITH_MAX, plans: new Set(r.plan ? [r.plan] : []), station: 99, count };
      const out = smithBlock(r, v, nameOf).filter((b) => b.item !== 'coin');
      const need = r.npcFee + (r.cost.coin ?? 0);
      const have = count('coin');
      if (have < need) out.push({ kind: 'material', text: `Thiếu ${need - have} ${nameOf('coin')}`, item: 'coin', have, need });
      return out;
    };
    const recipes = recipesOf(this.family, this.tier);
    if (!recipes.some((r) => r.id === this.pick)) this.pick = recipes[0].id;
    const r = smithRecipe(this.pick)!;
    const b = blocks(r);
    this.view.replaceChildren(
      el('div', { class: 'sm-fams' }, EQ_FAMILIES.map((f) => famChip(f, PLAN_FAMILIES[f].icon, PLAN_FAMILIES[f].name, this.family === f, () => { this.family = f; this.refresh(true); }))),
      el('div', { class: 'sm-tiers' }, EQ_TIER_IDS.filter((t) => t <= NPC_SMITH_MAX_TIER).map((t) =>
        tierChip(t, this.tier === t, { mark: me.level < EQ_TIERS[t].level ? `cấp ${EQ_TIERS[t].level}` : '✔', cls: '', title: `Bậc ${t} · ${EQ_TIERS[t].name} · nhân vật cấp ${EQ_TIERS[t].level} mới dùng được` }, () => { this.tier = t; this.refresh(true); }))),
      el('div', { class: 'sm-split' }, [
        el('div', { class: 'sm-list' }, recipes.map((x) => {
          const xb = blocks(x);
          return entry(x.id, x.out, stateOf(xb), xb.length ? `Thiếu ${xb.length} thứ` : 'Đủ nguyên liệu và xu', x.id === this.pick, () => { this.pick = x.id; this.refresh(true); });
        })),
        el('div', { class: 'sm-detail' }, [
          itemCard({ item: r.out, qty: 1 }, { noCraft: true, recipe: true, level: me.level, cls: me.cls }),
          el('div', { class: 'sm-go' }, [
            el('div', { class: 'sm-facts' }, [el('span', { text: 'Làm ngay, không cần cấp thợ rèn hay bản vẽ' })]),
            el('button', { class: `btn btn-primary sm-craft${b.length ? ' s-material' : ''}`, disabled: b.length > 0, title: b.map((x) => x.text).join(' · '), onclick: () => this.d.send({ t: 'npcForge', npc: this.npc, recipe: r.id }) },
              b.length ? [`🎒 ${b.length === 1 ? b[0].text : `Thiếu ${b.length} thứ`}`] : ['⚒ Nhờ rèn · ', inlineIcon('coin'), String(r.npcFee)]),
          ]),
          el('div', { class: 'sm-h', text: `Nguyên liệu và tiền công ${r.npcFee} xu` }),
          matRows(r.cost, count, r.npcFee),
          reasonList(b, r.tier),
        ]),
      ]),
      el('div', { class: 'hint', text: `Thợ rèn trong làng chỉ làm tới bậc ${NPC_SMITH_MAX_TIER}. Bậc cao hơn phải tự rèn ở lò của bạn.` }),
    );
  }
}
