/**
 * Classes smoke steps (shared/classes.ts, awakening.ts, server/src/awaken.ts, classes.ts), called from smoke.ts after
 * skillsMode with the server still running, over real WebSockets:
 * - a new character is a Survivor (SelfState.cls null) and still gathers / hits; the first C2S look sets
 *   SelfState.lookSet; C2S awaken is refused below level 5;
 * - level 5 (admin setLevel): SelfState.awakenReady; an advanced class is refused, a basic one is taken; the one wheel
 *   (S2C wheel) gives the class rank and a talent; the four basic skills on the bar, starter items; a second awakening refused;
 * - attrAdd spends attribute points (SelfState.alloc), more than the free points is refused;
 * - one skill per class: warrior Heavy Strike on a day-2 hunter (bleed on MonsterState.st), healer Purify, archer
 *   Evasive Roll (server `correct`, moved);
 * - the warrior evolves into a guardian: refused with the reasons, then with scroll + materials + mastery + trial (admin) it
 *   works: line warrior → guardian, rank and mastery kept, scroll used up, old and new skills usable;
 * - a summoner calls the wolf it knows from the awakening on: SelfState.minions, snapshot minions, command, recall.
 * Skills beyond the free first one come from admin grantSkill (scroll learning is covered by S2's tests).
 * Numbers (power, damage pipeline, statuses, CC, rarity, save migration) are covered
 * headless in test-rules.ts.
 */
