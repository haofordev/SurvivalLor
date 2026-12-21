/**
 * Crafting rule, player list and direct trade smoke steps (shared/trade.ts), called from smoke.ts after shopMode
 * with the server still running: a tool is crafted only while you own none (bag or own house storage,
 * SelfState.stored); the player list (online first with distance / house / biome, offline after); invites
 * (refusals, cooldown, decline, withdraw); an open trade (offers you do not hold refused, stale ready ignored,
 * an offer change clears both ready flags, a full swap of coins + an upgraded tool + wood, a swap that would
 * overflow a bag moves nothing, cancel); a player in a trade cannot be invited; leaving ends the trade.
 */
import {
  BUILDINGS,
  TRADE_INVITE_COOLDOWN_SEC,
  adjustedBuildCost,
  canPlaceOnTile,
  countAtLevel,
  countItem,
  itemUpgradeCost,
  type Cost,
  type ItemId,
  type PlayerListEntry,
  type Slot,
  type TradeState,
} from '../../shared/index';
import { ADMIN_PASSWORD, Client, assert, createAccount, login, selfEffects, sleep, step } from './smoke-lib';

export interface TradeModeContext {
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const PASS = 'pass1234';
const NICK = 'Thương Nhân';

export async function tradeMode(ctx: TradeModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let t1!: Client; // trader1, nickname NICK
  let t2!: Client; // trader2
  let t3: Client | null = null; // trader3: offline for the list, back later
  let house1 = '';
  let lastInviteAt = 0;

  const count = (c: Client, item: ItemId) => countItem(c.me!.inv, item);
  const nameOf = (c: Client) => c.label;

  async function give(to: Client, item: ItemId, qty: number): Promise<void> {
    if (qty <= 0) return;
    const mark = to.mark();
    const before = count(to, item);
    admin.send({ t: 'admin', cmd: 'give', name: nameOf(to), item, qty });
    await to.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  async function topUp(to: Client, cost: Cost): Promise<void> {
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) await give(to, item, qty - count(to, item));
  }

  async function expectError(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => m.level === 'error' && !/^(🤢|🦠)/.test(m.text), { since: mark });
    assert(re.test(t.text), `${c.label}: unexpected toast "${t.text}"`);
    return t.text;
  }

