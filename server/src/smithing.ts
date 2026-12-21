/**
 * Blacksmithing on the server (2026-12-21). Rules, recipes, odds and numbers: shared/smithing.ts; durability: durability.ts.
 *
 * Jobs (C2S smithCraft / smithCancel):
 * - The materials leave the bag when the job starts, all or nothing, and live in Player.smithJob.taken. They end in exactly ONE
 *   way: finishJob (gone, the result is given) or cancelJob (given back). Both first take the job off the player, so a double
 *   message, a disconnect in the same tick or a second tab can never pay twice. A second smithCraft while one runs is refused.
 * - Cancelled by smithCancel, walking more than SMITH_MOVE tiles, dying, entering a dungeon, the station being gone or not usable
 *   any more, disconnecting, entering again from another tab, the world closing.
 * - Saves: playerToSave writes the taken materials into `owed`, never the job, so a restart gives them back.
 * - Player.owed: what did not fit in the bag (a finished craft, a refund, the old worn weapon) waits there and is put into the
 *   bag as soon as there is room (checked every second). Nothing is dropped.
 *
 * NPC smiths: npcForge makes recipes of tier ≤ NPC_SMITH_MAX_TIER at once for materials + npcFee; repairItem with `npc` costs
 * coins only. Both need the NPC in range and working (npcs.ai.block: asleep, fighting, fallen, its forge wrecked).
 */
import {
  CRAFT_RARITY_WEIGHTS,
  EQ_FAMILIES,
  EQ_PARTS,
  EQ_TIERS,
  INV_SIZE,
  ITEMS,
  NPC_SMITH_MAX_TIER,
  PLAN_FAMILIES,
  PLAN_TIERS,
  QUALITIES,
  RARITIES,
  REFINE_MAX_QTY,
  SMITH_MAX,
  SMITH_MOVE,
  SMITH_STATIONS,
  STATION_RANGE,
  STATION_RANK,
  applyRoll,
  canAfford,
  countItem,
  craftRarityWeights,
  eqOf,
  minFresh,
  npcRepairCoins,
  perishable,
  planId,
  refineBlock,
  refineRecipe,
  refineSec,
  refineXp,
  removeCost,
  repairMats,
  repairSmithLevel,
  rollQuality,
  setSlotDur,
  slotDur,
  slotMaxDur,
  slotQuality,
  slotRarity,
  slotWear,
  smithBlock,
  smithCraftXp,
  smithNext,
  smithRecipe,
  smithRepairXp,
  stationForTier,
  type Cost,
  type EqPart,
  type EqTier,
  type ItemId,
  type PlanId,
  type SelfState,
  type Slot,
  type SmithBlock,
  type SmithRecipe,
  type SmithStation,
  type SmithView,
} from '../../shared/index';
import { noteNoStation } from './alerts';
import { sharedWith } from './buildings';
import type { NpcSite } from './atlasTypes';
import type { Game, Session } from './game';
import { costLabel } from './houses';
import { log } from './log';
import { cloneInventory, refreshPower, zoneOf, type Player } from './players';
import { craftIsFree } from './talentHooks';
import { addSlot, hasKey, isInt, isNum, round1, round2 } from './util';
import type { Building } from './world';

type Msg = Record<string, unknown>;

export interface SmithJob {
  recipe: string;
  qty: number;
  /** Seconds left / in total. */
  left: number;
  sec: number;
  /** Where the smith stood (SMITH_MOVE) and the station building used. */
  x: number;
  y: number;
  station: string;
  /** The materials taken from the bag. */
  taken: Slot[];
}

/** What a settlement smith's work is worth: the smith level its quality is rolled with. */
export const NPC_SMITH_LEVEL = 35;
/** Quality bonus (qualityOdds `bonus`) per artisan talent rank, and its cap. */
export const ARTISAN_QUALITY = 0.02;
export const ARTISAN_QUALITY_MAX = 0.2;
/** Seconds between two tries to put waiting items into the bag. */
const OWED_TICK_SEC = 1;

export const ALL_PLANS: PlanId[] = EQ_FAMILIES.flatMap((f) => PLAN_TIERS.map((t) => planId(f, t)));
const PLAN_IDS = new Set<PlanId>(ALL_PLANS);
export function isPlanId(v: unknown): v is PlanId {
  return typeof v === 'string' && PLAN_IDS.has(v as PlanId);
}

export function sanitizeSmith(raw: unknown): { level: number; xp: number } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { level?: unknown; xp?: unknown };
  const level = isInt(r.level) ? Math.max(1, Math.min(SMITH_MAX, r.level)) : 1;
  return { level, xp: isNum(r.xp) ? Math.max(0, Math.min(Math.floor(r.xp), Math.max(0, smithNext(level) - 1))) : 0 };
}

