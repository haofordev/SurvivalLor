/**
 * World file v7 → v8 (server/src/migrate7.ts): a world saved by the real v7 code (fixtures/world-v7.json.gz, made by
 * fixtures/make-world-v7.ts.txt with commit f92db2c) is migrated, loaded into a Game, saved and loaded again; every item is counted at
 * each step. No network, no live data.
 *   npx tsx scripts/test-migrate.ts            (from server/)
 *   npx tsx scripts/test-migrate.ts file.json  (also checks that file; it is only read)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BUILDINGS, HOME_MIN_DISTANCE, MAX_LEVEL, cropOf, houseApron, houseTiles, buildableTerrain, zoneAt, type BuildingType, type ItemId, type Slot } from '../../shared/index';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-migrate-'));
process.env.DATA_DIR = DIR;
process.on('exit', () => fs.rmSync(DIR, { recursive: true, force: true }));

let ok = 0;
let bad = 0;
const real = console.log;
const logged: string[] = [];
const errors: string[] = [];
console.log = (...a: unknown[]) => void logged.push(a.join(' '));
console.warn = console.log;
console.error = (...a: unknown[]) => void errors.push(a.map((x) => (x instanceof Error ? x.stack : String(x))).join(' '));
function check(name: string, pass: boolean, info = ''): void {
  if (pass) ok++;
  else bad++;
  real(`${pass ? 'PASS' : 'FAIL'} ${name}${!pass && info ? `\n     ${info.slice(0, 1500)}` : ''}`);
}

interface B { id: string; type: string; x: number; y: number; owner: string; room?: string; rot?: number; lvl?: number; hp: number; access?: unknown; biome?: string; slots?: (Slot | null)[]; paid: Record<string, number>; proc?: { in?: Slot; out?: Slot; crop?: ItemId; grow?: number; fert?: boolean; fuel?: number } }
interface P { [k: string]: unknown; x: number; y: number; inv: (Slot | null)[]; equip?: Record<string, Slot | null>; owed?: Slot[]; level: number }
interface File { [k: string]: unknown; version: number; seed: number; buildings: B[]; players: Record<string, P>; market: { listings: { give: Slot; want: Slot; status: string }[] }; quests: { defs: { id: string; story?: boolean }[] }; sites: { sites: { x: number; y: number; owner: string | null }[] } }

type Count = Map<string, number>;
const keyOf = (s: Slot) => `${s.item}|${s.lvl ?? 0}|${s.rar ?? 0}|${JSON.stringify(s.aff ?? [])}|${s.q ?? 1}|${s.dur ?? 'full'}`;
const put = (c: Count, s: Slot | null | undefined) => {
  if (s) c.set(keyOf(s), (c.get(keyOf(s)) ?? 0) + s.qty);
};
const plain = (c: Count, item: string, qty: number) => put(c, { item: item as ItemId, qty });
/** What tearing down everything outdoors is worth, counted apart from the code under test. */
function worth(c: Count, b: B): void {
  for (const [i, n] of Object.entries(b.paid)) plain(c, i, n);
  b.slots?.forEach((s) => put(c, s));
  const p = b.proc;
  if (!p) return;
  put(c, p.in);
  put(c, p.out);
  if (p.crop) {
    plain(c, p.crop, 1);
    if ((p.grow ?? 0) >= 1) plain(c, cropOf(p.crop)!.out, cropOf(p.crop)!.max);
    if (p.fert) plain(c, 'fertilizer', 1);
  }
  const def = BUILDINGS[b.type as BuildingType];
  const pieces = p.fuel ? Math.floor(p.fuel / (def.process?.fuel?.[0].units ?? def.power?.fuel?.[0].sec ?? Infinity)) : 0;
  if (pieces) plain(c, (def.process?.fuel?.[0] ?? def.power!.fuel![0]).item, pieces);
}
const outdoors = (b: B) => b.type !== 'core' && !b.room;
/** Every item of a world file: players, storages, processing indoors, market escrow; `refund` adds the buildings outdoors. */
function count(f: File, refund: boolean): Count {
  const c: Count = new Map();
  for (const p of Object.values(f.players)) {
    p.inv?.forEach((s) => put(c, s));
    Object.values(p.equip ?? {}).forEach((s) => put(c, s));
    p.owed?.forEach((s) => put(c, s));
  }
  for (const b of f.buildings) {
    if (outdoors(b)) {
      if (refund) worth(c, b);
      continue;
    }
    b.slots?.forEach((s) => put(c, s));
    put(c, b.proc?.in);
    put(c, b.proc?.out);
  }
  for (const l of f.market.listings) put(c, l.status === 'sold' ? l.want : l.give);
  return c;
}
function diff(a: Count, b: Count): string {
  const out: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) if ((a.get(k) ?? 0) !== (b.get(k) ?? 0)) out.push(`${k}: ${a.get(k) ?? 0} -> ${b.get(k) ?? 0}`);
  return out.join('\n     ');
}
const j = (v: unknown) => JSON.stringify(v);

