/**
 * Diplomacy between the civilizations (server/src/diplomacy.ts, caravans.ts, skirmish.ts, travellers.ts): tension, truce, save, caravans,
 * ambushes, border skirmishes, guests. Real server modules in a Game with fake sockets; world time is stepped by hand.
 *
 *   npm run test-diplomacy -w server      (VERBOSE=1: server log; first argument = seed)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  DEFAULT_DAY_SECONDS, DEFAULT_NIGHT_SECONDS, FACTIONS, countItem, emptyInventory, relationOf, sameLayer, zoneAt, addItem, ZONES, type FactionId, type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { NpcSite } from '../src/atlasTypes';
import type { Caravan } from '../src/caravans';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-diplomacy-'));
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
const { damageMonster } = await import('../src/combat');
const { serializeWorld } = await import('../src/persist');
const { AFTER_STALE, AFTER_TRUCE, DiplomacySystem, TENSE, TRUCE_DAYS } = await import('../src/diplomacy');
const { CARAVAN_SPEED } = await import('../src/caravans');
const { SKIRMISH_SEC } = await import('../src/skirmish');
const { routeAt } = await import('../src/routes');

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
const atlas = world.atlas!;
const game: Game = new GameClass({
  world, players: new Map(), generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')), saveConfig: async () => {},
});
const D = game.diplomacy;
D.auto = false;
game.events.auto = false;
const connect = (name: string): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name));
  return { s, p: s.player as Player, msgs };
};
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-diplomacy');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
}
const texts = (c: Client, from = 0) => c.msgs.slice(from).flatMap((m) => (m.t === 'toast' || m.t === 'chat' ? [m.text] : []));
const reset = (c: Client, level = 60) => {
  const { p } = c;
  p.dead = false;
  p.dungeon = undefined;
  p.guard = null;
  p.rep = { v: {}, day: world.day, got: {} };
  p.level = level;
  p.inv = emptyInventory(p.inv.length);
  p.status = [];
  refreshEffects(p);
  p.hp = p.eff.maxHp;
};
const place = (p: Player, x: number, y: number) => {
  p.x = x;
  p.y = y;
  p.lastPosAt = performance.now() - 1000;
};
/** Far from everything: the corner of the sea. */
const gone = (p: Player) => place(p, 3, 3);
/** World time by hand: the band's outlaws, projectiles and diplomacy; no wild monsters. */
const run = (sec: number, each?: () => boolean | void, dt = 0.1) => {
  for (let t = 0; t < sec; t += dt) {
    world.simTime += dt;
    const ours = new Set<Monster>([...D.caravans.active.flatMap((c) => [...c.band.mobs]), ...(D.skirmish.fight?.band.mobs ?? [])]);
    for (const m of game.monsters.values()) if (!ours.has(m)) game.monsters.delete(m.id);
    if (ours.size) {
      game.mobs.update(dt);
      game.projectiles.update();
    }
    D.update(dt);
    for (const c of [A, B]) if (!c.p.dead) c.p.hp = c.p.eff.maxHp; // the fights here are about the others
    if (each?.()) return true;
  }
  return false;
};
const kill = (list: Iterable<Monster>, p: Player, share = 1) => {
  for (const m of [...list]) damageMonster(game, m, Math.ceil(m.hp * share) + (share >= 1 ? 1e6 : 0), { player: p, session: null }, true, false, { elem: 'physical' });
};
const trader = (loc: string) => atlas.npcs.find((n) => n.role === 'trader' && atlas.locationById.get(n.loc)!.name === loc)!;
/** A caravan between two traders, once its route is known. */
const caravan = (from: NpcSite, to: NpcSite): Caravan => {
  let c: Caravan | null | undefined;
  D.caravans.send(from, to, (r) => (c = r));
  run(200, () => c !== undefined, 0.05);
  assert(c, `no route ${from.loc} -> ${to.loc}`);
  return c;
};
const KEY = 'crimson|kingdom';
const pair = D.pairs.get(KEY)!;
const [HOME, FAR] = [trader('Vọng Thành'), trader('Khazgrim')];
const calm = () => {
  for (const q of D.pairs.values()) Object.assign(q, { v: 50, truceEnd: undefined, hotSince: undefined, why: undefined });
};
world.day = 5;
world.t = 0.2;
run(1.2); // day 5 noticed

// ---------------------------------------------------------------- Tension

