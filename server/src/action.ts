/**
 * Action combat on the server (rules, numbers and the transition table: shared/action.ts). One Rt per player (runtime only, WeakMap):
 * the running action, the swing in progress, the guard, the dodge chain. The clock is world time (simTime).
 *
 * - Messages: attack, charge, dodge, guard, gather (gather.ts). What canStart refuses is dropped without a toast.
 * - tick(): resolves swings during their active window (each monster once), releases shots, flies the shots, ends states.
 * - defend(): called by combat.ts monsterHitsPlayer for every monster hit: dodge, parry, block, ward, shared ward.
 * - Poise and stagger of monsters: poiseHit, staggerMonster (Monster.poise / stagUntil; status.ts monsterDisabled reads stagUntil).
 * - A map change, death or a new item in the hand drops the swing: nothing lands later.
 * - ACTION_TOLERANCE_SEC early is accepted, but the action then starts when the last one ends: no faster than the weapon allows.
 */
import { submerged } from './breath';
import {
  UNDERWATER_RANGE,
  ACTION_TOLERANCE_SEC,
  AIM,
  AOE_FALLOFF,
  BUFFER_SEC,
  COMBAT_PERKS,
  COMBO_WINDOW_SEC,
  DODGE,
  ELEMENT_REACTIONS,
  GUARD,
  HEAVY_MOVE,
  HIT_STAMINA_COST,
  IDLE,
  ITEMS,
  MONSTERS,
  MOVESET,
  PARRY,
  POISE,
  REACH_SLACK,
  WEAK_POINT,
  canStart,
  countItem,
  dodgeCost,
  guardOf,
  hasStatus,
  itemLevelReq,
  removeItem,
  shotBlocked,
  slotBlock,
  weaponStats,
  wornActive,
  type ActionKind,
  type ActionState,
  type ActView,
  type AttackMove,
  type CombatPerk,
  type Element,
  type GuardDef,
  type HitShape,
  type SelfAct,
  type Slot,
  type WeaponStats,
} from '../../shared/index';
import { breakBossSkills } from './bossSkills';
import { damageMonster, isBossKind, knockbackHit, landHit, monstersOfPlayer, playerHit, type PlayerHitResult } from './combat';
import { wearWeapon } from './durability';
import type { Game, Session } from './game';
import { MAX_RADIUS, monsterRadius, type Monster } from './monsters';
import { attackCooldownMult, usableHeld, zoneOf, type Player } from './players';
import { arrowFx, endShot, nextShotId } from './projectiles';
import { resourceEvent } from './resource';
import { dropMonsterStatus, hasStatusOf, healPlayer, statusOnMonster, takeOpener, type Opener } from './status';
import { afterAttack, afterHit, isBackstab, noteHeld, shotSkin } from './weaponTraits';
import { trialAdd } from './trial';
import { isNum, round2 as r2 } from './util';

type Msg = Record<string, unknown>;

/** Slack of the charge clock (the `charge` message and the attack travel separately). */
const CHARGE_TOLERANCE_SEC = 0.12;
/** A charge this close to full counts as full. */
export const FULL_CHARGE = 0.95;
/** Half width of a normal shot. */
const SHOT_HALF_WIDTH = 0.25;
/** Extra tiles handlePos allows for a dodge on top of its distance, and how long after it. */
const DODGE_SLACK = 0.35;
const DODGE_GRACE_SEC = 0.4;
const REACTION_EVERY_SEC = 1;

interface Swing {
  weapon: WeaponStats;
  slot: Slot | null;
  move: AttackMove;
  mult: number;
  /** Every monster takes the full hit (combo finisher, full charge, thrust). */
  full: boolean;
  reach: number;
  a: number;
  zone: string | undefined;
  hit: Set<Monster>;
  push: number;
  pierce: number;
  aim: boolean;
  opener?: Opener;
  released: boolean;
}

interface Rt {
  st: ActionState;
  /** Bumped by every new action (ActView.n). */
  n: number;
  swing: Swing | null;
  /** The weapon may attack again (a cast or a dodge does not shorten this). */
  readyAt: number;
  /** Next move of the sequence and until when it goes on. */
  next: number;
  comboUntil: number;
  chargeAt: number;
  guard: GuardDef | null;
  guardAt: number;
  guardUsed: boolean;
  parryFrom: number;
  aiming: boolean;
  riposteUntil: number;
  dodgeAt: number;
  dodges: number;
  dodgeCost: number;
  perfect: boolean;
  /** Tiles the client may still move on top of walking, until. */
  extra: number;
  extraUntil: number;
  /** afterDodge perk: until. */
  afterDodge: number;
  guardHealAt: number;
  zone: string | undefined;
  /** gather: the tool shown to the others. */
  tool?: ActView['i'];
}

