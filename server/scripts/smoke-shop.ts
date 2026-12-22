/**
 * NPC shop and item upgrade smoke steps (shared/shop.ts), called from smoke.ts after houseMode with the
 * server still running: buy / sell at a trader NPC (stock-based prices, refusals; traders.ts), stacks above 99, item upgrades (build mode: next to
 * an own workbench the shopper builds by the core; materials, +1 level, more gather power, up to +5), the level kept
 * through core storage and swaps, the market refusing an upgraded item, and sanitizeSlots keeping lvl across save / load.
 * Stamina: slow regen after hits, food and the water flask (sold in the shop) restore it, drinking at water.
 */
import { isSeaWater, zoneAt } from '../../shared/index';
import {
  DRINK_COOLDOWN_SEC,
  DRINK_RANGE,
  HIT_RANGE,
  HOTBAR_SIZE,
  ITEMS,
  ITEM_MAX_LEVEL,
  ITEM_UPGRADE_XP,
  SHOP_MAX_QTY,
  Terrain,
  canGather,
  countItem,
  BUILDINGS,
  STATION_RANGE,
  adjustedBuildCost,
  canPlaceOnTile,
  gatherPowerWith,
  hitCooldown,
  hitDamage,
  houseDist,
  insideClaim,
  itemUpgradeCost,
  nearWater,
  traderBasePrice,
  traderBuyTotal,
  traderSellTotal,
  slotLevel,
  staminaRegenPerSec,
  talentEffects,
  type BuildingState,
  type CollisionWorld,
  type Cost,
  type ItemId,
  type Landmark,
  type NodeKind,
  type NodeState,
  type NpcState,
  type SelfState,
} from '../../shared/index';
import { sanitizeSlots } from '../src/util';
import { ADMIN_PASSWORD, Client, assert, type Msg, createAccount, login, nodeInReach, planPath, planPathToNode, selfEffects, sleep, step, walkPath } from './smoke-lib';

export interface ShopModeContext {
  /** Every client opened (closed at the end by smoke.ts). */
  clients: Client[];
}

const PASS = 'pass1234';
const NAME = 'shopper';

const eff = (me: SelfState) => selfEffects(me);

