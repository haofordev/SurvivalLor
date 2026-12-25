/**
 * Reputation with the civilizations (server/src/factions.ts, shared/factions.ts): start values, caps, shares, prices, guards, tribute,
 * race perks, save. Real server modules in a Game with fake sockets.
 *
 *   npm run test-factions -w server      (VERBOSE=1: server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, FACTIONS, FACTION_ORDER, GUARD_WARN_SEC, ITEMS, MONSTERS, OUTLAWS, RACES, RACE_PERKS, REP_RANKS, REP_SOURCES, REP_SPILL,
  addItem, countItem, emptyInventory, factionOfZone, finalPrice, raceOf, relationOf, repRank, scheduleAt, startRep, type FactionId, type MonsterKind, type RaceId, type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-factions-'));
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
const { playerFromSave, playerToSave, refreshEffects } = await import('../src/players');
const { damageMonster, damagePlayer } = await import('../src/combat');
const { SPILL_FLOOR, TRIBUTES, GUARD_MERCY_HP, PRICE_FLOOR, perkOf, sanitizeRep } = await import('../src/factions');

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
game.openWorld('test-factions');
A.p = A.s.player!;
const F = game.factions;
const p = A.p;
const send = (m: Record<string, unknown>) => game.handleMessage(A.s, m);
const step = () => (game as unknown as { step(): void }).step();
const atlas = world.atlas!;
const reset = (race: RaceId = 'human', level = 50) => {
  p.dead = false;
  p.dungeon = undefined;
  p.guard = null;
  p.lookSet = true;
  p.look = { ...p.look, race };
  p.rep = { v: {}, day: world.day, got: {} };
  p.level = level;
  p.inv = emptyInventory(p.inv.length);
  p.status = [];
  p.lastCombatSim = -1e9;
  refreshEffects(p);
  p.hp = p.eff.maxHp;
  p.stamina = p.eff.maxStamina;
};
const place = (x: number, y: number) => {
  p.x = x;
  p.y = y;
  p.lastPosAt = performance.now() - 1000;
};
world.day = 3;
world.t = 0.15;
/** Puts NPC `id` in the open where its site is, with the player beside it. */
const meet = (id: string) => {
  const n = game.npcs.ai.byId.get(id)!;
  const { site } = n.places;
  n.room = undefined;
  [n.x, n.y] = [site.x, site.y];
  place(site.x + 1, site.y);
  return n;
};

check('the first look fixes the race and sends the starting reputation', () => {
  assert(!p.lookSet, 'already looked');
  const from = A.msgs.length;
  send({ t: 'look', look: { ...p.look, race: 'elf' } });
  assert(p.lookSet && p.look.race === 'elf', `race ${p.look.race}`);
  const rep = A.msgs.slice(from).find((m) => m.t === 'rep') as Extract<S2C, { t: 'rep' }> | undefined;
  assert(rep && FACTION_ORDER.every((f) => rep.rep[f] === startRep(f, 'elf')), 'S2C rep');
  send({ t: 'look', look: { ...p.look, race: 'demon' } });
  assert(p.look.race === 'elf', 'the race changed later');
  p.lookSet = false;
  send({ t: 'look', look: { ...p.look, race: 'celestial' } });
  assert(RACES[raceOf(p.look)].playable, 'an unplayable race was accepted');
});

check('data: relations are symmetric, every playable race starts welcome everywhere, every zone people has a capital', () => {
  for (const a of FACTION_ORDER) for (const b of FACTION_ORDER) assert(relationOf(a, b) === relationOf(b, a), `${a} ${b}`);
  for (const r of Object.values(RACES)) if (r.playable) for (const f of FACTION_ORDER) assert(repRank(startRep(f, r.id)).enter, `${r.id} at ${f}`);
  for (const f of FACTION_ORDER) assert(factionOfZone(FACTIONS[f].zones[0]!) === f, f);
  for (const o of Object.values(OUTLAWS)) for (const k of o.kinds) assert(MONSTERS[k], `${o.id}: ${k}`);
});

check('daily caps, shares for allies and rivals, a share never makes an enemy', () => {
  reset();
  const base = F.rep(p, 'dragonspine');
  let got = 0;
  for (let i = 0; i < 100; i++) got += F.repAdd(p, 'dragonspine', undefined, 'outlaw');
  assert(Math.round(got) === REP_SOURCES.outlaw.day && Math.round(F.rep(p, 'dragonspine') - base) === REP_SOURCES.outlaw.day, `cap: ${got}`);
  assert(Math.abs(F.rep(p, 'stoneforge') - startRep('stoneforge', 'human') - got * REP_SPILL.ally) < 1, 'ally share');
  assert(Math.abs(F.rep(p, 'serpent') - startRep('serpent', 'human') - got * REP_SPILL.rival) < 1, 'rival share');
  world.day++;
  assert(F.repAdd(p, 'dragonspine', undefined, 'outlaw') > 0, 'a new day');
  F.set(p, 'serpent', -90);
  F.set(p, 'dragonspine', -900);
  for (let i = 0; i < 40; i++) F.repAdd(p, 'dragonspine', 40, 'story');
  assert(F.rep(p, 'serpent') >= SPILL_FLOOR && F.rank(p, 'serpent').id === 'neutral', `serpent ${F.rep(p, 'serpent')}`);
  assert(F.rep(p, 'dragonspine') <= 1000, 'above the ceiling');
});

