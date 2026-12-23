/**
 * Active skills (kỹ năng, shared/skills.ts). A skill is owned at a LEVEL 1..rankSkillMaxLevel(class rank), learned from Skill
 * Scrolls (sk_* items, C2S use) and upgraded with Skill Fragments + coins (C2S skillUpgrade); scrolls are written at the
 * summoning altar (ui/station.ts). Skills of every class of the path are kept, later classes may upgrade earlier ones:
 * everything shown goes through skillOf / barSkill (shared/skills.ts), never the raw SKILLS table.
 * - SkillPanel (J): skills of the path grouped by class, search and filters, level x/cap, upgrade cost, "Học ngay" for a
 *   scroll in the bag; bar editing (C2S skillBar) with the Q / Z / X / V buttons on a card or by dragging it onto a slot.
 * - SkillBar (HUD, above the hotbar): icon, key, cooldown sweep and seconds, cost, a dimmed "unavailable" state with the
 *   reason in the tooltip. Game computes the per-slot view and casts on key press / click.
 */
import {
  CLASSES,
  ITEMS,
  SKILLS,
  STATIONS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_IDS,
  RANK_EFFECTS,
  TIER_IDS,
  rankSkillMaxLevel,
  TIERS,
  ultimatesPerBar,
  MILESTONES,
  atRank,
  barSkill,
  countItem,
  skillAllowed,
  skillLearnBlock,
  skillOf,
  skillOfScroll,
  skillScrollItem,
  skillUpgradeCost,
  skillsFor,
  tierIndex,
} from '../../../shared/index';
import type { ClassId, OwnSkill, PowerStats, ResourceDef, SelfState, SkillDef, SkillId, SkillRanks } from '../../../shared/index';
import { SKILL_ACTIONS, keyOf, keyShort, type Action } from '../game/bindings';
import { el } from '../util/dom';
import { fmt, minionLines, pct, skillFacts, spendNeed, summonPower, treeName, type SkillMods } from './classText';
import { Panel } from './panel';
import './skills.css';
import { paintTier, rankEmblem, tierBadge } from './tier';
import { toast } from './toast';
import { bindTip, hideTip, type TipContent, type TipLine } from './tooltip';

/** "F–C 5, B–A 6, S–SS 7, SSS 8" (RANK_EFFECTS). */
export function capTable(): string {
  const groups: { from: string; to: string; cap: number }[] = [];
  for (const t of TIER_IDS) {
    const cap = RANK_EFFECTS[t].skillMax;
    const g = groups[groups.length - 1];
    if (g?.cap === cap) g.to = t;
    else groups.push({ from: t, to: t, cap });
  }
  return groups.map((g) => `${g.from === g.to ? g.from : `${g.from}–${g.to}`} ${g.cap}`).join(', ');
}

/** Drag-and-drop payload type of a skill card. */
const DRAG_TYPE = 'text/x-wso-skill';

const TARGET_TEXT: Record<SkillDef['target'], string> = {
  enemy: '🎯 Một quái (quái dưới chuột / gần chuột nhất trong tầm)',
  around: '🌀 Mọi quái quanh mình',
  direction: '➡ Theo hướng con trỏ chuột',
  point: '📍 Ở chỗ con trỏ chuột',
  self: '🙂 Bản thân',
  dash: '💨 Lướt về phía con trỏ chuột',
  aura: '✨ Mình và đồng đội đứng gần',
  minions: '👥 Vật triệu hồi của mình',
};

const NEEDS_TEXT: Record<'melee' | 'bow' | 'staff', string> = {
  melee: '🗡️ Cần vũ khí cận chiến',
  bow: '🏹 Cần cầm cung hoặc nỏ',
  staff: '🔮 Cần cầm vũ khí phép',
};

