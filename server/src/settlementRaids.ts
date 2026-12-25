/**
 * Night raids against settlements (SETTLEMENT_RAID in shared/npcAi.ts). Each night, from a start time drawn once, the
 * nearest guarded settlements with a player around are attacked, at most maxPerNight and once each. Raiders are normal
 * monsters with Monster.settleId; what they do is NpcAiSystem.monsterTick. A raid ends when no raider is left, or at
 * dawn (the rest leave).
 *
 * Paid once: a raid is taken out of `active` before anyone is paid, points sit in one map keyed by account (two sockets or
 * a reconnect are the same key), and the points of a running raid are saved in the same file as the players, so after a
 * restart (raiders are not saved) it is settled exactly once. A character lost to permadeath takes its points along.
 */
import { RAID_MIN_POINTS, SETTLEMENT_RAID, addItem, isNight, npcPower, settlementRaidSize, type MonsterKind } from '../../shared/index';
import { openPos } from './explore';
import type { Game } from './game';
import { log } from './log';
import type { Monster } from './monsters';
import type { NpcAiSystem, Settlement } from './npcAi';
import { talentCoins } from './talentHooks';
import { isInt } from './util';
import { giveXp } from './xp';

const TICK_SEC = 0.5;
/** Raiders appear this far outside the settlement edge. */
const SPAWN_MIN = 7;
const SPAWN_MAX = 13;
/** One brute per this many raiders, from BRUTE_DAY (Blood Moon: any). */
const BRUTE_EVERY = 6;
const BRUTE_DAY = 6;

export interface SettlementRaid {
  loc: string;
  day: number;
  total: number;
  mobs: Map<string, Monster>;
  /** Account key → contribution points. */
  points: Map<string, number>;
  /** NPCs fallen + fixtures wrecked during the raid (0 = perfect bonus). */
  losses: number;
}

/** Open-world positions of the living online players, those in buildings at their door. */
function playersOutside(game: Game): { x: number; y: number }[] {
  return game.allPlayers().filter((p) => !p.dead).map(openPos).filter((q) => q !== null);
}

export type RaidEnd = 'cleared' | 'dawn' | 'restart';

export class SettlementRaids {
  readonly active = new Map<string, SettlementRaid>();
  /** Tonight: day, start (fraction of the night), settlements already attacked. */
  private night: { day: number; start: number; done: Set<string> } | null = null;
  /** Raids cut off by a restart, paid on the first tick. */
  private pending: SettlementRaid[] = [];
  private acc = 0;
  /** Tests: false = no automatic raids. */
  auto = true;

  constructor(
    private readonly game: Game,
    private readonly ai: NpcAiSystem,
  ) {}