export function jobView(j: SmithJob): NonNullable<SelfState['smithJob']> {
  return { recipe: j.recipe, left: round1(Math.max(0, j.left)), sec: j.sec, qty: j.qty };
}

/** Adds smith XP; returns the levels gained. The character level never changes here. */
export function addSmithXp(p: Player, xp: number): number {
  if (!(xp > 0) || p.smith.level >= SMITH_MAX) return 0;
  let level = p.smith.level;
  let left = p.smith.xp + Math.round(xp);
  const from = level;
  while (level < SMITH_MAX && left >= smithNext(level)) left -= smithNext(level++);
  p.smith = { level, xp: level >= SMITH_MAX ? 0 : left };
  return level - from;
}

// ---------------------------------------------------------------- waiting items

/** Puts waiting items into the bag as far as they fit. Returns true when something moved. */
export function deliverOwed(p: Player): boolean {
  if (!p.owed.length) return false;
  let moved = false;
  const rest: Slot[] = [];
  for (const s of p.owed) {
    const left = addSlot(p.inv, s);
    if (left < s.qty) moved = true;
    if (left > 0) rest.push({ ...s, qty: left });
  }
  p.owed = rest;
  return moved;
}

/** Gives slots to `p`: the bag first, the rest waits in p.owed. Returns whether all of it fitted. */
export function giveOrOwe(p: Player, slots: Slot[]): boolean {
  p.owed.push(...slots);
  deliverOwed(p);
  refreshPower(p);
  return !p.owed.length;
}

// ---------------------------------------------------------------- stations and requirements

/** The best smithing station within STATION_RANGE that `p` may use (own or town). */
export function bestStation(game: Game, p: Player): { b: Building; rank: number } | null {
  if (p.dungeon) return null;
  let best: { b: Building; rank: number } | null = null;
  for (const b of game.world.buildingsNear(p.x, p.y, STATION_RANGE + 1)) {
    if (!hasKey(STATION_RANK, b.type) || !sharedWith(game, b, p.key)) continue;
    if (Math.hypot(b.x + 0.5 - p.x, b.y + 0.5 - p.y) > STATION_RANGE) continue;
    const rank = STATION_RANK[b.type as SmithStation];
    if (!best || rank > best.rank) best = { b, rank };
  }
  return best;
}

export function smithView(p: Player, stationRank: number): SmithView {
  return { smith: p.smith.level, plans: p.plans, station: stationRank, count: (item) => countItem(p.inv, item as ItemId) };
}

const nameOf = (item: string): string => ITEMS[item as ItemId]?.name ?? item;

function blocked(game: Game, s: Session, p: Player, list: SmithBlock[]): boolean {
  if (!list.length) return false;
  if (list.some((b) => b.kind === 'station')) noteNoStation(game, p);
  game.toast(s, list.map((b) => b.text).join(' · '), 'error');
  return true;
}

/** Takes `cost` from the bag and returns it as slots (perishables with their lowest freshness). Check canAfford first. */
function takeCost(p: Player, cost: Cost): Slot[] {
  const taken = (Object.entries(cost) as [ItemId, number][]).map(([item, qty]): Slot => (perishable(item) ? { item, qty, fresh: minFresh(p.inv, item) } : { item, qty }));
  removeCost(p.inv, cost);
  refreshPower(p);
  return taken;
}

// ---------------------------------------------------------------- jobs

/** C2S smithCraft { recipe, qty? }. */
export function handleSmithCraft(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead || typeof m.recipe !== 'string') return;
  if (p.smithJob) {
    game.toast(s, 'Đang rèn dở một món: chờ xong hoặc hủy trước', 'error');
    return;
  }
  const eq = smithRecipe(m.recipe);
  const rf = eq ? undefined : refineRecipe(m.recipe);
  if (!eq && !rf) return;
  const qty = m.qty === undefined ? 1 : m.qty;
  if (!isInt(qty) || qty < 1 || qty > (rf ? REFINE_MAX_QTY : 1)) {
    game.toast(s, rf ? `Mỗi lần nấu từ 1 đến ${REFINE_MAX_QTY}` : 'Mỗi lần chỉ rèn một món', 'error');
    return;
  }
  const st = bestStation(game, p);
  const view = smithView(p, st?.rank ?? -1);
  if (blocked(game, s, p, eq ? smithBlock(eq, view, nameOf) : refineBlock(rf!, qty, view, nameOf)) || !st) return;
  const cost: Cost = {};
  for (const [item, n] of Object.entries((eq ?? rf!).cost)) cost[item as ItemId] = n * qty;
  if (!canAfford(p.inv, cost)) return;
  const sec = eq ? eq.sec : refineSec(rf!, qty);
  p.smithJob = { recipe: m.recipe, qty, left: sec, sec, x: p.x, y: p.y, station: st.b.id, taken: takeCost(p, cost) };
}

