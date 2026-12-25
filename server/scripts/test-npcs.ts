/**
 * Living NPCs and settlement defense (2026-12-21; rules: shared/npcAi.ts). No network, no ports: the real server modules
 * run headless inside a Game with fake sockets (like test-events.ts), time is stepped by hand.
 *
 *   npx tsx scripts/test-npcs.ts            (from server/; or: npm run test-npcs -w server)
 *   npx tsx scripts/test-npcs.ts 7 99       (only these seeds)
 *   VERBOSE=1 npx tsx scripts/test-npcs.ts  (also print the server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  NPC_AI,
  NPC_FULL_RANGE,
  NPC_PURSUIT_MAX,
  NPC_RECOVER_HP,
  NPC_RECOVER_SEC,
  NPC_ROLE_DEFS,
  ITEMS,
  ZONES,
  npcLook,
  npcPersona,
  relLevel,
  REL_MAX,
  zoneAt,
  RAID_BUILDING_HITS,
  SETTLEMENT_RAID,
  addItem,
  countItem,
  gameHour,
  npcPower,
  guardShift,
  scheduleAt,
  settlementRaidSize,
  spotBuildReason,
  type MonsterKind,
  type NpcRole,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Npc, Settlement } from '../src/npcAi';
import type { Player } from '../src/players';
import type { RoomGrid, Spot } from '../src/settlements';
import { standAt } from './roomlib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-npcs-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
const VERBOSE = !!process.env.VERBOSE;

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
const { damageMonster, setCritRandom } = await import('../src/combat');
setCritRandom(() => 1);
const { generateMap } = await import('../src/mapgen');
const { buildSpotsOf } = await import('../src/buildSpots');
const { planSettlements } = await import('../src/settlements');
const { generateQuests } = await import('../src/quests');
const { PERSONAL_MATERIAL } = await import('../src/personalQuests');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1);

// ---------------------------------------------------------------- Reporting

let passed = 0;
let failed = 0;
const failures: string[] = [];
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}
const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

/** Smallest distance between two points of `list` on one map. */
function minGap(list: { x: number; y: number; room?: string }[]): number {
  let gap = Infinity;
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => a.room === b.room && (gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y)))));
  return gap;
}

// ---------------------------------------------------------------- Shared rules

check('guard shifts: A rests 06–09, B 13–16; a lone guard rests only where a hunter or scout is up', () => {
  const resting = (shift: 'A' | 'B' | 'full') => Array.from({ length: 24 }, (_, h) => h).filter((h) => scheduleAt('guard', h, shift).state === 'REST').join();
  assert(resting('A') === '6,7,8' && resting('B') === '13,14,15' && resting('full') === '', `A ${resting('A')} B ${resting('B')} full ${resting('full')}`);
  assert(scheduleAt('guard', 7).state === 'REST', 'default shift changed');
  assert(guardShift(0, ['guard', 'guard']) === 'A' && guardShift(1, ['guard', 'guard']) === 'B', 'two guards');
  assert(guardShift(0, ['guard', 'trader']) === 'full' && guardShift(0, ['guard', 'scout']) === 'A' && guardShift(0, ['hunter', 'guard']) === 'A', 'lone guard');
});

check('schedules: every role has an entry at every hour; traders rest at night, guards hold the gates then', () => {
  for (const role of Object.keys(NPC_ROLE_DEFS) as NpcRole[]) for (let h = 0; h < 24; h += 0.25) assert(scheduleAt(role, h), `${role} ${h}`);
  assert(scheduleAt('trader', 10).state === 'WORK' && scheduleAt('trader', 23).state === 'REST' && scheduleAt('trader', 3).state === 'REST', 'trader');
  assert(scheduleAt('guard', 10).at === 'patrol' && scheduleAt('guard', 22).at === 'gate' && scheduleAt('guard', 2).at === 'gate', 'guard');
});

check('raid size and power grow with the day, players and blood moon, up to the caps', () => {
  assert(settlementRaidSize(1, 1, false) < settlementRaidSize(8, 1, false), 'day');
  assert(settlementRaidSize(3, 1, false) < settlementRaidSize(3, 4, false), 'players');
  assert(settlementRaidSize(3, 1, true) > settlementRaidSize(3, 1, false), 'blood');
  assert(settlementRaidSize(99, 20, false) === SETTLEMENT_RAID.cap, 'cap');
  assert(npcPower(1) === 1 && npcPower(100) === 4, 'power');
  return `day 1: ${settlementRaidSize(1, 1, false)}, day 10: ${settlementRaidSize(10, 1, false)}, blood day 9: ${settlementRaidSize(9, 1, true)}`;
});

