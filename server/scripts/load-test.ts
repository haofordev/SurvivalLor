/**
 * Load and synchronization test: a temporary server (load-server.ts) and independent WebSocket players around one house, who walk,
 * fight, build and go in and out of the house and a dungeon. First half by day, second half by night.
 *
 *   npm run load-test -w server                 12 players, 60 s
 *   npm run load-test -w server -- 25 60        25 players, 60 s
 *   LOAD_PORT=3945  LOAD_SEED=5                 port (never 3000), map
 *
 * Reports the simulation step (average, p95, p99, max), event loop delay, CPU, memory, bytes per second and player, and the functions
 * that use the CPU. Checks that players who stand together see the same: snapshots of the same moment (equal `time`) carry the same
 * monsters and players for everyone in view (SEE tiles of both, inside VIEW_RANGE), buildings end up equal, nobody stays visible after
 * leaving, and an undisturbed walking player is never corrected.
 *
 * Roles by turn: walker, fighter, walker, builder, fighter, visitor. Every second walker sprints and gets the network of a bad line:
 * two `pos` messages arrive at once ("bursty"); their corrections are reported apart.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import {
  SnapDecoder,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  POS_SEND_HZ,
  SPRINT_MULT,
  TICK_HZ,
  circleBlocked,
  houseApron,
  moveCircle,
  type C2S,
  type S2C,
} from '../../shared/index';
import type { LoadReport } from './load-server';
import { LiveWorld, SERVER_DIR, sleep, type Msg } from './smoke-lib';

const N = Math.min(40, Number(process.argv[2]) || 12);
const SECONDS = Number(process.argv[3]) || 60;
const PORT = Number(process.env.LOAD_PORT) || 3945;
if (PORT === 3000) throw new Error('port 3000 is the real server');
const SEED = Number(process.env.LOAD_SEED) || 5;
const PASSWORD = 'loadtest';
const SEE = 25;
const AROUND = 12; // everybody stays about this near the house
const TICK_MS = 1000 / TICK_HZ;

type Role = 'walker' | 'fighter' | 'builder' | 'visitor';
const ROLES: Role[] = ['walker', 'fighter', 'walker', 'builder', 'fighter', 'visitor'];

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `: ${detail}` : ''}`);
}

/** What one client saw at one moment. */
interface Seen {
  zone: string;
  x: number;
  y: number;
  monsters: Map<string, string>;
  players: Map<string, string>;
  pos: Map<string, [number, number]>;
}
/** time → client → view. Compared and dropped once every client is past it. */
const moments = new Map<string, Map<Bot, Seen>>();

class Bot {
  ws!: WebSocket;
  world!: LiveWorld;
  wel!: Msg<'welcome'>;
  snap: Msg<'snap'> | null = null;
  private readonly decoder = new SnapDecoder();
  private ground: Uint8Array | undefined;
  snapAt = 0;
  x = 0;
  y = 0;
  zone = '';
  hp = 0;
  /** Until then a correction is expected (hit, moved by the server, new map). */
  disturbedUntil = 0;
  steps = 0;
  corrections: string[] = [];
  bytes = new Map<string, number>();
  worldBytes = 0;
  gaps: number[] = [];
  gates: string[] = [];
  /** When each building message arrived. */
  buildAt = new Map<string, number>();
  nearBuildAt = -1e9;
  correctedAt = -1e9;
  slowUntil = -1e9;
  wasSlow = false;
  hits = 0;
  built = 0;
  visits = 0;
  deaths = 0;
  dir = Math.random() * Math.PI * 2;
  closed = false;

  constructor(
    readonly name: string,
    readonly role: Role | 'admin',
    readonly bursty = false,
  ) {}

