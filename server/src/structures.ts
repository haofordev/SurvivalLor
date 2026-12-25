/**
 * Survival structures (công trình sinh tồn, survival 2026-12-18; rules in shared/survival.ts, numbers in data.ts
 * BUILDINGS with `place`). Server-authoritative:
 * - C2S place: put a structure on a tile (blueprint, cost after the carpenter talent; the build-mode placement rules of
 *   buildings.ts placementError: range, free tile, claims, no-build areas, BUILD_LIMIT). Paid and
 *   created in one step: if creating fails, the cost is given back.
 * - C2S struct: put / take / plant / water / fertilize / harvest / pickup / sleep on one structure (owner or a town
 *   member of the owner; pickup only the owner), within INTERACT_RANGE + 0.5.
 * - updateStructures: once a second while the world is open (whether the owner is online or not): processing with
 *   fuel, rain collectors, wells, farm growth, electricity (electric.ts), freshness of the contents (freshness.ts:
 *   containers × their spoil multiplier, inputs / outputs ×1). Changed states go out as `building`.
 * - Blueprint drops (treasure chests, nest and dungeon bosses): rollBlueprintDrop / giveBlueprintDrop.
 */
import { layerOf } from './monsters';
import {
  LAYERS,
  BLUEPRINTS,
  BLUEPRINT_DROP,
  BUILDINGS,
  FERTILIZER_SPEED,
  INTERACT_RANGE,
  ITEMS,
  PLOT_WATER_SEC,
  STRUCTURE_TYPES,
  addItem,
  ageStack,
  ageStacks,
  containerSpoilMult,
  freshOf,
  mergeFresh,
  perishable,
  adjustedBuildCost,
  blueprintItem,
  blueprintsOfTiers,
  canAfford,
  cropOf,
  removeCost,
  type BuildingDef,
  type BuildingType,
  type Cost,
  type ItemId,
  type ProcState,
  type Slot,
  type StructOp,
} from '../../shared/index';
import { addPlaced, placementError, removeBuilding, rotOf, sharedWith } from './buildings';
import { canAccessContainer, pushContainer } from './chests';
import { randomRound, talentRandom } from './talentHooks';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import { inRangeOf } from './rooms';
import { isPowered, putPowerFuel, stepPower } from './electric';
import { knowsBlueprint, startSleep } from './survival';
import { addSlot, hasKey, isInt } from './util';
import { procWire, type Building } from './world';

type Msg = Record<string, unknown>;

/** The bottled waters (any quality waters a farm plot). */
const WATER_ITEMS: ItemId[] = ['water_dirty', 'water_filtered', 'water', 'water_pure'];
/** Most fuel units a structure holds. */
export const MAX_FUEL_UNITS = 999;
/** Structures are updated this often (seconds). */
const TICK_SEC = 1;

// ---------------------------------------------------------------- Hooks into the survival systems (survival.ts, weather.ts)

/** Rain now (any rain kind) and heavy rain (×2 collectors). */
function rainNow(game: Game): { rain: boolean; heavy: boolean } {
  const rain = game.weather.isRaining();
  return { rain, heavy: rain && game.weather.isHeavyRain() };
}

// ---------------------------------------------------------------- Helpers

export function isStructure(b: Building): boolean {
  return !!BUILDINGS[b.type].place && b.type !== 'core';
}

/** Placed survival structures of an owner (STRUCTURE_TYPES). */
export function structuresOf(game: Game, ownerKey: string): Building[] {
  const out: Building[] = [];
  for (const type of STRUCTURE_TYPES) for (const b of game.world.byType(type)) if (b.ownerKey === ownerKey) out.push(b);
  return out;
}

function costText(cost: Cost): string {
  return (Object.entries(cost) as [ItemId, number][]).map(([item, qty]) => `${qty} ${ITEMS[item].icon} ${ITEMS[item].name}`).join(', ');
}

function refund(inv: (Slot | null)[], cost: Cost): void {
  for (const [item, qty] of Object.entries(cost) as [ItemId, number][]) addItem(inv, item, qty);
}

function bagSlot(p: Player, slot: unknown): Slot | null {
  if (!isInt(slot) || slot < 0 || slot >= p.inv.length) return null;
  return p.inv[slot] ?? null;
}

function useOne(p: Player, slot: number): void {
  const st = p.inv[slot]!;
  st.qty -= 1;
  if (st.qty <= 0) p.inv[slot] = null;
}

