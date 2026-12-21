/**
 * NPC dialog (atlas 2026-12-18): S2C npcDialog → name, role icon, what they say, their quests for you (offer → Nhận,
 * active → progress, ready → Trả nhiệm vụ) and services (heal with cost, reveal with cost, shop → the shop panel,
 * smith → the crafting panel on its upgrade tab). No portraits. Re-rendered on every npcDialog the server sends.
 */
import { ITEMS, NPC_HELP_ITEMS, NPC_ROLES, NPC_STATES, QUEST_MAX_ACTIVE, countItem } from '../../../shared/index';
import type { NpcAct, NpcLive, QuestView, S2C, SelfState } from '../../../shared/index';
import { helpItem } from '../game/npcs';
import { el } from '../util/dom';
import { Panel } from './panel';
import { questGoalText, questProgress, questRewardText } from './quests';

export type NpcDialog = Extract<S2C, { t: 'npcDialog' }>;

export interface NpcDeps {
  me(): SelfState;
  /** Live hp / activity (null = not in view). */
  live(id: string): NpcLive | null;
  /** C2S npcHelp: treat the wound with an item from the bag. */
  help(id: string): void;
  accept(id: string): void;
  turnIn(id: string): void;
  service(npc: string, id: 'heal' | 'reveal' | 'shop' | 'smith'): void;
}

const ACT_TEXT: Partial<Record<NpcAct, string>> = {
  hammer: 'Đang gõ búa', farm: 'Đang làm ruộng', carry: 'Đang khuân đồ', sit: 'Đang ngồi nghỉ', sleep: 'Đang ngủ', cast: 'Đang cứu chữa', attack: 'Đang chiến đấu', shoot: 'Đang bắn cung',
};
/** What the NPC is doing, in words ('TRADE' = with you). */
function activityText(l: NpcLive): string {
  if (l.act === 'sit' && (l.st === 'ALERT' || l.st === 'FLEE')) return 'Đang trú ẩn';
  return (l.act && ACT_TEXT[l.act]) || NPC_STATES[l.st]?.name || '';
}

export class NpcPanel extends Panel {
  private readonly head = el('div', { class: 'npc-head' });
  private readonly vital = el('div', { class: 'npc-vital' });
  private vitalSig = '';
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
    this.refreshVital(d.npc, me, force);
    const sig = `${JSON.stringify(d)}|${JSON.stringify(me.quests ?? [])}|${me.inv.map((s) => (s ? `${s.item}${s.qty}` : '')).join(',')}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const role = NPC_ROLES[d.role];
    if (this.title) this.title.textContent = `${role?.icon ?? '💬'} ${d.name}`;
    this.head.replaceChildren(el('span', { class: 'npc-role-ico', text: role?.icon ?? '🙂' }), el('div', {}, [el('div', { class: 'npc-name', text: d.name }), el('div', { class: 'muted', text: role?.name ?? '' }), this.vital]));
    this.say.textContent = `“${d.text}”`;
    const coins = countItem(me.inv, 'coin');
    const activeN = (me.quests ?? []).length;
    this.qList.replaceChildren(...(d.quests.length ? [el('div', { class: 'npc-sec', text: '📜 Nhiệm vụ' }), ...d.quests.map((q) => this.questRow(q, me, activeN))] : []));
    const svc = d.services.map((s) => {
      // The server's label brings its own icon.
      const label = s.id === 'smith' ? '⚒️ Sửa đồ, rèn thuê, nâng cấp' : s.label;
      if (s.closed) return el('button', { class: 'btn npc-svc', disabled: true, title: s.closed }, [el('span', { text: label }), el('span', { class: 'npc-closed', text: s.closed })]);
      const poor = s.cost !== undefined && coins < s.cost;
      return el('button', {
        class: `btn npc-svc${s.id === 'shop' || s.id === 'smith' ? '' : ' btn-primary'}`,
        disabled: poor,
        title: poor ? `Cần ${s.cost} xu (bạn có ${coins})` : '',
        onclick: () => this.deps.service(d.npc, s.id),
      }, [el('span', { text: label }), s.cost !== undefined ? el('span', { class: 'npc-cost', text: `🟡 ${s.cost}` }) : null]);
    });
    this.sList.replaceChildren(...(svc.length ? [el('div', { class: 'npc-sec', text: '🤝 Dịch vụ' }), el('div', { class: 'npc-svc-row' }, svc)] : []));
  }

  /** hp bar, current activity, and the first-aid button while the NPC is hurt. */
  private refreshVital(id: string, me: SelfState, force: boolean): void {
    const l = this.deps.live(id);
    const it = helpItem(me.inv);
    const pct = l ? Math.max(0, Math.min(100, Math.round((l.hp / Math.max(1, l.maxHp)) * 100))) : 100;
    const sig = l ? `${pct}|${activityText(l)}|${it?.item}` : '';
    if (!force && sig === this.vitalSig) return;
    this.vitalSig = sig;
    if (!l) {
      this.vital.replaceChildren();
      return;
    }
    const fill = el('div', {});
    fill.style.width = `${pct}%`;
    const kids: HTMLElement[] = [el('div', { class: `npc-hp${pct < 50 ? ' low' : ''}`, title: `Máu ${Math.ceil(l.hp)}/${l.maxHp}` }, [fill]), el('span', { class: 'muted', text: `❤️ ${Math.ceil(l.hp)}/${l.maxHp} · ${activityText(l)}` })];
    if (pct < 100) {
      const first = ITEMS[NPC_HELP_ITEMS[0].item];
      kids.push(el('button', {
        class: 'btn btn-small npc-help',
        disabled: !it,
        text: it ? `Băng bó · ${ITEMS[it.item].icon} ${ITEMS[it.item].name}` : `Cần ${first.icon} ${first.name}`,
        onclick: () => this.deps.help(id),
      }));
    }
    this.vital.replaceChildren(...kids);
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
