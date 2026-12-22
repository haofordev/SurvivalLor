/**
 * Class tree (cây lớp, shared/class + awakening.ts): one column per stage (level 5, 15, 30, 50, 75, 100), one band of rows per
 * specialization, the character's own way lit up. Every class and ascension of every line can be read; only a step offered right
 * now with every requirement met can be taken, after a confirmation (C2S evolve; the first step is the awakening screen).
 * Also: evolutionCtx / evolutionsReady / trialProgress (HUD), needList, rank effect lines (character panel).
 */
import {
  ASCENSION,
  ASCENSIONS,
  ATTR_IDS,
  ATTR_INFO,
  BASIC_CLASSES,
  CLASSES,
  CLASS_CHANGE_COMBAT_SEC,
  ITEMS,
  NEXT_CLASSES,
  RANK_EFFECTS,
  RANK_TRAITS,
  SKILLS,
  STAGE_LEVEL,
  STAGE_NAMES,
  classTitle,
  countItem,
  evolutionStatus,
  evolutionStatusOf,
  nextChoices,
  pathLine,
  pathStage,
  pathTo,
  rankAttrBonus,
  reachable,
  tierIndex,
} from '../../../shared/index';
import type { C2S, ClassId, ClassPath, ClassStage, EvolutionStatus, EvolutionView, EvolveChoice, ItemId, NeedLine, SelfState, Tier } from '../../../shared/index';
import { el } from '../util/dom';
import { ascensionDetail, classDetail, detailHead, outfit } from './classDetail';
import { fmt } from './classText';
import './classTree.css';
import { Panel } from './panel';

// ---------------------------------------------------------------- the character's next step

export function evolutionCtx(me: SelfState): EvolutionView {
  return {
    line: me.line ?? [],
    asc: me.asc ?? [],
    level: me.level,
    rank: me.rank ?? null,
    mastery: me.mastery?.level ?? 0,
    feats: me.feats ?? {},
    trial: me.trial ?? {},
    count: (item) => countItem(me.inv, item),
  };
}

/** Steps the player can take right now (HUD button). */
export function evolutionsReady(v: EvolutionView): number {
  return evolutionStatus(v).filter((e) => e.ok).length;
}

/** The class trial of the next step, from 5 levels before it opens; null = none open or done. */
export function trialProgress(v: EvolutionView): NeedLine | null {
  let best: NeedLine | null = null;
  for (const s of evolutionStatus(v)) {
    const level = s.needs.find((n) => n.kind === 'level');
    if (s.secret || !level || v.level < level.want - 5) continue;
    for (const n of s.needs) if (n.kind === 'trial' && !n.ok && (!best || n.have / n.want > best.have / best.want)) best = n;
  }
  return best;
}

const num = (n: number): string => n.toLocaleString('vi-VN');

/** Requirements as a checklist with progress bars. */
export function needList(needs: readonly NeedLine[]): HTMLElement {
  return el(
    'div',
    { class: 'need-list' },
    needs.map((n) => {
      const fill = el('i');
      fill.style.width = `${Math.min(100, (n.have / Math.max(1, n.want)) * 100)}%`;
      return el('div', { class: `need ${n.ok ? 'ok' : 'bad'}` }, [
        el('span', { class: 'need-mark', text: n.ok ? '✔' : '✘' }),
        el('span', { class: 'need-icon', text: n.icon }),
        el('span', { class: 'need-text', text: n.text }),
        el('span', { class: 'need-count', text: `${num(Math.min(n.have, n.want))}/${num(n.want)}` }),
        n.want > 1 ? el('span', { class: 'need-bar' }, [fill]) : null,
      ]);
    }),
  );
}

// ---------------------------------------------------------------- class rank (character panel)

export function rankLines(cls: ClassId | null, rank: Tier): string[] {
  const e = RANK_EFFECTS[rank];
  const bonus = rankAttrBonus(cls, rank);
  const attrs = ATTR_IDS.filter((a) => bonus[a] > 0).map((a) => `+${bonus[a]} ${ATTR_INFO[a].name}`);
  return [attrs.length ? attrs.join(', ') : 'Không cộng chỉ số', `Nội tại lớp ×${fmt(e.passive)}`, `Kỹ năng nâng tới cấp ${e.skillMax}`, `Thông thạo nhanh ×${fmt(e.mastery)}`];
}

