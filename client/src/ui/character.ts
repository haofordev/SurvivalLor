/**
 * Character panel (Nhân vật, key O, HUD menu "🧙 Nhân vật"; RPG overhaul 2026-12-18, awakening round 2026-12-18).
 * Four separate things, each with its own look: class + STAGE (class color, diamonds), class RANK (crest in the rank
 * color, tier.ts rankEmblem), character LEVEL (round gold badge, XP bar), class MASTERY (blue-violet bar).
 * - left: animated preview, the identity card (above), combat rating, "Đổi ngoại hình" (C2S look);
 * - middle: the five attributes (class + allocated + rank + item affixes) with + buttons (C2S attrAdd, shift-click
 *   +5), unspent points and a free reset (C2S attrReset, two-step confirm); class passive; rank effects and traits;
 * - right: the power overview from PowerStats (computePower on the client, same numbers as the server), worn equipment;
 * - below, full width: the class path in one line, the next step's requirements, the class tree (classPath.ts) button.
 */
import {
  ATTR_IDS,
  ATTR_INFO,
  ATTR_POINTS_PER_HIGH_LEVEL,
  ATTR_POINTS_PER_LEVEL,
  ATTR_SCALING,
  ATTR_SOFT_LEVEL,
  ASCENSION,
  AWAKEN_LEVEL,
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  MASTERY_MAX,
  NO_CLASS_NAME,
  GEAR_PARTS,
  GEAR_PART_INFO,
  classAttrs,
  classTitle,
  evolutionStatus,
  pathStage,
  rankPassiveMult,
  critChance,
  masteryBonus,
  EQ_TIERS,
  EQ_TIER_IDS,
  MILESTONES,
  SMITH_MAX,
  milestoneAt,
  nextMilestone,
  rankAttrBonus,
  weaponStats,
} from '../../../shared/index';
import type { AttrId, C2S, Look, PassiveDef, PassiveMods, PowerStats, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { evolutionCtx, needList, rankLines, rankTraitRows } from './classPath';
import { modLines, passiveLines, pct, resourceLines, whenText } from './classText';
import { RACES, raceOf } from '../../../shared/index';
import { LookEditor, racePerkText } from './classPicker';
import { itemTip, renderSlot } from './items';
import { Panel } from './panel';
import { animatePreview } from './preview';
import './rpg.css';
import { rankEmblem, stageMark } from './tier';
import { toast } from './toast';
import { bindTip } from './tooltip';

export interface CharacterDeps {
  getMe(): SelfState;
  getPower(): PowerStats;
  send(msg: C2S): void;
  /** Opens the Class Awakening (SelfState.awakenReady; classPicker.ts mode 'awaken'). */
  openAwaken(): void;
  /** Opens the class tree. */
  openTree(): void;
  /** Seconds since the own player last dealt or took damage (client estimate). */
  sinceCombat(): number;
}

const pctOf = (mult: number) => Math.round((mult - 1) * 100);
const signedPct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}%`;

/** What one point does, for the attribute tooltips. */
const ATTR_POINT: Record<AttrId, string> = {
  str: `+${ATTR_SCALING.strMelee * 100}% sát thương cận chiến mỗi điểm`,
  agi: `+${ATTR_SCALING.agiRanged * 100}% sát thương tầm xa mỗi điểm; chí mạng, tốc độ đánh, tốc độ chạy tăng dần (giảm dần hiệu quả)`,
  vit: `+${ATTR_SCALING.vitHp * 100}% máu tối đa mỗi điểm`,
  int: `+${ATTR_SCALING.intMagic * 100}% sát thương phép, +${ATTR_SCALING.intHeal * 100}% hồi máu mỗi điểm; hồi chiêu phép nhanh dần`,
  end: `+${ATTR_SCALING.endStamina * 100}% thể lực tối đa, +${ATTR_SCALING.endRegen * 100}% hồi thể lực, +${ATTR_SCALING.endDef} thủ mỗi điểm`,
};

/** Passive bonuses that no row of the power table shows. */
const EXTRA_MODS = new Set<keyof PassiveMods>(['thorns', 'statusDur', 'dot', 'lifesteal', 'killHeal', 'killCd', 'minionDmg', 'minionHp', 'minionMax', 'minionSec', 'minionShare', 'gather', 'gatherXp', 'itemHeal', 'illness', 'turret', 'repair', 'xp']);

interface AttrRow {
  total: HTMLElement;
  parts: HTMLElement;
  plus: HTMLButtonElement;
}

export class CharacterPanel extends Panel {
  private readonly canvas = el('canvas', { class: 'ch-canvas' });
  private readonly badge = el('div', { class: 'ch-badge' });
  private readonly levelEl = el('div', { class: 'ch-level' });
  private readonly rating = el('div', { class: 'ch-rating' });
  private readonly lookBox = el('div', { class: 'ch-look hidden' });
  private readonly lookBtn: HTMLButtonElement;
  private readonly editor: LookEditor;
  private previewLook: Look | null = null;
  private readonly attrRows = new Map<AttrId, AttrRow>();
  private readonly points = el('div', { class: 'ch-points' });
  private readonly resetBtn: HTMLButtonElement;
  private readonly stats = el('div', { class: 'ch-stats' });
  private readonly passive = el('div', { class: 'ch-passive' });
  private readonly equip = el('div', { class: 'ch-equip' });
  private readonly rankBox = el('div', { class: 'ch-rank' });
  private readonly masteryBox = el('div', { class: 'ch-mastery' });
  private readonly smithBox = el('div', { class: 'ch-mastery ch-smith' });
  private readonly milestoneBox = el('div', { class: 'ch-miles' });
  private readonly raceEl = el('div', { class: 'ch-race' });
  private readonly rankH = el('div', { class: 'ch-h', text: 'Bậc lớp' });
  private readonly rankInfo = el('div', { class: 'ch-rank-info' });
  private readonly path = el('div', { class: 'ch-way' });
  private stopAnim: (() => void) | null = null;
  private sig = '';
  private resetTimer = 0;

  constructor(
    private readonly deps: CharacterDeps,
    onClose: () => void,
  ) {
    super('🧙 Nhân vật', 'panel-character', onClose);
    bindTip(this.rankBox, () => {
      const { rank, cls } = deps.getMe();
      return { title: rank ? `Bậc lớp ${rank}` : 'Chưa có bậc lớp', lines: ['Tiềm năng của nhân vật, quay một lần lúc Thức tỉnh. Tiến hóa không đổi bậc.', ...(rank ? rankLines(cls, rank) : [])] };
    });
    bindTip(this.masteryBox, () => {
      const lv = deps.getMe().mastery?.level ?? 0;
      return {
        title: `📖 Thông thạo lớp ${lv}`,
        lines: ['Tăng khi hạ quái, góp sức hạ boss và dùng kỹ năng. Giữ nguyên khi tiến hóa.', `Đang cho +${masteryBonus(lv).attrPoints} điểm chỉ số (cứ 2 cấp thêm 1)`, 'Các lần tiến hóa cần đủ cấp thông thạo'],
      };
    });
    this.editor = new LookEditor(deps.getMe().look, (l) => (this.previewLook = l));
    this.lookBtn = el('button', { class: 'btn btn-small', text: '🎨 Đổi ngoại hình', onclick: () => this.toggleLook() });
    this.lookBox.append(
      this.editor.root,
      el('div', { class: 'ch-look-actions' }, [
        el('button', { class: 'btn btn-primary btn-small', text: 'Lưu', onclick: () => this.saveLook() }),
        el('button', { class: 'btn btn-small btn-ghost', text: 'Hủy', onclick: () => this.toggleLook(false) }),
      ]),
    );
    const left = el('div', { class: 'ch-col ch-left' }, [
      el('div', { class: 'ch-stage' }, [this.canvas]),
      this.badge,
      el('div', { class: 'ch-id' }, [this.rankBox, this.levelEl]),
      this.raceEl,
      this.masteryBox,
      this.smithBox,
      this.milestoneBox,
      this.rating,
      this.lookBtn,
      this.lookBox,
    ]);

    const attrList = el('div', { class: 'ch-attrs' });
    for (const a of ATTR_IDS) {
      const info = ATTR_INFO[a];
      const total = el('span', { class: 'ch-attr-total' });
      const parts = el('span', { class: 'ch-attr-parts' });
      const plus = el('button', {
        class: 'ch-plus',
        type: 'button',
        text: '+',
        title: `Cộng 1 điểm vào ${info.name} (Shift: +5)`,
        onclick: (e: MouseEvent) => this.add(a, e.shiftKey ? 5 : 1),
      });
      const row = el('div', { class: 'ch-attr' }, [
        el('span', { class: 'ch-attr-icon', text: info.icon }),
        el('div', { class: 'ch-attr-main' }, [el('div', { class: 'ch-attr-name' }, [el('b', { text: info.name }), el('small', { text: info.short })]), parts]),
        total,
        plus,
      ]);
      bindTip(row, () => ({ title: `${info.icon} ${info.name}`, lines: [info.desc, ATTR_POINT[a], { text: 'Tổng = lớp (tăng theo cấp) + điểm đã cộng + bậc lớp + chỉ số phụ của đồ', cls: 'muted' }] }));
      this.attrRows.set(a, { total, parts, plus });
      attrList.append(row);
    }
    this.resetBtn = el('button', { class: 'btn btn-small btn-ghost', text: '♻ Đặt lại điểm', onclick: () => this.onReset() });
    const mid = el('div', { class: 'ch-col ch-mid' }, [
      el('div', { class: 'ch-h', text: 'Chỉ số' }),
      this.points,
      attrList,
      el('div', { class: 'ch-row-end' }, [el('span', { class: 'muted ch-hint', text: 'Shift + bấm: +5 điểm' }), this.resetBtn]),
      el('div', { class: 'ch-h', text: 'Nội tại và cơ chế' }),
      this.passive,
      this.rankH,
      this.rankInfo,
    ]);
    const right = el('div', { class: 'ch-col ch-right' }, [
      el('div', { class: 'ch-h', text: 'Sức mạnh' }),
      this.stats,
      el('div', { class: 'ch-h', text: 'Trang bị' }),
      this.equip,
    ]);
    this.body.append(this.path, el('div', { class: 'ch-grid' }, [left, mid, right]));
  }

  show(): void {
    super.show();
    this.stopAnim?.();
    this.stopAnim = animatePreview(this.canvas, () => {
      const me = this.deps.getMe();
      return {
        cls: me.cls,
        asc: me.asc?.[me.asc.length - 1] ?? null,
        look: this.previewLook ?? me.look,
        armor: me.equip?.armor?.item ?? null,
        shield: me.equip?.offhand?.item ?? null,
        head: me.equip?.head?.item ?? null,
        bag: me.equip?.bag?.item ?? null,
        cloak: me.equip?.cloak?.item ?? null,
        held: me.inv[me.sel]?.item ?? null,
        dir: 1,
      };
    });
  }

  hide(): void {
    super.hide();
    this.stopAnim?.();
    this.stopAnim = null;
    this.toggleLook(false);
    this.resetConfirm();
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const p = this.deps.getPower();
    const calm = this.deps.sinceCombat() >= CLASS_CHANGE_COMBAT_SEC;
    const eqSig = GEAR_PARTS.map((g) => JSON.stringify(me.equip?.[g] ?? null)).join('');
    const sig = [me.level, me.xp, me.cls, (me.line ?? []).join(','), (me.asc ?? []).join(','), Math.floor(me.res ?? 0), JSON.stringify(me.auras), JSON.stringify(me.trial), me.rank, JSON.stringify(me.mastery), JSON.stringify(me.smith), JSON.stringify(me.feats), me.dead, JSON.stringify(me.alloc), JSON.stringify(me.look), eqSig, JSON.stringify(me.inv), me.awakenReady, calm, me.maxHp, me.maxStamina].join('|');
    if (!force && sig === this.sig) return;
    this.sig = sig;

    const c = me.cls ? CLASSES[me.cls] : null;
    this.badge.textContent = c ? `${c.icon} ${classTitle(me.line ?? [], me.asc ?? [])}` : `🧍 ${NO_CLASS_NAME}`;
    this.badge.style.setProperty('--cls', c?.color ?? '#777');
    if (me.cls) this.badge.append(stageMark(pathStage(me.line ?? [], me.asc ?? []) || 1));
    else this.badge.append(el('small', { class: 'ch-nostage', text: 'Chưa thức tỉnh' }));
    const rank = me.rank ?? null;
    this.rankBox.replaceChildren(rankEmblem(rank, 'big'), el('small', { text: 'Bậc lớp' }));
    const xpFill = el('i');
    xpFill.style.width = `${me.xpNext > 0 ? Math.min(100, (me.xp / me.xpNext) * 100) : 100}%`;
    const race = raceOf(me.look);
    this.raceEl.replaceChildren(el('b', { text: `${RACES[race].icon} ${RACES[race].name}` }), el('small', { text: racePerkText(race) }));
    this.levelEl.replaceChildren(
      el('span', { class: 'ch-level-orb', text: String(me.level) }),
      el('small', { text: 'Cấp nhân vật' }),
      el('span', { class: 'ch-xp', title: me.xpNext > 0 ? `${Math.floor(me.xp)}/${me.xpNext} XP` : 'Cấp tối đa' }, [xpFill]),
    );
    const m = me.mastery ?? { level: 0, xp: 0, next: 0 };
    const mFill = el('i');
    mFill.style.width = `${m.next > 0 ? Math.min(100, (m.xp / m.next) * 100) : m.level > 0 ? 100 : 0}%`;
    this.masteryBox.classList.toggle('hidden', !me.cls);
    this.masteryBox.replaceChildren(
      el('div', { class: 'ch-mastery-h' }, [el('span', { text: '📖 Thông thạo lớp' }), el('b', { text: `${m.level}/${MASTERY_MAX}` })]),
      el('span', { class: 'ch-mastery-bar' }, [mFill, el('small', { text: m.next > 0 ? `${Math.floor(m.xp)}/${m.next}` : 'Tối đa' })]),
    );
    const sm = me.smith ?? { level: 1, xp: 0, next: 0 };
    const sFill = el('i');
    sFill.style.width = `${sm.next > 0 ? Math.min(100, (sm.xp / sm.next) * 100) : 100}%`;
    const tierNow = EQ_TIER_IDS.filter((t) => EQ_TIERS[t].smith <= sm.level).pop() ?? 1;
    this.smithBox.title = `Rèn được đồ tới bậc ${tierNow} (${EQ_TIERS[tierNow].name}). Lên cấp khi rèn, nấu và sửa đồ`;
    this.smithBox.replaceChildren(
      el('div', { class: 'ch-mastery-h' }, [el('span', { text: '⚒ Thợ rèn' }), el('b', { text: `${sm.level}/${SMITH_MAX}` })]),
      el('span', { class: 'ch-mastery-bar' }, [sFill, el('small', { text: sm.next > 0 ? `${Math.floor(sm.xp)}/${sm.next}` : 'Tối đa' })]),
    );
    const mile = milestoneAt(me.level);
    const nextMile = nextMilestone(me.level);
    this.milestoneBox.replaceChildren(
      el('div', { class: 'ch-mile-now', style: `--c:${mile.color}`, title: mile.perk }, [`${mile.icon} ${mile.title}`]),
      el('div', { class: 'ch-mile-row' }, MILESTONES.map((x) => el('span', { class: me.level >= x.level ? 'on' : '', style: `--c:${x.color}`, title: `Cấp ${x.level} · ${x.title}: ${x.perk}` }, [String(x.level)]))),
      nextMile ? el('small', { text: `Mốc cấp ${nextMile.level}: ${nextMile.perk}` }) : '',
    );
    this.rating.replaceChildren(el('small', { text: 'Lực chiến' }), el('b', { text: p.rating.toLocaleString('vi-VN') }));

    // Attributes.
    const base = classAttrs(me.line ?? [], me.level, me.asc ?? []);
    const rankB = rankAttrBonus(me.cls, rank);
    for (const a of ATTR_IDS) {
      const r = this.attrRows.get(a)!;
      const alloc = Math.max(0, Math.floor(me.alloc?.[a] ?? 0));
      const fromRank = rankB[a];
      const bonus = p.attrs[a] - base[a] - alloc - fromRank;
      r.total.textContent = String(p.attrs[a]);
      r.parts.replaceChildren(
        el('span', { text: `${c ? 'lớp' : 'gốc'} ${base[a]}` }),
        alloc ? el('span', { class: 'alloc', text: ` + ${alloc} điểm` }) : '',
        fromRank ? el('span', { class: 'rk', text: ` + ${fromRank} bậc` }) : '',
        bonus ? el('span', { class: 'aff', text: ` + ${bonus} đồ` }) : '',
      );
      r.plus.disabled = p.attrPoints <= 0;
    }
    this.points.replaceChildren(el('span', { text: 'Điểm chưa cộng: ' }), el('b', { class: p.attrPoints > 0 ? 'has' : '', text: String(p.attrPoints) }), el('small', { class: 'muted', text: ` · mỗi cấp +${me.level < ATTR_SOFT_LEVEL ? ATTR_POINTS_PER_LEVEL : ATTR_POINTS_PER_HIGH_LEVEL}${me.cls ? `, thông thạo +${masteryBonus(m.level).attrPoints}` : ''}` }));
    this.points.classList.toggle('has', p.attrPoints > 0);
    const spent = ATTR_IDS.reduce((n, a) => n + Math.max(0, Math.floor(me.alloc?.[a] ?? 0)), 0);
    this.resetBtn.disabled = spent === 0;
    this.renderPassives(me, p);
    this.rankH.classList.toggle('hidden', !rank);
    this.rankInfo.classList.toggle('hidden', !rank);
    if (rank) {
      this.rankInfo.replaceChildren(
        el('div', { class: 'ch-rank-lines' }, rankLines(me.cls, rank).map((t) => el('span', { text: t }))),
        ...rankTraitRows(me.line ?? [], rank),
      );
    }

    this.renderStats(me, p);
    this.renderEquip(me);
    this.renderWay(me, calm);
  }

  /** The way so far, the nearest step and the buttons (top of the panel). */
  private renderWay(me: SelfState, calm: boolean): void {
    const line = me.line ?? [];
    const asc = me.asc ?? [];
    const steps = [`🧍 ${NO_CLASS_NAME}`, ...line.map((id) => `${CLASSES[id].icon} ${CLASSES[id].name}`), ...asc.map((id) => `${ASCENSION[id].icon} ${ASCENSION[id].title}`)];
    const tree = el('button', { class: 'btn btn-small', type: 'button', text: '🌳 Cây lớp', onclick: () => this.deps.openTree() });
    let hint: Node | string;
    let main: HTMLElement | null = null;
    if (!line.length) {
      hint = me.awakenReady ? 'Bạn đã sẵn sàng thức tỉnh: chọn một lớp cơ bản.' : `Thức tỉnh ở cấp ${AWAKEN_LEVEL}. Xem trước mọi lớp trong Cây lớp.`;
      if (me.awakenReady) main = el('button', { class: 'btn btn-primary ch-awaken-btn', type: 'button', text: '✨ Thức tỉnh', onclick: () => this.deps.openAwaken() });
    } else {
      const next = evolutionStatus(evolutionCtx(me)).filter((e) => !e.secret);
      const ready = next.filter((e) => e.ok).length;
      const best = [...next].sort((a, b) => b.needs.filter((n) => n.ok).length - a.needs.filter((n) => n.ok).length)[0];
      if (ready) {
        hint = calm ? (ready > 1 ? `Có ${ready} hướng đi tiếp được ngay bây giờ.` : 'Có một bước tiến hóa đi được ngay bây giờ.') : `Đi tiếp được khi ${CLASS_CHANGE_COMBAT_SEC} giây không đánh nhau.`;
        main = el('button', { class: 'btn btn-primary ch-awaken-btn', type: 'button', text: '🧬 Tiến hóa', onclick: () => this.deps.openTree() });
      } else if (best) hint = needList(best.needs.filter((n) => !n.ok));
      else hint = 'Bạn đã đi hết con đường của lớp này.';
    }
    this.path.classList.toggle('ready', !!main);
    this.path.replaceChildren(
      el('div', { class: 'ch-way-line' }, steps.map((t, i) => el('span', { class: i === steps.length - 1 ? 'now' : '', text: t }))),
      el('div', { class: 'ch-way-hint' }, [hint]),
      el('div', { class: 'ch-way-btns' }, [main, tree]),
    );
  }

  /** Passives of every class on the way at the own rank, the ascensions, the class resource, auras of minions near. */
  private renderPassives(me: SelfState, p: PowerStats): void {
    if (!me.cls) {
      this.passive.replaceChildren(`Chưa có lớp nên chưa có nội tại. Thức tỉnh ở cấp ${AWAKEN_LEVEL} để có lớp.`);
      return;
    }
    const k = rankPassiveMult(me.rank ?? null);
    const row = (d: PassiveDef, from: string, mult: number): HTMLElement =>
      el('div', { class: 'ch-pas' }, [el('span', { class: 'ch-stat-icon', text: d.icon }), el('div', {}, [el('b', { text: d.name }), el('small', { text: ` · ${from}` }), el('div', { text: passiveLines(d, mult).join('; ') || d.desc })])]);
    const r = p.resource;
    const aura = (me.auras ?? []).flatMap((m) => modLines(m));
    this.passive.replaceChildren(
      ...(me.line ?? []).map((id) => row(CLASSES[id].passive, CLASSES[id].name, k)),
      ...(me.asc ?? []).map((id) => row(ASCENSION[id].passive, ASCENSION[id].title, 1)),
      r ? el('div', { class: 'ch-pas' }, [el('span', { class: 'ch-stat-icon', text: r.icon }), el('div', {}, [el('b', { text: r.name, style: `color:${r.color}` }), el('small', { text: ' · cơ chế riêng' }), el('div', { text: resourceLines(r).join('. ') })])]) : '',
      aura.length ? el('div', { class: 'ch-pas' }, [el('span', { class: 'ch-stat-icon', text: '🐾' }), el('div', {}, [el('b', { text: 'Vật triệu hồi ở gần' }), el('div', { text: aura.join('; ') })])]) : '',
    );
  }

  private renderStats(me: SelfState, p: PowerStats): void {
    const held = me.inv[me.sel]?.item ?? null;
    const ws = weaponStats(held);
    const crit = critChance(ws, p.critBonus);
    const reduce = Math.round((1 - 100 / (100 + Math.max(0, p.def))) * 100);
    const rows: [string, string, string, string?][] = [
      ['⚔️', 'Sát thương cận chiến', signedPct(pctOf(p.meleeMult)), 'Từ Sức mạnh và nội tại lớp. Nhân với sát thương vũ khí.'],
      ['🏹', 'Sát thương tầm xa', signedPct(pctOf(p.rangedMult)), 'Cung: từ Nhanh nhẹn và nội tại lớp.'],
      ['🔮', 'Sát thương phép', signedPct(pctOf(p.magicMult)), 'Trượng, đũa, ma thư và kỹ năng phép: từ Trí tuệ và nội tại lớp.'],
      ['🗡️', 'Công (đồ)', `+${Math.round(p.atk)}%`, 'Từ trang bị và chỉ số phụ: mọi đòn × (1 + công / 100).'],
      ['💥', 'Chí mạng', `${Math.round(crit * 100)}%`, `Vũ khí đang cầm ${Math.round(ws.crit * 100)}% + thưởng ${Math.round(p.critBonus * 100)}% (Nhanh nhẹn, lớp, đồ).`],
      ['✴️', 'Sát thương chí mạng', `×${p.critMult.toFixed(2).replace('.', ',')}`],
      ['⏱️', 'Tốc độ đánh', signedPct(Math.round((1 / p.attackSpeedMult - 1) * 100)), 'Từ Nhanh nhẹn (giảm dần hiệu quả).'],
      ['🛡️', 'Thủ', `${Math.round(p.def)} · giảm ${reduce}%`, 'Sát thương nhận × 100 / (100 + thủ). Từ trang bị, Bền bỉ, nội tại lớp.'],
      ['🪓', 'Xuyên giáp', String(Math.round(p.pen)), 'Bỏ qua bấy nhiêu giáp của quái.'],
      ['💚', 'Sức hồi máu', signedPct(pctOf(p.healMult))],
      ['🏃', 'Tốc độ chạy', signedPct(pctOf(p.moveMult))],
      ['❤️', 'Máu tối đa', String(me.maxHp)],
      ['⚡', 'Thể lực tối đa', String(me.maxStamina)],
    ];
    if (p.takenMult < 1) rows.push(['🧱', 'Nhận sát thương', signedPct(pctOf(p.takenMult))]);
    if (Math.abs(p.skillDmgMult - 1) > 0.004) rows.push(['✨', 'Sát thương kỹ năng', signedPct(pctOf(p.skillDmgMult)), 'Chỉ tính cho kỹ năng, không tính cho đòn thường.']);
    if (Math.abs(p.skillCdMult - 1) > 0.004) rows.push(['⏳', 'Hồi chiêu', signedPct(pctOf(p.skillCdMult))]);
    if (p.magicCdMult < 0.995) rows.push(['🌀', 'Hồi chiêu phép', signedPct(pctOf(p.magicCdMult)), 'Thêm vào Hồi chiêu, chỉ cho kỹ năng phép. Từ Trí tuệ.']);
    if (Math.abs(p.skillStaminaMult - 1) > 0.004) rows.push(['🌿', 'Thể lực kỹ năng', signedPct(pctOf(p.skillStaminaMult))]);
    if (p.block > 0) rows.push(['🔰', 'Đỡ đòn', pct(p.block), 'Cần cầm khiên hoặc vũ khí cận chiến hai tay.']);
    if (p.rangeBonus > 0) rows.push(['🎯', 'Tầm cung', `+${String(p.rangeBonus).replace('.', ',')} ô`]);
    const extra = [...modLines(Object.fromEntries(Object.entries(p.mods).filter(([k]) => EXTRA_MODS.has(k as keyof PassiveMods)))), ...p.when.map(whenText)];
    this.stats.replaceChildren(
      ...rows.map(([icon, name, v, tip]) => {
        const row = el('div', { class: 'ch-stat' }, [el('span', { class: 'ch-stat-icon', text: icon }), el('span', { class: 'ch-stat-name', text: name }), el('b', { text: v })]);
        if (tip) bindTip(row, () => ({ title: `${icon} ${name}`, lines: [tip] }));
        return row;
      }),
      ...extra.map((t) => el('div', { class: 'ch-stat-extra', text: t })),
    );
  }

  private renderEquip(me: SelfState): void {
    this.equip.replaceChildren(
      ...GEAR_PARTS.map((part) => {
        const s = me.equip?.[part];
        const icon = el('span', { class: 'slot-icon' });
        const qty = el('span', { class: 'slot-qty' });
        const slot = el('div', { class: 'slot ch-eq-slot' }, [icon, qty]);
        renderSlot(icon, qty, s);
        if (!s) {
          icon.textContent = GEAR_PART_INFO[part].icon;
          slot.classList.add('empty');
        }
        bindTip(slot, () => (s ? itemTip(s, 'Đang mặc', { noCompare: true }) : { title: `${GEAR_PART_INFO[part].name}: trống`, lines: ['Mặc trang bị trong Túi đồ ([[inventory]])'] }));
        return el('div', { class: 'ch-eq' }, [slot, el('small', { text: GEAR_PART_INFO[part].name })]);
      }),
    );
  }

  // ---------------------------------------------------------------- actions

  private add(a: AttrId, n: number): void {
    const p = this.deps.getPower();
    const k = Math.min(n, p.attrPoints);
    if (k <= 0) return;
    this.deps.send({ t: 'attrAdd', attr: a, n: k });
  }

  private onReset(): void {
    if (this.resetBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.deps.send({ t: 'attrReset' });
      return;
    }
    this.resetBtn.classList.add('confirm');
    this.resetBtn.textContent = '⚠ Bấm lần nữa';
    this.resetTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.resetTimer);
    this.resetBtn.classList.remove('confirm');
    this.resetBtn.textContent = '♻ Đặt lại điểm';
  }

  private toggleLook(open?: boolean): void {
    const show = open ?? this.lookBox.classList.contains('hidden');
    this.lookBox.classList.toggle('hidden', !show);
    this.lookBtn.classList.toggle('hidden', show);
    if (show) {
      this.editor.setValue(this.deps.getMe().look);
      this.previewLook = this.deps.getMe().look;
    } else this.previewLook = null;
  }

  private saveLook(): void {
    this.deps.send({ t: 'look', look: this.editor.value });
    toast('🎨 Đã lưu ngoại hình', 'info', 1500);
    this.toggleLook(false);
  }
}
