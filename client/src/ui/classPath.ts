/**
 * Class path (awakening round 2026-12-18, shared/awakening.ts), the wide lower section of the character panel (O):
 * - a Survivor sees the awakening: progress to AWAKEN_LEVEL or the "✨ Thức tỉnh" button, and the basic classes;
 * - after it: the line walked so far, the evolution tree of the basic class by stage, and for the selected class every
 *   requirement (met / missing), what the rank shortcut skips, and the two-step evolve button (C2S evolve).
 * Also exports the requirement rows for the evolution scroll tooltip and the rank effect lines.
 */
import {
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  CLASS_IDS,
  CLASS_STAGE,
  EVOLUTIONS,
  FEAT_NAMES,
  ITEMS,
  RANK_EFFECTS,
  RANK_TRAITS,
  STAGE_NAMES,
  countItem,
  evolutionNeeds,
  evolutionStatus,
  evolutionTo,
  evolutionsFrom,
  rankAttrBonus,
  tierIndex,
  ATTR_IDS,
  ATTR_INFO,
} from '../../../shared/index';
import type { ClassId, ClassStage, EvolutionDef, FeatId, Feats, Inventory, ItemId, SelfState, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import { classDetails } from './classPicker';
import { rankEmblem, stageMark } from './tier';

/** The part of SelfState the requirement check needs. */
export interface EvolutionCtx {
  cls: ClassId | null;
  line: readonly ClassId[];
  level: number;
  rank: Tier | null;
  /** Mastery level. */
  mastery: number;
  feats: Feats;
  inv: Inventory;
}

export function evolutionCtx(me: SelfState): EvolutionCtx {
  return { cls: me.cls ?? null, line: me.line ?? [], level: me.level, rank: me.rank ?? null, mastery: me.mastery?.level ?? 0, feats: me.feats ?? {}, inv: me.inv };
}

const view = (c: EvolutionCtx) => ({ ...c, has: (item: ItemId, n: number) => countItem(c.inv, item) >= n });

/** Evolutions the player can do right now (dot on the Nhân vật menu button). */
export function evolutionsReady(c: EvolutionCtx): number {
  return evolutionStatus(view(c)).filter((e) => e.ok).length;
}

export interface NeedRow {
  icon: string;
  text: string;
  ok: boolean;
  /** Skipped by the rank shortcut. */
  skipped?: boolean;
}

const num = (n: number) => n.toLocaleString('vi-VN');

/** Every requirement of `e` for this character, met or not. */
export function needRows(e: EvolutionDef, c: EvolutionCtx): NeedRow[] {
  const need = evolutionNeeds(e, c.rank);
  const why = e.rankShortcut && need.shortcut ? `bậc ${c.rank} được miễn` : '';
  const rows: NeedRow[] = [];
  rows.push({ icon: '🧬', text: `Đang là ${e.from.map((f) => CLASSES[f].name).join(' / ')}`, ok: !!c.cls && e.from.includes(c.cls) });
  rows.push({ icon: '🔰', text: `Cấp nhân vật ${need.level}${need.level < e.level ? ` (thường ${e.level}, bậc ${c.rank} được giảm)` : ''} · đang ${c.level}`, ok: c.level >= need.level });
  rows.push({ icon: '📖', text: `Thông thạo lớp ${e.mastery} · đang ${c.mastery}`, ok: c.mastery >= e.mastery });
  if (e.minRank) rows.push({ icon: '🏅', text: `Bậc lớp ${e.minRank} trở lên`, ok: !!c.rank && tierIndex(c.rank) >= tierIndex(e.minRank) });
  if (e.scroll) rows.push({ icon: ITEMS[e.scroll].icon, text: ITEMS[e.scroll].name, ok: countItem(c.inv, e.scroll) >= 1 });
  for (const [item, n] of Object.entries(e.materials ?? {}) as [ItemId, number][]) {
    const skipped = !(item in need.materials);
    const have = countItem(c.inv, item);
    rows.push({ icon: ITEMS[item].icon, text: `${ITEMS[item].name}${skipped ? `: ${why}` : ` ${num(Math.min(have, n))}/${num(n)}`}`, ok: skipped || have >= n, skipped });
  }
  for (const [id, n] of Object.entries(e.feat ?? {}) as [FeatId, number][]) {
    const skipped = !(id in need.feat);
    const have = Math.floor(c.feats[id] ?? 0);
    rows.push({ icon: '🏆', text: `${FEAT_NAMES[id]}${skipped ? `: ${why}` : ` ${num(Math.min(have, n))}/${num(n)}`}`, ok: skipped || have >= n, skipped });
  }
  return rows;
}

/** What a rank gives, as short lines (character panel). */
export function rankLines(cls: ClassId | null, rank: Tier): string[] {
  const e = RANK_EFFECTS[rank];
  const bonus = rankAttrBonus(cls, rank);
  const attrs = ATTR_IDS.filter((a) => bonus[a] > 0).map((a) => `+${bonus[a]} ${ATTR_INFO[a].name}`);
  return [
    attrs.length ? attrs.join(', ') : 'Không cộng chỉ số',
    `Nội tại lớp ×${String(e.passive).replace('.', ',')}`,
    `Kỹ năng nâng tới cấp ${e.skillMax}`,
    `Thông thạo nhanh ×${String(e.mastery).replace('.', ',')}`,
  ];
}

/** Rank traits of the line, unlocked or not. */
export function rankTraitRows(line: readonly ClassId[], rank: Tier | null): HTMLElement[] {
  return (RANK_TRAITS[line[0]] ?? []).map((t) => {
    const on = !!rank && tierIndex(rank) >= tierIndex(t.minRank);
    return el('div', { class: `rank-trait${on ? ' on' : ''}` }, [
      el('span', { class: 'rank-trait-icon', text: on ? t.icon : '🔒' }),
      el('span', {}, [el('b', { text: t.name }), el('small', { text: ` · đặc tính bậc ${t.minRank}` }), el('div', { class: 'muted', text: t.desc })]),
    ]);
  });
}

/** Classes reachable from `cls` by evolving (not including it). */
function reachable(cls: ClassId): Set<ClassId> {
  const out = new Set<ClassId>();
  const todo = [cls];
  while (todo.length) for (const e of evolutionsFrom(todo.pop()!)) if (!out.has(e.to)) out.add(e.to), todo.push(e.to);
  return out;
}

export interface ClassPathDeps {
  getMe(): SelfState;
  openAwaken(): void;
  evolve(to: ClassId): void;
}

export class ClassPath {
  readonly root = el('div', { class: 'cpath' });
  private selected: ClassId | null = null;
  private confirming = false;
  private confirmTimer = 0;
  private sentAt = -1e9;
  private calm = true;

  constructor(private readonly deps: ClassPathDeps) {}

  /** Selects a class of the tree (evolution scroll used from the bag). */
  focus(cls: ClassId): void {
    this.selected = cls;
    this.confirming = false;
  }

  reset(): void {
    window.clearTimeout(this.confirmTimer);
    this.confirming = false;
    this.selected = null;
  }

  render(calm: boolean): void {
    this.calm = calm;
    const me = this.deps.getMe();
    if (!me.cls) this.renderSurvivor(me);
    else this.renderLine(me, me.cls);
  }

  private pick(id: ClassId): void {
    this.selected = this.selected === id && !this.deps.getMe().cls ? null : id;
    this.confirming = false;
    this.render(this.calm);
  }

  private node(id: ClassId, state: string, tag: string): HTMLElement {
    const c = CLASSES[id];
    const b = el('button', { class: `cpath-node ${state}${this.selected === id ? ' sel' : ''}`, type: 'button', onclick: () => this.pick(id) }, [
      el('span', { class: 'cpath-node-icon', text: c.icon }),
      el('span', { class: 'cpath-node-main' }, [el('b', { text: c.name }), el('small', { text: tag })]),
    ]);
    b.dataset.cls = id;
    b.style.setProperty('--cls', c.color);
    return b;
  }

  // ---------------------------------------------------------------- Survivor

  private renderSurvivor(me: SelfState): void {
    const lv = Math.min(me.level, AWAKEN_LEVEL);
    const fill = el('div', { class: 'cpath-goal-fill' });
    fill.style.width = `${(lv / AWAKEN_LEVEL) * 100}%`;
    const head = me.awakenReady
      ? el('div', { class: 'cpath-awaken ready' }, [
          el('div', {}, [el('b', { text: '✨ Bạn đã sẵn sàng Thức tỉnh' }), el('div', { class: 'muted', text: 'Chọn một trong 5 lớp cơ bản, rồi vòng quay cho biết bậc lớp của bạn (F → SSS).' })]),
          el('button', { class: 'btn btn-primary ch-awaken-btn', type: 'button', text: '✨ Thức tỉnh', disabled: me.dead, onclick: () => this.deps.openAwaken() }),
        ])
      : el('div', { class: 'cpath-awaken' }, [
          el('div', {}, [
            el('b', { text: `Thức tỉnh ở cấp ${AWAKEN_LEVEL}` }),
            el('div', { class: 'muted', text: 'Người sống sót chưa có lớp và bậc lớp: chỉ số cân bằng, dùng kỹ năng chung.' }),
          ]),
          el('div', { class: 'cpath-goal' }, [fill, el('span', { text: `Cấp ${me.level}/${AWAKEN_LEVEL}` })]),
        ]);
    const kids: HTMLElement[] = [head, el('div', { class: 'cpath-sub', text: 'Các lớp cơ bản' }), el('div', { class: 'cpath-basics' }, BASIC_CLASSES.map((id) => this.node(id, 'later', CLASSES[id].role)))];
    if (this.selected && BASIC_CLASSES.includes(this.selected)) kids.push(this.about(this.selected));
    this.root.replaceChildren(...kids);
  }

  // ---------------------------------------------------------------- line, tree, requirements

  private renderLine(me: SelfState, cls: ClassId): void {
    const ctx = evolutionCtx(me);
    const line = ctx.line.length ? ctx.line : [cls];
    const status = new Map(evolutionStatus(view(ctx)).map((s) => [s.to, s]));
    const ahead = reachable(cls);
    const tree = new Set<ClassId>([...line, ...reachable(line[0])]);
    if (!this.selected || !tree.has(this.selected)) this.selected = [...status.values()].find((s) => s.ok)?.to ?? [...status.keys()][0] ?? cls;

    const history: (HTMLElement | string)[] = [el('span', { class: 'cpath-step', text: '🧍 Người sống sót' })];
    line.forEach((id) => {
      history.push(el('span', { class: 'cpath-arrow', text: '→' }));
      const s = el('span', { class: `cpath-step${id === cls ? ' now' : ''}`, text: `${CLASSES[id].icon} ${CLASSES[id].name}` });
      s.style.setProperty('--cls', CLASSES[id].color);
      history.push(s);
    });

    const cols = ([1, 2, 3, 4] as ClassStage[]).map((stage) => {
      const ids = CLASS_IDS.filter((id) => CLASS_STAGE[id] === stage && tree.has(id) && CLASSES[id].enabled !== false);
      return el('div', { class: 'cpath-col' }, [
        el('div', { class: 'cpath-col-h' }, [stageMark(stage, false), el('span', { text: `Giai đoạn ${stage} · ${STAGE_NAMES[stage]}` })]),
        ...ids.map((id) => {
          const st = status.get(id);
          if (id === cls) return this.node(id, 'now', '● Lớp hiện tại');
          if (line.includes(id)) return this.node(id, 'done', '✔ Đã đi qua');
          if (st) return this.node(id, st.ok ? 'next ok' : 'next', st.ok ? '✨ Tiến hóa được' : `Còn thiếu ${st.missing.length} điều kiện`);
          if (ahead.has(id)) return this.node(id, 'later', '🔒 Cần giai đoạn trước');
          return this.node(id, 'closed', 'Nhánh khác');
        }),
      ]);
    });

    this.root.replaceChildren(
      el('div', { class: 'cpath-history' }, history),
      el('div', { class: 'cpath-tree' }, cols),
      this.detail(this.selected, ctx, status.get(this.selected)?.ok ?? null, ahead),
    );
  }

  /** The selected class: requirements + button when it is ahead, and what the class is. */
  private detail(id: ClassId, ctx: EvolutionCtx, ok: boolean | null, ahead: Set<ClassId>): HTMLElement {
    const e = evolutionTo(id);
    const about = this.about(id);
    if (!e || !ahead.has(id)) return about;
    const me = this.deps.getMe();
    const rows = needRows(e, ctx);
    const sending = performance.now() - this.sentAt < 2500;
    const left = el('div', { class: 'cpath-need' }, [
      el('div', { class: 'cpath-sub', text: 'Điều kiện tiến hóa' }),
      ...rows.map((r) =>
        el('div', { class: `need-row ${r.ok ? 'ok' : 'bad'}${r.skipped ? ' skipped' : ''}` }, [el('span', { class: 'need-mark', text: r.ok ? '✔' : '✘' }), el('span', { class: 'need-icon', text: r.icon }), el('span', { text: r.text })]),
      ),
      el('div', { class: 'muted cpath-desc', text: e.desc }),
      this.shortcutNote(e, ctx.rank),
    ]);
    if (ok !== null) {
      const btn = el('button', {
        class: `btn btn-primary cpath-evolve${this.confirming ? ' confirm' : ''}`,
        type: 'button',
        disabled: !ok || !this.calm || me.dead || sending,
        text: sending ? 'Đang tiến hóa…' : this.confirming ? '⚠ Bấm lần nữa để tiến hóa' : `✨ Tiến hóa thành ${CLASSES[id].name}`,
        onclick: () => this.onEvolve(id),
      });
      left.append(btn);
      if (ok && !this.calm) left.append(el('div', { class: 'ch-cond bad', text: `✘ Chờ ${CLASS_CHANGE_COMBAT_SEC} giây không chiến đấu` }));
      left.append(el('div', { class: 'muted ch-note', text: 'Mất cuộn và nguyên liệu, không quay lại được. Giữ nguyên bậc lớp, thông thạo và mọi kỹ năng đã học.' }));
    }
    return el('div', { class: 'cpath-detail' }, [left, about]);
  }

  private shortcutNote(e: EvolutionDef, rank: Tier | null): HTMLElement | null {
    const s = e.rankShortcut;
    if (!s) return null;
    const what = s.skip.map((k) => (k === 'materials' ? 'miễn nguyên liệu' : k === 'feat' ? 'miễn thành tích' : `chỉ cần cấp ${s.level ?? e.level}`)).join(', ');
    const on = !!rank && tierIndex(rank) >= tierIndex(s.minRank);
    return el('div', { class: `cpath-shortcut${on ? ' on' : ''}` }, [rankEmblem(s.minRank, 'mini'), el('span', { text: `${s.minRank === 'SSS' ? 'Bậc SSS' : `Bậc ${s.minRank} trở lên`}: ${what}${on ? ' (đang có)' : ''}` })]);
  }

  private about(id: ClassId): HTMLElement {
    const c = CLASSES[id];
    const box = el('div', { class: 'cpath-about' }, [
      el('div', { class: 'cpath-about-h' }, [el('span', { class: 'cpath-node-icon', text: c.icon }), el('b', { text: c.name }), stageMark(CLASS_STAGE[id])]),
      el('div', { class: 'muted', text: `${c.role}. ${c.desc}` }),
      classDetails(id),
    ]);
    box.style.setProperty('--cls', c.color);
    return box;
  }

  private onEvolve(id: ClassId): void {
    window.clearTimeout(this.confirmTimer);
    if (!this.confirming) {
      this.confirming = true;
      this.confirmTimer = window.setTimeout(() => {
        this.confirming = false;
        if (this.root.isConnected) this.render(this.calm);
      }, 4000);
    } else {
      this.confirming = false;
      this.sentAt = performance.now();
      this.confirmTimer = window.setTimeout(() => this.root.isConnected && this.render(this.calm), 2600);
      this.deps.evolve(id);
    }
    this.render(this.calm);
  }
}
