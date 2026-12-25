/**
 * Caravans between the traders of two peoples that are not at odds (docs/GAME_RULES.md §35; owned by diplomacy.ts). A caravan is a distance
 * `s` along a route (routes.ts); its people (bodies.ts) have places only while a player is within LIVE_RANGE. Once on the way outlaws of a
 * rival people may lie in wait: with somebody near it is a real fight, otherwise one roll. Arrival fills the stock of the trader it goes
 * to, a robbery empties it, and both move the tension with that rival. Nothing here is saved: after a restart the roads are empty.
 */
import {
  FACTIONS,
  ITEMS,
  OUTLAWS,
  addItem,
  layerAt,
  pairKey,
  relationOf,
  rewardMult,
  FACTION_ORDER,
  type FactionId,
  type ItemId,
  type Landmark,
  type NpcMood,
  type OutlawId,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { LIVE_RANGE, countOutlaws, dropOutlaws, fightBody, makeBody, outlawsOf, sendOutlaws, standing, type Band, type Body } from './bodies';
import type { DiplomacySystem } from './diplomacy';
import { atlasOf } from './explore';
import type { Game } from './game';
import { log } from './log';
import type { Player } from './players';
import { routeAt, type Route } from './routes';
import { talentCoins } from './talentHooks';
import { homeDistance, placeLevelAt } from './worldLevel';
import { giveXp } from './xp';

const MAX_CARAVANS = 2;
/** Seconds between departures; the first one after a start of the server; after no route was found. */
const GAP: [number, number] = [240, 420];
const FIRST: [number, number] = [120, 240];
const RETRY_SEC = 20;
export const CARAVAN_SPEED = 1.7;
const LENGTH: [number, number] = [60, 1600];
/** Candidate pairs looked at: the one that starts or ends nearest to a player goes. */
const TRIES = 8;
/** People: who, name; distance between two of them. */
const CREW = [
  { role: 'trader', fighter: false },
  { role: 'guard', fighter: true },
  { role: 'farmer', fighter: false },
  { role: 'guard', fighter: true },
] as const;
const CREW_NAME: Record<(typeof CREW)[number]['role'], string> = { trader: 'Trưởng đoàn', guard: 'Hộ vệ đoàn buôn', farmer: 'Phu khuân vác' };
const SPACING = 1.5;
const CATCH_UP = 3.4;
const AMBUSH_CHANCE = 0.75;
const AMBUSH_AT: [number, number] = [0.35, 0.75];
/** Never on a doorstep: tiles from a home, and beyond the edge of a settlement. */
const AMBUSH_HOME = 20;
const AMBUSH_TOWN = 8;
const FIGHT_SEC = 180;
/** Nobody near a fight for this long: it is decided by a roll. */
const LEFT_SEC = 8;
const LOST_UNSEEN = 0.3;
const LOST_ABANDONED = 0.5;
export const ESCORT_RANGE = 14;
const ESCORT_SEC = 90;
const ESCORT_PART = 0.35;
const NOTICE_RANGE = 40;
export const FIGHT_SHARE = 0.1;
/** A conversation holds the caravan up, this long in all. */
const HOLD_SEC = 6;
const HOLD_MAX = 30;
const PLUNDER = 0.25;
const REWARD = { xp: 160, coins: [30, 45] as [number, number], rep: 15, repWalk: 8 };
const LANDMARK_SEC = 5;

export interface Caravan {
  band: Band;
  from: NpcSite;
  to: NpcSite;
  fromName: string;
  toName: string;
  /** Whose caravan it is. */
  f: FactionId;
  /** The rival behind the outlaws, and the pair whose tension follows this trip. */
  foe?: { id: OutlawId; pair: string };
  route: Route;
  s: number;
  goods: { item: ItemId; qty: number }[];
  /** Distance of the ambush; Infinity = none (any more). */
  ambushAt: number;
  fightUntil: number;
  /** Seconds without anybody near during a fight. */
  alone: number;
  /** Outlaws that came. */
  sent: number;
  won: boolean;
  holdUntil: number;
  holdLeft: number;
  escort: Map<string, number>;
  told: Set<string>;
  paid: Set<string>;
  sentAt: number;
  layer: string;
}

export class CaravanSystem {
  readonly active: Caravan[] = [];
  private seq = 1;
  private nextAt?: number;
  private searching = 0;

  constructor(private readonly game: Game, private readonly dip: DiplomacySystem) {}

  // ---------------------------------------------------------------- Start

  private rand([a, b]: [number, number]): number {
    return a + this.dip.rand() * (b - a);
  }

  private traders(): { n: NpcSite; f: FactionId }[] {
    const atlas = atlasOf(this.game);
    return (atlas?.npcs ?? []).flatMap((n) => {
      const f = n.role === 'trader' && !atlas!.locationById.get(n.loc)?.hidden && !this.game.npcs.hidden(n) ? this.game.factions.ofNpc(n) : null;
      return f ? [{ n, f }] : [];
    });
  }

  /** Two traders whose peoples deal with each other, near a player when there is a choice. */
  private pick(): [NpcSite, NpcSite] | null {
    const all = this.traders();
    const players = this.game.worldPlayers();
    const any = () => all[Math.floor(this.dip.rand() * all.length)];
    let best: [NpcSite, NpcSite] | null = null;
    let bd = Infinity;
    for (let i = 0; i < TRIES; i++) {
      const a = any();
      const b = any();
      if (!a || !b || !this.dip.open(a.f, b.f)) continue;
      const d = Math.min(1e6, ...[a.n, b.n].flatMap((n) => players.filter((p) => this.game.layers.sees(p, n)).map((p) => Math.hypot(p.x - n.x, p.y - n.y))));
      if (d >= bd) continue;
      bd = d;
      best = [a.n, b.n];
    }
    return best;
  }

  /** Sends a caravan (tests: between two given traders). It leaves when its route is known; `done(null)` = no way. */
  send(from?: NpcSite, to?: NpcSite, done?: (c: Caravan | null) => void): boolean {
    const pair = from && to ? [from, to] : this.pick();
    if (!pair) return false;
    const [a, b] = pair as [NpcSite, NpcSite];
    const tile = (n: NpcSite) => ({ x: Math.floor(n.x), y: Math.floor(n.y) });
    this.searching++;
    this.dip.routes.find(tile(a), tile(b), (r) => {
      this.searching--;
      const c = r && r.length >= LENGTH[0] && r.length <= LENGTH[1] ? this.launch(a, b, r) : null;
      if (!c) this.nextAt = Math.min(this.nextAt ?? Infinity, this.game.world.simTime + RETRY_SEC);
      done?.(c);
    });
    return true;
  }

  private launch(from: NpcSite, to: NpcSite, route: Route): Caravan | null {
    const { game } = this;
    const atlas = atlasOf(game)!;
    const f = game.factions.ofNpc(from);
    const g = game.factions.ofNpc(to);
    if (!f || !g) return null;
    const n = this.seq++;
    const look = Math.floor(this.dip.rand() * 8);
    const band: Band = {
      id: `cv${n}`, mobs: new Set(), mobHp: 0, damage: new Map(), x: 0, y: 0, live: false,
      bodies: CREW.map((m, i) => makeBody(`cv${n}_${i}`, from.loc, f, m.role, CREW_NAME[m.role], m.fighter, look, i)),
    };
    const foes = [...new Set([f, g])].flatMap((x) =>
      FACTION_ORDER.flatMap((r) => {
        const id = r !== f && r !== g && relationOf(x, r) === 'rival' && !this.dip.truce(pairKey(x, r)) ? outlawsOf(r) : undefined;
        return id ? [{ id, pair: pairKey(x, r) }] : [];
      }),
    );
    const foe = foes[Math.floor(this.dip.rand() * foes.length)];
    const c: Caravan = {
      band, from, to, f, route, ...(foe ? { foe } : {}), fromName: atlas.locationById.get(from.loc)?.name ?? '', toName: atlas.locationById.get(to.loc)?.name ?? '',
      s: Math.min(6, route.length), goods: this.cargo(from, to), ambushAt: foe && this.dip.rand() < AMBUSH_CHANCE ? route.length * this.rand(AMBUSH_AT) : Infinity,
      fightUntil: 0, alone: 0, sent: 0, won: false, holdUntil: 0, holdLeft: HOLD_MAX, escort: new Map(), told: new Set(), paid: new Set(), sentAt: 0, layer: '',
    };
    this.active.push(c);
    this.follow(c, 0);
    this.sendLandmark(c);
    log(`Caravan ${band.id} left ${c.fromName} for ${c.toName} (${Math.round(route.length)} tiles)`);
    return c;
  }

  /** Up to three goods the other trader is short of, from this trader's shelves when possible. */
  private cargo(from: NpcSite, to: NpcSite): { item: ItemId; qty: number }[] {
    const { traders } = this.game;
    const own = new Set(traders.info(from.id)?.goods.map((g) => g.item));
    const want = (traders.info(to.id)?.goods ?? []).filter((g) => !g.rank).map((g) => ({ g, short: (traders.stockOf(to.id, g.item) ?? 0) / g.max - (own.has(g.item) ? 0.5 : 0) }));
    return want.sort((a, b) => a.short - b.short).slice(0, 3).map(({ g }) => ({ item: g.item, qty: Math.max(1, Math.ceil(g.max * 0.6)) }));
  }

  // ---------------------------------------------------------------- Tick

  update(dt: number): void {
    const now = this.game.world.simTime;
    if (this.dip.auto && this.active.length + this.searching < MAX_CARAVANS) {
      this.nextAt ??= now + this.rand(FIRST);
      if (now >= this.nextAt) {
        this.nextAt = now + this.rand(GAP);
        if (!this.send()) this.nextAt = now + RETRY_SEC;
      }
    }
    if (!this.active.length) return;
    const players = this.game.worldPlayers().filter((p) => !p.dead);
    for (const c of [...this.active]) this.tick(c, dt, now, players);
  }

  private tick(c: Caravan, dt: number, now: number, players: Player[]): void {
    const { band } = c;
    band.live = false;
    for (const p of players) {
      const d = Math.hypot(p.x - band.x, p.y - band.y);
      if (d > LIVE_RANGE || !this.game.layers.sees(p, band)) continue;
      band.live = true;
      if (d <= ESCORT_RANGE) c.escort.set(p.key, (c.escort.get(p.key) ?? 0) + dt);
      if (d <= NOTICE_RANGE && !c.told.has(p.key)) this.notice(c, p);
    }
    if (c.fightUntil) this.fight(c, dt, now);
    else {
      if (now >= c.holdUntil) c.s = Math.min(c.route.length, c.s + CARAVAN_SPEED * dt);
      this.follow(c, dt);
      if (c.s >= c.route.length) return this.arrive(c);
      if (c.s >= c.ambushAt) this.ambush(c, now);
    }
    if (this.active.includes(c) && now - c.sentAt >= LANDMARK_SEC) this.sendLandmark(c);
  }

  private notice(c: Caravan, p: Player): void {
    const s = this.game.sessionOf(p.key);
    if (!s) return;
    c.told.add(p.key);
    if (this.game.factions.rank(p, c.f).enter) this.game.toast(s, `🐪 Đoàn buôn của ${FACTIONS[c.f].icon} ${FACTIONS[c.f].name} đang đi qua. Đi cùng tới ${c.toName} để được thưởng.`);
  }

  /** Everybody to their place in the row: at once when nobody looks, else walking. */
  private follow(c: Caravan, dt: number): void {
    const { band } = c;
    const lead = routeAt(c.route, c.s);
    band.x = lead.x;
    band.y = lead.y;
    band.bodies.forEach((b, i) => {
      const at = this.slot(c, i);
      const d = Math.hypot(at.x - b.x, at.y - b.y);
      const step = CATCH_UP * dt;
      b.state = 'PATROL';
      b.act = undefined;
      b.actUntil = 0;
      if (!band.live || d > 25 || d <= step) [b.x, b.y] = [at.x, at.y];
      else {
        b.x += ((at.x - b.x) / d) * step;
        b.y += ((at.y - b.y) / d) * step;
      }
      b.a = d > 1 && band.live ? Math.atan2(at.y - b.y, at.x - b.x) : at.a;
    });
  }

  private slot(c: Caravan, i: number): { x: number; y: number; a: number } {
    return routeAt(c.route, Math.max(0, c.s - i * SPACING));
  }

  // ---------------------------------------------------------------- Ambush

  private ambush(c: Caravan, now: number): void {
    const { band } = c;
    if (c.s > c.route.length * 0.9) {
      c.ambushAt = Infinity;
      return;
    }
    const atlas = atlasOf(this.game)!;
    const { x, y } = band;
    if (homeDistance(this.game, x, y) < AMBUSH_HOME || atlas.locations.some((l) => l.friendly && Math.hypot(l.x - x, l.y - y) < l.r + AMBUSH_TOWN)) {
      c.ambushAt = c.s + 6; // a little farther on
      return;
    }
    c.ambushAt = Infinity;
    if (!band.live) {
      if (this.dip.rand() < LOST_UNSEEN) this.lose(c);
      return;
    }
    const { id } = c.foe!;
    const n = Math.min(6, 2 + this.watchers(c));
    sendOutlaws(this.game, band, id, n, x, y, [7, 11], placeLevelAt(this.game, x, y));
    if (!band.mobs.size) return;
    c.fightUntil = now + FIGHT_SEC;
    c.sent = band.mobs.size;
    c.alone = 0;
    for (const p of this.game.worldPlayers()) {
      const s = this.game.sessionOf(p.key);
      if (s && Math.hypot(p.x - x, p.y - y) <= LIVE_RANGE && this.game.layers.sees(p, band)) this.game.toast(s, `⚔️ ${OUTLAWS[id].name} chặn đường đoàn buôn! Giúp họ giữ hàng.`, 'error');
    }
    this.sendLandmark(c);
  }

  private watchers(c: Caravan): number {
    return Math.max(1, this.game.worldPlayers().filter((p) => !p.dead && Math.hypot(p.x - c.band.x, p.y - c.band.y) <= LIVE_RANGE && this.game.layers.sees(p, c.band)).length);
  }

  private fight(c: Caravan, dt: number, now: number): void {
    const { band } = c;
    if (!countOutlaws(this.game, band)) return this.over(c, true);
    if (!band.live) {
      c.alone += dt;
      if (c.alone < LEFT_SEC) return;
      if (this.dip.rand() < LOST_ABANDONED) this.lose(c);
      else this.over(c, false);
      return;
    }
    c.alone = 0;
    band.bodies.forEach((b, i) => {
      const at = this.slot(c, i);
      fightBody(this.game, band, b, [], at.x, at.y, dt);
    });
    if (!band.bodies.some(standing)) this.lose(c);
    else if (now >= c.fightUntil) this.over(c, false);
  }

  /** The caravan goes on: the outlaws are dead (`beaten`) or gave up. */
  private over(c: Caravan, beaten: boolean): void {
    const { band } = c;
    const helpers = this.dip.fighters(band, FIGHT_SHARE);
    dropOutlaws(this.game, band);
    c.fightUntil = 0;
    for (const b of band.bodies) b.hp = Math.max(b.hp, 60);
    if (!beaten) return;
    c.won = true;
    if (c.foe && helpers.length) this.dip.move(c.foe.pair, -6, `đoàn buôn ${FACTIONS[c.f].name} được bảo vệ`);
    for (const p of helpers) this.pay(c, p, true);
    this.sendLandmark(c);
  }

  /** Bandaging the people counts as walking along for a while. */
  helped(band: Band, p: Player): void {
    const c = this.active.find((q) => q.band === band);
    if (c) c.escort.set(p.key, (c.escort.get(p.key) ?? 0) + 30);
  }

  // ---------------------------------------------------------------- End

  /** Seconds beside the caravan that earn the reward. */
  need(c: Caravan): number {
    return Math.min(ESCORT_SEC, (ESCORT_PART * c.route.length) / CARAVAN_SPEED);
  }

  private pay(c: Caravan, p: Player, fought: boolean): void {
    if (c.paid.has(p.key)) return;
    c.paid.add(p.key);
    const { game } = this;
    const k = rewardMult(p.level, placeLevelAt(game, c.band.x, c.band.y)) * (fought ? 1 : 0.6);
    const xp = Math.round(REWARD.xp * k);
    const coins = talentCoins(p, Math.round(this.rand(REWARD.coins) * k));
    const lost = addItem(p.inv, 'coin', coins);
    giveXp(game, p, xp);
    game.factions.repAdd(p, c.f, fought ? REWARD.rep : REWARD.repWalk, 'defence', { why: 'bảo vệ đoàn buôn' });
    const s = game.sessionOf(p.key);
    if (s) game.toast(s, `🐪 Đoàn buôn cảm ơn bạn: +${coins - lost} 🟡 +${xp} XP${lost ? ' (túi đầy)' : ''}`);
  }

  private arrive(c: Caravan): void {
    this.game.traders.deliver(c.to.id, c.goods);
    if (c.foe && !c.won) this.dip.move(c.foe.pair, -1, `đoàn buôn ${FACTIONS[c.f].name} tới nơi an toàn`);
    const need = this.need(c);
    for (const [key, sec] of c.escort) {
      const p = this.game.players.get(key);
      if (p && sec >= need) this.pay(c, p, false);
    }
    this.end(c, 'arrived');
  }

  private lose(c: Caravan): void {
    this.game.traders.plunder(c.to.id, PLUNDER);
    this.game.systemChat(`💸 Đoàn buôn của ${FACTIONS[c.f].icon} ${FACTIONS[c.f].name} tới ${c.toName} bị ${OUTLAWS[c.foe!.id].name} cướp sạch. Hàng ở đó sẽ khan hiếm.`);
    this.dip.move(c.foe!.pair, this.rand([8, 10]), `đoàn buôn ${FACTIONS[c.f].name} bị cướp`);
    this.end(c, 'robbed');
  }

  private end(c: Caravan, how: string): void {
    dropOutlaws(this.game, c.band);
    this.active.splice(this.active.indexOf(c), 1);
    this.game.broadcastWorld({ t: 'landmarkGone', id: c.band.id });
    log(`Caravan ${c.band.id} to ${c.toName}: ${how}`);
  }

  // ---------------------------------------------------------------- Clients

  private landmark(c: Caravan): Landmark {
    const { band } = c;
    const fight = c.fightUntil > 0;
    return {
      id: band.id, kind: 'event', dip: 'caravan', name: `🐪 Đoàn buôn ${FACTIONS[c.f].name} → ${c.toName}`, x: Math.floor(band.x), y: Math.floor(band.y), active: true,
      sec: Math.max(0, Math.round(fight ? c.fightUntil - this.game.world.simTime : (c.route.length - c.s) / CARAVAN_SPEED)),
      ...(fight ? { left: band.mobs.size, total: c.sent } : {}),
    };
  }

  landmarks(): Landmark[] {
    return this.active.map((c) => this.landmark(c));
  }

  private sendLandmark(c: Caravan): void {
    const layer = layerAt(c.band.x, c.band.y) ?? '';
    // Through a link: the map it leaves must forget it.
    if (c.layer && c.layer !== layer) this.game.broadcastWorld({ t: 'landmarkGone', id: c.band.id });
    c.layer = layer;
    c.sentAt = this.game.world.simTime;
    this.game.broadcastWorld({ t: 'landmark', lm: this.landmark(c) });
  }

  /** What somebody of a caravan says; null = not one of theirs. */
  talk(band: Band, b: Body, p: Player): { text: string; mood: NpcMood; title: string; services: [] } | null {
    const c = this.active.find((q) => q.band === band);
    if (!c) return null;
    const now = this.game.world.simTime;
    if (!c.fightUntil && c.holdLeft > 0) {
      const sec = Math.min(HOLD_SEC, c.holdLeft);
      c.holdLeft -= sec;
      c.holdUntil = now + sec;
      b.a = Math.atan2(p.y - b.y, p.x - b.x);
    }
    const min = Math.max(1, Math.round((c.route.length - c.s) / CARAVAN_SPEED / 60));
    const goods = c.goods.map((g) => `${g.qty} ${ITEMS[g.item].icon}`).join(', ');
    const mine = c.escort.get(p.key) ?? 0;
    const owed = c.paid.has(p.key) ? 'Ơn của bạn chúng tôi không quên.' : mine >= this.need(c) ? 'Bạn đi cùng đủ lâu rồi, tới nơi sẽ có thưởng.' : 'Ai đi cùng một đoạn, hoặc giúp đánh cướp, đều có phần thưởng.';
    const text = c.fightUntil
      ? 'Cướp! Giữ lấy hàng, đừng để chúng tới gần!'
      : `Đoàn chúng tôi đi từ ${c.fromName} tới ${c.toName}, còn khoảng ${min} phút đường. ${goods ? `Trên xe có ${goods}. ` : ''}${owed}`;
    return { text, mood: c.fightUntil ? 'surprised' : 'neutral', title: b.site.role === 'guard' ? 'Hộ vệ' : b.site.role === 'trader' ? 'Trưởng đoàn buôn' : 'Phu khuân vác', services: [] };
  }
}