function inReach(p: Player, b: Building): boolean {
  return inRangeOf(p, b, INTERACT_RANGE + 0.5);
}

/** Sends the structure's state to whoever sees it now (and remembers it, so the tick does not repeat it). */
export function pushStructure(game: Game, b: Building): void {
  stateOf(game).sent.set(b.id, b.proc ? JSON.stringify(procWire(b.proc)) : '');
  game.broadcastBuilding(b);
}

// ---------------------------------------------------------------- C2S place

export function handlePlace(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (!hasKey(BUILDINGS, m.type)) return;
  const type = m.type as BuildingType;
  const def = BUILDINGS[type];
  if (!def.place || type === 'core') return err('Không đặt được công trình này');
  if (p.dead) return err('Bạn đã gục ngã');
  if (def.blueprint && !knowsBlueprint(p, def.blueprint)) return err(`Chưa học bản thiết kế "${BLUEPRINTS[def.blueprint].name}"`);
  const { x, y } = m;
  const world = game.world;
  const rot = rotOf(m);
  if (!isInt(x) || !isInt(y) || !world.inBounds(x, y)) return;
  if (!p.dungeon && world.buildingObjAt(x, y)) return err('Ô này đã có công trình');
  if (!p.dungeon && world.nodeObjAt(x, y)) return err('Ô này đang có cây, đá hoặc bụi: dọn đi trước');
  const why = placementError(game, p, type, x, y, s.isAdmin, rot);
  if (why) return err(why);
  const cost: Cost = adjustedBuildCost(def.cost, p.eff);
  if (!canAfford(p.inv, cost)) return err(`Thiếu nguyên liệu: cần ${costText(cost)}`);

  removeCost(p.inv, cost);
  let b: Building;
  try {
    b = addPlaced(game, p, type, x, y, rot, cost);
  } catch (e) {
    refund(p.inv, cost);
    log(`Placing ${type} for ${p.name} at ${x},${y} failed, cost given back: ${e instanceof Error ? e.message : String(e)}`);
    return err('Đặt công trình thất bại, nguyên liệu đã được trả lại');
  }
  pushStructure(game, b);
  game.toast(s, `Đã đặt ${def.icon} ${def.name}`);
  log(`${p.name} placed ${type} ${b.id} at ${x},${y}`);
  game.story.check(p);
}

// ---------------------------------------------------------------- C2S struct

const OPS: StructOp[] = ['put', 'take', 'plant', 'water', 'fertilize', 'harvest', 'pickup', 'sleep'];

export function handleStruct(game: Game, s: Session, p: Player, m: Msg): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (typeof m.id !== 'string' || typeof m.op !== 'string' || !OPS.includes(m.op as StructOp)) return;
  const op = m.op as StructOp;
  const b = game.world.buildings.get(m.id);
  if (!b || !isStructure(b)) return;
  const def = BUILDINGS[b.type];
  if (p.dead) return;
  if (!canAccessContainer(game, s, b)) return err('Đây là công trình của người khác');
  if (!inReach(p, b)) return err(`Hãy đến gần ${def.name} hơn`);
  const qty = isInt(m.qty) && m.qty > 0 ? m.qty : undefined;
  switch (op) {
    case 'put':
      return put(game, s, p, b, def, m.slot, qty, m.as === 'fuel' ? 'fuel' : m.as === 'in' ? 'in' : undefined);
    case 'take':
      return take(game, s, p, b, def, m.slot);
    case 'plant':
      return plant(game, s, p, b, def, m.slot);
    case 'water':
      return water(game, s, p, b, def, m.slot);
    case 'fertilize':
      return fertilize(game, s, p, b, def, m.slot);
    case 'harvest':
      return harvest(game, s, p, b, def);
    case 'pickup':
      return pickup(game, s, p, b, def);
    case 'sleep':
      if (!def.sleep) return err('Không ngủ ở đây được');
      startSleep(game, s, p, 'bed');
      return;
  }
}

