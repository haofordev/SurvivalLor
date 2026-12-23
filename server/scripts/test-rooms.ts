/**
 * Rooms of the site buildings (roomgen.ts, npcAi.ts), without a server: npx tsx scripts/test-rooms.ts [seeds…]
 * - every building of the map: door step, a valid plan (props in the floor, no overlaps, every used tile free and reachable
 *   from the door), deterministic, workplaces of its people inside;
 * - no two homes / workplaces of NPCs of the same purpose look the same;
 * - a simulated day in a town and a village: everybody with a building goes in and out by the door; somebody is at work inside
 *   by day, asleep inside at night, and walking outside.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import { DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, NPC_ROLE_DEFS, Terrain, gameHour, siteRoom } from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game } from '../src/game';
import type { SiteRoomPlan } from '../src/roomTypes';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-rooms-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
const errors: string[] = [];
console.log = console.warn = () => {};
console.error = (...a: unknown[]) => void errors.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { generateSiteRoom } = await import('../src/roomgen');

let passed = 0;
const failures: string[] = [];
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failures.push(name);
    out(`FAIL  ${name}: ${(err as Error).message}`);
  }
}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

/** Problems of a plan. */
function planErrors(p: SiteRoomPlan): string[] {
  const bad: string[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= p.w || y >= p.h ? -1 : p.terrain[y * p.w + x]);
  if (p.terrain.length !== p.w * p.h) bad.push('terrain size');
  const solid = new Set<number>();
  const used = new Set<number>();
  for (const pr of p.props) {
    for (let y = pr.y; y < pr.y + pr.h; y++) {
      for (let x = pr.x; x < pr.x + pr.w; x++) {
        if (!pr.solid) continue; // rugs, wall decorations
        const k = y * p.w + x;
        if (at(x, y) !== Terrain.RoomFloor) bad.push(`${pr.k} off the floor at ${x},${y}`);
        if (used.has(k)) bad.push(`${pr.k} overlaps at ${x},${y}`);
        used.add(k);
        solid.add(k);
      }
    }
    if (at(pr.x, pr.y) === -1 || at(pr.x + pr.w - 1, pr.y + pr.h - 1) === -1) bad.push(`${pr.k} off the map`);
  }
  const seen = new Set<number>([p.exit.y * p.w + p.exit.x]);
  const queue = [p.exit];
  if (at(p.exit.x, p.exit.y) !== Terrain.RoomFloor || solid.has(p.exit.y * p.w + p.exit.x)) bad.push('exit blocked');
  for (const t of queue) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [x, y] = [t.x + dx, t.y + dy];
      const k = y * p.w + x;
      if (at(x, y) !== Terrain.RoomFloor || solid.has(k) || seen.has(k)) continue;
      seen.add(k);
      queue.push({ x, y });
    }
  }
  for (const [what, list] of [['work', p.work.map((w) => w.at)], ['rest', p.rest], ['chest', p.chests]] as const) {
    for (const t of list) if (!seen.has(t.y * p.w + t.x)) bad.push(`${what} ${t.x},${t.y} not reachable`);
  }
  for (let i = 0; i < p.terrain.length; i++) if (p.terrain[i] === Terrain.RoomFloor && !solid.has(i) && !seen.has(i)) bad.push(`floor pocket ${i % p.w},${Math.floor(i / p.w)}`);
  return bad;
}