/** Ends the job of `p` without a result: every material comes back once. `why` = toast (none when nobody is listening). */
export function cancelJob(game: Game, p: Player, why?: string): void {
  const j = p.smithJob;
  if (!j) return;
  p.smithJob = undefined;
  const all = giveOrOwe(p, j.taken);
  const s = game.sessionOf(p.key);
  if (s && why) game.toast(s, `${why}: đã trả lại nguyên liệu${all ? '' : ' (phần không vừa túi được giữ hộ, dọn chỗ để nhận)'}`, 'error');
  log(`${p.name} smith job ${j.recipe} cancelled${why ? ` (${why})` : ''}`);
}

/** C2S smithCancel. */
export function handleSmithCancel(game: Game, p: Player): void {
  cancelJob(game, p, 'Đã hủy rèn');
}

/** Rolls a made piece: rarity (crafting odds, artisan) and quality (smith level over the recipe's). */
export function makePiece(r: SmithRecipe, smithLevel: number, p: Player, artisan: boolean, rand: () => number = Math.random): Slot {
  const ranks = artisan ? p.eff.craftRarity : 0;
  const slot = applyRoll({ item: r.out, qty: 1 }, craftRarityWeights(CRAFT_RARITY_WEIGHTS, ranks), p.cls, rand);
  const q = rollQuality(smithLevel, r.smith, Math.min(ARTISAN_QUALITY_MAX, ARTISAN_QUALITY * ranks), rand);
  if (q !== 1) slot.q = q;
  return slot;
}

function pieceLabel(slot: Slot): string {
  const d = ITEMS[slot.item];
  const tags = [...(eqOf(slot.item) ? [QUALITIES[slotQuality(slot)].name] : []), ...(slotRarity(slot) > 0 ? [RARITIES[slotRarity(slot)].name] : [])];
  return `${d.icon} ${d.name}${slot.qty > 1 ? ` ×${slot.qty}` : ''}${tags.length ? ` (${tags.join(', ')})` : ''}`;
}

function finishJob(game: Game, p: Player, j: SmithJob): void {
  p.smithJob = undefined; // first: from here on this job is paid
  const eq = smithRecipe(j.recipe);
  const rf = eq ? undefined : refineRecipe(j.recipe);
  if (!eq && !rf) {
    giveOrOwe(p, j.taken); // a recipe that no longer exists
    return;
  }
  const slot: Slot = eq ? makePiece(eq, p.smith.level, p, true) : { item: rf!.out, qty: rf!.qty * j.qty };
  const xp = eq ? smithCraftXp(eq.tier, p.smith.level) : refineXp(rf!, j.qty, p.smith.level);
  const free = craftIsFree(p); // thrifty talent: the materials come back too
  const levels = addSmithXp(p, xp);
  const all = giveOrOwe(p, free ? [{ ...slot }, ...j.taken] : [{ ...slot }]);
  log(`${p.name} smithed ${slot.qty} ${slot.item}${eq ? ` q${slotQuality(slot)} r${slotRarity(slot)}` : ''} (+${xp} smith XP, level ${p.smith.level})${free ? ', free' : ''}`);
  const s = game.sessionOf(p.key);
  if (s) {
    game.send(s, { t: 'smithDone', slot, xp, levels });
    if (free) game.toast(s, '♻️ Không mất nguyên liệu');
    if (!all) game.toast(s, `Túi đồ đã đầy: ${pieceLabel(slot)} được giữ hộ, dọn chỗ để nhận`, 'error');
    if (levels > 0) game.banner(s, 'level', `⚒ Thợ rèn cấp ${p.smith.level}`, smithUnlockText(p.smith.level - levels, p.smith.level));
  }
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.6), text: `⚒ ${ITEMS[slot.item].icon}` }, zoneOf(p));
  game.story.onCraft(p, slot.item);
}