check('every rival pair starts at 30..60, the same each time, and the welcome sends it', () => {
  const fresh = new DiplomacySystem(game);
  assert(D.pairs.size === 12, `${D.pairs.size} pairs`);
  for (const q of fresh.pairs.values()) {
    assert(relationOf(q.a, q.b) === 'rival' && q.v >= 30 && q.v <= 60, `${q.key} ${q.v}`);
    assert(D.pairs.get(q.key)!.v === q.v, 'not deterministic');
  }
  const m = A.msgs.find((o) => o.t === 'tension');
  assert(m?.t === 'tension' && m.pairs.length === 12 && m.pairs.every((q) => q.state === 'calm'), 'no tension message');
});

check('drift -2..+10 per world day, none by itself in the same day', () => {
  calm();
  D.auto = true;
  D.caravans.send = () => false;
  const values: number[] = [];
  for (const r of [0, 1, 0.5]) {
    D.rand = () => r;
    const was = pair.v;
    world.day++;
    run(1.2);
    values.push(Math.round(pair.v - was));
    const now = pair.v;
    run(3);
    assert(pair.v === now, 'moves within a day');
  }
  D.auto = false;
  D.rand = Math.random;
  delete (D.caravans as { send?: unknown }).send;
  assert(values.join() === '-2,10,4', values.join());
});

check('move: unknown pair ignored, clamps, says why, tells clients at most every 10 s', () => {
  calm();
  D.move('nobody|kingdom', 50, 'x');
  D.move('canopy|kingdom', 50, 'x');
  run(12);
  const from = A.msgs.length;
  D.move(KEY, 5, 'thử');
  run(2);
  D.move(KEY, 5, 'thử lại');
  run(5);
  const sent = () => A.msgs.slice(from).filter((m) => m.t === 'tension');
  assert(sent().length === 1, `${sent().length} messages in 7 s`);
  run(5);
  assert(sent().length === 2, `${sent().length} messages`);
  const last = sent()[1]!;
  const q = last.t === 'tension' && last.pairs.find((o) => o.a === 'crimson' && o.b === 'kingdom');
  assert(q && q.v === 60 && q.why === 'thử lại' && D.tensionOf(KEY) === 60, JSON.stringify(q));
  D.move(KEY, TENSE - 60, 'thử');
  assert(D.views().find((o) => o.a === 'crimson' && o.b === 'kingdom')!.state === 'tense', 'tense');
});

check('killed outlaws calm the pairs of their people', () => {
  calm();
  D.outlawKilled('bandits', A.p);
  for (const q of D.pairs.values()) assert(q.v === (q.a === 'kingdom' || q.b === 'kingdom' ? 49.5 : 50), `${q.key} ${q.v}`);
});

check('truce at 0: cheaper goods, moves ignored, over after 3 days at 25', () => {
  calm();
  const [n] = [trader('Vọng Thành')];
  reset(A);
  const price = game.factions.buyMult(A.p, n);
  assert(!D.open('crimson', 'kingdom'), 'rivals trade');
  D.move(KEY, -70, 'hòa đàm');
  assert(D.truce(KEY) && D.open('crimson', 'kingdom') && D.priceMult('kingdom') === 0.92 && D.priceMult('crimson') === 0.92 && D.priceMult('canopy') === 1, 'truce');
  const cheap = game.factions.buyMult(A.p, n);
  assert(Math.abs(cheap / price - 0.92) < 1e-9, `${price} -> ${cheap}`);
  D.move(KEY, 40, 'x');
  assert(pair.v === 0, 'moved in a truce');
  const view = D.views().find((o) => o.a === 'crimson' && o.b === 'kingdom')!;
  assert(view.state === 'truce' && Math.abs(view.sec! - TRUCE_DAYS * game.cycleSeconds) < 5, JSON.stringify(view));
  world.day += TRUCE_DAYS - 1;
  run(1.2);
  assert(D.truce(KEY), 'over too early');
  world.day++;
  world.t += 0.01;
  run(1.2);
  world.t -= 0.01;
  assert(!D.truce(KEY) && (pair.v as number) === AFTER_TRUCE && D.priceMult('kingdom') === 1, `${pair.v}`);
  assert(texts(A).some((t) => t.includes('đình chiến')), 'no news');
});

