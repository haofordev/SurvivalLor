/**
 * Atlas exploration and people, end to end (agent N, 2026-12-18): the open-world welcome carries the atlas fields and
 * only the node chunks around the player; moving (admin teleport) streams new chunks and explored cells; walking up to
 * a hidden location sends locationFound and counts in SelfState.found; talking to an NPC; accepting, completing and
 * turning in a visit quest; reading a lore note; repairing a broken bridge (the admin gives the cost); and a reconnect
 * keeps explored cells, known locations, lore and active quests.
 *
 * The admin drives everything (teleport). Hidden places and note spots are not sent to clients, so this process
 * rebuilds the same atlas from the world's seed (config.json of the server's data dir) with the server's own mapgen.
 *
 * From smoke.ts: atlasMode({ dataDir, clients }) on the running server (it logs the admin in again: run it after the
 * modes that use their own admin socket, before resetMode).
 * Alone:  SMOKE_PORT=3956 npx tsx scripts/smoke-atlas.ts   (from server/; ports 3956–3960 belong to agent N)
 */
import { layerAt } from '../../shared/index';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BRIDGE_REPAIR_COST,
  EXPLORE_CELL,
  NODE_CHUNK,
  NODE_STREAM_RADIUS,
  NPC_STATES,
  REGION_CELL,
  decodeBits,
  getBit,
  type ItemId,
  type MapLocation,
  type NpcState,
  type QuestView,
} from '../../shared/index';
import {
  ADMIN_PASSWORD,
  Client,
  PORT,
  StepFailed,
  assert,
  countFailure,
  failureCount,
  login,
  serverLogLines,
  sleep,
  startServer,
  step,
  stopServer,
  type Msg,
} from './smoke-lib';
import { besideNpc, enterSite } from './smokeNpc';

export interface AtlasModeContext {
  /** Data dir of the running server (its config.json holds the seed). */
  dataDir: string;
  /** Every client opened (closed at the end by the caller). */
  clients: Client[];
}

interface AtlasLite {
  locations: MapLocation[];
  notes: { id: string; loc: string | null; lore: string; site?: string; x: number; y: number }[];
  sites: { id: string; door: { x: number; y: number } }[];
}

/** The atlas of seed `seed`, built in this process with the server's mapgen (null when that is not possible). */
async function atlasFromSeed(seed: number): Promise<AtlasLite | null> {
  try {
    const { generateMap } = await import('../src/mapgen');
    const { World } = await import('../src/world');
    const gen = generateMap(seed);
    const fromGen = (gen as unknown as { atlas?: AtlasLite }).atlas;
    if (fromGen) return fromGen;
    const w = World.fromMap(seed, gen);
    return (w as unknown as { atlas?: AtlasLite }).atlas ?? null;
  } catch (err) {
    console.log(`  (could not rebuild the atlas in-process: ${(err as Error).message})`);
    return null;
  }
}