const states = new WeakMap<Player, Rt>();
export function rtOf(p: Player): Rt {
  let rt = states.get(p);
  if (!rt) {
    rt = {
      st: { ...IDLE }, n: 0, swing: null, readyAt: -1e9, next: 0, comboUntil: -1e9, chargeAt: 0, guard: null, guardAt: -1e9, guardUsed: false, parryFrom: -1e9,
      aiming: false, riposteUntil: -1e9, dodgeAt: -1e9, dodges: 0, dodgeCost: 0, perfect: false, extra: 0, extraUntil: -1e9, afterDodge: -1e9, guardHealAt: -1e9, zone: zoneOf(p),
    };
    states.set(p, rt);
  }
  return rt;
}

/** Back to idle with nothing pending: death, respawn, another map, leaving the game (and tests). */
export function resetAction(p: Player): void {
  const n = states.get(p)?.n ?? 0;
  states.delete(p);
  rtOf(p).n = n;
}

export function perkOf(p: Player): CombatPerk | undefined {
  return COMBAT_PERKS[p.line[0] as keyof typeof COMBAT_PERKS];
}

const angleDiff = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Starts `kind` now (or when the last action ends, within the tolerance). False = not allowed. */
function begin(game: Game, p: Player, kind: ActionKind, times: (start: number) => Partial<ActionState>, from = -1e9): boolean {
  const rt = rtOf(p);
  const now = game.world.simTime;
  if (p.dead) return false;
  if (!canStart(rt.st, kind, now + ACTION_TOLERANCE_SEC) || now + ACTION_TOLERANCE_SEC < from) return false;
  const waits = canStart(rt.st, kind, now) ? now : rt.st.kind === 'attack' && kind === 'cast' ? rt.st.hitEnd : rt.st.end;
  const start = Math.max(now, Math.min(waits, now + ACTION_TOLERANCE_SEC), from);
  rt.swing = null; // a cancelled swing never lands
  rt.st = { kind, start, hitAt: start, hitEnd: start, end: start, ...times(start) };
  rt.n++;
  return true;
}

// ---------------------------------------------------------------- attack

export function handleCharge(game: Game, p: Player, m: Msg): void {
  const rt = rtOf(p);
  if (m.on !== true) {
    if (rt.st.kind === 'charge') rt.st = { ...IDLE };
    return;
  }
  if (rt.st.kind === 'charge') return;
  const now = game.world.simTime;
  // Holding on from the last attack: the charge starts when the weapon is ready again.
  const at = Math.max(now, rt.readyAt);
  if (at > now + BUFFER_SEC || !begin(game, p, 'charge', () => ({ end: Infinity }), at > now ? now : -1e9)) return;
  rt.chargeAt = at;
}

