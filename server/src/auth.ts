/**
 * Accounts (MySQL table `accounts` when DB_* is set, else accounts.json) and session tokens.
 * Passwords: scrypt with a random salt per account. Tokens live in memory only,
 * so a restart invalidates them (the client then gets close code 4001 and logs in again).
 */
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fsp from 'node:fs/promises';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { NICK_RE, normalizeNick, PASSWORD_MIN, USERNAME_RE } from '../../shared/index';
import { PASSWORD_ALPHABET, randomString } from './config';
import { log } from './log';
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

/** Where accounts are kept. Keys of `users` are lower-case usernames. */
export interface AccountStore {
  /** For the startup log. */
  readonly label: string;
  loadAll(): Promise<Record<string, Account>>;
  /** Writes `changed` (the account just created or edited); `users` is the whole set, for stores that rewrite it all. */
  save(users: Record<string, Account>, changed: Account): Promise<void>;
}

/** Valid accounts from raw saved data (bad entries skipped). */
function cleanAccounts(raw: Record<string, Partial<Account>> | undefined): Record<string, Account> {
  const out: Record<string, Account> = {};
  for (const [key, a] of Object.entries(raw ?? {})) {
    if (a && typeof a.username === 'string' && typeof a.salt === 'string' && typeof a.hash === 'string') {
      const acc: Account = {
        username: a.username,
        salt: a.salt,
        hash: a.hash,
        isAdmin: !!a.isAdmin,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
      };
      if (typeof a.nick === 'string' && a.nick) acc.nick = a.nick;
      out[key.toLowerCase()] = acc;
    }
  }
  return out;
}

/** accounts.json in DATA_DIR (the only store before MySQL; tests still use it). */
export class JsonAccountStore implements AccountStore {
  readonly label: string;
  constructor(private readonly file: string) {
    this.label = file;
  }

  /** Throws if the file exists but cannot be parsed (never silently wipes accounts). */
  async loadAll(): Promise<Record<string, Account>> {
    let data: AccountsFile | undefined;
    try {
      data = readJsonSync<AccountsFile>(this.file);
    } catch (err) {
      throw new Error(`Cannot read ${this.file}: ${(err as Error).message}. Fix or restore the file.`);
    }
    return cleanAccounts(data?.users);
  }

  save(users: Record<string, Account>): Promise<void> {
    const data: AccountsFile = { version: 1, users };
    return writeFileAtomic(this.file, JSON.stringify(data, null, 2) + '\n');
  }
}

const ACCOUNTS_TABLE = `CREATE TABLE IF NOT EXISTS accounts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username_key VARCHAR(16) NOT NULL COMMENT 'lower-case username (login is case-insensitive)',
  username VARCHAR(16) NOT NULL COMMENT 'original casing',
  nick VARCHAR(20) NULL COMMENT 'biệt danh shown in game; NULL = the username',
  salt CHAR(32) NOT NULL COMMENT 'scrypt salt, hex',
  hash CHAR(128) NOT NULL COMMENT 'scrypt(password, salt, 64), hex',
  is_admin TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_accounts_username_key (username_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

interface AccountRow extends RowDataPacket {
  username_key: string;
  username: string;
  nick: string | null;
  salt: string;
  hash: string;
  is_admin: number;
  created_at: Date;
}

/**
 * MySQL table `accounts` (one row per account). Created on first start; if it is empty and `importFrom` (the old
 * accounts.json) exists, those accounts are copied in once (the file is left as it is).
 */
export class MysqlAccountStore implements AccountStore {
  constructor(
    private readonly pool: Pool,
    readonly label: string,
    private readonly importFrom?: string,
  ) {}

  async loadAll(): Promise<Record<string, Account>> {
    await this.pool.query(ACCOUNTS_TABLE);
    let users = await this.readRows();
    if (!Object.keys(users).length && this.importFrom) {
      const old = await new JsonAccountStore(this.importFrom).loadAll();
      const list = Object.values(old);
      if (list.length) {
        const conn = await this.pool.getConnection();
        try {
          await conn.beginTransaction();
          for (const a of list) await conn.query(UPSERT, upsertParams(a));
          await conn.commit();
        } catch (err) {
          await conn.rollback().catch(() => undefined);
          throw err;
        } finally {
          conn.release();
        }
        log(`Imported ${list.length} account(s) from ${this.importFrom} into ${this.label} (the file is kept)`);
        users = await this.readRows();
      }
    }
    return users;
  }

  async save(_users: Record<string, Account>, changed: Account): Promise<void> {
    await this.pool.query(UPSERT, upsertParams(changed));
  }

  private async readRows(): Promise<Record<string, Account>> {
    const [rows] = await this.pool.query<AccountRow[]>(
      'SELECT username_key, username, nick, salt, hash, is_admin, created_at FROM accounts ORDER BY id',
    );
    const raw: Record<string, Partial<Account>> = {};
    for (const r of rows) {
      raw[r.username_key] = {
        username: r.username,
        nick: r.nick ?? undefined,
        salt: r.salt,
        hash: r.hash,
        isAdmin: !!r.is_admin,
        createdAt: (r.created_at instanceof Date ? r.created_at : new Date(r.created_at)).toISOString(),
      };
    }
    return cleanAccounts(raw);
  }
}

const UPSERT = `INSERT INTO accounts (username_key, username, nick, salt, hash, is_admin, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE username = VALUES(username), nick = VALUES(nick), salt = VALUES(salt), hash = VALUES(hash), is_admin = VALUES(is_admin)`;

function upsertParams(a: Account): unknown[] {
  const created = new Date(a.createdAt);
  return [
    a.username.toLowerCase(),
    a.username,
    a.nick || null,
    a.salt,
    a.hash,
    a.isAdmin ? 1 : 0,
    Number.isNaN(created.getTime()) ? new Date() : created,
  ];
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

  private readonly store: AccountStore;

  /** A path = accounts.json at that path (tests); or any AccountStore (MySQL). */
  constructor(store: string | AccountStore) {
    this.store = typeof store === 'string' ? new JsonAccountStore(store) : store;
  }

  get storeLabel(): string {
    return this.store.label;
  }

  /** Loads every account. Throws if the store cannot be read (never silently wipes accounts). */
  async load(): Promise<void> {
    this.users = await this.store.loadAll();
  }

  private save(changed: Account): Promise<void> {
    return this.store.save(this.users, changed);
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
        await this.save(existing);
        return { created: false, reset: true };
      }
      return { created: false, reset: false };
    }
    const password = envPassword || randomString(10, PASSWORD_ALPHABET);
    const account = await this.makeAccount(ADMIN_NAME, password, true);
    this.users[ADMIN_NAME] = account;
    await this.save(account);
    await fsp.writeFile(passwordFile, `username: ${ADMIN_NAME}\npassword: ${password}\n`, 'utf8').catch(() => undefined);
    return { created: true, reset: false, password };
  }

  /** Creates a player account (admin only: there is no self-registration). */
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
    await this.save(account);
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
    await this.save(account);
    return { ok: true, account };
  }

  async resetPassword(username: string, password: string): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
    const account = this.find(username);
    if (!account) return { ok: false, error: `Không có tài khoản ${username}` };
    const pwErr = passwordError(password);
    if (pwErr) return { ok: false, error: pwErr };
    await this.setPassword(account, password);
    await this.save(account);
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
