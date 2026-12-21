/**
 * Active skills (kỹ năng, shared/skills.ts): C2S skill / skillBar / skillUpgrade / scrollCraft, using a Skill Scroll
 * (C2S use on a sk_* item, useSkillScroll), and SelfState fields.
 *
 * Tiered progression 2026-12-18 (shared/scrolls.ts): skills are OWNED at a level 1..rankSkillMaxLevel(rank) (learned from a
 * scroll, raised with fragments + coins); no skill points. Effect at level L: per-rank tables atRank(table, L),
 * damage and heals × skillLevelMult, cooldown × skillLevelCd. Casting needs only ownership and the class line
 * (skillAllowed: skills of every class in it): unlockLevel gates learning from the scroll, not casting.
 *
 * The server validates every cast (the rules in the header of shared/skills.ts): alive, the slot holds an owned skill
 * of the active class (or a common one), the skill's own cooldown and the global
 * cooldown (SKILL_GCD_SEC), the held weapon (`needs`), stamina, ammo and a target in range (no fence rule since build
 * mode 2026-12-18). Damage goes through playerHit (shared
 * playerHitDamage with skillMult), so crits, rarity, class power, armor and statuses apply exactly as
 * for normal hits. Bow skills and the poison thorn fly (projectiles.ts): their damage lands on arrival. Statuses go
 * through status.ts applyStatus (CC diminishing returns, boss rules). Works on dungeon floors too (their own monster map).
 *
 * RPG overhaul 2026-12-18 numbers chosen here (docs/GAME_RULES.md §25):
 * - stamina × PowerStats.skillStaminaMult (druid 0.8); druid skill cooldowns × PowerStats.magicCdMult (INT);
 * - damage over time per second = status.power × the cast's hit on that target;
 * - whirlwind knocks back WHIRLWIND_KNOCKBACK tiles; evasive roll moves the full dash distance toward the aim.
 *
 * Cooldowns are world time (simTime). A cast also starts the weapon's normal hit cooldown.
 */
import {
  COMBAT,
  ITEMS,
  PLAYER_RADIUS,
  SKILLS,
  CLASSES,
  DUPLICATE_FRAGMENTS,
  SCROLL_CRAFT_FRAGMENTS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_IDS,
  SKILL_MAX_LEVEL,
  CLASS_CHANGE_COMBAT_SEC,
  MASTERY_XP,
  rankSkillMaxLevel,
  TIERS,
  addItem,
  atRank,
  circleBlocked,
  countItem,
  isSkillId,
  removeItem,
  sanitizeSkillBar,
  skillAllowed,
  skillDamageType,
  skillLearnBlock,
  skillLevelCd,
  skillLevelMult,
  skillOwnable,
  skillScrollItem,
  skillUpgradeCost,
  statusPower,
  STATUSES,
  tileBlocked,
  weaponStats,
  type SelfState,
  type ClassId,
  type SkillDef,
  scrollMadeAt,
  stationNeedText,
  stationServes,
  type SkillId,
  type SkillRanks,
  type StatusId,
} from '../../shared/index';
import { isBossKind, monstersOfPlayer, onMeleeLanded, playerCritChance, playerHit, rollCrit, damageMonster } from './combat';
import type { Game, Session } from './game';
import { log } from './log';
import { classesOf } from './scrollDrops';
import { monsterRadius, type Monster } from './monsters';
import { wearWeapon } from './durability';
import { meleeHit, usableHeld, zoneOf, type Player } from './players';
import { arrowFx, fireArrow } from './projectiles';
import { classSpiritMult, sinceCombat } from './classes';
import { giveMastery } from './mastery';
import { levelNear, refuseBlocks } from './stations';
import { applyStatus, cleanseStatus, healPlayer } from './status';
import { isInt, isNum, round2 } from './util';

/** A cast this close to the end of a cooldown is accepted (network jitter, like HIT_TOLERANCE_MS). */
const CD_TOLERANCE_SEC = 0.05;
/** Half width of an arrow's path (piercing arrow, multi shot): a monster is hit if its circle comes this close. */
const ARROW_HALF_WIDTH = 0.25;
/** Refused-cast toasts at most this often (ms). */
const TOAST_GAP_MS = 400;
/** Whirlwind pushes every monster it hits this many tiles away (not bosses). */
export const WHIRLWIND_KNOCKBACK = 0.8;
/** Projectile speed of the poison thorn (and magic point spells have no flight). */
const THORN_SPEED = 12;

