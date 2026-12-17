/**
 * World reset smoke steps (AdminCommand resetWorld), called LAST from smoke.ts because it wipes the world the
 * other steps used: a wrong confirmation is refused; a reset keeps the old world.json in backups/reset-world-*.json,
 * picks a new seed (newMap) or keeps it, closes every socket with 1001, and the same tokens reconnect into a fresh,
 * open day-1 world where an old account starts over (level 1, new house) while accounts and nicknames are kept.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RESET_WORLD_CONFIRM, type S2C } from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, login, step, type Msg } from './smoke-lib';

export interface ResetModeContext {
  dataDir: string;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
  /** An account that played earlier in the smoke run (username, password). */
  player: { username: string; password: string };
}

const readSeed = (dataDir: string): number => (JSON.parse(fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8')) as { seed: number }).seed;
const resetCopies = (dataDir: string): string[] =>
  fs.existsSync(path.join(dataDir, 'backups')) ? fs.readdirSync(path.join(dataDir, 'backups')).filter((f) => /^reset-world-.*\.json$/.test(f)) : [];

export async function resetMode(ctx: ResetModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let adminToken = '';
  let admin!: Client;
  let playerToken = '';
  let player!: Client;
  let before!: { seed: number; day: number; level: number; house: string | null; copies: number };

  await step('reset setup: admin and an old player in the world', async () => {
    adminToken = await login('admin', ADMIN_PASSWORD);
    admin = track(await Client.open(adminToken, 'admin-reset'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome');
    playerToken = await login(ctx.player.username, ctx.player.password);
    player = track(await Client.open(playerToken, `${ctx.player.username}-reset`));
    const pw = await player.waitFor('welcome');
    before = { seed: readSeed(ctx.dataDir), day: wel.time.day, level: pw.me.level, house: pw.me.coreId, copies: resetCopies(ctx.dataDir).length };
    return `day ${before.day}, ${ctx.player.username} level ${before.level}, seed ${before.seed}`;
  });

  await step('resetWorld without the right confirmation is refused; nothing changes', async () => {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'resetWorld', newMap: true, confirm: 'reset' });
    const t = await admin.waitFor('toast', (m) => m.level === 'error', { since: mark });
    assert(!admin.closeInfo && readSeed(ctx.dataDir) === before.seed, 'something changed');
    return t.text;
  });

  /** Sends a confirmed reset; both sockets must close with 1001, then both tokens reconnect. */
  async function reset(newMap: boolean): Promise<{ aw: Msg<'welcome'>; pw: Msg<'welcome'>; chat: string }> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'resetWorld', newMap, confirm: RESET_WORLD_CONFIRM });
    const closed = await admin.waitClose(15000);
    const pClosed = await player.waitClose(5000);
    assert(closed.code === 1001 && pClosed.code === 1001, `close codes ${closed.code} / ${pClosed.code}`);
    const chat = admin.msgs.slice(mark).find((m): m is Extract<S2C, { t: 'chat' }> => m.t === 'chat' && m.text.includes('reset'));
    assert(chat, 'no reset chat line before the sockets closed');
    admin = track(await Client.open(adminToken, 'admin-reset'));
    const aw = await admin.waitFor('welcome', undefined, { timeout: 10000 });
    player = track(await Client.open(playerToken, `${ctx.player.username}-reset`));
    const pw = await player.waitFor('welcome', undefined, { timeout: 10000 });
    return { aw, pw, chat: chat.text };
  }

  await step('resetWorld (new map): sockets close, same tokens reconnect into an open day-1 world', async () => {
    const { aw, pw, chat } = await reset(true);
    const seed = readSeed(ctx.dataDir);
    assert(seed !== before.seed, 'seed did not change');
    assert(aw.time.day === 1 && pw.time.day === 1, `day ${aw.time.day}`);
    assert(pw.me.level === 1 && pw.me.goal === 0, `player level ${pw.me.level}, goal ${pw.me.goal}`);
    assert(pw.me.coreId && pw.buildings.some((b) => b.id === pw.me.coreId && b.type === 'core' && b.level === 1), 'player has no new level-1 house');
    assert(!pw.me.inv.some((s) => s && s.item === 'coin' && s.qty > 100), 'old coins survived');
    const copies = resetCopies(ctx.dataDir);
    assert(copies.length === before.copies + 1, `reset copies ${copies.length}`);
    const kept = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'backups', copies.sort().at(-1)!), 'utf8')) as { day: number; players: Record<string, unknown> };
    assert(kept.day === before.day && kept.players[ctx.player.username.toLowerCase()], 'the backup copy is not the old world');
    const world = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'world.json'), 'utf8')) as { day: number; seed: number };
    assert(world.day === 1 && world.seed === seed, `world.json day ${world.day} seed ${world.seed}`);
    return `"${chat}"; seed ${before.seed} → ${seed}; old world kept as ${copies.at(-1)}`;
  });

  await step('resetWorld (same map): the seed is kept; the account still logs in with its password', async () => {
    const seed = readSeed(ctx.dataDir);
    const { pw } = await reset(false);
    assert(readSeed(ctx.dataDir) === seed, 'seed changed');
    assert(pw.time.day === 1 && pw.me.level === 1, 'not a fresh world');
    await login(ctx.player.username, ctx.player.password);
    return `seed ${seed} kept, ${resetCopies(ctx.dataDir).length} reset copies`;
  });
}
