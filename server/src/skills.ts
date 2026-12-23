/**
 * Active skills (shared/skills.ts, data in shared/class): C2S skill / skillBar / skillUpgrade / scrollCraft, using a Skill Scroll (C2S use
 * on a sk_* item, useSkillScroll), and SelfState fields. What a cast does is in cast.ts.
 *
 * Skills are OWNED at a level 1..rankSkillMaxLevel(rank) (free with a class, or learned from a scroll; raised with fragments + coins).
 * Casting needs only ownership and the class path (skillAllowed); unlockLevel gates learning from the scroll, not casting.
 *
 * The server validates every cast: alive, the slot holds an owned skill of the path, the skill's own cooldown and the global one
 * (SKILL_GCD_SEC), the held weapon (`needs`), class resource (`spend`), hp cost, stamina, ammo and a target in range. A character's
 * version of a skill (upgrades, ascension) is always read through barSkill.
 *
 * Cooldowns are world time (simTime). A cast also starts the weapon's normal hit cooldown.
 */
import {
  ART_SLOT,
  CAST_LOCK_SEC,
  CLASSES,
  WEAPON_ARTS,
  artRank,
  ITEMS,
  SKILLS,
  DUPLICATE_FRAGMENTS,
  SCROLL_CRAFT_FRAGMENTS,
  SKILL_BAR_SIZE,
  SKILL_GCD_SEC,
  SKILL_MAX_LEVEL,
  CLASS_CHANGE_COMBAT_SEC,
  MASTERY_XP,
  rankSkillMaxLevel,
  TIERS,
  addItem,
  atRank,
  barSkill,
  countItem,
  isSkillId,
  removeItem,
  sanitizeSkillBar,
  skillAllowed,
  skillDamageType,
  skillLearnBlock,
  skillLevelCd,
  skillOwnable,
  skillScrollItem,
  skillUpgradeCost,
  weaponDamageType,
  weaponStats,
  type SelfState,
  type ClassId,
  type SkillDef,
  scrollMadeAt,
  stationNeedText,
  stationServes,
  type SkillId,
  type SkillRanks,
} from '../../shared/index';
import { runCast } from './cast';
import type { Game, Session } from './game';
import { log } from './log';
import { classesOf } from './scrollDrops';
import { mayCast, startCast } from './action';
import { attackCooldownMult, usableHeld, type Player } from './players';
import { addPoints, pointsOf, resourceEvent, takePoints } from './resource';
import { sinceCombat } from './classes';
import { giveMastery } from './mastery';
import { levelNear, refuseBlocks } from './stations';
import { isInt, isNum } from './util';

/** A cast this close to the end of a cooldown is accepted (network jitter, like HIT_TOLERANCE_MS). */
const CD_TOLERANCE_SEC = 0.05;
/** Refused-cast toasts at most this often (ms). */
const TOAST_GAP_MS = 400;

type Msg = Record<string, unknown>;

/** The SelfState skill fields of `p` at world time `now`. */
export function skillSelfState(p: Player, now: number): Pick<SelfState, 'skills' | 'skillBar' | 'skillCd'> {
  const out: Pick<SelfState, 'skills' | 'skillBar' | 'skillCd'> = {
    skills: p.skills,
    skillBar: p.skillBar,
  };
  const cd: Partial<Record<SkillId, number>> = {};
  let any = false;
  for (const id of Object.keys(p.skills)) {
    const left = Math.max((p.skillReady[id] ?? -1e9) - now, p.gcdUntil - now);
    if (left > 0.01) {
      cd[id] = Math.ceil(left * 10) / 10;
      any = true;
    }
  }
  const cat = weaponStats(usableHeld(p)?.item ?? null).cat;
  if (cat) {
    const id = WEAPON_ARTS[cat].id;
    const left = Math.max((p.skillReady[id] ?? -1e9) - now, p.gcdUntil - now);
    if (left > 0.01) {
      cd[id] = Math.ceil(left * 10) / 10;
      any = true;
    }
  }
  if (any) out.skillCd = cd;
  return out;
}

function refuse(game: Game, s: Session, p: Player, text: string): void {
  const now = performance.now();
  if (now - p.lastSkillToastAt < TOAST_GAP_MS) return;
  p.lastSkillToastAt = now;
  game.toast(s, text, 'error');
}

/** Skill stamina after the passives. */
export function skillStamina(p: Player, d: SkillDef, rank: number): number {
  const base = atRank(d.stamina, rank);
  return base > 0 ? Math.max(1, Math.round(base * p.power.skillStaminaMult)) : 0;
}

/** Skill cooldown at level `rank` (× skillLevelCd above the table) × skillCdMult, and × magicCdMult for magic skills. */
export function skillCooldown(p: Player, d: SkillDef, rank: number): number {
  const type = skillDamageType(d, weaponDamageType(weaponStats(usableHeld(p)?.item ?? null)));
  return atRank(d.cooldown, rank) * skillLevelCd(d, rank) * p.power.skillCdMult * (type === 'magic' ? p.power.magicCdMult : 1);
}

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
    const cls = CLASSES[d.tree];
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
    const cls = CLASSES[d.tree];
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
  game.toast(s, `📃 Đã chế ${ITEMS[item].name} (−${need} 🧩): chuột phải trong túi để học`);
  log(`${p.name} crafted scroll ${item}`);
}