export function handleAttack(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isNum(m.a)) return;
  const now = game.world.simTime;
  const rt = rtOf(p);
  if (noteHeld(p)) rt.next = 0;
  const slot = usableHeld(p);
  const weapon = weaponStats(slot?.item ?? null);
  const set = MOVESET[weapon.cat ?? (slot && ITEMS[slot.item].damage ? 'tool' : 'fist')];
  const perk = perkOf(p);
  const k = attackCooldownMult(p, now);
  const held = rt.st.kind === 'charge' ? now - rt.chargeAt + CHARGE_TOLERANCE_SEC : 0;
  const chargeSec = (sec: number): number => sec * (perk?.chargeMult ?? 1);
  if (m.heavy && (!set.heavy || held < chargeSec(set.heavy.sec))) m = { ...m, heavy: undefined };
  const heavy = m.heavy ? set.heavy : undefined;
  if (now + ACTION_TOLERANCE_SEC < rt.readyAt || !canStart(rt.st, 'attack', now + ACTION_TOLERANCE_SEC)) return;
  unusableToast(game, s, p);
  const ammo = weapon.ranged?.ammo;
  if (ammo && countItem(p.inv, ammo) <= 0) {
    refuseToast(game, s, p, `Hết ${ITEMS[ammo].name.toLowerCase()}: làm thêm ở Bàn chế tạo hoặc Xưởng mộc`);
    rt.st = { ...IDLE };
    return;
  }
  if (!paySwing(game, s, p, weapon.stamina * (heavy?.stamina ?? 1))) return;

  const idx = now <= rt.comboUntil ? rt.next % set.moves.length : 0;
  const move = heavy ?? set.moves[idx];
  const t = weapon.trait;
  let mult = move.mult;
  let shape = move.shape;
  let full = t?.kind === 'thrust';
  let pierce = 0;
  if (t?.kind === 'combo' && !heavy && (idx + 1) % t.every === 0) {
    mult *= t.mult;
    full = true;
    shape = { kind: 'arc', deg: Math.max(t.arc, shape?.kind === 'arc' ? shape.deg : 0) };
  } else if (t?.kind === 'charge') {
    const c = Math.min(isNum(m.charge) ? Math.max(0, m.charge) : 0, held / chargeSec(t.sec), 1);
    mult *= t.min + (t.max - t.min) * c;
    if (c >= FULL_CHARGE) {
      full = true;
      if (t.arc) shape = { kind: 'arc', deg: t.arc };
      pierce = t.pierce ?? 0;
    }
  }
  if (now < rt.riposteUntil) mult *= PARRY.riposteMult;
  if (perk?.afterDodge && now < rt.afterDodge) mult *= perk.afterDodge.mult;
  rt.riposteUntil = rt.afterDodge = -1e9;

  const cd = weapon.cooldown * k;
  const windup = move.windup * k;
  const active = move.active * k;
  const a = m.a as number;
  const ok = begin(game, p, 'attack', (start) => ({ hitAt: start + windup, hitEnd: start + windup + active, end: start + Math.max(cd, windup + active), move: heavy ? HEAVY_MOVE : idx, cancel: set.dodgeCancel, a }), rt.readyAt);
  if (!ok) return;
  if (ammo) removeItem(p.inv, ammo, 1);
  p.a = a;
  rt.readyAt = rt.st.end;
  rt.next = heavy ? 0 : idx + 1;
  rt.comboUntil = rt.st.end + COMBO_WINDOW_SEC;
  rt.zone = zoneOf(p);
  const aim = rt.aiming && !!weapon.ranged && !weapon.ranged.magic;
  const reach = weapon.ranged ? (weapon.ranged.range + (weapon.ranged.magic ? 0 : p.power.rangeBonus)) * (aim ? AIM.range : 1) * (!weapon.ranged.magic && submerged(p) ? UNDERWATER_RANGE : 1) : weapon.range;
  rt.swing = { weapon, slot, move: { ...move, shape }, mult, full, reach, a, zone: rt.zone, hit: new Set(), push: heavy?.push ?? 0, pierce, aim, released: false };
}

/** Stamina of one swing; false = too tired (toast). */
export function paySwing(game: Game, s: Session, p: Player, cost = HIT_STAMINA_COST): boolean {
  if (p.stamina < cost) {
    const now = performance.now();
    if (now - p.lastStaminaToastAt > 1500) {
      p.lastStaminaToastAt = now;
      game.toast(s, 'Hết thể lực', 'error');
    }
    return false;
  }
  p.stamina -= cost;
  p.lastHitSim = game.world.simTime;
  p.swing++;
  return true;
}

/** Error toast of a refused attack or gather, at most every 1.5 s (players hold the button). */
export function refuseToast(game: Game, s: Session, p: Player, text: string): void {
  const now = performance.now();
  if (now - p.lastHitToastAt <= 1500) return;
  p.lastHitToastAt = now;
  game.toast(s, text, 'error');
}

/** Attacking with a broken or too-high-level item (it hits like bare hands): says so. */
function unusableToast(game: Game, s: Session, p: Player): void {
  const slot = p.inv[p.sel];
  const why = slot && ITEMS[slot.item].damage ? slotBlock(slot, p.level) : null;
  if (!why) return;
  const d = ITEMS[slot!.item];
  refuseToast(game, s, p, why === 'broken' ? `${d.icon} ${d.name} đã hỏng, đánh như tay không: sửa trước đã` : `${d.icon} ${d.name} cần cấp ${itemLevelReq(slot!.item)}: chưa dùng được`);
}

/** `m` is inside `shape` of a swing of `reach` along `a` from (x, y). */
export function inShape(shape: HitShape, x: number, y: number, a: number, reach: number, m: Monster): boolean {
  const r = monsterRadius(m.kind);
  const dx = m.x - x;
  const dy = m.y - y;
  if (shape.kind === 'circle') return Math.hypot(dx - Math.cos(a) * shape.ahead, dy - Math.sin(a) * shape.ahead) <= shape.r + r + REACH_SLACK;
  const d = Math.hypot(dx, dy);
  if (d > reach + r + REACH_SLACK) return false;
  if (shape.kind === 'line') {
    const along = dx * Math.cos(a) + dy * Math.sin(a);
    return along >= -r && Math.abs(dx * Math.sin(a) - dy * Math.cos(a)) <= shape.width / 2 + r;
  }
  // The body counts, not only its centre; something standing on the player is always hit.
  return d <= r + 0.2 || angleDiff(Math.atan2(dy, dx), a) <= (shape.deg * Math.PI) / 360 + Math.asin(Math.min(1, r / d));
}

