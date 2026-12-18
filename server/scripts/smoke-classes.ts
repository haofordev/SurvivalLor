/**
 * Classes smoke steps (shared/classes.ts, server/src/classes.ts), called from smoke.ts after skillsMode with the
 * server still running, over real WebSockets:
 * - a new character has no class (SelfState.cls null): hits are refused with "Chọn lớp nhân vật trước";
 * - classPick gives the class's starter items (ranger: bow + arrows), a second pick is refused;
 * - attrAdd spends attribute points (SelfState.alloc), more than the free points is refused;
 * - one class skill per class: warrior Heavy Strike on a day-2 hunter (bleed on MonsterState.st), druid Nature
 *   Burst (fx burst), guardian Taunt (guard on SelfState.status), ranger Evasive Roll (server `correct`, moved);
 * - classChange is refused outside the own fence, accepted inside with coins (alloc reset, new starter item).
 * Numbers (power, damage pipeline, statuses, CC, rarity, save migration) are covered headless in test-rules.ts.
 */
import {
  CLASSES,
  HIT_RANGE,
  MONSTERS,
  SKILLS,
  classChangeCost,
  countItem,
  houseDist,
  insideFence,
  safeRadius,
  type BuildingState,
  type ClassId,
  type ItemId,
  type MonsterState,
  type SkillId,
} from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, planPath, sleep, step, walkNear, walkPath } from './smoke-lib';

