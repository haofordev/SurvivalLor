/**
 * The whole class tree on the server: every path from Survivor to stage 6 is walked with the real C2S awaken / evolve (awaken.ts,
 * shared/awakening.ts), one stub player, no network. At every step: each missing requirement refuses and takes nothing, a step that is
 * not offered is refused, the exact cost is taken once, everything else stays, a save round trip keeps path, ascensions and trial, and
 * the skills of all classes of the path may be used.
 *
 *   npx tsx scripts/test-evolution.ts           (from server/; or: npm run test-evolution -w server)
 *   VERBOSE=1 npx tsx scripts/test-evolution.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  ASCENSION,
  ASCENSIONS,
  AWAKEN_LEVEL,
  BASIC_CLASSES,
  CLASSES,
  CLASS_IDS,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  INV_SIZE,
  SKILLS,
  TRIAL_KINDS,
  addItem,
  classTitle,
  countItem,
  emptyInventory,
  evolutionStatusOf,
  nextChoices,
  pathStage,
  skillAllowed,
  type EvolutionStatus,
  type EvolveChoice,
  type FeatId,
  type ItemId,
  type S2C,
  type TrialKind,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game } from '../src/game';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-evolution-'));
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
const { generateMap } = await import('../src/mapgen');
const { playerFromSave, playerToSave, refreshEffects } = await import('../src/players');
const { handleAwaken } = await import('../src/awaken');
const { evolutionViewOf } = await import('../src/evolution');

let passed = 0;
let failed = 0;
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
    out(`FAIL  ${name}: ${err instanceof CheckError ? err.message : (err as Error).stack ?? String(err)}`);
  }
}

const seed = 515;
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
const msgs: S2C[] = [];
const ws = { readyState: 1, send: (d: string) => msgs.push(JSON.parse(d) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
const s = game.connect(ws, { username: 'alice', salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() } as Account);
game.openWorld('test-evolution');
const p = s.player!;
p.lookSet = true;
p.guard = null;
(game as unknown as { save: () => Promise<boolean> }).save = async () => true;

type State = Pick<typeof p, 'line' | 'cls' | 'asc' | 'skills' | 'skillBar' | 'alloc' | 'talents' | 'essence'> & { mastery: typeof p.mastery; feats: typeof p.feats };
const keep = (): State => structuredClone({ line: [...p.line], cls: p.cls, asc: [...p.asc], skills: p.skills, skillBar: p.skillBar, alloc: p.alloc, talents: p.talents, essence: p.essence, mastery: p.mastery, feats: p.feats });
const label = (): string => [...p.line, ...p.asc].join(' > ');

const statusOf = (c: EvolveChoice): EvolutionStatus => evolutionStatusOf(c, evolutionViewOf(p));
/** The character meets exactly what `c` needs (level, mastery, trial, feats, bag). */
function meet(c: EvolveChoice): EvolutionStatus {
  p.trial = {};
  p.feats = {};
  p.inv = emptyInventory(INV_SIZE);
  p.level = p.mastery.level = 1;
  p.mastery.xp = 3;
  const st = statusOf(c);
  const want = (kind: string): number => st.needs.find((n) => n.kind === kind)?.want ?? 1;
  p.level = want('level');
  p.mastery.level = want('mastery');
  const need = { ...(c.kind === 'class' ? CLASSES[c.id].needs : {}) };
  for (const [f, n] of Object.entries(need.feat ?? {}) as [FeatId, number][]) p.feats[f] = n;
  for (const [item, n] of Object.entries(st.cost) as [ItemId, number][]) assert(addItem(p.inv, item, n) === 0, `${item} does not fit`);
  // The trial kind is not in the need line: the only counter that fulfils it.
  if (st.needs.some((n) => n.kind === 'trial')) {
    const kind = TRIAL_KINDS.find((k) => evolutionStatusOf(c, { ...evolutionViewOf(p), trial: { [k]: want('trial') } }).ok);
    assert(kind, `${label()} → ${c.id}: no trial kind fulfils it`);
    p.trial = { [kind]: want('trial') };
  }
  return st;
}
function evolve(to: string): string[] {
  const m = msgs.length;
  game.handleMessage(s, { t: 'evolve', to });
  return msgs.slice(m).flatMap((x) => (x.t === 'toast' ? [x.text] : []));
}

let steps = 0;
let paths = 0;
let refusals = 0;
const classesSeen = new Set<string>();
const ascSeen = new Set<string>();

