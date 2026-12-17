/** In-game admin panel. */
import { ITEMS, RESET_WORLD_CONFIRM, STACK_MAX } from '../../../shared/index';
import type { AdminCommand, ItemId, S2C } from '../../../shared/index';
import { el } from '../util/dom';
import { accountTools } from './accounts';
import { Panel } from './panel';
import { toast } from './toast';

type Status = Extract<S2C, { t: 'status' }>;

export class AdminPanel extends Panel {
  private readonly online = el('span');
  private readonly autoClose: HTMLInputElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly kickName: HTMLInputElement;
  private readonly giveName: HTMLInputElement;
  private readonly giveItem: HTMLSelectElement;
  private readonly giveQty: HTMLInputElement;
  private readonly dayInput: HTMLInputElement;
  private confirmTimer = 0;
  private resetConfirmInput: HTMLInputElement | null = null;

  constructor(
    private readonly send: (cmd: AdminCommand) => void,
    onClose: () => void,
  ) {
    super('⚙ Quản trị', 'panel-admin', onClose);

    this.autoClose = el('input', { type: 'checkbox' });
    this.autoClose.addEventListener('change', () => {
      this.send({ cmd: 'autoClose', value: this.autoClose.checked });
      this.autoClose.blur();
    });

    this.closeBtn = el('button', { class: 'btn btn-danger', text: '🔒 Đóng thế giới', onclick: () => this.onCloseWorld() });

    this.kickName = el('input', { type: 'text', placeholder: 'Tên người chơi', maxLength: 32, autocomplete: 'off' });
    const kick = () => {
      const name = this.kickName.value.trim();
      if (!name) return;
      this.send({ cmd: 'kick', name });
      this.kickName.value = '';
    };
    this.kickName.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        kick();
      } else if (e.key === 'Escape') {
        this.kickName.blur();
      }
    });

    this.giveName = el('input', { type: 'text', placeholder: 'Tên người chơi', maxLength: 32, autocomplete: 'off' });
    this.giveItem = el(
      'select',
      {},
      (Object.keys(ITEMS) as ItemId[]).map((id) => el('option', { value: id, text: `${ITEMS[id].icon} ${ITEMS[id].name}` })),
    );
    this.giveQty = el('input', { type: 'number', min: 1, max: STACK_MAX, value: 10, class: 'qty-input' });
    const give = () => {
      const name = this.giveName.value.trim();
      const qty = Math.floor(Number(this.giveQty.value));
      if (!name) {
        toast('Nhập tên người chơi', 'error');
        return;
      }
      if (!(qty >= 1 && qty <= STACK_MAX)) {
        toast(`Số lượng phải từ 1 đến ${STACK_MAX}`, 'error');
        return;
      }
      this.send({ cmd: 'give', name, item: this.giveItem.value as ItemId, qty });
    };
    for (const input of [this.giveName, this.giveQty, this.giveItem] as HTMLElement[]) {
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          give();
        } else if (e.key === 'Escape') input.blur();
      });
    }
    this.giveItem.addEventListener('change', () => this.giveItem.blur());

    this.dayInput = el('input', { type: 'number', min: 1, max: 999, value: 1, class: 'qty-input' });
    const setDay = () => {
      const day = Math.floor(Number(this.dayInput.value));
      if (!(day >= 1 && day <= 999)) {
        toast('Ngày phải từ 1 đến 999', 'error');
        return;
      }
      this.send({ cmd: 'setDay', day });
    };
    this.dayInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        setDay();
      } else if (e.key === 'Escape') this.dayInput.blur();
    });

    // Reset the world (danger zone): the button only works after typing RESET_WORLD_CONFIRM.
    const resetNewMap = el('input', { type: 'checkbox', checked: true });
    const resetConfirm = el('input', { type: 'text', placeholder: `Gõ ${RESET_WORLD_CONFIRM} để xác nhận`, maxLength: 16, autocomplete: 'off' });
    const resetBtn = el('button', { class: 'btn btn-danger', text: '🔄 Reset thế giới', disabled: true });
    const resetOk = () => resetConfirm.value.trim() === RESET_WORLD_CONFIRM;
    const doReset = () => {
      if (!resetOk()) return;
      this.send({ cmd: 'resetWorld', newMap: resetNewMap.checked, confirm: resetConfirm.value.trim() });
      resetConfirm.value = '';
      resetBtn.disabled = true;
      resetConfirm.blur();
      toast('Đang reset thế giới… mọi người sẽ tự vào lại thế giới mới');
    };
    resetBtn.addEventListener('click', doReset);
    resetConfirm.addEventListener('input', () => (resetBtn.disabled = !resetOk()));
    resetConfirm.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        doReset();
      } else if (e.key === 'Escape') resetConfirm.blur();
    });
    resetNewMap.addEventListener('change', () => resetNewMap.blur());
    this.resetConfirmInput = resetConfirm;

    this.body.append(
      el('div', { class: 'admin-grid' }, [
        el('span', { class: 'muted', text: 'Đang online' }),
        this.online,
      ]),
      el('label', { class: 'row check' }, [this.autoClose, el('span', { text: 'Tự đóng thế giới khi admin thoát' })]),
      el('div', { class: 'admin-actions' }, [
        el('button', { class: 'btn', text: '💾 Lưu ngay', onclick: () => this.send({ cmd: 'save' }) }),
        el('button', { class: 'btn', text: '☀️ Chuyển sang ngày', onclick: () => this.send({ cmd: 'setTime', value: 'day' }) }),
        el('button', { class: 'btn', text: '🌙 Chuyển sang đêm', onclick: () => this.send({ cmd: 'setTime', value: 'night' }) }),
        el('button', { class: 'btn btn-blood', text: '🩸 Gọi Đêm trăng máu', onclick: () => this.send({ cmd: 'bloodMoon' }) }),
        el('button', { class: 'btn btn-boss', text: '👹 Gọi boss', onclick: () => this.send({ cmd: 'spawnBoss' }) }),
        this.closeBtn,
      ]),
      el('div', { class: 'section-title', text: 'Đặt ngày (thử nghiệm)' }),
      el('div', { class: 'row admin-day' }, [
        el('span', { class: 'muted', text: 'Ngày' }),
        this.dayInput,
        el('button', { class: 'btn btn-small', text: '📅 Đặt ngày', onclick: setDay }),
      ]),
      el('div', { class: 'section-title', text: 'Kick người chơi' }),
      el('div', { class: 'row' }, [this.kickName, el('button', { class: 'btn btn-danger btn-small', text: 'Kick', onclick: kick })]),
      el('div', { class: 'section-title', text: 'Tặng vật phẩm' }),
      el('div', { class: 'row admin-give' }, [this.giveName, this.giveItem, this.giveQty, el('button', { class: 'btn btn-primary btn-small', text: '🎁 Tặng', onclick: give })]),
      accountTools((cmd) => this.send(cmd)),
      el('div', { class: 'section-title danger', text: '⚠ Reset thế giới' }),
      el('div', {
        class: 'hint',
        text:
          'Xóa toàn bộ thế giới hiện tại (cấp, đồ, nhà, thị trấn, chợ) và chơi lại từ ngày 1. Tài khoản, mật khẩu, biệt danh giữ nguyên. ' +
          'Mọi người bị ngắt khoảng 1 giây rồi tự vào thế giới mới. Bản sao thế giới cũ được cất trong data/backups.',
      }),
      el('label', { class: 'row check' }, [resetNewMap, el('span', { text: 'Bản đồ mới (bỏ chọn để giữ bản đồ cũ)' })]),
      el('div', { class: 'row admin-reset' }, [resetConfirm, resetBtn]),
    );
  }

  update(s: Status): void {
    this.online.textContent = `👥 ${s.online} người`;
    this.autoClose.checked = !!s.autoClose;
  }

  hide(): void {
    super.hide();
    this.resetConfirm();
    if (this.resetConfirmInput) this.resetConfirmInput.value = '';
  }

  /** Two-step confirm (no blocking window.confirm, the game keeps running). */
  private onCloseWorld(): void {
    if (this.closeBtn.classList.contains('confirm')) {
      this.resetConfirm();
      this.send({ cmd: 'close' });
      return;
    }
    this.closeBtn.classList.add('confirm');
    this.closeBtn.textContent = '⚠ Bấm lần nữa để xác nhận đóng';
    this.confirmTimer = window.setTimeout(() => this.resetConfirm(), 4000);
  }

  private resetConfirm(): void {
    window.clearTimeout(this.confirmTimer);
    this.closeBtn.classList.remove('confirm');
    this.closeBtn.textContent = '🔒 Đóng thế giới';
  }
}
