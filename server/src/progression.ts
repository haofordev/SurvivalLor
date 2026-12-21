/**
 * Tiered progression on the server (2026-12-18, "Class, Talent & Skill Progression F → SSS"; rules in
 * shared/progression.ts, tiers.ts, classes.ts, awakening.ts, skills.ts, scrolls.ts):
 * - applyWheel: the result of the awakening wheels (spun by the player: spin.ts) goes into the talents;
 * - the admin progression tools (AdminCommand grantClass / setRank / addMastery / grantSkill / grantTalent /
 *   addEssence / resetWheel / inspect) on an online player by username or nickname.
 */
import {
  CLASSES,
  CLASS_STAGE,
  FEAT_IDS,
  SMITH_MAX,
  FEAT_NAMES,
  NO_CLASS_NAME,
  evolutionTo,
  lineTo,
  masteryAdd,
  masteryNext,
  SKILLS,
  SKILL_MAX_LEVEL,
  TALENTS,
  TIERS,
  isClassId,
  isSkillId,
  isTier,
  maxTier,
  skillOwnable,
  talentLabel,
  countItem,
  type ClassId,
  type SkillId,
  type TalentId,
  type Tier,
} from '../../shared/index';
import { autoBar, learnFirstSkill, setLine } from './classes';
import type { Game, Session } from './game';
import { log } from './log';
import { cleanAlloc, refreshEffects, refreshPower, type Player } from './players';
import { ALL_PLANS, isPlanId, learnPlan } from './smithing';
import { hasKey, isInt } from './util';

