/**
 * Player list (C2S / S2C `players`) and direct trade between two online players (shared/trade.ts).
 * Invites expire after TRADE_INVITE_SEC; an open trade keeps both offers (merged, items stay in the bags until
 * the swap) and swaps them at once when both sides are ready on the same revision. Runtime only: not saved.
 */
import {
  sameLayer,
  ITEMS,
  TRADE_IDLE_SEC,
  TRADE_INVITE_COOLDOWN_SEC,
  TRADE_INVITE_SEC,
  TRADE_MAX_SLOTS,
  applyTrade,
  copyEqState,
  holdsOffer,
  isUpgradeable,
  mergeOffer,
  offerLabel,
  sanitizeRarity,
  slotLevel,
  type PlayerListEntry,
  type Slot,
  type TradeState,
} from '../../shared/index';
import { displayName } from './auth';
import type { Game, Session } from './game';
import { log } from './log';
import { refreshPower, type Player } from './players';
import { onDungeonFloor } from './rooms';
import { isInt, isItemId, parseSlot } from './util';

interface Invite {
  id: string;
  fromKey: string;
  toKey: string;
  /** Date.now() ms. */
  expires: number;
}

interface Trade {
  id: string;
  /** Inviter and accepter account keys. */
  a: string;
  b: string;
  /** Merged offers (mergeOffer). */
  offerA: Slot[];
  offerB: Slot[];
  readyA: boolean;
  readyB: boolean;
  rev: number;
  /** Date.now() of the last offer / ready change (TRADE_IDLE_SEC). */
  lastChange: number;
}

type Msg = Record<string, unknown>;

/** More raw entries than this in one tradeOffer is refused before merging (frames are small anyway). */
const MAX_RAW_ENTRIES = 64;
/** Housekeeping (expired invites, idle trades) runs at most this often. */
const SWEEP_MS = 1000;

export class TradeSystem {
  private readonly invites = new Map<string, Invite>();
  private readonly trades = new Map<string, Trade>();
  /** Account key → its open trade. */
  private readonly byKey = new Map<string, Trade>();
  /** Inviter key → Date.now() of the last invite sent (TRADE_INVITE_COOLDOWN_SEC). */
  private readonly lastInviteAt = new Map<string, number>();
  private nextInvite = 1;
  private nextTrade = 1;
  private lastSweep = 0;

  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Queries

  /** Whether the account is in an open trade. */
  trading(key: string): boolean {
    return this.byKey.has(key);
  }

  /** Username (original casing) of an account key. */
  private nameOf(key: string): string {
    return this.game.sessionOf(key)?.name ?? this.game.accounts.find(key)?.username ?? this.game.players.get(key)?.name ?? key;
  }

  /** What others see: nickname if set, else the username. */
  private displayOf(key: string): string {
    const s = this.game.sessionOf(key);
    if (s) return s.display;
    const a = this.game.accounts.find(key);
    return a ? displayName(a) : (this.game.players.get(key)?.display ?? key);
  }

  /** The session of an account that is connected and in the world, if any. */
  private inWorld(key: string): Session | undefined {
    const s = this.game.sessionOf(key);
    return s && s.inWorld && s.player ? s : undefined;
  }

  private stateFor(t: Trade, key: string): TradeState {
    const isA = t.a === key;
    const other = isA ? t.b : t.a;
    return {
      id: t.id,
      with: this.nameOf(other),
      withName: this.displayOf(other),
      rev: t.rev,
      mine: isA ? t.offerA : t.offerB,
      theirs: isA ? t.offerB : t.offerA,
      myReady: isA ? t.readyA : t.readyB,
      theirReady: isA ? t.readyB : t.readyA,
    };
  }

  /** Sends the trade window to one side (null if that side has no trade). */
  private sendState(key: string): void {
    const s = this.game.sessionOf(key);
    if (!s) return;
    const t = this.byKey.get(key);
    this.game.send(s, { t: 'trade', trade: t ? this.stateFor(t, key) : null });
  }

  private sendBoth(t: Trade): void {
    this.sendState(t.a);
    this.sendState(t.b);
  }

  private toastKey(key: string, text: string, level: 'info' | 'error' = 'info'): void {
    const s = this.game.sessionOf(key);
    if (s) this.game.toast(s, text, level);
  }

  // ---------------------------------------------------------------- Player list

