/**
 * Blacksmithing parts shared by the building panel (ui/station.ts), the item work list (ui/upgrade.ts) and the smith NPC:
 * - craftViewOf: what the shared requirement checks read; stateOf / reasonList: missing requirements, each kind with its own look;
 * - matRows, oddsBar, JobBar, resultCard;
 * - repairBox: cost, reasons and button to repair one piece (bag or worn) at the building that makes it;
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
  PLAN_SOURCES,
  QUALITIES,
  QUALITY_IDS,
  SMITH_MATERIALS,
  SMITH_MAX,
  STATION_RANGE,
  countItem,
  eqOf,
  itemStation,
  stationNeedText,
  stationServes,
  npcRepairCoins,
  qualityOdds,
  refineRecipe,
  repairMats,
  repairSmithLevel,
  slotDur,
  slotMaxDur,
  slotQuality,
  slotWear,
  smithBlock,
  smithCost,
  altText,
  smithRecipe,
} from '../../../shared/index';
import type { C2S, CraftStation, CraftView, EqFamily, EqPart, EqTier, ItemId, S2C, SelfState, Slot, SmithBlock, SmithRecipe, SmithView, TalentEffects } from '../../../shared/index';
import { el } from '../util/dom';
import { durColor, inlineIcon, itemCard, setItemIcon } from './itemCard';
import { itemTip, renderSlot, slotExtraSig, slotNameEl } from './items';
import { Panel } from './panel';
import { UpgradeList } from './upgrade';
import { bindTip } from './tooltip';
import './smith.css';

export type SmithDone = Extract<S2C, { t: 'smithDone' }>;

export interface SmithDeps {
  me(): SelfState;
  /** Best level of that building (own or town) within STATION_RANGE, 0 = none. */
  level(station: CraftStation): number;
  /** At a smith NPC: every item can be upgraded and reforged there. */
  nearSmith(): boolean;
  /** Own talent effects (upgrade costs, stat previews). */
  effects(): TalentEffects;
  /** Extra quality odds from talents (qualityOdds bonus). */
  qualityBonus(): number;
  send(msg: C2S): void;
  /** What this NPC asks of the player for a service of base price `base` (friendship, reputation; 0 stays free). */
  npcPrice(npc: string, base: number): number;
  /** In a dungeon or lair: no smithing. */
  underground(): boolean;
}

export const nameOf = (id: string): string => ITEMS[id as ItemId]?.name ?? id;
const dec1 = (n: number): string => String(Math.max(0, Math.round(n * 10) / 10)).replace('.', ',');
const pct = (n: number): string => (n < 0.1 ? dec1(n * 100) : String(Math.round(n * 100)));

export function craftViewOf(d: SmithDeps): CraftView {
  const me = d.me();
  return {
    char: me.level,
    smith: me.smith?.level ?? 1,
    plans: new Set<string>(me.plans ?? []),
    blueprints: new Set<string>(me.blueprints ?? []),
    level: (st) => d.level(st),
    count: (i) => countItem(me.inv, i as ItemId),
  };
}

export type CraftState = 'ok' | SmithBlock['kind'];
/** The hardest missing requirement decides the look of a recipe. */
export function stateOf(b: SmithBlock[]): CraftState {
  for (const k of ['level', 'smith', 'plan', 'station', 'material'] as const) if (b.some((x) => x.kind === k)) return k;
  return 'ok';
}
export const STATE_ICON: Record<CraftState, string> = { ok: '✔', material: '🎒', station: '📍', plan: '📐', smith: '🔒', level: '🔒' };

