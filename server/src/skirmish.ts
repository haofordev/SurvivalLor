/**
 * Border skirmish of two rival peoples whose tension reached 100 (docs/GAME_RULES.md §35; owned by diplomacy.ts), one at a time. Two
 * patrols of four meet on open ground where one people's land ends on the way to the other's capital, and outlaws of both peoples use it
 * to attack everybody. It ends
 * - in peace when the outlaws are dead, a player did a fair part of it and nobody took a side,
 * - in a victory when one patrol has nobody standing (players may stand with a side: its people hit harder and take less),
 * - in a draw after SKIRMISH_SEC.
 * With nobody near it stands still and only the clock runs. Not saved: the pair keeps its 100 and it starts again.
 */
import {
  FACTIONS,
  OUTLAWS,
  ZONES,
  addItem,
  factionOfZone,
  rewardMult,
  sameLayer,
  tileBlocked,
  zoneAt,
  type FactionId,
  type Landmark,
  type NpcMood,
  type S2C,
} from '../../shared/index';
import type { NpcSite, Tile } from './atlasTypes';
import { LIVE_RANGE, countOutlaws, dropOutlaws, fightBody, makeBody, outlawsOf, sendOutlaws, standing, type Band, type Body } from './bodies';
import { AFTER_STALE, AFTER_TRUCE, type DiplomacySystem, type Pair } from './diplomacy';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import type { Route } from './routes';
import { talentCoins } from './talentHooks';
import { homeDistance, placeLevelAt } from './worldLevel';
import { giveXp } from './xp';

export const SKIRMISH_SEC = 480;
const PER_SIDE = 4;
const OUTLAWS_PER_SIDE: [number, number] = [2, 3];
const HOME_GAP = 30;
/** Route tiles before and behind the border that are looked at, and the open share of the ground around a spot. */
const REACH = 120;
const FIELD = 5;
const OPEN_SHARE = 0.68;
/** Tiles of a patrol's line from the middle; between two people. */
const LINE = 4;
const GAP = 1.7;
/** Standing with a side: counted within this range; added strength per player, for at most BOOST_MAX players. */
const SIDE_RANGE = 22;
const BOOST = 0.5;
const BOOST_MAX = 2;
/** A fight left to itself lasts some minutes, so whoever comes can still change it. */
const TOUGH = 2.4;
/** Seconds beside the fight that make a supporter a winner. */
const SIDE_SEC = 40;
const PEACE_SHARE = 0.1;
const AFTER_VICTORY = 50;
const RETRY_SEC = 5;
/** Banner for players this near (same layer); the others read it in the world news. */
const BANNER_RANGE = 160;
const REWARD = { xp: 260, coins: [40, 60] as [number, number], rep: 15, repSide: 20, repAgainst: -12 };

type Service = Extract<S2C, { t: 'npcDialog' }>['services'][number];

export interface Skirmish {
  pair: Pair;
  band: Band;
  endsAt: number;
  zone: string;
  outlaws: number;
  siders: Map<string, { f: FactionId; sec: number }>;
  sentAt: number;
  sig: string;
}

export class SkirmishSystem {
  fight: Skirmish | null = null;
  private seq = 1;
  private nextTry = 0;
  /** Tiles worth looking at per pair, on the way from a to b around the border ('wait' = the route is being searched). */
  private readonly borders = new Map<string, Tile[] | 'wait'>();

  constructor(private readonly game: Game, private readonly dip: DiplomacySystem) {}

  /** Key of the pair fighting now. */
  get pair(): string | null {
    return this.fight?.pair.key ?? null;
  }

  get left(): number {
    return this.fight ? Math.max(0, this.fight.endsAt - this.game.world.simTime) : 0;
  }

  // ---------------------------------------------------------------- Where

  private capital(f: FactionId): NpcSite | undefined {
    const atlas = atlasOf(this.game);
    const loc = atlas?.locations.find((l) => l.kind === 'capital' && l.name === FACTIONS[f].capital) ?? atlas?.locations.find((l) => l.kind === 'town' && this.owner(l.x, l.y) === f);
    return loc && atlas!.npcs.find((n) => n.loc === loc.id && n.role === 'trader');
  }