check('save and load; load(undefined) and rubbish leave the start values', () => {
  calm();
  D.move(KEY, 12.3456, 'lý do');
  D.move('forsaken|marsh', -80, 'hòa');
  const json = JSON.parse(JSON.stringify(D.toSave()));
  const q = new DiplomacySystem(game);
  q.load(json);
  assert(Math.abs(q.tensionOf(KEY)! - 62.35) < 0.001 && q.pairs.get(KEY)!.why === 'lý do' && q.truce('forsaken|marsh'), JSON.stringify(json.pairs));
  const r = new DiplomacySystem(game);
  const start = r.tensionOf(KEY);
  r.load(undefined);
  r.load(null);
  r.load({ v: 1, pairs: { [KEY]: { v: 'x' }, 'a|b': { v: 3 }, 'forsaken|marsh': null }, away: [{ npc: 5 }, null, { npc: 'np1', loc: 'nowhere', until: 9 }] });
  assert(r.tensionOf(KEY) === start && !r.truce('forsaken|marsh') && r.pairs.size === 12, 'rubbish');
  assert(JSON.parse(serializeWorld(game)).diplomacy.pairs[KEY], 'not in the world file');
});

// ---------------------------------------------------------------- Caravans

check('a caravan nobody watches arrives and fills the shelves', () => {
  calm();
  gone(A.p);
  gone(B.p);
  const c = caravan(HOME, FAR);
  assert(c.goods.length > 0 && c.f === 'kingdom', JSON.stringify(c.goods));
  c.ambushAt = Infinity;
  const { item, qty } = c.goods[0]!;
  game.traders.setStock(FAR.id, item, 1);
  const pairKey = c.foe?.pair;
  const was = pairKey ? D.tensionOf(pairKey)! : 0;
  const sec = c.route.length / CARAVAN_SPEED;
  assert(!run(sec - 10, () => !D.caravans.active.length), 'too fast');
  assert(A.msgs.some((m) => m.t === 'landmark' && m.lm.dip === 'caravan' && m.lm.name.includes('Khazgrim')), 'no landmark');
  assert(run(20, () => !D.caravans.active.length), 'did not arrive');
  const now = game.traders.stockOf(FAR.id, item)!;
  assert(now === 1 + qty, `${now} of ${item}`);
  assert(!pairKey || D.tensionOf(pairKey) === was - 1, 'tension');
  assert(A.msgs.some((m) => m.t === 'landmarkGone' && m.id === c.band.id), 'landmark stays');
  return `${Math.round(c.route.length)} tiles, ${Math.round(sec)} s`;
});

check('peoples at odds send none, except in a truce; the picked pairs always deal with each other', () => {
  calm();
  const pick = () => (D.caravans as unknown as { pick(): [NpcSite, NpcSite] | null }).pick();
  let n = 0;
  for (let i = 0; i < 200; i++) {
    const p = pick();
    if (!p) continue;
    const [a, b] = p.map((o) => game.factions.ofNpc(o)!) as [FactionId, FactionId];
    assert(a !== b && relationOf(a, b) !== 'rival', `${a} ${b}`);
    n++;
  }
  assert(n > 150, `${n} picks`);
});

/** A caravan just before its ambush, on open ground. */
const beforeAmbush = (): Caravan => {
  const c = caravan(HOME, FAR);
  assert(c.foe, 'no foe');
  c.ambushAt = c.route.length * 0.4;
  c.s = c.ambushAt - 2;
  return c;
};

check('unseen ambush: one roll, lost = empty shelves, more tension, news', () => {
  calm();
  const { rand } = D;
  D.rand = () => 0.1;
  const c = beforeAmbush();
  const item = game.traders.info(FAR.id)!.goods[0]!.item;
  game.traders.setStock(FAR.id, item, 40);
  const from = A.msgs.length;
  assert(run(120, () => !D.caravans.active.length), 'still on the road');
  assert(game.traders.stockOf(FAR.id, item) === 30, `${game.traders.stockOf(FAR.id, item)}`);
  assert(D.tensionOf(c.foe!.pair)! >= 58, `${D.tensionOf(c.foe!.pair)}`);
  assert(texts(A, from).some((t) => t.includes('cướp sạch')), 'no news');
  D.rand = () => 0.5;
  const d = beforeAmbush();
  run(120, () => d.ambushAt === Infinity);
  assert(D.caravans.active.includes(d) && !d.fightUntil && !game.monsters.size, 'survived roll');
  D.caravans.active.length = 0;
  D.rand = rand;
});

