/**
 * Gods: patrons, favour, deeds, blessings, trials, the legendary lamp and the fallen seals (rules in shared/gods.ts, shared/trials.ts).
 *
 * - Player.gods (saved with the player, a new life starts without): patron, favour and rank per god, the blessing in use, cooldowns.
 * - Favour comes from deed(p, what), called where the thing happens (smithing, survival, combat…); the patron up to FAVOUR_DAY a world
 *   day, every other god up to a quarter of it. taboo(p, what) takes favour of the patron away.
 * - A shrine is an atlas spot (kind shrine / trial) or the altar of a temple room, within SHRINE_RANGE.
 * - World state (save / load): what was given to each fallen seal, and the court that holds the First Lamp.
 * - What the 24 blessings do: blessings.ts. The 24 trials: godTrials.ts.
 */
import {
  FALLEN_GODS,
  FAVOUR_DAY,
  FAVOUR_MAX,
  GODS,
  GOD_ORDER,
  ITEMS,
  LAYERS,
  PLEDGE_LEVEL,
  TRIALS,
  TRIAL_AT,
  TRIAL_LEVEL,
  TRIAL_RETRY_SEC,
  Terrain,
  countItem,
  layerAt,
  removeItem,
  zoneAt,
  type FaithView,
  type FallenGodId,
  type GodCourt,
  type GodDeed,
  type GodId,
  type GodTaboo,
  type ItemId,
} from '../../shared/index';
import type { LayerSpot } from './atlasTypes';
import { Blessings } from './blessings';
import { setTile } from './bridges';
import { sinceCombat } from './classes';
import { nightNow } from './combat';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { GodTrials } from './godTrials';
import { log } from './log';
import type { Monster } from './monsters';
import type { Player } from './players';
import { giveEssence } from './scrollDrops';
import { isNum } from './util';
import { giveXp } from './xp';

type Msg = Record<string, unknown>;

export const SHRINE_RANGE = 3;
/** Seconds out of a fight before a trial starts. */
const TRIAL_COMBAT_SEC = 10;
const TABOO_LOSS: Record<Exclude<GodTaboo, 'none'>, number> = { kill_neutral: 5, leave_npc_down: 20, break_quest: 25, die_boss: 40 };
const TABOO_TEXT: Record<Exclude<GodTaboo, 'none'>, string> = {
  kill_neutral: 'giết một sinh vật không gây hại',
  leave_npc_down: 'bỏ mặc người gục ngã',
  break_quest: 'bỏ dở lời hứa',
  die_boss: 'gục ngã trước kẻ thù lớn',
};

/** What a broken seal takes, and how much of the seal each kind makes up. */
export const SEAL_NEEDS: { item: ItemId; qty: number; share: number }[] = [
  { item: 'fallen_halo', qty: 120, share: 0.5 },
  { item: 'ambrosia', qty: 40, share: 0.3 },
  { item: 'relic', qty: 20, share: 0.2 },
];
const SEAL_XP = 8;
/** Corrupted ground within this many tiles of a restored seal heals. */
export const SEAL_HEAL_R = 24;

/** The First Lamp: from this level and this many trials of the patron. */
export const LEGEND_LEVEL = 60;
export const LEGEND_RANK = 1;
const LEGEND_TRACES = 3;
const LEGEND_OIL = 10;
/** The court that holds the lamp: its followers' blessings come back this much faster. */
export const LAMP_COOLDOWN = 0.75;

/** `step`: 0 not begun, 1 the traces, 2 the spark of a fallen god, 3 bring it home. */
export interface LegendState {
  step: 0 | 1 | 2 | 3;
  traces: string[];
}
export interface PlayerGods {
  patron: GodId | null;
  favour: Partial<Record<GodId, number>>;
  rank: Partial<Record<GodId, number>>;
  blessing: string | null;
  /** World time each blessing is ready again. */
  cd: Record<string, number>;
  /** Favour earned on world day `day`. */
  day: number;
  got: Partial<Record<GodId, number>>;
  /** root_road: the marked tree. */
  mark: { x: number; y: number } | null;
  legend: LegendState;
  /** Runtime: night_veil works here and now; duel_mark. */
  veil?: boolean;
  duel?: { mob: string; until: number };
}