function put(game: Game, s: Session, p: Player, b: Building, def: BuildingDef, slot: unknown, want: number | undefined, as: 'in' | 'fuel' | undefined): void {
  const err = (text: string) => game.toast(s, text, 'error');
  const st = bagSlot(p, slot);
  if (!st) return;
  const idx = slot as number;
  const item = st.item;
  // Containers (water barrel): like a chest, with `accepts`.
  if (def.container && b.slots) {
    if (def.accepts && !def.accepts.includes(item)) return err(`${def.name} chỉ chứa: ${def.accepts.map((i) => ITEMS[i].name).join(', ')}`);
    const n = Math.min(want ?? st.qty, st.qty);
    const left = addSlot(b.slots, { ...st, qty: n });
    if (left === n) return err(`${def.name} đã đầy`);
    st.qty -= n - left;
    if (st.qty <= 0) p.inv[idx] = null;
    pushContainer(game, b);
    return;
  }
  if (def.power?.fuel && putPowerFuel(game, s, p, b, idx, want)) return pushStructure(game, b); // generator fuel (agent S)
  const proc = def.process;
  if (!proc || !b.proc) return err(`Không cho đồ vào ${def.name} được`);
  const recipe = proc.recipes.find((r) => r.in === item);
  const fuel = proc.fuel?.find((f) => f.item === item);
  const pr = b.proc;
  if (fuel && (as === 'fuel' || !recipe)) {
    const room = Math.floor((MAX_FUEL_UNITS - (pr.fuel ?? 0)) / fuel.units);
    const n = Math.min(want ?? st.qty, st.qty, room);
    if (n <= 0) return err('Đã đầy chất đốt');
    st.qty -= n;
    if (st.qty <= 0) p.inv[idx] = null;
    pr.fuel = (pr.fuel ?? 0) + n * fuel.units;
    game.toast(s, `Thêm ${n} ${ITEMS[item].icon} ${ITEMS[item].name} làm chất đốt (+${n * fuel.units})`);
    pushStructure(game, b);
    return;
  }
  if (!recipe) return err(`${ITEMS[item].name} không dùng được ở ${def.name}`);
  if (pr.in && pr.in.qty > 0 && pr.in.item !== item) return err(`Đang có ${ITEMS[pr.in.item].name} bên trong: lấy ra hoặc chờ xong`);
  const room = proc.capacity - (pr.in?.qty ?? 0);
  const n = Math.min(want ?? st.qty, st.qty, room);
  if (n <= 0) return err(`${def.name} đã đầy`);
  st.qty -= n;
  if (st.qty <= 0) p.inv[idx] = null;
  // Freshness (agent S): the waiting input keeps the lower freshness.
  const prev = pr.in;
  pr.in = { item, qty: (prev?.qty ?? 0) + n };
  if (perishable(item)) pr.in.fresh = prev && prev.qty > 0 ? mergeFresh(item, prev.fresh, st.fresh) : freshOf(st);
  const needFuel = proc.fuel && !(pr.fuel ?? 0) && !proc.fuel.some((f) => f.item === item);
  game.toast(s, `Cho ${n} ${ITEMS[item].icon} ${ITEMS[item].name} vào ${def.name}${needFuel ? ' (cần thêm chất đốt)' : ''}`);
  pushStructure(game, b);
}

function take(game: Game, s: Session, p: Player, b: Building, def: BuildingDef, slot: unknown): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (def.container && b.slots) {
    if (!isInt(slot) || slot < 0 || slot >= b.slots.length) return;
    const st = b.slots[slot];
    if (!st) return;
    const left = addSlot(p.inv, st);
    if (left === st.qty) return err('Túi đồ đã đầy');
    b.slots[slot] = left > 0 ? { ...st, qty: left } : null;
    pushContainer(game, b);
    return;
  }
  const pr = b.proc;
  if (!pr) return;
  // The output first; with none, the waiting input comes back (progress lost).
  const which: 'out' | 'in' | null = pr.out && pr.out.qty > 0 ? 'out' : pr.in && pr.in.qty > 0 ? 'in' : null;
  if (!which) return err(`${def.name} đang trống`);
  const st = pr[which]!;
  const left = addItem(p.inv, st.item, st.qty, st.fresh);
  if (left === st.qty) return err('Túi đồ đã đầy');
  const got = st.qty - left;
  if (left > 0) st.qty = left;
  else delete pr[which];
  if (which === 'in') delete pr.prog;
  game.toast(s, `Lấy ${got} ${ITEMS[st.item].icon} ${ITEMS[st.item].name}${left > 0 ? ' (túi đầy, còn lại trong đó)' : ''}`);
  pushStructure(game, b);
  game.story.check(p);
}