/** One offered step, all refusals first. Leaves `p` after the step. */
function takeOne(c: EvolveChoice): void {
  const at = `${label()} → ${c.id}`;
  const before = keep();
  const same = (what: string, texts: string[]): void => {
    const now = keep();
    assert(JSON.stringify([now.line, now.asc, now.skills]) === JSON.stringify([before.line, before.asc, before.skills]) && texts.length > 0, `${at}: went on without ${what} (${texts})`);
    refusals++;
  };
  const st = meet(c);
  for (const n of st.needs) {
    meet(c);
    let item: ItemId | undefined;
    if (n.kind === 'level') p.level--;
    else if (n.kind === 'mastery') p.mastery.level--;
    else if (n.kind === 'trial') for (const k of Object.keys(p.trial) as TrialKind[]) p.trial[k]!--;
    else if (n.kind === 'feat') for (const f of Object.keys(p.feats) as FeatId[]) p.feats[f]!--;
    else {
      item = (Object.keys(st.cost) as ItemId[]).find((i) => st.cost[i] === n.want && countItem(p.inv, i) === n.want);
      const i = p.inv.findIndex((x) => x?.item === item);
      if (--p.inv[i]!.qty === 0) p.inv[i] = null;
    }
    const bag = JSON.stringify(p.inv);
    same(`${n.kind} ${item ?? ''}`, evolve(c.id));
    assert(JSON.stringify(p.inv) === bag, `${at}: a refused step took items`);
  }
  meet(c);
  p.lastCombatSim = world.simTime;
  same('leaving combat', evolve(c.id));
  p.lastCombatSim = -1e9;
  // Steps that are not offered here.
  const offered = new Set(nextChoices(p.line, p.asc).map((x) => x.id));
  for (const other of [...CLASS_IDS, ...ASCENSIONS.map((a) => a.id), 'nope'].filter((x, i) => !offered.has(x) && (i + steps) % 7 === 0)) same(`being offered ${other}`, evolve(other));

  // Paid exactly: one of each item more than needed stays.
  addItem(p.inv, 'coin', 7);
  p.trial = { ...p.trial, floor: Math.max(1, p.trial.floor ?? 0) };
  const mastery = { ...p.mastery };
  const feats = { ...p.feats };
  const texts = evolve(c.id);
  assert((c.kind === 'class' ? p.cls : p.asc[p.asc.length - 1]) === c.id, `${at}: refused with everything met (${texts})`);
  for (const i of Object.keys(st.cost) as ItemId[]) assert(countItem(p.inv, i) === (i === 'coin' ? 7 : 0), `${at}: ${countItem(p.inv, i)} ${i} left`);
  assert(Object.keys(p.trial).length === 0, `${at}: trial kept`);
  assert(JSON.stringify([p.mastery, p.feats, p.rank]) === JSON.stringify([mastery, feats, 'F']), `${at}: rank, mastery or feats changed`);
  assert(Object.entries(before.skills).every(([id, l]) => p.skills[id] === l), `${at}: lost a skill`);
  if (c.kind === 'class') {
    for (const id of CLASSES[c.id].starts) assert(p.skills[id] === 1, `${at}: did not learn ${id}`);
    for (const i of CLASSES[c.id].starter ?? []) assert(countItem(p.inv, i) >= 1, `${at}: no ${i}`);
    assert(p.line.length === before.line.length + 1, `${at}: path ${p.line}`);
  } else assert(p.asc.length === before.asc.length + 1 && p.cls === before.cls, at);
  // Again right away: nothing.
  const after = JSON.stringify([p.inv, keep()]);
  evolve(c.id);
  assert(JSON.stringify([p.inv, keep()]) === after, `${at}: taken twice`);

  for (const cls of p.line) for (const id of CLASSES[cls].skills) assert(SKILLS[id].enabled === false || skillAllowed(id, p.line), `${at}: ${id} of ${cls} not usable`);
  p.trial = { kill: 5, floor: 3 };
  const back = playerFromSave('alice', JSON.parse(JSON.stringify(playerToSave(p))), world);
  assert(
    back.cls === p.cls && back.line.join() === p.line.join() && back.asc.join() === p.asc.join() && back.trial.kill === 5 && back.trial.floor === 3 && Object.keys(back.skills).length === Object.keys(p.skills).length && Object.entries(p.skills).every(([id, l]) => back.skills[id] === l) && back.skillBar.join() === p.skillBar.join(),
    `${at}: save round trip ${JSON.stringify([back.line, back.asc, back.trial])}`,
  );
  assert(back.power.rating === p.power.rating && classTitle(back.line, back.asc).length > 0, `${at}: power after loading ${back.power.rating} / ${p.power.rating}`);
  steps++;
}

function walk(): void {
  if (p.cls) classesSeen.add(p.cls);
  for (const a of p.asc) ascSeen.add(a);
  const choices = nextChoices(p.line, p.asc);
  if (!choices.length) {
    assert(pathStage(p.line, p.asc) === 6, `${label()}: ends at stage ${pathStage(p.line, p.asc)}`);
    paths++;
    return;
  }
  const here = keep();
  for (const c of choices) {
    Object.assign(p, structuredClone(here));
    refreshEffects(p);
    takeOne(c);
    walk();
  }
}

for (const basic of BASIC_CLASSES) {
  await check(`${CLASSES[basic].name}: every path to stage 6`, async () => {
    const [n0, s0, r0] = [paths, steps, refusals];
    Object.assign(p, { line: [], cls: null, asc: [], trial: {}, rank: null, mastery: { level: 0, xp: 0 }, skills: { second_wind: 1 }, skillBar: ['second_wind', null, null, null], inv: emptyInventory(INV_SIZE), feats: {}, level: AWAKEN_LEVEL, wheel: null, wheelTier: null, spin: null });
    refreshEffects(p);
    await handleAwaken(game, s, p, { cls: basic });
    assert(p.cls === basic && String(p.rank) === 'F' && p.skillBar.slice(0, 4).join() === CLASSES[basic].starts.join() && CLASSES[basic].starts.length === 4, `awakening: ${p.cls} ${p.skillBar}`);
    p.guard = null;
    walk();
    return `${paths - n0} paths, ${steps - s0} steps, ${refusals - r0} refusals`;
  });
}
await check('every class and every ascension was reached', () => {
  const missing = [...CLASS_IDS.filter((c) => CLASSES[c].enabled !== false && !classesSeen.has(c)), ...ASCENSIONS.map((a) => a.id).filter((a) => !ascSeen.has(a))];
  assert(!missing.length, `never reached: ${missing}`);
  assert(Object.keys(ASCENSION).length === ASCENSIONS.length, 'ascension ids');
  return `${paths} paths, ${classesSeen.size} classes, ${ascSeen.size} ascensions`;
});
await check('server log has no errors', () => assert(serverErrors.length === 0, serverErrors.slice(0, 3).join(' | ')));

out(`\n${passed} passed, ${failed} failed`);
game.stop();
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