  private owner(x: number, y: number): FactionId | null {
    return factionOfZone(zoneAt(x, y, this.game.world.w, this.game.world.h));
  }

  private border(p: Pair): Tile[] | 'wait' {
    const known = this.borders.get(p.key);
    if (known) return known;
    this.borders.set(p.key, 'wait');
    const [a, b] = [this.capital(p.a), this.capital(p.b)];
    const tile = (n: NpcSite) => ({ x: Math.floor(n.x), y: Math.floor(n.y) });
    if (a && b) this.dip.routes.find(tile(a), tile(b), (r) => this.borders.set(p.key, r ? this.along(r, p) : this.byLinks(p)));
    else this.borders.set(p.key, this.byLinks(p));
    return this.borders.get(p.key)!;
  }

  /** The tiles of a route around the place where a's land ends, nearest to it first. */
  private along(r: Route, p: Pair): Tile[] {
    const tiles = r.legs.flatMap((l) => [...l.tiles]).map((i) => ({ x: i % r.w, y: Math.floor(i / r.w) }));
    let at = tiles.findIndex((t) => this.owner(t.x, t.y) !== p.a);
    if (at <= 0) at = tiles.length >> 1;
    return tiles.map((t, i) => ({ t, d: Math.abs(i - at) })).filter((o) => o.d <= REACH && o.d % 3 === 0).sort((x, y) => x.d - y.d).map((o) => o.t);
  }

  /** No way on foot between them: around the passages of their zones. */
  private byLinks(p: Pair): Tile[] {
    return (atlasOf(this.game)?.links ?? []).filter((l) => [p.a, p.b].includes(this.owner(l.ax, l.ay)!)).flatMap((l) => {
      const out: Tile[] = [];
      for (let d = 6; d <= 24; d += 3) for (let k = 0; k < 8; k++) out.push({ x: Math.round(l.ax + Math.cos((k * Math.PI) / 4) * d), y: Math.round(l.ay + Math.sin((k * Math.PI) / 4) * d) });
      return out;
    });
  }

  /** Open ground of one zone, away from homes and settlements. */
  private fieldOk(t: Tile): boolean {
    const { world } = this.game;
    const zone = zoneAt(t.x, t.y, world.w, world.h);
    let open = 0;
    for (let y = t.y - FIELD; y <= t.y + FIELD; y++) {
      for (let x = t.x - FIELD; x <= t.x + FIELD; x++) {
        if (!world.inBounds(x, y)) return false;
        if (!tileBlocked(world, x, y, true) && zoneAt(x, y, world.w, world.h) === zone) open++;
      }
    }
    if (tileBlocked(world, t.x, t.y, true) || open < OPEN_SHARE * (2 * FIELD + 1) ** 2) return false;
    if (homeDistance(this.game, t.x, t.y) < HOME_GAP) return false;
    return !atlasOf(this.game)!.locations.some((l) => l.friendly && sameLayer(l.x, l.y, t.x, t.y) && Math.hypot(l.x - t.x, l.y - t.y) < l.r + 12);
  }

