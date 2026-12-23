/**
 * Bestiary (rework phase 6, shared/bestiary.ts, shared/bestiaryMonsters.ts, server/src/monsterAiTraits.ts): every new kind is complete,
 * the zone fauna and bosses exist, and each new behavior works in a small simulation inside a headless Game (fake sockets, time stepped
 * by hand, random spawns off): neutral, healer, splitter, burrower, charger, pack alert and bonus, regeneration stopped by fire,
 * frontal shield, thief, element resistances, treasure goblin, zone boss kinds and their signature skills, trial wraith.
 *
 *   npx tsx scripts/test-bestiary.ts        (from server/; or: npm run test-bestiary -w server)
 *   VERBOSE=1 npx tsx scripts/test-bestiary.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BOSS_SKILLS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  ELEMENTS,
  MONSTERS,
  PACK_BONUS_PER_MATE,
  START_FAUNA,
  TRIAL_KIND,
  WORLD_BOSS_KINDS,
  ZONE_BOSS_KIND,
  ZONE_FAUNA,
  addItem,
  countItem,
  removeItem,
  isNight,
  playerHitDamage,
  shieldFacing,
  tileBlocked,
  zoneAt,
  type MonsterKind,
  type S2C,
  type ZoneId,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Monster } from '../src/monsters';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-bestiary-'));
process.env.DATA_DIR = DATA_DIR;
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
const { damageMonster, monsterHitsPlayer, playerHit, setCritRandom } = await import('../src/combat');
setCritRandom(() => 1);
const { generateMap } = await import('../src/mapgen');
const { spotFree } = await import('../src/players');
const { monsterDealtMult } = await import('../src/monsterAiTraits');
const { bossTakenMult, startBossSkill } = await import('../src/bossSkills');
const { pickWildKind } = await import('../src/ecology');
const { onTrialWraithDeath } = await import('../src/trialWraith');
const AI = await import('../src/monsterai');
AI.setTierRandom(() => 1);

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
const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : String(n));

// ---------------------------------------------------------------- Data

const OLD_KINDS = new Set<string>([
  'zombie', 'wolf', 'giant', 'nest_lord', 'guardian', 'skeleton', 'bat', 'dungeon_lord', 'corrupted_wolf', 'shadow_stalker',
  'poison_crawler', 'necromancer', 'rock_golem', 'deer', 'lair_core', 'lair_egg', 'lair_totem', 'brute',
]);
const NEW_KINDS = (Object.keys(MONSTERS) as MonsterKind[]).filter((k) => !OLD_KINDS.has(k));

check(`data: ${NEW_KINDS.length} new kinds each with name, art, family, a resistance or weakness, sane stats`, () => {
  assert(NEW_KINDS.length >= 50, `${NEW_KINDS.length} new kinds`);
  for (const k of NEW_KINDS) {
    const d = MONSTERS[k];
    assert(d.kind === k, `${k}: kind field ${d.kind}`);
    assert(d.name && d.name.length >= 3, `${k}: name`);
    assert(d.art && d.art.shape && d.art.color, `${k}: art`);
    assert(d.family, `${k}: family`);
    const r = Object.entries(d.resist ?? {});
    assert(r.some(([e, v]) => ELEMENTS.includes(e as never) && v !== 1), `${k}: no resistance / weakness`);
    assert(d.maxHp > 0 && d.speed >= 0 && d.xp >= 0 && d.attackCooldown > 0, `${k}: stats`);
    if (d.split) assert(MONSTERS[d.split.kind], `${k}: split kind`);
    if (d.pack?.leader) assert(MONSTERS[d.pack.leader], `${k}: pack leader`);
    if (d.summon) assert(MONSTERS[d.summon.kind], `${k}: summon kind`);
  }
});

check('data: ZONE_FAUNA / START_FAUNA kinds exist; zone bosses and world boss are flagged and have signature skills', () => {
  for (const [z, list] of Object.entries(ZONE_FAUNA)) for (const e of list) assert(MONSTERS[e.kind], `${z}: ${e.kind}`);
  for (const e of START_FAUNA) assert(MONSTERS[e.kind], `start: ${e.kind}`);
  for (const [z, k] of Object.entries(ZONE_BOSS_KIND)) {
    assert(MONSTERS[k].zoneBoss && MONSTERS[k].nestBoss, `${z}: ${k} not a zone boss`);
    assert(BOSS_SKILLS[k]?.special?.length, `${z}: ${k} has no signature skill`);
    for (const sp of BOSS_SKILLS[k]!.special!) if (sp.kind) assert(MONSTERS[sp.kind], `${k}: ${sp.kind}`);
    if (BOSS_SKILLS[k]!.summon) assert(MONSTERS[BOSS_SKILLS[k]!.summon!.kind], `${k} summon`);
  }
  for (const k of WORLD_BOSS_KINDS) assert(MONSTERS[k].worldBoss && BOSS_SKILLS[k]?.special?.length, `world boss ${k}`);
  assert(MONSTERS[TRIAL_KIND].evolution, 'trial kind');
});

check('elements in the formula: resistance multiplies once, 0 = immune; shield front / side / back', () => {
  const base = { base: 10, quality: 1, upgrade: 0, strengthMult: 1, classMult: 1, gearAtk: 0, skillMult: 1, statusMult: 1, armor: 0, pen: 0, crit: false, critMult: 1.75 };
  const n = playerHitDamage(base);
  const weak = playerHitDamage({ ...base, resist: 1.5 });
  const half = playerHitDamage({ ...base, resist: 0.5 });
  assert(weak === Math.round(n * 1.5) && half === Math.round(n * 0.5), `${n} ${weak} ${half}`);
  assert(playerHitDamage({ ...base, resist: 0 }) === 0, 'immune not 0');
  const sh = { front: 0.4, back: 1.3 };
  // Monster at 0,0 facing +x (a = 0).
  assert(shieldFacing(sh, 0, 0, 0, 5, 0) === 0.4, 'front');
  assert(shieldFacing(sh, 0, 0, 0, -5, 0) === 1.3, 'back');
  assert(shieldFacing(sh, 0, 0, 0, 0, 5) === 1, 'side');
  return `${n} → weak ${weak}, resist ${half}`;
});

// ---------------------------------------------------------------- World

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
const account = (username: string, isAdmin = false): Account => ({ username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() });
const seed = 4242;
const t0 = Date.now();
const gen = generateMap(seed);
const world = World.fromMap(seed, gen);
const game: Game = new GameClass({
  world,
  players: new Map(),
  generated: gen,
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
  saveConfig: async () => {},
});
const connect = (name: string, isAdmin = false): Client => {
  const msgs: S2C[] = [];
  const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
  const s = game.connect(ws, account(name, isAdmin));
  return { s, p: s.player as Player, msgs };
};
const A = connect('alice');
const B = connect('bob');
game.openWorld('test-bestiary');
for (const c of [A, B]) {
  c.p = c.s.player!;
  c.p.lookSet = true;
  c.p.guard = null;
}
world.day = 5;
(game.mobs as unknown as { spawn: () => void }).spawn = () => {};
(game.zoneBosses as unknown as { update: () => void }).update = () => {};
const setNight = (night: boolean) => {
  const df = game.dayFraction;
  world.t = night ? (df + 1) / 2 : df / 2;
};
setNight(false);
out(`world ${world.w} × ${world.h} in ${Date.now() - t0} ms`);

/** An open area of free land within radius 9 in `zone` (nodes there removed). */
function arenaIn(zone: ZoneId): { x: number; y: number } {
  for (let k = 0; k < 40000; k++) {
    const x = 20 + ((k * 37) % (world.w - 40)) + 0.5;
    const y = 20 + ((k * 91 + Math.floor(k / 7) * 13) % (world.h - 40)) + 0.5;
    if (zoneAt(x, y, world.w, world.h) !== zone) continue;
    if (game.houses.nearAnyHouse(x, y, 30)) continue;
    let ok = true;
    for (let dy = -9; dy <= 9 && ok; dy++) for (let dx = -9; dx <= 9 && ok; dx++) {
      if (dx * dx + dy * dy > 81) continue;
      if (tileBlocked(world, Math.floor(x) + dx, Math.floor(y) + dy, true) && !world.nodeObjAt(Math.floor(x) + dx, Math.floor(y) + dy)) ok = false;
    }
    if (!ok) continue;
    for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
      const n = world.nodeObjAt(Math.floor(x) + dx, Math.floor(y) + dy);
      if (n) world.removeNode(n);
    }
    return { x, y };
  }
  throw new CheckError(`no open arena in ${zone}`);
}
const arena = arenaIn('greenwood');