/** The melee hits of this tick. */
function resolveSwing(game: Game, p: Player, sw: Swing): void {
  const near: { m: Monster; d: number }[] = [];
  for (const m of monstersOfPlayer(game, p).within(p.x, p.y, 8)) {
    if (m.hp <= 0 || m.hidden || sw.hit.has(m) || Math.abs(m.x - p.x) > 5 || Math.abs(m.y - p.y) > 5) continue;
    if (inShape(sw.move.shape!, p.x, p.y, sw.a, sw.reach, m)) near.push({ m, d: Math.hypot(m.x - p.x, m.y - p.y) });
  }
  near.sort((x, y) => x.d - y.d);
  for (const { m } of near) {
    if (p.dead) return;
    const first = !sw.hit.size;
    sw.hit.add(m);
    strike(game, p, sw, m, first ? 1 : sw.full ? 1 : AOE_FALLOFF, first, true);
  }
}

function strike(game: Game, p: Player, sw: Swing, m: Monster, k: number, first: boolean, melee: boolean, perp = Infinity, crit?: boolean): void {
  sw.opener ??= takeOpener(game, p);
  const t = sw.weapon.trait;
  const weak = sw.aim && perp <= WEAK_POINT.frac * monsterRadius(m.kind) ? (perkOf(p)?.weakMult ?? WEAK_POINT.mult) : 1;
  const mult = sw.mult * k * sw.opener.mult * weak * (t?.kind === 'backstab' && isBackstab(p, m) ? t.mult : 1);
  const hit = playerHit(game, p, 1, crit, { target: m, traitMult: mult, slot: sw.slot });
  if (weak > 1) game.sendNear(m.x, m.y, { t: 'fx', kind: 'weak', x: r2(m.x), y: r2(m.y) }, sw.zone);
  poiseHit(game, p, m, sw.move.poise * (first || sw.full ? 1 : AOE_FALLOFF));
  landHit(game, p, m, hit, { normal: true, melee });
  if (melee) knockbackHit(game, m, p.x, p.y, sw.weapon.knockback + sw.push, sw.a);
  if (sw.opener.status) statusOnMonster(game, p, sw.opener.status, sw.opener.rank, m, hit.amount);
  afterHit(game, p, t, m, hit.amount);
  if (first) {
    afterAttack(game, p, t, m);
    if (sw.slot) wearWeapon(game, p, sw.slot);
  }
}

// ---------------------------------------------------------------- shots

interface Shot {
  p: Player;
  sw: Swing;
  x: number;
  y: number;
  ux: number;
  uy: number;
  speed: number;
  left: number;
  /** Monsters it may still hit. */
  hits: number;
  id: number;
}
const shots = new WeakMap<Game, Shot[]>();

/** Free tiles of the ray before a map wall (at most `max`). */
function clearRay(game: Game, p: Player, x: number, y: number, ux: number, uy: number, max: number): number {
  const map = game.mapOf(p);
  for (let d = 0.2; d < max; d += 0.2) if (shotBlocked(map, Math.floor(x + ux * d), Math.floor(y + uy * d))) return d;
  return max;
}

function release(game: Game, p: Player, sw: Swing): void {
  sw.released = true;
  sw.opener = takeOpener(game, p);
  const r = sw.weapon.ranged!;
  const ux = Math.cos(sw.a);
  const uy = Math.sin(sw.a);
  const left = clearRay(game, p, p.x, p.y, ux, uy, sw.reach);
  const id = nextShotId();
  arrowFx(game, p, p.x + ux * left, p.y + uy * left, r.speed, r.magic ? 'bolt' : 'arrow', { skin: r.magic ? shotSkin(p, sw.weapon) : undefined, id });
  let list = shots.get(game);
  if (!list) shots.set(game, (list = []));
  list.push({ p, sw, x: p.x, y: p.y, ux, uy, speed: r.speed, left, hits: 1 + sw.pierce, id });
}

function flyShots(game: Game, dt: number): void {
  const list = shots.get(game);
  if (!list?.length) return;
  shots.set(game, list.filter((o) => fly(game, o, dt)));
}