/** Material rows: icon, name, have / need with a small fill. */
export function matRows(cost: Record<string, number>, count: (i: string) => number, extraCoin = 0): HTMLElement {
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
export function reasonList(b: SmithBlock[], tier?: EqTier, stationHint = `Trong ${STATION_RANGE} ô, của bạn hoặc của thị trấn. Xây ở bảng 🏗 Xây dựng ([[build]])`): HTMLElement | null {
  if (!b.length) return null;
  return el('div', { class: 'sm-reasons' }, b.map((x) => {
    let extra = '';
    const from = x.item ? SMITH_MATERIALS[x.item as keyof typeof SMITH_MATERIALS]?.from : undefined;
    if (x.kind === 'plan' && tier) extra = `Tìm ở: ${PLAN_SOURCES[tier] ?? '—'}`;
    else if (x.kind === 'smith') extra = `Bạn đang cấp ${x.have}. Rèn, nấu và sửa đồ để lên cấp`;
    else if (x.kind === 'station') extra = stationHint;
    else if (x.kind === 'level') extra = `Bạn đang cấp ${x.have}`;
    else if (from) extra = `Từ: ${from}`;
    return el('div', { class: `sm-reason s-${x.kind}` }, [
      el('span', { class: 'sm-reason-ico', text: STATE_ICON[x.kind] }),
      el('div', {}, [el('b', { text: x.text }), extra ? el('small', { text: extra }) : null]),
    ]);
  }));
}

/** Quality odds as one split bar with a labelled legend. */
export function oddsBar(level: number, need: number, bonus: number): HTMLElement {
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
  const v = craftViewOf(d);
  const e = eqOf(s.item);
  const at = itemStation(s.item);
  const level = e ? repairSmithLevel(e.tier) : 1;
  const mats = repairMats(s.item, slotWear(s));
  const blocks: SmithBlock[] = [];
  if (v.smith < level) blocks.push({ kind: 'smith', text: `Cần cấp thợ rèn ${level} để tự sửa`, have: v.smith, need: level });
  if (!stationServes(at, v.level)) blocks.push({ kind: 'station', text: stationNeedText(at) });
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
export class JobBar {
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
        el('small', { class: 'muted', text: 'Đứng yên cạnh công trình. Đi xa là dừng và trả lại nguyên liệu.' }),
      ]),
      el('button', { class: 'btn btn-small btn-danger sm-cancel', text: '✕ Hủy', title: 'Dừng lại và nhận lại toàn bộ nguyên liệu', onclick: () => send({ t: 'smithCancel' }) }),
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
      this.name.textContent = `Đang làm ${out ? ITEMS[out].name : ''}${job.qty > 1 ? ` ×${job.qty}` : ''}`;
    }
    this.left.textContent = `còn ${dec1(job.left)} giây`;
    this.fill.style.width = `${Math.max(0, Math.min(100, (1 - job.left / Math.max(0.1, job.sec)) * 100))}%`;
  }
}

/** S2C smithDone as a card (equipment) or one line (ingots). */
export function resultCard(m: SmithDone, me: SelfState, close: () => void): HTMLElement {
  const e = eqOf(m.slot.item);
  const q = e ? slotQuality(m.slot) : 1;
  const title = !e ? '✔ Nấu xong' : q === 4 ? '🌟 KIỆT TÁC!' : q === 3 ? '✨ Tay nghề xuất sắc!' : '✔ Làm xong';
  const xp = m.xp ? `+${m.xp} XP thợ rèn${m.levels ? ' · LÊN CẤP THỢ RÈN!' : ''}` : '';
  return el('div', { class: `sm-result q${q}`, style: `--q:${e ? QUALITIES[q].color : '#7ddc6a'}` }, [
    el('div', { class: 'sm-result-head' }, [
      el('b', { text: title }),
      el('span', { class: 'sm-xp', text: xp }),
      el('button', { class: 'panel-close', text: '✕', title: 'Đóng kết quả', onclick: close }),
    ]),
    e ? itemCard(m.slot, { noCraft: true, level: me.level, cls: me.cls }) : el('div', { class: 'sm-result-mat' }, [inlineIcon(m.slot.item), `${ITEMS[m.slot.item].name} ×${m.slot.qty}`]),
  ]);
}

// ---------------------------------------------------------------- pickers of the NPC window

