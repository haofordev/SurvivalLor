/** REST auth calls. */
import { isRegistrationMode, type AuthResponse, type LoginRequest, type RegisterRequest, type RegistrationMode } from '../../../shared/index';

async function postAuth(path: string, body: LoginRequest | RegisterRequest): Promise<AuthResponse> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ. Vui lòng thử lại sau.' };
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // not JSON (proxy error page etc.)
  }
  if (data && typeof data === 'object' && 'ok' in data) {
    const d = data as AuthResponse;
    if (d.ok && typeof d.token === 'string') return d;
    if (!d.ok) return { ok: false, error: typeof d.error === 'string' && d.error ? d.error : `Lỗi máy chủ (${res.status})`, ...(d.pending ? { pending: true } : {}) };
  }
  if (res.status >= 500 || res.status === 404) return { ok: false, error: 'Máy chủ chưa sẵn sàng. Vui lòng thử lại sau.' };
  return { ok: false, error: `Lỗi máy chủ (${res.status})` };
}

export function login(req: LoginRequest): Promise<AuthResponse> {
  return postAuth('/api/login', req);
}

export function register(req: RegisterRequest): Promise<AuthResponse> {
  return postAuth('/api/register', req);
}

/** GET /api/registration (agent T): how new accounts are made here; 'open' when the server cannot say. */
export async function registrationInfo(): Promise<RegistrationMode> {
  try {
    const res = await fetch('/api/registration', { cache: 'no-store' });
    const data = (await res.json()) as { mode?: unknown };
    return isRegistrationMode(data?.mode) ? data.mode : 'open';
  } catch {
    return 'open';
  }
}
