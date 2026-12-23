/**
 * Item / cost presentation helpers shared by HUD and panels.
 *
 * RPG overhaul 2026-12-18: item rarity (shared/rarity.ts) colors slot borders, titles and names; tooltips list the
 * affixes, damage / công / thủ with rarity and upgrade included, and compare a weapon with the held one and a gear
 * piece with the worn one (green / red deltas). Game registers what is held / worn with setItemContext.
 */
import {
  spoilMinutes,
  freshFrac,
  freshOf,
  freshText,
  perishable,
  CLASSES,
  AFFIXES,
  GEAR_PART_INFO,
  ITEMS,
  NODES,
  INV_SIZE,
  POTION_CD_SEC,
  STATIONS,
  ITEM_MAX_LEVEL,
  RARITIES,
  affixLabel,
  countItem,
  gearPieceStats,
  hasRarity,
  isUpgradeable,
  itemLabel,
  leveledGatherPower,
  slotLevel,
  slotRarity,
  weaponStats,
  BLUEPRINTS,
  BUILDINGS,
  RECIPES,
  STATUSES,
  cropOf,
  DUPLICATE_FRAGMENTS,
  SKILLS,
  STAGE_NAMES,
  STAGE_LEVEL,
  evolutionStatus,
  pathStage,
  TIERS,
  skillLearnBlock,
  skillOfScroll,
  CURRENCY_USES,
  DUR_WARN,
  EQ_BASES,
  EQ_TIERS,
  PLAN_FAMILIES,
  PLAN_SOURCES,
  QUALITIES,
  SMITH_MATERIALS,
  eqOf,
  slotDur,
  slotMaxDur,
  slotQuality,
} from '../../../shared/index';
import type { AffixId, ClassId, ClassStage, Cost, EqFamily, EqTier, Equipment, EvolutionView, Inventory, ItemId, NodeKind, Slot, SkillRanks } from '../../../shared/index';
import { el } from '../util/dom';
import { durColor, inlineIcon, itemCard, pieceDamage, setItemIcon } from './itemCard';
import { gradeBadge, paintTier, tierNumBadge } from './tier';
import type { TipContent, TipLine } from './tooltip';
import { madeBy, placeText, workPlace } from './where';
import './shop.css';
import './gear.css';
import './rpg.css';
import './fresh.css';

export const GATHER_LABEL: Record<string, string> = {
  tree: '🌲 Chặt cây',
  rock: '⛏️ Đập đá',
  iron_vein: '⛏️ Đào quặng sắt',
  copper_vein: '⛏️ Đào quặng đồng',
  bush: '🌿 Hái bụi cây',
  herb: '🌱 Hái thảo dược',
  mushroom: '🍄 Hái nấm',
  clay: '🟤 Đào đất sét',
  sand: '⏳ Xúc cát',
};

const KIND_NAME: Record<string, string> = {
  resource: 'Tài nguyên',
  tool: 'Công cụ',
  weapon: 'Vũ khí',
  food: 'Đồ ăn',
  medical: 'Y tế',
  gear: 'Trang bị',
};

// ---------------------------------------------------------------- context (held weapon, worn gear) for comparisons

export interface ItemContext {
  getEquip(): Equipment | undefined;
  /** The held hotbar slot. */
  getHeld(): Slot | null | undefined;
  /** Character level and class (equipment level requirement, class use). */
  getLevel(): number;
  getClass(): ClassId | null;
  /** Learned equipment plans (SelfState.plans). */
  getPlans(): readonly string[];
}

let ctx: ItemContext | null = null;
/** Learned blueprints (SelfState.blueprints), for the "Đã biết" mark on blueprint items. */
let knownBlueprints: () => readonly string[] = () => [];

export function setBlueprintContext(get: (() => readonly string[]) | null): void {
  knownBlueprints = get ?? (() => []);
}

/** What a blueprint unlocks: recipe outputs and structures. */
function blueprintUnlocks(id: string): string[] {
  const out: string[] = [];
  for (const r of RECIPES) if (r.blueprint === id) out.push(`${ITEMS[r.out].icon} ${ITEMS[r.out].name}`);
  for (const b of Object.values(BUILDINGS)) if (b.blueprint === id) out.push(`${b.icon} ${b.name} (công trình)`);
  return out;
}

