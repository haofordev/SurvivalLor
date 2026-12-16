/**
 * Admin account tools (no self-registration): create an account, change a nickname, reset a password.
 * Used in the in-game admin panel and on the waiting screen. Results come back as server toasts.
 */
import { PASSWORD_MIN, USERNAME_RE } from '../../../shared/index';
import type { AdminCommand } from '../../../shared/index';
import { copyText, el } from '../util/dom';
import { toast } from './toast';

const PASS_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomPassword(len = 8): string {
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => PASS_ALPHABET[b % PASS_ALPHABET.length]).join('');
}

function input(placeholder: string, maxLength: number, onEnter: () => void): HTMLInputElement {
  const i = el('input', { type: 'text', placeholder, maxLength, autocomplete: 'off', spellcheck: false });
  i.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keep game hotkeys out of the form
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnter();
    } else if (e.key === 'Escape') i.blur();
  });
  return i;
}

export function accountTools(send: (cmd: AdminCommand) => void): HTMLElement {
  // --- create
  const create = () => {
    const username = cUser.value.trim();
    const password = cPass.value;
    if (!USERNAME_RE.test(username)) return toast('Tên đăng nhập dài 3–16 ký tự: chữ không dấu, số, dấu _', 'error');
    if (password.length < PASSWORD_MIN) return toast(`Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự`, 'error');
    send({ cmd: 'createAccount', username, password, ...(cNick.value.trim() ? { nick: cNick.value } : {}) });
  };
  const cUser = input('Tên đăng nhập (vd: minh_anh)', 16, create);
  const cPass = input('Mật khẩu', 64, create);
  const cNick = input('Biệt danh (tùy chọn, có dấu được)', 20, create);
  cPass.value = randomPassword();

  // --- nickname
  const nick = () => {
    const name = nUser.value.trim();
    if (!name) return toast('Nhập tên đăng nhập', 'error');
    send({ cmd: 'setNick', name, nick: nNick.value });
  };
  const nUser = input('Tên đăng nhập', 16, nick);
  const nNick = input('Biệt danh mới (để trống = xóa)', 20, nick);

  // --- password reset
  const reset = () => {
    const name = rUser.value.trim();
    if (!name) return toast('Nhập tên đăng nhập', 'error');
    if (rPass.value.length < PASSWORD_MIN) return toast(`Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự`, 'error');
    send({ cmd: 'setPassword', name, password: rPass.value });
  };
  const rUser = input('Tên đăng nhập', 16, reset);
  const rPass = input('Mật khẩu mới', 64, reset);

  const copyCreds = async () => {
    const u = cUser.value.trim();
    if (!u) return;
    const text = `Tên đăng nhập: ${u}\nMật khẩu: ${cPass.value}\nVào: ${location.origin}`;
    toast((await copyText(text)) ? 'Đã sao chép thông tin đăng nhập' : 'Không sao chép được, hãy chép thủ công');
  };

  return el('div', { class: 'acct-tools' }, [
    el('div', { class: 'section-title', text: '👤 Tạo tài khoản' }),
    el('div', { class: 'acct-row' }, [cUser, cNick]),
    el('div', { class: 'acct-row' }, [
      cPass,
      el('button', { class: 'btn btn-small', type: 'button', title: 'Tạo mật khẩu ngẫu nhiên', text: '🎲', onclick: () => (cPass.value = randomPassword()) }),
      el('button', { class: 'btn btn-small', type: 'button', title: 'Sao chép tên + mật khẩu để gửi', text: '📋', onclick: () => void copyCreds() }),
      el('button', { class: 'btn btn-primary btn-small', type: 'button', text: 'Tạo', onclick: create }),
    ]),
    el('div', { class: 'section-title', text: '🏷 Đổi biệt danh' }),
    el('div', { class: 'acct-row' }, [nUser, nNick, el('button', { class: 'btn btn-small', type: 'button', text: 'Lưu', onclick: nick })]),
    el('div', { class: 'section-title', text: '🔑 Đặt lại mật khẩu' }),
    el('div', { class: 'acct-row' }, [
      rUser,
      rPass,
      el('button', { class: 'btn btn-small', type: 'button', text: '🎲', title: 'Mật khẩu ngẫu nhiên', onclick: () => (rPass.value = randomPassword()) }),
      el('button', { class: 'btn btn-small', type: 'button', text: 'Đặt', onclick: reset }),
    ]),
  ]);
}
