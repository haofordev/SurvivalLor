/**
 * What a skill does (SkillSpec, shared/class/types.ts): reads the fields of the character's version of the skill (skills.ts passes
 * barSkill) and nothing else; no skill or class id is ever tested. Rules for combined fields: the end of shared/class/TREE.md.
 *
 * - Everything after the first moment (flight, hits, pulses, traps) is a closure in game.projectiles and stops when the caster died, left or
 *   changed maps. Damage is worked out when it lands, with the weapon the skill was cast with.
 * - hits: the whole effect again every `gap` seconds; on one target it stops when that target died. zone: round(dur / every) pulses, the
 *   first at once; `follow` keeps it on the caster.
 * - trap: checks every TRAP_POLL_SEC; at most `max` of one skill at once, a new one replaces the oldest.
 * - Who gets what: heal, restore and cleanse go to everybody in the area of an aura or with `allies`, else to the caster; selfStatus and
 *   shield to everybody only for an aura or a point with `allies`; empower, leech and gain always to the caster. `minion: 'empower'` gives
 *   selfStatus to the troops instead.
 * - Stealth ends on casts that harm monsters; its bonus counts for every hit of the cast, but only for the first pulse of a zone.
 * - A shield grows with the points spent only when the skill neither hits nor heals (then the points go there).
 */
import {
  CLEANSE_IDS,
  COMBAT,
  EMPOWER_SEC,
  HITS_GAP_SEC,
  PLAYER_RADIUS,
  SKILL_POISE,
  STATUSES,
  atRank,
  circleBlocked,
  hasStatus,
  skillDamageType,
  skillLevelMult,
  tileBlocked,
  weaponDamageType,
  weaponStats,
  type DamageType,
  type FxKind,
  type OwnSkill,
  type Slot,
  type WeaponStats,
  type VfxSpec,
  elementOfFx,
  vfxOf,
} from '../../shared/index';
import { poiseHit } from './action';
import { isBossKind, knockbackHit, landHit, monstersOfPlayer, playerHit } from './combat';
import { wearWeapon } from './durability';
import type { Game, Session } from './game';
import { commandMinions, summonMinions } from './minions';
import { MAX_RADIUS, monsterRadius, type Monster } from './monsters';
import { zoneOf, type Player } from './players';
import { arrowFx, fireArrow } from './projectiles';
import { resourceEvent } from './resource';
import { addShield, applyStatus, breakStealth, cleanseStatus, dropMonsterStatus, hasStatusOf, healPlayer, selfPower, statusOnMonster, type CastCc } from './status';
import { round2 } from './util';

/** Half width of an arrow's path: a monster is hit if its circle comes this close. */
const ARROW_HALF_WIDTH = 0.25;
/** Half width of what a damaging dash hits. */
const DASH_HALF_WIDTH = 0.6;
const TRAP_POLL_SEC = 0.1;
/** Seconds between two jumps of a chain. */
const CHAIN_STEP_SEC = 0.08;

interface Cast {
  game: Game;
  s: Session;
  p: Player;
  d: OwnSkill;
  rank: number;
  slot: Slot | null;
  weapon: WeaponStats;
  type: DamageType;
  /** Map of the caster at the cast. */
  zone: string | undefined;
  /** Damage multiplier: table × level × points spent. */
  mult: number;
  /** Heal and restore multiplier: level × points spent. */
  boost: number;
  stealth: number;
  cc: CastCc;
  worn: boolean;
  healed: boolean;
  /** How it travels (shared/vfx.ts). */
  v: VfxSpec;
  /** Aim direction. */
  ux: number;
  uy: number;
}

export interface CastInput {
  aimX: number;
  aimY: number;
  /** The monster the player pointed at. */
  targetId?: string;
  /** The usable held slot. */
  slot: Slot | null;
  /** Damage and heal × this (points spent). */
  factor: number;
}