/** Survival lines of an item (thirst, illness, buff, cures, spoilage, clothing, seed, blueprint, rod, tent). */
function survivalLines(d: (typeof ITEMS)[keyof typeof ITEMS]): TipLine[] {
  const out: TipLine[] = [];
  if (d.thirst) out.push(d.thirst > 0 ? `💧 +${d.thirst}% nước` : { text: `💧 −${-d.thirst}% nước (mặn, khát hơn)`, cls: 'bad' });
  if (d.illness) out.push({ text: `🤢 ${Math.round(d.illness * 100)}% bị đau bụng${d.illness >= 0.5 ? ': đừng ăn!' : ''}`, cls: 'bad' });
  if (d.buff && STATUSES[d.buff.status]) out.push({ text: `${STATUSES[d.buff.status].icon} ${STATUSES[d.buff.status].name}${d.buff.power ? ` ${Math.round(d.buff.power * 100)}%` : ''} trong ${d.buff.sec < 60 ? `${d.buff.sec} giây` : `${Math.round(d.buff.sec / 6) / 10} phút`.replace('.', ',')}`, cls: 'good' });
  if (d.potion) out.push({ text: `⏱️ Uống bình thuốc cách nhau ${POTION_CD_SEC} giây`, cls: 'muted' });
  if (d.cures?.length) out.push({ text: `💊 Chữa: ${d.cures.map((c) => STATUSES[c]?.name ?? c).join(', ')}`, cls: 'good' });
  if (d.returns) out.push(`↩ Dùng xong còn lại ${ITEMS[d.returns].icon} ${ITEMS[d.returns].name}`);
  if (d.spoilMin) {
    out.push({ text: `🕒 Tươi ${spoilMinutes(d.spoilMin)} phút trong túi, hết hạn thì cả chồng thành ${ITEMS.spoiled_food.icon} ${ITEMS.spoiled_food.name}`, cls: 'muted' });
    out.push({ text: '🏺 Hũ sành ×0,6 · 🧳 Thùng đá ×0,3 · ❄️ Tủ lạnh có điện ×0,05 (chậm hỏng hơn)', cls: 'muted' });
  }
  if (d.warmth) out.push(`🧥 Ấm +${d.warmth}°C`);
  if (d.rain !== undefined) out.push(d.rain <= 0.3 ? `🌧️ Gần như không ướt mưa (×${d.rain})` : `🌧️ Ướt mưa ×${d.rain}`);
  if (d.seed) {
    const c = cropOf(d.id);
    out.push(c ? `🌱 Gieo vào Luống đất → ${c.name} (${Math.round(c.growSec / 60)} phút khi được tưới), thu ${c.min}–${c.max}` : '🌱 Hạt giống');
  }
  if (d.fertilizer) out.push('💩 Bón cho Luống đất: cây lớn nhanh hơn');
  if (d.blueprint) {
    const bp = BLUEPRINTS[d.blueprint];
    const unlocks = blueprintUnlocks(d.blueprint);
    out.push(`📘 Dạy: ${bp.name}${unlocks.length ? ` (${unlocks.join(', ')})` : ''}`);
    out.push(bp.desc);
    if (knownBlueprints().includes(d.blueprint)) out.push({ text: '✔ Đã biết: giữ lại để bán, giao dịch', cls: 'good' });
    else out.push('Chuột phải (hoặc phím ô túi nhanh): học (mất vật phẩm)');
  }
  if (d.rod) out.push('🎣 Cầm cần câu đứng sát hồ, bấm [[interact]] và đứng yên chờ cá cắn câu');
  if (d.tent) out.push('⛺ Ngủ ngoài hoang dã (chuột phải; ban ngày, không có quái gần). Không mất lều');
  return out;
}

// ---------------------------------------------------------------- skill scrolls (sk_*, shared/scrolls.ts)

export interface ProgressContext {
  level: number;
  /** The class line (skills of every class in it can be learned). */
  classes: readonly ClassId[];
  skills: SkillRanks;
  /** Highest skill level of the own class rank (awakening.ts rankSkillMaxLevel). */
  skillMax: number;
  /** For the evolution scroll requirements. */
  evo: EvolutionView;
}

/** The own level, class line and owned skills, for the skill scroll tooltips ("Đã học", "Cần lớp"…). */
let progress: () => ProgressContext | null = () => null;