  load(raw: unknown): void {
    const d = raw as { day?: unknown; start?: unknown; done?: unknown; open?: unknown } | undefined;
    if (!d || typeof d !== 'object') return;
    if (isInt(d.day) && typeof d.start === 'number' && Array.isArray(d.done)) {
      this.night = { day: d.day, start: d.start, done: new Set(d.done.filter((x): x is string => typeof x === 'string')) };
    }
    for (const r of Array.isArray(d.open) ? (d.open as Record<string, unknown>[]) : []) {
      if (!r || typeof r.loc !== 'string' || !r.points || typeof r.points !== 'object') continue;
      const points = new Map(Object.entries(r.points).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])));
      this.pending.push({ loc: r.loc, day: isInt(r.day) ? r.day : 1, total: 0, mobs: new Map(), points, losses: 1 });
    }
  }

  toSave(): unknown {
    const n = this.night;
    const open = [...this.active.values(), ...this.pending].map((r) => ({
      loc: r.loc,
      day: r.day,
      points: Object.fromEntries([...r.points].map(([k, v]) => [k, Math.round(v * 10) / 10])),
    }));
    return { ...(n ? { day: n.day, start: n.start, done: [...n.done] } : {}), ...(open.length ? { open } : {}) };
  }

  at(loc: string): SettlementRaid | undefined {
    return this.active.get(loc);
  }

  /** Raiders still fighting. */
  left(r: SettlementRaid): number {
    let n = 0;
    for (const m of r.mobs.values()) if (this.game.monsters.get(m.id) === m && !m.leaving) n++;
    return n;
  }

  addPoints(loc: string | undefined, key: string, pts: number): void {
    const r = loc ? this.active.get(loc) : undefined;
    if (r && pts > 0) r.points.set(key, (r.points.get(key) ?? 0) + pts);
  }

  /** An NPC fell or a fixture was wrecked. */
  noteLoss(loc: string): void {
    const r = this.active.get(loc);
    if (r) r.losses++;
  }

  /** Permadeath (lifecycle.ts): the character is gone, its points too. */
  forget(key: string): void {
    for (const r of [...this.active.values(), ...this.pending]) r.points.delete(key);
  }

  update(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK_SEC) return;
    this.acc = 0;
    const w = this.game.world;
    const df = this.game.dayFraction;
    const night = isNight(w.t, df);
    for (const r of this.pending.splice(0)) this.pay(r, 'restart');
    for (const r of [...this.active.values()]) {
      if (!night || this.ai.settlementAt(r.loc)?.hidden) this.end(r, 'dawn');
      else if (this.left(r) === 0) this.end(r, 'cleared');
    }
    if (!night || !this.auto) return;
    const S = SETTLEMENT_RAID;
    if (!this.night || this.night.day !== w.day) this.night = { day: w.day, start: S.from + Math.random() * (S.until - S.from), done: new Set() };
    const progress = (w.t - df) / (1 - df);
    if (progress < this.night.start || progress > S.until + 0.05 || this.night.done.size >= S.maxPerNight) return;
    const s = this.candidates()[0];
    if (s) this.start(s);
  }

  /** Guarded settlements of the surface (the night means nothing below) not attacked tonight with a living player around, nearest first. */
  candidates(): Settlement[] {
    const { layers } = this.game;
    const outside = (o: { x: number; y: number }) => (layers.at(o.x, o.y) ?? 'surface') === 'surface';
    const players = playersOutside(this.game).filter(outside);
    return this.ai.settlements
      .filter((s) => s.plan.guarded && !s.hidden && outside({ x: s.plan.cx, y: s.plan.cy }) && !this.night?.done.has(s.id) && !this.active.has(s.id))
      .map((s) => ({ s, d: Math.min(Infinity, ...players.map((p) => Math.hypot(p.x - s.plan.cx, p.y - s.plan.cy))) }))
      .filter((c) => c.d <= SETTLEMENT_RAID.playerRange)
      .sort((a, b) => a.d - b.d)
      .map((c) => c.s);
  }

  /** Attacks a settlement now (scheduler, tests). False = no raider found a place. */
  start(s: Settlement): boolean {
    if (this.active.has(s.id) || s.hidden) return false;
    const game = this.game;
    const { day, simTime } = game.world;
    const { cx, cy, r: radius, loc } = s.plan;
    this.night?.done.add(s.id);
    const blood = game.blood.isBloodDay(day);
    const near = playersOutside(game).filter((p) => Math.hypot(p.x - cx, p.y - cy) <= SETTLEMENT_RAID.playerRange).length;
    const size = settlementRaidSize(day, near, blood);
    const brutes = day >= BRUTE_DAY || blood ? Math.floor(size / BRUTE_EVERY) : 0;
    const raid: SettlementRaid = { loc: s.id, day, total: 0, mobs: new Map(), points: new Map(), losses: 0 };
    s.grid.refresh(simTime);
    // Two fronts at most: raiders come in groups toward their entrances.
    const from = Math.floor(Math.random() * Math.max(1, s.plan.gates.length));
    for (let i = 0; i < size; i++) {
      const gate = s.plan.gates[(from + (i % 2)) % Math.max(1, s.plan.gates.length)];
      const m = this.spawn(s, i < brutes ? 'brute' : 'zombie', gate ? Math.atan2(gate.y - cy, gate.x - cx) : 0);
      if (!m) continue;
      m.settleId = s.id;
      raid.mobs.set(m.id, m);
    }
    raid.total = raid.mobs.size;
    if (!raid.total) return false;
    this.active.set(s.id, raid);
    s.full = true;
    log(`Settlement raid: ${raid.total} monsters against ${loc.name} (day ${day}${blood ? ', blood moon' : ''}, radius ${radius})`);
    for (const ses of game.sessions.values()) {
      const p = ses.player;
      const at = p && openPos(p);
      if (!ses.inWorld || !at || Math.hypot(at.x - cx, at.y - cy) > SETTLEMENT_RAID.playerRange) continue;
      game.banner(ses, 'blood', `⚔️ ${loc.name} bị tấn công!`, `${raid.total} quái kéo tới · đánh quái, cứu người, sửa công trình để nhận thưởng`);
    }
    return true;
  }

  /** One raider outside the entrance at angle `at`, on ground from which the settlement can be walked to. */
  private spawn(s: Settlement, kind: MonsterKind, at: number): Monster | null {
    const { cx, cy, r, npcs } = s.plan;
    const field = s.grid.field(npcs[0]!.post.x, npcs[0]!.post.y);
    if (!field) return null;
    for (let i = 0; i < 40; i++) {
      const a = i < 25 ? at + (Math.random() - 0.5) * (0.6 + i * 0.08) : Math.random() * Math.PI * 2;
      const d = r + SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const k = s.grid.index(x, y);
      if (k < 0 || field[k]! < 0) continue;
      const made: Monster[] = [];
      this.game.mobs.spawnAround(kind, x, y, 1, 0, 0.4, { minPlayerDist: 6, noTier: this.game.world.day <= 2, onSpawn: (m) => made.push(m) });
      if (made[0]) return made[0];
    }
    return null;
  }

  end(r: SettlementRaid, why: RaidEnd): void {
    if (this.active.get(r.loc) !== r) return;
    this.active.delete(r.loc);
    const s = this.ai.settlementAt(r.loc);
    for (const m of r.mobs.values()) {
      if (this.game.monsters.get(m.id) !== m) continue;
      m.settleId = undefined;
      if (s && !m.leaving) this.game.mobs.startLeaving(m, s.plan.loc);
    }
    this.pay(r, why);
  }

  /** One reward to every character with at least RAID_MIN_POINTS (online or not). Called once per raid. */
  private pay(r: SettlementRaid, why: RaidEnd): void {
    const game = this.game;
    const name = this.ai.settlementAt(r.loc)?.plan.loc.name ?? 'khu dân cư';
    const perfect = r.losses === 0;
    const k = npcPower(r.day) * (perfect ? SETTLEMENT_RAID.perfectMult : 1);
    const names: string[] = [];
    const points = [...r.points].sort((a, b) => b[1] - a[1]);
    r.points.clear();
    for (const [key, pts] of points) {
      const p = game.players.get(key);
      if (!p || pts < RAID_MIN_POINTS) continue;
      const xp = Math.round(SETTLEMENT_RAID.xp * k);
      const coins = talentCoins(p, Math.round(SETTLEMENT_RAID.coins * k));
      const lost = addItem(p.inv, 'coin', coins);
      giveXp(game, p, xp);
      game.story.onDefend(p);
      game.gods.deed(p, 'defend');
      const plan = this.ai.settlementAt(r.loc)?.plan;
      if (plan) game.factions.repAdd(p, game.factions.at(plan.cx, plan.cy, r.loc), undefined, 'defence');
      names.push(p.display);
      const ses = game.sessionOf(key);
      if (!ses) continue;
      game.banner(ses, 'victory', `🛡️ Đã bảo vệ ${name}`, `+${xp} XP · +${coins - lost} 🟡${perfect ? ' · không mất mát ×1,5' : ''}`);
      if (lost > 0) game.toast(ses, 'Túi đồ đã đầy, một phần xu bị mất', 'error');
    }
    log(`Settlement raid at ${name} over (${why}): ${names.length} rewarded, ${r.losses} losses`);
    if (why !== 'restart') game.systemChat(`🛡️ ${name} đã qua đợt tấn công${names.length ? ` nhờ ${names.join(', ')}` : ''}${perfect ? ', không mất mát gì' : ''}.`);
  }
}
