/**
 * Party quests "Nhiệm vụ nhóm" (rework phase 8, rules in shared/party.ts): offers per world day, one running quest with pooled
 * progress, rewards per member. The running quest lives with the party (not saved); how many a player was paid today is saved with
 * them (Player.partyPaid).
 */
import {
  NODES,
  PARTY_QUEST_DAYS,
  PARTY_QUEST_MIN,
  PARTY_QUEST_MIN_SHARE,
  PARTY_QUEST_NAME,
  PARTY_QUEST_OFFERS,
  PARTY_QUEST_PER_DAY,
  ZONES,
  ZONE_ORDER,
  lairLevelAt,
  partyQuestCount,
  partyQuestReward,
  zoneAt,
  zonedMap,
  type NodeKind,
  type PartyQuestDef,
  type PartyQuestKind,
  type PartyQuestView,
  type ZoneId,
} from '../../shared/index';
import type { Game, Session } from './game';
import { log } from './log';
import { mulberry32 } from './mapgen';
import type { Monster } from './monsters';
import type { Party } from './party';
import type { Player } from './players';
import { giveEssence } from './scrollDrops';
import { giveOrOwe } from './smithing';
import { giveXp } from './xp';

/** An offer before the member count is known (amount and text follow it). */
interface Seed {
  id: string;
  kind: PartyQuestKind;
  zone?: ZoneId;
  node?: NodeKind;
  danger?: number;
}

export interface PartyQuestState {
  quest: PartyQuestView | null;
  /** Offers of a world day; a started one is gone. */
  offered: { day: number; list: Seed[] } | null;
}

/** Highest level above the party's average at which a lair or zone boss is still offered. */
const LEVEL_AHEAD = 5;
const COMMON_NODES: NodeKind[] = ['tree', 'rock', 'bush'];

export class PartyQuests {
  constructor(private readonly game: Game) {}

  // ---------------------------------------------------------------- Offers

  /** Today's offers; empty while a quest runs or too few are online. */
  offers(pt: Party): PartyQuestDef[] {
    if (pt.quest || this.game.party.online(pt).length < PARTY_QUEST_MIN) return [];
    return this.today(pt).map((o) => this.def(o, pt.members.length));
  }

  private today(pt: Party): Seed[] {
    const day = this.game.world.day;
    if (pt.offered?.day !== day) pt.offered = { day, list: this.make(pt, day) };
    return pt.offered.list;
  }

