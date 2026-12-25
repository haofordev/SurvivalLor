/**
 * Boss skills of open-world bosses (BOSS_SKILLS in shared/bossSkills.ts): Hộ vệ cổ đại (boss.ts) and Chúa ổ (nests.ts).
 * Every tick the boss AI calls tickBossSkills first: it lands warned hits and runs a cast or a charge in progress,
 * and while it returns true the boss does nothing else. Once the AI has a target it calls startBossSkill (summons,
 * rage, maybe a new skill; true = the boss is casting now). resetBossSkills when the boss heals to full.
 * Monster AI reads bossRage (enraged speed and attack rate) and bossReach (shared) in engage().
 */
import { BOSS_SKILLS, CHASE_STEP_SEC, MONSTERS, PLAYER_RADIUS, moveCircle, type BossSkills, type BossSpecial, type MonsterKind, type StatusId } from '../../shared/index';
import { monsterHitsPlayer } from './combat';
import type { Game } from './game';
import { log } from './log';
import { phaseFor } from './monsterai';
import type { Monster } from './monsters';
import type { Player } from './players';
import { untouchable } from './protection';
import { applyStatus, monsterMoveMult } from './status';
import { round2 } from './util';

/**
 * Boss phases (RPG overhaul 2026-12-18; phase = monsterai.ts phaseFor(hp fraction), 1 above 66%, 2 down to 33%, 3
 * below). BOSS_SKILLS keeps the base numbers; the phase decides which skills are on:
 * - nest_lord: P1 melee + charge; P2 adds ground slam and summons (at 66% and 40% hp); P3 enrage, slam radius ×
 *   bigSlam and every slam leaves a poison pool.
 * - guardian: P1 slam + charge; P2 adds rock volleys (`volley` rocks around the target); P3 summons (33%, 15%) and
 *   enrage.
 * Enrage starts with phase 3 (instead of BOSS_SKILLS enrage.below).
 */
interface PhaseRules {
  slamFrom: number;
  throwFrom: number;
  volley: number;
  summonAt: number[];
  bigSlam: number;
  poisonPool: boolean;
}
export const BOSS_PHASES: Partial<Record<MonsterKind, PhaseRules>> = {
  nest_lord: { slamFrom: 2, throwFrom: 99, volley: 1, summonAt: [0.66, 0.4], bigSlam: 1.35, poisonPool: true },
  guardian: { slamFrom: 1, throwFrom: 2, volley: 3, summonAt: [0.33, 0.15], bigSlam: 1, poisonPool: false },
};
/** Poison pool of a phase-3 slam: lasts POOL_SEC, poisons players inside every POOL_TICK s (dps = POOL_DPS × hit). */
export const POOL_SEC = 5;
const POOL_TICK = 1;
const POOL_DPS = 0.15;
const POOL_POISON_SEC = 3;
/** Extra rocks of a volley land this far (tiles) from the target. */
const VOLLEY_SPREAD = 1.8;

/** A warned hit: players within r of (x, y) at simTime `at` take dmg. pool: then a poison pool stays there. */
interface Zone {
  x: number;
  y: number;
  r: number;
  at: number;
  dmg: number;
  pool?: boolean;
  /** Status on every player hit (special skills). */
  status?: { id: StatusId; dur: number; power: number };
  /** A lasting pool here afterwards (special 'lava'): `dur` s of `status` every POOL_TICK. */
  lava?: { dur: number; status: { id: StatusId; dur: number; power: number } };
  /** Special 'gaze': only players facing the boss are hit. */
  gaze?: boolean;
  /** Special 'sanctuary': no hit inside one of these. */
  safe?: { x: number; y: number; r: number }[];
}

interface Pool {
  x: number;
  y: number;
  r: number;
  until: number;
  next: number;
  dps: number;
  /** Status applied (default poison, power dps). */
  status?: StatusId;
  statusDur?: number;
}

