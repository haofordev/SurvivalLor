/**
 * Class Awakening, the two wheels, class rank F..SSS, the rules of one evolution step, mastery, saves and admin commands
 * (shared/awakening.ts, server/src/awaken.ts, spin.ts, mastery.ts, progression.ts, players.ts classFromSave). Every path of the
 * tree: test-evolution.ts. No network, no ports: the real server
 * modules run headless inside a Game with fake sockets (like test-progression.ts).
 *
 *   npx tsx scripts/test-awaken.ts           (from server/; or: npm run test-awaken -w server)
 *   VERBOSE=1 npx tsx scripts/test-awaken.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import { PROTECT } from '../../shared/index';
import {
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  CLASS_IDS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  FEAT_IDS,
  INV_SIZE,
  ITEMS,
  MASTERY_MAX,
  MASTERY_XP,
  MONSTERS,
  RANK_EFFECTS,
  SKILLS,
  SKILL_IDS,
  STAGE_LEVEL,
  STORY,
  TIERS,
  TIER_IDS,
  TRIAL_KINDS,
  WHEEL_ODDS,
  addItem,
  attrPointsForLevel,
  classMainAttrs,
  computePower,
  countItem,
  emptyAttrs,
  emptyInventory,
  evolutionStatus,
  evolutionStatusOf,
  evolveNeeds,
  nextChoices,
  pathTo,
  masteryAdd,
  masteryBonus,
  masteryNext,
  rankAttrBonus,
  rankSkillMaxLevel,
  rankTrait,
  RANK_SLICES,
  TALENTS,
  TALENT_ORDER,
  type TalentId,
  TALENT_SLICES,
  idleAngle,
  restAngle,
  sliceAt,
  spinSpeed,
  sanitizePath,
  skillAllowed,
  skillUpgradeCost,
  xpToNext,
  type ClassId,
  type EvolutionView,
  type EvolveChoice,
  type ItemId,
  type S2C,
  type SkillId,
  type Tier,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-awaken-'));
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
const { PATHS } = await import('../src/config');
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, refreshEffects, refreshPower, updateVitals } = await import('../src/players');
const { handleAwaken } = await import('../src/awaken');
const { handleSpin } = await import('../src/spin');
const { announceReady, trialAdd } = await import('../src/trial');
const { giveMastery } = await import('../src/mastery');
const { damageMonster, damagePlayer } = await import('../src/combat');
const { applyStatus } = await import('../src/status');
const { handleLook } = await import('../src/classes');
const { handleSkillUpgrade } = await import('../src/skills');
const { giveXp } = await import('../src/xp');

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

// ---------------------------------------------------------------- shared data

await check('tiers: F E D C B A S SS SSS; wheel slices are exactly as wide as the odds, and spins at any moment land like that', () => {
  assert(TIER_IDS.join() === 'F,E,D,C,B,A,S,SS,SSS' && TIER_IDS.every((t) => TIERS[t]), TIER_IDS.join());
  const sum = TIER_IDS.reduce((n, t) => n + WHEEL_ODDS[t], 0);
  assert(Math.abs(sum - 100) < 1e-9, `sum ${sum}`);
  for (const s of RANK_SLICES) assert(Math.abs((s.to - s.from) / 3.6 - WHEEL_ODDS[s.id]) < 1e-9, `${s.id}: slice ${s.to - s.from} degrees`);
  assert(RANK_SLICES.length === TIER_IDS.length && TALENT_SLICES.length === TALENT_ORDER.filter((id) => TALENTS[id].enabled !== false).length, 'slices missing');
  assert(TALENT_SLICES.every((s) => Math.abs(s.to - s.from - 360 / TALENT_SLICES.length) < 1e-9), 'talent slices differ');
  const N = 200_000;
  const got = Object.fromEntries(TIER_IDS.map((t) => [t, 0])) as Record<Tier, number>;
  for (let i = 0; i < N; i++) {
    // A person: opens, looks for up to 8 s, holds up to 3 s.
    const hold = Math.random() * 3000;
    got[sliceAt(RANK_SLICES, restAngle(idleAngle(Math.random() * 8000 + hold), spinSpeed(hold))).id]++;
  }
  for (const t of TIER_IDS) {
    const want = WHEEL_ODDS[t] / 100;
    const sd = Math.sqrt((want * (1 - want)) / N);
    assert(Math.abs(got[t] / N - want) < 6 * sd, `${t}: ${got[t] / N} want ${want}`);
  }
  return TIER_IDS.map((t) => `${t} ${((got[t] / N) * 100).toFixed(2)}`).join(' ');
});

const step = (id: ClassId): EvolveChoice => ({ kind: 'class', id });
/** A view that meets every requirement at rank `rank`. */
function fullView(line: ClassId[], rank: Tier, over: Partial<EvolutionView> = {}): EvolutionView {
  const lots = Object.fromEntries(TRIAL_KINDS.map((k) => [k, 1e6]));
  return { line, asc: [], level: 999, rank, mastery: MASTERY_MAX, feats: Object.fromEntries(FEAT_IDS.map((f) => [f, 1e6])), trial: lots, count: () => 1e6, ...over };
}