const { PATHS } = await import('../src/config');
const { World } = await import('../src/world');
const { Game } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { MIGRATIONS, MigrationError, WORLD_FILE_VERSION, loadWorld, migrateWorld, parseWorldFile, serializeWorld } = await import('../src/persist');
type Loaded = ReturnType<typeof parseWorldFile>;
const cfg = { autoClose: false, daySeconds: 780, nightSeconds: 180, seed: 1, bloodMoonEvery: 3 };
const play = (l: Loaded) =>
  new Game({ world: l.world, players: l.players, extras: l.extras, generated: l.generated, cfg, accounts: new Accounts(PATHS.accounts), saveConfig: async () => {} } as never);

/** Migrates, loads, saves and reloads one v7 file; compares items and characters. */
function whole(name: string, text: string): { old: File; mid: File; saved: File; game: InstanceType<typeof Game> } {
  const old = JSON.parse(text) as File;
  const mid = migrateWorld(JSON.parse(text), 7) as unknown as File;
  const want = count(old, true);
  const rings = Object.values(old.players).filter((p) => Object.values((p.social as { npcs?: Record<string, { romance?: string }> })?.npcs ?? {}).some((r) => r.romance === 'promised')).length;
  if (rings) plain(want, 'promise_ring', rings);
  check(`${name}: every item is there after the migration`, !diff(want, count(mid, true)), diff(want, count(mid, true)));
  const loaded = parseWorldFile(text);
  check(`${name}: loaded as v7`, loaded.version === 7);
  const game = play(loaded);
  const saved = JSON.parse(serializeWorld(game)) as File;
  check(`${name}: … after loading and saving`, !diff(want, count(saved, true)) && saved.version === WORLD_FILE_VERSION, diff(want, count(saved, true)));
  check(`${name}: … no furniture was thrown out on loading`, mid.buildings.every((b) => saved.buildings.some((n) => n.id === b.id)), `${mid.buildings.length} -> ${saved.buildings.length}`);
  const again = JSON.parse(serializeWorld(play(parseWorldFile(j(saved))))) as File;
  check(`${name}: … and after reloading`, !diff(want, count(again, true)), diff(want, count(again, true)));
  check(`${name}: buildings and characters are the same after reloading`, j(again.buildings) === j(saved.buildings) && j(again.players) === j(saved.players));

  // Characters
  const changed = new Set(['x', 'y', 'explored', 'known', 'waystones', 'quests', 'questsDone', 'social', 'owed', 'lookSet']);
  const pick = (p: P | undefined) => j(Object.entries(p ?? {}).filter(([k]) => !changed.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)));
  const odd = Object.keys(old.players).filter((k) => pick(old.players[k]) !== pick(mid.players[k]));
  check(`${name}: nothing else of any character changes`, !odd.length, odd.join(', '));
  const keep = ['name', 'level', 'xp', 'ms', 'talents', 'talentBase', 'essence', 'wheel', 'line', 'asc', 'trial', 'rank', 'mastery', 'goalId', 'goalKills', 'equip', 'kit', 'skills', 'skillBar', 'look', 'alloc', 'feats', 'found', 'lore', 'smith', 'plans', 'life', 'dead', 'surv'];
  // The fixture's level 100 has XP, which a real save cannot have: loading always sets it to 0.
  const lost = Object.entries(old.players).flatMap(([k, p]) => keep.filter((f) => !(f === 'xp' && p.level === MAX_LEVEL)).filter((f) => p[f] !== undefined && Object.entries(p[f] ?? {}).some(([a, v]) => j(v) !== j((saved.players[k][f] as Record<string, unknown>)?.[a])) || (typeof p[f] !== 'object' && p[f] !== saved.players[k][f])).map((f) => `${k}.${f}: ${j(p[f])} -> ${j(saved.players[k][f])}`));
  check(`${name}: level, class, skills, talents, gear, blueprints, story, life survive the load`, !lost.length, lost.join('\n     '));

  check(`${name}: everybody chooses a race once`, Object.values(mid.players).every((p) => p.lookSet === false));

  // Houses
  const cores = (f: File) => f.buildings.filter((b) => b.type === 'core');
  const w = game.world;
  const problems: string[] = [];
  for (const c of cores(old)) {
    const n = saved.buildings.find((b) => b.id === c.id);
    if (!n) problems.push(`${c.owner}: house gone`);
    else {
      if (n.type !== 'core' || n.owner !== c.owner || (n.lvl ?? 1) !== (c.lvl ?? 1) || n.hp !== c.hp || j(n.access) !== j(c.access)) problems.push(`${c.owner}: ${j([c, n]).slice(0, 300)}`);
      const a = houseApron(n);
      if (!houseTiles(n).concat(a).every((t) => buildableTerrain(w.terrainAt(t.x, t.y)) && !w.nodeObjAt(t.x, t.y))) problems.push(`${c.owner}: bad ground at ${n.x},${n.y}`);
      if (zoneAt(n.x, n.y, w.w, w.h) !== 'start') problems.push(`${c.owner}: not in the start zone`);
      const p = saved.players[c.owner.toLowerCase()];
      if (p && Math.hypot(p.x - a.x - 0.5, p.y - a.y - 0.5) > 0.01) problems.push(`${c.owner} does not stand at the door`);
      if (!saved.sites.sites.some((s) => s.owner === c.owner.toLowerCase() && s.x === n.x && s.y === n.y)) problems.push(`${c.owner}: no home site`);
    }
  }
  check(`${name}: every house stands on free ground with level, hp, access, site; its owner at the door`, !problems.length, problems.join('\n     '));
  // Rooms of a house that is gone (the homeless one) are given back; a house without a home chest gets one on loading.
  const known = new Set(old.buildings.filter((b) => b.room && cores(old).some((c) => b.room!.startsWith(`hs_${c.id}_`))).map((b) => b.id));
  const inside = (f: File) => j(f.buildings.filter((b) => known.has(b.id)).map((b) => [b.id, b.type, b.room, b.x, b.y, b.rot ?? 0, b.lvl ?? 1, b.owner, b.paid]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1)));
  check(`${name}: furniture stands where it stood`, known.size > 100 && inside(old) === inside(saved));
  const near = cores(saved).flatMap((a, i, l) => l.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < HOME_MIN_DISTANCE - 28).map((b) => `${a.owner} ${b.owner}`));
  if (cores(saved).length <= 20) check(`${name}: houses keep their distance`, !near.length, near.join(', '));
  check(`${name}: nothing left outdoors, day and time kept`, !saved.buildings.some(outdoors) && saved.day === old.day && saved.t === old.t && saved.simTime === old.simTime);
  check(`${name}: a log line per character`, Object.keys(old.players).every((k) => logged.some((l) => l.includes(`v8: ${k}: level`))));
  return { old, mid, saved, game };
}