interface SkillState {
  nextSlam: number;
  nextCharge: number;
  nextThrow: number;
  /** simTime of the last tick with a target: after a pause the first skills wait again (see FIGHT_GAP). */
  lastFight: number;
  zones: Zone[];
  /** Stands still until this simTime (slam wind-up, the short pause after a charge). */
  castUntil: number;
  /** Charge: winds up until `start`, then dashes to (x, y) until it gets there, is stuck, or `until`. */
  charge: { x: number; y: number; start: number; until: number; dashing: boolean; lastD: number; dmg: number; r: number } | null;
  /** How many of summon.at have been used. */
  summoned: number;
  enraged: boolean;
  pools: Pool[];
  /** Special skills (BossSkills.special): next use of each. */
  nextSpecial: number[];
  /** In the air (special 'fly') until `until`, then dives on the target's spot. */
  fly: { until: number; spec: BossSpecial; targetKey: string } | null;
  /** Special 'shield': takes × shieldTaken until shieldUntil. */
  shieldUntil: number;
  shieldTaken: number;
  /** Special 'phylactery': the monster id while it stands, and whether it was raised already. */
  phyl: string | null;
  phylTaken: number;
  phylDone: boolean;
  /** Special 'chase': circles still to come at the target's spot. */
  chase: { left: number; next: number; key: string; spec: BossSpecial; dmg: number; status?: Zone['status'] } | null;
  /** Special 'whirl': pulls until `until`. */
  whirl: { until: number; spec: BossSpecial } | null;
}

/** Special status power: damage over time = power × the boss hit per second; slow / weaken = a fraction. */
function specialStatus(st: { id: StatusId; dur: number; power: number }, hit: number): { id: StatusId; dur: number; power: number } {
  const dot = st.id === 'poison' || st.id === 'burn' || st.id === 'bleed' || st.id === 'curse';
  return { id: st.id, dur: st.dur, power: dot ? st.power * hit : st.power };
}

/** Seconds without a target after which the next fight starts with fresh skill timers. */
const FIGHT_GAP = 3;
/** After a charge lands the boss stands for this long: the moment to hit it back. */
const CHARGE_RECOVER = 0.5;
const NO_RAGE = { speed: 1, rate: 1 } as const;

const states = new WeakMap<Monster, SkillState>();

/** First skills a little after the fight starts. */
function freshTimers(st: SkillState, sk: BossSkills, now: number): void {
  st.nextSlam = now + (sk.slam?.every ?? 0) * 0.5;
  st.nextCharge = now + (sk.charge?.every ?? 0) * 0.4;
  st.nextThrow = now + (sk.throw?.every ?? 0) * 0.5;
  st.nextSpecial = (sk.special ?? []).map((sp, i) => now + sp.every * (0.35 + 0.15 * i));
}

function stateOf(m: Monster, sk: BossSkills, now: number): SkillState {
  let st = states.get(m);
  if (!st) {
    st = {
      nextSlam: 0, nextCharge: 0, nextThrow: 0, lastFight: now, zones: [], castUntil: 0, charge: null, summoned: 0, enraged: false, pools: [],
      nextSpecial: [], fly: null, shieldUntil: 0, shieldTaken: 1, phyl: null, phylTaken: 1, phylDone: false, chase: null, whirl: null,
    };
    freshTimers(st, sk, now);
    states.set(m, st);
  }
  return st;
}

function telegraph(game: Game, x: number, y: number, r: number, dur: number): void {
  game.sendNear(x, y, { t: 'fx', kind: 'telegraph', x: round2(x), y: round2(y), r, dur: round2(dur) });
}

function say(game: Game, m: Monster, text: string): void {
  game.sendNear(m.x, m.y, { t: 'fx', kind: 'text', x: round2(m.x), y: round2(m.y - 1), text });
}

