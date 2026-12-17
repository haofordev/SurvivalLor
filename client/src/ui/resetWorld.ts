/**
 * "Reset thế giới" controls, shared by the in-game admin panel and the waiting room.
 * The button only works after typing RESET_WORLD_CONFIRM; the server checks it again.
 */
import { RESET_WORLD_CONFIRM } from '../../../shared/index';
import type { AdminCommand } from '../../../shared/index';
import { el } from '../util/dom';
import { toast } from './toast';

export interface ResetWorldTools {
  readonly root: HTMLElement;
  /** Empty the confirm box (e.g. when the panel closes). */
  clear(): void;
  focus(): void;
}

export function resetWorldTools(send: (cmd: AdminCommand) => void, onSent?: () => void): ResetWorldTools {
  const newMap = el('input', { type: 'checkbox', checked: true });
  const confirm = el('input', { type: 'text', placeholder: `Gõ ${RESET_WORLD_CONFIRM} để xác nhận`, maxLength: 16, autocomplete: 'off', spellcheck: false });
  const btn = el('button', { class: 'btn btn-danger', type: 'button', text: '🔄 Reset thế giới', disabled: true });
  const ok = () => confirm.value.trim() === RESET_WORLD_CONFIRM;
  const clear = () => {
    confirm.value = '';
    btn.disabled = true;
  };
  const doReset = () => {
    if (!ok()) return;
    send({ cmd: 'resetWorld', newMap: newMap.checked, confirm: confirm.value.trim() });
    clear();
    confirm.blur();
    toast('Đang reset thế giới… mọi người sẽ tự vào lại thế giới mới');
    onSent?.();
  };
  btn.addEventListener('click', doReset);
  confirm.addEventListener('input', () => (btn.disabled = !ok()));
  confirm.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keep game hotkeys out of the form
    if (e.key === 'Enter') {
      e.preventDefault();
      doReset();
    } else if (e.key === 'Escape') confirm.blur();
  });
  newMap.addEventListener('change', () => newMap.blur());

  const root = el('div', { class: 'reset-tools' }, [
    el('div', { class: 'section-title danger', text: '⚠ Reset thế giới' }),
    el('div', {
      class: 'hint',
      text:
        'Xóa toàn bộ thế giới hiện tại (cấp, đồ, nhà, thị trấn, chợ) và chơi lại từ ngày 1. Tài khoản, mật khẩu, biệt danh giữ nguyên. ' +
        'Mọi người bị ngắt khoảng 1 giây rồi tự vào thế giới mới. Bản sao thế giới cũ được cất trong data/backups.',
    }),
    el('label', { class: 'row check' }, [newMap, el('span', { text: 'Bản đồ mới (bỏ chọn để giữ bản đồ cũ)' })]),
    el('div', { class: 'row admin-reset' }, [confirm, btn]),
  ]);
  return { root, clear, focus: () => confirm.focus() };
}