type Msg = Record<string, unknown>;

/** The SelfState skill fields of `p` at world time `now`. */
export function skillSelfState(p: Player, now: number): Pick<SelfState, 'skills' | 'skillBar' | 'skillCd' | 'focus'> {
  const out: Pick<SelfState, 'skills' | 'skillBar' | 'skillCd' | 'focus'> = {
    skills: p.skills,
    skillBar: p.skillBar,
  };
  const cd: Partial<Record<SkillId, number>> = {};
  let any = false;
  for (const id of SKILL_IDS) {
    if (!(p.skills[id] ?? 0)) continue;
    const left = Math.max((p.skillReady[id] ?? -1e9) - now, p.gcdUntil - now);
    if (left > 0.01) {
      cd[id] = Math.ceil(left * 10) / 10;
      any = true;
    }
  }
  if (any) out.skillCd = cd;
  // Battle Focus is a status now ('focus'); the old field still carries its seconds left.
  const focus = p.status.find((s) => s.id === 'focus' && s.until > now);
  if (focus && !p.dead) out.focus = Math.ceil((focus.until - now) * 10) / 10;
  return out;
}

function refuse(game: Game, s: Session, p: Player, text: string): void {
  const now = performance.now();
  if (now - p.lastSkillToastAt < TOAST_GAP_MS) return;
  p.lastSkillToastAt = now;
  game.toast(s, text, 'error');
}

/** Skill stamina after the class power (druid passive). */
export function skillStamina(p: Player, d: SkillDef, rank: number): number {
  const base = atRank(d.stamina, rank);
  return base > 0 ? Math.max(1, Math.round(base * p.power.skillStaminaMult)) : 0;
}

/**
 * Skill cooldown at level `rank` (× skillLevelCd above the table), × PowerStats.magicCdMult (INT, elementalist) for
 * magic skills (skillDamageType 'magic'; round B: before, druid-tree skills only).
 */
export function skillCooldown(p: Player, d: SkillDef, rank: number): number {
  const base = atRank(d.cooldown, rank) * skillLevelCd(d, rank);
  return skillDamageType(d) === 'magic' ? base * p.power.magicCdMult : base;
}

/** Statuses a cleansing skill (SkillDef.cleanse: purify, sanctuary) removes from every player it affects. */
export const CLEANSE_IDS: StatusId[] = ['poison', 'bleed', 'burn', 'sick', 'infected'];

// ---------------------------------------------------------------- Scrolls, upgrades and the bar

function tierLabel(id: SkillId): string {
  return TIERS[SKILLS[id].tier].name;
}

/** Puts `id` into the first empty slot of `bar` if class line `cls` may use it (≤ ultimatesPerBar(level) ultimates). */
function withSkill(bar: (SkillId | null)[], id: SkillId, ranks: SkillRanks, cls: readonly ClassId[], level: number): (SkillId | null)[] {
  if (bar.includes(id) || !skillAllowed(id, cls)) return bar;
  const free = bar.indexOf(null);
  if (free < 0) return bar;
  const next = [...bar];
  next[free] = id;
  return sanitizeSkillBar(next, ranks, cls, level);
}

/** A newly owned skill goes into the first empty slot of the bar if the class line may use it. */
export function addToClassBar(p: Player, id: SkillId): void {
  p.skillBar = withSkill(p.skillBar, id, p.skills, p.line, p.level);
}

/** Copy of an inventory (slots cloned): every scroll / fragment change is tried on a copy first, then committed. */
function cloneInv(inv: Player['inv']): Player['inv'] {
  return inv.map((x) => (x ? { ...x } : null));
}

function commitInv(p: Player, next: Player['inv']): void {
  p.inv.splice(0, p.inv.length, ...next);
}

/**
 * C2S use on a Skill Scroll (sk_*), called by handleUse. Atomic: every check first, the scroll is taken only in the
 * step that adds the skill (or the fragments of a duplicate). Refused scrolls stay untouched. The 10 s combat rule
 * does not apply. Returns what happened (tests).
 */