function hitPlayersIn(game: Game, m: Monster, players: Player[], x: number, y: number, r: number, dmg: number, by: string, status?: Zone['status'], miss?: (p: Player) => boolean): void {
  game.minions.areaHit(m, x, y, r, dmg);
  // Boss skills: the boss hit cap (COMBAT.bossHitCapFraction, monsterHitsPlayer knows bosses).
  for (const p of players) {
    if (p.dead || p.dungeon || Math.hypot(p.x - x, p.y - y) > r || miss?.(p)) continue;
    const dealt = monsterHitsPlayer(game, m, p, dmg, by);
    if (dealt > 0 && status && !p.dead) applyStatus(game, { kind: 'player', p }, status.id, status.dur, status.power, m.id);
  }
}

/** Looking away from (x, y): more than 100° off it. */
export function facesAway(p: { x: number; y: number; a: number }, x: number, y: number): boolean {
  const d = Math.atan2(y - p.y, x - p.x) - p.a;
  return Math.cos(d) < -0.17;
}

/** Special 'whirl' and beams that pull: moves p `dist` tiles toward (x, y) by the collision rules and corrects the client. */
function drag(game: Game, p: Player, x: number, y: number, dist: number): void {
  const d = Math.hypot(x - p.x, y - p.y);
  if (d < 1.2) return;
  const k = Math.min(dist, d - 1.2) / d;
  const res = moveCircle(game.world, p.x, p.y, (x - p.x) * k, (y - p.y) * k, PLAYER_RADIUS, false);
  p.x = res.x;
  p.y = res.y;
  const s = game.sessionOf(p.key);
  if (s) game.send(s, { t: 'correct', x: p.x, y: p.y });
}

/** Damage taken multiplier of a boss now: special 'shield' and 'phylactery' (combat.ts damageMonster). 1 for every other monster. */
export function bossTakenMult(game: Game, m: Monster): number {
  const st = states.get(m);
  if (!st) return 1;
  let k = 1;
  if (st.shieldUntil > game.world.simTime) k *= st.shieldTaken;
  if (st.phyl) {
    const o = game.monsters.get(st.phyl);
    if (o && o.hp > 0) k *= st.phylTaken;
    else st.phyl = null;
  }
  return k;
}

/** The boss's phase (m.phase, kept by monsterai.ts bossTick; from hp when missing). */
function phaseOf(m: Monster): number {
  return m.phase ?? phaseFor(m.hp / m.maxHp);
}

/** Forgets the boss's skill state (summons and rage come again): call when it heals to full. */
export function resetBossSkills(m: Monster): void {
  states.delete(m);
}

/** The boss is broken (action.ts staggerMonster): what it announced does not land. */
export function breakBossSkills(m: Monster): void {
  const st = states.get(m);
  if (!st || st.fly) return;
  st.zones = [];
  st.charge = null;
  st.castUntil = 0;
}

/** Speed and attack-rate multipliers of an enraged boss (1 for everything else). */
export function bossRage(m: Monster): { speed: number; rate: number } {
  const e = BOSS_SKILLS[m.kind]?.enrage;
  return e && states.get(m)?.enraged ? e : NO_RAGE;
}

/** The boss is enraged (MonsterState.enraged). */
export function isEnraged(m: Monster): boolean {
  return !!BOSS_SKILLS[m.kind]?.enrage && !!states.get(m)?.enraged;
}

