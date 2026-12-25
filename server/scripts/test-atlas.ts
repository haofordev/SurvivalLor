/**
 * Atlas exploration and people (agent N, 2026-12-18): map fog, discovery, town sharing, found count, node streaming
 * chunks, side quests (generation determinism, every kind's progress, turn-in, max active), the radio story chain,
 * bridges, lore notes, NPC services (scout reveal, medic), the Old map, player save round trip.
 * No network, no ports, no mapgen: a small synthetic World (World.fromMap of a flat synthetic map carrying a
 * synthetic Atlas); sessions are fake sockets added by hand (no enterWorld).
 *
 *   npx tsx scripts/test-atlas.ts          (from server/; or: npm run test-atlas -w server)
 *   VERBOSE=1 npx tsx scripts/test-atlas.ts
 */
import fs from 'node:fs';
import './neutral';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  BRIDGE_REPAIR_COST,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  EXPLORE_CELL,
  INV_SIZE,
  LORE,
  MEDIC_COST_PER_LEVEL,
  NODE_CHUNK,
  QUEST_MAX_ACTIVE,
  REGION_CELL,
  SCOUT_REVEAL_COST,
  Terrain,
  addItem,
  countItem,
  emptyInventory,
  getBit,
  type ItemId,
  type MapLocation,
  type QuestDef,
  type S2C,
  type SiteBuilding,
} from '../../shared/index';
import type { Atlas } from '../src/atlasTypes';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import { standAt } from './roomlib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-atlas-'));
process.env.DATA_DIR = DATA_DIR;
const VERBOSE = !!process.env.VERBOSE;
const out = console.log.bind(console);
const quiet = (...args: unknown[]): void => {
  if (VERBOSE) out('  ', ...args);
};
console.log = quiet;
console.warn = quiet;
console.error = quiet;

const { World } = await import('../src/world');
const { generateSiteRoom } = await import('../src/roomgen');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { createPlayer, playerToSave, playerFromSave } = await import('../src/players');
const { generateQuests } = await import('../src/quests');
const { chunksAround } = await import('../src/nodestream');
const { cellsAround } = await import('../src/explore');

let passed = 0;
let failed = 0;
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
    out(`FAIL  ${name}: ${err instanceof CheckError ? err.message : (err as Error).stack}`);
  }
}

// ---------------------------------------------------------------- Synthetic world + atlas

const W = 128;
const H = 128;
const SEED = 4242;

