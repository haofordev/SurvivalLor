/**
 * Active skills (kỹ năng, shared/skills.ts, 2026-12-17; class trees since the RPG overhaul 2026-12-18: the own
 * class's 5 skills + 3 common ones are learnable, other classes' trees are shown locked, 4 bar slots Q Z X V):
 * - SkillPanel (J, menu button, button in the talents panel T): three trees, each skill's icon, name, description,
 *   rank / maxRank, unlock level and per-rank numbers; click a card to learn a rank (C2S skillLearn); free reset with
 *   a two-step confirm (C2S skillReset); assign learned skills to the skill bar (C2S skillBar) with the Q / Z / X
 *   buttons on a card, or by dragging a card onto a bar slot (in the panel or on the HUD).
 * - SkillBar (HUD, above the hotbar): the SKILL_BAR_SIZE slots on keys Q, Z, X with icon, key, cooldown sweep and
 *   seconds, stamina / arrow cost, a dimmed "unavailable" state with the reason in the tooltip. Game computes the
 *   per-slot view (availability needs the held weapon, ammo, stamina, cooldowns) and casts on key press / click.
 */
import {
  CLASSES,
  CLASS_IDS,
  ITEMS,
  SKILLS,
  STATUSES,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_IDS,
  SKILL_KEY_LABELS,
  atRank,
  canLearnSkill,
  skillAllowed,
  skillPointsForLevel,
  skillPointsSpent,
} from '../../../shared/index';
import type { ClassId, SelfState, SkillDef, SkillId, SkillRanks, SkillStatus } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import './skills.css';
import { bindTip, hideTip, type TipContent } from './tooltip';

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
  staff: '🪄 Cần cầm gậy phép',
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
    default:
      what = '';
  }
  return `${def.icon} ${def.name} ${fmt(dur)} giây${what ? ` (${what})` : ''}`;
}

/** The numbers of one rank of a skill, e.g. "×2 sát thương · hồi 8 giây · 3 ⚡". */
export function skillRankLine(d: SkillDef, rank: number, staminaMult = 1): string {
  const parts: string[] = [];
  const mult = atRank(d.mult, rank);
  if (mult) parts.push(`×${fmt(mult)} sát thương`);
  if (d.bossMult) parts.push(`×${fmt(d.bossMult)} lên boss`);
  if (d.executeBelow) parts.push(`×${fmt(d.executeMult ?? 1)} khi quái dưới ${pct(d.executeBelow)} máu`);
  if (d.radius) parts.push(`bán kính ${fmt(atRank(d.radius, rank))} ô`);
  if (d.pierce) parts.push(`xuyên ${atRank(d.pierce, rank)} quái (mỗi con sau ×${fmt(d.pierceFalloff ?? 1)})`);
  if (d.arrows) parts.push(`${atRank(d.arrows, rank)} mũi tên, quạt ${d.spreadDeg ?? 0}°`);
  if (d.dash) parts.push(`lướt ${fmt(atRank(d.dash, rank))} ô`);
  if (d.heal) parts.push(`hồi ${pct(atRank(d.heal, rank))} máu${d.allies ? ' cho mọi người trong vòng' : ''}`);
  if (d.restore) parts.push(`hồi ${pct(atRank(d.restore, rank))} thể lực`);
  if (d.status) parts.push(statusText(d.status, rank));
  if (d.selfStatus) parts.push(`${d.target === 'aura' || d.allies ? 'đồng đội: ' : ''}${statusText(d.selfStatus, rank)}`);
  parts.push(`hồi chiêu ${fmt(atRank(d.cooldown, rank))} giây`);
  const st = Math.round(atRank(d.stamina, rank) * staminaMult * 10) / 10;
  if (st) parts.push(`${fmt(st)} ⚡`);
  const ammo = atRank(d.ammo, rank);
  if (ammo) parts.push(`${ammo} ${ITEMS.arrow.icon}`);
  return parts.join(' · ');
}

/** Cost of a cast at `rank` for the skill bar corner: "3⚡", "3⚡ 3🪶". */
export function skillCostText(d: SkillDef, rank: number, staminaMult = 1): string {
  const st = Math.round(atRank(d.stamina, rank) * staminaMult * 10) / 10;
  const ammo = atRank(d.ammo, rank);
  return [st ? `${st}⚡` : '', ammo ? `${ammo}${ITEMS.arrow.icon}` : ''].filter(Boolean).join(' ');
}