  /** C2S `players`: every character of the world, online ones first (nearest first), then offline ones by name. */
  handlePlayers(s: Session, p: Player): void {
    const game = this.game;
    const online: { e: PlayerListEntry; d: number; n: string }[] = [];
    const offline: { e: PlayerListEntry; n: string }[] = [];
    for (const [key, pl] of game.players) {
      const acc = game.accounts.find(key);
      const core = game.world.coreOf(key);
      const on = !!this.inWorld(key);
      const e: PlayerListEntry = {
        name: acc?.username ?? pl.name,
        level: pl.level,
        town: game.towns.townOf(key)?.name ?? null,
        admin: acc?.isAdmin ?? pl.isAdmin,
        online: on,
        home: !!core,
        trading: this.byKey.has(key),
        dead: pl.dead,
      };
      if (acc?.nick) e.nick = acc.nick;
      if (core?.biome) e.biome = core.biome;
      if (pl.cls) e.cls = pl.cls;
      const n = e.nick ?? e.name;
      if (on) {
        // Distances only outside dungeons (someone in a building counts as at its door); a dungeon shows its floor instead.
        const deep = onDungeonFloor(game, pl);
        if (deep) e.dungeon = pl.dungeon!.floor;
        const at = game.rooms.worldPos(pl);
        const me = game.rooms.worldPos(p);
        const d = pl === p ? 0 : deep || onDungeonFloor(game, p) || !sameLayer(at.x, at.y, me.x, me.y) ? Infinity : Math.round(Math.hypot(at.x - me.x, at.y - me.y));
        if (Number.isFinite(d)) e.dist = d;
        online.push({ e, d, n });
      } else offline.push({ e, n });
    }
    online.sort((x, y) => x.d - y.d || x.n.localeCompare(y.n, 'vi'));
    offline.sort((x, y) => x.n.localeCompare(y.n, 'vi'));
    game.send(s, { t: 'players', list: [...online.map((o) => o.e), ...offline.map((o) => o.e)] });
  }

  // ---------------------------------------------------------------- Invites

  handleInvite(s: Session, p: Player, m: Msg): void {
    const game = this.game;
    const name = typeof m.name === 'string' ? m.name.trim() : '';
    const targetKey = name.toLowerCase();
    if (!targetKey) return;
    if (targetKey === p.key) {
      game.toast(s, 'Không thể giao dịch với chính mình', 'error');
      return;
    }
    const now = Date.now();
    if (now - (this.lastInviteAt.get(p.key) ?? -Infinity) < TRADE_INVITE_COOLDOWN_SEC * 1000) {
      game.toast(s, 'Đợi một chút rồi hãy mời tiếp', 'error');
      return;
    }
    if (this.byKey.has(p.key)) {
      game.toast(s, 'Bạn đang trong một giao dịch khác', 'error');
      return;
    }
    const target = this.inWorld(targetKey);
    if (!target) {
      const known = game.players.has(targetKey) || !!game.accounts.find(targetKey);
      game.toast(s, known ? `${this.displayOf(targetKey)} không online` : `Không tìm thấy người chơi: ${name}`, 'error');
      return;
    }
    if (this.byKey.has(targetKey)) {
      game.toast(s, `${target.display} đang giao dịch với người khác`, 'error');
      return;
    }
    // A new invite replaces the inviter's older one.
    for (const [id, inv] of this.invites) if (inv.fromKey === p.key) this.invites.delete(id);
    const invite: Invite = { id: `ti${this.nextInvite++}`, fromKey: p.key, toKey: targetKey, expires: now + TRADE_INVITE_SEC * 1000 };
    this.invites.set(invite.id, invite);
    this.lastInviteAt.set(p.key, now);
    game.send(target, { t: 'tradeInvite', id: invite.id, from: s.name, fromName: s.display });
    game.toast(s, `Đã gửi lời mời giao dịch tới ${target.display}`);
  }

  handleAccept(s: Session, p: Player, m: Msg): void {
    const game = this.game;
    const invite = typeof m.id === 'string' ? this.invites.get(m.id) : undefined;
    if (!invite || invite.toKey !== p.key) {
      game.toast(s, 'Lời mời không còn hiệu lực', 'error');
      return;
    }
    this.invites.delete(invite.id);
    if (invite.expires < Date.now()) {
      game.toast(s, 'Lời mời đã hết hạn', 'error');
      return;
    }
    const from = this.inWorld(invite.fromKey);
    if (!from) {
      game.toast(s, `${this.displayOf(invite.fromKey)} không online`, 'error');
      return;
    }
    if (this.byKey.has(p.key)) {
      game.toast(s, 'Bạn đang trong một giao dịch khác', 'error');
      return;
    }
    if (this.byKey.has(invite.fromKey)) {
      game.toast(s, `${from.display} đang giao dịch với người khác`, 'error');
      return;
    }
    // Neither side keeps an outgoing invite while trading.
    for (const [id, inv] of this.invites) if (inv.fromKey === p.key || inv.fromKey === invite.fromKey) this.invites.delete(id);
    const t: Trade = {
      id: `tr${this.nextTrade++}`,
      a: invite.fromKey,
      b: p.key,
      offerA: [],
      offerB: [],
      readyA: false,
      readyB: false,
      rev: 0,
      lastChange: Date.now(),
    };
    this.trades.set(t.id, t);
    this.byKey.set(t.a, t);
    this.byKey.set(t.b, t);
    this.sendBoth(t);
    log(`Trade ${t.id} opened: ${this.nameOf(t.a)} <-> ${this.nameOf(t.b)}`);
  }

