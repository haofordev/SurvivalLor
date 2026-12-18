/**
 * Tiered progression on the server (2026-12-18, round A of "Class, Talent & Skill Progression F → SSS"; rules in
 * shared/progression.ts, tiers.ts, classes.ts, skills.ts, scrolls.ts):
 * - the starting Talent Wheel (C2S wheelSpin / wheelSeen): one spin per character, rolled here, SAVED (world.json)
 *   before the S2C wheel goes out, so a reconnect can never re-roll;
 * - the admin progression tools (AdminCommand grantClass / revokeClass / grantSkill / grantTalent / addEssence /
 *   resetWheel / inspect) on an online player by username or nickname.
 */
import {
  CLASSES,
  SKILLS,
  SKILL_MAX_LEVEL,
  TALENTS,
  TIERS,
  isClassId,
  isSkillId,
  isTier,
  maxTier,
  rollWheel,
  sanitizeSkillBar,
  skillOwnable,
  talentLabel,
  tierIndex,
  countItem,
  type ClassId,
  type SkillId,
  type TalentId,
  type Tier,
} from '../../shared/index';
import { autoBar, switchClass, unlockClass } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import { classKey, refreshEffects, refreshPower, type Player } from './players';
import { hasKey, isInt } from './util';

/** Chat announce for wheel results from this tier up. */
const WHEEL_ANNOUNCE_TIER: Tier = 'A';

/** Rolls the wheel for `p` (no checks): the talent's owned and base tier become at least the rolled tier. */
export function applyWheel(p: Player, rand: () => number = Math.random): { talent: TalentId; tier: Tier } {
  const r = rollWheel(rand);
  const cur = p.talents[r.talent];
  const base = p.talentBase[r.talent];
  p.talents = { ...p.talents, [r.talent]: cur ? maxTier(cur, r.tier) : r.tier };
  p.talentBase = { ...p.talentBase, [r.talent]: base ? maxTier(base, r.tier) : r.tier };
  p.wheel = r;
  p.wheelSeen = false;
  refreshEffects(p);
  return r;
}

/** C2S wheelSpin: the one spin (refused once spun). Saves the world, then answers S2C wheel. */
export async function handleWheelSpin(game: Game, s: Session, p: Player): Promise<void> {
  if (p.wheel) {
    game.toast(s, 'Bạn đã quay Vòng quay thiên phú rồi', 'error');
    return;
  }
  const r = applyWheel(p);
  const def = TALENTS[r.talent];
  log(`${p.name} spun the talent wheel: ${r.talent} ${r.tier}`);
  // Persist before the client sees the result: closing the tab mid-animation must not allow a re-roll.
  const ok = await game.save(false, `wheel ${p.name}`);
  if (!ok) log(`Wheel result of ${p.name} not saved yet (next autosave keeps it)`);
  game.send(s, { t: 'wheel', talent: r.talent, tier: r.tier });
  if (tierIndex(r.tier) >= tierIndex(WHEEL_ANNOUNCE_TIER)) game.systemChat(`🎡 ${p.display} quay được ${def.icon} ${def.name} (${r.tier})!`);
}

/** C2S wheelSeen: the reveal was shown. */
export function handleWheelSeen(p: Player): void {
  if (p.wheel) p.wheelSeen = true;
}

// ---------------------------------------------------------------- Admin

/** An online session by username (case-insensitive) or nickname. */
export function findOnline(game: Game, name: string): Session | undefined {
  const k = name.trim().toLowerCase();
  if (!k) return undefined;
  const direct = game.sessions.get(k);
  if (direct) return direct;
  for (const s of game.sessions.values()) if (s.display.toLowerCase() === k) return s;
  return undefined;
}