await check('evolutionStatusOf: one line per missing requirement, no raw item ids; shortcuts B+ (materials), S+ (half trial), SSS', () => {
  const st = (v: EvolutionView, to: ClassId) => evolutionStatusOf(step(to), v);
  const none = st(fullView(['warrior'], 'F', { level: 1, mastery: 1, trial: {}, count: () => 0 }), 'swordsman');
  assert(!none.ok && none.needs.length === 5 && none.needs.every((n) => !n.ok), `needs ${JSON.stringify(none.needs)}`);
  assert(none.needs.every((n) => !/iron_ore|relic|coin|evo_/.test(n.text)), 'raw item ids');
  assert(none.cost.evo_2 === 1 && none.cost.coin === 150, JSON.stringify(none.cost));
  const steps = (rank: Tier, to: ClassId) => evolveNeeds(step(to), rank);
  assert(steps('C', 'blade_master').materials?.relic === 1 && !steps('B', 'blade_master').materials?.relic && steps('B', 'blade_master').materials?.coin, 'B: materials');
  assert(steps('A', 'death_sovereign').materials?.relic && !steps('SSS', 'death_sovereign').materials?.relic, 'SSS: stage 4 materials');
  assert(steps('A', 'swordsman').trial?.n === 40 && steps('S', 'swordsman').trial?.n === 20, 'S: half trial');
  assert(st(fullView(['mage'], 'F', { feats: {} }), 'engineer').needs.some((n) => n.kind === 'feat' && !n.ok), 'feat line');
  const hidden = (n: number) => st(fullView(['warrior', 'swordsman'], 'F', { feats: { fogBloodMoon: n } }), 'night_warden');
  assert(hidden(0).secret && !hidden(1).secret && hidden(1).ok, 'hidden class');
});

await check('pathTo / sanitizePath: every class has a valid path; broken saved paths keep their valid start', () => {
  for (const c of CLASS_IDS) {
    const l = pathTo(c);
    assert(BASIC_CLASSES.includes(l[0]) && l[l.length - 1] === c && l.length === CLASSES[c].stage && sanitizePath(l).join() === l.join(), `${c}: ${l}`);
  }
  assert(sanitizePath(['archer', 'assassin', 'night_ranger']).join() === 'archer,assassin,night_ranger', 'other valid line');
  for (const bad of [undefined, 'x', [], ['guardian'], ['nobody', 'guardian'], [null, 'guardian']]) assert(sanitizePath(bad).length === 0, `bad ${JSON.stringify(bad)}`);
  assert(sanitizePath(['mage', 'guardian']).join() === 'mage', 'wrong branch');
});

await check('rank effects: never go down with the rank; attributes only on the main ones; damage grows moderately; traits at S / SS / SSS', () => {
  for (let i = 1; i < TIER_IDS.length; i++) {
    const a = RANK_EFFECTS[TIER_IDS[i - 1]];
    const b = RANK_EFFECTS[TIER_IDS[i]];
    assert(b.attr >= a.attr && b.passive >= a.passive && b.skillMax >= a.skillMax && b.mastery >= a.mastery, TIER_IDS[i]);
  }
  let worst = 0;
  for (const c of CLASS_IDS) {
    const base = { line: pathTo(c), level: 30, alloc: emptyAttrs(), equip: {}, held: null, gearAtk: 0, gearDef: 0, mastery: 1 };
    const f = computePower({ ...base, rank: 'F' });
    let prev = f.rating;
    for (const r of TIER_IDS) {
      const bonus = rankAttrBonus(c, r);
      const main = classMainAttrs(c) as string[];
      assert(Object.values(bonus).reduce((n, v) => n + v, 0) === RANK_EFFECTS[r].attr && Object.entries(bonus).every(([k, v]) => v === 0 || main.includes(k)), `${c} ${r} bonus`);
      const pw = computePower({ ...base, rank: r });
      assert(pw.rating >= prev, `${c} ${r}: rating ${pw.rating} < ${prev}`);
      prev = pw.rating;
      for (const k of ['meleeMult', 'rangedMult', 'magicMult'] as const) worst = Math.max(worst, pw[k] / f[k]);
      assert(rankTrait(pathTo(c), r).length === (r === 'S' ? 1 : r === 'SS' ? 2 : r === 'SSS' ? 3 : 0), `${c} ${r} traits`);
    }
  }
  assert(worst < 1.25, `SSS multiplies a damage type by ${worst}`);
  return `largest damage multiplier SSS / F ×${worst.toFixed(3)}`;
});

