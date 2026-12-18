/** Talents (thiên phú) panel: 4 branch columns, click a card to learn one rank, reset with a two-step confirm. */
import { INNATE_BONUS, REPAIR_ARMOR_PER_WOOD, TALENTS, TALENT_BRANCHES, TALENT_ORDER, canLearnTalent, innateLabel, talentEffects, talentPointsSpent, vitalMax } from '../../../shared/index';
import type { SelfState, TalentId } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

export interface TalentDeps {
  getMe(): SelfState;
  learn(id: TalentId): void;
  reset(): void;
  /** Opens the active skills panel (J). */
  openSkills?(): void;
}

interface Card {
  id: TalentId;
  root: HTMLElement;
  pips: HTMLElement;
  rank: HTMLElement;
  lock: HTMLElement;
  innate: HTMLElement;
}

const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

export class TalentPanel extends Panel {
  private readonly cards: Card[] = [];
  private readonly points = el('span', { class: 'talent-points' });
  private readonly levelInfo = el('span', { class: 'muted' });
  private readonly stats = el('div', { class: 'talent-stats' });
  private readonly innateRow = el('div', { class: 'talent-innate' });
  private readonly resetBtn: HTMLButtonElement;
  private sig = '';
  private confirmTimer = 0;

  constructor(
    private readonly deps: TalentDeps,
    onClose: () => void,
  ) {
    super('⭐ Thiên phú', 'panel-talents', onClose);
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Tẩy điểm', onclick: () => this.onReset() });
    const cols = el('div', { class: 'talent-cols' });
    for (const br of TALENT_BRANCHES) {
      const col = el('div', { class: 'talent-col' }, [el('div', { class: 'talent-branch', text: `${br.icon} ${br.name}` })]);
      for (const id of TALENT_ORDER) {
        const def = TALENTS[id];
        if (def.branch !== br.id) continue;
        const pips = el('span', { class: 'talent-pips' });
        const rank = el('span', { class: 'talent-rank' });
        const lock = el('div', { class: 'talent-lock' });
        const innate = el('div', { class: 'talent-innate-tag', text: `🎲 Bẩm sinh +${INNATE_BONUS}` });
        const root = el('button', { class: 'talent-card', type: 'button', onclick: () => this.onCard(id) }, [
          el('div', { class: 'talent-top' }, [el('span', { class: 'talent-icon', text: def.icon }), el('span', { class: 'talent-name', text: def.name }), rank]),
          pips,
          el('div', { class: 'talent-desc', text: `Mỗi cấp: ${def.desc}` }),
          lock,
          innate,
        ]);
        col.append(root);
        this.cards.push({ id, root, pips, rank, lock, innate });
      }
      cols.append(col);
    }
    this.body.append(
      el('div', { class: 'talent-head' }, [
        this.points,
        this.levelInfo,
        el('span', { class: 'spacer' }),
        deps.openSkills ? el('button', { class: 'btn btn-small', text: '⚔️ Kỹ năng chủ động (J)', onclick: () => deps.openSkills?.() }) : null,
        this.resetBtn,
      ]),
      this.innateRow,
      cols,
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
    const sig = `${me.level}|${me.talentPoints}|${me.innate}|${JSON.stringify(me.talents)}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;

    this.points.textContent = `Điểm chưa dùng: ${me.talentPoints}`;
    this.points.classList.toggle('has', me.talentPoints > 0);
    this.levelInfo.textContent = `Cấp ${me.level} · mỗi cấp lên được 1 điểm`;
    this.resetBtn.disabled = talentPointsSpent(me.talents) === 0;
    if (me.innate) {
      const d = TALENTS[me.innate];
      this.innateRow.replaceChildren(
        el('span', { class: 'talent-innate-title', text: '🎲 Thiên phú bẩm sinh' }),
        el('b', { text: innateLabel(me.innate) }),
        el('span', { class: 'muted', text: `Mỗi cấp: ${d.desc} · ×${INNATE_BONUS}, cộng thêm ngoài giới hạn` }),
      );
      this.innateRow.hidden = false;
    } else {
      this.innateRow.replaceChildren();
      this.innateRow.hidden = true;
    }

    for (const c of this.cards) {
      const def = TALENTS[c.id];
      const r = me.talents[c.id] ?? 0;
      const maxed = r >= def.maxRank;
      const locked = me.level < def.minLevel;
      const learnable = canLearnTalent(c.id, me.level, me.talents);
      c.rank.textContent = `${r}/${def.maxRank}`;
      c.pips.replaceChildren(...Array.from({ length: def.maxRank }, (_, i) => el('span', { class: i < r ? 'pip on' : 'pip' })));
      c.lock.textContent = locked ? `🔒 Cần cấp ${def.minLevel}` : maxed ? '✔ Đã tối đa' : learnable ? 'Bấm để học' : 'Hết điểm';
      c.root.classList.toggle('learnable', learnable);
      c.root.classList.toggle('maxed', maxed);
      c.root.classList.toggle('locked', locked);
      c.root.classList.toggle('learned', r > 0);
      c.root.classList.toggle('innate', me.innate === c.id);
      c.innate.hidden = me.innate !== c.id;
    }

    const e = talentEffects(me.talents, me.innate, me.level);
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
    if (canLearnTalent(id, me.level, me.talents)) this.deps.learn(id);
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
