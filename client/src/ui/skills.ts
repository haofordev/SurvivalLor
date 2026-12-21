/**
 * Active skills (kỹ năng, shared/skills.ts). Since the tiered progression (2026-12-18, shared/scrolls.ts) skills are
 * owned at a LEVEL 1..rankSkillMaxLevel(class rank), learned from Skill Scrolls (sk_* items, C2S use) and upgraded with Skill
 * Fragments + coins (C2S skillUpgrade); fragments also craft scrolls (C2S scrollCraft). Skills of every class in
 * the class line are kept and usable, with the common ones (≤ ultimatesPerBar(level) ultimates on the bar).
 * - SkillPanel (J): groups current class / common / earlier classes of the line, tier badge, level x/cap, upgrade cost,
 *   "Học ngay" for a scroll in the bag, the scroll-crafting list and the classes one can still evolve into; bar editing (C2S skillBar)
 *   with the Q / Z / X / V buttons on a card or by dragging a card onto a bar slot (in the panel or on the HUD).
 * - SkillBar (HUD, above the hotbar): the SKILL_BAR_SIZE slots with icon, key, cooldown sweep and seconds,
 *   stamina / arrow cost, a dimmed "unavailable" state with the reason in the tooltip. Game computes the per-slot
 *   view (availability needs the held weapon, ammo, stamina, cooldowns) and casts on key press / click.
 */
import {
  CLASSES,
  CLASS_IDS,
  ITEMS,
  SCROLL_CRAFT_FRAGMENTS,
  SKILLS,
  STATUSES,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_IDS,
  SKILL_KEY_LABELS,
  BASIC_CLASSES,
  RANK_EFFECTS,
  TIER_IDS,
  evolutionsFrom,
  rankSkillMaxLevel,
  TIERS,
  ultimatesPerBar,
  MILESTONES,
  atRank,
  countItem,
  skillAllowed,
  skillLearnBlock,
  skillLevelCd,
  skillLevelMult,
  skillOfScroll,
  skillOwnable,
  skillScrollItem,
  skillUpgradeCost,
  tierIndex,
} from '../../../shared/index';
import type { ClassId, SelfState, SkillDef, SkillId, SkillRanks, SkillStatus } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import './skills.css';
import { paintTier, rankEmblem, tierBadge } from './tier';
import { toast } from './toast';
import { bindTip, hideTip, type TipContent } from './tooltip';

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

const COMMON_TREE = { icon: '🌿', name: 'Chung', hint: 'Mọi lớp đều học được, dùng với mọi thứ đang cầm' };

const TARGET_TEXT: Record<SkillDef['target'], string> = {
  enemy: '🎯 Một quái (quái dưới chuột / gần chuột nhất trong tầm)',
  around: '🌀 Mọi quái quanh mình',
  direction: '➡ Theo hướng con trỏ chuột',
  point: '📍 Ở chỗ con trỏ chuột',
  self: '🙂 Bản thân',
  dash: '💨 Lướt về phía con trỏ chuột',
  aura: '✨ Mình và đồng đội đứng gần',
};

const NEEDS_TEXT: Record<'melee' | 'bow' | 'staff', string> = {
  melee: '🗡️ Cần vũ khí cận chiến (không dùng với cung, gậy)',
  bow: '🏹 Cần cầm cung',
  staff: '🔮 Cần cầm gậy phép',
};

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace('.', ','));
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** "☠️ Trúng độc 6s (35% đòn/giây)" for a skill's status at `rank`. */
export function statusText(st: SkillStatus, rank: number): string {
  const def = STATUSES[st.id];
  const dur = atRank(st.dur, rank);
  const p = atRank(st.power, rank);
  let what = '';
  switch (st.id) {
    case 'poison':
    case 'bleed':
    case 'burn':
      what = `${pct(p)} sát thương đòn mỗi giây`;
      break;
    case 'regen':
      what = `${pct(p)} máu mỗi giây`;
      break;
    case 'slow':
      what = `chậm ${pct(p)}`;
      break;
    case 'guard':
    case 'iron':
      what = `giảm ${pct(p)} sát thương nhận${st.id === 'iron' ? ', đi chậm' : ''}`;
      break;
    case 'rage':
      what = `+${pct(p)} sát thương, đánh nhanh hơn`;
      break;
    case 'marked':
      what = `nhận thêm ${pct(p)} sát thương`;
      break;
    case 'focus':
      what = `+${pct(p)} chí mạng`;
      break;
    case 'counter':
      what = `phản ${fmt(p)}× mỗi đòn`;
      break;
    case 'gather_boost':
      what = `+${pct(p)} sức thu thập`;
      break;
    case 'venom_blade':
      what = `đòn cận chiến gây độc ${pct(p)} đòn mỗi giây`;
      break;
    default:
      what = '';
  }
  return `${def.icon} ${def.name} ${fmt(dur)} giây${what ? ` (${what})` : ''}`;
}

