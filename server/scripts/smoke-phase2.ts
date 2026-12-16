/**
 * Phase-2 smoke steps (called from smoke.ts with the phase-1 server still running):
 * XP + talents, cores + claims, towns, chests, market, world boss, restart persistence,
 * Blood Moon raid, and loading a v1 world.json fixture.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILDINGS,
  BUILD_RANGE,
  CORE_LEVELS,
  DEMOLISH_REFUND,
  INTERACT_RANGE,
  XP_REWARDS,
  canPlaceOnTile,
  countItem,
  gatherPowerWith,
  talentEffects,
  type BuildingState,
  type BuildingType,
  type ItemId,
  type MarketListing,
  type NodeState,
  type S2C,
} from '../../shared/index';
import {
  ADMIN_PASSWORD,
  Client,
  assert,
  login,
  planPathToNode,
  createAccount,
  sleep,
  startServer,
  step,
  stopServer,
  tileOccupied,
  waitForLog,
  walkNear,
  walkPath,
  type Msg,
} from './smoke-lib';

export interface Phase2Context {
  dataDir: string;
  admin: Client;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
  /** Extra temp dirs to delete on success. */
  extraDirs: string[];
}

const PASS = 'pass1234';
const TOWN = 'Làng Gỗ';
/** Building types that existed in save format v1. */
const V1_TYPES = new Set<BuildingType>(['floor_wood', 'wall_wood', 'door_wood', 'campfire', 'torch', 'workbench', 'bed', 'spikes']);

function lastOf<K extends S2C['t']>(c: Client, t: K): Msg<K> | undefined {
  for (let i = c.msgs.length - 1; i >= 0; i--) if (c.msgs[i].t === t) return c.msgs[i] as Msg<K>;
  return undefined;
}

const center = (b: { x: number; y: number }) => ({ x: b.x + 0.5, y: b.y + 0.5 });
const distTo = (c: Client, b: { x: number; y: number }) => Math.hypot(c.pos.x - b.x - 0.5, c.pos.y - b.y - 0.5);