check('prices follow the rank, never under the floor, nothing resells at a gain', () => {
  const traders = atlas.npcs.filter((n) => n.role === 'trader' && n.faction);
  assert(traders.length >= 12, `${traders.length} traders`);
  for (const race of ['human', 'goblin'] as RaceId[]) for (const n of traders) {
    reset(race);
    const f = F.ofNpc(n)!;
    let last = Infinity;
    for (const r of REP_RANKS) {
      F.set(p, f, r.at);
      const m = F.buyMult(p, n);
      assert(m <= last && m >= PRICE_FLOOR && F.sellMult(p, n) * 0.5 < m, `${n.id} ${r.id}: ${m}`);
      assert(F.price(p, n, 100) === finalPrice(100, 0, r.at) && F.price(p, n, 0) === 0, 'service price');
      last = m;
    }
  }
  return `${traders.length} traders`;
});

check('rare goods need the rank', () => {
  reset();
  const n = atlas.npcs.find((o) => o.role === 'trader' && o.faction === 'stoneforge' && !o.envoy)!;
  const good = game.traders.info(n.id)!.goods.find((g) => g.rank && !g.noBuy);
  const g = good ?? game.traders.info(n.id)!.goods.find((o) => o.rank);
  assert(g, 'no ranked goods');
  const need = REP_RANKS.find((r) => r.id === g.rank)!;
  meet(n.id);
  const buy = (rep: number) => {
    F.set(p, 'stoneforge', rep);
    addItem(p.inv, 'coin', 9000);
    const had = countItem(p.inv, g.item);
    const from = A.msgs.length;
    send({ t: 'shopBuy', item: g.item, qty: 1, npc: n.id });
    return { ok: countItem(p.inv, g.item) > had, say: A.msgs.slice(from).filter((m) => m.t === 'toast').map((m) => (m as { text: string }).text).join() };
  };
  const no = buy(need.at - 1);
  assert(!no.ok && /Chỉ bán cho/.test(no.say), `below: ${no.say}`);
  const yes = buy(need.at);
  assert(yes.ok, `at the rank: ${yes.say}`);
  return `${g.item} at ${need.id}`;
});

check('outlaws: each kill counts once, for the people they plague', () => {
  reset();
  const kind = OUTLAWS.oathbreaker.kinds[0] as MonsterKind;
  place(world.w / 2, world.h / 6);
  const before = F.rep(p, 'stoneforge');
  const had = new Set(game.monsters.keys());
  game.mobs.spawnAround(kind, p.x, p.y, 1, 1, 6);
  const m = [...game.monsters.values()].find((o) => !had.has(o.id))!;
  assert(m, 'no spawn');
  damageMonster(game, m, 1e9, { player: p, session: A.s }, true, false, { elem: 'physical', raw: true, from: p });
  const gain = F.rep(p, 'stoneforge') - before;
  assert(Math.abs(gain - REP_SOURCES.outlaw.each) < 0.01, `+${gain}`);
});

check('zone bosses: once per helper', () => {
  reset();
  const before = F.rep(p, 'stoneforge');
  game.zoneBosses.reward(p, 'stonefall');
  assert(Math.abs(F.rep(p, 'stoneforge') - before - REP_SOURCES.boss.each) < 0.01, `+${F.rep(p, 'stoneforge') - before}`);
});

check('envoys: tribute for an enemy, capped per day, leads out of hostility', () => {
  let n = 0;
  for (const e of atlas.npcs.filter((o) => o.envoy)) {
    reset();
    const f = F.ofNpc(e)!;
    F.set(p, f, -900);
    const t = TRIBUTES[f];
    addItem(p.inv, t.item, t.count * 5);
    const at = F.rep(p, f);
    for (let i = 0; i < 5; i++) {
      meet(e.id);
      send({ t: 'npcTribute', npc: e.id });
    }
    assert(Math.abs(F.rep(p, f) - at - REP_SOURCES.tribute.day) < 0.01, `${f}: +${F.rep(p, f) - at} ${JSON.stringify(A.msgs.at(-1)).slice(0, 200)}`);
    assert(countItem(p.inv, t.item) === t.count * 2, `${f}: ${countItem(p.inv, t.item)} left`);
    n++;
  }
  assert(n === 12, `${n} envoys`);
});

