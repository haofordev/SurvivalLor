/**
 * Gear and dungeon smoke steps (shared/gear.ts, shared/dungeon.ts), called from smoke.ts after tradeMode with the
 * server still running: the admin wears a full set (equip over the wire, SelfState.equip), opens a dungeon gate
 * where they stand (admin dungeonGate; other players get the landmark), enters (a floor `welcome` carrying
 * `dungeon`, only floor monsters in the snapshots, house actions refused, stairs locked), walks on the floor map
 * without corrections, kills a floor monster (XP, S2C dungeon counts it), leaves (open-world welcome at the gate),
 * comes back (the floor remembers its dead) and disconnects inside (back at the gate on reconnect, gear still worn).
 * The deeper rules (boss rewards, stairs, gate expiry, AI) are covered headless by test-dungeon.ts.
 */
import {
  DUNGEON_FLOORS,
  DUNGEON_MAP_SIZE,
  GEAR_PARTS,
  HIT_RANGE,
  INV_SIZE,
  MONSTERS,
  countItem,
  floorMonsterCount,
  type DungeonView,
  type ItemId,
  type Landmark,
  type MonsterState,
} from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, planPath, sleep, step, walkPath, type Msg } from './smoke-lib';

export interface DungeonModeContext {
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const PASS = 'pass1234';
const SET: ItemId[] = ['eq_ring_t5', 'eq_armor_t5', 'eq_hands_t5', 'eq_feet_t5'];
const FLOOR_KINDS = new Set(['skeleton', 'bat', 'dungeon_lord']);

export async function dungeonMode(ctx: DungeonModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let watcher!: Client;
  let gate!: Landmark;
  let view!: DungeonView;
  let dayBefore = 0;

  const count = (c: Client, item: ItemId) => countItem(c.me!.inv, item);

  async function give(to: Client, label: string, item: ItemId, qty: number): Promise<void> {
    const mark = to.mark();
    const before = count(to, item);
    admin.send({ t: 'admin', cmd: 'give', name: label, item, qty });
    await to.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  async function expectToast(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => re.test(m.text), { since: mark });
    return t.text;
  }

  /** dungeonEnter at the gate; resolves with the floor welcome. */
  async function enterDungeon(floor?: number): Promise<Msg<'welcome'>> {
    const mark = admin.mark();
    admin.send({ t: 'dungeonEnter', id: gate.id, ...(floor ? { floor } : {}) });
    return admin.waitFor('welcome', (w) => !!w.dungeon, { since: mark });
  }

  // ---------------------------------------------------------------- Setup

  await step('gear + dungeon: admin wears a full royal set (equip over the wire), opens a gate where they stand; others get the landmark', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-dungeon'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome', (w) => !w.dungeon, { timeout: 10_000 });
    dayBefore = wel.time.day;
    // The idle admin may have been killed on an earlier night of a full run: equip is ignored while dead.
    if (wel.me.dead) {
      const dm = admin.mark();
      admin.send({ t: 'respawn' });
      await admin.waitMe((me) => !me.dead, { since: dm, timeout: 10_000 });
    }
    // Day 3, daytime: no days 1–2 hunters around the admin, nothing burns, and the dungeon's strength is fixed now.
    let mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' }); // first: from night, dawn moves the day on
    admin.send({ t: 'admin', cmd: 'setDay', day: 3 });
    await admin.waitFor('snap', (s) => s.time.day === 3 && s.time.t < wel.dayFraction * 0.5, { since: mark });
    watcher = track(await Client.open(await createAccount(admin, 'delver1', PASS), 'delver1'));
    await watcher.waitFor('welcome');

    // Free bag room, then the set, a strong sword and bandages.
    const free = admin.me!.inv.filter((s) => !s).length;
    assert(free >= SET.length + 2, `admin bag has only ${free} free slots`);
    for (const id of SET) await give(admin, 'admin', id, 1);
    await give(admin, 'admin', 'eq_sword_t5', 1);
    await give(admin, 'admin', 'bandage', 5);
    // Dungeon monsters hit hard (×DUNGEON_POWER): a level-1 test character (10 HP) dies to one bat; tier-5 gear needs level 30.
    await expectToast(admin, () => admin.send({ t: 'admin', cmd: 'setLevel', name: 'admin', level: 30 }), /lên cấp 30/);
    mark = admin.mark();
    for (const id of SET) {
      const slot = admin.me!.inv.findIndex((s) => s?.item === id);
      admin.send({ t: 'equip', slot });
      await admin.waitMe((me) => GEAR_PARTS.some((p) => me.equip?.[p]?.item === id), { since: admin.mark() });
    }
    const me = admin.me!;
    assert(SET.every((id) => GEAR_PARTS.some((p) => me.equip?.[p]?.item === id)), `equip ${JSON.stringify(me.equip)}`);
    assert(SET.every((id) => !count(admin, id)), 'worn pieces still in the bag');
    const equipToasts = admin.msgs.slice(mark).filter((m) => m.t === 'toast' && m.text.startsWith('Đã trang bị')).length;
    assert(equipToasts === SET.length, `${equipToasts} equip toasts`);
    // The sword into hotbar slot 0, held.
    const sword = admin.me!.inv.findIndex((s) => s?.item === 'eq_sword_t5');
    if (sword !== 0) admin.send({ t: 'swap', from: sword, to: 0 });
    admin.send({ t: 'select', slot: 0 });
    await admin.waitMe((m) => m.inv[0]?.item === 'eq_sword_t5');

    const mw = watcher.mark();
    const toast = await expectToast(admin, () => admin.send({ t: 'admin', cmd: 'dungeonGate' }), /cổng hầm ngục/);
    const lm = await watcher.waitFor('landmark', (m) => m.lm.kind === 'dungeon', { since: mw });
    gate = lm.lm;
    assert(gate.active && gate.sec !== undefined && gate.sec > 1100 && gate.reached === 0 && gate.inside === 0, `landmark ${JSON.stringify(gate)}`);
    assert(Math.hypot(gate.x + 0.5 - admin.pos.x, gate.y + 0.5 - admin.pos.y) < 1.5, 'gate not on the admin tile');
    return `${toast}; ${gate.id} at ${gate.x},${gate.y}`;
  });

  await step('dungeon: enter → floor 1 welcome (48×48, no nodes, `dungeon` view), banner; snaps show only this floor; house actions refused, stairs locked', async () => {
    const mark = admin.mark();
    const wel = await enterDungeon();
    view = wel.dungeon!;
    assert(wel.w === DUNGEON_MAP_SIZE && wel.h === DUNGEON_MAP_SIZE && !wel.nodes.length && !wel.buildings.length && !wel.landmarks.length, 'not a floor welcome');
    assert(view.id === gate.id && view.floor === 1 && view.total === floorMonsterCount(1) + 1 && view.left === view.total && view.inside === 1, JSON.stringify(view));
    const banner = await admin.waitFor('banner', (b) => b.text === `⛓ HẦM NGỤC · TẦNG 1/${DUNGEON_FLOORS}`, { since: mark });
    const snap = await admin.waitFor('snap', undefined, { since: admin.mark() });
    assert(snap.players.length === 1 && snap.players[0].id === wel.you, `players ${snap.players.map((p) => p.name)}`);
    assert(snap.monsters.length > 0 && snap.monsters.every((m) => FLOOR_KINDS.has(m.kind)), `monsters ${snap.monsters.map((m) => m.kind)}`);
    await expectToast(admin, () => admin.send({ t: 'drink' }), /^Không làm được trong hầm ngục$/);
    await expectToast(admin, () => admin.send({ t: 'dungeonDown' }), /^Cầu thang còn khóa/);
    const lm = await watcher.waitFor('landmark', (m) => m.lm.id === gate.id && m.lm.inside === 1);
    return `${view.total} monsters, ${snap.monsters.length} in view; "${banner.sub}"; watcher sees inside ${lm.lm.inside}`;
  });

  await step('dungeon: walk on the floor map (no corrections) and kill a floor monster → XP; S2C dungeon counts it', async () => {
    const mark = admin.mark();
    const xp0 = admin.me!.level * 1e6 + admin.me!.xp;
    const t0 = Date.now();
    let lastHit = 0;
    let lastUse = 0;
    let walked = 0;
    let hits = 0;
    const reach = (m: MonsterState) => Math.hypot(m.x - admin.pos.x, m.y - admin.pos.y) - (MONSTERS[m.kind].radius ?? 0.35);
    const killed = () => admin.msgs.slice(mark).some((m) => m.t === 'dungeon' && m.d.left < view.left);
    while (!killed()) {
      assert(Date.now() - t0 < 45_000, `no kill in 45 s (${hits} hits, walked ${walked} steps)`);
      const me = admin.me!;
      assert(!me.dead, 'the admin died in the dungeon');
      if (me.hp < me.maxHp * 0.5 && Date.now() - lastUse > 800) {
        const b = me.inv.findIndex((s) => s?.item === 'bandage');
        if (b >= 0) admin.send({ t: 'use', slot: b });
        lastUse = Date.now();
      }
      const mons = (admin.lastSnap?.monsters ?? []).filter((m) => m.kind !== 'dungeon_lord').sort((a, b) => reach(a) - reach(b));
      const m = mons[0];
      if (!m) {
        await sleep(100);
        continue;
      }
      if (reach(m) <= HIT_RANGE - 0.35) {
        if (Date.now() - lastHit >= 600) {
          admin.send({ t: 'attack', a: Math.atan2(m.y - admin.pos.y, m.x - admin.pos.x) });
          lastHit = Date.now();
          hits++;
        }
        await sleep(60);
        continue;
      }
      if (reach(m) < 3.5 && !MONSTERS[m.kind].ranged) {
        await sleep(100); // it is coming (archers keep their distance: walk up to them instead)
        continue;
      }
      const path = planPath(admin.world!, admin.pos.x, admin.pos.y, (tx, ty) => Math.hypot(tx + 0.5 - m.x, ty + 0.5 - m.y) <= 1.2);
      assert(path, `no path to the ${m.kind} at ${m.x.toFixed(1)},${m.y.toFixed(1)}`);
      walked += await walkPath(admin, path.slice(0, MONSTERS[m.kind].ranged ? 3 : 6));
    }
    const v = admin.msgs.slice(mark).filter((m): m is Msg<'dungeon'> => m.t === 'dungeon').at(-1)!.d;
    await admin.waitMe((me) => me.level * 1e6 + me.xp > xp0);
    view = v;
    return `${hits} hits, ${walked} pos messages, left ${v.left}/${v.total}`;
  });

  await step('dungeon: leave → open-world welcome at the gate; come back → the floor remembers its dead', async () => {
    let mark = admin.mark();
    admin.send({ t: 'dungeonLeave' });
    const wel = await admin.waitFor('welcome', (w) => !w.dungeon, { since: mark });
    assert(wel.w > DUNGEON_MAP_SIZE && wel.nodes.length > 0, 'not the open world');
    assert(Math.hypot(wel.x - (gate.x + 0.5), wel.y - (gate.y + 0.5)) < 3, `back at ${wel.x},${wel.y}, gate ${gate.x},${gate.y}`);
    const lm = wel.landmarks.find((l) => l.id === gate.id);
    assert(lm && lm.active && lm.reached === 1 && lm.inside === 0, `landmark ${JSON.stringify(lm)}`);
    mark = admin.mark();
    const back = await enterDungeon(1);
    assert(back.dungeon!.left === view.left && back.dungeon!.left < back.dungeon!.total, `left ${back.dungeon!.left}, was ${view.left}`);
    return `left ${back.dungeon!.left}/${back.dungeon!.total}`;
  });

  await step('dungeon: disconnect inside → reconnect at the gate in the open world, gear still worn; unequip puts a piece back in the bag', async () => {
    admin.close();
    await admin.waitClose();
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin-dungeon2'));
    const wel = await admin.waitFor('welcome', undefined, { timeout: 10_000 });
    assert(!wel.dungeon && wel.w > DUNGEON_MAP_SIZE, 'reconnected into a dungeon');
    assert(Math.hypot(wel.x - (gate.x + 0.5), wel.y - (gate.y + 0.5)) < 3, `at ${wel.x},${wel.y}`);
    assert(SET.every((id) => GEAR_PARTS.some((p) => wel.me.equip?.[p]?.item === id)), `equip after reconnect ${JSON.stringify(wel.me.equip)}`);
    const freeBefore = wel.me.inv.filter((s) => !s).length;
    assert(freeBefore > 0 && wel.me.inv.length === INV_SIZE, 'no free slot');
    admin.send({ t: 'unequip', part: 'feet' });
    const me = await admin.waitMe((m) => !m.equip?.feet);
    assert(countItem(me.inv, 'eq_feet_t5') === 1, 'boots not in the bag');
    admin.send({ t: 'admin', cmd: 'setDay', day: Math.max(1, dayBefore) });
    return `${Object.keys(wel.me.equip ?? {}).length} pieces kept`;
  });
}
