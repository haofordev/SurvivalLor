/**
 * Action combat (2026-12-23, docs/COMBAT_SPEC.md): the rule book. Every number was chosen by Claude, not approved by the user yet.
 *
 * SEPARATION
 * - Attacking (C2S attack) never touches resource nodes; gathering (C2S gather) never touches monsters. Two messages, two code paths.
 * - One character does ONE action at a time (ActionKind below). canStart() is the only transition table; server and client both call it.
 *   The server keeps the state (server/src/action.ts); the client predicts its own with the same function and is corrected by snapshots.
 *
 * ATTACK (directional, no target id)
 * - Wind-up → active → recovery, all inside the weapon's cooldown (haste shortens all three by the same factor).
 * - The server resolves hits only during the active window, every tick, inside the move's shape at the player's position and the aim angle
 *   of the attack. One swing hits a monster at most once (hit set per swing). First target full damage, the others × AOE_FALLOFF
 *   (the shapes of thrust, combo finisher and full charge keep their old full damage).
 * - Ranged weapons release a projectile at the start of the active window: it flies straight and hits the first monster it meets
 *   (pierce as before), it stops at
 *   shotBlocked tiles (rock, walls of the map; it flies over trees and over what players built, so a home can be defended). No homing.
 * - Moves of a weapon alternate (MOVESET[cat].moves) while the next attack starts within COMBO_WINDOW_SEC of the end of the last one.
 * - Hold the attack button to charge (MOVESET[cat].heavy; greatsword and bow keep their `charge` trait instead). A press = one attack.
 *   Only weapons with `auto` repeat while held.
 * - The client sends the attack when it starts it; a press during the last BUFFER_SEC of another action waits for it.
 *
 * DODGE (C2S dodge)
 * - Moves DODGE.dist tiles in DODGE.sec along `a` (walls stop it), then DODGE.recover s without attack, block or dodge (walking is free).
 * - Untouchable for monster hits and telegraphed skills during [0, DODGE.iframe). Status damage already on the player goes on.
 * - Costs DODGE.stamina of max stamina; each dodge that starts within DODGE.chainSec of the last one costs × chainMult more (stacks).
 * - Avoiding a hit during the i-frames is a perfect dodge: half the cost back, resource event 'dodge', fx 'perfect'.
 * - It cancels an attack only where the move allows it (dodgeCancel): 'any' time, only after the hit ('recovery'), or never before
 *   the attack ends ('none').
 *
 * GUARD (C2S guard): the right mouse button. What it does depends on GUARDS (weapon in hand, or 'shield' when a working shield is worn).
 * - block: monster hits from the front (arc) let only `taken` through and cost stamina: hit / max hp × staminaPerHit of max stamina
 *   (at least minStamina). Out of stamina = guard broken: stagger GUARD.breakSec. HEAVY hits (telegraphed slams, boss skills, giants)
 *   let heavyThrough more in.
 * - parry: a hit in the first `parry` seconds after raising the guard is nullified, the attacker staggers (PARRY), and the next attack
 *   within PARRY.riposteSec does × riposteMult. Lowering the guard without having blocked or parried anything leaves the player open for
 *   GUARD.whiffSec (no attack, block or dodge) and there is no parry for PARRY.rearmSec after a raise.
 * - ward (magic weapons): block without parry, from every side.
 * - aim (bow, crossbow): not a state of its own, a flag beside the others (one draws and shoots while aiming): slower walk, more range and crit on projectiles fired while aiming, weak points (WEAK_POINT).
 * - The old passive block chance of classes stays and needs no button.
 *
 * STAGGER
 * - Every player hit deals `poise` damage; a monster whose poise is used up staggers (POISE): it stops, its melee wind-up is cancelled.
 *   Poise comes back after POISE.resetSec without hits. Bosses have much more, stagger longer when broken and take BOSS_BREAK_TAKEN.
 * - Boss skills already announced are not cancelled, except by a boss break.
 *
 * ENEMIES
 * - ENEMY_ATTACK: melee wind-ups are long enough to read; the facing locks at `lock` of the wind-up; the hit takes everyone within reach
 *   and `arc` of that facing. MonsterState.wind / windT / wa / wr drive the ground marker on the client.
 *
 * GATHER (C2S gather)
 * - By node id. The server uses the best working tool for that node anywhere in the bag (gatherTool): nothing has to be held.
 *   One gather action per tool cooldown; wear, yield, talents, XP as before.
 *
 * CLASS IDENTITY: COMBAT_PERKS per basic class (from the awakening on, kept through the whole line).
 * WEAPON ARTS: one skill per weapon category (shared/weaponArts.ts), always known while the weapon is held, C2S skill { slot: ART_SLOT }.
 */
