/**
 * Electricity (agent S, fix round 2026-12-18; rules in shared/electric.ts). Once a second (structures.ts calls
 * stepPower from stepStructures) the power buildings of the open world are grouped into networks and solved:
 * - generator: produces while proc.fuel (seconds of running) > 0; burns fuel only while its output is used;
 * - solar panel: produce × solarFactor (daylight × weather);
 * - battery: proc.chg (⚡·s), charged by the surplus, drained when production is short;
 * - consumer (fridge): proc.pw = 1 while powered (freshness.ts containerSpoilMult reads it).
 * Every power building also gets proc.net = [production, use, stored, capacity] of its network (structure panel).
 * C2S struct put on a generator with a fuel item adds fuel (putPowerFuel).
 */
import { layerOf } from './monsters';
import { LAYERS, BUILDINGS, ITEMS, STRUCTURE_TYPES, darkness, solarFactor, solvePower, type BuildingDef, type BuildingType, type PowerNode } from '../../shared/index';
import type { Game, Session } from './game';
import { parseRoomCore } from './playerHouse';
import type { Player } from './players';
import type { Building } from './world';

/** Most seconds of fuel a generator holds. */
export const GENERATOR_MAX_FUEL_SEC = 6 * 3600;

const POWER_TYPES: BuildingType[] = STRUCTURE_TYPES.filter((t) => !!BUILDINGS[t].power);

/** Whether a building is powered right now (consumers; everything else: false). */
export function isPowered(b: Building): boolean {
  return (b.proc?.pw ?? 0) > 0 && !!BUILDINGS[b.type].power?.use;
}

/** Current output (⚡/s) a producer could give now, before the network decides whether it is used. */
function available(b: Building, def: BuildingDef, light: number): number {
  const pw = def.power!;
  if (!pw.produce) return 0;
  if (pw.fuel) return (b.proc?.fuel ?? 0) > 0 ? pw.produce : 0;
  if (pw.solar) return Math.round(pw.produce * light * 100) / 100;
  return pw.produce;
}

/** Solves every power network for `sec` seconds and writes the results into the buildings' proc. */
export function stepPower(game: Game, sec: number): void {
  const blds: Building[] = [];
  const nodes: PowerNode[] = [];
  const light = solarFactor(darkness(game.world.t, game.dayFraction), game.weather.kind);
  for (const type of POWER_TYPES) {
    const def = BUILDINGS[type];
    for (const b of game.world.byType(type)) {
      if (!b.proc) b.proc = {};
      const team = game.towns.townOf(b.ownerKey)?.id ?? b.ownerKey;
      blds.push(b);
      const at = (b.room && game.world.buildings.get(parseRoomCore(b) ?? '')) || b; // furniture: at its house
      nodes.push({
        id: b.id,
        x: at.x + 0.5,
        y: at.y + 0.5,
        team,
        produce: available(b, def, LAYERS[layerOf(at)].sky ? light : 0),
        use: def.power!.use ?? 0,
        cap: def.power!.store ?? 0,
        charge: b.proc.chg ?? 0,
      });
    }
  }
  if (!nodes.length) return;
  const res = solvePower(nodes, sec);
  for (let i = 0; i < blds.length; i++) {
    const b = blds[i];
    const n = nodes[i];
    const pr = b.proc!;
    const def = BUILDINGS[b.type].power!;
    if (def.use) {
      if (res.powered.has(b.id)) pr.pw = 1;
      else delete pr.pw;
    } else if (def.produce) {
      const run = res.running.has(b.id) ? n.produce : 0;
      if (run > 0) pr.pw = run;
      else delete pr.pw;
      if (def.fuel && run > 0) {
        const f = (pr.fuel ?? 0) - sec;
        if (f > 1e-9) pr.fuel = f;
        else delete pr.fuel;
      }
    }
    if (def.store) {
      const c = res.charge.get(b.id) ?? 0;
      if (c > 0) pr.chg = c;
      else delete pr.chg;
    }
    const net = res.nets[res.netOf.get(b.id) ?? -1];
    if (net) pr.net = [round1(net.produce), round1(net.use), Math.round(net.stored), Math.round(net.cap)];
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** C2S struct put on a generator: fuel items add running time. Returns true when it handled the message. */
export function putPowerFuel(game: Game, s: Session, p: Player, b: Building, slot: number, want: number | undefined): boolean {
  const def = BUILDINGS[b.type];
  const fuels = def.power?.fuel;
  if (!fuels) return false;
  const st = p.inv[slot];
  if (!st) return true;
  const f = fuels.find((x) => x.item === st.item);
  if (!f) {
    game.toast(s, `${def.name} chỉ đốt: ${fuels.map((x) => `${ITEMS[x.item].icon} ${ITEMS[x.item].name}`).join(', ')}`, 'error');
    return true;
  }
  if (!b.proc) b.proc = {};
  const room = Math.floor((GENERATOR_MAX_FUEL_SEC - (b.proc.fuel ?? 0)) / f.sec);
  const n = Math.min(want ?? st.qty, st.qty, room);
  if (n <= 0) {
    game.toast(s, 'Máy phát đã đầy nhiên liệu', 'error');
    return true;
  }
  st.qty -= n;
  if (st.qty <= 0) p.inv[slot] = null;
  b.proc.fuel = (b.proc.fuel ?? 0) + n * f.sec;
  game.toast(s, `Thêm ${n} ${ITEMS[f.item].icon} ${ITEMS[f.item].name}: chạy thêm ${Math.round((n * f.sec) / 60)} phút`);
  return true;
}
