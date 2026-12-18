/**
 * Talents (thiên phú) panel, T. Tiered since 2026-12-18 (shared/progression.ts): every owned talent has a tier
 * F → SSS (its effect counts talentRank(tier) ranks). Talent Essence (✨ tinh hoa, ESSENCE_PER_LEVEL per level-up,
 * bosses) learns a talent at F or raises it one tier, up to TALENT_ESSENCE_CAP (A); S / SSS only from the starting
 * Talent Wheel (ui/wheel.ts) or admin. Free reset (two-step confirm) refunds talentRefund and goes back to the base
 * tiers (wheel / old-save migration).
 */
import {
  ESSENCE_PER_LEVEL,
  REPAIR_ARMOR_PER_WOOD,
  TALENTS,
  TALENT_BRANCHES,
  TALENT_ESSENCE_CAP,
  TALENT_LEARN_ESSENCE,
  TALENT_ORDER,
  TIERS,
  TIER_IDS,
  talentBlock,
  talentEffects,
  talentLabel,
  talentNextCost,
  talentRank,
  talentRefund,
  tierStep,
  vitalMax,
} from '../../../shared/index';
import type { SelfState, TalentId } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import { paintTier, tierBadge } from './tier';

export interface TalentDeps {
  getMe(): SelfState;
  learn(id: TalentId): void;
  reset(): void;
  /** Opens the active skills panel (J). */
  openSkills?(): void;
  /** Opens the starting Talent Wheel (only while SelfState.wheel is null). */
  openWheel?(): void;
}

interface Card {
  id: TalentId;
  root: HTMLElement;
  pips: HTMLElement;
  rank: HTMLElement;
  lock: HTMLElement;
  base: HTMLElement;
}

const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

export class TalentPanel extends Panel {
  private readonly cards: Card[] = [];
  private readonly points = el('span', { class: 'talent-points' });
  private readonly levelInfo = el('span', { class: 'muted' });
  private readonly stats = el('div', { class: 'talent-stats' });
  private readonly wheelRow = el('div', { class: 'talent-innate' });
  private readonly resetBtn: HTMLButtonElement;
  private sig = '';
  private confirmTimer = 0;

  constructor(
    private readonly deps: TalentDeps,
    onClose: () => void,
  ) {
    super('⭐ Thiên phú', 'panel-talents', onClose);
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Tẩy', onclick: () => this.onReset() });
    const cols = el('div', { class: 'talent-cols' });
    for (const br of TALENT_BRANCHES) {
      const col = el('div', { class: 'talent-col' }, [el('div', { class: 'talent-branch', text: `${br.icon} ${br.name}` })]);
      for (const id of TALENT_ORDER) {
        const def = TALENTS[id];
        if (def.branch !== br.id || def.enabled === false) continue;
        const pips = el('span', { class: 'talent-pips tier-pips' });
        const rank = el('span', { class: 'talent-rank' });
        const lock = el('div', { class: 'talent-lock' });
        const base = el('div', { class: 'talent-innate-tag' });
        const root = el('button', { class: 'talent-card tier-card', type: 'button', onclick: () => this.onCard(id) }, [
          el('div', { class: 'talent-top' }, [el('span', { class: 'talent-icon', text: def.icon }), el('span', { class: 'talent-name', text: def.name }), rank]),
          pips,
          el('div', { class: 'talent-desc', text: `Mỗi bậc: ${def.desc}` }),
          lock,
          base,
        ]);
        col.append(root);
        this.cards.push({ id, root, pips, rank, lock, base });
      }
      cols.append(col);
    }
    this.body.append(
      el('div', { class: 'talent-head' }, [
        this.points,
        this.levelInfo,
        el('span', { class: 'spacer' }),
        deps.openSkills ? el('button', { class: 'btn btn-small', text: '⚔️ Kỹ năng (J)', onclick: () => deps.openSkills?.() }) : null,
        this.resetBtn,
      ]),
      this.wheelRow,
      cols,
      el('div', {
        class: 'muted talent-foot',
        text: `Học thiên phú mới: ${TALENT_LEARN_ESSENCE} ✨ (bậc F). Mỗi bậc thêm một cấp hiệu ứng (F = 1 … SSS = 8). Tinh hoa nâng tối đa tới bậc ${TALENT_ESSENCE_CAP}; bậc S, SSS chỉ có từ Vòng quay. Tẩy miễn phí (ngoài chiến đấu): về bậc gốc, hoàn lại toàn bộ tinh hoa đã dùng.`,
      }),
      el('div', { class: 'section-title', text: 'Chỉ số hiện tại' }),
      this.stats,
    );
  }