import type { WeaponCat } from './equipment';
import type { ItemId, MonsterKind } from './types';

// ---------------------------------------------------------------- states

export type ActionKind = 'idle' | 'attack' | 'charge' | 'dodge' | 'guard' | 'cast' | 'gather' | 'stagger' | 'busy' | 'dead';
/** Moving is not an action: walking goes on during most of them (moveMult). busy = sleeping, fishing, opening a chest, crafting. */

export interface ActionState {
  kind: ActionKind;
  /** Seconds (one clock per side) of the start, of the end of the wind-up, of the active window and of the whole action. */
  start: number;
  hitAt: number;
  hitEnd: number;
  end: number;
  /** Attack: move index in MOVESET[cat].moves (HEAVY_MOVE = the charged attack), and whether a dodge may cut in. */
  move?: number;
  cancel?: DodgeCancel;
  /** Aim / dodge direction, radians, world. */
  a?: number;
}
export type DodgeCancel = 'any' | 'recovery' | 'none';
export const HEAVY_MOVE = 99;
export const IDLE: Readonly<ActionState> = { kind: 'idle', start: 0, hitAt: 0, hitEnd: 0, end: 0 };

/** May `next` start at time `t` while `cur` runs? The only transition table. */
export function canStart(cur: ActionState, next: ActionKind, t: number): boolean {
  if (cur.kind === 'dead') return false;
  if (next === 'dead' || next === 'stagger') return true; // forced from outside, never asked for by a player
  // Open-ended states: they end when the player lets go or starts something they allow.
  if (cur.kind === 'charge') return next === 'attack' || next === 'dodge' || next === 'guard' || next === 'cast' || next === 'idle';
  if (cur.kind === 'guard') return next !== 'gather' && next !== 'busy' && next !== 'charge';
  if (cur.kind === 'busy') return next !== 'gather'; // fighting back interrupts sleeping, fishing, opening
  if (cur.kind === 'idle' || t >= cur.end) return true;
  if (cur.kind === 'attack' && next === 'dodge') return cur.cancel === 'any' || (cur.cancel === 'recovery' && t >= cur.hitEnd);
  if (cur.kind === 'attack' && next === 'cast') return t >= cur.hitEnd; // skills weave into the recovery (the weapon's own cooldown goes on)
  if (cur.kind === 'gather') return next === 'dodge' || next === 'guard' || next === 'attack' || next === 'charge' || next === 'cast'; // fighting always wins
  return false;
}

/** A swing slows its owner until this long after it landed (reloading a crossbow does not). */
export const SWING_SLOW_SEC = 0.45;
/** Walking speed factor of an action. Dodge moves by itself (0). */
export function actionMove(cur: ActionState, t: number, moveMult = 1): number {
  switch (cur.kind) {
    case 'attack':
      return t < Math.min(cur.end, cur.hitEnd + SWING_SLOW_SEC) ? moveMult : 1;
    case 'charge':
      return 0.55;
    case 'guard':
      return GUARD.move;
    case 'gather':
      return t < cur.end ? 0.4 : 1;
    case 'cast':
      return t < cur.end ? 0.5 : 1;
    case 'stagger':
      return t < cur.end ? 0.25 : 1;
    case 'dodge':
      return t < cur.hitEnd ? 0 : 1;
    default:
      return 1;
  }
}

/** A press this late in another action is remembered and fires when that ends. */
export const BUFFER_SEC = 0.25;
/** The next attack continues the move sequence when it starts within this long after the last one ended. */
export const COMBO_WINDOW_SEC = 0.7;
/** Server slack on every action clock (latency jitter). */
export const ACTION_TOLERANCE_SEC = 0.08;
/** Seconds a cast holds the character (skills still take effect at once, or after castMs). */
export const CAST_LOCK_SEC = 0.35;

// ---------------------------------------------------------------- attacks

/** Hit area of a move. arc: within `reach` and `deg` around the aim. line: `reach` long, `width` wide. circle: radius r, `ahead` tiles in front. */
export type HitShape = { kind: 'arc'; deg: number } | { kind: 'line'; width: number } | { kind: 'circle'; r: number; ahead: number };
/** Drawing: which body motion the client plays. */
export type MoveAnim = 'slash' | 'backslash' | 'spin' | 'overhead' | 'thrust' | 'stab' | 'cross' | 'smash' | 'draw' | 'shoot' | 'cast' | 'punch';

