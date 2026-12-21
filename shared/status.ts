/**
 * Status effects (hiệu ứng trạng thái), RPG overhaul 2026-12-18. Pure helpers shared by server and client; the server
 * owns the state (server/src/status.ts ticks it) and sends ids (PlayerState.st, MonsterState.st) and, to the owner,
 * seconds left (SelfState.status).
 *
 * Kinds
 * - Damage over time: poison, bleed, burn. Each instance deals `dps` per second (fixed when applied, already scaled by
 *   the source's power) for its duration; ticks every STATUS_TICK_SEC. One instance per (status, source): re-applying
 *   refreshes duration and keeps the higher dps. At most STATUS_DOT_STACKS sources stack per status.
 * - Crowd control on monsters: stun (no move, no attack), root (no move, can attack in reach), slow (move × (1 − power)).
 *   Diminishing returns per target and CC kind group (stun / root share one group, slow its own): each CC applied within
 *   CC_DR_WINDOW_SEC of the previous one lasts × CC_DR_STEPS[n]; after the last step the target is immune until the
 *   window passes. Bosses take CC × BOSS_CC_MULT, and a stun on a boss becomes a slow (no stun-lock of bosses).
 *   Players are never stunned or rooted by monsters (only slowed), so nobody is locked out of playing.
 * - Buffs: regen (heal `dps` per second), guard (damage taken × (1 − power)), iron (Iron Wall: damage taken × (1 − power),
 *   move × 0.5), rage (Berserker: damage × (1 + power), attack speed, damage taken × 1.1), counter (reflects `power` ×
 *   each monster hit taken), spirit (Spirit Companion: a wisp hits the nearest monster), evade (Evasive Roll:
 *   monster hits miss), focus (Battle Focus: crit chance + power).
 * - Debuffs on monsters: marked (Hunter's Mark: takes × (1 + power) damage from everyone, the marking ranger's passive
 *   adds more), taunted (attacks only the taunting player).
 * - Damage reductions from statuses multiply, but together they never go below STATUS_MIN_TAKEN of the damage.
 */
import type { StatusId } from './types';

export interface StatusDef {
  id: StatusId;
  name: string;
  icon: string;
  /** Good for the one who has it (HUD color, cleansing). */
  buff: boolean;
  kind: 'dot' | 'hot' | 'cc' | 'buff' | 'debuff';
  /** HUD / name plate color. */
  color: string;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  poison: { id: 'poison', name: 'Trúng độc', icon: '☠️', buff: false, kind: 'dot', color: '#7cd33a' },
  bleed: { id: 'bleed', name: 'Chảy máu', icon: '🩸', buff: false, kind: 'dot', color: '#d33a3a' },
  burn: { id: 'burn', name: 'Bỏng', icon: '🔥', buff: false, kind: 'dot', color: '#ff8a2a' },
  stun: { id: 'stun', name: 'Choáng', icon: '💫', buff: false, kind: 'cc', color: '#ffe14d' },
  slow: { id: 'slow', name: 'Chậm', icon: '🐌', buff: false, kind: 'cc', color: '#6fb4ff' },
  root: { id: 'root', name: 'Bị trói', icon: '🌱', buff: false, kind: 'cc', color: '#58b858' },
  regen: { id: 'regen', name: 'Hồi máu', icon: '💚', buff: true, kind: 'hot', color: '#59e38a' },
  marked: { id: 'marked', name: 'Bị đánh dấu', icon: '🎯', buff: false, kind: 'debuff', color: '#ff5d5d' },
  taunted: { id: 'taunted', name: 'Bị khiêu khích', icon: '😤', buff: false, kind: 'debuff', color: '#ff9d3a' },
  guard: { id: 'guard', name: 'Được che chở', icon: '🛡️', buff: true, kind: 'buff', color: '#7ab8ff' },
  iron: { id: 'iron', name: 'Tường sắt', icon: '🧱', buff: true, kind: 'buff', color: '#a9b4c2' },
  rage: { id: 'rage', name: 'Cuồng nộ', icon: '😡', buff: true, kind: 'buff', color: '#ff4b2b' },
  counter: { id: 'counter', name: 'Phản đòn', icon: '🔁', buff: true, kind: 'buff', color: '#ffd166' },
  spirit: { id: 'spirit', name: 'Linh thú', icon: '🦉', buff: true, kind: 'buff', color: '#b8f2e6' },
  evade: { id: 'evade', name: 'Né tránh', icon: '💨', buff: true, kind: 'buff', color: '#e0f0ff' },
  focus: { id: 'focus', name: 'Tập trung', icon: '👁️', buff: true, kind: 'buff', color: '#ffd23f' },
  // Survival 2026-12-18 (survival.ts): players only.
  sick: { id: 'sick', name: 'Đau bụng', icon: '🤢', buff: false, kind: 'debuff', color: '#9bbf3a' },
  infected: { id: 'infected', name: 'Nhiễm trùng', icon: '🦠', buff: false, kind: 'debuff', color: '#a05ad0' },
  clean: { id: 'clean', name: 'Sát trùng', icon: '🧪', buff: true, kind: 'buff', color: '#8fd8e8' },
  well_fed: { id: 'well_fed', name: 'No đủ chất', icon: '😋', buff: true, kind: 'buff', color: '#f0b050' },
  // Round B classes 2026-12-18.
  gather_boost: { id: 'gather_boost', name: 'Đào sâu', icon: '⛏️', buff: true, kind: 'buff', color: '#d8b46a' },
  venom_blade: { id: 'venom_blade', name: 'Tẩm độc', icon: '🗡️', buff: true, kind: 'buff', color: '#8be04a' },
  // Class rework (phase 3).
  /** Hard control like stun; the first hit of 10%+ of max hp breaks it and does × 1.3. */
  freeze: { id: 'freeze', name: 'Đóng băng', icon: '❄️', buff: false, kind: 'cc', color: '#9be4ff' },
  /** Its damage × (1 − power). */
  weaken: { id: 'weaken', name: 'Suy yếu', icon: '💔', buff: false, kind: 'debuff', color: '#c08ad8' },
  /** Shadow damage over time; stacks by source like the other dots. */
  curse: { id: 'curse', name: 'Nguyền rủa', icon: '🕸️', buff: false, kind: 'dot', color: '#8a4ad0' },
  /** Monsters lose the player (bosses do not); ends on an attack or skill, whose hit does × (1 + power). */
  stealth: { id: 'stealth', name: 'Ẩn thân', icon: '👤', buff: true, kind: 'buff', color: '#8890b0' },
  /** Moves and attacks faster by power. */
  haste: { id: 'haste', name: 'Gia tốc', icon: '⚡', buff: true, kind: 'buff', color: '#ffe680' },
};