const reset = () => {
  game.monsters.clear();
  game.projectiles.clear();
  for (const c of [A, B]) {
    c.p.dead = false;
    c.p.eff = { ...c.p.eff, maxHp: 1e6 };
    c.p.hp = 1e6;
    c.p.status = [];
    c.p.x = arena.x + 40;
    c.p.y = arena.y;
    c.p.dungeon = undefined;
  }
  B.p.x = arena.x - 40;
};
const place = (p: Player, dx: number, dy: number) => {
  p.x = arena.x + dx;
  p.y = arena.y + dy;
  assert(spotFree(world, p.x, p.y), `player spot ${fmt(p.x)},${fmt(p.y)} not free`);
};
const spawn = (kind: MonsterKind, dx: number, dy: number, level = 1): Monster => {
  const m = game.mobs.create(kind, arena.x + dx, arena.y + dy, 1, 1, level);
  m.noBurn = true;
  m.bornAt = world.simTime;
  game.monsters.set(m.id, m);
  return m;
};
const sim = (sec: number, each?: () => boolean | void, dt = 0.05) => {
  for (let t = 0; t < sec - 1e-9; t += dt) {
    world.simTime += dt;
    game.mobs.update(dt);
    game.projectiles.update();
    if (each?.()) return;
  }
};
const hitBy = (c: Client) => ({ player: c.p, session: c.s });