/** Tooltip of a skill (bar slot or card). */
export function skillTip(id: SkillId, rank: number, extra: string[] = []): TipContent {
  const d = SKILLS[id];
  const r = Math.max(1, rank);
  const lines = [d.desc, `Cấp ${rank}/${d.maxRank} · ${skillRankLine(d, r)}`, TARGET_TEXT[d.target]];
  const tree = d.tree === 'common' ? `${COMMON_TREE.icon} Kỹ năng chung` : `${CLASSES[d.tree].icon} Kỹ năng ${CLASSES[d.tree].name}`;
  lines.unshift(tree);
  if (d.range) lines.push(`Tầm ${fmt(d.range)} ô`);
  if (d.needs) lines.push(NEEDS_TEXT[d.needs]);
  return { title: `${d.icon} ${d.name}`, lines: [...lines, ...extra] };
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
  learn(id: SkillId): void;
  reset(): void;
  setBar(bar: (SkillId | null)[]): void;
}

interface Card {
  id: SkillId;
  root: HTMLElement;
  rank: HTMLElement;
  pips: HTMLElement;
  ranks: HTMLElement;
  lock: HTMLElement;
  assign: HTMLElement;
}

export class SkillPanel extends Panel {
  private readonly cards: Card[] = [];
  private readonly points = el('span', { class: 'talent-points' });
  private readonly levelInfo = el('span', { class: 'muted' });
  private readonly resetBtn: HTMLButtonElement;
  private readonly barSlots: HTMLElement[] = [];
  private sig = '';
  private confirmTimer = 0;

  constructor(
    private readonly deps: SkillPanelDeps,
    onClose: () => void,
  ) {
    super('⚔️ Kỹ năng', 'panel-skills', onClose);
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Tẩy điểm', onclick: () => this.onReset() });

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
    bar.append(el('span', { class: 'muted skill-edit-hint', text: `Bấm ${SKILL_KEY_LABELS.join(' / ')} trên thẻ, hoặc kéo thẻ vào ô` }));

    // Columns: the own class's tree and the common tree (filled in refresh, since the class can change), and the
    // other classes' trees, locked, in a collapsed section.
    for (const id of SKILL_IDS) this.makeCard(SKILLS[id]);
    const cols = el('div', { class: 'talent-cols skill-cols' }, [
      el('div', { class: 'talent-col' }, [this.classHead, this.classHint, this.classCol]),
      el('div', { class: 'talent-col' }, [
        el('div', { class: 'talent-branch', text: `${COMMON_TREE.icon} ${COMMON_TREE.name}` }),
        el('div', { class: 'skill-tree-hint muted', text: COMMON_TREE.hint }),
        this.commonCol,
      ]),
    ]);

    this.body.append(
      el('div', { class: 'talent-head' }, [this.points, this.levelInfo, el('span', { class: 'spacer' }), this.resetBtn]),
      bar,
      cols,
      this.others,
      el('div', {
        class: 'muted skill-foot',
        text: `Kỹ năng khác thiên phú: phải bấm để dùng (${SKILL_KEY_LABELS.join(', ')}). Chỉ học được kỹ năng của lớp mình và kỹ năng chung. Mỗi kỹ năng có thời gian hồi riêng, giữa hai lần dùng kỹ năng bất kỳ cần ${SKILL_GCD_SEC} giây. Dùng kỹ năng cũng bắt đầu thời gian hồi đòn đánh thường. Kỹ năng có thể chí mạng; màn sương ban đêm vẫn làm yếu đòn.`,
      }),
    );
  }

  private readonly classHead = el('div', { class: 'talent-branch' });
  private readonly classHint = el('div', { class: 'skill-tree-hint muted' });
  private readonly classCol = el('div', { class: 'skill-col-cards' });
  private readonly commonCol = el('div', { class: 'skill-col-cards' });
  private readonly others = el('details', { class: 'skill-others' });
  private layoutCls: ClassId | null | undefined = undefined;