await check('mastery curve: masteryNext 50 + 30 L, max 20, bonus points ⌊L / 2⌋; level 0 gains nothing', () => {
  assert(masteryNext(0) === 0 && masteryNext(1) === 80 && masteryNext(MASTERY_MAX) === 0 && masteryBonus(20).attrPoints === 10 && masteryBonus(0).attrPoints === 0, 'numbers');
  const s = { level: 0, xp: 0 };
  assert(masteryAdd(s, 1000) === 0 && s.xp === 0, 'level 0');
  const m = { level: 1, xp: 0 };
  assert(masteryAdd(m, 80 + 110 + 5) === 2 && m.level === 3 && m.xp === 5, JSON.stringify(m));
  masteryAdd(m, 1e9);
  assert(Number(m.level) === MASTERY_MAX && Number(m.xp) === 0, JSON.stringify(m));
  let total = 0;
  for (let l = 1; l < MASTERY_MAX; l++) total += masteryNext(l);
  return `${total} XP to ${MASTERY_MAX}`;
});

await check('skills: every tier up to SS has an enabled skill; every class has its own', () => {
  for (const t of TIER_IDS.filter((x) => x !== 'SSS')) assert(SKILL_IDS.some((id) => SKILLS[id].tier === t && SKILLS[id].enabled !== false), `no ${t} skill`);
  for (const c of CLASS_IDS) assert(CLASSES[c].skills.length > 0 && CLASSES[c].skills.every((id: SkillId) => SKILLS[id].tree === c) && CLASSES[c].starts.every((id) => CLASSES[c].skills.includes(id)), c);
});

// ---------------------------------------------------------------- server

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
function account(username: string, isAdmin = false): Account {
  return { username, salt: '', hash: '', isAdmin, createdAt: new Date(0).toISOString() };
}
const seed = 7711;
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
type Saved = { wheelTier?: string | null; wheel?: { tier: string }; rank?: string; cls?: string; line?: string[] };
/** What world.json held for the player at the moment S2C wheel arrived. */
const disk: { saved: Saved | null } = { saved: null };
const connect = (name: string, isAdmin = false): Client => {
  const msgs: S2C[] = [];
  const ws = {
    readyState: 1,
    send: (data: string) => {
      const m = JSON.parse(data) as S2C;
      msgs.push(m);
      if (m.t !== 'wheel') return;
      try {
        disk.saved = (JSON.parse(fs.readFileSync(PATHS.world, 'utf8')) as { players: Record<string, Saved> }).players[name] ?? null;
      } catch {
        disk.saved = null;
      }
    },
    close: () => {},
    terminate: () => {},
  } as unknown as WebSocket;
  return { s: game.connect(ws, account(name, isAdmin)), p: null as unknown as Player, msgs };
};
/** Opens, holds and releases the wheel; the server clock is given, so the landing is known. */
let spinClock = 1000;
const spin = async (c: Client, idle = 700, hold = 400): Promise<Extract<S2C, { t: 'wheel' }>> => {
  const m = c.msgs.length;
  await handleSpin(game, c.s, c.p, 'open', spinClock);
  await handleSpin(game, c.s, c.p, 'hold', (spinClock += idle));
  await handleSpin(game, c.s, c.p, 'release', (spinClock += hold));
  const w = c.msgs.slice(m).find((x): x is Extract<S2C, { t: 'wheel' }> => x.t === 'wheel');
  assert(w, 'no S2C wheel');
  return w;
};
const toasts = (c: Client, from: number) => c.msgs.slice(from).filter((m): m is Extract<S2C, { t: 'toast' }> => m.t === 'toast').map((m) => m.text);
const A = connect('alice');
const B = connect('bob');
const ADM = connect('admin', true);
game.openWorld('test-awaken');
for (const c of [A, B, ADM]) c.p = c.s.player!;
const p = A.p;
world.day = 4;
/** Current class as a plain string (no narrowing between calls that change it). */
const cls = (): string => String(p.cls);

