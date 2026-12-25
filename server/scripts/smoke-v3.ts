/**
 * Home + build-mode smoke steps (build mode 2026-12-18), called from smoke.ts with its server still running:
 * home cores on biome sites, the Talent Wheel (one spin, saved), story goals, building a wall ring with a door,
 * demolish refund, core storage and sleep, town rule (character level), talents, days 1–2 danger zone (hunted
 * alert), raiders hitting walls (raid alert) and a bow over the wall, wall repair, market, boss, a hidden
 * treasure, persistence across a restart, Blood Moon, and an old v2 world.json being replaced by a fresh world.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILDINGS,
  RACE_PERKS,
  DEMOLISH_REFUND,
  HOME_MIN_DISTANCE,
  HOME_STORAGE,
  HOTBAR_SIZE,
  INTERACT_RANGE,
  REPAIR_COST_FRACTION,
  REPAIR_RANGE,
  SAFE_RADIUS,
  STORY,
  MILESTONES,
  TALENT_ORDER,
  Terrain,
  TREASURE_OPEN_SEC,
  TREASURE_SEE_RANGE,
  XP_REWARDS,
  adjustedBuildCost,
  bloodMoonWave,
  canPlaceOnTile,
  countItem,
  houseApron,
  houseDist,
  insideClaim,
  repairCost,
  tierIndex,
  talentEffects,
  SURVIVAL_MAX,
  tileBlocked,
  type BuildingState,
  type BuildingType,
  type CollisionWorld,
  type Cost,
  type ItemId,
  type MarketListing,
  type S2C,
  type SelfState,
} from '../../shared/index';
import {
  ADMIN_PASSWORD,
  Client,
  assert,
  createAccount,
  enterHouse,
  leaveHouse,
  login,
  placeInside,
  planPath,
  selfEffects,
  sleep,
  startServer,
  step,
  stopServer,
  waitForLog,
  toHomeChest,
  walkNear,
  walkPath,
  walkToFurniture,
  type Msg,
} from './smoke-lib';
import { TOWN_MIN_LEVEL } from '../../shared/index';
import { BLOOD_MOON_COINS } from '../src/bloodmoon';

export interface HouseModeContext {
  dataDir: string;
  admin: Client;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
  /** Extra temp dirs to delete on success. */
  extraDirs: string[];
}

const PASS = 'pass1234';
const TOWN = 'Làng Gỗ';

function lastOf<K extends S2C['t']>(c: Client, t: K): Msg<K> | undefined {
  for (let i = c.msgs.length - 1; i >= 0; i--) if (c.msgs[i].t === t) return c.msgs[i] as Msg<K>;
  return undefined;
}

const eff = (me: SelfState) => selfEffects(me);

