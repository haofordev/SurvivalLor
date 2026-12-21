/** Class data (shared/class) in Vietnamese words with numbers: passives, conditions, the resource, statuses, summoned units, skills. */
import { CLASSES, ITEMS, MINIONS, STATUSES, atRank, skillLevelCd, skillLevelMult } from '../../../shared/index';
import type { DamageWhen, MinionKind, OwnSkill, PassiveDef, PassiveMods, PowerStats, ResourceDef, SkillDef, SkillStatus, StatusId } from '../../../shared/index';

/** "1,25", at most two decimals. */
export const fmt = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');
export const pct = (v: number): string => `${fmt(Math.round(v * 1000) / 10)}%`;
const signed = (v: number): string => `${v < 0 ? '−' : '+'}${pct(Math.abs(v))}`;

const flat = (unit: string) => (v: number): string => `${v < 0 ? '−' : '+'}${fmt(Math.abs(v))} ${unit}`;
const plus = (what: string) => (v: number): string => `${signed(v)} ${what}`;
/** A reduction written as a gain: guard 0.1 = "nhận ít hơn 10% sát thương". */
const less = (pos: string, neg: string) => (v: number): string => `${v < 0 ? neg : pos} ${pct(Math.abs(v))}`;

const MOD_TEXT: Record<keyof PassiveMods, (v: number) => string> = {
  melee: plus('sát thương cận chiến'),
  ranged: plus('sát thương tầm xa'),
  magic: plus('sát thương phép'),
  all: plus('mọi sát thương'),
  crit: plus('chí mạng'),
  critDmg: plus('sát thương chí mạng'),
  atkSpeed: plus('tốc độ đánh'),
  pen: flat('xuyên giáp'),
  range: flat('ô tầm bắn'),
  skillDmg: plus('sát thương kỹ năng'),
  def: flat('thủ'),
  defMult: plus('tổng thủ'),
  guard: less('sát thương nhận −', 'sát thương nhận +'),
  block: plus('tỉ lệ đỡ đòn'),
  thorns: plus('sát thương dội lại'),
  maxHp: plus('máu tối đa'),
  maxStamina: plus('thể lực tối đa'),
  staminaRegen: plus('hồi thể lực'),
  move: plus('tốc độ chạy'),
  skillStamina: less('thể lực kỹ năng −', 'thể lực kỹ năng +'),
  skillCd: less('hồi chiêu −', 'hồi chiêu +'),
  heal: plus('sức hồi máu'),
  statusDur: plus('thời gian hiệu ứng lên quái'),
  dot: plus('sát thương độc, bỏng, chảy máu, nguyền'),
  lifesteal: plus('hút máu'),
  killHeal: (v) => `hạ quái hồi ${pct(v)} máu`,
  killCd: (v) => `hạ quái: hồi chiêu nhanh ${fmt(v)} giây`,
  minionDmg: plus('sát thương vật triệu hồi'),
  minionHp: plus('máu vật triệu hồi'),
  minionMax: (v) => `+${fmt(v)} chỗ vật triệu hồi`,
  minionSec: plus('thời gian vật triệu hồi ở lại'),
  minionShare: (v) => `vật triệu hồi gần nhất chịu thay ${pct(v)} sát thương`,
  gather: flat('sức thu thập'),
  gatherXp: plus('XP thu thập'),
  itemHeal: plus('máu hồi từ đồ ăn và thuốc'),
  illness: less('thời gian bệnh −', 'thời gian bệnh +'),
  turret: plus('sát thương tháp'),
  repair: less('giá sửa công trình −', 'giá sửa công trình +'),
  xp: plus('XP'),
};

/** One line per bonus of `m` × `k` (rank multiplier, points held). */
export function modLines(m: PassiveMods | undefined, k = 1): string[] {
  return (Object.keys(m ?? {}) as (keyof PassiveMods)[]).filter((key) => m![key]).map((key) => MOD_TEXT[key](m![key]! * k).replace(/([−+]) (?=\d)/, '$1'));
}