/** Cost of a cast at `rank` for the skill bar corner: "3⚡", "4💢", "5%❤". */
export function skillCostText(d: OwnSkill, rank: number, staminaMult = 1, res?: ResourceDef | null): string {
  const st = Math.round(atRank(d.stamina, rank) * staminaMult * 10) / 10;
  const hp = atRank(d.hpCost, rank);
  const ammo = atRank(d.ammo, rank);
  const need = spendNeed(d);
  // The corner is small: the scarce cost first, stamina only when nothing else is paid.
  const parts = [need && res ? `${d.spend!.points === 'all' ? 'hết ' : fmt(need)}${res.icon}` : '', hp ? `${pct(hp)}❤️` : '', ammo ? `${ammo}${ITEMS.arrow.icon}` : ''].filter(Boolean);
  return parts.length ? parts.slice(0, 2).join(' ') : st ? `${fmt(st)}⚡` : '';
}

/** Level from which the bar may hold a second ultimate (milestones.ts). */
const TWO_ULT_LEVEL = MILESTONES.find((m) => (m.ultimates ?? 1) > 1)?.level ?? 60;

/** Who looks at a skill: the character's own numbers, or nothing for the plain table. */
export interface SkillViewer {
  power?: PowerStats;
  maxHp?: number;
}

/** Tooltip of a skill (bar slot, card, scroll); `d` = skillOf(...) of the character. */
export function skillTip(d: OwnSkill, rank: number, extra: string[] = [], cap = rankSkillMaxLevel(null), v: SkillViewer = {}): TipContent {
  const r = Math.max(1, rank);
  const mods: SkillMods | undefined = v.power;
  const lines: TipLine[] = [treeName(d.tree), d.desc, `${rank > 0 ? `Cấp ${rank}/${Math.max(cap, rank)}` : 'Chưa học · cấp 1'}: ${skillFacts(d, r, v.power?.resource, mods).join(' · ')}`, TARGET_TEXT[d.target]];
  if (d.range) lines.push(`Tầm ${fmt(d.range)} ô`);
  if (d.needs) lines.push(NEEDS_TEXT[d.needs]);
  if (d.summon) lines.push(...minionLines(d.summon.unit, summonPower(r), v.power && v.maxHp ? { maxHp: v.maxHp, mods: v.power.mods } : undefined).map((text) => ({ text, cls: 'muted' as const })));
  for (const u of d.upgraded ?? []) lines.push({ text: `⬆ ${u}`, cls: 'good' });
  if (d.kind === 'ultimate') lines.push(`★ Tuyệt kỹ: mỗi thanh kỹ năng chỉ 1 (từ cấp ${TWO_ULT_LEVEL}: 2)`);
  return { title: `${d.icon} ${d.name}`, color: TIERS[d.tier].color, sub: `${TIERS[d.tier].name}${d.kind === 'ultimate' ? ' · Tuyệt kỹ' : ''}`, lines: [...lines, ...extra] };
}

/** Puts `id` in bar slot `slot` (null clears it); a skill is in at most one slot. */
export function assignBar(bar: readonly (SkillId | null)[] | undefined, slot: number, id: SkillId | null): (SkillId | null)[] {
  const out: (SkillId | null)[] = Array.from({ length: SKILL_BAR_SIZE }, (_, i) => bar?.[i] ?? null);
  if (id) for (let i = 0; i < out.length; i++) if (out[i] === id) out[i] = null;
  out[slot] = id;
  return out;
}

function dragSkill(e: DragEvent): SkillId | null {
  const v = e.dataTransfer?.getData(DRAG_TYPE) || e.dataTransfer?.getData('text/plain') || '';
  return (SKILL_IDS as string[]).includes(v) ? (v as SkillId) : null;
}

/** Makes `target` accept dropped skill cards. */
function dropTarget(target: HTMLElement, onDrop: (id: SkillId) => void): void {
  target.addEventListener('dragover', (e) => {
    if (!e.dataTransfer) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    target.classList.add('drop-over');
  });
  target.addEventListener('dragleave', () => target.classList.remove('drop-over'));
  target.addEventListener('drop', (e) => {
    e.preventDefault();
    target.classList.remove('drop-over');
    const id = dragSkill(e);
    if (id) onDrop(id);
  });
}

// ================================================================ HUD skill bar

/** What one skill bar slot shows (Game computes it every frame). */
export interface SkillSlotView {
  id: SkillId | null;
  /** barSkill(...) of the character (null = empty slot). */
  def: OwnSkill | null;
  rank: number;
  /** Seconds of cooldown left (0 = ready). */
  cd: number;
  /** Length of the cooldown in progress (for the sweep). */
  cdMax: number;
  /** Why it cannot be cast right now (not counting the cooldown); null = castable. */
  reason: string | null;
  /** Not enough of the class resource (its colour marks the cost). */
  poor: boolean;
  cost: string;
}

