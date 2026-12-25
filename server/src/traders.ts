/**
 * NPC traders (economy round 2026-12-18, agent E). Rules and numbers: shared/traders.ts.
 *
 * - Stock per trader NPC (atlas NpcRole 'trader') and item, from traderGoods(region of its settlement). Floats (slow
 *   restocks keep fractions); clients see whole units. Saved as WorldExtras.traders ({ [npcId]: { [item]: stock } }).
 * - tick(dt) runs inside Game.step, so restocking only happens in active world time.
 * - C2S traderOpen / shopBuy / shopSell need the player within NPC_TALK_RANGE (+ slack) of the trader.
 * - Prices: factions.ts buyMult / sellMult (talents, friendship, reputation, race), sent with the view.
 * - Sessions with an open trader panel get S2C trader again after any trade there, and after restocks (at most every
 *   TRADER_REFRESH_SEC when the whole-unit stock changed). Out of range = no more updates.
 */
import {
  ITEMS,
  NPC_TALK_RANGE,
  REGIONS,
  SHOP_MAX_QTY,
  TRADER_OVERSTOCK,
  TRADER_REFRESH_SEC,
  addItem,
  countItem,
  countPlain,
  removeItem,
  traderBasePrice,
  traderBuyTotal,
  traderGoods,
  outpostGoods,
  FACTIONS,
  REP_RANKS,
  cityGoods,
  folkGoods,
  zoneAt,
  traderRestock,
  traderSellTotal,
  type ItemId,
  type RegionId,
  type S2C,
  type TraderGood,
  type TraderStockEntry,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import { cloneInventory, type Player } from './players';
import { isInt, isItemId } from './util';

/** Tolerance on top of NPC_TALK_RANGE for latency (same as npcs.ts). */
const RANGE_SLACK = 0.5;

type Msg = Record<string, unknown>;

/** Settlements whose trader sells the specialties of its people. */
const FOLK_PLACES = new Set<string>(['capital', 'town', 'village']);

interface TraderInfo {
  site: NpcSite;
  region: RegionId;
  locName: string;
  goods: TraderGood[];
}

export class TraderSystem {
  /** npc id → item → stock (float). */
  private stock = new Map<string, Map<ItemId, number>>();
  /** Loaded stock of traders not set up yet (the atlas may come later). */
  private saved: Record<string, Record<string, number>> = {};
  private infos: Map<string, TraderInfo> | null = null;
  /** Sessions with an open trader panel → npc id and the last stock signature sent. */
  private readonly viewers = new Map<Session, { npc: string; sig: string }>();
  private acc = 0;

  constructor(private readonly game: Game) {}

  load(raw: unknown): void {
    this.saved = {};
    if (!raw || typeof raw !== 'object') return;
    for (const [npc, items] of Object.entries(raw as Record<string, unknown>)) {
      if (!items || typeof items !== 'object') continue;
      const m: Record<string, number> = {};
      for (const [it, n] of Object.entries(items as Record<string, unknown>)) if (typeof n === 'number' && Number.isFinite(n) && n >= 0) m[it] = n;
      this.saved[npc] = m;
    }
  }

  toSave(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = { ...this.saved };
    for (const [npc, m] of this.stock) out[npc] = Object.fromEntries([...m].map(([it, n]) => [it, Math.round(n * 100) / 100]));
    return out;
  }

  /** Trader NPCs of the atlas with region and goods (built once). */
  private traders(): Map<string, TraderInfo> {
    if (this.infos) return this.infos;
    const a = atlasOf(this.game);
    const out = new Map<string, TraderInfo>();
    if (!a) return out; // no atlas yet: try again next time
    for (const n of a.npcs) {
      if (n.role !== 'trader') continue;
      const loc = a.locationById.get(n.loc);
      const region: RegionId = loc?.region ?? 'wild';
      // Rework phase 5: an outpost's trader sells its zone's ward and supplies and buys the zone material.
      const faction = this.game.factions.ofNpc(n);
      const zone = zoneAt(n.x, n.y, this.game.world.w, this.game.world.h);
      const goods =
        loc?.kind === 'outpost' ? outpostGoods(zone)
        : faction && faction !== 'kingdom' ? cityGoods(zone, loc?.kind === 'capital')
        : traderGoods(region, loc?.kind === 'town' || loc?.kind === 'capital');
      if (faction && loc && FOLK_PLACES.has(loc.kind)) goods.push(...folkGoods(faction).filter((g) => !goods.some((o) => o.item === g.item)));
      out.set(n.id, { site: n, region, locName: loc?.name ?? '', goods });
      const saved = this.saved[n.id] ?? {};
      const m = new Map<ItemId, number>();
      for (const g of goods) {
        const v = saved[g.item];
        m.set(g.item, typeof v === 'number' ? Math.min(v, g.max * TRADER_OVERSTOCK) : g.max);
      }
      this.stock.set(n.id, m);
      delete this.saved[n.id];
    }
    this.infos = out;
    return out;
  }

  info(npc: string): TraderInfo | undefined {
    return this.traders().get(npc);
  }

  /** Current stock of `item` at trader `npc` (float), or null when it does not trade it. */
  stockOf(npc: string, item: ItemId): number | null {
    this.traders();
    return this.stock.get(npc)?.get(item) ?? null;
  }

  /** Test / admin helper: set the stock of an item. */
  setStock(npc: string, item: ItemId, n: number): void {
    this.traders();
    this.stock.get(npc)?.set(item, Math.max(0, n));
  }

  /** A caravan arrived (caravans.ts): its goods go on the shelves, up to TRADER_OVERSTOCK × max. */
  deliver(npc: string, goods: { item: ItemId; qty: number }[]): void {
    const info = this.info(npc);
    const m = this.stock.get(npc);
    if (!info || !m) return;
    for (const { item, qty } of goods) {
      const g = this.good(info, item);
      const cur = m.get(item) ?? 0;
      if (g && qty > 0) m.set(item, Math.max(cur, Math.min(g.max * TRADER_OVERSTOCK, cur + qty)));
    }
    this.pushViewers(npc);
  }

  /** A caravan to this trader was robbed: `share` of every good is missing. */
  plunder(npc: string, share: number): void {
    this.traders();
    const m = this.stock.get(npc);
    if (!m) return;
    for (const [item, n] of m) m.set(item, n * (1 - share));
    this.pushViewers(npc);
  }

  private good(info: TraderInfo, item: ItemId): TraderGood | undefined {
    return info.goods.find((g) => g.item === item);
  }

  private inRange(p: Player, info: TraderInfo): boolean {
    return !this.game.npcs.hidden(info.site) && this.game.npcs.dist(p, info.site) <= NPC_TALK_RANGE + RANGE_SLACK; // living NPCs walk (npcAi.ts)
  }

  /** The nearest trader within talk range of p, if any. */
  nearest(p: Player): TraderInfo | undefined {
    let best: TraderInfo | undefined;
    let bd = Infinity;
    for (const t of this.traders().values()) {
      const d = this.game.npcs.dist(p, t.site);
      if (d < bd && this.inRange(p, t)) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  private entries(info: TraderInfo): TraderStockEntry[] {
    const m = this.stock.get(info.site.id)!;
    return info.goods.map((g) => ({ item: g.item, stock: Math.floor(m.get(g.item) ?? 0), max: g.max, ...(g.rank ? { rank: g.rank } : {}), ...(g.noBuy ? { noBuy: true as const } : {}) }));
  }

  view(info: TraderInfo, p: Player): Extract<S2C, { t: 'trader' }> {
    const { factions } = this.game;
    return { t: 'trader', npc: info.site.id, name: info.site.name, region: info.region, locName: info.locName, stock: this.entries(info), buy: factions.buyMult(p, info.site), sell: factions.sellMult(p, info.site) };
  }

  private sig(info: TraderInfo, p: Player): string {
    const { factions } = this.game;
    return `${factions.buyMult(p, info.site)}/${factions.sellMult(p, info.site)}/${this.entries(info).map((e) => e.stock).join(',')}`;
  }

  private sendView(s: Session, info: TraderInfo): void {
    if (!s.player) return;
    this.viewers.set(s, { npc: info.site.id, sig: this.sig(info, s.player) });
    this.game.send(s, this.view(info, s.player));
  }

  /** Re-send the view of trader `npc` to every session that has it open and is still in range. */
  private pushViewers(npc: string): void {
    const info = this.info(npc);
    if (!info) return;
    for (const [s, v] of this.viewers) {
      if (v.npc !== npc) continue;
      if (!s.player || this.game.sessions.get(s.player.key) !== s || !this.inRange(s.player, info)) this.viewers.delete(s);
      else this.sendView(s, info);
    }
  }

  /** Resolves the trader of a message (m.npc) and checks range; toasts and returns null otherwise. */
  private traderFor(s: Session, p: Player, m: Msg): TraderInfo | null {
    if (p.dead) return null;
    const info = typeof m.npc === 'string' ? this.info(m.npc) : undefined;
    if (!info) {
      this.game.toast(s, 'Tìm 💰 thương nhân ở làng / trại / thành phố để mua bán', 'error');
      return null;
    }
    if (!this.inRange(p, info)) {
      this.game.toast(s, `Lại gần ${info.site.name} để mua bán`, 'error');
      return null;
    }
    const why = this.game.npcs.ai.block(info.site.id, true);
    if (why) {
      this.game.toast(s, why, 'error');
      return null;
    }
    this.game.npcs.ai.hold(info.site.id, p);
    return info;
  }

  handleOpen(s: Session, p: Player, m: Msg): void {
    const info = this.traderFor(s, p, m);
    if (info) this.sendView(s, info);
  }

  /** Item + qty of a shopBuy / shopSell, or null after a toast. */
  private parse(s: Session, info: TraderInfo, m: Msg): { item: ItemId; qty: number; good: TraderGood; base: number } | null {
    const good = isItemId(m.item) ? this.good(info, m.item) : undefined;
    const base = good ? traderBasePrice(good.item) : null;
    if (!good || base === null) {
      this.game.toast(s, `${info.site.name} không mua bán vật phẩm này`, 'error');
      return null;
    }
    if (!isInt(m.qty) || m.qty < 1 || m.qty > SHOP_MAX_QTY) {
      this.game.toast(s, `Số lượng phải từ 1 đến ${SHOP_MAX_QTY}`, 'error');
      return null;
    }
    return { item: good.item, qty: m.qty, good, base };
  }

  handleBuy(s: Session, p: Player, m: Msg): void {
    const info = this.traderFor(s, p, m);
    if (!info) return;
    const t = this.parse(s, info, m);
    if (!t) return;
    const stock = this.stock.get(info.site.id)!;
    const have = Math.floor(stock.get(t.item) ?? 0);
    const d = ITEMS[t.item];
    const f = t.good.rank && this.game.factions.ofNpc(info.site);
    const need = f && REP_RANKS.find((r) => r.id === t.good.rank);
    if (f && need && this.game.factions.rep(p, f) < need.at) {
      this.game.toast(s, `${FACTIONS[f].icon} Chỉ bán cho người ${need.icon} ${need.name} với ${FACTIONS[f].name}`, 'error');
      return;
    }
    if (have < t.qty) {
      this.game.toast(s, have > 0 ? `${info.site.name} chỉ còn ${have} ${d.icon} ${d.name}` : `${info.site.name} đã hết ${d.icon} ${d.name}, chờ hàng về`, 'error');
      this.sendView(s, info);
      return;
    }
    const cost = traderBuyTotal(t.base, stock.get(t.item)!, t.good.max, t.qty, this.game.factions.buyMult(p, info.site));
    const coins = countItem(p.inv, 'coin');
    if (coins < cost) {
      this.game.toast(s, `Không đủ xu: cần ${cost} 🟡, bạn có ${coins} 🟡`, 'error');
      return;
    }
    // Simulate on a copy: paying may free the slot the goods need; nothing changes unless all of it fits.
    const next = cloneInventory(p.inv);
    removeItem(next, 'coin', cost);
    if (addItem(next, t.item, t.qty) > 0) {
      this.game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    p.inv.splice(0, p.inv.length, ...next);
    stock.set(t.item, stock.get(t.item)! - t.qty);
    this.game.toast(s, `Đã mua ${t.qty} ${d.icon} ${d.name} (−${cost} 🟡)`);
    this.game.factions.onTrade(p, info.site, cost);
    log(`Trader ${info.site.name}: ${p.name} bought ${t.qty} ${t.item} for ${cost} coins`);
    this.viewers.set(s, { npc: info.site.id, sig: '' });
    this.pushViewers(info.site.id);
  }

  handleSell(s: Session, p: Player, m: Msg): void {
    const info = this.traderFor(s, p, m);
    if (!info) return;
    const t = this.parse(s, info, m);
    if (!t) return;
    const d = ITEMS[t.item];
    if (t.good.noBuy) return this.game.toast(s, `${info.site.name} chỉ bán ${d.icon} ${d.name}, không mua lại`, 'error');
    // Only plain copies: an upgraded, rare, well-made or worn piece is never sold for the plain price by accident.
    const have = countPlain(p.inv, t.item);
    if (have < t.qty) {
      if (countItem(p.inv, t.item) > have) {
        this.game.toast(s, `Thương nhân chỉ mua ${d.icon} ${d.name} thường, còn mới, chưa nâng cấp`, 'error');
        return;
      }
      this.game.toast(s, `Không đủ ${d.icon} ${d.name} để bán (bạn có ${have})`, 'error');
      return;
    }
    const stock = this.stock.get(info.site.id)!;
    const cur = stock.get(t.item) ?? 0;
    const room = Math.floor(t.good.max * TRADER_OVERSTOCK - cur);
    if (room < t.qty) {
      this.game.toast(s, room > 0 ? `${info.site.name} chỉ mua thêm ${room} ${d.icon} ${d.name}` : `${info.site.name} không cần thêm ${d.icon} ${d.name}`, 'error');
      return;
    }
    const gain = traderSellTotal(t.base, cur, t.good.max, t.qty, this.game.factions.sellMult(p, info.site));
    const next = cloneInventory(p.inv);
    removeItem(next, t.item, t.qty);
    if (addItem(next, 'coin', gain) > 0) {
      this.game.toast(s, 'Túi đồ đã đầy', 'error');
      return;
    }
    p.inv.splice(0, p.inv.length, ...next);
    stock.set(t.item, cur + t.qty);
    this.game.toast(s, `Đã bán ${t.qty} ${d.icon} ${d.name} (+${gain} 🟡)`);
    this.game.factions.onTrade(p, info.site, gain);
    log(`Trader ${info.site.name}: ${p.name} sold ${t.qty} ${t.item} for ${gain} coins`);
    this.viewers.set(s, { npc: info.site.id, sig: '' });
    this.pushViewers(info.site.id);
  }

  /** Restock toward max (active world time) and refresh open panels whose whole-unit stock changed. */
  tick(dt: number): void {
    const infos = this.traders();
    if (!infos.size) return;
    for (const info of infos.values()) {
      const m = this.stock.get(info.site.id)!;
      for (const g of info.goods) {
        const cur = m.get(g.item) ?? 0;
        const step = (traderRestock(g) * dt) / 60;
        if (cur < g.max) m.set(g.item, Math.min(g.max, cur + step));
        else if (cur > g.max) m.set(g.item, Math.max(g.max, cur - step));
      }
    }
    this.acc += dt;
    if (this.acc < TRADER_REFRESH_SEC || !this.viewers.size) return;
    this.acc = 0;
    for (const [s, v] of this.viewers) {
      const info = infos.get(v.npc);
      if (!info || !s.player || this.game.sessions.get(s.player.key) !== s || !this.inRange(s.player, info)) {
        this.viewers.delete(s);
        continue;
      }
      if (this.sig(info, s.player) !== v.sig) this.sendView(s, info);
    }
  }

  /** Name of the region of a trader (for logs / tests). */
  regionName(npc: string): string {
    const info = this.info(npc);
    return info ? REGIONS[info.region].name : '';
  }
}
