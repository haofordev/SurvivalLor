/**
 * Gods (server/src/gods.ts, blessings.ts, godTrials.ts, godTrialList.ts): favour, pledges, the 24 trials (a player that sees only the marks
 * and the text plays each to its end; doing nothing loses it), the 24 blessings, seals, the First Lamp, saves.
 *
 *   npm run test-gods -w server [-- seed]      (VERBOSE=1: server log; TRIAL=solara1,thalor: only those)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BUILDINGS, DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, FAVOUR_DAY, GODS, GOD_ORDER, MONSTERS, TRIALS, Terrain, addItem, countItem, emptyInventory, moveCircle,
  type FaithView, type GodId, type S2C, type TrialMark, type TrialView,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-gods-'));
process.env.DATA_DIR = DATA_DIR;
process.env.PERMADEATH = '0';
const VERBOSE = !!process.env.VERBOSE;
const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet = (isError: boolean) => (...args: unknown[]): void => {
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
const { generateMap } = await import('../src/mapgen');
const players = await import('../src/players');
const { refreshEffects } = players;
const { damageMonster, damagePlayer } = await import('../src/combat');
const { canBeTargeted } = await import('../src/status');
const { SEAL_NEEDS, godsFromSave, godsToSave } = await import('../src/gods');

let passed = 0;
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
    const msg = err instanceof CheckError ? err.message : (err as Error).stack ?? String(err);
    failures.push(`${name}: ${msg}`);
    out(`FAIL  ${name}: ${msg}`);
  }
}

interface Client { s: Session; p: Player; msgs: S2C[] }
const account = (username: string): Account => ({ username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() });
const seed = Number(process.argv[2]) || 4242;
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world, players: new Map(), generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')), saveConfig: async () => {},
});
const connect = (name: string): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name));

  return { s, p: s.player as Player, msgs };
};
const A = connect('alice');
game.openWorld('test-gods');
const p = (A.p = A.s.player!);
const G = game.gods;
const atlas = world.atlas!;
world.day = 5;
const send = (m: Record<string, unknown>) => game.handleMessage(A.s, m);
const inner = game as unknown as { lastStep: number; step(): void };
const DT = 0.05;
const step = (sec = DT, day = true): void => {
  for (let i = 0; i < Math.round(sec / DT); i++) {
    if (day) world.t = 0.3;
    inner.lastStep = performance.now() - DT * 1000;
    inner.step();
  }
};
const reset = (level = 80): void => {
  if (G.trials.of(p)) (send({ t: 'leave' }), step());
  if (p.dungeon) game.rooms.takeOut(p);
  Object.assign(p, { dead: false, guard: null, lookSet: true, level, inv: emptyInventory(p.inv.length), status: [], lastCombatSim: -1e9 });
  G.bless.stop(p);
  p.gods = godsFromSave(null);
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
  p.hunger = 100;
  p.surv.thirst = 100;
  p.surv.rest = 100;
  A.msgs.length = 0;
};
const place = (x: number, y: number): void => {
  p.x = x;
  p.y = y;
  p.lastPosAt = performance.now() - 1000;
};
const spots = atlas.spots;
const atShrine = (g: GodId): void => {
  const o = spots.find((q) => (q.kind === 'shrine' || q.kind === 'trial') && q.god === g);
  assert(o, `no shrine of ${g}`);
  place(o.x + 0.5, o.y + 1.6);
};
const last = <T extends S2C['t']>(t: T): Extract<S2C, { t: T }> | undefined => A.msgs.filter((m) => m.t === t).pop() as Extract<S2C, { t: T }> | undefined;
const faith = (): FaithView => G.view(p);
const mobsHere = () => [...(p.dungeon ? game.dungeons.monstersOf(G.trials.running(p)!.a.room.zone)! : game.monsters).values()];

// ---------------------------------------------------------------- Favour

check('every god has a shrine in the world', () => {
  for (const g of GOD_ORDER) atShrine(g);
  assert(spots.filter((o) => o.kind === 'seal' && o.fallen).length === 3, 'three seals');
});

check('pledge: level, shrine, the right god; a deed earns up to the daily cap', () => {
  reset(10);
  atShrine('solara');
  send({ t: 'godPledge', god: 'solara' });
  assert(!p.gods.patron, 'level 10 must not pledge');
  p.level = 20;
  send({ t: 'godPledge', god: 'thalor' });
  assert(!p.gods.patron, "another god's shrine");
  send({ t: 'godPledge', god: 'solara' });
  assert(p.gods.patron === 'solara', 'pledged');
  const what = Object.keys(GODS.solara.deeds)[0] as Parameters<typeof G.deed>[1];
  for (let i = 0; i < 500; i++) G.deed(p, what);
  assert(p.gods.favour.solara === FAVOUR_DAY, `cap ${p.gods.favour.solara}`);
  for (const g of GOD_ORDER) if (g !== 'solara') assert((p.gods.favour[g] ?? 0) <= FAVOUR_DAY / 4, `${g} over a quarter`);
  world.day++;
  G.deed(p, what);
  assert(p.gods.favour.solara! > FAVOUR_DAY, 'next day counts again');
});

check('taboos cost favour; leaving a god keeps a third', () => {
  reset();
  for (const g of GOD_ORDER) {
    const t = GODS[g].taboo;
    if (t === 'none') continue;
    p.gods.patron = g;
    p.gods.favour[g] = 100;
    G.taboo(p, t);
    assert(p.gods.favour[g]! < 100, `${g} ${t}`);
  }
  p.gods.patron = 'durgrim';
  p.gods.favour.durgrim = 90;
  atShrine('durgrim');
  send({ t: 'godPledge', god: null });
  assert(p.gods.patron === null && p.gods.favour.durgrim === 30, `${p.gods.favour.durgrim}`);
});

check('a trial is refused without favour, level or the shrine', () => {
  reset(80);
  p.gods.patron = 'vaelor';
  atShrine('vaelor');
  send({ t: 'godTrial' });
  assert(!G.trials.of(p), 'no favour');
  p.gods.favour.vaelor = 200;
  p.level = 10;
  send({ t: 'godTrial' });
  assert(!G.trials.of(p), 'level');
  p.level = 80;
  place(p.x + 30, p.y);
  send({ t: 'godTrial' });
  assert(!G.trials.of(p), 'far from the shrine');
});

// ---------------------------------------------------------------- Trials: a player who only sees the marks

interface Eyes { v: TrialView; m(id: string): TrialMark | undefined; all(prefix: string): TrialMark[] }
const eyes = (): Eyes => {
  const run = G.trials.running(p)!;
  const marks = run.play.marks();
  return { v: { ...run.play, marks } as unknown as TrialView, m: (id) => marks.find((o) => o.id === id), all: (pre) => marks.filter((o) => o.id.startsWith(pre)) };
};
type Pt = { x: number; y: number };
const dist = (o: Pt) => Math.hypot(o.x - p.x, o.y - p.y);
const act = (o: TrialMark | undefined): boolean => {
  if (!o?.act || dist(o) > 1.6) return false;
  send({ t: 'trialAct', id: o.id });
  return true;
};
/** Walks 1 tick along the shortest way (floor tiles). */
const go = (to: Pt, stop = 0, avoid?: (x: number, y: number) => boolean): boolean => {
  if (dist(to) <= stop) return true;
  const map = G.trials.running(p)!.a.room.map;
  const { w, h } = G.trials.running(p)!.a;
  const tx = Math.floor(to.x);
  const ty = Math.floor(to.y);
  const sx = Math.floor(p.x);
  const sy = Math.floor(p.y);
  let aim = to;
  if (tx !== sx || ty !== sy) {
    const from = new Map<number, number>([[ty * w + tx, -1]]);
    const q = [ty * w + tx];
    for (let i = 0; i < q.length && !from.has(sy * w + sx); i++) {
      const c = q[i]!;
      const cx = c % w;
      const cy = (c - cx) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        const free = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && map.isFloor(x, y) && !map.solidAt?.(x, y) && !(avoid?.(x, y) && !(x === sx && y === sy));
        if (from.has(ny * w + nx) || !free(nx, ny) || (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy)))) continue;
        from.set(ny * w + nx, c);
        q.push(ny * w + nx);
      }
    }
    const n = from.get(sy * w + sx);
    if (n === undefined) {
      if (avoid) return false;
    } else if (n >= 0 && !(n === ty * w + tx && dist(to) < 1.2)) aim = { x: (n % w) + 0.5, y: Math.floor(n / w) + 0.5 };
  }
  const d = dist(aim);
  if (d < 0.01) return true;
  const slow = p.status.some((o) => o.id === 'slow') ? 0.55 : p.status.some((o) => o.id === 'haste') ? 1.35 : 1;
  const v = Math.min(d, 3.5 * slow * DT);
  const r = moveCircle(map, p.x, p.y, ((aim.x - p.x) / d) * v, ((aim.y - p.y) / d) * v, 0.3, true);
  p.x = r.x;
  p.y = r.y;
  return false;
};
/** The real dodge roll (C2S dodge), 2.8 tiles in 0.3 seconds. */
let roll: { a: number; until: number } | null = null;
const dodge = (from: Pt): void => {
  if (roll || p.stamina < p.eff.maxStamina * 0.15) return;
  const to = away(from);
  const a = Math.atan2(to.y - p.y, to.x - p.x);
  send({ t: 'dodge', a });
  roll = { a, until: world.simTime + 0.3 };
};
/** Rolls when a hit is about to land; true = busy rolling. */
const reflex = (): boolean => {
  if (roll && world.simTime >= roll.until) roll = null;
  if (roll) {
    const r = moveCircle(G.trials.running(p)!.a.room.map, p.x, p.y, (Math.cos(roll.a) * 2.8 * DT) / 0.3, (Math.sin(roll.a) * 2.8 * DT) / 0.3, 0.3, true);
    p.x = r.x;
    p.y = r.y;
    return true;
  }
  // The red line of a charge or a beam: out of it, sideways.
  for (const l of A.msgs.slice(-60)) {
    if (l.t !== 'fx' || l.kind !== 'line' || l.x2 === undefined || l.y2 === undefined) continue;
    if (!seen.has(l)) seen.set(l, clock);
    const left = (l.dur ?? 0.8) - (clock - seen.get(l)!);
    const len = Math.hypot(l.x2 - l.x, l.y2 - l.y) || 1;
    const u = { x: (l.x2 - l.x) / len, y: (l.y2 - l.y) / len };
    const side = (p.x - l.x) * -u.y + (p.y - l.y) * u.x;
    if (left <= 0 || Math.abs(side) > 1.1) continue;
    dodge({ x: p.x + u.y * (side >= 0 ? 1 : -1), y: p.y - u.x * (side >= 0 ? 1 : -1) });
    if (roll) return true;
  }
  const m = mobsHere().find((o) => !o.scripted && (o.windUntil ?? 0) > world.simTime && o.windUntil! - world.simTime < 0.16 && dist(o) < 9);
  if (m) dodge({ x: m.x + (p.y - m.y) * 0.8, y: m.y - (p.x - m.x) * 0.8 });
  return !!roll;
};
/** Fair blows: a plain foe of the own level lasts about 4.5 seconds. */
let blow = 0;
const fight = (m: { x: number; y: number; id: string; kind: string } | undefined, walk = true): void => {
  if (!m) return;
  const live = mobsHere().find((o) => o.id === m.id);
  if ((live?.windUntil ?? 0) > world.simTime && dist(m) < 2.6) return void go(away(m), 0.1); // steps back while it winds up
  if (dist(m) > 1.6 && walk) go(m);
  blow += DT;
  if (blow < 0.5 || dist(m) > 1.9) return;
  blow = 0;
  const mob = mobsHere().find((o) => o.id === m.id);
  if (mob) damageMonster(game, mob, (G.trials.running(p)!.a.foePlainHp() / 4.5) * 0.5, { player: p } as never);
};
const near = <T extends Pt>(l: T[]): T | undefined => [...l].sort((a, b) => dist(a) - dist(b))[0];