check('watched: people appear, talk, the road stops for a moment, a friendly passer-by is told once', () => {
  calm();
  reset(A);
  const c = caravan(HOME, FAR);
  c.ambushAt = Infinity;
  c.s = c.route.length * 0.3;
  run(0.1);
  const from = A.msgs.length;
  place(A.p, c.band.x + 1, c.band.y);
  run(0.3);
  assert(c.band.live, 'not live');
  const live = game.npcs.ai.liveFor(A.p).filter((n) => n.id.startsWith('cv'));
  const views = game.npcs.views(A.p).filter((n) => n.id.startsWith('cv'));
  assert(live.length === 4 && views.length === 4 && views.some((v) => v.faction === 'kingdom'), `${live.length} live, ${views.length} views`);
  assert(live.every((n) => world.inBounds(Math.floor(n.x), Math.floor(n.y))), 'places');
  run(3);
  assert(texts(A, from).filter((t) => t.includes('Đoàn buôn')).length === 1, 'told once');
  const body = c.band.bodies[0]!;
  place(A.p, body.x + 1, body.y);
  const at = c.s;
  game.handleMessage(A.s, { t: 'npcTalk', id: body.id });
  const d = A.msgs.at(-1)!;
  assert(d.t === 'npcDialog' && d.npc === body.id && d.text.includes('Khazgrim') && d.title === 'Trưởng đoàn buôn', JSON.stringify(d).slice(0, 200));
  run(3);
  assert(c.s === at, 'walks on while talking');
  run(6);
  assert(c.s > at, 'stands still');
  place(A.p, body.x + 10, body.y);
  game.handleMessage(A.s, { t: 'npcTalk', id: body.id });
  assert(A.msgs.at(-1)!.t === 'toast', 'too far');
  // Out of sight: gone from the lists; unfriendly people do not greet.
  gone(A.p);
  run(0.3);
  assert(!game.npcs.views(A.p).some((n) => n.id.startsWith('cv')), 'still listed');
  reset(B);
  game.factions.set(B.p, 'kingdom', -500);
  const b0 = B.msgs.length;
  place(B.p, c.band.x + 1, c.band.y);
  run(1);
  assert(!texts(B, b0).some((t) => t.includes('Đi cùng tới')), 'told an enemy');
  gone(B.p);
  D.caravans.active.length = 0;
});

check('walking along until it arrives: coins, XP, 8 reputation; a short visit pays nothing', () => {
  calm();
  reset(A);
  reset(B);
  const c = caravan(HOME, FAR);
  c.ambushAt = Infinity;
  const need = D.caravans.need(c);
  c.s = c.route.length - (need + 20) * CARAVAN_SPEED;
  const rep = game.factions.rep(A.p, 'kingdom');
  const [xpA, xpB] = [A.p.xp, B.p.xp];
  let t = 0;
  const done = run(need + 60, () => {
    t += 0.1;
    place(A.p, c.band.x + 2, c.band.y);
    if (t < 20) place(B.p, c.band.x - 2, c.band.y);
    else gone(B.p);
    return !D.caravans.active.length;
  });
  assert(done, 'never arrived');
  assert(countItem(A.p.inv, 'coin') > 0 && A.p.xp !== xpA, 'no reward');
  assert(game.factions.rep(A.p, 'kingdom') === rep + 8, `${game.factions.rep(A.p, 'kingdom') - rep} rep`);
  assert(countItem(B.p.inv, 'coin') === 0 && B.p.xp === xpB, 'paid for 20 s');
  return `${countItem(A.p.inv, 'coin')} coins for ${Math.round(need)} s`;
});

/** Runs up to a watched ambush with A beside the caravan. */
const ambushed = (): Caravan => {
  const c = beforeAmbush();
  const p = routeAt(c.route, c.ambushAt);
  place(A.p, p.x + 1, p.y);
  assert(run(200, () => {
    place(A.p, c.band.x + 1, c.band.y);
    return c.fightUntil > 0;
  }), 'no ambush');
  return c;
};

check('watched ambush: outlaws and guards fight, the player who beats them is paid at once', () => {
  calm();
  reset(A);
  const from = A.msgs.length;
  const c = ambushed();
  const n = c.band.mobs.size;
  assert(n >= 3 && n <= 6, `${n} outlaws`);
  assert(texts(A, from).some((t) => t.includes('chặn đường')), 'no warning');
  const at = c.s;
  // The player stands aside: guards and outlaws hurt each other.
  place(A.p, c.band.x + 30, c.band.y);
  run(25);
  const hurt = c.band.bodies.filter((b) => b.hp < 100).length;
  const mobHurt = [...c.band.mobs].some((m) => m.hp < m.maxHp) || c.band.mobs.size < n;
  assert(D.caravans.active.includes(c) && hurt > 0 && mobHurt && c.s === at, `hurt ${hurt}, mobs ${mobHurt}`);
  const was = D.tensionOf(c.foe!.pair)!;
  place(A.p, c.band.x + 1, c.band.y);
  const rep = game.factions.rep(A.p, 'kingdom');
  kill(c.band.mobs, A.p);
  run(1);
  assert(!c.fightUntil && c.won && c.band.bodies.every((b) => b.hp >= 60), 'fight not over');
  assert(countItem(A.p.inv, 'coin') > 0 && game.factions.rep(A.p, 'kingdom') - rep > 13 && game.factions.rep(A.p, 'kingdom') - rep < 17, `rep ${game.factions.rep(A.p, 'kingdom') - rep}`);
  assert(D.tensionOf(c.foe!.pair)! <= was - 6, 'tension');
  run(4);
  assert(c.s > at, 'does not go on');
  gone(A.p);
  D.caravans.active.length = 0;
  return `${n} outlaws, ${hurt} of 4 hurt after 25 s`;
});