export function newPlayerGods(): PlayerGods {
  return { patron: null, favour: {}, rank: {}, blessing: null, cd: {}, day: 0, got: {}, mark: null, legend: { step: 0, traces: [] } };
}

const isGod = (g: unknown): g is GodId => typeof g === 'string' && Object.hasOwn(GODS, g);

export function godsFromSave(raw: unknown): PlayerGods {
  const g = newPlayerGods();
  if (!raw || typeof raw !== 'object') return g;
  const r = raw as Partial<PlayerGods>;
  if (isGod(r.patron)) g.patron = r.patron;
  for (const id of GOD_ORDER) {
    const f = r.favour?.[id];
    const k = r.rank?.[id];
    const t = r.got?.[id];
    if (isNum(f) && f > 0) g.favour[id] = Math.min(FAVOUR_MAX, f);
    if (isNum(k) && k > 0) g.rank[id] = Math.min(3, Math.floor(k));
    if (isNum(t) && t > 0) g.got[id] = t;
  }
  if (typeof r.blessing === 'string' && g.patron && ownsBlessing(g, r.blessing)) g.blessing = r.blessing;
  for (const [id, at] of Object.entries(r.cd ?? {})) if (isNum(at)) g.cd[id] = at;
  if (isNum(r.day)) g.day = r.day;
  if (r.mark && isNum(r.mark.x) && isNum(r.mark.y)) g.mark = { x: r.mark.x, y: r.mark.y };
  const l = r.legend;
  if (l && [0, 1, 2, 3].includes(l.step)) g.legend = { step: l.step, traces: Array.isArray(l.traces) ? l.traces.filter((x) => typeof x === 'string').slice(0, LEGEND_TRACES) : [] };
  return g;
}

export function godsToSave(g: PlayerGods): PlayerGods | undefined {
  if (!g.patron && !Object.keys(g.favour).length) return undefined;
  const { veil: _v, duel: _d, ...rest } = g;
  return rest;
}

/** The blessing is one of the patron's, and its trial is won. */
export function ownsBlessing(g: PlayerGods, id: string): boolean {
  if (!g.patron) return false;
  const i = GODS[g.patron].blessings.findIndex((b) => b.id === id);
  return i >= 0 && i < (g.rank[g.patron] ?? 0);
}

export class GodSystem {
  readonly bless: Blessings;
  readonly trials: GodTrials;
  private readonly given: Record<FallenGodId, Partial<Record<ItemId, number>>> = { morvath: {}, ishkara: {}, belthas: {} };
  private holder: GodCourt | null = null;
  /** Last S2C faith of each player (without the parts that only count down). */
  private readonly sent = new Map<string, string>();
  private nextPush = 0;

  constructor(private readonly game: Game) {
    this.bless = new Blessings(game, this);
    this.trials = new GodTrials(game, this);
  }

  // ---------------------------------------------------------------- Save

  load(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const r = raw as { given?: Record<string, Record<string, unknown>>; holder?: unknown };
    if (r.holder === 'dawn' || r.holder === 'dusk') this.holder = r.holder;
    for (const id of Object.keys(this.given) as FallenGodId[]) {
      for (const n of SEAL_NEEDS) {
        const q = r.given?.[id]?.[n.item];
        if (isNum(q) && q > 0) this.given[id][n.item] = Math.min(n.qty, Math.floor(q));
      }
    }
  }

  toSave(): unknown {
    return { given: this.given, holder: this.holder };
  }

  // ---------------------------------------------------------------- Deeds

  private newDay(g: PlayerGods): void {
    if (g.day === this.game.world.day) return;
    g.day = this.game.world.day;
    g.got = {};
  }

  /** `p` did something the gods care about, `n` times. */
  deed(p: Player, what: GodDeed, n = 1): void {
    const g = p.gods;
    this.newDay(g);
    for (const id of GOD_ORDER) {
      const v = GODS[id].deeds[what];
      if (!v || !(n > 0)) continue;
      const cap = id === g.patron ? FAVOUR_DAY : FAVOUR_DAY / 4;
      const got = g.got[id] ?? 0;
      const have = g.favour[id] ?? 0;
      const gain = Math.min(v * n, cap - got, FAVOUR_MAX - have);
      if (!(gain > 0)) continue;
      g.got[id] = got + gain;
      g.favour[id] = have + gain;
      if (id !== g.patron) continue;
      const rank = g.rank[id] ?? 0;
      const s = this.game.sessionOf(p.key);
      if (s && rank < 3 && have < TRIAL_AT[rank]! && have + gain >= TRIAL_AT[rank]!) {
        this.game.banner(s, 'info', `${GODS[id].icon} ${GODS[id].name} gọi bạn`, `Thử thách "${TRIALS[id][rank]!.name}" đã mở ở đền thờ`);
      }
    }
  }

