/**
 * Talents (thiên phú) panel, T. Tiered since 2026-12-18 (shared/progression.ts): every owned talent has a tier
 * F → SSS (its effect counts talentRank(tier) ranks). Talent Essence (✨ tinh hoa, ESSENCE_PER_LEVEL per level-up,
 * bosses) learns a talent at F or raises it one tier, up to TALENT_ESSENCE_CAP (A); S / SS / SSS only from the awakening
 * Talent Wheel (ui/wheel.ts) or admin. Free reset (two-step confirm) refunds talentRefund and goes back to the base
 * tiers (wheel / old-save migration).
 */
import {
  AWAKEN_LEVEL,
  ESSENCE_PER_LEVEL,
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
  hpMax,
  staminaMax,
} from '../../../shared/index';
import type { SelfState, TalentBranch, TalentId } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import { paintTier, tierBadge } from './tier';

export interface TalentDeps {
  getMe(): SelfState;
  learn(id: TalentId): void;
  reset(): void;
  /** Opens the wheel that is still to be spun (SelfState.spin). */
  openWheel(): void;
  /** Opens the active skills panel (J). */
  openSkills?(): void;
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
  /** Round B (2026-12-18): 9 branches, 42 talents: one tab per branch (count owned / total, dot when one is learnable). */
  private readonly tabs = new Map<TalentBranch, { btn: HTMLButtonElement; count: HTMLElement; col: HTMLElement }>();
  private tab: TalentBranch = 'combat';