function synthAtlas(): Atlas {
  const cellsW = W / REGION_CELL;
  const cellsH = H / REGION_CELL;
  const regions = new Uint8Array(cellsW * cellsH).fill(2); // riverlands
  const L = (o: Partial<MapLocation> & Pick<MapLocation, 'id' | 'kind' | 'name' | 'x' | 'y' | 'r'>): MapLocation => ({
    region: 'riverlands',
    danger: 0,
    hidden: false,
    desc: 'thử',
    ...o,
  });
  const locations: MapLocation[] = [
    L({ id: 'L1', kind: 'town', name: 'Thị trấn Thử', x: 40, y: 40, r: 6, friendly: true }),
    L({ id: 'L2', kind: 'cave', name: 'Hang Đá', x: 85, y: 40, r: 4, danger: 2, hidden: true, hostile: true, lairs: ['lr1'] }),
    L({ id: 'L3', kind: 'radio_tower', name: 'Trạm Sóng', x: 40, y: 85, r: 4, friendly: true }),
    L({ id: 'L4', kind: 'hospital', name: 'Bệnh viện Cũ', x: 95, y: 95, r: 6, danger: 3, hostile: true, lairs: ['lr2'] }),
    L({ id: 'L5', kind: 'lab', name: 'Phòng thí nghiệm X', x: 112, y: 60, r: 4, danger: 3, hidden: true }),
    L({ id: 'L6', kind: 'cabin', name: 'Cabin Gỗ', x: 60, y: 110, r: 3, danger: 1, hidden: true }),
  ];
  const lab: SiteBuilding = { id: 'bd1', loc: 'L5', purpose: 'lab', name: 'Phòng thí nghiệm X', x: 110, y: 58, w: 5, h: 5, side: 'S', door: { x: 112, y: 62 }, apron: { x: 112, y: 63 }, look: 0, locked: 'lab_keycard' };
  const shelf = generateSiteRoom(lab, SEED).chests.at(-1)!;
  const atlas: Atlas = {
    regions,
    regionStr: [...regions].map(String).join(''),
    cellsW,
    cellsH,
    regionAt: () => 'riverlands',
    locations,
    locationById: new Map(locations.map((l) => [l.id, l])),
    buildings: [],
    sites: [lab],
    siteById: new Map([[lab.id, lab]]), links: [], spots: [],
    lairs: [
      { id: 'lr1', loc: 'L2', name: 'Hang Hang Đá', theme: 'cave', objective: 'eggs', danger: 2, hidden: false, x: 85, y: 42, seed: 1 },
      { id: 'lr2', loc: 'L4', name: 'Tầng hầm Bệnh viện Cũ', theme: 'hospital', objective: 'core', danger: 3, hidden: false, x: 95, y: 98, seed: 2, story: true },
    ],
    npcs: [
      { id: 'np1', loc: 'L1', name: 'Bà Lan', role: 'quest', x: 41.5, y: 40.5, a: 0, look: 1 },
      { id: 'np2', loc: 'L1', name: 'Y sĩ Minh', role: 'medic', x: 38.5, y: 40.5, a: 0, look: 2 },
      { id: 'np3', loc: 'L1', name: 'Trinh sát Hùng', role: 'scout', x: 40.5, y: 43.5, a: 0, look: 3 },
      { id: 'np4', loc: 'L3', name: 'Ông Tư', role: 'radio', x: 40.5, y: 85.5, a: 0, look: 4 },
      { id: 'np5', loc: 'L1', name: 'Thợ rèn Ba', role: 'smith', x: 43.5, y: 41.5, a: 0, look: 5 },
    ],
    notes: [
      { id: 'nt1', loc: 'L3', lore: 'radio_log', x: 42, y: 86 },
      { id: 'nt2', loc: 'L6', lore: 'hunter_lairs', x: 60, y: 110 },
      { id: 'nt3', loc: 'L5', lore: 'lab_final', ...shelf, site: lab.id },
    ],
    bridges: [{ id: 'br1', name: 'Cầu Gãy', x: 51, y: 60, broken: true, tiles: [{ x: 50, y: 60 }, { x: 51, y: 60 }, { x: 52, y: 60 }] }],
    chestSpots: {} as Atlas['chestSpots'],
    noBuild: [],
    startKnown: locations.filter((l) => !l.hidden).map((l) => l.id),
  };
  return atlas;
}

const atlas = synthAtlas();
// World.fromMap needs a GeneratedMap: a flat synthetic one carrying the synthetic atlas.
const world = World.fromMap(SEED, {
  w: W,
  h: H,
  terrain: new Uint8Array(W * H),
  nodes: [],
  spawn: { x: 40.5, y: 40.5 },
  lair: { x: 100, y: 100 },
  sites: [],
  nests: [],
  atlas,
  tileRegions: new Uint8Array(W * H),
} as unknown as Parameters<typeof World.fromMap>[1]);
for (const t of atlas.bridges[0]!.tiles) (world.terrain as Uint8Array)[t.y * W + t.x] = Terrain.BrokenBridge;
// Nodes: one near the town (chunk of 40,40), one far away (chunk of 120,120).
const nearNode = world.addNode('tree', 45, 45);
const farNode = world.addNode('tree', 120, 120);

const game: Game = new GameClass({
  world,
  players: new Map(),
  cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed: SEED, bloodMoonEvery: 3 },
  accounts: new Accounts(path.join(DATA_DIR, 'accounts.json')),
  saveConfig: async () => {},
} as ConstructorParameters<typeof GameClass>[0]);
game.open = true;