/** Runs the skill; a text = refused, nothing happened. */
export function runCast(game: Game, s: Session, p: Player, d: OwnSkill, rank: number, i: CastInput): string | null {
  const weapon = weaponStats(i.slot?.item ?? null);
  const boost = skillLevelMult(d, rank) * i.factor;
  const far = Math.hypot(i.aimX - p.x, i.aimY - p.y);
  const a = far > 1e-3 ? Math.atan2(i.aimY - p.y, i.aimX - p.x) : p.a;
  const c: Cast = {
    game,
    s,
    p,
    d,
    rank,
    weapon,
    boost,
    slot: i.slot,
    type: skillDamageType(d, weaponDamageType(weapon)),
    zone: zoneOf(p),
    mult: atRank(d.mult, rank) * boost,
    stealth: 0,
    cc: new Map(),
    worn: false,
    healed: false,
    v: vfxOf(d),
    ux: Math.cos(a),
    uy: Math.sin(a),
  };
  const harms = d.target !== 'self' && d.target !== 'minions' && (c.mult > 0 || !!d.status);
  let target: Monster | undefined;
  if (d.target === 'enemy') {
    target = pickTarget(c, i);
    if (!target) return 'Không có quái trong tầm';
  }
  if (d.target === 'self' && !usefulOnSelf(c)) return d.restore && d.heal ? 'Máu và thể lực đã đầy' : d.heal ? 'Máu đã đầy' : d.restore ? 'Thể lực đã đầy' : 'Chưa cần dùng lúc này';
  if (d.target === 'minions' && !commandMinions(game, p, d, rank, c.mult)) return 'Chưa có vật triệu hồi nào để ra lệnh';
  // Where the skill happens: the aim point (at most `range` away) or the caster.
  const reach = Math.min(d.range, far);
  const x = d.target === 'point' ? p.x + c.ux * reach : p.x;
  const y = d.target === 'point' ? p.y + c.uy * reach : p.y;
  if (d.summon) {
    const only = !harms && !d.heal && !d.shield && !d.selfStatus;
    if (summonMinions(game, p, d, rank, x, y) <= 0 && only) return 'Không gọi thêm được vật triệu hồi';
  }
  if (harms) c.stealth = breakStealth(game, p);
  if (target) p.a = Math.atan2(target.y - p.y, target.x - p.x);
  else if (d.target !== 'self' && d.target !== 'minions') p.a = a;

  switch (d.target) {
    case 'enemy':
      support(c, p.x, p.y, 0, true);
      flurry(c, () => shootAt(c, target!));
      break;
    case 'direction':
      support(c, p.x, p.y, 0, true);
      flurry(c, () => shootLine(c));
      break;
    case 'around':
    case 'aura':
      areaCast(c, x, y);
      break;
    case 'point':
      if (d.trap) setTrap(c, x, y);
      else if (d.needs === 'bow') {
        game.projectiles.add(arrowFx(game, p, x, y, arrowSpeed(c), 'arrow', { skin: d.fx }), () => {
          if (running(c)) areaCast(c, x, y);
        });
      } else if (d.radius) deliver(c, x, y);
      break;
    case 'dash':
      dash(c);
      break;
    case 'self':
    case 'minions':
      support(c, p.x, p.y, 0, true);
      break;
  }
  if (d.empower) p.empower = { id: d.id, mult: atRank(d.empower.mult, rank) * skillLevelMult(d, rank), rank, status: d.empower.status, until: game.world.simTime + EMPOWER_SEC };
  if (d.minion && d.target !== 'minions') commandMinions(game, p, d, rank, c.mult, target);
  return null;
}

// ---------------------------------------------------------------- helpers