export function whenText(w: DamageWhen): string {
  const b = 'bonus' in w ? `+${pct(w.bonus)} sát thương` : '';
  switch (w.when) {
    case 'targetStatus': return `${b} lên quái đang ${STATUSES[w.status].icon} ${STATUSES[w.status].name.toLowerCase()}`;
    case 'targetFull': return `${b} lên quái còn đầy máu`;
    case 'targetLow': return `${b} lên quái dưới ${pct(w.below)} máu`;
    case 'boss': return `${b} lên boss`;
    case 'beast': return `${b} lên thú hoang`;
    case 'undead': return `${b} lên xác sống và ma quỷ`;
    case 'ownMissingHp': return `Càng ít máu càng mạnh, tối đa ${b}`;
    case 'ownFull': return `${b} khi mình đầy máu`;
    case 'crowd': return `+${pct(w.per)} sát thương với mỗi quái đứng gần (${fmt(w.radius)} ô), tối đa +${pct(w.max)}`;
    case 'alone': return `${b} khi quanh mình chỉ có một quái`;
    case 'night': return `${b} vào ban đêm`;
    case 'far': return `${b} khi quái cách ${fmt(w.tiles)} ô trở lên`;
    case 'still': return `${b} khi đứng yên ${fmt(w.sec)} giây`;
    case 'behind': return `${b} khi đánh từ sau lưng`;
    case 'perMinion': return `+${pct(w.bonus)} sát thương với mỗi vật triệu hồi đang sống`;
  }
}

/** What a status of strength `p` does; dots and regen: `p` is a share of the hit / max hp per second. */
export function statusEffect(id: StatusId, p: number): string {
  switch (id) {
    case 'poison':
    case 'bleed':
    case 'burn':
    case 'curse':
      return `${pct(p)} sát thương đòn mỗi giây`;
    case 'regen':
      return `${pct(p)} máu mỗi giây`;
    case 'slow':
      return `chậm ${pct(p)}`;
    case 'guard':
    case 'iron':
      return `nhận ít hơn ${pct(p)} sát thương${id === 'iron' ? ', đi chậm' : ''}`;
    case 'rage':
      return `+${pct(p)} sát thương, đánh nhanh hơn, nhận thêm 10%`;
    case 'marked':
      return `nhận thêm ${pct(p)} sát thương`;
    case 'weaken':
      return `đánh yếu đi ${pct(p)}`;
    case 'focus':
      return `+${pct(p)} chí mạng`;
    case 'counter':
      return `phản ${fmt(p)}× mỗi đòn`;
    case 'haste':
      return `đi và đánh nhanh hơn ${pct(p)}`;
    case 'stealth':
      return `quái không thấy; đòn đầu tiên +${pct(p)} sát thương`;
    case 'freeze':
      return 'không đi, không đánh; đòn mạnh làm vỡ băng ×1,3';
    case 'gather_boost':
      return `+${pct(p)} sức thu thập`;
    case 'venom_blade':
      return `đòn cận chiến gây độc ${pct(p)} đòn mỗi giây`;
    default:
      return '';
  }
}

/** "☠️ Trúng độc 6 giây (35% sát thương đòn mỗi giây)". */
function statusLine(id: StatusId, dur: number, power: number): string {
  const what = statusEffect(id, power);
  return `${STATUSES[id].icon} ${STATUSES[id].name} ${fmt(dur)} giây${what ? ` (${what})` : ''}`;
}
export function statusText(st: SkillStatus, rank: number): string {
  return statusLine(st.id, atRank(st.dur, rank), atRank(st.power, rank));
}

/** Every number of a passive with the class rank's multiplier `k` applied (procs do not scale). */
export function passiveLines(p: PassiveDef, k = 1): string[] {
  const out = modLines(p.mods, k);
  for (const w of p.damage ?? []) out.push(whenText(w.when === 'crowd' ? { ...w, per: w.per * k, max: w.max * k } : { ...w, bonus: w.bonus * k }));
  if (p.onHit) out.push(`Đòn thường: ${pct(p.onHit.chance)} gây ${statusLine(p.onHit.status, p.onHit.dur, p.onHit.power)}`);
  if (p.onCrit) out.push(`Chí mạng gây ${statusLine(p.onCrit.status, p.onCrit.dur, p.onCrit.power)}`);
  if (p.onLow) out.push(`Máu xuống dưới ${pct(p.onLow.below)}: nhận ${statusLine(p.onLow.status, p.onLow.dur, p.onLow.power)}, ${fmt(p.onLow.cd)} giây một lần`);
  return out;
}