/** What the levels after `from` up to `to` unlocked. */
function smithUnlockText(from: number, to: number): string {
  const out: string[] = [];
  for (const t of Object.values(EQ_TIERS)) if (t.smith > from && t.smith <= to) out.push(`rèn được đồ ${t.name}`);
  for (const st of Object.values(SMITH_STATIONS)) if (st.smith > from && st.smith <= to && st.smith > 1) out.push(`xây được ${st.name}`);
  return out.length ? `Mở khóa: ${out.join(', ')}` : 'Tay nghề cao hơn: dễ ra đồ chất lượng tốt hơn';
}

let owedAcc = 0;
/** Per tick (Game.step): running jobs and waiting items of everyone in the game. */
export function updateSmithing(game: Game, dt: number): void {
  owedAcc += dt;
  const deliver = owedAcc >= OWED_TICK_SEC;
  if (deliver) owedAcc = 0;
  for (const p of game.allPlayers()) {
    const j = p.smithJob;
    if (j) {
      const b = game.world.buildings.get(j.station);
      if (p.dead) cancelJob(game, p, 'Bạn đã gục ngã');
      else if (p.dungeon || Math.hypot(p.x - j.x, p.y - j.y) > SMITH_MOVE) cancelJob(game, p, 'Đi khỏi lò');
      else if (!b || !sharedWith(game, b, p.key)) cancelJob(game, p, 'Lò rèn không còn dùng được');
      else {
        j.left -= dt;
        if (j.left <= 0) finishJob(game, p, j);
      }
    }
    if (deliver && p.owed.length && !p.dead && deliverOwed(p)) {
      refreshPower(p);
      const s = game.sessionOf(p.key);
      if (s) game.toast(s, p.owed.length ? 'Đã nhận một phần đồ đang giữ hộ' : 'Đã nhận đồ đang giữ hộ');
    }
  }
}

// ---------------------------------------------------------------- repair

/** The slot a repairItem message means, or null. */
function repairTarget(p: Player, m: Msg): Slot | null {
  if (m.where === 'bag') return isInt(m.slot) && m.slot >= 0 && m.slot < INV_SIZE ? p.inv[m.slot] : null;
  if (m.where === 'worn') return EQ_PARTS.includes(m.part as EqPart) ? (p.equip[m.part as EqPart] ?? null) : null;
  return null;
}

/** C2S repairItem: back to full durability; quality, rarity, affixes and upgrade stay. */
export function handleRepairItem(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead) return;
  const slot = repairTarget(p, m);
  if (!slot) return;
  const d = ITEMS[slot.item];
  const max = slotMaxDur(slot);
  if (max <= 0) {
    game.toast(s, `${d.icon} ${d.name} không bị mòn`, 'error');
    return;
  }
  const missing = slotWear(slot);
  if (missing <= 0) {
    game.toast(s, `${d.icon} ${d.name} còn nguyên vẹn`, 'error');
    return;
  }
  const restored = max - slotDur(slot);
  if (m.npc !== undefined) {
    const n = smithNpc(game, s, p, m.npc);
    if (!n) return;
    const coins = npcRepairCoins(slot.item, missing);
    if (countItem(p.inv, 'coin') < coins) {
      game.toast(s, `${n.name} lấy ${coins} 🟡 để sửa, bạn không đủ`, 'error');
      return;
    }
    removeCost(p.inv, { coin: coins });
    setSlotDur(slot, max);
    refreshPower(p);
    game.toast(s, `🔧 ${n.name} đã sửa ${d.icon} ${d.name} (−${coins} 🟡)`);
    game.story.onMend(p); // story goal 'mend'
    game.story.onMend(p);
    log(`${p.name} had ${slot.item} repaired by ${n.id} for ${coins} coins`);
    return;
  }
  const e = eqOf(slot.item);
  const need = e ? repairSmithLevel(e.tier) : 1;
  const station: SmithStation = e ? stationForTier(e.tier) : 'workbench';
  const why: string[] = [];
  if (p.smith.level < need) why.push(`Cần cấp thợ rèn ${need}`);
  if ((bestStation(game, p)?.rank ?? -1) < STATION_RANK[station]) why.push(`Đứng gần ${SMITH_STATIONS[station].name}`);
  if (why.length) {
    game.toast(s, `${why.join(' · ')} để tự sửa (thợ rèn trong làng sửa được mọi món)`, 'error');
    return;
  }
  const cost = repairMats(slot.item, missing) as Cost;
  if (!canAfford(p.inv, cost)) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
    return;
  }
  removeCost(p.inv, cost); // never the item itself: the cost is raw materials
  setSlotDur(slot, max);
  refreshPower(p);
  const xp = smithRepairXp((e?.tier ?? 1) as EqTier, restored);
  const levels = addSmithXp(p, xp);
  game.toast(s, `🔧 Đã sửa ${d.icon} ${d.name} (−${costLabel(cost)}${xp > 0 ? `, +${xp} XP thợ rèn` : ''})`);
  if (levels > 0) game.banner(s, 'level', `⚒ Thợ rèn cấp ${p.smith.level}`, smithUnlockText(p.smith.level - levels, p.smith.level));
  game.story.onMend(p); // story goal 'mend'
  game.story.onMend(p);
  log(`${p.name} repaired ${slot.item} (+${restored} durability, +${xp} smith XP)`);
}