/** One tick of a shot; false = it is over. */
function fly(game: Game, o: Shot, dt: number): boolean {
  const { p, sw } = o;
  if (p.dead || zoneOf(p) !== sw.zone) return false;
  const step = Math.min(o.left, o.speed * dt);
  const met: { m: Monster; t: number; perp: number }[] = [];
  for (const m of monstersOfPlayer(game, p).within(o.x, o.y, step + 4)) {
    if (m.hp <= 0 || m.hidden || sw.hit.has(m)) continue;
    const r = monsterRadius(m.kind);
    const vx = m.x - o.x;
    const vy = m.y - o.y;
    const t = vx * o.ux + vy * o.uy;
    const perp = Math.abs(vx * o.uy - vy * o.ux);
    if (t >= -r && t <= step + r && perp <= r + SHOT_HALF_WIDTH) met.push({ m, t, perp });
  }
  met.sort((a, b) => a.t - b.t);
  for (const { m, perp } of met) {
    const first = !sw.hit.size;
    sw.hit.add(m);
    strike(game, p, sw, m, 1, first, false, perp, sw.aim && Math.random() < AIM.crit ? true : undefined);
    if (--o.hits <= 0) {
      endShot(game, p, o.id, m.x, m.y);
      return false;
    }
  }
  o.x += o.ux * step;
  o.y += o.uy * step;
  o.left -= step;
  return o.left > 1e-6;
}

// ---------------------------------------------------------------- dodge

export function handleDodge(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || !isNum(m.a)) return;
  const now = game.world.simTime;
  const rt = rtOf(p);
  if (!canStart(rt.st, 'dodge', now + ACTION_TOLERANCE_SEC) || hasStatus(p.status, 'root', now) || hasStatus(p.status, 'stun', now)) return;
  const chain = now - rt.dodgeAt <= DODGE.chainSec ? rt.dodges : 0;
  const cost = dodgeCost(p.eff.maxStamina, chain);
  if (p.stamina < cost) {
    refuseToast(game, s, p, 'Hết thể lực');
    game.send(s, { t: 'correct', x: p.x, y: p.y }); // the client already rolls
    return;
  }
  const a = m.a;
  if (!begin(game, p, 'dodge', (start) => ({ hitAt: start, hitEnd: start + DODGE.sec, end: start + DODGE.sec + DODGE.recover, a }))) return;
  p.stamina -= cost;
  p.lastHitSim = now;
  const perk = perkOf(p);
  rt.dodgeAt = rt.st.start;
  rt.dodges = chain + 1;
  rt.dodgeCost = cost;
  rt.perfect = false;
  rt.extra = DODGE.dist * (perk?.dodgeMult ?? 1) + DODGE_SLACK;
  rt.extraUntil = rt.st.hitEnd + DODGE_GRACE_SEC;
  if (perk?.afterDodge) rt.afterDodge = rt.st.end + perk.afterDodge.sec;
}

/** handlePos: tiles `p` may move on top of walking now (a dodge); useDodge takes what was used. */
export function dodgeAllowance(game: Game, p: Player): number {
  const rt = states.get(p);
  return rt && game.world.simTime <= rt.extraUntil ? rt.extra : 0;
}
export function useDodge(p: Player, tiles: number): void {
  const rt = states.get(p);
  if (rt && tiles > 0) rt.extra = Math.max(0, rt.extra - tiles);
}

// ---------------------------------------------------------------- guard

export function guardDefOf(p: Player): GuardDef | null {
  const slot = usableHeld(p);
  const w = weaponStats(slot?.item ?? null);
  const shield = !!wornActive(p.equip, { level: p.level, held: slot }).offhand;
  return guardOf(w.cat ?? (slot && ITEMS[slot.item].damage ? 'tool' : 'fist'), shield);
}

export function handleGuard(game: Game, p: Player, m: Msg): void {
  const rt = rtOf(p);
  const now = game.world.simTime;
  if (m.on !== true) {
    rt.aiming = false;
    if (rt.st.kind === 'guard') dropGuard(rt, now);
    return;
  }
  if (p.dead || rt.st.kind === 'guard') return;
  const def = guardDefOf(p);
  if (!def) return;
  if (isNum(m.a)) p.a = m.a;
  if (def.kind === 'aim') {
    rt.aiming = true;
    return;
  }
  if (!begin(game, p, 'guard', () => ({ end: Infinity }))) return;
  rt.guard = def;
  rt.guardUsed = false;
  rt.guardAt = now >= rt.parryFrom ? rt.st.start : -1e9; // raised too soon after the last time: no parry
  if (def.parry) rt.parryFrom = now + PARRY.rearmSec;
}

