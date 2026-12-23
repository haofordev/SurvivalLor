/**
 * Lifecycle rules (agent T, 2026-12-18; shared/lifecycle.ts, server/src/lifecycle.ts): the world clock pauses with
 * nobody in the world, raids keep going after the home logs out with the offline damage cap, the raid report (saved,
 * delivered at login or at dawn), permadeath (everything reset, account kept) vs permadeath off, and the registration
 * controls (modes over real HTTP on port 3911, invite codes: uses, expiry, revoke; approval).
 * Headless like test-rules.ts: real server modules inside a Game with fake sockets.
 *
 *   npx tsx scripts/test-lifecycle.ts        (from server/; or: npm run test-lifecycle -w server)
 *   VERBOSE=1 npx tsx scripts/test-lifecycle.ts
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  RAID_OFFLINE_FLOOR,
  STARTER_SKILLS,
  countItem,
  isNight,
  type S2C,
} from '../../shared/index';
import type { Account, Accounts as AccountsT } from '../src/auth';
import type { GameConfig } from '../src/config';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

// ---------------------------------------------------------------- Environment (before server modules load)

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-lifecycle-'));
process.env.DATA_DIR = DATA_DIR;
delete process.env.PERMADEATH; // the config decides here
const VERBOSE = !!process.env.VERBOSE;
const HTTP_PORT = Number(process.env.LIFECYCLE_PORT) || 3911;

const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (isError) serverErrors.push(line);
    if (VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { damageMonster, damagePlayer } = await import('../src/combat');
const { playerFromSave, playerToSave } = await import('../src/players');
const { generateMap } = await import('../src/mapgen');
const { lifeOf } = await import('../src/lifecycle');
const { createRequestHandler } = await import('../src/http');

// ---------------------------------------------------------------- Reporting

let passed = 0;
let failed = 0;
const failures: string[] = [];
class CheckError extends Error {}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}

async function check(name: string, fn: () => string | void | Promise<string | void>): Promise<void> {
  try {
    const note = await fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}

const tick = () => new Promise<void>((r) => setTimeout(r, 20));

// ---------------------------------------------------------------- Helpers

interface Client {
  s: Session;
  msgs: S2C[];
  account: Account;
}

function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}

const SEED = 4242;
const gen = generateMap(SEED);

async function makeGame(extra: Partial<GameConfig>): Promise<{ game: Game; accounts: AccountsT; cfg: GameConfig; saves: number[] }> {
  const dir = fs.mkdtempSync(path.join(DATA_DIR, 'g-'));
  const accounts = new Accounts(path.join(dir, 'accounts.json'));
  const cfg: GameConfig = { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed: SEED, bloodMoonEvery: 3, ...extra };
  const saves: number[] = [];
  const game: Game = new GameClass({
    world: World.fromMap(SEED, generateMap(SEED)),
    players: new Map(),
    generated: gen,
    cfg,
    accounts,
    saveConfig: async () => {
      saves.push(Date.now());
    },
  });
  // World saves go to the temp DATA_DIR (paths are fixed at import): harmless here.
  return { game, accounts, cfg, saves };
}

async function join(game: Game, accounts: AccountsT, name: string, admin = false): Promise<Client> {
  let acc = accounts.find(name);
  if (!acc) {
    const r = await accounts.createAccount(name, 'pass1234');
    assert(r.ok, `createAccount ${name}`);
    acc = r.account;
  }
  if (admin) acc.isAdmin = true;
  const msgs: S2C[] = [];
  const s = game.connect(fakeSocket(msgs), acc);
  // Past the look picker: a character still choosing is in protected time (shared/protection.ts).
  if (s.player) {
    s.player.lookSet = true;
    s.player.guard = null;
  }
  return { s, msgs, account: acc };
}

function p(c: Client): Player {
  assert(c.s.player, `${c.s.name} has no player`);
  return c.s.player;
}

function step(game: Game, sec: number): void {
  const g = game as unknown as { lastStep: number; step(): void };
  g.lastStep = performance.now() - sec * 1000;
  g.step();
}

function setNight(game: Game, night: boolean): void {
  const df = game.dayFraction;
  game.world.t = night ? (df + 1) / 2 : df / 2;
  assert(isNight(game.world.t, df) === night, 'setNight');
}

function dawn(game: Game): void {
  const g = game as unknown as { onDawn(prevDay: number): void };
  const prev = game.world.day;
  game.world.day++;
  game.world.t = 0;
  g.onDawn(prev);
}

/** A wall of `owner` on a free tile 3..6 tiles from their core. */
function wallNear(game: Game, owner: Player): ReturnType<Game['world']['addBuilding']> {
  const core = game.world.coreOf(owner.key)!;
  for (let r = 3; r <= 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = core.x + dx;
        const y = core.y + dy;
        if (!game.world.inBounds(x, y) || game.world.buildingObjAt(x, y) || game.world.nodeObjAt(x, y)) continue;
        if (game.world.terrainAt(x, y) !== game.world.terrainAt(core.x, core.y)) continue;
        return game.world.addBuilding('wall_wood', x, y, owner.name);
      }
    }
  }
  throw new CheckError('no free tile for a wall');
}