export function useSkillScroll(game: Game, s: Session, p: Player, slotIndex: number): 'learned' | 'fragments' | 'refused' {
  const slot = p.inv[slotIndex];
  const id = slot ? ITEMS[slot.item].skillScroll : undefined;
  if (!slot || !id || slot.qty <= 0 || p.dead) return 'refused';
  const d = SKILLS[id];
  const classes = classesOf(p);
  const block = skillLearnBlock(id, p.level, classes, p.skills);
  if (block === 'disabled') {
    game.toast(s, `${d.icon} ${d.name} hiện chưa dùng được`, 'error');
    return 'refused';
  }
  if (block === 'class') {
    const cls = CLASSES[d.tree as keyof typeof CLASSES];
    game.toast(s, `Chỉ dòng lớp có ${cls ? `${cls.icon} ${cls.name}` : d.tree} học được ${d.icon} ${d.name}`, 'error');
    return 'refused';
  }
  if (block === 'level') {
    game.toast(s, `Cần cấp ${d.unlockLevel} để học ${d.icon} ${d.name}`, 'error');
    return 'refused';
  }
  const next = cloneInv(p.inv);
  const ns = next[slotIndex]!;
  ns.qty -= 1;
  if (ns.qty <= 0) next[slotIndex] = null;
  if (block === 'owned') {
    const n = DUPLICATE_FRAGMENTS[d.tier];
    if (addItem(next, 'skill_fragment', n) > 0) {
      game.toast(s, 'Túi đồ đầy: dọn một ô trống để đổi cuộn trùng thành Mảnh kỹ năng', 'error');
      return 'refused';
    }
    commitInv(p, next);
    game.toast(s, `🧩 Đã có ${d.icon} ${d.name}: cuộn trùng đổi thành ${n} Mảnh kỹ năng`);
    log(`${p.name} turned a duplicate scroll ${id} into ${n} fragments`);
    return 'fragments';
  }
  commitInv(p, next);
  p.skills = { ...p.skills, [id]: 1 };
  addToClassBar(p, id);
  game.toast(s, `📃 Đã học ${d.icon} ${d.name} (${tierLabel(id)})`);
  log(`${p.name} learned skill ${id} from a scroll`);
  return 'learned';
}

/** C2S skillUpgrade { id }: level L → L + 1 paying skillUpgradeCost(tier, L) fragments and coins, anywhere; atomic. */
export function handleSkillUpgrade(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isSkillId(m.id)) return;
  const id = m.id;
  const d = SKILLS[id];
  const level = p.skills[id] ?? 0;
  if (level <= 0) {
    game.toast(s, `Chưa học ${d.icon} ${d.name}`, 'error');
    return;
  }
  if (d.enabled === false) {
    game.toast(s, `${d.icon} ${d.name} hiện chưa dùng được`, 'error');
    return;
  }
  const cap = rankSkillMaxLevel(p.rank, p.level);
  if (level >= cap) {
    game.toast(s, `${d.icon} ${d.name} đã đạt cấp tối đa (${cap}${p.rank && cap < SKILL_MAX_LEVEL ? `, theo bậc lớp ${p.rank}` : ''})`, 'error');
    return;
  }
  const cost = skillUpgradeCost(d.tier, level);
  const frags = countItem(p.inv, 'skill_fragment');
  const coins = countItem(p.inv, 'coin');
  if (frags < cost.fragments || coins < cost.coins) {
    game.toast(s, `Cần ${cost.fragments} 🧩 và ${cost.coins} 🟡 (bạn có ${frags} 🧩, ${coins} 🟡)`, 'error');
    return;
  }
  removeItem(p.inv, 'skill_fragment', cost.fragments);
  removeItem(p.inv, 'coin', cost.coins);
  p.skills = { ...p.skills, [id]: level + 1 };
  game.toast(s, `⬆ ${d.icon} ${d.name} lên cấp ${level + 1} (−${cost.fragments} 🧩 −${cost.coins} 🟡)`);
  log(`${p.name} upgraded skill ${id} to ${level + 1}`);
}

