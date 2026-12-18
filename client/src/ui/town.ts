/** Town (thành) panel: create / invites when townless; members, invite, kick, leave when in a town. */
import { TOWN_MAX_MEMBERS, TOWN_NAME_RE } from '../../../shared/index';
import type { C2S, TownInfo } from '../../../shared/index';
import { nameColor } from '../util/color';
import { el } from '../util/dom';
import { Panel } from './panel';
import { toast } from './toast';

export interface PendingInvite {
  id: string;
  name: string;
  from: string;
}

export interface TownDeps {
  username: string;
  getTown(): TownInfo | null;
  getInvites(): PendingInvite[];
  removeInvite(id: string): void;
  /** Character level (build mode 2026-12-18: founding a town needs TOWN_MIN_PLAYER_LEVEL). */
  playerLevel?(): number;
  /** Obsolete (cores have no levels any more); used only when playerLevel is missing. */
  ownCoreLevel?(): number;
  isOnline(name: string): boolean;
  send(msg: C2S): void;
}

/** Text input whose Enter / Esc keys stay out of the game handlers. */
function textInput(placeholder: string, maxLength: number, onEnter: () => void): HTMLInputElement {
  const input = el('input', { type: 'text', placeholder, maxLength, autocomplete: 'off' });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter();
    } else if (e.key === 'Escape') input.blur();
  });
  return input;
}

/** Character level needed to found a town (build mode: cores have no levels; the server checks the same). */
export const TOWN_MIN_PLAYER_LEVEL = 3;

export class TownPanel extends Panel {
  // no-town view
  private readonly noTown = el('div', { class: 'town-none' });
  private readonly createName: HTMLInputElement;
  private readonly createBtn: HTMLButtonElement;
  private readonly requirement = el('div', { class: 'town-req' });
  private readonly inviteList = el('div', { class: 'town-invites' });
  // town view
  private readonly inTown = el('div', { class: 'town-in' });
  private readonly header = el('div', { class: 'town-header' });
  private readonly members = el('div', { class: 'town-members' });
  private readonly mayorTools = el('div', { class: 'town-mayor' });
  private readonly inviteName: HTMLInputElement;
  private readonly leaveBtn: HTMLButtonElement;
  private sig = '';
  private confirmTimer = 0;

  constructor(
    private readonly deps: TownDeps,
    onClose: () => void,
  ) {
    super('🏘️ Thành', 'panel-town', onClose);

    const create = () => this.create();
    this.createName = textInput('Tên thành (3–20 ký tự)', 20, create);
    this.createBtn = el('button', { class: 'btn btn-primary', text: '🏗️ Lập thành', onclick: create });
    this.noTown.append(
      el('div', { class: 'town-intro', text: 'Bạn chưa thuộc thị trấn nào. Lập thị trấn để cùng xây trên đất riêng của nhau, mở kho, dùng chung bản đồ đã khám phá, chat kênh Thành và cùng giữ nhà khi quái đến.' }),
      el('div', { class: 'section-title', text: 'Lập thành mới' }),
      this.requirement,
      el('div', { class: 'row' }, [this.createName, this.createBtn]),
      el('div', { class: 'section-title', text: 'Lời mời' }),
      this.inviteList,
    );

    const invite = () => {
      const name = this.inviteName.value.trim();
      if (!name) return;
      this.deps.send({ t: 'townInvite', name });
      this.inviteName.value = '';
    };
    this.inviteName = textInput('Tên người chơi', 32, invite);
    this.mayorTools.append(
      el('div', { class: 'section-title', text: 'Mời thành viên' }),
      el('div', { class: 'row' }, [this.inviteName, el('button', { class: 'btn btn-primary btn-small', text: 'Mời', onclick: invite })]),
      el('div', { class: 'hint', text: 'Người được mời phải đang online và chưa thuộc thành nào.' }),
    );
    this.leaveBtn = el('button', { class: 'btn btn-danger btn-small', text: '🚪 Rời thành', onclick: () => this.onLeave() });
    this.inTown.append(this.header, el('div', { class: 'section-title', text: 'Thành viên' }), this.members, this.mayorTools, el('div', { class: 'town-footer' }, [this.leaveBtn]));

    this.body.append(this.noTown, this.inTown);
  }

  hide(): void {
    super.hide();
    this.resetConfirm();
  }