  /** Puts the cards of the own class and the common ones in their columns, and the other classes in the locked list. */
  private layout(cls: ClassId | null): void {
    if (cls === this.layoutCls) return;
    this.layoutCls = cls;
    const byLevel = (a: SkillId, b: SkillId) => SKILLS[a].unlockLevel - SKILLS[b].unlockLevel;
    const card = (id: SkillId) => this.cards.find((c) => c.id === id)!.root;
    const c = cls ? CLASSES[cls] : null;
    this.classHead.textContent = c ? `${c.icon} ${c.name}` : '❔ Chưa có lớp';
    this.classHead.style.color = c?.color ?? '';
    this.classHint.textContent = c ? c.role : 'Người sống sót: chỉ có kỹ năng chung. Dùng Cuộn lớp 📜 để mở 5 kỹ năng riêng của một lớp.';
    this.classCol.replaceChildren(...SKILL_IDS.filter((id) => SKILLS[id].tree === cls).sort(byLevel).map(card));
    this.commonCol.replaceChildren(...SKILL_IDS.filter((id) => SKILLS[id].tree === 'common').sort(byLevel).map(card));
    const rows = CLASS_IDS.filter((id) => id !== cls).map((id) => {
      const k = CLASSES[id];
      return el('div', { class: 'skill-other-row' }, [
        el('span', { class: 'skill-other-cls', text: `${k.icon} ${k.name}` }),
        ...SKILL_IDS.filter((s) => SKILLS[s].tree === id)
          .sort(byLevel)
          .map((s) => {
            const chip = el('span', { class: 'skill-other-chip', text: SKILLS[s].icon });
            bindTip(chip, () => skillTip(s, 1, [`🔒 Chỉ lớp ${k.name} học được`]));
            return chip;
          }),
      ]);
    });
    this.others.replaceChildren(el('summary', { text: '🔒 Kỹ năng của các lớp khác (đổi lớp bằng Cuộn lớp 📜, bảng Nhân vật O)' }), ...rows);
  }