/** C2S scrollCraft { id }: SCROLL_CRAFT_FRAGMENTS[tier] fragments → the skill's scroll (enabled, ownable by the class line); atomic. */
export function handleScrollCraft(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isSkillId(m.id)) return;
  const id = m.id;
  const d = SKILLS[id];
  if (d.enabled === false) {
    game.toast(s, `Không chế được cuộn ${d.icon} ${d.name}`, 'error');
    return;
  }
  if (!skillOwnable(id, classesOf(p))) {
    const cls = CLASSES[d.tree as keyof typeof CLASSES];
    game.toast(s, `Chỉ dòng lớp có ${cls ? `${cls.icon} ${cls.name}` : d.tree} chế được cuộn này`, 'error');
    return;
  }
  const need = SCROLL_CRAFT_FRAGMENTS[d.tier];
  if (need === undefined) {
    game.toast(s, `Cuộn ${tierLabel(id)} không chế tạo được`, 'error');
    return;
  }
  // Written at a summoning altar of the scroll's tier (crafting.ts scrollMadeAt).
  const at = scrollMadeAt(id)!;
  if (!stationServes(at, levelNear(game, p))) {
    refuseBlocks(game, s, p, [{ kind: 'station', text: stationNeedText(at) }]);
    return;
  }
  const have = countItem(p.inv, 'skill_fragment');
  if (have < need) {
    game.toast(s, `Cần ${need} 🧩 Mảnh kỹ năng (bạn có ${have})`, 'error');
    return;
  }
  const next = cloneInv(p.inv);
  removeItem(next, 'skill_fragment', need);
  const item = skillScrollItem(id);
  if (addItem(next, item, 1) > 0) {
    game.toast(s, 'Túi đồ đầy: dọn một ô trống rồi chế cuộn', 'error');
    return;
  }
  commitInv(p, next);
  game.toast(s, `📃 Đã chế ${ITEMS[item].name} (−${need} 🧩): bấm F để học`);
  log(`${p.name} crafted scroll ${item}`);
}

export function handleSkillBar(_game: Game, _s: Session, p: Player, m: Msg): void {
  if (!Array.isArray(m.bar)) return;
  p.skillBar = sanitizeSkillBar(m.bar, p.skills, p.line, p.level);
}

// ---------------------------------------------------------------- Casting

/** Monsters along the ray from (x, y) in direction (ux, uy) up to `range`, nearest first, with their distance. */
function alongRay(list: Iterable<Monster>, x: number, y: number, ux: number, uy: number, range: number): { m: Monster; t: number }[] {
  const hits: { m: Monster; t: number }[] = [];
  for (const m of list) {
    if (m.hp <= 0) continue;
    const vx = m.x - x;
    const vy = m.y - y;
    const r = monsterRadius(m.kind);
    const t = vx * ux + vy * uy;
    if (t < -r || t > range + r) continue;
    if (Math.abs(vx * uy - vy * ux) <= r + ARROW_HALF_WIDTH) hits.push({ m, t: Math.max(0, t) });
  }
  return hits.sort((a, b) => a.t - b.t);
}