  hide(): void {
    super.hide();
    this.resetConfirm();
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const talents = me.talents ?? {};
    const baseT = me.talentBase ?? {};
    const essence = me.essence ?? 0;
    const sig = `${me.level}|${essence}|${JSON.stringify(me.wheel)}|${JSON.stringify(talents)}|${JSON.stringify(baseT)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.points.textContent = `✨ Tinh hoa: ${essence}`;
    this.points.classList.toggle('has', TALENT_ORDER.some((id) => talentBlock(id, me.level, talents, essence) === null));
    this.levelInfo.textContent = `Cấp ${me.level} · mỗi cấp lên +${ESSENCE_PER_LEVEL} ✨`;
    const refund = talentRefund(talents, baseT);
    this.resetBtn.disabled = refund === 0;
    if (!this.resetBtn.classList.contains('confirm')) this.resetBtn.textContent = refund > 0 ? `♻ Tẩy (hoàn ${refund} ✨)` : '♻ Tẩy';

    if (me.wheel) {
      const d = TALENTS[me.wheel.talent];
      this.wheelRow.replaceChildren(
        el('span', { class: 'talent-innate-title', text: '🎡 Vòng quay khởi đầu' }),
        tierBadge(me.wheel.tier),
        el('b', { text: d ? talentLabel(me.wheel.talent, me.wheel.tier) : me.wheel.talent }),
        el('span', { class: 'muted', text: d ? `Mỗi bậc: ${d.desc} · bậc gốc, không mất khi tẩy` : '' }),
      );
    } else {
      this.wheelRow.replaceChildren(
        el('span', { class: 'talent-innate-title', text: '🎡 Vòng quay thiên phú' }),
        el('span', { class: 'muted', text: 'Bạn chưa quay: một lần duy nhất, ra một thiên phú ngẫu nhiên từ bậc F tới SSS.' }),
        ...(this.deps.openWheel ? [el('button', { class: 'btn btn-primary btn-small', text: '🎡 Quay ngay', onclick: () => this.deps.openWheel?.() })] : []),
      );
    }
    this.wheelRow.hidden = false;

    for (const c of this.cards) {
      const def = TALENTS[c.id];
      const tier = talents[c.id];
      const r = talentRank(tier);
      const block = talentBlock(c.id, me.level, talents, essence);
      const cost = talentNextCost(c.id, talents);
      c.rank.replaceChildren(tier ? tierBadge(tier) : el('span', { class: 'muted', text: '—' }));
      c.pips.replaceChildren(
        ...TIER_IDS.map((t, i) => {
          const p = el('span', { class: i < r ? 'pip on' : 'pip' });
          if (i < r) p.style.background = TIERS[t].color;
          return p;
        }),
      );
      let lock = '';
      if (block === 'level') lock = `🔒 Cần cấp ${def.minLevel}`;
      else if (block === 'cap') lock = tier && tier !== TALENT_ESSENCE_CAP ? `✔ Bậc ${tier}: chỉ từ vòng quay` : `✔ Bậc ${TALENT_ESSENCE_CAP}: tối đa bằng tinh hoa`;
      else if (block === 'unknown') lock = 'Không dùng được';
      else {
        const what = tier ? `Lên bậc ${tierStep(tier, 1)}` : 'Học (bậc F)';
        lock = block === 'essence' ? `${what}: cần ${cost} ✨ (có ${essence})` : `Bấm: ${what} · ${cost} ✨`;
      }
      c.lock.textContent = lock;
      const b = baseT[c.id];
      c.base.textContent = b ? `🎡 Bậc gốc ${b}` : '';
      c.base.hidden = !b;
      paintTier(c.root, tier ?? null);
      c.root.classList.toggle('learnable', block === null);
      c.root.classList.toggle('maxed', block === 'cap');
      c.root.classList.toggle('locked', block === 'level');
      c.root.classList.toggle('learned', !!tier);
      c.root.classList.toggle('innate', me.wheel?.talent === c.id);
    }

    const e = talentEffects(talents, me.level);
    const base = vitalMax(me.level);
    const rows: [string, string, boolean][] = [
      ['⚔ Sát thương', pct(e.damageMult - 1), e.damageMult !== 1],
      ['💨 Thời gian hồi đòn', pct(e.cooldownMult - 1), e.cooldownMult !== 1],
      ['🛡️ Sát thương nhận', pct(e.damageTakenMult - 1), e.damageTakenMult !== 1],
      ['❤ Máu tối đa', String(e.maxHp), e.maxHp !== base],
      ['⚡ Thể lực tối đa', String(e.maxStamina), e.maxStamina !== base],
      ['⚡ Hồi thể lực', pct(e.staminaRegenMult - 1), e.staminaRegenMult !== 1],
      ['🍗 Tốc độ đói', pct(e.hungerMult - 1), e.hungerMult !== 1],
      ['✨ Hồi máu', pct(e.regenMult - 1), e.regenMult !== 1],
      ['🪓 Sức chặt cây', `+${e.gatherBonus.tree}`, e.gatherBonus.tree > 0],
      ['⛏️ Sức đập đá', `+${e.gatherBonus.rock}`, e.gatherBonus.rock > 0],
      ['🫐 Sức hái', `+${e.gatherBonus.bush}`, e.gatherBonus.bush > 0],
      ['🔨 Nguyên liệu nâng cấp / gia cố nhà', pct(e.houseCostMult - 1), e.houseCostMult !== 1],
      ['🧰 Giáp hồi mỗi gỗ khi sửa', String(e.repairPerWood), e.repairPerWood !== REPAIR_ARMOR_PER_WOOD],
      ['🗼 Sát thương tháp nhà', pct(e.turretDamageMult - 1), e.turretDamageMult !== 1],
    ];
    this.stats.replaceChildren(
      ...rows.map(([label, value, changed]) => el('div', { class: changed ? 'stat changed' : 'stat' }, [el('span', { text: label }), el('b', { text: value })])),
    );
  }

  private onCard(id: TalentId): void {
    const me = this.deps.getMe();
    if (talentBlock(id, me.level, me.talents ?? {}, me.essence ?? 0) === null) this.deps.learn(id);
  }

  private onReset(): void {
    if (this.resetBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.deps.reset();
      return;
    }
    this.resetBtn.classList.add('confirm');
    this.resetBtn.textContent = '⚠ Bấm lần nữa để tẩy';
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.resetBtn.classList.remove('confirm');
    this.sig = '';
    this.refresh();
  }
}