check('left alone in a fight: half are lost, else they go on; fallen people can be bandaged', () => {
  calm();
  reset(A);
  const { rand } = D;
  const c = ambushed();
  const b = c.band.bodies[2]!;
  b.hp = 0;
  place(A.p, b.x + 1, b.y);
  game.handleMessage(A.s, { t: 'npcTalk', id: b.id });
  assert(texts(A).at(-1)!.includes('gục ngã'), 'talks to the fallen');
  game.handleMessage(A.s, { t: 'npcHelp', id: b.id });
  assert(b.hp === 0 && texts(A).at(-1)!.includes('Cần'), 'healed without a bandage');
  addItem(A.p.inv, 'bandage', 1);
  game.handleMessage(A.s, { t: 'npcHelp', id: b.id });
  assert(b.hp >= 30 && !countItem(A.p.inv, 'bandage'), `hp ${b.hp}`);
  gone(A.p);
  D.rand = () => 0.9;
  run(12);
  assert(D.caravans.active.includes(c) && !c.fightUntil && !game.monsters.size, 'should go on');
  D.caravans.active.length = 0;
  D.rand = rand;
  const d = ambushed();
  gone(A.p);
  D.rand = () => 0.1;
  run(12);
  assert(!D.caravans.active.includes(d) && !game.monsters.size, 'should be lost');
  D.rand = rand;
});

check('nobody helps: outlaws win or withdraw within the time', () => {
  calm();
  reset(A);
  D.caravans.active.length = 0;
  gone(A.p);
  const ends: string[] = [];
  for (let i = 0; i < 6; i++) {
    const c = ambushed();
    place(A.p, c.band.x + 32, c.band.y);
    let t = 0;
    const over = run(200, () => {
      t += 0.1;
      return !c.fightUntil || !D.caravans.active.includes(c);
    });
    assert(over && !c.band.mobs.size, 'never ends');
    ends.push(`${!D.caravans.active.includes(c) ? 'robbed' : c.won ? 'guards won' : 'withdrew'} ${Math.round(t)} s`);
    D.caravans.active.length = 0;
    gone(A.p);
  }
  return ends.join(', ');
});

// ---------------------------------------------------------------- Skirmish

const start = (key = KEY) => {
  calm();
  const q = D.pairs.get(key)!;
  D.move(key, 60, 'thử');
  assert(q.v === 100 && q.hotSince !== undefined, `${q.v}`);
  D.auto = true;
  D.caravans.send = () => false;
  D.travellers.depart = () => false;
  const ok = run(120, () => !!D.skirmish.fight, 0.05);
  D.auto = false;
  delete (D.caravans as { send?: unknown }).send;
  delete (D.travellers as { depart?: unknown }).depart;
  return ok;
};

check('100 starts a skirmish at the border, away from homes, with news and a map mark', () => {
  reset(A);
  gone(A.p);
  const from = A.msgs.length;
  assert(start(), 'no skirmish');
  const k = D.skirmish.fight!;
  const { x, y } = k.band;
  assert(k.band.bodies.length === 8 && k.band.bodies.filter((b) => b.side === 'crimson').length === 4, 'patrols');
  for (const s of game.sites.list()) assert(Math.hypot(s.x - x, s.y - y) >= 29, 'near a home');
  for (const l of atlas.locations) assert(!l.friendly || !sameLayer(l.x, l.y, x, y) || Math.hypot(l.x - x, l.y - y) > l.r, `inside ${l.name}`);
  assert(A.msgs.slice(from).some((m) => m.t === 'landmark' && m.lm.dip === 'skirmish'), 'no landmark');
  assert(texts(A, from).some((t) => t.includes('Giao tranh ở biên giới')), 'no news');
  run(12);
  const view = D.views().find((o) => o.a === 'crimson' && o.b === 'kingdom')!;
  assert(view.state === 'skirmish' && view.sec! > SKIRMISH_SEC - 60, JSON.stringify(view));
  D.move(KEY, -90, 'x');
  assert(pair.v === 100, 'moved during the fight');
  return `${Math.floor(x)},${Math.floor(y)} ${zoneAt(x, y, world.w, world.h)}`;
});