/** The numbers of one rank of a skill, e.g. "×2 sát thương · hồi 8 giây · 3 ⚡". */
export function skillRankLine(d: SkillDef, rank: number, staminaMult = 1): string {
  const parts: string[] = [];
  const lm = skillLevelMult(d, rank);
  const mult = atRank(d.mult, rank) * lm;
  if (mult) parts.push(`×${fmt(Math.round(mult * 100) / 100)} sát thương`);
  if (d.bossMult) parts.push(`×${fmt(d.bossMult)} lên boss`);
  if (d.executeBelow) parts.push(`×${fmt(d.executeMult ?? 1)} khi quái dưới ${pct(d.executeBelow)} máu`);
  if (d.radius) parts.push(`bán kính ${fmt(atRank(d.radius, rank))} ô`);
  if (d.pierce) parts.push(`xuyên ${atRank(d.pierce, rank)} quái (mỗi con sau ×${fmt(d.pierceFalloff ?? 1)})`);
  if (d.arrows) parts.push(`${atRank(d.arrows, rank)} ${atRank(d.ammo, rank) || d.needs === 'bow' ? 'mũi tên' : 'phát'}, quạt ${d.spreadDeg ?? 0}°`);
  if (d.dash) parts.push(`lướt ${fmt(atRank(d.dash, rank))} ô`);
  if (d.heal) parts.push(`hồi ${pct(atRank(d.heal, rank) * lm)} máu${d.allies ? ' cho mọi người trong vòng' : ''}`);
  if (d.restore) parts.push(`hồi ${pct(atRank(d.restore, rank))} thể lực`);
  if (d.status) parts.push(statusText(d.status, rank));
  if (d.selfStatus) parts.push(`${d.target === 'aura' || d.allies ? 'đồng đội: ' : ''}${statusText(d.selfStatus, rank)}`);
  if (d.cleanse) parts.push('giải độc, chảy máu, bỏng, bệnh');
  parts.push(`hồi chiêu ${fmt(Math.round(atRank(d.cooldown, rank) * skillLevelCd(d, rank) * 10) / 10)} giây`);
  const st = Math.round(atRank(d.stamina, rank) * staminaMult * 10) / 10;
  if (st) parts.push(`${fmt(st)} ⚡`);
  const ammo = atRank(d.ammo, rank);
  if (ammo) parts.push(`${ammo} ${ITEMS.arrow.icon}`);
  return parts.join(' · ');
}

/** Cost of a cast at `rank` for the skill bar corner: "3⚡", "3⚡ 3➶". */
export function skillCostText(d: SkillDef, rank: number, staminaMult = 1): string {
  const st = Math.round(atRank(d.stamina, rank) * staminaMult * 10) / 10;
  const ammo = atRank(d.ammo, rank);
  return [st ? `${st}⚡` : '', ammo ? `${ammo}${ITEMS.arrow.icon}` : ''].filter(Boolean).join(' ');
}

/** Level from which the bar may hold a second ultimate (milestones.ts). */
const TWO_ULT_LEVEL = MILESTONES.find((m) => (m.ultimates ?? 1) > 1)?.level ?? 60;