check('ecology: ring zones spawn their own fauna (day and night tables), the start zone adds START_FAUNA', () => {
  const seen = new Set<MonsterKind>();
  const allowed = new Set(ZONE_FAUNA.greenwood.map((e) => e.kind));
  for (let i = 0; i < 400; i++) {
    const k = pickWildKind(game, arena.x, arena.y, i % 2 === 0);
    assert(k && allowed.has(k), `greenwood picked ${k}`);
    seen.add(k);
  }
  assert(seen.has('forest_wolf') && seen.has('boar'), `seen ${[...seen]}`);
  const noRare = pickWildKind(game, arena.x, arena.y, false, () => 0.9999, true);
  assert(noRare && !MONSTERS[noRare].rare, `noRare gave ${noRare}`);
  return [...seen].join(' ');
});

check('neutral (boar): leaves a player 5 tiles away alone; once hit it fights back and charges', () => {
  reset();
  place(A.p, 5, 0);
  const m = spawn('boar', 0, 0);
  const hp0 = A.p.hp;
  sim(4);
  assert(A.p.hp === hp0 && !(m.provokeUntil! > world.simTime), `attacked while calm: ${hp0 - A.p.hp}`);
  damageMonster(game, m, 1, hitBy(A));
  assert((m.provokeUntil ?? 0) > world.simTime && m.provokeKey === A.p.key, 'not provoked by a hit');
  let rushed = false;
  sim(10, () => {
    if (m.rush) rushed = true;
    return rushed && A.p.hp < hp0;
  });
  assert(A.p.hp < hp0, `never hit back (boar at ${fmt(m.x)},${fmt(m.y)} hp ${fmt(m.hp)}, player at ${fmt(A.p.x)},${fmt(A.p.y)} dead ${A.p.dead}, rushed ${rushed}, provoked ${fmt((m.provokeUntil ?? 0) - world.simTime)}s, stun ${JSON.stringify((m as unknown as { stunUntil?: number }).stunUntil ?? null)})`);
  return `lost ${fmt(hp0 - A.p.hp, 0)} hp${rushed ? ', charged' : ''}`;
});

check('neutral: a player standing right next to it for NEUTRAL_PROVOKE_SEC provokes it', () => {
  reset();
  place(A.p, 1.6, 0);
  const m = spawn('boar', 0, 0);
  sim(4, () => {
    A.p.x = m.x + 1.6;
    A.p.y = m.y;
    return (m.provokeUntil ?? 0) > world.simTime;
  });
  assert((m.provokeUntil ?? 0) > world.simTime, 'not provoked');
});