export async function phase2(ctx: Phase2Context): Promise<void> {
  const { dataDir, clients } = ctx;
  let admin = ctx.admin;
  const track = (c: Client) => {
    clients.push(c);
    return c;
  };
  const live = () => clients.filter((c) => !c.closeInfo);

  let mayor!: Client;
  let member!: Client;
  let outsider!: Client;
  let home = { x: 0, y: 0 };
  let tree!: NodeState;
  let core!: BuildingState;
  let townId = '';
  let memberWall!: BuildingState;
  let chest!: BuildingState;
  let openListing!: MarketListing;
  let v2Text = '';

  /** Admin gives `qty` of `item` to the player behind client `to` and waits until it shows up. */
  async function give(to: Client, name: string, item: ItemId, qty: number): Promise<void> {
    const mark = to.mark();
    const before = countItem(to.me!.inv, item);
    admin.send({ t: 'admin', cmd: 'give', name, item, qty });
    await to.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  /** Free, placeable tiles around (cx, cy) within maxR, nearest first. */
  function tilesAround(c: Client, cx: number, cy: number, maxR: number, ok: (tx: number, ty: number) => boolean): { x: number; y: number }[] {
    const lw = c.world!;
    const out: { x: number; y: number; d: number }[] = [];
    for (let ty = Math.floor(cy - maxR); ty <= Math.ceil(cy + maxR); ty++) {
      for (let tx = Math.floor(cx - maxR); tx <= Math.ceil(cx + maxR); tx++) {
        const d = Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy);
        if (d > maxR || !canPlaceOnTile(lw, tx, ty) || tileOccupied(live(), tx, ty)) continue;
        if (ok(tx, ty)) out.push({ x: tx, y: ty, d });
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Sends a build and resolves with the new building or the error toast text. */
  async function tryBuild(c: Client, type: BuildingType, x: number, y: number): Promise<{ b?: BuildingState; err?: string }> {
    const mark = c.mark();
    c.send({ t: 'build', type, x, y });
    const m = await c.waitMatch(
      (m) => (m.t === 'building' && m.b.type === type && m.b.x === x && m.b.y === y) || (m.t === 'toast' && m.level === 'error'),
      { since: mark, what: `build ${type} result` },
    );
    return m.t === 'building' ? { b: m.b } : { err: (m as Msg<'toast'>).text };
  }

  /** Builds on the first candidate that works (retrying only when someone stands on the tile). */
  async function buildOn(c: Client, type: BuildingType, candidates: { x: number; y: number }[]): Promise<BuildingState> {
    assert(candidates.length, `no free tile for ${type}`);
    let lastErr = '';
    for (const t of candidates.slice(0, 4)) {
      const r = await tryBuild(c, type, t.x, t.y);
      if (r.b) return r.b;
      lastErr = r.err ?? '';
      if (!/đang đứng/.test(lastErr)) break;
    }
    throw new Error(`${c.label} could not build ${type}: ${lastErr}`);
  }

  async function marketList(c: Client): Promise<MarketListing[]> {
    const mark = c.mark();
    c.send({ t: 'market' });
    return (await c.waitFor('market', undefined, { since: mark })).listings;
  }

  // ---------------------------------------------------------------- Setup

  await step('phase 2: admin setTime day (ends the night left by phase 1)', async () => {
    const df = lastOf(admin, 'welcome')!.dayFraction;
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const snap = await admin.waitFor('snap', (s) => s.time.t < df, { since: mark });
    return `day ${snap.time.day}`;
  });

  await step('admin creates mayor, member, outsider: welcome carries v2 fields', async () => {
    const made: Client[] = [];
    for (const name of ['mayor', 'member', 'outsider']) {
      const c = track(await Client.open(await createAccount(admin, name, PASS), name));
      const wel = await c.waitFor('welcome');
      assert(wel.me.level === 1 && wel.me.xp === 0 && wel.me.talentPoints === 0, `${name}: new player should be level 1 with 0 xp`);
      assert(wel.me.coreId === null && wel.me.coreLevel === 0 && wel.me.townId === null && wel.town === null, `${name}: core/town fields wrong`);
      assert(wel.landmarks.some((l) => l.kind === 'boss_lair'), `${name}: welcome has no boss lair landmark`);
      assert(typeof wel.time.bloodMoon === 'boolean', 'TimeState.bloodMoon missing');
      await c.waitFor('snap');
      made.push(c);
    }
    [mayor, member, outsider] = made;
    home = { ...member.pos };
    const lair = lastOf(mayor, 'welcome')!.landmarks[0];
    return `lair "${lair.name}" at ${lair.x},${lair.y} active=${lair.active}`;
  });

  // ---------------------------------------------------------------- XP + talents

  await step('gathering gives XP (mayor hits a tree)', async () => {
    const lw = mayor.world!;
    const plan = planPathToNode(lw, lw.nodes, mayor.pos.x, mayor.pos.y, ['tree'], 4);
    assert(plan, 'no reachable tree');
    tree = plan.node;
    await walkPath(mayor, plan.path);
    const xp0 = mayor.me!.xp;
    const wood0 = countItem(mayor.me!.inv, 'wood');
    const mark = mayor.mark();
    mayor.send({ t: 'hit', id: tree.id });
    const me = await mayor.waitMe((me) => countItem(me.inv, 'wood') > wood0, { since: mark });
    const gained = countItem(me.inv, 'wood') - wood0;
    assert(me.xp === xp0 + gained * XP_REWARDS.gatherPerUnit, `xp ${xp0} -> ${me.xp} after +${gained} wood`);
    const fx = await mayor.waitFor('fx', (f) => f.kind === 'text' && /XP/.test(f.text ?? ''), { since: mark });
    return `+${gained} wood, xp ${xp0} -> ${me.xp}, fx "${fx.text}"`;
  });

  await step('crafting XP levels the mayor up (level banner)', async () => {
    await give(mayor, 'mayor', 'fiber', 150);
    const mark = mayor.mark();
    let crafts = 0;
    while (!mayor.msgs.slice(mark).some((m) => m.t === 'banner' && m.kind === 'level')) {
      assert(crafts < 25, 'no level-up after 25 crafts');
      const b0 = countItem(mayor.me!.inv, 'bandage');
      const m2 = mayor.mark();
      mayor.send({ t: 'craft', recipe: 'bandage' });
      await mayor.waitMe((me) => countItem(me.inv, 'bandage') > b0, { since: m2 });
      crafts++;
    }
    const banner = await mayor.waitFor('banner', (b) => b.kind === 'level', { since: mark });
    assert(banner.text === 'Lên cấp 2!', `banner text: ${banner.text}`);
    const me = await mayor.waitMe((me) => me.level === 2);
    assert(me.talentPoints === 1, `talentPoints ${me.talentPoints}`);
    return `${crafts} crafts, "${banner.text}" / "${banner.sub}"`;
  });

  await step('talent lumberjack raises tree yield per hit', async () => {
    const mark = mayor.mark();
    mayor.send({ t: 'talent', id: 'lumberjack' });
    const me = await mayor.waitMe((me) => (me.talents.lumberjack ?? 0) === 1, { since: mark });
    assert(me.talentPoints === 0, 'talent point not spent');
    let node = mayor.world!.nodeById(tree.id);
    if (!node || node.hp < 4) {
      const lw = mayor.world!;
      const plan = planPathToNode(lw, lw.nodes, mayor.pos.x, mayor.pos.y, ['tree'], 4);
      assert(plan, 'no reachable tree');
      await walkPath(mayor, plan.path);
      node = plan.node;
    }
    const held = me.inv[me.sel]?.item ?? null;
    const without = gatherPowerWith(held, 'tree', talentEffects({}));
    const expected = gatherPowerWith(held, 'tree', talentEffects({ lumberjack: 1 }));
    assert(expected === without + 1, 'shared talent math unexpected');
    const wood0 = countItem(me.inv, 'wood');
    const m2 = mayor.mark();
    mayor.send({ t: 'hit', id: node.id });
    const after = await mayor.waitMe((me) => countItem(me.inv, 'wood') > wood0, { since: m2 });
    const gained = countItem(after.inv, 'wood') - wood0;
    assert(gained === expected, `expected +${expected} wood per hit, got +${gained}`);
    return `+${gained} wood per hit (was ${without})`;
  });

  // ---------------------------------------------------------------- Core + claim

  await step('mayor places a core (nhà chính)', async () => {
    await give(mayor, 'mayor', 'wood', 300);
    await give(mayor, 'mayor', 'stone', 150);
    await walkNear(mayor, home.x, home.y, 3);
    const spots = tilesAround(mayor, mayor.pos.x, mayor.pos.y, 3, (tx, ty) => Math.hypot(tx + 0.5 - mayor.pos.x, ty + 0.5 - mayor.pos.y) >= 1.4);
    const mark = mayor.mark();
    core = await buildOn(mayor, 'core', spots);
    assert(core.owner === 'mayor' && core.level === 1 && core.maxHp === CORE_LEVELS[0].maxHp, 'core state wrong');
    const me = await mayor.waitMe((me) => me.coreId === core.id && me.coreLevel === 1);
    const toast = await mayor.waitFor('toast', (t) => /nhà chính/.test(t.text), { since: mark });
    return `core ${core.id} at ${core.x},${core.y}; coreLevel ${me.coreLevel}; "${toast.text}"`;
  });

  await step('second core and outsider building inside the claim are refused', async () => {
    // One core per player.
    const again = tilesAround(mayor, mayor.pos.x, mayor.pos.y, 4, () => true);
    const r0 = await tryBuild(mayor, 'core', again[0].x, again[0].y);
    assert(r0.err && /đã có nhà chính/.test(r0.err), `second core: ${r0.err ?? 'built!'}`);
    // Outsider inside the claim.
    await give(outsider, 'outsider', 'wood', 20);
    await walkNear(outsider, core.x + 0.5, core.y + 0.5, 4);
    const spots = tilesAround(
      outsider,
      outsider.pos.x,
      outsider.pos.y,
      BUILD_RANGE - 0.5,
      (tx, ty) => Math.hypot(tx - core.x, ty - core.y) <= 6,
    );
    assert(spots.length, 'no tile inside the claim near the outsider');
    const r = await tryBuild(outsider, 'wall_wood', spots[0].x, spots[0].y);
    assert(r.err && r.err.includes('lãnh địa của mayor'), `expected a claim toast, got ${r.err ?? 'a building'}`);
    return `"${r0.err}" / "${r.err}"`;
  });

  await step('core upgrade to level 2', async () => {
    if (distTo(mayor, core) > INTERACT_RANGE - 0.2) await walkNear(mayor, core.x + 0.5, core.y + 0.5, 2.5);
    const mark = mayor.mark();
    mayor.send({ t: 'coreUpgrade' });
    const bm = await mayor.waitFor('building', (m) => m.b.id === core.id && m.b.level === 2, { since: mark });
    assert(bm.b.maxHp === CORE_LEVELS[1].maxHp, `maxHp ${bm.b.maxHp}`);
    assert(bm.b.hp === CORE_LEVELS[0].maxHp + (CORE_LEVELS[1].maxHp - CORE_LEVELS[0].maxHp), `hp ${bm.b.hp} did not grow by the delta`);
    const chat = await mayor.waitFor('chat', (c) => !!c.system && /nâng nhà chính lên cấp 2/.test(c.text), { since: mark });
    await mayor.waitMe((me) => me.coreLevel === 2);
    core = bm.b;
    return chat.text;
  });

  // ---------------------------------------------------------------- Town

  await step('town create (needs core level 2)', async () => {
    const mark = mayor.mark();
    mayor.send({ t: 'townCreate', name: `  ${TOWN} ` });
    const tm = await mayor.waitFor('town', (m) => m.town?.name === TOWN, { since: mark });
    const town = tm.town!;
    assert(town.mayor === 'mayor' && town.hallLevel === 2 && town.members.join() === 'mayor', `town info ${JSON.stringify(town)}`);
    townId = town.id;
    await mayor.waitFor('building', (m) => m.b.id === core.id && m.b.town === townId, { since: mark });
    return `${town.name} (${town.id}), hall level ${town.hallLevel}`;
  });

  await step('invite -> accept: member joins the town', async () => {
    const mm = member.mark();
    mayor.send({ t: 'townInvite', name: 'member' });
    const inv = await member.waitFor('townInvite', (i) => i.name === TOWN && i.from === 'mayor', { since: mm });
    const ma = mayor.mark();
    member.send({ t: 'townAccept', id: inv.id });
    const t = await member.waitFor('town', (m) => !!m.town && m.town.members.includes('member'), { since: mm });
    await mayor.waitFor('town', (m) => m.town?.members.length === 2, { since: ma });
    const me = await member.waitMe((me) => me.townId === townId && me.coreLevel === 2);
    await member.waitFor('snap', (s) => s.players.some((p) => p.name === 'mayor' && p.town === TOWN), { since: mm });
    return `members ${t.town!.members.join(', ')}; member coreLevel ${me.coreLevel}`;
  });

  await step('town member can build inside the claim', async () => {
    await give(member, 'member', 'wood', 40);
    await walkNear(member, core.x + 0.5, core.y + 0.5, 4);
    const spots = tilesAround(
      member,
      member.pos.x,
      member.pos.y,
      BUILD_RANGE - 0.5,
      (tx, ty) => Math.hypot(tx - core.x, ty - core.y) <= 7 && Math.hypot(tx - core.x, ty - core.y) >= 2,
    );
    memberWall = await buildOn(member, 'wall_wood', spots);
    assert(memberWall.owner === 'member', 'wall owner wrong');
    return `wall ${memberWall.id} at ${memberWall.x},${memberWall.y} (${Math.hypot(memberWall.x - core.x, memberWall.y - core.y).toFixed(1)} tiles from the core)`;
  });

  // ---------------------------------------------------------------- Chest

  await step('chest: mayor puts, town member takes, viewers get pushes', async () => {
    if (distTo(mayor, core) > 3) await walkNear(mayor, core.x + 0.5, core.y + 0.5, 2.5);
    const spots = tilesAround(mayor, mayor.pos.x, mayor.pos.y, 2.4, (tx, ty) => Math.hypot(tx + 0.5 - mayor.pos.x, ty + 0.5 - mayor.pos.y) >= 1);
    chest = await buildOn(mayor, 'chest', spots);
    const m0 = mayor.mark();
    mayor.send({ t: 'chestOpen', id: chest.id });
    const c0 = await mayor.waitFor('container', (c) => c.id === chest.id, { since: m0 });
    assert(c0.slots.length === BUILDINGS.chest.container && c0.slots.every((s) => s === null), 'new chest not empty');
    const stoneSlot = mayor.me!.inv.findIndex((s) => s?.item === 'stone');
    assert(stoneSlot >= 0, 'mayor has no stone');
    const qty = mayor.me!.inv[stoneSlot]!.qty;
    const m1 = mayor.mark();
    mayor.send({ t: 'chestPut', id: chest.id, invSlot: stoneSlot });
    await mayor.waitFor('container', (c) => c.id === chest.id && c.slots.some((s) => s?.item === 'stone' && s.qty === qty), { since: m1 });

    await walkNear(member, chest.x + 0.5, chest.y + 0.5, 2.5);
    const mm = member.mark();
    member.send({ t: 'chestOpen', id: chest.id });
    const c2 = await member.waitFor('container', (c) => c.id === chest.id, { since: mm });
    const slot = c2.slots.findIndex((s) => s?.item === 'stone');
    assert(slot >= 0, 'member does not see the stone');
    const st0 = countItem(member.me!.inv, 'stone');
    const m2 = mayor.mark();
    member.send({ t: 'chestTake', id: chest.id, chestSlot: slot });
    await member.waitMe((me) => countItem(me.inv, 'stone') === st0 + qty);
    await mayor.waitFor('container', (c) => c.id === chest.id && c.slots[slot] === null, { since: m2 });

    // Leave bandages in the chest for the persistence check.
    const bandSlot = mayor.me!.inv.findIndex((s) => s?.item === 'bandage');
    assert(bandSlot >= 0, 'mayor has no bandages');
    const m3 = member.mark();
    mayor.send({ t: 'chestPut', id: chest.id, invSlot: bandSlot });
    await member.waitFor('container', (c) => c.id === chest.id && c.slots.some((s) => s?.item === 'bandage'), { since: m3 });
    member.send({ t: 'chestClose' });
    mayor.send({ t: 'chestClose' });
    return `chest ${chest.id}: ${qty} stone mayor -> chest -> member`;
  });

  await step('outsider cannot open the mayor chest', async () => {
    await walkNear(outsider, chest.x + 0.5, chest.y + 0.5, 2.5);
    const mark = outsider.mark();
    outsider.send({ t: 'chestOpen', id: chest.id });
    const toast = await outsider.waitFor('toast', (t) => t.level === 'error', { since: mark });
    assert(/quyền/.test(toast.text), `unexpected toast ${toast.text}`);
    await sleep(200);
    assert(!outsider.msgs.slice(mark).some((m) => m.t === 'container'), 'outsider received the chest contents');
    return toast.text;
  });

  // ---------------------------------------------------------------- Market

  await step('market: post -> buy -> claim', async () => {
    const w0 = countItem(mayor.me!.inv, 'wood');
    const om = outsider.mark();
    const mm = mayor.mark();
    mayor.send({ t: 'marketPost', give: { item: 'wood', qty: 5 }, want: { item: 'stone', qty: 3 } });
    await mayor.waitMe((me) => countItem(me.inv, 'wood') === w0 - 5, { since: mm });
    await outsider.waitFor('marketDirty', undefined, { since: om });
    const ad = await outsider.waitFor('chat', (c) => c.channel === 'trade' && c.text.startsWith('📢 mayor bán'), { since: om });

    await give(outsider, 'outsider', 'stone', 10);
    const listing = (await marketList(outsider)).find((l) => l.seller === 'mayor' && l.give.item === 'wood' && l.status === 'open');
    assert(listing, 'outsider does not see the listing');
    const ow = countItem(outsider.me!.inv, 'wood');
    const os0 = countItem(outsider.me!.inv, 'stone');
    const m1 = mayor.mark();
    const o1 = outsider.mark();
    outsider.send({ t: 'marketBuy', id: listing.id });
    await outsider.waitMe((me) => countItem(me.inv, 'wood') === ow + 5 && countItem(me.inv, 'stone') === os0 - 3, { since: o1 });
    const toast = await mayor.waitFor('toast', (t) => /đã mua đơn/.test(t.text), { since: m1 });

    const sold = (await marketList(mayor)).find((l) => l.id === listing.id);
    assert(sold && sold.status === 'sold' && sold.buyer === 'outsider', `listing after sale: ${JSON.stringify(sold)}`);
    const ms = countItem(mayor.me!.inv, 'stone');
    const m2 = mayor.mark();
    mayor.send({ t: 'marketClaim', id: listing.id });
    await mayor.waitMe((me) => countItem(me.inv, 'stone') === ms + 3, { since: m2 });
    assert(!(await marketList(mayor)).some((l) => l.id === listing.id), 'claimed listing still listed');
    return `"${ad.text}" / "${toast.text}"`;
  });

  await step('market: cancel returns the escrow; one listing left open', async () => {
    const f0 = countItem(mayor.me!.inv, 'fiber');
    const m0 = mayor.mark();
    mayor.send({ t: 'marketPost', give: { item: 'fiber', qty: 2 }, want: { item: 'wood', qty: 1 } });
    await mayor.waitMe((me) => countItem(me.inv, 'fiber') === f0 - 2, { since: m0 });
    const l = (await marketList(mayor)).find((x) => x.seller === 'mayor' && x.give.item === 'fiber' && x.status === 'open');
    assert(l, 'fiber listing missing');
    const m1 = mayor.mark();
    mayor.send({ t: 'marketCancel', id: l.id });
    await mayor.waitMe((me) => countItem(me.inv, 'fiber') === f0, { since: m1 });
    assert(!(await marketList(mayor)).some((x) => x.id === l.id), 'cancelled listing still listed');

    const m2 = mayor.mark();
    mayor.send({ t: 'marketPost', give: { item: 'wood', qty: 1 }, want: { item: 'stone', qty: 1 } });
    await mayor.waitFor('marketDirty', undefined, { since: m2 });
    const open = (await marketList(mayor)).find((x) => x.seller === 'mayor' && x.status === 'open' && x.give.item === 'wood' && x.give.qty === 1);
    assert(open, 'persistent listing missing');
    openListing = open;
    return `cancelled ${l.id}; left ${open.id} open`;
  });

  // ---------------------------------------------------------------- Boss

  await step('admin spawnBoss: landmark active + boss banner', async () => {
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'spawnBoss' });
    const lm = await mayor.waitFor('landmark', (l) => l.lm.kind === 'boss_lair' && l.lm.active, { since: mark });
    const banner = await mayor.waitFor('banner', (b) => b.kind === 'boss', { since: mark });
    return `${lm.lm.name} at ${lm.lm.x},${lm.lm.y}; "${banner.text}"`;
  });

  // ---------------------------------------------------------------- Persistence

  const before = { level: 0, xp: 0 };
  await step('close + restart: level, talents, core, town, chest, listing persisted', async () => {
    before.level = mayor.me!.level;
    before.xp = mayor.me!.xp;
    const ma = admin.mark();
    admin.send({ t: 'admin', cmd: 'close' });
    await admin.waitFor('status', (s) => !s.open, { since: ma });
    await waitForLog(/World saved \(close/);
    for (const c of clients) c.close();
    await stopServer();
    v2Text = fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8');
    assert(JSON.parse(v2Text).version === 2, 'world.json is not version 2');
    await startServer(dataDir);

    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    await admin.waitFor('status');
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', undefined, { since: m0 });

    mayor = track(await Client.open(await login('mayor', PASS), 'mayor'));
    const wel = await mayor.waitFor('welcome');
    assert(wel.me.level === before.level && wel.me.xp === before.xp, `level/xp ${wel.me.level}/${wel.me.xp} != ${before.level}/${before.xp}`);
    assert(wel.me.talents.lumberjack === 1, 'talent lost');
    assert(wel.town?.name === TOWN && wel.town.members.length === 2 && wel.town.hallLevel === 2, `town ${JSON.stringify(wel.town)}`);
    const c = wel.buildings.find((b) => b.id === core.id);
    assert(c && c.level === 2 && c.maxHp === CORE_LEVELS[1].maxHp && c.town === wel.town.id, `core ${JSON.stringify(c)}`);
    assert(wel.me.coreId === core.id && wel.me.coreLevel === 2, 'self core fields wrong');
    assert(wel.buildings.some((b) => b.id === memberWall.id), 'member wall lost');

    const m1 = mayor.mark();
    mayor.send({ t: 'chestOpen', id: chest.id });
    const cont = await mayor.waitFor('container', (x) => x.id === chest.id, { since: m1 });
    assert(cont.slots.some((s) => s?.item === 'bandage'), 'chest contents lost');
    mayor.send({ t: 'chestClose' });

    const l = (await marketList(mayor)).find((x) => x.id === openListing.id);
    assert(l && l.status === 'open' && l.seller === 'mayor', 'open listing lost');

    member = track(await Client.open(await login('member', PASS), 'member'));
    const mw = await member.waitFor('welcome');
    assert(mw.town?.id === wel.town.id && mw.me.townId === wel.town.id, 'member town lost');
    return `level ${wel.me.level} xp ${wel.me.xp}, town ${wel.town.name}, core L${c.level}, chest + listing ${l.id}`;
  });

  // ---------------------------------------------------------------- Blood Moon

  await step('admin bloodMoon: banner, raiders at night, victory at dawn', async () => {
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'bloodMoon' });
    const banner = await mayor.waitFor('banner', (b) => b.kind === 'blood', { since: mark });
    await mayor.waitFor('snap', (s) => s.time.bloodMoon, { since: mark });
    admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    const wave = await waitForLog(/Blood Moon wave 1/, 5000);
    const snap = await mayor.waitFor('snap', (s) => s.monsters.some((m) => m.kind === 'brute'), { since: mark });
    const near = snap.monsters.filter((m) => (m.kind === 'brute' || m.kind === 'zombie') && Math.hypot(m.x - center(core).x, m.y - center(core).y) <= 24);
    assert(near.length >= 3, `only ${near.length} raiders near the core`);
    const coins0 = countItem(mayor.me!.inv, 'coin');
    const m2 = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const v = await mayor.waitFor('banner', (b) => b.kind === 'victory', { since: m2 });
    await mayor.waitMe((me) => countItem(me.inv, 'coin') === coins0 + 10 * 2, { since: m2 });
    await member.waitFor('banner', (b) => b.kind === 'victory', { since: 0 });
    return `"${banner.text}"; ${wave.replace(/^\[[^\]]*\]\s*/, '')}; ${near.length} raiders visible; "${v.text}" (${v.sub})`;
  });

  // ---------------------------------------------------------------- v1 fixture

  await step('a v1 world.json loads (level 1, no talents, old buildings work)', async () => {
    const v1Dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-v1-'));
    ctx.extraDirs.push(v1Dir);
    for (const f of ['accounts.json', 'config.json']) fs.copyFileSync(path.join(dataDir, f), path.join(v1Dir, f));
    const data = JSON.parse(v2Text) as Record<string, unknown> & {
      buildings: Record<string, unknown>[];
      players: Record<string, Record<string, unknown>>;
    };
    data.version = 1;
    for (const k of ['towns', 'market', 'boss', 'bloodMoon', 'lair']) delete data[k];
    data.buildings = data.buildings
      .filter((b) => V1_TYPES.has(b.type as BuildingType))
      .map(({ maxHp: _m, paid: _p, level: _l, slots: _s, ...rest }) => rest);
    for (const p of Object.values(data.players)) {
      delete p.level;
      delete p.xp;
      delete p.talents;
    }
    fs.writeFileSync(path.join(v1Dir, 'world.json'), JSON.stringify(data));

    for (const c of clients) c.close();
    await stopServer();
    await startServer(v1Dir);
    await waitForLog(/migrated from save format v1 to v2/);
    await waitForLog(/World saved \(migrated to v2/);
    const saved = JSON.parse(fs.readFileSync(path.join(v1Dir, 'world.json'), 'utf8')) as { version: number; lair?: unknown };
    assert(saved.version === 2 && saved.lair, 'migrated world.json was not re-saved as v2 with a lair');
    assert(fs.readdirSync(path.join(v1Dir, 'backups')).some((f) => f.startsWith('pre-v2-')), 'no pre-v2 copy of the old save');

    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', undefined, { since: m0 });

    const mayorV1 = track(await Client.open(await login('mayor', PASS), 'mayor'));
    const mw = await mayorV1.waitFor('welcome');
    assert(mw.me.level === 1 && mw.me.xp === 0 && mw.me.talentPoints === 0 && Object.keys(mw.me.talents).length === 0, 'v1 player not level 1 / no talents');
    assert(mw.me.coreId === null && mw.town === null, 'v1 player has a core or town');
    assert(mw.landmarks.some((l) => l.kind === 'boss_lair' && l.active), 'no active boss lair after migration');

    member = track(await Client.open(await login('member', PASS), 'member'));
    const wel = await member.waitFor('welcome');
    await member.waitFor('snap');
    const wall = wel.buildings.find((b) => b.id === memberWall.id);
    assert(wall && wall.maxHp === BUILDINGS.wall_wood.maxHp && wall.owner === 'member', `old wall ${JSON.stringify(wall)}`);
    if (distTo(member, wall) > BUILD_RANGE - 0.5) await walkNear(member, wall.x + 0.5, wall.y + 0.5, 3);
    const refund = Math.floor((BUILDINGS.wall_wood.cost.wood ?? 0) * DEMOLISH_REFUND);
    const w0 = countItem(member.me!.inv, 'wood');
    const mark = member.mark();
    member.send({ t: 'demolish', id: wall.id });
    await member.waitFor('buildingGone', (g) => g.id === wall.id, { since: mark });
    await member.waitMe((me) => countItem(me.inv, 'wood') === w0 + refund, { since: mark });
    return `${wel.buildings.length} v1 buildings loaded; old wall demolished for +${refund} wood`;
  });
}