interface Client {
  s: Session;
  p: Player;
  msgs: S2C[];
}
function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}
function join(name: string, x: number, y: number): Client {
  const msgs: S2C[] = [];
  const key = name.toLowerCase();
  const p = game.players.get(key) ?? createPlayer(key, name, x, y);
  p.x = x;
  p.y = y;
  game.players.set(key, p);
  const s = {
    ws: fakeSocket(msgs),
    key,
    name,
    display: name,
    isAdmin: false,
    inWorld: true,
    player: p,
    openChest: null,
    msgWindowStart: 0,
    msgCount: 0,
    lastChatAt: 0,
    bannerQ: [],
    nextBannerAt: 0,
  } as unknown as Session;
  game.sessions.set(key, s);
  return { s, p, msgs };
}
function leave(c: Client): void {
  game.sessions.delete(c.s.key);
}
function of<T extends S2C['t']>(c: Client, t: T): Extract<S2C, { t: T }>[] {
  return c.msgs.filter((m): m is Extract<S2C, { t: T }> => m.t === t);
}
function lastToast(c: Client): string {
  const t = of(c, 'toast');
  return t[t.length - 1]?.text ?? '';
}
function tick(sec = 1.05): void {
  game.explore.tick(sec);
  game.nodeStream.tick(sec);
  game.npcs.tick(sec);
  game.quests.tick(sec);
}
function moveTo(c: Client, x: number, y: number): void {
  c.p.dungeon = undefined;
  c.p.x = x;
  c.p.y = y;
}
function give(p: Player, items: [ItemId, number][]): void {
  for (const [it, q] of items) addItem(p.inv, it, q);
}
function msg(c: Client, m: Record<string, unknown>): void {
  game.handleMessage(c.s, m);
}
function putInTown(members: Client[], id = 't1'): void {
  const t = { id, name: 'Làng Thử', mayorKey: members[0]!.p.key, members: members.map((m) => m.p.key), created: 0 };
  const towns = game.towns as unknown as { towns: Map<string, unknown>; byMember: Map<string, unknown> };
  towns.towns.set(id, t);
  for (const m of members) towns.byMember.set(m.p.key, t);
}

const A = join('Alice', 40.5, 40.5);
const B = join('Bob', 40.5, 40.5);

// ---------------------------------------------------------------- Exploring

check('cellsAround: radius and bounds', () => {
  const cw = W / EXPLORE_CELL;
  const cells = cellsAround(40.5, 40.5, cw, H / EXPLORE_CELL);
  assert(cells.length >= 9 && cells.length <= 16, `cells ${cells.length}`);
  for (const i of cells) {
    const cx = ((i % cw) + 0.5) * EXPLORE_CELL;
    const cy = (Math.floor(i / cw) + 0.5) * EXPLORE_CELL;
    assert(Math.hypot(cx - 40.5, cy - 40.5) <= 14, `cell ${i} too far`);
  }
  const corner = cellsAround(0.5, 0.5, cw, H / EXPLORE_CELL);
  assert(corner.every((i) => i >= 0), 'negative cell');
  return `${cells.length} cells at the town, ${corner.length} at the corner`;
});

check('welcome: atlas fields, start-known only, nearby chunks only', () => {
  game.sendWelcome(A.s, A.p);
  const w = of(A, 'welcome').pop()!;
  assert(w.regions === atlas.regionStr, 'regions');
  assert(typeof w.explored === 'string', 'explored');
  const ids = (w.locations ?? []).map((l) => l.id).sort();
  assert(JSON.stringify(ids) === JSON.stringify(['L1', 'L3', 'L4']), `locations ${ids}`);
  assert((w.npcs ?? []).length === 5, `npcs ${(w.npcs ?? []).length}`);
  assert((w.bridges ?? []).length === 1 && w.bridges![0]!.broken, 'bridges');
  assert(w.sites?.length === 1 && w.sites[0]!.locked === 'lab_keycard', 'sites');
  assert(w.nodes.some((n) => n.id === nearNode.id) && !w.nodes.some((n) => n.id === farNode.id), 'node chunks');
  assert(w.chunks && w.chunks.length > 0, 'chunks');
  return `${w.chunks!.length} chunks, ${w.nodes.length} nodes`;
});

check('exploring marks cells once a second and sends them', () => {
  A.msgs.length = 0;
  tick();
  const ex = of(A, 'explore');
  assert(ex.length === 1 && ex[0]!.cells.length > 0, 'no explore message');
  const cell = Math.floor(40.5 / EXPLORE_CELL) * (W / EXPLORE_CELL) + Math.floor(40.5 / EXPLORE_CELL);
  assert(getBit(A.p.explored, cell), 'own cell not explored');
  A.msgs.length = 0;
  tick();
  assert(of(A, 'explore').length === 0, 'same cells sent again');
});

check('discovery: hidden location within r + margin, found counts own discoveries only', () => {
  A.msgs.length = 0;
  moveTo(A, 85, 52); // 12 from L2 center: outside r 4 + 6
  tick();
  assert(!A.p.known.has('L2'), 'discovered too far');
  moveTo(A, 85, 48); // 8: inside 10
  tick();
  assert(A.p.known.has('L2') && A.p.found === 1, `found ${A.p.found}`);
  const lf = of(A, 'locationFound');
  assert(lf.length === 1 && lf[0]!.loc.id === 'L2' && !lf[0]!.by, 'locationFound');
  assert((lf[0]!.lairs ?? []).some((l) => l.id === 'lr1'), 'lair not sent with the location');
  moveTo(A, 95, 95); // start-known hospital: not counted
  tick();
  assert(A.p.found === 1, 'start-known counted');
  moveTo(A, 40.5, 40.5);
  return `found ${A.p.found}`;
});

