/** HTTP: REST login (POST /api/login), self-registration (POST /api/register, since 2026-12-18) and static files from client/dist. */
import fs from 'node:fs';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import path from 'node:path';
import type { AuthResponse, RegistrationInfo } from '../../shared/index';
import type { Accounts } from './auth';
import { CLIENT_DIST, registrationMode, type GameConfig } from './config';
import { log, logError } from './log';

const MAX_BODY = 4096;
const RATE_LIMIT = 10; // counted attempts per IP per window
/** The Vite dev proxy makes every player appear as 127.0.0.1, so loopback gets more room. */
const RATE_LIMIT_LOOPBACK = 100;
const RATE_WINDOW_MS = 60_000;
/** Accounts one IP may create per REGISTER_WINDOW_MS (loopback / tunnels: more). */
const REGISTER_LIMIT = 5;
const REGISTER_LIMIT_LOOPBACK = 50;
const REGISTER_WINDOW_MS = 60 * 60_000;

function isLoopback(ip: string): boolean {
  return ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.');
}

/** Sliding-window counter per IP. */
class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limitFor: (ip: string) => number,
    private readonly windowMs: number,
  ) {}

  private recent(ip: string): number[] {
    const now = Date.now();
    const list = (this.hits.get(ip) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length) this.hits.set(ip, list);
    else this.hits.delete(ip);
    return list;
  }

  blocked(ip: string): boolean {
    return this.recent(ip).length >= this.limitFor(ip);
  }

  record(ip: string): void {
    const list = this.recent(ip);
    list.push(Date.now());
    this.hits.set(ip, list);
    if (this.hits.size > 5000) this.hits.clear(); // crude memory cap
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
};

export interface HttpDeps {
  accounts: Accounts;
  /** Registration mode (agent T): cfg.registration; missing = 'open'. */
  cfg?: GameConfig;
  /** A new account waits for approval (registration 'approval'): tell the admins. */
  onPendingAccount?: (username: string) => void;
}

function sendJson(res: ServerResponse, status: number, body: AuthResponse | RegistrationInfo | { ok: false; error: string }): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

function fail(res: ServerResponse, status: number, error: string): void {
  sendJson(res, status, { ok: false, error });
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        done = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!done) resolve(Buffer.concat(chunks).toString('utf8'));
      done = true;
    });
    req.on('error', () => {
      if (!done) resolve(null);
      done = true;
    });
  });
}

function clientIp(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'unknown';
}