import {
  CLASSES,
  HIT_RANGE,
  MONSTERS,
  SKILLS,
  countItem,
  evolveNeeds,
  houseDist,
  SAFE_RADIUS,
  type BuildingState,
  type ClassId,
  type ItemId,
  type MonsterState,
  type SkillId,
  houseApron,
} from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, planPath, planPathToNode, sleep, step, walkNear, walkPath } from './smoke-lib';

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

  /** Owns `id` (admin grantSkill unless owned), puts it on bar slot 0, holds `weapon` (moved into the hotbar if needed). */
  async function prepareSkill(c: Client, name: string, id: SkillId, weapon: ItemId): Promise<void> {
    let mark = c.mark();
    if (!(c.me!.skills?.[id] ?? 0)) {
      admin.send({ t: 'admin', cmd: 'grantSkill', name, skill: id, level: 1 });
      await c.waitMe((m) => (m.skills?.[id] ?? 0) >= 1, { since: mark });
    }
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

  /** C2S evolve; retried while the combat lockout runs. */
  async function evolve(c: Client, name: string, to: ClassId): Promise<void> {
    for (let i = 0; i < 15; i++) {
      const mark = c.mark();
      c.send({ t: 'evolve', to });
      const res = await c.waitMatch((m) => (m.t === 'snap' && m.me.cls === to) || (m.t === 'toast' && m.level === 'error'), { since: mark });
      if (res.t === 'snap') return;
      if (res.t === 'toast' && !/giao chiến/.test(res.text)) throw new Error(`${name}: ${res.text}`);
      await sleep(1000);
    }
    throw new Error(`${name}: never evolved into ${to}`);
  }

  await step('classes: a new character has no class but gathers; first look sets lookSet; awaken refused below level 5', async () => {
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

    const classes: ClassId[] = ['warrior', 'healer', 'archer', 'summoner'];
    for (const cls of classes) {
      const name = `cls_${cls}`.slice(0, 16);
      const c = track(await Client.open(await createAccount(admin, name, PASS), name));
      const w = await c.waitFor('welcome', () => true, { timeout: 10_000 });
      assert(w.me.cls === null, `${name}: cls ${w.me.cls}`);
      assert(w.me.lookSet === false && !w.me.awakenReady && w.me.rank === null, `${name}: lookSet ${w.me.lookSet} awakenReady ${w.me.awakenReady}`);
      const home = w.buildings.find((b) => b.id === w.me.coreId);
      assert(home, `${name}: no house`);
      players.set(cls, { c, name, home: { ...home, ...houseApron(home) } }); // the door step: the house itself is solid
    }
    // Look: the first one sets lookSet.
    const w = players.get('warrior')!;
    mark = w.c.mark();
    w.c.send({ t: 'look', look: LOOK });
    const looked = await w.c.waitMe((m) => m.lookSet && m.look.body === 'f' && m.look.hair === 2, { since: mark });
    // Classless gathering: hold the starter axe, hit the nearest tree or bush until something drops.
    const axe = w.c.me!.inv.findIndex((x) => x?.item === 'stone_axe');
    assert(axe >= 0 && axe < 6, `no starter axe in the hotbar (${axe})`);
    w.c.send({ t: 'select', slot: axe });
    await w.c.waitMe((m) => m.sel === axe);
    const plan = planPathToNode(w.c.world!, w.c.world!.nodes, w.c.pos.x, w.c.pos.y, ['tree', 'bush']);
    assert(plan, 'no tree or bush to hit');
    await walkPath(w.c, plan.path);
    const loot = () => countItem(w.c.me!.inv, 'wood') + countItem(w.c.me!.inv, 'berries') + countItem(w.c.me!.inv, 'fiber');
    const before = loot();
    mark = w.c.mark();
    const t0 = Date.now();
    while (loot() <= before) {
      assert(Date.now() - t0 < 8000, `classless hits gathered nothing (${plan.node.kind})`);
      w.c.send({ t: 'gather', id: plan.node.id });
      await sleep(700);
    }
    assert(!w.c.msgs.slice(mark).some((m) => m.t === 'toast' && /Chọn lớp/.test(m.text)), 'classless hit refused');
    await walkNear(w.c, w.home.x + 0.5, w.home.y + 0.5, 1.5);
    const path = await expectToast(w.c, () => w.c.send({ t: 'awaken', cls: 'warrior' }), /Cần cấp 5/);
    assert(w.c.me!.cls === null && w.c.me!.wheel === null, 'awakened below level 5');
    return `lookSet ${looked.lookSet}; ${plan.node.kind} → +${loot() - before}; "${path}"`;
  });

  await step('classes: level 5 → Class Awakening: advanced class refused, basic class, wheel tier = class rank, the basic skills, starter items; once only', async () => {
    const notes: string[] = [];
    for (const [cls, { c, name }] of players) {
      let mark = c.mark();
      admin.send({ t: 'admin', cmd: 'setLevel', name, level: 5 });
      await c.waitMe((m) => m.level === 5 && m.awakenReady, { since: mark });
      if (cls === 'warrior') {
        await expectToast(c, () => c.send({ t: 'awaken', cls: 'guardian' }), /lớp cơ bản/);
        assert(c.me!.cls === null, 'awakened as an advanced class');
      }
      mark = c.mark();
      c.send({ t: 'awaken', cls });
      // The player spins both wheels: rank, then talent.
      await c.waitMe((m) => m.spin?.stage === 'rank' && m.rank === 'F', { since: mark });
      const spinOnce = async (stage: 'rank' | 'talent') => {
        const at = c.mark();
        c.send({ t: 'spin', do: 'open' });
        await sleep(150);
        c.send({ t: 'spin', do: 'hold' });
        await sleep(200);
        c.send({ t: 'spin', do: 'release' });
        return c.waitFor('wheel', (w) => w.stage === stage, { since: at, timeout: 8000 });
      };
      const rank = await spinOnce('rank');
      const wheel = await spinOnce('talent');
      assert(wheel.talent && wheel.tier === rank.tier, `${name}: ${JSON.stringify([rank, wheel])}`);
      const starts = CLASSES[cls].starts;
      const me = await c.waitMe((m) => m.cls === cls && !!m.wheel, { since: mark });
      assert(me.rank === wheel.tier && me.wheel?.tier === wheel.tier && me.wheel.talent === wheel.talent && !me.wheelSeen, `${name}: rank ${me.rank} wheel ${JSON.stringify(wheel)}`);
      assert(me.talents[wheel.talent!] === wheel.tier && me.line.join() === cls && me.mastery.level === 1 && !me.awakenReady, `${name}: line ${me.line} mastery ${me.mastery.level}`);
      assert(starts.length === 4 && starts.every((id) => me.skills?.[id] === 1 && me.skillBar?.includes(id)) && me.skills?.second_wind === 1, `${name}: skills ${JSON.stringify(me.skills)}`);
      for (const item of CLASSES[cls].starter ?? []) assert(countItem(me.inv, item) >= 1, `${name}: no starter ${item}`);
      if (CLASSES[cls].starterArrows) assert(countItem(me.inv, 'arrow') >= CLASSES[cls].starterArrows!, `${name}: arrows`);
      await c.waitFor('snap', (s) => s.players.some((p) => p.id === me.id && p.cls === cls), { since: mark });
      mark = c.mark();
      c.send({ t: 'wheelSeen' });
      await c.waitMe((m) => m.wheelSeen, { since: mark });
      notes.push(`${cls} rank ${me.rank} (${wheel.talent})`);
    }
    const r = players.get('archer')!;
    const again = await expectToast(r.c, () => r.c.send({ t: 'awaken', cls: 'mage' }), /thức tỉnh rồi/);
    assert(r.c.me!.cls === 'archer', 'awakened twice');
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

  await step('classes: healer Purify (cooldown), archer Evasive Roll (server correct)', async () => {
    const notes: string[] = [];
    {
      const { c, name } = players.get('healer')!;
      await prepareSkill(c, name, 'purify', 'eq_holy_staff_t1');
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: c.pos.x + 1, y: c.pos.y });
      const me = await c.waitMe((m) => (m.skillCd?.purify ?? 0) > 0, { since: mark });
      notes.push(`healer purify cd ${me.skillCd?.purify} s`);
    }
    {
      const { c, name, home } = players.get('archer')!;
      await prepareSkill(c, name, 'evasive_roll', 'eq_bow_t1');
      // Roll towards the house centre (open ground) from 2 tiles away.
      await walkNear(c, home.x + 0.5 + 2.2, home.y + 0.5, 0.6);
      const from = { ...c.pos };
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: home.x + 0.5 - 3, y: home.y + 0.5 });
      const cor = await c.waitFor('correct', () => true, { since: mark });
      const moved = Math.hypot(cor.x - from.x, cor.y - from.y);
      assert(moved > 0.5 && moved <= SKILLS.evasive_roll.dash![0] + 0.05, `rolled ${moved.toFixed(2)} tiles`);
      notes.push(`archer rolled ${moved.toFixed(2)} tiles`);
    }
    return notes.join('; ');
  });

  await step('classes: warrior Heavy Strike on a day-2 hunter puts bleed on it (MonsterState.st)', async () => {
    const { c, name, home } = players.get('warrior')!;
    // The stone axe (a melee tool): the sword kills a day-2 wolf in one Heavy Strike, before the bleed can show.
    await prepareSkill(c, name, 'heavy_strike', 'stone_axe');
    await give(c, name, 'bandage', 5);
    const h = { x: home.x, y: home.y };
    const limit = SAFE_RADIUS + 1.5;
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

  // ---------------------------------------------------------------- Evolution

  await step('classes: the warrior evolves into a guardian (refused with reasons; then scroll + materials + mastery): line, rank and skills kept, Taunt works', async () => {
    const { c, name } = players.get('warrior')!;
    const rank = c.me!.rank;
    const why = await expectToast(c, () => c.send({ t: 'evolve', to: 'guardian' }), /Chưa đủ điều kiện/);
    assert(/Cấp nhân vật 15/.test(why) && /Thông thạo/.test(why) && /Đỡ đòn/.test(why), why);
    await expectToast(c, () => c.send({ t: 'evolve', to: 'druid' }), /không đi tiếp/);
    let mark = c.mark();
    admin.send({ t: 'admin', cmd: 'setLevel', name, level: 20 });
    admin.send({ t: 'admin', cmd: 'fillTrial', name });
    admin.send({ t: 'admin', cmd: 'addMastery', name, xp: 80 + 110 + 140 + 170 });
    await c.waitMe((m) => m.level === 20 && m.mastery.level >= 5, { since: mark });
    const e = evolveNeeds({ kind: 'class', id: 'guardian' }, rank);
    await give(c, name, e.scroll!, 1);
    for (const [item, n] of Object.entries(e.materials ?? {}) as [ItemId, number][]) await give(c, name, item, n);
    const coins = countItem(c.me!.inv, 'coin');
    const mastery = c.me!.mastery.level;
    await evolve(c, name, 'guardian');
    const me = await c.waitMe((m) => m.cls === 'guardian' && (m.skills?.shield_bash ?? 0) === 1);
    assert(me.line.join() === 'warrior,guardian' && me.rank === rank && me.mastery.level === mastery, `line ${me.line} rank ${me.rank} mastery ${me.mastery.level}`);
    assert(countItem(me.inv, e.scroll!) === 0 && me.skills?.heavy_strike === 1 && countItem(me.inv, 'eq_shield_t1') >= 1, `scroll / skills ${JSON.stringify(me.skills)}`);
    const paid = coins - countItem(me.inv, 'coin');
    assert(paid === e.materials!.coin, `paid ${paid} coins`);
    await prepareSkill(c, name, 'taunt', 'eq_sword_t1');
    mark = c.mark();
    c.send({ t: 'skill', slot: 0, x: c.pos.x, y: c.pos.y });
    await c.waitMe((m) => !!m.status?.some((s) => s.id === 'guard'), { since: mark });
    return `"${why.slice(0, 80)}…" → ${me.line.join(' > ')}, rank ${me.rank}, ${paid} coins`;
  });

  await step('classes: the summoner calls its wolf (SelfState.minions, snapshot minions), Command switches to defence, Recall answers', async () => {
    const { c, name } = players.get('summoner')!;
    await prepareSkill(c, name, 'spirit_wolf', 'eq_staff_t1');
    let mark = c.mark();
    c.send({ t: 'skill', slot: 0, x: c.pos.x + 1, y: c.pos.y });
    const me = await c.waitMe((m) => (m.minions?.used ?? 0) > 0, { since: mark });
    const snap = await c.waitFor('snap', (s) => !!s.minions?.some((u) => u.owner === me.id && u.kind === 'sum_familiar' && u.hp === 1), { since: mark });
    await sleep(1100); // the pause between any two skills
    await prepareSkill(c, name, 'su_command', 'eq_staff_t1');
    mark = c.mark();
    c.send({ t: 'skill', slot: 0, x: c.pos.x, y: c.pos.y });
    await c.waitMe((m) => m.minions?.defend === true, { since: mark });
    await sleep(1100); // the pause between any two skills
    await prepareSkill(c, name, 'su_recall', 'eq_staff_t1');
    mark = c.mark();
    c.send({ t: 'skill', slot: 0, x: c.pos.x, y: c.pos.y });
    await c.waitMe((m) => (m.skillCd?.su_recall ?? 0) > 0 && (m.minions?.used ?? 0) > 0, { since: mark });
    return `${snap.minions!.length} unit(s), slots ${me.minions!.used}/${me.minions!.max}`;
  });

  // Leave the world on the day the earlier modes left it.
  admin.send({ t: 'admin', cmd: 'setDay', day: dayBefore });
  await sleep(200);
  for (const { c } of players.values()) c.close();
  admin.close();
}
