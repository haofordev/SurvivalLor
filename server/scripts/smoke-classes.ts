/**
 * Classes smoke steps (shared/classes.ts, server/src/classes.ts), called from smoke.ts after skillsMode with the
 * server still running, over real WebSockets:
 * - a new character has no class (SelfState.cls null, "Người sống sót") and still gathers / hits; the first C2S look
 *   sets SelfState.lookSet; pathScroll is refused before the story goal "Chọn con đường";
 * - using a class scroll (C2S use) unlocks the class, makes it active, learns its first skill (on the bar), gives its
 *   starter items (ranger: bow + arrows), uses the scroll up; a scroll of an unlocked class is refused (kept);
 * - attrAdd spends attribute points (SelfState.alloc), more than the free points is refused;
 * - one class skill per class: warrior Heavy Strike on a day-2 hunter (bleed on MonsterState.st), druid Nature
 *   Burst (fx burst), guardian Taunt (guard on SelfState.status), ranger Evasive Roll (server `correct`, moved);
 * - a second scroll unlocks a second class anywhere (after the combat lockout): its own empty alloc and bar, old
 *   class skills kept; C2S classSwitch back restores the old class's alloc and bar.
 * Skills beyond the free first one come from admin grantSkill (scroll learning is covered by S2's tests).
 * The pathScroll success path, numbers (power, damage pipeline, statuses, CC, rarity, save migration) are covered
 * headless in test-rules.ts.
 */