check('healer (siren): heals a hurt ally near it, warned by heal_area', () => {
  reset();
  place(A.p, 6, 0);
  const siren = spawn('siren', 0, 0);
  const ally = spawn('reef_crab', -1.5, 1.5);
  ally.hp = ally.maxHp * 0.4;
  const h0 = ally.hp;
  const n = A.msgs.length;
  sim(8, () => ally.hp > h0 + 1);
  assert(ally.hp > h0 + 1, `ally ${fmt(h0)} → ${fmt(ally.hp)}`);
  assert(A.msgs.slice(n).some((m) => m.t === 'fx' && m.kind === 'heal_area'), 'no heal_area fx');
  void siren;
  return `${fmt(h0, 0)} → ${fmt(ally.hp, 0)}`;
});

check('splitter (poison slime): dies into slimelings that are real monsters', () => {
  reset();
  place(A.p, 6, 0);
  const m = spawn('poison_slime', 0, 0);
  damageMonster(game, m, m.hp + 5, hitBy(A));
  const kids = [...game.monsters.values()].filter((o) => o.kind === 'slimeling');
  assert(kids.length === MONSTERS.poison_slime.split!.n, `${kids.length} slimelings`);
  assert(kids.every((k) => !k.minionOf && k.packId), 'children are minions / unpacked');
  return `${kids.length} slimelings`;
});

check('burrower (sand worm): dives (hidden, cannot be hit), then erupts under its target', () => {
  reset();
  place(A.p, 6, 0);
  const m = spawn('sand_worm', 0, 0);
  sim(3, () => !!m.burrowed);
  assert(m.burrowed && m.hidden, 'never dived');
  assert(damageMonster(game, m, 50, hitBy(A)) === 0, 'hit underground');
  const hp0 = A.p.hp;
  let erupted = false;
  sim(10, () => {
    if (m.erupt) erupted = true;
    return erupted && !m.burrowed && A.p.hp < hp0;
  });
  assert(erupted && !m.burrowed, 'never surfaced');
  assert(A.p.hp < hp0, 'eruption missed a still target');
  return `eruption ${fmt(hp0 - A.p.hp, 0)}`;
});

check('charger (sea serpent): telegraphs a line, rushes, hits and pushes the target', () => {
  reset();
  place(A.p, 6, 0);
  const m = spawn('sea_serpent', 0, 0);
  const n = A.msgs.length;
  // Kept at 6.5 tiles until it charges (it would walk up to melee otherwise).
  sim(8, () => {
    if (m.rush) return true;
    m.x = arena.x; // chasing would carry both out of the arena, into whatever stands there
    m.y = arena.y;
    A.p.x = m.x + 6.5;
    A.p.y = m.y;
    return false;
  });
  assert(m.rush, 'no charge');
  assert(A.msgs.slice(n).some((x) => x.t === 'fx' && x.kind === 'line'), 'no line fx');
  const hp0 = A.p.hp;
  const x0 = A.p.x;
  sim(3, () => !m.rush);
  assert(A.p.hp < hp0, 'rush missed');
  assert(A.p.x > x0 + 0.3, `not pushed (${fmt(x0)} → ${fmt(A.p.x)})`);
  return `${fmt(hp0 - A.p.hp, 0)} dmg, pushed ${fmt(A.p.x - x0)}`;
});

check('pack: one hurt wolf alerts its pack; each living mate adds damage', () => {
  reset();
  place(A.p, 12, 0);
  const a = spawn('forest_wolf', 0, 0);
  const b = spawn('forest_wolf', 1, 1);
  const c = spawn('forest_wolf', -1, 1);
  for (const w of [a, b, c]) w.packId = 'pk-test';
  const mult = monsterDealtMult(game, a);
  assert(Math.abs(mult - (1 + 2 * PACK_BONUS_PER_MATE)) < 1e-9, `pack bonus ${mult}`);
  damageMonster(game, a, 1, hitBy(A));
  assert(b.provokeKey === A.p.key && c.packKey === A.p.key, 'mates not alerted');
  return `×${fmt(mult, 2)}`;
});

check('regeneration (troll): heals over time; a fire hit stops it for a while', () => {
  reset();
  const m = spawn('mountain_troll', 0, 0);
  m.hp = m.maxHp / 2;
  sim(2);
  const h1 = m.hp;
  assert(h1 > m.maxHp / 2 + 1, 'no regen');
  damageMonster(game, m, 1, hitBy(A), true, false, { elem: 'fire', raw: true });
  const h2 = m.hp;
  sim(2);
  assert(Math.abs(m.hp - h2) < 1e-6, `regen after fire ${fmt(h2)} → ${fmt(m.hp)}`);
  sim(4);
  assert(m.hp > h2 + 1, 'regen never came back');
  return `${fmt(m.maxHp / 2, 0)} → ${fmt(h1, 0)}`;
});

