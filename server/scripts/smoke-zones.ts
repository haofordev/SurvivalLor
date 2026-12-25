/**
 * World zones end to end (rework phase 5, agent S): over a real WebSocket server on the 768 × 768 zoned map, the admin
 * at level 5 is stopped by a zone gate (server correct) and passes it at the gate level; attunes two waystones (one
 * refused below the zone level) and travels between them for coins; the stones survive a reconnect; drinks a ward
 * (SelfState.wards); sees the frozen zone boss by name in the snapshot.
 *
 * The gate and waystone spots come from the same map rebuilt in this process from the seed (config.json).
 *
 * From smoke.ts: zonesMode({ dataDir, clients }) on the running server (logs the admin in again).
 * Alone:  SMOKE_PORT=3982 npx tsx scripts/smoke-zones.ts   (from server/; ports 3980–3985 belong to agent S)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Terrain, ZONES, tileBlocked, waystoneCost, zoneAt, type ItemId, type MapLocation, type SelfState, type ZoneId } from '../../shared/index';
import {
  ADMIN_PASSWORD,
  Client,
  PORT,
  StepFailed,
  assert,
  countFailure,
  failureCount,
  login,
  serverLogLines,
  sleep,
  startServer,
  step,
  stopServer,
  type Msg,
} from './smoke-lib';

export interface ZonesModeContext {
  dataDir: string;
  clients: Client[];
}

const coins = (me: SelfState) => me.inv.reduce((n, s) => n + (s?.item === 'coin' ? s.qty : 0), 0);

export async function zonesMode(ctx: ZonesModeContext): Promise<void> {
  let admin!: Client;
  let wel!: Msg<'welcome'>;
  let stones: { zone: ZoneId; loc: MapLocation }[] = [];
  let gate: { x: number; y: number; fx: number; fy: number } | null = null;
  let arena: MapLocation | undefined;

  async function teleport(x: number, y: number): Promise<Msg<'correct'>> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'teleport', x, y });
    const c = await admin.waitFor('correct', () => true, { since: mark });
    await sleep(40);
    return c;
  }
  async function give(item: ItemId, qty: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'give', name: 'admin', item, qty });
    await admin.waitFor('toast', (m) => m.text.includes('Đã tặng') || m.level === 'error', { since: mark });
  }
  async function setLevel(level: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setLevel', name: 'admin', level });
    await admin.waitMe((me) => me.level === level, { since: mark });
  }
  const startStone = () => stones.find((s) => s.zone === 'start')!;

  await step('zones: admin in the 768 × 768 world, gates and waystones rebuilt from the seed', async () => {
    admin = await Client.open(await login('admin', ADMIN_PASSWORD), 'admin');
    ctx.clients.push(admin);
    await admin.waitFor('status');
    admin.send({ t: 'admin', cmd: 'open' });
    wel = await admin.waitFor('welcome', (m) => !m.dungeon, { timeout: 30_000 });
    assert(wel.w === 768 && wel.h === 2048 && wel.layer === 'surface', `map ${wel.w}×${wel.h}`);
    const cfg = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'config.json'), 'utf8')) as { seed: number };
    const { generateMap } = await import('../src/mapgen');
    const { World } = await import('../src/world');
    const world = World.fromMap(cfg.seed, generateMap(cfg.seed));
    const zoneOf = (x: number, y: number) => zoneAt(x, y, world.w, world.h);
    stones = world.atlas!.locations.filter((l) => l.kind === 'waystone').map((loc) => ({ zone: zoneOf(loc.x + 0.5, loc.y + 0.5), loc }));
    arena = world.atlas!.locations.find((l) => l.kind === 'zone_boss' && zoneOf(l.x + 0.5, l.y + 0.5) === 'frozen');
    for (let y = 2; y < world.h - 2 && !gate; y++) {
      for (let x = 2; x < world.w - 2 && !gate; x++) {
        if (world.terrainAt(x, y) !== Terrain.ZoneGate || zoneOf(x + 0.5, y + 0.5) !== 'greenwood') continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          // The approach side: a walkable start-zone tile.
          if (world.terrainAt(x + dx, y + dy) !== Terrain.ZoneGate && !tileBlocked(world, x + dx, y + dy, false) && zoneOf(x + dx + 0.5, y + dy + 0.5) === 'start') {
            gate = { x, y, fx: x + dx, fy: y + dy };
            break;
          }
        }
      }
    }
    assert(gate, 'no greenwood gate with a start-side tile');
    assert(stones.length >= 9 && arena && startStone(), `${stones.length} waystones, arena ${!!arena}`);
    return `seed ${cfg.seed}, ${stones.length} waystones, gate ${gate.x},${gate.y}`;
  });

  await step('zones: a level 5 player is stopped at the greenwood gate (correct), level 10 walks through', async () => {
    const g = gate!;
    const tx = g.x + 0.5;
    const ty = g.y + 0.5;
    await setLevel(5);
    const at = await teleport(g.fx + 0.5, g.fy + 0.5);
    await sleep(300);
    let mark = admin.mark();
    admin.send({ t: 'pos', x: (at.x + tx) / 2, y: (at.y + ty) / 2, a: 0 });
    await sleep(250);
    admin.send({ t: 'pos', x: tx, y: ty, a: 0 });
    const c = await admin.waitFor('correct', () => true, { since: mark, timeout: 3000 });
    assert(Math.floor(c.x) !== g.x || Math.floor(c.y) !== g.y, `corrected onto the gate ${c.x},${c.y}`);
    await setLevel(ZONES.greenwood.gate);
    const at2 = await teleport(g.fx + 0.5, g.fy + 0.5);
    await sleep(300);
    mark = admin.mark();
    admin.send({ t: 'pos', x: (at2.x + tx) / 2, y: (at2.y + ty) / 2, a: 0 });
    await sleep(250);
    admin.send({ t: 'pos', x: tx, y: ty, a: 0 });
    await sleep(600);
    const pushed = admin.msgs.slice(mark).some((m) => m.t === 'correct');
    assert(!pushed, 'level 10 corrected at the gate');
    return `stopped at ${c.x.toFixed(1)},${c.y.toFixed(1)}`;
  });

  await step('zones: waystones attune by level, travel costs coins, kept over a reconnect', async () => {
    const start = startStone();
    const frozen = stones.find((s) => s.zone === 'frozen')!;
    await setLevel(20);
    await teleport(frozen.loc.x + 0.5, frozen.loc.y + 1.5);
    let mark = admin.mark();
    admin.send({ t: 'waystoneAttune' });
    const refused = await admin.waitFor('toast', (m) => m.text.includes('Cần cấp'), { since: mark, timeout: 3000 });
    await setLevel(ZONES.frozen.min);
    mark = admin.mark();
    admin.send({ t: 'waystoneAttune' });
    await admin.waitMe((me) => !!me.waystones?.includes('frozen'), { since: mark });
    await teleport(start.loc.x + 0.5, start.loc.y + 1.5);
    mark = admin.mark();
    admin.send({ t: 'waystoneAttune' });
    await admin.waitMe((me) => !!me.waystones?.includes('start'), { since: mark });
    const cost = waystoneCost('frozen');
    await give('coin', cost);
    const before = coins(await admin.waitMe(() => true));
    // Another part of the same run may have fought just before: travel needs a while without fighting.
    let c: Msg<'correct'> | null = null;
    let waited = '';
    for (let i = 0; i < 15 && !c; i++) {
      mark = admin.mark();
      admin.send({ t: 'waystoneTravel', to: 'frozen' });
      const r = await admin.waitMatch((m) => m.t === 'correct' || (m.t === 'toast' && m.level === 'error'), { since: mark, timeout: 3000, what: 'waystone travel' });
      if (r.t === 'correct') c = r;
      else {
        waited = r.t === 'toast' ? r.text : '';
        assert(/đánh nhau/.test(waited), `travel refused: ${waited}`);
        await sleep(1000);
      }
    }
    assert(c, `travel still refused: ${waited}`);
    if (waited) console.log(`  (waystone travel first refused: ${waited})`);
    assert(Math.hypot(c.x - frozen.loc.x, c.y - frozen.loc.y) < 9, `landed ${c.x},${c.y}`);
    await admin.waitMe((m) => coins(m) === before - cost, { since: mark });
    admin.close();
    admin = await Client.open(await login('admin', ADMIN_PASSWORD), 'admin');
    ctx.clients.push(admin);
    const again = await admin.waitMe((m) => !!m.waystones, { since: 0, timeout: 10_000 });
    assert(again.waystones!.includes('frozen') && again.waystones!.includes('start'), `after reconnect ${again.waystones}`);
    return `"${refused.text}"; ${cost} coins`;
  });

  await step('zones: drinking the frost ward sets SelfState.wards.cold', async () => {
    await give('ward_frost', 1);
    const me0 = await admin.waitMe((m) => m.inv.some((s) => s?.item === 'ward_frost'));
    const slot = me0.inv.findIndex((s) => s?.item === 'ward_frost');
    const mark = admin.mark();
    admin.send({ t: 'use', slot });
    const me = await admin.waitMe((m) => (m.wards?.cold ?? 0) > 0, { since: mark });
    return `cold ${Math.round(me.wards!.cold!)} s`;
  });

  await step('zones: the frozen zone boss stands in its arena, named in the snapshot', async () => {
    await setLevel(80);
    await teleport(arena!.x + 0.5, arena!.y + arena!.r + 6);
    const snap = await admin.waitFor('snap', (s) => s.monsters.some((m) => m.name === ZONES.frozen.boss), { timeout: 6000 });
    const b = snap.monsters.find((m) => m.name === ZONES.frozen.boss)!;
    await teleport(startStone().loc.x + 0.5, startStone().loc.y + 1.5);
    return `${b.name} (${b.kind})`;
  });
}

// ---------------------------------------------------------------- Standalone run

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-zones-'));
  const clients: Client[] = [];
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ seed: Number(process.env.ZONES_SEED) || 20261222 }, null, 2));
  try {
    await step('start server', async () => {
      await startServer(dataDir);
      return `port ${PORT}`;
    });
    await zonesMode({ dataDir, clients });
  } catch (err) {
    if (!(err instanceof StepFailed)) {
      countFailure();
      console.log('FAIL  unexpected error:', err);
    }
  } finally {
    for (const c of clients) c.close();
    await stopServer();
  }
  if (failureCount()) {
    console.log('\n--- last server log lines ---');
    for (const line of serverLogLines().slice(-30)) console.log(line);
    console.log(`\nSMOKE ZONES FAILED. Data dir kept: ${dataDir}`);
    process.exit(1);
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log('\nSMOKE ZONES PASSED');
  await sleep(10);
  process.exit(0);
}