check('town sharing: mates get discoveries and cells, union in welcome, offline member bits count', () => {
  putInTown([A, B]);
  tick(); // town change noticed (joining resends the union)
  assert(of(B, 'locationFound').some((m) => m.loc.id === 'L2' && !!m.by), 'join did not send the town union location');
  B.msgs.length = 0;
  moveTo(A, 60, 104); // cabin L6
  tick();
  const lf = of(B, 'locationFound').find((m) => m.loc.id === 'L6');
  assert(lf && lf.by === 'Alice', 'mate did not get the discovery');
  assert(of(B, 'explore').length > 0, 'mate did not get the cells');
  assert(game.explore.knows(B.p, 'L6') && !B.p.known.has('L6'), 'knows via town');
  leave(A);
  game.sendWelcome(B.s, B.p);
  const w = of(B, 'welcome').pop()!;
  assert((w.locations ?? []).some((l) => l.id === 'L6'), 'offline mate known missing');
  const cell = Math.floor(104 / EXPLORE_CELL) * (W / EXPLORE_CELL) + Math.floor(60 / EXPLORE_CELL);
  assert(getBit(game.explore.union(B.p), cell), 'offline mate cells missing');
  game.sessions.set(A.s.key, A.s);
  moveTo(A, 40.5, 40.5);
  return `A found ${A.p.found}, B found ${B.p.found}`;
});

// ---------------------------------------------------------------- Node streaming

check('node streaming: chunk sets, nodeChunks on moving, node events filtered', () => {
  const center = chunksAround(384, 384, 192, 192);
  const corner = chunksAround(384, 384, 1, 1);
  assert(center.length === 49 && corner.length === 16, `${center.length} / ${corner.length}`);
  game.sendWelcome(A.s, A.p);
  A.msgs.length = 0;
  game.broadcastWorld({ t: 'node', node: { id: farNode.id, kind: 'tree', x: farNode.x, y: farNode.y, hp: 5, maxHp: 20 } });
  assert(!of(A, 'node').length, 'far node event sent');
  game.broadcastWorld({ t: 'node', node: { id: nearNode.id, kind: 'tree', x: nearNode.x, y: nearNode.y, hp: 5, maxHp: 20 } });
  assert(of(A, 'node').length === 1, 'near node event missing');
  game.broadcastWorld({ t: 'nodeGone', id: 'n-never-sent' });
  assert(!of(A, 'nodeGone').length, 'unknown nodeGone sent');
  moveTo(A, 118, 118);
  tick(0.3);
  const nc = of(A, 'nodeChunks');
  assert(nc.length === 1 && nc[0]!.chunks.some((c) => c.nodes.some((n) => n.id === farNode.id)), 'nodeChunks missing the far node');
  const c = Math.floor(120 / NODE_CHUNK) * Math.ceil(W / NODE_CHUNK) + Math.floor(120 / NODE_CHUNK);
  assert(game.nodeStream.chunksOf(A.s)?.has(c), 'chunk not remembered');
  A.msgs.length = 0;
  game.broadcastWorld({ t: 'nodeGone', id: farNode.id });
  assert(of(A, 'nodeGone').length === 1, 'nodeGone of a chunk we have missing');
  moveTo(A, 40.5, 40.5);
});

// ---------------------------------------------------------------- Quests

check('quest generation is deterministic, has the story chain and the boat', () => {
  const q1 = generateQuests(atlas, SEED);
  const q2 = generateQuests(atlas, SEED);
  assert(JSON.stringify(q1) === JSON.stringify(q2), 'not deterministic');
  const story = q1.filter((q) => q.story);
  assert(story.length === 5, `story ${story.length}`);
  assert(story.every((q, i) => i === 0 || q.after === story[i - 1]!.id), 'story chain');
  assert(story.map((q) => q.kind).join() === 'read_note,visit,clear_lair,visit,read_note', story.map((q) => q.kind).join());
  const side = q1.filter((q) => !q.story && !q.minRel && q.giver === 'np1');
  const own = q1.filter((q) => q.minRel);
  assert(new Set(own.map((q) => q.giver)).size === atlas.npcs.length && own.every((q) => q.id.startsWith('pq_') && !/[{}]|undefined/.test(q.text)), 'personal requests');
  assert(side.length >= 3 && side.length <= 5, `side ${side.length}`);
  assert(q1.some((q) => q.reward.blueprints?.includes('boat')), 'no boat blueprint');
  assert(JSON.stringify(game.quests.defs.slice(0, q1.length)) === JSON.stringify(q1), 'game defs differ');
  return `${q1.length} quests (${side.map((q) => q.kind).join(', ')})`;
});

