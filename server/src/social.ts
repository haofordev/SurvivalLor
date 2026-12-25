/**
 * Relationships with NPCs (rework phase 7; rules and numbers: shared/npcSocial.ts, what they say: npcLines.ts).
 *
 * - Player.social (saved in PlayerSave.social, a new life starts empty): one SocialRec per NPC met, plus the day of the last
 *   training. Every daily limit is the world day (TimeState.day) it was last used on, so a reconnect or restart resets nothing.
 *   Records of NPCs that no longer exist stay in the save but are never shown and never count as the partner.
 * - Changes reach the client as S2C social: the whole list with every welcome, then only entries that differ from what this
 *   session was last sent (after each action, and once a second: a new day changes "gifted", "talked", "dateIn").
 * - A date (DateState) is runtime only and belongs to one session. Cost and date day are taken at the start; points come per
 *   reply; it counts (rec.dates) when the last scene is answered. It breaks when the player is too far, fights, dies, leaves
 *   the open world or the game, idles, or the NPC / settlement is in danger. A broken date gives nothing back.
 * - The workshop pass (Player.workshop, not saved) is read by stations.ts (workshopNear); the captain's ferry is here too.
 */
import {
  BREAKUP_LEVEL,
  CARE_SEC,
  CONFESS_ITEM,
  DATE_EVERY_DAYS,
  DATE_PERFECT,
  DATE_PLANS,
  datePlace,
  DATE_POINTS,
  DATE_SCENES,
  GIFT_POINTS,
  GIFT_TASTES,
  ITEMS,
  ITEM_STATUS_SRC,
  KEEPSAKE_DAYS,
  KEEPSAKE_LEVEL,
  MASTERY_MAX,
  NPC_TALK_RANGE,
  NPC_TOPICS,
  NPC_TRAITS,
  NPC_WORKSHOPS,
  PROMISE_DATES,
  PROMISE_ITEM,
  REL_GAIN,
  REL_LEVELS,
  REL_MAX,
  ROMANCE,
  RUMOR_REVEAL_LEVEL,
  STATIONS,
  TOPIC_POINTS_PER_DAY,
  Terrain,
  WORKSHOP_RANGE,
  WORKSHOP_SEC,
  ZONES,
  addItem,
  canAfford,
  countItem,
  ferryCost,
  giftTaste,
  isNight,
  npcHash,
  npcPersona,
  relLevel,
  removeCost,
  removeItem,
  trainCost,
  trainXp,
  workshopCost,
  workshopLevel,
  LAYERS,
  layerOfZone,
  raceOf,
  sameLayer,
  zoneAt,
  type Cost,
  type CraftStation,
  type DatePlanId,
  type FerryStop,
  type GiftTaste,
  type ItemId,
  type MapLocation,
  type NpcPersona,
  type NpcRole,
  type NpcTopic,
  type Romance,
  type SocialActions,
  type SocialEntry,
  type WorkshopPass,
  siteRoom,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { sinceCombat } from './classes';
import { atlasOf, directionText } from './explore';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import { giveMastery } from './mastery';
import { dateReaction, dateScript, eventLine, giftLine, greeting, topicLine, type DateScript, type Line, type LineCtx, type SocialEvent } from './npcLines';
import { cloneInventory, findFreeSpot, refreshPower, zoneOf, type Player } from './players';
import { applyStatus } from './status';
import { clamp, hasKey, isInt, isItemId, isNum, itemLabel, round2 } from './util';

type Msg = Record<string, unknown>;

/** A date without a reply for this long is over (world seconds): the NPC is not held for ever. */
export const DATE_IDLE_SEC = 180;
/** Ferry: this long out of combat, like a waystone. */
export const FERRY_COMBAT_SEC = 10;
/** An outpost of the coast is a landing when water is this near its edge (tiles). */
const FERRY_WATER_MARGIN = 10;
/** Landings this near the captain are "here" (tiles). */
const FERRY_HERE = 25;
const TICK_SEC = 1;
/** A pass at the same NPC can be paid for again below this many seconds. */
const WORKSHOP_RENEW_SEC = 60;
const MAX_RECORDS = 600;

/** The small present of a close friend, by profession; one of the list, by NPC and day. */
export const KEEPSAKES: Record<NpcRole, [ItemId, number][]> = {
  trader: [['cloth', 4], ['arrow', 20], ['empty_bottle', 4]],
  quest: [['bandage', 3], ['cooked_meat', 3]],
  medic: [['bandage', 4], ['antiseptic', 1], ['herb', 6]],
  smith: [['iron_ore', 5], ['copper_ore', 6], ['charcoal', 8]],
  scout: [['arrow', 25], ['dried_meat', 3]],
  radio: [['copper_wire', 3], ['electronic_parts', 1]],
  elder: [['herb_tea', 2], ['baked_potato', 3]],
  guard: [['bandage', 3], ['cooked_meat', 3]],
  hunter: [['hide', 4], ['smoked_fish', 3], ['arrow', 25]],
  farmer: [['carrot', 5], ['potato', 5], ['fertilizer', 3]],
  engineer: [['scrap_metal', 5], ['copper_wire', 3]],
  innkeeper: [['cooked_meat', 4], ['berry_juice', 2]],
  carpenter: [['wood', 25], ['fiber', 15]],
  alchemist: [['herb', 8], ['antiseptic', 1]],
  cook: [['meat_skewer', 2], ['vegetable_soup', 1], ['baked_potato', 3]],
  instructor: [['skill_fragment', 1], ['bandage', 3]],
  explorer: [['dried_meat', 3], ['water_pure', 2]],
  captain: [['smoked_fish', 3], ['fish_cooked', 3]],
  enchanter: [['bone_dust', 2], ['ectoplasm', 1]],
  summoner: [['bone_dust', 2], ['ectoplasm', 1]],
};

// ---------------------------------------------------------------- Player data

export interface SocialRec {
  points: number;
  romance?: Romance;
  /** Finished dates of this romance. */
  dates: number;
  tastes: Partial<Record<ItemId, GiftTaste>>;
  /** World day of the last contact / of the last use of each limited thing (0 = never). */
  last: number;
  talkDay: number;
  giftDay: number;
  helpDay: number;
  rumorDay: number;
  dateDay: number;
  keepDay: number;
  careDay: number;
  /** Topics asked on day `topicDay`. */
  topicDay: number;
  topics: NpcTopic[];
}
export interface PlayerSocial {
  npcs: Map<string, SocialRec>;
  /** World day of the last training (instructor / summoner). */
  trainDay: number;
}
export interface SocialSave {
  npcs?: Record<string, Partial<SocialRec>>;
  trainDay?: number;
}
/** Player.workshop (not saved). */
export interface Workshop {
  npc: string;
  station: CraftStation;
  level: number;
  /** simTime. */
  until: number;
}

const newRec = (): SocialRec => ({
  points: 0, dates: 0, tastes: {}, last: 0, talkDay: 0, giftDay: 0, helpDay: 0, rumorDay: 0, dateDay: 0, keepDay: 0, careDay: 0, topicDay: 0, topics: [],
});
export function newSocial(): PlayerSocial {
  return { npcs: new Map(), trainDay: 0 };
}

const dayOf = (v: unknown): number => (isNum(v) ? clamp(Math.floor(v), 0, 1e6) : 0);

export function sanitizeSocial(raw: unknown): PlayerSocial {
  const out = newSocial();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as SocialSave;
  out.trainDay = dayOf(r.trainDay);
  if (!r.npcs || typeof r.npcs !== 'object' || Array.isArray(r.npcs)) return out;
  let partner: SocialRec | null = null;
  for (const [id, v] of Object.entries(r.npcs)) {
    if (!v || typeof v !== 'object' || !id || id.length > 40 || out.npcs.size >= MAX_RECORDS) continue;
    const rec = newRec();
    rec.points = isNum(v.points) ? clamp(Math.round(v.points), 0, REL_MAX) : 0;
    rec.dates = isNum(v.dates) ? clamp(Math.floor(v.dates), 0, 9999) : 0;
    for (const k of ['last', 'talkDay', 'giftDay', 'helpDay', 'rumorDay', 'dateDay', 'keepDay', 'careDay', 'topicDay'] as const) rec[k] = dayOf(v[k]);
    if (Array.isArray(v.topics)) rec.topics = [...new Set(v.topics.filter((t): t is NpcTopic => hasKey(NPC_TOPICS, t)))];
    if (v.tastes && typeof v.tastes === 'object') {
      for (const [item, t] of Object.entries(v.tastes)) if (isItemId(item) && hasKey(GIFT_TASTES, t)) rec.tastes[item] = t;
    }
    if (hasKey(ROMANCE, v.romance)) {
      // One partner: a promise wins over dating, else the first one.
      if (!partner || (v.romance === 'promised' && partner.romance !== 'promised')) {
        if (partner) delete partner.romance;
        rec.romance = v.romance;
        partner = rec;
      }
    }
    out.npcs.set(id, rec);
  }
  return out;
}

export function socialToSave(s: PlayerSocial): SocialSave {
  return { npcs: Object.fromEntries(s.npcs), trainDay: s.trainDay };
}

// ---------------------------------------------------------------- System

interface DateState {
  p: Player;
  s: Session;
  npc: string;
  plan: DatePlanId;
  /** 1..DATE_SCENES. */
  step: number;
  seed: number;
  script: DateScript;
  /** What they said to the last reply. */
  reaction: string;
  liked: number;
  disliked: number;
  startSim: number;
  /** simTime when the date dies of silence. */
  idleAt: number;
}

export interface Reply {
  line: Line;
  gain?: number;
}

export class SocialSystem {
  private acc = 0;
  private readonly dates = new Map<string, DateState>();
  /** What each session was last sent, per NPC. */
  private readonly sent = new WeakMap<Session, Map<string, string>>();
  /** Lines rotate: talks per NPC this run. */
  private readonly talkN = new Map<string, number>();

  constructor(private readonly game: Game) {}

  private get day(): number {
    return this.game.world.day;
  }

  // ---------------------------------------------------------------- Reading

  persona(n: NpcSite): NpcPersona {
    return npcPersona({ id: n.id, name: n.name, role: n.role, race: n.race, g: n.g, ages: n.ages });
  }

  points(p: Player, npc: string): number {
    return p.social.npcs.get(npc)?.points ?? 0;
  }

  level(p: Player, npc: string): number {
    return relLevel(this.points(p, npc));
  }

  /** The romance of `p` with NPC `n`; a persona that is not datable never has one. */
  romance(p: Player, n: NpcSite): Romance | undefined {
    const r = p.social.npcs.get(n.id)?.romance;
    return r && this.persona(n).datable ? r : undefined;
  }

  /** The partner of `p` (an existing NPC), if any. */
  partner(p: Player): NpcSite | undefined {
    for (const [id, rec] of p.social.npcs) {
      const n = rec.romance ? this.game.npcs.site(id) : undefined;
      if (n && this.romance(p, n)) return n;
    }
    return undefined;
  }

  /** World days until the next date (0 = now). A day set back by an admin never locks anything. */
  private wait(from: number, every: number): number {
    return from <= 0 || from > this.day ? 0 : Math.max(0, from + every - this.day);
  }

  private loc(n: NpcSite): MapLocation | undefined {
    return atlasOf(this.game)?.locationById.get(n.loc);
  }

  private zone(n: NpcSite) {
    const l = this.loc(n) ?? n;
    return zoneAt(l.x, l.y, this.game.world.w, this.game.world.h);
  }

  entry(p: Player, n: NpcSite): SocialEntry {
    const rec = p.social.npcs.get(n.id) ?? newRec();
    const romance = this.romance(p, n);
    return {
      npc: n.id, name: n.name, role: n.role, look: n.look, ...(n.race ? { race: n.race } : {}), ...(n.g ? { g: n.g } : {}), ...(n.ages ? { ages: n.ages } : {}),
      loc: n.loc, locName: this.loc(n)?.name ?? '', zone: this.zone(n),
      points: rec.points, ...(romance ? { romance } : {}), dates: rec.dates, tastes: rec.tastes,
      ...(rec.giftDay === this.day ? { gifted: true as const } : {}),
      ...(rec.talkDay === this.day ? { talked: true as const } : {}),
      ...(romance ? { dateIn: this.wait(rec.dateDay, DATE_EVERY_DAYS) } : {}),
      last: rec.last,
    };
  }

  /** Everyone `p` has met who still exists. */
  entries(p: Player): SocialEntry[] {
    const out: SocialEntry[] = [];
    if (!p.social.npcs.size) return out;
    for (const n of this.game.npcs.sites()) if (p.social.npcs.has(n.id)) out.push(this.entry(p, n));
    return out;
  }

  actions(p: Player, n: NpcSite): SocialActions {
    const rec = p.social.npcs.get(n.id) ?? newRec();
    const level = relLevel(rec.points);
    const romance = this.romance(p, n);
    const asked = rec.topicDay === this.day ? rec.topics : [];
    const res = (why: string | null | undefined | false) => (why ? { ok: false, why } : { ok: true });
    const out: SocialActions = {
      topics: (Object.keys(NPC_TOPICS) as NpcTopic[]).map((id) => ({ id, ...(asked.length < TOPIC_POINTS_PER_DAY && !asked.includes(id) ? { fresh: true as const } : {}) })),
      gift: res(this.giftWhy(rec)),
    };
    if (!romance && level >= 3 && this.persona(n).datable) out.confess = res(this.confessWhy(p, n));
    if (romance === 'dating') out.promise = res(this.promiseWhy(p, n));
    if (romance) {
      out.date = res(this.dateWhy(p, n));
      out.care = res(rec.careDay === this.day && 'Hôm nay đã được quan tâm rồi, mai nhé');
    }
    if (level >= KEEPSAKE_LEVEL) out.keepsake = res(this.keepsakeWhy(rec));
    return out;
  }

  private giftWhy(rec: SocialRec): string | null {
    return rec.giftDay === this.day ? 'Hôm nay đã tặng quà rồi, mai hãy tặng tiếp' : null;
  }

  private confessWhy(p: Player, n: NpcSite): string | null {
    if (!this.persona(n).datable) return `${n.name} chỉ muốn làm bạn`;
    if (this.level(p, n.id) < 3) return `Cần là ${REL_LEVELS[3]!.name}`;
    if (this.romance(p, n)) return 'Hai người đang hẹn hò rồi';
    const other = this.partner(p);
    if (other) return `Bạn đang hẹn hò với ${other.name}`;
    if (countItem(p.inv, CONFESS_ITEM) < 1) return `Cần 1 ${ITEMS[CONFESS_ITEM].icon} ${ITEMS[CONFESS_ITEM].name}`;
    return null;
  }

  private promiseWhy(p: Player, n: NpcSite): string | null {
    const rec = p.social.npcs.get(n.id);
    if (!rec || this.romance(p, n) !== 'dating') return 'Cần đang hẹn hò';
    if (relLevel(rec.points) < 4) return `Cần là ${REL_LEVELS[4]!.name}`;
    if (rec.dates < PROMISE_DATES) return `Cần ${PROMISE_DATES} buổi hẹn trọn vẹn (đã có ${rec.dates})`;
    if (countItem(p.inv, PROMISE_ITEM) < 1) return `Cần 1 ${ITEMS[PROMISE_ITEM].icon} ${ITEMS[PROMISE_ITEM].name}`;
    return null;
  }

  private dateWhy(p: Player, n: NpcSite): string | null {
    const rec = p.social.npcs.get(n.id);
    if (!rec || !this.romance(p, n)) return 'Cần đang hẹn hò';
    const wait = this.wait(rec.dateDay, DATE_EVERY_DAYS);
    if (wait) return `Buổi hẹn tiếp theo: ${wait} ngày nữa`;
    return this.unsafe(n) ? 'Có quái quanh đây, chờ yên ổn đã' : null;
  }

  private keepsakeWhy(rec: SocialRec): string | null {
    const wait = this.wait(rec.keepDay, KEEPSAKE_DAYS);
    return wait ? `Quà tiếp theo: ${wait} ngày nữa` : null;
  }

  private unsafe(n: NpcSite): boolean {
    const set = this.game.npcs.ai.byId.get(n.id)?.set;
    return !!set && this.game.npcs.ai.alerted(set);
  }

  // ---------------------------------------------------------------- Lines

  ctx(p: Player, n: NpcSite): LineCtx {
    const { game } = this;
    const rec = p.social.npcs.get(n.id);
    const loc = this.loc(n);
    const zone = this.zone(n);
    const k = this.talkN.get(n.id) ?? 0;
    this.talkN.set(n.id, k + 1);
    const romance = this.romance(p, n);
    // Raids are numbered by the day their night belongs to; a new day starts at dawn.
    const night = isNight(game.world.t, game.dayFraction);
    const raids = game.npcs.ai.raids.toSave() as { day?: number; done?: string[] };
    const raided = (raids.day === this.day - 1 || (night && raids.day === this.day)) && !!raids.done?.includes(n.loc);
    const faction = game.factions.ofNpc(n);
    const away = game.diplomacy?.away(n.id);
    const visiting = away && game.npcs.ai.settlementAt(away.loc)?.plan.loc.name;
    return {
      ...(visiting ? { visiting } : {}), ...(n.race ? { race: n.race } : {}), ...(faction ? { faction, rep: game.factions.rep(p, faction) } : {}), you: raceOf(p.look), ...(n.envoy ? { envoy: true } : {}),
      player: p.display, npc: { id: n.id, name: n.name, role: n.role }, persona: this.persona(n), level: relLevel(rec?.points ?? 0), ...(romance ? { romance } : {}),
      locName: loc?.name ?? '', zone, place: loc?.kind ?? '', night, hour: game.npcs.ai.hour, day: this.day,
      weather: !LAYERS[layerOfZone(zone)].sky ? 'clear' : zone === 'coast' ? game.weather.coastKind : game.weather.kind, ...(raided ? { raided: true } : {}),
      since: rec?.last ? Math.max(0, this.day - rec.last) : 0, n: k,
    };
  }

  greeting(p: Player, n: NpcSite): Line {
    const qs = this.game.quests.forNpc(p, n.id);
    return greeting(this.ctx(p, n), qs.some((q) => q.status === 'ready') ? 'ready' : qs.some((q) => q.status === 'offer') ? 'offer' : null);
  }

  /** The open date of `p` with NPC `id` (any NPC when missing). */
  dateOf(p: Player, id?: string): DateState | undefined {
    const d = this.dates.get(p.key);
    return d && d.p === p && this.game.sessionOf(p.key) === d.s && (!id || d.npc === id) ? d : undefined;
  }

  /** npcDialog.date and its text / mood while a date runs with this NPC. */
  dateView(p: Player, id: string) {
    const d = this.dateOf(p, id);
    if (!d) return undefined;
    const { script } = d;
    return {
      line: { text: script.say, mood: script.mood } as Line,
      date: { plan: d.plan, step: d.step, scene: d.reaction ? `“${d.reaction}” ${script.scene}` : script.scene, replies: script.replies.map((r) => r.text) },
    };
  }

  // ---------------------------------------------------------------- Changing

  /** The record of an NPC `p` is in contact with today (made at the first meeting). */
  private touch(p: Player, id: string): SocialRec {
    let rec = p.social.npcs.get(id);
    if (!rec) p.social.npcs.set(id, (rec = newRec()));
    rec.last = this.day;
    return rec;
  }

  /** Adds points (clamped); returns what really changed. A new level is told, and may open personal quests. */
  private add(p: Player, n: NpcSite, amount: number): number {
    const rec = this.touch(p, n.id);
    const before = rec.points;
    rec.points = clamp(before + amount, 0, REL_MAX);
    const [from, to] = [relLevel(before), relLevel(rec.points)];
    if (from !== to) {
      const s = this.game.sessionOf(p.key);
      if (s && to > from) this.game.toast(s, `${REL_LEVELS[to]!.icon} ${n.name} giờ là ${REL_LEVELS[to]!.name}${REL_LEVELS[to]!.discount ? ` (giảm giá ${Math.round(REL_LEVELS[to]!.discount * 100)}%)` : ''}`);
      if (s) this.game.quests.sendList(s, p);
      log(`${p.name} and ${n.name} (${n.id}): ${REL_LEVELS[to]!.name}`);
    }
    return rec.points - before;
  }

  /** `act`, then its line; a new level adds what they say about it. */
  private withLevel(p: Player, n: NpcSite, amount: number, line: () => Line): Reply {
    const before = this.level(p, n.id);
    const gain = this.add(p, n, amount);
    const l = line();
    if (this.level(p, n.id) <= before) return { line: l, ...(gain ? { gain } : {}) };
    const up = eventLine(this.ctx(p, n), 'levelUp');
    return { line: { text: `${l.text} ${up.text}`, mood: up.mood }, ...(gain ? { gain } : {}) };
  }

  private event(p: Player, n: NpcSite, ev: SocialEvent): Line {
    return eventLine(this.ctx(p, n), ev);
  }

  /** npcTalk: the greeting, and the first talk of the day. */
  onTalk(p: Player, n: NpcSite): Reply {
    // The greeting is chosen first: it may speak about the days since the last visit.
    const line = this.greeting(p, n);
    const rec = this.touch(p, n.id);
    if (rec.talkDay === this.day) return { line };
    rec.talkDay = this.day;
    const gain = this.add(p, n, REL_GAIN.talk);
    return { line, ...(gain ? { gain } : {}) };
  }

  /** A quest of NPC `id` was turned in. Returns the points gained. */
  onQuest(p: Player, id: string): number {
    const n = this.game.npcs.site(id);
    return n ? this.add(p, n, REL_GAIN.quest) : 0;
  }

  /** `p` treated NPC `id` (npcHelp succeeded). */
  onHelp(p: Player, id: string): void {
    const n = this.game.npcs.site(id);
    if (!n) return;
    const rec = this.touch(p, id);
    if (rec.helpDay !== this.day) {
      rec.helpDay = this.day;
      this.add(p, n, REL_GAIN.help);
    }
    this.flush(p);
  }

  // ---------------------------------------------------------------- C2S

  /** The NPC of a social message when it is near and free; none of these run during a date with someone. */
  private target(s: Session, p: Player, m: Msg): NpcSite | null {
    const n = this.game.npcs.approach(s, p, m.npc, false);
    if (!n) return null;
    if (this.dateOf(p)) {
      this.game.toast(s, 'Đang trong buổi hẹn, trả lời đã nhé', 'error');
      return null;
    }
    return n;
  }

  private refuse(s: Session, why: string): void {
    this.game.toast(s, why, 'error');
  }

  private answer(s: Session, p: Player, n: NpcSite, r: Reply): void {
    this.game.send(s, this.game.npcs.dialog(n, p, r));
    this.flush(p);
  }

  handleTopic(s: Session, p: Player, m: Msg): void {
    if (!hasKey(NPC_TOPICS, m.topic)) return;
    const n = this.target(s, p, m);
    if (!n) return;
    const { topic } = m as { topic: NpcTopic };
    const rec = this.touch(p, n.id);
    if (rec.topicDay !== this.day) {
      rec.topicDay = this.day;
      rec.topics = [];
    }
    const counts = !rec.topics.includes(topic) && rec.topics.length < TOPIC_POINTS_PER_DAY;
    if (!rec.topics.includes(topic)) rec.topics.push(topic);
    const line = () => topicLine(this.ctx(p, n), topic, topic === 'rumor' ? this.rumor(p, n, rec) : undefined);
    this.answer(s, p, n, this.withLevel(p, n, counts ? REL_GAIN.topic : 0, line));
  }

  /** A hidden place `p` does not know: told by direction; from Bạn bè, once a day, marked on the map. */
  private rumor(p: Player, n: NpcSite, rec: SocialRec): { hint: string; marked: boolean } | null {
    const loc = atlasOf(this.game)?.locationById.get(this.game.npcs.revealCandidates(p)[0] ?? '');
    if (!loc) return null;
    const at = this.game.npcs.outdoor(n);
    const hint = `${loc.name}, ${directionText(at.x, at.y, loc.x, loc.y)}`;
    if (relLevel(rec.points) < RUMOR_REVEAL_LEVEL || rec.rumorDay === this.day) return { hint, marked: false };
    rec.rumorDay = this.day;
    return { hint, marked: this.game.explore.reveal(p, loc.id, n.name, true) };
  }

  handleGift(s: Session, p: Player, m: Msg): void {
    if (!isInt(m.slot) || m.slot < 0 || m.slot >= p.inv.length) return;
    const n = this.target(s, p, m);
    if (!n) return;
    const slot = p.inv[m.slot];
    if (!slot) return this.refuse(s, 'Ô này trống');
    const { item } = slot;
    const d = ITEMS[item];
    if (item === 'coin') return this.refuse(s, `${n.name} không nhận xu làm quà`);
    if (item === PROMISE_ITEM) return this.refuse(s, `${d.icon} ${d.name} để dành cho lời hẹn ước`);
    if (d.bound) return this.refuse(s, `${d.icon} ${d.name} gắn với bạn, không tặng được`);
    if (d.maxStack <= 1 || d.kind === 'gear' || d.kind === 'tool' || d.kind === 'weapon') return this.refuse(s, 'Không tặng được trang bị và dụng cụ');
    const rec = this.touch(p, n.id);
    const why = this.giftWhy(rec);
    if (why) return this.refuse(s, why);
    slot.qty -= 1;
    if (slot.qty <= 0) p.inv[m.slot] = null;
    refreshPower(p);
    const taste = giftTaste(this.persona(n), n.role, item);
    rec.giftDay = this.day;
    rec.tastes[item] = taste;
    log(`${p.name} gave ${item} to ${n.name} (${taste})`);
    if (taste === 'love' || taste === 'like') this.game.factions.repAdd(p, this.game.factions.ofNpc(n), undefined, 'gift');
    this.answer(s, p, n, this.withLevel(p, n, GIFT_POINTS[taste], () => giftLine(this.ctx(p, n), taste, item)));
  }

  handleCourt(s: Session, p: Player, m: Msg): void {
    const { act } = m;
    if (act !== 'confess' && act !== 'promise' && act !== 'breakup') return;
    const n = this.target(s, p, m);
    if (!n) return;
    const rec = this.touch(p, n.id);
    let gain = 0;
    if (act === 'breakup') {
      if (!this.romance(p, n)) return this.refuse(s, `Bạn và ${n.name} không hẹn hò`);
      delete rec.romance;
      rec.dates = 0;
      gain = this.add(p, n, Math.min(0, REL_LEVELS[BREAKUP_LEVEL]!.at - rec.points));
    } else {
      const why = act === 'confess' ? this.confessWhy(p, n) : this.promiseWhy(p, n);
      if (why) return this.refuse(s, why);
      removeItem(p.inv, act === 'confess' ? CONFESS_ITEM : PROMISE_ITEM, 1);
      refreshPower(p);
      rec.romance = act === 'confess' ? 'dating' : 'promised';
      if (act === 'confess') rec.dates = 0;
      this.game.toast(s, `${ROMANCE[rec.romance].icon} Bạn và ${n.name}: ${ROMANCE[rec.romance].name}`);
      this.hearts(p, n);
    }
    log(`${p.name} ${act} ${n.name} (${n.id})`);
    this.answer(s, p, n, { line: this.event(p, n, act), ...(gain ? { gain } : {}) });
  }

  private hearts(p: Player, n: NpcSite): void {
    const at = this.game.npcs.at(n);
    this.game.sendNear(at.x, at.y, { t: 'fx', kind: 'text', x: round2(at.x), y: round2(at.y - 0.8), text: '💗' }, zoneOf(p));
  }

  handleFavor(s: Session, p: Player, m: Msg): void {
    const { act } = m;
    if (act !== 'keepsake' && act !== 'care') return;
    const n = this.target(s, p, m);
    if (!n) return;
    const rec = this.touch(p, n.id);
    if (act === 'care') {
      if (!this.romance(p, n)) return this.refuse(s, 'Cần đang hẹn hò');
      if (rec.careDay === this.day) return this.refuse(s, 'Hôm nay đã được quan tâm rồi, mai nhé');
      rec.careDay = this.day;
      const healed = p.eff.maxHp - p.hp;
      p.hp = p.eff.maxHp;
      applyStatus(this.game, { kind: 'player', p }, 'well_fed', CARE_SEC, 1, `${ITEM_STATUS_SRC}care`);
      if (healed >= 1) this.game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(healed) }, zoneOf(p));
      this.game.toast(s, `💗 ${n.name} chăm sóc bạn: đầy máu, no đủ chất ${Math.round(CARE_SEC / 60)} phút`);
    } else {
      if (relLevel(rec.points) < KEEPSAKE_LEVEL) return this.refuse(s, `Cần là ${REL_LEVELS[KEEPSAKE_LEVEL]!.name}`);
      const why = this.keepsakeWhy(rec);
      if (why) return this.refuse(s, why);
      const pool = KEEPSAKES[n.role];
      const [item, qty] = pool[npcHash(`${n.id}|${this.day}`) % pool.length]!;
      const next = cloneInventory(p.inv);
      if (addItem(next, item, qty) > 0) return this.refuse(s, 'Túi đồ đã đầy: dọn chỗ rồi nhận quà sau');
      p.inv.splice(0, p.inv.length, ...next);
      refreshPower(p);
      rec.keepDay = this.day;
      this.game.toast(s, `🎁 ${n.name} tặng bạn ${itemLabel(item, qty)}`);
      log(`${p.name} got ${qty} ${item} from ${n.name}`);
    }
    this.answer(s, p, n, { line: this.event(p, n, act) });
  }

  // ---------------------------------------------------------------- Dates

  handleDate(s: Session, p: Player, m: Msg): void {
    if (!hasKey(DATE_PLANS, m.plan)) return;
    const plan = m.plan as DatePlanId;
    const n = this.target(s, p, m);
    if (!n) return;
    const why = this.dateWhy(p, n);
    if (why) return this.refuse(s, why);
    const def = DATE_PLANS[plan];
    const here = datePlace(plan, this.zone(n));
    if (here) return this.refuse(s, `${def.icon} ${def.name}: ${here}`);
    if (def.night && !isNight(this.game.world.t, this.game.dayFraction)) return this.refuse(s, `${def.icon} ${def.name}: chờ tới ban đêm`);
    const cost = def.cost as Cost;
    if (!canAfford(p.inv, cost)) return this.refuse(s, `Cần ${costLabel(cost)}`);
    removeCost(p.inv, cost);
    refreshPower(p);
    this.touch(p, n.id).dateDay = this.day;
    const seed = npcHash(`${p.key}|${n.id}|${this.day}`);
    const now = this.game.world.simTime;
    const script = dateScript(this.ctx(p, n), plan, 1, seed);
    this.dates.set(p.key, { p, s, npc: n.id, plan, step: 1, seed, script, reaction: '', liked: 0, disliked: 0, startSim: now, idleAt: now + DATE_IDLE_SEC });
    log(`${p.name} on a date with ${n.name}: ${plan}`);
    this.answer(s, p, n, { line: { text: script.say, mood: script.mood } });
  }

  handleDateAnswer(s: Session, p: Player, m: Msg): void {
    const d = typeof m.npc === 'string' ? this.dateOf(p, m.npc) : undefined;
    if (!d) return this.refuse(s, 'Buổi hẹn đã kết thúc');
    if (m.step !== d.step || !isInt(m.choice) || m.choice < 0 || m.choice >= d.script.replies.length) return; // a double click, or an old scene
    const why = this.dateBroken(d);
    if (why) return this.breakDate(d);
    const n = this.game.npcs.site(d.npc)!;
    const { likes, dislikes } = NPC_TRAITS[this.persona(n).trait];
    const { tone } = d.script.replies[m.choice]!;
    const how = tone === likes ? 'liked' : tone === dislikes ? 'disliked' : 'other';
    if (how === 'liked') d.liked++;
    if (how === 'disliked') d.disliked++;
    const reaction = dateReaction(this.ctx(p, n), how);
    if (d.step < DATE_SCENES) {
      const gain = this.add(p, n, DATE_POINTS[how]);
      d.step++;
      d.reaction = reaction.text;
      d.script = dateScript(this.ctx(p, n), d.plan, d.step, d.seed);
      d.idleAt = this.game.world.simTime + DATE_IDLE_SEC;
      this.answer(s, p, n, { line: reaction, ...(gain ? { gain } : {}) });
      return;
    }
    this.dates.delete(p.key);
    this.touch(p, n.id).dates++;
    const perfect = d.liked === DATE_SCENES;
    const r = this.withLevel(p, n, DATE_POINTS[how] + (perfect ? DATE_PERFECT : 0), () => {
      const end = this.event(p, n, d.disliked >= 2 ? 'dateEndBad' : d.liked >= 2 ? 'dateEndGood' : 'dateEndOk');
      return { text: `${reaction.text} ${end.text}`, mood: end.mood };
    });
    if (perfect) this.game.toast(s, `💗 Buổi hẹn hoàn hảo (+${DATE_PERFECT})`);
    this.hearts(p, n);
    log(`${p.name}'s date with ${n.name} ended (${d.liked} liked, ${d.disliked} disliked)`);
    this.answer(s, p, n, r);
  }

  /** Why the date cannot go on, or null. */
  private dateBroken(d: DateState): string | null {
    const { p } = d;
    const n = this.game.npcs.site(d.npc);
    if (this.game.sessionOf(p.key) !== d.s || !d.s.inWorld || d.s.player !== p) return 'left';
    if (!n || p.dead) return 'gone';
    if (this.game.npcs.hidden(n) || this.unsafe(n) || this.game.npcs.ai.block(n.id, false)) return 'danger';
    if (p.lastCombatSim > d.startSim) return 'combat';
    if (this.game.npcs.dist(p, n) > NPC_TALK_RANGE + 1) return 'far';
    if (this.game.world.simTime >= d.idleAt) return 'idle';
    return null;
  }

  private breakDate(d: DateState): void {
    this.dates.delete(d.p.key);
    const n = this.game.npcs.site(d.npc);
    log(`${d.p.name}'s date with ${n?.name ?? d.npc} broke off`);
    if (!n || this.game.sessionOf(d.p.key) !== d.s) return;
    this.game.toast(d.s, `💔 Buổi hẹn với ${n.name} dở dang`, 'error');
    if (d.p.dead || d.p.dungeon || !d.s.inWorld) return;
    this.game.send(d.s, this.game.npcs.dialog(n, d.p, { line: this.event(d.p, n, 'dateBroken') }));
  }

  // ---------------------------------------------------------------- Workshop, training, ferry (services)

  /** The pass of `p` that works here and now (stations.ts levelNear). */
  workshopNear(p: Player): Workshop | null {
    const w = p.workshop;
    if (!w || p.dead || !this.workshopRuns(w)) return null;
    const n = this.game.npcs.site(w.npc)!;
    // Anywhere in their workplace (they may be out for lunch), else around them.
    return (n.work && p.dungeon?.id === siteRoom(n.work)) || this.game.npcs.dist(p, n) <= WORKSHOP_RANGE ? w : null;
  }

  private workshopRuns(w: Workshop): boolean {
    const n = this.game.npcs.site(w.npc);
    return !!n && this.game.world.simTime < w.until && !this.game.npcs.hidden(n) && this.game.npcs.ai.byId.get(w.npc)?.state !== 'DEAD';
  }

  /** SelfState.workshop. */
  workshopView(p: Player): WorkshopPass | undefined {
    const w = p.workshop;
    if (!w || !this.workshopRuns(w)) return undefined;
    return { npc: w.npc, station: w.station, level: w.level, sec: Math.ceil(w.until - this.game.world.simTime) };
  }

  /** Coins for renting the workshop of `n` (friends: free). */
  rentPrice(p: Player, n: NpcSite): number {
    return workshopCost(p.level, this.points(p, n.id)) ? this.game.factions.price(p, n, workshopCost(p.level, 0)) : 0;
  }

  /** npcService 'workshop'. */
  rent(s: Session, p: Player, n: NpcSite): void {
    const def = NPC_WORKSHOPS[n.role];
    if (!def) return;
    const pts = this.points(p, n.id);
    const level = workshopLevel(n.role, pts);
    const now = this.game.world.simTime;
    const cost = this.rentPrice(p, n);
    const w = p.workshop;
    if (cost > 0 && w && w.npc === n.id && this.workshopRuns(w) && w.until - now > WORKSHOP_RENEW_SEC) return this.refuse(s, `Bạn còn dùng được ${Math.ceil((w.until - now) / 60)} phút nữa`);
    if (cost > 0 && !this.game.npcs.pay(s, p, cost)) return;
    p.workshop = { npc: n.id, station: def.station, level, until: now + WORKSHOP_SEC };
    this.touch(p, n.id);
    const st = STATIONS[def.station];
    this.game.toast(s, `${st.icon} Dùng ${st.name} cấp ${level} của ${n.name} trong ${Math.round(WORKSHOP_SEC / 60)} phút${cost > 0 ? ` (−${cost} 🟡)` : ''}`);
    log(`${p.name} rents the ${def.station} of ${n.name} (level ${level}, ${cost} coins)`);
    this.answer(s, p, n, { line: this.event(p, n, 'workshop') });
  }

  trainPrice(p: Player, n: NpcSite): number {
    return this.game.factions.price(p, n, trainCost(p.level));
  }

  /** Why NPC `n` cannot train `p` today, or null. */
  trainWhy(p: Player, n: NpcSite): string | null {
    if (!p.cls) return 'Cần thức tỉnh lớp nhân vật trước';
    if (n.role === 'summoner' && p.line[0] !== 'summoner') return 'Chỉ dạy dòng Triệu hồi sư';
    if (p.mastery.level >= MASTERY_MAX) return 'Thông thạo lớp đã tối đa';
    if (p.social.trainDay === this.day) return 'Hôm nay đã luyện tập rồi, mai quay lại';
    return null;
  }

  /** npcService 'train'. */
  train(s: Session, p: Player, n: NpcSite): void {
    const why = this.trainWhy(p, n);
    if (why) return this.refuse(s, why);
    const cost = this.trainPrice(p, n);
    if (!this.game.npcs.pay(s, p, cost)) return;
    p.social.trainDay = this.day;
    this.touch(p, n.id);
    const xp = trainXp(p.mastery.level);
    this.game.toast(s, `🎓 ${n.name} chỉ dạy bạn: thông thạo lớp +${xp} XP (−${cost} 🟡)`);
    giveMastery(this.game, p, xp);
    log(`${p.name} trained with ${n.name} (+${xp} mastery, ${cost} coins)`);
    this.answer(s, p, n, { line: this.event(p, n, 'train') });
  }

  /** Every landing of the map: docks (coast and islands) and outposts of the coast by the water. */
  landings(): MapLocation[] {
    const { world } = this.game;
    const wet = (l: MapLocation) => {
      const r = Math.ceil(l.r) + FERRY_WATER_MARGIN;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r && world.inBounds(l.x + dx, l.y + dy) && world.terrainAt(l.x + dx, l.y + dy) === Terrain.Water) return true;
      return false;
    };
    return (atlasOf(this.game)?.locations ?? []).filter((l) => l.kind === 'dock' || (l.kind === 'outpost' && l.friendly && zoneAt(l.x, l.y, world.w, world.h) === 'coast' && wet(l)));
  }

  /** Where captain `n` takes `p` (npcDialog.ferry). */
  ferry(p: Player, n: NpcSite): FerryStop[] {
    const { world, explore } = this.game;
    return this.landings()
      .map((l) => ({ l, d: Math.hypot(l.x - n.x, l.y - n.y) }))
      .filter(({ l, d }) => l.id !== n.loc && d > FERRY_HERE && sameLayer(l.x, l.y, n.x, n.y) && (l.kind === 'dock' || explore.knows(p, l.id)))
      .sort((a, b) => a.d - b.d)
      .map(({ l, d }) => {
        const zone = zoneAt(l.x, l.y, world.w, world.h);
        const { gate } = ZONES[zone];
        return { loc: l.id, name: l.name, zone, cost: this.game.factions.price(p, n, ferryCost(d)), ...(p.level < gate ? { why: `Cần cấp ${gate}` } : {}) };
      });
  }

  handleFerry(s: Session, p: Player, m: Msg): void {
    if (typeof m.to !== 'string') return;
    const n = this.game.npcs.approach(s, p, m.npc, true);
    if (!n || n.role !== 'captain') return;
    if (this.dateOf(p)) return this.refuse(s, 'Đang trong buổi hẹn, trả lời đã nhé');
    const stop = this.ferry(p, n).find((f) => f.loc === m.to);
    if (!stop) return this.refuse(s, `${n.name} không chạy tuyến này`);
    if (stop.why) return this.refuse(s, `⚓ ${stop.name}: ${stop.why}`);
    const wait = FERRY_COMBAT_SEC - sinceCombat(this.game, p);
    if (wait > 0) return this.refuse(s, `⚔ Vừa đánh nhau: chờ ${Math.ceil(wait)} giây nữa`);
    const loc = atlasOf(this.game)!.locationById.get(stop.loc)!;
    const spot = findFreeSpot(this.game.world, loc.x + 0.5, loc.y + 0.5, 12);
    if (!spot) return this.refuse(s, 'Bến bên kia bị chắn, thử lại sau');
    if (!this.game.npcs.pay(s, p, stop.cost)) return;
    if (p.dungeon) {
      // From the captain's hut: out of the door, on the other side.
      p.dungeon.backX = spot.x;
      p.dungeon.backY = spot.y;
      this.game.rooms.takeOut(p);
    } else {
      p.x = spot.x;
      p.y = spot.y;
      this.game.send(s, { t: 'correct', x: p.x, y: p.y });
    }
    p.lastPosAt = performance.now();
    this.game.toast(s, `⚓ Đã tới ${ZONES[stop.zone].icon} ${stop.name} (−${stop.cost} 🟡)`);
    log(`${p.name} took the ferry of ${n.name} to ${stop.name} (${stop.cost} coins)`);
  }

  // ---------------------------------------------------------------- Clients, time

  /** The whole list, right after every welcome (the client starts over). */
  sendFull(s: Session, p: Player): void {
    const list = this.entries(p);
    this.sent.set(s, new Map(list.map((e) => [e.npc, JSON.stringify(e)])));
    this.game.send(s, { t: 'social', list, full: true });
  }

  /** Entries that changed since they were last sent. */
  flush(p: Player): void {
    const s = this.game.sessionOf(p.key);
    const sent = s && s.inWorld && s.player === p ? this.sent.get(s) : undefined;
    if (!s || !sent) return;
    const list: SocialEntry[] = [];
    for (const e of this.entries(p)) {
      const sig = JSON.stringify(e);
      if (sent.get(e.npc) === sig) continue;
      sent.set(e.npc, sig);
      list.push(e);
    }
    if (list.length) this.game.send(s, { t: 'social', list });
  }

  tick(dt: number): void {
    for (const d of [...this.dates.values()]) {
      if (this.dateBroken(d)) this.breakDate(d);
      else this.game.npcs.ai.hold(d.npc, d.p);
    }
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    for (const s of this.game.sessions.values()) {
      const p = s.player;
      if (!s.inWorld || !p) continue;
      if (p.workshop) {
        // The host stays while the customer is at the bench.
        if (!this.workshopRuns(p.workshop)) {
          this.game.toast(s, `${STATIONS[p.workshop.station].icon} Không còn mượn được ${STATIONS[p.workshop.station].name} nữa`);
          p.workshop = undefined;
        } else if (this.workshopNear(p)) this.game.npcs.ai.hold(p.workshop.npc, p);
      }
      this.flush(p);
    }
  }
}
