/**
 * NPC dialog (atlas 2026-12-18): S2C npcDialog → name, role icon, what they say, their quests for you (offer → Nhận,
 * active → progress, ready → Trả nhiệm vụ) and services (heal with cost, reveal with cost, shop → the shop panel,
 * smith → the crafting panel on its upgrade tab). No portraits. Re-rendered on every npcDialog the server sends.
 */
import { NPC_ROLES, QUEST_MAX_ACTIVE, countItem } from '../../../shared/index';
import type { QuestView, S2C, SelfState } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import { questGoalText, questProgress, questRewardText } from './quests';

export type NpcDialog = Extract<S2C, { t: 'npcDialog' }>;

export interface NpcDeps {
  me(): SelfState;
  accept(id: string): void;
  turnIn(id: string): void;
  service(npc: string, id: 'heal' | 'reveal' | 'shop' | 'smith'): void;
}

export class NpcPanel extends Panel {
  private readonly head = el('div', { class: 'npc-head' });
  private readonly say = el('div', { class: 'npc-say' });
  private readonly qList = el('div', { class: 'npc-quests' });
  private readonly sList = el('div', { class: 'npc-services' });
  private readonly title: HTMLElement | null;
  private dlg: NpcDialog | null = null;
  private sig = '';

  constructor(
    private readonly deps: NpcDeps,
    onClose: () => void,
  ) {
    super('💬 Trò chuyện', 'panel-npc', onClose);
    this.title = this.root.querySelector('.panel-title');
    this.body.append(this.head, this.say, this.qList, this.sList, el('div', { class: 'npc-foot' }, [el('button', { class: 'btn', text: 'Tạm biệt', onclick: onClose })]));
  }

  /** The NPC this dialog is for (null when closed). */
  get npcId(): string | null {
    return this.isOpen && this.dlg ? this.dlg.npc : null;
  }

  setDialog(d: NpcDialog): void {
    this.dlg = d;
    this.sig = '';
  }

  override refresh(force = false): void {
    if (!this.isOpen || !this.dlg) return;
    const d = this.dlg;
    const me = this.deps.me();
    const sig = `${JSON.stringify(d)}|${JSON.stringify(me.quests ?? [])}|${me.inv.map((s) => (s ? `${s.item}${s.qty}` : '')).join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const role = NPC_ROLES[d.role];
    if (this.title) this.title.textContent = `${role?.icon ?? '💬'} ${d.name}`;
    this.head.replaceChildren(el('span', { class: 'npc-role-ico', text: role?.icon ?? '🙂' }), el('div', {}, [el('div', { class: 'npc-name', text: d.name }), el('div', { class: 'muted', text: role?.name ?? '' })]));
    this.say.textContent = `“${d.text}”`;
    const coins = countItem(me.inv, 'coin');
    const activeN = (me.quests ?? []).length;
    this.qList.replaceChildren(...(d.quests.length ? [el('div', { class: 'npc-sec', text: '📜 Nhiệm vụ' }), ...d.quests.map((q) => this.questRow(q, me, activeN))] : []));
    const svc = d.services.map((s) => {
      const icon = s.id === 'heal' ? '⚕️' : s.id === 'reveal' ? '🧭' : s.id === 'shop' ? '💰' : '⚒️';
      const poor = s.cost !== undefined && coins < s.cost;
      return el('button', {
        class: `btn npc-svc${s.id === 'shop' || s.id === 'smith' ? '' : ' btn-primary'}`,
        disabled: poor,
        title: poor ? `Cần ${s.cost} xu (bạn có ${coins})` : '',
        onclick: () => this.deps.service(d.npc, s.id),
      }, [el('span', { text: `${icon} ${s.label}` }), s.cost !== undefined ? el('span', { class: 'npc-cost', text: `🟡 ${s.cost}` }) : null]);
    });
    this.sList.replaceChildren(...(svc.length ? [el('div', { class: 'npc-sec', text: '🤝 Dịch vụ' }), el('div', { class: 'npc-svc-row' }, svc)] : []));
  }

  private questRow(q: QuestView, me: SelfState, activeN: number): HTMLElement {
    const pr = questProgress(q, me);
    const ready = q.status === 'ready' || (q.status === 'active' && pr.ready);
    let action: HTMLElement | null = null;
    if (q.status === 'offer') {
      const full = activeN >= QUEST_MAX_ACTIVE;
      action = el('button', { class: 'btn btn-primary btn-small', text: '✔ Nhận', disabled: full, title: full ? `Đang làm tối đa ${QUEST_MAX_ACTIVE} nhiệm vụ` : '', onclick: () => this.deps.accept(q.id) });
    } else if (ready) {
      action = el('button', { class: 'btn btn-primary btn-small npc-turnin', text: '🎁 Trả nhiệm vụ', onclick: () => this.deps.turnIn(q.id) });
    }
    const need = Math.max(1, q.count);
    return el('div', { class: `npc-quest q-${ready ? 'ready' : q.status}` }, [
      el('div', { class: 'npc-quest-main' }, [
        el('div', { class: 'quest-title', text: `${q.status === 'offer' ? '❗' : ready ? '❓' : '⏳'} ${q.title}` }),
        el('div', { class: 'muted', text: q.text }),
        el('div', { class: 'quest-goal', text: `${questGoalText(q)}${q.status === 'active' && !ready ? ` · ${Math.min(need, pr.progress)}/${need}` : ''}` }),
        el('div', { class: 'quest-reward', text: `Thưởng: ${questRewardText(q) || '—'}` }),
      ]),
      action,
    ]);
  }
}