  async function expectOk(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => m.level === 'error' || re.test(m.text), { since: mark });
    assert(t.level !== 'error', `${c.label}: error toast "${t.text}"`);
    return t.text;
  }

  async function playerList(c: Client): Promise<PlayerListEntry[]> {
    const mark = c.mark();
    c.send({ t: 'players' });
    return (await c.waitFor('players', undefined, { since: mark })).list;
  }

  /** The next `trade` message (from `since`) matching `pred`. */
  async function tradeMsg(c: Client, since: number, pred: (t: TradeState | null) => boolean = () => true): Promise<TradeState | null> {
    return (await c.waitFor('trade', (m) => pred(m.trade), { since })).trade;
  }

  /** Waits out the invite cooldown since this smoke's last successful invite. */
  async function inviteCooldown(): Promise<void> {
    const wait = lastInviteAt + TRADE_INVITE_COOLDOWN_SEC * 1000 + 150 - Date.now();
    if (wait > 0) await sleep(wait);
  }

  /** `from` invites `to`, `to` accepts: returns both windows. */
  async function openTrade(from: Client, to: Client): Promise<{ a: TradeState; b: TradeState }> {
    await inviteCooldown();
    const mt = to.mark();
    await expectOk(from, () => from.send({ t: 'tradeInvite', name: nameOf(to) }), /Đã gửi lời mời giao dịch/);
    lastInviteAt = Date.now();
    const inv = await to.waitFor('tradeInvite', undefined, { since: mt });
    const ma = from.mark();
    const mb = to.mark();
    to.send({ t: 'tradeAccept', id: inv.id });
    const a = await tradeMsg(from, ma, (t) => !!t);
    const b = await tradeMsg(to, mb, (t) => !!t);
    return { a: a!, b: b! };
  }

  /** Sends an offer and waits until both sides see revision `rev`. */
  async function offer(c: Client, other: Client, items: Slot[], rev: number): Promise<TradeState> {
    const mc = c.mark();
    const mo = other.mark();
    c.send({ t: 'tradeOffer', items });
    const mine = await tradeMsg(c, mc, (t) => t?.rev === rev);
    await tradeMsg(other, mo, (t) => t?.rev === rev);
    return mine!;
  }

  // ---------------------------------------------------------------- Setup

  await step('trade: admin and three new players (one with a nickname); trader3 leaves again', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome', undefined, { timeout: 10_000 });
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    await admin.waitFor('snap', (s) => s.time.t < wel.dayFraction * 0.5, { since: mark });
    t1 = track(await Client.open(await createAccount(admin, 'trader1', PASS, NICK), 'trader1'));
    const w1 = await t1.waitFor('welcome');
    house1 = w1.me.coreId ?? '';
    assert(house1, 'trader1 has no house');
    t2 = track(await Client.open(await createAccount(admin, 'trader2', PASS), 'trader2'));
    await t2.waitFor('welcome');
    const c3 = track(await Client.open(await createAccount(admin, 'trader3', PASS), 'trader3'));
    await c3.waitFor('welcome');
    c3.close();
    await c3.waitClose();
    return `trader1 at ${w1.x.toFixed(1)},${w1.y.toFixed(1)}, trader2 at ${t2.pos.x.toFixed(1)},${t2.pos.y.toFixed(1)}`;
  });

  // ---------------------------------------------------------------- Crafting rule

  /** Everything is crafted and upgraded at an own building: trader1 builds a workbench next to itself. */
  async function buildBench(): Promise<void> {
    // Build mode: item upgrades need an own workbench within STATION_RANGE.
    const benchCost = adjustedBuildCost(BUILDINGS.workbench.cost, selfEffects(t1.me!));
    await topUp(t1, benchCost);
    const woodBefore = count(t1, 'wood');
    const buildMark = t1.mark();
    const px = Math.floor(t1.pos.x);
    const py = Math.floor(t1.pos.y);
    let built = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const x = px + dx;
      const y = py + dy;
      if (!canPlaceOnTile(t1.world!, x, y)) continue;
      const mark = t1.mark();
      t1.send({ t: 'build', type: 'workbench', x, y });
      built = await Promise.race([
        t1.waitFor('building', (m) => m.b.x === x && m.b.y === y && m.b.type === 'workbench', { since: mark }).then(() => true),
        t1.waitFor('toast', (m) => m.level === 'error', { since: mark }).then(() => false),
      ]);
      if (built) break;
    }
    assert(built, 'trader1 could not build a workbench');
    // Wait for the paid cost in a snapshot, so topUp below does not count stale wood / stone.
    await t1.waitMe((x) => countItem(x.inv, 'wood') <= woodBefore - (benchCost.wood ?? 0), { since: buildMark });
  }

  await step('craft lock: the free starter axe is in the bag, a second stone axe is refused; the bag is unchanged', async () => {
    await topUp(t1, { wood: 12, stone: 8 });
    // Every character gets a stone axe and pickaxe for free (STARTER_TOOLS) on entering the world.
    const me = await t1.waitMe((x) => countItem(x.inv, 'stone_axe') === 1 && countItem(x.inv, 'stone_pickaxe') === 1);
    const ok = 'starter axe and pickaxe in the bag';
    const before = JSON.stringify(me.inv);
    const refused = await expectError(t1, () => t1.send({ t: 'craft', recipe: 'stone_axe' }), /Bạn đã có 🪓 Rìu đá: không chế tạo thêm được/);
    const after = await t1.waitMe(() => true);
    assert(JSON.stringify(after.inv) === before, 'the refused craft changed the bag');
    // Consumables are not limited (at a workbench).
    await buildBench();
    await topUp(t1, { wood: 6, stone: 4, fiber: 4 });
    const arrows0 = count(t1, 'arrow');
    const m1 = t1.mark();
    t1.send({ t: 'craft', recipe: 'arrow' });
    await t1.waitMe((x) => countItem(x.inv, 'arrow') > arrows0, { since: m1 });
    t1.send({ t: 'craft', recipe: 'arrow' });
    await t1.waitMe((x) => countItem(x.inv, 'arrow') > arrows0 + 10, { since: m1 });
    return `"${ok}"; "${refused}"; arrows ${arrows0} -> ${count(t1, 'arrow')}`;
  });

  await step('craft lock: the axe in house storage still blocks crafting and shows in me.stored; taken back', async () => {
    const m0 = t1.mark();
    t1.send({ t: 'chestOpen', id: house1 });
    await t1.waitFor('container', (c) => c.id === house1, { since: m0 });
    const slot = t1.me!.inv.findIndex((s) => s?.item === 'stone_axe');
    const m1 = t1.mark();
    t1.send({ t: 'chestPut', id: house1, invSlot: slot });
    const c1 = await t1.waitFor('container', (c) => c.id === house1 && c.slots.some((s) => s?.item === 'stone_axe'), { since: m1 });
    const me = await t1.waitMe((x) => !!x.stored?.includes('stone_axe') && countItem(x.inv, 'stone_axe') === 0, { since: m1 });
    await topUp(t1, { wood: 6, stone: 4 }); // refused for the rule, not for missing materials
    const refused = await expectError(t1, () => t1.send({ t: 'craft', recipe: 'stone_axe' }), /🪓 Rìu đá của bạn đang ở kho nhà/);
    const after = await t1.waitMe(() => true);
    assert(countItem(after.inv, 'stone_axe') === 0, 'crafted an axe while one was in storage');
    const at = c1.slots.findIndex((s) => s?.item === 'stone_axe');
    const m2 = t1.mark();
    t1.send({ t: 'chestTake', id: house1, chestSlot: at });
    const back = await t1.waitMe((x) => countItem(x.inv, 'stone_axe') === 1 && !x.stored, { since: m2 });
    t1.send({ t: 'chestClose' });
    return `stored ${JSON.stringify(me.stored)}; "${refused}"; taken back, stored ${JSON.stringify(back.stored ?? null)}`;
  });

  await step('trade setup: trader1 upgrades the axe to +1 at its workbench; trader1 has coins, trader2 has wood', async () => {
    await topUp(t1, itemUpgradeCost(1));
    const slot = t1.me!.inv.findIndex((s) => s?.item === 'stone_axe');
    const m0 = t1.mark();
    await expectOk(t1, () => t1.send({ t: 'itemUpgrade', slot }), /^Đã nâng cấp/);
    await t1.waitMe((x) => x.inv[slot]?.lvl === 1, { since: m0 });
    await give(t1, 'coin', 100);
    await give(t2, 'wood', 50);
    return `trader1 coins ${count(t1, 'coin')}, trader2 wood ${count(t2, 'wood')}`;
  });

  // ---------------------------------------------------------------- Player list

  await step('player list: online players first (nearest first, dist / house / biome), offline ones after', async () => {
    let list: PlayerListEntry[] = [];
    for (let i = 0; i < 20; i++) {
      list = await playerList(t1);
      if (list.some((e) => e.name === 'trader3' && !e.online)) break;
      await sleep(200);
    }
    const e1 = list.find((e) => e.name === 'trader1');
    const e2 = list.find((e) => e.name === 'trader2');
    const e3 = list.find((e) => e.name === 'trader3');
    assert(e1 && e2 && e3, `missing entries: ${list.map((e) => e.name).join(', ')}`);
    assert(e1.online && e1.dist === 0 && e1.nick === NICK && e1.home && !!e1.biome && !e1.trading && !e1.dead, `trader1 ${JSON.stringify(e1)}`);
    const d = Math.round(Math.hypot(t1.pos.x - t2.pos.x, t1.pos.y - t2.pos.y));
    assert(e2.online && Math.abs((e2.dist ?? -9) - d) <= 1 && e2.home && !!e2.biome && !('nick' in e2), `trader2 ${JSON.stringify(e2)} (expected dist ${d})`);
    assert(!e3.online && !('dist' in e3) && e3.home && e3.town === null, `trader3 ${JSON.stringify(e3)}`);
    const firstOffline = list.findIndex((e) => !e.online);
    assert(list.slice(firstOffline).every((e) => !e.online), 'an online player after an offline one');
    const online = list.slice(0, firstOffline);
    assert(online.every((e, i) => i === 0 || (e.dist ?? 0) >= (online[i - 1].dist ?? 0)), `online not by distance: ${online.map((e) => e.dist).join(',')}`);
    assert(online[0].name === 'trader1', `nearest is ${online[0].name}`);
    const off = list.slice(firstOffline).map((e) => e.nick ?? e.name);
    assert(off.every((n, i) => i === 0 || off[i - 1].localeCompare(n, 'vi') <= 0), `offline not by name: ${off.join(', ')}`);
    assert(list.some((e) => e.admin), 'no admin entry');
    return `${online.length} online, ${list.length - online.length} offline; trader2 ${e2.dist} tiles, biome ${e2.biome}`;
  });

  // ---------------------------------------------------------------- Invites

  await step('invite refusals: yourself, an offline player, an unknown name', async () => {
    const a = await expectError(t1, () => t1.send({ t: 'tradeInvite', name: 'trader1' }), /chính mình/);
    const b = await expectError(t1, () => t1.send({ t: 'tradeInvite', name: 'trader3' }), /trader3 không online/);
    const c = await expectError(t1, () => t1.send({ t: 'tradeInvite', name: 'nobody_here' }), /Không tìm thấy/);
    return `"${a}"; "${b}"; "${c}"`;
  });

  await step('invite → decline: the inviter is told; a second invite within the cooldown is refused', async () => {
    await inviteCooldown();
    const mt = t2.mark();
    const sent = await expectOk(t1, () => t1.send({ t: 'tradeInvite', name: 'TRADER2' }), /Đã gửi lời mời giao dịch tới trader2/);
    lastInviteAt = Date.now();
    const inv = await t2.waitFor('tradeInvite', undefined, { since: mt });
    assert(inv.from === 'trader1' && inv.fromName === NICK, `invite ${JSON.stringify(inv)}`);
    const cool = await expectError(t1, () => t1.send({ t: 'tradeInvite', name: 'trader2' }), /Đợi/);
    const m1 = t1.mark();
    t2.send({ t: 'tradeDecline', id: inv.id });
    const declined = await t1.waitFor('toast', (t) => /trader2 đã từ chối giao dịch/.test(t.text), { since: m1 });
    const gone = await expectError(t2, () => t2.send({ t: 'tradeAccept', id: inv.id }), /không còn hiệu lực/);
    return `"${sent}"; "${cool}"; "${declined.text}"; "${gone}"`;
  });

  await step('invite → withdraw (tradeCancel without a trade): accepting it is refused', async () => {
    await inviteCooldown();
    const mt = t2.mark();
    await expectOk(t1, () => t1.send({ t: 'tradeInvite', name: 'trader2' }), /Đã gửi lời mời/);
    lastInviteAt = Date.now();
    const inv = await t2.waitFor('tradeInvite', undefined, { since: mt });
    const withdrawn = await expectOk(t1, () => t1.send({ t: 'tradeCancel' }), /Đã rút lời mời giao dịch/);
    const refused = await expectError(t2, () => t2.send({ t: 'tradeAccept', id: inv.id }), /không còn hiệu lực/);
    return `"${withdrawn}"; "${refused}"`;
  });

  // ---------------------------------------------------------------- Open trade

  await step('invite → accept: both sides get an empty trade window (rev 0) naming the other side', async () => {
    const { a, b } = await openTrade(t1, t2);
    assert(a.with === 'trader2' && a.withName === 'trader2' && b.with === 'trader1' && b.withName === NICK, `with ${JSON.stringify([a, b])}`);
    assert(a.id === b.id && a.rev === 0 && !a.mine.length && !a.theirs.length && !a.myReady && !a.theirReady, `window ${JSON.stringify(a)}`);
    const list = await playerList(t1);
    assert(list.find((e) => e.name === 'trader1')?.trading && list.find((e) => e.name === 'trader2')?.trading, 'list does not show trading');
    return `trade ${a.id}`;
  });

  await step('a player in a trade cannot invite or be invited', async () => {
    t3 = track(await Client.open(await login('trader3', PASS), 'trader3'));
    await t3.waitFor('welcome');
    const a = await expectError(t3, () => t3!.send({ t: 'tradeInvite', name: 'trader1' }), new RegExp(`${NICK} đang giao dịch với người khác`));
    await inviteCooldown();
    const b = await expectError(t1, () => t1.send({ t: 'tradeInvite', name: 'trader3' }), /Bạn đang trong một giao dịch khác/);
    return `"${a}"; "${b}"`;
  });

  await step('offers: items not held (or at another level) are refused and the offer stays; more than 8 kinds refused', async () => {
    const m0 = t1.mark();
    const a = await expectError(t1, () => t1.send({ t: 'tradeOffer', items: [{ item: 'coin', qty: 5000 }] }), /Bạn không có đủ đồ để đưa ra/);
    const st = await tradeMsg(t1, m0);
    assert(st && st.rev === 0 && !st.mine.length, `after a refused offer ${JSON.stringify(st)}`);
    const b = await expectError(t1, () => t1.send({ t: 'tradeOffer', items: [{ item: 'stone_axe', qty: 1, lvl: 3 }] }), /không có đủ đồ/);
    const c = await expectError(t1, () => t1.send({ t: 'tradeOffer', items: [{ item: 'stone_axe', qty: 1 }] }), /không có đủ đồ/);
    const nine = (['wood', 'stone', 'fiber', 'coin', 'berries', 'raw_meat', 'cooked_meat', 'bandage', 'arrow'] as ItemId[]).map((item) => ({ item, qty: 1 }));
    const d = await expectError(t1, () => t1.send({ t: 'tradeOffer', items: nine }), /tối đa 8/);
    return `"${a}"; "${b}" / "${c}"; "${d}"`;
  });

  let rev = 0;
  await step('ready for a stale rev is ignored; an offer change clears both ready flags', async () => {
    const giveA: Slot[] = [{ item: 'coin', qty: 20 }, { item: 'coin', qty: 10 }, { item: 'stone_axe', qty: 1, lvl: 1 }];
    const s1 = await offer(t1, t2, giveA, 1);
    assert(JSON.stringify(s1.mine) === JSON.stringify([{ item: 'coin', qty: 30 }, { item: 'stone_axe', qty: 1, lvl: 1 }]), `merged ${JSON.stringify(s1.mine)}`);
    await offer(t2, t1, [{ item: 'wood', qty: 40 }], 2);
    // Stale: rev 1 is gone. trader1 gets its window back, still not ready.
    const m0 = t1.mark();
    t1.send({ t: 'tradeReady', ready: true, rev: 1 });
    const stale = await tradeMsg(t1, m0);
    assert(stale && stale.rev === 2 && !stale.myReady, `stale ready ${JSON.stringify(stale)}`);
    // Current rev: trader2 sees trader1 ready.
    const m1 = t2.mark();
    t1.send({ t: 'tradeReady', ready: true, rev: 2 });
    const seen = await tradeMsg(t2, m1, (t) => !!t?.theirReady);
    assert(seen && seen.rev === 2 && !seen.myReady && JSON.stringify(seen.theirs) === JSON.stringify(s1.mine), `trader2 view ${JSON.stringify(seen)}`);
    // trader2 changes its offer: rev 3, both flags cleared.
    const s3 = await offer(t2, t1, [{ item: 'wood', qty: 45 }], 3);
    const v1 = t1.msgs.filter((m) => m.t === 'trade').at(-1);
    assert(v1?.t === 'trade' && v1.trade && !v1.trade.myReady && !v1.trade.theirReady && !s3.myReady && !s3.theirReady, `flags after the change ${JSON.stringify(v1)}`);
    rev = 3;
    return `rev ${rev}, trader1 offers ${JSON.stringify(s1.mine)}`;
  });

  await step('both ready: coins + the +1 axe go one way, wood the other; the level is kept; trade closed with a toast', async () => {
    // Both already hold a free starter axe (STARTER_TOOLS): count from what they have now.
    const b1 = { coin: count(t1, 'coin'), wood: count(t1, 'wood'), axe: count(t1, 'stone_axe') };
    const b2 = { coin: count(t2, 'coin'), wood: count(t2, 'wood'), axe: count(t2, 'stone_axe') };
    const m1 = t1.mark();
    const m2 = t2.mark();
    t1.send({ t: 'tradeReady', ready: true, rev });
    await tradeMsg(t2, m2, (t) => !!t?.theirReady);
    t2.send({ t: 'tradeReady', ready: true, rev });
    assert((await tradeMsg(t1, m1, (t) => t === null)) === null, 'no trade: null for trader1');
    assert((await tradeMsg(t2, m2, (t) => t === null)) === null, 'no trade: null for trader2');
    const ok1 = await t1.waitFor('toast', (t) => t.text.startsWith('🤝 Giao dịch thành công với trader2'), { since: m1 });
    const ok2 = await t2.waitFor('toast', (t) => t.text.startsWith(`🤝 Giao dịch thành công với ${NICK}`), { since: m2 });
    const me1 = await t1.waitMe((x) => countItem(x.inv, 'stone_axe') === b1.axe - 1, { since: m1 });
    const me2 = await t2.waitMe((x) => countItem(x.inv, 'stone_axe') === b2.axe + 1, { since: m2 });
    assert(countItem(me1.inv, 'coin') === b1.coin - 30 && countItem(me1.inv, 'wood') === b1.wood + 45, `trader1 coin ${b1.coin} -> ${countItem(me1.inv, 'coin')}, wood ${b1.wood} -> ${countItem(me1.inv, 'wood')}`);
    assert(countItem(me2.inv, 'coin') === b2.coin + 30 && countItem(me2.inv, 'wood') === b2.wood - 45, `trader2 coin ${b2.coin} -> ${countItem(me2.inv, 'coin')}, wood ${b2.wood} -> ${countItem(me2.inv, 'wood')}`);
    assert(countAtLevel(me2.inv, 'stone_axe', 1) === 1, `trader2 axe ${JSON.stringify(me2.inv.find((s) => s?.item === 'stone_axe'))}`);
    return `"${ok1.text}" / "${ok2.text}"`;
  });

  await step('a swap that would overflow a full bag moves nothing and clears ready; then cancel', async () => {
    await give(t1, 'clay', 5); // an item trader2 does not hold (the survival kit gives berries)
    // Spears do not stack: fill every empty slot. Read the latest state first (the survival starter kit lands after
    // joining), and accept a partial give, then top up until the bag is full.
    for (let i = 0; i < 4; i++) {
      const me = await t2.waitMe(() => true);
      const empty = me.inv.filter((s) => !s).length;
      if (empty === 0) break;
      const mark = t2.mark();
      const before = count(t2, 'eq_spear_t1');
      admin.send({ t: 'admin', cmd: 'give', name: nameOf(t2), item: 'eq_spear_t1', qty: empty });
      await t2.waitMe((x) => countItem(x.inv, 'eq_spear_t1') > before, { since: mark });
      await sleep(150);
    }
    assert(t2.me!.inv.every((s) => !!s), 'trader2 bag not full');
    const { a } = await openTrade(t1, t2);
    const s1 = await offer(t1, t2, [{ item: 'clay', qty: 5 }], a.rev + 1);
    // Compare without Slot.fresh: food freshness ticks every FRESH_TICK_SEC while the swap is tried.
    const bagKey = (inv: (Slot | null)[]): string => JSON.stringify(inv.map((s) => (s ? { ...s, fresh: undefined } : null)));
    const inv1 = bagKey(t1.me!.inv);
    const inv2 = bagKey(t2.me!.inv);
    const m1 = t1.mark();
    const m2 = t2.mark();
    t1.send({ t: 'tradeReady', ready: true, rev: s1.rev });
    await tradeMsg(t2, m2, (t) => !!t?.theirReady);
    t2.send({ t: 'tradeReady', ready: true, rev: s1.rev });
    const full1 = await t1.waitFor('toast', (t) => t.level === 'error', { since: m1 });
    const full2 = await t2.waitFor('toast', (t) => t.level === 'error', { since: m2 });
    assert(/Giao dịch chưa xong: túi đồ của trader2 không đủ chỗ/.test(full1.text) && full1.text === full2.text, `toasts "${full1.text}" / "${full2.text}"`);
    const st = await tradeMsg(t1, m1, (t) => !!t && !t.myReady && !t.theirReady && t.rev === s1.rev);
    assert(st, 'trade closed after a failed swap');
    await sleep(250);
    const me1 = await t1.waitMe(() => true);
    const me2 = await t2.waitMe(() => true);
    assert(bagKey(me1.inv) === inv1 && bagKey(me2.inv) === inv2, 'a failed swap moved items');
    // Cancel: both windows close, each side gets its toast.
    const c1 = t1.mark();
    const c2 = t2.mark();
    t1.send({ t: 'tradeCancel' });
    assert((await tradeMsg(t1, c1)) === null && (await tradeMsg(t2, c2)) === null, 'cancel did not close both windows');
    const own = await t1.waitFor('toast', (t) => t.text === 'Đã hủy giao dịch', { since: c1 });
    const other = await t2.waitFor('toast', (t) => t.text === `${NICK} đã hủy giao dịch`, { since: c2 });
    return `"${full1.text}"; "${own.text}" / "${other.text}"`;
  });

  await step('leaving the game ends the trade for the other side', async () => {
    await openTrade(t2, t1);
    const m1 = t1.mark();
    t2.close();
    await t2.waitClose();
    assert((await tradeMsg(t1, m1)) === null, 'trader1 window still open');
    const left = await t1.waitFor('toast', (t) => /trader2 đã rời game, giao dịch bị hủy/.test(t.text), { since: m1 });
    const list = await playerList(t1);
    const e1 = list.find((e) => e.name === 'trader1');
    assert(e1 && !e1.trading, 'trader1 still listed as trading');
    return `"${left.text}"`;
  });
}