export function createRequestHandler(deps: HttpDeps): RequestListener {
  const limiter = new RateLimiter((ip) => (isLoopback(ip) ? RATE_LIMIT_LOOPBACK : RATE_LIMIT), RATE_WINDOW_MS);
  const registerLimiter = new RateLimiter((ip) => (isLoopback(ip) ? REGISTER_LIMIT_LOOPBACK : REGISTER_LIMIT), REGISTER_WINDOW_MS);

  async function readJson(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | null> {
    const text = await readBody(req);
    if (text === null) {
      fail(res, 413, 'Yêu cầu quá lớn');
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      return parsed as Record<string, unknown>;
    } catch {
      fail(res, 400, 'Yêu cầu không hợp lệ');
      return null;
    }
  }

  /** Self-registration (user request 2026-12-18): username, password, optional nickname; logs straight in. */
  async function handleRegister(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = clientIp(req);
    if (registerLimiter.blocked(ip)) return fail(res, 429, 'Máy này đã tạo nhiều tài khoản. Vui lòng thử lại sau.');
    const body = await readJson(req, res);
    if (!body) return;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const nick = typeof body.nick === 'string' ? body.nick : '';
    if (!username || !password) return fail(res, 400, 'Vui lòng nhập tên đăng nhập và mật khẩu');
    // Registration modes (agent T, 2026-12-18).
    const mode = deps.cfg ? registrationMode(deps.cfg) : 'open';
    if (mode === 'closed') return fail(res, 403, 'Máy chủ không nhận đăng ký mới. Nhờ admin tạo tài khoản cho bạn.');
    const invite = mode === 'invite' ? body.invite : undefined;
    if (mode === 'invite') {
      const err = deps.accounts.inviteError(invite);
      if (err) return fail(res, 400, err);
    }
    const pending = mode === 'approval';
    const r = await deps.accounts.createAccount(username, password, nick, { pending, ...(invite ? { invite: String(invite).trim().toUpperCase() } : {}) });
    if (!r.ok) return fail(res, 400, r.error);
    registerLimiter.record(ip);
    if (mode === 'invite') await deps.accounts.useInvite(invite);
    if (pending) {
      log(`Account created by self-registration, waiting for approval: ${r.account.username}`);
      deps.onPendingAccount?.(r.account.username);
      return sendJson(res, 200, { ok: false, pending: true, error: 'Đã tạo tài khoản. Chờ admin duyệt rồi đăng nhập.' });
    }
    log(`Account created by self-registration${mode === 'invite' ? ' (invite code)' : ''}: ${r.account.username}`);
    const token = deps.accounts.issueToken(r.account);
    return sendJson(res, 200, { ok: true, token, username: r.account.username, isAdmin: r.account.isAdmin });
  }

  async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ip = clientIp(req);
    if (limiter.blocked(ip)) return fail(res, 429, 'Bạn thử quá nhiều lần. Vui lòng đợi một phút rồi thử lại.');
    const body = await readJson(req, res);
    if (!body) return;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) return fail(res, 400, 'Vui lòng nhập tên đăng nhập và mật khẩu');

    const account = await deps.accounts.verify(username, password);
    if (!account) {
      limiter.record(ip); // only failed logins count
      return fail(res, 401, 'Sai tên đăng nhập hoặc mật khẩu');
    }
    if (account.pending) return fail(res, 403, 'Tài khoản đang chờ admin duyệt');
    const token = deps.accounts.issueToken(account);
    return sendJson(res, 200, { ok: true, token, username: account.username, isAdmin: account.isAdmin });
  }

  return (req, res) => {
    const run = async () => {
      let url: URL;
      try {
        url = new URL(req.url ?? '/', 'http://localhost');
      } catch {
        res.writeHead(400).end();
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        // Registration mode (agent T): the login page shows the invite field / hides "Tạo tài khoản" by it.
        if (url.pathname === '/api/registration') {
          if (req.method !== 'GET') return fail(res, 405, 'Phương thức không được hỗ trợ');
          return sendJson(res, 200, { mode: deps.cfg ? registrationMode(deps.cfg) : 'open' });
        }
        if (url.pathname !== '/api/login' && url.pathname !== '/api/register') return fail(res, 404, 'Không tìm thấy');
        if (req.method !== 'POST') return fail(res, 405, 'Phương thức không được hỗ trợ');
        return url.pathname === '/api/register' ? handleRegister(req, res) : handleLogin(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      return serveStatic(req, res, url.pathname);
    };
    run().catch((err) => {
      logError('HTTP handler error:', err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Lỗi máy chủ');
    });
  };
}

// ---------------------------------------------------------------- Static files

function statFile(file: string): fs.Stats | null {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): void {
  const indexFile = path.join(CLIENT_DIST, 'index.html');
  if (!statFile(indexFile)?.isFile()) {
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        'Wood Survival Online: máy chủ đang chạy nhưng client chưa được build.\n\n' +
          '- Chạy `npm run build` ở thư mục gốc rồi tải lại trang này, hoặc\n' +
          '- Dùng client dev: `npm run dev` rồi mở http://localhost:5173\n',
      );
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    }
    return;
  }

  let rel: string;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const root = path.resolve(CLIENT_DIST);
  let file = path.resolve(root, '.' + path.posix.normalize('/' + rel.replace(/\\/g, '/')));
  if (file !== root && !file.startsWith(root + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  let st = statFile(file);
  if (st?.isDirectory()) {
    file = path.join(file, 'index.html');
    st = statFile(file);
  }
  if (!st?.isFile()) {
    // SPA fallback for route-like paths; real missing assets get a 404.
    if (path.extname(rel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    file = indexFile;
    st = statFile(file);
    if (!st) {
      res.writeHead(404).end();
      return;
    }
  }

  const ext = path.extname(file).toLowerCase();
  const immutable = file.startsWith(path.join(root, 'assets') + path.sep);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