const GAIN_TEXT: Record<keyof ResourceDef['gain'], string> = {
  hit: 'đánh thường trúng',
  crit: 'chí mạng',
  kill: 'hạ quái',
  hurt: 'mất 10% máu',
  block: 'đỡ đòn',
  skill: 'dùng kỹ năng',
  heal: 'hồi máu',
  still: 'mỗi giây đứng yên',
  moving: 'mỗi giây di chuyển',
  minionHit: 'vật triệu hồi đánh trúng',
  minionDeath: 'vật triệu hồi gục ngã',
  dodge: 'né được đòn',
  statusTick: 'mỗi nhịp độc, bỏng, chảy máu',
};

/** How a class resource fills, empties and what it gives. */
export function resourceLines(r: ResourceDef): string[] {
  const out: string[] = [];
  const gain = (Object.keys(r.gain) as (keyof ResourceDef['gain'])[]).filter((k) => r.gain[k]).map((k) => `${GAIN_TEXT[k]} +${fmt(r.gain[k]!)}`);
  out.push(`Tối đa ${fmt(r.max)}${r.startFull ? ', bắt đầu đầy' : ''}`);
  if (gain.length) out.push(`Nhận: ${gain.join(', ')}`);
  const per = modLines(r.per);
  if (per.length) out.push(`Mỗi điểm đang có: ${per.join(', ')}`);
  if (r.decay < 0) out.push(`Tự hồi ${fmt(-r.decay)} mỗi giây`);
  else if (r.decay > 0) out.push(`Mất ${fmt(r.decay)} mỗi giây${r.hold ? ` sau ${fmt(r.hold)} giây không nhận thêm` : ''}`);
  if (r.lostWhenHit) out.push('Trúng đòn thì mất hết');
  const f = r.onFull;
  if (f?.status) out.push(`Khi đầy: nhận ${statusLine(f.status.id, f.status.dur, f.status.power)}${f.keep ? '' : ', rồi về 0'}`);
  if (f?.burst) out.push(`Khi đầy: nổ ×${fmt(f.burst.mult)} quanh mình ${fmt(f.burst.radius)} ô${f.burst.status ? `, gây ${statusLine(f.burst.status.id, f.burst.status.dur, f.burst.status.power)}` : ''}`);
  return out;
}

const ROLE_TEXT = { melee: 'cận chiến', ranged: 'đánh xa', tank: 'đỡ đòn', support: 'hỗ trợ', bomber: 'cảm tử' } as const;