function msgsOf<T extends S2C['t']>(c: Client, t: T): Extract<S2C, { t: T }>[] {
  return c.msgs.filter((m): m is Extract<S2C, { t: T }> => m.t === t);
}

// ---------------------------------------------------------------- 1. World clock

{
  const { game, accounts } = await makeGame({});
  game.openWorld('test');
  await check('clock: runs with a player, pauses with nobody in the world, resumes without catching up', async () => {
    const a = await join(game, accounts, 'alice');
    const t0 = game.world.simTime;
    step(game, 0.1);
    assert(game.world.simTime > t0, 'clock did not run with a player online');
    game.disconnect(a.s);
    const t1 = game.world.simTime;
    const wt = game.world.t;
    const day = game.world.day;
    for (let i = 0; i < 5; i++) step(game, 60);
    assert(game.world.simTime === t1 && game.world.t === wt && game.world.day === day, `clock moved with nobody online: ${game.world.simTime - t1}`);
    await join(game, accounts, 'alice');
    step(game, 3600); // an hour since the last step: still one clamped tick
    const d = game.world.simTime - t1;
    assert(d > 0 && d <= 0.25 + 1e-9, `resume caught up ${d} s`);
    return `paused for 300 s, resumed with ${d.toFixed(2)} s`;
  });
  game.stop();
}

// ---------------------------------------------------------------- 2–3. Raids after logout, offline cap, raid report

