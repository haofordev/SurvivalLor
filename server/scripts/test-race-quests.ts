/**
 * Quests of the civilizations (server/src/raceQuests.ts, quests.ts): bound to real places, offered by level and reputation, envoy, conflicts,
 * letters, repairs, storylines. Real server modules in a Game with a fake socket, on a full generated map.
 *
 *   npm run test-race-quests -w server [-- seed]      (VERBOSE=1: server log)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, FACTIONS, FACTION_ORDER, ITEMS, MONSTERS, START_FAUNA, ZONES, ZONE_FAUNA, addItem, countItem, emptyInventory, inCity,
  zoneAt, zonedMap, type FactionId, type ItemId, type QuestDef, type RaceId, type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-racequests-'));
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
const { refreshEffects } = await import('../src/players');
const { raceQuests, ENVOY_REP, SAGA_REP, SAGA_END_REP, WAR_REP } = await import('../src/raceQuests');
const { FOLK_QUESTS, SAGAS, ALLY_QUESTS, CONFLICT_QUESTS } = await import('../src/raceQuestData');
const { knowsBlueprint } = await import('../src/survival');
const { offeredBy, turnInAt } = await import('../src/quests');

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
game.openWorld('test-race-quests');
A.p = A.s.player!;
const F = game.factions;
const p = A.p;
const send = (m: Record<string, unknown>) => game.handleMessage(A.s, m);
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

const Q = game.quests;
const qs = Q.defs.filter((q) => q.id.startsWith('fq_'));
const npcOf = (id: string) => atlas.npcs.find((n) => n.id === id);
const accept = (q: QuestDef, at = offeredBy(q)[0]!) => {
  meet(at);
  send({ t: 'questAccept', id: q.id });
  assert(p.quests.has(q.id), `${q.id} was not accepted (${Q.status(p, q)})`);
};
const turnIn = (q: QuestDef, at = turnInAt(q)[0]!) => {
  meet(at);
  send({ t: 'questTurnIn', id: q.id });
};
/** Does what the quest asks, the short way, through the real hooks. */
const doIt = (q: QuestDef) => {
  p.dungeon = undefined;
  if (q.kind === 'kill') {
    if (q.monster) Q.onZoneBoss(p, q.zone!);
    else {
      const l = q.target ? atlas.locationById.get(q.target)! : null;
      const z = q.zone && !l ? [...Array(200)].map((_, i) => ({ x: ((i * 97) % world.w) + 0.5, y: Math.floor(i * 7.3) * 10 % world.h })).concat(atlas.locations).find((o) => zoneAt(o.x, o.y, world.w, world.h) === q.zone)! : l ?? { x: 5, y: 5 };
      for (let i = 0; i < q.count; i++) Q.onKill(p, q.kinds?.[i % q.kinds.length] ?? 'zombie', z.x, z.y);
    }
  } else if (q.kind === 'bring') addItem(p.inv, q.item!, q.count);
  else if (q.kind === 'visit' || q.kind === 'repair') {
    const l = atlas.locationById.get(q.target!)!;
    if (q.item) addItem(p.inv, q.item, q.count);
    place(l.x, l.y);
    Q.checkVisits(p);
  } else if (q.kind === 'read_note') Q.onNoteRead(p, q.target!);
  else if (q.kind === 'clear_lair') Q.onLairCleared(q.target!, [p.key]);
};

check('every people asks for work, in every tier, and has its storyline, envoy, allies and conflicts', () => {
  const lost: string[] = [];
  for (const f of FACTION_ORDER) {
    for (const k of FOLK_QUESTS[f]) if (!Q.def(`fq_${f}_${k.key}`)) lost.push(`${f}_${k.key}`);
    for (const t of [1, 2, 3]) assert(qs.some((q) => q.faction === f && q.tier === t && !q.saga), `${f}: nothing of tier ${t}`);
    assert(qs.filter((q) => q.saga && q.faction === f).length === SAGAS[f].steps.length, `${f}: storyline steps missing`);
    assert(Q.def(`fq_${f}_envoy`), `${f}: no envoy quest`);
  }
  for (const { a, b } of ALLY_QUESTS) assert(Q.def(`fq_ally_${a}_${b}`), `ally ${a} ${b}`);
  for (const { a, b } of CONFLICT_QUESTS) assert(Q.def(`fq_war_${a}_${b}`), `war ${a} ${b}`);
  assert(lost.length <= 6, `left out: ${lost.join(' ')}`);
  return `${qs.length} quests${lost.length ? `, left out: ${lost.join(' ')}` : ''}`;
});