export interface SkillBarHandlers {
  cast(slot: number): void;
  /** Dropped a skill card on a slot. */
  assign(slot: number, id: SkillId): void;
  openPanel(): void;
}

interface BarSlot {
  root: HTMLElement;
  icon: HTMLElement;
  sweep: HTMLElement;
  secs: HTMLElement;
  cost: HTMLElement;
  sig: string;
  cdSig: string;
  view: SkillSlotView | null;
  wasCooling: boolean;
}

export class SkillBar {
  readonly root: HTMLElement;
  private readonly slots: BarSlot[] = [];
  private readonly keys: HTMLElement[] = [];

  constructor(
    h: SkillBarHandlers,
    private readonly viewer: () => SkillViewer,
  ) {
    this.root = el('div', { class: 'skill-bar' });
    // Slot 0 is the weapon art (ART_SLOT = -1), then the skill bar.
    for (let i = 0; i <= SKILL_BAR_SIZE; i++) {
      const icon = el('span', { class: 'skill-icon' });
      const sweep = el('div', { class: 'skill-sweep' });
      const secs = el('span', { class: 'skill-secs' });
      const cost = el('span', { class: 'skill-cost' });
      const key = el('kbd', { class: 'skill-key' });
      const root = el('div', { class: `skill-slot empty${i ? '' : ' art'}` }, [icon, sweep, secs, cost, key]);
      this.keys.push(key);
      root.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        const v = this.slots[i].view;
        if (v?.id || !i) h.cast(i - 1);
        else h.openPanel();
      });
      if (i) dropTarget(root, (id) => h.assign(i - 1, id));
      const s: BarSlot = { root, icon, sweep, secs, cost, sig: '', cdSig: '', view: null, wasCooling: false };
      bindTip(root, () => this.tip(i));
      this.root.append(root);
      this.slots.push(s);
    }
    this.labelKeys();
  }

  /** The bound keys changed (bindings.ts). */
  labelKeys(): void {
    this.keys.forEach((k, i) => (k.textContent = keyShort(slotAction(i))));
  }

  private tip(i: number): TipContent {
    const v = this.slots[i].view;
    const key = keyOf(slotAction(i));
    if (!v?.def && !i) return { title: `Kỹ năng vũ khí (${key})`, lines: ['Cầm một vũ khí để dùng kỹ năng riêng của nó'] };
    if (!v?.def) return { title: `Ô kỹ năng ${key}`, lines: ['Chưa gắn kỹ năng', `Mở bảng Kỹ năng (${keyOf('skills')}) để học và gắn vào ô này`] };
    const extra = [i ? `Phím ${key}` : `Phím ${key} · kỹ năng của vũ khí đang cầm, mạnh hơn ở cấp 25 và 55`];
    if (v.cd > 0) extra.push(`⏳ Còn ${v.cd.toFixed(1)} giây`);
    if (v.reason) extra.push(`⛔ ${v.reason}`);
    return skillTip(v.def, v.rank, extra, undefined, this.viewer());
  }

  update(views: SkillSlotView[]): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const v = views[i] ?? null;
      s.view = v;
      const sig = v?.id ? `${v.id}|${v.rank}|${v.reason ?? ''}|${v.cost}|${v.poor}` : '-';
      if (sig !== s.sig) {
        s.sig = sig;
        const d = v?.def ?? null;
        s.icon.textContent = d ? d.icon : '＋';
        s.cost.textContent = v?.cost ?? '';
        s.root.classList.toggle('empty', !d);
        s.root.classList.toggle('unavailable', !!d && !!v?.reason);
        s.root.classList.toggle('poor', !!d && !!v?.poor);
        s.root.classList.toggle('ult', d?.kind === 'ultimate');
      }
      const cooling = !!v?.id && v.cd > 0.05;
      const cdSig = cooling ? `${Math.ceil(v!.cd * 10)}` : '';
      if (cdSig !== s.cdSig) {
        s.cdSig = cdSig;
        s.root.classList.toggle('cooling', cooling);
        if (cooling) {
          const f = Math.max(0, Math.min(1, v!.cd / Math.max(0.1, v!.cdMax)));
          s.sweep.style.setProperty('--cd', `${(f * 360).toFixed(1)}deg`);
          s.secs.textContent = v!.cd >= 10 ? String(Math.ceil(v!.cd)) : v!.cd.toFixed(1).replace('.', ',');
        } else s.secs.textContent = '';
      }
      // A short flash when a cooldown ends.
      if (s.wasCooling && !cooling && v?.id) {
        s.root.classList.remove('ready-flash');
        void s.root.offsetWidth;
        s.root.classList.add('ready-flash');
      }
      s.wasCooling = cooling;
    }
  }

  /** Brief "pressed" animation (key press). */
  pressed(slot: number, ok: boolean): void {
    const s = this.slots[slot + 1];
    if (!s) return;
    const cls = ok ? 'pressed' : 'denied';
    s.root.classList.remove('pressed', 'denied');
    void s.root.offsetWidth;
    s.root.classList.add(cls);
  }
}