function plant(game: Game, s: Session, p: Player, b: Building, def: BuildingDef, slot: unknown): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (!def.farm || !b.proc) return err('Chỉ gieo hạt vào Luống đất');
  const st = bagSlot(p, slot);
  if (!st) return;
  const crop = ITEMS[st.item].seed ? cropOf(st.item) : undefined;
  if (!crop) return err(`${ITEMS[st.item].name} không phải hạt giống`);
  if (b.proc.crop) return err('Luống đất đã có cây trồng');
  useOne(p, slot as number);
  b.proc.crop = st.item;
  b.proc.grow = 0;
  game.gods.deed(p, 'plant');
  game.toast(s, `Đã gieo ${crop.name}${(b.proc.water ?? 0) > 0 ? '' : ': nhớ tưới nước'}`);
  pushStructure(game, b);
}

function water(game: Game, s: Session, p: Player, b: Building, def: BuildingDef, slot: unknown): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (!def.farm || !b.proc) return err('Chỉ tưới Luống đất');
  const st = bagSlot(p, slot);
  if (!st) return;
  if (!WATER_ITEMS.includes(st.item)) return err('Cần một bình nước để tưới (nước gì cũng được)');
  const back = ITEMS[st.item].returns;
  const copy = p.inv.map((x) => (x ? { ...x } : null));
  copy[slot as number]!.qty -= 1;
  if (copy[slot as number]!.qty <= 0) copy[slot as number] = null;
  if (back && addItem(copy, back, 1) > 0) return err('Túi đồ đầy: không có chỗ cho bình rỗng');
  p.inv.splice(0, p.inv.length, ...copy);
  // Round B: irrigator talent of the one watering (eff.waterDurMult).
  const dur = PLOT_WATER_SEC * p.eff.waterDurMult;
  b.proc.water = Math.max(b.proc.water ?? 0, dur);
  game.toast(s, `Đã tưới nước (${Math.round(dur / 60)} phút)`);
  pushStructure(game, b);
}

function fertilize(game: Game, s: Session, p: Player, b: Building, def: BuildingDef, slot: unknown): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (!def.farm || !b.proc) return err('Chỉ bón phân cho Luống đất');
  const st = bagSlot(p, slot);
  if (!st) return;
  if (!ITEMS[st.item].fertilizer) return err(`${ITEMS[st.item].name} không phải phân bón`);
  if (b.proc.fert) return err('Luống đất đã được bón phân');
  useOne(p, slot as number);
  b.proc.fert = true;
  game.toast(s, `Đã bón phân: cây lớn nhanh ×${FERTILIZER_SPEED} tới vụ thu hoạch`);
  pushStructure(game, b);
}

function harvest(game: Game, s: Session, p: Player, b: Building, def: BuildingDef): void {
  const err = (text: string) => game.toast(s, text, 'error');
  const pr = b.proc;
  if (!def.farm || !pr) return err('Không có gì để thu hoạch');
  const crop = pr.crop ? cropOf(pr.crop) : undefined;
  if (!crop) return err('Luống đất chưa trồng gì');
  if ((pr.grow ?? 0) < 1) return err(`${crop.name} chưa lớn (${Math.floor((pr.grow ?? 0) * 100)}%)`);
  // Round B: harvester (quantity × harvestMult, rounded at random) and seed_saver (+ seedReturn) of the harvester.
  const n = randomRound((crop.min + Math.floor(talentRandom() * (crop.max - crop.min + 1))) * p.eff.harvestMult);
  const seed = talentRandom() < Math.min(1, crop.seedChance + p.eff.seedReturn) ? 1 : 0;
  const copy = p.inv.map((x) => (x ? { ...x } : null));
  if (addItem(copy, crop.out, n) > 0 || (seed && addItem(copy, crop.seed, seed) > 0)) return err('Túi đồ không đủ chỗ');
  p.inv.splice(0, p.inv.length, ...copy);
  delete pr.crop;
  delete pr.grow;
  delete pr.fert;
  game.toast(s, `Thu hoạch ${n} ${ITEMS[crop.out].icon} ${ITEMS[crop.out].name}${seed ? ` + 1 ${ITEMS[crop.seed].icon} ${ITEMS[crop.seed].name}` : ''}`);
  pushStructure(game, b);
  game.story.onHarvest(p);
  game.gods.deed(p, 'harvest');
  game.story.check(p);
}