  async open(): Promise<void> {
    const admin = this.role === 'admin';
    const res = await fetch(`http://127.0.0.1:${PORT}/api/${admin ? 'login' : 'register'}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: this.name, password: PASSWORD }),
    });
    const auth = (await res.json()) as { token?: string; error?: string };
    if (!auth.token) throw new Error(`${this.name}: ${auth.error ?? res.status}`);
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?lean=1&token=${auth.token}`);
    this.ws.on('message', (d: Buffer) => this.receive(d));
    this.ws.on('error', () => undefined);
    this.ws.on('close', () => (this.closed = true));
    for (let i = 0; i < 100 && !this.snap; i++) await sleep(100);
    if (!this.snap) throw new Error(`${this.name}: no snapshot in 10 s`);
    if (!admin) players.add(this);
    this.send({ t: 'look', look: { body: 'm', skin: 1, hair: 1, hairColor: 1 } });
  }

  send(m: C2S): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private receive(d: Buffer): void {
    let m = JSON.parse(d.toString()) as S2C;
    const now = performance.now();
    this.bytes.set(m.t, (this.bytes.get(m.t) ?? 0) + d.length);
    if (m.t === 'sd') m = this.decoder.apply(m);
    if (m.t === 'welcome') {
      this.wel = m;
      this.world = new LiveWorld(m, this.ground);
      this.world.own = this.name;
      if (m.ground) this.ground = this.world.ground;
      this.x = m.x;
      this.y = m.y;
      this.zone = m.interior ? `room ${m.interior.room}` : m.dungeon ? `dungeon ${m.dungeon.id} ${m.dungeon.floor}` : 'world';
      this.disturbedUntil = now + 1500;
    } else if (m.t === 'correct') {
      // Something was built right in front of them while the step was on its way: the refusal is right.
      if (now - this.nearBuildAt < 400) this.disturbedUntil = now;
      if (now > this.disturbedUntil) {
        this.correctedAt = now;
        this.corrections.push(`(${this.x.toFixed(2)}, ${this.y.toFixed(2)}) → (${m.x.toFixed(2)}, ${m.y.toFixed(2)}) after ${this.steps} steps, status ${JSON.stringify(this.snap?.me.status ?? [])}, stamina ${this.snap?.me.stamina.toFixed(0)}`);
      }
      this.x = m.x;
      this.y = m.y;
      this.disturbedUntil = Math.max(this.disturbedUntil, now + 300); // steps already on the way are refused too
    } else if (m.t === 'snap') {
      if (this.snapAt) this.gaps.push(now - this.snapAt);
      // A slow starts on the server before this client can know it.
      if (!this.wasSlow && m.me.status?.some((e) => e.id === 'slow')) this.disturbedUntil = Math.max(this.disturbedUntil, now + 300);
      this.wasSlow = !!m.me.status?.some((e) => e.id === 'slow');
      this.snapAt = now;
      if (m.me.hp < this.hp) {
        this.disturbedUntil = Math.max(this.disturbedUntil, now + 1500);
        // The dead do not walk: that refusal can arrive just before the snapshot which tells of the death.
        if (m.me.hp <= 0 && now - this.correctedAt < 250) this.corrections.pop();
      }
      this.hp = m.me.hp;
      this.snap = m;
      if (recording && this.role !== 'admin') this.record(m);
    } else {
      if (m.t === 'landmark' && m.lm.id.startsWith('dg')) this.gates.push(m.lm.id);
      if (m.t === 'building' && (m.b.type === 'torch' || m.b.type === 'floor_wood')) {
        this.buildAt.set(m.b.id, this.buildAt.get(m.b.id) ?? now);
        // Who should hear of it now: everybody near it, not somebody just respawning far away.
        if (!nearNew.has(m.b.id)) nearNew.set(m.b.id, [...players].filter((o) => o.zone === 'world' && o.hp > 0 && o.disturbedUntil < now + 1200 && Math.hypot(o.x - m.b.x, o.y - m.b.y) < 40));
      }
      if (m.t === 'building' && Math.hypot(m.b.x + 0.5 - this.x, m.b.y + 0.5 - this.y) < 1.5) this.nearBuildAt = now;
      this.world?.apply(m);
    }
  }