  taboo(p: Player, what: Exclude<GodTaboo, 'none'>): void {
    const g = p.gods;
    if (!g.patron || GODS[g.patron].taboo !== what) return;
    const have = g.favour[g.patron] ?? 0;
    if (have <= 0) return;
    const loss = Math.min(have, TABOO_LOSS[what]);
    g.favour[g.patron] = have - loss;
    const s = this.game.sessionOf(p.key);
    if (s) this.game.toast(s, `${GODS[g.patron].icon} ${GODS[g.patron].name} không vui: ${TABOO_TEXT[what]} (−${Math.ceil(loss)} ơn thần)`, 'error');
  }

  // ---------------------------------------------------------------- Hooks

  /** A kill paid to `team` (combat.ts onMonsterDead). */
  onKill(m: Monster, killer: Player, team: Player[], family: string | undefined, neutral: boolean): void {
    if (m.minionOf) return;
    for (const p of team) {
      if (family === 'undead') this.deed(p, 'kill_undead');
      if (family === 'demon') this.deed(p, 'kill_demon');
      if (family === 'aquatic') this.deed(p, 'kill_sea');
      if (m.tier) this.deed(p, 'kill_elite');
      if (nightNow(this.game)) this.deed(p, 'kill_night');
    }
    if (neutral) this.taboo(killer, 'kill_neutral');
    this.bless.onKill(killer, m);
  }

  /** `p` was paid for a boss (boss.ts, zoneBosses.ts, dungeons.ts, events.ts, lairs.ts). */
  onBoss(p: Player, kind?: string): void {
    this.deed(p, 'kill_boss');
    const l = p.gods.legend;
    if (kind?.startsWith('fallen_') && kind !== 'fallen_seraph' && l.step === 2) {
      l.step = 3;
      const s = this.game.sessionOf(p.key);
      if (s) this.game.banner(s, 'info', '🏮 Tàn lửa đầu tiên', 'Mang nó cùng dầu thánh về đền của vị thần mình theo');
    }
  }

  onDeath(p: Player, bossNear: boolean): void {
    if (bossNear) this.taboo(p, 'die_boss');
  }

  onDawn(): void {
    for (const p of this.game.allPlayers()) if (!p.dead) this.deed(p, 'survive_night');
  }

  /** hp ran out: true = the player lives on at 1 hp (a trial lost, or Second Dawn). */
  saves(p: Player): boolean {
    if (this.trials.fail(p, 'Bạn đã gục ngã')) return true;
    return this.bless.secondDawn(p);
  }

  /** A hit on a monster of a trial: true = the trial took care of it. */
  trialHit(m: Monster, amount: number): boolean {
    return this.trials.onHit(m, amount);
  }

  // ---------------------------------------------------------------- Places

  /** The shrine in reach: its god, 'any' in a temple. */
  shrineOf(p: Player): GodId | 'any' | null {
    const room = this.game.rooms.roomOf(p);
    if (room) {
      if (room.site?.purpose !== 'temple') return null;
      const altar = room.plan?.props.find((o) => o.k === 'altar');
      if (!altar) return null;
      const dx = Math.max(altar.x - p.x, 0, p.x - (altar.x + altar.w));
      const dy = Math.max(altar.y - p.y, 0, p.y - (altar.y + altar.h));
      return Math.hypot(dx, dy) <= SHRINE_RANGE ? 'any' : null;
    }
    return this.spotNear(p, (o) => (o.kind === 'shrine' || o.kind === 'trial') && !!o.god)?.god ?? null;
  }

  private spotNear(p: Player, ok: (o: LayerSpot) => boolean): LayerSpot | null {
    if (p.dungeon) return null;
    let best: LayerSpot | null = null;
    let bd = SHRINE_RANGE;
    for (const o of atlasOf(this.game)?.spots ?? []) {
      const d = Math.hypot(o.x + 0.5 - p.x, o.y + 0.5 - p.y);
      if (d <= bd && ok(o)) {
        best = o;
        bd = d;
      }
    }
    return best;
  }