/** Rank traits of the line, unlocked or not. */
export function rankTraitRows(path: ClassPath, rank: Tier | null): HTMLElement[] {
  const line = pathLine(path);
  return (line ? RANK_TRAITS[line] : []).map((t) => {
    const on = !!rank && tierIndex(rank) >= tierIndex(t.minRank);
    return el('div', { class: `rank-trait${on ? ' on' : ''}` }, [
      el('span', { class: 'rank-trait-icon', text: on ? t.icon : '🔒' }),
      el('span', {}, [el('b', { text: t.name }), el('small', { text: ` · đặc tính bậc ${t.minRank}` }), el('div', { class: 'muted', text: t.desc })]),
    ]);
  });
}

// ---------------------------------------------------------------- layout

const COL = 150;
const NODE_W = 128;
const ROW = 50;
const NODE_H = 42;
const BAND_GAP = 16;
const TOP = 12;
const LEFT = 10;

interface Spot {
  choice: EvolveChoice;
  stage: ClassStage;
  x: number;
  /** Centre. */
  y: number;
}
interface Layout {
  spots: Map<string, Spot>;
  bands: { y: number; h: number; color: string }[];
  height: number;
}
const layouts = new Map<ClassId, Layout>();

/** Places every class of the line starting at `basic`: specializations are bands, their later classes the rows inside. */
function layoutOf(basic: ClassId): Layout {
  const old = layouts.get(basic);
  if (old) return old;
  const on = (id: ClassId): boolean => CLASSES[id].enabled !== false;
  const all = [...reachable([basic])].filter(on);
  const specs = NEXT_CLASSES[basic].filter(on).sort((a, b) => Number(!!CLASSES[a].rare) - Number(!!CLASSES[b].rare));
  // The band of a class: the specialization most of its parents belong to; hidden classes open to nearly everyone get their own.
  const home = new Map<ClassId, ClassId | null>(specs.map((s) => [s, s]));
  for (const stage of [3, 4]) {
    for (const id of all.filter((c) => CLASSES[c].stage === stage)) {
      const votes = new Map<ClassId, number>();
      for (const f of CLASSES[id].from) {
        const h = home.get(f);
        if (h) votes.set(h, (votes.get(h) ?? 0) + 1);
      }
      const top = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      home.set(id, CLASSES[id].hidden && votes.size > 2 ? null : top);
    }
  }
  const spots = new Map<string, Spot>();
  const bands: Layout['bands'] = [];
  let y = TOP;
  const place = (id: ClassId, cy: number): void => {
    const stage = CLASSES[id].stage;
    spots.set(id, { choice: { kind: 'class', id }, stage, x: LEFT + (stage - 1) * COL, y: cy });
  };
  for (const s of [...specs, null]) {
    const cols = ([3, 4] as const).map((st) => all.filter((c) => CLASSES[c].stage === st && home.get(c) === s));
    const rows = Math.max(s ? 1 : 0, ...cols.map((c) => c.length));
    if (!rows) continue;
    const h = rows * ROW;
    if (s) place(s, y + h / 2);
    for (const c of cols) c.forEach((id, i) => place(id, y + (h / c.length) * (i + 0.5)));
    bands.push({ y, h, color: s ? CLASSES[s].color : '#777' });
    y += h + BAND_GAP;
  }
  const height = y - BAND_GAP + TOP;
  place(basic, height / 2);
  // Ascensions belong to the whole line: a short column in the middle. A stage with regular classes has none.
  const line = CLASSES[basic].line;
  for (const stage of [4, 5, 6] as const) {
    if (all.some((c) => CLASSES[c].stage === stage && !CLASSES[c].rare)) continue;
    const list = ASCENSIONS.filter((a) => a.line === line && a.stage === stage);
    list.forEach((a, i) => spots.set(a.id, { choice: { kind: 'ascension', id: a.id }, stage, x: LEFT + (stage - 1) * COL, y: height / 2 + (i - (list.length - 1) / 2) * (ROW + 16) }));
  }
  const out = { spots, bands, height };
  layouts.set(basic, out);
  return out;
}

