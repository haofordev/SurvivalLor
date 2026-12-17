/**
 * Active skills (kỹ năng, shared/skills.ts): C2S skill / skillLearn / skillReset / skillBar, and SelfState fields.
 *
 * The server validates every cast (the rules in the header of shared/skills.ts): alive, the slot holds a learned
 * skill, level ≥ unlockLevel, the skill's own cooldown and the global cooldown (SKILL_GCD_SEC), the held weapon
 * (`needs`), stamina, ammo, a target in range, and fences (melee skills never cross an intact fence, like normal
 * hits; bow skills shoot over them). Damage goes through playerHit (shared playerHitDamage with skillMult), so
 * crits, gear, talents and the night fog apply exactly as for normal hits. Bow skills fly like normal arrows
 * (projectiles.ts): their damage lands on arrival. Works on dungeon floors too (their own monster map).
 *
 * Cooldowns are world time (simTime). A cast also starts the weapon's normal hit cooldown.
 */
import {
  ITEMS,
  SKILLS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_IDS,
  atRank,
  canLearnSkill,
  countItem,
  fenceSeparates,
  isSkillId,
  removeItem,
  sanitizeSkillBar,
  skillPointsForLevel,
  skillPointsSpent,
  weaponStats,
  type SelfState,
  type SkillDef,
  type SkillId,
} from '../../shared/index';
import { isBossKind, playerCritChance, playerHit, rollCrit, damageMonster } from './combat';
import type { Game, Session } from './game';
import { monsterRadius, type Monster } from './monsters';
import { heldItem, meleeHit, zoneOf, type Player } from './players';
import { arrowFx, fireArrow } from './projectiles';
import { isInt, isNum, round2 } from './util';

/** A cast this close to the end of a cooldown is accepted (network jitter, like HIT_TOLERANCE_MS). */
const CD_TOLERANCE_SEC = 0.05;
/** Half width of an arrow's path (piercing arrow, multi shot): a monster is hit if its circle comes this close. */
const ARROW_HALF_WIDTH = 0.25;
/** Refused-cast toasts at most this often (ms). */
const TOAST_GAP_MS = 400;

type Msg = Record<string, unknown>;

export function skillPoints(p: Player): number {
  return Math.max(0, skillPointsForLevel(p.level) - skillPointsSpent(p.skills));
}