export function setProgressContext(get: (() => ProgressContext) | null): void {
  progress = get ?? (() => null);
}

/** Tooltip lines of an evolution scroll: what it opens for this character and what is still missing. */
function evoLines(stage: ClassStage): TipLine[] {
  const out: TipLine[] = [`Cần cho mọi lần tiến hóa lên giai đoạn ${stage} (${STAGE_NAMES[stage]}, từ cấp ${STAGE_LEVEL[stage]})`];
  const evo = progress()?.evo;
  if (evo) {
    const next = evolutionStatus(evo).filter((e) => !e.secret && e.choice.kind === 'class' && CLASSES[e.choice.id].stage === stage);
    if (next.length) out.push({ text: 'Bạn có thể thành', cls: 'head' });
    for (const e of next) {
      const c = CLASSES[e.choice.id];
      const miss = e.needs.filter((n) => !n.ok);
      out.push({ text: `${c.icon} ${c.name}: ${e.ok ? '✔ đủ điều kiện' : `còn thiếu ${miss.map((n) => n.text.toLowerCase()).join(', ')}`}`, cls: e.ok ? 'good' : 'muted' });
    }
    if (!next.length) out.push({ text: pathStage(evo.line, evo.asc) >= stage ? 'Bạn đã qua giai đoạn này' : 'Lớp hiện tại chưa tới bước này', cls: 'muted' });
  }
  out.push({ text: 'Chuột phải (hoặc phím ô túi nhanh): mở Cây lớp (cuộn chỉ mất khi tiến hóa)', cls: 'muted' });
  return out;
}

/** Tooltip lines of a skill scroll item. */
function scrollLines(item: ItemId): TipLine[] {
  const id = skillOfScroll(item);
  if (!id) return [];
  const d = SKILLS[id];
  const t = TIERS[d.tier];
  const out: TipLine[] = [];
  out.push({ text: `${d.icon} ${d.name} · ${t.name}${d.kind === 'ultimate' ? ' · Tuyệt kỹ' : ''}`, color: t.color });
  out.push(d.tree === 'common' ? '🌿 Kỹ năng chung (mọi lớp)' : `${CLASSES[d.tree].icon} Kỹ năng lớp ${CLASSES[d.tree].name}`);
  out.push({ text: d.desc, cls: 'muted' });
  const p = progress();
  if (p) {
    const lv = p.skills[id] ?? 0;
    const block = skillLearnBlock(id, p.level, p.classes, p.skills);
    if (block === 'owned') {
      out.push({ text: `✔ Đã học (cấp ${lv}/${p.skillMax})`, cls: 'good' });
      out.push(`♻ Trùng: dùng để đổi thành ${DUPLICATE_FRAGMENTS[d.tier]} ${ITEMS.skill_fragment.icon} ${ITEMS.skill_fragment.name}`);
    } else if (block === 'class') out.push({ text: `🔒 Cần lớp ${d.tree === 'common' ? '' : CLASSES[d.tree].name} trong con đường lớp của bạn`, cls: 'bad' });
    else if (block === 'level') out.push({ text: `🔒 Cần cấp ${d.unlockLevel}`, cls: 'bad' });
    else if (block === 'disabled') out.push({ text: '⛔ Kỹ năng đang tắt', cls: 'bad' });
    else out.push({ text: 'Chuột phải (hoặc phím ô túi nhanh): học kỹ năng (cấp 1)', cls: 'good' });
  } else out.push('Chuột phải (hoặc phím ô túi nhanh): học kỹ năng');
  if (ITEMS[item].bound) out.push({ text: '🔒 Khóa với nhân vật: không giao dịch, không bán', cls: 'bad' });
  return out;
}

/** Colors a slot-like element by the tier of a skill scroll item (`sk-tier` class), or clears it. */
export function setScrollTier(root: HTMLElement | null, slot: Slot | null | undefined): void {
  if (!root) return;
  const id = slot ? skillOfScroll(slot.item) : null;
  root.classList.toggle('sk-tier', !!id);
  if (id) paintTier(root, SKILLS[id].tier);
  else {
    root.style.removeProperty('--tier-color');
    root.style.removeProperty('--tier-glow');
  }
}

/** Game registers the own held weapon / worn gear here, so item tooltips can compare against them. */
export function setItemContext(c: ItemContext | null): void {
  ctx = c;
}