/** One tick of play for each trial. `mem` starts empty with every attempt. */
type Bot = (e: Eyes, mem: Record<string, any>, t: number) => void;
const BOTS: Record<GodId, [Bot, Bot, Bot]> = {
  solara: [
    (e, mem) => {
      const fire = e.m('fire')!;
      const shade = near(mobsHere());
      const wood = !!fire.act;
      const danger = mobsHere().filter((m) => Math.hypot(m.x - fire.x, m.y - fire.y) < 6)[0];
      if (danger) return fight(danger);
      if (wood && (e.all('w').every((o) => !o.act) || fire.bar! < 0.5)) return void (act(fire) || go(fire, 1.2));
      const pile = near(e.all('w').filter((o) => o.act));
      if (fire.bar! < 0.8 && pile) return void (act(pile) || go(pile, 1));
      if (wood) return void (act(fire) || go(fire, 1.2));
      if (shade) fight(shade);
      void mem;
    },
    (e) => {
      // Leads them: waits while one lags behind.
      const folk = e.all('f').filter((o) => o.look === 'idle' || o.look === 'bad');
      const lag = folk.filter((o) => dist(o) > 2.6);
      if (lag.length) {
        if (dist(lag[0]!) > 3.4) go(lag[0]!);
        return;
      }
      go(e.m('goal')!, 0.5);
    },
    (e, mem) => {
      const shade = mobsHere()[0];
      if (shade) return fight(shade);
      if (e.all('l').every((o) => o.look === 'good')) return void go({ x: 2.5, y: 7.5 }, 0.4);
      // Follows the beam: the last mirror it reached is the one that is wrong.
      const beam = e.all('b');
      const hits = e.all('m').filter((m) => beam.some((b) => Math.hypot(b.to!.x - m.x, b.to!.y - m.y) < 0.3));
      const wrong = hits[hits.length - 1] ?? e.m('m0')!;
      const order = beam.map((b) => e.all('m').find((m) => Math.hypot(b.to!.x - m.x, b.to!.y - m.y) < 0.3)).filter(Boolean) as TrialMark[];
      const m = order[order.length - 1] ?? wrong;
      if (mem.at !== undefined && mem.wait > 0) return void (mem.wait -= DT);
      // From the diagonal: there the player does not stand in the light.
      const side = { x: m.x + (m.x > 10 ? -1 : 1), y: m.y + (m.y > 7.5 ? -1 : 1) };
      if (!go(side, 0.15)) return void (mem.wait = 0.3);
      if (act(m)) (mem.at = m.id), (mem.wait = 0.3);
    },
  ],
  thalor: [
    (e) => void go(e.all('r')[0]!, 0.5),
    (e) => {
      const rock = near(e.all('r'))!;
      const k = e.v.bar!;
      const time = k.label === 'Triều lên' ? 0 : (1 - k.v) * 9;
      const pearl = near(e.all('p'));
      const back = (o: Pt) => Math.min(...e.all('r').map((r) => Math.hypot(r.x - o.x, r.y - o.y))) / 3.5 + dist(o) / 3.5 + 1;
      if (pearl && time > back(pearl)) go(pearl);
      else go(rock, 0.5);
    },
    (e) => {
      const air = e.m('air');
      if (air) go(air, 0.6);
      else fight(mobsHere()[0]);
    },
  ],
  sylvara: [
    (e) => {
      const thirsty = e.all('p').filter((o) => o.bar !== undefined).sort((a, b) => a.bar! - b.bar!)[0];
      if (!thirsty) return;
      if (!thirsty.act) return void (act(e.m('spring')) || go(e.m('spring')!, 1));
      if (!act(thirsty)) go(thirsty, 1);
    },
    (e, mem) => {
      const fold = e.m('fold')!;
      const deer = mobsHere().filter((m) => m.kind === 'deer' && Math.hypot(m.x - fold.x, m.y - fold.y) > 3.2);
      const d = deer.find((m) => m.id === mem.d) ?? near(deer);
      if (!d) return;
      mem.d = d.id;
      const l = Math.hypot(d.x - fold.x, d.y - fold.y);
      const behind = { x: d.x + ((d.x - fold.x) / l) * 2.2, y: d.y + ((d.y - fold.y) / l) * 2.2 };
      behind.x = Math.max(1.5, Math.min(26.5, behind.x));
      behind.y = Math.max(1.5, Math.min(18.5, behind.y));
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(p.y - d.y, p.x - d.x) - Math.atan2(d.y - fold.y, d.x - fold.x)), Math.cos(Math.atan2(p.y - d.y, p.x - d.x) - Math.atan2(d.y - fold.y, d.x - fold.x))));
      // Round it at a distance first, then straight at it.
      if (off < 0.5 || dist(behind) < 0.6) return void go(behind, 0.1);
      const wide = { x: Math.max(1.5, Math.min(26.5, d.x + ((d.x - fold.x) / l) * 4.4)), y: Math.max(1.5, Math.min(18.5, d.y + ((d.y - fold.y) / l) * 4.4)) };
      const far = dist(d) > 4.2 && Math.hypot(wide.x - d.x, wide.y - d.y) > 4.2;
      if (far) go(wide, 0.1, (x, y) => Math.hypot(x + 0.5 - d.x, y + 0.5 - d.y) < 4);
      else go(behind, 0.1, (x, y) => Math.hypot(x + 0.5 - d.x, y + 0.5 - d.y) < 1.6);
    },
    (e, mem) => {
      const flowers = e.all('f');
      const mad = e.all('b').filter((o) => o.look === 'bad');
      const b = near(mad);
      if (!b) return;
      // Stands so that a ring of flowers lies between them, and walks round it.
      const f = flowers.find((o) => o.id === mem.f) ?? near(flowers)!;
      mem.f = f.id;
      const ang = Math.atan2(f.y - b.y, f.x - b.x);
      go({ x: f.x + Math.cos(ang) * 1.6, y: f.y + Math.sin(ang) * 1.6 }, 0.1);
    },
  ],
  durgrim: [
    (e) => {
      const { v, band } = e.v.bar!;
      if (v > band![0] + 0.02 && v < band![1]) return void (act(e.m('anvil')) || go(e.m('anvil')!, 1.2));
      if (v >= band![1]) return;
      if (dist(e.m('bellows')!) > 1.5) return void go(e.m('bellows')!, 1.2);
      if (v < band![1] - 0.2 || v < band![0]) act(e.m('bellows'));
    },
    (e, mem) => {
      const last = e.all('k').filter((o) => o.id !== 'knock').pop();
      const w = 28;
      const h = 19;
      const cand: Pt[] = (mem.c ??= Array.from({ length: (w - 4) * (h - 4) }, (_, i) => ({ x: 2.5 + (i % (w - 4)), y: 2.5 + Math.floor(i / (w - 4)) })));
      const found = e.all('v').length;
      if (found !== (mem.n ?? 0)) {
        mem.n = found;
        mem.key = '';
        mem.c = Array.from({ length: (w - 4) * (h - 4) }, (_, i) => ({ x: 2.5 + (i % (w - 4)), y: 2.5 + Math.floor(i / (w - 4)) })).filter((o) => e.all('v').every((v) => Math.hypot(v.x - o.x, v.y - o.y) >= 6) && (mem.far ?? []).every((k: TrialMark) => Math.hypot(k.x - o.x, k.y - o.y) >= k.r! - 0.4));
        mem.to = null;
      } else if (last && mem.key !== `${last.x},${last.y}`) {
        mem.key = `${last.x},${last.y}`;
        (mem.far ??= []).push(last);
        mem.c = cand.filter((o) => Math.abs(Math.hypot(last.x - o.x, last.y - o.y) - last.r!) < 0.4);
        mem.to = null;
      }
      const list = mem.c.length ? (mem.c as Pt[]) : cand;
      // The next place to knock: the middle of what is left, or the only one.
      mem.to ??= list.length <= 3 ? near(list) : list[Math.floor(Math.random() * list.length)];
      if (go(mem.to, 0.5)) (send({ t: 'trialAct', id: 'knock' }), (mem.to = null), (mem.c = mem.c.filter((o: Pt) => dist(o) > 0.7)));
    },
    (e) => {
      const at = near(mobsHere());
      const hurt = e.all('c').filter((o) => o.act).sort((a, b) => a.bar! - b.bar!)[0];
      if (at) fight(at);
      else if (hurt && !act(hurt)) go(hurt, 1.5);
    },
  ],
  nyxara: [
    (e, mem) => {
      // Waits out of the cones (seen from where the guards stand now) and goes when the next steps are clear.
      const goal = e.m('candle') ?? e.m('home')!;
      if (goal.act && act(goal)) return;
      const cones = e.all('g');
      const map = G.trials.running(p)!.a.room.map;
      const danger = (x: number, y: number) => cones.some((g) => {
        const d = Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y);
        const off = Math.atan2(y + 0.5 - g.y, x + 0.5 - g.x) - g.cone!.a;
        return d < 1.8 || (d < g.cone!.len + 0.8 && Math.cos(off) > Math.cos(g.cone!.half + 0.35) && sightClear(map, g.x, g.y, x + 0.5, y + 0.5));
      });
      const px = Math.floor(p.x);
      const py = Math.floor(p.y);
      if (danger(px, py)) {
        let best: Pt | null = null;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          const c = { x: px + dx + 0.5, y: py + dy + 0.5 };
          if (map.isFloor(px + dx, py + dy) && !map.solidAt?.(px + dx, py + dy) && !danger(px + dx, py + dy) && (!best || dist(c) < dist(best))) best = c;
        }
        if (best) go(best);
        return;
      }
      go(goal, 0.6, danger);
      void mem;
    },
    (e, mem) => {
      const lit = e.all('n').find((o) => o.look === 'hot');
      if (e.all('n').every((o) => !o.act)) {
        if (mem.play) ((mem.play = false), (mem.seq = []));
        if (lit && lit.id !== mem.was) (mem.seq ??= []).push(lit.id);
        mem.was = lit?.id;
        return;
      }
      mem.play = true;
      const n = e.m(mem.seq[0])!;
      if (act(n)) mem.seq.shift();
      else go(n, 1);
    },
    (e) => {
      const says = e.all('s').map((o) => o.label!);
      const names = ['đỏ', 'xanh', 'vàng'];
      const truths = (d: number) => says.filter((q) => q.includes(names[d]!) === true && (q.includes('không phải') ? false : true)).length + says.filter((q) => q.includes('không phải') && !q.includes(`Cửa ${names[d]!} `)).length;
      const d = [0, 1, 2].find((k) => truths(k) === 1)!;
      const door = e.m(`d${d}`)!;
      if (!act(door)) go(door, 1);
    },
  ],
  vaelor: [
    (_e, _m, t) => duel(t),
    (e) => {
      const eye = e.m('eye')!;
      if (dist(eye) > 0.8) go(eye);
      fight(near(mobsHere()), false);
    },
    (e, _m, t) => {
      const foe = mobsHere()[0]!;
      const sh = e.m('shield');
      // Stays next to him, steps out just before the bolt lands (telegraph 1.3 s).
      const f = redCircle(1.3);
      if (f && f.left < (sh ? 0.75 : 1.3)) return void go(away(f), 0.1);
      if (!sh) return fight(foe);
      if (dist(foe) > 1.7) go(foe);
      void t;
    },
  ],
  morrigan: [
    (e, mem, t) => {
      // Learns the beat of each blade, crosses each when it is down now and three seconds later.
      const beats: Record<string, number> = (mem.beats ??= {});
      for (const b of e.all('b')) {
        if (b.look === 'bad' && !mem[`u${b.id}`]) beats[b.id] = t;
        mem[`u${b.id}`] = b.look === 'bad';
      }
      const next = e.all('b').filter((b) => b.x > p.x - 0.7).sort((a, b) => a.x - b.x)[0];
      if (!next) return void go(e.m('goal')!, 0.3);
      if (next.x - p.x > 1.3) return void go({ x: next.x - 1, y: 4.5 }, 0.05);
      if (p.x > next.x - 0.75) return void go({ x: next.x + 1, y: 4.5 });
      const at = beats[next.id];
      if (at === undefined) return;
      const up = (q: number) => (((q - at) % 3.6) + 3.6) % 3.6 < 1.45 || (((q - at) % 3.6) + 3.6) % 3.6 > 3.55;
      for (let q = t; q < t + 0.75; q += 0.05) if (up(q) || up(q + 3)) return;
      go({ x: next.x + 1, y: 4.5 });
    },
    (e) => {
      const { text } = e.v;
      const sign = e.m('soul')!.label;
      const gate = sign ? (sign.includes('🌼') ? 'rest' : sign.includes('🔗') ? 'atone' : 'forget')
        : /trồng lúa|hải đăng|khỏe cả/.test(text) ? 'rest' : /kẻ cướp|túi thuốc|quay lại/.test(text) ? 'atone' : 'forget';
      if (!act(e.m(gate))) go(e.m(gate)!, 1);
    },
    (e) => {
      if (e.all('s').some((o) => o.bar !== undefined)) return;
      const s = near(e.all('s').filter((o) => o.act));
      const shade = near(mobsHere());
      if (shade && dist(shade) < 1.5) return void go(away(shade), 0.1);
      if (s && !act(s)) go(s, 1);
    },
  ],
  ssethis: [
    (e, mem) => {
      const [hv, wv, hs, ws] = e.m('pot')!.label!.split(/[/·]/).map(Number) as [number, number, number, number];
      const left = { v: wv - hv, s: ws - hs };
      const solve = (v: number, s: number): number[] | null => {
        for (let r = 0; r * 3 <= v && r <= s; r++) for (let b = 0; r * 3 + b * 2 <= v; b++) {
          const g = v - r * 3 - b * 2;
          if (r + g * 2 === s) return [r, g, b];
        }
        return null;
      };
      const n = solve(left.v, left.s);
      assert(n, `no dose for ${left.v}/${left.s}`);
      const jars = e.all('j').filter((_, i) => n[i]! > 0);
      const j = near(jars)!;
      if (!act(j)) go(j, 1);
      void mem;
    },
    (e) => {
      const eye = e.m('eye')!;
      if (eye.look === 'good') go(e.m('goal')!, 0.2);
    },
    (e) => {
      const v = e.all('v').find((o) => o.look === 'good');
      if (!v) return void go({ x: 11.5, y: 8 }, 0.5);
      if (!act(v)) go(v, 1);
    },
  ],
};
const { sightClear } = await import('../src/dungeons');
const away = (o: Pt): Pt => {
  const { w, h } = G.trials.running(p)!.a;
  let best = { x: p.x, y: p.y };
  let bs = -1;
  for (let k = 0; k < 16; k++) {
    const c = { x: p.x + Math.cos((k / 16) * Math.PI * 2) * 2, y: p.y + Math.sin((k / 16) * Math.PI * 2) * 2 };
    if (c.x < 1.4 || c.y < 1.4 || c.x > w - 1.4 || c.y > h - 1.4) continue;
    const s = Math.hypot(c.x - o.x, c.y - o.y);
    if (s > bs) (bs = s), (best = c);
  }
  return best;
};
/** The newest red circle under the player and how long until it lands. */
const seen = new Map<object, number>();
let clock = 0;
const redCircle = (dur: number): (Pt & { left: number }) | null => {
  let out: (Pt & { left: number }) | null = null;
  for (const m of A.msgs.slice(-60)) {
    if (m.t !== 'fx' || m.kind !== 'telegraph') continue;
    if (!seen.has(m)) seen.set(m, clock);
    const left = dur - (clock - seen.get(m)!);
    if (left > 0 && Math.hypot(m.x - p.x, m.y - p.y) < 2.1) out = { x: m.x, y: m.y, left };
  }
  return out;
};
const duel = (_t: number): void => {
  const f = redCircle(1.1);
  if (f) return void go(away(f), 0.1);
  fight(mobsHere()[0]);
};