  /** Night, or a place without light (night_veil). */
  darkAt(p: Player): boolean {
    if (this.game.rooms.roomOf(p)) return false;
    if (p.dungeon || nightNow(this.game)) return true;
    const l = layerAt(p.x, p.y);
    return (!!l && LAYERS[l].light <= 0.3) || zoneAt(p.x, p.y, this.game.world.w, this.game.world.h) === 'shadow';
  }

  // ---------------------------------------------------------------- Seals

  sealPct(id: FallenGodId): number {
    let sum = 0;
    for (const n of SEAL_NEEDS) sum += ((this.given[id][n.item] ?? 0) / n.qty) * n.share;
    return sum >= 1 - 1e-9 ? 100 : sum * 100;
  }

  sealRestored(spotId: string): boolean {
    const o = atlasOf(this.game)?.spots?.find((q) => q.id === spotId);
    return o?.kind === 'seal' && !!o.fallen && this.sealPct(o.fallen) >= 100;
  }

  private sealLeft(id: FallenGodId): { item: ItemId; qty: number }[] {
    return SEAL_NEEDS.map((n) => ({ item: n.item, qty: n.qty - (this.given[id][n.item] ?? 0) })).filter((n) => n.qty > 0);
  }

  handleSealGive(s: Session, p: Player): void {
    if (p.dead) return;
    const o = this.spotNear(p, (q) => q.kind === 'seal' && !!q.fallen);
    if (!o?.fallen) return this.game.toast(s, 'Hãy lại gần ấn phong hơn', 'error');
    const parts: string[] = [];
    let n = 0;
    for (const need of this.sealLeft(o.fallen)) {
      const q = Math.min(need.qty, countItem(p.inv, need.item));
      if (q <= 0) continue;
      removeItem(p.inv, need.item, q);
      this.given[o.fallen][need.item] = (this.given[o.fallen][need.item] ?? 0) + q;
      parts.push(`${q} ${ITEMS[need.item].icon}`);
      n += q;
    }
    if (!n) return this.game.toast(s, 'Trong túi không có thứ ấn phong còn cần', 'error');
    giveXp(this.game, p, n * SEAL_XP);
    const g = FALLEN_GODS[o.fallen];
    const pct = this.sealPct(o.fallen);
    this.game.toast(s, `${g.icon} ${g.seal}: +${parts.join(' ')} (${Math.floor(pct)}%)`);
    log(`${p.name} gave ${n} to the seal of ${o.fallen} (${Math.floor(pct)}%)`);
    if (pct >= 100) this.restore(o, p.display);
    this.pushAll();
  }

  /** The ground around a finished seal heals, for good. */
  private restore(o: LayerSpot, by?: string): void {
    const w = this.game.world;
    const tiles: [number, number, number][] = [];
    for (let y = o.y - SEAL_HEAL_R; y <= o.y + SEAL_HEAL_R; y++) {
      for (let x = o.x - SEAL_HEAL_R; x <= o.x + SEAL_HEAL_R; x++) {
        if (x < 0 || y < 0 || x >= w.w || y >= w.h || Math.hypot(x - o.x, y - o.y) > SEAL_HEAL_R || w.terrainAt(x, y) !== Terrain.Corrupt) continue;
        setTile(this.game, x, y, Terrain.Marble);
        tiles.push([x, y, Terrain.Marble]);
      }
    }
    if (tiles.length) this.game.broadcastWorld({ t: 'terrainPatch', tiles });
    for (const p of this.game.worldPlayers()) {
      const s = this.game.sessionOf(p.key);
      if (s) this.game.send(s, { t: 'spots', spots: this.game.explore.spotViews(p) });
    }
    const g = FALLEN_GODS[o.fallen!];
    this.game.systemChat(`✨ ${g.seal} đã được dựng lại${by ? ` (người góp cuối: ${by})` : ''}. Đất quanh nó lành trở lại.`);
    log(`Seal of ${o.fallen} restored: ${tiles.length} tiles healed`);
  }

  // ---------------------------------------------------------------- The First Lamp

