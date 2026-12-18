/**
 * Electricity (agent S, fix round 2026-12-18): simple, local power networks. Server: server/src/electric.ts.
 *
 * - BuildingDef.power: `produce` (⚡ per second while running), `use` (⚡ per second needed), `store` (⚡·s a battery
 *   holds), `solar` (output × solarFactor), `fuel` (generator: each fuel item gives `sec` seconds of running).
 * - Sources: 🎛️ Máy phát điện (generator: burns wood / charcoal / ⛽ fuel cans, runs only while fueled AND something
 *   needs the power or a battery can take it), ☀️ Tấm pin mặt trời (solar panel: produce × daylight × weather), 🔋 Ắc quy
 *   (battery: stores the surplus, gives it back when production is short).
 * - A network = power buildings of one team (the owner, or the owner's town) linked when within POWER_RANGE tiles of
 *   each other (chains relay). Every POWER_TICK_SEC the server solves each network (solvePower): when production plus
 *   what the batteries hold covers the use, every consumer is powered (the surplus charges the batteries); otherwise
 *   none is (production still charges the batteries).
 * - The only consumer so far is the ❄️ fridge: food inside ages ×0.05 while powered, ×0.3 without power.
 * - Parts: 🔌 copper wire (smelted from copper ore at a campfire), ⚙️ scrap metal, 📟 electronic parts (city / industrial
 *   / police chests, factory lairs), ⛽ fuel cans (industrial chests). Blueprints: generator tier 2, solar panel and
 *   fridge tier 3 (building chests of the matching purpose, lairs, dungeon bosses).
 */
import type { WeatherKind } from './survival';

/** Max distance (tiles, building center to center) between two linked power buildings. */
export const POWER_RANGE = 8;
/** The server solves the networks this often (seconds). */
export const POWER_TICK_SEC = 1;

/** Solar output by weather (× daylight). */
export const SOLAR_WEATHER: Record<WeatherKind, number> = {
  clear: 1,
  heat: 1.1,
  cold: 0.9,
  fog: 0.5,
  rain: 0.4,
  heavy_rain: 0.25,
  storm: 0.15,
};

/** Solar panel output factor: daylight (1 − darkness) × weather. */
export function solarFactor(darkness: number, weather: WeatherKind): number {
  return Math.max(0, 1 - Math.max(0, Math.min(1, darkness))) * (SOLAR_WEATHER[weather] ?? 1);
}

/** One power building in a network solve. */
export interface PowerNode {
  id: string;
  x: number;
  y: number;
  /** Owner key, or the owner's town id: only one team's buildings link. */
  team: string;
  /** ⚡/s available now (0 for a generator without fuel, solar at night). */
  produce: number;
  /** ⚡/s needed. */
  use: number;
  /** Battery capacity (⚡·s) and charge. */
  cap: number;
  charge: number;
}

export interface PowerResult {
  /** Consumers powered this step. */
  powered: Set<string>;
  /** Producers whose output was used (generators burn fuel only then). */
  running: Set<string>;
  /** New battery charges. */
  charge: Map<string, number>;
  /** Network of each node (index into `nets`), and per network: production, use, stored, capacity. */
  netOf: Map<string, number>;
  nets: { produce: number; use: number; stored: number; cap: number; ok: boolean }[];
}

/** Connected components of the same team within POWER_RANGE (union by distance, O(n²) per team). */
export function powerNetworks(nodes: readonly PowerNode[]): PowerNode[][] {
  const byTeam = new Map<string, PowerNode[]>();
  for (const n of nodes) {
    const arr = byTeam.get(n.team);
    if (arr) arr.push(n);
    else byTeam.set(n.team, [n]);
  }
  const out: PowerNode[][] = [];
  const r2 = POWER_RANGE * POWER_RANGE;
  for (const arr of byTeam.values()) {
    const seen = new Array<boolean>(arr.length).fill(false);
    for (let i = 0; i < arr.length; i++) {
      if (seen[i]) continue;
      const comp: PowerNode[] = [];
      const stack = [i];
      seen[i] = true;
      while (stack.length) {
        const k = stack.pop()!;
        comp.push(arr[k]);
        for (let j = 0; j < arr.length; j++) {
          if (seen[j]) continue;
          const dx = arr[j].x - arr[k].x;
          const dy = arr[j].y - arr[k].y;
          if (dx * dx + dy * dy <= r2) {
            seen[j] = true;
            stack.push(j);
          }
        }
      }
      out.push(comp);
    }
  }
  return out;
}

/** Solves every network for `sec` seconds (pure; see the file comment). */
export function solvePower(nodes: readonly PowerNode[], sec: number): PowerResult {
  const res: PowerResult = { powered: new Set(), running: new Set(), charge: new Map(), netOf: new Map(), nets: [] };
  for (const comp of powerNetworks(nodes)) {
    const idx = res.nets.length;
    let P = 0;
    let U = 0;
    let E = 0;
    let C = 0;
    for (const n of comp) {
      res.netOf.set(n.id, idx);
      P += Math.max(0, n.produce);
      U += Math.max(0, n.use);
      C += Math.max(0, n.cap);
      E += Math.max(0, Math.min(n.cap, n.charge));
    }
    const have = P * sec;
    const need = U * sec;
    const batteries = comp.filter((n) => n.cap > 0);
    let ok: boolean;
    let delta: number; // energy into (+) or out of (−) the batteries
    if (have >= need) {
      ok = true;
      delta = have - need;
    } else if (E >= need - have) {
      ok = true;
      delta = -(need - have);
    } else {
      ok = false;
      delta = have;
    }
    if (ok && U > 0) for (const n of comp) if (n.use > 0) res.powered.add(n.id);
    // Producers run while something takes the energy: a consumer that is powered, or a battery with room.
    const used = (ok && U > 0) || (delta > 0 && E < C);
    if (used) for (const n of comp) if (n.produce > 0) res.running.add(n.id);
    // Battery charge: fill (or drain) in order, each within its capacity.
    let left = delta;
    for (const b of batteries) {
      const cur = Math.max(0, Math.min(b.cap, b.charge));
      let next = cur;
      if (left > 0) {
        next = Math.min(b.cap, cur + left);
        left -= next - cur;
      } else if (left < 0) {
        next = Math.max(0, cur + left);
        left += cur - next;
      }
      res.charge.set(b.id, Math.round(next * 100) / 100);
    }
    let stored = 0;
    for (const b of batteries) stored += res.charge.get(b.id) ?? 0;
    res.nets.push({ produce: P, use: U, stored, cap: C, ok: ok && U > 0 });
  }
  return res;
}
