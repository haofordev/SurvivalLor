/**
 * Feats and hidden classes (round B of "Class, Talent & Skill Progression F → SSS", 2026-12-18; rules in
 * shared/classes.ts HIDDEN_UNLOCKS / hiddenUnlockMet / FeatId).
 *
 * Feats are counted per character (Player.feats, saved, never sent to other players):
 * - deepestFloor: deepest dungeon floor stood on (feat tick);
 * - trees: trees felled by this player's last hit (players.ts gather → featAdd);
 * - fogBloodMoon: Blood Moon nights survived to dawn (alive at dawn, no death that night) after ≥ FOG_BLOOD_MOON_SEC
 *   outside every claim that night (build mode 2026-12-18: no fog any more; feat tick, runtime seconds, so leaving
 *   the game during the night loses them; never counted on a dungeon floor);
 * - walked: tiles walked in the open world (feat tick: distance between ticks; jumps over WALK_JUMP_MAX tiles, i.e.
 *   respawn / gate teleports, do not count);
 * - biomes: distinct home regions (forest / rocky / meadow, monsterai.ts biomeAt within BIOME_RADIUS) stood in;
 *   which ones is the saved bitmask Player.featBiomes.
 *
 * Hidden unlock: checked at most once per FEAT_CHECK_SEC per player (covers level-ups, feat changes, class unlocks and
 * login, since the tick runs for every online player). When met the class is unlocked directly (no scroll, the active
 * class does not change), every non-ultimate skill of it is learned at level 1 (into that class's saved bar), and the
 * player gets the banner "🔓 Bí mật được hé lộ" + a chat announce to everyone.
 */
import {
  CLASSES,
  CLASS_IDS,
  FOG_BLOOD_MOON_SEC,
  SKILLS,
  hiddenUnlockMet,
  insideAnyClaim,
  isNight,
  sanitizeClassList,
  type BiomeId,
  type ClassId,
  type FeatId,
  type Feats,
  type SkillId,
} from '../../shared/index';
import type { Game } from './game';
import { log } from './log';
import { biomeAt } from './monsterai';
import type { Player } from './players';
import { addToClassBar } from './skills';

/** Seconds between hidden-unlock checks of one player. */
export const FEAT_CHECK_SEC = 1;
/** A position change bigger than this between two ticks is a teleport, not a walk. */
export const WALK_JUMP_MAX = 3;
/** Home region radius for the biomes feat (same as the monster ecology). */
export const BIOME_RADIUS = 22;
const BIOME_BITS: Record<BiomeId, number> = { forest: 1, rocky: 2, meadow: 4 };
const FEAT_IDS: FeatId[] = ['deepestFloor', 'trees', 'fogBloodMoon', 'walked', 'biomes'];

/** Runtime feat state (not saved). */
interface FeatRuntime {
  lastX: number;
  lastY: number;
  /** Was in the open world on the last tick (a zone change resets the walk origin). */
  world: boolean;
  /** Fractional tiles walked not yet added to feats.walked. */
  walkAcc: number;
  /** Seconds in the night fog during the Blood Moon night of day `fogDay` (−1 = none). */
  fogSec: number;
  fogDay: number;
  /** simTime of the next hidden-unlock check. */
  nextCheck: number;
}
const runtime = new WeakMap<Player, FeatRuntime>();

function rt(p: Player): FeatRuntime {
  let r = runtime.get(p);
  if (!r) {
    r = { lastX: p.x, lastY: p.y, world: !p.dungeon, walkAcc: 0, fogSec: 0, fogDay: -1, nextCheck: -1e9 };
    runtime.set(p, r);
  }
  return r;
}

/** Cleans saved feats: known ids, finite non-negative integers. */
export function sanitizeFeats(v: unknown): Feats {
  const out: Feats = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of FEAT_IDS) {
    const n = Math.floor(Number((v as Record<string, unknown>)[id]));
    if (Number.isFinite(n) && n > 0) out[id] = n;
  }
  return out;
}

/** Cleans the saved biome bitmask (3 bits). */
export function sanitizeBiomeMask(v: unknown): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n & 7 : 0;
}

function bitCount(n: number): number {
  let c = 0;
  for (let x = n; x; x >>= 1) c += x & 1;
  return c;
}

/** Adds `n` to a counting feat. */
export function featAdd(p: Player, id: FeatId, n: number): void {
  if (!(n > 0)) return;
  p.feats[id] = (p.feats[id] ?? 0) + n;
}

/** Raises a "max" feat (deepestFloor) to at least `n`. */
export function featMax(p: Player, id: FeatId, n: number): void {
  if ((p.feats[id] ?? 0) < n) p.feats[id] = n;
}