const TRIES = 6;
const only = process.env.TRIAL;
for (const g of GOD_ORDER) {
  for (const n of [1, 2, 3] as const) {
    if (only && !only.split(',').some((o) => `${g}${n}`.startsWith(o))) continue;
    check(`${g} ${n} "${TRIALS[g][n - 1]!.name}": idle loses, played well wins`, () => {
      const play = (bot: Bot | null): { won: boolean; t: number; text: string } => {
        reset();
        atShrine(g);
        p.gods.patron = g;
        p.gods.rank[g] = n - 1;
        p.gods.favour[g] = 950;
        addItem(p.inv, 'arrow', 50);
        p.hp = Math.round(p.eff.maxHp * 0.7);
        const hp0 = p.hp;
        const at = { x: p.x, y: p.y };
        world.simTime += 100;
        send({ t: 'godTrial' });
        assert(G.trials.of(p), `did not start: ${JSON.stringify(last('toast'))}`);
        assert(p.dungeon && p.hp === p.eff.maxHp, 'in its room at full life');
        const mem: Record<string, unknown> = {};
        let t = 0;
        let text = '';
        clock = 0;
        roll = null;
        seen.clear();
        for (; G.trials.of(p) && t < 260; t += DT) {
          clock += DT;
          text = `${G.trials.of(p)!.text} (hp ${Math.round((100 * p.hp) / p.eff.maxHp)}%)`;
          if (A.msgs.length > 400) A.msgs.splice(0, 300);
          if (bot && !reflex()) bot(eyes(), mem as never, t);
          const was = p.hp;
          step();
          if (process.env.TRACE && p.hp < was - 3) out(`   ${t.toFixed(2)} hp ${Math.round(was)} -> ${Math.round(p.hp)} of ${p.eff.maxHp} status ${p.status.map((o) => o.id)} at ${p.x.toFixed(1)},${p.y.toFixed(1)} fx ${JSON.stringify(A.msgs.filter((m) => m.t === 'fx').slice(-4))}`);
        }
        assert(!G.trials.of(p), `still running after ${Math.round(t)} s: ${G.trials.of(p)?.text}`);
        assert(!p.dead && !p.dungeon, 'alive and outside');
        assert(Math.hypot(p.x - at.x, p.y - at.y) < 3, `put back ${Math.hypot(p.x - at.x, p.y - at.y).toFixed(1)} tiles away`);
        assert(p.level !== 80 || Math.abs(p.hp - hp0) <= p.eff.maxHp * 0.02, `hp ${p.hp} was ${hp0}`);
        assert(countItem(p.inv, 'arrow') === 50, 'arrows back');
        const won = p.gods.rank[g] === n;
        return { won, t, text };
      };
      const idle = play(null);
      assert(!idle.won, `won by standing still (${Math.round(idle.t)} s)`);
      const times: string[] = [];
      for (let i = 0; i < TRIES; i++) {
        const r = play(BOTS[g][n - 1]!);
        times.push(`${r.won ? '✔' : '✖'}${Math.round(r.t)}${r.won ? '' : ` ${r.text}`}`);
        if (r.won) {
          assert(p.gods.blessing, 'a blessing is in use');
          return `idle ${Math.round(idle.t)} s, ${times.join(' ')}`;
        }
      }
      throw new CheckError(`never won: ${times.join(' | ')}`);
    });
  }
}