  private record(m: Msg<'snap'>): void {
    const self = m.players.find((p) => p.name === this.name);
    if (!self) return;
    const key = JSON.stringify(m.time);
    let row = moments.get(key);
    if (!row) moments.set(key, (row = new Map()));
    const pos = new Map<string, [number, number]>();
    for (const o of [...m.monsters, ...m.players]) pos.set(o.id, [o.x, o.y]);
    row.set(this, {
      zone: this.zone,
      x: self.x,
      y: self.y,
      monsters: new Map(m.monsters.map((o) => [o.id, `${o.kind} ${o.x} ${o.y} ${o.hp}`])),
      players: new Map(m.players.map((o) => [o.id, `${o.name} ${o.x} ${o.y} ${o.hp}`])),
      pos,
    });
  }

  /** One client step of dt seconds towards the current direction (new direction at an obstacle, back when far from the house). */
  walk(home: { x: number; y: number }, dt: number, sprint: boolean, send: boolean): void {
    if (this.zone === 'world' && Math.hypot(this.x - home.x, this.y - home.y) > AROUND) this.dir = Math.atan2(home.y - this.y, home.x - this.x) + (Math.random() - 0.5);
    else if (Math.random() < 0.02) this.dir += (Math.random() - 0.5) * 2;
    // Slowed (venom, webs): walk slower at once, as the game client does.
    const slow = (this.snap?.me.status ?? []).filter((e) => e.id === 'slow').length > 0;
    if (slow) this.slowUntil = performance.now() + 300;
    const len = PLAYER_SPEED * (sprint ? SPRINT_MULT : 1) * (performance.now() < this.slowUntil ? 0.35 : 1) * dt;
    const r = moveCircle(this.world, this.x, this.y, Math.cos(this.dir) * len, Math.sin(this.dir) * len, PLAYER_RADIUS, false);
    if (Math.hypot(r.x - this.x, r.y - this.y) < len * 0.4) this.dir = Math.random() * Math.PI * 2;
    if (circleBlocked(this.world, r.x, r.y, PLAYER_RADIUS, false)) return;
    this.x = r.x;
    this.y = r.y;
    this.steps++;
    if (send) this.send({ t: 'pos', x: r.x, y: r.y, a: this.dir, ...(sprint ? { sp: 1 as const } : {}) });
  }
}

const players = new Set<Bot>();
const nearNew = new Map<string, Bot[]>();
let recording = false;
let measuring = false;

// ---------------------------------------------------------------- Bot behaviour

const dead = (b: Bot): boolean => b.hp <= 0;