  private legendView(p: Player, shrine: GodId | 'any' | null): FaithView['legend'] {
    const g = p.gods;
    if (!g.patron || p.level < LEGEND_LEVEL || (g.rank[g.patron] ?? 0) < LEGEND_RANK) return undefined;
    const me = GODS[g.patron];
    const other = me.court === 'dawn' ? 'Hoàng Hôn' : 'Bình Minh';
    const v = { name: '🏮 Đèn Đầu Tiên', holder: this.holder };
    const home = shrine === 'any' || shrine === g.patron;
    switch (g.legend.step) {
      case 0:
        if (this.holder === me.court) return { ...v, step: 'Ngọn đèn đang ở với triều mình', text: 'Phước lành của mọi người trong triều hồi nhanh hơn 25%. Triều bên kia sẽ tìm cách đưa nó đi.' };
        return {
          ...v, step: 'Lời gọi', can: 'Nhận lời', ...(home ? {} : { why: `Cần đứng ở đền của ${me.name}` }),
          text: me.court === 'dawn'
            ? 'Ngọn đèn đầu tiên từng giữ đêm ở ngoài cửa. Triều Bình Minh muốn thắp lại nó.'
            : 'Ngọn đèn đầu tiên đã lấy mất của thế giới một nửa giấc ngủ. Triều Hoàng Hôn muốn che nó lại.',
        };
      case 1: {
        const left = LEGEND_TRACES - g.legend.traces.length;
        const here = shrine && shrine !== 'any' && GODS[shrine].court !== me.court ? shrine : null;
        const why = !here ? `Tới miếu của một vị thần triều ${other}` : g.legend.traces.includes(here) ? `${GODS[here].name} đã kể hết điều mình biết` : undefined;
        return { ...v, step: `Dấu vết ${g.legend.traces.length}/${LEGEND_TRACES}`, text: `Ba vị thần của triều ${other} từng cầm ngọn đèn. Hỏi thêm ${left} vị ở miếu của họ.`, can: 'Hỏi dấu vết', ...(why ? { why } : {}) };
      }
      case 2:
        return { ...v, step: 'Tàn lửa', text: 'Ngọn lửa đã theo ba vị thần sa ngã xuống Thần Vực Sa Ngã. Góp sức hạ một vị để lấy lại tàn lửa.' };
      default: {
        const n = countItem(p.inv, 'ambrosia');
        const why = !home ? `Mang về đền của ${me.name}` : n < LEGEND_OIL ? `Cần ${LEGEND_OIL} ${ITEMS.ambrosia.icon} ${ITEMS.ambrosia.name} (đang có ${n})` : undefined;
        return { ...v, step: me.court === 'dawn' ? 'Thắp đèn' : 'Che đèn', text: `Tàn lửa đang ở trong tay bạn. Cần ${LEGEND_OIL} ${ITEMS.ambrosia.icon} làm dầu để nó nghe lời.`, can: me.court === 'dawn' ? 'Thắp ngọn đèn' : 'Che ngọn đèn', ...(why ? { why } : {}) };
      }
    }
  }

  handleLegend(s: Session, p: Player): void {
    const shrine = this.shrineOf(p);
    const v = p.dead ? undefined : this.legendView(p, shrine);
    if (!v?.can) return;
    if (v.why) return this.game.toast(s, v.why, 'error');
    const g = p.gods;
    const me = GODS[g.patron!];
    if (g.legend.step === 0) g.legend = { step: 1, traces: [] };
    else if (g.legend.step === 1) {
      const god = shrine as GodId;
      g.legend.traces.push(god);
      this.game.toast(s, `${GODS[god].icon} ${GODS[god].name}: "${LAMP_TRACES[god]}"`);
      if (g.legend.traces.length >= LEGEND_TRACES) g.legend = { step: 2, traces: [] };
    } else {
      removeItem(p.inv, 'ambrosia', LEGEND_OIL);
      g.legend = { step: 0, traces: [] };
      this.holder = me.court;
      giveXp(this.game, p, 2500);
      giveEssence(this.game, p, 12);
      g.favour[me.id] = Math.min(FAVOUR_MAX, (g.favour[me.id] ?? 0) + 60);
      this.game.banner(s, 'victory', '🏮 Đèn Đầu Tiên', me.court === 'dawn' ? 'Ngọn đèn sáng lại trong tay triều Bình Minh' : 'Ngọn đèn ngủ yên trong tay triều Hoàng Hôn');
      this.game.systemChat(`🏮 ${p.display} đã ${me.court === 'dawn' ? 'thắp lại' : 'che'} Đèn Đầu Tiên cho triều ${me.court === 'dawn' ? 'Bình Minh' : 'Hoàng Hôn'}!`);
      log(`${p.name} won the First Lamp for ${me.court}`);
      this.pushAll();
    }
    this.push(p);
  }