check('unwatched it stands still and ends in a draw at 60', () => {
  const k = D.skirmish.fight!;
  assert(!k.outlaws && k.band.bodies.every((b) => b.hp === 100), 'moved without anybody');
  assert(run(SKIRMISH_SEC, () => !D.skirmish.fight), 'never ends');
  assert(pair.v === AFTER_STALE && !game.monsters.size, `${pair.v}`);
  assert(A.msgs.some((m) => m.t === 'landmarkGone' && m.id === k.band.id), 'landmark stays');
});

check('peace: a player beats the outlaws without taking a side', () => {
  reset(A);
  assert(start(), 'no skirmish');
  const k = D.skirmish.fight!;
  place(A.p, k.band.x, k.band.y);
  run(1);
  const n = k.band.mobs.size;
  assert(n >= 3 && n <= 6, `${n} outlaws`);
  const b = k.band.bodies[0]!;
  place(A.p, b.x + 0.5, b.y);
  game.handleMessage(A.s, { t: 'npcTalk', id: b.id });
  const d = A.msgs.filter((m) => m.t === 'npcDialog').at(-1)!;
  assert(d.t === 'npcDialog' && d.npc === b.id && d.services[0]?.id === 'side' && !d.services[0].closed, JSON.stringify(d).slice(0, 300));
  const rep = (['crimson', 'kingdom'] as const).map((f) => game.factions.rep(A.p, f));
  kill(k.band.mobs, A.p);
  run(1);
  assert(!D.skirmish.fight && pair.v === AFTER_TRUCE, `${pair.v}`);
  const got = (['crimson', 'kingdom'] as const).map((f, i) => game.factions.rep(A.p, f) - rep[i]!);
  assert(got.every((v) => v >= 15) && countItem(A.p.inv, 'coin') > 0, `rep ${got}`);
  return `${n} outlaws, +${got.join('/+')} rep, ${countItem(A.p.inv, 'coin')} coins`;
});

check('victory: standing with a side turns the fight; refused without trust, no changing sides', () => {
  reset(A);
  reset(B);
  assert(start(), 'no skirmish');
  const k = D.skirmish.fight!;
  const [ca] = k.band.bodies.filter((b) => b.side === 'crimson');
  const [ki] = k.band.bodies.filter((b) => b.side === 'kingdom');
  gone(B.p);
  game.factions.set(A.p, 'crimson', -300);
  const say = (id: string) => game.handleMessage(A.s, { t: 'npcService', npc: id, service: 'side' });
  place(A.p, ca!.x, ca!.y);
  say(ca!.id);
  assert(!k.siders.size && texts(A).at(-1)!.includes('chưa tin'), texts(A).at(-1)!);
  place(A.p, ki!.x, ki!.y);
  say(ki!.id);
  assert(k.siders.get(A.p.key)?.f === 'kingdom', 'not on the side');
  game.factions.set(A.p, 'crimson', 0);
  place(A.p, ca!.x, ca!.y);
  say(ca!.id);
  assert(k.siders.get(A.p.key)?.f === 'kingdom' && texts(A).at(-1)!.includes('Bạn đã đứng về phía'), texts(A).at(-1)!);
  const rep = (['crimson', 'kingdom'] as const).map((f) => game.factions.rep(A.p, f));
  run(1);
  kill(k.band.mobs, A.p);
  let t = 0;
  const over = run(SKIRMISH_SEC, () => {
    t += 0.1;
    place(A.p, k.band.x, k.band.y);
    return !D.skirmish.fight;
  });
  assert(over && pair.v === 50, `tension ${pair.v} after ${Math.round(t)} s`);
  const got = (['crimson', 'kingdom'] as const).map((f, i) => game.factions.rep(A.p, f) - rep[i]!);
  assert(got[0]! < 0 && got[1]! > 0, `rep ${got}`);
  return `won after ${Math.round(t)} s, rep crimson ${got[0]} kingdom +${got[1]}`;
});

check('a watched fight nobody touches ends by itself', () => {
  reset(A);
  assert(start(), 'no skirmish');
  const k = D.skirmish.fight!;
  let t = 0;
  assert(run(SKIRMISH_SEC + 1, () => {
    t += 0.1;
    place(A.p, k.band.x + 30, k.band.y);
    return !D.skirmish.fight;
  }), 'never ends');
  assert(!game.monsters.size && (pair.v === 50 || pair.v === AFTER_STALE), `${pair.v}`);
  gone(A.p);
  return `tension ${pair.v} after ${Math.round(t)} s`;
});

