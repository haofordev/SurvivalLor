/**
 * Accounts (accounts.json) and session tokens.
 * Passwords: scrypt with a random salt per account. Tokens live in memory only,
 * so a restart invalidates them (the client then gets close code 4001 and logs in again).
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fsp from 'node:fs/promises';
import {
  INVITE_ALPHABET,
  INVITE_CODE_LEN,
  INVITE_MAX_CODES,
  INVITE_MAX_DAYS,
  INVITE_MAX_USES,
  NICK_RE,
  PASSWORD_MIN,
  USERNAME_RE,
  normalizeInvite,
  normalizeNick,
  type InviteView,
  type PendingAccountView,
} from '../../shared/index';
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
  /** Lifecycle (agent T): registration 'approval': cannot log in until the admin approves it. */
  pending?: boolean;
  /** Invite code used to register (registration 'invite'). */
  invite?: string;
  /** Permadeath: lives ended so far and the best of them (days survived, level reached). */
  lives?: { count: number; bestDays: number; bestLevel: number };
}

/** An admin invite code (registration 'invite'). Saved in accounts.json. */
export interface InviteCode {
  code: string;
  maxUses: number;
  uses: number;
  createdAt: string;
  createdBy: string;
  /** ms epoch, missing = never expires. */
  expiresAt?: number;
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
  invites?: InviteCode[];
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
  private invites: InviteCode[] = [];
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
        if (a.pending !== true) delete acc.pending;
        this.users[key.toLowerCase()] = acc;
      }
    }
    this.invites = [];
    for (const c of Array.isArray(data?.invites) ? data.invites : []) {
      if (!c || typeof c.code !== 'string' || !Number.isInteger(c.maxUses) || !Number.isInteger(c.uses)) continue;
      const code = normalizeInvite(c.code);
      if (!code || this.invites.some((o) => o.code === code)) continue;
      this.invites.push({
        code,
        maxUses: Math.max(1, c.maxUses),
        uses: Math.max(0, c.uses),
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
        createdBy: typeof c.createdBy === 'string' ? c.createdBy : 'admin',
        ...(typeof c.expiresAt === 'number' && Number.isFinite(c.expiresAt) ? { expiresAt: c.expiresAt } : {}),
      });
    }
  }

  save(): Promise<void> {
    const data: AccountsFile = { version: 1, users: this.users, invites: this.invites };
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

  /**
   * Creates a player account (self-registration via POST /api/register, or the admin panel).
   * opts.pending: registration 'approval' (no login until approved); opts.invite: the code used (recorded).
   */
  async createAccount(username: string, password: string, nickRaw = '', opts: { pending?: boolean; invite?: string } = {}): Promise<RegisterResult> {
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
    if (opts.pending) account.pending = true;
    if (opts.invite) account.invite = opts.invite;
    this.users[key] = account;
    await this.save();
    return { ok: true, account };
  }

  // ---------------------------------------------------------------- Registration controls (agent T, 2026-12-18)

  /** Accounts waiting for approval, oldest first. */
  pendingList(): PendingAccountView[] {
    return Object.values(this.users)
      .filter((a) => a.pending)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((a) => ({ username: a.username, ...(a.nick ? { nick: a.nick } : {}), createdAt: a.createdAt }));
  }

  /** Approves (reject = deletes) an account waiting for approval. */
  async decidePending(username: string, approve: boolean): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
    const key = typeof username === 'string' ? username.toLowerCase() : '';
    const account = this.users[key];
    if (!account?.pending) return { ok: false, error: `Không có tài khoản chờ duyệt: ${username}` };
    if (approve) delete account.pending;
    else delete this.users[key];
    await this.save();
    return { ok: true, account };
  }

  private inviteDead(c: InviteCode, now: number): boolean {
    return c.uses >= c.maxUses || (c.expiresAt !== undefined && now >= c.expiresAt);
  }

  inviteList(now = Date.now()): InviteView[] {
    return this.invites.map((c) => ({
      code: c.code,
      uses: c.uses,
      maxUses: c.maxUses,
      expiresAt: c.expiresAt ?? null,
      createdBy: c.createdBy,
      dead: this.inviteDead(c, now),
    }));
  }

  /** A new random code: maxUses 1..INVITE_MAX_USES, expires after `days` (0 = never). */
  async createInvite(by: string, maxUses: number, days = 0, now = Date.now()): Promise<{ ok: true; code: InviteCode } | { ok: false; error: string }> {
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > INVITE_MAX_USES) return { ok: false, error: `Số lượt dùng phải từ 1 đến ${INVITE_MAX_USES}` };
    if (!Number.isInteger(days) || days < 0 || days > INVITE_MAX_DAYS) return { ok: false, error: `Số ngày phải từ 0 đến ${INVITE_MAX_DAYS} (0 = không hết hạn)` };
    let code = '';
    do code = randomString(INVITE_CODE_LEN, INVITE_ALPHABET);
    while (this.invites.some((c) => c.code === code));
    const inv: InviteCode = { code, maxUses, uses: 0, createdAt: new Date(now).toISOString(), createdBy: by, ...(days > 0 ? { expiresAt: now + days * 86_400_000 } : {}) };
    this.invites.push(inv);
    // Keep the list bounded: drop dead codes first, then the oldest.
    while (this.invites.length > INVITE_MAX_CODES) {
      const i = this.invites.findIndex((c) => this.inviteDead(c, now));
      this.invites.splice(i >= 0 ? i : 0, 1);
    }
    await this.save();
    return { ok: true, code: inv };
  }

  async revokeInvite(raw: string): Promise<boolean> {
    const code = normalizeInvite(raw);
    const i = this.invites.findIndex((c) => c.code === code);
    if (i < 0) return false;
    this.invites.splice(i, 1);
    await this.save();
    return true;
  }

  /** Error message if the code cannot be used now, else null (does not use it up). */
  inviteError(raw: unknown, now = Date.now()): string | null {
    const code = normalizeInvite(raw);
    if (!code) return 'Cần mã mời để tạo tài khoản';
    const c = this.invites.find((o) => o.code === code);
    if (!c) return 'Mã mời không đúng';
    if (c.expiresAt !== undefined && now >= c.expiresAt) return 'Mã mời đã hết hạn';
    if (c.uses >= c.maxUses) return 'Mã mời đã hết lượt dùng';
    return null;
  }

  /** Counts one use of a valid code (after the account was created). */
  async useInvite(raw: unknown): Promise<void> {
    const c = this.invites.find((o) => o.code === normalizeInvite(raw));
    if (!c) return;
    c.uses++;
    await this.save();
  }

  /** Permadeath: one more life ended (days survived, level reached). Returns the account's record. */
  async recordLife(username: string, days: number, level: number): Promise<{ count: number; bestDays: number; bestLevel: number }> {
    const account = this.find(username);
    const prev = account?.lives ?? { count: 0, bestDays: 0, bestLevel: 0 };
    const next = { count: prev.count + 1, bestDays: Math.max(prev.bestDays, days), bestLevel: Math.max(prev.bestLevel, level) };
    if (account) {
      account.lives = next;
      await this.save();
    }
    return next;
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
    const account = key ? this.users[key] : undefined;
    return account && !account.pending ? account : null;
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