  /** Cooldown of a blessing for `p`, seconds. */
  cooldown(p: Player, base: number): number {
    return this.holder && p.gods.patron && GODS[p.gods.patron].court === this.holder ? base * LAMP_COOLDOWN : base;
  }

  // ---------------------------------------------------------------- C2S

  handlePledge(s: Session, p: Player, m: Msg): void {
    if (p.dead || (m.god !== null && !isGod(m.god))) return;
    const g = p.gods;
    const shrine = this.shrineOf(p);
    const err = (t: string) => this.game.toast(s, t, 'error');
    if (!shrine) return err('Hãy tới một đền thờ');
    const god = m.god as GodId | null;
    if (god === g.patron) return;
    if (god && p.level < PLEDGE_LEVEL) return err(`Cần cấp ${PLEDGE_LEVEL} để theo một vị thần`);
    if (god && shrine !== 'any' && shrine !== god) return err(`Đây là miếu của ${GODS[shrine].name}`);
    this.bless.stop(p);
    if (g.patron) {
      g.favour[g.patron] = Math.floor((g.favour[g.patron] ?? 0) / 3);
      this.game.toast(s, `${GODS[g.patron].icon} Bạn đã rời ${GODS[g.patron].name}`);
    }
    // Under the old god the new one gave only a quarter a day; the day's favour counts on, so changing back and forth gains nothing.
    g.patron = god;
    g.blessing = null;
    g.legend = { step: 0, traces: [] };
    if (god) {
      const rank = g.rank[god] ?? 0;
      if (rank > 0) g.blessing = GODS[god].blessings[0].id;
      this.game.banner(s, 'info', `${GODS[god].icon} ${GODS[god].name}, ${GODS[god].title}`, GODS[god].lore);
    }
    log(`${p.name} pledged to ${god ?? 'nobody'}`);
    this.push(p);
  }

  handleBless(s: Session, p: Player, m: Msg): void {
    if (p.dead) return;
    const g = p.gods;
    if (!this.shrineOf(p)) return this.game.toast(s, 'Đổi phước lành ở đền thờ', 'error');
    if (m.id !== null && (typeof m.id !== 'string' || !ownsBlessing(g, m.id))) return this.game.toast(s, 'Chưa được ban phước lành này', 'error');
    this.bless.stop(p);
    g.blessing = m.id as string | null;
    this.push(p);
  }

  /** Why the next trial cannot start now. */
  private trialWhy(p: Player, shrine: GodId | 'any' | null): string | undefined {
    const g = p.gods;
    const god = g.patron!;
    const i = g.rank[god] ?? 0;
    const have = Math.floor(g.favour[god] ?? 0);
    if (have < TRIAL_AT[i]!) return `Cần ${TRIAL_AT[i]} ơn thần (đang có ${have})`;
    if (p.level < TRIAL_LEVEL[i]!) return `Cần cấp ${TRIAL_LEVEL[i]}`;
    if (shrine !== 'any' && shrine !== god) return `Cần đứng ở đền của ${GODS[god].name}`;
    if (sinceCombat(this.game, p) < TRIAL_COMBAT_SEC) return 'Vừa đánh nhau, hãy bình tâm một lúc';
    const wait = this.trials.wait(p);
    return wait > 0 ? `Thử lại sau tối đa ${TRIAL_RETRY_SEC} giây` : undefined;
  }

  handleTrial(s: Session, p: Player): void {
    const g = p.gods;
    if (p.dead || !g.patron || this.trials.of(p)) return;
    const i = g.rank[g.patron] ?? 0;
    if (i >= 3) return;
    const why = this.trialWhy(p, this.shrineOf(p));
    if (why) return this.game.toast(s, why, 'error');
    this.trials.start(p, g.patron, (i + 1) as 1 | 2 | 3);
    this.push(p);
  }