  refresh(force = false): void {
    if (!this.isOpen) return;
    const town = this.deps.getTown();
    const invites = this.deps.getInvites();
    const online = town ? town.members.map((m) => (this.deps.isOnline(m) ? 1 : 0)).join('') : '';
    const sig = `${JSON.stringify(town)}|${JSON.stringify(invites)}|${online}|${this.level()}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    this.noTown.classList.toggle('hidden', !!town);
    this.inTown.classList.toggle('hidden', !town);
    if (town) this.renderTown(town);
    else this.renderNoTown(invites);
  }

  private renderNoTown(invites: PendingInvite[]): void {
    const lvl = this.level();
    const ok = lvl >= TOWN_MIN_PLAYER_LEVEL;
    this.requirement.textContent = `${ok ? '✔' : '✘'} Yêu cầu: nhân vật cấp ≥ ${TOWN_MIN_PLAYER_LEVEL} (hiện tại: cấp ${lvl})`;
    this.requirement.className = `town-req ${ok ? 'ok' : 'bad'}`;
    this.createBtn.disabled = !ok;
    this.inviteList.replaceChildren(
      ...(invites.length
        ? invites.map((inv) =>
            el('div', { class: 'town-invite' }, [
              el('div', {}, [el('b', { text: inv.from }), ' mời bạn vào thành ', el('b', { text: inv.name })]),
              el('div', { class: 'row' }, [
                el('button', {
                  class: 'btn btn-primary btn-small',
                  text: 'Đồng ý',
                  onclick: () => {
                    this.deps.send({ t: 'townAccept', id: inv.id });
                    this.deps.removeInvite(inv.id);
                    this.refresh(true);
                  },
                }),
                el('button', {
                  class: 'btn btn-small',
                  text: 'Từ chối',
                  onclick: () => {
                    this.deps.send({ t: 'townDecline', id: inv.id });
                    this.deps.removeInvite(inv.id);
                    this.refresh(true);
                  },
                }),
              ]),
            ]),
          )
        : [el('div', { class: 'muted', text: 'Chưa có lời mời nào.' })]),
    );
  }

  private renderTown(town: TownInfo): void {
    const me = this.deps.username;
    const isMayor = town.mayor === me;
    this.header.replaceChildren(
      el('div', { class: 'town-name', text: `🏘️ ${town.name}` }),
      el('div', { class: 'town-meta' }, [
        el('span', {}, ['Thị trưởng: ', el('b', { text: `👑 ${town.mayor}` })]),
        el('span', { text: `Thành viên: ${town.members.length}/${TOWN_MAX_MEMBERS}` }),
      ]),
    );
    const sorted = [...town.members].sort((a, b) => (a === town.mayor ? -1 : b === town.mayor ? 1 : a.localeCompare(b)));
    this.members.replaceChildren(
      ...sorted.map((name) => {
        const online = name === me || this.deps.isOnline(name);
        const nameEl = el('span', { class: 'member-name', text: name });
        nameEl.style.color = nameColor(name);
        return el('div', { class: 'town-member' }, [
          el('span', { class: `online-dot${online ? ' on' : ''}`, title: online ? 'Đang ở gần / online' : 'Không thấy gần đây' }),
          name === town.mayor ? el('span', { text: '👑' }) : null,
          nameEl,
          name === me ? el('span', { class: 'muted', text: '(bạn)' }) : null,
          el('span', { class: 'spacer' }),
          isMayor && name !== me
            ? el('button', { class: 'btn btn-danger btn-small', text: 'Kick', onclick: () => this.deps.send({ t: 'townKick', name }) })
            : null,
        ]);
      }),
    );
    this.mayorTools.classList.toggle('hidden', !isMayor);
  }

  private level(): number {
    return this.deps.playerLevel?.() ?? this.deps.ownCoreLevel?.() ?? 0;
  }

  private create(): void {
    const name = this.createName.value.trim();
    if (!TOWN_NAME_RE.test(name)) {
      toast('Tên thành dài 3–20 ký tự, chỉ gồm chữ, số và khoảng trắng', 'error');
      return;
    }
    if (this.level() < TOWN_MIN_PLAYER_LEVEL) {
      toast(`Cần nhân vật cấp ${TOWN_MIN_PLAYER_LEVEL} để lập thị trấn`, 'error');
      return;
    }
    this.deps.send({ t: 'townCreate', name });
    this.createName.value = '';
  }

  private onLeave(): void {
    if (this.leaveBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.deps.send({ t: 'townLeave' });
      return;
    }
    this.leaveBtn.classList.add('confirm');
    this.leaveBtn.textContent = '⚠ Bấm lần nữa để rời thành';
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.leaveBtn.classList.remove('confirm');
    this.leaveBtn.textContent = '🚪 Rời thành';
  }
}