/** Tooltip of a skill (bar slot or card). */
export function skillTip(id: SkillId, rank: number, extra: string[] = [], cap = rankSkillMaxLevel(null)): TipContent {
  const d = SKILLS[id];
  const r = Math.max(1, rank);
  const lines = [d.desc, rank > 0 ? `Cấp ${rank}/${Math.max(cap, rank)} · ${skillRankLine(d, r)}` : `Chưa học · cấp 1: ${skillRankLine(d, 1)}`, TARGET_TEXT[d.target]];
  const tree = d.tree === 'common' ? `${COMMON_TREE.icon} Kỹ năng chung` : `${CLASSES[d.tree].icon} Kỹ năng ${CLASSES[d.tree].name}`;
  lines.unshift(tree);
  if (d.range) lines.push(`Tầm ${fmt(d.range)} ô`);
  if (d.needs) lines.push(NEEDS_TEXT[d.needs]);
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
  rank: number;
  /** Seconds of cooldown left (0 = ready). */
  cd: number;
  /** Length of the cooldown in progress (for the sweep). */
  cdMax: number;
  /** Why it cannot be cast right now (not counting the cooldown); null = castable. */
  reason: string | null;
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

  constructor(h: SkillBarHandlers) {
    this.root = el('div', { class: 'skill-bar' });
    for (let i = 0; i < SKILL_BAR_SIZE; i++) {
      const icon = el('span', { class: 'skill-icon' });
      const sweep = el('div', { class: 'skill-sweep' });
      const secs = el('span', { class: 'skill-secs' });
      const cost = el('span', { class: 'skill-cost' });
      const root = el('div', { class: 'skill-slot empty' }, [icon, sweep, secs, cost, el('kbd', { class: 'skill-key', text: SKILL_KEY_LABELS[i] })]);
      root.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        const v = this.slots[i].view;
        if (v?.id) h.cast(i);
        else h.openPanel();
      });
      dropTarget(root, (id) => h.assign(i, id));
      const s: BarSlot = { root, icon, sweep, secs, cost, sig: '', cdSig: '', view: null, wasCooling: false };
      bindTip(root, () => this.tip(i));
      this.root.append(root);
      this.slots.push(s);
    }
  }

  private tip(i: number): TipContent {
    const v = this.slots[i].view;
    const key = SKILL_KEY_LABELS[i];
    if (!v?.id) return { title: `Ô kỹ năng ${key}`, lines: ['Chưa gắn kỹ năng', 'Mở bảng Kỹ năng (J) để học và gắn vào ô này'] };
    const extra = [`Phím ${key}`];
    if (v.cd > 0) extra.push(`⏳ Còn ${v.cd.toFixed(1)} giây`);
    if (v.reason) extra.push(`⛔ ${v.reason}`);
    return skillTip(v.id, v.rank, extra);
  }

  update(views: SkillSlotView[]): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const v = views[i] ?? null;
      s.view = v;
      const sig = v?.id ? `${v.id}|${v.rank}|${v.reason ?? ''}|${v.cost}` : '-';
      if (sig !== s.sig) {
        s.sig = sig;
        const d = v?.id ? SKILLS[v.id] : null;
        s.icon.textContent = d ? d.icon : '＋';
        s.cost.textContent = v?.cost ?? '';
        s.root.classList.toggle('empty', !d);
        s.root.classList.toggle('unavailable', !!d && !!v?.reason);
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
    const s = this.slots[slot];
    if (!s) return;
    const cls = ok ? 'pressed' : 'denied';
    s.root.classList.remove('pressed', 'denied');
    void s.root.offsetWidth;
    s.root.classList.add(cls);
  }
}

// ================================================================ panel (J)

export interface SkillPanelDeps {
  getMe(): SelfState;
  setBar(bar: (SkillId | null)[]): void;
  upgrade(id: SkillId): void;
  craft(id: SkillId): void;
  /** Uses the inventory slot (a sk_* scroll: learn). */
  use(slot: number): void;
}

interface Card {
  id: SkillId;
  root: HTMLElement;
  level: HTMLElement;
  pips: HTMLElement;
  ranks: HTMLElement;
  lock: HTMLElement;
  action: HTMLElement;
  assign: HTMLElement;
}

