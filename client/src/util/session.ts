/** Login session persisted in localStorage. */

const TOKEN_KEY = 'wso_token';
const USER_KEY = 'wso_user';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode): session just won't persist
  }
}

export function getToken(): string | null {
  return read(TOKEN_KEY);
}

export function getUsername(): string | null {
  return read(USER_KEY);
}

export function saveSession(token: string, username: string): void {
  write(TOKEN_KEY, token);
  write(USER_KEY, username);
}

/** Forget the token but keep the username to prefill the login form. */
export function clearToken(): void {
  write(TOKEN_KEY, null);
}

/** Full logout. */
export function clearSession(): void {
  write(TOKEN_KEY, null);
  write(USER_KEY, null);
}

export function readPref(key: string): string | null {
  return read(key);
}

export function writePref(key: string, value: string): void {
  write(key, value);
}