/** The two spins' result (spin.ts): the talent's owned and base tier become at least the tier. */
export function applyWheel(p: Player, r: { talent: TalentId; tier: Tier }): void {
  const cur = p.talents[r.talent];
  const base = p.talentBase[r.talent];
  p.talents = { ...p.talents, [r.talent]: cur ? maxTier(cur, r.tier) : r.tier };
  p.talentBase = { ...p.talentBase, [r.talent]: base ? maxTier(base, r.tier) : r.tier };
  p.wheel = r;
  p.wheelSeen = false;
  p.wheelTier = null;
  refreshEffects(p);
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

/**
 * Admin grantClass: extends the line when `cls` evolves from the current class, else replaces it with the canonical line
 * to `cls`. Learns the first skill of every class added. Without a rank / mastery yet: rank F, mastery level 1.
 */
export function grantClass(p: Player, cls: ClassId): void {
  if (p.cls !== cls) {
    const from = evolutionTo(cls)?.from ?? [];
    const line = p.cls && from.includes(p.cls) ? [...p.line, cls] : lineTo(cls);
    const added = line.filter((c) => !p.line.includes(c));
    setLine(p, line);
    for (const c of added) learnFirstSkill(p, c);
  }
  p.rank ??= 'F';
  if (p.mastery.level < 1) p.mastery = { level: 1, xp: 0 };
}

/** Admin resetWheel: back to a Survivor (class, line, rank, mastery and class skills gone, wheel unspun); talents stay. */
export function resetAwakening(p: Player): void {
  setLine(p, []);
  p.rank = null;
  p.mastery = { level: 0, xp: 0 };
  p.alloc = cleanAlloc(p, p.alloc);
  p.wheel = null;
  p.wheelSeen = false;
  p.wheelTier = null;
  p.spin = null;
}

/** Sets an owned skill's level (0 = remove, also from the bar). Ignores the class lock and the level requirement. */
export function setSkillLevel(p: Player, id: SkillId, level: number): void {
  const skills = { ...p.skills };
  if (level <= 0) {
    delete skills[id];
    p.skills = skills;
    p.skillBar = p.skillBar.map((x) => (x === id ? null : x));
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
  lines.push(`Lớp: ${p.cls ? `${p.line.map((c) => CLASSES[c].name).join(' → ')} (giai đoạn ${CLASS_STAGE[p.cls]})` : NO_CLASS_NAME} · bậc lớp: ${p.rank ?? 'chưa có'} · thông thạo: ${p.mastery.level} (${Math.floor(p.mastery.xp)}/${masteryNext(p.mastery.level)})`);
  lines.push(`Thành tích: ${FEAT_IDS.map((f) => `${FEAT_NAMES[f]} ${p.feats[f] ?? 0}`).join(' · ')}`);
  const sk = (Object.keys(p.skills) as SkillId[]).map((id) => `${SKILLS[id].icon}${SKILLS[id].name} ${SKILLS[id].tier} Lv${p.skills[id]}`);
  lines.push(`Kỹ năng: ${sk.join(', ') || 'không'}`);
  lines.push(`Thanh kỹ năng: ${p.skillBar.map((x) => (x ? SKILLS[x].name : '—')).join(' | ')}`);
  const tal = (Object.keys(p.talents) as TalentId[]).map((id) => `${talentLabel(id, p.talents[id]!)}${p.talentBase[id] ? ` [gốc ${p.talentBase[id]}]` : ''}`);
  lines.push(`Thiên phú: ${tal.join(', ') || 'không'}`);
  lines.push(`Vòng quay: ${p.wheel ? `${talentLabel(p.wheel.talent, p.wheel.tier)}${p.wheelSeen ? '' : ' (chưa xem)'}` : 'chưa quay'}`);
  lines.push(`Tinh hoa: ${p.essence} ✨ · Mảnh kỹ năng: ${countItem(p.inv, 'skill_fragment')} 🧩`);
  lines.push(`Thợ rèn: cấp ${p.smith.level} · ${p.plans.size} bản vẽ${p.owed.length ? ` · ${p.owed.length} món đang giữ hộ` : ''}`);
  return lines.join('\n');
}

const PROGRESSION_CMDS = new Set(['grantClass', 'setRank', 'addMastery', 'grantSkill', 'grantTalent', 'addEssence', 'resetWheel', 'inspect', 'setSmith', 'givePlan']);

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
      grantClass(p, m.cls);
      done(`Đã đặt lớp ${CLASSES[m.cls].name} cho ${who} (bậc lớp ${p.rank})`, `grantClass ${m.cls}`);
      game.story.check(p);
      return true;
    }
    case 'setRank': {
      if (!isTier(m.rank)) return bad(game, s, 'Bậc không hợp lệ');
      if (!p.cls) return bad(game, s, `${who} chưa thức tỉnh`);
      p.rank = m.rank;
      done(`Đã đặt bậc lớp ${m.rank} cho ${who}`, `setRank ${m.rank}`);
      return true;
    }
    case 'addMastery': {
      if (!isInt(m.xp) || m.xp < 1 || m.xp > 1_000_000) return bad(game, s, 'Số XP thông thạo không hợp lệ');
      if (!p.cls) return bad(game, s, `${who} chưa thức tỉnh`);
      masteryAdd(p.mastery, m.xp);
      done(`${who} giờ có thông thạo lớp cấp ${p.mastery.level}`, `addMastery ${m.xp}`);
      return true;
    }
    case 'grantSkill': {
      if (!isSkillId(m.skill)) return bad(game, s, 'Kỹ năng không hợp lệ');
      if (!isInt(m.level) || m.level < 0 || m.level > SKILL_MAX_LEVEL) return bad(game, s, `Cấp kỹ năng phải từ 0 đến ${SKILL_MAX_LEVEL}`);
      const id = m.skill;
      setSkillLevel(p, id, m.level);
      const note = m.level > 0 && !skillOwnable(id, p.line) ? ` (không thuộc dòng lớp: kỹ năng mất khi tải lại)` : '';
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
      resetAwakening(p);
      done(`${who} trở lại làm ${NO_CLASS_NAME}: được Thức tỉnh và quay lại vòng quay`, 'resetWheel');
      return true;
    }
    // Blacksmithing (smithing.ts, 2026-12-21)
    case 'setSmith': {
      if (!isInt(m.level) || m.level < 1 || m.level > SMITH_MAX) return bad(game, s, `Cấp thợ rèn phải từ 1 đến ${SMITH_MAX}`);
      p.smith = { level: m.level, xp: 0 };
      done(`Đã đặt ${who} thành thợ rèn cấp ${m.level}`, `setSmith ${m.level}`);
      return true;
    }
    case 'givePlan': {
      if (m.plan !== 'all' && !isPlanId(m.plan)) return bad(game, s, 'Bản vẽ không hợp lệ');
      const n = (m.plan === 'all' ? ALL_PLANS : [m.plan]).filter((id) => learnPlan(p, id)).length;
      done(`Đã dạy ${who} ${n} bản vẽ`, `givePlan ${m.plan}`);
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