/** Group heading of a skill tree. */
function treeHead(tree: ClassId | 'common', active: ClassId | null): HTMLElement {
  if (tree === 'common') return el('div', { class: 'talent-branch', text: `${COMMON_TREE.icon} ${COMMON_TREE.name}` });
  const c = CLASSES[tree];
  const h = el('div', { class: 'talent-branch' }, [
    el('span', { text: `${c.icon} ${c.name} ` }),
    tree === active ? el('span', { class: 'sk-active-tag', text: '● Lớp hiện tại' }) : el('span', { class: 'sk-active-tag', text: '✔ Lớp trước, vẫn dùng được' }),
  ]);
  h.style.color = c.color;
  return h;
}

export class SkillPanel extends Panel {
  private readonly cards = new Map<SkillId, Card>();
  private readonly frags = el('span', { class: 'talent-points' });
  private readonly coins = el('span', { class: 'talent-points' });
  private readonly levelInfo = el('span', { class: 'muted' });
  private readonly barSlots: HTMLElement[] = [];
  private readonly groups = el('div', { class: 'talent-cols skill-cols' });
  private readonly others = el('details', { class: 'skill-others' });
  private readonly craftList = el('div', { class: 'sk-craft-list' });
  private readonly craftBox = el('details', { class: 'skill-others sk-craft' });
  private sig = '';
  /** Highest skill level of the own class rank. */
  private cap = 5;

  constructor(
    private readonly deps: SkillPanelDeps,
    onClose: () => void,
  ) {
    super('⚔️ Kỹ năng', 'panel-skills', onClose);

    const bar = el('div', { class: 'skill-edit-bar' }, [el('span', { class: 'muted', text: 'Thanh kỹ năng:' })]);
    for (let i = 0; i < SKILL_BAR_SIZE; i++) {
      const slot = el('div', { class: 'skill-edit-slot', title: 'Kéo thẻ kỹ năng vào đây · bấm để bỏ' });
      slot.addEventListener('click', () => {
        const me = this.deps.getMe();
        if (me.skillBar?.[i]) this.deps.setBar(assignBar(me.skillBar, i, null));
      });
      dropTarget(slot, (id) => this.assign(i, id));
      this.barSlots.push(slot);
      bar.append(slot);
    }
    bar.append(el('span', { class: 'muted skill-edit-hint', text: `Bấm ${SKILL_KEY_LABELS.join(' / ')} trên thẻ, hoặc kéo thẻ vào ô · tối đa 1 tuyệt kỹ (từ cấp ${TWO_ULT_LEVEL}: 2)` }));

    for (const id of SKILL_IDS) this.makeCard(SKILLS[id]);
    this.craftBox.append(
      el('summary', { text: '🧩 Chế Cuộn kỹ năng từ Mảnh kỹ năng' }),
      el('div', { class: 'muted sk-craft-hint', text: 'Chọn kỹ năng trong con đường lớp của bạn hoặc kỹ năng chung. Cuộn bậc S, SS, SSS không chế được. Cuộn trùng kỹ năng đã học sẽ đổi lại thành mảnh khi dùng.' }),
      this.craftList,
    );

    this.body.append(
      el('div', { class: 'talent-head' }, [this.frags, this.coins, this.levelInfo]),
      bar,
      this.groups,
      this.craftBox,
      this.others,
      el('div', {
        class: 'muted skill-foot',
        text: `Học kỹ năng bằng Cuộn kỹ năng 📃 (F khi cầm, chuột phải trong túi đồ). Cuộn trùng đổi thành Mảnh kỹ năng 🧩; mảnh + xu nâng cấp kỹ năng. Cấp tối đa tùy bậc lớp: ${capTable()}. Tiến hóa rồi vẫn dùng được kỹ năng của mọi lớp đã đi qua. Giữa hai lần dùng kỹ năng bất kỳ cần ${SKILL_GCD_SEC} giây.`,
      }),
    );
  }