export interface AttackMove {
  anim: MoveAnim;
  /** Seconds at normal speed. Recovery = weapon cooldown − windup − active. */
  windup: number;
  active: number;
  shape?: HitShape; // missing = ranged: the projectile leaves at the end of the wind-up
  /** × damage (the sword's third move takes the combo trait's mult instead of its own). */
  mult: number;
  poise: number;
}
export interface MoveSet {
  moves: AttackMove[];
  /** Walking speed while attacking. */
  move: number;
  dodgeCancel: DodgeCancel;
  /** Keeps attacking while the button is held (fast weapons only). */
  auto?: boolean;
  /** Hold to charge at least `sec`: this attack instead of a normal one. Stamina × `stamina`. */
  heavy?: AttackMove & { sec: number; stamina: number; push?: number };
}

const arc = (deg: number): HitShape => ({ kind: 'arc', deg });
const m = (anim: MoveAnim, windup: number, active: number, shape: HitShape | undefined, mult: number, poise: number): AttackMove => ({ anim, windup, active, shape, mult, poise });

export const MOVESET: Record<WeaponCat | 'fist' | 'tool', MoveSet> = {
  fist: { moves: [m('punch', 0.1, 0.08, arc(70), 1, 4), m('punch', 0.1, 0.08, arc(70), 1, 4)], move: 0.7, dodgeCancel: 'any' },
  tool: { moves: [m('overhead', 0.18, 0.1, arc(70), 1, 8)], move: 0.5, dodgeCancel: 'recovery' },
  sword: {
    moves: [m('slash', 0.12, 0.1, arc(95), 1, 10), m('backslash', 0.12, 0.1, arc(95), 1, 10), m('spin', 0.16, 0.12, arc(160), 1, 18)],
    move: 0.6, dodgeCancel: 'any', heavy: { ...m('thrust', 0.1, 0.12, { kind: 'line', width: 0.9 }, 1.9, 26), sec: 0.55, stamina: 2, push: 0.4 },
  },
  greatsword: { moves: [m('overhead', 0.28, 0.14, arc(110), 1, 30), m('slash', 0.28, 0.14, arc(130), 1, 30)], move: 0.35, dodgeCancel: 'recovery' },
  axe: {
    moves: [m('slash', 0.22, 0.12, arc(90), 0.95, 22), m('overhead', 0.26, 0.12, arc(60), 1.1, 32)],
    move: 0.45, dodgeCancel: 'recovery', heavy: { ...m('smash', 0.14, 0.12, arc(80), 2, 60), sec: 0.75, stamina: 2.5, push: 0.6 },
  },
  spear: {
    moves: [m('thrust', 0.16, 0.12, { kind: 'line', width: 0.9 }, 1, 12), m('thrust', 0.16, 0.12, { kind: 'line', width: 0.9 }, 1, 12), m('slash', 0.2, 0.12, arc(150), 1, 16)],
    move: 0.55, dodgeCancel: 'any', heavy: { ...m('thrust', 0.1, 0.14, { kind: 'line', width: 1.2 }, 1.8, 30), sec: 0.65, stamina: 2, push: 1.4 },
  },
  hammer: {
    moves: [m('smash', 0.34, 0.12, { kind: 'circle', r: 1.2, ahead: 1 }, 1, 45), m('slash', 0.34, 0.14, arc(120), 1, 40)],
    move: 0.35, dodgeCancel: 'recovery', heavy: { ...m('smash', 0.16, 0.12, { kind: 'circle', r: 1.8, ahead: 1 }, 2, 90), sec: 0.9, stamina: 2.5, push: 1 },
  },
  dagger: {
    moves: [m('stab', 0.07, 0.07, arc(60), 1, 5), m('stab', 0.07, 0.07, arc(60), 1, 5), m('cross', 0.09, 0.08, arc(90), 1, 8)],
    move: 0.85, dodgeCancel: 'any', heavy: { ...m('cross', 0.06, 0.1, arc(80), 2.1, 14), sec: 0.45, stamina: 2 },
  },
  dual: {
    moves: [m('slash', 0.1, 0.1, arc(90), 1, 7), m('backslash', 0.1, 0.1, arc(90), 1, 7), m('cross', 0.12, 0.1, arc(120), 1, 12)],
    move: 0.75, dodgeCancel: 'any', heavy: { ...m('spin', 0.1, 0.16, arc(360), 1.8, 22), sec: 0.55, stamina: 2.5 },
  },
  bow: { moves: [m('draw', 0.06, 0.05, undefined, 1, 6)], move: 0.5, dodgeCancel: 'any' },
  crossbow: { moves: [m('shoot', 0.12, 0.05, undefined, 1, 24)], move: 0.45, dodgeCancel: 'any' },
  staff: {
    moves: [m('cast', 0.18, 0.05, undefined, 1, 8)], move: 0.5, dodgeCancel: 'any',
    heavy: { ...m('cast', 0.1, 0.05, undefined, 2, 24), sec: 0.8, stamina: 2.5 },
  },
  wand: { moves: [m('cast', 0.07, 0.05, undefined, 1, 4)], move: 0.7, dodgeCancel: 'any', auto: true },
  holy_staff: {
    moves: [m('cast', 0.16, 0.05, undefined, 1, 8)], move: 0.5, dodgeCancel: 'any',
    heavy: { ...m('cast', 0.1, 0.05, undefined, 1.8, 18), sec: 0.8, stamina: 2.5 },
  },
  grimoire: {
    moves: [m('cast', 0.16, 0.05, undefined, 1, 8)], move: 0.55, dodgeCancel: 'any',
    heavy: { ...m('cast', 0.1, 0.05, undefined, 1.8, 16), sec: 0.8, stamina: 2.5 },
  },
};
/** Damage of every monster after the first in one swing (see the file comment for the shapes that keep full damage). */
export const AOE_FALLOFF = 0.6;
/** Forgiveness of melee arcs and lines: tiles added to reach, for monsters that moved between client and server. */
export const REACH_SLACK = 0.25;