check('frontal shield (reef crab): a hit from the front does less than one from behind', () => {
  reset();
  place(A.p, 2, 0);
  const m = spawn('reef_crab', 0, 0);
  m.a = 0; // faces the player
  const front = playerHit(game, A.p, 1, false, { target: m }).amount;
  m.a = Math.PI;
  const back = playerHit(game, A.p, 1, false, { target: m }).amount;
  assert(front < back, `front ${front} back ${back}`);
  return `front ${front}, back ${back}`;
});

check('thief (desert bandit): steals coins on hit, the killer gets them back', () => {
  reset();
  place(A.p, 1, 0);
  removeItem(A.p.inv, 'coin', countItem(A.p.inv, 'coin'));
  addItem(A.p.inv, 'coin', 500);
  const m = spawn('desert_bandit', 0, 0);
  for (let i = 0; i < 40 && !(m.stolen ?? 0); i++) monsterHitsPlayer(game, m, A.p, 1);
  assert((m.stolen ?? 0) > 0, 'never stole');
  const after = countItem(A.p.inv, 'coin');
  assert(after === 500 - m.stolen!, `coins ${after}`);
  const stolen = m.stolen!;
  damageMonster(game, m, m.hp + 5, hitBy(A));
  assert(countItem(A.p.inv, 'coin') >= 500, `got back ${countItem(A.p.inv, 'coin')}`);
  return `stole ${stolen}`;
});

check('elements on monsters: fire on a fire elemental does nothing (immune fx), ice does more than physical', () => {
  reset();
  place(A.p, 3, 0);
  const m = spawn('fire_elemental', 0, 0);
  const n = A.msgs.length;
  const fire = playerHit(game, A.p, 1, false, { target: m, element: 'fire' });
  assert(fire.amount === 0, `fire ${fire.amount}`);
  assert(damageMonster(game, m, fire.amount, hitBy(A), true, false, { elem: 'fire' }) === 0, 'fire dealt');
  assert(A.msgs.slice(n).some((x) => x.t === 'fx' && x.kind === 'dmg' && x.eff === 'immune'), 'no immune fx');
  const ice = playerHit(game, A.p, 1, false, { target: m, element: 'ice' }).amount;
  const phys = playerHit(game, A.p, 1, false, { target: m, element: 'physical' }).amount;
  assert(ice > phys, `ice ${ice} physical ${phys}`);
  const k = A.msgs.length;
  damageMonster(game, m, ice, hitBy(A), true, false, { elem: 'ice' });
  assert(A.msgs.slice(k).some((x) => x.t === 'fx' && x.kind === 'dmg' && x.eff === 'weak' && x.elem === 'ice'), 'no weak fx');
  return `ice ${ice}, physical ${phys}`;
});

check('treasure goblin: flees, never attacks, gone after 40 s; a kill pays coins and an item', () => {
  reset();
  place(A.p, 3, 0);
  const m = spawn('treasure_goblin', 0, 0);
  const hp0 = A.p.hp;
  sim(2);
  assert(A.p.hp === hp0, 'goblin attacked');
  assert(Math.hypot(m.x - A.p.x, m.y - A.p.y) > 3, 'did not flee');
  const coins0 = countItem(A.p.inv, 'coin');
  const g2 = spawn('treasure_goblin', -3, 0);
  damageMonster(game, g2, g2.hp + 5, hitBy(A));
  assert(countItem(A.p.inv, 'coin') > coins0 + 50, `coins ${coins0} → ${countItem(A.p.inv, 'coin')}`);
  sim(40);
  assert(!game.monsters.has(m.id), 'still here after 40 s');
});