await check('protected time: look picker, awakening, wheel; ends on time, on walking and on acting; no free invulnerability', async () => {
  const c = connect('shielded');
  c.p = c.s.player!;
  const q = c.p;
  const hit = (n = 5): number => damagePlayer(game, q, n, { fromMonster: true, by: 'zombie' });
  const tick = (sec: number): void => {
    world.simTime += sec;
    updateVitals(game, 0.05);
  };
  const view = () => game.selfStateFor(q).protect;
  assert(view()?.kind === 'look' && view()?.left === null, `look ${JSON.stringify(view())}`);
  const hunger = q.hunger;
  tick(500);
  assert(hit() === 0 && q.hunger === hunger, 'hurt or hungry while choosing the look');
  assert(!applyStatus(game, { kind: 'player', p: q }, 'poison', 5, 1, 'm1'), 'poisoned');
  handleLook(game, c.s, q, { look: { body: 'm', skin: 0, hair: 0, hairColor: 0 } });
  assert(view()?.kind === 'grace' && hit() === 0, 'grace after the look');
  q.x += 2; // walking is fine in the grace time
  tick(1);
  assert(view()?.kind === 'grace', 'grace ended by walking');
  tick(PROTECT.GRACE_NEW_SEC);
  assert(!view() && hit() > 0, 'grace did not end');
  const send = (m: Record<string, unknown>): void => game.handleMessage(c.s, m);
  send({ t: 'awakenOpen', open: true });
  assert(!view(), 'a level-1 character got protected');
  q.level = AWAKEN_LEVEL;
  refreshEffects(q);
  send({ t: 'awakenOpen', open: true });
  assert(!view(), 'protected right after a hit');
  tick(PROTECT.AWAKEN_CALM_SEC + 1);
  send({ t: 'awakenOpen', open: true });
  assert(view()?.kind === 'awaken' && hit() === 0, 'awakening not protected');
  send({ t: 'attack', a: 0 });
  assert(!view(), 'attacking kept the protection');
  send({ t: 'awakenOpen', open: true });
  assert(!view(), 'protected again at once');
  tick(PROTECT.AWAKEN_AGAIN_SEC + 1);
  send({ t: 'awakenOpen', open: true });
  assert(view()?.kind === 'awaken', 'not protected after the pause');
  q.x += 1;
  tick(0.05);
  assert(!view(), 'walking kept the protection');
  tick(20);
  await handleAwaken(game, c.s, q, { cls: 'mage' });
  assert(view()?.kind === 'wheel' && hit() === 0, 'wheel not protected');
  await spin(c);
  await spin(c);
  assert(view()?.kind === 'wheel' && q.wheel, 'protection lost while spinning');
  send({ t: 'wheelSeen' });
  assert(view()?.kind === 'grace', 'no grace after the wheel');
  tick(PROTECT.GRACE_SEC + 1);
  send({ t: 'wheelSeen' });
  assert(!view() && hit() > 0, 'wheelSeen again gave protection');
});

await check('awaken: refused at levels 1–4, for an advanced class and for nonsense; awakenReady appears at 5', async () => {
  for (let l = 1; l < AWAKEN_LEVEL; l++) {
    p.level = l;
    const m = A.msgs.length;
    await handleAwaken(game, A.s, p, { cls: 'warrior' });
    assert(p.cls === null && p.wheel === null && toasts(A, m).some((t) => /Cần cấp 5/.test(t)) && !game.selfStateFor(p).awakenReady, `level ${l}`);
  }
  p.level = 4;
  p.xp = 0;
  giveXp(game, p, xpToNext(4));
  assert(Number(p.level) === 5 && game.selfStateFor(p).awakenReady, `level ${p.level}`);
  for (const c of [...CLASS_IDS.filter((x) => !BASIC_CLASSES.includes(x)), 'nobody', null, 7]) {
    await handleAwaken(game, A.s, p, { cls: c });
    assert(p.cls === null && p.wheel === null, `awakened as ${c}`);
  }
});