// ---------------------------------------------------------------- dodge

export const DODGE = {
  dist: 2.8,
  sec: 0.3,
  iframe: 0.26,
  /** After the movement: no attack, guard or dodge. */
  recover: 0.14,
  /** Fraction of max stamina; at least this many points. */
  stamina: 0.08,
  minStamina: 3,
  chainSec: 1.6,
  chainMult: 1.5,
  chainMax: 3,
  /** Fraction of the cost given back by a perfect dodge (once per dodge). */
  perfectRefund: 0.5,
} as const;
/** Stamina of the next dodge; `chain` = dodges before it, each within chainSec of the one before. */
export function dodgeCost(maxStamina: number, chain: number): number {
  return Math.max(DODGE.minStamina, DODGE.stamina * maxStamina) * Math.pow(DODGE.chainMult, Math.min(DODGE.chainMax, chain));
}

// ---------------------------------------------------------------- guard: block, parry, ward, aim

export type GuardKind = 'block' | 'ward' | 'aim';
export interface GuardDef {
  kind: GuardKind;
  /** block / ward: fraction of the hit that still lands. */
  taken?: number;
  /** Degrees around the facing that are covered (360 = all sides). */
  arc?: number;
  /** Parry window, seconds from raising the guard; 0 = none. */
  parry?: number;
  /** Stamina: hit / max hp × this × max stamina. */
  staminaPerHit?: number;
}
export const GUARD = { move: 0.5, minStamina: 0.03, heavyThrough: 0.35, breakSec: 0.9, whiffSec: 0.18 } as const;
export const GUARDS: Record<WeaponCat | 'shield' | 'fist' | 'tool', GuardDef | null> = {
  shield: { kind: 'block', taken: 0.2, arc: 150, parry: 0.2, staminaPerHit: 0.5 },
  sword: { kind: 'block', taken: 0.45, arc: 110, parry: 0.24, staminaPerHit: 0.8 },
  greatsword: { kind: 'block', taken: 0.35, arc: 130, parry: 0.16, staminaPerHit: 0.7 },
  axe: { kind: 'block', taken: 0.5, arc: 100, parry: 0.14, staminaPerHit: 0.9 },
  spear: { kind: 'block', taken: 0.5, arc: 110, parry: 0.2, staminaPerHit: 0.8 },
  hammer: { kind: 'block', taken: 0.4, arc: 110, parry: 0.12, staminaPerHit: 0.7 },
  dagger: { kind: 'block', taken: 0.75, arc: 90, parry: 0.28, staminaPerHit: 1 },
  dual: { kind: 'block', taken: 0.6, arc: 120, parry: 0.26, staminaPerHit: 0.9 },
  bow: { kind: 'aim' },
  crossbow: { kind: 'aim' },
  staff: { kind: 'ward', taken: 0.55, arc: 360, parry: 0, staminaPerHit: 1 },
  wand: { kind: 'ward', taken: 0.65, arc: 360, parry: 0, staminaPerHit: 1 },
  holy_staff: { kind: 'ward', taken: 0.45, arc: 360, parry: 0, staminaPerHit: 0.9 },
  grimoire: { kind: 'ward', taken: 0.6, arc: 360, parry: 0, staminaPerHit: 1 },
  fist: null,
  tool: null,
};
/** What the guard button does: a worn shield wins over a one-handed MELEE weapon's own guard; magic weapons keep their ward, bows aim. */
export function guardOf(cat: WeaponCat | 'fist' | 'tool', shield: boolean): GuardDef | null {
  const own = GUARDS[cat];
  return shield && own?.kind !== 'ward' && own?.kind !== 'aim' ? GUARDS.shield : own;
}
export const PARRY = { stagger: 1.4, bossPoise: 90, riposteSec: 2.5, riposteMult: 1.6, rearmSec: 0.7 } as const;
export const AIM = { range: 1.2, crit: 0.1 } as const;
/** An aimed shot that passes within this fraction of the monster's radius of its centre hits the weak point: × mult (every bow user; archers more). */
export const WEAK_POINT = { frac: 0.45, mult: 1.25 } as const;

