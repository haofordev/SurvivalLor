/**
 * Bridges (atlas 2026-12-18, shared/atlas.ts "Bridges"; agent N).
 * - atlas.bridges (W) lists every bridge and its deck tiles; some start broken (Terrain.BrokenBridge: blocks everyone
 *   without a boat). Which broken ones were repaired is saved as the world extra `bridges` ({ repaired: ids }); on load
 *   their tiles become Terrain.Bridge again (world.setTerrain).
 * - C2S bridgeRepair within BRIDGE_REPAIR_RANGE of any deck tile, paying BRIDGE_REPAIR_COST (talents do not change it):
 *   every deck tile becomes Bridge, S2C terrainPatch + S2C bridge to every open-world player, a system chat line,
 *   BRIDGE_REPAIR_XP for the repairer, repair_bridge quests progress (quests.ts).
 */
import {
  BRIDGE_REPAIR_COST,
  BRIDGE_REPAIR_RANGE,
  BRIDGE_REPAIR_XP,
  Terrain,
  countItem,
  removeItem,
  type BridgeState,
  type ItemId,
} from '../../shared/index';
import type { BridgeSite } from './atlasTypes';
import { atlasOf } from './explore';
import type { Game, Session } from './game';
import { log } from './log';
import type { Player } from './players';
import { itemLabel } from './util';
import { giveXpWithFx } from './xp';

interface BridgesSave {
  repaired: string[];
}

/** Sets one terrain tile (world.setTerrain from W when present; else the raw array, without the welcome string). */
export function setTile(game: Game, x: number, y: number, t: number): void {
  const w = game.world as unknown as { setTerrain?(x: number, y: number, t: number): void; terrain: Uint8Array; w: number };
  if (typeof w.setTerrain === 'function') w.setTerrain(x, y, t);
  else w.terrain[y * w.w + x] = t;
}

export class BridgeSystem {
  /** Ids of bridges that started broken and were repaired. */
  private readonly repaired = new Set<string>();

  constructor(private readonly game: Game) {}

  private sites(): BridgeSite[] {
    return atlasOf(this.game)?.bridges ?? [];
  }

  site(id: string): BridgeSite | undefined {
    return this.sites().find((b) => b.id === id);
  }

  /** Restores repaired bridges (their tiles back to Bridge). */
  load(raw: unknown): void {
    const d = raw as Partial<BridgesSave> | undefined;
    this.repaired.clear();
    for (const id of Array.isArray(d?.repaired) ? d.repaired : []) {
      const b = typeof id === 'string' ? this.site(id) : undefined;
      if (!b || !b.broken) continue;
      this.repaired.add(b.id);
      for (const t of b.tiles) setTile(this.game, t.x, t.y, Terrain.Bridge);
    }
  }

  toSave(): BridgesSave {
    return { repaired: [...this.repaired] };
  }

  isBroken(id: string): boolean {
    const b = this.site(id);
    return !!b && b.broken && !this.repaired.has(id);
  }

  /** Started broken and was repaired since. */
  isRepaired(id: string): boolean {
    return this.repaired.has(id);
  }

  state(b: BridgeSite): BridgeState {
    return { id: b.id, name: b.name, x: b.x, y: b.y, broken: b.broken && !this.repaired.has(b.id) };
  }

  views(): BridgeState[] {
    return this.sites().map((b) => this.state(b));
  }

  /** Within BRIDGE_REPAIR_RANGE of any deck tile (tile centers). */
  inRange(p: Player, b: BridgeSite): boolean {
    return b.tiles.some((t) => Math.hypot(t.x + 0.5 - p.x, t.y + 0.5 - p.y) <= BRIDGE_REPAIR_RANGE);
  }

  handleRepair(s: Session, p: Player, m: Record<string, unknown>): void {
    const b = typeof m.id === 'string' ? this.site(m.id) : undefined;
    if (!b || p.dead || p.dungeon) return;
    if (!this.isBroken(b.id)) {
      this.game.toast(s, 'Cầu này không bị hỏng', 'error');
      return;
    }
    if (!this.inRange(p, b)) {
      this.game.toast(s, 'Lại gần cây cầu hơn', 'error');
      return;
    }
    const cost = Object.entries(BRIDGE_REPAIR_COST) as [ItemId, number][];
    const missing = cost.filter(([item, qty]) => countItem(p.inv, item) < qty);
    if (missing.length) {
      this.game.toast(s, `Thiếu: ${missing.map(([item, qty]) => itemLabel(item, qty - countItem(p.inv, item))).join(', ')}`, 'error');
      return;
    }
    for (const [item, qty] of cost) removeItem(p.inv, item, qty);
    this.repaired.add(b.id);
    for (const t of b.tiles) setTile(this.game, t.x, t.y, Terrain.Bridge);
    this.game.broadcastWorld({ t: 'terrainPatch', tiles: b.tiles.map((t) => [t.x, t.y, Terrain.Bridge] as [number, number, number]) });
    this.game.broadcastWorld({ t: 'bridge', b: this.state(b) });
    this.game.systemChat(`🌉 ${p.display} đã sửa xong ${b.name}`);
    log(`${p.name} repaired ${b.name} (${b.id})`);
    giveXpWithFx(this.game, p, BRIDGE_REPAIR_XP);
    this.game.quests.onBridgeRepaired(p, b.id);
  }
}