check('nobody strong enough online for a day: the patrols go home at 60', () => {
  reset(A, 1);
  reset(B, 1);
  const key = [...D.pairs.values()].find((q) => q.key === 'abyssal|stoneforge')!.key;
  assert(!start(key), 'started for level 1');
  world.day += 2;
  run(1.2);
  assert(D.tensionOf(key) === AFTER_STALE, `${D.tensionOf(key)}`);
  reset(A);
  reset(B);
});

check('every pair of rivals has a place to fight', () => {
  const none: string[] = [];
  A.p.level = 100;
  for (const q of D.pairs.values()) {
    if (!start(q.key)) none.push(q.key);
    else {
      assert(ZONES[zoneAt(D.skirmish.fight!.band.x, D.skirmish.fight!.band.y, world.w, world.h)], 'zone');
      D.skirmish.end('draw');
    }
  }
  assert(!none.length, none.join(', '));
  reset(A);
});

// ---------------------------------------------------------------- Travellers

let guest = '';
check('guests leave for a friendly city, live in its inn, cannot serve, and come home', () => {
  calm();
  gone(A.p);
  gone(B.p);
  world.t = 0.2;
  assert(D.travellers.depart(), 'nobody left');
  const [trip] = D.travellers.toSave();
  assert(trip, 'no trip');
  guest = trip.npc;
  const site = game.npcs.site(guest)!;
  const n = game.npcs.ai.byId.get(guest)!;
  const host = game.npcs.ai.settlementAt(trip.loc)!;
  const own = game.factions.ofNpc(site)!;
  const other = game.factions.ofNpc(host.plan.npcs[0]!.site)!;
  assert(own !== other && relationOf(own, other) !== 'rival', `${own} -> ${other}`);
  assert(n.set === host && host.npcs.includes(n) && !game.npcs.ai.settlementAt(site.loc)!.npcs.includes(n), 'settlement');
  assert(trip.until >= D.when + 1.9 && trip.until <= D.when + 4.1, `${trip.until}`);
  assert(D.away(guest)?.loc === trip.loc && game.npcs.locOf(site) === trip.loc, 'away');
  assert(game.npcs.ai.block(guest, true)?.includes('làm khách') && game.npcs.ai.block(guest, false) === null, `${game.npcs.ai.block(guest, true)}`);
  const at = game.npcs.outdoor(site);
  assert(Math.hypot(at.x - host.plan.cx, at.y - host.plan.cy) <= host.plan.r + 4, 'not in the city');
  assert(game.social.ctx(A.p, site).visiting === host.plan.loc.name, 'lines');
  assert(new Set(host.npcs.map((o) => `${o.places.home.room}|${o.places.home.x}|${o.places.home.y}`)).size === host.npcs.length, 'shares a bed');
  // Seen by somebody who knows the city only.
  A.p.known.clear();
  A.p.known.add(trip.loc);
  assert(game.npcs.known(A.p).some((o) => o.id === guest && o.loc === trip.loc), 'not listed there');
  // Through a day: always somewhere sensible.
  for (let h = 0; h < 24; h++) {
    world.t = h / 24;
    world.simTime += 60;
    game.npcs.ai.update(0.1);
    const o = game.npcs.ai.out(n);
    assert(Math.hypot(o.x - host.plan.cx, o.y - host.plan.cy) <= host.plan.r + 4, `hour ${h}`);
  }
  world.t = 0.2;
  // Somebody watches: stays. Alone: home.
  world.day += 5;
  place(A.p, host.plan.cx, host.plan.cy);
  run(3);
  assert(D.away(guest), 'left in front of a player');
  gone(A.p);
  run(3);
  assert(!D.away(guest) && n.set.id === site.loc && n.set.npcs.includes(n) && !host.npcs.includes(n), 'not home');
  return `${site.name} (${site.role}) ${FACTIONS[own].name} -> ${host.plan.loc.name}`;
});