import {
  CLASSES,
  CLASS_SCROLLS,
  HIT_RANGE,
  MONSTERS,
  SKILLS,
  countItem,
  houseDist,
  safeRadius,
  type BuildingState,
  type ClassId,
  type ItemId,
  type MonsterState,
  type SkillId,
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

  /** Gives one class scroll and uses it; resolves on the class change, or returns the refusal toast. */
  async function useScroll(c: Client, name: string, cls: ClassId): Promise<string | null> {
    const item = CLASS_SCROLLS[cls];
    await give(c, name, item, 1);
    const before = countItem(c.me!.inv, item);
    for (let i = 0; i < 15; i++) {
      const mark = c.mark();
      c.send({ t: 'use', slot: c.me!.inv.findIndex((x) => x?.item === item) });
      const res = await c.waitMatch(
        (m) => (m.t === 'snap' && m.me.cls === cls && countItem(m.me.inv, item) === before - 1) || (m.t === 'toast' && /giao chiến|Đã mở khóa lớp/.test(m.text)),
        { since: mark },
      );
      if (res.t === 'snap') return null;
      if (res.t === 'toast' && /Đã mở khóa lớp/.test(res.text)) return res.text;
      await sleep(1000); // combat lockout (an earlier skill cast): retry
    }
    throw new Error(`${name}: the ${cls} scroll was never accepted`);
  }

  await step('classes: a new character has no class but gathers; first look sets lookSet; pathScroll refused before the goal', async () => {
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
      const c = track(await Client.open(await createAccount(admin, name, PASS), name));
      const w = await c.waitFor('welcome', () => true, { timeout: 10_000 });
      assert(w.me.cls === null, `${name}: cls ${w.me.cls}`);
      assert(w.me.lookSet === false && w.me.pathReady === false, `${name}: lookSet ${w.me.lookSet} pathReady ${w.me.pathReady}`);
      const home = w.buildings.find((b) => b.id === w.me.coreId);
      assert(home, `${name}: no house`);
      players.set(cls, { c, name, home });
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
      w.c.send({ t: 'hit', id: plan.node.id });
      await sleep(700);
    }
    assert(!w.c.msgs.slice(mark).some((m) => m.t === 'toast' && /Chọn lớp/.test(m.text)), 'classless hit refused');
    await walkNear(w.c, w.home.x + 0.5, w.home.y + 0.5, 1.5);
    const path = await expectToast(w.c, () => w.c.send({ t: 'pathScroll', cls: 'warrior' }), /Hoàn thành nhiệm vụ/);
    assert(countItem(w.c.me!.inv, 'scroll_warrior') === 0, 'pathScroll gave a scroll too early');
    return `lookSet ${looked.lookSet}; ${plan.node.kind} → +${loot() - before}; "${path}"`;
  });

  await step('classes: class scroll → class unlocked + first skill on the bar, starter items (ranger: bow + arrows), scroll used up, PlayerState.cls; same class refused', async () => {
    const notes: string[] = [];
    for (const [cls, { c, name }] of players) {
      const mark = c.mark();
      const refused = await useScroll(c, name, cls);
      assert(refused === null, `${name}: ${refused}`);
      const me = c.me!;
      for (const item of CLASSES[cls].starter) assert(countItem(me.inv, item) >= 1, `${name}: no starter ${item}`);
      const arrows = countItem(me.inv, 'arrow');
      if (CLASSES[cls].starterArrows) assert(arrows >= CLASSES[cls].starterArrows!, `${name}: ${arrows} arrows`);
      assert(countItem(me.inv, CLASS_SCROLLS[cls]) === 0, `${name}: scroll not used up`);
      const first = CLASSES[cls].skills[0];
      const me1 = await c.waitMe((m) => (m.skills?.[first] ?? 0) === 1 && !!m.skillBar?.includes(first) && m.classes.includes(cls));
      assert(me1.classes.length === 1 && me1.skills?.second_wind === 1, `${name}: classes ${JSON.stringify(me1.classes)} skills ${JSON.stringify(me1.skills)}`);
      await c.waitFor('snap', (s) => s.players.some((p) => p.id === me.id && p.cls === cls), { since: mark });
      notes.push(`${cls}: ${CLASSES[cls].starter.join('+')}${arrows ? ` +${arrows} arrows` : ''}`);
    }
    const r = players.get('ranger')!;
    const again = await useScroll(r.c, r.name, 'ranger');
    assert(again && /Đã mở khóa lớp/.test(again), `same class: ${again}`);
    assert(r.c.me!.cls === 'ranger' && countItem(r.c.me!.inv, 'scroll_ranger') === 1, 'same-class scroll was used');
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
      const { c, name } = players.get('druid')!;
      await prepareSkill(c, name, 'nature_burst', 'wood_staff');
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: c.pos.x + 3, y: c.pos.y });
      const fx = await c.waitFor('fx', (f) => f.kind === 'burst', { since: mark });
      const me = await c.waitMe((m) => (m.skillCd?.nature_burst ?? 0) > 0, { since: mark });
      assert(Math.abs((fx.x ?? 0) - (c.pos.x + 3)) < 0.6, `burst at ${fx.x}`);
      notes.push(`druid burst r ${fx.r}, cd ${me.skillCd?.nature_burst} s`);
    }
    {
      const { c, name } = players.get('guardian')!;
      await prepareSkill(c, name, 'taunt', 'spear');
      const mark = c.mark();
      c.send({ t: 'skill', slot: 0, x: c.pos.x, y: c.pos.y });
      await c.waitFor('fx', (f) => f.kind === 'aura', { since: mark });
      const me = await c.waitMe((m) => !!m.status?.some((s) => s.id === 'guard'), { since: mark });
      notes.push(`guardian ${JSON.stringify(me.status)}`);
    }
    {
      const { c, name, home } = players.get('ranger')!;
      await prepareSkill(c, name, 'evasive_roll', 'bow');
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
    await prepareSkill(c, name, 'heavy_strike', 'stone_axe');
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

  await step('classes: a druid scroll unlocks a 2nd class for the guardian (own alloc + bar, skills kept); classSwitch back restores them', async () => {
    const { c, name } = players.get('guardian')!;
    let mark = c.mark();
    c.send({ t: 'attrAdd', attr: 'vit', n: 2 });
    await c.waitMe((m) => m.alloc.vit === 2, { since: mark });
    const guardBar = JSON.stringify(c.me!.skillBar);
    // The taunt cast earlier counts as combat: useScroll retries until the lockout is over.
    const refused = await useScroll(c, name, 'druid');
    assert(refused === null, `refused: ${refused}`);
    const me = await c.waitMe((m) => m.cls === 'druid' && !!m.skills?.nature_burst);
    assert(me.alloc.vit === 0, `alloc ${JSON.stringify(me.alloc)}`);
    assert(countItem(me.inv, 'wood_staff') >= 1, 'no druid starter staff');
    assert(me.skills?.taunt === 1 && JSON.stringify(me.classes) === JSON.stringify(['guardian', 'druid']), `skills ${JSON.stringify(me.skills)} classes ${JSON.stringify(me.classes)}`);
    assert(!me.skillBar?.includes('taunt') && me.skillBar?.includes('nature_burst'), `druid bar ${JSON.stringify(me.skillBar)}`);
    mark = c.mark();
    c.send({ t: 'classSwitch', cls: 'guardian' });
    const back = await c.waitMe((m) => m.cls === 'guardian', { since: mark });
    assert(back.alloc.vit === 2 && JSON.stringify(back.skillBar) === guardBar, `restored alloc ${JSON.stringify(back.alloc)} bar ${JSON.stringify(back.skillBar)} (want ${guardBar})`);
    return `guardian → druid (staff, empty alloc, own bar), back: vit ${back.alloc.vit}, bar ${guardBar}`;
  });

  await step('classes (round B): a gatherer scroll unlocks a tier E class (Bổ củi free); Deep Dig puts gather_boost on SelfState.status', async () => {
    const { c, name } = players.get('warrior')!;
    // The heavy strike earlier counts as combat: useScroll retries until the lockout is over.
    const refused = await useScroll(c, name, 'gatherer');
    assert(refused === null, `refused: ${refused}`);
    const me = await c.waitMe((m) => m.cls === 'gatherer' && (m.skills?.cleave_chop ?? 0) === 1 && m.classes.includes('warrior'));
    assert(me.skillBar?.includes('cleave_chop'), `bar ${JSON.stringify(me.skillBar)}`);
    await prepareSkill(c, name, 'deep_dig', 'stone_axe');
    const mark = c.mark();
    c.send({ t: 'skill', slot: 0, x: c.pos.x + 1, y: c.pos.y });
    const boosted = await c.waitMe((m) => !!m.status?.some((s) => s.id === 'gather_boost'), { since: mark });
    const st = boosted.status!.find((s) => s.id === 'gather_boost')!;
    return `classes ${JSON.stringify(boosted.classes)}, gather_boost ${st.sec} s ×${1 + st.power}`;
  });

  // Leave the world on the day the earlier modes left it.
  admin.send({ t: 'admin', cmd: 'setDay', day: dayBefore });
  await sleep(200);
  for (const { c } of players.values()) c.close();
  admin.close();
}