{
  const { game, accounts } = await makeGame({ permadeath: false });
  game.openWorld('test');
  const A = await join(game, accounts, 'owner');
  const B = await join(game, accounts, 'helper');
  const pa = p(A);
  const core = game.world.coreOf(pa.key)!;
  setNight(game, true);
  const wall = wallNear(game, pa);
  const raider = game.mobs.add('zombie', wall.x + 0.5, wall.y + 1.5, { raidCoreId: core.id, noTier: true } as Parameters<Game['mobs']['add']>[3]);
  const hit = () => {
    raider.nextAttack = -1e9;
    raider.raidHits = 0;
    game.mobs.hitBuilding(raider, wall);
  };

  await check('raid: raiders keep going after the whole home logs out', async () => {
    game.disconnect(A.s);
    assert(!game.houses.defended(core), 'home still defended with the owner offline');
    // B is online elsewhere: the world runs; the raider must not despawn (its core exists).
    for (let i = 0; i < 40; i++) game.mobs.update(0.05);
    assert(game.monsters.get(raider.id) === raider, 'the raider vanished after the owner logged out');
    return `raider ${raider.kind} still heading for ${core.id}`;
  });

  await check(`raid: offline cap keeps every building at ≥ ${RAID_OFFLINE_FLOOR * 100}% and destroys nothing`, async () => {
    const floor = Math.ceil(wall.maxHp * RAID_OFFLINE_FLOOR);
    for (let i = 0; i < 200; i++) hit();
    assert(game.world.buildings.has(wall.id), 'the wall was destroyed while nobody of that home was online');
    assert(wall.hp >= floor - 1e-9 && wall.hp <= floor + 1e-9, `wall hp ${wall.hp}, floor ${floor}`);
    return `wall ${wall.hp}/${wall.maxHp}`;
  });

  await check('raid: towers / players still kill raiders; the kill goes into the raid log', async () => {
    damageMonster(game, raider, 1e6, { player: p(B), session: B.s });
    assert(!game.monsters.has(raider.id), 'raider not dead');
    assert(lifeOf(p(B)).kills >= 1, 'kill not counted for the killer');
  });

  await check('raid report: owner offline at dawn → saved with the player, delivered on the next login', async () => {
    dawn(game);
    const l = lifeOf(pa);
    assert(l.reports.length === 1, `pending reports ${l.reports.length}`);
    const r = l.reports[0];
    assert(r.hits >= 200 && r.damaged >= 1 && r.killed === 1 && r.offline && r.attackers.zombie === 1, `report ${JSON.stringify(r)}`);
    assert(r.killers[0]?.name === p(B).display, `killer ${JSON.stringify(r.killers)}`);
    // Saved with the player and loaded back.
    const save = JSON.parse(JSON.stringify(playerToSave(pa)));
    const back = playerFromSave(pa.key, save, game.world);
    assert(lifeOf(back).reports.length === 1 && lifeOf(back).reports[0].day === r.day, 'report not saved with the player');
    const A2 = await join(game, accounts, 'owner');
    const got = msgsOf(A2, 'raidReport');
    assert(got.length === 1 && got[0].reports[0].hits === r.hits, `raidReport on login: ${got.length}`);
    assert(lifeOf(p(A2)).reports.length === 0, 'report still pending after delivery');
    Object.assign(A, A2);
    return `night ${r.day}: ${r.hits} hits, killed by ${r.killers[0].name}`;
  });

  await check('raid: with a guardian online, raiders destroy buildings; owner online at dawn gets the report at once', async () => {
    setNight(game, true);
    const w2 = wallNear(game, p(A));
    const m2 = game.mobs.add('zombie', w2.x + 0.5, w2.y + 1.5, { raidCoreId: core.id } as Parameters<Game['mobs']['add']>[3]);
    w2.hp = 1;
    m2.nextAttack = -1e9;
    game.mobs.hitBuilding(m2, w2);
    assert(!game.world.buildings.has(w2.id), 'online home: the wall should break');
    const before = msgsOf(A, 'raidReport').length;
    dawn(game);
    const reps = msgsOf(A, 'raidReport');
    assert(reps.length === before + 1, 'no immediate raid report');
    const r = reps.at(-1)!.reports[0];
    assert(r.destroyed.wall_wood === 1 && !r.offline, `report ${JSON.stringify(r)}`);
  });
  game.stop();
}

// ---------------------------------------------------------------- 4. Permadeath