export const STATUS_IDS = Object.keys(STATUSES) as StatusId[];

/** Seconds between damage / heal ticks of dot and hot statuses. */
export const STATUS_TICK_SEC = 1;
/** Distinct sources whose dot of one kind stack on one target. */
export const STATUS_DOT_STACKS = 3;
/** CC diminishing returns: duration multipliers of the 1st, 2nd, 3rd CC of one group within the window; then immune. */
export const CC_DR_STEPS = [1, 0.5, 0.25];
export const CC_DR_WINDOW_SEC = 12;
/** CC durations on bosses × this; stun on a boss becomes slow BOSS_STUN_AS_SLOW. */
export const BOSS_CC_MULT = 0.35;
export const BOSS_STUN_AS_SLOW = 0.4;
/** Status damage reductions together leave at least this fraction of incoming damage. */
export const STATUS_MIN_TAKEN = 0.3;
/** Slow never reduces move speed below this fraction. */
export const MIN_SLOW_MOVE = 0.35;

/** One active status on a target (server state; also the shape of SelfState.status without source / power). */
export interface StatusInst {
  id: StatusId;
  /** World time (simTime) it ends. */
  until: number;
  /** Strength: dot / hot per second, or a fraction (slow 0.4, guard 0.25, rage 0.25, mark 0.15, focus crit 0.2…). */
  power: number;
  /** Who applied it: a player key, or a monster id ("m…"); '' = environment. */
  src: string;
  /** Next tick (simTime) for dot / hot. */
  next?: number;
}

/** CC diminishing-returns memory per target: group → { count in window, window start }. */
export type CcMemory = Partial<Record<'hard' | 'slow', { n: number; at: number }>>;

export function ccGroup(id: StatusId): 'hard' | 'slow' | null {
  if (id === 'stun' || id === 'root' || id === 'freeze') return 'hard';
  if (id === 'slow') return 'slow';
  return null;
}

/**
 * Duration multiplier for a CC on a target with memory `mem` at time `now` (updates `mem`); 0 = immune right now.
 * Non-CC statuses always return 1.
 */
export function ccDuration(mem: CcMemory, id: StatusId, now: number): number {
  const g = ccGroup(id);
  if (!g) return 1;
  const m = mem[g];
  if (!m || now - m.at > CC_DR_WINDOW_SEC) {
    mem[g] = { n: 1, at: now };
    return CC_DR_STEPS[0];
  }
  if (m.n >= CC_DR_STEPS.length) return 0;
  const mult = CC_DR_STEPS[m.n];
  m.n++;
  return mult;
}

/** Source prefix of a status given by a used item (`item:<id>`: potions, meals). */
export const ITEM_STATUS_SRC = 'item:';

/**
 * Adds or refreshes a status in `list` (in place). dot: one instance per (id, src), at most STATUS_DOT_STACKS sources
 * (the weakest is replaced). Others: one instance per id, the stronger power wins, duration is the later end;
 * a buff from an item (ITEM_STATUS_SRC) stays apart, so a long weak potion never prolongs a short strong skill (readers use the
 * strongest, statusPower).
 */