function atNpc(c: Client, id: string): void {
  const n = game.npcs.at(atlas.npcs.find((x) => x.id === id)!); // living NPCs walk (npcAi.ts)
  standAt(game, c.p, n, 0.8);
}

/** Extra quests for kinds the settlement's random pick left out, so every kind is tested. */
const EXTRA: Record<string, QuestDef> = {
  kill: { id: 'qx1', giver: 'np1', title: 'x', text: 'x', kind: 'kill', target: 'L2', count: 3, reward: { xp: 10, coins: 5 } },
  bring: { id: 'qx2', giver: 'np1', title: 'x', text: 'x', kind: 'bring', item: 'iron_ore', count: 20, reward: { xp: 10, coins: 5 } },
  visit: { id: 'qx3', giver: 'np1', title: 'x', text: 'x', kind: 'visit', target: 'L6', count: 1, reward: { xp: 10, coins: 5 } },
  clear_lair: { id: 'qx4', giver: 'np1', title: 'x', text: 'x', kind: 'clear_lair', target: 'lr1', count: 1, reward: { xp: 10, coins: 5 } },
  repair_bridge: { id: 'qx5', giver: 'np1', title: 'x', text: 'x', kind: 'repair_bridge', target: 'br1', count: 1, reward: { xp: 10, coins: 5 } },
  read_note: { id: 'qx6', giver: 'np1', title: 'x', text: 'x', kind: 'read_note', target: 'nt2', count: 1, reward: { xp: 10, coins: 5 } },
};
const generatedKinds = new Set(game.quests.defs.filter((d) => d.giver === 'np1' && !d.minRel).map((d) => d.kind));
const extras = Object.values(EXTRA).filter((q) => !generatedKinds.has(q.kind));
game.quests.load({ v: 1, defs: [...game.quests.defs, ...extras] });

/** A side quest of kind `kind` at np1, made available (its `after` marked done). */
function sideQuest(c: Client, kind: string) {
  const q = game.quests.defs.find((d) => d.giver === 'np1' && !d.minRel && d.kind === kind);
  if (q?.after) c.p.questsDone.add(q.after);
  return q;
}

check('talk: dialog with offers and services; accept needs the giver', () => {
  atNpc(A, 'np1');
  A.msgs.length = 0;
  msg(A, { t: 'npcTalk', id: 'np1' });
  const d = of(A, 'npcDialog')[0];
  assert(d && d.quests.length > 0 && d.text.length > 0, 'no dialog');
  assert(of(A, 'quests').length === 1, 'quests list missing');
  moveTo(A, 10, 10);
  msg(A, { t: 'npcTalk', id: 'np1' });
  assert(lastToast(A).includes('Lại gần'), 'talk from afar');
  const q = d.quests[0]!;
  msg(A, { t: 'questAccept', id: q.id });
  assert(!A.p.quests.has(q.id), 'accepted away from the giver');
  return `${d.quests.length} offers`;
});

check('kill quest: counts near the target only, ready, turn in pays', () => {
  const q = sideQuest(A, 'kill');
  if (!q) return 'no kill quest generated (skipped)';
  atNpc(A, 'np1');
  msg(A, { t: 'questAccept', id: q.id });
  assert(A.p.quests.has(q.id), 'not accepted');
  const l = atlas.locationById.get(q.target!)!;
  game.quests.onKill(A.p, 'zombie', 5, 5);
  assert(A.p.quests.get(q.id)!.progress === 0, 'far kill counted');
  for (let i = 0; i < q.count; i++) game.quests.onKill(A.p, q.monster ?? 'wolf', l.x + 1, l.y);
  assert(game.quests.status(A.p, q) === 'ready', 'not ready');
  const coins = countItem(A.p.inv, 'coin');
  const xp = A.p.xp + A.p.level * 1000;
  msg(A, { t: 'questTurnIn', id: q.id });
  assert(A.p.questsDone.has(q.id) && countItem(A.p.inv, 'coin') === coins + q.reward.coins, 'not paid');
  assert(A.p.xp + A.p.level * 1000 > xp, 'no xp');
});