/** Marks biome `b` as visited (the biomes feat is the number of distinct ones). */
export function featBiome(p: Player, b: BiomeId): void {
  p.featBiomes |= BIOME_BITS[b];
  p.feats.biomes = bitCount(p.featBiomes);
}

/**
 * Unlocks hidden class `cls` for `p` without a scroll: unlocked (not active), every non-ultimate skill learned at
 * level 1 (put on that class's saved bar). Banner + chat when online. Returns the skills learned.
 */
export function unlockHiddenClass(game: Game, p: Player, cls: ClassId): SkillId[] {
  if (p.classes.includes(cls)) return [];
  p.classes = sanitizeClassList([...p.classes, cls]);
  const def = CLASSES[cls];
  const learned: SkillId[] = [];
  for (const id of def.skills) {
    const d = SKILLS[id];
    if (!d || d.kind === 'ultimate' || d.enabled === false || (p.skills[id] ?? 0) > 0) continue;
    p.skills = { ...p.skills, [id]: 1 };
    addToClassBar(p, id);
    learned.push(id);
  }
  const s = game.sessionOf(p.key);
  if (s) game.banner(s, 'level', `🔓 Bí mật được hé lộ: ${def.icon} ${def.name}`, `Lớp ẩn bậc ${def.tier} đã mở khóa: đổi lớp ở bảng Nhân vật (O). ${def.passive}`);
  game.systemChat(`🔓 ${p.display} đã khám phá lớp ẩn ${def.icon} ${def.name}!`);
  log(`${p.name} unlocked hidden class ${cls} (feats ${JSON.stringify(p.feats)}, learned ${learned.join(', ')})`);
  return learned;
}

/** Hidden classes `p` earns right now and has not unlocked yet. */
export function hiddenClassesDue(p: Player): ClassId[] {
  return CLASS_IDS.filter((c) => CLASSES[c].hidden && CLASSES[c].enabled !== false && !p.classes.includes(c) && hiddenUnlockMet(c, p.level, p.classes, p.feats));
}

/** Unlocks every hidden class `p` has earned (several in one go: one unlock can complete another's class list). */
export function checkHiddenUnlocks(game: Game, p: Player): ClassId[] {
  const out: ClassId[] = [];
  for (let guard = 0; guard < CLASS_IDS.length; guard++) {
    const due = hiddenClassesDue(p);
    if (!due.length) break;
    unlockHiddenClass(game, p, due[0]);
    out.push(due[0]);
  }
  return out;
}

/** Per tick for every online player (players.ts updateVitals): walk, floor, biome, Blood Moon fog, unlock check. */
export function tickFeats(game: Game, p: Player, dt: number): void {
  const r = rt(p);
  const w = game.world;
  const now = w.simTime;
  const inWorld = !p.dungeon;
  if (p.dungeon) featMax(p, 'deepestFloor', p.dungeon.floor);
  if (!p.dead && inWorld && r.world) {
    const d = Math.hypot(p.x - r.lastX, p.y - r.lastY);
    if (d > 0 && d <= WALK_JUMP_MAX) {
      r.walkAcc += d;
      if (r.walkAcc >= 1) {
        const whole = Math.floor(r.walkAcc);
        featAdd(p, 'walked', whole);
        r.walkAcc -= whole;
      }
    }
  }
  r.lastX = p.x;
  r.lastY = p.y;
  r.world = inWorld;

  // Blood Moon outside: seconds outside every claim during a Blood Moon night; counted at the dawn after it if still alive.
  const night = isNight(w.t, game.dayFraction);
  if (p.dead) {
    r.fogSec = 0;
    r.fogDay = -1;
  } else if (night && game.blood.isBloodDay(w.day)) {
    if (r.fogDay !== w.day) {
      r.fogDay = w.day;
      r.fogSec = 0;
    }
    if (inWorld && !insideAnyClaim(w.byType('core'), p.x, p.y)) r.fogSec += dt;
  } else if (r.fogDay >= 0 && w.day > r.fogDay && !night) {
    if (r.fogSec >= FOG_BLOOD_MOON_SEC) featAdd(p, 'fogBloodMoon', 1);
    r.fogDay = -1;
    r.fogSec = 0;
  }

  if (now < r.nextCheck) return;
  r.nextCheck = now + FEAT_CHECK_SEC;
  if (inWorld && !p.dead) {
    const b = biomeAt(game, p.x, p.y, BIOME_RADIUS);
    if (b !== 'wild') featBiome(p, b);
  }
  checkHiddenUnlocks(game, p);
}

/** Runtime seconds outside every claim of the current Blood Moon night (tests). */
export function featFogSec(p: Player): number {
  return rt(p).fogSec;
}