// ---------------------------------------------------------------- rarity

export function rarityColor(slot: Slot | null | undefined): string {
  return RARITIES[slotRarity(slot)].color;
}

/** Item name with upgrade level, e.g. "Kiếm đá +2". */
export function slotName(slot: Slot): string {
  return itemLabel(slot.item, slotLevel(slot));
}

/**
 * A name element colored by rarity (common items keep the normal text color). Equipment also gets its tier number and
 * the rarity grade letter: "Kiếm Đồng +2 [T2] [S]".
 */
export function slotNameEl(slot: Slot, cls = 'item-name'): HTMLElement {
  const e = el('span', { class: cls, text: slotName(slot) });
  const r = slotRarity(slot);
  if (r > 0) {
    e.style.color = RARITIES[r].color;
    e.classList.add('rar-name');
  }
  const eq = eqOf(slot.item);
  if (eq) e.append(' ', tierNumBadge(eq.tier));
  if (eq && hasRarity(slot.item)) e.append(' ', gradeBadge(r, 'grade-inline'));
  return e;
}

/** Weapon damage of a slot: base × rarity × quality × upgrade (talents, class and attributes not included). */
export function slotDamage(slot: Slot): number {
  return ITEMS[slot.item].damage ? pieceDamage(slot) : 0;
}

function sumAff(slot: Slot | null | undefined): Partial<Record<AffixId, number>> {
  const out: Partial<Record<AffixId, number>> = {};
  for (const a of slot?.aff ?? []) out[a.id] = (out[a.id] ?? 0) + a.v;
  return out;
}

