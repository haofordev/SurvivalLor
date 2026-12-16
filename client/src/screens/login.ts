/** Login screen. There is no self-registration: the admin creates accounts in the ⚙ Admin panel. */
import { login } from '../net/api';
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

export class LoginScreen {
  readonly root: HTMLElement;
  private busy = false;
  private readonly user: HTMLInputElement;
  private readonly pass: HTMLInputElement;
  private readonly error: HTMLElement;
  private readonly submit: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private readonly opts: LoginOptions,
  ) {
    this.user = el('input', { type: 'text', autocomplete: 'username', maxLength: 32, value: opts.username ?? '', placeholder: 'vd: minh_anh' });
    this.pass = el('input', { type: 'password', autocomplete: 'current-password', maxLength: 128, placeholder: '••••••' });
    this.error = el('div', { class: 'form-error hidden' });
    this.submit = el('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Đăng nhập' });

    const form = el('form', { class: 'login-form', novalidate: true }, [
      el('label', { class: 'field' }, [el('span', { text: 'Tên đăng nhập' }), this.user]),
      el('label', { class: 'field' }, [el('span', { text: 'Mật khẩu' }), this.pass]),
      this.error,
      this.submit,
      el('p', { class: 'muted login-hint', text: 'Chưa có tài khoản? Nhờ admin tạo cho bạn.' }),
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.doSubmit();
    });

    this.root = el('div', { class: 'screen screen-login' }, [
      el('div', { class: 'card login-card' }, [
        el('div', { class: 'logo', text: '🌲' }),
        el('h1', { text: 'Wood Survival Online' }),
        el('p', { class: 'subtitle', text: 'Thu thập · Chế tạo · Xây dựng · Sống sót qua đêm' }),
        opts.message ? el('div', { class: 'notice-box', text: opts.message }) : null,
        form,
      ]),
    ]);
    parent.append(this.root);
    (this.user.value ? this.pass : this.user).focus();
  }

  destroy(): void {
    this.root.remove();
  }

  private showError(msg: string): void {
    this.error.textContent = msg;
    this.error.classList.toggle('hidden', !msg);
  }

  private async doSubmit(): Promise<void> {
    if (this.busy) return;
    const username = this.user.value.trim();
    const password = this.pass.value;
    if (!username) return this.showError('Vui lòng nhập tên đăng nhập');
    if (!password) return this.showError('Vui lòng nhập mật khẩu');
    this.busy = true;
    this.submit.disabled = true;
    this.submit.textContent = 'Đang xử lý…';
    this.showError('');
    const res = await login({ username, password });
    this.busy = false;
    this.submit.disabled = false;
    this.submit.textContent = 'Đăng nhập';
    if (res.ok) this.opts.onSuccess({ token: res.token, username: res.username, isAdmin: res.isAdmin });
    else this.showError(res.error);
  }
}