/** Everything a pickup gives back: the full cost, input / output stacks, a planted seed, container contents. */
function pickupItems(b: Building): Slot[] {
  const out: Slot[] = [];
  for (const [item, qty] of Object.entries(b.paid) as [ItemId, number][]) if (qty > 0) out.push({ item, qty });
  const pr = b.proc;
  if (pr?.in) out.push({ ...pr.in }); // keeps `fresh`
  if (pr?.out) out.push({ ...pr.out });
  if (pr?.crop && (pr.grow ?? 0) < 1) out.push({ item: pr.crop, qty: 1 });
  if (pr?.crop && (pr.grow ?? 0) >= 1) {
    const crop = cropOf(pr.crop);
    if (crop) out.push({ item: crop.out, qty: crop.min });
  }
  for (const st of b.slots ?? []) if (st) out.push({ ...st });
  return out;
}

function pickup(game: Game, s: Session, p: Player, b: Building, def: BuildingDef): void {
  const err = (text: string) => game.toast(s, text, 'error');
  if (b.ownerKey !== p.key && !(b.room && sharedWith(game, b, p.key, 'build'))) return err('Chỉ chủ nhà mới thu hồi được công trình');
  if (b.room && (b.slots?.some(Boolean) || b.proc?.in || b.proc?.out)) return err('Lấy hết đồ bên trong ra trước khi thu hồi');
  const items = pickupItems(b);
  const copy = p.inv.map((x) => (x ? { ...x } : null));
  for (const it of items) if (addSlot(copy, it) > 0) return err('Túi đồ không đủ chỗ để thu hồi (cả nguyên liệu và đồ bên trong)');
  p.inv.splice(0, p.inv.length, ...copy);
  removeBuilding(game, b);
  stateOf(game).sent.delete(b.id);
  game.toast(s, `Đã thu hồi ${def.icon} ${def.name}`);
  log(`${p.name} picked up ${b.type} ${b.id} at ${b.x},${b.y}`);
}

// ---------------------------------------------------------------- Tick

interface TickState {
  acc: number;
  /** Last proc JSON sent per structure. */
  sent: Map<string, string>;
}

const states = new WeakMap<Game, TickState>();
function stateOf(game: Game): TickState {
  let st = states.get(game);
  if (!st) {
    st = { acc: 0, sent: new Map() };
    states.set(game, st);
  }
  return st;
}

/** Every tick while the world is open; does the work once a second (TICK_SEC). */
export function updateStructures(game: Game, dt: number): void {
  const st = stateOf(game);
  st.acc += dt;
  if (st.acc < TICK_SEC) return;
  const step = st.acc;
  st.acc = 0;
  stepStructures(game, step);
}

/** One structure step of `sec` seconds (tests call it directly): power first, then processing and freshness. */
export function stepStructures(game: Game, sec: number): void {
  const st = stateOf(game);
  const weather = rainNow(game);
  stepPower(game, sec); // electricity (agent S, electric.ts)
  for (const type of STRUCTURE_TYPES) {
    for (const b of game.world.byType(type)) {
      const def = BUILDINGS[b.type];
      const pr = b.proc;
      if (pr) {
        // Round B: the owner's talents run the structure, online or not: cook (processing), green_thumb, irrigator (rain).
        const eff = game.players.get(b.ownerKey ?? '')?.eff;
        if (def.process) stepProcess(def, pr, sec / (eff?.processTimeMult ?? 1));
        const wet = weather.rain && LAYERS[layerOf(b)].sky;
        if (def.rain) stepCollector(pr, def.rain, wet ? sec * (weather.heavy ? 2 : 1) : 0);
        if (def.produce) stepCollector(pr, def.produce, sec);
        if (def.farm) stepFarm(pr, sec, wet, eff?.cropGrowMult ?? 1, eff?.waterDurMult ?? 1);
        // Freshness of the waiting input and the output (×1); a spoiled stack stays as spoiled food.
        if (pr.in) ageStack(pr.in, sec);
        if (pr.out) ageStack(pr.out, sec);
        const wire = JSON.stringify(procWire(pr));
        if (st.sent.get(b.id) !== wire) {
          st.sent.set(b.id, wire);
          game.broadcastBuilding(b);
        }
      }
      // Containers age × their spoil multiplier (clay jar, insulated box, fridge with / without power; freshness.ts).
      if (b.slots && b.slots.some((x) => x && perishable(x.item))) {
        ageStacks(b.slots, sec, containerSpoilMult(b.type, isPowered(b)));
        pushContainer(game, b);
      }
    }
  }
}

