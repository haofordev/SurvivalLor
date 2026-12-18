/** Wood Survival Online game server entry point. */
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Accounts, JsonAccountStore, MysqlAccountStore, type AccountStore } from './auth';
import { CLIENT_DIST, DATA_DIR, PATHS, PORT, loadGameConfig, saveGameConfig } from './config';
import { dbConfigFromEnv, describeDb, openDb } from './db';
import { Game } from './game';
import { createRequestHandler } from './http';
import { log, logError, warn } from './log';
import { attachWebSocket } from './net';
import { WORLD_FILE_VERSION, loadWorld, type LoadedWorld } from './persist';
import { fileStamp, flushWrites } from './store';

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
  }
  return out;
}

/** Moves a file, retrying while Windows / OneDrive holds a lock on it; falls back to copy + delete. */
async function moveFile(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      if (attempt >= 8) {
        fs.copyFileSync(from, to);
        try {
          fs.unlinkSync(from);
        } catch (unlinkErr) {
          fs.unlinkSync(to);
          throw unlinkErr;
        }
        return;
      }
      if (!['EPERM', 'EBUSY', 'EACCES'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
      await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
    }
  }
}

function banner(lines: string[], ch = '='): void {
  const width = Math.max(...lines.map((l) => l.length)) + 4;
  console.log(ch.repeat(width));
  for (const l of lines) console.log(`  ${l}`);
  console.log(ch.repeat(width));
}