  constructor(
    private readonly deps: TalentDeps,
    onClose: () => void,
  ) {
    super('⭐ Thiên phú', 'panel-talents', onClose);
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Tẩy', onclick: () => this.onReset() });
    const tabBar = el('div', { class: 'talent-tabs' });
    const cols = el('div', { class: 'talent-cols talent-cols-tabbed' });
    for (const br of TALENT_BRANCHES) {
      const col = el('div', { class: 'talent-col talent-grid' });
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
      const count = el('span', { class: 'talent-tab-count' });
      const btn = el('button', { class: 'talent-tab', type: 'button', title: br.name, onclick: () => this.setTab(br.id) }, [
        el('span', { class: 'talent-tab-icon', text: br.icon }),
        el('span', { class: 'talent-tab-name', text: br.name }),
        count,
      ]);
      tabBar.append(btn);
      cols.append(col);
      this.tabs.set(br.id, { btn, count, col });
    }
    this.setTab(this.tab);
    this.body.append(
      el('div', { class: 'talent-head' }, [
        this.points,
        this.levelInfo,
        el('span', { class: 'spacer' }),
        deps.openSkills ? el('button', { class: 'btn btn-small', text: '⚔️ Kỹ năng ([[skills]])', onclick: () => deps.openSkills?.() }) : null,
        this.resetBtn,
      ]),
      this.wheelRow,
      tabBar,
      cols,
      el('div', {
        class: 'muted talent-foot',
        text: `Học thiên phú mới: ${TALENT_LEARN_ESSENCE} ✨ (bậc F). Mỗi bậc thêm một cấp hiệu ứng (F = 1 … SSS = 9). Tinh hoa nâng tối đa tới bậc ${TALENT_ESSENCE_CAP}; bậc S, SS, SSS chỉ có từ vòng quay lúc Thức tỉnh. Tẩy miễn phí (ngoài chiến đấu): về bậc gốc, hoàn lại toàn bộ tinh hoa đã dùng.`,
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
    const sig = `${me.level}|${essence}|${JSON.stringify(me.wheel)}|${JSON.stringify(me.spin ?? null)}|${JSON.stringify(talents)}|${JSON.stringify(baseT)}`;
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
        el('span', { class: 'talent-innate-title', text: '🎡 Vòng quay thức tỉnh' }),
        tierBadge(me.wheel.tier),
        el('b', { text: d ? talentLabel(me.wheel.talent, me.wheel.tier) : me.wheel.talent }),
        el('span', { class: 'muted', text: d ? `Mỗi bậc: ${d.desc} · bậc gốc, không mất khi tẩy` : '' }),
      );
    } else if (me.spin) {
      this.wheelRow.replaceChildren(
        el('span', { class: 'talent-innate-title', text: '🎡 Vòng quay thức tỉnh' }),
        ...(me.spin.tier ? [tierBadge(me.spin.tier)] : []),
        el('button', { class: 'btn btn-primary btn-small', type: 'button', text: me.spin.stage === 'rank' ? '🎡 Quay bậc lớp' : '🎡 Quay thiên phú', onclick: () => this.deps.openWheel() }),
      );
    } else {
      this.wheelRow.replaceChildren(
        el('span', { class: 'talent-innate-title', text: '🎡 Vòng quay thức tỉnh' }),
        el('span', { class: 'muted', text: `Lên cấp ${AWAKEN_LEVEL} để Thức tỉnh: tự tay quay bậc lớp, rồi quay một thiên phú ở bậc đó.` }),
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

    for (const br of TALENT_BRANCHES) {
      const t = this.tabs.get(br.id);
      if (!t) continue;
      const ids = TALENT_ORDER.filter((id) => TALENTS[id].branch === br.id && TALENTS[id].enabled !== false);
      t.count.textContent = `${ids.filter((id) => talents[id]).length}/${ids.length}`;
      t.btn.classList.toggle('has-learnable', ids.some((id) => talentBlock(id, me.level, talents, essence) === null));
      t.btn.classList.toggle('has-owned', ids.some((id) => talents[id]));
    }

    const e = talentEffects(talents, me.level);
    const rows: [string, string, boolean][] = [
      ['⚔ Sát thương', pct(e.damageMult - 1), e.damageMult !== 1],
      ['💨 Thời gian hồi đòn', pct(e.cooldownMult - 1), e.cooldownMult !== 1],
      ['🛡️ Sát thương nhận', pct(e.damageTakenMult - 1), e.damageTakenMult !== 1],
      ['❤ Máu tối đa', String(e.maxHp), e.maxHp !== hpMax(me.level)],
      ['⚡ Thể lực tối đa', String(e.maxStamina), e.maxStamina !== staminaMax(me.level)],
      ['⚡ Hồi thể lực', pct(e.staminaRegenMult - 1), e.staminaRegenMult !== 1],
      ['🍗 Tốc độ đói', pct(e.hungerMult - 1), e.hungerMult !== 1],
      ['✨ Hồi máu', pct(e.regenMult - 1), e.regenMult !== 1],
      ['🪓 Sức chặt cây', `+${e.gatherBonus.tree}`, e.gatherBonus.tree > 0],
      ['⛏️ Sức đập đá', `+${e.gatherBonus.rock}`, e.gatherBonus.rock > 0],
      ['🍇 Sức hái', `+${e.gatherBonus.bush}`, e.gatherBonus.bush > 0],
      ['🔨 Nguyên liệu xây dựng', pct(e.buildCostMult - 1), e.buildCostMult !== 1],
      ['🧰 Nguyên liệu sửa công trình', pct(e.repairCostMult - 1), e.repairCostMult !== 1],
      ['🗼 Sát thương tháp canh', pct(e.turretDamageMult - 1), e.turretDamageMult !== 1],
    ];
    // Round B effects: listed only when a talent changes them (42 talents would make a very long list).
    const extra: [string, string, boolean][] = [
      ['🎯 Chí mạng', `+${Math.round(e.critBonus * 100)}%`, e.critBonus > 0],
      ['🩸 Hồi máu mỗi lần hạ quái', `${Math.round(e.killHeal * 100)}% máu`, e.killHeal > 0],
      ['👑 Sát thương lên boss', pct(e.bossDamageMult - 1), e.bossDamageMult !== 1],
      ['🎣 Thời gian chờ câu cá', pct(e.fishTimeMult - 1), e.fishTimeMult !== 1],
      ['🏖️ Sức đào cát, đất sét', `+${e.gatherBonus.sand}`, e.gatherBonus.sand > 0],
      ['🍀 Cơ hội thu gấp đôi', `${Math.round(e.doubleGather * 100)}%`, e.doubleGather > 0],
      ['🧰 Tầm thấy rương báu', `+${String(e.treasureRange).replace('.', ',')} ô`, e.treasureRange > 0],
      ['🦴 Cơ hội quái rơi đồ', pct(e.dropChanceMult - 1), e.dropChanceMult !== 1],
      ['🟡 Xu từ quái và rương', pct(e.coinMult - 1), e.coinMult !== 1],
      ['📃 Cơ hội rơi cuộn kỹ năng', pct(e.scrollChanceMult - 1), e.scrollChanceMult !== 1],
      ['💧 Tốc độ khát', pct(e.thirstMult - 1), e.thirstMult !== 1],
      ['🥱 Tốc độ mệt', pct(e.fatigueMult - 1), e.fatigueMult !== 1],
      ['🧊 Ấm hơn khi lạnh', `+${String(e.coldResist).replace('.', ',')} °C`, e.coldResist > 0],
      ['🛡 Cơ hội mắc bệnh', pct(e.illnessMult - 1), e.illnessMult !== 1],
      ['♻️ Chế tạo không mất nguyên liệu', `${Math.round(e.craftRefund * 100)}%`, e.craftRefund > 0],
      ['⚒️ Giá nâng cấp đồ', pct(e.upgradeCostMult - 1), e.upgradeCostMult !== 1],
      ['💎 Đồ chế tạo hiếm hơn', `+${e.craftRarity} bậc`, e.craftRarity > 0],
      ['🍳 Thời gian nấu, lọc, phơi', pct(e.processTimeMult - 1), e.processTimeMult !== 1],
      ['👟 Tốc độ chạy', pct(e.moveMult - 1), e.moveMult !== 1],
      ['🗝️ Thời gian mở rương báu', pct(e.treasureOpenMult - 1), e.treasureOpenMult !== 1],
      ['☂️ Độ ướt khi mưa', pct(e.wetMult - 1), e.wetMult !== 1],
      ['📚 XP', pct(e.xpMult - 1), e.xpMult !== 1],
      ['🌱 Tốc độ cây lớn', pct(e.cropGrowMult - 1), e.cropGrowMult !== 1],
      ['🧺 Sản lượng thu hoạch', pct(e.harvestMult - 1), e.harvestMult !== 1],
      ['🌰 Cơ hội trả lại hạt', `+${Math.round(e.seedReturn * 100)}%`, e.seedReturn > 0],
      ['💦 Thời gian mỗi lần tưới', pct(e.waterDurMult - 1), e.waterDurMult !== 1],
      ['🏷️ Giá mua của thương nhân', pct(e.shopBuyMult - 1), e.shopBuyMult !== 1],
      ['💹 Giá bán cho thương nhân', pct(e.shopSellMult - 1), e.shopSellMult !== 1],
      ['🏪 Đơn mở thêm ở Chợ', `+${e.marketSlots}`, e.marketSlots > 0],
    ];
    for (const r of extra) if (r[2]) rows.push(r);
    this.stats.replaceChildren(
      ...rows.map(([label, value, changed]) => el('div', { class: changed ? 'stat changed' : 'stat' }, [el('span', { text: label }), el('b', { text: value })])),
    );
  }

  private setTab(id: TalentBranch): void {
    this.tab = id;
    for (const [b, t] of this.tabs) {
      t.btn.classList.toggle('on', b === id);
      t.col.hidden = b !== id;
    }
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
