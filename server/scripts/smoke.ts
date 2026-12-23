/**
 * End-to-end smoke test: starts the real server on a temp data dir (port 3999 or SMOKE_PORT, never the live 3000).
 *
 * Basics: login / open / accounts / nick / move / gather / craft / night / close, restart, persistence.
 * House mode (smoke-v3.ts): houses + biome sites, innate talent, story goals, house upgrade / reinforce /
 * building / walls vs raiders / repair / storage, days 1–2, towns, market, talents, boss, treasure,
 * persistence across a restart, Blood Moon, and replacing an old v2 world.json by a fresh v3 world.
 * Then the NPC shop and item upgrades (smoke-shop.ts), the one-tool crafting rule, the player list and
 * direct trade between two players (smoke-trade.ts), gear + dungeons (smoke-dungeon.ts), and active skills
 * (smoke-skills.ts).
 *
 * Run: npm run smoke -w server   (exit code 1 on any failure)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CloseCode, HOTBAR_SIZE, ITEMS, NODES, countItem, insideClaim, weaponCooldown, type ItemId, type NodeState } from '../../shared/index';
import {
  ADMIN_PASSWORD,
  Client,
  PORT,
  StepFailed,
  assert,
  collisionFromWelcome,
  countFailure,
  failureCount,
  login,
  planPathToNode,
  BASE,
  createAccount,
  post,
  serverLogLines,
  sleep,
  startServer,
  step,
  stopServer,
  waitForLog,
  walkPath,
  type Msg,
} from './smoke-lib';
import { atlasMode } from './smoke-atlas';
import { classesMode } from './smoke-classes';
import { craftMode } from './smoke-craft';
import { dungeonMode } from './smoke-dungeon';
import { lairsMode } from './smoke-lairs';
import { lifecycleMode } from './smoke-lifecycle';
import { resetMode } from './smoke-reset';
import { shopMode } from './smoke-shop';
import { skillsMode } from './smoke-skills';
import { smithMode } from './smoke-smith';
import { tradeMode } from './smoke-trade';
import { houseMode } from './smoke-v3';
import { zonesMode } from './smoke-zones';
import { socialMode } from './smoke-social';
import { partyMode } from './smoke-party';

async function main(): Promise<void> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-'));
  // SMOKE_SEED=n: replay a failure on the same map.
  if (process.env.SMOKE_SEED) fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ seed: Number(process.env.SMOKE_SEED) }));
  console.log(`Smoke test - temp data dir: ${dataDir}`);
  const clients: Client[] = [];
  const extraDirs: string[] = [];
  const track = (c: Client) => {
    clients.push(c);
    return c;
  };

  let admin!: Client;
  let tester!: Client;
  let testerToken = '';
  let welcome!: Msg<'welcome'>;
  let target!: NodeState;
  let dropItem!: ItemId;
  let savedCount = 0;

  try {
    await step('start server', async () => {
      await startServer(dataDir);
      return `port ${PORT}`;
    });

    await step('wrong password is rejected with a message', async () => {
      const r = await post('/api/login', { username: 'admin', password: 'nope' });
      assert(!r.ok && typeof r.error === 'string' && r.error.length > 0, 'expected { ok: false, error }');
      return r.error;
    });

    let adminToken = '';
    await step('admin login', async () => {
      const r = await post('/api/login', { username: 'admin', password: ADMIN_PASSWORD });
      assert(r.ok && r.isAdmin, 'admin login failed or not admin');
      adminToken = r.token;
    });

    await step('admin connects: the world is already open (always on), no invite code', async () => {
      admin = track(await Client.open(adminToken, 'admin'));
      const st = await admin.waitFor('status');
      assert(st.open === true, 'world should start open (always on)');
      assert(st.isAdmin && st.adminOnline, 'admin flags wrong');
      assert(!('inviteCode' in st), 'status still carries an invite code');
    });

    await step('admin gets a welcome without opening anything', async () => {
      const wel = await admin.waitFor('welcome');
      return `${wel.w}x${wel.h}, ${wel.nodes.length} nodes`;
    });

    await step('self-registration: new account logs straight in; duplicates, bad names and short passwords refused', async () => {
      const reg = async (body: Record<string, unknown>) => {
        const res = await fetch(`${BASE}/api/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return { status: res.status, r: (await res.json()) as { ok: boolean; error?: string; token?: string; isAdmin?: boolean; username?: string } };
      };
      const a = await reg({ username: 'newbie', password: 'pass1234', nick: 'Lính Mới' });
      assert(a.status === 200 && a.r.ok && a.r.token && a.r.isAdmin === false && a.r.username === 'newbie', `register failed: ${JSON.stringify(a)}`);
      for (const [body, why] of [
        [{ username: 'NEWBIE', password: 'pass1234' }, 'duplicate'],
        [{ username: 'admin', password: 'pass1234' }, 'admin name'],
        [{ username: 'a b', password: 'pass1234' }, 'bad username'],
        [{ username: 'shorty', password: '12' }, 'short password'],
      ] as const) {
        const b = await reg(body);
        assert(!b.r.ok && b.status === 400 && b.r.error, `${why} was accepted: ${JSON.stringify(b)}`);
      }
      const c = track(await Client.open(a.r.token!, 'newbie'));
      const wel = await c.waitFor('welcome');
      assert(wel.me.coreId, 'registered player has no home core');
      c.close();
      const r = await post('/api/login', { username: 'newbie', password: 'pass1234' });
      assert(r.ok && !r.isAdmin, 'registered account cannot log in');
      return 'newbie registered, logged in, has a core';
    });

    await step('admin creates tester with a nickname; duplicates and bad names rejected', async () => {
      testerToken = await createAccount(admin, 'tester', 'pass1234', '  Thợ   Rừng ');
      for (const [u, why] of [['Tester', 'duplicate (case-insensitive)'], ['a b', 'bad username']] as const) {
        const mark = admin.mark();
        admin.send({ t: 'admin', cmd: 'createAccount', username: u, password: 'pass1234' });
        const t = await admin.waitFor('toast', undefined, { since: mark });
        assert(t.level === 'error', `${why} was accepted: ${t.text}`);
      }
      const r = await post('/api/login', { username: 'TESTER', password: 'pass1234' });
      assert(r.ok && !r.isAdmin && r.username === 'tester', 'login by case-insensitive username failed');
    });

    await step('tester connects: welcome with own home core, spawn inside its claim', async () => {
      tester = track(await Client.open(testerToken, 'tester'));
      welcome = await tester.waitFor('welcome');
      const st = await tester.waitFor('status');
      assert(st.open && !st.isAdmin, 'tester status wrong');
      assert(welcome.terrain.length === welcome.w * welcome.h, 'terrain size mismatch');
      assert(welcome.cycleSeconds > 0, 'welcome.cycleSeconds missing');
      const house = welcome.buildings.find((b) => b.id === welcome.me.coreId);
      assert(house && house.type === 'core' && house.owner === 'tester', 'tester has no house in welcome');
      assert(insideClaim(house, welcome.x, welcome.y), 'spawn is not inside the claim');
      return `${welcome.w}x${welcome.h}, house ${house.x},${house.y} (${house.biome}), spawn ${welcome.x.toFixed(1)},${welcome.y.toFixed(1)}`;
    });

    await step('chat and ping', async () => {
      const mark = admin.mark();
      tester.send({ t: 'chat', text: '  xin chào  ' });
      const chat = await admin.waitFor('chat', (c) => c.from === 'Thợ Rừng', { since: mark });
      assert(chat.text === 'xin chào', 'chat text not trimmed');
      const tm = tester.mark();
      tester.send({ t: 'ping', n: 42 });
      const pong = await tester.waitFor('pong', undefined, { since: tm });
      assert(pong.n === 42, 'pong n mismatch');
    });

    await step('/nick renames in chat + snapshots; not broadcast as chat', async () => {
      await sleep(600); // chat rate limit after the previous step
      const mark = admin.mark();
      tester.send({ t: 'chat', text: '/nick Tiều Phu' });
      const sys = await admin.waitFor('chat', (c) => !!c.system && c.text.includes('Tiều Phu'), { since: mark });
      // Houses are far apart: the tester's own snapshot carries its nickname.
      await tester.waitFor('snap', (sn) => sn.players.some((p) => p.name === 'tester' && p.nick === 'Tiều Phu'));
      await sleep(1100); // chat rate limit
      const m2 = admin.mark();
      tester.send({ t: 'chat', text: 'alo' });
      const chat = await admin.waitFor('chat', (c) => c.text === 'alo', { since: m2 });
      assert(chat.from === 'Tiều Phu', `from ${chat.from}`);
      assert(!admin.msgs.slice(mark).some((m) => m.t === 'chat' && !m.system && m.text.startsWith('/nick')), '/nick was broadcast');
      return sys.text;
    });

    await step('big teleport is rejected with correct', async () => {
      await sleep(300);
      const mark = tester.mark();
      tester.send({ t: 'pos', x: welcome.x + 20, y: welcome.y, a: 0 });
      const c = await tester.waitFor('correct', undefined, { since: mark });
      assert(Math.abs(c.x - welcome.x) < 0.01 && Math.abs(c.y - welcome.y) < 0.01, 'correct pos is not the last accepted pos');
    });

    await step('walk to the nearest tree or rock in valid steps', async () => {
      const { cw, nodeGrid } = collisionFromWelcome(welcome);
      const plan = planPathToNode(cw, nodeGrid, welcome.x, welcome.y, ['tree', 'rock']);
      assert(plan, 'no reachable node');
      target = plan.node;
      const sent = await walkPath(tester, plan.path);
      return `${plan.path.length - 1} tiles, ${sent} pos msgs, target ${target.kind} ${target.id}`;
    });

    await step('starter tools: free axe and pickaxe; bare hands cannot gather a tree or rock', async () => {
      const inv = welcome.me.inv;
      assert(countItem(inv, 'stone_axe') === 1 && countItem(inv, 'stone_pickaxe') === 1, 'no free stone axe + pickaxe in the welcome inventory');
      const empty = inv.findIndex((s, i) => i < HOTBAR_SIZE && !s);
      assert(empty >= 0, 'no empty hotbar slot');
      const m0 = tester.mark();
      tester.send({ t: 'select', slot: empty });
      await tester.waitMe((me) => me.sel === empty, { since: m0 });
      const m1 = tester.mark();
      tester.send({ t: 'hit', id: target.id });
      const t = await tester.waitFor('toast', (m) => m.level === 'error' && /Tay không không (chặt cây|đập đá) được/.test(m.text), { since: m1 });
      await sleep(200);
      assert(!tester.msgs.slice(m1).some((m) => m.t === 'node' && m.node.id === target.id), 'bare hands damaged the node');
      const tool = inv.findIndex((s) => !!s && !!ITEMS[s.item].gather?.[target.kind]);
      assert(tool >= 0 && tool < HOTBAR_SIZE, `no ${target.kind} tool on the hotbar`);
      const m2 = tester.mark();
      tester.send({ t: 'select', slot: tool });
      await tester.waitMe((me) => me.sel === tool, { since: m2 });
      return `"${t.text}"; holding ${inv[tool]!.item}`;
    });

    await step('hit the node with its tool until its drops show up in inventory', async () => {
      dropItem = NODES[target.kind].drops[0].item;
      const before = countItem(tester.me!.inv, dropItem);
      const mark = tester.mark();
      const cooldown = weaponCooldown(tester.me!.inv[tester.me!.sel]?.item ?? null) * 1000 + 80;
      let hits = 0;
      for (; hits < 12 && countItem(tester.me!.inv, dropItem) < before + 3; hits++) {
        tester.send({ t: 'hit', id: target.id });
        await sleep(cooldown);
      }
      await sleep(250);
      const after = countItem(tester.me!.inv, dropItem);
      assert(after > before, `inventory did not gain ${dropItem}`);
      assert(tester.msgs.slice(mark).some((m) => m.t === 'fx' && m.kind === 'text'), 'no fx text for gathering');
      assert(
        tester.msgs.slice(mark).some((m) => (m.t === 'node' && m.node.id === target.id) || (m.t === 'nodeGone' && m.id === target.id)),
        'no node update broadcast',
      );
      return `${hits} hits, ${dropItem} ${before} -> ${after}`;
    });

    await step('craft without materials gives an error toast', async () => {
      const mark = tester.mark();
      tester.send({ t: 'craft', recipe: 'iron_axe' });
      const toast = await tester.waitFor('toast', (m) => m.level === 'error', { since: mark });
      return toast.text;
    });

    await step('admin setTime night: snapshot time is night', async () => {
      const mark = tester.mark();
      admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
      const snap = await tester.waitFor('snap', (s) => s.time.t >= welcome.dayFraction, { since: mark });
      return `t=${snap.time.t.toFixed(3)} >= ${welcome.dayFraction.toFixed(3)}`;
    });

    await step('admin closes the world: status open=false', async () => {
      savedCount = countItem(tester.me!.inv, dropItem);
      const ma = admin.mark();
      const mt = tester.mark();
      admin.send({ t: 'admin', cmd: 'close' });
      await tester.waitFor('status', (s) => !s.open, { since: mt });
      await admin.waitFor('status', (s) => !s.open, { since: ma });
      await waitForLog(/World saved \(close/);
      return `tester had ${savedCount} ${dropItem}`;
    });

    await step('restart the server with the same data dir', async () => {
      for (const c of clients) c.close();
      await stopServer();
      await startServer(dataDir);
    });

    await step('stale token is rejected with close code 4001', async () => {
      const c = track(await Client.open(testerToken));
      const info = await c.waitClose();
      assert(info.code === CloseCode.InvalidToken, `expected 4001, got ${info.code}`);
    });

    await step('after a restart the world is open again without the admin', async () => {
      admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
      const st = await admin.waitFor('status');
      assert(st.open, 'world should be open after restart (always on)');
      await admin.waitFor('welcome');
    });

    await step('tester inventory and node damage persisted', async () => {
      testerToken = await login('tester', 'pass1234');
      tester = track(await Client.open(testerToken));
      const wel = await tester.waitFor('welcome');
      const count = countItem(wel.me.inv, dropItem);
      assert(count === savedCount, `expected ${savedCount} ${dropItem}, got ${count}`);
      const node = wel.nodes.find((n) => n.id === target.id);
      assert(!node || node.hp < node.maxHp, 'node damage was not persisted');
      return `${count} ${dropItem}, node ${node ? `hp ${node.hp}/${node.maxHp}` : 'depleted'}`;
    });

    await step('second login of the same account replaces the first (4003)', async () => {
      const second = track(await Client.open(await login('tester', 'pass1234'), 'tester'));
      const kicked = await tester.waitFor('kicked');
      const info = await tester.waitClose();
      assert(info.code === CloseCode.Replaced, `expected 4003, got ${info.code}`);
      await second.waitFor('welcome');
      return kicked.reason;
    });

    // SMOKE_ONLY=classes,skills (comma list) runs only those modes after the basic steps (default: all of them).
    const only = process.env.SMOKE_ONLY?.split(',').map((x) => x.trim());
    const want = (mode: string) => !only || only.includes(mode);
    if (want('house')) await houseMode({ dataDir, admin, clients, extraDirs });
    // NPC shop, stacks and item upgrades (smoke-shop.ts), on the world houseMode leaves open.
    if (want('shop')) await shopMode({ clients });
    // Crafting rule, player list and direct trade (smoke-trade.ts), on the same running world.
    if (want('trade')) await tradeMode({ clients });
    // Gear and dungeons (smoke-dungeon.ts): the admin wears a set, opens a gate, goes in, fights, comes out.
    if (want('dungeon')) await dungeonMode({ clients });
    // Active skills (smoke-skills.ts): learn, bar, cast, cooldown refusals, kept across a server restart.
    if (want('skills')) await skillsMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // Crafting buildings (smoke-craft.ts): build, craft with a quantity, refused away, level up, kept over a restart.
    if (want('craft')) await craftMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // Blacksmithing and equipment (2026-12-21)
    if (want('smith')) await smithMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // Classes (smoke-classes.ts): classless gathering, look, pathScroll refusal, class scrolls (starter items, same class refused), attributes, a skill per class, change.
    if (want('classes')) await classesMode({ clients });
    // Atlas exploration and people (smoke-atlas.ts, agent N): welcome atlas fields, chunks, discovery, NPC, quest, note, bridge.
    if (want('atlas')) await atlasMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // Monster lairs (smoke-lairs.ts, agent L): reveal, enter, clearLair, claim once (kept over a reconnect), permanent dungeon.
    if (want('lairs')) await lairsMode({ clients });
    // World zones (smoke-zones.ts, agent S): gate by level, waystones, ward, zone boss on the 768 map.
    if (want('zones')) await zonesMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // NPC relationships and services (smoke-social.ts): talk, gift, workshop, ferry, kept over a reconnect.
    if (want('social')) await socialMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients });
    // Playing together (smoke-party.ts): party, shared chest, house fund, shared XP, the lead passes on.
    if (want('party')) await partyMode({ clients });
    // World reset (smoke-reset.ts) LAST: it wipes the world. houseMode left the server on its last temp data dir.
    if (want('reset')) await resetMode({ dataDir: extraDirs.at(-1) ?? dataDir, clients, player: { username: 'tester', password: 'pass1234' } });
    // Permadeath and invite registration (smoke-lifecycle.ts, agent T): restarts on a fresh dir with PERMADEATH=1.
    if (want('lifecycle')) await lifecycleMode({ clients, extraDirs });
  } catch (err) {
    if (!(err instanceof StepFailed)) {
      countFailure();
      console.log('FAIL  unexpected error:', err);
    }
  } finally {
    for (const c of clients) c.close();
    await stopServer();
  }

  const failures = failureCount();
  if (failures) {
    console.log('\n--- last server log lines ---');
    for (const line of serverLogLines().slice(-40)) console.log(line);
    console.log(`\nSMOKE TEST FAILED (${failures} failure${failures > 1 ? 's' : ''}). Data dir kept: ${[dataDir, ...extraDirs].join(', ')}`);
    process.exit(1);
  }
  for (const dir of [dataDir, ...extraDirs]) fs.rmSync(dir, { recursive: true, force: true });
  console.log('\nSMOKE TEST PASSED');
  process.exit(0);
}

void main();