check('bring quest: items held, turn in takes them', () => {
  const q = sideQuest(A, 'bring');
  assert(q && q.item, 'no bring quest');
  atNpc(A, 'np1');
  msg(A, { t: 'questAccept', id: q.id });
  assert(A.p.quests.has(q.id), 'not accepted');
  msg(A, { t: 'questTurnIn', id: q.id });
  assert(!A.p.questsDone.has(q.id), 'turned in without items');
  give(A.p, [[q.item!, q.count + 3]]);
  assert(game.quests.summary(A.p).find((x) => x.id === q.id)?.ready, 'summary not ready');
  msg(A, { t: 'questTurnIn', id: q.id });
  assert(A.p.questsDone.has(q.id) && countItem(A.p.inv, q.item!) === 3, `left ${countItem(A.p.inv, q.item!)}`);
});

check('visit quest: revealed on accept, done by position', () => {
  const q = sideQuest(B, 'visit');
  if (!q) return 'no visit quest generated (skipped)';
  const loc = atlas.locationById.get(q.target!)!;
  atNpc(B, 'np1');
  const knewBefore = game.explore.knows(B.p, loc.id);
  msg(B, { t: 'questAccept', id: q.id });
  assert(game.explore.knows(B.p, loc.id), 'not revealed');
  const foundBefore = B.p.found;
  moveTo(B, loc.x, loc.y);
  tick();
  assert(game.quests.status(B.p, q) === 'ready', 'not ready');
  atNpc(B, 'np1');
  msg(B, { t: 'questTurnIn', id: q.id });
  assert(B.p.questsDone.has(q.id), 'not done');
  return `${loc.name}, knew before ${knewBefore}, found ${foundBefore} → ${B.p.found}`;
});

check('clear_lair quest: done through onLairCleared', () => {
  const q = sideQuest(A, 'clear_lair');
  if (!q) return 'no clear_lair quest generated (skipped)';
  atNpc(A, 'np1');
  msg(A, { t: 'questAccept', id: q.id });
  assert(A.p.quests.has(q.id), 'not accepted');
  assert(game.quests.status(A.p, q) === 'active', 'ready too early');
  game.quests.onLairCleared(q.target!, [A.p.key]);
  assert(game.quests.status(A.p, q) === 'ready', 'not ready');
  msg(A, { t: 'questTurnIn', id: q.id });
  assert(A.p.questsDone.has(q.id), 'not done');
});

check('bridge repair: cost, range, terrain patch, bridge event, quest progress', () => {
  const q = sideQuest(B, 'repair_bridge');
  if (q) {
    atNpc(B, 'np1');
    msg(B, { t: 'questAccept', id: q.id });
  }
  moveTo(B, 51.5, 62);
  B.msgs.length = 0;
  msg(B, { t: 'bridgeRepair', id: 'br1' });
  assert(lastToast(B).includes('Thiếu'), `no cost check: ${lastToast(B)}`);
  give(B.p, Object.entries(BRIDGE_REPAIR_COST) as [ItemId, number][]);
  moveTo(B, 51.5, 70);
  msg(B, { t: 'bridgeRepair', id: 'br1' });
  assert(game.bridges.isBroken('br1'), 'repaired from afar');
  moveTo(B, 51.5, 62);
  msg(B, { t: 'bridgeRepair', id: 'br1' });
  assert(!game.bridges.isBroken('br1'), 'not repaired');
  for (const [it] of Object.entries(BRIDGE_REPAIR_COST)) assert(countItem(B.p.inv, it as ItemId) === 0, `${it} not taken`);
  assert(world.terrainAt(51, 60) === Terrain.Bridge, 'terrain');
  assert(of(B, 'terrainPatch')[0]?.tiles.length === 3 && of(B, 'bridge')[0]?.b.broken === false, 'events');
  assert(JSON.stringify(game.bridges.toSave()) === JSON.stringify({ repaired: ['br1'] }), 'save');
  if (q) assert(game.quests.status(B.p, q) === 'ready', 'quest not ready');
  return q ? 'with quest' : 'no quest generated';
});