  private makeCard(d: SkillDef): HTMLElement {
    const rank = el('span', { class: 'talent-rank' });
    const pips = el('span', { class: 'talent-pips' });
    const ranks = el('div', { class: 'skill-ranks' });
    const lock = el('div', { class: 'talent-lock' });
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
    const root = el('div', { class: 'talent-card skill-card', role: 'button', tabindex: '0' }, [
      el('div', { class: 'talent-top' }, [el('span', { class: 'talent-icon', text: d.icon }), el('span', { class: 'talent-name', text: d.name }), rank]),
      pips,
      el('div', { class: 'talent-desc', text: d.desc }),
      el('div', { class: 'skill-meta', text: [TARGET_TEXT[d.target], d.range ? `tầm ${fmt(d.range)} ô` : '', d.needs ? NEEDS_TEXT[d.needs] : ''].filter(Boolean).join(' · ') }),
      ranks,
      lock,
      assign,
    ]);
    root.addEventListener('click', () => this.onCard(d.id));
    root.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(DRAG_TYPE, d.id);
      e.dataTransfer.setData('text/plain', d.id);
      e.dataTransfer.effectAllowed = 'copy';
      hideTip();
    });
    this.cards.push({ id: d.id, root, rank, pips, ranks, lock, assign });
    return root;
  }

  hide(): void {
    super.hide();
    this.resetConfirm();
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const ranks: SkillRanks = me.skills ?? {};
    const bar = me.skillBar ?? [];
    const total = skillPointsForLevel(me.level);
    const spent = skillPointsSpent(ranks);
    const free = me.skillPoints ?? Math.max(0, total - spent);
    const sig = `${me.cls}|${me.level}|${free}|${JSON.stringify(ranks)}|${bar.join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.layout(me.cls);

    this.points.textContent = `Điểm kỹ năng: ${free}`;
    this.points.classList.toggle('has', free > 0);
    this.levelInfo.textContent = `Cấp ${me.level} · tổng ${total} điểm (1 + cấp/2)`;
    this.resetBtn.disabled = spent === 0;

    this.barSlots.forEach((s, i) => {
      const id = bar[i] ?? null;
      s.replaceChildren(el('kbd', { text: SKILL_KEY_LABELS[i] }), el('span', { class: 'skill-edit-icon', text: id ? SKILLS[id].icon : '—' }));
      s.classList.toggle('filled', !!id);
      s.title = id ? `${SKILLS[id].name} · bấm để bỏ khỏi ô ${SKILL_KEY_LABELS[i]}` : `Ô ${SKILL_KEY_LABELS[i]} trống: kéo thẻ kỹ năng vào đây`;
    });

    for (const c of this.cards) {
      const d = SKILLS[c.id];
      const r = ranks[c.id] ?? 0;
      const maxed = r >= d.maxRank;
      const locked = me.level < d.unlockLevel;
      const allowed = skillAllowed(c.id, me.cls);
      const learnable = allowed && canLearnSkill(c.id, me.level, ranks, me.cls) && free > 0;
      const slot = bar.indexOf(c.id);
      c.rank.textContent = `${r}/${d.maxRank}`;
      c.pips.replaceChildren(...Array.from({ length: d.maxRank }, (_, i) => el('span', { class: i < r ? 'pip on' : 'pip' })));
      c.ranks.replaceChildren(
        ...Array.from({ length: d.maxRank }, (_, i) =>
          el('div', { class: i + 1 === r ? 'skill-rank-row current' : i + 1 === r + 1 ? 'skill-rank-row next' : 'skill-rank-row' }, [
            el('b', { text: `Cấp ${i + 1}` }),
            el('span', { text: skillRankLine(d, i + 1) }),
          ]),
        ),
      );
      c.lock.textContent = locked
        ? `🔒 Mở ở cấp ${d.unlockLevel}`
        : maxed
          ? '✔ Đã tối đa'
          : learnable
            ? r > 0
              ? 'Bấm để nâng cấp (1 điểm)'
              : 'Bấm để học (1 điểm)'
            : 'Hết điểm kỹ năng';
      c.root.classList.toggle('learnable', learnable);
      c.root.classList.toggle('maxed', maxed);
      c.root.classList.toggle('locked', locked);
      c.root.classList.toggle('learned', r > 0);
      c.root.draggable = r > 0;
      c.assign.hidden = r === 0;
      Array.from(c.assign.children).forEach((b, i) => b.classList.toggle('on', i === slot));
    }
  }

  private assign(slot: number, id: SkillId): void {
    const me = this.deps.getMe();
    if (!((me.skills ?? {})[id] ?? 0)) return; // only learned skills go on the bar
    this.deps.setBar(assignBar(me.skillBar, slot, id));
  }

  private onCard(id: SkillId): void {
    const me = this.deps.getMe();
    const ranks = me.skills ?? {};
    if (canLearnSkill(id, me.level, ranks, me.cls)) {
      const first = !(ranks[id] ?? 0);
      this.deps.learn(id);
      // A newly learned skill goes to the first empty bar slot.
      if (first) {
        const bar = me.skillBar ?? [];
        const empty = Array.from({ length: SKILL_BAR_SIZE }, (_, i) => i).find((i) => !bar[i]);
        if (empty !== undefined) this.pendingAssign = { id, slot: empty, until: performance.now() + 3000 };
      }
    }
  }

  /** A skill learned from an empty bar slot is assigned once the server confirms it is learned. */
  private pendingAssign: { id: SkillId; slot: number; until: number } | null = null;

  /** Called by Game on every snapshot (handles the pending auto-assign). */
  tick(): void {
    const p = this.pendingAssign;
    if (!p) return;
    if (performance.now() > p.until) {
      this.pendingAssign = null;
      return;
    }
    const me = this.deps.getMe();
    if (!((me.skills ?? {})[p.id] ?? 0)) return;
    this.pendingAssign = null;
    if ((me.skillBar ?? []).includes(p.id) || me.skillBar?.[p.slot]) return;
    this.deps.setBar(assignBar(me.skillBar, p.slot, p.id));
  }

  private onReset(): void {
    if (this.resetBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.deps.reset();
      return;
    }
    this.resetBtn.classList.add('confirm');
    this.resetBtn.textContent = '⚠ Bấm lần nữa để tẩy điểm';
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.resetBtn.classList.remove('confirm');
    this.resetBtn.textContent = '♻ Tẩy điểm';
  }
}