function famChip(id: EqFamily, icon: string, name: string, active: boolean, pick: () => void): HTMLElement {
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

function entry(id: string, item: ItemId, st: CraftState, text: string, active: boolean, pick: () => void): HTMLElement {
  const ico = el('div', { class: 'sm-ico' });
  setItemIcon(ico, item);
  return el('button', { class: `sm-entry s-${st}${active ? ' active' : ''}`, 'data-recipe': id, 'data-state': st, onclick: pick }, [
    ico,
    el('div', {}, [el('b', { text: ITEMS[item].name }), el('small', { text: `${STATE_ICON[st]} ${text}` })]),
  ]);
}

const recipesOf = (f: EqFamily, t: EqTier): SmithRecipe[] =>
  EQ_BASE_IDS.filter((b) => EQ_BASES[b].family === f).map((b) => smithRecipe(`sm_${b}_t${t}`)).filter((r): r is SmithRecipe => !!r);

// ---------------------------------------------------------------- smith NPC

export class SmithNpcPanel extends Panel {
  private npc = '';
  private tab: 'repair' | 'forge' | 'upgrade' = 'repair';
  private readonly upgrades: UpgradeList;
  private family: EqFamily = 'blade';
  private tier: EqTier = 1;
  private pick = '';
  private sig = '';
  private readonly title: HTMLElement | null;
  private readonly tabs = el('div', { class: 'craft-tabs' });
  private readonly view = el('div', { class: 'craft-view' });

  constructor(
    private readonly d: SmithDeps,
    onClose: () => void,
  ) {
    super('⚒️ Thợ rèn', 'panel-smithnpc', onClose);
    this.title = this.root.querySelector('.panel-title');
    this.upgrades = new UpgradeList(d);
    this.body.append(this.tabs, this.view, this.upgrades.root);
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
    if (this.tab === 'upgrade') this.upgrades.refresh(force);
    const me = this.d.me();
    const inv = me.inv.map((s) => (s ? `${s.item}${s.qty}${slotExtraSig(s)}` : '')).join(',');
    const worn = EQ_PARTS.map((p) => (me.equip?.[p] ? me.equip[p]!.item + slotExtraSig(me.equip[p]!) : '')).join(',');
    const sig = `${this.tab}|${this.family}|${this.tier}|${this.pick}|${inv}|${worn}|${me.level}|${this.d.npcPrice(this.npc, 1000)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const tab = (id: 'repair' | 'forge' | 'upgrade', text: string) => el('button', { class: `mk-tab${this.tab === id ? ' active' : ''}`, 'data-tab': id, text, onclick: () => { this.tab = id; this.refresh(true); } });
    this.tabs.replaceChildren(
      tab('repair', '🔧 Sửa đồ'),
      tab('forge', '⚒ Rèn thuê'),
      tab('upgrade', '⬆️ Nâng cấp'),
      el('span', { class: 'sm-coins' }, [inlineIcon('coin'), String(countItem(me.inv, 'coin'))]),
    );
    this.view.classList.toggle('hidden', this.tab === 'upgrade');
    this.upgrades.root.classList.toggle('hidden', this.tab !== 'upgrade');
    if (this.tab === 'repair') this.renderRepair(me);
    else if (this.tab === 'forge') this.renderForge(me);
  }

  private renderRepair(me: SelfState): void {
    const coins = countItem(me.inv, 'coin');
    const rows: { s: Slot; where: string; cost: number; msg: C2S }[] = [];
    for (const part of EQ_PARTS) {
      const s = me.equip?.[part];
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push({ s, where: `đang mặc · ${EQ_PART_INFO[part].name}`, cost: this.d.npcPrice(this.npc, npcRepairCoins(s.item, slotWear(s))), msg: { t: 'repairItem', where: 'worn', part, npc: this.npc } });
    }
    me.inv.forEach((s, slot) => {
      if (s && slotMaxDur(s) && slotWear(s) > 0) rows.push({ s, where: 'trong túi', cost: this.d.npcPrice(this.npc, npcRepairCoins(s.item, slotWear(s))), msg: { t: 'repairItem', where: 'bag', slot, npc: this.npc } });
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
      el('div', { class: 'hint', text: 'Thợ rèn sửa được mọi bậc, trả bằng xu. Tự sửa ở công trình làm ra món đó thì tốn nguyên liệu nhưng được XP thợ rèn.' }),
    );
  }

  private renderForge(me: SelfState): void {
    // The NPC needs no smith level, plan or station from you: only materials and the fee.
    const count = (i: string) => countItem(me.inv, i as ItemId);
    const fee = (r: SmithRecipe): number => this.d.npcPrice(this.npc, r.npcFee);
    const blocks = (r: SmithRecipe): SmithBlock[] => {
      const v: SmithView = { smith: SMITH_MAX, plans: new Set(r.plan ? [r.plan] : []), level: () => 99, count };
      const out = smithBlock(r, v, nameOf).filter((b) => b.item !== 'coin');
      const need = fee(r) + (r.cost.coin ?? 0);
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
              b.length ? [`🎒 ${b.length === 1 ? b[0].text : `Thiếu ${b.length} thứ`}`] : ['⚒ Nhờ rèn · ', inlineIcon('coin'), String(fee(r))]),
          ]),
          el('div', { class: 'sm-h', text: `Nguyên liệu và tiền công ${fee(r)} xu` }),
          matRows(smithCost(r, count), count, fee(r)),
          r.alts.length ? el('div', { class: 'muted', text: `🔁 ${altText(r, nameOf)}` }) : null,
          reasonList(b, r.tier),
        ]),
      ]),
      el('div', { class: 'hint', text: `Thợ rèn trong làng chỉ làm tới bậc ${NPC_SMITH_MAX_TIER}. Bậc cao hơn phải tự làm ở công trình của bạn.` }),
    );
  }
}