  handleDecline(s: Session, p: Player, m: Msg): void {
    const invite = typeof m.id === 'string' ? this.invites.get(m.id) : undefined;
    if (!invite || invite.toKey !== p.key) return;
    this.invites.delete(invite.id);
    this.toastKey(invite.fromKey, `${s.display} đã từ chối giao dịch`);
  }

  // ---------------------------------------------------------------- Open trade

  handleOffer(s: Session, p: Player, m: Msg): void {
    const t = this.byKey.get(p.key);
    if (!t) {
      this.sendState(p.key); // the window is stale: close it
      return;
    }
    const raw = m.items;
    const items: Slot[] = [];
    let valid = Array.isArray(raw) && raw.length <= MAX_RAW_ENTRIES;
    for (const e of valid ? (raw as unknown[]) : []) {
      const slot = parseSlot(e);
      if (!slot) {
        const z = e as { item?: unknown; qty?: unknown } | null;
        if (z && typeof z === 'object' && isItemId(z.item) && z.qty === 0) continue; // an emptied row: skip it
        valid = false;
        break;
      }
      const lvl = isUpgradeable(slot.item) ? slotLevel(e as Slot) : 0;
      const entry: Slot = lvl > 0 ? { ...slot, lvl } : slot;
      // Rarity and affixes name the exact variant offered (RPG overhaul); holdsOffer checks it is in the bag.
      const r = e as Slot;
      if (r.rar !== undefined) entry.rar = r.rar;
      if (r.aff !== undefined) entry.aff = r.aff;
      items.push(copyEqState(sanitizeRarity(entry), r)); // quality and durability too (2026-12-21)
    }
    const offer = valid ? mergeOffer(items) : [];
    let error: string | null = null;
    if (!valid) error = 'Đề nghị giao dịch không hợp lệ';
    else if (offer.some((e) => ITEMS[e.item].bound)) error = 'Vật phẩm khóa theo nhân vật không giao dịch được';
    else if (offer.length > TRADE_MAX_SLOTS) error = `Mỗi bên đưa ra tối đa ${TRADE_MAX_SLOTS} loại vật phẩm`;
    else if (!holdsOffer(p.inv, offer)) error = 'Bạn không có đủ đồ để đưa ra';
    if (error) {
      this.game.toast(s, error, 'error');
      this.sendState(p.key); // resync the client's view of its own offer
      return;
    }
    const isA = t.a === p.key;
    if (JSON.stringify(offer) === JSON.stringify(isA ? t.offerA : t.offerB)) {
      this.sendState(p.key); // nothing changed: ready flags stay
      return;
    }
    if (isA) t.offerA = offer;
    else t.offerB = offer;
    t.rev++;
    t.readyA = false;
    t.readyB = false;
    t.lastChange = Date.now();
    this.sendBoth(t);
  }

  handleReady(s: Session, p: Player, m: Msg): void {
    const t = this.byKey.get(p.key);
    if (!t) {
      this.sendState(p.key);
      return;
    }
    if (typeof m.ready !== 'boolean' || !isInt(m.rev)) return;
    if (m.rev !== t.rev) {
      this.sendState(p.key); // stale: the offers changed since the client looked
      return;
    }
    if (m.ready && !t.offerA.length && !t.offerB.length) {
      this.game.toast(s, 'Chưa bên nào đưa ra món gì', 'error');
      this.sendState(p.key);
      return;
    }
    if (t.a === p.key) t.readyA = m.ready;
    else t.readyB = m.ready;
    t.lastChange = Date.now();
    if (t.readyA && t.readyB) this.complete(t);
    else this.sendBoth(t);
  }

  /** Both sides are ready on the same revision: swap the goods, or nothing moves and both flags clear. */
  private complete(t: Trade): void {
    const game = this.game;
    const pa = game.players.get(t.a);
    const pb = game.players.get(t.b);
    if (!pa || !pb) {
      this.end(t);
      return;
    }
    const r = applyTrade(pa.inv, t.offerA, pb.inv, t.offerB);
    if (!r.ok) {
      t.readyA = false;
      t.readyB = false;
      const who = this.displayOf(r.side === 'a' ? t.a : t.b);
      const text = r.error === 'missing' ? `Giao dịch chưa xong: ${who} không còn đủ đồ đã đưa ra` : `Giao dịch chưa xong: túi đồ của ${who} không đủ chỗ`;
      this.toastKey(t.a, text, 'error');
      this.toastKey(t.b, text, 'error');
      this.sendBoth(t);
      return;
    }
    pa.inv.splice(0, pa.inv.length, ...r.a);
    pb.inv.splice(0, pb.inv.length, ...r.b);
    refreshPower(pa); // the held slot may have changed (its affixes count while held)
    refreshPower(pb);
    this.end(t);
    this.toastKey(t.a, `🤝 Giao dịch thành công với ${this.displayOf(t.b)}`);
    this.toastKey(t.b, `🤝 Giao dịch thành công với ${this.displayOf(t.a)}`);
    const list = (o: Slot[]) => (o.length ? o.map(offerLabel).join(', ') : 'nothing');
    log(`Trade ${t.id} done: ${pa.name} gave [${list(t.offerA)}], ${pb.name} gave [${list(t.offerB)}]`);
    game.story.onTrade(pa);
    game.story.onTrade(pb);
  }