/** Stats of a summoned unit; `k` = power of the skill level (+18% a rank), `me` = the owner's real hp. */
export function minionLines(id: MinionKind, k = 1, me?: { maxHp: number; mods: PassiveMods }): string[] {
  const m = MINIONS[id];
  if (!m) return [];
  const hp = m.hp * k * (1 + (me?.mods.minionHp ?? 0));
  const dmg = m.dmg * k * (1 + (me?.mods.minionDmg ?? 0));
  const out = [
    m.desc,
    `${ROLE_TEXT[m.role]} · máu ${pct(hp)} của mình${me ? ` (${Math.round(me.maxHp * hp)})` : ''}`,
    m.role === 'support' ? `Hồi ${pct(m.dmg * k)} máu mỗi ${fmt(m.cooldown)} giây` : `Đánh ×${fmt(dmg)} ${m.scale === 'weapon' ? 'đòn vũ khí' : 'đòn phép'} mỗi ${fmt(m.cooldown)} giây, tầm ${fmt(m.range)} ô${m.splash ? `, lan ${fmt(m.splash)} ô` : ''}`,
    `Tốn ${m.slots} chỗ vật triệu hồi, tối đa ${m.cap} con cùng lúc`,
  ];
  const traits: string[] = [];
  if (m.flying) traits.push('bay');
  if (m.taunt) traits.push(`thu hút quái trong ${fmt(m.taunt)} ô`);
  if (m.armor) traits.push(`nhận ít hơn ${pct(m.armor)}`);
  if (traits.length) out.push(`Đặc điểm: ${traits.join(', ')}`);
  if (m.onHit) out.push(`Đòn đánh${m.onHit.chance !== undefined ? ` (${pct(m.onHit.chance)})` : ''}: ${statusLine(m.onHit.status, m.onHit.dur, m.onHit.power)}`);
  if (m.death) out.push(`Khi biến mất: nổ ×${fmt(m.death.mult * k)} trong ${fmt(m.death.radius)} ô`);
  if (m.aura) out.push(`Đứng gần (${fmt(m.aura.r)} ô): ${modLines(m.aura.mods).join(', ')}`);
  if (m.upkeep) out.push(`Rút ${pct(m.upkeep)} máu của mình mỗi giây; dưới 15% máu thì nó bỏ đi`);
  return out;
}

const MINION_ORDER: Record<NonNullable<SkillDef['minion']>, string> = {
  recall: 'gọi mọi vật triệu hồi về cạnh mình',
  command: 'đổi lệnh tấn công / phòng thủ cho vật triệu hồi',
  empower: 'vật triệu hồi cũng nhận hiệu ứng này',
  sacrifice: 'hiến tế vật triệu hồi gần nhất',
  mark: 'mọi vật triệu hồi xông vào mục tiêu',
};

/** Units called per skill level: +18% hp and damage a level. */
export const summonPower = (rank: number): number => 1 + 0.18 * Math.max(0, rank - 1);

/** What the numbers of a skill are scaled with for one character (nothing = the plain table). */
export type SkillMods = Pick<PowerStats, 'skillStaminaMult' | 'skillCdMult' | 'magicCdMult'>;

export function skillCooldown(d: OwnSkill, rank: number, p?: SkillMods, type?: 'melee' | 'ranged' | 'magic'): number {
  const magic = type ? type === 'magic' : d.dmgType === 'magic';
  return atRank(d.cooldown, rank) * skillLevelCd(d, rank) * (p ? p.skillCdMult * (magic ? p.magicCdMult : 1) : 1);
}

/** Points a cast needs: a number, or 1 when it takes everything held. */
export const spendNeed = (d: SkillDef): number => (d.spend ? (d.spend.points === 'all' ? 1 : d.spend.points) : 0);