function stepProcess(def: BuildingDef, pr: ProcState, sec: number): void {
  const proc = def.process!;
  let left = sec;
  for (let guard = 0; left > 1e-9 && guard < 1000; guard++) {
    const input = pr.in;
    if (!input || input.qty <= 0) {
      delete pr.in;
      delete pr.prog;
      return;
    }
    const recipe = proc.recipes.find((r) => r.in === input.item);
    if (!recipe) return; // e.g. food that spoiled inside: stays until taken
    if (pr.out && pr.out.qty > 0 && (pr.out.item !== recipe.out || pr.out.qty >= proc.capacity)) return; // output full / another item waiting
    if (!pr.prog) {
      // Start one unit: pay one fuel unit (out of fuel: burn one input unit if it is a fuel itself, keeping one to process).
      if (proc.fuel) {
        let fuel = pr.fuel ?? 0;
        if (fuel < 1) {
          const self = proc.fuel.find((f) => f.item === input.item);
          if (!self || input.qty < 2) return;
          input.qty -= 1;
          fuel += self.units;
        }
        fuel -= 1;
        if (fuel > 1e-9) pr.fuel = fuel;
        else delete pr.fuel;
      }
      pr.prog = 1e-6;
    }
    const need = (1 - pr.prog) * recipe.sec;
    if (left < need) {
      pr.prog += left / recipe.sec;
      return;
    }
    left -= need;
    input.qty -= 1;
    if (input.qty <= 0) delete pr.in;
    const oldFresh = pr.out?.fresh; // a new unit joins the older output: the lower freshness stays (agent S)
    pr.out = { item: recipe.out, qty: (pr.out?.qty ?? 0) + 1 };
    if (oldFresh !== undefined) pr.out.fresh = oldFresh;
    delete pr.prog;
  }
}

function stepCollector(pr: ProcState, def: { out: ItemId; sec: number; capacity: number }, sec: number): void {
  if (sec <= 0) return;
  if (pr.out && pr.out.item !== def.out) return;
  if ((pr.out?.qty ?? 0) >= def.capacity) {
    delete pr.prog;
    return;
  }
  let prog = (pr.prog ?? 0) + sec / def.sec;
  let n = pr.out?.qty ?? 0;
  while (prog >= 1 && n < def.capacity) {
    prog -= 1;
    n++;
  }
  if (n >= def.capacity) prog = 0;
  if (n > 0) pr.out = { item: def.out, qty: n };
  if (prog > 0) pr.prog = prog;
  else delete pr.prog;
}

function stepFarm(pr: ProcState, sec: number, raining: boolean, growMult = 1, waterMult = 1): void {
  if (raining) pr.water = Math.max(pr.water ?? 0, PLOT_WATER_SEC * waterMult);
  const crop = pr.crop ? cropOf(pr.crop) : undefined;
  const wet = pr.water ?? 0;
  if (crop && (pr.grow ?? 0) < 1 && wet > 0) {
    const t = Math.min(sec, wet);
    pr.grow = Math.min(1, (pr.grow ?? 0) + (t / crop.growSec) * (pr.fert ? FERTILIZER_SPEED : 1) * growMult);
  }
  if (!raining && wet > 0) {
    const w = wet - sec;
    if (w > 0) pr.water = w;
    else delete pr.water;
  }
}

// ---------------------------------------------------------------- Blueprint drops

/** One blueprint item from a drop pool (BLUEPRINT_DROP), or null (missed the chance). */
export function rollBlueprintDrop(pool: keyof typeof BLUEPRINT_DROP, rand: () => number = Math.random): ItemId | null {
  const d = BLUEPRINT_DROP[pool];
  if (rand() >= d.chance) return null;
  const ids = blueprintsOfTiers(d.tiers);
  if (!ids.length) return null;
  return blueprintItem(ids[Math.floor(rand() * ids.length)]);
}

/** Rolls a pool for a player and gives the blueprint item (toast; a full bag loses it with a red toast). */
export function giveBlueprintDrop(game: Game, p: Player, pool: keyof typeof BLUEPRINT_DROP, rand: () => number = Math.random): ItemId | null {
  const item = rollBlueprintDrop(pool, rand);
  if (!item) return null;
  const lost = addItem(p.inv, item, 1) > 0;
  const s = game.sessionOf(p.key);
  if (s) {
    if (lost) game.toast(s, `Rơi ${ITEMS[item].icon} ${ITEMS[item].name} nhưng túi đồ đã đầy: bị mất`, 'error');
    else game.toast(s, `📜 Nhận được ${ITEMS[item].name}: chuột phải trong túi để học`);
  }
  log(`${p.name} got blueprint ${item} (${pool})${lost ? ' (lost, bag full)' : ''}`);
  return lost ? null : item;
}