function dropGuard(rt: Rt, now: number): void {
  const missed = !!rt.guard?.parry && !rt.guardUsed;
  rt.guard = null;
  rt.st = missed ? { kind: 'stagger', start: now, hitAt: now, hitEnd: now, end: now + GUARD.whiffSec } : { ...IDLE };
}

/** The player is holding a guard up (minions.ts: a summoner's troops come close). */
export function isGuarding(p: Player): boolean {
  return states.get(p)?.st.kind === 'guard';
}

function guardHeal(game: Game, p: Player): void {
  const g = perkOf(p)?.guardHeal;
  const rt = rtOf(p);
  const now = game.world.simTime;
  if (!g || now < rt.guardHealAt) return;
  rt.guardHealAt = now + g.every;
  healPlayer(game, p, p, (g.frac * p.eff.maxHp) / Math.max(1, p.power.healMult));
}

/** Stamina a stopped hit costs. */
function guardCost(p: Player, def: GuardDef, amount: number): number {
  return Math.max(GUARD.minStamina, Math.min(1, amount / p.eff.maxHp) * (def.staminaPerHit ?? 1)) * p.eff.maxStamina;
}

/** Rolling and untouchable right now (dodge i-frames). */
export function inDodge(p: Player, now: number): boolean {
  const { st } = rtOf(p);
  return st.kind === 'dodge' && now >= st.start && now - st.start < DODGE.iframe;
}

/**
 * What is left of a monster's hit (`amount`, before armor) after the player's own defense: 0 = nothing (dodged, parried).
 * `heavy`: slams, boss hits, giants.
 * A parried arrow staggers nobody.
 */
export function defend(game: Game, m: Monster, p: Player, amount: number, heavy: boolean, zone: string | undefined): number {
  const rt = rtOf(p);
  const now = game.world.simTime;
  if (inDodge(p, now)) {
    if (!rt.perfect) {
      rt.perfect = true;
      p.stamina = Math.min(p.eff.maxStamina, p.stamina + rt.dodgeCost * DODGE.perfectRefund);
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'perfect', x: r2(p.x), y: r2(p.y) }, zone);
      resourceEvent(game, p, 'dodge');
      guardHeal(game, p);
    }
    p.lastCombatSim = now;
    return 0;
  }
  const perk = perkOf(p);
  const g = rt.st.kind === 'guard' ? rt.guard : null;
  const covered = !!g && ((g.arc ?? 360) >= 360 || angleDiff(Math.atan2(m.y - p.y, m.x - p.x), p.a) <= ((g.arc ?? 360) * Math.PI) / 360);
  if (!g || !covered) return amount * (amount > 0 ? sharedWard(game, p, amount, zone) : 1);
  rt.guardUsed = true;
  p.lastCombatSim = now;
  if (g.parry && now - rt.guardAt <= g.parry * (perk?.parryMult ?? 1) + ACTION_TOLERANCE_SEC) {
    rt.riposteUntil = now + PARRY.riposteSec;
    game.sendNear(p.x, p.y, { t: 'fx', kind: 'parry', x: r2((p.x + m.x) / 2), y: r2((p.y + m.y) / 2) }, zone);
    if (Math.hypot(m.x - p.x, m.y - p.y) <= 4) {
      if (isBossKind(m.kind)) poiseHit(game, p, m, PARRY.bossPoise, true);
      else staggerMonster(game, m, PARRY.stagger);
    }
    resourceEvent(game, p, 'block');
    trialAdd(game, p, 'block');
    guardHeal(game, p);
    return 0;
  }
  const taken = Math.min(1, (g.taken ?? 1) * (perk?.takenMult ?? 1) + (heavy ? GUARD.heavyThrough : 0));
  const cost = guardCost(p, g, amount);
  p.lastHitSim = now;
  if (p.stamina < cost) {
    p.stamina = 0;
    breakGuard(game, p, rt, now, zone);
    return amount * Math.min(1, taken + GUARD.heavyThrough);
  }
  p.stamina -= cost;
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'block', x: r2(p.x), y: r2(p.y) }, zone);
  resourceEvent(game, p, 'block');
  trialAdd(game, p, 'block');
  guardHeal(game, p);
  return amount * taken;
}

function breakGuard(game: Game, p: Player, rt: Rt, now: number, zone: string | undefined): void {
  rt.guard = null;
  rt.st = { kind: 'stagger', start: now, hitAt: now, hitEnd: now, end: now + GUARD.breakSec };
  rt.n++;
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'guardbreak', x: r2(p.x), y: r2(p.y) }, zone);
}