async function play(b: Bot, home: { x: number; y: number }, gate: string, coreId: string): Promise<void> {
  const dt = 1 / POS_SEND_HZ;
  let last = performance.now();
  let nextHit = 0;
  let nextBuild = 0;
  let nextVisit = performance.now() + 2000 + Math.random() * 4000;
  const mine: string[] = [];
  let held: C2S[] = [];
  while (measuring && !b.closed) {
    await sleep(1000 * dt - 4);
    const now = performance.now();
    const real = Math.min(0.12, (now - last) / 1000);
    last = now;
    if (dead(b)) {
      b.deaths++;
      b.disturbedUntil = now + 2500;
      b.send({ t: 'respawn' });
      await sleep(1000);
      // Back into the crowd (they wake up at their own house, far away).
      b.disturbedUntil = performance.now() + 1500;
      admin.send({ t: 'admin', cmd: 'teleport', x: home.x, y: home.y, name: b.name });
      await sleep(400);
      last = performance.now();
      continue;
    }
    if (b.role === 'walker') {
      const me = b.snap!.me;
      const sprint = b.bursty && me.stamina > me.maxStamina * 0.3;
      if (!b.bursty) b.walk(home, real, false, true);
      else {
        // Two steps sent at once: what a line with lost packets or a busy phone does.
        const x = b.x;
        const y = b.y;
        b.walk(home, real, sprint, false);
        if (b.x !== x || b.y !== y) held.push({ t: 'pos', x: b.x, y: b.y, a: b.dir, ...(sprint ? { sp: 1 as const } : {}) });
        if (held.length >= 2) {
          for (const m of held) b.send(m);
          held = [];
        }
      }
      continue;
    }
    if (b.role === 'fighter') {
      const near = b.snap!.monsters.map((m) => ({ m, d: Math.hypot(m.x - b.x, m.y - b.y) })).sort((p, q) => p.d - q.d)[0];
      if (near && near.d < 14) {
        b.dir = Math.atan2(near.m.y - b.y, near.m.x - b.x);
        if (near.d > 1.2) b.walk(home, real * 0.95, false, true);
        else if (now >= nextHit) {
          nextHit = now + 650;
          b.hits++;
          b.send({ t: 'attack', a: b.dir });
        }
      } else b.walk(home, real, false, true);
      continue;
    }
    if (b.role === 'builder') {
      b.walk(home, real, false, true);
      if (now >= nextBuild) {
        nextBuild = now + 700;
        const tx = Math.floor(b.x) + Math.round((Math.random() - 0.5) * 6);
        const ty = Math.floor(b.y) + Math.round((Math.random() - 0.5) * 6);
        if (mine.length < 25) {
          b.built++;
          b.send({ t: 'build', type: Math.random() < 0.5 ? 'torch' : 'floor_wood', x: tx, y: ty });
        }
        for (const [id, o] of b.world.buildings) if (o.owner === b.name && !mine.includes(id) && (o.type === 'torch' || o.type === 'floor_wood')) mine.push(id);
        const old = b.world.buildings.get(mine[0]!);
        if (mine.length >= 12 && old && Math.hypot(old.x - b.x, old.y - b.y) < 2.5) b.send({ t: 'demolish', id: mine.shift()! });
      }
      continue;
    }
    // Visitors: into the house or the dungeon, look around, out again.
    if (b.zone === 'world') {
      b.walk(home, real, false, true);
      if (now < nextVisit) continue;
      nextVisit = now + 6000;
      const inside = b.visits % 2 === 0;
      admin.send({ t: 'admin', cmd: 'teleport', x: home.x, y: home.y, name: b.name });
      b.disturbedUntil = now + 2500;
      await sleep(400);
      b.send(inside ? { t: 'enter', id: coreId } : { t: 'dungeonEnter', id: gate, floor: 1 });
      await sleep(400);
      if (b.zone !== 'world') b.visits++;
    } else {
      const exit = b.wel.interior?.exit ?? b.wel.dungeon?.exit ?? { x: b.x, y: b.y };
      if (now < nextVisit - 1500) {
        if (Math.hypot(b.x - exit.x - 0.5, b.y - exit.y - 0.5) > 2) b.dir = Math.atan2(exit.y + 0.5 - b.y, exit.x + 0.5 - b.x);
        b.walk(home, real, false, true);
      } else if (now >= nextVisit) {
        b.send(b.wel.interior ? { t: 'leave' } : { t: 'dungeonLeave' });
        nextVisit = now + 4000;
        await sleep(400);
      }
    }
    last = performance.now();
  }
}

// ---------------------------------------------------------------- Comparing what they saw

const sync = { moments: 0, pairs: 0, monsters: 0, players: 0, wrong: [] as string[] };

function compareMoments(): void {
  for (const [time, row] of moments) {
    if (row.size < 2) continue;
    sync.moments++;
    const views = [...row];
    for (let i = 0; i < views.length; i++) {
      for (let j = i + 1; j < views.length; j++) {
        const [ba, a] = views[i]!;
        const [bb, b] = views[j]!;
        if (a.zone !== b.zone) {
          // Not in the same place: they must not see each other.
          for (const [n, v] of [[bb, a], [ba, b]] as const) if ([...v.players.values()].some((p) => p.startsWith(`${n.name} `))) sync.wrong.push(`${time}: ${n.name} is seen from another map`);
          continue;
        }
        sync.pairs++;
        for (const kind of ['monsters', 'players'] as const) {
          for (const [one, other, who] of [[a, b, bb], [b, a, ba]] as const) {
            for (const [id, state] of one[kind]) {
              const [x, y] = one.pos.get(id)!;
              if (Math.hypot(x - one.x, y - one.y) > SEE || Math.hypot(x - other.x, y - other.y) > SEE) continue;
              sync[kind]++;
              const theirs = other[kind].get(id);
              if (theirs !== state) sync.wrong.push(`${who.name} has ${theirs ?? 'nothing'} for ${state}`);
            }
          }
        }
      }
    }
  }
  moments.clear();
}

