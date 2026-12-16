/** Wood Survival Online game server entry point. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Accounts } from './auth';
import { CLIENT_DIST, DATA_DIR, PATHS, PORT, loadGameConfig, saveGameConfig } from './config';
import { Game } from './game';
import { createRequestHandler } from './http';
import { log, logError, warn } from './log';
import { attachWebSocket } from './net';
import { WORLD_FILE_VERSION, loadWorld } from './persist';
import { fileStamp, flushWrites } from './store';

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
  }
  return out;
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

  const accounts = new Accounts(PATHS.accounts);
  accounts.load();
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
  const game = new Game({
    world: loaded.world,
    players: loaded.players,
    extras: loaded.extras,
    generated: loaded.generated,
    cfg,
    accounts,
    saveConfig: () => saveGameConfig(cfg),
  });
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
  attachWebSocket(server, game, accounts);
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
    `  Accounts: ${accounts.count} (no self-registration: the admin creates accounts in the ⚙ Admin panel)`,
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
    game.stop();
    game.closeAll();
    server.close();
    await game.save(false, 'shutdown');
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