/** A healer near `p` holds a ward up: the factor of the hit that still lands on `p` (the healer pays the stamina). */
function sharedWard(game: Game, p: Player, amount: number, zone: string | undefined): number {
  for (const q of game.allPlayers()) {
    if (q === p || q.dead || zoneOf(q) !== zone) continue;
    const sw = perkOf(q)?.sharedWard;
    const rt = sw && states.get(q);
    if (!sw || rt?.st.kind !== 'guard' || rt.guard?.kind !== 'ward' || Math.hypot(q.x - p.x, q.y - p.y) > sw.r) continue;
    const cost = guardCost(q, rt.guard, amount);
    if (q.stamina < cost) continue;
    q.stamina -= cost;
    q.lastHitSim = game.world.simTime;
    rt.guardUsed = true;
    game.sendNear(p.x, p.y, { t: 'fx', kind: 'block', x: r2(p.x), y: r2(p.y) }, zone);
    guardHeal(game, q);
    game.party.noteSupport(q.key);
    return sw.taken;
  }
  return 1;
}

// ---------------------------------------------------------------- monsters: poise, stagger, reactions

function poiseMax(m: Monster): number {
  const base = isBossKind(m.kind) ? POISE.boss : m.tier === 'champion' ? POISE.champion : m.tier === 'elite' ? POISE.elite : POISE.normal;
  return base * (1 + Math.max(0, monsterRadius(m.kind) - 0.35) * POISE.perRadius);
}
/** Poise left, 0..1 (MonsterState.ps); 1 = full. */
export function poiseFrac(m: Monster, now: number): number {
  return !m.poise || now - (m.poiseAt ?? -1e9) > POISE.resetSec ? 1 : Math.max(0, 1 - m.poise / poiseMax(m));
}

/** A player's hit shakes `m`; at the end of its poise it staggers. Things that never move have no poise. */
export function poiseHit(game: Game, p: Player, m: Monster, poise: number, raw = false): void {
  const now = game.world.simTime;
  if (m.hp <= 0 || !(poise > 0) || now < (m.poiseImmune ?? -1e9) || isStatic(m)) return;
  if (now - (m.poiseAt ?? -1e9) > POISE.resetSec) m.poise = 0;
  m.poiseAt = now;
  m.poise = (m.poise ?? 0) + poise * (raw ? 1 : (perkOf(p)?.poiseMult ?? 1));
  if (m.poise >= poiseMax(m)) staggerMonster(game, m, isBossKind(m.kind) ? POISE.bossStagger : POISE.stagger);
}

/** Stops `m` for `sec`: its AI skips the ticks and what it was doing is cancelled (monsterai.ts preTick). */
export function staggerMonster(game: Game, m: Monster, sec: number): void {
  const now = game.world.simTime;
  if (m.hp <= 0 || isStatic(m)) return;
  const boss = isBossKind(m.kind);
  m.poise = 0;
  m.stagUntil = Math.max(m.stagUntil ?? 0, now + sec);
  m.poiseImmune = m.stagUntil + (boss ? POISE.bossImmuneSec : POISE.immuneSec);
  game.mobs.cancelWindup(m);
  if (boss) {
    game.dungeons.breakBoss(m);
    breakBossSkills(m);
  }
  game.sendNear(m.x, m.y, { t: 'fx', kind: 'stagger', x: r2(m.x), y: r2(m.y), dur: sec }, m.zone);
}
export function isStaggered(m: Monster, now: number): boolean {
  return (m.stagUntil ?? 0) > now;
}
const isStatic = (m: Monster): boolean => MONSTERS[m.kind].speed <= 0;

const reacted = new WeakMap<Monster, number>();
/**
 * Mage reactions (ELEMENT_REACTIONS): which one a hit of `elem` sets off on `m`, read BEFORE the damage (which may break a freeze).
 * The returned function deals it.
 */