/** C2S skill { slot, x, y, id? }. */
export function handleSkill(game: Game, s: Session, p: Player, msg: Msg): void {
  if (p.dead) return;
  if (!isInt(msg.slot) || msg.slot < 0 || msg.slot >= SKILL_BAR_SIZE || !isNum(msg.x) || !isNum(msg.y)) return;
  const id = p.skillBar[msg.slot];
  if (!id) {
    refuse(game, s, p, 'Ô kỹ năng này trống: mở bảng Kỹ năng để gắn');
    return;
  }
  const d = SKILLS[id];
  const rank = p.skills[id] ?? 0;
  if (rank <= 0) {
    refuse(game, s, p, `Chưa học ${d.icon} ${d.name}`);
    return;
  }
  if (!skillAllowed(id, p.line)) {
    const cls = CLASSES[d.tree as keyof typeof CLASSES];
    refuse(game, s, p, `${d.icon} ${d.name} chỉ dùng được với dòng lớp ${cls ? cls.name : 'khác'}`);
    return;
  }
  const now = game.world.simTime;
  const ready = Math.max(p.skillReady[id] ?? -1e9, p.gcdUntil);
  if (now < ready - CD_TOLERANCE_SEC) {
    refuse(game, s, p, `${d.icon} ${d.name} đang hồi (${Math.ceil(ready - now)} giây)`);
    return;
  }
  const slot = usableHeld(p); // broken or above the character's level = bare hands
  const weapon = weaponStats(slot?.item ?? null);
  if (d.needs === 'bow' && (!weapon.ranged || weapon.ranged.magic)) {
    refuse(game, s, p, `${d.icon} ${d.name} cần cầm cung 🏹`);
    return;
  }
  if (d.needs === 'staff' && !weapon.ranged?.magic) {
    refuse(game, s, p, `${d.icon} ${d.name} cần cầm gậy phép 🔮`);
    return;
  }
  if (d.needs === 'melee' && weapon.ranged) {
    refuse(game, s, p, `${d.icon} ${d.name} là kỹ năng cận chiến: cầm vũ khí cận chiến`);
    return;
  }
  const stamina = skillStamina(p, d, rank);
  if (p.stamina < stamina) {
    refuse(game, s, p, 'Hết thể lực');
    return;
  }
  const ammoNeed = atRank(d.ammo, rank);
  const ammo = weapon.ranged?.ammo;
  if (ammoNeed > 0 && (!ammo || countItem(p.inv, ammo) < ammoNeed)) {
    refuse(game, s, p, `Cần ${ammoNeed} ${ammo ? ITEMS[ammo].name.toLowerCase() : 'mũi tên'}: làm thêm ở Bàn chế tạo hoặc Xưởng mộc`);
    return;
  }
  const ok = cast(game, s, p, d, rank, msg.x, msg.y, typeof msg.id === 'string' ? msg.id : undefined);
  if (!ok) return;
  // Paid only for a cast that happened. A weapon skill that hit something wears the weapon once.
  if (slot && d.mult.length && p.lastCombatSim === now && (skillDamageType(d) !== 'magic' || weapon.ranged?.magic)) wearWeapon(game, p, slot);
  if (stamina > 0) {
    p.stamina = Math.max(0, p.stamina - stamina);
    p.lastHitSim = now;
  }
  if (ammoNeed > 0 && ammo) removeItem(p.inv, ammo, ammoNeed);
  p.skillReady[id] = now + skillCooldown(p, d, rank);
  p.gcdUntil = now + SKILL_GCD_SEC;
  p.lastHitAt = performance.now(); // the weapon's normal hit cooldown starts too
  p.cast = id;
  p.castN++;
  // Class mastery (awakening.ts): only casts in a fight (damage dealt or taken lately), so casting at nothing gives none.
  if (sinceCombat(game, p) <= CLASS_CHANGE_COMBAT_SEC) giveMastery(game, p, MASTERY_XP.skill);
}

/** The status a skill puts on a monster it hit for `hit` damage (dot power = status.power × hit per second). */
function statusOnMonster(game: Game, p: Player, d: SkillDef, rank: number, m: Monster, hit: number): void {
  const st = d.status;
  if (!st || m.hp <= 0) return;
  const kind = st.id === 'poison' || st.id === 'bleed' || st.id === 'burn' ? 'dot' : 'other';
  const power = kind === 'dot' ? atRank(st.power, rank) * Math.max(1, hit) : atRank(st.power, rank);
  applyStatus(game, { kind: 'monster', m }, st.id, atRank(st.dur, rank), power, p.key);
}

/**
 * The status a skill puts on its caster / allies. A heal-over-time (regen) power in the table is a fraction of the
 * target's max hp per second (× the caster's healMult and skill level); round B: spirit statuses of a summoner last
 * and hit × classSpiritMult. powerOverride replaces the table power (spirit: the damage multiplier).
 */
function statusOnPlayer(game: Game, p: Player, d: SkillDef, rank: number, target: Player, powerOverride?: number): void {
  const st = d.selfStatus;
  if (!st) return;
  let dur = atRank(st.dur, rank);
  let power = powerOverride ?? atRank(st.power, rank);
  if (powerOverride === undefined && STATUSES[st.id].kind === 'hot') power = power * skillLevelMult(d, rank) * target.eff.maxHp * p.power.healMult;
  if (st.id === 'spirit') {
    const k = classSpiritMult(p);
    dur *= k;
    power *= k;
    target.spiritSkill = d.id;
  }
  applyStatus(game, { kind: 'player', p: target }, st.id, dur, power, p.key);
}