  /** A trial was won (godTrials.ts). `real` = not started by an admin for a look. */
  trialWon(p: Player, god: GodId, n: 1 | 2 | 3, real: boolean): void {
    const g = p.gods;
    const s = this.game.sessionOf(p.key);
    const b = GODS[god].blessings[n - 1]!;
    if (!real) {
      if (s) this.game.banner(s, 'victory', `${GODS[god].icon} ${TRIALS[god][n - 1]!.name}`, 'Đã vượt qua (chơi thử)');
      return;
    }
    g.rank[god] = Math.max(g.rank[god] ?? 0, n);
    if (g.patron === god && !g.blessing) g.blessing = b.id;
    giveXp(this.game, p, [600, 2500, 8000][n - 1]!);
    giveEssence(this.game, p, [4, 10, 20][n - 1]!);
    if (s) this.game.banner(s, 'victory', `${b.icon} ${b.name}`, `${GODS[god].name} ban cho bạn: ${b.desc}`);
    this.game.systemChat(`${GODS[god].icon} ${p.display} đã vượt qua thử thách "${TRIALS[god][n - 1]!.name}" của ${GODS[god].name}!`);
    log(`${p.name} won trial ${n} of ${god}`);
  }

  // ---------------------------------------------------------------- S2C

  view(p: Player): FaithView {
    const g = p.gods;
    this.newDay(g);
    const now = this.game.world.simTime;
    const shrine = this.shrineOf(p);
    const run = this.trials.of(p);
    const rank = g.patron ? (g.rank[g.patron] ?? 0) : 0;
    const favour: FaithView['favour'] = {};
    for (const id of GOD_ORDER) if (g.favour[id]) favour[id] = Math.floor(g.favour[id]!);
    const v: FaithView = {
      patron: g.patron,
      favour,
      rank: g.rank,
      blessing: g.blessing,
      ready: g.blessing ? Math.max(0, Math.ceil((g.cd[g.blessing] ?? 0) - now)) : 0,
      today: g.patron ? Math.floor(g.got[g.patron] ?? 0) : 0,
      seals: { morvath: this.sealPct('morvath'), ishkara: this.sealPct('ishkara'), belthas: this.sealPct('belthas') },
    };
    if (shrine) v.shrine = shrine;
    if (run) v.trial = { n: run.n, ...TRIALS[run.god][run.n - 1]!, run: { text: run.text, ...(run.left !== undefined ? { left: Math.ceil(run.left) } : {}) } };
    else if (g.patron && rank < 3) {
      const why = this.trialWhy(p, shrine);
      v.trial = { n: (rank + 1) as 1 | 2 | 3, ...TRIALS[g.patron][rank]!, ...(why ? { why } : {}) };
    }
    const active = this.bless.active(p);
    if (active > 0) v.active = active;
    if (g.mark) v.marked = true;
    const legend = this.legendView(p, shrine);
    if (legend) v.legend = legend;
    const seal = this.spotNear(p, (o) => o.kind === 'seal' && !!o.fallen);
    if (seal?.fallen && this.sealPct(seal.fallen) < 100) {
      const needs = this.sealLeft(seal.fallen);
      v.nearSeal = { id: seal.fallen, needs, can: needs.some((n) => countItem(p.inv, n.item) > 0) };
    }
    return v;
  }

  /** The parts whose change is news (what only counts down does not). */
  private key(v: FaithView): string {
    return JSON.stringify({ ...v, ready: v.ready > 0, active: !!v.active, trial: v.trial?.run ? { ...v.trial, run: v.trial.run.text } : v.trial });
  }

  sendFull(s: Session, p: Player): void {
    const v = this.view(p);
    this.sent.set(p.key, this.key(v));
    this.game.send(s, { t: 'faith', v });
  }

  push(p: Player): void {
    const s = this.game.sessionOf(p.key);
    if (s?.inWorld) this.sendFull(s, p);
  }

  private pushAll(): void {
    for (const p of this.game.allPlayers()) this.push(p);
  }

  /** Before the monsters look around: who the veil of night covers (at nightfall they would join the hunt otherwise). */
  updateVeils(): void {
    for (const p of this.game.allPlayers()) p.gods.veil = p.gods.blessing === 'night_veil' && this.darkAt(p);
  }