check('texts are complete, targets, people, items and monsters exist', () => {
  const spawns = new Map<string, Set<string>>();
  for (const [z, l] of [['start', START_FAUNA], ...Object.entries(ZONE_FAUNA)] as [string, typeof START_FAUNA][]) for (const e of l ?? []) spawns.set(e.kind, (spawns.get(e.kind) ?? new Set()).add(z));
  const ids = new Set<string>();
  for (const q of Q.defs) {
    assert(!ids.has(q.id), `twice: ${q.id}`);
    ids.add(q.id);
  }
  for (const q of qs) {
    const all = [q.title, q.text, ...(q.sides ?? []).map((s) => s.text)].join(' ');
    assert(!/[{}]|undefined|NaN/.test(all), `${q.id}: ${all}`);
    for (const id of [...offeredBy(q), ...turnInAt(q)]) assert(npcOf(id), `${q.id}: npc ${id}`);
    assert(q.reward.xp > 0 && q.reward.coins > 0 && Number.isInteger(q.reward.coins), `${q.id}: reward`);
    for (const i of [q.item, ...Object.keys(q.reward.items ?? {})]) assert(!i || ITEMS[i as ItemId], `${q.id}: item ${i}`);
    if (q.kinds) {
      for (const k of q.kinds) assert(MONSTERS[k] && (q.zone ? spawns.get(k)?.has(q.zone) : spawns.has(k)), `${q.id}: ${k} does not live in ${q.zone ?? 'any zone'}`);
      assert(q.mob, `${q.id}: no name`);
    }
    if (q.kind === 'clear_lair') assert(atlas.lairs.some((l) => l.id === q.target), `${q.id}: lair`);
    else if (q.kind === 'read_note') assert(atlas.notes.some((l) => l.id === q.target), `${q.id}: note`);
    else if (q.kind === 'visit' || q.kind === 'repair') assert(atlas.locationById.get(q.target!), `${q.id}: place`);
    if (q.kind === 'deliver') assert(q.to && npcOf(q.to)!.loc !== npcOf(q.giver)!.loc, `${q.id}: receiver`);
    if (q.kind === 'bring' || q.kind === 'repair') assert(q.item && q.count > 0, `${q.id}: item`);
    if (q.after) assert(Q.def(q.after), `${q.id}: after`);
  }
});

check('pure: same atlas and seed, same list; an old save gets the missing ones', () => {
  assert(JSON.stringify(raceQuests(atlas, seed, world.w, world.h)) === JSON.stringify(raceQuests(atlas, seed, world.w, world.h)), 'differs');
  assert(zonedMap(world.w, world.h) && !raceQuests(atlas, seed, 128, 128).length, 'small worlds have none');
  const save = JSON.parse(JSON.stringify(Q.toSave()));
  save.defs = save.defs.filter((q: QuestDef) => !q.id.startsWith('fq_'));
  const n = Q.defs.length;
  Q.load(save);
  assert(Q.defs.length === n, `${Q.defs.length} of ${n}`);
});

check('settlements of the other peoples give no human settlement quests', () => {
  const bad = Q.defs.filter((q) => /^q\d+$/.test(q.id) && !q.story && !q.zone && !['kingdom', undefined].includes(atlas.locationById.get(npcOf(q.giver)!.loc)?.faction));
  assert(!bad.length, bad.map((q) => q.title).join(', '));
});

check('level and reputation decide what is offered', () => {
  const q = qs.find((o) => o.faction === 'crimson' && o.tier === 3 && !o.saga)!;
  reset('human', 100);
  F.set(p, 'crimson', 0);
  assert(Q.status(p, q) === 'locked', 'tier 3 for a stranger');
  F.set(p, 'crimson', 1000);
  assert(Q.status(p, q) === 'offer', 'tier 3 for the revered');
  p.level = ZONES[FACTIONS.crimson.zones[0]!].gate - 1;
  assert(Q.status(p, q) === 'locked', 'below the gate level');
});

check('the envoy always has a way back, paid once, again whenever hated', () => {
  for (const f of FACTION_ORDER) {
    const q = Q.def(`fq_${f}_envoy`)!;
    reset('human', 100);
    F.set(p, f, -1000);
    assert(Q.status(p, q) === 'offer', `${f}: ${Q.status(p, q)}`);
    accept(q);
    doIt(q);
    turnIn(q);
    assert(!p.quests.has(q.id) && Math.round(F.rep(p, f)) === -1000 + ENVOY_REP, `${f}: ${F.rep(p, f)}`);
    assert(Q.status(p, q) === 'offer', `${f}: not offered again`);
    const coins = countItem(p.inv, 'coin');
    accept(q);
    doIt(q);
    turnIn(q);
    assert(countItem(p.inv, 'coin') === coins, `${f}: paid twice`);
    F.set(p, f, 10);
    assert(Q.status(p, q) === 'done', `${f}: still offered when liked`);
  }
});

check('an envoy never goes inside the walls', () => {
  for (const f of FACTION_ORDER) {
    const n = game.npcs.ai.byId.get(npcOf(Q.def(`fq_${f}_envoy`)!.giver)!.id)!;
    const { places: q } = n;
    const l = atlas.locationById.get(q.site.loc)!;
    for (const [k, s] of Object.entries({ work: q.work[0]!, square: q.square, evening: q.evening, lunch: q.lunch, home: q.home, safe: q.safe })) {
      if (!s) continue;
      const at = s.room ? atlas.siteById.get(s.room.replace(/^st_/, ''))! : s;
      assert(!inCity(l, at.x + 0.5, at.y + 0.5), `${f}: ${k} at ${at.x},${at.y}`);
    }
  }
});

