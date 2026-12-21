/**
 * Economy round (2026-12-18, agent E): relic currency and NPC traders. No server needed (~1 s).
 *   npx tsx scripts/test-traders.ts [seed …]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import {
  CURRENCY_USES,
  DEFAULT_DAY_SECONDS,
  DEFAULT_NIGHT_SECONDS,
  INV_SIZE,
  ITEMS,
  RANDOM_CHEST_BANNED,
  RECIPES,
  SMITH_RECIPES,
  REGION_ORDER,
  TRADER_OVERSTOCK,
  addItem,
  countItem,
  emptyInventory,
  itemUpgradeCost,
  traderBasePrice,
  traderBuyTotal,
  traderBuyUnit,
  traderGoods,
  traderNeverTrades,
  traderRestock,
  traderSellTotal,
  traderSellUnit,
  type ItemId,
  type S2C,
} from '../../shared/index';
import type { Account } from '../src/auth';
import type { Game, Session } from '../src/game';
import type { Player } from '../src/players';
import { atTrader } from './traderLib';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wood-test-traders-'));
process.env.DATA_DIR = DATA_DIR;
const out = console.log.bind(console);
const serverErrors: string[] = [];
const quiet =
  (isError: boolean) =>
  (...args: unknown[]): void => {
    const line = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
    if (isError) serverErrors.push(line);
    if (process.env.VERBOSE) out(`  ${line}`);
  };
console.log = quiet(false);
console.warn = quiet(false);
console.error = quiet(true);

const { World } = await import('../src/world');
const { Game: GameClass } = await import('../src/game');
const { Accounts } = await import('../src/auth');
const { generateMap } = await import('../src/mapgen');
const { TraderSystem } = await import('../src/traders');
const { atlasOf } = await import('../src/explore');

let passed = 0;
let failed = 0;
class CheckError extends Error {}
function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new CheckError(message);
}
function check(name: string, fn: () => string | void): void {
  try {
    const note = fn();
    passed++;
    out(`PASS  ${name}${note ? `  (${note})` : ''}`);
  } catch (err) {
    failed++;
    out(`FAIL  ${name}: ${err instanceof CheckError ? err.message : (err as Error).stack ?? String(err)}`);
  }
}

// ---------------------------------------------------------------- pure rules

check('relic replaces ancient_shard and crystal everywhere', () => {
  assert(ITEMS.relic && ITEMS.relic.icon === '💎', 'no relic');
  const ids = Object.keys(ITEMS);
  assert(!ids.includes('ancient_shard') && !ids.includes('crystal'), 'old ids still in ITEMS');
  const uses = RECIPES.filter((r) => (r.cost as Record<string, number>).relic).map((r) => r.id);
  for (const r of RECIPES) for (const k of Object.keys(r.cost)) assert(k !== 'crystal' && k !== 'ancient_shard', `${r.id} costs ${k}`);
  assert(SMITH_RECIPES.filter((r) => r.cost.relic || r.cost.ancient_ingot).length > 20, 'high-tier equipment uses relics');
  assert(RANDOM_CHEST_BANNED.includes('relic'), 'random chests may drop relics');
  assert(!itemUpgradeCost(3).relic && itemUpgradeCost(4).relic === 1 && itemUpgradeCost(5).relic === 2, 'upgrade relics');
  assert(!itemUpgradeCost(1, 'eq_armor_t4').relic && itemUpgradeCost(5, 'eq_armor_t4').relic === 4 && itemUpgradeCost(5, 'eq_armor_t10').relic === 8, 'gear upgrade relics');
  for (const c of ['coin', 'relic', 'skill_fragment', 'reforge_stone'] as ItemId[]) assert(CURRENCY_USES[c], `no use line for ${c}`);
  return `${uses.length} recipes use relics`;
});

check('trader goods: every region has priced goods, never relic / gear / skill scrolls / key items', () => {
  for (const r of REGION_ORDER) {
    const goods = traderGoods(r);
    assert(goods.length >= 6, `${r}: ${goods.length} goods`);
    for (const g of goods) {
      assert(traderBasePrice(g.item) !== null, `${r}: ${g.item} has no price`);
      assert(!traderNeverTrades(g.item), `${r}: ${g.item} is never traded`);
      assert(g.max > 0 && traderRestock(g) > 0, `${r}: ${g.item}`);
    }
    assert(new Set(goods.map((g) => g.item)).size === goods.length, `${r}: duplicates`);
  }
  for (const it of ['relic', 'lab_keycard', 'boat', 'coin', 'skill_fragment', 'reforge_stone', 'eq_armor_t5', 'eq_sword_t3', 'mana_crystal', 'plan_blade_t5'] as ItemId[]) {
    assert(traderBasePrice(it) === null, `${it} is traded`);
  }
  const scroll = (Object.keys(ITEMS) as ItemId[]).find((i) => ITEMS[i].skillScroll)!;
  assert(traderNeverTrades(scroll), 'skill scroll traded');
  for (const r of REGION_ORDER) for (const it of ['eq_sword_t1', 'eq_bow_t1', 'eq_armor_t1', 'plan_blade_t3', 'plan_jewel_t3', 'copper_ingot'] as ItemId[]) assert(traderGoods(r).some((g) => g.item === it), `${r}: no ${it}`);
  const hub = traderGoods('forest', true).map((g) => g.item);
  assert(hub.includes('plan_armor_t4') && hub.includes('eq_ring_t2') && hub.includes('steel_ingot') && !traderGoods('forest').some((g) => g.item === 'plan_armor_t4'), 'town goods');
  const city = traderGoods('city').map((g) => g.item);
  assert(city.includes('scrap_metal') && city.some((i) => i.startsWith('bp_')) && city.some((i) => i.startsWith('evo_')), city.join());
  assert(traderGoods('mountain').some((g) => g.item === 'iron_ore') && !traderGoods('forest').some((g) => g.item === 'iron_ore'), 'regional');
});

check('trader prices: scarcity raises the buy price, glut lowers the sell price, no round-trip profit', () => {
  const base = 10;
  assert(traderBuyUnit(base, 20, 20) === 10 && traderBuyUnit(base, 0, 20) === 20, 'buy unit');
  assert(traderSellUnit(base, 0, 20) === 5 && traderSellUnit(base, 20, 20) === 2.5, 'sell unit');
  assert(traderBuyTotal(base, 20, 20, 10) > 10 * base, 'bulk buy rises');
  assert(traderBuyTotal(base, 20, 20, 1) === 10, 'first unit at base');
  for (const [b, stock, max, q] of [[2, 120, 120, 50], [60, 5, 5, 5], [4, 0, 20, 10], [2, 60, 60, 60]]) {
    const paid = traderBuyTotal(b!, stock!, max!, Math.min(q!, stock!) || 1);
    const back = traderSellTotal(b!, Math.max(0, stock! - q!), max!, Math.min(q!, stock!) || 1);
    assert(back < paid, `round trip ${b}/${stock}/${max}/${q}: paid ${paid}, back ${back}`);
  }
  // Talents (caps buy ×0.7, sell ×1.3) never make selling pay more than buying.
  for (const stock of [0, 10, 20, 40]) assert(traderSellTotal(2, stock, 20, 1, 1.3) <= traderBuyTotal(2, stock, 20, 1, 0.7), `talents at ${stock}`);
});

// ---------------------------------------------------------------- in a game

function fakeSocket(sink: S2C[]): WebSocket {
  return { readyState: 1, send: (data: string) => sink.push(JSON.parse(data) as S2C), close: () => {}, terminate: () => {} } as unknown as WebSocket;
}
function account(username: string): Account {
  return { username, salt: '', hash: '', isAdmin: false, createdAt: new Date(0).toISOString() };
}

function testSeed(seed: number): void {
  const tag = `[seed ${seed}]`;
  const errorsBefore = serverErrors.length;
  const gen = generateMap(seed);
  const world = World.fromMap(seed, gen);
  const game: Game = new GameClass({
    world,
    players: new Map(),
    generated: gen,
    cfg: { autoClose: false, daySeconds: DEFAULT_DAY_SECONDS, nightSeconds: DEFAULT_NIGHT_SECONDS, seed, bloodMoonEvery: 3 } as never,
    accounts: new Accounts(path.join(DATA_DIR, `accounts-${seed}.json`)),
    saveConfig: async () => {},
  });
  const msgs: S2C[] = [];
  const s: Session = game.connect(fakeSocket(msgs), account('alice'));
  game.openWorld('test-traders');
  const p: Player = s.player!;
  const toast = (): string => {
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if (m.t === 'toast') return m.text;
    }
    return '';
  };
  const give = (items: [ItemId, number][]): void => {
    p.inv = emptyInventory(INV_SIZE);
    for (const [it, q] of items) addItem(p.inv, it, q);
  };

  check(`${tag} traders exist with a region from their settlement`, () => {
    const a = atlasOf(game)!;
    const traders = a.npcs.filter((n) => n.role === 'trader');
    assert(traders.length >= 3, `${traders.length} traders`);
    const regions = new Set<string>();
    for (const n of traders) {
      const info = game.traders.info(n.id)!;
      assert(info && info.region === (a.locationById.get(n.loc)?.region ?? 'wild'), n.id);
      regions.add(info.region);
    }
    assert(traders.some((n) => game.traders.info(n.id)!.goods.some((g) => g.item.startsWith('bp_'))), 'no trader sells blueprints (town hub)');
    return `${traders.length} traders in ${[...regions].join(', ')}`;
  });

  check(`${tag} shop only at a trader: refused far away and without npc`, () => {
    give([['coin', 1000]]);
    const npc = atTrader(game, p, 'water');
    p.x += 30;
    game.handleMessage(s, { t: 'shopBuy', item: 'water', qty: 1, npc });
    assert(/Lại gần/.test(toast()) && countItem(p.inv, 'coin') === 1000, `far: ${toast()}`);
    game.handleMessage(s, { t: 'shopBuy', item: 'water', qty: 1 } as never);
    assert(/thương nhân/.test(toast()) && countItem(p.inv, 'coin') === 1000, `no npc: ${toast()}`);
    game.handleMessage(s, { t: 'traderOpen', npc });
    assert(!msgs.some((m) => m.t === 'trader'), 'opened far away');
  });

  check(`${tag} buy / sell move the stock and the price; S2C trader re-sent`, () => {
    give([['coin', 5000]]);
    const npc = atTrader(game, p, 'water');
    const max = game.traders.info(npc)!.goods.find((g) => g.item === 'water')!.max;
    const mark = msgs.length;
    game.handleMessage(s, { t: 'traderOpen', npc });
    const view = msgs.slice(mark).find((m) => m.t === 'trader');
    assert(view && view.t === 'trader' && view.stock.some((e) => e.item === 'water' && e.stock === max), 'no trader view');
    const base = traderBasePrice('water')!;
    const cost = traderBuyTotal(base, max, max, 5);
    game.handleMessage(s, { t: 'shopBuy', item: 'water', qty: 5, npc });
    assert(countItem(p.inv, 'coin') === 5000 - cost && countItem(p.inv, 'water') === 5, `buy: ${toast()}`);
    assert(game.traders.stockOf(npc, 'water') === max - 5, 'stock');
    const after = msgs.slice(mark).filter((m) => m.t === 'trader');
    assert(after.length >= 2, 'view not re-sent');
    // Buying more than the stock is refused.
    game.handleMessage(s, { t: 'shopBuy', item: 'water', qty: max, npc });
    assert(/chỉ còn/.test(toast()) && countItem(p.inv, 'water') === 5, `over stock: ${toast()}`);
    // Sell back: pays less than paid.
    const gain = traderSellTotal(base, max - 5, max, 5);
    game.handleMessage(s, { t: 'shopSell', item: 'water', qty: 5, npc });
    assert(countItem(p.inv, 'coin') === 5000 - cost + gain && gain < cost && game.traders.stockOf(npc, 'water') === max, `sell: ${toast()}`);
    return `5 water: paid ${cost}, got back ${gain}`;
  });

  check(`${tag} never-traded and other-region items refused; overstock refused`, () => {
    const npc = atTrader(game, p, 'water');
    give([['relic', 2], ['coin', 10]]);
    game.handleMessage(s, { t: 'shopSell', item: 'relic', qty: 1, npc });
    assert(/không mua bán/.test(toast()) && countItem(p.inv, 'relic') === 2, `relic: ${toast()}`);
    const info = game.traders.info(npc)!;
    const g = info.goods.find((x) => x.item === 'water')!;
    game.traders.setStock(npc, 'water', g.max * TRADER_OVERSTOCK - 1);
    give([['water', 5]]);
    game.handleMessage(s, { t: 'shopSell', item: 'water', qty: 5, npc });
    assert(/chỉ mua thêm 1/.test(toast()) && countItem(p.inv, 'water') === 5, `overstock: ${toast()}`);
  });

  check(`${tag} restock in active time toward max (and drain above max); save / load keeps stock`, () => {
    const npc = atTrader(game, p, 'water');
    const g = game.traders.info(npc)!.goods.find((x) => x.item === 'water')!;
    game.traders.setStock(npc, 'water', 0);
    game.traders.tick(60);
    const one = game.traders.stockOf(npc, 'water')!;
    assert(Math.abs(one - traderRestock(g)) < 1e-6, `after a minute ${one}`);
    for (let i = 0; i < 60; i++) game.traders.tick(60);
    assert(game.traders.stockOf(npc, 'water') === g.max, 'not full after an hour');
    game.traders.setStock(npc, 'water', g.max + 5);
    game.traders.tick(600);
    assert(game.traders.stockOf(npc, 'water') === g.max, 'overstock does not drain');
    game.traders.setStock(npc, 'water', 3);
    const saved = JSON.parse(JSON.stringify(game.traders.toSave()));
    const t2 = new TraderSystem(game);
    t2.load(saved);
    assert(t2.stockOf(npc, 'water') === 3, `loaded ${t2.stockOf(npc, 'water')}`);
    const t3 = new TraderSystem(game);
    t3.load({ junk: 5, [npc]: { water: -4, wood: 'x' } });
    assert(t3.stockOf(npc, 'water') === g.max, 'bad save not ignored');
  });

  check(`${tag} no server errors`, () => {
    const errs = serverErrors.slice(errorsBefore);
    assert(!errs.length, errs.join('\n'));
  });
}

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
for (const seed of seeds.length ? seeds : [11, 4242]) testSeed(seed);

out(`\n${passed} passed, ${failed} failed`);
fs.rmSync(DATA_DIR, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