  /** Removes a trade and sends `trade: null` to both sides (toasts are the caller's). */
  private end(t: Trade): void {
    this.trades.delete(t.id);
    if (this.byKey.get(t.a) === t) this.byKey.delete(t.a);
    if (this.byKey.get(t.b) === t) this.byKey.delete(t.b);
    this.sendState(t.a);
    this.sendState(t.b);
  }

  /** Cancels the open trade, or withdraws the player's pending invite. */
  handleCancel(s: Session, p: Player): void {
    const t = this.byKey.get(p.key);
    if (t) {
      this.end(t);
      const other = t.a === p.key ? t.b : t.a;
      this.toastKey(other, `${s.display} đã hủy giao dịch`);
      this.game.toast(s, 'Đã hủy giao dịch');
      log(`Trade ${t.id} cancelled by ${p.name}`);
      return;
    }
    let withdrawn = false;
    for (const [id, inv] of this.invites) {
      if (inv.fromKey !== p.key) continue;
      this.invites.delete(id);
      withdrawn = true;
    }
    if (withdrawn) this.game.toast(s, 'Đã rút lời mời giao dịch');
  }

  // ---------------------------------------------------------------- Leaving, closing, housekeeping

  /** The account left the world (disconnect, replaced by a new tab, kicked): its trade and invites end. */
  onLeave(key: string): void {
    for (const [id, inv] of this.invites) if (inv.fromKey === key || inv.toKey === key) this.invites.delete(id);
    const t = this.byKey.get(key);
    if (!t) return;
    this.end(t);
    const other = t.a === key ? t.b : t.a;
    this.toastKey(other, `${this.displayOf(key)} đã rời game, giao dịch bị hủy`);
    log(`Trade ${t.id} cancelled: ${this.nameOf(key)} left`);
  }

  /**
   * The player switched maps (went into, down or out of a dungeon, respawned from one): the client rebuilds its
   * whole view, so the open trade ends (both sides get a toast). Pending invites stay.
   */
  cancelForMove(key: string): void {
    const t = this.byKey.get(key);
    if (!t) return;
    this.end(t);
    const other = t.a === key ? t.b : t.a;
    this.toastKey(key, 'Giao dịch đã bị hủy vì bạn chuyển bản đồ');
    this.toastKey(other, `${this.displayOf(key)} đã chuyển bản đồ, giao dịch bị hủy`);
    log(`Trade ${t.id} cancelled: ${this.nameOf(key)} changed maps`);
  }

  /** The world closed: every trade ends and pending invites are dropped. */
  closeAll(): void {
    for (const t of [...this.trades.values()]) {
      this.end(t);
      this.toastKey(t.a, 'Thế giới đã đóng, giao dịch bị hủy');
      this.toastKey(t.b, 'Thế giới đã đóng, giao dịch bị hủy');
    }
    this.invites.clear();
  }

  /** Called every tick: drops expired invites and cancels idle trades (at most once per SWEEP_MS). */
  update(): void {
    const now = Date.now();
    if (now - this.lastSweep < SWEEP_MS) return;
    this.lastSweep = now;
    for (const [id, inv] of this.invites) {
      if (inv.expires >= now) continue;
      this.invites.delete(id);
      this.toastKey(inv.fromKey, `Lời mời giao dịch tới ${this.displayOf(inv.toKey)} đã hết hạn`);
    }
    for (const t of [...this.trades.values()]) {
      if (now - t.lastChange < TRADE_IDLE_SEC * 1000) continue;
      this.end(t);
      this.toastKey(t.a, 'Giao dịch bị hủy vì quá lâu không có thay đổi');
      this.toastKey(t.b, 'Giao dịch bị hủy vì quá lâu không có thay đổi');
      log(`Trade ${t.id} cancelled: idle`);
    }
    for (const [key, at] of this.lastInviteAt) if (now - at >= TRADE_INVITE_COOLDOWN_SEC * 1000) this.lastInviteAt.delete(key);
  }
}