/** Action of a slot of the HUD bar (0 = weapon art). */
function slotAction(i: number): Action {
  return i ? SKILL_ACTIONS[i - 1] : 'art';
}
/** Names of the keys of the skill bar. */
export function skillKeys(): string[] {
  return SKILL_ACTIONS.map(keyOf);
}

// ================================================================ panel (J)

export interface SkillPanelDeps {
  getMe(): SelfState;
  getPower(): PowerStats;
  setBar(bar: (SkillId | null)[]): void;
  upgrade(id: SkillId): void;
  /** Uses the inventory slot (a sk_* scroll: learn). */
  use(slot: number): void;
  /** Opens the class tree (skills of the classes ahead). */
  openTree(): void;
}

const FILTERS = [
  ['all', 'Tất cả'],
  ['learned', 'Đã học'],
  ['missing', 'Chưa học'],
  ['active', 'Chủ động'],
  ['utility', 'Hỗ trợ'],
  ['ultimate', 'Tuyệt kỹ'],
] as const;
type Filter = (typeof FILTERS)[number][0];

const TARGET_SHORT: Record<SkillDef['target'], string> = { enemy: '🎯 một quái', around: '🌀 quanh mình', direction: '➡ theo hướng', point: '📍 chỗ ngắm', self: '🙂 bản thân', dash: '💨 lướt', aura: '✨ đồng đội', minions: '👥 vật triệu hồi' };
const NEEDS_SHORT = { melee: '🗡️ cận chiến', bow: '🏹 cung, nỏ', staff: '🔮 vũ khí phép' } as const;