/** The way of this character to `id`, or the shortest one from `basic` when it cannot get there. */
function wayTo(id: ClassId, own: ClassPath, basic: ClassId): ClassPath {
  const at = own.indexOf(id);
  if (at >= 0) return own.slice(0, at + 1);
  for (const start of [own, [basic]]) {
    if (!start.length) continue;
    const todo: ClassId[][] = [[start[start.length - 1]]];
    const seen = new Set<ClassId>();
    while (todo.length) {
      const p = todo.shift()!;
      const last = p[p.length - 1];
      if (last === id) return [...start.slice(0, -1), ...p];
      for (const n of NEXT_CLASSES[last]) if (!seen.has(n)) seen.add(n), todo.push([...p, n]);
    }
  }
  return pathTo(id);
}

const stageOf = (c: EvolveChoice): ClassStage => (c.kind === 'class' ? CLASSES[c.id].stage : ASCENSION[c.id].stage);

// ---------------------------------------------------------------- panel

type NodeState = 'done' | 'now' | 'next' | 'later' | 'closed';
const LEGEND: Partial<Record<NodeState, string>> = { now: 'Lớp của bạn', next: 'Bước kế tiếp', later: 'Đi tiếp sẽ tới', closed: 'Nhánh khác, chỉ xem' };

export interface ClassTreeDeps {
  getMe(): SelfState;
  send(msg: C2S): void;
  openAwaken(): void;
  /** Seconds since the own player last dealt or took damage (client estimate). */
  sinceCombat(): number;
}

export class ClassTreePanel extends Panel {
  private readonly tabs = el('div', { class: 'ctree-tabs' });
  private readonly wayEl = el('div', { class: 'ctree-way' });
  private readonly heads = el('div', { class: 'ctree-heads' });
  private readonly map = el('div', { class: 'ctree-map' });
  private readonly scroller = el('div', { class: 'ctree-scroll' }, [this.heads, this.map]);
  private readonly head = el('div', { class: 'ctree-detail-head' });
  private readonly detail = el('div', { class: 'ctree-detail-body' });
  private readonly foot = el('div', { class: 'ctree-foot' });
  private readonly confirm = el('div', { class: 'ctree-confirm hidden' });
  private readonly frame: HTMLElement;
  private basic: ClassId = BASIC_CLASSES[0];
  private selected = '';
  private stopOutfit: (() => void) | null = null;
  private sig = '';
  /** What the detail head shows (a new one resets the scroll). */
  private shown = '';
  private sentAt = -1e9;
  private ownStep: string | null = null;

  constructor(
    private readonly deps: ClassTreeDeps,
    onClose: () => void,
  ) {
    super('🌳 Cây lớp', 'panel-ctree', onClose);
    const back = el('button', { class: 'btn btn-small ctree-back', type: 'button', text: '← Cây lớp', onclick: () => this.frame.classList.remove('reading') });
    const legend = el('div', { class: 'ctree-legend' }, Object.entries(LEGEND).map(([s, text]) => el('span', {}, [el('i', { class: `lg-${s}` }), text])));
    this.frame = el('div', { class: 'ctree' }, [
      el('div', { class: 'ctree-left' }, [this.tabs, this.wayEl, this.scroller, legend]),
      el('div', { class: 'ctree-detail' }, [back, this.head, this.detail, this.foot]),
      this.confirm,
    ]);
    this.body.append(this.frame);
    this.dragToPan();
  }

  /** Opens on `focus`, the next step (of the stage of an evolution scroll), or the character's own place. */
  open(stage?: ClassStage, focus?: string): void {
    const me = this.deps.getMe();
    const own = me.line ?? [];
    const next = evolutionStatus(evolutionCtx(me)).filter((s) => !s.secret && (!stage || stageOf(s.choice) === stage));
    this.basic = own[0] ?? BASIC_CLASSES[0];
    this.selected = (next.find((s) => s.ok) ?? (stage ? next[0] : null))?.choice.id ?? me.asc?.[me.asc.length - 1] ?? own[own.length - 1] ?? this.basic;
    if (focus && (CLASSES[focus] || ASCENSION[focus])) {
      if (!own.length && CLASSES[focus]?.stage === 1) this.basic = focus;
      this.selected = focus;
    }
    this.ownStep = null;
    this.closeConfirm();
    this.frame.classList.toggle('reading', !!focus || (!!stage && next.length > 0));
    this.show();
    requestAnimationFrame(() => this.centre());
  }