export async function shopMode(ctx: ShopModeContext): Promise<void> {
  const track = (c: Client) => {
    ctx.clients.push(c);
    return c;
  };
  let admin!: Client;
  let shopper!: Client;
  let house!: BuildingState;
  let tool!: ItemId;
  let kind!: NodeKind;
  let node!: NodeState;
  let plainGain = 0;
  let landmarks: Landmark[] = [];
  let shopperWelcome!: Msg<'welcome'>;

  const count = (item: ItemId) => countItem(shopper.me!.inv, item);
  const toolSlot = () => shopper.me!.inv.findIndex((s) => s?.item === tool);

  /** Admin gives `qty` of `item` to the shopper and waits until it shows up. */
  async function give(item: ItemId, qty: number): Promise<void> {
    if (qty <= 0) return;
    const mark = shopper.mark();
    const before = count(item);
    admin.send({ t: 'admin', cmd: 'give', name: NAME, item, qty });
    await shopper.waitMe((me) => countItem(me.inv, item) >= before + qty, { since: mark });
  }

  async function topUp(cost: Cost): Promise<void> {
    for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) await give(item, qty - count(item));
  }

  async function expectError(c: Client, send: () => void, re: RegExp): Promise<string> {
    const mark = c.mark();
    send();
    // Survival 2026-12-18: illness notices (🤢 sick, 🦠 infected) are error toasts too, and may land at any time.
    const t = await c.waitFor('toast', (m) => m.level === 'error' && !/^(🤢|🦠)/.test(m.text), { since: mark });
    assert(re.test(t.text), `unexpected toast "${t.text}"`);
    return t.text;
  }

  /** Sends a message and waits for the success toast starting with `prefix` (fails on an error toast). */
  async function expectOk(c: Client, send: () => void, prefix: string): Promise<string> {
    const mark = c.mark();
    send();
    const t = await c.waitFor('toast', (m) => m.level === 'error' || m.text.startsWith(prefix), { since: mark });
    assert(t.level !== 'error', `error toast "${t.text}"`);
    return t.text;
  }

  /** Walks the shopper to the nearest tile whose center satisfies `goal`. */
  async function walkTo(goal: (cx: number, cy: number) => boolean, what: string): Promise<void> {
    const path = planPath(shopper.world!, shopper.pos.x, shopper.pos.y, (tx, ty) => goal(tx + 0.5, ty + 0.5));
    assert(path, `no path to ${what}`);
    await walkPath(shopper, path);
  }

  const inClaim = (x: number, y: number) => insideClaim(house, x, y);
  /** The workbench the shopper builds next to its core (item upgrades need one in STATION_RANGE). */
  let bench: { x: number; y: number } | null = null;
  /** Next to the workbench (once built) and the core (storage range). */
  const walkInside = () =>
    walkTo(
      (x, y) => houseDist(house, x, y) < 3 && (!bench || Math.hypot(x - bench.x - 0.5, y - bench.y - 0.5) < STATION_RANGE - 0.7),
      'next to the core and the workbench',
    );

  /** Walks next to `node`, hits it once with the held tool and returns how many units it dropped. */
  async function hitNode(): Promise<number> {
    // Same reach margin as smoke-lib's nodeInReach, for this node only.
    await walkTo((x, y) => Math.hypot(node.x - Math.floor(x), node.y - Math.floor(y)) <= HIT_RANGE + 0.5 - 0.2, `node ${node.id}`);
    const drop: ItemId = kind === 'tree' ? 'wood' : 'stone';
    const before = count(drop);
    const mark = shopper.mark();
    shopper.send({ t: 'hit', id: node.id });
    const me = await shopper.waitMe((x) => countItem(x.inv, drop) > before, { since: mark });
    await sleep(800); // tool cooldown before any next hit
    return countItem(me.inv, drop) - before;
  }

  // ---------------------------------------------------------------- Setup

  await step('shop: admin and a new player join in day time', async () => {
    admin = track(await Client.open(await login('admin', ADMIN_PASSWORD), 'admin'));
    const st = await admin.waitFor('status');
    if (!st.open) admin.send({ t: 'admin', cmd: 'open' });
    const wel = await admin.waitFor('welcome', undefined, { timeout: 10_000 });
    const mark = admin.mark();
    admin.send({ t: 'admin', cmd: 'setTime', value: 'day' });
    await admin.waitFor('snap', (s) => s.time.t < wel.dayFraction * 0.5, { since: mark });
    shopper = track(await Client.open(await createAccount(admin, NAME, PASS), NAME));
    const w = await shopper.waitFor('welcome');
    shopperWelcome = w;
    const h = w.buildings.find((b) => b.id === w.me.coreId);
    assert(h, 'shopper has no house');
    house = h;
    landmarks = w.landmarks;
    assert(inClaim(w.x, w.y), 'shopper spawned outside its claim');
    return `house ${h.x},${h.y} (${h.biome}), wheel ${w.me.wheel ? `${w.me.wheel.talent} ${w.me.wheel.tier}` : "none"}`;
  });

  // ---------------------------------------------------------------- Shop

  // Economy round (2026-12-18): the shop is a trader NPC's (traders.ts). The shopper is admin-teleported next to a
  // trader it knows (welcome.npcs), trades water (every trader sells it), then is teleported back home.
  let trader!: NpcState;
  /** Admin teleports the shopper to (x, y) and waits for the correction. */
  async function teleportShopper(x: number, y: number): Promise<void> {
    const mark = shopper.mark();
    admin.send({ t: 'admin', cmd: 'teleport', x, y, name: NAME });
    await shopper.waitFor('correct', (m) => Math.hypot(m.x - x, m.y - y) < 3, { since: mark });
  }
  /** Living NPCs walk: stand next to where the trader is now. */
  async function nearTrader(): Promise<void> {
    const snap = await shopper.waitFor('snap', (m) => !!m.npcs?.some((x) => x.id === trader.id), { since: shopper.mark() });
    const at = snap.npcs!.find((x) => x.id === trader.id)!;
    if (Math.hypot(at.x - shopper.pos.x, at.y - shopper.pos.y) > 1.2) await teleportShopper(at.x + 0.6, at.y);
  }
  async function openTrader(): Promise<Msg<'trader'>> {
    await nearTrader();
    const mark = shopper.mark();
    shopper.send({ t: 'traderOpen', npc: trader.id });
    return shopper.waitFor('trader', (m) => m.npc === trader.id, { since: mark });
  }
  const waterOf = (v: Msg<'trader'>) => v.stock.find((e) => e.item === 'water')!;

  await step('shop: refused away from a trader; next to one, buying costs traderBuyTotal and takes from its stock', async () => {
    // Rework phase 5: prefer a start-zone trader (outpost traders sit in level-gated zones).
    const traders = shopperWelcome.npcs?.filter((n) => n.role === 'trader') ?? [];
    const t = traders.find((n) => zoneAt(n.x, n.y, shopperWelcome.w, shopperWelcome.h) === 'start') ?? traders[0];
    assert(t, 'the shopper knows no trader');
    trader = t;
    await give('coin', 100);
    const far = await expectError(shopper, () => shopper.send({ t: 'shopBuy', item: 'water', qty: 1, npc: trader.id }), /Lại gần/);
    await teleportShopper(trader.x + 1, trader.y);
    const snap = await shopper.waitFor('snap', (m) => !!m.npcs?.some((x) => x.id === trader.id), { since: shopper.mark() });
    const at = snap.npcs!.find((x) => x.id === trader.id)!; // living NPCs walk
    await teleportShopper(at.x + 0.6, at.y);
    const v = await openTrader();
    const w = waterOf(v);
    assert(w && w.stock > 2, `water stock ${JSON.stringify(w)}`);
    const base = traderBasePrice('water')!;
    const cost = traderBuyTotal(base, w.stock, w.max, 2, eff(shopper.me!).shopBuyMult);
    const coins0 = count('coin');
    const water0 = count('water');
    const mark = shopper.mark();
    const text = await expectOk(shopper, () => shopper.send({ t: 'shopBuy', item: 'water', qty: 2, npc: trader.id }), 'Đã mua').catch(async (err) => {
      const sn = await shopper.waitFor('snap', () => true, { since: shopper.mark() });
      const tn = sn.npcs?.find((x) => x.id === trader.id);
      throw new Error(`${(err as Error).message}; shopper ${shopper.pos.x.toFixed(1)},${shopper.pos.y.toFixed(1)} trader ${tn ? `${tn.x.toFixed(1)},${tn.y.toFixed(1)}` : 'not in snap'} (welcome ${trader.x},${trader.y})`);
    });
    await shopper.waitMe((me) => countItem(me.inv, 'coin') === coins0 - cost && countItem(me.inv, 'water') === water0 + 2, { since: mark });
    const v2 = await shopper.waitFor('trader', (m) => m.npc === trader.id && waterOf(m).stock === w.stock - 2, { since: mark });
    const refused = await expectError(shopper, () => shopper.send({ t: 'shopBuy', item: 'water', qty: SHOP_MAX_QTY, npc: trader.id }), /chỉ còn/);
    const me = await shopper.waitMe(() => true);
    assert(countItem(me.inv, 'coin') === coins0 - cost, 'refused buy changed the inventory');
    return `${trader.name} (${v.region}): "${far}"; "${text}"; stock ${w.stock} → ${waterOf(v2).stock}; "${refused}"`;
  });

  await step('shop: selling pays less than buying and refills the stock; coin / relic / qty 0 / qty 10000 / not held refused', async () => {
    const v = await openTrader();
    const w = waterOf(v);
    const gain = traderSellTotal(traderBasePrice('water')!, w.stock, w.max, 2, eff(shopper.me!).shopSellMult);
    const coins0 = count('coin');
    const water0 = count('water');
    assert(water0 >= 2, `only ${water0} water`);
    const mark = shopper.mark();
    const text = await expectOk(shopper, () => shopper.send({ t: 'shopSell', item: 'water', qty: 2, npc: trader.id }), 'Đã bán');
    await shopper.waitMe((me) => countItem(me.inv, 'coin') === coins0 + gain && countItem(me.inv, 'water') === water0 - 2, { since: mark });
    await give('relic', 1);
    const npc = trader.id;
    const errs = [
      await expectError(shopper, () => shopper.send({ t: 'shopSell', item: 'coin', qty: 1, npc }), /không mua bán/),
      await expectError(shopper, () => shopper.send({ t: 'shopSell', item: 'relic', qty: 1, npc }), /không mua bán/),
      await expectError(shopper, () => shopper.send({ t: 'shopSell', item: 'water', qty: 0, npc }), /Số lượng/),
      await expectError(shopper, () => shopper.send({ t: 'shopSell', item: 'water', qty: SHOP_MAX_QTY + 1, npc }), /Số lượng/),
      await expectError(shopper, () => shopper.send({ t: 'shopBuy', item: 'water', qty: 0, npc }), /Số lượng/),
      await expectError(shopper, () => shopper.send({ t: 'shopSell', item: 'bandage', qty: 5, npc }), /Không đủ/),
    ];
    const me = await shopper.waitMe(() => true);
    assert(countItem(me.inv, 'coin') === coins0 + gain && countItem(me.inv, 'relic') === 1, 'a refused sale changed the inventory');
    await teleportShopper(house.x + 1.5, house.y + 0.5);
    return `"${text}"; ${errs.length} refusals, e.g. "${errs[0]}" / "${errs[2]}"`;
  });

  await step('stacks: admin gives 500 wood into a single slot; give 10000 refused', async () => {
    const wood0 = count('wood');
    await give('wood', 500);
    const stacks = shopper.me!.inv.filter((s) => s?.item === 'wood');
    assert(stacks.length === 1 && stacks[0]!.qty === wood0 + 500, `wood stacks ${JSON.stringify(stacks)}`);
    const refused = await expectError(admin, () => admin.send({ t: 'admin', cmd: 'give', name: NAME, item: 'wood', qty: 10_000 }), /9999/);
    return `one stack of ${stacks[0]!.qty}; "${refused}"`;
  });

  // ---------------------------------------------------------------- Item upgrades

  await step('upgrade: a plain tool gathers its base power per hit', async () => {
    // The nearest full tree or rock within the day-1 safe zone; the matching tool.
    const w = shopper.world!;
    let found = null as NodeState | null;
    const path = planPath(w, shopper.pos.x, shopper.pos.y, (tx, ty) => {
      if (houseDist(house, tx + 0.5, ty + 0.5) > 15) return false;
      return (found = nodeInReach(w.nodes, w.w, tx, ty, ['tree', 'rock'], 20)) !== null;
    });
    assert(path && found, 'no full tree or rock near the house');
    node = found;
    kind = node.kind;
    tool = kind === 'tree' ? 'stone_axe' : 'stone_pickaxe';
    // Every character already has a free axe and pickaxe (STARTER_TOOLS); keep it to exactly one copy.
    if (countItem(shopper.me!.inv, tool) === 0) await give(tool, 1);
    let slot = toolSlot();
    if (slot >= HOTBAR_SIZE) {
      const m0 = shopper.mark();
      shopper.send({ t: 'swap', from: slot, to: 0 });
      await shopper.waitMe((me) => me.inv[0]?.item === tool, { since: m0 });
      slot = 0;
    }
    const m1 = shopper.mark();
    shopper.send({ t: 'select', slot });
    await shopper.waitMe((me) => me.sel === slot, { since: m1 });
    plainGain = await hitNode();
    const want = gatherPowerWith(tool, kind, eff(shopper.me!), 0);
    assert(plainGain === want, `plain ${tool} gave ${plainGain}, expected ${want}`);
    return `${tool} on ${kind} ${node.id}: +${plainGain}`;
  });

  await step('upgrade: refused without a workbench near; the shopper builds one by the core; refused without materials there', async () => {
    await walkInside();
    await topUp(itemUpgradeCost(1));
    const outside = await expectError(shopper, () => shopper.send({ t: 'itemUpgrade', slot: toolSlot() }), /Bàn chế tạo/);
    // Build a workbench on a free tile next to the shopper.
    const cost = adjustedBuildCost(BUILDINGS.workbench.cost, eff(shopper.me!));
    await topUp(cost);
    const w = shopper.world!;
    const px = Math.floor(shopper.pos.x);
    const py = Math.floor(shopper.pos.y);
    const tiles: { x: number; y: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && canPlaceOnTile(w, px + dx, py + dy)) tiles.push({ x: px + dx, y: py + dy });
    tiles.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py));
    for (const t of tiles) {
      const mark = shopper.mark();
      shopper.send({ t: 'build', type: 'workbench', x: t.x, y: t.y });
      const ok = await Promise.race([
        shopper.waitFor('building', (m) => m.b.x === t.x && m.b.y === t.y && m.b.type === 'workbench', { since: mark }).then(() => true),
        shopper.waitFor('toast', (m) => m.level === 'error', { since: mark }).then(() => false),
      ]);
      if (ok) {
        bench = t;
        break;
      }
    }
    assert(bench, 'no tile for a workbench next to the shopper');
    await walkInside();
    await topUp(itemUpgradeCost(1));
    const stone = count('stone');
    if (stone >= itemUpgradeCost(1).stone!) {
      // Economy round: no shop here (traders only), so the shopper throws its stone away (C2S discard).
      const mark = shopper.mark();
      shopper.me!.inv.forEach((sl, i) => {
        if (sl?.item === 'stone') shopper.send({ t: 'discard', slot: i, qty: sl.qty });
      });
      await shopper.waitMe((me) => countItem(me.inv, 'stone') === 0, { since: mark });
    }
    const missing = await expectError(shopper, () => shopper.send({ t: 'itemUpgrade', slot: toolSlot() }), /Thiếu nguyên liệu/);
    assert(slotLevel(shopper.me!.inv[toolSlot()]) === 0, 'a refused upgrade raised the level');
    return `"${outside}"; "${missing}"`;
  });

  await step('upgrade: next to the workbench +1 (cost paid, XP, toast)', async () => {
    const cost = itemUpgradeCost(1);
    await topUp(cost);
    const slot = toolSlot();
    const before = { wood: count('wood'), stone: count('stone'), coin: count('coin'), xp: shopper.me!.xp, level: shopper.me!.level };
    const mark = shopper.mark();
    const text = await expectOk(shopper, () => shopper.send({ t: 'itemUpgrade', slot }), 'Đã nâng cấp');
    const me = await shopper.waitMe((x) => x.inv[slot]?.lvl === 1, { since: mark });
    for (const item of ['wood', 'stone', 'coin'] as const) {
      assert(countItem(me.inv, item) === before[item] - cost[item]!, `${item} ${before[item]} -> ${countItem(me.inv, item)}, cost ${cost[item]}`);
    }
    assert(me.level > before.level || me.xp === before.xp + ITEM_UPGRADE_XP, `xp ${before.xp} -> ${me.xp}`);
    const dmg = `${hitDamage(tool, eff(me), 0)} → ${hitDamage(tool, eff(me), 1)}`;
    assert(text.includes('+1') && text.includes(dmg), `toast "${text}" lacks +1 / ${dmg}`);
    return text;
  });

  await step('upgrade: the +1 tool gathers more per hit than the plain one', async () => {
    const gain = await hitNode();
    const want = gatherPowerWith(tool, kind, eff(shopper.me!), 1);
    assert(gain === want && gain > plainGain, `+1 ${tool} gave ${gain} (plain ${plainGain}, expected ${want})`);
    return `plain +${plainGain} → upgraded +${gain}`;
  });

  await step('upgrade: the level survives core storage put / take and a swap', async () => {
    await walkInside();
    const slot = toolSlot();
    const m0 = shopper.mark();
    shopper.send({ t: 'chestOpen', id: house.id });
    await shopper.waitFor('container', (c) => c.id === house.id, { since: m0 });
    const m1 = shopper.mark();
    shopper.send({ t: 'chestPut', id: house.id, invSlot: slot });
    const c1 = await shopper.waitFor('container', (c) => c.id === house.id && c.slots.some((s) => s?.item === tool), { since: m1 });
    const at = c1.slots.findIndex((s) => s?.item === tool);
    assert(c1.slots[at]!.lvl === 1, `stored ${JSON.stringify(c1.slots[at])}`);
    const m2 = shopper.mark();
    shopper.send({ t: 'chestTake', id: house.id, chestSlot: at });
    const me = await shopper.waitMe((x) => x.inv.some((s) => s?.item === tool), { since: m2 });
    const back = me.inv.find((s) => s?.item === tool)!;
    assert(back.lvl === 1, `taken back ${JSON.stringify(back)}`);
    shopper.send({ t: 'chestClose' });
    const from = toolSlot();
    const to = from === HOTBAR_SIZE - 1 ? 0 : HOTBAR_SIZE - 1;
    const m3 = shopper.mark();
    shopper.send({ t: 'swap', from, to });
    const me2 = await shopper.waitMe((x) => x.inv[to]?.item === tool, { since: m3 });
    assert(me2.inv[to]!.lvl === 1, `after swap ${JSON.stringify(me2.inv[to])}`);
    return `stored ${JSON.stringify(c1.slots[at])}, taken back, swapped ${from} → ${to}`;
  });

  await step(`upgrade: up to +${ITEM_MAX_LEVEL} (relics from +4), then refused at max`, async () => {
    let text = '';
    for (let lvl = 2; lvl <= ITEM_MAX_LEVEL; lvl++) {
      await topUp(itemUpgradeCost(lvl));
      const slot = toolSlot();
      const mark = shopper.mark();
      text = await expectOk(shopper, () => shopper.send({ t: 'itemUpgrade', slot }), 'Đã nâng cấp');
      await shopper.waitMe((x) => x.inv[slot]?.lvl === lvl, { since: mark });
    }
    const dmg = hitDamage(tool, eff(shopper.me!), ITEM_MAX_LEVEL);
    assert(text.includes(`+${ITEM_MAX_LEVEL}`) && text.includes(`→ ${dmg}`), `last toast "${text}" (damage ${dmg})`);
    await topUp(itemUpgradeCost(ITEM_MAX_LEVEL));
    const max = await expectError(shopper, () => shopper.send({ t: 'itemUpgrade', slot: toolSlot() }), /tối đa/);
    return `"${text}"; "${max}"`;
  });

  await step('market: posting the only, upgraded copy is refused', async () => {
    assert(countItem(shopper.me!.inv, tool) === 1, `shopper holds ${countItem(shopper.me!.inv, tool)} ${tool}`);
    const refused = await expectError(
      shopper,
      () => shopper.send({ t: 'marketPost', give: { item: tool, qty: 1 }, want: { item: 'coin', qty: 5 } }),
      /đã nâng cấp/,
    );
    const me = await shopper.waitMe(() => true);
    assert(slotLevel(me.inv.find((s) => s?.item === tool)) === ITEM_MAX_LEVEL, 'the upgraded item left the inventory');
    return refused;
  });

  await step('save / load: sanitizeSlots keeps a valid lvl only on upgradeable items', async () => {
    const raw = [
      { item: 'stone_axe', qty: 1, lvl: 3 },
      { item: 'wood', qty: 5, lvl: 2 },
      { item: 'eq_sword_t1', qty: 1, lvl: 99 },
      { item: 'eq_spear_t1', qty: 1, lvl: 0 },
      { item: 'eq_bow_t1', qty: 1, lvl: '2' },
      { item: 'stone_pickaxe', qty: 1, lvl: 2.7 },
      { item: 'wood', qty: 12_000 },
    ];
    const out = sanitizeSlots(raw, raw.length);
    const lv = out.map((s) => s?.lvl);
    assert(lv[0] === 3 && lv[2] === ITEM_MAX_LEVEL && lv[5] === 2, `levels ${JSON.stringify(lv)}`);
    assert(!('lvl' in out[1]!) && !('lvl' in out[3]!) && !('lvl' in out[4]!), `stray lvl ${JSON.stringify(out)}`);
    assert(out[6]!.qty === 9999, `stack cap ${out[6]!.qty}`);
    return JSON.stringify(lv);
  });

  // ---------------------------------------------------------------- Stamina: slow regen, food, water

  /** A stamina goal well below `max`: 40 under it, or half of it for a low-level character (max = 10 × level). */
  const lowStamina = (max: number) => max - Math.min(40, Math.floor(max / 2));

  /** Hits nearby nodes (walking to the next one when needed) until stamina is at most `goal`. */
  /** Holds an item that gathers `kind` (trees and rocks need their tool): selects it, or swaps it into the selected slot. */
  async function holdFor(kind: NodeKind): Promise<void> {
    const me = shopper.me!;
    if (canGather(me.inv[me.sel]?.item ?? null, kind)) return;
    const slot = me.inv.findIndex((s) => s !== null && canGather(s.item, kind));
    assert(slot >= 0, `nothing in the bag gathers ${kind}`);
    const mark = shopper.mark();
    if (slot < HOTBAR_SIZE) {
      shopper.send({ t: 'select', slot });
      await shopper.waitMe((x) => x.sel === slot, { since: mark });
    } else {
      const to = me.sel;
      shopper.send({ t: 'swap', from: slot, to });
      await shopper.waitMe((x) => canGather(x.inv[to]?.item ?? null, kind), { since: mark });
    }
  }

  /** Hits the nearest node of any kind, holding the matching tool, until stamina drops to `goal`. */
  async function spendStamina(goal: number): Promise<SelfState> {
    const spendMark = shopper.mark();
    // Gathering gives XP, and each level up adds 10 stamina: allow plenty of hits.
    for (let i = 0; i < 250; i++) {
      let me = await shopper.waitMe(() => true);
      if (me.dead) {
        // Killed while hitting (wolves; a low-level bot just stands there): respawn at home and go on.
        await ensureAlive();
        me = await shopper.waitMe(() => true);
      }
      if (me.stamina <= goal) return me;
      const w = shopper.world!;
      // Low-yield nodes first: an upgraded pickaxe on rocks gives so much XP that level ups (+10 stamina) outrun the hits.
      const LOW: NodeKind[] = ['bush', 'herb', 'mushroom', 'sand', 'clay'];
      let n = nodeInReach(w.nodes, w.w, Math.floor(shopper.pos.x), Math.floor(shopper.pos.y), LOW);
      if (!n) {
        const plan = planPathToNode(w, w.nodes, shopper.pos.x, shopper.pos.y, LOW) ?? planPathToNode(w, w.nodes, shopper.pos.x, shopper.pos.y);
        assert(plan, 'no node left to hit');
        await walkPath(shopper, plan.path);
        n = plan.node;
      }
      await holdFor(n.kind);
      const held = shopper.me!.inv[shopper.me!.sel]?.item ?? null;
      shopper.send({ t: 'hit', id: n.id });
      await sleep(hitCooldown(held, eff(me)) * 1000 + 60);
    }
    const toasts = [...new Set(shopper.msgs.slice(spendMark).filter((m) => m.t === 'toast').map((m) => (m as { text: string }).text))];
    throw new Error(`stamina stayed above ${goal} (now ${shopper.me!.stamina}/${shopper.me!.maxStamina}; toasts: ${toasts.slice(0, 5).join(' | ') || 'none'})`);
  }

  async function ensureAlive(): Promise<void> {
    if (!(await shopper.waitMe(() => true)).dead) return;
    const mark = shopper.mark();
    shopper.send({ t: 'respawn' });
    await shopper.waitFor('correct', undefined, { since: mark });
    await shopper.waitMe((x) => !x.dead, { since: mark });
  }

  /** Uses one `item` from the inventory and returns the state once it is gone from the stack. */
  async function useOne(item: ItemId): Promise<SelfState> {
    const slot = shopper.me!.inv.findIndex((s) => s?.item === item);
    assert(slot >= 0, `no ${item}`);
    const before = count(item);
    const mark = shopper.mark();
    shopper.send({ t: 'use', slot });
    try {
      return await shopper.waitMe((x) => countItem(x.inv, item) === before - 1, { since: mark });
    } catch (e) {
      const toasts = shopper.msgs.slice(mark).filter((m) => m.t === 'toast').map((m) => (m as { text: string }).text);
      throw new Error(`use ${item} failed (${toasts.join(' | ') || 'no toast'}): ${(e as Error).message}`);
    }
  }

  await step('stamina: spent by hits, not back to full 3 s later (refills in about a minute)', async () => {
    // Days 1–2 send hunters after anyone outside the small safe zone, and the nodes may lie outside it.
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'setDay', day: 3 });
    await admin.waitFor('toast', (t) => /Đã đặt ngày 3/.test(t.text), { since: m0 });
    await walkInside();
    const max = (await shopper.waitMe(() => true)).maxStamina;
    const me1 = await spendStamina(lowStamina(max));
    await sleep(3000);
    const me2 = await shopper.waitMe(() => true);
    const rate = staminaRegenPerSec(eff(me2));
    assert(me2.stamina < max - 3, `stamina back to ${me2.stamina}/${max} 3 s after hitting`);
    assert(me2.stamina - me1.stamina <= rate * 3.5 + 1, `regen ${me1.stamina} -> ${me2.stamina} in ~3 s (rate ${rate.toFixed(2)}/s)`);
    return `${me1.stamina} -> ${me2.stamina} of ${max} in 3 s (${rate.toFixed(2)}/s)`;
  });

  await step('stamina: cooked meat restores it; the flask restores it and gives the bottle back', async () => {
    await give('cooked_meat', 1);
    const s0 = shopper.me!.stamina;
    const max = shopper.me!.maxStamina;
    const meat = await useOne('cooked_meat');
    const meatWant = Math.min((ITEMS.cooked_meat.stamina! / 100) * max, max - s0); // fix round: % of max
    assert(meat.stamina >= s0 + meatWant - 0.5, `cooked meat: stamina ${s0} -> ${meat.stamina}, expected +${meatWant}`);

    // Economy round: water is bought at traders (shop steps above); here the admin gives it.
    assert(traderBasePrice('water') !== null, 'traders do not sell water');
    const water0 = count('water'); // new characters get 2 clean water in the survival kit
    await give('water', 2);
    const bought = `${count('water')} water`;

    const s1 = (await spendStamina(lowStamina(max))).stamina;
    const bottles0 = count('empty_bottle');
    const water = await useOne('water');
    assert(water.stamina >= Math.min(max, s1 + (ITEMS.water.stamina! / 100) * max) - 0.5, `water flask: stamina ${s1} -> ${water.stamina}`);
    // Survival 2026-12-18: clean water also quenches thirst and gives the empty bottle back; it is refused only when
    // both stamina and thirst are full, so the old "refused when stamina is full" check is gone.
    assert(countItem(water.inv, 'empty_bottle') === bottles0 + 1, 'no empty bottle back after drinking');
    assert(countItem(water.inv, 'water') === water0 + 1, 'water count wrong after one drink');
    return `meat ${s0} -> ${meat.stamina}; "${bought}"; flask ${s1} -> ${water.stamina}, thirst ${water.thirst}/${water.maxThirst}`;
  });

  await step('drink: refused away from water; at the water stamina is full again', async () => {
    const m0 = admin.mark();
    admin.send({ t: 'admin', cmd: 'setDay', day: 3 }); // days 1–2 send hunters after anyone far from home
    await admin.waitFor('toast', (t) => /Đã đặt ngày 3/.test(t.text), { since: m0 });
    const w = shopper.world!;
    if (nearWater(w, shopper.pos.x, shopper.pos.y, DRINK_RANGE + 0.5)) await walkTo((x, y) => !nearWater(w, x, y, DRINK_RANGE + 0.5), 'a dry tile');
    await spendStamina(lowStamina(shopper.me!.maxStamina));
    // Spending stamina can walk to a tree by the water (or the sea at the map edge): step back to a dry tile.
    if (nearWater(w, shopper.pos.x, shopper.pos.y, DRINK_RANGE + 0.5)) await walkTo((x, y) => !nearWater(w, x, y, DRINK_RANGE + 0.5), 'a dry tile');
    const refused = await expectError(shopper, () => shopper.send({ t: 'drink' }), /Không có nước ở gần/);
    await sleep(DRINK_COOLDOWN_SEC * 1000 + 100);

    // Path search keeps away from nests and the boss lair (their guards attack): those tiles count as water there.
    const safe: CollisionWorld = {
      w: w.w,
      h: w.h,
      terrainAt: (x, y) => (landmarks.some((l) => Math.hypot(l.x - x, l.y - y) < 16) ? Terrain.Water : w.terrainAt(x, y)),
      nodeAt: (x, y) => w.nodeAt(x, y),
      buildingAt: (x, y) => w.buildingAt(x, y),
    };
    // Survival 2026-12-18: sea water (near the map edge) is refused; look for a lake tile only, with no sea in reach.
    const nearFresh = (x: number, y: number, r: number): boolean => {
      let fresh = false;
      for (let ty = Math.floor(y - r - 1); ty <= Math.floor(y + r + 1); ty++) {
        for (let tx = Math.floor(x - r - 1); tx <= Math.floor(x + r + 1); tx++) {
          if (tx < 0 || ty < 0 || tx >= w.w || ty >= w.h || w.terrainAt(tx, ty) !== Terrain.Water) continue;
          if (isSeaWater(tx, ty, w.w, w.h)) return false;
          const dx = Math.max(tx - x, 0, x - (tx + 1));
          const dy = Math.max(ty - y, 0, y - (ty + 1));
          if (dx * dx + dy * dy <= r * r) fresh = true;
        }
      }
      return fresh;
    };
    let tiles = 0;
    for (let attempt = 0; ; attempt++) {
      const path = planPath(safe, shopper.pos.x, shopper.pos.y, (tx, ty) => nearFresh(tx + 0.5, ty + 0.5, DRINK_RANGE - 0.2));
      // Survival 2026-12-18: only lakes count now (no sea); some maps have none reachable from this house away from
      // the nests. Lake drinking is covered by test-survival, so note it and stop here.
      if (!path) return `"${refused}"; no lake reachable away from the nests on this map (lake drink covered by test-survival)`;
      tiles = path.length - 1;
      try {
        await walkPath(shopper, path);
        break;
      } catch (err) {
        // Killed on the way (wolves): respawn at home and walk again.
        if (attempt >= 2 || !(await shopper.waitMe(() => true)).dead) throw err;
        await ensureAlive();
      }
    }
    // Survival 2026-12-18: holding an empty bottle at the water fills it instead of drinking (the flask above gave one back).
    const cur = shopper.me!;
    if (cur.inv[cur.sel]?.item === 'empty_bottle') {
      const other = cur.inv.findIndex((x, i) => i < HOTBAR_SIZE && x?.item !== 'empty_bottle');
      const ms = shopper.mark();
      shopper.send({ t: 'select', slot: other });
      await shopper.waitMe((x) => x.sel === other, { since: ms });
    }
    const s0 = (await shopper.waitMe(() => true)).stamina;
    const m1 = shopper.mark();
    shopper.send({ t: 'drink' });
    // The text is "💧 +thirst ⚡ +stamina", or only "⚡ …" when not thirsty.
    const fx = await shopper.waitFor('fx', (f) => f.kind === 'text' && /^(💧|⚡)/.test(f.text ?? ''), { since: m1 });
    const me = await shopper.waitMe((x) => x.stamina >= x.maxStamina - 0.01, { since: m1 });
    return `"${refused}"; walked ${tiles} tiles to water; stamina ${s0} -> ${me.stamina}; fx "${fx.text}"`;
  });
}
