/** Login screen with self-registration (since 2026-12-18 players create their own accounts). */
import { login, register } from '../net/api';
import { el } from '../util/dom';

export interface LoginResult {
  token: string;
  username: string;
  isAdmin: boolean;
}

export interface LoginOptions {
  /** Notice shown above the form (session expired, kicked…). */
  message?: string;
  username?: string;
  onSuccess(res: LoginResult): void;
}

type Mode = 'login' | 'register';

export class LoginScreen {
  readonly root: HTMLElement;
  private busy = false;
  private mode: Mode = 'login';
  private readonly user: HTMLInputElement;
  private readonly pass: HTMLInputElement;
  private readonly pass2: HTMLInputElement;
  private readonly nick: HTMLInputElement;
  private readonly registerFields: HTMLElement;
  private readonly error: HTMLElement;
  private readonly submit: HTMLButtonElement;
  private readonly tabLogin: HTMLButtonElement;
  private readonly tabRegister: HTMLButtonElement;
  private readonly hint: HTMLElement;

  constructor(
    parent: HTMLElement,
    private readonly opts: LoginOptions,
  ) {
    this.user = el('input', { type: 'text', autocomplete: 'username', maxLength: 32, value: opts.username ?? '', placeholder: 'vd: minh_anh' });
    this.pass = el('input', { type: 'password', autocomplete: 'current-password', maxLength: 128, placeholder: '••••••' });
    this.pass2 = el('input', { type: 'password', autocomplete: 'new-password', maxLength: 128, placeholder: '••••••' });
    this.nick = el('input', { type: 'text', maxLength: 20, placeholder: 'Tên hiện trên đầu nhân vật (không bắt buộc)' });
    this.error = el('div', { class: 'form-error hidden' });
    this.submit = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Đăng nhập' });
    this.tabLogin = el('button', { class: 'btn btn-small', type: 'button', text: 'Đăng nhập' });
    this.tabRegister = el('button', { class: 'btn btn-small', type: 'button', text: 'Tạo tài khoản' });
    this.tabLogin.addEventListener('click', () => this.setMode('login'));
    this.tabRegister.addEventListener('click', () => this.setMode('register'));
    this.hint = el('p', { class: 'muted login-hint' });

    this.registerFields = el('div', { class: 'register-fields hidden' }, [
      el('label', { class: 'field' }, [el('span', { text: 'Nhập lại mật khẩu' }), this.pass2]),
      el('label', { class: 'field' }, [el('span', { text: 'Biệt danh' }), this.nick]),
    ]);

    const form = el('form', { class: 'login-form', novalidate: true }, [
      el('div', { class: 'login-tabs', style: 'display:flex;gap:6px;justify-content:center;margin-bottom:8px' }, [this.tabLogin, this.tabRegister]),
      el('label', { class: 'field' }, [el('span', { text: 'Tên đăng nhập' }), this.user]),
      el('label', { class: 'field' }, [el('span', { text: 'Mật khẩu' }), this.pass]),
      this.registerFields,
      this.error,
      this.submit,
      this.hint,
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.doSubmit();
    });

    this.root = el('div', { class: 'screen screen-login' }, [
      el('div', { class: 'card login-card' }, [
        el('div', { class: 'logo', text: '🌲' }),
        el('h1', { text: 'Wood Survival Online' }),
        el('p', { class: 'subtitle', text: 'Thu thập · Chế tạo · Xây nhà · Sống sót qua đêm' }),
        opts.message ? el('div', { class: 'notice-box', text: opts.message }) : null,
        form,
      ]),
    ]);
    parent.append(this.root);
    this.setMode('login');
    (this.user.value ? this.pass : this.user).focus();
  }

  destroy(): void {
    this.root.remove();
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    const reg = mode === 'register';
    this.registerFields.classList.toggle('hidden', !reg);
    this.tabLogin.classList.toggle('btn-primary', !reg);
    this.tabRegister.classList.toggle('btn-primary', reg);
    this.pass.autocomplete = reg ? 'new-password' : 'current-password';
    this.submit.textContent = reg ? 'Tạo tài khoản và vào game' : 'Đăng nhập';
    this.hint.textContent = reg
      ? 'Tên đăng nhập 3–16 ký tự: chữ không dấu, số hoặc dấu _. Mật khẩu ít nhất 4 ký tự.'
      : 'Chưa có tài khoản? Bấm "Tạo tài khoản".';
    this.showError('');
  }

  private showError(msg: string): void {
    this.error.textContent = msg;
    this.error.classList.toggle('hidden', !msg);
  }

  private async doSubmit(): Promise<void> {
    if (this.busy) return;
    const reg = this.mode === 'register';
    const username = this.user.value.trim();
    const password = this.pass.value;
    if (!username) return this.showError('Vui lòng nhập tên đăng nhập');
    if (!password) return this.showError('Vui lòng nhập mật khẩu');
    if (reg && password !== this.pass2.value) return this.showError('Hai mật khẩu không khớp');
    this.busy = true;
    this.submit.disabled = true;
    const label = this.submit.textContent;
    this.submit.textContent = 'Đang xử lý…';
    this.showError('');
    const res = reg ? await register({ username, password, nick: this.nick.value.trim() || undefined }) : await login({ username, password });
    this.busy = false;
    this.submit.disabled = false;
    this.submit.textContent = label;
    if (res.ok) this.opts.onSuccess({ token: res.token, username: res.username, isAdmin: res.isAdmin });
    else this.showError(res.error);
  }
}