// ---------------------------------------------------------------- NPC smiths

/** The smith NPC `id` when it can work for `p` now; toasts the reason otherwise. */
function smithNpc(game: Game, s: Session, p: Player, id: unknown): NpcSite | null {
  const n = typeof id === 'string' ? game.npcs.site(id) : undefined;
  if (!n || n.role !== 'smith') return null;
  if (game.npcs.hidden(n)) {
    game.toast(s, 'Người dân đã trốn đi: dẹp quái ở đây trước', 'error');
    return null;
  }
  if (!game.npcs.inRange(p, n)) {
    game.toast(s, `Lại gần ${n.name} hơn`, 'error');
    return null;
  }
  const why = game.npcs.ai.block(n.id, true);
  if (why) {
    game.toast(s, why, 'error');
    return null;
  }
  game.npcs.ai.hold(n.id, p);
  return n;
}

/** C2S npcForge { npc, recipe }: at once, all or nothing. */
export function handleNpcForge(game: Game, s: Session, p: Player, m: Msg): void {
  if (p.dead) return;
  const r = typeof m.recipe === 'string' ? smithRecipe(m.recipe) : undefined;
  if (!r) return;
  const n = smithNpc(game, s, p, m.npc);
  if (!n) return;
  if (r.tier > NPC_SMITH_MAX_TIER) {
    game.toast(s, `${n.name} chỉ rèn được đồ tới bậc ${EQ_TIERS[NPC_SMITH_MAX_TIER as EqTier].name}`, 'error');
    return;
  }
  const cost = { ...r.cost } as Cost;
  cost.coin = (cost.coin ?? 0) + r.npcFee;
  if (!canAfford(p.inv, cost)) {
    game.toast(s, `Thiếu nguyên liệu: cần ${costLabel(cost)}`, 'error');
    return;
  }
  const next = cloneInventory(p.inv);
  removeCost(next, cost);
  const slot = makePiece(r, NPC_SMITH_LEVEL, p, false);
  if (addSlot(next, slot) > 0) {
    game.toast(s, 'Túi đồ đã đầy', 'error');
    return;
  }
  p.inv.splice(0, p.inv.length, ...next);
  refreshPower(p);
  game.toast(s, `⚒ ${n.name} đã rèn cho bạn ${pieceLabel(slot)} (−${r.npcFee} 🟡 tiền công)`);
  game.send(s, { t: 'smithDone', slot, xp: 0, levels: 0 });
  log(`${n.id} forged ${slot.item} q${slotQuality(slot)} for ${p.name}`);
  game.story.onCraft(p, slot.item);
}

// ---------------------------------------------------------------- plans

/** Learns a plan; false when already known. */
export function learnPlan(p: Player, id: PlanId): boolean {
  if (p.plans.has(id)) return false;
  p.plans.add(id);
  return true;
}

export function planLabel(id: PlanId): string {
  const [family, t] = id.split('_t') as [keyof typeof PLAN_FAMILIES, string];
  return `${PLAN_FAMILIES[family].name} (${EQ_TIERS[Number(t) as EqTier].name})`;
}

/** C2S use of a plan item: learned and used up, or kept when known. */
export function usePlanItem(game: Game, s: Session, p: Player, i: number): void {
  const sl = p.inv[i];
  const id = sl && ITEMS[sl.item].plan;
  if (!sl || !id) return;
  if (!learnPlan(p, id)) {
    game.toast(s, `Bạn đã biết bản vẽ ${planLabel(id)} (có thể đem bán hoặc tặng)`, 'error');
    return;
  }
  sl.qty -= 1;
  if (sl.qty <= 0) p.inv[i] = null;
  if (i === p.sel) refreshPower(p);
  game.toast(s, `📐 Đã học bản vẽ ${planLabel(id)}`);
  game.sendNear(p.x, p.y, { t: 'fx', kind: 'text', x: round2(p.x), y: round2(p.y - 0.8), text: `📐 ${planLabel(id)}` }, zoneOf(p));
  log(`${p.name} learned plan ${id}`);
}