check('conflicts: both envoys offer, either takes it, the other minds', () => {
  for (const [i, { a, b }] of CONFLICT_QUESTS.entries()) {
    const q = Q.def(`fq_war_${a}_${b}`)!;
    reset('human', 100);
    p.questsDone.delete(q.id);
    const side = q.sides![i % 2]!;
    const other = q.sides![1 - (i % 2)]!;
    for (const s of q.sides!) assert(Q.markFor(p, s.npc) && Q.forNpc(p, s.npc).some((v) => v.id === q.id), `${q.id}: ${s.npc} does not offer`);
    accept(q, other.npc);
    doIt(q);
    assert(Q.status(p, q) === 'ready', `${q.id} not ready`);
    const [x, y] = [F.rep(p, side.faction), F.rep(p, other.faction)];
    turnIn(q, side.npc);
    assert(Math.round(F.rep(p, side.faction) - x) === WAR_REP.win && Math.round(F.rep(p, other.faction) - y) === WAR_REP.lose, `${q.id}: ${F.rep(p, side.faction) - x} ${F.rep(p, other.faction) - y}`);
    assert(Q.status(p, q) === 'done', 'only once');
  }
});

check('letters: the giver does not take them back, the receiver does', () => {
  const list = qs.filter((q) => q.to);
  for (const q of list) {
    reset('human', 100);
    p.quests.clear();
    if (q.after) p.questsDone.add(q.after);
    F.set(p, q.faction!, 1000);
    accept(q);
    doIt(q);
    assert(Q.markFor(p, q.to!) === 'turnin', `${q.id}: no mark at the receiver`);
    const here = Q.forNpc(p, q.giver).find((v) => v.id === q.id)!;
    assert(here.turnIn?.[0]?.npc === q.to && here.tx !== undefined, `${q.id}: view`);
    turnIn(q, q.giver);
    assert(p.quests.has(q.id), `${q.id}: the giver took it`);
    turnIn(q, q.to!);
    assert(!p.quests.has(q.id), `${q.id}: the receiver did not take it`);
  }
  return `${list.length}`;
});

check('repairs take the material on the spot', () => {
  const list = qs.filter((q) => q.kind === 'repair');
  for (const q of list) {
    reset('human', 100);
    p.quests.clear();
    p.quests.set(q.id, { progress: 0 });
    const l = atlas.locationById.get(q.target!)!;
    place(l.x, l.y);
    Q.checkVisits(p);
    assert(Q.status(p, q) === 'active', `${q.id}: done with empty hands`);
    doIt(q);
    assert(Q.status(p, q) === 'ready' && !countItem(p.inv, q.item!), `${q.id}: ${countItem(p.inv, q.item!)} left`);
  }
  return `${list.length}`;
});

check('all 12 storylines from first to last step', () => {
  for (const f of FACTION_ORDER) {
    reset('human', 100);
    p.quests.clear();
    p.questsDone.clear();
    p.surv.blueprints = [];
    F.set(p, f, 1000);
    const steps = qs.filter((q) => q.saga && q.faction === f);
    for (const [i, q] of steps.entries()) {
      F.set(p, f, 500);
      if (steps[i + 1]) assert(Q.status(p, steps[i + 1]!) === 'locked', `${q.id}: next one is open already`);
      accept(q);
      assert(Q.activeSideCount(p) === 0, 'takes a place');
      doIt(q);
      assert(Q.status(p, q) === 'ready', `${q.id} (${q.kind}) not ready`);
      F.set(p, f, 500); // clearing a lair pays reputation by itself
      turnIn(q);
      assert(!p.quests.has(q.id), `${q.id} not turned in`);
      const want = steps[i + 1] ? SAGA_REP : SAGA_END_REP;
      assert(Math.round(F.rep(p, f)) === 500 + want, `${q.id}: rep ${F.rep(p, f)}, want +${want}`);
    }
    assert(knowsBlueprint(p, `folk_${f}_1` as never) && knowsBlueprint(p, `folk_${f}_2` as never), `${f}: blueprints`);
  }
  const ends = A.msgs.filter((m) => m.t === 'chat' && JSON.stringify(m).includes('✨')).length;
  assert(ends >= 12, `${ends} announcements`);
});

check('every regional and ally quest can be done', () => {
  for (const q of qs.filter((o) => !o.saga && !o.sides && !o.again)) {
    reset('human', 100);
    p.quests.clear();
    p.questsDone.delete(q.id);
    for (const f of FACTION_ORDER) F.set(p, f, 1000);
    accept(q);
    doIt(q);
    turnIn(q);
    assert(p.questsDone.has(q.id), `${q.id} (${q.kind}) ${Q.status(p, q)}`);
  }
});

assert(!serverErrors.length, serverErrors.slice(0, 3).join('\n'));
out(`\n${passed} passed, ${failures.length} failed`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