/** fx kinds that carry the picture and size of the skill's effect. */
const TRAVELS = new Set<FxKind>(['sky', 'strike', 'erupt', 'spikes', 'beam']);
type FxData = { x: number; y: number; r?: number; dur?: number; x2?: number; y2?: number; a?: number; k?: number; to?: string; text?: string };
function fx(c: Cast, kind: FxKind, o: FxData): void {
  const data: FxData = { ...o };
  if (TRAVELS.has(kind) && c.v.size !== 1) data.k = c.v.size;
  for (const k of ['x', 'y', 'r', 'dur', 'x2', 'y2', 'a'] as const) {
    const v = data[k];
    if (v !== undefined) data[k] = round2(v);
  }
  c.game.sendNear(o.x, o.y, { t: 'fx', kind, ...data, ...(TRAVELS.has(kind) ? { v: c.v.shape } : {}), ...(c.d.fx ? { skin: c.d.fx } : {}) }, c.zone);
}

/** The caster is still there: alive, connected, on the same map. */
function running(c: Cast): boolean {
  return !c.p.dead && zoneOf(c.p) === c.zone && c.game.allPlayers().includes(c.p);
}

/** `n` times `gap` seconds apart, the first now. `fn` returns false to stop. */
function repeat(c: Cast, n: number, gap: number, fn: (i: number) => boolean | void): void {
  const step = (i: number): void => {
    if ((i > 0 && !running(c)) || fn(i) === false || i + 1 >= n) return;
    c.game.projectiles.add(gap, () => step(i + 1));
  };
  step(0);
}

function flurry(c: Cast, fn: (i: number) => boolean | void): void {
  repeat(c, Math.max(1, atRank(c.d.hits, c.rank)), c.d.gap ?? HITS_GAP_SEC, fn);
}

const alive = (c: Cast, m: Monster): boolean => m.hp > 0 && monstersOfPlayer(c.game, c.p).get(m.id) === m;

function monstersIn(c: Cast, x: number, y: number, r: number): Monster[] {
  return monstersOfPlayer(c.game, c.p).within(x, y, r + MAX_RADIUS).filter((m) => m.hp > 0 && Math.hypot(m.x - x, m.y - y) <= r + monsterRadius(m.kind));
}

/** Living players of the caster's map within `r` of (x, y). */
function playersIn(c: Cast, x: number, y: number, r: number): Player[] {
  return c.game.allPlayers().filter((q) => !q.dead && zoneOf(q) === c.zone && Math.hypot(q.x - x, q.y - y) <= r);
}

const rangeOf = (c: Cast): number => c.d.range + (c.type === 'ranged' ? c.p.power.rangeBonus : 0);
const arrowSpeed = (c: Cast): number => (c.type !== 'ranged' ? c.v.speed : c.weapon.ranged && !c.weapon.ranged.magic ? c.weapon.ranged.speed : COMBAT.arrowSpeed);
/** The look of a flying spell (arrows have none). */
const spellOf = (c: Cast): VfxSpec | undefined => (c.type === 'magic' ? c.v : undefined);
const shotKind = (c: Cast): 'arrow' | 'bolt' => (c.type === 'magic' ? 'bolt' : 'arrow');

// ---------------------------------------------------------------- harming monsters

/** The skill reaches `m`: damage, push from (x, y), statuses. `k` = falloff of a pierce or chain. */
function strike(c: Cast, m: Monster, k: number, x: number, y: number): void {
  const { game, p, d, rank } = c;
  let amount = 0;
  if (c.mult > 0) {
    let mult = c.mult * k * (1 + c.stealth);
    if (d.bossMult && isBossKind(m.kind)) mult *= d.bossMult;
    if (d.executeBelow && m.hp < m.maxHp * d.executeBelow) mult *= d.executeMult ?? 1;
    const versus = d.versus && hasStatusOf(m, d.versus.status, game.world.simTime) ? d.versus : null;
    if (versus) mult *= versus.mult;
    const hit = playerHit(game, p, mult, undefined, { type: c.type, target: m, magicBase: c.type === 'magic', ignoreArmor: d.ignoreArmor, skill: true, slot: c.slot, element: d.fx ? elementOfFx(d.fx) : undefined });
    if (versus?.consume) dropMonsterStatus(m, versus.status);
    amount = hit.amount;
    poiseHit(game, p, m, SKILL_POISE * mult);
    landHit(game, p, m, hit, { skill: true, melee: c.type === 'melee', leech: atRank(d.leech, rank) });
    // A weapon skill wears the weapon once per cast.
    if (!c.worn && c.slot && (c.type !== 'magic' || c.weapon.ranged?.magic)) {
      c.worn = true;
      wearWeapon(game, p, c.slot);
    }
  }
  if (d.push) knockbackHit(game, m, x, y, d.push, p.a);
  else if (c.type === 'melee' && c.mult > 0 && c.weapon.knockback) knockbackHit(game, m, p.x, p.y, c.weapon.knockback, p.a);
  if (d.status) for (const st of [d.status, ...(d.extraStatus ?? [])]) statusOnMonster(game, p, st, rank, m, amount, c.cc);
}

