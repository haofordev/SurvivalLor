/**
 * Crafting building smoke steps (rework phase 2, shared/stations.ts), called from smoke.ts with the server still running, over
 * real WebSockets: a new character builds a workbench and a forge, crafts at the workbench (with a quantity), is refused away from it,
 * raises the forge to level 2 (BuildingState.lvl, cost paid), smelts iron there, and finds the level again after a server restart.
 * Every rule and refusal is covered headless in test-crafting.ts.
 */
import {
  BUILDINGS,
  HOUSE_LEVELS,
  STATION_RANGE,
  adjustedBuildCost,
  stationMaxHp,
  stationUpgradeCost,
  type BuildingState,
  type CraftStation,
  type ItemId,
  type SelfState,
} from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, enterHouse, leaveHouse, login, placeInside, selfEffects, sleep, startServer, step, stopServer, walkToFurniture } from './smoke-lib';

export interface CraftModeContext {
  /** The server's current data dir (for the restart). */
  dataDir: string;
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const USER = 'crafter';
const PASS = 'pass1234';

export async function craftMode(ctx: CraftModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let pl!: Client;
  let bench!: BuildingState;
  let forge!: BuildingState;
  const count = (me: SelfState, item: string) => me.inv.reduce((n, x) => n + (x?.item === item ? x.qty : 0), 0);

  async function openAdmin(label: string): Promise<void> {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), label));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    await admin.waitFor('welcome', () => true, { timeout: 10_000 });
  }
  /** Gives what is missing for `cost`. */
  async function topUp(cost: Partial<Record<string, number>>): Promise<void> {
    await pl.waitFor('snap', () => true, { since: pl.mark() }); // costs already paid are seen
    for (const [item, qty] of Object.entries(cost)) {
      const have = count(pl.me!, item);
      if (have >= qty!) continue;
      const mark = pl.mark();
      admin.send({ t: 'admin', cmd: 'give', name: USER, item: item as ItemId, qty: qty! - have });
      await pl.waitMe((me) => count(me, item) >= qty!, { since: mark });
    }
  }
  async function expectToast(send: () => void, re: RegExp): Promise<string> {
    const mark = pl.mark();
    send();
    return (await pl.waitFor('toast', (m) => re.test(m.text), { since: mark })).text;
  }
  async function build(type: CraftStation): Promise<BuildingState> {
    await topUp(adjustedBuildCost(BUILDINGS[type].cost, selfEffects(pl.me!)));
    return placeInside(pl, type);
  }

  await step('craft: a new character builds a workbench and a forge (level 1, not in the state) and makes 3 bandages at once', async () => {
    await openAdmin('admin-craft');
    admin.send({ t: 'admin', cmd: 'setDay', day: 3 }); // no hunters outside the home on days 1–2
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    pl = track(await Client.open(await createAccount(admin, USER, PASS), USER));
    await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    await topUp({ fiber: 18 });
    const alone = await expectToast(() => pl.send({ t: 'craft', recipe: 'bandage' }), /Đứng gần Bàn chế tạo/);
    bench = await build('workbench');
    // A forge needs a house of level 2 (character level 4).
    admin.send({ t: 'admin', cmd: 'setLevel', name: USER, level: HOUSE_LEVELS[2].level });
    await pl.waitMe((me) => me.level === HOUSE_LEVELS[2].level);
    await topUp(HOUSE_LEVELS[2].cost);
    const hm = pl.mark();
    pl.send({ t: 'houseUpgrade' });
    const grown = await pl.waitFor('interior', (m) => m.v.level === 2, { since: hm });
    assert(grown.terrain, 'no new layout');
    forge = await build('forge');
    assert(bench.lvl === undefined && forge.lvl === undefined && forge.maxHp === stationMaxHp('forge', 1), `levels ${bench.lvl} ${forge.lvl}`);
    await topUp({ fiber: 18 });
    const mark = pl.mark();
    const fiber = count(pl.me!, 'fiber');
    pl.send({ t: 'craft', recipe: 'bandage', qty: 3 });
    await pl.waitMe((me) => count(me, 'bandage') === 3 && count(me, 'fiber') === fiber - 18, { since: mark });
    const bad = await expectToast(() => pl.send({ t: 'craft', recipe: 'bandage', qty: 51 }), /từ 1 đến 50/);
    return `"${alone}"; "${bad}"`;
  });

  await step('craft: refused away from the building; back at it, it works', async () => {
    await leaveHouse(pl);
    await topUp({ fiber: 6 });
    const refused = await expectToast(() => pl.send({ t: 'craft', recipe: 'bandage' }), /Đứng gần Bàn chế tạo/);
    const up = await expectToast(() => pl.send({ t: 'stationUpgrade', id: bench.id }), /Đứng gần Bàn chế tạo hơn/);
    await enterHouse(pl);
    await walkToFurniture(pl, bench);
    const mark = pl.mark();
    pl.send({ t: 'craft', recipe: 'bandage' });
    await pl.waitMe((me) => count(me, 'bandage') === 4, { since: mark });
    return `"${refused}"; "${up}"`;
  });

  await step('craft: the forge goes to level 2 (character level first, then the cost); iron melts there', async () => {
    const cost = stationUpgradeCost('forge', 2)!;
    await walkToFurniture(pl, forge);
    admin.send({ t: 'admin', cmd: 'setLevel', name: USER, level: 3 });
    await pl.waitMe((me) => me.level === 3);
    await topUp(cost);
    const low = await expectToast(() => pl.send({ t: 'stationUpgrade', id: forge.id }), /Cần nhân vật cấp 4/);
    admin.send({ t: 'admin', cmd: 'setLevel', name: USER, level: 4 });
    admin.send({ t: 'admin', cmd: 'setSmith', name: USER, level: 12 });
    await pl.waitMe((me) => me.level === 4 && me.smith.level === 12);
    const coins = count(pl.me!, 'coin');
    const mark = pl.mark();
    pl.send({ t: 'stationUpgrade', id: forge.id });
    const seen = await pl.waitFor('building', (m) => m.b.id === forge.id && m.b.lvl === 2, { since: mark });
    assert(seen.b.maxHp === stationMaxHp('forge', 2) && seen.b.hp === seen.b.maxHp, `hp ${seen.b.hp}/${seen.b.maxHp}`);
    const t = await pl.waitFor('toast', (m) => /Lò rèn lên cấp 2/.test(m.text), { since: mark });
    await pl.waitMe((me) => count(me, 'coin') === coins - cost.coin!, { since: mark });
    await topUp({ iron_ore: 4, charcoal: 2 });
    const m1 = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'rf_iron', qty: 2 });
    await pl.waitMe((me) => count(me, 'iron_ingot') === 2, { since: m1, timeout: 12_000 });
    return `"${low}"; "${t.text}"`;
  });

  await step('craft: after a server restart the forge is still level 2 and still melts iron', async () => {
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'save' });
    await admin.waitFor('toast', (m) => /lưu/i.test(m.text), { since: m0 });
    await stopServer();
    await startServer(ctx.dataDir);
    await openAdmin('admin-craft2');
    pl = track(await Client.open(await login(USER, PASS), `${USER}2`));
    await pl.waitFor('welcome', () => true, { timeout: 10_000 });
    const m1 = pl.mark();
    await enterHouse(pl);
    const wel = await pl.waitFor('welcome', (m) => !!m.interior, { since: m1 });
    await walkToFurniture(pl, forge);
    const b = wel.buildings.find((x) => x.id === forge.id);
    const w = wel.buildings.find((x) => x.id === bench.id);
    assert(b?.lvl === 2 && b.maxHp === stationMaxHp('forge', 2) && w && w.lvl === undefined, `forge ${JSON.stringify(b)}`);
    await sleep(300);
    await topUp({ iron_ore: 2, charcoal: 1 });
    const mark = pl.mark();
    pl.send({ t: 'smithCraft', recipe: 'rf_iron' });
    await pl.waitMe((me) => count(me, 'iron_ingot') === 3, { since: mark, timeout: 12_000 });
    return `forge ${b.lvl}, ${b.hp}/${b.maxHp} hp`;
  });
}
