/**
 * Admin registration controls (agent T, 2026-12-18; shared/lifecycle.ts): registration mode, invite codes
 * ("🎟️ Mã mời": create, list, copy, revoke) and accounts waiting for approval (Duyệt / Từ chối).
 * Data comes from S2C adminAccounts (AdminPanel.showAccounts); every change is an AdminCommand.
 */
import './lifecycle.css';
import { INVITE_MAX_DAYS, INVITE_MAX_USES, REGISTRATION_LABELS, REGISTRATION_MODES } from '../../../shared/index';
import type { AdminCommand, InviteView, PendingAccountView, RegistrationMode } from '../../../shared/index';
import { copyText, el } from '../util/dom';
import { toast } from './toast';

function numInput(value: number, min: number, max: number, title: string): HTMLInputElement {
  const i = el('input', { type: 'number', min, max, value, class: 'qty-input', title });
  i.addEventListener('keydown', (e) => e.stopPropagation());
  return i;
}

export class RegistrationTools {
  readonly root: HTMLElement;
  private readonly mode: HTMLSelectElement;
  private readonly invites = el('div', { class: 'reg-list' });
  private readonly pending = el('div', { class: 'reg-list' });

  constructor(private readonly send: (cmd: AdminCommand) => void) {
    this.mode = el(
      'select',
      {},
      REGISTRATION_MODES.map((m) => el('option', { value: m, text: REGISTRATION_LABELS[m] })),
    );
    this.mode.addEventListener('change', () => {
      this.send({ cmd: 'registrationMode', mode: this.mode.value as RegistrationMode });
      this.mode.blur();
    });
    const uses = numInput(1, 1, INVITE_MAX_USES, 'Số người dùng được mã này');
    const days = numInput(7, 0, INVITE_MAX_DAYS, 'Hết hạn sau số ngày (0 = không hết hạn)');
    const create = () => {
      const maxUses = Math.floor(Number(uses.value));
      const d = Math.floor(Number(days.value));
      if (!(maxUses >= 1 && maxUses <= INVITE_MAX_USES)) return toast(`Lượt dùng từ 1 đến ${INVITE_MAX_USES}`, 'error');
      if (!(d >= 0 && d <= INVITE_MAX_DAYS)) return toast(`Số ngày từ 0 đến ${INVITE_MAX_DAYS}`, 'error');
      this.send({ cmd: 'inviteCreate', maxUses, days: d });
    };
    this.root = el('div', { class: 'reg-tools' }, [
      el('div', { class: 'section-title', text: '🎟️ Đăng ký và mã mời' }),
      el('div', { class: 'reg-row' }, [
        el('span', { class: 'muted', text: 'Đăng ký:' }),
        this.mode,
        el('button', { class: 'btn btn-small', text: '🔄', title: 'Tải lại', onclick: () => this.request() }),
      ]),
      el('div', { class: 'reg-row' }, [
        el('span', { class: 'muted', text: 'Mã mới:' }),
        uses,
        el('span', { class: 'muted', text: 'lượt,' }),
        days,
        el('span', { class: 'muted', text: 'ngày (0 = mãi)' }),
        el('button', { class: 'btn btn-primary btn-small', text: 'Tạo mã', onclick: create }),
      ]),
      this.invites,
      el('div', { class: 'section-title', text: '⏳ Chờ duyệt' }),
      this.pending,
    ]);
  }

  request(): void {
    this.send({ cmd: 'accounts' });
  }

  update(mode: RegistrationMode, invites: InviteView[], pending: PendingAccountView[]): void {
    this.mode.value = mode;
    this.invites.replaceChildren(
      ...(invites.length
        ? [...invites].reverse().map((c) => {
            const exp = c.expiresAt ? `hết hạn ${new Date(c.expiresAt).toLocaleDateString('vi-VN')}` : 'không hết hạn';
            return el('div', { class: `reg-item${c.dead ? ' dead' : ''}` }, [
              el('code', { text: c.code }),
              el('span', { class: 'muted', text: `${c.uses}/${c.maxUses} lượt · ${exp}${c.dead ? ' · hết dùng' : ''}` }),
              el('span', {}, [
                el('button', {
                  class: 'btn btn-small',
                  text: '📋',
                  title: 'Sao chép mã',
                  onclick: async () => toast((await copyText(c.code)) ? `Đã sao chép ${c.code}` : 'Không sao chép được'),
                }),
                el('button', { class: 'btn btn-small btn-danger', text: 'Thu hồi', onclick: () => this.send({ cmd: 'inviteRevoke', code: c.code }) }),
              ]),
            ]);
          })
        : [el('div', { class: 'muted', text: 'Chưa có mã mời' })]),
    );
    this.pending.replaceChildren(
      ...(pending.length
        ? pending.map((a) =>
            el('div', { class: 'reg-item' }, [
              el('span', {}, [el('b', { text: a.username }), a.nick ? el('span', { class: 'muted', text: ` (${a.nick})` }) : null]),
              el('span', { class: 'muted', text: new Date(a.createdAt).toLocaleString('vi-VN') }),
              el('span', {}, [
                el('button', { class: 'btn btn-small btn-primary', text: 'Duyệt', onclick: () => this.send({ cmd: 'accountApprove', username: a.username }) }),
                el('button', { class: 'btn btn-small btn-danger', text: 'Từ chối', onclick: () => this.send({ cmd: 'accountReject', username: a.username }) }),
              ]),
            ]),
          )
        : [el('div', { class: 'muted', text: 'Không có tài khoản nào chờ duyệt' })]),
    );
  }
}