/** The first target is hit, then the damage jumps on (SkillSpec.chain). */
function strikeChain(c: Cast, first: Monster): void {
  strike(c, first, 1, c.p.x, c.p.y);
  const ch = c.d.chain;
  if (!ch) return;
  const seen = new Set([first]);
  let from = first;
  repeat(c, atRank(ch.n, c.rank) + 1, CHAIN_STEP_SEC, (i) => {
    if (i === 0) return;
    let next: Monster | undefined;
    let best = ch.range;
    for (const m of monstersIn(c, from.x, from.y, ch.range)) {
      const dist = Math.hypot(m.x - from.x, m.y - from.y) - monsterRadius(m.kind);
      if (seen.has(m) || m.hidden || dist > best) continue;
      best = dist;
      next = m;
    }
    if (!next) return false;
    fx(c, 'chain', { x: from.x, y: from.y, x2: next.x, y2: next.y, dur: 0.2 });
    seen.add(next);
    strike(c, next, ch.falloff ** i, c.p.x, c.p.y);
    from = next;
  });
}

function pickTarget(c: Cast, i: CastInput): Monster | undefined {
  const reach = c.d.range <= 0 ? c.weapon.range : rangeOf(c);
  const near = monstersIn(c, c.p.x, c.p.y, reach).filter((m) => !m.hidden);
  const aim = (m: Monster): number => Math.hypot(m.x - i.aimX, m.y - i.aimY);
  return near.find((m) => m.id === i.targetId) ?? near.sort((a, b) => aim(a) - aim(b))[0];
}

/** One hit of an `enemy` skill: in weapon reach at once, else a shot. False = the target is gone. */
function shootAt(c: Cast, m: Monster): boolean {
  if (!alive(c, m)) return false;
  const { game, p, d } = c;
  p.lastCombatSim = game.world.simTime;
  if (d.range <= 0 || !(c.mult > 0)) {
    if (c.mult > 0) fx(c, 'slash', { x: p.x, y: p.y, a: Math.atan2(m.y - p.y, m.x - p.x), r: c.weapon.range });
    else fx(c, 'text', { x: m.x, y: m.y - 1, text: d.icon });
    strikeChain(c, m);
    return true;
  }
  if (c.v.motion === 'arc' || c.v.motion === 'strike') {
    // From above, or a jump straight from the hand: on the monster itself, a moment later.
    if (c.v.motion === 'arc') fx(c, 'chain', { x: p.x, y: p.y, x2: m.x, y2: m.y });
    else fx(c, 'strike', { x: m.x, y: m.y, r: 0.9, dur: c.v.delay, to: m.id });
    game.projectiles.add(c.v.delay, () => {
      if (running(c) && alive(c, m)) strikeChain(c, m);
    });
    return true;
  }
  fireArrow(game, p, m, { speed: arrowSpeed(c), range: rangeOf(c), kind: shotKind(c), skin: d.fx, vfx: spellOf(c) }, () => strikeChain(c, m));
  return true;
}