await check('awaken: class, mastery 1, the four basic skills on the bar, starter items, rank F; the player spins rank then talent; in world.json before S2C wheel; once only', async () => {
  const goal = STORY.findIndex((g) => g.id === 'awaken');
  assert(goal > 0 && STORY[goal].check.kind === 'awaken', 'no awaken story goal');
  p.goal = goal;
  p.inv = emptyInventory(INV_SIZE);
  const m = A.msgs.length;
  await handleAwaken(game, A.s, p, { cls: 'archer' });
  assert(!A.msgs.slice(m).some((x) => x.t === 'wheel') && String(p.rank) === 'F' && p.wheel === null, 'the server spun by itself');
  assert(JSON.stringify(game.selfStateFor(p).spin) === '{"stage":"rank","tier":null}', 'no pending spin');
  // Released without holding, or without opening: nothing.
  const m1 = A.msgs.length;
  await handleSpin(game, A.s, p, 'release', 10);
  await handleSpin(game, A.s, p, 'open', 10);
  await handleSpin(game, A.s, p, 'release', 20);
  assert(!A.msgs.slice(m1).some((x) => x.t === 'wheel') && p.wheelTier === null, 'spun without holding');
  const r1 = await spin(A, 1234, 567);
  const rot = restAngle(idleAngle(1234 + 567), spinSpeed(567));
  assert(r1.stage === 'rank' && !r1.talent && r1.tier === sliceAt(RANK_SLICES, rot).id && restAngle(r1.start, r1.speed) === rot, `rank landing ${JSON.stringify(r1)}`);
  assert(disk.saved?.wheelTier === r1.tier && disk.saved.rank === r1.tier && String(p.rank) === r1.tier, 'rank not saved first');
  // Put off, and a reload: the talent spin is still there, the rank is not spun again.
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
  assert(back.wheelTier === r1.tier && back.wheel === null && back.rank === r1.tier, 'pending spin lost on reload');
  const w = (await spin(A)) as Extract<S2C, { t: 'wheel' }> & { talent: TalentId };
  assert(w.stage === 'talent' && w.talent === sliceAt(TALENT_SLICES, restAngle(w.start, w.speed)).id && w.tier === r1.tier, `talent landing ${JSON.stringify(w)}`);
  assert(game.selfStateFor(p).spin === undefined && p.wheelTier === null, 'a third spin');
  const m3 = A.msgs.length;
  await handleSpin(game, A.s, p, 'open', 1);
  await handleSpin(game, A.s, p, 'hold', 2);
  await handleSpin(game, A.s, p, 'release', 3);
  assert(!A.msgs.slice(m3).some((x) => x.t === 'wheel'), 'spun a third time');
  const sv = disk.saved;
  assert(sv && sv.wheel?.tier === w.tier && sv.rank === w.tier && sv.line?.join() === 'archer', `on disk ${JSON.stringify(sv)?.slice(0, 200)}`);
  assert(cls() === 'archer' && p.line.join() === 'archer' && p.rank === w.tier && p.talents[w.talent] === w.tier && p.talentBase[w.talent] === w.tier && !p.wheelSeen, 'state');
  assert(p.mastery.level === 1 && CLASSES.archer.starts.length === 4 && p.skillBar.slice(0, 4).join() === CLASSES.archer.starts.join() && CLASSES.archer.starts.every((id) => p.skills[id] === 1), `mastery ${p.mastery.level} skills ${JSON.stringify(p.skills)}`);
  assert(countItem(p.inv, 'eq_bow_t1') === 1 && countItem(p.inv, 'arrow') === CLASSES.archer.starterArrows, 'starter');
  assert(p.goal === goal + 1, `goal ${p.goal}`);
  const self = game.selfStateFor(p);
  assert(self.rank === w.tier && self.line.join() === 'archer' && self.mastery.next === 80 && !self.awakenReady, 'SelfState');
  const before = JSON.stringify([p.wheel, p.rank, p.cls]);
  const m2 = A.msgs.length;
  await handleAwaken(game, A.s, p, { cls: 'warrior' });
  assert(JSON.stringify([p.wheel, p.rank, p.cls]) === before && !A.msgs.slice(m2).some((x) => x.t === 'wheel'), 'awakened twice');
  return `${w.talent} ${w.tier}`;
});

await check('awaken: two requests at once awaken / spin once', async () => {
  B.p.level = 5;
  const m = B.msgs.length;
  await Promise.all([handleAwaken(game, B.s, B.p, { cls: 'mage' }), handleAwaken(game, B.s, B.p, { cls: 'healer' })]);
  assert(B.p.cls === 'mage', `${B.p.cls}`);
  await handleSpin(game, B.s, B.p, 'open', 0);
  await handleSpin(game, B.s, B.p, 'hold', 500);
  await Promise.all([handleSpin(game, B.s, B.p, 'release', 900), handleSpin(game, B.s, B.p, 'release', 901)]);
  assert(B.msgs.slice(m).filter((x) => x.t === 'wheel').length === 1 && B.p.wheel === null && B.p.wheelTier, 'released twice');
});

// Evolutions

