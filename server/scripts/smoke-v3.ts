/**
 * House-mode (v3) smoke steps, called from smoke.ts with its server still running:
 * houses on biome sites, the Talent Wheel (one spin, saved), story goals, house upgrade / reinforce / repair / storage,
 * build refused, town rule, talents, days 1–2 danger zone, fences vs zombies (armor = day per hit,
 * broken banner), market, boss, a hidden treasure, persistence across a restart, Blood Moon, and an old
 * v2 world.json being backed up and replaced by a fresh v3 world.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILDINGS,
  CORE_LEVELS,
  HIT_RANGE,
  HOME_MIN_DISTANCE,
  HOTBAR_SIZE,
  LEAVE_SEC,
  PLAYER_RADIUS,
  RAID_HITS_BEFORE_LEAVE,
  INTERACT_RANGE,
  STORY,
  TALENT_ORDER,
  Terrain,
  TREASURE_OPEN_SEC,
  TREASURE_SEE_RANGE,
  XP_REWARDS,
  adjustedHouseCost,
  bloodMoonWave,
  circleBlocked,
  fenceRadius,
  houseHitDamage,
  nightRaiders,
  countItem,
  houseDist,
  houseMaxArmor,
  tierIndex,
  insideFence,
  reinforceCost,
  repairWoodFor,
  safeRadius,
  talentEffects,
  vitalMax,
  tileBlocked,
  type BuildingState,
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
  login,
  planPath,
  selfEffects,
  sleep,
  startServer,
  step,
  stopServer,
  waitForLog,
  walkNear,
  walkPath,
  type Msg,
} from './smoke-lib';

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

const houseOf = (b: BuildingState) => ({ x: b.x, y: b.y, level: b.level ?? 1 });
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

  await step('3 new players: own house on a biome site, spawn inside the fence, banner, Talent Wheel spun once', async () => {
    const made: Client[] = [];
    const notes: string[] = [];
    for (const name of ['mayor', 'member', 'outsider']) {
      const c = track(await Client.open(await createAccount(admin, name, PASS), name));
      const wel = await c.waitFor('welcome');
      const me = wel.me;
      assert(me.level === 1 && me.xp === 0 && me.goal === 0 && me.goalProgress === 0, `${name}: level/xp/goal wrong`);
      assert(me.wheel === null && Object.keys(me.talents).length === 0 && me.essence === 0, `${name}: new character has talents / a wheel result`);
      const h = wel.buildings.find((b) => b.id === me.coreId);
      assert(h && h.type === 'core' && h.owner === name && h.level === 1, `${name}: no house`);
      assert(h.hp === houseMaxArmor(1, 0) && h.maxHp === houseMaxArmor(1, 0) && h.reinforce === 0 && !!h.biome, `${name}: house ${JSON.stringify(h)}`);
      assert(insideFence(houseOf(h), wel.x, wel.y), `${name}: spawned outside the fence`);
      assert(wel.landmarks.some((l) => l.kind === 'boss_lair') && wel.landmarks.some((l) => l.kind === 'nest' && l.active), `${name}: landmarks`);
      assert(wel.cycleSeconds > 0, 'cycleSeconds');
      const e = selfEffects(me);
      assert(me.maxHp === e.maxHp && me.maxStamina === e.maxStamina && me.maxHunger === e.maxHunger, `${name}: effects not applied to max hp / stamina`);
      assert(me.maxHunger === vitalMax(1) && me.hunger === me.maxHunger && me.hp === me.maxHp, `${name}: level 1 vitals ${me.hp}/${me.maxHp} ${me.hunger}/${me.maxHunger}`);
      const b1 = await c.waitFor('banner', (b) => b.text === '🏠 NHÀ CỦA BẠN');
      assert(b1.kind === 'info', `${name}: banner kind`);
      // The Talent Wheel: one spin; the result arrives after the server saved; a second spin is refused.
      const wm = c.mark();
      c.send({ t: 'wheelSpin' });
      const w = await c.waitFor('wheel', undefined, { since: wm, timeout: 8000 });
      assert(TALENT_ORDER.includes(w.talent), `${name}: wheel talent ${w.talent}`);
      const me2 = await c.waitMe((m) => m.wheel?.talent === w.talent, { since: wm });
      assert(me2.wheel!.tier === w.tier && !me2.wheelSeen && me2.talents[w.talent] === w.tier && me2.talentBase[w.talent] === w.tier, `${name}: wheel state ${JSON.stringify(me2.wheel)}`);
      assert(me2.maxHp === selfEffects(me2).maxHp && me2.maxStamina === selfEffects(me2).maxStamina, `${name}: wheel talent effect`);
      await expectError(c, () => c.send({ t: 'wheelSpin' }), /đã quay/);
      const sm = c.mark();
      c.send({ t: 'wheelSeen' });
      await c.waitMe((m) => m.wheelSeen, { since: sm });
      houses.set(name, h);
      notes.push(`${name} ${h.x},${h.y} ${h.biome} ${w.talent} ${w.tier}`);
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
      const x = base * eff(me1).xpMult;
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

  // Survival 2026-12-18: chapter 1 goals (campfire, charcoal, water filter, filtered water) come before house2.
  await step('story chapter 1: place campfire, 2 charcoal, place water filter, 2 filtered water (blueprint + seeds reward)', async () => {
    const h = houseFor(mayor);
    const offsets: [number, number][] = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 1], [-2, -1], [1, 2], [-1, -2]];
    const used = new Set<string>();
    async function place(type: 'campfire' | 'water_filter'): Promise<string> {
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
    await topUp(mayor, 'mayor', BUILDINGS.campfire.cost);
    await sleep(150);
    const a = await place('campfire');
    await mayor.waitMe((me) => me.goal === goalIdx('charcoal'));
    await give(mayor, 'mayor', 'charcoal', 2);
    await mayor.waitMe((me) => me.goal === goalIdx('filter'));
    await topUp(mayor, 'mayor', BUILDINGS.water_filter.cost);
    await sleep(150);
    const b = await place('water_filter');
    await mayor.waitMe((me) => me.goal === goalIdx('cleanwater'));
    const mark = mayor.mark();
    await give(mayor, 'mayor', 'water_filtered', 2);
    const me = await mayor.waitMe((me) => me.goal === goalIdx('house2'), { since: mark });
    assert(me.blueprints.includes('farm_plot'), 'farm_plot blueprint not learned / given');
    return `${a}, ${b}, now goal ${me.goal}`;
  });

  await step('build and demolish are refused in house mode', async () => {
    const h = houseFor(mayor);
    const a = await expectError(mayor, () => mayor.send({ t: 'build', type: 'wall_wood', x: h.x + 2, y: h.y }), /Không cần xây nữa/);
    await expectError(mayor, () => mayor.send({ t: 'demolish', id: h.id }), /.+/);
    return a;
  });

  await step('house upgrade: exact cost, armor refilled, chat, XP, story house2 + coins', async () => {
    const h = houseFor(mayor);
    const G = STORY.findIndex((g) => g.id === 'house2');
    const cost = adjustedHouseCost(CORE_LEVELS[1].upgradeCost, eff(mayor.me!));
    // With a carpenter talent from the wheel the story wood / stone may already pay the (halved) cost: skip the refusal check then.
    const affordable = (Object.entries(cost) as [ItemId, number][]).every(([item, qty]) => countItem(mayor.me!.inv, item) >= qty);
    const err = affordable ? '(already affordable: refusal not checked)' : await expectError(mayor, () => mayor.send({ t: 'coreUpgrade' }), /Thiếu nguyên liệu: cần/);
    await topUp(mayor, 'mayor', cost);
    await sleep(150);
    const inv0 = mayor.me!.inv;
    const coins0 = countItem(inv0, 'coin');
    const mark = mayor.mark();
    mayor.send({ t: 'coreUpgrade' });
    const bm = await mayor.waitFor('building', (m) => m.b.id === h.id && m.b.level === 2, { since: mark });
    assert(bm.b.maxHp === houseMaxArmor(2, 0) && bm.b.hp === bm.b.maxHp, `armor ${bm.b.hp}/${bm.b.maxHp}`);
    const chat = await mayor.waitFor('chat', (c) => !!c.system && c.text === `mayor đã nâng nhà lên cấp 2: ${CORE_LEVELS[1].name}`, { since: mark });
    await mayor.waitFor('toast', (t) => t.text.startsWith(`🎯 Hoàn thành: ${STORY[G].title}`), { since: mark });
    const me = await mayor.waitMe((me) => me.coreLevel === 2 && me.goal === G + 1, { since: mark });
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) {
      assert(countItem(me.inv, item) === countItem(inv0, item) - qty, `${item}: paid ${countItem(inv0, item) - countItem(me.inv, item)}, cost ${qty}`);
    }
    assert(countItem(me.inv, 'coin') === coins0 + (STORY[G].reward.coin ?? 0), 'story coins missing');
    // Level-up banners are rate-limited (one every 3 s), so the one for this level may have come before the mark.
    const lv = await mayor.waitFor('banner', (b) => b.kind === 'level' && /^Lên cấp \d+!$/.test(b.text), { since: 0, timeout: 10_000 });
    assert(lv.sub?.includes('tinh hoa'), `level-up sub "${lv.sub}"`);
    return `"${err}" -> L2; "${chat.text}"`;
  });

  await step('reinforce: stone cost, +3 max and current armor', async () => {
    const h = houseFor(mayor);
    const cost = adjustedHouseCost(reinforceCost(0), eff(mayor.me!));
    await topUp(mayor, 'mayor', cost);
    await sleep(150);
    const stone0 = countItem(mayor.me!.inv, 'stone');
    const mark = mayor.mark();
    mayor.send({ t: 'coreReinforce' });
    const bm = await mayor.waitFor('building', (m) => m.b.id === h.id && m.b.reinforce === 1, { since: mark });
    assert(bm.b.maxHp === houseMaxArmor(2, 1) && bm.b.hp === bm.b.maxHp, `armor ${bm.b.hp}/${bm.b.maxHp}`);
    const me = await mayor.waitMe(() => true, { since: mayor.msgs.indexOf(bm) + 1 });
    assert(countItem(me.inv, 'stone') === stone0 - (cost.stone ?? 0), 'stone cost wrong');
    return `armor ${bm.b.maxHp}`;
  });

  await step('house storage: owner opens / puts / takes; outsider denied', async () => {
    const h = houseFor(mayor);
    await give(mayor, 'mayor', 'stone', 5);
    await give(mayor, 'mayor', 'wood', 5);
    const m0 = mayor.mark();
    mayor.send({ t: 'chestOpen', id: h.id });
    const c0 = await mayor.waitFor('container', (c) => c.id === h.id, { since: m0 });
    assert(c0.slots.length === CORE_LEVELS[1].storage, `storage ${c0.slots.length} slots`);
    const slot = mayor.me!.inv.findIndex((s) => s?.item === 'stone');
    assert(slot >= 0, 'mayor has no stone');
    const qty = mayor.me!.inv[slot]!.qty;
    const m1 = mayor.mark();
    mayor.send({ t: 'chestPut', id: h.id, invSlot: slot });
    const c1 = await mayor.waitFor('container', (c) => c.id === h.id && c.slots.some((s) => s?.item === 'stone' && s.qty === qty), { since: m1 });
    const at = c1.slots.findIndex((s) => s?.item === 'stone');
    const m2 = mayor.mark();
    mayor.send({ t: 'chestTake', id: h.id, chestSlot: at });
    await mayor.waitMe((me) => countItem(me.inv, 'stone') === qty, { since: m2 });
    // Leave the wood in storage for the persistence check.
    const woodSlot = mayor.me!.inv.findIndex((s) => s?.item === 'wood');
    assert(woodSlot >= 0, 'mayor has no wood');
    const m3 = mayor.mark();
    mayor.send({ t: 'chestPut', id: h.id, invSlot: woodSlot });
    await mayor.waitFor('container', (c) => c.id === h.id && c.slots.some((s) => s?.item === 'wood'), { since: m3 });
    mayor.send({ t: 'chestClose' });
    const denied = await expectError(outsider, () => outsider.send({ t: 'chestOpen', id: h.id }), /quyền/);
    return `${c0.slots.length} slots; ${qty} stone in and out; outsider: "${denied}"`;
  });

  await step('town needs a level-2 house; town member may use the storage (range-checked)', async () => {
    const err = await expectError(outsider, () => outsider.send({ t: 'townCreate', name: 'Ngoài Rìa' }), /Cần nhà cấp 2/);
    const mark = mayor.mark();
    mayor.send({ t: 'townCreate', name: TOWN });
    const tm = await mayor.waitFor('town', (m) => m.town?.name === TOWN, { since: mark });
    townId = tm.town!.id;
    const mm = member.mark();
    mayor.send({ t: 'townInvite', name: 'member' });
    const inv = await member.waitFor('townInvite', (i) => i.name === TOWN, { since: mm });
    member.send({ t: 'townAccept', id: inv.id });
    await member.waitMe((me) => me.townId === townId && me.coreLevel === 2, { since: mm });
    const far = await expectError(member, () => member.send({ t: 'chestOpen', id: houseFor(mayor).id }), /gần nhà/);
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

  await step('day 1: leaving home shows "⚠ VÙNG Ổ QUÁI" and sends a hunter; back home', async () => {
    const h = houseFor(member);
    const limit = safeRadius(h.level ?? 1) + 1;
    const path = planPath(member.world!, member.pos.x, member.pos.y, (tx, ty) => houseDist(houseOf(h), tx + 0.5, ty + 0.5) > limit);
    assert(path, 'no path out of the safe zone');
    const mark = member.mark();
    await walkPath(member, path);
    const banner = await member.waitFor('banner', (b) => b.text === '⚠ VÙNG Ổ QUÁI', { since: mark, timeout: 8000 });
    assert(banner.kind === 'blood', 'danger banner kind');
    const snap = await member.waitFor('snap', (s) => s.monsters.some((m) => Math.hypot(m.x - member.pos.x, m.y - member.pos.y) <= 16), {
      since: mark,
      timeout: 8000,
    });
    await walkNear(member, h.x + 0.5, h.y + 0.5, 2.5);
    await ensureAlive(member);
    const near = snap.monsters.filter((m) => Math.hypot(m.x - member.pos.x, m.y - member.pos.y) <= 16).map((m) => m.kind);
    return `"${banner.sub}"; hunters ${near.join(', ')}`;
  });

  // ---------------------------------------------------------------- Fence vs zombies

  await step('night 2: dusk banner; zombies hit the fence for 2 armor each; broken banner at 0', async () => {
    await adminCmd({ cmd: 'setDay', day: 2 }, /Đã đặt ngày 2/);
    const h = houseFor(outsider);
    const mark = outsider.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    const dusk = await outsider.waitFor('banner', (b) => b.text === '🌙 Đêm thứ 2', { since: mark, timeout: 8000 });
    assert(dusk.sub?.includes('−2 giáp'), `dusk sub "${dusk.sub}"`);
    const broken = await outsider.waitFor('banner', (b) => b.text === '🚨 Hàng rào đã bị phá!', { since: mark, timeout: 60_000 });
    const hps = outsider.msgs
      .slice(mark)
      .filter((m): m is Msg<'building'> => m.t === 'building' && m.b.id === h.id)
      .map((m) => m.b.hp);
    let prev = houseMaxArmor(1, 0);
    for (const hp of hps) {
      assert(prev - hp === Math.min(2, prev), `armor went ${prev} -> ${hp} (expected -2 per hit, clamped at 0)`);
      prev = hp;
    }
    assert(prev === 0 && broken.kind === 'blood', `final armor ${prev}`);
    assert(outsider.msgs.slice(mark).some((m) => m.t === 'fx' && m.kind === 'dmg' && m.amount === 2), 'no fx dmg 2 at the fence');
    return `armor ${[houseMaxArmor(1, 0), ...hps].join(' -> ')}; "${broken.sub}"`;
  });

  await step('dawn of day 3: "🌲 Rừng đã mở"; repair with wood restores the fence', async () => {
    const mark = outsider.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const open = await outsider.waitFor('banner', (b) => b.text === '🌲 Rừng đã mở', { since: mark, timeout: 12_000 });
    await ensureAlive(outsider);
    const h = houseFor(outsider);
    assert(insideFence(houseOf(h), outsider.pos.x, outsider.pos.y), 'outsider is not at home');
    // Let the zombies burn in the sun before repairing.
    await outsider.waitFor('snap', (s) => !s.monsters.some((m) => m.kind === 'zombie' && Math.hypot(m.x - h.x, m.y - h.y) < 12), { since: mark, timeout: 15_000 });
    const noWood = await expectError(outsider, () => outsider.send({ t: 'coreRepair' }), /Cần gỗ để sửa nhà/);
    await give(outsider, 'outsider', 'wood', 10);
    const e = eff(outsider.me!);
    const missing = houseFor(outsider).maxHp - houseFor(outsider).hp;
    const restored = Math.min(missing, Math.floor(10 * e.repairPerWood));
    const m1 = outsider.mark();
    outsider.send({ t: 'coreRepair' });
    const bm = await outsider.waitFor('building', (m) => m.b.id === h.id && m.b.hp > 0, { since: m1 });
    const t = await outsider.waitFor('toast', (x) => x.text.startsWith('Đã sửa nhà'), { since: m1 });
    assert(bm.b.hp === houseFor(outsider).maxHp - missing + restored, `armor ${bm.b.hp}`);
    await outsider.waitMe((me) => countItem(me.inv, 'wood') === 10 - repairWoodFor(restored, e), { since: m1 });
    const full = await expectError(outsider, () => outsider.send({ t: 'coreRepair' }), /Nhà đang đầy giáp/);
    return `"${open.text}"; "${noWood}" -> "${t.text}" -> "${full}"`;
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
    // A level-1 character has 10 hp (vitalMax): nest guards and the boss kill it at once. Keep the chest and the
    // walk away from them (tiles near a nest or the lair count as water for the path search).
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
    // The outsider may still be killed on the way (wolves): respawn and walk again, up to 3 times.
    let target: Target | null = null;
    let seenCount = -1;
    const deaths: string[] = [];
    for (let attempt = 0; attempt < 3 && seenCount < 0; attempt++) {
      await ensureAlive(c);
      // The nearest chest the outsider can walk to.
      let best: Target | null = null;
      const candidates = chests.filter((t) => !nearLandmark(t.x, t.y));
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
          throw new Error(`${(err as Error).message} (chest ${t.id} at ${t.x},${t.y}, me at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)}, dist ${d}, visible: ${vis}, sense +${cEff.treasureRange})`);
        }
        // What was around at death, for the failure message.
        const around = (lastOf(c, 'snap')?.monsters ?? []).filter((m) => Math.hypot(m.x - c.pos.x, m.y - c.pos.y) <= 6);
        deaths.push(around.map((m) => m.kind).join('+') || 'nothing near');
      }
    }
    assert(target && seenCount >= 0, `the outsider died on the way to a treasure 3 times (around: ${deaths.join('; ')})`);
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
  let nests = 0;
  await step('close + restart: level, goal, wheel, essence, house, storage, town, listing, nests persisted', async () => {
    before.level = mayor.me!.level;
    before.xp = mayor.me!.xp;
    before.goal = mayor.me!.goal;
    before.essence = mayor.me!.essence;
    mayorHouse = houseFor(mayor);
    // Nests from the welcome plus those added later (other players' new houses) via `landmark`.
    const nestIds = new Set(lastOf(mayor, 'welcome')!.landmarks.filter((l) => l.kind === 'nest').map((l) => l.id));
    for (const m of mayor.msgs) if (m.t === 'landmark' && m.lm.kind === 'nest') nestIds.add(m.lm.id);
    nests = nestIds.size;
    const ma = admin.mark();
    admin.send({ t: 'admin', cmd: 'close' });
    await admin.waitFor('status', (s) => !s.open, { since: ma });
    await waitForLog(/World saved \(close/);
    for (const c of clients) c.close();
    await stopServer();
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8')) as { version: number };
    assert(saved.version === 3, `world.json version ${saved.version}`);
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
      h && h.x === mayorHouse.x && h.y === mayorHouse.y && h.level === 2 && h.reinforce === 1 && h.biome === mayorHouse.biome && h.town === townId,
      `house ${JSON.stringify(h)}`,
    );
    assert(wel.me.coreId === h.id && wel.town?.name === TOWN, 'self house / town wrong');
    assert(!mayor.msgs.some((m) => m.t === 'banner' && m.text === '🏠 NHÀ CỦA BẠN'), 'got a new-house banner after the restart');
    assert(wel.landmarks.filter((l) => l.kind === 'nest').length === nests, 'nests changed');
    const m1 = mayor.mark();
    mayor.send({ t: 'chestOpen', id: h.id });
    const cont = await mayor.waitFor('container', (x) => x.id === h.id, { since: m1 });
    assert(cont.slots.some((s) => s?.item === 'wood'), 'storage contents lost');
    mayor.send({ t: 'chestClose' });
    const l = (await marketList(mayor)).find((x) => x.id === openListing.id);
    assert(l && l.status === 'open', 'open listing lost');
    member = track(await Client.open(await login('member', PASS), 'member'));
    const mw = await member.waitFor('welcome');
    assert(mw.me.townId === townId, 'member town lost');
    return `level ${wel.me.level}, goal ${wel.me.goal}, wheel ${wel.me.wheel?.talent} ${wel.me.wheel?.tier}, house L${h.level}+${h.reinforce} ${h.biome}, ${nests} nests`;
  });

  // ---------------------------------------------------------------- Blood Moon

  await step('admin bloodMoon: banner, raiders around the house, reward at dawn', async () => {
    await ensureAlive(mayor);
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
    const m2 = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    const v = await mayor.waitFor('banner', (b) => b.kind === 'victory' && b.text.startsWith('Đã sống sót qua Đêm trăng máu'), { since: m2, timeout: 15_000 });
    const me = await mayor.waitMe((me) => countItem(me.inv, 'coin') > coins0, { since: m2 });
    let storyCoins = 0;
    for (let g = goal0; g < me.goal; g++) storyCoins += STORY[g].reward.coin ?? 0;
    const got = countItem(me.inv, 'coin') - coins0 - storyCoins;
    assert(got === 10 * 2 || got === 5 * 2, `blood moon coins +${got}`);
    await member.waitFor('banner', (b) => b.text.startsWith('Đã sống sót qua Đêm trăng máu'), { since: 0, timeout: 10_000 });
    return `"${banner.text}"; ${wave.replace(/^\[[^\]]*\]\s*/, '')}; ${near} raiders; "${v.sub}"`;
  });

  // ---------------------------------------------------------------- Night raid, fence rule, bow

  await step('night 1: one raider; no melee through the fence; a bow shoots over it; the raider leaves after 10 hits', async () => {
    await ensureAlive(mayor);
    let h = houseFor(mayor);
    const center = { x: h.x + 0.5, y: h.y + 0.5 };
    const fr = fenceRadius(h.level ?? 1);
    // Inside the fence first: on day 1 hunters chase anyone outside the small safe zone.
    if (!insideFence(houseOf(h), mayor.pos.x, mayor.pos.y)) await walkNear(mayor, center.x, center.y + 2, 1.5);
    await adminCmd({ cmd: 'setDay', day: 1 }, /Đã đặt ngày 1/);
    if (h.hp < h.maxHp) {
      await give(mayor, 'mayor', 'wood', h.maxHp);
      const m0 = mayor.mark();
      mayor.send({ t: 'coreRepair' });
      await mayor.waitFor('building', (m) => m.b.id === h.id && m.b.hp === m.b.maxHp, { since: m0 });
    }
    h = houseFor(mayor);
    const armor0 = h.hp;

    const mark = mayor.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'night' });
    // Wait for the raider to reach the fence.
    const atFence = await mayor.waitFor(
      'snap',
      (s) => s.monsters.some((m) => m.kind === 'zombie' && Math.hypot(m.x - center.x, m.y - center.y) <= fr + 1.2),
      { since: mark, timeout: 45_000 },
    );
    const z0 = atFence.monsters.find((m) => m.kind === 'zombie' && Math.hypot(m.x - center.x, m.y - center.y) <= fr + 1.2)!;
    const zid = z0.id;
    const zombie = () => mayor.lastSnap!.monsters.find((m) => m.id === zid);
    // Walk to a free spot just inside the fence next to the raider (trees / rocks may stand there), by BFS.
    // The raider may slide along the fence meanwhile: go again to where it is now until it is in melee reach.
    const cw = mayor.world!;
    let dist = Infinity;
    for (let tries = 0; tries < 4 && dist > HIT_RANGE + 0.35; tries++) {
      const z = tries === 0 ? z0 : zombie();
      assert(z, 'the raider vanished');
      const ang = Math.atan2(z.y - center.y, z.x - center.x);
      const spot = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]
        .map((da) => ({ x: center.x + Math.cos(ang + da) * (fr - 0.45), y: center.y + Math.sin(ang + da) * (fr - 0.45) }))
        .find((p) => !tileBlocked(cw, Math.floor(p.x), Math.floor(p.y), false) && !circleBlocked(cw, p.x, p.y, PLAYER_RADIUS, false));
      assert(spot, 'no free spot inside the fence next to the raider');
      // Only through tiles well inside the fence: a tile centre on the rim may lie just outside it, in the night
      // fog (×3 damage), right next to the raider.
      const inside: CollisionWorld = {
        w: cw.w,
        h: cw.h,
        terrainAt: (x, y) => (Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y) > fr - 0.3 ? Terrain.Water : cw.terrainAt(x, y)),
        nodeAt: (x, y) => cw.nodeAt(x, y),
        buildingAt: (x, y) => cw.buildingAt(x, y),
      };
      const route = planPath(inside, mayor.pos.x, mayor.pos.y, (tx, ty) => Math.hypot(tx + 0.5 - spot.x, ty + 0.5 - spot.y) <= 1.2);
      assert(route, 'no path inside the fence to the spot next to the raider');
      await walkPath(mayor, [...route, spot]);
      assert(insideFence(houseOf(h), mayor.pos.x, mayor.pos.y), 'mayor is not inside the fence');
      await mayor.waitFor('snap', undefined, { since: mayor.mark() });
      const z1 = zombie();
      assert(z1, 'the raider vanished');
      dist = Math.hypot(z1.x - mayor.pos.x, z1.y - mayor.pos.y);
    }
    assert(dist <= HIT_RANGE + 0.35, `raider is ${dist.toFixed(2)} away, not in melee range`);

    // Melee through the fence is refused (both ways: the zombie does not hurt the mayor either).
    const hp0 = mayor.me!.hp;
    const refused = await expectError(mayor, () => mayor.send({ t: 'hit', id: zid }), /xuyên hàng rào/);
    await sleep(3500);
    assert(mayor.me!.hp >= hp0, `the raider hurt the mayor through the fence (${hp0} -> ${mayor.me!.hp})`);

    // Bow: one arrow per shot, over the fence.
    await give(mayor, 'mayor', 'bow', 1);
    await give(mayor, 'mayor', 'arrow', 5);
    let slot = mayor.me!.inv.findIndex((x) => x?.item === 'bow');
    if (slot >= HOTBAR_SIZE) {
      const m0 = mayor.mark();
      mayor.send({ t: 'swap', from: slot, to: 0 });
      await mayor.waitMe((me) => me.inv[0]?.item === 'bow', { since: m0 });
      slot = 0;
    }
    const m1 = mayor.mark();
    mayor.send({ t: 'select', slot });
    await mayor.waitMe((me) => me.sel === slot, { since: m1 });
    const zhp = zombie()?.hp ?? 0;
    const m2 = mayor.mark();
    mayor.send({ t: 'hit', id: zid });
    // Since the 2026-12-17 combat update a bow arrow flies (fx 'arrow', dur > 0); its damage lands on arrival.
    await mayor.waitFor('fx', (f) => f.kind === 'arrow' && (f.dur ?? 0) > 0, { since: m2 });
    const me = await mayor.waitMe((x) => countItem(x.inv, 'arrow') === 4, { since: m2 });
    const s2 = await mayor.waitFor('snap', (s) => (s.monsters.find((m) => m.id === zid)?.hp ?? 0) < zhp, { since: m2 });
    const zhp2 = s2.monsters.find((m) => m.id === zid)!.hp;

    // The raider gives up after RAID_HITS_BEFORE_LEAVE fence hits, walks away and despawns.
    const left = await waitForLog(new RegExp(`${zid} \\(zombie\\) leaves mayor's house after ${RAID_HITS_BEFORE_LEAVE} fence hits`), 45_000);
    await mayor.waitFor('snap', (s) => !s.monsters.some((m) => m.id === zid), { since: mayor.mark(), timeout: (LEAVE_SEC + 3) * 1000 });
    const armor = houseFor(mayor).hp;
    assert(armor === armor0 - RAID_HITS_BEFORE_LEAVE * houseHitDamage('zombie', 1), `armor ${armor0} -> ${armor}`);
    const raiders = new Set<string>();
    for (const m of mayor.msgs.slice(mark)) {
      if (m.t !== 'snap') continue;
      for (const z of m.monsters) if (z.kind === 'zombie' && Math.hypot(z.x - center.x, z.y - center.y) <= fr + 4) raiders.add(z.id);
    }
    assert(raiders.size === nightRaiders(1).length, `${raiders.size} zombies came to the house on night 1`);
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    return `"${refused}"; bow: arrows 5 -> ${countItem(me.inv, 'arrow')}, raider hp ${zhp} -> ${zhp2}; ${left.replace(/^\[[^\]]*\]\s*/, '')}; armor ${armor0} -> ${armor}`;
  });

  // ---------------------------------------------------------------- Old world file

  await step('an old v2 world.json is backed up and replaced by a fresh v3 world (accounts kept)', async () => {
    const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wso-smoke-v2-'));
    ctx.extraDirs.push(oldDir);
    for (const f of ['accounts.json', 'config.json']) fs.copyFileSync(path.join(dataDir, f), path.join(oldDir, f));
    const v3 = JSON.parse(fs.readFileSync(path.join(dataDir, 'world.json'), 'utf8')) as Record<string, unknown>;
    const old = { ...v3, version: 2, w: 128, h: 128, terrain: '0'.repeat(128 * 128), nodes: [], buildings: [], regrow: [] };
    const oldText = JSON.stringify(old);
    fs.writeFileSync(path.join(oldDir, 'world.json'), oldText);

    for (const c of clients) c.close();
    await stopServer();
    await startServer(oldDir);
    await waitForLog(/old save format v2/);
    await waitForLog(/World saved \(new world \(replaced v2\)/);
    const backups = fs.readdirSync(path.join(oldDir, 'backups')).filter((f) => f.startsWith('pre-v3-'));
    assert(backups.length === 1, 'no pre-v3 backup of the old world');
    assert(fs.readFileSync(path.join(oldDir, 'backups', backups[0]), 'utf8') === oldText, 'backup differs from the old file');
    const fresh = JSON.parse(fs.readFileSync(path.join(oldDir, 'world.json'), 'utf8')) as { version: number; w: number; players: object };
    assert(fresh.version === 3 && fresh.w === 192 && Object.keys(fresh.players).length === 0, 'new world.json is not a fresh v3 world');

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