/** Monsters along the ray from (x, y), nearest first, with their distance. */
function alongRay(c: Cast, x: number, y: number, ux: number, uy: number, range: number, half: number): { m: Monster; t: number }[] {
  const hits: { m: Monster; t: number }[] = [];
  for (const m of monstersOfPlayer(c.game, c.p).within(x, y, range + half + 2 * MAX_RADIUS)) {
    if (m.hp <= 0 || m.hidden) continue;
    const vx = m.x - x;
    const vy = m.y - y;
    const r = monsterRadius(m.kind);
    const t = vx * ux + vy * uy;
    if (t < -r || t > range + r) continue;
    if (Math.abs(vx * uy - vy * ux) <= r + half) hits.push({ m, t: Math.max(0, t) });
  }
  return hits.sort((a, b) => a.t - b.t);
}

/** One volley of a `direction` skill: a piercing line, or arrows fanned over spreadDeg that each stop at the first monster. */
function shootLine(c: Cast): void {
  const { game, p, d } = c;
  const range = rangeOf(c);
  const shot = { speed: arrowSpeed(c), range, kind: shotKind(c), skin: d.fx, vfx: spellOf(c) };
  if (d.pierce) {
    const max = atRank(d.pierce, c.rank);
    const hits = alongRay(c, p.x, p.y, c.ux, c.uy, range, ARROW_HALF_WIDTH).slice(0, max);
    const end = hits.length >= max ? hits[hits.length - 1].t : range;
    const to = { x: p.x, y: p.y, x2: p.x + c.ux * end, y2: p.y + c.uy * end };
    if (c.v.motion === 'beam') {
      fx(c, 'beam', { ...to, r: ARROW_HALF_WIDTH });
      hits.forEach((h, i) => strike(c, h.m, (d.pierceFalloff ?? 1) ** i, p.x, p.y));
      return;
    }
    if (c.v.motion === 'spikes') fx(c, 'spikes', { ...to, r: 0.4, dur: end / shot.speed });
    else arrowFx(game, p, to.x2, to.y2, shot.speed, shot.kind, shot);
    hits.forEach((h, i) => fireArrow(game, p, h.m, { ...shot, fx: false }, () => strike(c, h.m, (d.pierceFalloff ?? 1) ** i, p.x, p.y)));
    return;
  }
  const n = Math.max(1, atRank(d.arrows, c.rank));
  const aim = Math.atan2(c.uy, c.ux);
  for (let i = 0; i < n; i++) {
    const a = aim + (n === 1 ? 0 : ((i / (n - 1) - 0.5) * (d.spreadDeg ?? 0) * Math.PI) / 180);
    const first = alongRay(c, p.x, p.y, Math.cos(a), Math.sin(a), range, ARROW_HALF_WIDTH)[0]?.m;
    if (first) fireArrow(game, p, first, shot, () => strikeChain(c, first));
    else arrowFx(game, p, p.x + Math.cos(a) * range, p.y + Math.sin(a) * range, shot.speed, shot.kind, shot);
  }
}

// ---------------------------------------------------------------- areas

/** A spell on the ground at (x, y) gets there the way its effect does (shared/vfx.ts); nothing is hurt before that. */
function deliver(c: Cast, x: number, y: number): void {
  const { game, p, d } = c;
  const { motion, delay } = c.v;
  if (motion === 'bolt' || motion === 'lob') {
    game.projectiles.add(arrowFx(game, p, x, y, c.v.speed, 'bolt', { skin: d.fx, vfx: c.v }), () => {
      if (running(c)) areaCast(c, x, y);
    });
    return;
  }
  if (motion !== 'sky' && motion !== 'strike' && motion !== 'erupt') return areaCast(c, x, y);
  const r = atRank(d.radius, c.rank);
  const after: FxKind | null = d.push && d.push < 0 ? 'pull' : d.status?.id === 'root' ? 'roots' : null;
  flurry(c, (i) => {
    fx(c, motion, { x, y, r, dur: delay });
    game.projectiles.add(delay, () => {
      if (!running(c)) return;
      if (after) fx(c, after, { x, y, r, ...(after === 'roots' ? { dur: atRank(d.status!.dur, c.rank) } : {}) });
      pulse(c, x, y, r, i === 0);
    });
  });
}