/** Cleansing skills: removes CLEANSE_IDS from `q` (fx text when something went). */
function cleanseOn(game: Game, d: SkillDef, q: Player): void {
  if (!d.cleanse) return;
  if (cleanseStatus(q, CLEANSE_IDS) > 0) game.sendNear(q.x, q.y, { t: 'fx', kind: 'text', x: round2(q.x), y: round2(q.y - 0.8), text: `${d.icon} Đã thanh tẩy` }, zoneOf(q));
}

/** Players of the caster's own map (zone) within `r` of (x, y), the caster included. */
function playersAround(game: Game, p: Player, x: number, y: number, r: number): Player[] {
  const zone = zoneOf(p);
  return game.allPlayers().filter((q) => !q.dead && zoneOf(q) === zone && Math.hypot(q.x - x, q.y - y) <= r);
}

/**
 * Evasive roll: moves `p` up to `dist` tiles along (ux, uy) in small steps, stopping before anything solid.
 * Returns the distance moved.
 */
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
  return moved;
}

/** Runs the skill's effect; false (after a toast) = nothing happened, nothing is paid. */
function cast(game: Game, s: Session, p: Player, d: SkillDef, rank: number, aimX: number, aimY: number, targetId?: string): boolean {
  const zone = zoneOf(p);
  // Levels above the 3-row tables: damage and heals × skillLevelMult (cooldowns: skillCooldown).
  const lvMult = skillLevelMult(d, rank);
  const mult = atRank(d.mult, rank) * lvMult;
  const weapon = weaponStats(usableHeld(p)?.item ?? null);
  const type = skillDamageType(d);
  const magicBase = type === 'magic';
  const aimA = Math.hypot(aimX - p.x, aimY - p.y) > 1e-3 ? Math.atan2(aimY - p.y, aimX - p.x) : p.a;
  const ux = Math.cos(aimA);
  const uy = Math.sin(aimA);
  const session = s;

  switch (d.target) {
    case 'enemy': {
      // One monster: in melee reach (range 0), or within range (mark, thorn).
      const melee = d.range <= 0;
      const reach = melee ? weapon.range : d.range;
      const inReach = [...monstersOfPlayer(game, p).values()].filter((m) => m.hp > 0 && !m.hidden && Math.hypot(m.x - p.x, m.y - p.y) <= reach + monsterRadius(m.kind));
      const open = inReach;
      if (!open.length) {
        refuse(game, s, p, 'Không có quái trong tầm');
        return false;
      }
      const mon = open.find((m) => m.id === targetId) ?? open.reduce((a, b) => (Math.hypot(b.x - aimX, b.y - aimY) < Math.hypot(a.x - aimX, a.y - aimY) ? b : a));
      p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
      if (!d.mult.length) {
        // Hunter's mark: no damage, the status at once.
        game.sendNear(mon.x, mon.y, { t: 'fx', kind: 'text', x: round2(mon.x), y: round2(mon.y - 1), text: `${d.icon}` }, zone);
        statusOnMonster(game, p, d, rank, mon, 0);
        return true;
      }
      let skillMult = mult * (d.bossMult && isBossKind(mon.kind) ? d.bossMult : 1);
      if (d.executeBelow && mon.hp < mon.maxHp * d.executeBelow) skillMult *= d.executeMult ?? 1;
      if (!melee) {
        // Poison thorn, lightning, soul bolt (a bolt), poison arrow, apex predator (an arrow): damage and status on arrival.
        const bow = d.needs === 'bow';
        const hit = playerHit(game, p, skillMult, undefined, { type, target: mon, magicBase });
        const speed = bow ? (weapon.ranged?.speed ?? COMBAT.arrowSpeed) : THORN_SPEED;
        fireArrow(game, p, mon, hit.amount, hit.crit, speed, reach, true, bow ? 'arrow' : 'bolt', (m) => statusOnMonster(game, p, d, rank, m, hit.amount));
        return true;
      }
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'slash', x: round2(p.x), y: round2(p.y), a: round2(p.a), r: round2(reach) }, zone);
      const hit = meleeHit(game, session, p, mon, skillMult, { type, ignoreArmor: d.id === 'shield_breaker' });
      statusOnMonster(game, p, d, rank, mon, hit.amount);
      return true;
    }
    case 'around': {
      const radius = atRank(d.radius, rank);
      p.a = aimA;
      const list = [...monstersOfPlayer(game, p).values()].filter((m) => m.hp > 0 && Math.hypot(m.x - p.x, m.y - p.y) <= radius + monsterRadius(m.kind));
      if (!d.mult.length) {
        // Taunt: every monster around attacks only the caster; the caster is guarded.
        game.sendNear(p.x, p.y, { t: 'fx', kind: 'aura', x: round2(p.x), y: round2(p.y), r: radius }, zone);
        for (const m of list) statusOnMonster(game, p, d, rank, m, 0);
        statusOnPlayer(game, p, d, rank, p);
        return true;
      }
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'burst', x: round2(p.x), y: round2(p.y), r: radius }, zone);
      for (const m of list) {
        const hit = meleeHit(game, session, p, m, mult, { type, magicBase, knockback: d.id === 'whirlwind' ? WHIRLWIND_KNOCKBACK : 0 });
        statusOnMonster(game, p, d, rank, m, hit.amount);
      }
      // Soul harvest: a buff on the caster too (regen).
      statusOnPlayer(game, p, d, rank, p);
      return true;
    }
    case 'direction': {
      p.a = aimA;
      // Bow skills: the bow's arrow speed and the ranger's range bonus. Round B thrown skills without ammo (rock toss,
      // throwing knives) fly like arrows.
      const bow = d.needs === 'bow';
      const speed = bow ? (weapon.ranged?.speed ?? COMBAT.arrowSpeed) : COMBAT.arrowSpeed;
      const range = d.range + (bow ? p.power.rangeBonus : 0);
      const fxKind: 'arrow' | 'bolt' = bow || d.arrows ? 'arrow' : 'bolt';
      const list = [...monstersOfPlayer(game, p).values()].filter((m) => !m.hidden);
      const onLand = (m: Monster, amount: number): void => {
        statusOnMonster(game, p, d, rank, m, amount);
        if (type === 'melee') onMeleeLanded(game, p, m, amount);
      };
      if (d.pierce) {
        // Piercing arrow: one arrow along the line, through up to `pierce` monsters, each next one × falloff^i.
        const max = atRank(d.pierce, rank);
        const hits = alongRay(list, p.x, p.y, ux, uy, range).slice(0, max);
        const end = hits.length >= max ? hits[hits.length - 1].t : range;
        arrowFx(game, p, p.x + ux * end, p.y + uy * end, speed, fxKind);
        const falloff = d.pierceFalloff ?? 1;
        hits.forEach((h, i) => {
          const hit = playerHit(game, p, mult * falloff ** i, undefined, { type, target: h.m, magicBase });
          fireArrow(game, p, h.m, hit.amount, hit.crit, speed, range, false, fxKind, (m) => onLand(m, hit.amount));
        });
        return true;
      }
      // Multi shot: arrows fanned over spreadDeg, each hits the first monster along its own ray.
      const n = Math.max(1, atRank(d.arrows, rank));
      const spread = ((d.spreadDeg ?? 0) * Math.PI) / 180;
      for (let i = 0; i < n; i++) {
        const a = aimA + (n > 1 ? spread * (i / (n - 1) - 0.5) : 0);
        const first = alongRay(list, p.x, p.y, Math.cos(a), Math.sin(a), range)[0];
        if (!first) {
          arrowFx(game, p, p.x + Math.cos(a) * range, p.y + Math.sin(a) * range, speed, fxKind);
          continue;
        }
        const hit = playerHit(game, p, mult, undefined, { type, target: first.m, magicBase });
        fireArrow(game, p, first.m, hit.amount, hit.crit, speed, range, true, fxKind, (m) => onLand(m, hit.amount));
      }
      return true;
    }
    case 'point': {
      p.a = aimA;
      const dist = Math.min(d.range, Math.hypot(aimX - p.x, aimY - p.y));
      const tx = p.x + ux * dist;
      const ty = p.y + uy * dist;
      const radius = atRank(d.radius, rank);
      if (d.allies) {
        // Healing circle: every player in the circle (caster included) heals at once, then regen.
        game.sendNear(tx, ty, { t: 'fx', kind: 'heal_area', x: round2(tx), y: round2(ty), r: radius, dur: atRank(d.selfStatus?.dur, rank) }, zone);
        for (const q of playersAround(game, p, tx, ty, radius)) {
          cleanseOn(game, d, q);
          if (d.heal) healPlayer(game, p, q, atRank(d.heal, rank) * lvMult * q.eff.maxHp);
          statusOnPlayer(game, p, d, rank, q);
        }
        return true;
      }
      const chance = playerCritChance(game, p);
      const blast = (): void => {
        const map = zone ? game.dungeons.monstersOf(zone) : game.monsters;
        if (!map) return;
        for (const m of [...map.values()]) {
          if (map.get(m.id) !== m || m.hp <= 0 || Math.hypot(m.x - tx, m.y - ty) > radius + monsterRadius(m.kind)) continue;
          const hit = playerHit(game, p, mult, rollCrit(chance), { type, target: m, magicBase });
          damageMonster(game, m, hit.amount, { player: p, session: game.sessionOf(p.key) ?? null }, true, hit.crit);
          statusOnMonster(game, p, d, rank, m, hit.amount);
        }
      };
      if (d.needs === 'bow') {
        // Explosive arrow: flies to the aim point (clamped to range), then hits everything within radius there.
        const dur = arrowFx(game, p, tx, ty, weapon.ranged?.speed ?? COMBAT.arrowSpeed);
        game.projectiles.add(dur, () => {
          game.sendNear(tx, ty, { t: 'fx', kind: 'burst', x: round2(tx), y: round2(ty), r: radius }, zone);
          blast();
        });
        return true;
      }
      // Magic at the point, at once: nature burst ('burst'), entangling roots ('roots').
      const fxKind = d.status?.id === 'root' ? 'roots' : 'burst';
      game.sendNear(tx, ty, { t: 'fx', kind: fxKind, x: round2(tx), y: round2(ty), r: radius, dur: d.status ? atRank(d.status.dur, rank) : undefined }, zone);
      blast();
      return true;
    }
    case 'dash': {
      const dist = atRank(d.dash, rank);
      const fx = p.x;
      const fy = p.y;
      p.a = aimA;
      dashPlayer(game, p, ux, uy, dist);
      game.sendNear(fx, fy, { t: 'fx', kind: 'dash', x: round2(fx), y: round2(fy), x2: round2(p.x), y2: round2(p.y), dur: 0.25 }, zone);
      game.send(s, { t: 'correct', x: p.x, y: p.y });
      statusOnPlayer(game, p, d, rank, p);
      return true;
    }
    case 'aura': {
      const radius = atRank(d.radius, rank);
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'aura', x: round2(p.x), y: round2(p.y), r: radius }, zone);
      for (const q of playersAround(game, p, p.x, p.y, radius)) {
        cleanseOn(game, d, q);
        statusOnPlayer(game, p, d, rank, q);
      }
      return true;
    }
    case 'self': {
      // Restore and / or heal (second wind, emergency heal; round B: timeless does both, forest embrace heals + regen).
      // Refused only when nothing would change (full stamina / hp and no status to put on).
      const gain = d.restore ? Math.min(p.eff.maxStamina - p.stamina, p.eff.maxStamina * atRank(d.restore, rank) * lvMult) : 0;
      const canRestore = gain >= 0.5;
      const canHeal = !!d.heal && p.eff.maxHp - p.hp >= 0.5;
      if ((d.restore || d.heal) && !canRestore && !canHeal && !d.selfStatus) {
        refuse(game, s, p, d.restore && d.heal ? 'Máu và thể lực đã đầy' : d.heal ? 'Máu đã đầy' : 'Thể lực đã đầy');
        return false;
      }
      if (canRestore) {
        p.stamina += gain;
        game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `${d.icon} +${Math.round(gain)} thể lực` });
      }
      if (canHeal) healPlayer(game, p, p, p.eff.maxHp * atRank(d.heal, rank) * lvMult);
      if (d.selfStatus) {
        // Spirit companion: the status power is the rank's damage multiplier (status.ts spiritStrike).
        const power = d.selfStatus.id === 'spirit' ? mult : undefined;
        statusOnPlayer(game, p, d, rank, p, power);
        if (d.selfStatus.id === 'focus') {
          const bonus = statusPower(p.status, 'focus', game.world.simTime);
          game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 1), text: `${d.icon} +${Math.round(bonus * 100)}% chí mạng` }, zone);
        }
        return true;
      }
      return canRestore || canHeal;
    }
  }
}