function setup(c: ClassId, rank: Tier, level: number, mastery: number): void {
  const line = pathTo(c);
  p.dead = false;
  p.asc = [];
  p.trial = {};
  p.line = line;
  p.cls = c;
  p.rank = rank;
  p.level = level;
  p.mastery = { level: mastery, xp: 3 };
  p.skills = { second_wind: 1, [CLASSES[line[0]].starts[0]]: 2 };
  p.skillBar = ['second_wind', CLASSES[line[0]].starts[0], null, null];
  p.alloc = emptyAttrs();
  p.feats = {};
  p.inv = emptyInventory(INV_SIZE);
  p.lastCombatSim = -1e9;
  refreshEffects(p);
}
function giveNeeds(to: ClassId): void {
  const e = evolveNeeds(step(to), p.rank);
  if (e.scroll) addItem(p.inv, e.scroll, 1);
  if (e.trial) p.trial[e.trial.kind] = e.trial.n;
  for (const [it, n] of Object.entries(e.materials ?? {}) as [ItemId, number][]) addItem(p.inv, it, n);
}
const evolve = (to: string): string[] => {
  const m = A.msgs.length;
  game.handleMessage(A.s, { t: 'evolve', to });
  return toasts(A, m);
};

await check('evolve: each missing requirement refuses and takes nothing (level, mastery, trial, scroll, every material, combat); wrong branch, Survivor, dead refused', () => {
  const e = evolveNeeds(step('guardian'), 'F');
  const refuse = (label: string, re: RegExp, to: ClassId = 'guardian') => {
    const before = JSON.stringify([p.inv, p.cls, p.line, p.skills]);
    const t = evolve(to);
    assert(JSON.stringify([p.inv, p.cls, p.line, p.skills]) === before && t.some((x) => re.test(x)), `${label}: ${p.cls} ${t}`);
  };
  setup('warrior', 'F', e.level - 1, e.mastery);
  giveNeeds('guardian');
  refuse('level', new RegExp(`Cấp nhân vật ${e.level}`));
  setup('warrior', 'F', e.level, e.mastery - 1);
  giveNeeds('guardian');
  refuse('mastery', /Thông thạo/);
  setup('warrior', 'F', e.level, e.mastery);
  giveNeeds('guardian');
  p.trial = { block: e.trial!.n - 1 };
  refuse('trial', /Đỡ đòn/);
  for (const [it, n] of [[e.scroll!, 1], ...Object.entries(e.materials!)] as [ItemId, number][]) {
    setup('warrior', 'F', e.level, e.mastery);
    giveNeeds('guardian');
    const i = p.inv.findIndex((x) => x?.item === it);
    if (n === 1) p.inv[i] = null;
    else p.inv[i]!.qty = n - 1;
    refuse(it, new RegExp(ITEMS[it].name.replace(/[()]/g, '\\$&')));
  }
  setup('warrior', 'F', e.level, e.mastery);
  giveNeeds('guardian');
  p.lastCombatSim = world.simTime - 1;
  refuse('combat', /giao chiến/);
  p.lastCombatSim = -1e9;
  refuse('wrong branch', /không đi tiếp/, 'fire_mage');
  refuse('skip a stage', /không đi tiếp/, 'fortress_knight');
  p.dead = true;
  evolve('guardian');
  assert(cls() === 'warrior', 'evolved while dead');
  p.dead = false;
  p.cls = null;
  p.line = [];
  refuse('Survivor', /Thức tỉnh/);
});

await check('evolve: pays exactly; rank, mastery, talents, points and skills kept; class skill learned; earlier skills usable; starter; trial restarts; save round trip', () => {
  setup('warrior', 'D', STAGE_LEVEL[2], 5);
  giveNeeds('spearman');
  addItem(p.inv, 'coin', 7);
  p.alloc = { ...emptyAttrs(), str: 4 };
  p.talents = { strength: 'C' };
  refreshPower(p);
  const m = A.msgs.length;
  const t = evolve('spearman');
  assert(cls() === 'spearman' && p.line.join() === 'warrior,spearman', `${p.cls} ${t}`);
  assert(p.rank === 'D' && p.mastery.level === 5 && p.mastery.xp === 3 && p.alloc.str === 4 && p.talents.strength === 'C' && Object.keys(p.trial).length === 0, 'kept');
  assert(countItem(p.inv, 'coin') === 7 && countItem(p.inv, 'evo_2') === 0, 'cost not exact');
  assert(p.skills.heavy_strike === 2 && p.skills.spear_thrust === 1 && p.skillBar.join() === 'second_wind,heavy_strike,spear_thrust,,', `skills ${JSON.stringify(p.skills)} ${p.skillBar}`);
  assert(skillAllowed('heavy_strike', p.line) && skillAllowed('spear_thrust', p.line) && !skillAllowed('piercing_arrow', p.line), 'skillAllowed');
  assert(countItem(p.inv, 'eq_spear_t1') === 1 && p.power.cls === 'spearman', 'starter / power');
  const banner = A.msgs.slice(m).filter((x) => x.t === 'banner');
  assert(JSON.stringify([banner, A.s.bannerQ]).includes(CLASSES.spearman.lore), `banner ${JSON.stringify(banner)}`);
  p.trial = { crit: 12, floor: 3 };
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
  assert(
    back.cls === 'spearman' && back.line.join() === 'warrior,spearman' && back.rank === 'D' && back.mastery.level === 5 && back.mastery.xp === 3 && back.skills.heavy_strike === 2 && back.skillBar.join() === p.skillBar.join() && back.alloc.str === 4 && back.trial.crit === 12 && back.trial.floor === 3,
    'round trip',
  );
});