async function main(): Promise<void> {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const { cfg, changed } = loadGameConfig();
  if (changed) await saveGameConfig(cfg);

  // Accounts: MySQL when DB_* is set (server/.env), else accounts.json. A MySQL table that is still empty gets the
  // accounts of accounts.json once.
  const dbCfg = dbConfigFromEnv();
  let accountStore: AccountStore;
  if (dbCfg) {
    const pool = await openDb(dbCfg);
    accountStore = new MysqlAccountStore(pool, describeDb(dbCfg), PATHS.accounts);
  } else {
    accountStore = new JsonAccountStore(PATHS.accounts);
  }
  const accounts = new Accounts(accountStore);
  await accounts.load();
  const boot = await accounts.bootstrapAdmin(process.env.ADMIN_PASSWORD || undefined, PATHS.adminPassword);
  if (boot.created) {
    banner(
      [
        'ADMIN ACCOUNT CREATED',
        `  username: admin`,
        `  password: ${boot.password}`,
        `  (also saved to ${PATHS.adminPassword})`,
        'Log in with it, then press "Mở thế giới" to open the world.',
      ],
      '*',
    );
  } else if (boot.reset) {
    warn('Admin password was reset from the ADMIN_PASSWORD environment variable.');
  }

  const loaded = loadWorld(cfg.seed);
  if (loaded.replacedVersion !== undefined) {
    // Old save format: keep an untouched copy (outside the rotating backups) before the new world overwrites it.
    try {
      fs.mkdirSync(PATHS.backups, { recursive: true });
      const copy = path.join(PATHS.backups, `pre-v${WORLD_FILE_VERSION}-${fileStamp()}.json`);
      fs.copyFileSync(PATHS.world, copy);
      log(`Old world (save format v${loaded.replacedVersion}) backed up as ${copy}`);
    } catch (err) {
      warn(`Could not back up the old world.json: ${(err as Error).message}`);
    }
  }
  // The running game. AdminCommand resetWorld swaps in a fresh one (resetWorld below) without restarting the process.
  const makeGame = (w: LoadedWorld): Game =>
    new Game({
      world: w.world,
      players: w.players,
      extras: w.extras,
      generated: w.generated,
      cfg,
      accounts,
      saveConfig: () => saveGameConfig(cfg),
      resetWorld: (by, newMap) => resetWorld(by, newMap),
    });
  const host = { game: makeGame(loaded) };
  const game = host.game;
  let resetting = false;

  /**
   * Reset the world (admin): save the old one, move world.json to backups/reset-world-<time>.json, optionally pick a
   * new map seed, generate a fresh day-1 world, swap it in, and close every socket (clients reconnect into it).
   * Accounts (MySQL or accounts.json) are kept. If the old world cannot be saved or moved, nothing changes.
   */
  async function resetWorld(by: string, newMap: boolean): Promise<void> {
    if (resetting) throw new Error('Đang reset, chờ một chút');
    resetting = true;
    const old = host.game;
    const wasOpen = old.open;
    const restore = () => {
      old.start();
      if (wasOpen && !old.open) old.openWorld(`${by} (reset failed)`);
    };
    try {
      old.stop();
      const saved = wasOpen ? await old.closeWorld(`reset by ${by}`) : await old.save(true, `before reset by ${by}`);
      await flushWrites();
      if (!saved) {
        restore();
        throw new Error('không lưu được thế giới cũ, chưa thay đổi gì');
      }
      fs.mkdirSync(PATHS.backups, { recursive: true });
      const kept = path.join(PATHS.backups, `reset-world-${fileStamp()}.json`);
      try {
        await moveFile(PATHS.world, kept);
      } catch (err) {
        restore();
        throw new Error(`không chuyển được world.json vào backups (${(err as Error).message}), chưa thay đổi gì`);
      }
      if (newMap) {
        cfg.seed = randomInt(1, 2 ** 31 - 1);
        await saveGameConfig(cfg);
      }
      const fresh = loadWorld(cfg.seed);
      const next = makeGame(fresh);
      await next.save(true, `new world (reset by ${by})`);
      host.game = next;
      next.start();
      old.systemChat(`🔄 ${by} đã reset thế giới: chơi lại từ ngày 1${newMap ? ' trên bản đồ mới' : ''}. Tài khoản giữ nguyên, đang vào lại…`);
      old.closeAll();
      if (wasOpen) next.openWorld(`${by} (reset)`);
      log(
        `World RESET by ${by}: old world kept as ${kept}; new world ${fresh.world.w}x${fresh.world.h}, seed ${cfg.seed}` +
          `${newMap ? ' (new map)' : ''}, ${next.sites.list().length} home sites, ${next.nests.list().length} nests, ${wasOpen ? 'opened' : 'closed'}`,
      );
    } finally {
      resetting = false;
    }
  }
  log(
    `World ${loaded.source === 'new' ? 'generated' : 'loaded'}: ${loaded.world.w}x${loaded.world.h}, ` +
      `${loaded.world.nodes.size} nodes, ${game.sites.list().length} home sites, ${game.nests.list().length} nests, ` +
      `${loaded.world.buildings.size} buildings, ${loaded.players.size} players, day ${loaded.world.day}` +
      (loaded.replacedVersion !== undefined ? ` (replaces an old v${loaded.replacedVersion} world; accounts kept)` : ''),
  );
  if (loaded.source !== 'file') {
    await game.save(false, loaded.replacedVersion !== undefined ? `new world (replaced v${loaded.replacedVersion})` : loaded.source === 'new' ? 'new world' : 'restored from backup');
  }

  const server = http.createServer(createRequestHandler({ accounts }));
  attachWebSocket(server, () => host.game, accounts);
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') logError(`Port ${PORT} is already in use. Is another server running? (set PORT=... to change)`);
    else logError('HTTP server error:', err);
    process.exit(1);
  });

  await new Promise<void>((resolve) => server.listen(PORT, resolve));
  game.start();

  const clientBuilt = fs.existsSync(path.join(CLIENT_DIST, 'index.html'));
  banner([
    'Wood Survival Online server is running',
    `  Local:  http://localhost:${PORT}`,
    ...lanAddresses().map((ip) => `  LAN:    http://${ip}:${PORT}`),
    `  Data:   ${DATA_DIR}`,
    `  Accounts: ${accounts.count} in ${accounts.storeLabel} (no self-registration: the admin creates accounts in the ⚙ Admin panel)`,
    clientBuilt ? `  Client: serving ${CLIENT_DIST}` : '  Client: NOT BUILT - run `npm run build`, or use the dev client at http://localhost:5173',
    '  World is CLOSED until the admin logs in and opens it.',
  ]);

  // ---- Graceful shutdown: save, then exit.
  let stoppingAt = 0;
  const shutdown = async (sig: string) => {
    if (stoppingAt) {
      // tsx and the console may both deliver the same Ctrl+C; only a later one forces exit.
      if (Date.now() - stoppingAt > 2000) {
        warn('Forced exit.');
        process.exit(1);
      }
      return;
    }
    stoppingAt = Date.now();
    log(`${sig} received: saving and shutting down...`);
    setTimeout(() => {
      logError('Shutdown took too long, exiting.');
      process.exit(1);
    }, 10_000).unref();
    const current = host.game;
    current.stop();
    current.closeAll();
    server.close();
    await current.save(false, 'shutdown');
    await flushWrites();
    process.exit(0);
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) {
    process.on(sig, () => void shutdown(sig));
  }
}

process.on('uncaughtException', (err) => logError('Uncaught exception:', err));
process.on('unhandledRejection', (err) => logError('Unhandled rejection:', err));

main().catch((err) => {
  logError('Failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