/** The SelfState skill fields of `p` at world time `now`. */
export function skillSelfState(p: Player, now: number): Pick<SelfState, 'skills' | 'skillPoints' | 'skillBar' | 'skillCd' | 'focus'> {
  const out: Pick<SelfState, 'skills' | 'skillPoints' | 'skillBar' | 'skillCd' | 'focus'> = {
    skills: p.skills,
    skillPoints: skillPoints(p),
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
  if (p.focusUntil > now && !p.dead) out.focus = Math.ceil((p.focusUntil - now) * 10) / 10;
  return out;
}

function refuse(game: Game, s: Session, p: Player, text: string): void {
  const now = performance.now();
  if (now - p.lastSkillToastAt < TOAST_GAP_MS) return;
  p.lastSkillToastAt = now;
  game.toast(s, text, 'error');
}

// ---------------------------------------------------------------- Learning and the bar

export function handleSkillLearn(game: Game, s: Session, p: Player, m: Msg): void {
  if (!isSkillId(m.id)) return;
  const id = m.id;
  const d = SKILLS[id];
  const rank = p.skills[id] ?? 0;
  if (!canLearnSkill(id, p.level, p.skills)) {
    if (rank >= d.maxRank) game.toast(s, `${d.icon} ${d.name} đã đạt bậc tối đa`, 'error');
    else if (p.level < d.unlockLevel) game.toast(s, `${d.icon} ${d.name} mở ở cấp ${d.unlockLevel}`, 'error');
    else game.toast(s, 'Hết điểm kỹ năng: lên cấp để có thêm', 'error');
    return;
  }
  p.skills = { ...p.skills, [id]: rank + 1 };
  // A newly learned skill goes into the first empty bar slot, if any.
  if (!p.skillBar.includes(id)) {
    const free = p.skillBar.indexOf(null);
    if (free >= 0) {
      const bar = [...p.skillBar];
      bar[free] = id;
      p.skillBar = sanitizeSkillBar(bar, p.skills);
    }
  }
  game.toast(s, `Đã học ${d.icon} ${d.name} bậc ${rank + 1}`);
}

export function handleSkillReset(game: Game, s: Session, p: Player): void {
  if (skillPointsSpent(p.skills) === 0) {
    game.toast(s, 'Bạn chưa học kỹ năng nào', 'error');
    return;
  }
  // Cooldowns keep running (no free reset of them); Battle Focus already active stays until it ends.
  p.skills = {};
  p.skillBar = Array<SkillId | null>(SKILL_BAR_SIZE).fill(null);
  game.toast(s, `Đã đặt lại kỹ năng (${skillPoints(p)} điểm)`);
}

export function handleSkillBar(_game: Game, _s: Session, p: Player, m: Msg): void {
  if (!Array.isArray(m.bar)) return;
  p.skillBar = sanitizeSkillBar(m.bar, p.skills);
}

// ---------------------------------------------------------------- Casting

/** The monster map of the player's own map (dungeon floor or open world). */
function monstersNear(game: Game, p: Player): Map<string, Monster> {
  const z = zoneOf(p);
  return (z ? game.dungeons.monstersOf(z) : game.monsters) ?? new Map();
}

/** Melee across an intact fence (open world only). */
function fenced(game: Game, p: Player, m: Monster): boolean {
  return !p.dungeon && fenceSeparates(game.world.byType('core'), p.x, p.y, m.x, m.y);
}

/** Monsters along the ray from (x, y) in direction (ux, uy) up to `range`, nearest first, with their distance. */
function alongRay(list: Iterable<Monster>, x: number, y: number, ux: number, uy: number, range: number): { m: Monster; t: number }[] {
  const hits: { m: Monster; t: number }[] = [];
  for (const m of list) {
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
  if (p.level < d.unlockLevel) {
    refuse(game, s, p, `${d.icon} ${d.name} mở ở cấp ${d.unlockLevel}`);
    return;
  }
  const now = game.world.simTime;
  const ready = Math.max(p.skillReady[id] ?? -1e9, p.gcdUntil);
  if (now < ready - CD_TOLERANCE_SEC) {
    refuse(game, s, p, `${d.icon} ${d.name} đang hồi (${Math.ceil(ready - now)} giây)`);
    return;
  }
  const held = heldItem(p);
  const weapon = weaponStats(held);
  if (d.needs === 'bow' && !weapon.ranged) {
    refuse(game, s, p, `${d.icon} ${d.name} cần cầm cung 🏹`);
    return;
  }
  if (d.needs === 'melee' && weapon.ranged) {
    refuse(game, s, p, `${d.icon} ${d.name} là kỹ năng cận chiến: cầm vũ khí cận chiến`);
    return;
  }
  const stamina = atRank(d.stamina, rank);
  if (p.stamina < stamina) {
    refuse(game, s, p, 'Hết thể lực');
    return;
  }
  const ammoNeed = atRank(d.ammo, rank);
  const ammo = weapon.ranged?.ammo;
  if (ammoNeed > 0 && (!ammo || countItem(p.inv, ammo) < ammoNeed)) {
    refuse(game, s, p, `Cần ${ammoNeed} ${ammo ? ITEMS[ammo].name.toLowerCase() : 'mũi tên'}: chế tạo thêm (C)`);
    return;
  }
  const aimX = msg.x;
  const aimY = msg.y;
  const ok = cast(game, s, p, d, rank, aimX, aimY, typeof msg.id === 'string' ? msg.id : undefined);
  if (!ok) return;
  // Paid only for a cast that happened.
  if (stamina > 0) {
    p.stamina = Math.max(0, p.stamina - stamina);
    p.lastHitSim = now;
  }
  if (ammoNeed > 0 && ammo) removeItem(p.inv, ammo, ammoNeed);
  p.skillReady[id] = now + atRank(d.cooldown, rank);
  p.gcdUntil = now + SKILL_GCD_SEC;
  p.lastHitAt = performance.now(); // the weapon's normal hit cooldown starts too
  p.cast = id;
  p.castN++;
}

/** Runs the skill's effect; false (after a toast) = nothing happened, nothing is paid. */
function cast(game: Game, s: Session, p: Player, d: SkillDef, rank: number, aimX: number, aimY: number, targetId?: string): boolean {
  const zone = zoneOf(p);
  const mult = atRank(d.mult, rank);
  const weapon = weaponStats(heldItem(p));
  const aimA = Math.hypot(aimX - p.x, aimY - p.y) > 1e-3 ? Math.atan2(aimY - p.y, aimX - p.x) : p.a;
  const ux = Math.cos(aimA);
  const uy = Math.sin(aimA);

  switch (d.target) {
    case 'enemy': {
      // One monster in melee reach: the targeted one, else the one nearest the aim point.
      const reach = d.range > 0 ? d.range : weapon.range;
      const inReach = [...monstersNear(game, p).values()].filter((m) => Math.hypot(m.x - p.x, m.y - p.y) <= reach + monsterRadius(m.kind));
      const open = inReach.filter((m) => !fenced(game, p, m));
      if (!open.length) {
        refuse(game, s, p, inReach.length ? 'Không đánh xuyên hàng rào được' : 'Không có quái trong tầm');
        return false;
      }
      const mon = open.find((m) => m.id === targetId) ?? open.reduce((a, b) => (Math.hypot(b.x - aimX, b.y - aimY) < Math.hypot(a.x - aimX, a.y - aimY) ? b : a));
      p.a = Math.atan2(mon.y - p.y, mon.x - p.x);
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'slash', x: round2(p.x), y: round2(p.y), a: round2(p.a), r: round2(reach) }, zone);
      meleeHit(game, s, p, mon, mult * (d.bossMult && isBossKind(mon.kind) ? d.bossMult : 1));
      return true;
    }
    case 'around': {
      const radius = atRank(d.radius, rank);
      p.a = aimA;
      game.sendNear(p.x, p.y, { t: 'fx', kind: 'burst', x: round2(p.x), y: round2(p.y), r: radius }, zone);
      const hits = [...monstersNear(game, p).values()].filter((m) => Math.hypot(m.x - p.x, m.y - p.y) <= radius + monsterRadius(m.kind) && !fenced(game, p, m));
      for (const m of hits) meleeHit(game, s, p, m, mult);
      return true;
    }
    case 'direction': {
      p.a = aimA;
      const speed = weapon.ranged?.speed ?? 14;
      const range = d.range;
      const list = [...monstersNear(game, p).values()];
      if (d.pierce) {
        // Piercing arrow: one arrow along the line, through up to `pierce` monsters, each next one × falloff^i.
        const max = atRank(d.pierce, rank);
        const hits = alongRay(list, p.x, p.y, ux, uy, range).slice(0, max);
        const end = hits.length >= max ? hits[hits.length - 1].t : range;
        arrowFx(game, p, p.x + ux * end, p.y + uy * end, speed);
        const falloff = d.pierceFalloff ?? 1;
        hits.forEach((h, i) => {
          const hit = playerHit(game, p, mult * falloff ** i);
          fireArrow(game, p, h.m, hit.amount, hit.crit, speed, range, false);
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
          arrowFx(game, p, p.x + Math.cos(a) * range, p.y + Math.sin(a) * range, speed);
          continue;
        }
        const hit = playerHit(game, p, mult);
        fireArrow(game, p, first.m, hit.amount, hit.crit, speed, range);
      }
      return true;
    }
    case 'point': {
      // Explosive arrow: flies to the aim point (clamped to range), then hits everything within radius there.
      p.a = aimA;
      const dist = Math.min(d.range, Math.hypot(aimX - p.x, aimY - p.y));
      const tx = p.x + ux * dist;
      const ty = p.y + uy * dist;
      const radius = atRank(d.radius, rank);
      const speed = weapon.ranged?.speed ?? 14;
      // Numbers fixed at the shot (fog where the archer stands, the bow held now); each target rolls its own crit.
      const normal = playerHit(game, p, mult, false).amount;
      const critAmt = playerHit(game, p, mult, true).amount;
      const chance = playerCritChance(game, p);
      const dur = arrowFx(game, p, tx, ty, speed);
      game.projectiles.add(dur, () => {
        game.sendNear(tx, ty, { t: 'fx', kind: 'burst', x: round2(tx), y: round2(ty), r: radius }, zone);
        const map = zone ? game.dungeons.monstersOf(zone) : game.monsters;
        if (!map) return;
        for (const m of [...map.values()]) {
          if (map.get(m.id) !== m || Math.hypot(m.x - tx, m.y - ty) > radius + monsterRadius(m.kind)) continue;
          const crit = rollCrit(chance);
          damageMonster(game, m, crit ? critAmt : normal, { player: p, session: game.sessionOf(p.key) ?? null }, true, crit);
        }
      });
      return true;
    }
    case 'self': {
      if (d.restore) {
        const gain = Math.min(p.eff.maxStamina - p.stamina, p.eff.maxStamina * atRank(d.restore, rank));
        if (gain < 0.5) {
          refuse(game, s, p, 'Thể lực đã đầy');
          return false;
        }
        p.stamina += gain;
        game.send(s, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y), text: `${d.icon} +${Math.round(gain)} thể lực` });
        return true;
      }
      if (d.heal) {
        const gain = Math.min(p.eff.maxHp - p.hp, p.eff.maxHp * atRank(d.heal, rank));
        if (gain < 0.5) {
          refuse(game, s, p, 'Máu đã đầy');
          return false;
        }
        p.hp += gain;
        game.sendNear(p.x, p.y, { t: 'fx', kind: 'heal', x: round2(p.x), y: round2(p.y), amount: Math.round(gain) }, zone);
        return true;
      }
      if (d.critBonus) {
        p.focusBonus = atRank(d.critBonus, rank);
        p.focusUntil = game.world.simTime + atRank(d.duration, rank);
        game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 1), text: `${d.icon} +${Math.round(p.focusBonus * 100)}% chí mạng` }, zone);
        return true;
      }
      return false;
    }
  }
}