/** Lands warned hits and runs a cast or a charge in progress. True = the boss is busy this tick (no other move). */
export function tickBossSkills(game: Game, m: Monster, players: Player[], dt: number): boolean {
  const sk = BOSS_SKILLS[m.kind];
  const st = states.get(m);
  if (!sk || !st) return false;
  const now = game.world.simTime;
  if (st.zones.length) {
    st.zones = st.zones.filter((z) => {
      if (now < z.at) return true;
      hitPlayersIn(game, m, players, z.x, z.y, z.r, z.dmg, `${m.kind} skill`, z.status, (p) => (!!z.gaze && facesAway(p, z.x, z.y)) || !!z.safe?.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= q.r));
      if (z.pool) {
        st.pools.push({ x: z.x, y: z.y, r: z.r, until: now + POOL_SEC, next: now, dps: (z.dmg / 1.5) * POOL_DPS });
        game.sendNear(z.x, z.y, { t: 'fx', kind: 'poison', x: round2(z.x), y: round2(z.y), r: z.r, dur: POOL_SEC });
      }
      if (z.lava) {
        const sts = z.lava.status;
        st.pools.push({ x: z.x, y: z.y, r: z.r, until: now + z.lava.dur, next: now + POOL_TICK, dps: sts.power, status: sts.id, statusDur: sts.dur });
        game.sendNear(z.x, z.y, { t: 'fx', kind: 'zone', x: round2(z.x), y: round2(z.y), r: z.r, dur: z.lava.dur, skin: sts.id === 'burn' ? 'fire' : 'poison' });
      }
      return false;
    });
  }
  if (st.pools.length) {
    st.pools = st.pools.filter((pl) => {
      if (now >= pl.until) return false;
      if (now >= pl.next) {
        pl.next = now + POOL_TICK;
        for (const p of players) {
          if (p.dead || p.dungeon || Math.hypot(p.x - pl.x, p.y - pl.y) > pl.r) continue;
          applyStatus(game, { kind: 'player', p }, pl.status ?? 'poison', pl.statusDur ?? POOL_POISON_SEC, pl.dps, m.id);
        }
      }
      return true;
    });
  }
  if (st.chase && now >= st.chase.next) {
    const c = st.chase;
    const t = game.players.get(c.key);
    if (!t || t.dead || t.dungeon) st.chase = null;
    else {
      st.zones.push({ x: t.x, y: t.y, r: c.spec.r, at: now + c.spec.delay, dmg: c.dmg, status: c.status });
      telegraph(game, t.x, t.y, c.spec.r, c.spec.delay);
      c.next = now + CHASE_STEP_SEC;
      if (--c.left <= 0) st.chase = null;
    }
  }
  if (st.whirl) {
    if (now >= st.whirl.until) st.whirl = null;
    else {
      const w = st.whirl.spec;
      for (const p of players) {
        if (p.dead || p.dungeon || untouchable(p) || Math.hypot(p.x - m.x, p.y - m.y) > w.range) continue;
        drag(game, p, m.x, m.y, (w.spread ?? 2) * dt);
      }
    }
  }
  if (st.fly) {
    // In the air: cannot be hit, drifts after its target, then dives on its spot.
    const f = st.fly;
    const t = game.players.get(f.targetKey);
    if (now < f.until && t && !t.dead && !t.dungeon) {
      game.mobs.moveTo(m, t.x, t.y, MONSTERS[m.kind].speed * 1.3 * dt);
      if (f.until - now <= f.spec.delay && !st.zones.some((z) => z.at === f.until)) {
        st.zones.push({ x: t.x, y: t.y, r: f.spec.r, at: f.until, dmg: MONSTERS[m.kind].damage * m.dmgMult * f.spec.mult });
        telegraph(game, t.x, t.y, f.spec.r, f.until - now);
      }
      return true;
    }
    // Lands where the dive was marked (or where it is).
    const z = st.zones.find((q) => q.at === f.until);
    if (z) {
      m.x = z.x;
      m.y = z.y;
    }
    st.fly = null;
    m.untargetable = false;
    m.hidden = false;
    st.castUntil = now + CHARGE_RECOVER;
    say(game, m, '💥');
    return true;
  }
  const c = st.charge;
  if (c && sk.charge) {
    if (now < c.start) return true; // winding up
    const d = Math.hypot(c.x - m.x, c.y - m.y);
    // Arrived, out of time, or no longer getting closer (something in the way): the charge lands where it is.
    if (d > 0.35 && now < c.until && (!c.dashing || d < c.lastD - 0.05)) {
      c.dashing = true;
      c.lastD = d;
      game.mobs.moveTo(m, c.x, c.y, sk.charge.speed * dt * monsterMoveMult(m, now));
      return true;
    }
    st.charge = null;
    st.castUntil = now + CHARGE_RECOVER;
    hitPlayersIn(game, m, players, m.x, m.y, c.r, c.dmg, `${m.kind} charge`);
    say(game, m, '💥');
    return true;
  }
  return now < st.castUntil;
}