export function handleSkillBar(_game: Game, _s: Session, p: Player, m: Msg): void {
  if (!Array.isArray(m.bar)) return;
  p.skillBar = sanitizeSkillBar(m.bar, p.skills, p.line, p.level);
}

// ---------------------------------------------------------------- Casting

/** hpCost never leaves less than this fraction of max hp. */
const HP_COST_KEEP = 0.05;

/** C2S skill { slot, x, y, id? }. */
export function handleSkill(game: Game, s: Session, p: Player, msg: Msg): void {
  if (p.dead) return;
  if (!isInt(msg.slot) || msg.slot < ART_SLOT || msg.slot >= SKILL_BAR_SIZE || !isNum(msg.x) || !isNum(msg.y)) return;
  if (!mayCast(game, p)) return; // busy: the client sends it again when free
  const slot = usableHeld(p); // broken or above the character's level = bare hands
  const weapon = weaponStats(slot?.item ?? null);
  // The weapon art (weaponArts.ts) belongs to what is in the hand, not to the character.
  const isArt = msg.slot === ART_SLOT;
  const art = isArt && weapon.cat ? WEAPON_ARTS[weapon.cat] : null;
  if (isArt && !art) {
    refuse(game, s, p, 'Cầm vũ khí để dùng chiêu vũ khí');
    return;
  }
  const id = art ? art.id : p.skillBar[msg.slot];
  if (!id) {
    refuse(game, s, p, 'Ô kỹ năng này trống: mở bảng Kỹ năng để gắn');
    return;
  }
  const d = art ?? barSkill(id, p.skillBar, p.line, p.asc);
  const rank = art ? artRank(p.level) : p.skills[id] ?? 0;
  if (rank <= 0) {
    refuse(game, s, p, `Chưa học ${d.icon} ${d.name}`);
    return;
  }
  if (!art && !skillAllowed(id, p.line)) {
    refuse(game, s, p, `${d.icon} ${d.name} không thuộc dòng lớp của bạn`);
    return;
  }
  const now = game.world.simTime;
  const ready = Math.max(p.skillReady[id] ?? -1e9, p.gcdUntil);
  if (now < ready - CD_TOLERANCE_SEC) {
    refuse(game, s, p, `${d.icon} ${d.name} đang hồi (${Math.ceil(ready - now)} giây)`);
    return;
  }
  if (d.needs === 'bow' && (!weapon.ranged || weapon.ranged.magic)) {
    refuse(game, s, p, `${d.icon} ${d.name} cần cầm cung 🏹`);
    return;
  }
  if (d.needs === 'staff' && !weapon.ranged?.magic) {
    refuse(game, s, p, `${d.icon} ${d.name} cần cầm vũ khí phép 🔮`);
    return;
  }
  if (d.needs === 'melee' && weapon.ranged) {
    refuse(game, s, p, `${d.icon} ${d.name} là kỹ năng cận chiến: cầm vũ khí cận chiến`);
    return;
  }
  const have = pointsOf(p);
  const need = d.spend ? (d.spend.points === 'all' ? 1 : d.spend.points) : 0;
  if (d.spend && have < need) {
    const r = p.power.resource;
    refuse(game, s, p, r ? `${d.icon} ${d.name} cần ${need} ${r.icon} ${r.name} (đang có ${have})` : `${d.icon} ${d.name} cần cơ chế của lớp chuyên môn`);
    return;
  }
  const hp = atRank(d.hpCost, rank) * p.eff.maxHp;
  if (hp > 0 && p.hp < hp + HP_COST_KEEP * p.eff.maxHp) {
    refuse(game, s, p, `Không đủ máu để dùng ${d.icon} ${d.name}`);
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
  // Points and hp go first (the hits of the cast may already give some back); a refused cast returns them.
  const spent = d.spend ? (d.spend.points === 'all' ? have : need) : 0;
  const { res, hp: hpBefore } = p;
  if (spent > 0) takePoints(p, spent);
  p.hp -= hp;
  const refused = runCast(game, s, p, d, rank, {
    aimX: msg.x,
    aimY: msg.y,
    targetId: typeof msg.id === 'string' ? msg.id : undefined,
    slot,
    factor: 1 + (d.spend?.perPoint ?? 0) * spent,
  });
  if (refused) {
    if (spent > 0) takePoints(p, p.res - res);
    p.hp = hpBefore;
    refuse(game, s, p, refused);
    return;
  }
  if (stamina > 0) {
    p.stamina = Math.max(0, p.stamina - stamina);
    p.lastHitSim = now;
  }
  if (ammoNeed > 0 && ammo) removeItem(p.inv, ammo, ammoNeed);
  p.skillReady[id] = now + skillCooldown(p, d, rank);
  p.gcdUntil = now + SKILL_GCD_SEC;
  // The character is busy for a moment and the weapon's normal cooldown starts too.
  startCast(game, p, Math.max(CAST_LOCK_SEC, (d.castMs ?? 0) / 1000), weapon.cooldown * attackCooldownMult(p, now));
  p.cast = id;
  p.castN++;
  if (d.gain) addPoints(game, p, d.gain);
  resourceEvent(game, p, 'skill');
  // Class mastery (awakening.ts): only casts in a fight (damage dealt or taken lately), so casting at nothing gives none.
  if (sinceCombat(game, p) <= CLASS_CHANGE_COMBAT_SEC) giveMastery(game, p, MASTERY_XP.skill);
}