  private makeCard(d: SkillDef): void {
    const level = el('span', { class: 'talent-rank' });
    const pips = el('span', { class: 'talent-pips' });
    const ranks = el('div', { class: 'skill-ranks' });
    const lock = el('div', { class: 'talent-lock' });
    const action = el('div', { class: 'sk-action' });
    const assign = el('div', { class: 'skill-assign' });
    for (let i = 0; i < SKILL_BAR_SIZE; i++) {
      assign.append(
        el('button', {
          class: 'btn btn-small skill-assign-btn',
          type: 'button',
          text: SKILL_KEY_LABELS[i],
          title: `Gắn vào ô ${SKILL_KEY_LABELS[i]}`,
          onclick: (e: MouseEvent) => {
            e.stopPropagation();
            this.assign(i, d.id);
          },
        }),
      );
    }
    const name = el('span', { class: 'talent-name', text: d.name });
    const root = el('div', { class: 'talent-card skill-card tier-card' }, [
      el('div', { class: 'talent-top' }, [el('span', { class: 'talent-icon', text: d.icon }), name, tierBadge(d.tier), level]),
      d.kind === 'ultimate' ? el('div', { class: 'sk-ult-tag', text: `★ Tuyệt kỹ (mỗi thanh 1, từ cấp ${TWO_ULT_LEVEL}: 2)` }) : null,
      pips,
      el('div', { class: 'talent-desc', text: d.desc }),
      el('div', { class: 'skill-meta', text: [TARGET_TEXT[d.target], d.range ? `tầm ${fmt(d.range)} ô` : '', d.needs ? NEEDS_TEXT[d.needs] : ''].filter(Boolean).join(' · ') }),
      ranks,
      lock,
      action,
      assign,
    ]);
    paintTier(root, d.tier);
    root.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(DRAG_TYPE, d.id);
      e.dataTransfer.setData('text/plain', d.id);
      e.dataTransfer.effectAllowed = 'copy';
      hideTip();
    });
    this.cards.set(d.id, { id: d.id, root, level, pips, ranks, lock, action, assign });
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const owned: SkillRanks = me.skills ?? {};
    const bar = me.skillBar ?? [];
    const classes: ClassId[] = me.line ?? (me.cls ? [me.cls] : []);
    const cap = rankSkillMaxLevel(me.rank ?? null, me.level);
    this.cap = cap;
    const frags = countItem(me.inv, 'skill_fragment');
    const coins = countItem(me.inv, 'coin');
    const scrolls = me.inv.map((s, i) => (s && skillOfScroll(s.item) ? `${i}:${s.item}` : '')).filter(Boolean).join(',');
    const sig = `${cap}|${me.cls}|${classes.join(',')}|${me.level}|${JSON.stringify(owned)}|${bar.join(',')}|${frags}|${coins}|${scrolls}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.frags.textContent = `${ITEMS.skill_fragment.icon} Mảnh kỹ năng: ${frags}`;
    this.coins.textContent = `${ITEMS.coin.icon} ${coins}`;
    const active = me.cls ? CLASSES[me.cls] : null;
    this.levelInfo.replaceChildren(
      el('span', { text: `Cấp ${me.level} · ${active ? `${active.icon} ${active.name}` : '🧍 Người sống sót'}` }),
      el('span', { class: 'sk-cap', title: `Cấp kỹ năng tối đa theo bậc lớp: ${capTable()}` }, [rankEmblem(me.rank ?? null, 'mini'), el('span', { text: `Kỹ năng tối đa cấp ${cap}` })]),
    );

    this.barSlots.forEach((s, i) => {
      const id = bar[i] ?? null;
      s.replaceChildren(el('kbd', { text: SKILL_KEY_LABELS[i] }), el('span', { class: 'skill-edit-icon', text: id ? SKILLS[id].icon : '—' }));
      s.classList.toggle('filled', !!id);
      paintTier(s, id ? SKILLS[id].tier : null);
      s.title = id ? `${SKILLS[id].name} · bấm để bỏ khỏi ô ${SKILL_KEY_LABELS[i]}` : `Ô ${SKILL_KEY_LABELS[i]} trống: kéo thẻ kỹ năng vào đây`;
    });

    // Groups: current class, common, earlier classes of the line (latest first).
    const trees: (ClassId | 'common')[] = [];
    if (me.cls) trees.push(me.cls);
    trees.push('common');
    for (const c of [...classes].reverse()) if (c !== me.cls) trees.push(c);
    const byLevel = (a: SkillId, b: SkillId) => SKILLS[a].unlockLevel - SKILLS[b].unlockLevel || tierIndex(SKILLS[a].tier) - tierIndex(SKILLS[b].tier);
    const visible = (id: SkillId) => SKILLS[id].enabled !== false && (!SKILLS[id].hidden || (owned[id] ?? 0) > 0);
    this.groups.replaceChildren(
      ...trees.map((tree) => {
        const ids = SKILL_IDS.filter((id) => SKILLS[id].tree === tree && visible(id)).sort(byLevel);
        const col = el('div', { class: 'talent-col' }, [treeHead(tree, me.cls)]);
        if (tree === 'common') col.append(el('div', { class: 'skill-tree-hint muted', text: COMMON_TREE.hint }));
        col.append(el('div', { class: 'skill-col-cards' }, ids.map((id) => this.cards.get(id)!.root)));
        return col;
      }),
    );
    if (!me.cls) {
      this.groups.prepend(
        el('div', { class: 'talent-col' }, [
          el('div', { class: 'talent-branch', text: '🧍 Chưa có lớp' }),
          el('div', { class: 'skill-tree-hint muted', text: 'Người sống sót chỉ có kỹ năng chung. Thức tỉnh ở cấp 5 (bảng Nhân vật, O) để có lớp và kỹ năng của lớp đó.' }),
        ]),
      );
    }

    for (const c of this.cards.values()) this.paintCard(c, me, owned, classes, bar, frags, coins);

    // Classes ahead: what the line can still evolve into (a Survivor: the basic classes).
    const ahead: ClassId[] = me.cls ? [] : BASIC_CLASSES.slice();
    if (me.cls) for (const queue: ClassId[] = [me.cls]; queue.length; ) for (const e of evolutionsFrom(queue.shift()!)) if (!ahead.includes(e.to)) ahead.push(e.to), queue.push(e.to);
    const next = ahead.filter((id) => !classes.includes(id) && CLASSES[id].enabled !== false);
    this.others.hidden = next.length === 0;
    this.others.replaceChildren(
      el('summary', { text: me.cls ? '🔒 Kỹ năng của các lớp có thể tiến hóa' : '🔒 Kỹ năng của các lớp cơ bản (Thức tỉnh ở cấp 5)' }),
      ...next.map((id) => {
        const k = CLASSES[id];
        return el('div', { class: 'skill-other-row' }, [
          el('span', { class: 'skill-other-cls', text: `${k.icon} ${k.name}` }),
          ...SKILL_IDS.filter((s) => SKILLS[s].tree === id && visible(s))
            .sort(byLevel)
            .map((s) => {
              const chip = el('span', { class: 'skill-other-chip', text: SKILLS[s].icon });
              paintTier(chip, SKILLS[s].tier);
              bindTip(chip, () => skillTip(s, 0, [`🔒 Cần thành ${k.name}`]));
              return chip;
            }),
        ]);
      }),
    );

    // Scroll crafting.
    const craftable = SKILL_IDS.filter((id) => {
      const d = SKILLS[id];
      return d.enabled !== false && !d.hidden && skillOwnable(id, classes) && SCROLL_CRAFT_FRAGMENTS[d.tier] !== undefined;
    }).sort((a, b) => tierIndex(SKILLS[a].tier) - tierIndex(SKILLS[b].tier) || byLevel(a, b));
    this.craftList.replaceChildren(
      ...craftable.map((id) => {
        const d = SKILLS[id];
        const need = SCROLL_CRAFT_FRAGMENTS[d.tier]!;
        const has = (owned[id] ?? 0) > 0;
        const row = el('div', { class: 'sk-craft-row' }, [
          el('span', { class: 'sk-craft-icon', text: d.icon }),
          el('span', { class: 'sk-craft-name', text: d.name }),
          tierBadge(d.tier),
          has ? el('span', { class: 'muted sk-craft-own', text: `đã học (cấp ${owned[id]})` }) : null,
          el('span', { class: 'spacer' }),
          el('span', { class: `chip ${frags >= need ? 'ok' : 'bad'}`, text: `${ITEMS.skill_fragment.icon} ${frags}/${need}` }),
          el('button', { class: 'btn btn-small', text: '📃 Chế', disabled: frags < need, onclick: () => this.deps.craft(id) }),
        ]);
        bindTip(row, () => skillTip(id, owned[id] ?? 0, [], cap));
        return row;
      }),
    );
  }

  private paintCard(c: Card, me: SelfState, owned: SkillRanks, classes: ClassId[], bar: readonly (SkillId | null)[], frags: number, coins: number): void {
    const d = SKILLS[c.id];
    const cap = this.cap;
    const lv = owned[c.id] ?? 0;
    const usable = lv > 0 && skillAllowed(c.id, classes);
    c.level.textContent = lv > 0 ? `${lv}/${Math.max(cap, lv)}` : 'Chưa học';
    c.pips.replaceChildren(...Array.from({ length: Math.max(cap, lv) }, (_, i) => el('span', { class: i < lv ? 'pip on' : 'pip' })));
    const rows: HTMLElement[] = [];
    const shown = lv > 0 ? [lv, lv + 1].filter((l) => l === lv || l <= cap) : [1];
    for (const l of shown) {
      rows.push(
        el('div', { class: l === lv ? 'skill-rank-row current' : 'skill-rank-row next' }, [el('b', { text: `Cấp ${l}` }), el('span', { text: skillRankLine(d, l) })]),
      );
    }
    c.ranks.replaceChildren(...rows);
    c.action.replaceChildren();
    if (lv > 0) {
      if (lv >= cap) c.lock.textContent = me.rank ? `✔ Tối đa của bậc lớp ${me.rank}` : '✔ Đã tối đa';
      else {
        const cost = skillUpgradeCost(d.tier, lv);
        const ok = frags >= cost.fragments && coins >= cost.coins;
        c.lock.textContent = '';
        c.action.append(
          el('button', {
            class: `btn btn-small sk-up-btn${ok ? ' btn-primary' : ''}`,
            type: 'button',
            disabled: !ok,
            text: `⬆ Lên cấp ${lv + 1}: ${cost.fragments} ${ITEMS.skill_fragment.icon} + ${cost.coins} ${ITEMS.coin.icon}`,
            title: ok ? 'Nâng cấp kỹ năng' : `Có ${frags} ${ITEMS.skill_fragment.icon}, ${coins} ${ITEMS.coin.icon}`,
            onclick: (e: MouseEvent) => {
              e.stopPropagation();
              this.deps.upgrade(c.id);
            },
          }),
        );
      }
      if (!usable) c.lock.textContent = `${c.lock.textContent ? `${c.lock.textContent} · ` : ''}Không thuộc con đường lớp của bạn`;
    } else {
      const block = skillLearnBlock(c.id, me.level, classes, owned);
      const slot = me.inv.findIndex((s) => s?.item === skillScrollItem(c.id));
      if (block === 'level') c.lock.textContent = `🔒 Học bằng Cuộn kỹ năng · cần cấp ${d.unlockLevel}`;
      else if (block === 'class') c.lock.textContent = '🔒 Không thuộc con đường lớp của bạn';
      else c.lock.textContent = slot >= 0 ? '📃 Có cuộn trong túi' : '🔒 Học bằng Cuộn kỹ năng';
      if (slot >= 0 && block === null) {
        c.action.append(
          el('button', {
            class: 'btn btn-small btn-primary',
            type: 'button',
            text: '📃 Học ngay',
            onclick: (e: MouseEvent) => {
              e.stopPropagation();
              this.deps.use(slot);
            },
          }),
        );
      }
    }
    const inBar = bar.indexOf(c.id);
    c.root.classList.toggle('learned', lv > 0);
    c.root.classList.toggle('maxed', lv >= cap);
    c.root.classList.toggle('locked', lv === 0);
    c.root.classList.toggle('learnable', usable);
    c.root.draggable = usable;
    c.assign.hidden = !usable;
    Array.from(c.assign.children).forEach((b, i) => b.classList.toggle('on', i === inBar));
  }

  /** Puts an owned, usable skill on the bar; an ultimate too many replaces an older one (ultimatesPerBar). */
  private assign(slot: number, id: SkillId): void {
    const me = this.deps.getMe();
    if (!((me.skills ?? {})[id] ?? 0)) return;
    if (!skillAllowed(id, me.line ?? me.cls ?? null)) {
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