{
  const { game, accounts } = await makeGame({ permadeath: true });
  game.openWorld('test');
  const A = await join(game, accounts, 'doomed');
  const B = await join(game, accounts, 'mayor');
  const old = p(A);
  const oldCore = game.world.coreOf(old.key)!;
  // A rich character: level, items, class, skills, essence, talents, a wall, a town, a market listing, a lair claim.
  old.level = 9;
  old.essence = 30;
  old.cls = 'warrior';
  old.line = ['warrior'];
  old.rank = 'C';
  old.mastery = { level: 4, xp: 10 };
  old.talents = { strength: 'C' } as Player['talents'];
  old.lookSet = true;
  old.wheel = { talent: 'strength', tier: 'C' } as Player['wheel'];
  old.inv[10] = { item: 'wood', qty: 500 };
  old.inv[11] = { item: 'stone', qty: 50 };
  old.lore = ['x'];
  const wall = wallNear(game, old);
  p(B).level = 5;
  game.towns.handleCreate(B.s, p(B), { name: 'Làng Thử' });
  game.towns.handleInvite(B.s, p(B), { name: 'doomed' });
  const inv = msgsOf(A, 'townInvite')[0];
  assert(inv, 'no town invite');
  game.towns.handleAccept(A.s, old, { id: inv.id });
  assert(game.towns.townOf(old.key), 'not in the town');
  game.market.handlePost(A.s, old, { give: { item: 'stone', qty: 10 }, want: { item: 'coin', qty: 5 } });
  const listings = (game.market as unknown as { listings: Map<string, { sellerKey: string }> }).listings;
  assert([...listings.values()].some((l) => l.sellerKey === old.key), 'no market listing');
  const recs = (game.lairs as unknown as { recs: Map<string, { eligible: Set<string>; claimed: Set<string> }> }).recs;
  recs.set('test-lair', { eligible: new Set([old.key]), claimed: new Set(), ...({ status: 'cleared', reached: 0 } as object) } as never);
  lifeOf(old).kills = 7;
  lifeOf(old).bornDay = 1;
  game.world.day = 4;

  await check('permadeath: dying ends the character (death screen data, chat line, footprint wiped, account kept)', async () => {
    damagePlayer(game, old, 1e9, { by: 'zombie' });
    assert(old.dead, 'not dead');
    const d = msgsOf(A, 'death');
    assert(d.length === 1, 'no death message');
    const info = d[0].info;
    assert(info.cause === 'Xác sống' && info.day === 4 && info.days === 3 && info.level === 9 && info.kills === 7 && info.lives === 1, `info ${JSON.stringify(info)}`);
    assert(msgsOf(B, 'chat').some((c) => c.system && c.text.includes('💀') && c.text.includes('ngày 4') && c.text.includes('cấp 9')), 'no 💀 chat line');
    assert(!game.world.buildings.has(wall.id) && !game.world.buildings.has(oldCore.id) && !game.world.coreOf(old.key), 'buildings / core not removed');
    assert(!game.towns.townOf(old.key) && game.towns.townOf(p(B).key), 'still in the town (or the town is gone)');
    assert(![...listings.values()].some((l) => l.sellerKey === old.key), 'market listing kept');
    assert(!recs.get('test-lair')!.eligible.has(old.key), 'lair claim kept');
    await tick();
    assert(accounts.find('doomed')?.lives?.count === 1 && accounts.find('doomed')?.lives?.bestLevel === 9, 'lives record not saved');
    // Saved dead: a reconnect shows the death screen again.
    assert(playerToSave(old).life?.death?.level === 9, 'death screen not saved with the player');
    return `${info.cause}, day ${info.day}, ${info.days} days, level ${info.level}`;
  });

  await check('permadeath: reconnecting while dead shows the death screen again', async () => {
    const A2 = await join(game, accounts, 'doomed');
    assert(msgsOf(A2, 'death').length === 1, 'no death screen on reconnect');
    Object.assign(A, A2);
  });

  await check('permadeath: "Bắt đầu lại" makes a brand-new character (level 1, nothing kept) with a new core', async () => {
    const before = A.msgs.length;
    game.handleMessage(A.s, { t: 'respawn' });
    const np = p(A);
    assert(np !== old && game.players.get('doomed') === np, 'same player object');
    assert(!np.dead && np.level === 1 && np.xp === 0 && np.essence === 0 && np.cls === null && np.line.length === 0 && np.rank === null && np.mastery.level === 0, `stats ${np.level} ${np.essence} ${np.cls}`);
    assert(Object.keys(np.talents).length === 0 && np.wheel === null && !np.lookSet, 'talents / wheel / look kept');
    assert(Object.keys(np.skills).every((k) => (STARTER_SKILLS as readonly string[]).includes(k)), `skills ${Object.keys(np.skills)}`);
    assert(countItem(np.inv, 'wood') < 500 && countItem(np.inv, 'stone') < 50, 'items kept');
    assert(np.lore.length === 0 && lifeOf(np).kills === 0 && lifeOf(np).death === null && lifeOf(np).bornDay === 4, 'lore / life kept');
    const core = game.world.coreOf(np.key);
    assert(core && core.id !== oldCore.id, 'no new core');
    assert(A.msgs.slice(before).some((m) => m.t === 'welcome'), 'no welcome for the new character');
    assert(accounts.find('doomed') && A.s.display === A.account.username, 'account changed');
    return `new core ${core.id} at ${core.x},${core.y}`;
  });

  await check('permadeath: the second death shows the account record (lives 2, best of both)', async () => {
    assert(p(A).guard?.kind === 'look', 'the new character is not in protected time');
    p(A).lookSet = true;
    p(A).guard = null;
    const np = p(A);
    np.level = 2;
    damagePlayer(game, np, 1e9, { by: 'thirst' });
    const info = msgsOf(A, 'death').at(-1)!.info;
    assert(info.cause === 'Khát' && info.lives === 2 && info.bestLevel === 9 && info.bestDays === 3 && info.days === 0, `info ${JSON.stringify(info)}`);
  });
  game.stop();
}