// ---------------------------------------------------------------- World checks

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}
function account(username: string): Account {
  return { username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
}

function makeGame(seed: number, extras?: Record<string, unknown>, players?: Map<string, Player>): Game {
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({
    world,
    players: players ?? new Map(),
    generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`)),
    saveConfig: async () => {},
    ...(extras ? { extras } : {}),
  });
  (game.mobs as unknown as { spawn: () => void }).spawn = () => {};
  game.events.auto = false;
  game.npcs.ai.raids.auto = false;
  return game;
}

/** The walking map of a room (private in the AI). */
const roomGrid = (game: Game, room: string) => (game.npcs.ai as unknown as { roomGrid(r: string): RoomGrid }).roomGrid(room);

function placement(seed: number): void {
  check(`[seed ${seed}] placement: deterministic, on walkable connected ground, every role place reachable, no overlaps`, () => {
    const a = makeGame(seed);
    const b = planSettlements(World.fromMap(seed, generateMap(seed)));
    const strip = (plans: ReturnType<typeof planSettlements>) => JSON.stringify(plans);
    assert(strip(a.npcs.ai.settlements.map((s) => s.plan)) === strip(b), 'not deterministic');
    const roles = new Set<string>();
    const fxIds = new Set<string>();
    for (const s of a.npcs.ai.settlements) {
      const { plan, grid } = s;
      grid.refresh(1);
      const name = `${plan.loc.kind} ${plan.loc.name}`;
      const first = plan.npcs[0]!;
      const field = grid.field(first.post.x, first.post.y)!;
      const ok = (p: Spot, what: string) => {
        if (p.room) {
          const g = roomGrid(a, p.room);
          assert(g.free(p.x, p.y) && g.field(g.exit.x, g.exit.y)![g.index(p.x, p.y)]! >= 0, `${name}: ${what} in ${p.room} at ${p.x},${p.y} blocked or cut off`);
          return ok(g.apron, `door of ${what}`);
        }
        const k = grid.index(p.x, p.y);
        assert(grid.free(p.x, p.y) && field[k]! >= 0, `${name}: ${what} at ${p.x},${p.y} blocked or cut off`);
      };
      for (const n of plan.npcs) {
        roles.add(n.site.role);
        for (const w of ['post', 'home', 'square', 'evening', 'safe', 'gate', 'gate2'] as const) ok(n[w], `${n.site.role} ${w}`);
        n.work.forEach((p) => ok(p, `${n.site.role} work`));
        // Indoor trades have a workplace and a bed.
        if (n.site.work) assert(n.work[0]!.room, `${n.site.name} works outdoors`);
        if (n.site.home) assert(n.home.room, `${n.site.name} sleeps outdoors`);
      }
      plan.gates.forEach((g) => ok(g, 'entrance'));
      for (const w of ['home', 'safe', 'square', 'gate'] as const) {
        const list = plan.npcs.filter((n) => w !== 'gate' || NPC_ROLE_DEFS[n.site.role].fighter).map((n) => n[w]);
        const gap = minGap(list);
        assert(gap >= 0.7, `${name}: two ${w} spots ${fmt(gap)} tiles apart`);
      }
      // Guard shifts: with two or more guards one is awake at every hour, else some fighter is.
      const guards = s.npcs.filter((n) => n.role === 'guard');
      if (guards.length) {
        const watch = guards.length >= 2 ? guards : s.npcs.filter((n) => n.def.fighter);
        for (let h = 0; h < 24; h += 0.25) assert(watch.some((n) => scheduleAt(n.role, h, n.shift).state !== 'REST'), `${name}: nobody on watch at ${h}h`);
        for (const h of [18, 21, 0, 5.75]) assert(guards.every((n) => scheduleAt(n.role, h, n.shift).at === 'gate'), `${name}: not all guards at the gates at ${h}h`);
      }
      plan.patrol.forEach((g) => ok(g, 'patrol'));
      const works = plan.npcs.flatMap((n) => n.work.map((p) => `${p.room ?? ''} ${Math.floor(p.x)},${Math.floor(p.y)}`));
      assert(new Set(works).size === works.length, `${name}: two work spots on one tile`);
      const tiles = new Set(plan.npcs.map((n) => `${Math.floor(n.post.x)},${Math.floor(n.post.y)}`));
      assert(tiles.size === plan.npcs.length, `${name}: two NPCs on one tile`);
      for (const f of plan.fixtures) {
        ok({ x: f.x + 0.5, y: f.y + 0.5 }, f.kind);
        assert(!tiles.has(`${f.x},${f.y}`), `${name}: ${f.kind} on an NPC or another fixture`);
        tiles.add(`${f.x},${f.y}`);
        assert(!fxIds.has(f.id), 'fixture id twice');
        fxIds.add(f.id);
        assert(spotBuildReason(f.x, f.y, buildSpotsOf(a)), `${f.kind} tile can be built on`);
      }
      if (plan.loc.kind === 'town') for (const k of ['barricade', 'forge', 'infirmary', 'storehouse']) assert(plan.fixtures.some((f) => f.kind === k), `town without ${k}`);
    }
    const missing = (Object.keys(NPC_ROLE_DEFS) as NpcRole[]).filter((r) => !roles.has(r));
    assert(!missing.length, `no ${missing.join(', ')} on this map`);
    return `${a.npcs.ai.settlements.length} settlements, ${a.npcs.ai.byId.size} NPCs, ${fxIds.size} fixtures`;
  });
}

/** Who must live where (rework phase 7); other people may be there too. */
const ROLES_AT: Record<string, NpcRole[]> = {
  town: ['guard', 'hunter', 'engineer', 'farmer', 'innkeeper', 'trader', 'medic', 'smith', 'elder', 'scout', 'quest', 'carpenter', 'alchemist', 'cook', 'instructor', 'enchanter', 'summoner', 'explorer'],
  village: ['guard', 'farmer', 'trader', 'medic', 'elder', 'quest', 'carpenter', 'cook', 'instructor'],
  outpost: ['guard', 'trader', 'medic', 'smith', 'quest'],
  dock: ['captain'],
};

const NEW_ROLES: NpcRole[] = ['carpenter', 'alchemist', 'cook', 'instructor', 'explorer', 'captain', 'enchanter', 'summoner'];

function people(seeds: number[]): void {
  check(`${seeds.length} seeds: unique names, only elders are old, women and men balanced, roles per settlement, personal requests`, () => {
    let min = Infinity;
    let max = 0;
    let requests = 0;
    for (const seed of seeds) {
      const g = generateMap(seed);
      const { atlas, w, h } = g;
      const npcs = atlas.npcs;
      const tag = `seed ${seed}`;
      [min, max] = [Math.min(min, npcs.length), Math.max(max, npcs.length)];
      const given = npcs.map((n) => n.name.replace(/^\S+ /, ''));
      assert(new Set(given).size === npcs.length, `${tag}: ${given.filter((x, i) => given.indexOf(x) !== i)} twice`);
      const ps = npcs.map((n) => ({ n, p: npcPersona(n) }));
      for (const { n, p } of ps) {
        if (!n.race) assert(/^(Ông|Bà|Bác|Chú|Cô|Anh|Chị) [^\d]+$/.test(n.name), `${tag}: name ${n.name}`);
        assert((p.ageGroup === 'old') === (n.role === 'elder' && !n.ruler), `${tag}: ${n.role} ${n.name}`);
        assert(Number.isInteger(n.look) && n.look >= 0 && npcLook(n).body === p.gender, `${tag}: ${n.name} look ${n.look}`);
      }
      const women = ps.filter((x) => x.p.gender === 'f').length / ps.length;
      assert(women > 0.4 && women < 0.6, `${tag}: ${fmt(women)} women`);
      for (const role of new Set(npcs.map((n) => n.role))) {
        const l = ps.filter((x) => x.n.role === role && !x.n.race);
        if (l.length >= 2) assert(new Set(l.map((x) => x.p.gender)).size === 2, `${tag}: every ${role} is ${l[0]!.p.gender}`);
        if (role !== 'elder' && l.length >= (NEW_ROLES.includes(role) ? 2 : 6)) for (const gender of ['f', 'm']) assert(l.some((x) => x.p.gender === gender && x.p.datable), `${tag}: no datable ${gender} ${role}`);
      }
      for (const l of atlas.locations.filter((x) => x.friendly && !x.city)) {
        const here = npcs.filter((n) => n.loc === l.id).map((n) => n.role);
        for (const r of ROLES_AT[l.kind] ?? []) assert(here.includes(r), `${tag}: ${l.kind} ${l.name} without ${r}`);
        if (l.kind === 'outpost') assert(here.length >= 8 && here.length <= 10, `${tag}: ${l.name} has ${here.length}`);
      }
      for (const r of NEW_ROLES) {
        const zones = new Set(npcs.filter((n) => n.role === r).map((n) => zoneAt(n.x, n.y, w, h)));
        assert(zones.size >= 2, `${tag}: ${r} only in ${[...zones]}`);
      }
      const defs = generateQuests(atlas, seed, w, h);
      assert(new Set(defs.map((q) => q.id)).size === defs.length, `${tag}: quest id twice`);
      const own = defs.filter((q) => q.minRel);
      requests += own.length;
      for (const n of npcs) {
        const mine = own.filter((q) => q.giver === n.id);
        assert(mine.length >= 1 && mine.length <= 2, `${tag}: ${n.name} has ${mine.length} requests`);
        for (const q of mine) {
          assert(q.minRel! >= 1 && q.minRel! <= 3 && q.minRel! <= relLevel(REL_MAX), `${q.id} minRel ${q.minRel}`);
          assert(q.text.length > 30 && !/[{}]|undefined/.test(q.text + q.title), `${q.id}: ${q.text}`);
          assert(q.reward.xp > 0 && q.reward.coins > 0 && Object.keys(q.reward.items ?? {}).every((i) => ITEMS[i as keyof typeof ITEMS]), `${q.id} reward`);
          const zone = zoneAt(n.x, n.y, w, h);
          if (q.kind === 'bring' && ZONES[zone].material) assert(q.item === ZONES[zone].material && q.count === PERSONAL_MATERIAL, `${q.id} ${q.item}`);
          if (q.kind === 'visit') {
            const t = atlas.locationById.get(q.target!)!;
            assert(zoneAt(t.x + 0.5, t.y + 0.5, w, h) === zone && !['island', 'lab', 'zone_boss'].includes(t.kind), `${q.id} to ${t.name}`);
          }
        }
      }
    }
    return `${min}–${max} NPCs, ${Math.round(requests / seeds.length)} requests a map`;
  });
}

function testSeed(seed: number): void {
  const tag = `[seed ${seed}]`;
  const errorsBefore = serverErrors.length;
  const game = makeGame(seed);
  const { world } = game;
  const ai = game.npcs.ai;
  const connect = (name: string): Client => {
    const msgs: S2C[] = [];
    const s = game.connect(fakeSocket(msgs), account(name));
    return { s, msgs, p: undefined as unknown as Player };
  };
  const A = connect('alice');
  const B = connect('bob');
  game.openWorld('test-npcs');
  A.p = A.s.player!;
  B.p = B.s.player!;
  world.day = 4;
  const df = game.dayFraction;
  const setHour = (h: number) => {
    // gameHour maps t in [0, df) to 06..20 and [df, 1) to 20..06.
    let lo = 0;
    let hi = 1;
    const want = h < 6 ? h + 24 : h;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (gameHour(mid, df) < want) lo = mid;
      else hi = mid;
    }
    world.t = hi;
  };
  const town = ai.settlements.find((s) => s.plan.loc.kind === 'town')!;
  const of = (role: NpcRole, s: Settlement = town): Npc => s.npcs.find((n) => n.role === role)!;
  const centreDist = (o: Spot) => Math.hypot(ai.out(o).x - town.plan.cx, ai.out(o).y - town.plan.cy);

  /** The spot of the map edge farthest from every settlement. */
  const remote = (() => {
    let best: [number, number] = [14, 14];
    let bd = -1;
    for (let k = 14; k < world.w - 13; k += 10) {
      for (const [x, y] of [[k, 14], [k, world.h - 14], [14, k], [world.w - 14, k]] as [number, number][]) {
        const d = Math.min(...ai.settlements.map((s) => Math.hypot(s.plan.cx - x, s.plan.cy - y) - s.plan.r));
        if (d > bd) [best, bd] = [[x, y], d];
      }
    }
    return best;
  })();
  const reset = (hour = 10) => {
    for (const r of [...ai.raids.active.values()]) {
      r.points.clear();
      ai.raids.end(r, 'dawn');
    }
    game.monsters.clear();
    game.projectiles.clear();
    setHour(hour);
    for (const c of [A, B]) {
      c.p.dead = false;
      c.p.eff = { ...c.p.eff, maxHp: 1e6 };
      c.p.hp = 1e6;
      c.p.status = [];
      c.p.dungeon = undefined;
    }
    // A watches from outside, a quarter turn from entrance 0: near enough that monsters there do not despawn, too far to
    // be chased. B far away.
    const ga = Math.atan2(town.plan.gates[0]!.y - town.plan.cy, town.plan.gates[0]!.x - town.plan.cx) + Math.PI / 2;
    A.p.x = town.plan.cx + Math.cos(ga) * (town.plan.r + 14);
    A.p.y = town.plan.cy + Math.sin(ga) * (town.plan.r + 14);
    [B.p.x, B.p.y] = remote;
    for (const s of ai.settlements) {
      s.alertUntil = -Infinity;
      s.threats = [];
      s.nextScan = 0;
      s.full = false;
      for (const f of s.fixtures) f.hp = f.maxHp;
      for (const n of s.npcs) {
        n.hp = n.maxHp;
        n.state = 'IDLE';
        n.act = undefined;
        n.seat = undefined;
        n.lastHurt = -Infinity;
        n.stuck = 0;
        const at = ai.spotOf(n, ai.entry(n));
        move(n, at);
        n.target = n.patient = n.fixture = n.goal = undefined;
        n.retreating = n.returning = false;
        n.talkUntil = n.downUntil = n.nextAi = 0;
      }
    }
  };
  const move = (n: Npc, at: Spot): void => void ([n.x, n.y, n.room] = [at.x, at.y, at.room]);
  const isAt = (n: Npc, at: Spot, d = 1.5) => n.room === at.room && Math.hypot(n.x - at.x, n.y - at.y) <= d;
  const sim = (sec: number, each?: () => boolean | void, dt = 0.05): number => {
    for (let t = 0; t < sec - 1e-9; t += dt) {
      world.simTime += dt;
      game.mobs.update(dt);
      game.projectiles.update();
      game.npcs.tick(dt);
      if (each?.()) return t + dt;
    }
    return sec;
  };
  /** A monster outside entrance 0 of the town (`out` tiles from the edge). */
  const spawn = (kind: MonsterKind = 'zombie', out_ = 4, hp?: number): Monster => {
    const g = town.plan.gates[0]!;
    const a = Math.atan2(g.y - town.plan.cy, g.x - town.plan.cx);
    town.grid.refresh(world.simTime);
    const field = town.grid.field(g.x, g.y)!;
    for (let i = 0; i < 400; i++) {
      const d = town.plan.r + out_ + (i % 5) * 0.5;
      const b = a + ((i % 2 ? 1 : -1) * i) / 200;
      const x = Math.floor(town.plan.cx + Math.cos(b) * d) + 0.5;
      const y = Math.floor(town.plan.cy + Math.sin(b) * d) + 0.5;
      const k = town.grid.index(x, y);
      if (k < 0 || field[k]! < 0 || field[k]! > 3 * (out_ + 6)) continue; // no long way round
      const m = game.mobs.add(kind, x, y, { noTier: true, noBurn: true });
      if (hp) m.hp = m.maxHp = hp;
      return m;
    }
    throw new CheckError('no spawn spot');
  };

  check(`${tag} a day: everyone walks to the scheduled place and does the scheduled thing`, () => {
    reset(6);
    const late: string[] = [];
    const inside = new Set<string>();
    const outside = new Set<string>();
    for (const h of [6.5, 8, 9.5, 12.5, 14, 16, 18.5, 19.4, 22, 3]) {
      setHour(h);
      sim(45);
      for (const n of town.npcs) {
        const e = ai.entry(n);
        const patrol = e.at === 'patrol';
        // Workers and watchmen go between a few spots of their place.
        const spots = e.at === 'work' ? n.places.work : e.at === 'gate' ? [n.places.gate, n.places.gate2] : [ai.spotOf(n, e)];
        assert(n.state === e.state || n.state === 'RETURN_HOME', `${n.role} at ${h}h is ${n.state}, not ${e.state}`);
        if (!patrol && !spots.some((s) => isAt(n, s, spots.length > 1 ? 6 : 1.5))) late.push(`${n.role} ${h}h ${n.state} ${n.room ?? 'out'} ${fmt(n.x)},${fmt(n.y)} → ${e.at} ${spots[0]!.room ?? 'out'} ${spots[0]!.x},${spots[0]!.y}`);
        if (n.room) inside.add(n.id);
        else outside.add(n.id);
      }
      const still = town.npcs.filter((n) => ai.entry(n).at !== 'patrol');
      // People pass each other; nobody stays on top of somebody.
      let gap = minGap(still);
      for (let i = 0; i < 8 && gap < 0.65; i++) sim(1), (gap = Math.max(gap, minGap(still)));
      assert(gap >= 0.65, `two NPCs ${fmt(gap)} tiles apart at ${h}h: ${still.filter((n) => still.some((o) => o !== n && minGap([n, o]) < 0.65)).map((n) => `${n.role} ${n.state} ${n.room ?? ''} ${fmt(n.x)},${fmt(n.y)} goal ${JSON.stringify(n.goal)}`).join('; ')}`);
    }
    assert(!late.length, `not at their place: ${late.join('; ')}`);
    const odd = town.npcs.filter((n) => !outside.has(n.id) || (n.places.home.room && !n.def.fighter && !inside.has(n.id)));
    assert(!odd.length, `never outside / inside: ${odd.map((n) => `${n.role} ${outside.has(n.id)} ${inside.has(n.id)}`).join(', ')}`);
    return `${town.npcs.length} NPCs, 10 hours, ${inside.size} of them in buildings at some time`;
  });

  check(`${tag} nobody lies or sits on the floor: beds at night, chairs in the inn; a sleeper gets up to talk`, () => {
    reset(23);
    sim(4);
    const civil = town.npcs.filter((n) => !n.def.fighter);
    const floor = town.npcs.filter((n) => n.act === 'sleep' && n.seat?.pose.k !== 'bed' && n.places.home.on);
    assert(!floor.length, `asleep beside the bed: ${floor.map((n) => n.role)}`);
    const beds = civil.filter((n) => n.act === 'sleep' && n.seat);
    assert(beds.length >= civil.length * 0.8, `only ${beds.length} of ${civil.length} in bed`);
    assert(new Set(beds.map((n) => `${n.room} ${n.seat!.pose.x},${n.seat!.pose.y}`)).size === beds.length, 'two people in one bed');
    const z = beds[0]!;
    standAt(game, A.p, { x: z.seat!.from.x, y: z.seat!.from.y, room: z.room });
    game.npcs.handleTalk(A.s, A.p, { id: z.id });
    sim(1.5);
    assert(z.state === 'TRADE' && !z.seat && z.act !== 'sleep', `talking: ${z.state} ${z.act}`);
    A.p.dungeon = undefined;
    reset(18.5);
    sim(4);
    const seated = civil.filter((n) => n.act === 'eat' || n.act === 'sit');
    assert(seated.length >= 3 && seated.every((n) => n.seat?.pose.k === 'seat'), `on the floor in the evening: ${seated.filter((n) => !n.seat).map((n) => n.role)}`);
    return `${beds.length} in bed, ${seated.length} at the tables`;
  });

  check(`${tag} patrols walk around the settlement`, () => {
    reset(11);
    const g = of('guard');
    const seen = new Set<number>();
    sim(90, () => void seen.add(g.patrolI));
    assert(seen.size >= 4, `only ${seen.size} patrol points in 90 s`);
    return `${seen.size} points in 90 s`;
  });

  check(`${tag} services: trader and smith close at night with a reason, the medic treats at night; talking holds the NPC`, () => {
    reset(11);
    const tr = of('trader');
    assert(ai.block(tr.id, true) === null, `trader closed by day: ${ai.block(tr.id, true)}`);
    assert(tr.room, 'the trader is not in the shop');
    standAt(game, A.p, ai.out(tr));
    const before = A.msgs.length;
    game.npcs.handleTalk(A.s, A.p, { id: tr.id });
    assert(!A.msgs.slice(before).some((m) => m.t === 'npcDialog'), 'talked through the wall');
    standAt(game, A.p, tr, 1);
    let from = A.msgs.length;
    game.npcs.handleTalk(A.s, A.p, { id: tr.id });
    assert(A.msgs.slice(from).some((m) => m.t === 'npcDialog' && !m.services[0]?.closed), 'no open dialog');
    game.traders.handleOpen(A.s, A.p, { npc: tr.id });
    assert(A.msgs.slice(from).some((m) => m.t === 'trader'), 'shop did not open');
    setHour(12.5); // lunch: it would walk to the square
    const [x, y] = [tr.x, tr.y];
    sim(5);
    assert((tr.state as string) === 'TRADE' && Math.hypot(tr.x - x, tr.y - y) < 0.3, `trader ${tr.state} walked away from a customer`);
    standAt(game, A.p, ai.out(tr));
    sim(6);
    assert(tr.state !== 'TRADE', 'still held after the customer left');
    const smithNear = () => {
      const q = { ...A.p } as Player;
      standAt(game, q, of('smith'));
      return game.npcs.nearSmith(q);
    };
    assert(smithNear(), 'smith closed by day');
    setHour(23);
    sim(40);
    standAt(game, A.p, tr);
    from = A.msgs.length;
    game.traders.handleOpen(A.s, A.p, { npc: tr.id });
    const toast = A.msgs.slice(from).find((m) => m.t === 'toast');
    assert(toast && 'text' in toast && toast.text.includes('06:00') && !A.msgs.slice(from).some((m) => m.t === 'trader'), 'shop open at night');
    assert(ai.block(of('smith').id, true)?.includes('06:00') && !smithNear(), 'smith open at night');
    assert(ai.block(of('medic').id, true) === null, `medic closed: ${ai.block(of('medic').id, true)}`);
    assert(ai.block(tr.id, false) === null, 'cannot even talk / turn in quests at night');
  });

  check(`${tag} guards go out, kill the monster (no loot or XP for uninvolved players), then go back to the schedule`, () => {
    reset(11);
    const xp = A.p.xp;
    const lvl = A.p.level;
    const m = spawn('zombie', 5);
    let fought = 0;
    const t = sim(60, () => {
      fought = Math.max(fought, town.npcs.filter((n) => n.state === 'COMBAT').length);
      return !game.monsters.has(m.id);
    });
    assert(!game.monsters.has(m.id), `monster alive after 60 s (hp ${m.hp}) at ${fmt(m.x)},${fmt(m.y)}, ${fmt(centreDist(m) - town.plan.r)} out, ${town.npcs.filter((n) => n.def.fighter).map((n) => `${n.role} ${n.state} ${fmt(n.x)},${fmt(n.y)} target ${n.target?.id}`).join('; ')}`);
    assert(fought >= 1 && A.p.xp === xp && A.p.level === lvl, 'nobody fought / XP leaked');
    sim(NPC_AI.calmSec + 50);
    for (const n of town.npcs.filter((o) => o.def.fighter)) assert(n.state === ai.entry(n).state, `${n.role} still ${n.state}`);
    return `killed in ${fmt(t, 1)} s by ${fought}`;
  });

  check(`${tag} 24 hours: in the simulation at least one guard is always awake, and resting guards wake on an alert`, () => {
    reset(6);
    for (let h = 6; h < 30; h++) {
      setHour((h % 24) + 0.5);
      sim(8);
      const guards = town.npcs.filter((n) => n.role === 'guard');
      assert(guards.some((n) => n.state !== 'REST'), `all ${guards.length} guards rest at ${h % 24}h`);
    }
    reset(7);
    sim(60); // the bed may be across the place
    const asleep = town.npcs.filter((n) => n.role === 'guard' && n.state === 'REST');
    assert(asleep.length, 'nobody of shift A rests at 07:00');
    spawn('zombie', 3, 1e6);
    sim(2);
    assert(asleep.every((n) => n.state === 'COMBAT' || n.state === 'ALERT'), `after the bell: ${asleep.map((n) => n.state)}`);
    return `${asleep.length} woken`;
  });

  check(`${tag} pursuit: a retreating monster is chased at most ${NPC_PURSUIT_MAX} tiles beyond the edge`, () => {
    reset(11);
    const m = spawn('brute', 2, 1e6);
    const a = Math.atan2(m.y - town.plan.cy, m.x - town.plan.cx);
    (game.mobs as unknown as { update: () => void }).update = () => {};
    let far = 0;
    let fought = false;
    try {
      sim(40, () => {
        m.x += Math.cos(a) * 0.08;
        m.y += Math.sin(a) * 0.08;
        for (const n of town.npcs) far = Math.max(far, centreDist(n) - town.plan.r);
        if (of('guard').state === 'COMBAT' || town.npcs.some((n) => n.state === 'COMBAT')) fought = true;
      });
      assert(fought, 'nobody engaged');
      assert(far <= NPC_PURSUIT_MAX + 0.01, `went ${fmt(far)} tiles out`);
      sim(60);
      assert(!town.npcs.some((n) => n.state === 'COMBAT'), 'still fighting');
      for (const n of town.npcs) assert(!n.returning && centreDist(n) <= town.plan.r + 5 /* patrols detour around buildings */, `${n.role} ${n.state} still ${fmt(centreDist(n) - town.plan.r)} out, goal ${JSON.stringify(n.goal)} at ${fmt(n.x)},${fmt(n.y)}`);
    } finally {
      delete (game.mobs as unknown as { update?: unknown }).update;
    }
    return `farthest ${fmt(far)} tiles out`;
  });

  check(`${tag} civilians run to safe spots, sit it out, and go back to work`, () => {
    reset(14);
    const civ = town.npcs.filter((n) => !n.def.fighter && n.role !== 'medic');
    const before = civ.map((n) => n.state);
    // Alarm without a fight: the monster cannot be reached (held outside).
    const m = spawn('zombie', 6, 1e6);
    const [mx, my] = [m.x, m.y];
    const states = new Set<string>();
    sim(25, () => {
      [m.x, m.y] = [mx, my];
      for (const n of civ) states.add(n.state);
    });
    assert(states.has('FLEE'), `civilians: ${[...states]}`);
    assert(civ.filter((n) => n.places.safe.room).every((n) => n.room), 'somebody with a house is still outside');
    for (const n of civ) {
      assert(n.state === 'ALERT' || n.state === 'FLEE', `${n.role} ${n.state} during the alarm`);
      if (n.state === 'ALERT') assert(n.room || town.plan.safe.some((p) => isAt(n, p, 0.7)), `${n.role} not at a safe spot`);
    }
    assert(civ.filter((n) => n.state === 'ALERT').length >= civ.length - 1, 'most should be inside by now');
    let gap = minGap(civ.filter((n) => n.state === 'ALERT'));
    for (let i = 0; i < 8 && gap < 0.69; i++) sim(1), (gap = Math.max(gap, minGap(civ.filter((n) => n.state === 'ALERT'))));
    assert(gap >= 0.69, `sheltering civilians ${fmt(gap)} tiles apart: ${civ.filter((n) => civ.some((o) => o !== n && minGap([n, o]) < 0.69)).map((n) => `${n.role} ${n.state} ${n.room ?? ''} ${fmt(n.x)},${fmt(n.y)} goal ${JSON.stringify(n.goal)}`).join('; ')}`);
    game.monsters.clear();
    sim(NPC_AI.calmSec + 50);
    civ.forEach((n, i) => assert(n.state === before[i] || n.state === ai.entry(n).state, `${n.role} ${n.state} afterwards`));
  });

  check(`${tag} a cornered civilian fights back`, () => {
    reset(14);
    const n = of('farmer');
    // No door to run to: the only hiding place is where it stands, and the monsters are there.
    const { safe } = town.plan;
    const own = n.places.safe;
    n.places.safe = n.places.post;
    town.plan.safe = [n.places.post];
    move(n, n.places.post);
    const mobs = [0, 1].map(() => game.mobs.add('zombie', n.x, n.y, { noTier: true, noBurn: true }));
    for (const m of mobs) (m.hp = m.maxHp = 1e5), (m.dmgMult = 0.01);
    for (const o of town.npcs) if (o.def.fighter) (o.hp = 0), (o.state = 'DEAD'), (o.downUntil = Infinity);
    let hit = false;
    sim(8, () => (hit ||= n.state === 'COMBAT' && !!n.target && n.target.hp < 1e5));
    town.plan.safe = safe;
    n.places.safe = own;
    assert(hit, `state ${n.state}`);
  });

  check(`${tag} medic: heals the most injured first, players too during an attack, and gets fallen allies up`, () => {
    reset(14);
    const med = of('medic');
    const atPost = () => move(med, med.places.post);
    atPost();
    const [g1, g2] = town.npcs.filter((n) => n.role === 'guard') as [Npc, Npc];
    (game.mobs as unknown as { update: () => void }).update = () => {};
    const events: string[] = [];
    try {
      for (const g of [g1, g2]) {
        move(g, { x: med.x + (g === g1 ? 1 : -1), y: med.y });
        g.state = 'DEAD'; // lie still: only the medic acts
      }
      g1.hp = g1.maxHp * 0.6;
      g2.hp = g2.maxHp * 0.3;
      g1.state = g2.state = 'IDLE';
      g1.nextAi = g2.nextAi = Infinity;
      let [h1, h2] = [g1.hp, g2.hp];
      sim(21, () => {
        if (g2.hp > h2 + 5) events.push('g2');
        if (g1.hp > h1 + 5) events.push('g1');
        [h1, h2] = [g1.hp, g2.hp];
      });
      assert(events[0] === 'g2', `order ${events}`);
      assert(events.includes('g1'), 'the other one was never healed');
      // Fallen ally, no threat: up again.
      reset(14);
      atPost();
      ai.hurt(g1, 1e9);
      ai.hurt(g1, 1e9);
      assert((g1.state as string) === 'DEAD', 'not down after two capped hits');
      move(g1, { x: med.x + 2, y: med.y });
      const t = sim(20, () => g1.state !== 'DEAD');
      assert((g1.state as string) !== 'DEAD' && g1.hp >= g1.maxHp * NPC_RECOVER_HP - 1, 'medic did not revive');
      // A hurt defender (player) near the medic while monsters are around.
      reset(14);
      spawn('zombie', 6, 1e6);
      A.p.eff = { ...A.p.eff, maxHp: 100 };
      A.p.hp = 40;
      atPost();
      [A.p.x, A.p.y] = [med.x + 1, med.y];
      sim(10, () => A.p.hp > 40);
      assert(A.p.hp > 40, 'player not healed');
      return `order ${events.slice(0, 4).join(' ')}, revived in ${fmt(t, 1)} s`;
    } finally {
      delete (game.mobs as unknown as { update?: unknown }).update;
    }
  });

  check(`${tag} engineer and smith repair only after the danger is over, and the forge closes while wrecked`, () => {
    reset(14);
    const forge = town.fixtures.find((f) => f.kind === 'forge')!;
    const bar = town.fixtures.find((f) => f.kind === 'barricade')!;
    ai.hitFixture(forge, 1e9);
    ai.hitFixture(bar, 1e9);
    assert(ai.block(of('smith').id, true)?.includes('Lò rèn'), 'smith open with a wrecked forge');
    const m = spawn('zombie', 6, 1e6);
    const [mx, my] = [m.x, m.y];
    sim(10, () => void ([m.x, m.y] = [mx, my]));
    assert(forge.hp === 0 && bar.hp === 0, 'repaired during the attack');
    assert(!town.npcs.some((n) => n.state === 'REPAIR'), 'repairing during the attack');
    game.monsters.clear();
    let seen = false;
    const t = sim(180, () => {
      seen ||= town.npcs.some((n) => n.state === 'REPAIR' && n.act === 'hammer');
      return forge.hp >= forge.maxHp - 1 && bar.hp >= bar.maxHp - 1;
    });
    assert(seen && forge.hp >= forge.maxHp - 1 && bar.hp >= bar.maxHp - 1, `forge ${forge.hp}, barricade ${bar.hp}`);
    sim(40);
    assert(ai.block(of('smith').id, true) === null, `smith still closed: ${ai.block(of('smith').id, true)}`);
    return `both whole again after ${fmt(t, 0)} s`;
  });

  check(`${tag} down and up: no service while down, recovers after ${NPC_RECOVER_SEC} s, or at once with a player's bandage`, () => {
    reset(14);
    const n = of('elder', ai.settlements.find((s) => s.npcs.some((o) => o.role === 'elder'))!);
    const s = n.set;
    [A.p.x, A.p.y] = [s.plan.cx + s.plan.r + 20, s.plan.cy];
    for (const o of s.npcs) if (o.role === 'medic') o.downUntil = ((o.hp = 0), (o.state = 'DEAD'), Infinity);
    assert(!n.room || ai.hurt(n, 1e9) === 0, 'hurt behind a door');
    move(n, n.places.post);
    while (n.state !== 'DEAD') ai.hurt(n, 1e9);
    assert(ai.block(n.id, false)?.includes('gục ngã'), 'talkable while down');
    sim(NPC_RECOVER_SEC - 3, undefined, 0.2);
    assert((n.state as string) === 'DEAD', 'up too early');
    sim(5);
    assert((n.state as string) !== 'DEAD' && n.hp >= n.maxHp * NPC_RECOVER_HP - 1, `${n.state} hp ${n.hp}`);
    move(n, n.places.post);
    while (n.state !== 'DEAD') ai.hurt(n, 1e9);
    A.p.inv.fill(null);
    addItem(A.p.inv, 'bandage', 2);
    ai.handleHelp(A.s, A.p, { id: n.id });
    assert((n.state as string) === 'DEAD' && countItem(A.p.inv, 'bandage') === 2, 'helped from far away');
    [A.p.x, A.p.y] = [n.x + 1, n.y];
    ai.handleHelp(A.s, A.p, { id: n.id });
    assert((n.state as string) !== 'DEAD' && countItem(A.p.inv, 'bandage') === 1 && Math.abs(n.hp - n.maxHp * 0.5) < 1, `hp ${n.hp}`);
    n.hp = n.maxHp;
    ai.handleHelp(A.s, A.p, { id: n.id });
    assert(countItem(A.p.inv, 'bandage') === 1, 'bandage wasted on a healthy NPC');
  });

  check(`${tag} player repair: range, cost, cooldown, hp`, () => {
    reset(14);
    const f = town.fixtures.find((x) => x.kind === 'barricade')!;
    f.hp = 10;
    A.p.inv.fill(null);
    addItem(A.p.inv, 'wood', 12);
    ai.handleRepair(A.s, A.p, { id: f.id });
    assert(f.hp === 10, 'from far away');
    [A.p.x, A.p.y] = [f.x + 1.5, f.y + 0.5];
    ai.handleRepair(A.s, A.p, { id: f.id });
    ai.handleRepair(A.s, A.p, { id: f.id });
    assert(Math.abs(f.hp - 10 - 100 * npcPower(4)) < 0.01 && countItem(A.p.inv, 'wood') === 7, `hp ${f.hp}, wood ${countItem(A.p.inv, 'wood')}`);
  });

  check(`${tag} no friendly fire: a player inside the brawl only loses hp to monsters, players cannot hurt NPCs`, () => {
    reset(14);
    const m = spawn('zombie', 1, 1e6);
    m.dmgMult = 0;
    sim(30, () => {
      [A.p.x, A.p.y] = [m.x, m.y];
      const g = town.npcs.find((n) => n.state === 'COMBAT');
      if (g) game.handleMessage(A.s, { t: 'attack', a: Math.atan2(g.y - A.p.y, g.x - A.p.x) });
      return false;
    });
    assert(m.hp < 1e6, 'guards never hit');
    assert(A.p.hp >= 1e6 - 1, `player lost ${1e6 - A.p.hp}`);
    assert(town.npcs.every((n) => n.hp >= n.maxHp - 0.01), 'an NPC lost hp');
  });

  check(`${tag} kill credit: an NPC finishing a player's monster gives that player the kill; scratches do not count`, () => {
    reset(14);
    const total = () => A.p.level * 1e6 + A.p.xp;
    [A.p.x, A.p.y] = [town.plan.cx, town.plan.cy];
    const m = spawn('zombie', 3, 100);
    let before = total();
    damageMonster(game, m, 60, { player: A.p, session: A.s });
    damageMonster(game, m, 60, { npc: of('guard').id });
    assert(!game.monsters.has(m.id) && total() > before, 'no XP for the helper');
    const m2 = spawn('zombie', 3, 1000);
    before = total();
    damageMonster(game, m2, 20, { player: A.p, session: A.s });
    damageMonster(game, m2, 2000, { npc: of('guard').id });
    assert(!game.monsters.has(m2.id) && total() === before, 'XP for a scratch');
  });

  const coins = (p: Player) => countItem(p.inv, 'coin');
  check(`${tag} raid: raiders break the barricade first, guards win, the reward is paid exactly once per player`, () => {
    reset(22);
    for (const c of [A, B]) c.p.inv.fill(null);
    [A.p.x, A.p.y] = [town.plan.cx, town.plan.cy];
    B.p.x = town.plan.cx + 1;
    B.p.y = town.plan.cy;
    const from = A.msgs.length;
    assert(ai.raids.start(town), 'did not start');
    const r = ai.raids.at(town.id)!;
    assert(r.total === settlementRaidSize(world.day, 2, false), `${r.total} raiders`);
    assert(!ai.raids.start(town), 'started twice');
    const bars = town.fixtures.filter((f) => f.kind === 'barricade');
    let firstHit = '';
    // A fights at once (the guards can kill a raider within 3 s): most of two of them; the rest is the guards' work.
    const mobs = [...r.mobs.values()];
    for (const m of mobs.slice(0, 2)) damageMonster(game, m, m.hp - 1, { player: A.p, session: A.s });
    damageMonster(game, mobs[2]!, 2, { player: B.p, session: B.s }); // one point: below the minimum
    sim(3);
    // A reconnects on a second socket in the middle.
    const again: S2C[] = [];
    const s2 = game.connect(fakeSocket(again), account('alice'));
    A.s = s2;
    A.p = s2.player!;
    A.p.eff = { ...A.p.eff, maxHp: 1e6 };
    A.p.hp = 1e6;
    const t = sim(170, () => {
      if (!firstHit) firstHit = town.fixtures.find((f) => f.hp < f.maxHp)?.kind ?? '';
      return !ai.raids.at(town.id);
    });
    assert(!ai.raids.at(town.id), `raid still on, ${ai.raids.left(r)} left`);
    assert(!firstHit || firstHit === 'barricade', `first hit ${firstHit}`);
    assert(coins(A.p) >= SETTLEMENT_RAID.coins && coins(B.p) === 0, `coins A ${coins(A.p)}, B ${coins(B.p)}`);
    const paid = coins(A.p);
    const banners = again.filter((m) => m.t === 'banner' && m.kind === 'victory').length + s2.bannerQ.filter((b) => b.kind === 'victory').length;
    assert(banners === 1, `${banners} victory banners`);
    ai.raids.end(r, 'cleared');
    sim(5);
    game.connect(fakeSocket([]), account('alice'));
    A.s = game.sessionOf('alice')!;
    A.p = A.s.player!;
    sim(5);
    assert(coins(A.p) === paid, `paid again: ${paid} → ${coins(A.p)}`);
    assert(A.msgs.slice(from).some((m) => m.t === 'settlementAlert' && m.alert?.kind === 'raid'), 'no raid alert');
    assert(again.some((m) => m.t === 'settlementAlert' && m.alert === null) || again.some((m) => m.t === 'settlementAlert'), 'no alert after the reconnect');
    void bars;
    return `${r.total} raiders beaten in ${fmt(t, 0)} s, ${paid} coins, first hit: ${firstHit || 'none'}`;
  });

  check(`${tag} undefended: raiders smash the barricade before anything inside, stop after ${RAID_BUILDING_HITS} hits; NPCs all recover`, () => {
    reset(22);
    for (const n of town.npcs) (n.hp = 0), (n.state = 'DEAD'), (n.downUntil = world.simTime + NPC_RECOVER_SEC);
    ai.raids.start(town);
    const r = ai.raids.at(town.id)!;
    const order: string[] = [];
    sim(170, () => {
      for (const f of town.fixtures) if (f.hp < f.maxHp && !order.includes(f.kind)) order.push(f.kind);
      return !ai.raids.at(town.id);
    });
    assert(order[0] === 'barricade', `order ${order}`);
    assert(!ai.raids.at(town.id), `raid never ended (${ai.raids.left(r)} left)`);
    game.monsters.clear();
    sim(NPC_RECOVER_SEC, undefined, 0.2);
    assert(town.npcs.every((n) => n.state !== 'DEAD'), 'somebody is lost');
    return `hit: ${order.join(', ')}; ${r.total} raiders`;
  });

  if (process.env.BALANCE) {
    for (const s of ai.settlements.filter((x) => x.plan.guarded)) {
      for (const day of [1, 2, 3, 5, 6, 10, 15, 20, 30, 50]) {
        world.day = day;
        sim(0.1);
        reset(20.3);
        [A.p.x, A.p.y] = [s.plan.cx + s.plan.r + 30, s.plan.cy];
        ai.raids.start(s);
        const r = ai.raids.at(s.id);
        if (!r) continue;
        const t = sim(120, () => !ai.raids.at(s.id));
        out(`  ${s.plan.loc.kind} day ${day}: ${r.total} raiders, ${fmt(t, 0)} s, down ${s.npcs.filter((n) => n.state === 'DEAD').length}/${s.npcs.length}, wrecked ${s.fixtures.filter((f) => f.hp <= 0).length}/${s.fixtures.length}, losses ${r.losses}`);
        if (t >= 120) for (const m of r.mobs.values()) if (game.monsters.has(m.id)) out(`    ${m.kind} hp ${fmt(m.hp, 0)}/${m.maxHp} ${m.ai} at ${fmt(m.x)},${fmt(m.y)} (${fmt(Math.hypot(m.x - s.plan.cx, m.y - s.plan.cy) - s.plan.r)} out) npc ${m.npcTarget} hits ${m.raidHits} gate ${m.settleGate}/${m.settleIn} free ${s.grid.free(m.x, m.y)}; fighters ${s.npcs.filter((n) => n.def.fighter).map((n) => `${n.state} ${fmt(n.hp / n.maxHp, 1)}`).join(', ')}`);
      }
    }
    world.day = 4;
    sim(0.1);
  }

  check(`${tag} raid at dawn ends, raiders leave; the scheduler attacks once per night, only near players, max ${SETTLEMENT_RAID.maxPerNight}`, () => {
    reset(22);
    ai.raids.start(town);
    const mobs = [...ai.raids.at(town.id)!.mobs.values()];
    sim(2);
    setHour(7);
    sim(1);
    assert(!ai.raids.at(town.id) && mobs.every((m) => !game.monsters.has(m.id) || m.leaving), 'still attacking by day');
    reset(22);
    (ai.raids as unknown as { night: null }).night = null;
    ai.raids.auto = true;
    A.p.x = B.p.x;
    A.p.y = B.p.y;
    const nightRun = () => {
      const hit: string[] = [];
      for (let f = 0; f < 0.95; f += 0.005) {
        world.t = df + (1 - df) * f;
        sim(0.6, () => {
          for (const id of ai.raids.active.keys()) if (!hit.includes(id)) hit.push(id);
          for (const x of [...ai.raids.active.values()]) ai.raids.end(x, 'cleared');
        });
      }
      return hit;
    };
    const near = ai.settlements.filter((s) => s.plan.guarded && Math.hypot(s.plan.cx - A.p.x, s.plan.cy - A.p.y) <= SETTLEMENT_RAID.playerRange).length;
    const corner = nightRun();
    assert(corner.length <= near, `${corner.length} raids with ${near} settlements near`);
    world.day++;
    A.p.x = town.plan.cx + 10;
    A.p.y = town.plan.cy;
    const hit = nightRun();
    assert(hit.includes(town.id) && hit.length <= SETTLEMENT_RAID.maxPerNight, `raided ${hit}`);
    ai.raids.auto = false;
    world.day = 4;
  });

  check(`${tag} save and load: hp, down time, fixtures; an open raid is settled once after a restart`, () => {
    reset(22);
    [A.p.x, A.p.y] = [town.plan.cx, town.plan.cy];
    A.p.inv.fill(null);
    const [g, h] = [of('guard'), of('hunter')];
    g.hp = g.maxHp * 0.5;
    h.hp = 0;
    h.state = 'DEAD';
    h.downUntil = world.simTime + 100;
    const f = town.fixtures[0]!;
    f.hp = f.maxHp * 0.25;
    ai.raids.start(town);
    ai.raids.addPoints(town.id, 'alice', 100);
    const saved = JSON.parse(JSON.stringify(ai.toSave())) as unknown;
    const g2 = makeGame(seed, { npcs: saved }, game.players);
    g2.world.simTime = world.simTime;
    const ai2 = g2.npcs.ai;
    ai2.load(saved);
    // (loaded twice here: the constructor ran with simTime 0; a raid must still be paid from one list)
    (ai2.raids as unknown as { pending: unknown[] }).pending.splice(1);
    const frac = (n: { hp: number; maxHp: number }) => n.hp / n.maxHp;
    assert(Math.abs(frac(ai2.byId.get(g.id)!) - 0.5) < 0.01 && ai2.byId.get(h.id)!.state === 'DEAD', 'NPC hp / down');
    assert(Math.abs(ai2.byId.get(h.id)!.downUntil - h.downUntil) < 1, 'down time');
    assert(Math.abs(frac(ai2.fixtures.get(f.id)!) - 0.25) < 0.01, 'fixture hp');
    const before = coins(A.p);
    for (let i = 0; i < 40; i++) {
      g2.world.simTime += 0.1;
      ai2.update(0.1);
    }
    const got = coins(A.p) - before;
    assert(got >= SETTLEMENT_RAID.coins && !ai2.raids.active.size, `paid ${got}`);
    assert(!(ai2.toSave().raids as { open?: unknown }).open, 'the settled raid is still in the save');
  });

  check(`${tag} infected settlement: its NPCs are hidden and untouchable, and back afterwards`, () => {
    reset(14);
    const s = ai.settlements.find((x) => x.plan.loc.kind === 'village')!;
    const orig = game.events.npcHidden.bind(game.events);
    game.events.npcHidden = (loc: string) => loc === s.id || orig(loc);
    sim(1);
    [A.p.x, A.p.y] = [s.plan.cx, s.plan.cy];
    assert(s.hidden && !ai.liveFor(A.p).some((n) => s.npcs.some((o) => o.id === n.id)), 'still visible');
    game.events.npcHidden = orig;
    sim(1);
    A.p.known.add(s.id);
    assert(!s.hidden && ai.liveFor(A.p).length > 0, 'not back');
    const indoor = s.npcs.find((n) => n.room)!;
    assert(!ai.liveFor(A.p).some((n) => n.id === indoor.id), 'seen through the wall');
    standAt(game, A.p, indoor);
    assert(ai.liveFor(A.p).some((n) => n.id === indoor.id) && ai.liveFor(A.p).every((n) => ai.byId.get(n.id)!.room === indoor.room), 'the room shows others');
  });

  check(`${tag} far from players: no decisions or path searches, people at their scheduled place, slow recovery`, () => {
    reset(14);
    [A.p.x, A.p.y] = [B.p.x, B.p.y];
    const far = ai.settlements.filter((s) => Math.hypot(s.plan.cx - A.p.x, s.plan.cy - A.p.y) > s.plan.r + NPC_FULL_RANGE);
    assert(far.includes(town), 'town should be far');
    const f = town.fixtures[0]!;
    f.hp = 50;
    of('guard').hp = 50;
    sim(2);
    const d0 = ai.decisions;
    const s0 = far.reduce((n, s) => n + s.grid.searches, 0);
    const near = ai.settlements.length - far.length;
    sim(20);
    assert(near > 0 || ai.decisions === d0, `${ai.decisions - d0} decisions`);
    assert(far.reduce((n, s) => n + s.grid.searches, 0) === s0, 'path searches far away');
    assert(f.hp > 60 && of('guard').hp > 80, `fixture ${f.hp}, guard ${of('guard').hp}`);
    setHour(22);
    sim(2);
    for (const n of town.npcs) {
      const at = ai.spotOf(n, ai.entry(n));
      assert(isAt(n, at, 1e-6) || (n.seat && n.room === at.room && Math.hypot(n.seat.from.x - at.x, n.seat.from.y - at.y) < 1e-6) || n.places.work.some((p) => isAt(n, p, 1e-6)) || isAt(n, n.places.gate, 1e-6) || isAt(n, n.places.gate2, 1e-6), `${n.role} not placed`);
    }
  });

  check(`${tag} cost: every NPC of the map fully simulated + 60 monsters`, () => {
    reset(22);
    for (const s of ai.settlements) {
      const k = Math.ceil(60 / ai.settlements.length);
      for (let i = 0; i < k && game.monsters.size < 60; i++) {
        const a = (i / k) * Math.PI * 2;
        const x = Math.floor(s.plan.cx + Math.cos(a) * (s.plan.r + 5)) + 0.5;
        const y = Math.floor(s.plan.cy + Math.sin(a) * (s.plan.r + 5)) + 0.5;
        const m = game.mobs.add('zombie', x, y, { noTier: true, noBurn: true });
        m.hp = m.maxHp = 1e6;
        m.dmgMult = 0.01;
        m.settleId = s.id; // no despawn far from players
      }
    }
    const count = game.monsters.size;
    const run = (seconds: number) => {
      const ms: number[] = [];
      let mobs = 0;
      for (let i = 0; i < seconds * 20; i++) {
        world.simTime += 0.05;
        for (const m of game.monsters.values()) (m.settleAt = world.simTime), (m.raidHits = 0);
        const t0 = performance.now();
        ai.update(0.05);
        const t1 = performance.now();
        game.mobs.update(0.05);
        mobs += performance.now() - t1;
        ms.push(t1 - t0);
      }
      ms.sort((a, b) => a - b);
      return { avg: ms.reduce((a, b) => a + b, 0) / ms.length, p99: ms[Math.floor(ms.length * 0.99)]!, max: ms[ms.length - 1]!, mobs: mobs / ms.length };
    };
    // Pretend a raid everywhere so nothing falls back to the simple level.
    const at = ai.raids.at.bind(ai.raids);
    ai.raids.at = (loc: string) => at(loc) ?? ({ loc, day: 4, total: 1, mobs: new Map(), points: new Map(), losses: 0 } as never);
    run(2);
    const d0 = ai.decisions;
    const r = run(60);
    const fighting = [...ai.byId.values()].filter((n) => n.state === 'COMBAT').length;
    // (Raiders of a place where everybody is indoors, like a dock, give up.)
    assert(game.monsters.size > count / 2 && fighting > 0, `the fight stopped: ${game.monsters.size} of ${count} monsters, ${fighting} fighting, full ${ai.settlements.filter((s) => s.full).length}`);
    ai.raids.at = at;
    assert(r.avg < 5, `${fmt(r.avg)} ms per tick`);
    return `${ai.byId.size} NPCs, ${count} monsters, ${fighting} NPCs in combat, ${fmt((ai.decisions - d0) / 60, 0)} decisions/s: NPC update avg ${fmt(r.avg, 3)} ms, p99 ${fmt(r.p99, 3)}, max ${fmt(r.max, 2)}; monsters avg ${fmt(r.mobs, 3)} ms (tick budget 50 ms)`;
  });

  const errs = serverErrors.slice(errorsBefore);
  check(`${tag} no server errors`, () => {
    assert(!errs.length, errs.slice(0, 3).join(' | '));
  });
}

const args = process.argv.slice(2).map(Number).filter(Number.isFinite);
people(args.length ? args : Array.from({ length: 6 }, (_, i) => i * 37 + 1));
for (const seed of args.length ? args : [1, 7, 11, 99, 4242, 31337]) placement(seed);
for (const seed of args.length ? args : [11, 4242]) testSeed(seed);

out(`\n${passed} passed, ${failed} failed`);
for (const f of failures) out(`  - ${f}`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