/** An area skill at (x, y): once, `hits` times, or as a lasting zone. */
function areaCast(c: Cast, x: number, y: number): void {
  const { p, d, rank } = c;
  const r = atRank(d.radius, rank);
  const z = d.zone;
  if (!z) {
    const kind: FxKind = d.push && d.push < 0 ? 'pull' : d.status?.id === 'root' ? 'roots' : c.mult > 0 ? 'burst' : d.heal ? 'heal_area' : 'aura';
    flurry(c, (i) => {
      // Around the caster it moves along; at the aim point it stays.
      const [cx, cy] = d.target === 'point' ? [x, y] : [p.x, p.y];
      fx(c, kind, { x: cx, y: cy, r, ...(kind === 'roots' ? { dur: atRank(d.status!.dur, rank) } : {}) });
      pulse(c, cx, cy, r, i === 0);
    });
    return;
  }
  const dur = atRank(z.dur, rank);
  if (!z.follow) fx(c, 'zone', { x, y, r, dur });
  repeat(c, Math.max(1, Math.round(dur / z.every)), z.every, (i) => {
    const [cx, cy] = z.follow ? [p.x, p.y] : [x, y];
    if (z.follow) fx(c, 'zone', { x: cx, y: cy, r, dur: z.every });
    pulse(c, cx, cy, r, i === 0);
    c.stealth = 0;
  });
}

function pulse(c: Cast, x: number, y: number, r: number, first: boolean): void {
  if (c.mult > 0 || c.d.status) for (const m of monstersIn(c, x, y, r)) if (alive(c, m)) strike(c, m, 1, x, y);
  support(c, x, y, r, first);
}

/** The helping half of a skill ("who gets what" at the top). `first`: shields and the caster's own status come only once. */
function support(c: Cast, x: number, y: number, r: number, first: boolean): void {
  const { game, p, d, rank } = c;
  const near = d.target === 'aura' || d.allies ? playersIn(c, x, y, r) : [p];
  const wide = d.target === 'aura' || (d.target === 'point' && !!d.allies);
  // On a command to the troops `heal` is theirs (minions.ts).
  if (d.target !== 'minions') {
    for (const q of near) {
      if (d.cleanse && cleanseStatus(q, CLEANSE_IDS) > 0) fx(c, 'text', { x: q.x, y: q.y - 0.8, text: `${d.icon} Đã thanh tẩy` });
      if (d.restore) restore(c, q);
      if (d.heal && healPlayer(game, p, q, atRank(d.heal, rank) * c.boost * q.eff.maxHp) > 0 && !c.healed) {
        c.healed = true;
        resourceEvent(game, p, 'heal'); // once per cast, however many it reached
      }
    }
  }
  const st = d.minion === 'empower' ? undefined : d.selfStatus;
  if (st && (wide || first)) {
    // A spirit hits with the skill's damage; heal over time grows with the skill level and the caster's healing.
    const hot = STATUSES[st.id].kind === 'hot' ? skillLevelMult(d, rank) * p.power.healMult : 1;
    for (const q of wide ? near : [p]) {
      if (st.id === 'spirit') q.spiritSkill = d.id;
      applyStatus(game, { kind: 'player', p: q }, st.id, atRank(st.dur, rank), st.id === 'spirit' ? c.mult : selfPower(q, st.id, atRank(st.power, rank)) * hot, p.key);
    }
  }
  if (d.shield && first) {
    const k = d.mult?.length || d.heal ? skillLevelMult(d, rank) : c.boost;
    if (wide && near.some((q) => q !== p)) game.party.noteSupport(p.key);
    for (const q of wide ? near : [p]) addShield(game, q, atRank(d.shield.frac, rank) * k * q.eff.maxHp, d.shield.sec, d.fx);
  }
}