  tick(dt: number): void {
    this.bless.tick(dt);
    this.trials.tick(dt);
    const now = this.game.world.simTime;
    if (now < this.nextPush) return;
    this.nextPush = now + 0.5;
    for (const p of this.game.allPlayers()) {
      const s = this.game.sessionOf(p.key);
      if (!s?.inWorld) continue;
      const v = this.view(p);
      const k = this.key(v);
      if (this.sent.get(p.key) === k) continue;
      this.sent.set(p.key, k);
      this.game.send(s, { t: 'faith', v });
    }
  }

  onLeaveGame(p: Player): void {
    this.trials.fail(p, 'Bạn đã rời đi', true);
    this.bless.stop(p);
    this.sent.delete(p.key);
  }

  closeAll(): void {
    this.trials.closeAll();
    this.bless.clear();
    this.sent.clear();
  }

  // ---------------------------------------------------------------- Admin

  handleAdmin(s: Session, m: Msg): boolean {
    if (m.cmd !== 'setFaith' && m.cmd !== 'startTrial' && m.cmd !== 'setSeal') return false;
    const err = (t: string) => this.game.toast(s, t, 'error');
    if (m.cmd === 'setSeal') {
      const id = m.seal as FallenGodId;
      if (!Object.hasOwn(this.given, String(id)) || !isNum(m.pct)) return true;
      const k = Math.max(0, Math.min(100, m.pct)) / 100;
      const was = this.sealPct(id);
      for (const n of SEAL_NEEDS) this.given[id][n.item] = Math.floor(n.qty * k);
      const o = atlasOf(this.game)?.spots?.find((q) => q.kind === 'seal' && q.fallen === id);
      if (o && was < 100 && this.sealPct(id) >= 100) this.restore(o);
      this.pushAll();
      return true;
    }
    const p = typeof m.name === 'string' ? this.game.players.get(m.name.toLowerCase()) : undefined;
    if (!p) {
      err('Không tìm thấy người chơi');
      return true;
    }
    if (m.cmd === 'startTrial') {
      if (!isGod(m.god) || ![1, 2, 3].includes(m.n as number)) return true;
      if (!this.game.sessionOf(p.key)?.inWorld || p.dead || this.trials.of(p)) err('Người đó đang không chơi được thử thách');
      else this.trials.start(p, m.god, m.n as 1 | 2 | 3, true);
      return true;
    }
    if (m.god !== null && !isGod(m.god)) return true;
    const g = p.gods;
    this.bless.stop(p);
    g.patron = m.god as GodId | null;
    g.blessing = null;
    if (g.patron) {
      if (isNum(m.favour)) g.favour[g.patron] = Math.max(0, Math.min(FAVOUR_MAX, m.favour));
      if (isNum(m.rank)) g.rank[g.patron] = Math.max(0, Math.min(3, Math.floor(m.rank)));
      if (g.rank[g.patron]) g.blessing = GODS[g.patron].blessings[g.rank[g.patron]! - 1]!.id;
    }
    log(`Admin ${s.name} set the faith of ${p.name}: ${g.patron ?? 'none'}`);
    this.push(p);
    return true;
  }
}

/** What each god remembers of the lamp (told to the other court). */
const LAMP_TRACES: Record<GodId, string> = {
  solara: 'Tôi thắp nó cho một đứa trẻ sợ tối. Chỉ có vậy thôi, lúc đầu.',
  thalor: 'Khi Atlantis chìm, ánh đèn ấy là thứ cuối cùng tôi thấy qua mặt nước.',
  sylvara: 'Lá cây quay về phía nó cả ban đêm. Rừng không ngủ được suốt một trăm năm.',
  durgrim: 'Cái chụp đèn là tôi rèn. Người tháo nó ra có đôi tay cháy đen.',
  nyxara: 'Tôi từng giấu nó. Rồi một kẻ hứa sẽ trả lại, và đó là lời hứa đầu tiên bị nuốt.',
  vaelor: 'Sét của tôi không tắt được nó. Tôi đã thử, chín lần.',
  morrigan: 'Những người chết hôm ấy đi theo ánh đèn thay vì theo tôi. Họ vẫn còn đang đi.',
  ssethis: 'Ngọn lửa ấy là một liều thuốc. Có kẻ đã uống quá liều.',
};