const pct = (list: number[], p: number): number => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))]! : 0;
};
const avg = (list: number[]): number => list.reduce((n, v) => n + v, 0) / Math.max(1, list.length);

// ---------------------------------------------------------------- Run

const dir = fs.mkdtempSync(path.join(process.env.LOAD_TMP ?? os.tmpdir(), 'wso-load-'));
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ seed: SEED }));
const server = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), 'scripts/load-server.ts'], {
  cwd: SERVER_DIR,
  env: { ...process.env, PERMADEATH: '0', PORT: String(PORT), DATA_DIR: dir, ADMIN_PASSWORD: PASSWORD },
  stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  windowsHide: true,
});
const serverLog: string[] = [];
for (const s of [server.stdout!, server.stderr!]) s.on('data', (d: Buffer) => serverLog.push(d.toString()));
process.on('exit', () => server.kill());

const admin = new Bot('admin', 'admin');
const bots: Bot[] = [];

async function main(): Promise<void> {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null || i > 150) throw new Error(`server did not start:\n${serverLog.join('').slice(-2000)}`);
    if (await fetch(`http://127.0.0.1:${PORT}/`).then(() => true, () => false)) break;
    await sleep(200);
  }
  await admin.open();
  let walkers = 0;
  for (let i = 0; i < N; i++) {
    const role = ROLES[i % ROLES.length]!;
    const b = new Bot(`bot${String(i).padStart(2, '0')}`, role, role === 'walker' && walkers++ % 2 === 1);
    await b.open();
    bots.push(b);
  }
  const host = bots[0]!;
  const coreId = host.snap!.me.coreId!;
  const core = host.world.buildings.get(coreId);
  if (!core) throw new Error('no house for bot00');
  const apron = houseApron(core);
  const home = { x: apron.x + 0.5, y: apron.y + 0.5 };
  host.send({ t: 'houseAccess', visit: 'all' });
  admin.send({ t: 'admin', cmd: 'setDay', day: 6 });
  admin.send({ t: 'admin', cmd: 'teleport', x: home.x, y: home.y });
  await sleep(500);
  admin.send({ t: 'admin', cmd: 'dungeonGate' });
  for (const b of bots) {
    admin.send({ t: 'admin', cmd: 'setLevel', name: b.name, level: 30 });
    admin.send({ t: 'admin', cmd: 'teleport', x: home.x, y: home.y, name: b.name });
    if (b.role === 'builder') for (const item of ['wood', 'fiber'] as const) admin.send({ t: 'admin', cmd: 'give', name: b.name, item, qty: 2000 });
    await sleep(150);
  }
  await sleep(1500);
  const gate = admin.gates.at(-1) ?? [...admin.wel.landmarks].reverse().find((l) => l.id.startsWith('dg'))?.id ?? '';
  if (!gate) throw new Error('the admin gate did not open');

  console.log(`${N} players for ${SECONDS} s around (${core.x}, ${core.y}), seed ${SEED}`);
  for (const b of bots) {
    b.bytes.clear();
    b.gaps = [];
    b.corrections = [];
    b.buildAt.clear();
    b.disturbedUntil = performance.now() + 1500;
  }
  recording = measuring = true;
  server.send('start');
  const t0 = performance.now();
  const running = bots.map((b) => play(b, home, gate, coreId));
  const kinds = ['wolf', 'zombie', 'forest_wolf', 'venom_spider'] as const;
  let night = false;
  for (let s = 0; performance.now() - t0 < SECONDS * 1000; s++) {
    // Something to fight: about one monster per fighter every 3 s, near the house.
    const near = admin.snap!.monsters.length;
    if (s % 3 === 0 && near < N * 2) {
      for (let k = 0; k < Math.ceil(N / 3); k++) {
        const a = Math.random() * Math.PI * 2;
        admin.send({ t: 'admin', cmd: 'spawn', kind: kinds[k % kinds.length]!, x: home.x + Math.cos(a) * 9, y: home.y + Math.sin(a) * 9, level: 12 });
      }
    }
    if (!night && performance.now() - t0 > SECONDS * 500) {
      night = true;
      admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    }
    await sleep(1000);
    compareMoments();
  }
  const seconds = (performance.now() - t0) / 1000;
  const report = await new Promise<LoadReport>((resolve) => {
    server.once('message', (m) => resolve(m as LoadReport));
    server.send('report');
  });
  measuring = false;
  await Promise.all(running);
  await sleep(300);
  recording = false;
  compareMoments();

  // ---- numbers
  const { steps, loop, mem } = report;
  const late = steps.filter((v) => v > TICK_MS).length;
  console.log('\nServer');
  console.log(`  simulation step   avg ${avg(steps).toFixed(2)}  p95 ${pct(steps, 0.95).toFixed(2)}  p99 ${pct(steps, 0.99).toFixed(2)}  max ${pct(steps, 1).toFixed(1)} ms  (${steps.length} steps, ${(steps.length / seconds).toFixed(1)}/s, ${late} over ${TICK_MS} ms)`);
  console.log(`  longest pause     ${report.gap.toFixed(0)} ms between steps`);
  if (report.slow.length) console.log(`  slowest steps     ${[...report.slow].sort((a, b) => b.ms - a.ms).slice(0, 6).map((s) => `${s.ms.toFixed(0)} ms (CPU ${s.cpu.toFixed(0)}) at ${s.at.toFixed(0)} s`).join(', ')}`);
  console.log(`  event loop delay  mean ${loop.mean.toFixed(1)}  p95 ${loop.p95.toFixed(1)}  p99 ${loop.p99.toFixed(1)}  max ${loop.max.toFixed(1)} ms`);
  console.log(`  CPU ${(report.cpu * 100).toFixed(0)} % of one core, memory ${(mem.rss / 2 ** 20).toFixed(0)} MB (peak ${(mem.peak / 2 ** 20).toFixed(0)}, heap ${(mem.heap / 2 ** 20).toFixed(0)})`);
  const byType = new Map<string, number>();
  for (const b of bots) for (const [t, n] of b.bytes) byType.set(t, (byType.get(t) ?? 0) + n);
  const rate = (n: number): string => `${(n / N / seconds / 1024).toFixed(1)}`;
  const perBot = bots.map((b) => (b.bytes.get('sd') ?? 0) / seconds / 1024);
  console.log(`  KB/s per player   snap ${avg(perBot).toFixed(1)} (max ${Math.max(...perBot).toFixed(1)}), ${[...byType].filter(([t]) => t !== 'sd').sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} ${rate(n)}`).join(', ')}`);
  console.log('  busiest functions (% of busy time):');
  for (const [name, share] of report.profile ?? []) console.log(`    ${share.toFixed(1).padStart(5)}  ${name}`);

  // ---- synchronization
  console.log('\nSynchronization');
  const sum = (f: (b: Bot) => number): number => bots.reduce((n, b) => n + f(b), 0);
  console.log(`  ${sum((b) => b.steps)} steps, ${sum((b) => b.hits)} hits, ${sum((b) => b.built)} builds, ${sum((b) => b.visits)} visits (house, dungeon), ${sum((b) => b.deaths)} deaths`);
  check('everybody did something', sum((b) => b.hits) > 0 && sum((b) => b.built) > 0 && sum((b) => b.visits) >= 2);
  check('same monsters and players in snapshots of the same moment', sync.pairs > 0 && sync.wrong.length === 0, `${sync.moments} moments, ${sync.pairs} pairs, ${sync.monsters} monsters and ${sync.players} players compared, ${sync.wrong.length} differ${sync.wrong.slice(0, 5).map((w) => `\n        ${w}`).join('')}`);
  const gaps = bots.flatMap((b) => b.gaps);
  check('snapshots arrive steadily (p95 under 200 ms)', pct(gaps, 0.95) < 200, `every ${avg(gaps).toFixed(0)} ms, p95 ${pct(gaps, 0.95).toFixed(0)}, max ${pct(gaps, 1).toFixed(0)}`);

  const outside = bots.filter((b) => b.zone === 'world' && !b.closed);
  const owners = new Set(bots.map((b) => b.name));
  const list = (b: Bot): string => JSON.stringify([...b.world.buildings.values()].filter((o) => owners.has(o.owner ?? '')).map((o) => `${o.id} ${o.type} ${o.x} ${o.y} ${Math.round(o.hp)}`).sort());
  const first = list(outside[0]!);
  check('same buildings for everybody at the end', outside.every((b) => list(b) === first), `${(JSON.parse(first) as string[]).length} buildings, ${outside.length} players outdoors`);
  const spread: number[] = [];
  const stayed = bots.filter((b) => b.role !== 'visitor'); // visitors get what they missed with the welcome
  for (const id of new Set(stayed.flatMap((b) => [...b.buildAt.keys()]))) {
    const there = nearNew.get(id)!.filter((b) => stayed.includes(b));
    const times = there.map((b) => b.buildAt.get(id)).filter((t): t is number => t !== undefined);
    if (there.length > 1) spread.push(times.length === there.length ? Math.max(...times) - Math.min(...times) : Infinity);
  }
  check('a new building reaches everybody within one snapshot (100 ms)', pct(spread, 0.95) <= 100, `${spread.length} buildings, p95 ${pct(spread, 0.95).toFixed(1)} ms, max ${pct(spread, 1).toFixed(1)} ms`);

  const walkers1 = bots.filter((b) => b.role === 'walker' && !b.bursty);
  const wrong1 = walkers1.flatMap((b) => b.corrections.map((c) => `${b.name} ${c}`));
  check('no wrong corrections of walking players', wrong1.length === 0, `${walkers1.reduce((n, b) => n + b.steps, 0)} steps, ${wrong1.length} corrections${wrong1.slice(0, 5).map((w) => `\n        ${w}`).join('')}`);
  const bursty = bots.filter((b) => b.bursty);
  const wrong2 = bursty.flatMap((b) => b.corrections.map((c) => `${b.name} ${c}`));
  check('no wrong corrections on a bursty line while sprinting', wrong2.length === 0, `${bursty.reduce((n, b) => n + b.steps, 0)} steps, ${wrong2.length} corrections${wrong2.slice(0, 3).map((w) => `\n        ${w}`).join('')}`);

  // ---- leaving
  const seeing = (o: Bot): Bot[] => outside.filter((b) => b !== o && b.snap!.players.some((p) => p.name === o.name));
  const gone = outside.reduce((a, b) => (seeing(b).length > seeing(a).length ? b : a));
  const saw = seeing(gone);
  gone.ws.close();
  const left = performance.now();
  let clear = 0;
  while (performance.now() - left < 3000) {
    await sleep(20);
    if (saw.every((b) => !b.snap!.players.some((p) => p.name === gone.name))) {
      clear = performance.now() - left;
      break;
    }
  }
  check('nobody stays visible after leaving', saw.length > 0 && clear > 0 && clear <= 250, `gone for ${saw.length} players after ${clear.toFixed(0)} ms`);
}

try {
  await main();
} catch (err) {
  failed++;
  console.error(err);
  console.error(serverLog.join('').split(/\r?\n/).slice(-15).join('\n'));
} finally {
  measuring = false;
  for (const b of [admin, ...bots]) b.ws?.close();
  const exited = new Promise<void>((r) => server.once('exit', () => r()));
  if (server.exitCode === null) {
    server.kill();
    await Promise.race([exited, sleep(5000)]);
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const errors = serverLog.join('').split(/\r?\n/).filter((l) => /error|exception/i.test(l));
if (errors.length) console.log(`\nServer log errors:\n${errors.slice(0, 10).join('\n')}`);
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