  /** The nearest free tile to a point, on foot from the middle in a straight look. */
  private stand(x: number, y: number): { x: number; y: number } {
    for (let r = 0; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !tileBlocked(this.game.world, Math.floor(x) + dx, Math.floor(y) + dy, true)) return { x: Math.floor(x) + dx + 0.5, y: Math.floor(y) + dy + 0.5 };
        }
      }
    }
    return { x, y };
  }

  // ---------------------------------------------------------------- Start

  /** Starts the skirmish of a pair at 100 when there is a place and somebody who can reach it. */
  tryStart(p: Pair): boolean {
    const now = this.game.world.simTime;
    if (this.fight || now < this.nextTry) return false;
    this.nextTry = now + RETRY_SEC;
    const tiles = this.border(p);
    if (tiles === 'wait') return false;
    const at = tiles.find((t) => this.fieldOk(t));
    if (!at) {
      this.dip.settle(p.key, AFTER_STALE, 'hai bên rút quân');
      return false;
    }
    const zone = ZONES[zoneAt(at.x, at.y, this.game.world.w, this.game.world.h)];
    if (!this.game.allPlayers().some((q) => q.level >= zone.gate)) return false;
    this.start(p, at, zone);
    return true;
  }

  private start(p: Pair, at: Tile, zone: { name: string; icon: string }): void {
    const { game } = this;
    const n = this.seq++;
    const [cx, cy] = [at.x + 0.5, at.y + 0.5];
    const band: Band = { id: `sk${n}`, mobs: new Set(), mobHp: 0, damage: new Map(), x: cx, y: cy, live: false, bodies: [], tough: TOUGH, boost: (f) => this.boost(f) };
    const loc = this.capital(p.a)?.loc ?? '';
    // a's patrol on the side of its capital.
    const home = this.capital(p.a);
    const dir = home && sameLayer(home.x, home.y, cx, cy) ? Math.atan2(home.y - cy, home.x - cx) : 0;
    [p.a, p.b].forEach((f, side) => {
      const sign = side ? -1 : 1;
      for (let i = 0; i < PER_SIDE; i++) {
        const b = makeBody(`sk${n}_${side * PER_SIDE + i}`, loc, f, 'guard', `Lính tuần ${FACTIONS[f].name}`, true, n + side, i);
        const off = (i - (PER_SIDE - 1) / 2) * GAP;
        const q = this.stand(cx + Math.cos(dir) * LINE * sign - Math.sin(dir) * off, cy + Math.sin(dir) * LINE * sign + Math.cos(dir) * off);
        [b.x, b.y] = [q.x, q.y];
        [b.site.x, b.site.y] = [q.x, q.y]; // where it goes back to
        b.a = dir + (side ? 0 : Math.PI);
        band.bodies.push(b);
      }
    });
    this.fight = { pair: p, band, endsAt: game.world.simTime + SKIRMISH_SEC, zone: zone.name, outlaws: 0, siders: new Map(), sentAt: 0, sig: '' };
    const names = this.dip.names(p);
    game.systemChat(`⚔️ Giao tranh ở biên giới: ${names} đụng độ tại ${zone.icon} ${zone.name} (${at.x}, ${at.y}). Dẹp bọn phản loạn để giảng hòa, hoặc đứng về một bên.`);
    for (const q of game.worldPlayers()) {
      const s = game.sessionOf(q.key);
      if (s && Math.hypot(q.x - cx, q.y - cy) <= BANNER_RANGE && game.layers.sees(q, band)) game.banner(s, 'info', '⚔️ Giao tranh biên giới!', `${FACTIONS[p.a].name} và ${FACTIONS[p.b].name} đụng độ gần đây`);
    }
    this.dip.touch();
    this.sendLandmark();
    log(`Skirmish ${p.key} at ${at.x},${at.y} (${zone.name})`);
  }

  /** The outlaws come once somebody is there to see it. */
  private callOutlaws(k: Skirmish): void {
    const { band, pair } = k;
    const level = placeLevelAt(this.game, band.x, band.y);
    for (const f of [pair.a, pair.b]) {
      const id = outlawsOf(f);
      const n = OUTLAWS_PER_SIDE[0] + Math.floor(this.dip.rand() * (OUTLAWS_PER_SIDE[1] - OUTLAWS_PER_SIDE[0] + 1));
      if (id) sendOutlaws(this.game, band, id, n, band.x, band.y, [8, 12], level);
    }
    k.outlaws = band.mobs.size;
  }

  // ---------------------------------------------------------------- Tick

  update(dt: number): void {
    const k = this.fight;
    if (!k) return;
    const { game } = this;
    const { band } = k;
    const now = game.world.simTime;
    if (now >= k.endsAt) return this.end('draw');
    band.live = false;
    for (const p of game.worldPlayers()) {
      if (p.dead || !game.layers.sees(p, band)) continue;
      const d = Math.hypot(p.x - band.x, p.y - band.y);
      if (d <= LIVE_RANGE) band.live = true;
      const s = k.siders.get(p.key);
      if (s && d <= SIDE_RANGE) s.sec += dt;
    }
    if (band.live) {
      if (!k.outlaws) this.callOutlaws(k);
      const half = [band.bodies.slice(0, PER_SIDE), band.bodies.slice(PER_SIDE)] as const;
      const up = half.map((l) => l.some(standing));
      if (!up[0] && !up[1]) return this.end('draw');
      if (!up[0] || !up[1]) return this.end('victory', up[0] ? k.pair.a : k.pair.b);
      if (!countOutlaws(game, band) && !k.siders.size && this.dip.fighters(band, PEACE_SHARE).length) return this.end('peace');
      for (const side of [0, 1] as const) for (const b of half[side]) fightBody(game, band, b, half[1 - side]!, b.site.x, b.site.y, dt);
    }
    const sig = `${band.mobs.size}`;
    if (sig !== k.sig || now - k.sentAt >= 20) this.sendLandmark();
  }

  private boost(f: FactionId): number {
    let n = 0;
    for (const [key, s] of this.fight?.siders ?? []) {
      const p = this.game.players.get(key);
      if (s.f === f && p && !p.dead && !p.dungeon && this.game.sessionOf(key)?.inWorld && Math.hypot(p.x - this.fight!.band.x, p.y - this.fight!.band.y) <= SIDE_RANGE) n++;
    }
    return 1 + BOOST * Math.min(BOOST_MAX, n);
  }

  // ---------------------------------------------------------------- End

  end(how: 'peace' | 'victory' | 'draw', winner?: FactionId): void {
    const k = this.fight;
    if (!k) return;
    const { game } = this;
    const { band, pair } = k;
    const helpers = this.dip.fighters(band, PEACE_SHARE);
    dropOutlaws(game, band);
    game.broadcastWorld({ t: 'landmarkGone', id: band.id });
    const names = this.dip.names(pair);
    const level = placeLevelAt(game, band.x, band.y);
    if (how === 'peace') {
      for (const p of helpers) this.pay(p, level, 1, [[pair.a, REWARD.rep], [pair.b, REWARD.rep]]);
      game.systemChat(`🕊️ ${names} ngừng giao tranh nhờ ${helpers.map((p) => p.display).join(', ')} dẹp bọn phản loạn.`);
    } else {
      const against = (f: FactionId): FactionId => (f === pair.a ? pair.b : pair.a);
      for (const [key, s] of k.siders) {
        const p = game.players.get(key);
        const won = how === 'victory' && s.f === winner;
        if (p && s.sec >= SIDE_SEC) this.pay(p, level, won ? 1 : 0.4, [[s.f, won ? REWARD.repSide : REWARD.repSide / 4], [against(s.f), REWARD.repAgainst]]);
      }
      for (const p of helpers) if (!k.siders.has(p.key)) this.pay(p, level, 0.6, [[pair.a, 5], [pair.b, 5]]);
      game.systemChat(how === 'victory' ? `⚔️ ${FACTIONS[winner!].icon} ${FACTIONS[winner!].name} thắng trận giao tranh ở ${k.zone}.` : `⚔️ Giao tranh giữa ${names} kết thúc bất phân thắng bại.`);
    }
    this.fight = null;
    const [v, why] = how === 'peace' ? [AFTER_TRUCE, 'giảng hòa sau giao tranh'] : how === 'victory' ? [AFTER_VICTORY, `${FACTIONS[winner!].name} thắng giao tranh`] : [AFTER_STALE, 'giao tranh bất phân thắng bại'];
    this.dip.settle(pair.key, v as number, why as string);
    log(`Skirmish ${pair.key}: ${how}${winner ? ` ${winner}` : ''}`);
  }

  private pay(p: Player, level: number, part: number, rep: [FactionId, number][]): void {
    const { game } = this;
    const k = rewardMult(p.level, level) * part;
    const xp = Math.round(REWARD.xp * k);
    const coins = talentCoins(p, Math.round((REWARD.coins[0] + this.dip.rand() * (REWARD.coins[1] - REWARD.coins[0])) * k));
    const lost = addItem(p.inv, 'coin', coins);
    giveXp(game, p, xp);
    // raw: taking a side already says whom it helps and whom it hurts.
    for (const [f, n] of rep) game.factions.repAdd(p, f, n, 'defence', { why: 'giao tranh biên giới', raw: true });
    const s = game.sessionOf(p.key);
    if (s) game.toast(s, `⚔️ Giao tranh kết thúc: +${coins - lost} 🟡 +${xp} XP${lost ? ' (túi đầy)' : ''}`);
  }

  // ---------------------------------------------------------------- Clients

  landmarks(): Landmark[] {
    const k = this.fight;
    if (!k) return [];
    return [{
      id: k.band.id, kind: 'event', dip: 'skirmish', name: `⚔️ Giao tranh: ${FACTIONS[k.pair.a].name} và ${FACTIONS[k.pair.b].name}`, x: Math.floor(k.band.x), y: Math.floor(k.band.y), active: true,
      sec: Math.round(this.left), ...(k.outlaws ? { left: k.band.mobs.size, total: k.outlaws } : {}),
    }];
  }

  private sendLandmark(): void {
    const k = this.fight!;
    k.sentAt = this.game.world.simTime;
    k.sig = `${k.band.mobs.size}`;
    for (const lm of this.landmarks()) this.game.broadcastWorld({ t: 'landmark', lm });
  }

  /** Why p cannot stand with f; null = they can. */
  private sideWhy(p: Player, f: FactionId): string | null {
    const mine = this.fight?.siders.get(p.key);
    if (mine) return mine.f === f ? 'Bạn đang đứng về phía này' : `Bạn đã đứng về phía ${FACTIONS[mine.f].name}`;
    return this.game.factions.rank(p, f).enter ? null : `${FACTIONS[f].name} chưa tin bạn: cần danh tiếng Trung lập`;
  }

  /** C2S npcService 'side'. */
  side(s: Session, p: Player, f: FactionId): boolean {
    const k = this.fight;
    if (!k) return false;
    const why = this.sideWhy(p, f);
    if (why) {
      this.game.toast(s, why, 'error');
      return false;
    }
    k.siders.set(p.key, { f, sec: 0 });
    this.game.toast(s, `⚔️ Bạn đứng về phía ${FACTIONS[f].icon} ${FACTIONS[f].name}. Ở gần để tiếp sức cho họ.`);
    return true;
  }

  talk(b: Body, p: Player): { text: string; mood: NpcMood; title: string; services: Service[] } | null {
    const k = this.fight;
    if (!k?.band.bodies.includes(b)) return null;
    const foe = b.side === k.pair.a ? k.pair.b : k.pair.a;
    const mine = k.siders.get(p.key)?.f;
    const groups = [k.pair.a, k.pair.b].flatMap((f) => outlawsOf(f) ?? []).map((o) => OUTLAWS[o].name).join(' và ');
    const text = mine === b.side
      ? 'Có bạn ở đây, anh em vững tay hẳn. Đừng đi xa.'
      : mine
        ? 'Bạn đứng về phía bên kia rồi. Tránh ra.'
        : `${FACTIONS[foe].name} lấn sang đất chúng tôi, lại thêm ${groups} thừa nước đục thả câu. Dẹp bọn phản loạn thì hai bên còn nói chuyện được. Hoặc bạn đứng hẳn về phía chúng tôi.`;
    const closed = this.sideWhy(p, b.side);
    return { text, mood: mine && mine !== b.side ? 'angry' : 'neutral', title: 'Lính tuần biên giới', services: [{ id: 'side', label: `⚔️ Đứng về phía ${FACTIONS[b.side].name}`, ...(closed ? { closed } : {}) }] };
  }
}