check('notes: seen in range, read once adds lore, read_note quest', () => {
  moveTo(A, 42, 90);
  assert(game.notes.visibleTo(A.p).some((n) => n.id === 'nt1'), 'not visible');
  moveTo(A, 42, 100);
  assert(!game.notes.visibleTo(A.p).some((n) => n.id === 'nt1'), 'visible too far');
  msg(A, { t: 'noteRead', id: 'nt1' });
  assert(!A.p.lore.includes('radio_log'), 'read from afar');
  moveTo(A, 42.5, 87);
  A.msgs.length = 0;
  msg(A, { t: 'noteRead', id: 'nt1' });
  const lore = of(A, 'lore')[0];
  assert(lore && lore.id === 'radio_log' && lore.title === LORE.radio_log!.title, 'lore message');
  msg(A, { t: 'noteRead', id: 'nt1' });
  assert(A.p.lore.filter((x) => x === 'radio_log').length === 1, 'lore duplicated');
  assert(Object.keys(LORE).length >= 20, 'fewer than 20 lore entries');
});

check('radio story chain: read → visit hospital → lair → lab (inside) → final note, essence', () => {
  const story = game.quests.defs.filter((q) => q.story);
  const C = join('Cara', 40.5, 85);
  const step = (i: number, act: () => void) => {
    const q = story[i]!;
    atNpc(C, 'np4');
    msg(C, { t: 'questAccept', id: q.id });
    assert(C.p.quests.has(q.id), `step ${i} not accepted: ${lastToast(C)}`);
    act();
    tick();
    assert(game.quests.status(C.p, q) === 'ready', `step ${i} not ready`);
    atNpc(C, 'np4');
    msg(C, { t: 'questTurnIn', id: q.id });
    assert(C.p.questsDone.has(q.id), `step ${i} not done`);
  };
  step(0, () => {
    moveTo(C, 42.5, 87);
    msg(C, { t: 'noteRead', id: 'nt1' });
  });
  step(1, () => moveTo(C, 95, 95));
  step(2, () => game.quests.onLairCleared('lr2', [C.p.key]));
  step(3, () => {
    moveTo(C, 112.5, 63.5); // on the door step: not yet
    tick();
    assert(game.quests.status(C.p, story[3]!) === 'active', 'lab visited from outside');
    msg(C, { t: 'enter', id: 'bd1' });
    assert(!C.p.dungeon && lastToast(C).includes('Cửa khóa'), `the lab opened without the keycard: ${lastToast(C)}`);
    give(C.p, [['lab_keycard', 1]]);
    msg(C, { t: 'enter', id: 'bd1' });
    assert(C.p.dungeon, `not in the lab: ${lastToast(C)}`);
  });
  const essence = C.p.essence;
  step(4, () => {
    const note = atlas.notes.find((n) => n.id === 'nt3')!;
    moveTo(C, 112.5, 63.5);
    msg(C, { t: 'noteRead', id: 'nt3' });
    assert(!C.p.lore.includes('lab_final'), 'read through the wall');
    msg(C, { t: 'enter', id: 'bd1' });
    [C.p.x, C.p.y] = [note.x + 0.5, note.y + 0.5];
    msg(C, { t: 'noteRead', id: 'nt3' });
    assert(C.p.lore.includes('lab_final'), `not read: ${lastToast(C)}`);
  });
  assert(C.p.essence >= essence + 3, 'no essence');
  leave(C);
});

check('max active side quests', () => {
  const D = join('Dan', 40.5, 40.5);
  let n = 0;
  for (const q of game.quests.defs) {
    if (q.story || n >= QUEST_MAX_ACTIVE) continue;
    D.p.quests.set(q.id, { progress: 0 });
    n++;
  }
  const free = game.quests.defs.find((q) => !q.story && !D.p.quests.has(q.id) && !q.after);
  if (free && n >= QUEST_MAX_ACTIVE) {
    atNpc(D, free.giver);
    msg(D, { t: 'questAccept', id: free.id });
    assert(!D.p.quests.has(free.id), 'accepted over the max');
  }
  const st = game.quests.defs.find((q) => q.story && !q.after)!;
  atNpc(D, 'np4');
  msg(D, { t: 'questAccept', id: st.id });
  assert(D.p.quests.has(st.id), 'story quest counted in the max');
  const any = [...D.p.quests.keys()][0]!;
  msg(D, { t: 'questAbandon', id: any });
  assert(!D.p.quests.has(any), 'abandon');
  leave(D);
  return `${n} active`;
});

// ---------------------------------------------------------------- NPC services, Old map, save