function testSeed(seed: number): void {
  const tag = `[seed ${seed}]`;
  const gen = generateMap(seed);
  const { atlas } = gen;
  const world = World.fromMap(seed, gen);
  const plans = new Map(atlas.sites.map((s) => [s.id, generateSiteRoom(s, seed)]));

  check(`${tag} every building has a sound, deterministic inside`, () => {
    const bad: string[] = [];
    let props = 0;
    let [minA, maxA] = [Infinity, 0];
    for (const s of atlas.sites) {
      const p = plans.get(s.id)!;
      for (const e of planErrors(p)) bad.push(`${s.id} ${s.purpose}: ${e}`);
      if (JSON.stringify(p) !== JSON.stringify(generateSiteRoom(s, seed))) bad.push(`${s.id}: not deterministic`);
      if (!p.props.length) bad.push(`${s.id} ${s.purpose}: empty`);
      props += p.props.length;
      [minA, maxA] = [Math.min(minA, p.w * p.h), Math.max(maxA, p.w * p.h)];
    }
    assert(!bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`);
    return `${plans.size} rooms, ${Math.round(props / plans.size)} props each, ${minA}–${maxA} tiles`;
  });

  check(`${tag} people live and work in buildings; no two workplaces of a trade are furnished alike`, () => {
    const looks = new Map<string, string>();
    let homes = 0;
    let works = 0;
    for (const n of atlas.npcs) {
      if (n.home) homes++;
      if (!n.work) continue;
      works++;
      const p = plans.get(n.work)!;
      assert(p, `${n.name}: no building ${n.work}`);
      assert(p.work.length || p.rest.length, `${n.name}: nowhere to stand in ${n.work}`);
      const key = `${n.role} ${JSON.stringify(p.props)}`;
      const other = looks.get(key);
      assert(!other || other === n.work, `${n.name}'s ${n.work} looks like ${other}`);
      looks.set(key, n.work);
    }
    assert(homes >= atlas.npcs.length * 0.8, `${homes} of ${atlas.npcs.length} have a home`);
    return `${homes} homes and ${works} workplaces for ${atlas.npcs.length} NPCs`;
  });

  // ---- A day
  const game: Game = new GameClass({
    world, players: new Map(), generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`)),
    saveConfig: async () => {},
  });
  game.events.auto = false;
  const { ai } = game.npcs;
  ai.raids.auto = false;
  const ws = { readyState: 1, send: () => {}, close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, { username: 'watcher', salt: '', hash: '', isAdmin: false, createdAt: '' } as Account);
  game.openWorld('test-rooms');
  const p = s.player!;
  p.lookSet = true;
  p.guard = null;

  for (const kind of ['town', 'village', 'outpost'] as const) {
    const set = ai.settlements.find((x) => x.plan.loc.kind === kind);
    if (!set) continue;
    check(`${tag} a day in the ${kind}: in and out by the door, at work inside, asleep inside`, () => {
      [p.x, p.y] = [set.plan.cx, set.plan.cy];
      const doors = new Map(atlas.sites.map((b) => [siteRoom(b.id), b.apron]));
      const went = new Map<string, { in: number; out: number }>(set.npcs.map((n) => [n.id, { in: 0, out: 0 }]));
      const jumps: string[] = [];
      let workIn = 0;
      let slept = 0;
      let outside = 0;
      let samples = 0;
      world.t = 0;
      for (let i = 0; i < 40; i++) (world.simTime += 0.05), ai.update(0.05); // everybody at their place
      const last = new Map(set.npcs.map((n) => [n.id, { x: n.x, y: n.y, room: n.room }]));
      const still = new Map(set.npcs.map((n) => [n.id, { x: n.x, y: n.y, room: n.room, since: world.simTime, max: 0 }]));
      const len = DEFAULT_DAY_SECONDS + DEFAULT_NIGHT_SECONDS;
      const dt = 0.1;
      for (let i = 0; i < len / dt; i++) {
        world.simTime += dt;
        world.t = (i * dt) / len;
        ai.update(dt);
        for (const n of set.npcs) {
          const l = last.get(n.id)!;
          const w = went.get(n.id)!;
          if (l.room !== n.room) {
            n.room ? w.in++ : w.out++;
            const d = doors.get(n.room ?? l.room!)!;
            const o = n.room ? l : n;
            if (Math.hypot(o.x - d.x - 0.5, o.y - d.y - 0.5) > 0.9) jumps.push(`${n.role} ${o.x.toFixed(1)},${o.y.toFixed(1)}`);
          } else if (Math.hypot(n.x - l.x, n.y - l.y) > 0.8) jumps.push(`${n.role} jumped ${Math.hypot(n.x - l.x, n.y - l.y).toFixed(1)}`);
          [l.x, l.y, l.room] = [n.x, n.y, n.room];
          const q = still.get(n.id)!;
          if (q.room !== n.room || Math.hypot(q.x - n.x, q.y - n.y) > 1) Object.assign(q, { x: n.x, y: n.y, room: n.room, since: world.simTime });
          else if (!n.room) q.max = Math.max(q.max, world.simTime - q.since);
        }
        if (i % 100 === 0) {
          samples++;
          const h = gameHour(world.t, game.dayFraction) % 24;
          if (h > 9 && h < 11) workIn += set.npcs.filter((n) => n.room && n.state === 'WORK').length ? 1 : 0;
          if (h > 23 || h < 5) slept = Math.max(slept, set.npcs.filter((n) => n.room && n.act === 'sleep').length);
          outside += set.npcs.filter((n) => !n.room).length;
        }
      }
      assert(!jumps.length, `${jumps.length}: ${jumps.slice(0, 4).join('; ')}`);
      const housed = set.npcs.filter((n) => n.places.home.room && !NPC_ROLE_DEFS[n.role].fighter);
      const never = housed.filter((n) => !went.get(n.id)!.in || !went.get(n.id)!.out);
      assert(!never.length, `never through a door: ${never.map((n) => n.role)}`);
      assert(workIn > 0, 'nobody works inside');
      assert(slept >= housed.length * 0.7, `only ${slept} of ${housed.length} asleep inside`);
      // Nobody stands on one outdoor tile for a third of the day.
      const statues = set.npcs.filter((n) => still.get(n.id)!.max > len / 3);
      assert(!statues.length, `stood outdoors for ever: ${statues.map((n) => `${n.role} ${Math.round(still.get(n.id)!.max)} s`)}`);
      return `${set.npcs.length} NPCs, ${[...went.values()].reduce((a, w) => a + w.in, 0)} times in, ${slept} asleep inside, ${(outside / samples).toFixed(1)} outside on average, longest stand outdoors ${Math.round(Math.max(...[...still.values()].map((q) => q.max)))} s`;
    });
  }

  check(`${tag} NPC positions are free room tiles for the player's room map too`, () => {
    let n = 0;
    for (const o of ai.byId.values()) {
      for (const at of [o.places.home, ...o.places.work, o.places.evening]) {
        if (!at.room) continue;
        const info = game.rooms.get(at.room);
        assert(info, `no room ${at.room}`);
        assert(info.map.isFloor(Math.floor(at.x), Math.floor(at.y)), `${o.role} in ${at.room} at ${at.x},${at.y} is blocked`);
        n++;
      }
    }
    return `${n} spots`;
  });
  game.stop();
}

const args = process.argv.slice(2).map(Number).filter(Number.isFinite);
for (const seed of args.length ? args : [1, 11, 4242]) testSeed(seed);
check('no server errors', () => assert(!errors.length, errors.slice(0, 2).join(' | ')));
out(`\ntest-rooms: ${passed} passed, ${failures.length} failed`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