export interface ClassesModeContext {
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const PASS = 'pass1234';
const LOOK = { body: 'f', skin: 1, hair: 2, hairColor: 3 } as const;

export async function classesMode(ctx: ClassesModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  const players = new Map<ClassId, { c: Client; name: string; home: BuildingState }>();
  let dayBefore = 3;

  async function expectToast(c: Client, send: () => void, re: RegExp, timeout = 5000): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => re.test(m.text), { since: mark, timeout });
    return t.text;
  }

  async function give(to: Client, name: string, item: ItemId, qty: number): Promise<void> {
    const mark = to.mark();
    const before = countItem(to.me!.inv, item);
    admin.send({ t: 'admin', cmd: 'give', name, item, qty });
    await to.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  /** Learns `id` once, puts it on bar slot 0, holds `weapon` (moved into the hotbar if needed). */
  async function prepareSkill(c: Client, id: SkillId, weapon: ItemId): Promise<void> {
    let mark = c.mark();
    c.send({ t: 'skillLearn', id });
    await c.waitMe((m) => (m.skills?.[id] ?? 0) >= 1, { since: mark });
    mark = c.mark();
    c.send({ t: 'skillBar', bar: [id, null, null, null] });
    await c.waitMe((m) => m.skillBar?.[0] === id, { since: mark });
    let slot = c.me!.inv.findIndex((s) => s?.item === weapon);
    assert(slot >= 0, `no ${weapon} in the bag`);
    if (slot >= 6) {
      c.send({ t: 'swap', from: slot, to: 5 });
      await c.waitMe((m) => m.inv[5]?.item === weapon);
      slot = 5;
    }
    c.send({ t: 'select', slot });
    await c.waitMe((m) => m.sel === slot);
  }

  // ---------------------------------------------------------------- Setup

  await step('classes: a new character has no class; hits, skills and attributes are refused until it picks one', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-classes'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome', (w) => !w.dungeon, { timeout: 10_000 });
    dayBefore = wel.time.day;
    // Day 2, daytime: leaving the safe zone sends hunters (the warrior's target), and nothing burns.
    let mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' }); // first: from night, dawn moves the day on
    admin.send({ t: 'admin', cmd: 'setDay', day: 2 });
    await admin.waitFor('snap', (s) => s.time.day === 2 && s.time.t < wel.dayFraction * 0.5, { since: mark });

    const classes: ClassId[] = ['warrior', 'druid', 'guardian', 'ranger'];
    for (const cls of classes) {
      const name = `cls_${cls}`.slice(0, 16);
      const c = track(await Client.open(await createAccount(admin, name, PASS), name, { cls: null }));
      const w = await c.waitFor('welcome', () => true, { timeout: 10_000 });
      assert(w.me.cls === null, `${name}: cls ${w.me.cls}`);
      const home = w.buildings.find((b) => b.id === w.me.coreId);
      assert(home, `${name}: no house`);
      players.set(cls, { c, name, home });
    }
    const w = players.get('warrior')!;
    const node = w.c.world!.nodes.values().next().value as { id: string } | undefined;
    const refused = await expectToast(w.c, () => w.c.send({ t: 'hit', id: node?.id ?? 'n0' }), /^Chọn lớp nhân vật trước/);
    mark = w.c.mark();
    w.c.send({ t: 'attrAdd', attr: 'str', n: 1 });
    const attr = await w.c.waitFor('toast', (t) => /Chọn lớp/.test(t.text), { since: mark });
    return `hit "${refused}" / attr "${attr.text}"`;
  });

  await step('classes: classPick → starter items (ranger: bow + arrows), look, PlayerState.cls; a second pick is refused', async () => {
    const notes: string[] = [];
    for (const [cls, { c, name }] of players) {
      const mark = c.mark();
      c.send({ t: 'classPick', cls, look: LOOK });
      const me = await c.waitMe((m) => m.cls === cls, { since: mark });
      for (const item of CLASSES[cls].starter) assert(countItem(me.inv, item) >= 1, `${name}: no starter ${item}`);
      const arrows = countItem(me.inv, 'arrow');
      if (CLASSES[cls].starterArrows) assert(arrows >= CLASSES[cls].starterArrows!, `${name}: ${arrows} arrows`);
      assert(me.look.body === 'f' && me.look.hair === 2 && me.look.hairColor === 3, `${name}: look ${JSON.stringify(me.look)}`);
      await c.waitFor('snap', (s) => s.players.some((p) => p.id === me.id && p.cls === cls), { since: mark });
      notes.push(`${cls}: ${CLASSES[cls].starter.join('+')}${arrows ? ` +${arrows} arrows` : ''}`);
    }
    const r = players.get('ranger')!;
    const again = await expectToast(r.c, () => r.c.send({ t: 'classPick', cls: 'warrior', look: LOOK }), /đã có lớp/);
    assert(r.c.me!.cls === 'ranger', 'second pick changed the class');
    return `${notes.join('; ')}; "${again}"`;
  });

  await step('classes: attrAdd spends attribute points (SelfState.alloc); more than the free points is refused; attrReset', async () => {
    for (const [, { c, name }] of players) {
      const mark = c.mark();
      admin.send({ t: 'admin', cmd: 'setLevel', name, level: 12 });
      await c.waitMe((m) => m.level === 12, { since: mark });
    }
    const w = players.get('warrior')!;
    let mark = w.c.mark();
    w.c.send({ t: 'attrAdd', attr: 'str', n: 3 });
    const me = await w.c.waitMe((m) => m.alloc.str === 3, { since: mark });
    const tooMany = await expectToast(w.c, () => w.c.send({ t: 'attrAdd', attr: 'vit', n: 50 }), /Chỉ còn \d+ điểm chỉ số/);
    assert(w.c.me!.alloc.vit === 0, `vit ${w.c.me!.alloc.vit}`);
    mark = w.c.mark();
    w.c.send({ t: 'attrReset' });
    const reset = await w.c.waitMe((m) => m.alloc.str === 0, { since: mark });
    return `str ${me.alloc.str}, "${tooMany}"; reset → str ${reset.alloc.str}`;
  });

  // ---------------------------------------------------------------- One class skill per class

  await step('classes: druid Nature Burst (fx burst, cooldown), guardian Taunt (guard status), ranger Evasive Roll (server correct)', async () => {
    const notes: string[] = [];
    {
      const { c } = players.get('druid')!;
      await prepareSkill(c, 'nature_burst', 'wood_staff');
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: c.pos.x + 3, y: c.pos.y });
      const fx = await c.waitFor('fx', (f) => f.kind === 'burst', { since: mark });
      const me = await c.waitMe((m) => (m.skillCd?.nature_burst ?? 0) > 0, { since: mark });
      assert(Math.abs((fx.x ?? 0) - (c.pos.x + 3)) < 0.6, `burst at ${fx.x}`);
      notes.push(`druid burst r ${fx.r}, cd ${me.skillCd?.nature_burst} s`);
    }
    {
      const { c } = players.get('guardian')!;
      await prepareSkill(c, 'taunt', 'spear');
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: c.pos.x, y: c.pos.y });
      await c.waitFor('fx', (f) => f.kind === 'aura', { since: mark });
      const me = await c.waitMe((m) => !!m.status?.some((s) => s.id === 'guard'), { since: mark });
      notes.push(`guardian ${JSON.stringify(me.status)}`);
    }
    {
      const { c, home } = players.get('ranger')!;
      await prepareSkill(c, 'evasive_roll', 'bow');
      // Roll towards the house centre (open ground) from 2 tiles away.
      await walkNear(c, home.x + 0.5 + 2.2, home.y + 0.5, 0.6);
      const from = { ...c.pos };
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: home.x + 0.5 - 3, y: home.y + 0.5 });
      const cor = await c.waitFor('correct', () => true, { since: mark });
      const moved = Math.hypot(cor.x - from.x, cor.y - from.y);
      assert(moved > 0.5 && moved <= SKILLS.evasive_roll.dash![0] + 0.05, `rolled ${moved.toFixed(2)} tiles`);
      notes.push(`ranger rolled ${moved.toFixed(2)} tiles`);
    }
    return notes.join('; ');
  });

  await step('classes: warrior Heavy Strike on a day-2 hunter puts bleed on it (MonsterState.st)', async () => {
    const { c, name, home } = players.get('warrior')!;
    // The stone axe (a melee tool): the sword kills a day-2 wolf in one Heavy Strike, before the bleed can show.
    await prepareSkill(c, 'heavy_strike', 'stone_axe');
    await give(c, name, 'bandage', 5);
    const h = { x: home.x, y: home.y, level: home.level ?? 1 };
    const limit = safeRadius(h.level) + 1.5;
    const path = planPath(c.world!, c.pos.x, c.pos.y, (tx, ty) => houseDist(h, tx + 0.5, ty + 0.5) > limit);
    assert(path, 'no path out of the safe zone');
    const mark = c.mark();
    await walkPath(c, path);
    const reach = (m: MonsterState) => Math.hypot(m.x - c.pos.x, m.y - c.pos.y) - (MONSTERS[m.kind].radius ?? 0.35);
    const t0 = Date.now();
    let bled: MonsterState | undefined;
    let casts = 0;
    let lastCast = 0;
    let lastUse = 0;
    while (!bled) {
      assert(Date.now() - t0 < 40_000, `no bleed in 40 s (${casts} casts)`);
      const me = c.me!;
      assert(!me.dead, 'the warrior died');
      if (me.hp < me.maxHp * 0.5 && Date.now() - lastUse > 800) {
        const b = me.inv.findIndex((s) => s?.item === 'bandage');
        if (b >= 0) c.send({ t: 'use', slot: b });
        lastUse = Date.now();
      }
      const mons = (c.lastSnap?.monsters ?? []).sort((a, b) => reach(a) - reach(b));
      bled = mons.find((m) => m.st?.includes('bleed'));
      if (bled) break;
      const fx = c.msgs.slice(mark).find((x) => x.t === 'fx' && x.kind === 'status' && x.text === 'bleed');
      if (fx && fx.t === 'fx') {
        bled = { kind: 'wolf', st: ['bleed'], x: fx.x, y: fx.y } as MonsterState;
        break;
      }
      const m = mons[0];
      if (m && reach(m) <= HIT_RANGE - 0.3 && Date.now() - lastCast > 1200) {
        c.send({ t: 'skill', slot: 0, x: m.x, y: m.y, id: m.id });
        lastCast = Date.now();
        casts++;
      }
      await sleep(80);
    }
    // Back home: by day the hunters give up at the safe zone.
    await walkNear(c, home.x + 0.5, home.y + 0.5, 1.5);
    const fxStatus = c.msgs.slice(mark).some((m) => m.t === 'fx' && m.kind === 'status');
    return `${casts} cast(s), ${bled.kind} st ${JSON.stringify(bled.st)}${fxStatus ? ', fx status' : ''}`;
  });

  // ---------------------------------------------------------------- Class change

  await step('classes: classChange refused outside the fence; inside with coins → new class, coins paid, alloc reset, starter', async () => {
    const { c, name, home } = players.get('guardian')!;
    const h = { x: home.x, y: home.y, level: home.level ?? 1 };
    let mark = c.mark();
    c.send({ t: 'attrAdd', attr: 'vit', n: 2 });
    await c.waitMe((m) => m.alloc.vit === 2, { since: mark });
    const out = planPath(c.world!, c.pos.x, c.pos.y, (tx, ty) => !insideFence(h, tx + 0.5, ty + 0.5) && houseDist(h, tx + 0.5, ty + 0.5) < safeRadius(h.level) + 0.5);
    assert(out, 'no path out of the fence');
    await walkPath(c, out);
    assert(!insideFence(h, c.pos.x, c.pos.y), 'still inside the fence');
    const outside = await expectToast(c, () => c.send({ t: 'classChange', cls: 'druid' }), /trong hàng rào nhà mình/);
    await walkNear(c, home.x + 0.5, home.y + 0.5, 1.2);
    assert(insideFence(h, c.pos.x, c.pos.y), 'not back inside the fence');
    const cost = classChangeCost(c.me!.level);
    let coins = countItem(c.me!.inv, 'coin');
    let poor = 'had coins';
    if (coins < cost) {
      poor = await expectToast(c, () => c.send({ t: 'classChange', cls: 'druid' }), /xu|giao chiến/);
      await give(c, name, 'coin', cost - coins + 5);
      coins = countItem(c.me!.inv, 'coin');
    }
    // The taunt cast earlier counts as combat: retry until the combat timer is over.
    let ok = false;
    for (let i = 0; i < 15 && !ok; i++) {
      mark = c.mark();
      c.send({ t: 'classChange', cls: 'druid' });
      const res = await c.waitMatch((m) => (m.t === 'snap' && m.me.cls === 'druid') || (m.t === 'toast' && /giao chiến/.test(m.text)), { since: mark });
      if (res.t === 'snap') ok = true;
      else await sleep(1000);
    }
    assert(ok, 'class change never accepted');
    const me = c.me!;
    assert(me.alloc.vit === 0, `alloc ${JSON.stringify(me.alloc)}`);
    assert(countItem(me.inv, 'coin') === coins - cost, `coins ${countItem(me.inv, 'coin')}, had ${coins}, cost ${cost}`);
    assert(countItem(me.inv, 'wood_staff') >= 1, 'no druid starter staff');
    assert(!me.skills?.taunt, `guardian skills kept ${JSON.stringify(me.skills)}`);
    return `"${outside}"; ${poor}; paid ${cost} xu → druid, staff given, alloc reset`;
  });

  // Leave the world on the day the earlier modes left it.
  admin.send({ t: 'admin', cmd: 'setDay', day: dayBefore });
  await sleep(200);
  for (const { c } of players.values()) c.close();
  admin.close();
}