// ---------------------------------------------------------------- The fixture
const text = gunzipSync(fs.readFileSync(new URL('./fixtures/world-v7.json.gz', import.meta.url))).toString('utf8');
{
  const { old, mid, saved, game } = whole('fixture', text);
  const levels = old.buildings.filter((b) => b.type === 'core').map((b) => b.lvl ?? 1);
  const kinds = new Set(old.buildings.map((b) => b.type));
  check('the fixture has houses of level 1 to 8, nearly every building type, and something outdoors', [1, 2, 3, 4, 5, 6, 7, 8].every((l) => levels.includes(l)) && kinds.size >= 50 && old.buildings.filter(outdoors).length > 300, `${levels} ${kinds.size}`);
  check('the fixture holds every item of the game', new Set([...count(old, false).keys()].map((k) => k.split('|')[0])).size >= 780, String(new Set([...count(old, false).keys()].map((k) => k.split('|')[0])).size));
  check('towns and market listings are kept', j(old.towns) === j(saved.towns) && j(old.market) === j(saved.market), j([old.market, saved.market]));
  check('a dead character stays dead', saved.players.fallen.dead === true && (saved.players.fallen.inv as unknown[]).some(Boolean));
  check('a character without a house gets one on entering', !saved.buildings.some((b) => b.owner === 'Homeless' && b.type === 'core'));
  check('buildings of somebody without a character are held for them', !!saved.players.ghost && j(saved.players.ghost).includes('"stone"'), j(saved.players.ghost)?.slice(0, 200));
  const storyOld = old.quests.defs.filter((q) => q.story).map((q) => q.id);
  const doneOld = (old.players.hero4.questsDone as string[]).filter((q) => storyOld.includes(q)).length;
  check('finished radio story steps stay finished, side quests go', (saved.players.hero4.questsDone as string[]).length === doneOld && doneOld > 0 && Object.keys(saved.players.hero4.quests as object).length === 1, j([saved.players.hero4.quests, saved.players.hero4.questsDone]));
  check('nothing of the old map is known', Object.values(mid.players).every((p) => !p.explored && !p.known && !p.waystones && !p.social));
  check('the old lairs, bridges, chests are gone', !mid.lairs && !mid.bridges && !mid.treasures && !mid.nodes && !mid.terrainMods);
  check('the map is the tall one and nodes grow on it', game.world.h === mid.h && game.world.nodes.size > 10_000);
}
{
  // Everybody can come back and gets what is held for them once the bag has room.
  const l = parseWorldFile(text);
  const game = play(l);
  game.openWorld('test');
  const names = [...l.players.values()].map((p) => p.name);
  for (const n of names) game.connect({ readyState: 1, send() {}, close() {}, terminate() {} } as never, { username: n, salt: '', hash: '', isAdmin: false, createdAt: '' } as never);
  check('everybody can enter; the homeless and the ghost get a house', game.worldPlayers().length === names.length && ['homeless', 'ghost'].every((k) => !!game.world.coreOf(k)), `${game.worldPlayers().length}/${names.length}`);
}