check('zone bosses: each zone spawns its own kind; desert guardian shield and lich phylactery cut its damage taken', () => {
  game.monsters.clear();
  const kinds: string[] = [];
  for (const z of Object.keys(ZONE_BOSS_KIND) as (keyof typeof ZONE_BOSS_KIND)[]) {
    const m = game.zoneBosses.forceSpawn(z);
    if (!m) continue;
    assert(m.kind === ZONE_BOSS_KIND[z], `${z}: ${m.kind}`);
    kinds.push(m.kind);
  }
  assert(kinds.length >= 8, `${kinds.length} bosses`);
  const lich = game.zoneBosses.current('shadow');
  assert(lich, 'no lich');
  A.p.x = lich.x + 2;
  A.p.y = lich.y;
  lich.hp = lich.maxHp * 0.6;
  lich.phase = 2;
  startBossSkill(game, lich, A.p, 2);
  assert(bossTakenMult(game, lich) < 0.2, `lich taken ×${bossTakenMult(game, lich)}`);
  const totem = [...game.monsters.values()].find((o) => o.minionOf === lich.id && o.kind === 'lair_totem');
  assert(totem, 'no phylactery');
  damageMonster(game, totem, totem.hp + 5, hitBy(A));
  assert(bossTakenMult(game, lich) === 1, 'still shielded after the phylactery');
  const dg = game.zoneBosses.current('desert');
  assert(dg, 'no desert guardian');
  A.p.x = dg.x + 3;
  A.p.y = dg.y;
  dg.hp = dg.maxHp * 0.6;
  dg.phase = 2;
  for (let i = 0; i < 40 && bossTakenMult(game, dg) === 1; i++) {
    world.simTime += 1;
    startBossSkill(game, dg, A.p, 3);
  }
  assert(bossTakenMult(game, dg) < 0.5, `guardian taken ×${bossTakenMult(game, dg)}`);
  game.monsters.clear();
  return kinds.join(' ');
});

check('world boss: the crystal dragon spawns on the celestial islands at its level', () => {
  const m = game.zoneBosses.forceSpawn('world');
  assert(m && m.kind === 'crystal_dragon', `world boss ${m?.kind}`);
  assert(zoneAt(m.x, m.y, world.w, world.h) === 'celestial', 'not on the islands');
  assert((m.lv ?? 0) >= 100, `level ${m.lv}`);
  game.monsters.clear();
  return `hp ${m.maxHp}`;
});

check('trial wraith: its death counts a boss and an elite for its player', () => {
  reset();
  const p = A.p;
  const cls = p.cls;
  p.cls = p.cls ?? ('warrior' as never);
  const before = { boss: p.trial.boss ?? 0, elite: p.trial.elite ?? 0 };
  const m = spawn(TRIAL_KIND, 0, 0);
  m.trialKey = p.key;
  onTrialWraithDeath(game, m, undefined);
  assert((p.trial.boss ?? 0) === before.boss + 1 && (p.trial.elite ?? 0) === before.elite + 1, `trial ${JSON.stringify(p.trial)}`);
  p.cls = cls;
});

check('admin spawn: any kind next to the admin (level given), unknown kinds refused, non-admins ignored', () => {
  reset();
  const ad = connect('admin', true);
  ad.p = ad.s.player!;
  ad.p.lookSet = true;
  ad.p.guard = null;
  ad.p.x = arena.x;
  ad.p.y = arena.y;
  game.handleMessage(ad.s, { t: 'admin', cmd: 'spawn', kind: 'sand_worm', level: 30 });
  const m = [...game.monsters.values()].find((o) => o.kind === 'sand_worm');
  assert(m && m.baseLv === 30 && Math.hypot(m.x - arena.x, m.y - arena.y) < 9, `spawned ${m?.kind} lv ${m?.baseLv}`);
  const n = game.monsters.size;
  game.handleMessage(ad.s, { t: 'admin', cmd: 'spawn', kind: 'no_such_kind' });
  game.handleMessage(A.s, { t: 'admin', cmd: 'spawn', kind: 'boar' });
  assert(game.monsters.size === n, 'spawned a bad kind or for a non-admin');
  game.handleMessage(ad.s, { t: 'admin', cmd: 'spawn', kind: 'boar', x: arena.x + 4, y: arena.y });
  assert(game.monsters.size === n + 1, 'x / y spawn');
  game.monsters.clear();
});

check('no server errors', () => {
  assert(!serverErrors.length, serverErrors.slice(0, 3).join(' | '));
});

void isNight;
out(`\n${passed} passed, ${failed} failed`);
if (failures.length) out(failures.map((f) => `  - ${f}`).join('\n'));
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