// ---------------------------------------------------------------- Blessings

const { tileBlocked } = await import('../../shared/index');
const open = ((): Pt => {
  for (let y = 60; y < 700; y += 2) for (let x = 60; x < 700; x += 2) {
    let ok = world.terrainAt(x, y) === Terrain.Grass;
    for (let dy = -4; ok && dy <= 4; dy++) for (let dx = -8; ok && dx <= 8; dx++) ok = !tileBlocked(world, x + dx, y + dy, false) && !world.nodeAt(x + dx, y + dy);
    if (ok) return { x: x + 0.5, y: y + 0.5 };
  }
  throw new Error('no open ground');
})();
const nodes = Array.from({ length: Math.ceil(world.w / 16) * Math.ceil(world.h / 16) }, (_, c) => world.nodesInChunk(c)).flat();
const mob = (kind: Parameters<typeof game.mobs.create>[0], dx: number, dy = 0, hp = 50) => {
  const m = game.mobs.create(kind, open.x + dx, open.y + dy, hp, 0.01, 10);
  m.noBurn = true;
  game.monsters.set(m.id, m);
  return m;
};
const blessed = (id: string): void => {
  reset();
  game.monsters.clear();
  const g = GOD_ORDER.find((k) => GODS[k].blessings.some((b) => b.id === id))!;
  p.gods.patron = g;
  p.gods.rank[g] = 3;
  p.gods.blessing = id;
  place(open.x, open.y);
};
const use = (x = open.x + 3, y = open.y): string => {
  A.msgs.length = 0;
  send({ t: 'blessUse', x, y });
  const t = last('toast') as { text?: string } | undefined;
  return t?.text ?? '';
};
const spent = (id: string) => (p.gods.cd[id] ?? 0) > world.simTime;
const far = (m: Pt, o: Pt = open) => Math.hypot(m.x - o.x, m.y - o.y);