await check('evolve: rare and hidden classes need their feats; a hidden one only says so', () => {
  setup('mage', 'F', 100, 20);
  giveNeeds('engineer');
  assert(evolve('engineer').some((t) => /Chưa đủ/.test(t)) && cls() === 'mage', 'engineer without repairs');
  p.feats.repairs = 100;
  evolve('engineer');
  assert(cls() === 'engineer', `${p.cls}`);
  giveNeeds('night_warden');
  const t = evolve('night_warden').join();
  assert(/lớp ẩn/.test(t) && !/trăng máu/.test(t) && cls() === 'engineer', `night warden: ${t}`);
  p.feats.fogBloodMoon = 1;
  evolve('night_warden');
  assert(cls() === 'night_warden', `${p.cls}`);
});

await check('evolve: a full bag never blocks it', () => {
  setup('warrior', 'F', STAGE_LEVEL[2], 5);
  giveNeeds('guardian');
  for (let i = 0; i < INV_SIZE; i++) if (!p.inv[i]) p.inv[i] = { item: 'stone_axe', qty: 1 };
  evolve('guardian');
  assert(cls() === 'guardian' && countItem(p.inv, 'eq_shield_t1') === 1, `${p.cls}`);
});

await check('toasts: a finished trial and a ready step are announced once each', () => {
  setup('warrior', 'F', STAGE_LEVEL[2], 5);
  giveNeeds('swordsman');
  p.trial = { crit: 39 };
  const m = A.msgs.length;
  announceReady(game, p);
  assert(!toasts(A, m).length, 'announced too early');
  trialAdd(game, p, 'crit');
  trialAdd(game, p, 'crit');
  announceReady(game, p);
  announceReady(game, p);
  const t = toasts(A, m);
  assert(t.filter((x) => /Xong thử thách/.test(x)).length === 1 && t.filter((x) => /Đã đủ điều kiện/.test(x) && x.includes(CLASSES.swordsman.name)).length === 1, JSON.stringify(t));
});

// Mastery hooks, skill cap

await check('mastery sources: a kill gives the monster XP × rank, a Survivor nothing; even levels give an attribute point', () => {
  setup('warrior', 'SSS', 10, 1);
  p.mastery.xp = 0;
  const kill = () => {
    const m = game.mobs.create('zombie', p.x + 1, p.y, 1, 1);
    m.noBurn = true;
    m.hp = 1;
    game.monsters.set(m.id, m);
    damageMonster(game, m, 10, { player: p, session: A.s });
  };
  kill();
  const want = MONSTERS.zombie.xp * MASTERY_XP.kill * RANK_EFFECTS.SSS.mastery;
  assert(Math.abs(p.mastery.xp - want) < 1e-6, `xp ${p.mastery.xp} want ${want}`);
  const lvl = p.level;
  giveMastery(game, p, 200);
  assert(Number(p.mastery.level) >= 2 && p.power.attrPoints === attrPointsForLevel(lvl) + masteryBonus(p.mastery.level).attrPoints, `level ${p.mastery.level} points ${p.power.attrPoints}`);
  p.cls = null;
  p.line = [];
  p.mastery = { level: 0, xp: 0 };
  kill();
  assert(p.mastery.level === 0 && p.mastery.xp === 0, 'a Survivor gained mastery');
});