// ---------------------------------------------------------------- More houses than home sites, heavy outdoors
{
  const f = JSON.parse(text) as File;
  const proto = f.players.hero1;
  for (let i = 0; i < 45; i++) {
    const name = `Crowd${i}`;
    f.players[name.toLowerCase()] = { ...structuredClone(proto), name, owed: [] };
    f.buildings.push({ id: `b${90_000 + i}`, type: 'core', x: 200 + i * 6, y: 250, hp: 100, owner: name, paid: {}, biome: 'grass', slots: [] } as B);
  }
  // 450 gear pieces in chests that (somehow) stand outdoors: more than storage and bag hold.
  for (let i = 0; i < 38; i++) f.buildings.push({ id: `b${91_000 + i}`, type: 'chest', x: 10 + i, y: 10, hp: 5, owner: 'Hero1', paid: { wood: 20 }, slots: Array.from({ length: 12 }, () => ({ item: 'stone_axe', qty: 1, lvl: 2 })) } as unknown as B);
  const { saved } = whole('55 houses', j(f));
  check('what fits nowhere is held for the owner', (saved.players.hero1.owed?.length ?? 0) >= 400, String(saved.players.hero1.owed?.length));
}

// ---------------------------------------------------------------- Failures never touch the file
const world = PATHS.world;
fs.mkdirSync(path.dirname(world), { recursive: true });
const refused = (name: string, content: string) => {
  fs.writeFileSync(world, content);
  let err: unknown;
  try {
    loadWorld(1);
  } catch (e) {
    err = e;
  }
  check(`${name}: refused, world.json untouched`, err instanceof MigrationError && fs.readFileSync(world, 'utf8') === content && fs.readdirSync(DIR).filter((n) => n.startsWith('world')).length === 1, String(err));
};
refused('a v7 file without players', j({ ...JSON.parse(text), players: undefined }));
refused('a file of a newer server', j({ version: WORLD_FILE_VERSION + 1 }));
{
  const step = MIGRATIONS[7];
  const input = JSON.parse(text);
  const before = j(input);
  step(input);
  check('the step works on a copy', j(input) === before);
  MIGRATIONS[7] = () => {
    throw new Error('test failure');
  };
  refused('a step that fails', text);
  MIGRATIONS[7] = step;
}
fs.writeFileSync(world, j({ version: 6, seed: 1 }));
{
  const l = loadWorld(1);
  check('a v6 file still means a new world', l.source === 'new' && l.replacedVersion === 6);
}
fs.writeFileSync(world, text);
{
  const l = loadWorld(1);
  check('a v7 world.json is loaded, not replaced', l.source === 'file' && l.version === 7 && l.file === world && l.players.size >= 10 && l.world instanceof World);
}

const extra = process.argv[2];
if (extra) whole(path.basename(extra), fs.readFileSync(extra, 'utf8'));

const unexpected = errors.filter((e) => !e.includes('MigrationError'));
check('no errors were logged', !unexpected.length, unexpected.slice(0, 3).join('\n'));
if (process.env.SHOW) real(logged.filter((l) => l.includes('Migration')).slice(0, 14).join('\n'));
real(`test-migrate: ${ok}/${ok + bad} passed`);
process.exit(bad ? 1 : 0);