  private make(pt: Party, day: number): Seed[] {
    const game = this.game;
    const { w, h } = game.world;
    const levels = pt.members.map((m) => game.players.get(m.key)?.level ?? 1);
    const low = Math.min(...levels);
    const avg = levels.reduce((a, b) => a + b, 0) / levels.length;
    const seed = [...pt.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, day * 7919 + game.world.seed);
    const rand = mulberry32(seed);
    const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)]!;
    // Zones everybody can enter, the two hardest of them.
    const open = (zonedMap(w, h) ? ZONE_ORDER : (['start'] as ZoneId[])).filter((z) => ZONES[z].gate <= low).sort((a, b) => ZONES[b].min - ZONES[a].min);
    const zones = open.slice(0, 2);
    const zoneNodes = zones.map((z) => ({ zone: z, node: ZONES[z].node as NodeKind | null })).filter((x): x is { zone: ZoneId; node: NodeKind } => !!x.node);
    const out: Omit<Seed, 'id'>[] = [];
    out.push({ kind: 'hunt', zone: pick(zones) });
    const dangers = game.lairs.sites().filter((l) => !game.lairs.isCleared(l.id) && lairLevelAt(l.danger, l.x, l.y, w, h) <= avg + LEVEL_AHEAD).map((l) => l.danger);
    const big: Omit<Seed, 'id'>[] = [];
    if (dangers.length) big.push({ kind: 'lair', danger: Math.max(1, Math.max(...dangers) - (rand() < 0.5 ? 1 : 0)) });
    const bosses = open.filter((z) => ZONES[z].boss && ZONES[z].max <= avg + LEVEL_AHEAD);
    if (bosses.length) big.push({ kind: 'zoneBoss', zone: pick(bosses.slice(0, 2)) });
    out.push(big.length ? pick(big) : { kind: 'elites' });
    const gather: Omit<Seed, 'id'> = zoneNodes.length && rand() < 0.6 ? { kind: 'gather', ...pick(zoneNodes) } : { kind: 'gather', node: pick(COMMON_NODES) };
    out.push(big.length && rand() < 0.4 ? { kind: 'elites' } : gather);
    return out.slice(0, PARTY_QUEST_OFFERS).map((o, i) => ({ ...o, id: `${day}:${i}` }));
  }

  private def(o: Seed, members: number): PartyQuestDef {
    const count = partyQuestCount(o.kind, members);
    const zone = o.zone ? `${ZONES[o.zone].icon} ${ZONES[o.zone].name}` : '';
    const title = `${PARTY_QUEST_NAME[o.kind]}${o.kind === 'zoneBoss' ? `: ${ZONES[o.zone!].boss}` : ''}`;
    const text: Record<PartyQuestKind, () => string> = {
      hunt: () => `Hạ ${count} quái ở ${zone}`,
      elites: () => `Hạ ${count} quái tinh anh hoặc vô địch, ở đâu cũng được`,
      lair: () => `Dọn ${count} ổ quái nguy hiểm từ ${o.danger} trở lên`,
      zoneBoss: () => `Hạ ${ZONES[o.zone!].boss} ở ${zone}`,
      gather: () => `Thu ${count} đơn vị từ ${NODES[o.node!].name}${zone ? ` ở ${zone}` : ''}`,
    };
    return { id: o.id, kind: o.kind, title, desc: text[o.kind](), count, ...(o.zone ? { zone: o.zone } : {}), ...(o.node ? { node: o.node } : {}), ...(o.danger ? { danger: o.danger } : {}) };
  }

  // ---------------------------------------------------------------- Start, drop, expire

  start(pt: Party, s: Session, id: string): void {
    const err = (text: string) => this.game.toast(s, text, 'error');
    if (pt.quest) return err('Tổ đội đang làm một nhiệm vụ rồi');
    const o = this.today(pt).find((x) => x.id === id);
    if (!o) return err('Nhiệm vụ này không còn nữa');
    pt.offered!.list = pt.offered!.list.filter((x) => x !== o);
    const day = this.game.world.day;
    pt.quest = { def: this.def(o, pt.members.length), progress: 0, given: {}, untilDay: day + PARTY_QUEST_DAYS - 1 };
    this.game.party.say(pt, `📜 Nhiệm vụ nhóm: ${pt.quest.def.title}. ${pt.quest.def.desc}`);
    log(`Party ${pt.id} started quest ${o.kind} ${o.id}`);
  }

  drop(pt: Party, s: Session): void {
    if (!pt.quest) return this.game.toast(s, 'Tổ đội không có nhiệm vụ nào', 'error');
    this.game.party.say(pt, `📜 Đã bỏ nhiệm vụ nhóm: ${pt.quest.def.title}`);
    pt.quest = null;
  }

  tick(pt: Party): void {
    if (!pt.quest || this.game.world.day <= pt.quest.untilDay) return;
    this.game.party.say(pt, `⌛ Hết hạn nhiệm vụ nhóm: ${pt.quest.def.title}`);
    pt.quest = null;
  }

  /** A character is gone for good: what it gave no longer earns the reward (the progress stays). */
  forgetCredit(key: string): void {
    const q = this.game.party.partyOf(key)?.quest;
    if (q) delete q.given[key];
  }

  // ---------------------------------------------------------------- Progress

  /** `n` points, in equal parts from `keys` (members of one party). */
  private add(keys: string[], n: number, fits: (d: PartyQuestDef) => boolean): void {
    const pt = keys.length ? this.game.party.partyOf(keys[0]!) : undefined;
    const q = pt?.quest;
    if (!pt || !q || !fits(q.def)) return;
    const real = Math.min(n, q.def.count - q.progress);
    if (!(real > 0)) return;
    const givers = keys.filter((k) => this.game.party.partyOf(k) === pt);
    q.progress = Math.min(q.def.count, q.progress + real);
    for (const k of givers) q.given[k] = Math.round(((q.given[k] ?? 0) + real / givers.length) * 1000) / 1000;
    if (q.progress >= q.def.count) this.finish(pt, q);
  }

  /** kills.ts: a kill credited to `team` (the killer's party members together). */
  onKill(team: Player[], m: Monster): void {
    if (m.minionOf) return;
    const { w, h } = this.game.world;
    this.add(team.map((q) => q.key), 1, (d) => (d.kind === 'elites' ? !!m.tier : d.kind === 'hunt' && !m.zone && (!d.monster || d.monster === m.kind) && (!d.zone || !zonedMap(w, h) || zoneAt(m.x, m.y, w, h) === d.zone)));
  }

  /** players.ts handleHit: `units` picked from a node at (x, y). */
  onGather(p: Player, node: NodeKind, units: number, x: number, y: number): void {
    const { w, h } = this.game.world;
    this.add([p.key], units, (d) => d.kind === 'gather' && (!d.node || d.node === node) && (!d.zone || !zonedMap(w, h) || zoneAt(x, y, w, h) === d.zone));
  }

  /** One point per party among the rewarded `keys` of a cleared lair or a zone boss. */
  private shared(keys: string[], fits: (d: PartyQuestDef) => boolean): void {
    const by = new Map<Party, string[]>();
    for (const k of keys) {
      const pt = this.game.party.partyOf(k);
      if (pt) by.set(pt, [...(by.get(pt) ?? []), k]);
    }
    for (const list of by.values()) this.add(list, 1, fits);
  }

  onLairCleared(keys: string[], danger: number): void {
    this.shared(keys, (d) => d.kind === 'lair' && danger >= (d.danger ?? 1));
  }

  onZoneBoss(keys: string[], zone: ZoneId): void {
    this.shared(keys, (d) => d.kind === 'zoneBoss' && d.zone === zone);
  }

  // ---------------------------------------------------------------- Reward

  /** Party quests this player can still be paid for today. */
  paidLeft(key: string): number {
    const p = this.game.players.get(key);
    const paid = p?.partyPaid?.day === this.game.world.day ? p.partyPaid.n : 0;
    return Math.max(0, PARTY_QUEST_PER_DAY - paid);
  }

  private finish(pt: Party, q: PartyQuestView): void {
    const game = this.game;
    pt.quest = null; // first: nothing below can pay twice
    const need = (PARTY_QUEST_MIN_SHARE * q.def.count) / pt.members.length;
    const names: string[] = [];
    for (const m of pt.members) {
      const p = game.players.get(m.key);
      const s = game.sessionOf(m.key);
      if (!p || (q.given[m.key] ?? 0) + 1e-6 < need) {
        if (s) game.toast(s, 'Nhiệm vụ nhóm xong, nhưng bạn góp quá ít để nhận thưởng');
        continue;
      }
      if (this.paidLeft(m.key) <= 0) {
        if (s) game.toast(s, `Hôm nay bạn đã nhận đủ ${PARTY_QUEST_PER_DAY} phần thưởng nhiệm vụ nhóm`);
        continue;
      }
      const day = game.world.day;
      p.partyPaid = { day, n: (p.partyPaid?.day === day ? p.partyPaid.n : 0) + 1 };
      const r = partyQuestReward(q.def.kind, p.level);
      const fits = giveOrOwe(p, [{ item: 'coin', qty: r.coins }]); // a full bag: the coins wait in p.owed
      giveXp(game, p, r.xp);
      giveEssence(game, p, r.essence);
      names.push(p.display);
      if (s) game.toast(s, `📜 Thưởng nhiệm vụ nhóm: +${r.xp} XP +${r.coins} 🟡 +${r.essence} ✨${fits ? '' : ' (túi đầy: xu đang chờ)'}`);
    }
    game.party.say(pt, `✅ Xong nhiệm vụ nhóm: ${q.def.title}${names.length ? `. Nhận thưởng: ${names.join(', ')}` : ''}`);
    log(`Party ${pt.id} finished quest ${q.def.kind}: paid ${names.join(', ') || 'nobody'}`);
  }
}
