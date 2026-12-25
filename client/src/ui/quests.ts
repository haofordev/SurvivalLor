/**
 * Quest log (📜 Nhiệm vụ, key L; atlas 2026-12-18): the main story goal on top, then the side quests (QuestView,
 * S2C quests) by state: ready to turn in, active, offers seen at NPCs, done. Each shows the giver, the target, progress,
 * rewards, a 📍 button (big map centered on the target or, when ready, on the giver) and Bỏ (abandon, two clicks).
 */
import { BLUEPRINTS, FACTIONS, ITEMS, QUEST_MAX_ACTIVE, STORY } from '../../../shared/index';
import type { FactionId, ItemId, QuestView, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';

export interface QuestLogDeps {
  me(): SelfState;
  quests(): QuestView[];
  /** Map position of a quest (target, or the giver when ready); null when unknown. */
  markPos(q: QuestView): { x: number; y: number } | null;
  showOnMap(x: number, y: number): void;
  abandon(id: string): void;
}

/** "⭐ 120 XP · 🟡 40 xu · 🌳 Gỗ ×10 · 📘 Cần câu · 🗺️ 1 địa điểm". */
export function questRewardText(q: Pick<QuestView, 'reward' | 'rep' | 'faction'>): string {
  const r = q.reward;
  const parts: string[] = [];
  if (r.xp) parts.push(`⭐ ${r.xp} XP`);
  if (r.coins) parts.push(`🟡 ${r.coins} xu`);
  for (const [id, n] of Object.entries(r.items ?? {}) as [ItemId, number][]) {
    const d = ITEMS[id];
    if (d) parts.push(`${d.icon} ${d.name} ×${n}`);
  }
  for (const b of r.blueprints ?? []) parts.push(`📘 ${BLUEPRINTS[b]?.name ?? b}`);
  if (r.reveal?.length) parts.push(`🗺️ ${r.reveal.length} địa điểm trên bản đồ`);
  const rep = repText(q.rep ?? (q.faction ? { [q.faction]: 25 } : {}));
  if (rep) parts.push(`danh tiếng ${rep}`);
  return parts.join(' · ');
}

/** "👑 Vương Quốc +25, 🩸 Lãnh Địa −30". */
export function repText(rep: Partial<Record<FactionId, number>>): string {
  return (Object.entries(rep) as [FactionId, number][]).map(([f, n]) => `${FACTIONS[f].icon} ${FACTIONS[f].name} ${n > 0 ? '+' : '−'}${Math.abs(n)}`).join(', ');
}

/** NPC ids it is turned in to, and their names. */
export const turnInIds = (q: QuestView): string[] => q.turnIn?.map((t) => t.npc) ?? [q.giver];
export const turnInName = (q: QuestView): string => q.turnIn?.map((t) => t.name).join(' hoặc ') ?? q.giverName;

/** Live progress: SelfState.quests is fresher than the QuestView list. */
export function questProgress(q: QuestView, me: SelfState): { progress: number; ready: boolean } {
  const live = me.quests?.find((x) => x.id === q.id);
  return live ? { progress: live.progress, ready: live.ready || q.status === 'ready' } : { progress: q.progress, ready: q.status === 'ready' };
}

export function questGoalText(q: QuestView): string {
  const t = q.targetName ? ` ${q.targetName}` : '';
  switch (q.kind) {
    case 'clear_lair':
      return `☠️ Phá ổ quái${t}`;
    case 'kill':
      return `⚔ Hạ ${q.count} ${q.mob ?? 'quái'}${q.targetName ? ` quanh ${q.targetName}` : ''}`;
    case 'bring':
      return `📦 Mang ${q.count} ${q.item ? `${ITEMS[q.item]?.icon ?? ''} ${ITEMS[q.item]?.name ?? q.item}` : 'vật phẩm'} về`;
    case 'visit':
      return `🧭 Đến${t}`;
    case 'repair_bridge':
      return `🌉 Sửa${t || ' cây cầu'}`;
    case 'read_note':
      return `📜 Đọc ghi chép${t}`;
    case 'deliver':
      return `✉️ Trao tận tay${q.turnIn?.[0] ? ` ${q.turnIn[0].name}` : ''}`;
    case 'repair':
      return `🔨 Mang ${q.count} ${q.item ? `${ITEMS[q.item]?.icon ?? ''} ${ITEMS[q.item]?.name ?? q.item}` : 'vật liệu'} tới sửa${t}`;
  }
  return q.text;
}

export class QuestLogPanel extends Panel {
  private readonly content = el('div', { class: 'quest-log' });
  private sig = '';
  private confirmId: string | null = null;
  private confirmTimer = 0;

  constructor(
    private readonly deps: QuestLogDeps,
    onClose: () => void,
  ) {
    super('📜 Nhiệm vụ', 'panel-quests', onClose);
    this.body.append(this.content);
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const me = this.deps.me();
    const list = this.deps.quests();
    const sig = `${me.goal}|${JSON.stringify(me.quests ?? [])}|${list.map((q) => `${q.id}${q.status}${q.progress}`).join(',')}|${this.confirmId}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.content.replaceChildren(...this.render(me, list));
  }

  private render(me: SelfState, list: QuestView[]): HTMLElement[] {
    const out: HTMLElement[] = [];
    // Main story.
    const g = typeof me.goal === 'number' ? me.goal : -1;
    const cur = g >= 0 && g < STORY.length ? STORY[g] : null;
    out.push(
      el('div', { class: 'quest-main' }, [
        el('div', { class: 'quest-main-label', text: '⭐ Cốt truyện' }),
        cur
          ? el('div', {}, [el('div', { class: 'quest-title', text: `${g + 1}/${STORY.length} · ${cur.title}` }), el('div', { class: 'muted', text: cur.hint })])
          : el('div', { class: 'quest-title', text: g >= STORY.length ? '🏆 Đã đi hết cốt truyện hiện có' : '—' }),
      ]),
    );
    const byState = (s: QuestView['status']) => list.filter((q) => (s === 'ready' ? q.status === 'ready' || (q.status === 'active' && questProgress(q, me).ready) : s === 'active' ? q.status === 'active' && !questProgress(q, me).ready : q.status === s));
    const ready = byState('ready');
    const active = byState('active');
    const offers = byState('offer');
    const done = byState('done');
    out.push(el('div', { class: 'quest-count muted', text: `Đang làm ${(me.quests ?? []).filter((q) => !q.free).length}/${QUEST_MAX_ACTIVE} nhiệm vụ phụ` }));
    if (!ready.length && !active.length && !offers.length) {
      out.push(el('div', { class: 'quest-empty muted', text: 'Chưa có nhiệm vụ phụ. Tìm người có dấu ❗ trên đầu ở làng, trại, thị trấn và bấm [[interact]] để nói chuyện.' }));
    }
    if (ready.length) out.push(el('div', { class: 'quest-sec', text: '❓ Xong, về trả nhiệm vụ' }), ...ready.map((q) => this.card(q, me, 'ready')));
    if (active.length) out.push(el('div', { class: 'quest-sec', text: '⏳ Đang làm' }), ...active.map((q) => this.card(q, me, 'active')));
    if (offers.length) out.push(el('div', { class: 'quest-sec', text: '❗ Có thể nhận (gặp người giao)' }), ...offers.map((q) => this.card(q, me, 'offer')));
    if (done.length) {
      const det = el('details', { class: 'quest-done' }, [el('summary', { text: `✔ Đã xong (${done.length})` }), ...done.map((q) => el('div', { class: 'quest-done-row', text: `${q.story ? '📻' : '✔'} ${q.title} · ${q.giverName}` }))]);
      out.push(det);
    }
    return out;
  }

  private card(q: QuestView, me: SelfState, state: 'ready' | 'active' | 'offer'): HTMLElement {
    const pr = questProgress(q, me);
    const need = Math.max(1, q.count);
    const have = Math.min(need, pr.progress);
    const fill = el('div', { class: 'quest-fill' });
    fill.style.width = `${(state === 'ready' ? 1 : have / need) * 100}%`;
    const pos = this.deps.markPos({ ...q, status: state === 'ready' ? 'ready' : q.status });
    const btns: HTMLElement[] = [];
    if (pos) btns.push(el('button', { class: 'btn btn-small', text: '📍 Bản đồ', title: state === 'ready' ? 'Chỗ người nhận' : 'Chỗ mục tiêu', onclick: () => this.deps.showOnMap(pos.x, pos.y) }));
    if (state !== 'offer') {
      const confirming = this.confirmId === q.id;
      btns.push(
        el('button', {
          class: `btn btn-small btn-ghost${confirming ? ' confirm' : ''}`,
          text: confirming ? '⚠ Bấm lần nữa để bỏ' : 'Bỏ',
          title: 'Bỏ nhiệm vụ (mất tiến độ)',
          onclick: () => this.abandonClick(q.id),
        }),
      );
    }
    return el('div', { class: `quest-card q-${state}${q.story ? ' story' : ''}` }, [
      el('div', { class: 'quest-head' }, [el('span', { class: 'quest-title', text: `${q.story ? '📻 ' : q.saga ? '✨ ' : q.sides ? '⚖️ ' : ''}${q.title}` }), el('span', { class: 'quest-giver muted', text: `· ${q.saga ? `${q.saga} · ` : ''}${q.sides ? turnInName(q) : q.giverName}` })]),
      el('div', { class: 'quest-goal', text: questGoalText(q) }),
      q.text ? el('div', { class: 'quest-text muted', text: q.text }) : null,
      ...(q.sides ?? []).map((o) => el('div', { class: 'quest-side muted', text: `${FACTIONS[o.faction].icon} ${q.turnIn?.find((t) => t.npc === o.npc)?.name ?? FACTIONS[o.faction].name}: “${o.text}” (${repText(o.rep)})` })),
      state === 'offer' ? null : el('div', { class: 'quest-prog' }, [fill, el('span', { text: state === 'ready' ? `✔ Xong · gặp ${turnInName(q)}` : `${have}/${need}` })]),
      el('div', { class: 'quest-reward', text: `Thưởng: ${questRewardText(q) || '—'}` }),
      btns.length ? el('div', { class: 'quest-btns' }, btns) : null,
    ]);
  }

  private abandonClick(id: string): void {
    if (this.confirmId === id) {
      window.clearTimeout(this.confirmTimer);
      this.confirmId = null;
      this.deps.abandon(id);
    } else {
      this.confirmId = id;
      window.clearTimeout(this.confirmTimer);
      this.confirmTimer = window.setTimeout(() => {
        this.confirmId = null;
        this.refresh(true);
      }, 4000);
    }
    this.refresh(true);
  }
}