await check('skill level cap follows the rank: F–C 5, B–A 6, S–SS 7, SSS 8', () => {
  const caps: string[] = [];
  for (const r of TIER_IDS) {
    setup('warrior', r, 30, 5);
    p.skills.heavy_strike = 1;
    for (let l = 1; l < 8; l++) {
      const c = skillUpgradeCost(SKILLS.heavy_strike.tier, l);
      addItem(p.inv, 'coin', c.coins);
      addItem(p.inv, 'skill_fragment', c.fragments);
    }
    for (let i = 0; i < 10; i++) handleSkillUpgrade(game, A.s, p, { id: 'heavy_strike' });
    assert(p.skills.heavy_strike === rankSkillMaxLevel(r), `${r}: ${p.skills.heavy_strike}`);
    caps.push(`${r} ${p.skills.heavy_strike}`);
  }
  assert(caps.join() === 'F 5,E 5,D 5,C 5,B 6,A 6,S 7,SS 7,SSS 8', caps.join());
});

// Saves, admin

await check('saves: class, line, rank and mastery sanitized; level ≥ 5 without a class → awakening pending; garbage safe', () => {
  const load = (o: object) => playerFromSave('old', { name: 'old', ...o } as never, world);
  for (const c of CLASS_IDS) {
    const q = load({ level: 100, line: pathTo(c), rank: 'S', skills: { second_wind: 1, [CLASSES[c].skills[0]]: 3 } });
    assert(q.cls === c && q.line.join() === pathTo(c).join() && q.rank === 'S' && q.skills[CLASSES[c].skills[0]] === 3, `${c}: ${q.cls} ${q.line} ${q.rank}`);
  }
  assert(load({ level: 9, line: ['warrior'] }).rank === 'F', 'no rank → F');
  const pend = load({ level: 9, line: [], inv: [{ item: 'nope', qty: 1 }, { item: 'wood', qty: 3 }] });
  assert(pend.cls === null && pend.rank === null && pend.line.length === 0 && game.selfStateFor(pend).awakenReady && countItem(pend.inv, 'wood') === 3, 'pending');
  assert(!game.selfStateFor(load({ level: 4 })).awakenReady, 'level 4');
  const g = load({ level: 9, rank: 'Q', line: 5, mastery: 'x' });
  assert(g.cls === null && g.rank === null && g.mastery.level === 0, 'garbage class');
  const h = load({ level: 9, rank: 'Q', line: ['mage', 'warrior'], mastery: { level: 999, xp: -5 } });
  assert(h.rank === 'F' && h.line.join() === 'mage' && h.mastery.level === MASTERY_MAX && h.mastery.xp === 0, `garbage ${JSON.stringify([h.rank, h.line, h.mastery])}`);
  const i = load({ level: 9, rank: 'SS', line: ['mage'], mastery: { level: 2, xp: 1e9 } });
  assert(i.rank === 'SS' && i.mastery.level === 2 && i.mastery.xp < masteryNext(2), 'xp clamped');
});

await check('admin: setRank / grantClass / resetWheel; non-admin refused; after a reset the player awakens and spins again', async () => {
  setup('warrior', 'F', 15, 5);
  const m0 = A.msgs.length;
  game.handleMessage(A.s, { t: 'admin', cmd: 'setRank', name: 'alice', rank: 'SSS' });
  assert(String(p.rank) === 'F' && toasts(A, m0).some((t) => t.includes('quyền')), 'non-admin');
  game.handleMessage(ADM.s, { t: 'admin', cmd: 'setRank', name: 'alice', rank: 'SSS' });
  assert(String(p.rank) === 'SSS', 'setRank');
  game.handleMessage(ADM.s, { t: 'admin', cmd: 'grantClass', name: 'alice', cls: 'wanderer' });
  assert(cls() === 'wanderer' && p.line.join() === pathTo('wanderer').join() && String(p.rank) === 'SSS', `line ${p.line}`);
  game.handleMessage(ADM.s, { t: 'admin', cmd: 'resetWheel', name: 'alice' });
  assert(cls() === 'null' && p.line.length === 0 && String(p.rank) === 'null' && p.wheel === null && Number(p.mastery.level) === 0 && Object.keys(p.skills).join() === 'second_wind', 'resetWheel');
  assert(game.selfStateFor(p).awakenReady, 'not ready again');
  const m = A.msgs.length;
  await handleAwaken(game, A.s, p, { cls: 'healer' });
  await spin(A);
  await spin(A);
  assert(cls() === 'healer' && A.msgs.slice(m).filter((x) => x.t === 'wheel').length === 2 && p.wheel !== null, 'second awakening after the reset');
});

await check('server log has no errors', () => {
  assert(serverErrors.length === 0, serverErrors.slice(0, 3).join(' | '));
});

out(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  out('\nFailures:');
  for (const f of failures) out(`  - ${f}`);
}
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