export async function houseMode(ctx: HouseModeContext): Promise<void> {
  const { dataDir, clients } = ctx;
  let admin = ctx.admin;
  const track = (c: Client) => {
    clients.push(c);
    return c;
  };

  let mayor!: Client;
  let member!: Client;
  let outsider!: Client;
  const houses = new Map<string, BuildingState>();
  let townId = '';
  let mayorChest = '';
  let openListing!: MarketListing;
  let df = 0;

  /** Admin gives `qty` of `item` to the player behind client `to` and waits until it shows up. */
  async function give(to: Client, name: string, item: ItemId, qty: number): Promise<void> {
    if (qty <= 0) return;
    const mark = to.mark();
    const before = countItem(to.me!.inv, item);
    admin.send({ t: 'admin', cmd: 'give', name, item, qty });
    await to.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  /** Gives whatever is missing for `cost`. */
  async function topUp(to: Client, name: string, cost: Cost): Promise<void> {
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) await give(to, name, item, qty - countItem(to.me!.inv, item));
  }

  async function adminCmd(cmd: Record<string, unknown>, toast: RegExp): Promise<void> {
    const mark = admin.mark();
    admin.send({ t: 'admin', ...cmd } as never);
    const t = await admin.waitFor('toast', (m) => toast.test(m.text) || m.level === 'error', { since: mark });
    assert(t.level !== 'error', `admin ${String(cmd.cmd)}: ${t.text}`);
  }

  async function expectError(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => m.level === 'error' && !/^(🤢|🦠)/.test(m.text), { since: mark });
    assert(re.test(t.text), `unexpected toast "${t.text}"`);
    return t.text;
  }

  async function ensureAlive(c: Client): Promise<void> {
    await c.waitFor('snap', undefined, { since: c.mark() });
    if (!c.me!.dead) return;
    const mark = c.mark();
    c.send({ t: 'respawn' });
    await c.waitFor('correct', undefined, { since: mark });
    await c.waitMe((me) => !me.dead, { since: mark });
  }

  async function marketList(c: Client): Promise<MarketListing[]> {
    const mark = c.mark();
    c.send({ t: 'market' });
    return (await c.waitFor('market', undefined, { since: mark })).listings;
  }

  /** The house of a client as it currently knows it. */
  function houseFor(c: Client): BuildingState {
    const id = c.me?.coreId;
    const b = id ? c.world?.buildings.get(id) : undefined;
    assert(b, `${c.label} has no house`);
    return b;
  }

  // ---------------------------------------------------------------- Day reset

  await step('v3: setTime day gives the dawn banner + night XP; setDay 1', async () => {
    df = lastOf(admin, 'welcome')!.dayFraction;
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const banner = await admin.waitFor('banner', (b) => b.text.startsWith('☀️ NGÀY'), { since: mark, timeout: 10_000 });
    const day = Number(banner.text.replace('☀️ NGÀY ', ''));
    assert(banner.kind === 'victory' && day >= 2, `dawn banner ${banner.kind} "${banner.text}"`);
    if (banner.sub) {
      const xp = XP_REWARDS.nightSurvived + XP_REWARDS.nightSurvivedPerDay * (day - 1);
      assert(banner.sub === `Bạn đã sống sót qua đêm ${day - 1} · +${xp} XP`, `dawn sub "${banner.sub}"`);
    }
    await adminCmd({ cmd: 'setDay', day: 1 }, /Đã đặt ngày 1/);
    await admin.waitFor('snap', (s) => s.time.day === 1 && s.time.t < df, { since: mark });
    return `"${banner.text}" / "${banner.sub ?? '(dead: no XP)'}"`;
  });

  // ---------------------------------------------------------------- Houses, Talent Wheel

  await step('3 new players: own home core on a biome site, spawn inside its claim, banner, Talent Wheel spun once', async () => {
    const made: Client[] = [];
    const notes: string[] = [];
    for (const name of ['mayor', 'member', 'outsider']) {
      const c = track(await Client.open(await createAccount(admin, name, PASS), name));
      const wel = await c.waitFor('welcome');
      const me = wel.me;
      assert(me.level === 1 && me.xp === 0 && me.goal === 0 && me.goalProgress === 0, `${name}: level/xp/goal wrong`);
      assert(me.wheel === null && Object.keys(me.talents).length === 0 && me.essence === 0, `${name}: new character has talents / a wheel result`);
      const h = wel.buildings.find((b) => b.id === me.coreId);
      assert(h && h.type === 'core' && h.owner === name && !!h.biome, `${name}: no home core ${JSON.stringify(h)}`);
      assert(insideClaim(h, wel.x, wel.y), `${name}: spawned outside the claim`);
      assert(wel.landmarks.some((l) => l.kind === 'boss_lair'), `${name}: landmarks`);
      assert(Array.isArray(wel.me.alerts) && wel.me.built === 1, `${name}: alerts ${JSON.stringify(wel.me.alerts)} built ${wel.me.built}`);
      assert(wel.cycleSeconds > 0, 'cycleSeconds');
      const e = selfEffects(me);
      assert(me.maxHp === e.maxHp && me.maxStamina === e.maxStamina && me.maxHunger === e.maxHunger, `${name}: effects not applied to max hp / stamina`);
      assert(me.maxHunger === SURVIVAL_MAX && me.hunger === me.maxHunger && me.hp === me.maxHp, `${name}: level 1 vitals ${me.hp}/${me.maxHp} ${me.hunger}/${me.maxHunger}`);
      const b1 = await c.waitFor('banner', (b) => b.text === '🏠 NHÀ CỦA BẠN');
      assert(b1.kind === 'info', `${name}: banner kind`);
      // A Survivor: no class, no rank; the Class Awakening (with the Talent Wheel) needs level 5 (smoke-classes.ts).
      assert(me.cls === null && me.line.length === 0 && me.rank === null && me.mastery.level === 0 && !me.awakenReady, `${name}: class state ${me.cls} ${me.rank}`);
      await expectError(c, () => c.send({ t: 'awaken', cls: 'warrior' }), /Cần cấp 5/);
      houses.set(name, h);
      notes.push(`${name} ${h.x},${h.y} ${h.biome}`);
      made.push(c);
    }
    [mayor, member, outsider] = made;
    return notes.join('; ');
  });

  await step('all houses are ≥ HOME_MIN_DISTANCE apart, on distinct sites with biomes', async () => {
    const cores = [...outsider.world!.buildings.values()].filter((b) => b.type === 'core');
    assert(cores.length >= 5, `only ${cores.length} houses (admin, tester, mayor, member, outsider)`);
    let min = Infinity;
    for (let i = 0; i < cores.length; i++) {
      assert(cores[i].biome, `house ${cores[i].id} has no biome`);
      for (let j = i + 1; j < cores.length; j++) min = Math.min(min, Math.hypot(cores[i].x - cores[j].x, cores[i].y - cores[j].y));
    }
    assert(min >= HOME_MIN_DISTANCE, `two houses only ${min.toFixed(1)} apart`);
    const biomes = new Set(cores.map((b) => b.biome));
    assert(biomes.size >= 2, `all ${cores.length} houses share one biome`);
    return `${cores.length} houses, min distance ${min.toFixed(1)}, biomes ${[...biomes].join('/')}`;
  });

  // ---------------------------------------------------------------- Story + house actions

  await step('story: wood goal progress and reward, then the stone goal', async () => {
    const xp0 = mayor.me!.xp;
    await give(mayor, 'mayor', 'wood', 5);
    await mayor.waitMe((me) => me.goal === 0 && me.goalProgress === 5);
    const m1 = mayor.mark();
    await give(mayor, 'mayor', 'wood', 10);
    const t1 = await mayor.waitFor('toast', (t) => t.text.startsWith(`🎯 Hoàn thành: ${STORY[0].title}`), { since: m1 });
    const me1 = await mayor.waitMe((me) => me.goal === 1, { since: m1 });
    // Round B: the scholar talent (maybe the wheel's innate talent) multiplies XP, rounded at random.
    const xpOk = (gain: number, base: number) => {
      const x = base * eff(me1).xpMult * (1 + RACE_PERKS.learner.v); // the bots are human
      return gain === Math.floor(x) || gain === Math.ceil(x);
    };
    assert(xpOk(me1.xp - xp0, STORY[0].reward.xp), `xp ${xp0} -> ${me1.xp}`);
    // Goal 2 (since 2026-12-17, when the axe became a free starter tool): have 10 stone.
    const m2 = mayor.mark();
    await give(mayor, 'mayor', 'stone', 10);
    const t2 = await mayor.waitFor('toast', (t) => t.text.startsWith(`🎯 Hoàn thành: ${STORY[1].title}`), { since: m2 });
    const me2 = await mayor.waitMe((me) => me.goal === 2, { since: m2 });
    assert(xpOk(me2.xp - me1.xp, STORY[1].reward.xp), `xp ${me1.xp} -> ${me2.xp}`);
    return `"${t1.text}" / "${t2.text}"`;
  });

  // Survival 2026-12-18: chapter 1 goals (campfire, charcoal, water filter, filtered water) come before the walls.
  await step('story chapter 1: build a workbench, place campfire, 2 charcoal, place water filter, 2 filtered water (blueprint + seeds reward)', async () => {
    const h = houseFor(mayor);
    // From the core: beside the apron first (inside the later wall ring).
    const offsets: [number, number][] = [[2, 2], [-2, 2], [1, 4], [-1, 4], [2, 4], [-2, 4], [0, 5], [3, 4], [-3, 4]];
    const used = new Set<string>();
    async function place(type: 'campfire'): Promise<string> {
      for (const [dx, dy] of offsets) {
        const x = h.x + dx, y = h.y + dy, k = `${x},${y}`;
        if (used.has(k)) continue;
        if (Math.floor(mayor.pos.x) === x && Math.floor(mayor.pos.y) === y) continue;
        const mark = mayor.mark();
        mayor.send({ t: 'place', type, x, y });
        const t = await mayor.waitFor('toast', () => true, { since: mark });
        used.add(k);
        if (t.level !== 'error') return `${type} @${dx},${dy}`;
      }
      throw new Error(`no free tile for ${type}`);
    }
    const goalIdx = (id: string) => STORY.findIndex((g) => g.id === id);
    assert(mayor.me!.goal === goalIdx('enterhouse'), `goal ${STORY[mayor.me!.goal]?.id}`);
    await enterHouse(mayor);
    await mayor.waitMe((me) => me.goal === goalIdx('workbench'));
    await topUp(mayor, 'mayor', BUILDINGS.workbench.cost);
    await sleep(150);
    const w = (await placeInside(mayor, 'workbench')).id;
    await mayor.waitMe((me) => me.goal === goalIdx('campfire'));
    await topUp(mayor, 'mayor', BUILDINGS.campfire.cost);
    await sleep(150);
    await leaveHouse(mayor);
    const a = await place('campfire');
    await mayor.waitMe((me) => me.goal === goalIdx('charcoal'));
    await give(mayor, 'mayor', 'charcoal', 2);
    await mayor.waitMe((me) => me.goal === goalIdx('filter'));
    await topUp(mayor, 'mayor', BUILDINGS.water_filter.cost);
    await sleep(150);
    const b = (await placeInside(mayor, 'water_filter', 'place')).id;
    await mayor.waitMe((me) => me.goal === goalIdx('cleanwater'));
    const mark = mayor.mark();
    await give(mayor, 'mayor', 'water_filtered', 2);
    const me = await mayor.waitMe((me) => me.goal === goalIdx('walls'), { since: mark });
    assert(me.blueprints.includes('farm_plot'), 'farm_plot blueprint not learned / given');
    await leaveHouse(mayor);
    return `${w}, ${a}, ${b}, now goal ${me.goal}`;
  });

  // ---------------------------------------------------------------- Build mode: walls, door, storage, sleep

  /** Tiles of mayor's wall ring (one tile around the house and its apron row) that got a wall or door. */
  const ring: { id: string; x: number; y: number; type: BuildingType }[] = [];
  /** The tile inside the ring the mayor stands on (the apron). */
  let inner = { x: 0, y: 0 };
  /** The mayor stands in the row between the house and the south wall. */
  const insideRing = (h: BuildingState) => Math.abs(Math.floor(mayor.pos.x) - h.x) <= 2 && Math.floor(mayor.pos.y) === h.y + 2;

  await step('build mode: the mayor walls the core in (8+ wood walls and a door; story walls + door), demolish refunds half', async () => {
    const h = houseFor(mayor);
    const cw = mayor.world!;
    // The north side first, from outside; then the rest from the apron (BUILD_RANGE does not reach over the house).
    {
      // not on the wall line itself: with trees around it the mayor would wall itself in
      const path = planPath(cw, mayor.pos.x, mayor.pos.y, (x, y) => y < h.y - 3 && y >= h.y - 5 && Math.abs(x - h.x) <= 1);
      assert(path, 'no way to the north side');
      await walkPath(mayor, path);
    }
    const tiles: { x: number; y: number }[] = [];
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 3) tiles.push({ x: h.x + dx, y: h.y + dy });
    inner = houseApron(h);
    const wallCost = adjustedBuildCost(BUILDINGS.wall_wood.cost, eff(mayor.me!));
    const doorCost = adjustedBuildCost(BUILDINGS.door_wood.cost, eff(mayor.me!));
    await give(mayor, 'mayor', 'wood', tiles.length * (wallCost.wood ?? 0) + (doorCost.wood ?? 0) + 20 - countItem(mayor.me!.inv, 'wood'));
    const goalIdx = (id: string) => STORY.findIndex((g) => g.id === id);
    let refused = 0;
    let doorAt = -1;
    for (const t of tiles) {
      if (t.y > h.y - 3 && !insideRing(h)) await walkNear(mayor, inner.x + 0.5, inner.y + 0.5, 0.1);
      if (!canPlaceOnTile(cw, t.x, t.y)) continue; // a tree, rock, water or a chapter-1 structure: blocks monsters anyway
      const type: BuildingType = doorAt < 0 && t.y === h.y + 3 && t.x === h.x ? 'door_wood' : 'wall_wood';
      const mark = mayor.mark();
      mayor.send({ t: 'build', type, x: t.x, y: t.y });
      const r = await Promise.race([
        mayor.waitFor('building', (m) => m.b.x === t.x && m.b.y === t.y && m.b.type === type, { since: mark }).then((m) => m.b),
        mayor.waitFor('toast', (m) => m.level === 'error', { since: mark }).then(() => null),
      ]);
      if (!r) {
        refused++;
        continue;
      }
      if (type === 'door_wood') doorAt = ring.length;
      ring.push({ id: r.id, x: t.x, y: t.y, type });
    }
    const walls = ring.filter((r) => r.type === 'wall_wood').length;
    assert(walls >= 8, `only ${walls} walls (${refused} refused)`);
    if (doorAt < 0) {
      // No free tile on the south side: put the door one tile further out.
      const t = tiles.map((x) => ({ x: x.x, y: x.y + 1 })).find((x) => canPlaceOnTile(cw, x.x, x.y) && x.y === h.y + 4);
      assert(t, 'no tile for a door');
      const mark = mayor.mark();
      mayor.send({ t: 'build', type: 'door_wood', x: t.x, y: t.y });
      await mayor.waitFor('building', (m) => m.b.x === t.x && m.b.y === t.y, { since: mark });
    }
    const me = await mayor.waitMe((m) => m.goal >= goalIdx('bow'));
    assert(me.built >= walls + 1, `SelfState.built ${me.built}`);
    // Demolish one extra wall (outside the ring) for half its cost back.
    const extra = tiles.map((x) => ({ x: x.x, y: x.y + 1 })).find((x) => x.y === h.y + 4 && canPlaceOnTile(cw, x.x, x.y));
    let demolish = 'no tile for the extra wall';
    if (extra) {
      const m0 = mayor.mark();
      mayor.send({ t: 'build', type: 'wall_wood', x: extra.x, y: extra.y });
      const b = (await mayor.waitFor('building', (m) => m.b.x === extra.x && m.b.y === extra.y, { since: m0 })).b;
      const wood0 = countItem(mayor.me!.inv, 'wood');
      await sleep(150);
      const w0 = countItem(mayor.me!.inv, 'wood');
      const m1 = mayor.mark();
      mayor.send({ t: 'demolish', id: b.id });
      await mayor.waitFor('buildingGone', (m) => m.id === b.id, { since: m1 });
      const back = Math.floor((wallCost.wood ?? 0) * DEMOLISH_REFUND);
      await mayor.waitMe((m) => countItem(m.inv, 'wood') === w0 + back, { since: m1 });
      demolish = `demolish +${back} wood (${wood0} → ${w0 + back})`;
    }
    // The core is never demolished.
    await expectError(mayor, () => mayor.send({ t: 'demolish', id: h.id }), /Không phá được/);
    return `${walls} walls + door, ${refused} refused; goal ${STORY[me.goal]?.id}; ${demolish}`;
  });

  await step('house: storage (HOME_STORAGE slots) at the home chest, owner opens / puts / takes; outsider denied; sleep at the bed', async () => {
    const chest = await toHomeChest(mayor);
    await give(mayor, 'mayor', 'stone', 5);
    await give(mayor, 'mayor', 'wood', 5);
    const m0 = mayor.mark();
    mayor.send({ t: 'chestOpen', id: chest });
    const c0 = await mayor.waitFor('container', (c) => c.id === chest, { since: m0 });
    assert(c0.slots.length === HOME_STORAGE, `storage ${c0.slots.length} slots`);
    const slot = mayor.me!.inv.findIndex((s) => s?.item === 'stone');
    assert(slot >= 0, 'mayor has no stone');
    const qty = mayor.me!.inv[slot]!.qty;
    const m1 = mayor.mark();
    mayor.send({ t: 'chestPut', id: chest, invSlot: slot });
    const c1 = await mayor.waitFor('container', (c) => c.id === chest && c.slots.some((s) => s?.item === 'stone' && s.qty === qty), { since: m1 });
    const at = c1.slots.findIndex((s) => s?.item === 'stone');
    const m2 = mayor.mark();
    mayor.send({ t: 'chestTake', id: chest, chestSlot: at });
    await mayor.waitMe((me) => countItem(me.inv, 'stone') === qty, { since: m2 });
    // Leave the wood in storage for the persistence check.
    const woodSlot = mayor.me!.inv.findIndex((s) => s?.item === 'wood');
    assert(woodSlot >= 0, 'mayor has no wood');
    const m3 = mayor.mark();
    mayor.send({ t: 'chestPut', id: chest, invSlot: woodSlot });
    await mayor.waitFor('container', (c) => c.id === chest && c.slots.some((s) => s?.item === 'wood'), { since: m3 });
    mayor.send({ t: 'chestClose' });
    const denied = await expectError(outsider, () => outsider.send({ t: 'chestOpen', id: chest }), /quyền/);
    await walkToFurniture(mayor, [...mayor.world!.buildings.values()].find((b) => b.type === 'bed')!);
    // By day a rested player is told "not sleepy" (the spot is fine), a tired one falls asleep.
    const m4 = mayor.mark();
    mayor.send({ t: 'sleep' });
    const t = await mayor.waitFor('toast', (x) => /chưa buồn ngủ|Bạn đi ngủ|quái ở gần/.test(x.text) || x.level === 'error', { since: m4 });
    assert(/chưa buồn ngủ|Bạn đi ngủ|quái ở gần/.test(t.text), `sleep at the bed refused: ${t.text}`);
    if (/Bạn đi ngủ/.test(t.text)) mayor.send({ t: 'wake' });
    mayorChest = chest;
    await leaveHouse(mayor);
    return `${c0.slots.length} slots; ${qty} stone in and out; outsider: "${denied}"; sleep: "${t.text}"`;
  });

  await step(`town needs character level ${TOWN_MIN_LEVEL}; town member may use the storage (range-checked)`, async () => {
    const err = await expectError(outsider, () => outsider.send({ t: 'townCreate', name: 'Ngoài Rìa' }), new RegExp(`cấp ${TOWN_MIN_LEVEL}`));
    if (mayor.me!.level < TOWN_MIN_LEVEL) await adminCmd({ cmd: 'setLevel', name: 'mayor', level: TOWN_MIN_LEVEL }, /lên cấp/);
    await mayor.waitMe((me) => me.level >= TOWN_MIN_LEVEL);
    const mark = mayor.mark();
    mayor.send({ t: 'townCreate', name: TOWN });
    const tm = await mayor.waitFor('town', (m) => m.town?.name === TOWN, { since: mark });
    townId = tm.town!.id;
    const mm = member.mark();
    mayor.send({ t: 'townInvite', name: 'member' });
    const inv = await member.waitFor('townInvite', (i) => i.name === TOWN, { since: mm });
    member.send({ t: 'townAccept', id: inv.id });
    await member.waitMe((me) => me.townId === townId, { since: mm });
    const far = await expectError(member, () => member.send({ t: 'chestOpen', id: mayorChest }), /gần rương/);
    return `"${err}"; ${TOWN} ${townId}; member far away: "${far}"`;
  });

  await step('talents: essence learns / raises vitality (max hp up); talentReset refunds and keeps the wheel tier', async () => {
    await adminCmd({ cmd: 'addEssence', name: 'mayor', n: 30 }, /tinh hoa/);
    await mayor.waitMe((me) => me.essence >= 30);
    const me0 = mayor.me!;
    const cur = me0.talents.vitality;
    if (cur && tierIndex(cur) >= tierIndex('A')) return `vitality ${cur} from the wheel: at the essence cap, skipped`;
    const mark = mayor.mark();
    mayor.send({ t: 'talent', id: 'vitality' });
    const me1 = await mayor.waitMe((me) => me.talents.vitality !== cur, { since: mark });
    assert(me1.maxHp === selfEffects(me1).maxHp && me1.maxHp > me0.maxHp && me1.essence < me0.essence, `maxHp ${me1.maxHp}, essence ${me1.essence}`);
    // talentReset needs 10 s out of combat: retry a few times if the mayor was just in a fight.
    let me2 = mayor.me!;
    for (let i = 0; ; i++) {
      const m2 = mayor.mark();
      mayor.send({ t: 'talentReset' });
      const ok = mayor.waitMe((me) => me.talents.vitality === me.talentBase.vitality, { since: m2 }).then((me) => ({ me }));
      const busy = mayor.waitFor('toast', (t) => t.level === 'error' && /giao chiến/.test(t.text), { since: m2 }).then((t) => ({ err: t.text }));
      ok.catch(() => {});
      busy.catch(() => {});
      const r = await Promise.race([ok, busy]);
      if ('me' in r) {
        me2 = r.me;
        break;
      }
      assert(i < 3, `talentReset: ${r.err}`);
      await sleep(4000);
    }
    assert(me2.essence === me0.essence && JSON.stringify(me2.talents) === JSON.stringify(me2.talentBase) && me2.wheel?.talent === me0.wheel?.talent, 'talentReset');
    assert(me2.maxHp === selfEffects(me2).maxHp, 'maxHp after reset');
    return `vitality ${cur ?? '-'} -> ${me1.talents.vitality}, maxHp ${me1.maxHp} -> ${me2.maxHp}, essence ${me0.essence}`;
  });

  // ---------------------------------------------------------------- Days 1–2

  await step('day 1: leaving home (SAFE_RADIUS) shows the hunted alert and sends a hunter; back home', async () => {
    const h = houseFor(member);
    const limit = SAFE_RADIUS + 1;
    const path = planPath(member.world!, member.pos.x, member.pos.y, (tx, ty) => houseDist(h, tx + 0.5, ty + 0.5) > limit);
    assert(path, 'no path out of the safe zone');
    const mark = member.mark();
    await walkPath(member, path);
    await member.waitMe((me) => me.alerts.includes('hunted'), { since: mark, timeout: 8000 });
    assert(!member.msgs.slice(mark).some((m) => m.t === 'banner' && m.text === '⚠ VÙNG Ổ QUÁI'), 'the old danger banner is back');
    const snap = await member.waitFor('snap', (s) => s.monsters.some((m) => Math.hypot(m.x - member.pos.x, m.y - member.pos.y) <= 16), {
      since: mark,
      timeout: 8000,
    });
    await walkNear(member, h.x + 0.5, h.y + 0.5, 2.5);
    await ensureAlive(member);
    const near = snap.monsters.filter((m) => Math.hypot(m.x - member.pos.x, m.y - member.pos.y) <= 16).map((m) => m.kind);
    return `hunted alert; hunters ${near.join(', ')}`;
  });

  // ---------------------------------------------------------------- Walls vs raiders

  /**
   * The mayor repairs wall `id` (walks next to it first). Raiders may still hit it, so the expected cost comes from the
   * last 'building' message before the repaired one (the socket keeps order): repairCost of the HP missing right then.
   */
  async function repairWall(id: string): Promise<string> {
    const b = mayor.world!.buildings.get(id);
    assert(b, `wall ${id} is gone`);
    if (Math.hypot(b.x + 0.5 - mayor.pos.x, b.y + 0.5 - mayor.pos.y) > REPAIR_RANGE) {
      const route = planPath(mayor.world!, mayor.pos.x, mayor.pos.y, (tx, ty) => Math.hypot(tx - b.x, ty - b.y) <= REPAIR_RANGE - 0.8);
      assert(route, 'no path next to the damaged wall');
      await walkPath(mayor, route);
    }
    await topUp(mayor, 'mayor', repairCost(BUILDINGS[b.type].cost, b.maxHp, b.maxHp, eff(mayor.me!), REPAIR_COST_FRACTION));
    await sleep(150);
    const inv0 = mayor.me!.inv;
    const m1 = mayor.mark();
    mayor.send({ t: 'buildRepair', id });
    const done = await mayor.waitFor('building', (m) => m.b.id === id && m.b.hp === m.b.maxHp, { since: m1 });
    let before: BuildingState | undefined;
    for (let i = mayor.msgs.indexOf(done) - 1; i >= 0 && !before; i--) {
      const x = mayor.msgs[i];
      if (x.t === 'building' && x.b.id === id) before = x.b;
    }
    assert(before && before.hp < before.maxHp, `wall ${id} was not damaged before the repair`);
    const cost = repairCost(BUILDINGS[before.type].cost, Math.ceil(before.maxHp - before.hp), before.maxHp, eff(mayor.me!), REPAIR_COST_FRACTION);
    await mayor.waitMe((x) => (Object.entries(cost) as [ItemId, number][]).every(([item, q]) => countItem(x.inv, item) === countItem(inv0, item) - q), { since: m1 });
    return `${before.type} ${id} ${before.hp}/${before.maxHp} repaired for ${JSON.stringify(cost)}`;
  }

  await step('night 2: dusk banner; a raider hits mayor\'s wall ring (raid alert); a bow shoots over the wall', async () => {
    await ensureAlive(mayor);
    const h = houseFor(mayor);
    const center = { x: h.x + 0.5, y: h.y + 0.5 };
    if (!insideRing(h)) {
      const route = planPath(mayor.world!, mayor.pos.x, mayor.pos.y, (tx, ty) => tx === inner.x && ty === inner.y);
      assert(route, 'mayor cannot get back inside the ring');
      await walkPath(mayor, route);
    }
    await adminCmd({ cmd: 'setDay', day: 2 }, /Đã đặt ngày 2/);
    const ids = new Set(ring.map((r) => r.id));
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    const dusk = await mayor.waitFor('banner', (b) => b.text === '🌙 Đêm thứ 2', { since: mark, timeout: 25_000 }); // banners are queued 3 s apart
    assert(dusk.sub?.includes('phá nhà'), `dusk sub "${dusk.sub}"`);
    const hitMsg = await mayor.waitFor('building', (m) => ids.has(m.b.id) && m.b.hp < m.b.maxHp, { since: mark, timeout: 75_000 });
    const me = await mayor.waitMe((x) => x.alerts.includes('raid'), { since: mark, timeout: 5000 });
    const raider = mayor.lastSnap!.monsters.find((m) => m.raid === h.id && Math.hypot(m.x - center.x, m.y - center.y) <= 8);
    let bow = 'no raider in sight';
    if (raider) {
      await give(mayor, 'mayor', 'eq_bow_t1', 1);
      await give(mayor, 'mayor', 'arrow', 5);
      let slot = mayor.me!.inv.findIndex((x) => x?.item === 'eq_bow_t1');
      if (slot >= HOTBAR_SIZE) {
        const m0 = mayor.mark();
        mayor.send({ t: 'swap', from: slot, to: 0 });
        await mayor.waitMe((x) => x.inv[0]?.item === 'eq_bow_t1', { since: m0 });
        slot = 0;
      }
      const m1 = mayor.mark();
      mayor.send({ t: 'select', slot });
      await mayor.waitMe((x) => x.sel === slot, { since: m1 });
      const arrows = countItem(mayor.me!.inv, 'arrow');
      const m2 = mayor.mark();
      mayor.send({ t: 'attack', a: Math.atan2(raider.y - mayor.pos.y, raider.x - mayor.pos.x) });
      await mayor.waitFor('fx', (f) => f.kind === 'arrow' && (f.dur ?? 0) > 0, { since: m2 });
      await mayor.waitMe((x) => countItem(x.inv, 'arrow') === arrows - 1, { since: m2 });
      bow = `arrow at ${raider.id}`;
    }
    // buildRepair while the raid goes on (a wood wall can fall to one raider before dawn, so repair now).
    const repaired = mayor.world!.buildings.has(hitMsg.b.id) ? await repairWall(hitMsg.b.id) : 'hit wall already fell';
    await sleep(3000);
    const gone = mayor.msgs.slice(mark).filter((m) => m.t === 'buildingGone' && ids.has(m.id)).length;
    if (gone) assert(mayor.me!.alerts.includes('wall_down') || mayor.msgs.slice(mark).some((m) => m.t === 'snap' && m.me.alerts.includes('wall_down')), 'a wall fell but no wall_down alert');
    return `"${dusk.sub}"; ${hitMsg.b.type} ${hitMsg.b.id} ${hitMsg.b.hp}/${hitMsg.b.maxHp}; alerts ${me.alerts.join(',')}; ${bow}; ${repaired}; ${gone} destroyed`;
  });

  await step('dawn of day 3: "🌲 Rừng đã mở"; walls left damaged can be repaired, a whole wall cannot', async () => {
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const open = await mayor.waitFor('banner', (b) => b.text === '🌲 Rừng đã mở', { since: mark, timeout: 12_000 });
    await ensureAlive(mayor);
    const h = houseFor(mayor);
    // Let the zombies burn in the sun before repairing.
    await mayor.waitFor('snap', (s) => !s.monsters.some((m) => m.kind === 'zombie' && Math.hypot(m.x - h.x, m.y - h.y) < 12), { since: mark, timeout: 20_000 });
    if (!insideRing(h)) {
      const route = planPath(mayor.world!, mayor.pos.x, mayor.pos.y, (tx, ty) => tx === inner.x && ty === inner.y);
      if (route) await walkPath(mayor, route);
    }
    const standing = ring.map((r) => mayor.world!.buildings.get(r.id)).filter((b): b is BuildingState => !!b);
    assert(standing.length, 'every ring wall fell');
    const hurt = standing.find((b) => b.hp < b.maxHp);
    const repaired = hurt ? await repairWall(hurt.id) : 'no wall left damaged';
    const whole = (hurt && mayor.world!.buildings.get(hurt.id)) || standing.find((b) => b.hp >= b.maxHp)!;
    if (Math.hypot(whole.x + 0.5 - mayor.pos.x, whole.y + 0.5 - mayor.pos.y) > REPAIR_RANGE) {
      const route = planPath(mayor.world!, mayor.pos.x, mayor.pos.y, (tx, ty) => Math.hypot(tx - whole.x, ty - whole.y) <= REPAIR_RANGE - 0.8);
      assert(route, 'no path next to a whole wall');
      await walkPath(mayor, route);
    }
    const full = await expectError(mayor, () => mayor.send({ t: 'buildRepair', id: whole.id }), /nguyên vẹn/);
    return `"${open.text}"; ${repaired}; "${full}"`;
  });

  // ---------------------------------------------------------------- Market, boss

  await step('market: post -> buy -> claim', async () => {
    await ensureAlive(mayor);
    await give(mayor, 'mayor', 'wood', 10);
    const w0 = countItem(mayor.me!.inv, 'wood');
    const om = outsider.mark();
    const mm = mayor.mark();
    mayor.send({ t: 'marketPost', give: { item: 'wood', qty: 5 }, want: { item: 'stone', qty: 3 } });
    await mayor.waitMe((me) => countItem(me.inv, 'wood') === w0 - 5, { since: mm });
    await outsider.waitFor('marketDirty', undefined, { since: om });
    await give(outsider, 'outsider', 'stone', 10);
    const listing = (await marketList(outsider)).find((l) => l.seller === 'mayor' && l.give.item === 'wood' && l.status === 'open');
    assert(listing, 'outsider does not see the listing');
    const ow = countItem(outsider.me!.inv, 'wood');
    const m1 = mayor.mark();
    const o1 = outsider.mark();
    outsider.send({ t: 'marketBuy', id: listing.id });
    await outsider.waitMe((me) => countItem(me.inv, 'wood') === ow + 5, { since: o1 });
    await mayor.waitFor('toast', (t) => /đã mua đơn/.test(t.text), { since: m1 });
    const ms = countItem(mayor.me!.inv, 'stone');
    const m2 = mayor.mark();
    mayor.send({ t: 'marketClaim', id: listing.id });
    await mayor.waitMe((me) => countItem(me.inv, 'stone') === ms + 3, { since: m2 });
    const m3 = mayor.mark();
    mayor.send({ t: 'marketPost', give: { item: 'wood', qty: 1 }, want: { item: 'stone', qty: 1 } });
    await mayor.waitFor('marketDirty', undefined, { since: m3 });
    const open = (await marketList(mayor)).find((x) => x.seller === 'mayor' && x.status === 'open' && x.give.qty === 1);
    assert(open, 'persistent listing missing');
    openListing = open;
    return `sold ${listing.id}; left ${open.id} open`;
  });

  await step('admin spawnBoss: landmark active + boss banner', async () => {
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'spawnBoss' });
    const lm = await mayor.waitFor('landmark', (l) => l.lm.kind === 'boss_lair' && l.lm.active, { since: mark });
    const banner = await mayor.waitFor('banner', (b) => b.kind === 'boss', { since: mark, timeout: 8000 });
    return `${lm.lm.name} at ${lm.lm.x},${lm.lm.y}; "${banner.text}"`;
  });

  // ---------------------------------------------------------------- Treasure

  await step('hidden treasure: only in snap within range; opening gives loot; then gone', async () => {
    await adminCmd({ cmd: 'save' }, /Đã lưu/);
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8')) as Record<string, unknown>;
    const chests = findTreasures(saved.treasures);
    assert(chests.length, 'world.json has no treasures');
    const c = outsider;
    type Target = { id: string; x: number; y: number; tier: string; path: { x: number; y: number }[] };
    // A level-1 character has only 50 hp (hpMax): lair guards and the boss kill it fast. Keep the chest and the
    // walk away from them (tiles near a landmark (lair, boss lair) count as water for the path search).
    const lw = c.world!;
    const lms = [...(lastOf(c, 'welcome')?.landmarks ?? []), ...c.msgs.flatMap((m) => (m.t === 'landmark' ? [m.lm] : []))];
    const nearLandmark = (x: number, y: number) => lms.some((l) => Math.hypot(l.x - x, l.y - y) < 16);
    const safe: CollisionWorld = {
      w: lw.w,
      h: lw.h,
      terrainAt: (x, y) => (nearLandmark(x, y) ? Terrain.Water : lw.terrainAt(x, y)),
      nodeAt: (x, y) => lw.nodeAt(x, y),
      buildingAt: (x, y) => lw.buildingAt(x, y),
    };
    // Wolves roam every biome now (ecology) and the atlas map has places the path search does not know (ruins before
    // they are discovered): level the outsider up so a wolf does not kill it in two bites, and when the server corrects
    // the walk, try the next chest. Up to 4 tries.
    await adminCmd({ cmd: 'setLevel', name: 'outsider', level: 12 }, /lên cấp 12/);
    let target: Target | null = null;
    let seenCount = -1;
    const deaths: string[] = [];
    const skipped = new Set<string>();
    const stuck: string[] = [];
    for (let attempt = 0; attempt < 4 && seenCount < 0; attempt++) {
      await ensureAlive(c);
      // The nearest chest the outsider can walk to.
      let best: Target | null = null;
      const candidates = chests.filter((t) => !nearLandmark(t.x, t.y) && !skipped.has(t.id));
      for (const t of candidates.sort((a, b) => Math.hypot(a.x - c.pos.x, a.y - c.pos.y) - Math.hypot(b.x - c.pos.x, b.y - c.pos.y)).slice(0, 6)) {
        const p = planPath(safe, c.pos.x, c.pos.y, (tx, ty) => Math.hypot(tx - t.x, ty - t.y) <= INTERACT_RANGE - 0.6);
        if (p && (!best || p.length < best.path.length)) best = { ...t, path: p };
      }
      assert(best, 'no reachable treasure');
      const t = best;
      target = t;
      // Round B: the treasure_sense talent (maybe the wheel's innate talent) adds to the sight range.
      const cEff = talentEffects(c.me!.talents, c.me!.level);
      const far = Math.hypot(t.x + 0.5 - c.pos.x, t.y + 0.5 - c.pos.y) > TREASURE_SEE_RANGE + cEff.treasureRange + 0.5;
      if (far && attempt === 0) {
        const s = await c.waitFor('snap', undefined, { since: c.mark() });
        assert(!(s.treasures ?? []).some((x) => x.id === t.id), 'treasure visible from far away');
      }
      try {
        await walkPath(c, t.path);
        const seen = await c.waitFor('snap', (s) => (s.treasures ?? []).some((x) => x.id === t.id), { since: c.mark() });
        seenCount = seen.treasures!.length;
      } catch (err) {
        await c.waitFor('snap', undefined, { since: c.mark(), timeout: 8000 });
        if (!c.me!.dead) {
          const d = Math.hypot(t.x + 0.5 - c.pos.x, t.y + 0.5 - c.pos.y).toFixed(2);
          const vis = (lastOf(c, 'snap')?.treasures ?? []).map((x) => x.id).join(',') || 'none';
          stuck.push(`${(err as Error).message} (chest ${t.id} at ${t.x},${t.y}, me at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)}, dist ${d}, visible: ${vis}, sense +${cEff.treasureRange})`);
          skipped.add(t.id);
          continue;
        }
        // What was around at death, for the failure message.
        const around = (lastOf(c, 'snap')?.monsters ?? []).filter((m) => Math.hypot(m.x - c.pos.x, m.y - c.pos.y) <= 6);
        deaths.push(around.map((m) => m.kind).join('+') || 'nothing near');
      }
    }
    assert(target && seenCount >= 0, `no treasure reached in 4 tries (deaths around: ${deaths.join('; ') || '-'}; walks: ${stuck.join(' | ') || '-'})`);
    const inv0 = c.me!.inv.map((s) => (s ? { ...s } : null));
    let opened = false;
    for (let attempt = 0; attempt < 3 && !opened; attempt++) {
      const mark = c.mark();
      c.send({ t: 'treasureOpen', id: target.id });
      const start = await c.waitFor('opening', (o) => o.id === target.id, { since: mark });
      // Round B: the quick_hands talent (maybe the wheel's innate talent) shortens the opening.
      const want = Math.round(TREASURE_OPEN_SEC * talentEffects(c.me!.talents, c.me!.level).treasureOpenMult * 100) / 100;
      assert(Math.abs(start.dur - want) < 1e-6, `opening dur ${start.dur}, want ${want}`);
      const end = await c.waitFor('opening', (o) => o.id === target.id && o.dur === 0, { since: mark, timeout: 8000 });
      opened = !c.msgs.slice(mark, c.msgs.indexOf(end)).some((m) => m.t === 'toast' && m.level === 'error');
      if (!opened) await ensureAlive(c);
    }
    assert(opened, 'opening was cancelled 3 times');
    const me = await c.waitMe((me) => me.inv.some((s, i) => (s?.qty ?? 0) !== (inv0[i]?.qty ?? 0) || s?.item !== inv0[i]?.item));
    await sleep(300);
    const after = await c.waitFor('snap', undefined, { since: c.mark() });
    assert(!(after.treasures ?? []).some((t) => t.id === target.id), 'treasure still visible after opening');
    const gained = me.inv.filter(Boolean).length;
    return `${target.tier} ${target.id} at ${target.x},${target.y} (seen ${seenCount}); inventory stacks now ${gained}`;
  });

  // ---------------------------------------------------------------- Persistence

  const before = { level: 0, xp: 0, goal: 0, wheel: JSON.stringify(mayor.me!.wheel), essence: mayor.me!.essence };
  let mayorHouse!: BuildingState;
  let walls = 0;
  let saveVersion = 0;
  await step('close + restart: level, goal, wheel, essence, core, walls, storage, town, listing persisted', async () => {
    before.level = mayor.me!.level;
    before.xp = mayor.me!.xp;
    before.goal = mayor.me!.goal;
    before.essence = mayor.me!.essence;
    mayorHouse = houseFor(mayor);
    walls = [...mayor.world!.buildings.values()].filter((b) => b.owner === 'mayor' && b.type !== 'core').length;
    const ma = admin.mark();
    admin.send({ t: 'admin', cmd: 'close' });
    await admin.waitFor('status', (s) => !s.open, { since: ma });
    await waitForLog(/World saved \(close/);
    for (const c of clients) c.close();
    await stopServer();
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8')) as { version: number };
    assert(saved.version >= 3, `world.json version ${saved.version}`);
    saveVersion = saved.version;
    await startServer(dataDir);

    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    await admin.waitFor('status');
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', undefined, { since: m0 });

    mayor = track(await Client.open(await login('mayor', PASS), 'mayor'));
    const wel = await mayor.waitFor('welcome');
    assert(wel.me.level === before.level && wel.me.xp === before.xp && wel.me.goal === before.goal, 'level / xp / goal lost');
    assert(JSON.stringify(wel.me.wheel) === before.wheel && wel.me.essence === before.essence, `wheel / essence lost ${JSON.stringify(wel.me.wheel)} ${wel.me.essence}`);
    const h = wel.buildings.find((b) => b.id === mayorHouse.id);
    assert(
      h && h.x === mayorHouse.x && h.y === mayorHouse.y && h.biome === mayorHouse.biome && h.town === townId,
      `house ${JSON.stringify(h)}`,
    );
    assert(wel.me.coreId === h.id && wel.town?.name === TOWN, 'self house / town wrong');
    assert(!mayor.msgs.some((m) => m.t === 'banner' && m.text === '🏠 NHÀ CỦA BẠN'), 'got a new-house banner after the restart');
    const walls2 = wel.buildings.filter((b) => b.owner === 'mayor' && b.type !== 'core').length;
    assert(walls2 === walls, `mayor's buildings ${walls} -> ${walls2}`);
    const m1 = mayor.mark();
    const chest = await toHomeChest(mayor);
    mayor.send({ t: 'chestOpen', id: chest });
    const cont = await mayor.waitFor('container', (x) => x.id === chest, { since: m1 });
    assert(cont.slots.some((s) => s?.item === 'wood'), 'storage contents lost');
    mayor.send({ t: 'chestClose' });
    await leaveHouse(mayor);
    const l = (await marketList(mayor)).find((x) => x.id === openListing.id);
    assert(l && l.status === 'open', 'open listing lost');
    member = track(await Client.open(await login('member', PASS), 'member'));
    const mw = await member.waitFor('welcome');
    assert(mw.me.townId === townId, 'member town lost');
    return `level ${wel.me.level}, goal ${wel.me.goal}, wheel ${wel.me.wheel?.talent} ${wel.me.wheel?.tier}, core ${h.biome}, ${walls} buildings`;
  });

  // ---------------------------------------------------------------- Blood Moon

  await step('admin bloodMoon: banner, raiders around the core, reward at dawn (each survivor)', async () => {
    await ensureAlive(mayor);
    await ensureAlive(member); // a level-1 member may have died in an earlier night; only the living are rewarded
    const h = houseFor(mayor);
    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'bloodMoon' });
    const banner = await mayor.waitFor('banner', (b) => b.kind === 'blood', { since: mark, timeout: 8000 });
    await mayor.waitFor('snap', (s) => s.time.bloodMoon, { since: mark });
    admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    const wave = await waitForLog(/Blood Moon wave 1/, 5000);
    const snap = await mayor.waitFor(
      'snap',
      (s) => s.monsters.filter((m) => m.kind === 'zombie' && Math.hypot(m.x - h.x, m.y - h.y) <= 30).length >= bloodMoonWave(s.time.day).zombie,
      { since: mark, timeout: 8000 },
    );
    const near = snap.monsters.filter((m) => Math.hypot(m.x - h.x, m.y - h.y) <= 30).length;
    const coins0 = countItem(mayor.me!.inv, 'coin');
    const goal0 = mayor.me!.goal;
    const level0 = mayor.me!.level;
    const m2 = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const v = await mayor.waitFor('banner', (b) => b.kind === 'victory' && b.text.startsWith('Đã sống sót qua Đêm trăng máu'), { since: m2, timeout: 15_000 });
    const me = await mayor.waitMe((me) => countItem(me.inv, 'coin') > coins0, { since: m2 });
    let storyCoins = 0;
    for (let g = goal0; g < me.goal; g++) storyCoins += STORY[g].reward.coin ?? 0;
    for (const ms of MILESTONES) if (ms.level > level0 && ms.level <= me.level) storyCoins += ms.reward.coins ?? 0; // level milestones
    const got = countItem(me.inv, 'coin') - coins0 - storyCoins;
    assert(got === BLOOD_MOON_COINS, `blood moon coins +${got}, want ${BLOOD_MOON_COINS}`);
    await member.waitFor('banner', (b) => b.text.startsWith('Đã sống sót qua Đêm trăng máu'), { since: 0, timeout: 10_000 });
    return `"${banner.text}"; ${wave.replace(/^\[[^\]]*\]\s*/, '')}; ${near} raiders; "${v.sub}"`;
  });

  // ---------------------------------------------------------------- Old world file

  await step('a world.json too old to migrate (v6) is backed up and replaced by a fresh world (accounts kept)', async () => {
    const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-v2-'));
    ctx.extraDirs.push(oldDir);
    for (const f of ['accounts.json', 'config.json']) fs.copyFileSync(path.join(dataDir, f), path.join(oldDir, f));
    const v3 = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8')) as Record<string, unknown>;
    const old = { ...v3, version: 6, w: 128, h: 128, terrain: '0'.repeat(128 * 128), nodes: [], buildings: [], regrow: [] };
    const oldText = JSON.stringify(old);
    fs.writeFileSync(path.join(oldDir, 'world.json'), oldText);

    for (const c of clients) c.close();
    await stopServer();
    await startServer(oldDir);
    await waitForLog(new RegExp(`old save format v6`));
    await waitForLog(new RegExp(`World saved \\(new world \\(replaced v6\\)`));
    const backups = fs.readdirSync(path.join(oldDir, 'backups')).filter((f) => f.startsWith(`pre-v${saveVersion}-`));
    assert(backups.length === 1, `no pre-v${saveVersion} backup of the old world`);
    assert(fs.readFileSync(path.join(oldDir, 'backups', backups[0]), 'utf8') === oldText, 'backup differs from the old file');
    const fresh = JSON.parse(fs.readFileSync(path.join(oldDir, 'world.json'), 'utf8')) as { version: number; w: number; players: object };
    assert(fresh.version === saveVersion && fresh.w === (v3 as { w: number }).w && Object.keys(fresh.players).length === 0, 'new world.json is not a fresh world');

    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', undefined, { since: m0 });
    const m = track(await Client.open(await login('mayor', PASS), 'mayor'));
    const wel = await m.waitFor('welcome');
    assert(wel.me.level === 1 && wel.me.xp === 0 && wel.me.goal === 0 && wel.town === null, 'player data survived the reset');
    assert(wel.me.coreId && wel.buildings.some((b) => b.id === wel.me.coreId), 'no new house in the fresh world');
    return `${backups[0]}; fresh ${fresh.w}x${fresh.w}; mayor starts over with a new house`;
  });
}

/** Treasure entries in the saved `treasures` part, whatever its exact shape. */
function findTreasures(raw: unknown, depth = 0): { id: string; x: number; y: number; tier: string }[] {
  if (!raw || typeof raw !== 'object' || depth > 3) return [];
  if (Array.isArray(raw)) {
    const out: { id: string; x: number; y: number; tier: string }[] = [];
    for (const e of raw) {
      const t = e as { id?: unknown; x?: unknown; y?: unknown; tier?: unknown };
      if (t && typeof t.id === 'string' && /^t\d+$/.test(t.id) && typeof t.x === 'number' && typeof t.y === 'number' && typeof t.tier === 'string') {
        out.push({ id: t.id, x: t.x, y: t.y, tier: t.tier });
      } else out.push(...findTreasures(e, depth + 1));
    }
    return out;
  }
  return Object.values(raw as Record<string, unknown>).flatMap((v) => findTreasures(v, depth + 1));
}