function restore(c: Cast, q: Player): void {
  const gain = Math.min(q.eff.maxStamina - q.stamina, q.eff.maxStamina * atRank(c.d.restore, c.rank) * c.boost);
  if (gain < 0.5) return;
  q.stamina += gain;
  const s = c.game.sessionOf(q.key);
  if (s) c.game.send(s, { t: 'fx', kind: 'text', x: round2(q.x), y: round2(q.y), text: `${c.d.icon} +${Math.round(gain)} thể lực` });
}

/** A `self` skill would change something (a plain heal or restore at full is refused). */
function usefulOnSelf(c: Cast): boolean {
  const { p, d } = c;
  if (d.selfStatus || d.shield || d.gain || d.summon || d.empower) return true;
  const now = c.game.world.simTime;
  return (
    (!!d.heal && p.eff.maxHp - p.hp >= 0.5) ||
    (!!d.restore && p.eff.maxStamina - p.stamina >= 0.5) ||
    (!!d.cleanse && CLEANSE_IDS.some((id) => hasStatus(p.status, id, now)))
  );
}

// ---------------------------------------------------------------- traps

interface Trap {
  gone: boolean;
}
const traps = new WeakMap<Player, Map<string, Trap[]>>();

function setTrap(c: Cast, x: number, y: number): void {
  const t = c.d.trap!;
  const r = atRank(c.d.radius, c.rank);
  let mine = traps.get(c.p);
  if (!mine) traps.set(c.p, (mine = new Map()));
  const list = (mine.get(c.d.id) ?? []).filter((o) => !o.gone);
  while (list.length >= (t.max ?? 1)) list.shift()!.gone = true;
  const trap: Trap = { gone: false };
  list.push(trap);
  mine.set(c.d.id, list);
  fx(c, 'trap', { x, y, r, dur: t.sec });
  const until = c.game.world.simTime + t.sec;
  const poll = (): void => {
    if (trap.gone) return;
    if (!running(c) || c.game.world.simTime > until) {
      trap.gone = true;
      return;
    }
    if (!monstersIn(c, x, y, r).some((m) => !m.hidden)) {
      c.game.projectiles.add(TRAP_POLL_SEC, poll);
      return;
    }
    trap.gone = true;
    fx(c, 'burst', { x, y, r });
    pulse(c, x, y, r, true);
  };
  c.game.projectiles.add(TRAP_POLL_SEC, poll);
}

// ---------------------------------------------------------------- dash

/** Moves `p` up to `dist` tiles along (ux, uy) in small steps, stopping before anything solid. Returns the distance moved. */
export function dashPlayer(game: Game, p: Player, ux: number, uy: number, dist: number): number {
  const map = game.mapOf(p);
  const step = 0.1;
  let moved = 0;
  let x = p.x;
  let y = p.y;
  while (moved + step <= dist + 1e-6) {
    const nx = x + ux * step;
    const ny = y + uy * step;
    if (nx <= 0 || ny <= 0 || nx >= map.w || ny >= map.h) break;
    if (tileBlocked(map, Math.floor(nx), Math.floor(ny), false) || circleBlocked(map, nx, ny, PLAYER_RADIUS, false)) break;
    x = nx;
    y = ny;
    moved += step;
  }
  p.x = x;
  p.y = y;
  p.lastPosAt = performance.now();
  if (moved > 0) p.movedSim = game.world.simTime;
  return moved;
}

/** Moves the caster, then hits everything crossed. */
function dash(c: Cast): void {
  const { game, p, d } = c;
  const x = p.x;
  const y = p.y;
  const moved = dashPlayer(game, p, c.ux, c.uy, atRank(d.dash, c.rank));
  fx(c, 'dash', { x, y, x2: p.x, y2: p.y, dur: 0.25 });
  game.send(c.s, { t: 'correct', x: p.x, y: p.y });
  if (c.mult > 0 || d.status) {
    const crossed = alongRay(c, x, y, c.ux, c.uy, moved, DASH_HALF_WIDTH).map((h) => h.m);
    flurry(c, () => {
      for (const m of crossed) if (alive(c, m)) strike(c, m, 1, x, y);
    });
  }
  support(c, p.x, p.y, 0, true);
}