// ---------------------------------------------------------------- stagger

export const POISE = {
  normal: 36,
  elite: 80,
  champion: 120,
  boss: 420,
  /** × for radius above the standard 0.35 (big bodies are steadier). */
  perRadius: 1.2,
  resetSec: 4,
  stagger: 0.7,
  bossStagger: 2.2,
  /** After a stagger ends: no poise damage for this long. */
  immuneSec: 2.5,
  bossImmuneSec: 12,
} as const;
/** Damage a broken boss takes while staggered. */
export const BOSS_BREAK_TAKEN = 1.25;

// ---------------------------------------------------------------- enemies

export interface EnemyAttackDef {
  /** Seconds from the start of the wind-up to the hit. */
  windup: number;
  /** Fraction of the wind-up after which the facing no longer follows the target. */
  lock: number;
  /** Degrees hit around the facing. */
  arc: number;
  /** swings after the first, `gap` s apart, each its own short telegraph (wolves, imps, blades). */
  extra?: { n: number; gap: number; mult: number };
  /** Breaks part of a block (GUARD.heavyThrough). */
  heavy?: boolean;
}
export type EnemyPattern = 'swift' | 'normal' | 'flurry' | 'heavy' | 'boss';
export const ENEMY_ATTACK: Record<EnemyPattern, EnemyAttackDef> = {
  swift: { windup: 0.42, lock: 0.55, arc: 90 },
  normal: { windup: 0.55, lock: 0.6, arc: 100 },
  flurry: { windup: 0.5, lock: 0.6, arc: 100, extra: { n: 1, gap: 0.35, mult: 0.6 } },
  heavy: { windup: 0.85, lock: 0.7, arc: 130, heavy: true },
  boss: { windup: 0.7, lock: 0.65, arc: 140, heavy: true },
};

/** Kinds that differ from what enemyPattern (combat.ts) derives from speed, size and rank. */
export const ENEMY_PATTERNS: Partial<Record<MonsterKind, EnemyPattern>> = {
  wolf: 'swift', dire_wolf: 'flurry', forest_wolf: 'swift', frost_wolf: 'flurry', corrupted_wolf: 'flurry', infernal_hound: 'flurry',
  desert_bandit: 'flurry', forest_goblin: 'swift', death_knight: 'heavy', frozen_knight: 'heavy', skeleton_warrior: 'flurry', ancient_treant: 'heavy',
};
/** Poise damage of a skill hit per 1 × weapon damage. */
export const SKILL_POISE = 16;

// ---------------------------------------------------------------- class identity