if (!only || only === 'rest') {
  check('sun_lantern lights, water_walk swims, night_veil and beast_peace hide', () => {
    blessed('sun_lantern');
    const { publicState, moverOf } = players;
    assert((publicState(p, null) as { glow?: number }).glow, 'glow');
    blessed('water_walk');
    assert(moverOf(p).boat, 'walks on water');
    blessed('beast_peace');
    const wolf = mob('forest_wolf', 4);
    assert(!canBeTargeted(p, wolf, world.simTime), 'a wolf leaves the player alone');
    wolf.provokeKey = p.key;
    assert(canBeTargeted(p, wolf, world.simTime), 'but not after a blow');
    blessed('night_veil');
    const z = mob('zombie', MONSTERS.zombie.aggroRange * 0.8);
    assert(canBeTargeted(p, z, world.simTime), 'by day');
    world.t = 0.9;
    step(0.6, false);
    z.targetKey = undefined as never;
    z.ai = 'idle' as never;
    z.x = open.x + MONSTERS.zombie.aggroRange * 0.8;
    assert(p.gods.veil && !canBeTargeted(p, z, world.simTime), 'at night only from half as far');
    world.t = 0.3;
  });
  check('second_dawn saves once an hour', () => {
    blessed('second_dawn');
    damagePlayer(game, p, 1e6, { by: 'test' });
    assert(!p.dead && p.hp === 1 && spent('second_dawn'), `dead ${p.dead} hp ${p.hp}`);
    p.guard = null;
    damagePlayer(game, p, 1e6, { by: 'test' });
    assert(p.dead, 'the second time is death');
  });
  check('dawn_ward and stone_wall hold plain monsters back', () => {
    blessed('dawn_ward');
    const m = mob('zombie', 1.5);
    assert(use() === '', 'ward up');
    step(2);
    assert(far(m) > 2.5, `zombie at ${far(m).toFixed(1)}`);
    blessed('stone_wall');
    const z = mob('zombie', 7);
    use(open.x + 3);
    assert(spent('stone_wall'), 'spent');
    z.targetKey = p.key as never;
    z.ai = 'chase' as never;
    step(3);
    assert(z.x > open.x + 3 || Math.abs(z.y - open.y) > 2, `came through: ${(z.x - open.x).toFixed(1)}`);
  });
  check('riptide pulls, stone_gaze stuns who looks, venom_edge cleanses and hides', () => {
    blessed('riptide');
    const m = mob('zombie', 5);
    use(open.x + 1);
    step(0.2);
    assert(far(m) < 3, `still ${far(m).toFixed(1)} away`);
    blessed('stone_gaze');
    const a = mob('zombie', 3);
    a.a = Math.PI;
    const b = mob('zombie', -3);
    b.a = Math.PI;
    use();
    assert(a.status?.some((o) => o.id === 'stun') && !b.status?.some((o) => o.id === 'stun'), 'only the one that looks');
    blessed('venom_edge');
    p.status = [{ id: 'poison', until: world.simTime + 20, power: 1, src: 'x', next: 0 } as never];
    use();
    assert(!p.status.some((o) => o.id === 'poison') && p.status.some((o) => o.id === 'stealth'), JSON.stringify(p.status));
  });
  check('shadow_step, storm_dash, duel_mark, sky_wrath', () => {
    blessed('shadow_step');
    mob('zombie', 5);
    use(open.x + 5);
    assert(p.x > open.x + 5, 'behind it');
    blessed('storm_dash');
    use(open.x + 6);
    assert(Math.abs(p.x - open.x - 4) < 0.5, `${p.x - open.x}`);
    blessed('duel_mark');
    const foe = mob('zombie', 4);
    const other = mob('zombie', -4);
    use(open.x + 4);
    assert(canBeTargeted(p, foe, world.simTime) && !canBeTargeted(p, other, world.simTime), 'the others stay out');
    blessed('sky_wrath');
    const m = mob('zombie', 5);
    const hp = m.hp;
    m.scripted = true;
    use(m.x, m.y);
    for (let i = 0; i < 45; i++) ((m.x = open.x + 5), (m.y = open.y), step());
    assert(m.hp < hp, 'struck');
  });
  check('field_anvil and field_alchemy work anywhere', () => {
    blessed('field_anvil');
    assert(!G.bless.works(p, 'field_anvil'), 'not yet');
    use();
    assert(G.bless.works(p, 'field_anvil') && faith().active, 'open');
    blessed('field_alchemy');
    assert(use().includes('Phòng giả kim'), 'needs a lab');
  });
  check('green_thumb, ore_sense, root_road, ferry_soul, secret_eye, soul_guide, last_words answer', () => {
    blessed('green_thumb');
    assert(use().includes('cây trồng') && !spent('green_thumb'), 'nothing planted');
    blessed('ore_sense');
    const ore = nodes.find((n) => n.kind === 'iron_vein')!;
    place(ore.x + 0.5, ore.y + 1.5);
    use();
    assert((last('sense') as { v?: { marks: unknown[] } })?.v?.marks.length, 'sees a vein');
    blessed('root_road');
    const trees = nodes.filter((n) => n.kind === 'tree' && n.y < 700);
    const t1 = trees[0]!;
    const t2 = trees.find((n) => Math.hypot(n.x - t1.x, n.y - t1.y) > 40)!;
    place(t1.x + 0.5, t1.y + 1.5);
    use();
    assert(p.gods.mark && !spent('root_road') && faith().marked, 'marked for free');
    place(t2.x + 0.5, t2.y + 1.5);
    use();
    assert(far(p, t1) < 6 && spent('root_road'), `out at ${far(p, t1).toFixed(1)}`);
    blessed('ferry_soul');
    assert(use().includes('cột'), 'no stone linked');
    p.waystones = ['start'] as never;
    use();
    assert(spent('ferry_soul'), 'carried');
    blessed('secret_eye');
    const c = [...game.treasures.list()].find((o) => !o.site)!;
    place(c.x + 0.5, c.y + 1.5);
    use();
    assert((last('sense') as { v?: { marks: unknown[] } })?.v?.marks.length, 'sees the chest');
    blessed('soul_guide');
    p.quests.clear();
    assert(use().includes('nhiệm vụ'), 'no quest');
    const q = game.quests.defs.find((o) => {
      p.quests.clear();
      p.quests.set(o.id, { n: 0 } as never);
      const v = game.quests.activeViews(p)[0];
      return v?.tx !== undefined && v.ty! < 700;
    });
    assert(q, 'a quest with a place');
    use();
    assert((last('sense') as { v?: { path?: unknown[] } })?.v?.path?.length, 'a way');
    p.quests.clear();
    blessed('last_words');
    const e = mob('zombie', 2);
    e.tier = 'elite' as never;
    damageMonster(game, e, 1e9, { player: p } as never);
    assert(A.msgs.some((m) => m.t === 'toast'), 'says something');
  });
  check('a blessing of an unwon trial or without a shrine is refused; the cooldown holds', () => {
    blessed('storm_dash');
    use();
    assert(use().includes('hồi sau'), 'on cooldown');
    p.gods.rank.vaelor = 1;
    atShrine('vaelor');
    send({ t: 'godBless', id: 'sky_wrath' });
    assert(p.gods.blessing === 'storm_dash', 'not won yet');
    p.gods.rank.vaelor = 3;
    place(open.x, open.y);
    send({ t: 'godBless', id: 'sky_wrath' });
    assert(p.gods.blessing === 'storm_dash', 'no shrine');
    atShrine('vaelor');
    send({ t: 'godBless', id: 'sky_wrath' });
    assert((p.gods.blessing as string) === 'sky_wrath', 'changed');
  });

  // -------------------------------------------------------------- World state

  check('seal: gifts add up, the ground heals, the state is saved', () => {
    reset();
    const o = spots.find((q) => q.kind === 'seal' && q.fallen === 'morvath')!;
    place(o.x + 0.5, o.y + 1.5);
    world.setTerrain(o.x + 2, o.y + 2, Terrain.Corrupt);
    addItem(p.inv, SEAL_NEEDS[0]!.item, 60);
    send({ t: 'sealGive' });
    assert(Math.round(G.sealPct('morvath')) === 25 && !countItem(p.inv, SEAL_NEEDS[0]!.item), `${G.sealPct('morvath')}`);
    assert(!G.sealRestored(o.id), 'not yet');
    for (const n of SEAL_NEEDS) addItem(p.inv, n.item, n.qty + 5);
    send({ t: 'sealGive' });
    assert(G.sealRestored(o.id) && world.terrainAt(o.x + 2, o.y + 2) === Terrain.Marble, 'healed');
    assert(countItem(p.inv, SEAL_NEEDS[0]!.item) === 65, `took too much: ${countItem(p.inv, SEAL_NEEDS[0]!.item)}`);
  });
  check('the First Lamp goes to the court of who brings it home', () => {
    reset();
    p.gods.patron = 'solara';
    p.gods.rank.solara = 1;
    p.gods.blessing = 'sun_lantern';
    atShrine('solara');
    send({ t: 'godLegend' });
    assert(p.gods.legend.step === 1, 'accepted');
    for (const g of GOD_ORDER.filter((k) => GODS[k].court === 'dusk').slice(0, 3)) {
      atShrine(g);
      send({ t: 'godLegend' });
    }
    assert((p.gods.legend.step as number) === 2, `step ${p.gods.legend.step}`);
    G.onBoss(p, 'fallen_morvath');
    assert((p.gods.legend.step as number) === 3, 'spark');
    atShrine('solara');
    send({ t: 'godLegend' });
    assert((p.gods.legend.step as number) === 3, 'needs oil');
    addItem(p.inv, 'ambrosia', 10);
    send({ t: 'godLegend' });
    assert(faith().legend?.holder === 'dawn' && G.cooldown(p, 100) === 75, JSON.stringify(faith().legend));
  });
  check('save and load: player and world', () => {
    const g = p.gods;
    const back = godsFromSave(JSON.parse(JSON.stringify(godsToSave(g))));
    assert(back.patron === 'solara' && back.blessing === 'sun_lantern' && back.rank.solara === 1, JSON.stringify(back));
    assert(godsFromSave({ patron: 'nobody', favour: { solara: -5, x: 3 }, blessing: 'sky_wrath' }).patron === null, 'bad save');
    const w = JSON.parse(JSON.stringify(G.toSave())) as unknown;
    const other = new (G.constructor as new (g: Game) => typeof G)(game);
    other.load(w);
    assert(other.sealPct('morvath') === 100 && JSON.stringify(other.toSave()) === JSON.stringify(w), 'world state');
    assert(p.gods.rank.solara === 1 && !godsToSave(godsFromSave(null)), 'a new life saves nothing');
  });
  check('leaving, bags and closing during a trial', () => {
    for (const how of ['leave', 'disconnect', 'close'] as const) {
      reset();
      atShrine('durgrim');
      p.gods.patron = 'durgrim';
      p.gods.favour.durgrim = 200;
      p.hp = 100;
      world.simTime += 100;
      send({ t: 'godTrial' });
      assert(G.trials.of(p), `${how}: started`);
      const inv = JSON.stringify(p.inv);
      send({ t: 'discard', slot: 0, qty: 1 });
      assert(JSON.stringify(p.inv) === inv, 'bags are shut');
      if (how === 'leave') (send({ t: 'leave' }), step());
      else if (how === 'close') (game.closeWorld('test'), game.openWorld('test'));
      else {
        game.disconnect(A.s);
        assert(!G.trials.of(p) && !p.dungeon, 'over at once');
        const c = connect('alice');
        A.s = c.s;
        A.msgs.length = 0;
        A.p = c.p;
      }
      assert(!G.trials.of(p) && !p.dungeon && !p.dead, `${how}: over`);
      assert(Math.abs(p.hp - 100) < 15, `${how}: hp ${p.hp}`);
    }
  });
}

assert(!serverErrors.length, serverErrors.slice(0, 3).join('\n'));
out(`\n${passed} passed, ${failures.length} failed`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