export function addStatus(list: StatusInst[], s: StatusInst): void {
  const def = STATUSES[s.id];
  if (def.kind === 'dot' || def.kind === 'hot') {
    const same = list.find((x) => x.id === s.id && x.src === s.src);
    if (same) {
      same.until = Math.max(same.until, s.until);
      same.power = Math.max(same.power, s.power);
      return;
    }
    const of = list.filter((x) => x.id === s.id);
    if (of.length >= STATUS_DOT_STACKS) {
      const weakest = of.reduce((a, b) => (b.power < a.power ? b : a));
      list.splice(list.indexOf(weakest), 1);
    }
    list.push({ ...s });
    return;
  }
  const slot = (x: StatusInst) => (x.src.startsWith(ITEM_STATUS_SRC) ? x.src : '');
  const cur = list.find((x) => x.id === s.id && slot(x) === slot(s));
  if (cur) {
    cur.until = Math.max(cur.until, s.until);
    if (s.power >= cur.power) {
      cur.power = s.power;
      cur.src = s.src;
    }
    return;
  }
  list.push({ ...s });
}

/** Drops ended statuses (in place). */
export function pruneStatus(list: StatusInst[], now: number): void {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].until <= now) list.splice(i, 1);
}

export function hasStatus(list: StatusInst[] | undefined, id: StatusId, now: number): boolean {
  return !!list && list.some((s) => s.id === id && s.until > now);
}

/** Strongest power of a status (0 when absent). */
export function statusPower(list: StatusInst[] | undefined, id: StatusId, now: number): number {
  let p = 0;
  if (list) for (const s of list) if (s.id === id && s.until > now && s.power > p) p = s.power;
  return p;
}

/** Bad statuses a cleanse removes (monster debuffs like marked never sit on players). */
export const CLEANSE_IDS: StatusId[] = ['poison', 'bleed', 'burn', 'curse', 'weaken', 'slow', 'sick', 'infected'];
/** Bad statuses on a monster (class trial statusKill, 'any bad status'). */
export function hasDebuff(list: StatusInst[] | undefined, now: number): boolean {
  return !!list && list.some((s) => s.until > now && !STATUSES[s.id].buff);
}
/** Freeze: a hit of at least this fraction of max hp breaks it, and every hit on a frozen target does × FREEZE_TAKEN. */
export const FREEZE_BREAK_FRAC = 0.1;
export const FREEZE_TAKEN = 1.3;

/** Move speed multiplier from slow / root / stun / freeze / iron / haste (0 = cannot move). */
export function statusMoveMult(list: StatusInst[] | undefined, now: number): number {
  if (!list || !list.length) return 1;
  if (hasStatus(list, 'stun', now) || hasStatus(list, 'root', now) || hasStatus(list, 'freeze', now)) return 0;
  let m = 1 - statusPower(list, 'slow', now);
  if (hasStatus(list, 'iron', now)) m *= 0.5;
  return Math.max(MIN_SLOW_MOVE, Math.min(1, m)) * (1 + statusPower(list, 'haste', now));
}

/** Cannot attack (stun, freeze). */
export function statusDisabled(list: StatusInst[] | undefined, now: number): boolean {
  return hasStatus(list, 'stun', now) || hasStatus(list, 'freeze', now);
}

/** Damage dealt multiplier from weaken (on monsters and players). */
export function statusDealtMult(list: StatusInst[] | undefined, now: number): number {
  return Math.max(0.3, 1 - statusPower(list, 'weaken', now));
}

/** Attack cooldown multiplier from haste. */
export function statusCooldownMult(list: StatusInst[] | undefined, now: number): number {
  return 1 / (1 + statusPower(list, 'haste', now));
}

/** Damage taken multiplier from guard / iron / rage, floored at STATUS_MIN_TAKEN. */
export function statusTakenMult(list: StatusInst[] | undefined, now: number): number {
  if (!list || !list.length) return 1;
  let m = (1 - statusPower(list, 'guard', now)) * (1 - statusPower(list, 'iron', now));
  if (hasStatus(list, 'rage', now)) m *= 1.1;
  return Math.max(STATUS_MIN_TAKEN, m);
}

/** Damage multiplier of a target's debuffs on hits it takes (marked, freeze). */
export function statusVulnMult(list: StatusInst[] | undefined, now: number): number {
  return (1 + statusPower(list, 'marked', now)) * (hasStatus(list, 'freeze', now) ? FREEZE_TAKEN : 1);
}

/** Ids of active statuses (PlayerState.st / MonsterState.st), distinct; undefined when none. */
export function statusIds(list: StatusInst[] | undefined, now: number): StatusId[] | undefined {
  if (!list || !list.length) return undefined;
  const out: StatusId[] = [];
  for (const s of list) if (s.until > now && !out.includes(s.id)) out.push(s.id);
  return out.length ? out : undefined;
}