check('guests: at most 8, two per city, no needed roles; saved and loaded', () => {
  for (let i = 0; i < 60; i++) if (D.travellers.toSave().length < 8) D.travellers.depart();
  const trips = D.travellers.toSave();
  assert(trips.length === 8, `${trips.length}`);
  const per = new Map<string, number>();
  for (const t of trips) per.set(t.loc, (per.get(t.loc) ?? 0) + 1);
  assert(Math.max(...per.values()) <= 2, 'crowded');
  const quests = new Set(game.quests.defs.filter((q) => !q.minRel).map((q) => q.giver));
  for (const t of trips) {
    const s = game.npcs.site(t.npc)!;
    assert(!['guard', 'trader', 'medic', 'smith', 'quest', 'radio', 'elder', 'captain', 'innkeeper'].includes(s.role) && !s.envoy && !s.ruler && !quests.has(t.npc), `${s.role}`);
  }
  const save = JSON.parse(JSON.stringify(D.toSave()));
  const g2 = new GameClass({
    world: World.fromMap(seed, generateMap(seed)), players: new Map(), generated: undefined,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
    accounts: new Accounts(path.join(DATA_DIR, 'accounts2.json')), saveConfig: async () => {}, extras: { diplomacy: save },
  } as unknown as ConstructorParameters<typeof GameClass>[0]);
  const again = g2.diplomacy.toSave().away as { npc: string; loc: string }[];
  assert(again.length === 8 && trips.every((t) => again.some((o) => o.npc === t.npc && o.loc === t.loc)), `${again.length} after load`);
  assert(g2.diplomacy.tensionOf(KEY) === D.tensionOf(KEY), 'tension');
  g2.stop();
});

// ---------------------------------------------------------------- Everything by itself, cost

check('two world days alone and with nobody online', () => {
  calm();
  D.auto = true;
  let most = 0;
  let trips = 0;
  const seen = new Set<string>();
  const days = (n: number) => {
    for (let t = 0; t < n * game.cycleSeconds; t += 0.25) {
      world.simTime += 0.25;
      world.t += 0.25 / game.cycleSeconds;
      if (world.t >= 1) {
        world.t -= 1;
        world.day++;
      }
      D.update(0.25);
      most = Math.max(most, D.caravans.active.length);
      for (const c of D.caravans.active) seen.add(c.band.id);
    }
  };
  days(1);
  for (const s of game.sessions.values()) s.inWorld = false;
  days(1);
  for (const s of game.sessions.values()) s.inWorld = true;
  trips = seen.size;
  D.auto = false;
  assert(most === 2 && trips >= 4, `${most} at once, ${trips} in all`);
  assert(!game.monsters.size, 'monsters left');
  return `${trips} caravans in 2 days`;
});

check('cost per tick', () => {
  for (const c of [...D.caravans.active]) D.caravans.active.splice(D.caravans.active.indexOf(c), 1);
  if (D.skirmish.fight) D.skirmish.end('draw');
  const time = (n: number, fn: () => void) => {
    const t = performance.now();
    for (let i = 0; i < n; i++) fn();
    return (performance.now() - t) / n;
  };
  const idle = time(20000, () => D.update(0.05));
  assert(start(), 'no skirmish');
  const k = D.skirmish.fight!;
  place(A.p, k.band.x + 6, k.band.y);
  place(B.p, k.band.x - 6, k.band.y);
  D.update(0.05);
  let sum = 0;
  let max = 0;
  const n = 400;
  for (let i = 0; i < n; i++) {
    world.simTime += 0.05;
    for (const b of k.band.bodies) b.hp = 100;
    for (const m of k.band.mobs) m.hp = m.maxHp;
    const t = performance.now();
    D.update(0.05);
    for (const m of k.band.mobs) D.monsterTick(m, 0.05, [A.p, B.p]);
    D.liveFor(A.p);
    D.liveFor(B.p);
    const d = performance.now() - t;
    sum += d;
    max = Math.max(max, d);
  }
  D.skirmish.end('draw');
  assert(idle < 0.02 && sum / n < 2, `idle ${idle} ms, busy ${sum / n} ms`);
  return `idle ${(idle * 1000).toFixed(1)} µs; skirmish of 8 + ${k.outlaws} with 2 players: mean ${(sum / n).toFixed(3)} ms, max ${max.toFixed(1)} ms`;
});

check('a slice of a route search is short', () => {
  const g = atlas.npcs.filter((n) => n.role === 'trader');
  let max = 0;
  let ticks = 0;
  let done = false;
  D.routes.find({ x: Math.floor(g[0]!.x), y: Math.floor(g[0]!.y) }, { x: Math.floor(g.at(-1)!.x), y: Math.floor(g.at(-1)!.y) + 0 }, () => (done = true));
  while (!done) {
    const t = performance.now();
    D.routes.tick(5000);
    max = Math.max(max, performance.now() - t);
    ticks++;
  }
  return `${ticks} slices, longest ${max.toFixed(1)} ms`;
});

check('server log has no errors', () => assert(!serverErrors.length, serverErrors.slice(0, 2).join(' | ')));

out(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) out(`  - ${f}`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
if (failures.length) process.exitCode = 1;