/** Every number of one level of a skill, short clauses. */
export function skillFacts(d: OwnSkill, rank: number, res?: ResourceDef | null, p?: SkillMods): string[] {
  const o: string[] = [];
  const lm = skillLevelMult(d, rank);
  const mult = atRank(d.mult, rank) * lm;
  const hits = atRank(d.hits, rank);
  const point = res ? `${res.icon} ${res.name}` : 'điểm nội lực';
  if (mult) o.push(`${hits > 1 ? `${hits} đòn ` : ''}×${fmt(mult)} sát thương${d.zone ? ` mỗi ${fmt(d.zone.every)} giây` : ''}`);
  if (d.ignoreArmor) o.push('bỏ qua giáp');
  if (d.bossMult) o.push(`×${fmt(d.bossMult)} lên boss`);
  if (d.executeBelow) o.push(`×${fmt(d.executeMult ?? 1)} khi quái dưới ${pct(d.executeBelow)} máu`);
  if (d.versus) o.push(`×${fmt(d.versus.mult)} lên quái đang ${STATUSES[d.versus.status].icon} ${STATUSES[d.versus.status].name.toLowerCase()}${d.versus.consume ? ' (xóa hiệu ứng)' : ''}`);
  if (d.radius) o.push(`bán kính ${fmt(atRank(d.radius, rank))} ô`);
  if (d.zone) o.push(`vùng ở lại ${fmt(atRank(d.zone.dur, rank))} giây${d.zone.follow ? ', đi theo mình' : ''}`);
  if (d.trap) o.push(`bẫy chờ ${fmt(d.trap.sec)} giây${d.trap.max ? `, tối đa ${d.trap.max} cái` : ''}`);
  if (d.chain) o.push(`nhảy sang ${atRank(d.chain.n, rank)} quái nữa trong ${fmt(d.chain.range)} ô (mỗi lần ×${fmt(d.chain.falloff)})`);
  if (d.pierce) o.push(`xuyên ${atRank(d.pierce, rank)} quái (mỗi con sau ×${fmt(d.pierceFalloff ?? 1)})`);
  if (d.arrows) o.push(`${atRank(d.arrows, rank)} ${d.needs === 'bow' ? 'mũi tên' : 'phát'}, quạt ${d.spreadDeg ?? 0}°`);
  if (d.push) o.push(d.push > 0 ? `đẩy lùi ${fmt(d.push)} ô` : `kéo lại ${fmt(-d.push)} ô`);
  if (d.dash) o.push(`lướt ${fmt(atRank(d.dash, rank))} ô`);
  if (d.leech) o.push(`hút ${pct(atRank(d.leech, rank))} sát thương thành máu`);
  if (d.heal) o.push(`hồi ${pct(atRank(d.heal, rank) * lm)} máu${d.minion === 'recall' ? ' cho vật triệu hồi' : d.allies || d.target === 'aura' ? ' cho mọi người trong vòng' : ''}${d.zone ? ` mỗi ${fmt(d.zone.every)} giây` : ''}`);
  if (d.shield) o.push(`khiên chặn ${pct(atRank(d.shield.frac, rank) * lm)} máu tối đa trong ${fmt(d.shield.sec)} giây`);
  if (d.restore) o.push(`hồi ${pct(atRank(d.restore, rank))} thể lực`);
  for (const st of [d.status, ...(d.extraStatus ?? [])]) if (st) o.push(statusText(st, rank));
  if (d.selfStatus) o.push(`${d.target === 'aura' || d.allies ? 'đồng đội: ' : 'mình: '}${statusText(d.selfStatus, rank)}`);
  if (d.empower) o.push(`đòn thường kế tiếp ×${fmt(atRank(d.empower.mult, rank))}${d.empower.status ? ` và ${statusText(d.empower.status, rank)}` : ''}`);
  if (d.summon) {
    const sec = atRank(d.summon.sec, rank);
    const u = MINIONS[d.summon.unit];
    o.push(`gọi ${atRank(d.summon.count, rank)} ${u.icon} ${u.name}${sec ? ` trong ${fmt(sec)} giây` : ', ở lại tới khi gục'}`);
  }
  if (d.minion) o.push(MINION_ORDER[d.minion]);
  if (d.cleanse) o.push('xóa độc, chảy máu, bỏng, bệnh');
  if (d.gain) o.push(`+${fmt(d.gain)} ${point}`);
  if (d.spend) o.push(`tiêu ${d.spend.points === 'all' ? 'hết' : fmt(d.spend.points)} ${point}${d.spend.perPoint ? ` (mỗi điểm +${pct(d.spend.perPoint)})` : ''}`);
  o.push(`hồi chiêu ${fmt(Math.round(skillCooldown(d, rank, p) * 10) / 10)} giây`);
  const st = Math.round(atRank(d.stamina, rank) * (p?.skillStaminaMult ?? 1) * 10) / 10;
  if (st) o.push(`${fmt(st)} ⚡`);
  const hp = atRank(d.hpCost, rank);
  if (hp) o.push(`trả ${pct(hp)} máu`);
  const ammo = atRank(d.ammo, rank);
  if (ammo) o.push(`${ammo} ${ITEMS.arrow.icon}`);
  return o;
}

/** Name of the class a skill belongs to, with its icon. */
export function treeName(tree: string): string {
  const c = CLASSES[tree];
  return c ? `${c.icon} ${c.name}` : '🌿 Kỹ năng chung';
}
