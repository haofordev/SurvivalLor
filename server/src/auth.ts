/**
 * Accounts (accounts.json) and session tokens.
 * Passwords: scrypt with a random salt per account. Tokens live in memory only,
 * so a restart invalidates them (the client then gets close code 4001 and logs in again).
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fsp from 'node:fs/promises';
import { NICK_RE, normalizeNick, PASSWORD_MIN, USERNAME_RE } from '../../shared/index';
import { PASSWORD_ALPHABET, randomString } from './config';
import { readJsonSync, writeFileAtomic } from './store';

export interface Account {
  /** Display name, original casing. The map key is its lower-case form. */
  username: string;
  salt: string; // hex
  hash: string; // hex
  isAdmin: boolean;
  createdAt: string;
  /** Nickname (biệt danh) shown in game instead of the username. */
  nick?: string;
}

/** What other players see: the nickname if set, else the username. */
export function displayName(a: Account): string {
  return a.nick || a.username;
}

/** Normalizes a nickname: '' = clear. Returns an error message if invalid. */
export function checkNick(raw: string): { ok: true; nick: string } | { ok: false; error: string } {
  const nick = normalizeNick(raw);
  if (nick && !NICK_RE.test(nick)) return { ok: false, error: 'Biệt danh dài 1–20 ký tự, gồm chữ (có dấu), số, khoảng trắng' };
  return { ok: true, nick };
}

interface AccountsFile {
  version: number;
  users: Record<string, Account>;
}

export const ADMIN_NAME = 'admin';
const KEY_LEN = 64;

function hashPassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LEN, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export type RegisterResult = { ok: true; account: Account } | { ok: false; error: string };

function passwordError(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Mật khẩu phải có ít nhất ${PASSWORD_MIN} ký tự`;
  if (password.length > 200) return 'Mật khẩu quá dài';
  return null;
}

export class Accounts {
  private users: Record<string, Account> = {};
  private readonly tokens = new Map<string, string>(); // token -> account key
  private readonly dummySalt = randomBytes(16);

  constructor(private readonly file: string) {}

  /** Loads accounts.json. Throws if it exists but cannot be parsed (never silently wipes accounts). */
  load(): void {
    let data: AccountsFile | undefined;
    try {
      data = readJsonSync<AccountsFile>(this.file);
    } catch (err) {
      throw new Error(`Cannot read ${this.file}: ${(err as Error).message}. Fix or restore the file.`);
    }
    this.users = {};
    for (const [key, a] of Object.entries(data?.users ?? {})) {
      if (a && typeof a.username === 'string' && typeof a.salt === 'string' && typeof a.hash === 'string') {
        const acc: Account = { ...a, isAdmin: !!a.isAdmin };
        if (typeof a.nick !== 'string' || !a.nick) delete acc.nick;
        this.users[key.toLowerCase()] = acc;
      }
    }
  }

  save(): Promise<void> {
    const data: AccountsFile = { version: 1, users: this.users };
    return writeFileAtomic(this.file, JSON.stringify(data, null, 2) + '\n');
  }

  get count(): number {
    return Object.keys(this.users).length;
  }

  find(username: string): Account | undefined {
    return this.users[username.toLowerCase()];
  }

  /**
   * Makes sure an admin account exists.
   * - No admin: create `admin` with `envPassword` or a random password (returned so it can be printed).
   * - Admin exists and `envPassword` is set and differs: reset the admin password to it.
   */
  async bootstrapAdmin(
    envPassword: string | undefined,
    passwordFile: string,
  ): Promise<{ created: boolean; reset: boolean; password?: string }> {
    const existing = Object.values(this.users).find((a) => a.isAdmin);
    if (existing) {
      if (envPassword && !(await this.checkPassword(existing, envPassword))) {
        await this.setPassword(existing, envPassword);
        await this.save();
        return { created: false, reset: true };
      }
      return { created: false, reset: false };
    }
    const password = envPassword || randomString(10, PASSWORD_ALPHABET);
    const account = await this.makeAccount(ADMIN_NAME, password, true);
    this.users[ADMIN_NAME] = account;
    await this.save();
    await fsp.writeFile(passwordFile, `username: ${ADMIN_NAME}\npassword: ${password}\n`, 'utf8').catch(() => undefined);
    return { created: true, reset: false, password };
  }

  /** Creates a player account (self-registration via POST /api/register, or the admin panel). */
  async createAccount(username: string, password: string, nickRaw = ''): Promise<RegisterResult> {
    if (!USERNAME_RE.test(username)) {
      return { ok: false, error: 'Tên đăng nhập phải dài 3–16 ký tự, chỉ gồm chữ cái không dấu, số hoặc dấu _' };
    }
    const pwErr = passwordError(password);
    if (pwErr) return { ok: false, error: pwErr };
    const nick = checkNick(nickRaw);
    if (!nick.ok) return nick;
    const key = username.toLowerCase();
    if (this.users[key]) return { ok: false, error: 'Tên đăng nhập đã có người dùng' };
    const account = await this.makeAccount(username, password, false);
    if (this.users[key]) return { ok: false, error: 'Tên đăng nhập đã có người dùng' }; // raced while hashing
    if (nick.nick) account.nick = nick.nick;
    this.users[key] = account;
    await this.save();
    return { ok: true, account };
  }

  /** Sets ('' clears) a nickname. */
  async setNick(username: string, nickRaw: string): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
    const account = this.find(username);
    if (!account) return { ok: false, error: `Không có tài khoản ${username}` };
    const nick = checkNick(nickRaw);
    if (!nick.ok) return nick;
    if (nick.nick) account.nick = nick.nick;
    else delete account.nick;
    await this.save();
    return { ok: true, account };
  }

  async resetPassword(username: string, password: string): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
    const account = this.find(username);
    if (!account) return { ok: false, error: `Không có tài khoản ${username}` };
    const pwErr = passwordError(password);
    if (pwErr) return { ok: false, error: pwErr };
    await this.setPassword(account, password);
    await this.save();
    return { ok: true, account };
  }

  /** Returns the account if the credentials are right. Constant-ish time for unknown users. */
  async verify(username: string, password: string): Promise<Account | null> {
    const account = typeof username === 'string' ? this.find(username) : undefined;
    if (!account) {
      await hashPassword(password, this.dummySalt);
      return null;
    }
    return (await this.checkPassword(account, password)) ? account : null;
  }

  issueToken(account: Account): string {
    const token = randomBytes(32).toString('hex');
    this.tokens.set(token, account.username.toLowerCase());
    return token;
  }

  resolveToken(token: string | null | undefined): Account | null {
    if (!token) return null;
    const key = this.tokens.get(token);
    return key ? (this.users[key] ?? null) : null;
  }

  private async makeAccount(username: string, password: string, isAdmin: boolean): Promise<Account> {
    const salt = randomBytes(16);
    const hash = await hashPassword(password, salt);
    return { username, salt: salt.toString('hex'), hash: hash.toString('hex'), isAdmin, createdAt: new Date().toISOString() };
  }

  private async setPassword(account: Account, password: string): Promise<void> {
    const salt = randomBytes(16);
    account.salt = salt.toString('hex');
    account.hash = (await hashPassword(password, salt)).toString('hex');
  }

  private async checkPassword(account: Account, password: string): Promise<boolean> {
    const expected = Buffer.from(account.hash, 'hex');
    const actual = await hashPassword(password, Buffer.from(account.salt, 'hex'));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