// ---------------------------------------------------------------- 5. Permadeath off

{
  const { game, accounts } = await makeGame({ permadeath: false });
  game.openWorld('test');
  const A = await join(game, accounts, 'lucky');
  const pl = p(A);
  pl.level = 6;
  pl.inv[10] = { item: 'wood', qty: 77 };
  const core = game.world.coreOf(pl.key)!;
  await check('permadeath off: dying keeps everything, respawn as before', async () => {
    damagePlayer(game, pl, 1e9, { by: 'wolf' });
    assert(pl.dead && msgsOf(A, 'death').length === 0, 'death screen sent with permadeath off');
    assert(game.world.coreOf(pl.key) === core, 'core removed');
    game.handleMessage(A.s, { t: 'respawn' });
    assert(p(A) === pl && !pl.dead && pl.level === 6 && countItem(pl.inv, 'wood') >= 77, 'respawn lost something');
  });
  await check('permadeath: env PERMADEATH overrides config.json', async () => {
    const { permadeathOn } = await import('../src/config');
    const cfg = { permadeath: true } as GameConfig;
    process.env.PERMADEATH = '0';
    const off = permadeathOn(cfg);
    process.env.PERMADEATH = '1';
    const on = permadeathOn({ permadeath: false } as GameConfig);
    delete process.env.PERMADEATH;
    assert(!off && on && permadeathOn(cfg) && !permadeathOn({} as GameConfig), 'env override');
  });
  game.stop();
}

// ---------------------------------------------------------------- 6. Registration: invite codes, approval (Accounts)