/** Removes a class from the unlocked list with its skills and per-class data; the active class falls back. */
export function revokeClass(p: Player, cls: ClassId): void {
  if (!p.classes.includes(cls)) return;
  p.classes = p.classes.filter((c) => c !== cls);
  const skills = { ...p.skills };
  for (const id of Object.keys(skills) as SkillId[]) if (SKILLS[id].tree === cls) delete skills[id];
  p.skills = skills;
  if (p.cls === cls) switchClass(p, p.classes[0] ?? null, false);
  delete p.classAlloc[cls];
  delete p.classBars[cls];
  p.skillBar = sanitizeSkillBar(p.skillBar, p.skills, p.cls);
  for (const k of Object.keys(p.classBars) as (ClassId | 'none')[]) {
    p.classBars[k] = sanitizeSkillBar(p.classBars[k], p.skills, k === 'none' ? null : k);
  }
}

/** Sets an owned skill's level (0 = remove, also from every bar). Ignores the class lock and the level requirement. */
export function setSkillLevel(p: Player, id: SkillId, level: number): void {
  const skills = { ...p.skills };
  if (level <= 0) {
    delete skills[id];
    p.skills = skills;
    p.skillBar = p.skillBar.map((x) => (x === id ? null : x));
    for (const k of Object.keys(p.classBars) as (ClassId | 'none')[]) p.classBars[k] = p.classBars[k]!.map((x) => (x === id ? null : x));
    return;
  }
  skills[id] = Math.min(SKILL_MAX_LEVEL, Math.max(1, Math.floor(level)));
  p.skills = skills;
  autoBar(p, id);
}

/** A readable summary of a player's progression (AdminCommand inspect). */
export function inspectText(p: Player): string {
  const lines: string[] = [];
  lines.push(`${p.display} (${p.name}) · cấp ${p.level}`);
  lines.push(`Lớp: ${p.cls ? CLASSES[p.cls].name : 'không'} · đã mở: ${p.classes.map((c) => CLASSES[c].name).join(', ') || 'không'}`);
  const sk = (Object.keys(p.skills) as SkillId[]).map((id) => `${SKILLS[id].icon}${SKILLS[id].name} ${SKILLS[id].tier} Lv${p.skills[id]}`);
  lines.push(`Kỹ năng: ${sk.join(', ') || 'không'}`);
  lines.push(`Thanh kỹ năng: ${p.skillBar.map((x) => (x ? SKILLS[x].name : '—')).join(' | ')}`);
  const tal = (Object.keys(p.talents) as TalentId[]).map((id) => `${talentLabel(id, p.talents[id]!)}${p.talentBase[id] ? ` [gốc ${p.talentBase[id]}]` : ''}`);
  lines.push(`Thiên phú: ${tal.join(', ') || 'không'}`);
  lines.push(`Vòng quay: ${p.wheel ? `${talentLabel(p.wheel.talent, p.wheel.tier)}${p.wheelSeen ? '' : ' (chưa xem)'}` : 'chưa quay'}`);
  lines.push(`Tinh hoa: ${p.essence} ✨ · Mảnh kỹ năng: ${countItem(p.inv, 'skill_fragment')} 🧩`);
  return lines.join('\n');
}

const PROGRESSION_CMDS = new Set(['grantClass', 'revokeClass', 'grantSkill', 'grantTalent', 'addEssence', 'resetWheel', 'inspect']);