function signed(n: number, unit = ''): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n * 10) / 10)}${unit}`;
}

/** Green / red delta line (nothing when equal). */
function delta(label: string, d: number, unit = ''): TipLine | null {
  if (Math.abs(d) < 0.05) return null;
  return { text: `${label} ${signed(d, unit)}`, cls: d > 0 ? 'good' : 'bad' };
}

/** Comparison lines of `slot` against the held weapon / worn gear piece of its part (empty when not comparable). */
export function compareLines(slot: Slot): TipLine[] {
  if (!ctx) return [];
  const d = ITEMS[slot.item];
  const out: (TipLine | null)[] = [];
  let other: Slot | null | undefined = null;
  let what = '';
  if (d.gear) {
    const eq = ctx.getEquip();
    other = eq?.[d.gear.part];
    if (other === slot) return [];
    what = other ? `So với đang mặc (${slotName(other)}):` : `Ô ${GEAR_PART_INFO[d.gear.part].name} đang trống:`;
    const a = gearPieceStats(slot);
    const b = gearPieceStats(other);
    out.push(delta('⚔ Công', a.atk - b.atk), delta('🛡 Thủ', a.def - b.def));
  } else if (d.kind === 'weapon' && d.damage) {
    other = ctx.getHeld();
    if (!other || other === slot || !ITEMS[other.item].damage) return [];
    what = `So với đang cầm (${slotName(other)}):`;
    out.push(delta('⚔ Sát thương', slotDamage(slot) - slotDamage(other)));
    const ca = weaponStats(slot.item).crit;
    const cb = weaponStats(other.item).crit;
    out.push(delta('💥 Chí mạng', (ca - cb) * 100, '%'));
  } else return [];
  const aa = sumAff(slot);
  const ab = sumAff(other);
  for (const id of Object.keys(AFFIXES) as AffixId[]) out.push(delta(AFFIXES[id].name, (aa[id] ?? 0) - (ab[id] ?? 0), AFFIXES[id].unit));
  const lines = out.filter((x): x is TipLine => !!x);
  if (!lines.length) lines.push({ text: 'Chỉ số như nhau', cls: 'muted' });
  return [{ text: what, cls: 'head' }, ...lines];
}

// ---------------------------------------------------------------- tooltips

export interface ItemTipOpts {
  /** No comparison with the held / worn item (the slot is the held / worn one, or a recipe preview). */
  noCompare?: boolean;
}

let cardKey = '';
let cardEl: HTMLElement | null = null;
/** Card tooltip of an equipment piece, compared with the held weapon / the worn piece of its slot. */
function cardTip(slot: Slot, extra: string | undefined, opts: ItemTipOpts): TipContent {
  const d = ITEMS[slot.item];
  let other: Slot | null | undefined;
  let what = '';
  if (ctx && !opts.noCompare) {
    if (d.gear) {
      other = ctx.getEquip()?.[d.gear.part] ?? null;
      what = other ? 'So với đang mặc' : `Ô ${GEAR_PART_INFO[d.gear.part].name} đang trống`;
    } else {
      const held = ctx.getHeld();
      other = held && held !== slot && ITEMS[held.item].kind === 'weapon' ? held : undefined;
      what = 'So với đang cầm';
    }
    if (other === slot) other = undefined;
  }
  const level = ctx?.getLevel();
  const cls = ctx?.getClass() ?? null;
  const key = JSON.stringify([slot, other === undefined ? 0 : other, level, cls]);
  if (key !== cardKey || !cardEl) {
    cardKey = key;
    cardEl = itemCard(slot, { level, cls, other, otherWhat: what });
  }
  const lines: TipLine[] = [];
  if (extra) lines.push(extra);
  else if (d.gear) lines.push({ text: 'Mặc: chuột phải trong Túi đồ ([[inventory]])', cls: 'muted' });
  return { title: '', color: slotRarity(slot) > 0 ? rarityColor(slot) : undefined, node: cardEl, lines };
}

/** Smithing materials (where they come from) and equipment plans. */
function smithLines(item: ItemId): TipLine[] {
  const m = (SMITH_MATERIALS as Record<string, { from: string }>)[item];
  if (m) return [{ text: '⚒ Nguyên liệu rèn trang bị', cls: 'head' }, `Có từ: ${m.from}`];
  const plan = ITEMS[item].plan;
  if (!plan) return [];
  const [fam, t] = plan.split('_t') as [EqFamily, string];
  const tier = Number(t) as EqTier;
  const known = ctx?.getPlans().includes(plan);
  return [
    { text: `Dạy rèn bậc ${tier} · ${EQ_TIERS[tier].name}: ${Object.values(EQ_BASES).filter((b) => b.family === fam).map((b) => b.name).join(', ')}`, color: EQ_TIERS[tier].color },
    `Nhóm ${PLAN_FAMILIES[fam].name} · cần thợ rèn cấp ${EQ_TIERS[tier].smith} để rèn`,
    { text: `Có từ: ${PLAN_SOURCES[tier] ?? '—'}`, cls: 'muted' },
    known ? { text: '✔ Đã biết: giữ lại để bán, giao dịch', cls: 'good' } : { text: 'Chuột phải (hoặc phím ô túi nhanh): học (mất bản vẽ)', cls: 'good' },
  ];
}

export function itemTip(slot: Slot | null | undefined, extra?: string, opts: ItemTipOpts = {}): TipContent | null {
  if (!slot) return null;
  if (eqOf(slot.item)) return cardTip(slot, extra, opts);
  const d = ITEMS[slot.item];
  const lvl = slotLevel(slot);
  const rar = slotRarity(slot);
  const lines: TipLine[] = [];
  if (slot.qty > 1) lines.push(`Số lượng: ${slot.qty}`);
  // Freshness of this stack (agent S, freshness.ts).
  if (perishable(slot.item)) {
    const f = freshFrac(slot);
    lines.push({ text: `🕒 Hạn dùng: ${freshText(freshOf(slot))}`, cls: f < 0.25 ? 'bad' : f < 0.5 ? 'muted' : 'good' });
    lines.push({ text: 'Gộp chồng: lấy hạn dùng ngắn hơn', cls: 'muted' });
  }
  // Fix round 2026-12-18: percentages of the max.
  if (d.food) lines.push(`🍗 +${d.food}% no`);
  if (d.heal) lines.push(`❤ +${d.heal}% máu`);
  if (d.stamina) lines.push(`⚡ +${d.stamina}% thể lực`);
  lines.push(...survivalLines(d));
  if (d.cleanse) lines.push('🧴 Giải độc, cầm máu, dập lửa (hết Trúng độc, Chảy máu, Bỏng)');
  if (d.evoScroll) lines.push(...evoLines(d.evoScroll));
  if (d.skillScroll) lines.push(...scrollLines(slot.item));
  lines.push(...smithLines(slot.item));
  const maxDur = slotMaxDur(slot);
  if (maxDur) {
    const left = slotDur(slot);
    lines.push({ text: left <= 0 ? `💔 HỎNG (0/${maxDur}): như tay không. Sửa ở ${workPlace(slot.item)} hoặc nhờ thợ rèn` : `🔧 Độ bền ${left}/${maxDur}`, cls: left / maxDur < DUR_WARN ? 'bad' : undefined });
  }
  // Economy round (agent E): what each currency-like item is for (shared/traders.ts CURRENCY_USES).
  const uses = CURRENCY_USES[slot.item];
  if (uses) lines.push(uses);
  // Item stats at its rarity and upgrade level (talents, class and attributes not included).
  if (d.damage) {
    const dmg = slotDamage(slot);
    lines.push(dmg !== d.damage ? `⚔ Sát thương: ${dmg} (gốc ${d.damage})` : `⚔ Sát thương: ${d.damage}`);
    const ws = weaponStats(slot.item);
    if (d.kind === 'weapon') lines.push(`💥 Chí mạng ${Math.round(ws.crit * 100)}% · hồi đòn ${ws.cooldown} giây`);
  }
  if (d.ranged) {
    const ammo = d.ranged.ammo;
    if (d.ranged.magic) lines.push(`🔮 Phép: tầm ${d.ranged.range} ô, không cần đạn · sát thương phép (Trí tuệ)`);
    else lines.push(`🎯 Tầm bắn ${d.ranged.range} ô${ammo ? ` · mỗi phát 1 ${ITEMS[ammo].icon} ${ITEMS[ammo].name}` : ''}`);
  }
  if (d.gather) {
    for (const [kind, power] of Object.entries(d.gather)) {
      const now = leveledGatherPower(slot.item, kind as NodeKind, lvl);
      lines.push(`${GATHER_LABEL[kind] ?? NODES[kind as NodeKind].name} ×${now}${now !== power ? ` (gốc ${power})` : ''}`);
    }
  }
  if (d.gear) lines.push(...gearTipLines(slot));
  for (const a of slot.aff ?? []) lines.push({ text: `◆ ${affixLabel(a)}`, cls: 'affix', color: RARITIES[rar].color });
  if (isUpgradeable(slot.item)) {
    lines.push(lvl >= ITEM_MAX_LEVEL ? `⚒ Nâng cấp: +${lvl} (tối đa)` : `⚒ Nâng cấp: +${lvl}/${ITEM_MAX_LEVEL} · ở ${workPlace(slot.item)} hoặc thợ rèn`);
  }
  if (rar > 0) lines.push({ text: `💠 Đổi dòng phụ bằng Đá rèn ở ${STATIONS.enchant_table.name}`, cls: 'muted' });
  const made = madeBy(slot.item);
  if (made && !opts.noCompare) lines.push({ text: `🛠️ Làm ở ${placeText(made)}`, cls: 'muted' });
  if (!opts.noCompare) lines.push(...compareLines(slot));
  if (d.food || d.heal || d.stamina || d.thirst) lines.push(d.thirst && d.thirst > 0 && !d.food ? 'Chuột phải (hoặc phím ô túi nhanh): uống' : 'Chuột phải (hoặc phím ô túi nhanh): dùng');
  if (slot.item === 'empty_bottle') lines.push('Cầm bình đứng sát hồ bấm [[interact]] để múc nước (nước chưa lọc)');
  if (extra) lines.push(extra);
  const sub = hasRarity(slot.item)
    ? `${RARITIES[rar].name} ${RARITIES[rar].grade} · ${d.gear ? `Trang bị · ${GEAR_PART_INFO[d.gear.part].name}` : KIND_NAME[d.kind] ?? ''}`
    : KIND_NAME[d.kind];
  const sk = d.skillScroll ? SKILLS[d.skillScroll] : null;
  if (sk) return { title: `${d.icon} ${d.name}`, color: TIERS[sk.tier].color, sub: `Cuộn kỹ năng · ${TIERS[sk.tier].name}`, lines };
  return { title: `${d.icon} ${itemLabel(slot.item, lvl)}`, color: rar > 0 ? RARITIES[rar].color : undefined, sub, lines };
}

/** "⚔ Công +10% · 🛡 Thủ +4" for gear stats (parts with 0 are left out). */
export function gearStatText(st: { atk: number; def: number }): string {
  const parts: string[] = [];
  if (st.atk > 0) parts.push(`⚔ Công +${st.atk}%`);
  if (st.def > 0) parts.push(`🛡 Thủ +${st.def}`);
  return parts.join(' · ') || '—';
}

/** Tooltip lines of a gear piece (trang bị, shared/gear.ts): set and part, stats at its level, next level, set bonus. */
export function gearTipLines(slot: Slot): string[] {
  const g = ITEMS[slot.item].gear;
  if (!g) return [];
  // Clothing (cloak); equipment pieces have their own card (itemCard.ts). Warmth / rain lines come from survivalLines.
  return [`◆ Quần áo · ô ${GEAR_PART_INFO[g.part].name}`, gearStatText(gearPieceStats(slot)), 'Mặc / tháo: chuột phải trong Túi đồ ([[inventory]])'];
}

/**
 * Equipment tier on a slot-like element: a small "T4" badge in the tier color, with a colored quality mark (◆) when the
 * piece is not of normal quality. The border stays the rarity's. null clears it.
 */
export function setTierBadge(root: HTMLElement | null, slot: Slot | null | undefined): void {
  if (!root) return;
  const e = slot ? eqOf(slot.item) : null;
  let b = root.querySelector<HTMLElement>(':scope > .slot-tier');
  if (!slot || !e) {
    b?.remove();
    setGradeMark(root, null);
    return;
  }
  if (!b) {
    b = el('span', { class: 'slot-tier' });
    root.append(b);
  }
  const q = slotQuality(slot);
  setGradeMark(root, slot);
  const sig = `${e.tier}|${q}`;
  if (b.dataset.sig === sig) return;
  b.dataset.sig = sig;
  b.style.setProperty('--c', EQ_TIERS[e.tier].color);
  b.replaceChildren(`T${e.tier}`, q !== 1 ? el('i', { text: q === 0 ? '▾' : '◆', style: `color:${QUALITIES[q].color}` }) : '');
}

/** The rarity grade letter in a slot's bottom-right corner (equipment with a rarity only; null clears). */
function setGradeMark(root: HTMLElement, slot: Slot | null): void {
  let g = root.querySelector<HTMLElement>(':scope > .slot-grade');
  if (!slot || !eqOf(slot.item) || !hasRarity(slot.item)) {
    g?.remove();
    return;
  }
  const r = slotRarity(slot);
  if (g && g.dataset.r === String(r)) return;
  g?.remove();
  g = gradeBadge(r, 'grade-mini slot-grade');
  g.dataset.r = String(r);
  root.append(g);
}

/** Colors a slot-like element by item rarity (`rar` class + --rar-color + data-rar), or clears it (0). */
export function setRarity(root: HTMLElement | null, rarity: number): void {
  if (!root) return;
  const on = rarity > 0;
  root.classList.toggle('rar', on);
  if (on) {
    root.style.setProperty('--rar-color', RARITIES[rarity as 1].color);
    root.dataset.rar = String(rarity);
  } else {
    root.style.removeProperty('--rar-color');
    delete root.dataset.rar;
  }
}

/** Ingredient chips "🌳 3/6", green when enough, red otherwise. */
export function costChips(cost: Cost, inv: Inventory): HTMLElement {
  const wrap = el('span', { class: 'cost' });
  for (const [item, need] of Object.entries(cost) as [ItemId, number][]) {
    const have = countItem(inv, item);
    wrap.append(
      el('span', {
        class: `chip ${have >= need ? 'ok' : 'bad'}`,
        title: ITEMS[item].name,
      }, [inlineIcon(item), ` ${have}/${need}`]),
    );
  }
  return wrap;
}

/** Short plain-text cost "🌳6 ⛰️4". */
export function costText(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, n]) => `${ITEMS[item].icon}${n}`).join(' ');
}

/** Signature of a slot's identity beyond item and count (level, rarity, affixes, quality, durability). */
export function slotExtraSig(s: Slot | null | undefined): string {
  if (!s) return '';
  // Freshness bucket (agent S): re-render the fresh bar about every 2 %.
  const f = perishable(s.item) ? `f${Math.round(freshFrac(s) * 50)}` : '';
  return `${s.lvl ?? 0}${s.q !== undefined ? `q${s.q}` : ''}${s.dur !== undefined ? `d${s.dur}` : ''}${s.rar ? `r${s.rar}` : ''}${s.aff ? `a${s.aff.map((a) => `${a.id}${a.v}`).join('')}` : ''}${f}`;
}

/** Signature of item counts, upgrade levels and rarities, used to skip redundant re-renders. */
export function invCountsSig(inv: Inventory): string {
  let s = '';
  for (const id of Object.keys(ITEMS) as ItemId[]) s += `${countItem(inv, id)},`;
  inv.forEach((slot, i) => {
    const x = slotExtraSig(slot);
    if (x && x !== '0') s += `${i}+${x},`;
  });
  return s;
}

/**
 * Shows the "+N" upgrade badge (a .slot-lvl child, created on demand) on a slot-like element and
 * toggles its `upgraded` class. lvl 0 hides the badge.
 */
export function setLevelBadge(root: HTMLElement | null, lvl: number): void {
  if (!root) return;
  let badge = root.querySelector<HTMLElement>(':scope > .slot-lvl');
  if (lvl > 0 && !badge) {
    badge = el('span', { class: 'slot-lvl' });
    root.append(badge);
  }
  if (badge) {
    badge.textContent = lvl > 0 ? `+${lvl}` : '';
    badge.classList.toggle('hidden', lvl <= 0);
  }
  root.classList.toggle('upgraded', lvl > 0);
}

/**
 * Slot `i` of a bag-like grid built for INV_MAX cells: hidden past the current inventory length, and marked as a bag
 * slot (🎒 corner, from the worn Túi đeo) from INV_SIZE on.
 */
export function showInvCell(root: HTMLElement, i: number, len: number): void {
  root.classList.toggle('hidden', i >= len);
  const bag = i >= INV_SIZE;
  root.classList.toggle('bag-slot', bag);
  if (bag && !root.querySelector(':scope > .slot-bagmark')) root.append(el('span', { class: 'slot-bagmark', text: '🎒' }));
}

/** Fills a slot element (expects .slot-icon and .slot-qty children of the same .slot). */
export function renderSlot(icon: HTMLElement, qty: HTMLElement, slot: Slot | null | undefined): void {
  setItemIcon(icon, slot?.item);
  const n = slot && slot.qty > 1 ? slot.qty : 0;
  qty.textContent = n ? String(n) : '';
  qty.classList.toggle('big', n >= 1000);
  setLevelBadge(icon.parentElement, slotLevel(slot));
  setTierBadge(icon.parentElement, slot);
  setRarity(icon.parentElement, slotRarity(slot));
  setScrollTier(icon.parentElement, slot);
  setFreshBar(icon.parentElement, slot);
  setDurBar(icon.parentElement, slot);
}

/** Durability bar of a tool, weapon or armor piece: only drawn when it is worn down; a broken one is marked. */
export function setDurBar(root: HTMLElement | null, slot: Slot | null | undefined): void {
  if (!root) return;
  let bar = root.querySelector<HTMLElement>(':scope > .slot-dur');
  const max = slotMaxDur(slot);
  const d = max ? slotDur(slot) : 0;
  const broken = max > 0 && d <= 0;
  root.classList.toggle('broken', broken);
  root.classList.toggle('dur-low', max > 0 && !broken && d / max < DUR_WARN);
  if (!max || d >= max) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = el('div', { class: 'slot-dur' }, [el('div', { class: 'slot-dur-fill' })]);
    root.append(bar);
  }
  const fill = bar.firstElementChild as HTMLElement;
  fill.style.width = `${Math.max(broken ? 0 : 6, Math.round((d / max) * 100))}%`;
  fill.style.background = durColor(d / max);
}

/** A thin bar at the bottom of a slot holding perishable food: green when fresh, red near spoiling (agent S). */
export function setFreshBar(root: HTMLElement | null, slot: Slot | null | undefined): void {
  if (!root) return;
  let bar = root.querySelector<HTMLElement>(':scope > .slot-fresh');
  if (!slot || !perishable(slot.item)) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = el('div', { class: 'slot-fresh' }, [el('div', { class: 'slot-fresh-fill' })]);
    root.append(bar);
  }
  const f = Math.max(0, Math.min(1, freshFrac(slot)));
  const fill = bar.firstElementChild as HTMLElement;
  fill.style.width = `${Math.round(f * 100)}%`;
  fill.style.background = f < 0.25 ? '#e0533a' : f < 0.5 ? '#e0b43a' : '#6ac84a';
}