/** Per basic class, active from the awakening and for the whole line. */
export interface CombatPerk {
  name: string;
  icon: string;
  desc: string;
  parryMult?: number; // × parry window
  takenMult?: number; // × GuardDef.taken
  poiseMult?: number;
  weakMult?: number; // × damage of a weak point instead of WEAK_POINT.mult
  dodgeMult?: number; // × dodge distance
  /** First attack within `sec` after a dodge: × mult. */
  afterDodge?: { sec: number; mult: number };
  chargeMult?: number; // × seconds to charge
  reactions?: boolean; // ELEMENT_REACTIONS
  /** The ward also covers players within r (they take `taken` of hits; the caster pays the stamina). */
  sharedWard?: { r: number; taken: number };
  /** Heal, fraction of max hp, when a guard stops a hit or a dodge is perfect (at most once per `every` s). */
  guardHeal?: { frac: number; every: number };
  /** Hits of the owner mark the target for the minions; the guard button calls them to the owner's side while held. */
  leadMinions?: { bonus: number; sec: number };
}
export const COMBAT_PERKS: Record<'warrior' | 'archer' | 'mage' | 'healer' | 'summoner', CombatPerk> = {
  warrior: { name: 'Bản lĩnh', icon: '⚔️', desc: 'Dễ phản đòn hơn 40%, đỡ chắc hơn 20%, đòn đánh làm quái choáng váng nhanh hơn 25%.', parryMult: 1.4, takenMult: 0.8, poiseMult: 1.25 },
  archer: { name: 'Ngắm chuẩn', icon: '🏹', desc: 'Bắn trúng điểm yếu ×1,5 thay vì ×1,25. Lộn xa hơn 15%, phát bắn trong 2 giây sau khi lộn mạnh hơn 25%.', weakMult: 1.5, dodgeMult: 1.15, afterDodge: { sec: 2, mult: 1.25 } },
  mage: { name: 'Giao hòa nguyên tố', icon: '🔮', desc: 'Tụ phép nhanh hơn 30%. Phép khác hệ lên quái đang bỏng, lạnh hoặc trúng độc gây phản ứng.', chargeMult: 0.7, reactions: true },
  healer: { name: 'Lá chắn thánh', icon: '⚕️', desc: 'Khi giơ lá chắn phép, đồng đội trong 2,5 ô cũng được che. Chặn hoặc né được đòn thì hồi 3% máu, 2 giây một lần.', sharedWard: { r: 2.5, taken: 0.6 }, guardHeal: { frac: 0.03, every: 2 } },
  summoner: { name: 'Chỉ huy bầy', icon: '🐺', desc: 'Quái mình vừa đánh trúng bị cả bầy dồn vào, bầy đánh nó mạnh hơn 15%. Giữ [[guard]] thì bầy về đứng quanh mình.', leadMinions: { bonus: 0.15, sec: 4 } },
};

/** Mage reactions: `element` on a monster that has `status`: extra × mult of the hit; consume removes the status. At most once per second and monster. */
export const ELEMENT_REACTIONS: { status: 'burn' | 'slow' | 'freeze' | 'poison'; element: 'fire' | 'ice' | 'lightning'; name: string; mult: number; radius?: number; consume: boolean }[] = [
  { status: 'slow', element: 'fire', name: 'Tan chảy', mult: 0.6, consume: true },
  { status: 'freeze', element: 'fire', name: 'Tan chảy', mult: 0.9, consume: true },
  { status: 'burn', element: 'ice', name: 'Sốc nhiệt', mult: 0.6, consume: true },
  { status: 'slow', element: 'lightning', name: 'Dẫn điện', mult: 0.4, radius: 2.5, consume: false },
  { status: 'poison', element: 'fire', name: 'Nổ độc', mult: 0.7, radius: 2, consume: true },
];

// ---------------------------------------------------------------- weapon arts

/** C2S skill slot of the weapon art. */
export const ART_SLOT = -1;

// ---------------------------------------------------------------- protocol views

/** PlayerState.act: what another player does, for the animation. Missing = nothing. */
export interface ActView {
  k: 'attack' | 'charge' | 'dodge' | 'guard' | 'stagger' | 'gather';
  /** Counter, bumped by every new action: the client starts the animation when it changes. */
  n: number;
  /** attack: move index (HEAVY_MOVE = heavy); guard: 1 = aiming. */
  m?: number;
  a?: number;
  /** gather: the tool in use (it need not be held). */
  i?: ItemId;
}
/** SelfState.act: the server's clock of the own action (seconds left), to correct a wrong prediction. */
export interface SelfAct {
  k: ActionKind;
  left: number;
  /** Riposte ready: seconds left. */
  riposte?: number;
  /** Dodge chain: the next dodge costs dodgeCost(max, chain). */
  chain?: number;
}