/** Handles a progression AdminCommand; returns false if `m.cmd` is not one of them. */
export function handleProgressionAdmin(game: Game, s: Session, m: Record<string, unknown>): boolean {
  if (typeof m.cmd !== 'string' || !PROGRESSION_CMDS.has(m.cmd)) return false;
  const name = typeof m.name === 'string' ? m.name.trim() : '';
  const target = findOnline(game, name);
  if (!target) {
    game.toast(s, `Không tìm thấy người chơi đang online: ${name}`, 'error');
    return true;
  }
  const p = target.player ?? game.getOrCreatePlayer(target);
  const who = target.display;
  const done = (text: string, logText: string): void => {
    refreshPower(p);
    refreshEffects(p);
    log(`Admin ${s.name}: ${logText} (${target.name})`);
    game.toast(s, text);
  };
  switch (m.cmd) {
    case 'grantClass': {
      if (!isClassId(m.cls)) return bad(game, s, 'Lớp không hợp lệ');
      const cls = m.cls;
      if (!p.classes.includes(cls)) {
        const prev = p.cls;
        unlockClass(p, cls); // makes it active
        if (m.activate !== true) switchClass(p, prev); // keep the class that was active (or none)
      } else if (m.activate === true && p.cls !== cls) switchClass(p, cls);
      done(`Đã mở khóa lớp ${CLASSES[cls].name} cho ${who}${p.cls === cls ? ' (đang dùng)' : ''}`, `grantClass ${cls}`);
      return true;
    }
    case 'revokeClass': {
      if (!isClassId(m.cls)) return bad(game, s, 'Lớp không hợp lệ');
      if (!p.classes.includes(m.cls)) return bad(game, s, `${who} chưa mở khóa lớp ${CLASSES[m.cls].name}`);
      revokeClass(p, m.cls);
      done(`Đã xóa lớp ${CLASSES[m.cls].name} của ${who}`, `revokeClass ${m.cls}`);
      return true;
    }
    case 'grantSkill': {
      if (!isSkillId(m.skill)) return bad(game, s, 'Kỹ năng không hợp lệ');
      if (!isInt(m.level) || m.level < 0 || m.level > SKILL_MAX_LEVEL) return bad(game, s, `Cấp kỹ năng phải từ 0 đến ${SKILL_MAX_LEVEL}`);
      const id = m.skill;
      setSkillLevel(p, id, m.level);
      const note = m.level > 0 && !skillOwnable(id, p.classes) ? ` (lớp ${CLASSES[SKILLS[id].tree as ClassId]?.name ?? ''} chưa mở khóa: kỹ năng mất khi tải lại)` : '';
      done(m.level > 0 ? `Đã đặt ${SKILLS[id].name} cấp ${m.level} cho ${who}${note}` : `Đã xóa ${SKILLS[id].name} của ${who}`, `grantSkill ${id} ${m.level}`);
      return true;
    }
    case 'grantTalent': {
      if (!hasKey(TALENTS, m.talent)) return bad(game, s, 'Thiên phú không hợp lệ');
      const id = m.talent as TalentId;
      const talents = { ...p.talents };
      const base = { ...p.talentBase };
      if (m.tier === null) {
        delete talents[id];
        delete base[id];
      } else if (isTier(m.tier)) {
        talents[id] = m.tier;
        base[id] = m.tier;
      } else return bad(game, s, 'Bậc không hợp lệ');
      p.talents = talents;
      p.talentBase = base;
      done(m.tier ? `Đã đặt ${TALENTS[id].name} ${TIERS[m.tier as Tier].name} cho ${who}` : `Đã xóa ${TALENTS[id].name} của ${who}`, `grantTalent ${id} ${m.tier}`);
      return true;
    }
    case 'addEssence': {
      if (!isInt(m.n) || Math.abs(m.n) > 1_000_000) return bad(game, s, 'Số tinh hoa không hợp lệ');
      p.essence = Math.max(0, p.essence + m.n);
      done(`${who} giờ có ${p.essence} ✨ tinh hoa`, `addEssence ${m.n}`);
      return true;
    }
    case 'resetWheel': {
      p.wheel = null;
      p.wheelSeen = false;
      done(`${who} được quay lại Vòng quay thiên phú`, 'resetWheel');
      return true;
    }
    case 'inspect': {
      game.send(s, { t: 'adminInspect', name: target.name, text: inspectText(p) });
      return true;
    }
  }
  return true;
}

function bad(game: Game, s: Session, text: string): true {
  game.toast(s, text, 'error');
  return true;
}

/** After an admin level change: per-class allocations of inactive classes clamped too. */
export function clampClassAllocs(p: Player, sanitize: (v: unknown) => Player['alloc']): void {
  for (const k of Object.keys(p.classAlloc) as (ClassId | 'none')[]) {
    if (k !== classKey(p.cls)) p.classAlloc[k] = sanitize(p.classAlloc[k]);
  }
}