  hide(): void {
    super.hide();
    this.stopOutfit?.();
    this.stopOutfit = null;
    this.shown = '';
    this.closeConfirm();
  }

  /** Scrolls the selected node into the middle. */
  private centre(): void {
    const s = layoutOf(this.basic).spots.get(this.selected);
    if (s) this.scroller.scrollTo({ left: s.x + NODE_W / 2 - this.scroller.clientWidth / 2, top: s.y + 38 - this.scroller.clientHeight / 2 });
  }

  private dragToPan(): void {
    const sc = this.scroller;
    sc.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      const x = e.clientX + sc.scrollLeft;
      const y = e.clientY + sc.scrollTop;
      const move = (m: PointerEvent): void => sc.scrollTo(x - m.clientX, y - m.clientY);
      const up = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    });
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.getMe();
    const v = evolutionCtx(me);
    const calm = this.deps.sinceCombat() >= CLASS_CHANGE_COMBAT_SEC;
    const next = new Map(evolutionStatus(v).map((s) => [s.choice.id, s]));
    const step = [...v.line, ...v.asc].join();
    if (this.ownStep !== null && step !== this.ownStep) {
      // A step was just taken: show it.
      this.closeConfirm();
      this.sentAt = -1e9;
      this.basic = v.line[0] ?? this.basic;
      this.selected = v.asc[v.asc.length - 1] ?? v.line[v.line.length - 1] ?? this.basic;
      requestAnimationFrame(() => this.centre());
    }
    this.ownStep = step;
    if (!layoutOf(this.basic).spots.has(this.selected)) this.selected = this.basic;
    const picked = layoutOf(this.basic).spots.get(this.selected)!.choice;
    const sending = performance.now() - this.sentAt < 2500;
    const have = [...next.values(), evolutionStatusOf(picked, v)].map((s) => s.needs.map((n) => n.have).join()).join('/');
    const sig = [this.basic, this.selected, step, v.level, v.rank, me.dead, me.awakenReady, calm, sending, JSON.stringify(me.skills), have].join('|');
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.renderTabs(v);
    this.renderMap(v, next);
    this.renderDetail(me, v, picked, next, calm, sending);
  }

  // ---------------------------------------------------------------- left: lines, own way, tree

  private renderTabs(v: EvolutionView): void {
    this.tabs.replaceChildren(
      ...BASIC_CLASSES.map((id) => {
        const c = CLASSES[id];
        const b = el('button', { class: `ctree-tab${id === this.basic ? ' on' : ''}`, type: 'button', onclick: () => this.pickLine(id) }, [
          el('span', { class: 'cd-ico', text: c.icon }),
          el('span', { text: c.name }),
          v.line[0] === id ? el('small', { text: 'của bạn' }) : null,
        ]);
        b.style.setProperty('--cls', c.color);
        return b;
      }),
    );
    const steps = ['🧍 Người sống sót', ...v.line.map((id) => `${CLASSES[id].icon} ${CLASSES[id].name}`), ...v.asc.map((id) => `${ASCENSION[id].icon} ${ASCENSION[id].title}`)];
    this.wayEl.replaceChildren(el('span', { class: 'muted', text: 'Đường của bạn:' }), ...steps.map((t, i) => el('span', { class: i === steps.length - 1 ? 'now' : '', text: t })));
  }

  private pickLine(id: ClassId): void {
    this.basic = id;
    const own = this.deps.getMe().line ?? [];
    this.selected = own[0] === id ? own[own.length - 1] : id;
    this.refresh(true);
    this.centre();
  }

  private stateOf(choice: EvolveChoice, v: EvolutionView, next: Map<string, EvolutionStatus>, ahead: Set<ClassId>): NodeState {
    const { id } = choice;
    if (id === (v.asc[v.asc.length - 1] ?? v.line[v.line.length - 1])) return 'now';
    if (v.line.includes(id) || v.asc.includes(id)) return 'done';
    if (next.has(id) || (!v.line.length && choice.kind === 'class' && CLASSES[id].stage === 1)) return 'next';
    if (choice.kind === 'class') return ahead.has(id) && stageOf(choice) > pathStage(v.line, v.asc) ? 'later' : 'closed';
    return (!v.line.length || pathLine(v.line) === ASCENSION[id].line) && stageOf(choice) > pathStage(v.line, v.asc) ? 'later' : 'closed';
  }

  private isSecret(choice: EvolveChoice, v: EvolutionView, state: NodeState): boolean {
    return choice.kind === 'class' && !!CLASSES[choice.id].hidden && state !== 'now' && state !== 'done' && (state === 'closed' || evolutionStatusOf(choice, v).secret);
  }

  private renderMap(v: EvolutionView, next: Map<string, EvolutionStatus>): void {
    const lay = layoutOf(this.basic);
    const ahead = reachable(v.line);
    const width = LEFT * 2 + COL * 5 + NODE_W;
    const states = new Map([...lay.spots].map(([id, s]) => [id, this.stateOf(s.choice, v, next, ahead)]));
    const own = [...v.line, ...v.asc];
    const way: readonly string[] = CLASSES[this.selected] ? wayTo(this.selected, v.line, this.basic) : [];
    const follows = (list: readonly string[], a: string, b: string): boolean => list.indexOf(b) > 0 && list[list.indexOf(b) - 1] === a;

    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(lay.height));
    const strong: SVGPathElement[] = [];
    const link = (from: string, to: string, color: string): void => {
      const a = lay.spots.get(from);
      const b = lay.spots.get(to);
      if (!a || !b) return;
      const kind = follows(own, from, to) ? 'taken' : follows(way, from, to) ? 'way' : states.get(from) === 'now' && states.get(to) === 'next' ? 'open' : 'far';
      const p = document.createElementNS(NS, 'path');
      const x1 = a.x + NODE_W;
      const mid = (x1 + b.x) / 2;
      p.setAttribute('d', `M${x1} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`);
      p.setAttribute('class', kind);
      p.style.stroke = color;
      if (kind === 'far') svg.append(p);
      else strong.push(p);
    };
    for (const [id, s] of lay.spots) {
      if (s.choice.kind === 'class') {
        // A class open to almost everyone is only linked from the own way.
        const from = CLASSES[id].from.filter((f) => lay.spots.has(f));
        for (const f of from.length > 6 ? from.filter((x) => own.includes(x) || way.includes(x)) : from) link(f, id, CLASSES[id].color);
      } else if (own.includes(id)) link(own[own.indexOf(id) - 1], id, '#e8c060');
      else if (next.has(id)) link(own[own.length - 1], id, '#e8c060');
    }
    svg.append(...strong);

    const nodes = [...lay.spots.values()].map((s) => {
      const { id } = s.choice;
      const state = states.get(id)!;
      const secret = this.isSecret(s.choice, v, state);
      const c = s.choice.kind === 'class' ? CLASSES[id] : null;
      const a = c ? null : ASCENSION[id];
      const ok = !secret && !!next.get(id)?.ok;
      const b = el(
        'button',
        {
          class: ['ctree-node', state, ok && 'ok', secret && 'secret', a && 'asc', c?.rare && 'rare', id === this.selected && 'sel'].filter(Boolean).join(' '),
          type: 'button',
          onclick: () => this.pick(id),
        },
        [el('span', { class: 'cd-ico', text: secret ? '❔' : (c?.icon ?? a!.icon) }), el('span', { class: 'ctree-node-name', text: secret ? '???' : (c?.name ?? a!.title) }), ok ? el('span', { class: 'ctree-ok', text: '✨' }) : null],
      );
      b.dataset.id = id;
      b.style.cssText = `left:${s.x}px;top:${s.y - NODE_H / 2}px;--cls:${c?.color ?? '#e8c060'}`;
      return b;
    });
    const lastCol = Math.max(...[...lay.spots.values()].filter((s) => s.choice.kind === 'class' && !CLASSES[s.choice.id].rare).map((s) => s.stage));
    const bands = lay.bands.map((b) => el('div', { class: 'ctree-band', style: `top:${b.y - 6}px;height:${b.h + 12}px;width:${lastCol * COL - 10}px;--cls:${b.color}` }));
    this.map.style.width = `${width}px`;
    this.map.style.height = `${lay.height}px`;
    this.map.replaceChildren(...bands, svg, ...nodes);
    const at = pathStage(v.line, v.asc);
    this.heads.style.width = `${width}px`;
    this.heads.replaceChildren(
      ...(Object.keys(STAGE_LEVEL).map(Number) as ClassStage[]).map((s) => {
        const h = el('div', { class: `ctree-head${s <= at ? ' on' : ''}` }, [el('b', { text: STAGE_NAMES[s] }), el('small', { text: `cấp ${STAGE_LEVEL[s]}` })]);
        h.style.left = `${LEFT + (s - 1) * COL}px`;
        return h;
      }),
    );
  }

  private pick(id: string): void {
    this.selected = id;
    this.frame.classList.add('reading');
    this.refresh(true);
  }

  // ---------------------------------------------------------------- right: detail, requirements, evolve

  private renderDetail(me: SelfState, v: EvolutionView, choice: EvolveChoice, next: Map<string, EvolutionStatus>, calm: boolean, sending: boolean): void {
    const state = this.stateOf(choice, v, next, reachable(v.line));
    const status = evolutionStatusOf(choice, v);
    const secret = this.isSecret(choice, v, state);
    const cls = choice.kind === 'class' ? CLASSES[choice.id] : null;
    const asc = cls ? null : ASCENSION[choice.id];
    const mine = !!asc && pathLine(v.line) === asc.line ? CLASSES[v.line[v.line.length - 1]] : null;
    const key = `${choice.id}|${secret}`;
    const top = key === this.shown ? this.detail.scrollTop : 0;

    if (key !== this.shown) {
      this.stopOutfit?.();
      this.stopOutfit = null;
      if (secret) this.head.replaceChildren(detailHead('❔', '???', 'Nhánh ẩn', cls!.stage, '#9a90a8'));
      else if (cls) {
        const o = outfit(cls.id, () => this.deps.getMe().look);
        this.stopOutfit = o.stop;
        this.head.replaceChildren(o.root, detailHead(cls.icon, cls.name, `${cls.en} · ${cls.role}`, cls.stage, cls.color));
      } else {
        const o = mine && outfit(mine.id, () => this.deps.getMe().look, asc!.id);
        this.stopOutfit = o ? o.stop : null;
        this.head.replaceChildren(...(o ? [o.root] : []), detailHead(asc!.icon, `${asc!.title}${mine ? ` ${mine.name}` : ''}`, asc!.name, asc!.stage, '#e8c060'));
      }
      this.shown = key;
    }

    const kids: (HTMLElement | null)[] = [];
    if (state === 'closed') kids.push(el('div', { class: 'cd-note', text: 'Nhân vật này không đi tới đây được, chỉ xem.' }));
    else if ((state === 'next' || state === 'later') && !(cls?.stage === 1)) {
      kids.push(
        el('section', { class: 'cd-sec' }, [
          el('h4', { text: state === 'next' ? 'Điều kiện' : 'Điều kiện khi tới lượt' }),
          secret ? el('p', { class: 'cd-lore', text: 'Hiện ra khi bạn đi gần tới nhánh này.' }) : needList(status.needs),
        ]),
      );
    }
    if (secret) kids.push(el('section', { class: 'cd-sec' }, [el('h4', { text: 'Lời đồn' }), el('p', { class: 'cd-lore', text: cls!.hint ?? 'Chưa ai kể về con đường này.' })]));
    else if (cls) kids.push(classDetail(cls.id, { path: wayTo(cls.id, v.line, this.basic), rank: v.rank, look: me.look, owned: me.skills }), this.leadsTo(cls.id));
    else kids.push(ascensionDetail(asc!, mine));
    this.detail.replaceChildren(...kids.filter((k): k is HTMLElement => !!k));
    this.detail.scrollTop = top;

    this.foot.replaceChildren();
    if (state === 'now') this.foot.append(el('div', { class: 'ctree-state now', text: '● Bạn đang ở đây' }));
    else if (state === 'done') this.foot.append(el('div', { class: 'ctree-state now', text: '✔ Đã đi qua, kỹ năng và nội tại vẫn còn' }));
    else if (state === 'next' && cls?.stage === 1) {
      this.foot.append(
        el('button', { class: 'btn btn-primary ctree-go', type: 'button', disabled: !me.awakenReady || me.dead, text: me.awakenReady ? '✨ Thức tỉnh' : `Thức tỉnh ở cấp ${STAGE_LEVEL[1]}`, onclick: () => this.deps.openAwaken() }),
      );
    } else if (state === 'next' && !secret) {
      this.foot.append(
        el('button', {
          class: 'btn btn-primary ctree-go',
          type: 'button',
          disabled: !status.ok || !calm || me.dead || sending,
          text: sending ? 'Đang tiến hóa…' : status.ok ? `✨ Tiến hóa: ${cls ? cls.name : asc!.title}` : `Còn thiếu ${status.needs.filter((n) => !n.ok).length} điều kiện`,
          onclick: () => this.openConfirm(choice, status),
        }),
      );
      if (status.ok && !calm) this.foot.append(el('div', { class: 'ctree-state bad', text: `Chờ ${CLASS_CHANGE_COMBAT_SEC} giây không chiến đấu` }));
    }
  }

  private leadsTo(id: ClassId): HTMLElement | null {
    const to = NEXT_CLASSES[id].filter((n) => layoutOf(this.basic).spots.has(n) && !CLASSES[n].hidden);
    if (!to.length) return null;
    return el('section', { class: 'cd-sec' }, [
      el('h4', { text: 'Đi tiếp thành' }),
      el('div', { class: 'cd-next' }, to.map((n) => {
        const b = el('button', { class: 'cd-next-btn', type: 'button', text: `${CLASSES[n].icon} ${CLASSES[n].name}`, onclick: () => (this.pick(n), this.centre()) });
        b.style.setProperty('--cls', CLASSES[n].color);
        return b;
      })),
    ]);
  }

  private closeConfirm(): void {
    this.confirm.classList.add('hidden');
  }

  private openConfirm(choice: EvolveChoice, status: EvolutionStatus): void {
    const v = evolutionCtx(this.deps.getMe());
    const cls = choice.kind === 'class' ? CLASSES[choice.id] : null;
    const asc = cls ? null : ASCENSION[choice.id];
    const others = nextChoices(v.line, v.asc).filter((c) => c.id !== choice.id && !CLASSES[c.id]?.hidden);
    const row = (icon: string, title: string, text: string): HTMLElement => el('div', { class: 'cf-row' }, [el('span', { class: 'cd-ico', text: icon }), el('div', {}, [el('b', { text: title }), el('div', { text })])]);
    const gain = cls
      ? [`nội tại ${cls.passive.name}`, cls.starts.length ? `kỹ năng ${cls.starts.map((s) => SKILLS[s].name).join(', ')}` : '', cls.upgrades?.length ? `${cls.upgrades.length} kỹ năng cũ mạnh hơn` : '', ...(cls.starter ?? []).map((i) => ITEMS[i].name)].filter(Boolean).join(', ')
      : asc!.desc.replace(/\.$/, '');
    const cost = (Object.entries(status.cost) as [ItemId, number][]).map(([i, n]) => `${num(n)} ${ITEMS[i].icon} ${ITEMS[i].name}`).join(', ');
    const to = cls ? cls.name : `${asc!.title} ${CLASSES[v.line[v.line.length - 1]].name}`;
    const go = el('button', {
      class: 'btn btn-primary cf-go',
      type: 'button',
      text: `✨ Tiến hóa thành ${to}`,
      onclick: () => {
        this.sentAt = performance.now();
        this.deps.send({ t: 'evolve', to: choice.id });
        this.closeConfirm();
        this.refresh(true);
        window.setTimeout(() => this.refresh(true), 2600);
      },
    });
    const box = el('div', { class: 'cf-box' }, [
      el('h3', { text: `${classTitle(v.line, v.asc)} → ${to}` }),
      row('⚠️', 'Không thể hoàn tác', others.length ? `Các nhánh khác của bước này đóng lại: ${others.map((c) => CLASSES[c.id]?.name ?? ASCENSION[c.id].title).join(', ')}.` : 'Không quay lại được lớp trước.'),
      row('🎁', 'Nhận', `${gain}.`),
      row('💸', 'Mất', `${cost || 'không mất gì'}. Thử thách lớp đếm lại từ đầu.`),
      row('🔒', 'Giữ nguyên', 'cấp, bậc lớp, thông thạo, điểm chỉ số, thiên phú, đồ và mọi kỹ năng đã học.'),
      el('div', { class: 'cf-actions' }, [el('button', { class: 'btn', type: 'button', text: 'Để xem lại', onclick: () => this.closeConfirm() }), go]),
    ]);
    box.style.setProperty('--cls', cls?.color ?? '#e8c060');
    this.confirm.replaceChildren(box);
    this.confirm.classList.remove('hidden');
  }
}