await check('invites: uses run out, expiry, revoke; codes are case-insensitive', async () => {
  const accounts = new Accounts(path.join(DATA_DIR, 'inv-accounts.json'));
  const now = Date.now();
  const a = await accounts.createInvite('admin', 2, 0, now);
  assert(a.ok && a.code.code.length === 8, 'create');
  const code = a.code.code;
  assert(accounts.inviteError(code.toLowerCase()) === null, 'fresh code refused');
  await accounts.useInvite(code);
  await accounts.useInvite(code);
  assert(accounts.inviteError(code) === 'Mã mời đã hết lượt dùng', `used up: ${accounts.inviteError(code)}`);
  const b = await accounts.createInvite('admin', 5, 1, now - 2 * 86_400_000);
  assert(b.ok && accounts.inviteError(b.code.code) === 'Mã mời đã hết hạn', 'expiry');
  const c = await accounts.createInvite('admin', 5, 0);
  assert(c.ok && (await accounts.revokeInvite(c.code.code)) && accounts.inviteError(c.code.code) === 'Mã mời không đúng', 'revoke');
  assert(accounts.inviteError('') !== null, 'empty code accepted');
  assert(!(await accounts.createInvite('admin', 0)).ok && !(await accounts.createInvite('admin', 1, 9999)).ok, 'bad limits accepted');
  // Saved and loaded back.
  const again = new Accounts(path.join(DATA_DIR, 'inv-accounts.json'));
  again.load();
  const list = again.inviteList();
  assert(list.length === 2 && list.every((x) => x.dead), `reloaded ${JSON.stringify(list)}`);
});

await check('approval: a pending account cannot use a token until approved; reject deletes it', async () => {
  const accounts = new Accounts(path.join(DATA_DIR, 'appr-accounts.json'));
  const r = await accounts.createAccount('waiter', 'pass1234', '', { pending: true });
  assert(r.ok && accounts.pendingList().length === 1, 'pending list');
  const tok = accounts.issueToken(r.account);
  assert(accounts.resolveToken(tok) === null, 'pending account resolved a token');
  assert((await accounts.decidePending('waiter', true)).ok && accounts.resolveToken(tok) === r.account, 'approve');
  const r2 = await accounts.createAccount('spammer', 'pass1234', '', { pending: true });
  assert(r2.ok && (await accounts.decidePending('SPAMMER', false)).ok && !accounts.find('spammer'), 'reject');
  assert(!(await accounts.decidePending('waiter', true)).ok, 'approving a non-pending account');
});

// ---------------------------------------------------------------- 7. Registration over HTTP + admin commands

await check(`registration modes over HTTP (port ${HTTP_PORT}): open, closed, invite, approval; GET /api/registration`, async () => {
  const accounts = new Accounts(path.join(DATA_DIR, 'http-accounts.json'));
  const cfg = { autoClose: false, daySeconds: 600, nightSeconds: 180, seed: 1, bloodMoonEvery: 3, registration: 'open' } as GameConfig;
  const pendingSeen: string[] = [];
  const server = http.createServer(createRequestHandler({ accounts, cfg, onPendingAccount: (n) => pendingSeen.push(n) }));
  await new Promise<void>((res, rej) => {
    server.once('error', rej);
    server.listen(HTTP_PORT, '127.0.0.1', () => res());
  });
  const base = `http://127.0.0.1:${HTTP_PORT}`;
  const post = async (url: string, body: unknown) => {
    const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, r: (await res.json()) as { ok: boolean; error?: string; pending?: boolean; token?: string } };
  };
  const mode = async () => ((await (await fetch(`${base}/api/registration`)).json()) as { mode: string }).mode;
  try {
    assert((await mode()) === 'open', 'mode open');
    assert((await post('/api/register', { username: 'free1', password: 'pass1234' })).r.ok, 'open register');
    cfg.registration = 'closed';
    const closed = await post('/api/register', { username: 'free2', password: 'pass1234' });
    assert((await mode()) === 'closed' && closed.status === 403 && !closed.r.ok && !accounts.find('free2'), `closed ${JSON.stringify(closed)}`);
    cfg.registration = 'invite';
    assert((await post('/api/register', { username: 'inv1', password: 'pass1234' })).status === 400, 'invite: no code accepted');
    assert((await post('/api/register', { username: 'inv1', password: 'pass1234', invite: 'NOPE1234' })).r.error === 'Mã mời không đúng', 'bad code');
    const c = await accounts.createInvite('admin', 1, 0);
    assert(c.ok, 'invite');
    const ok = await post('/api/register', { username: 'inv1', password: 'pass1234', invite: c.code.code.toLowerCase() });
    assert(ok.r.ok && ok.r.token && accounts.find('inv1')?.invite === c.code.code, `invite register ${JSON.stringify(ok)}`);
    const used = await post('/api/register', { username: 'inv2', password: 'pass1234', invite: c.code.code });
    assert(!used.r.ok && used.r.error === 'Mã mời đã hết lượt dùng' && !accounts.find('inv2'), 'used-up code accepted');
    cfg.registration = 'approval';
    const ap = await post('/api/register', { username: 'appr1', password: 'pass1234' });
    assert(!ap.r.ok && ap.r.pending && pendingSeen.includes('appr1'), `approval ${JSON.stringify(ap)}`);
    const login1 = await post('/api/login', { username: 'appr1', password: 'pass1234' });
    assert(login1.status === 403 && login1.r.error === 'Tài khoản đang chờ admin duyệt', `pending login ${JSON.stringify(login1)}`);
    await accounts.decidePending('appr1', true);
    assert((await post('/api/login', { username: 'appr1', password: 'pass1234' })).r.ok, 'approved login');
  } finally {
    await new Promise<void>((res) => server.close(() => res()));
  }
});