const plain = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export class SkillPanel extends Panel {
  private readonly frags = el('span', { class: 'talent-points' });
  private readonly coins = el('span', { class: 'talent-points' });
  private readonly levelInfo = el('span', { class: 'muted' });
  private readonly barSlots: HTMLElement[] = [];
  private readonly trees = el('div', { class: 'sk-filter' });
  private readonly kinds = el('div', { class: 'sk-filter' });
  private readonly search = el('input', { class: 'sk-search', type: 'search', placeholder: 'Tìm kỹ năng…', maxlength: 30 });
  private readonly groups = el('div', { class: 'sk-groups' });
  private sig = '';
  private tree: ClassId | 'common' | 'all' = 'all';
  private filter: Filter = 'all';

  constructor(
    private readonly deps: SkillPanelDeps,
    onClose: () => void,
  ) {
    super('⚔️ Kỹ năng', 'panel-skills', onClose);

    const bar = el('div', { class: 'skill-edit-bar' });
    for (let i = 0; i < SKILL_BAR_SIZE; i++) {
      const slot = el('div', { class: 'skill-edit-slot' });
      slot.addEventListener('click', () => {
        const me = this.deps.getMe();
        if (me.skillBar?.[i]) this.deps.setBar(assignBar(me.skillBar, i, null));
      });
      dropTarget(slot, (id) => this.assign(i, id));
      this.barSlots.push(slot);
      bar.append(slot);
    }
    bar.append(el('span', { class: 'muted skill-edit-hint', text: `Bấm ${skillKeys().join(' / ')} trên thẻ hoặc kéo thẻ vào ô. Bấm ô để bỏ. Tối đa 1 tuyệt kỹ (từ cấp ${TWO_ULT_LEVEL}: 2)` }));
    this.search.addEventListener('input', () => this.refresh(true));

    this.body.append(
      el('div', { class: 'sk-top' }, [el('div', { class: 'talent-head' }, [this.frags, this.coins, this.levelInfo]), bar, el('div', { class: 'sk-tools' }, [this.search, this.kinds]), this.trees]),
      this.groups,
      el('div', { class: 'sk-more' }, [
        el('button', { class: 'btn btn-small', type: 'button', text: '🌳 Kỹ năng của các lớp phía trước', onclick: () => this.deps.openTree() }),
        el('span', { class: 'muted', text: `🕯️ Viết Cuộn kỹ năng từ mảnh ở ${STATIONS.summon_altar.name}.` }),
      ]),
      el('div', {
        class: 'muted skill-foot',
        text: `Học bằng Cuộn kỹ năng 📃. Cuộn trùng đổi thành Mảnh kỹ năng 🧩; mảnh + xu để nâng cấp. Cấp tối đa tùy bậc lớp: ${capTable()}. Tiến hóa rồi vẫn dùng được kỹ năng của mọi lớp đã đi qua. Giữa hai lần dùng kỹ năng bất kỳ cần ${SKILL_GCD_SEC} giây.`,
      }),
    );
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const p = this.deps.getPower();
    const owned: SkillRanks = me.skills ?? {};
    const bar = me.skillBar ?? [];
    const path = me.line ?? [];
    const cap = rankSkillMaxLevel(me.rank ?? null, me.level);
    const frags = countItem(me.inv, 'skill_fragment');
    const coins = countItem(me.inv, 'coin');
    const scrolls = me.inv.map((s, i) => (s && skillOfScroll(s.item) ? `${i}:${s.item}` : '')).filter(Boolean).join(',');
    const sig = [cap, path.join(), (me.asc ?? []).join(), me.level, JSON.stringify(owned), bar.join(), frags, coins, scrolls, me.maxHp, p.skillCdMult.toFixed(3), p.magicCdMult.toFixed(3), p.skillStaminaMult.toFixed(3)].join('|');
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.frags.textContent = `${ITEMS.skill_fragment.icon} Mảnh kỹ năng: ${frags}`;
    this.coins.textContent = `${ITEMS.coin.icon} ${coins}`;
    this.levelInfo.replaceChildren(el('span', { class: 'sk-cap', title: `Cấp kỹ năng tối đa theo bậc lớp: ${capTable()}` }, [rankEmblem(me.rank ?? null, 'mini'), el('span', { text: `Kỹ năng tối đa cấp ${cap}` })]));

    this.barSlots.forEach((s, i) => {
      const id = bar[i] ?? null;
      const key = keyOf(SKILL_ACTIONS[i]);
      s.replaceChildren(el('kbd', { text: key }), el('span', { class: 'skill-edit-icon', text: id ? SKILLS[id].icon : '—' }), id ? el('span', { class: 'skill-edit-name', text: SKILLS[id].name }) : '');
      s.classList.toggle('filled', !!id);
      paintTier(s, id ? SKILLS[id].tier : null);
      s.title = id ? `${SKILLS[id].name} · bấm để bỏ khỏi ô ${key}` : `Ô ${key} trống: kéo thẻ kỹ năng vào đây`;
    });

    // Groups: current class, earlier classes, common ones (skillsFor order).
    const all = skillsFor(path, owned);
    const trees = [...new Set(all.map((id) => SKILLS[id].tree))];
    if (this.tree !== 'all' && !trees.includes(this.tree)) this.tree = 'all';
    const chip = (on: boolean, text: string, color: string | null, pick: () => void): HTMLElement => {
      const b = el('button', { class: `sk-chip${on ? ' on' : ''}`, type: 'button', text, onclick: () => (pick(), this.refresh(true)) });
      if (color) b.style.setProperty('--cls', color);
      return b;
    };
    this.trees.replaceChildren(
      chip(this.tree === 'all', `Mọi lớp (${all.length})`, null, () => (this.tree = 'all')),
      ...trees.map((t) => chip(this.tree === t, treeName(t), CLASSES[t]?.color ?? null, () => (this.tree = t))),
    );
    this.kinds.replaceChildren(...FILTERS.map(([f, label]) => chip(this.filter === f, label, null, () => (this.filter = f))));

    const q = plain(this.search.value.trim());
    const shown = all.filter((id) => {
      const d = SKILLS[id];
      if (this.tree !== 'all' && d.tree !== this.tree) return false;
      if (q && !plain(`${d.name} ${d.desc} ${treeName(d.tree)}`).includes(q)) return false;
      const lv = owned[id] ?? 0;
      return this.filter === 'all' || (this.filter === 'learned' ? lv > 0 : this.filter === 'missing' ? lv === 0 : d.kind === this.filter);
    });
    const byLevel = (a: SkillId, b: SkillId): number => SKILLS[a].unlockLevel - SKILLS[b].unlockLevel || tierIndex(SKILLS[a].tier) - tierIndex(SKILLS[b].tier);
    this.groups.replaceChildren(
      ...trees.flatMap((t) => {
        const ids = shown.filter((id) => SKILLS[id].tree === t).sort(byLevel);
        if (!ids.length) return [];
        const mine = all.filter((id) => SKILLS[id].tree === t);
        const h = el('div', { class: 'sk-group-h' }, [
          el('b', { text: treeName(t) }),
          el('span', { class: 'sk-active-tag', text: t === me.cls ? '● Lớp hiện tại' : t === 'common' ? 'Lớp nào cũng dùng được' : '✔ Lớp trước' }),
          el('span', { class: 'muted', text: `đã học ${mine.filter((id) => owned[id]).length}/${mine.length}` }),
        ]);
        h.style.setProperty('--cls', CLASSES[t]?.color ?? '#cbbd94');
        return [h, el('div', { class: 'sk-cards' }, ids.map((id) => this.card(id, me, p, owned, bar, cap, frags, coins)))];
      }),
    );
    if (!shown.length) this.groups.append(el('div', { class: 'muted sk-none', text: 'Không có kỹ năng nào khớp bộ lọc.' }));
    if (!me.cls) this.groups.prepend(el('div', { class: 'hint', text: 'Người sống sót chỉ có kỹ năng chung. Thức tỉnh ở cấp 5 (bảng Nhân vật, [[character]]) để có lớp và kỹ năng của lớp đó.' }));
  }

  private card(id: SkillId, me: SelfState, p: PowerStats, owned: SkillRanks, bar: readonly (SkillId | null)[], cap: number, frags: number, coins: number): HTMLElement {
    const path = me.line ?? [];
    const d = bar.includes(id) ? barSkill(id, bar, path, me.asc ?? []) : skillOf(id, path, me.asc ?? []);
    const lv = owned[id] ?? 0;
    const ranks = (lv > 0 ? [lv, lv + 1].filter((l) => l === lv || l <= cap) : [1]).map((l) =>
      el('div', { class: `skill-rank-row${l === lv ? ' current' : ' next'}` }, [el('b', { text: `Cấp ${l}` }), el('span', { text: skillFacts(d, l, p.resource, p).join(' · ') })]),
    );
    const stop = (f: () => void) => (e: MouseEvent) => {
      e.stopPropagation();
      f();
    };
    let lock = '';
    let action: HTMLElement | null = null;
    if (lv > 0) {
      if (lv >= cap) lock = me.rank ? `✔ Tối đa của bậc lớp ${me.rank}` : '✔ Đã tối đa';
      else {
        const cost = skillUpgradeCost(d.tier, lv);
        const ok = frags >= cost.fragments && coins >= cost.coins;
        action = el('button', {
          class: `btn btn-small sk-up-btn${ok ? ' btn-primary' : ''}`,
          type: 'button',
          disabled: !ok,
          text: `⬆ Cấp ${lv + 1}: ${cost.fragments} ${ITEMS.skill_fragment.icon} + ${cost.coins} ${ITEMS.coin.icon}`,
          title: ok ? 'Nâng cấp kỹ năng' : `Có ${frags} ${ITEMS.skill_fragment.icon}, ${coins} ${ITEMS.coin.icon}`,
          onclick: stop(() => this.deps.upgrade(id)),
        });
      }
    } else {
      const slot = me.inv.findIndex((s) => s?.item === skillScrollItem(id));
      if (skillLearnBlock(id, me.level, path, owned) === 'level') lock = `🔒 Cần cấp ${d.unlockLevel} và Cuộn kỹ năng`;
      else if (slot >= 0) action = el('button', { class: 'btn btn-small btn-primary', type: 'button', text: '📃 Học ngay', onclick: stop(() => this.deps.use(slot)) });
      else lock = '🔒 Cần Cuộn kỹ năng';
    }
    const inBar = bar.indexOf(id);
    const assign = lv > 0
      ? el('div', { class: 'skill-assign' }, skillKeys().map((k, i) => el('button', { class: `btn btn-small skill-assign-btn${i === inBar ? ' on' : ''}`, type: 'button', text: k, title: `Gắn vào ô ${k}`, onclick: stop(() => this.assign(i, id)) })))
      : null;
    const root = el('div', { class: `talent-card skill-card tier-card ${lv > 0 ? 'learned learnable' : 'locked'}${lv >= cap ? ' maxed' : ''}`, draggable: lv > 0 }, [
      el('div', { class: 'talent-top' }, [el('span', { class: 'talent-icon', text: d.icon }), el('span', { class: 'talent-name', text: d.name }), tierBadge(d.tier), el('span', { class: 'talent-rank', text: lv > 0 ? `${lv}/${Math.max(cap, lv)}` : 'Chưa học' })]),
      el('div', { class: 'skill-meta', text: [d.kind === 'ultimate' ? '★ Tuyệt kỹ' : '', TARGET_SHORT[d.target], d.range ? `tầm ${fmt(d.range)} ô` : '', d.needs ? NEEDS_SHORT[d.needs] : ''].filter(Boolean).join(' · ') }),
      el('div', { class: 'talent-desc', text: d.desc }),
      el('div', { class: 'skill-ranks' }, ranks),
      ...(d.summon ? [el('div', { class: 'sk-unit' }, minionLines(d.summon.unit, summonPower(Math.max(1, lv)), { maxHp: me.maxHp, mods: p.mods }).slice(1).map((text) => el('div', { text })))] : []),
      ...(d.upgraded ?? []).map((u) => el('div', { class: 'sk-upgraded', text: `⬆ ${u}` })),
      el('div', { class: 'sk-foot-row' }, [el('span', { class: 'talent-lock', text: lock }), action, assign]),
    ]);
    paintTier(root, d.tier);
    root.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(DRAG_TYPE, id);
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.effectAllowed = 'copy';
      hideTip();
    });
    return root;
  }

  /** Puts an owned, usable skill on the bar; an ultimate too many replaces an older one (ultimatesPerBar). */
  private assign(slot: number, id: SkillId): void {
    const me = this.deps.getMe();
    if (!((me.skills ?? {})[id] ?? 0)) return;
    if (!skillAllowed(id, me.line ?? [])) {
      toast('Chỉ gắn được kỹ năng chung và kỹ năng trong con đường lớp của bạn', 'error');
      return;
    }
    this.deps.setBar(placeOnBar(me.skillBar, slot, id, me.level));
  }
}

/** assignBar + the ultimate rule: other ultimates leave the bar (with a toast) when an ultimate is placed. */
export function placeOnBar(bar: readonly (SkillId | null)[] | undefined, slot: number, id: SkillId, level: number): (SkillId | null)[] {
  const max = ultimatesPerBar(level);
  let kept = 1;
  const out = assignBar(bar, slot, id);
  if (SKILLS[id].kind !== 'ultimate') {
    // Placing a normal skill over nothing: fine. (An ultimate replaced by it just leaves.)
    return out;
  }
  let removed = false;
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    if (i !== slot && s && SKILLS[s].kind === 'ultimate' && ++kept > max) {
      out[i] = null;
      removed = true;
    }
  }
  if (removed) toast(`Mỗi thanh chỉ ${max} tuyệt kỹ: đã thay tuyệt kỹ cũ`, 'info');
  return out;
}