/**
 * The boss fights `target` (center distance `dist`) this tick: summons and rage at their HP thresholds, then maybe a
 * new skill. True = it started a cast (it stands or dashes; the caller does not move or attack this tick).
 */
export function startBossSkill(game: Game, m: Monster, target: Player, dist: number): boolean {
  const sk = BOSS_SKILLS[m.kind];
  if (!sk) return false;
  const now = game.world.simTime;
  const st = stateOf(m, sk, now);
  if (now - st.lastFight > FIGHT_GAP) freshTimers(st, sk, now);
  st.lastFight = now;
  const def = MONSTERS[m.kind];
  const hit = def.damage * m.dmgMult;
  const frac = m.hp / m.maxHp;
  const phase = phaseOf(m);
  const rules = BOSS_PHASES[m.kind];
  const summonAt = rules ? rules.summonAt : sk.summon?.at ?? [];

  if (sk.summon) {
    while (st.summoned < summonAt.length && frac <= summonAt[st.summoned]) {
      st.summoned++;
      const n = game.mobs.spawnAround(sk.summon.kind, m.x, m.y, sk.summon.count, 2, 4, {
        noBurn: true,
        minionOf: m.id,
        level: m.baseLv,
        onSpawn: (z) => game.sendNear(z.x, z.y, { t: 'fx', kind: 'summon', x: round2(z.x), y: round2(z.y) }),
      });
      say(game, m, '📯 Gọi quân!');
      log(`${def.name} summoned ${n} ${sk.summon.kind}`);
    }
  }
  if (sk.enrage && !st.enraged && (rules ? phase >= 3 : frac <= sk.enrage.below)) {
    st.enraged = true;
    say(game, m, '😡 Cuồng nộ!');
  }
  const rate = st.enraged && sk.enrage ? sk.enrage.rate : 1;

  const slam = sk.slam;
  if (slam && phase >= (rules?.slamFrom ?? 1) && now >= st.nextSlam) {
    const big = rules && phase >= 3 ? rules.bigSlam : 1;
    const radius = slam.radius * big;
    if (dist <= radius + 0.5) {
      st.nextSlam = now + slam.every / rate;
      st.zones.push({ x: m.x, y: m.y, r: radius, at: now + slam.delay, dmg: hit * slam.mult, pool: !!rules?.poisonPool && phase >= 3 });
      st.castUntil = now + slam.delay;
      telegraph(game, m.x, m.y, radius, slam.delay);
      say(game, m, '⚠ Đập đất!');
      return true;
    }
  }
  const charge = sk.charge;
  if (charge && now >= st.nextCharge && dist >= charge.minDist && dist <= charge.maxDist) {
    st.nextCharge = now + charge.every / rate;
    const travel = dist / charge.speed;
    st.charge = {
      x: target.x,
      y: target.y,
      start: now + charge.delay,
      until: now + charge.delay + travel + 0.6,
      dashing: false,
      lastD: Infinity,
      dmg: hit * charge.mult,
      r: charge.radius,
    };
    m.a = Math.atan2(target.y - m.y, target.x - m.x);
    telegraph(game, target.x, target.y, charge.radius, charge.delay + travel);
    say(game, m, '⚡ Lao tới!');
    return true;
  }
  const thr = sk.throw;
  if (thr && phase >= (rules?.throwFrom ?? 1) && now >= st.nextThrow && dist >= thr.minDist && dist <= thr.maxDist) {
    st.nextThrow = now + thr.every / rate;
    // A volley (phase 2+ guardian): the first rock at the target, the others around it.
    const n = rules ? rules.volley : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = i === 0 ? 0 : VOLLEY_SPREAD;
      const x = target.x + Math.cos(a) * off;
      const y = target.y + Math.sin(a) * off;
      const delay = thr.delay + i * 0.25;
      st.zones.push({ x, y, r: thr.radius, at: now + delay, dmg: hit * thr.mult });
      telegraph(game, x, y, thr.radius, delay);
      // The rock flies for the whole warning and lands with it.
      game.sendNear(m.x, m.y, { t: 'fx', kind: 'rock', x: round2(m.x), y: round2(m.y), x2: round2(x), y2: round2(y), dur: round2(delay) });
    }
    // Throwing does not stop it.
  }
  return startSpecial(game, m, sk, st, target, dist, phase, rate, hit);
}