export function reactionOf(game: Game, p: Player, m: Monster, elem: Element | undefined): ((hit: PlayerHitResult) => void) | null {
  if (!elem || !perkOf(p)?.reactions) return null;
  const now = game.world.simTime;
  if (now - (reacted.get(m) ?? -1e9) < REACTION_EVERY_SEC) return null;
  const re = ELEMENT_REACTIONS.find((o) => o.element === elem && hasStatusOf(m, o.status, now));
  if (!re) return null;
  return (hit) => {
    reacted.set(m, now);
    if (re.consume && m.hp > 0) dropMonsterStatus(m, re.status);
    game.sendNear(m.x, m.y, { t: 'fx', kind: 'reaction', x: r2(m.x), y: r2(m.y), text: re.name, ...(re.radius ? { r: re.radius } : {}) }, m.zone);
    const by = { player: p, session: game.sessionOf(p.key) ?? null };
    const amount = Math.max(1, Math.round(hit.amount * re.mult));
    const all = re.radius ? monstersOfPlayer(game, p).within(m.x, m.y, re.radius + MAX_RADIUS).filter((o) => o.hp > 0 && Math.hypot(o.x - m.x, o.y - m.y) <= re.radius! + monsterRadius(o.kind)) : m.hp > 0 ? [m] : [];
    for (const o of all) damageMonster(game, o, amount, by, true, false, { elem });
  };
}

// ---------------------------------------------------------------- casting and the rest

/** May `p` cast now? Starts the cast state (`sec` long) when it may. */
export function mayCast(game: Game, p: Player): boolean {
  return !p.dead && canStart(rtOf(p).st, 'cast', game.world.simTime + ACTION_TOLERANCE_SEC);
}
/** The cast went off: the character is busy for `sec` and the weapon's own cooldown starts over. */
export function startCast(game: Game, p: Player, sec: number, weaponCd: number): void {
  const rt = rtOf(p);
  begin(game, p, 'cast', (start) => ({ end: start + sec }));
  rt.readyAt = Math.max(rt.readyAt, game.world.simTime + weaponCd);
}
/** One gathering action (gather.ts); false = busy. */
export function startGather(game: Game, p: Player, sec: number, tool: ActView['i']): boolean {
  if (!begin(game, p, 'gather', (start) => ({ end: start + sec }))) return false;
  rtOf(p).tool = tool;
  return true;
}
export function mayGather(game: Game, p: Player): boolean {
  return !p.dead && canStart(rtOf(p).st, 'gather', game.world.simTime + ACTION_TOLERANCE_SEC);
}

export function updateActions(game: Game, dt: number): void {
  const now = game.world.simTime;
  flyShots(game, dt);
  for (const p of game.allPlayers()) {
    const rt = states.get(p);
    if (!rt) continue;
    if (p.dead || rt.zone !== zoneOf(p)) {
      if (rt.st.kind !== 'idle' || rt.swing || rt.aiming) resetAction(p);
      rtOf(p).zone = zoneOf(p);
      continue;
    }
    if (noteHeld(p)) {
      // Another item in the hand: the swing, the charge, the guard and the aim of the old one are over.
      rt.swing = null;
      rt.next = 0;
      rt.aiming = false;
      if (rt.st.kind === 'charge' || rt.st.kind === 'guard') rt.st = { ...IDLE };
    }
    const sw = rt.swing;
    if (sw && rt.st.kind === 'attack' && now >= rt.st.hitAt) {
      if (!sw.weapon.ranged) resolveSwing(game, p, sw);
      else if (!sw.released) release(game, p, sw);
      if (now >= rt.st.hitEnd || sw.weapon.ranged) rt.swing = null;
    }
    if (rt.st.kind !== 'idle' && now >= rt.st.end) rt.st = { ...IDLE };
  }
}

export function actView(p: Player): ActView | undefined {
  const rt = states.get(p);
  if (!rt) return undefined;
  const { st, n } = rt;
  switch (st.kind) {
    case 'attack':
    case 'dodge':
      return { k: st.kind, n, ...(st.move !== undefined ? { m: st.move } : {}), a: r2(st.a ?? p.a) };
    case 'gather':
      return { k: 'gather', n, ...(rt.tool ? { i: rt.tool } : {}) };
    case 'charge':
    case 'guard':
    case 'stagger':
      return { k: st.kind, n };
    default:
      return rt.aiming ? { k: 'guard', n, m: 1 } : undefined;
  }
}

export function selfAct(p: Player, now: number): SelfAct | undefined {
  const rt = states.get(p);
  if (!rt) return undefined;
  const chain = now - rt.dodgeAt <= DODGE.chainSec ? rt.dodges : 0;
  if (rt.st.kind === 'idle' && !chain && now >= rt.riposteUntil) return undefined;
  return {
    k: rt.st.kind,
    left: rt.st.end === Infinity ? -1 : r2(Math.max(0, rt.st.end - now)),
    ...(now < rt.riposteUntil ? { riposte: r2(rt.riposteUntil - now) } : {}),
    ...(chain ? { chain } : {}),
  };
}