check('scout reveal: costs coins, prefers a hidden place with an active lair', () => {
  const E = join('Eve', 40.5, 40.5);
  atNpc(E, 'np3');
  msg(E, { t: 'npcService', npc: 'np3', service: 'reveal' });
  assert(lastToast(E).includes('Cần'), 'free reveal');
  give(E.p, [['coin', SCOUT_REVEAL_COST]]);
  msg(E, { t: 'npcService', npc: 'np3', service: 'reveal' });
  assert(E.p.known.has('L2'), `revealed ${[...E.p.known]}`);
  assert(countItem(E.p.inv, 'coin') === 0 && E.p.found === 0, 'cost / found');
  assert(of(E, 'locationFound').some((m) => m.loc.id === 'L2' && m.by === 'Trinh sát Hùng' && m.guide), 'no locationFound');
  assert(of(E, 'npcDialog').some((m) => m.text.includes('đánh dấu lên bản đồ')), 'the scout says nothing');
  // The same from inside a building (scouts work indoors): the buyer is told at once.
  const more = game.npcs.revealCandidates(E.p)[0];
  if (more) {
    E.p.dungeon = { id: 'st_x', floor: 1, backX: 40.5, backY: 40.5 };
    game.explore.reveal(E.p, more, 'Trinh sát Hùng', true);
    E.p.dungeon = undefined;
    assert(of(E, 'locationFound').some((m) => m.loc.id === more && m.guide), 'nothing sent to a buyer indoors');
  }
  // Medic: costs level × MEDIC_COST_PER_LEVEL, full hp.
  E.p.hp = 1;
  give(E.p, [['coin', MEDIC_COST_PER_LEVEL * E.p.level]]);
  atNpc(E, 'np2');
  msg(E, { t: 'npcService', npc: 'np2', service: 'heal' });
  assert(E.p.hp === E.p.eff.maxHp && countItem(E.p.inv, 'coin') === 0, 'medic');
  assert(game.npcs.nearSmith(E.p) === false, 'near smith from the medic');
  atNpc(E, 'np5');
  assert(game.npcs.nearSmith(E.p), 'not near the smith');
  leave(E);
});

check('old map: reveals an undiscovered hidden place, consumed; error when none', () => {
  const F = join('Fay', 40.5, 40.5);
  F.p.inv = emptyInventory(INV_SIZE);
  give(F.p, [['old_map', 1]]);
  msg(F, { t: 'use', slot: 0 });
  assert(countItem(F.p.inv, 'old_map') === 0, 'not consumed');
  assert(['L2', 'L5', 'L6'].some((id) => F.p.known.has(id)), 'nothing revealed');
  for (const l of atlas.locations) F.p.known.add(l.id);
  give(F.p, [['old_map', 1]]);
  msg(F, { t: 'use', slot: 0 });
  assert(countItem(F.p.inv, 'old_map') === 1 && lastToast(F).includes('Bản đồ cũ'), 'used with nothing left');
  leave(F);
});

check('admin revealMap and teleport', () => {
  const G = join('Gil', 40.5, 40.5);
  (G.s as { isAdmin: boolean }).isAdmin = true;
  msg(G, { t: 'admin', cmd: 'revealMap' });
  assert(atlas.locations.every((l) => game.explore.knows(G.p, l.id)), 'not all known');
  const w = of(G, 'welcome').pop();
  assert(w && (w.locations ?? []).length === atlas.locations.length, 'no fresh welcome');
  msg(G, { t: 'admin', cmd: 'teleport', x: 100.2, y: 20.7 });
  assert(Math.abs(G.p.x - 100.5) < 1.5 && Math.abs(G.p.y - 20.5) < 1.5 && of(G, 'correct').length === 1, `at ${G.p.x},${G.p.y}`);
  leave(G);
});

check('player save round trip keeps explored, known, found, lore, quests', () => {
  const raw = JSON.parse(JSON.stringify(playerToSave(A.p)));
  const back = playerFromSave(A.p.key, raw, world);
  assert(Buffer.from(back.explored).equals(Buffer.from(A.p.explored)), 'explored');
  assert(JSON.stringify([...back.known].sort()) === JSON.stringify([...A.p.known].sort()), 'known');
  assert(back.found === A.p.found && JSON.stringify(back.lore) === JSON.stringify(A.p.lore), 'found / lore');
  assert(JSON.stringify([...back.questsDone]) === JSON.stringify([...A.p.questsDone]), 'questsDone');
  assert(JSON.stringify([...back.quests]) === JSON.stringify([...A.p.quests]), 'quests');
  const g2 = game.quests.toSave();
  assert(g2.defs.length === game.quests.defs.length, 'defs save');
  return `${back.known.size} known, ${back.questsDone.size} done`;
});

out(`\n${passed} passed, ${failed} failed`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