export async function atlasMode(ctx: AtlasModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let wel!: Msg<'welcome'>;
  let atlas: AtlasLite | null = null;
  let found: MapLocation | null = null;
  let readLore = '';
  let activeQuest = '';
  const exploredBefore = new Set<number>();

  const cellsW = () => Math.ceil(wel.w / EXPLORE_CELL);
  async function teleport(x: number, y: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'teleport', x, y });
    await admin.waitFor('correct', () => true, { since: mark });
    await sleep(40); // the server drops messages above 60 per second (net.ts MAX_MSGS_PER_SEC)
  }
  async function give(item: ItemId, qty: number): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'give', name: 'admin', item, qty });
    await admin.waitFor('toast', (m) => m.text.includes('Đã tặng') || m.level === 'error', { since: mark });
  }
  /** Next to NPC n where it is now: living NPCs walk (Snapshot.npcs), the welcome only has where they were. */
  async function goTo(n: NpcState): Promise<void> {
    await besideNpc(admin, n.id, n);
  }
  async function talk(n: NpcState): Promise<Msg<'npcDialog'>> {
    // A living NPC can walk off or be busy (hiding, fighting) when asked: up to 3 tries, and say why it refused.
    const why: string[] = [];
    for (let i = 0; i < 3; i++) {
      await goTo(n);
      const mark = admin.mark();
      admin.send({ t: 'npcTalk', id: n.id });
      const r = await Promise.race([
        admin.waitFor('npcDialog', (d) => d.npc === n.id, { since: mark, timeout: 4000 }).catch(() => null),
        admin.waitFor('toast', (m) => m.level === 'error', { since: mark, timeout: 4000 }).catch(() => null),
      ]);
      if (r?.t === 'npcDialog') return r;
      why.push(r ? r.text : 'no answer');
      await sleep(1500);
    }
    throw new Error(`${n.name} (${n.role}) gave no dialog: ${why.join(' | ')}`);
  }

  await step('atlas: admin in the open world, atlas rebuilt from the seed', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    await admin.waitFor('status');
    admin.send({ t: 'admin', cmd: 'open' });
    wel = await admin.waitFor('welcome', (m) => !m.dungeon, { timeout: 30_000 });
    const cfg = JSON.parse(fs.readFileSync(path.join(ctx.dataDir, 'config.json'), 'utf8')) as { seed: number };
    atlas = await atlasFromSeed(cfg.seed);
    return `seed ${cfg.seed}, ${atlas ? `${atlas.locations.length} locations, ${atlas.notes.length} notes` : 'no atlas in-process'}`;
  });

  await step('atlas: welcome has the atlas fields and only nearby node chunks', async () => {
    assert(typeof wel.regions === 'string' && wel.regions.length === Math.ceil(wel.w / REGION_CELL) * Math.ceil(wel.h / REGION_CELL), 'regions');
    assert(typeof wel.explored === 'string', 'explored');
    assert(Array.isArray(wel.locations) && wel.locations.length > 0, 'locations');
    assert(wel.locations.every((l) => !l.hidden || l.id), 'locations');
    assert(Array.isArray(wel.bridges) && Array.isArray(wel.sites) && wel.sites.length > 100 && Array.isArray(wel.npcs) && Array.isArray(wel.lairs), 'bridges / sites / npcs / lairs');
    assert(Array.isArray(wel.chunks) && wel.chunks.length <= (2 * NODE_STREAM_RADIUS + 1) ** 2, `chunks ${wel.chunks?.length}`);
    const cols = Math.ceil(wel.w / NODE_CHUNK);
    const set = new Set(wel.chunks);
    const outside = wel.nodes.filter((n) => !set.has(Math.floor(n.y / NODE_CHUNK) * cols + Math.floor(n.x / NODE_CHUNK)));
    assert(!outside.length, `${outside.length} nodes outside the listed chunks`);
    const bits = decodeBits(wel.explored, Math.ceil((cellsW() * Math.ceil(wel.h / EXPLORE_CELL)) / 8));
    for (let i = 0; i < cellsW() * Math.ceil(wel.h / EXPLORE_CELL); i++) if (getBit(bits, i)) exploredBefore.add(i);
    const bytes = JSON.stringify(wel).length;
    return `${wel.w}×${wel.h}, ${wel.chunks.length} chunks, ${wel.nodes.length} nodes, ${wel.locations.length} known places, ${wel.npcs!.length} NPCs, ${wel.bridges!.length} bridges, welcome ${Math.round(bytes / 1024)} KB`;
  });

  await step('atlas: moving streams new node chunks and explored cells', async () => {
    const tx = wel.x < wel.w / 2 ? wel.x + 100 : wel.x - 100;
    const mark = admin.mark();
    await teleport(tx, wel.y);
    const nc = await admin.waitFor('nodeChunks', () => true, { since: mark, timeout: 3000 });
    const ex = await admin.waitFor('explore', () => true, { since: mark, timeout: 3000 });
    const fresh = nc.chunks.filter((c) => !wel.chunks!.includes(c.c));
    assert(fresh.length > 0, 'no new chunks');
    return `${nc.chunks.length} chunks (${nc.chunks.reduce((n, c) => n + c.nodes.length, 0)} nodes), ${ex.cells.length} cells`;
  });

  await step('atlas: walking up to a hidden place discovers it (locationFound, found + 1)', async () => {
    if (!atlas) return 'skipped: no atlas in-process';
    const known = new Set(wel.locations!.map((l) => l.id));
    const cand = atlas.locations.filter((l) => l.hidden && !known.has(l.id) && l.kind !== 'island' && l.kind !== 'lab');
    assert(cand.length, 'no hidden location');
    const before = admin.me!.found;
    for (const l of cand.slice(0, 4)) {
      const mark = admin.mark();
      await teleport(l.x + 0.5, l.y + 0.5);
      try {
        const m = await admin.waitFor('locationFound', (x) => x.loc.id === l.id, { since: mark, timeout: 2500 });
        assert(!m.by, `by ${m.by}`);
        found = l;
        break;
      } catch {
        /* the nearest free tile was too far (walls, water): try the next one */
      }
    }
    assert(found, 'no discovery after 4 hidden places');
    const me = await admin.waitMe((m) => m.found > before);
    return `${found.name} (${found.kind}), found ${before} → ${me.found}`;
  });

  let giverNpc: NpcState | undefined;
  let visit: QuestView | undefined;
  let anyOffer: { npc: NpcState; q: QuestView } | undefined;
  await step('atlas: talking to an NPC opens a dialog with quests and services', async () => {
    // Quest givers first, nearest first (zone outposts far out can be busy fighting high-level monsters).
    const far = (n: NpcState) => Math.hypot(n.x - wel.x, n.y - wel.y);
    const npcs = [...(wel.npcs ?? [])].sort((a, b) => (a.role === 'quest' ? 0 : 1) - (b.role === 'quest' ? 0 : 1) || far(a) - far(b));
    assert(npcs.length, 'no NPC known at the start');
    let first: Msg<'npcDialog'> | null = null;
    const busy: string[] = [];
    let talked = 0;
    for (const n of npcs) {
      let d: Msg<'npcDialog'>;
      try {
        d = await talk(n);
      } catch (err) {
        busy.push((err as Error).message);
        if (busy.length >= 4) break;
        continue;
      }
      first ??= d;
      if (++talked >= 12) break; // no visit quest near: the steps that need one say so
      const o = d.quests.find((q) => q.status === 'offer');
      if (o && !anyOffer) anyOffer = { npc: n, q: o };
      visit = d.quests.find((q) => q.kind === 'visit' && q.status === 'offer');
      if (visit) {
        giverNpc = n;
        break;
      }
    }
    assert(first, `no NPC talked: ${busy.join(' | ')}`);
    assert(first.text.length > 0, 'empty dialog');
    return `${first.name} (${first.role}): "${first.text.slice(0, 60)}…"${visit ? `, visit quest at ${giverNpc!.name}` : ', no visit offer found'}`;
  });

  await step('atlas: living NPCs: snapshots carry position, state and hp; fixtures arrive with the welcome', async () => {
    const snap = await admin.waitFor('snap', (m) => !!m.npcs?.length, { since: admin.mark() });
    for (const n of snap.npcs!) assert(n.st in NPC_STATES && n.hp >= 0 && n.maxHp > 0 && Number.isFinite(n.x), `bad NPC ${JSON.stringify(n)}`);
    const fx = await admin.waitFor('fixtures', () => true, { since: 0 });
    assert(fx.list.length && fx.list.every((f) => f.hp <= f.maxHp && Number.isInteger(f.x)), 'bad fixtures');
    return `${snap.npcs!.length} NPCs in view (${[...new Set(snap.npcs!.map((n) => n.st))].join(', ')}), ${fx.list.length} fixtures known`;
  });

  await step('atlas: accept, complete and turn in a visit quest', async () => {
    if (!visit || !giverNpc) {
      // Visit quests can all be chained behind another quest: accept / abandon / accept any offer instead.
      if (!anyOffer) return 'skipped: no quest offered by a start-known NPC';
      const { npc, q } = anyOffer;
      await talk(npc);
      let mark = admin.mark();
      admin.send({ t: 'questAccept', id: q.id });
      await admin.waitMe((me) => me.quests.some((x) => x.id === q.id), { since: mark });
      mark = admin.mark();
      admin.send({ t: 'questAbandon', id: q.id });
      await admin.waitMe((me) => !me.quests.some((x) => x.id === q.id), { since: mark });
      await talk(npc);
      mark = admin.mark();
      admin.send({ t: 'questAccept', id: q.id });
      await admin.waitMe((me) => me.quests.some((x) => x.id === q.id), { since: mark });
      activeQuest = q.id;
      return `no visit offer (chained): accepted, abandoned and accepted again "${q.title}" (${q.kind})`;
    }
    const q = visit;
    let mark = admin.mark();
    admin.send({ t: 'questAccept', id: q.id });
    await admin.waitMe((me) => me.quests.some((x) => x.id === q.id), { since: mark });
    const target = await admin
      .waitFor('quests', (m) => m.list.some((x) => x.id === q.id && x.tx !== undefined), { since: mark, timeout: 3000 })
      .then((m) => m.list.find((x) => x.id === q.id)!);
    await teleport(target.tx!, target.ty!);
    await admin.waitMe((me) => me.quests.some((x) => x.id === q.id && x.ready), { timeout: 4000 });
    await talk(giverNpc); // it stops for the talk (NPCs change their work spot)
    mark = admin.mark();
    admin.send({ t: 'questTurnIn', id: q.id });
    const list = await admin.waitMatch((m) => (m.t === 'quests' && m.list.some((x) => x.id === q.id && x.status === 'done')) || (m.t === 'toast' && m.level === 'error'), { since: mark, what: 'the finished quest' });
    if (list.t !== 'quests') throw new Error(`turn-in refused: ${list.t === 'toast' ? list.text : list.t}`);
    // Keep one quest active for the reconnect check.
    const d = await talk(giverNpc);
    const other = d.quests.find((x) => x.status === 'offer');
    if (other) {
      mark = admin.mark();
      admin.send({ t: 'questAccept', id: other.id });
      await admin.waitMe((me) => me.quests.some((x) => x.id === other.id), { since: mark });
      activeQuest = other.id;
    }
    return `"${q.title}" → ${target.targetName}; ${list.list.filter((x) => x.status === 'done').length} done${activeQuest ? `, ${activeQuest} kept active` : ''}`;
  });

  await step('atlas: reading a lore note (snapshot notes, S2C lore, SelfState.lore)', async () => {
    if (!atlas) return 'skipped: no atlas in-process';
    // Most notes lie inside buildings (some seeds have none outdoors): both kinds count, the outdoor ones first.
    const notes = [...atlas.notes].sort((a, b) => Number(!!a.site) - Number(!!b.site) || Math.hypot(a.x - admin.pos.x, a.y - admin.pos.y) - Math.hypot(b.x - admin.pos.x, b.y - admin.pos.y));
    const why: string[] = [];
    for (const n of notes.slice(0, 8)) {
      if (n.site) {
        const no = await enterSite(admin, n.site, atlas.sites.find((x) => x.id === n.site)!.door, n);
        if (no) {
          why.push(no);
          continue;
        }
      } else await teleport(n.x + 0.5, n.y + 0.5);
      const snap = await admin.waitFor('snap', (s) => (s.notes ?? []).some((x) => x.id === n.id), { since: admin.mark(), timeout: 1500 }).catch(() => null);
      if (!snap) continue;
      const mark = admin.mark();
      admin.send({ t: 'noteRead', id: n.id });
      const lore = await admin.waitFor('lore', () => true, { since: mark, timeout: 2000 }).catch(() => null);
      if (!lore) continue;
      await admin.waitMe((me) => me.lore.includes(lore.id));
      readLore = lore.id;
      return `"${lore.title}"`;
    }
    throw new Error(`no readable note within 8 tries: ${why.join(' | ')}`);
  });

  await step('atlas: repairing a broken bridge (terrainPatch, bridge, chat)', async () => {
    const broken = (wel.bridges ?? []).filter((b) => b.broken);
    if (!broken.length) return 'skipped: no broken bridge';
    for (const [item, qty] of Object.entries(BRIDGE_REPAIR_COST) as [ItemId, number][]) await give(item, qty);
    const b = broken[0]!;
    const offsets = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 0], [-5, 0], [0, 5], [0, -5]];
    for (const [dx, dy] of offsets) {
      await teleport(b.x + 0.5 + dx!, b.y + 0.5 + dy!);
      const mark = admin.mark();
      admin.send({ t: 'bridgeRepair', id: b.id });
      // Only the bridge event: other toasts (teleport, XP, level up) arrive around it.
      const r = await admin.waitMatch((m) => m.t === 'bridge' && m.b.id === b.id, { since: mark, timeout: 1500 }).catch(() => null);
      if (!r || r.t !== 'bridge') continue;
      assert(!r.b.broken, 'still broken');
      const patch = admin.msgs.slice(mark).find((m) => m.t === 'terrainPatch') as Msg<'terrainPatch'> | undefined;
      assert(patch && patch.tiles.length > 0, 'no terrainPatch');
      await admin.waitFor('chat', (c) => c.text.includes(b.name), { since: mark });
      return `${b.name}: ${patch.tiles.length} tiles`;
    }
    throw new Error('could not get in repair range');
  });

  await step('atlas: a reconnect keeps explored cells, known places, lore and active quests', async () => {
    const before = admin.mark();
    const again = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    await admin.waitClose().catch(() => undefined);
    admin = again;
    const w2 = await admin.waitFor('welcome', (m) => !m.dungeon, { timeout: 10_000 });
    void before;
    const bits = decodeBits(w2.explored!, Math.ceil((cellsW() * Math.ceil(w2.h / EXPLORE_CELL)) / 8));
    let kept = 0;
    let total = 0;
    for (let i = 0; i < cellsW() * Math.ceil(w2.h / EXPLORE_CELL); i++) if (getBit(bits, i)) total++;
    for (const i of exploredBefore) if (getBit(bits, i)) kept++;
    assert(kept === exploredBefore.size && total > exploredBefore.size, `explored ${kept}/${exploredBefore.size}, total ${total}`);
    if (found) assert(w2.locations!.some((l) => l.id === found!.id), 'discovered place forgotten');
    if (readLore) assert(w2.me.lore.includes(readLore), 'lore forgotten');
    if (activeQuest) assert(w2.me.quests.some((q) => q.id === activeQuest), 'active quest forgotten');
    return `${total} cells, ${w2.locations!.length} places, found ${w2.me.found}, ${w2.me.lore.length} notes, ${w2.me.quests.length} active quests`;
  });

  await step('atlas: admin revealMap knows every place', async () => {
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'revealMap' });
    const w3 = await admin.waitFor('welcome', () => true, { since: mark });
    // A welcome holds the places of the layer the player is in.
    const here = atlas?.locations.filter((l) => layerAt(l.x, l.y) === w3.layer).length;
    if (atlas) assert(w3.locations!.length === here, `${w3.locations!.length}/${here}`);
    return `${w3.locations!.length} places`;
  });
}

// ---------------------------------------------------------------- Standalone run

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-atlas-'));
  const clients: Client[] = [];
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ seed: Number(process.env.ATLAS_SEED) || 20261218 }, null, 2));
  try {
    await step('start server', async () => {
      await startServer(dataDir);
      return `port ${PORT}`;
    });
    await atlasMode({ dataDir, clients });
  } catch (err) {
    if (!(err instanceof StepFailed)) {
      countFailure();
      console.log('FAIL  unexpected error:', err);
    }
  } finally {
    for (const c of clients) c.close();
    await stopServer();
  }
  if (failureCount()) {
    console.log('\n--- last server log lines ---');
    for (const line of serverLogLines().slice(-30)) console.log(line);
    console.log(`\nSMOKE ATLAS FAILED. Data dir kept: ${dataDir}`);
    process.exit(1);
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log('\nSMOKE ATLAS PASSED');
  await sleep(10);
  process.exit(0);
}