{
  const { game, accounts, cfg, saves } = await makeGame({ permadeath: false, registration: 'open' });
  game.openWorld('test');
  const admin = await join(game, accounts, 'boss', true);
  await check('admin commands: mode saved to config, invites, approve / reject, list sent to admins', async () => {
    game.handleMessage(admin.s, { t: 'admin', cmd: 'registrationMode', mode: 'invite' });
    assert(cfg.registration === 'invite' && saves.length === 1, 'mode not set / saved');
    game.handleMessage(admin.s, { t: 'admin', cmd: 'registrationMode', mode: 'bogus' });
    assert(cfg.registration === 'invite', 'bad mode accepted');
    game.handleMessage(admin.s, { t: 'admin', cmd: 'inviteCreate', maxUses: 3, days: 7 });
    for (let i = 0; i < 200 && !msgsOf(admin, 'adminAccounts').at(-1)?.invites.length; i++) await tick();
    const last = msgsOf(admin, 'adminAccounts').at(-1)!;
    assert(last.mode === 'invite' && last.invites.length === 1 && last.invites[0].maxUses === 3 && last.invites[0].expiresAt, `list ${JSON.stringify(last)}`);
    game.handleMessage(admin.s, { t: 'admin', cmd: 'inviteRevoke', code: last.invites[0].code });
    for (let i = 0; i < 200 && msgsOf(admin, 'adminAccounts').at(-1)!.invites.length; i++) await tick();
    assert(msgsOf(admin, 'adminAccounts').at(-1)!.invites.length === 0, 'revoke');
    await accounts.createAccount('newbie', 'pass1234', '', { pending: true });
    game.handleMessage(admin.s, { t: 'admin', cmd: 'accounts' });
    assert(msgsOf(admin, 'adminAccounts').at(-1)!.pending.length === 1, 'pending list');
    game.handleMessage(admin.s, { t: 'admin', cmd: 'accountApprove', username: 'newbie' });
    // The approval writes the accounts file: wait for the new list, not for a fixed time.
    for (let i = 0; i < 200 && msgsOf(admin, 'adminAccounts').at(-1)!.pending.length; i++) await tick();
    assert(!accounts.find('newbie')?.pending && msgsOf(admin, 'adminAccounts').at(-1)!.pending.length === 0, 'approve');
  });
  game.stop();
}

// ---------------------------------------------------------------- Summary

console.log = out;
if (serverErrors.length) {
  out(`\nServer errors logged (${serverErrors.length}):`);
  for (const e of serverErrors.slice(0, 10)) out(`  ${e}`);
}
out(`\n${passed} passed, ${failed} failed`);
try {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
} catch {
  /* ignore */
}
process.exit(failed || serverErrors.length ? 1 : 0);