/** One of the boss's special skills (BossSkills.special), if one is ready. True = it casts now. */
function startSpecial(game: Game, m: Monster, sk: BossSkills, st: SkillState, target: Player, dist: number, phase: number, rate: number, hit: number): boolean {
  const list = sk.special;
  if (!list) return false;
  const now = game.world.simTime;
  for (let i = 0; i < list.length; i++) {
    const sp = list[i]!;
    if (phase < (sp.from ?? 1) || (sp.id !== 'phylactery' && now < (st.nextSpecial[i] ?? 0)) || dist > sp.range) continue;
    if (sp.id === 'phylactery') {
      if (st.phylDone) continue;
      st.phylDone = true;
      const kind = sp.kind ?? 'lair_totem';
      let made: Monster | null = null;
      game.mobs.spawnAround(kind, m.x, m.y, 1, 3, 5, { noBurn: true, noTier: true, minionOf: m.id, level: m.baseLv, onSpawn: (z) => (made = z) });
      const o = made as Monster | null;
      if (o) {
        o.name = 'Hộp hồn';
        st.phyl = o.id;
        st.phylTaken = sp.taken ?? 0.1;
        game.sendNear(o.x, o.y, { t: 'fx', kind: 'summon', x: round2(o.x), y: round2(o.y) });
        say(game, m, sp.name);
      }
      continue;
    }
    st.nextSpecial[i] = now + sp.every / rate;
    const status = sp.status ? specialStatus(sp.status, hit) : undefined;
    const dmg = hit * sp.mult;
    const push = (x: number, y: number, r: number, delay: number, lava?: Zone['lava']): void => {
      st.zones.push({ x, y, r, at: now + delay, dmg, status, lava });
      telegraph(game, x, y, r, delay);
    };
    const ang = Math.atan2(target.y - m.y, target.x - m.x);
    m.a = ang;
    switch (sp.id) {
      case 'breath': {
        // A cone: circles along the line, growing.
        const n = sp.n ?? 5;
        for (let k = 0; k < n; k++) {
          const d = 1 + ((sp.range - 1) * (k + 0.5)) / n;
          const r = sp.r * (0.7 + (0.8 * k) / Math.max(1, n - 1));
          push(m.x + Math.cos(ang) * d, m.y + Math.sin(ang) * d, r, sp.delay + k * 0.05);
        }
        st.castUntil = now + sp.delay + 0.3;
        break;
      }
      case 'heads': {
        const n = sp.n ?? 3;
        for (let k = 0; k < n; k++) {
          const a = ang + (k - (n - 1) / 2) * 0.55;
          const d = Math.min(sp.range - 0.5, Math.max(1.6, dist));
          push(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, sp.r, sp.delay + k * 0.2);
        }
        st.castUntil = now + sp.delay + 0.2 * n;
        break;
      }
      case 'nova':
        push(m.x, m.y, sp.r, sp.delay);
        st.castUntil = now + sp.delay;
        break;
      case 'rain':
      case 'lava': {
        const n = sp.n ?? 3;
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2;
          const off = k === 0 ? 0 : (sp.spread ?? 2) * (0.5 + Math.random() * 0.5);
          const lava = sp.id === 'lava' && sp.status ? { dur: sp.dur ?? 5, status: specialStatus(sp.status, hit) } : undefined;
          push(target.x + Math.cos(a) * off, target.y + Math.sin(a) * off, sp.r, sp.delay + k * 0.25, lava);
        }
        break; // casting from where it stands, it keeps fighting
      }
      case 'roots': {
        for (const p of game.worldPlayers()) {
          if (p.dead || Math.hypot(p.x - m.x, p.y - m.y) > sp.range) continue;
          push(p.x, p.y, sp.r, sp.delay);
          game.sendNear(p.x, p.y, { t: 'fx', kind: 'roots', x: round2(p.x), y: round2(p.y), r: sp.r, dur: sp.delay });
        }
        break;
      }
      case 'gaze':
        st.zones.push({ x: m.x, y: m.y, r: sp.r, at: now + sp.delay, dmg, status, gaze: true });
        telegraph(game, m.x, m.y, sp.r, sp.delay);
        st.castUntil = now + sp.delay;
        break;
      case 'chase':
        st.chase = { left: sp.n ?? 5, next: now, key: target.key, spec: sp, dmg, status };
        break;
      case 'whirl':
        push(m.x, m.y, sp.r, sp.delay);
        st.whirl = { until: now + (sp.dur ?? sp.delay), spec: sp };
        st.castUntil = now + sp.delay;
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'zone', x: round2(m.x), y: round2(m.y), r: sp.range, dur: sp.dur ?? sp.delay, skin: 'wind' });
        break;
      case 'sanctuary': {
        // The first light is always near the target, so everyone alone can reach one.
        const safe: NonNullable<Zone['safe']> = [];
        const sr = sp.spread ?? 1.6;
        for (let k = 0; k < (sp.n ?? 2); k++) {
          const a = Math.random() * Math.PI * 2;
          const from = k === 0 ? target : m;
          const off = k === 0 ? 2.5 + Math.random() * 1.5 : 4 + Math.random() * 4;
          const at = moveCircle(game.world, from.x, from.y, Math.cos(a) * off, Math.sin(a) * off, PLAYER_RADIUS, false);
          safe.push({ x: at.x, y: at.y, r: sr });
          game.sendNear(at.x, at.y, { t: 'fx', kind: 'zone', x: round2(at.x), y: round2(at.y), r: sr, dur: sp.delay, skin: 'holy' });
        }
        st.zones.push({ x: m.x, y: m.y, r: sp.r, at: now + sp.delay, dmg, status, safe });
        telegraph(game, m.x, m.y, sp.r, sp.delay);
        st.castUntil = now + sp.delay;
        break;
      }
      case 'shield':
        st.shieldUntil = now + (sp.dur ?? 5);
        st.shieldTaken = sp.taken ?? 0.25;
        game.sendNear(m.x, m.y, { t: 'fx', kind: 'shield', x: round2(m.x), y: round2(m.y), r: monsterRadiusOf(m) + 0.6, dur: sp.dur ?? 5 });
        break;
      case 'fly':
        st.fly = { until: now + (sp.dur ?? 3.5), spec: sp, targetKey: target.key };
        m.untargetable = true;
        m.hidden = true;
        break;
    }
    say(game, m, sp.name);
    log(`${MONSTERS[m.kind].name}: ${sp.id}`);
    return ['breath', 'heads', 'nova', 'fly', 'gaze', 'whirl', 'sanctuary'].includes(sp.id);
  }
  return false;
}

function monsterRadiusOf(m: Monster): number {
  return MONSTERS[m.kind].radius ?? 0.5;
}