const run = (sec: number, until?: () => boolean): boolean => {
  for (let i = 0; i < sec * 20; i++) {
    game.monsters.clear();
    p.lastPosAt = performance.now();
    (game as unknown as { lastStep: number }).lastStep = performance.now() - 50;
    step();
    if (until?.()) return true;
  }
  return false;
};
const capitalOf = (f: FactionId) => game.npcs.ai.settlements.find((s) => s.plan.loc.kind === 'capital' && s.plan.loc.faction === f)!;
const inWalls = (f: FactionId) => {
  const { cx, cy, gates } = capitalOf(f).plan;
  return Math.hypot(p.x - cx, p.y - cy) < Math.min(...gates.map((g) => Math.hypot(g.x - cx, g.y - cy)));
};

check('a distrusted player is warned, then led out; a neutral one stays', () => {
  for (const f of ['kingdom', 'stoneforge', 'crimson'] as FactionId[]) {
    reset();
    const { cx, cy } = capitalOf(f).plan;
    F.set(p, f, 0);
    place(cx, cy);
    run(GUARD_WARN_SEC + 2);
    assert(p.x === cx && p.y === cy, `${f}: a neutral guest was moved`);
    F.set(p, f, -200);
    const from = A.msgs.length;
    run(1);
    assert(A.s.bannerQ.length || A.msgs.slice(from).some((m) => m.t === 'banner'), `${f}: no warning`);
    assert(inWalls(f), 'led out at once');
    assert(run(GUARD_WARN_SEC + 2, () => !inWalls(f)), `${f}: still inside`);
    assert(p.hp === p.eff.maxHp, `${f}: hurt`);
  }
});

check('an enemy is beaten by the guards but never killed', () => {
  reset('human', 20);
  const f: FactionId = 'stoneforge';
  F.set(p, f, -900);
  const guard = atlas.npcs.find((n) => n.role === 'guard' && n.loc === capitalOf(f).id)!;
  const { cx, cy } = capitalOf(f).plan;
  place(guard.x + (cx - guard.x) * 0.2, guard.y + (cy - guard.y) * 0.2);
  assert(inWalls(f), 'start inside');
  let low = p.hp;
  const gone = run(90, () => ((low = Math.min(low, p.hp)), !inWalls(f)));
  assert(gone && !p.dead, `gone ${gone}, dead ${p.dead}, hp ${p.hp}/${p.eff.maxHp}`);
  assert(low < p.eff.maxHp && low >= p.eff.maxHp * GUARD_MERCY_HP * 0.8, `lowest ${low} of ${p.eff.maxHp}`);
  return `lowest ${Math.round(low)} of ${p.eff.maxHp} hp`;
});

check('nocturnal peoples live twelve hours later', () => {
  let same = 0;
  for (let h = 0; h < 24; h++) {
    const a = JSON.stringify(scheduleAt('smith', h));
    assert(a === JSON.stringify(scheduleAt('smith', (h + 12) % 24, undefined, 'vampire')), `hour ${h}`);
    if (a === JSON.stringify(scheduleAt('smith', h, undefined, 'human'))) same++;
  }
  assert(same === 24, 'humans moved');
});

check('race perks: one per race, only their own', () => {
  for (const r of Object.values(RACES)) {
    if (!r.playable) continue;
    reset(r.id);
    assert(perkOf(p, r.perk) === RACE_PERKS[r.perk].v && RACE_PERKS[r.perk].v > 0, r.id);
    for (const o of Object.keys(RACE_PERKS) as (keyof typeof RACE_PERKS)[]) if (o !== r.perk) assert(perkOf(p, o) === 0, `${r.id} ${o}`);
  }
  reset('goblin');
  const n = atlas.npcs.find((o) => o.role === 'trader' && o.faction === 'kingdom')!;
  F.set(p, 'kingdom', 0);
  assert(Math.abs(F.buyMult(p, n) - (1 - RACE_PERKS.haggler.v)) < 0.001, 'haggler');
  reset();
  p.hp = 100;
  damagePlayer(game, p, 10, { by: 'guard' });
  assert(p.hp < 100, 'damage works');
});

check('reputation survives a save, broken saves fall back', () => {
  reset('lamia');
  F.set(p, 'kingdom', 321);
  F.repAdd(p, 'divine', undefined, 'trade');
  const q = playerFromSave(p.key, JSON.parse(JSON.stringify(playerToSave(p))), world);
  assert(FACTION_ORDER.every((f) => F.rep(q, f) === F.rep(p, f)), 'values');
  assert(q.rep.got.divine?.trade === 1 && q.look.race === 'lamia', 'caps and race');
  const bad = sanitizeRep({ v: { kingdom: 'x', nobody: 5, marsh: 1e9 }, day: 'a', got: { marsh: { quest: -4, zzz: 3 }, foo: null } });
  assert(bad.v.kingdom === undefined && bad.v.marsh === 1000 && !('nobody' in bad.v) && !bad.got.marsh, JSON.stringify(bad));
  assert(ITEMS.coin, 'items');
});

check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 2).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failures.length) process.exitCode = 1;
