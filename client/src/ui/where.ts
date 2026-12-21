/** "Where is this made?": the crafting building (and level) of an item, in words, and accent-insensitive search. */
import { BUILDINGS, CRAFT_ENTRIES, STATIONS, itemStation } from '../../../shared/index';
import type { BuildingType, CraftEntry, ItemId, MadeAt } from '../../../shared/index';

/** Lower case without Vietnamese accents ("Cuốc đá" → "cuoc da"), for searching. */
export function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

/** "Lò rèn cấp 3 hoặc Bàn chế tạo". */
export function placeText(at: MadeAt): string {
  return `${STATIONS[at.station].name}${at.lv > 1 ? ` cấp ${at.lv}` : ''}${at.bench && at.station !== 'workbench' ? ` hoặc ${STATIONS.workbench.name}` : ''}`;
}

const byOut = new Map<ItemId, CraftEntry>();
for (const e of CRAFT_ENTRIES) if (!byOut.has(e.out)) byOut.set(e.out, e);

/** The recipe that makes `item` (null = found, bought or cooked over time). */
export function madeBy(item: ItemId): CraftEntry | null {
  return byOut.get(item) ?? null;
}

/** Where an existing item is upgraded and repaired. */
export function workPlace(item: ItemId): string {
  return placeText(itemStation(item));
}

/** Timed structures (campfire, filters, drying rack…) that turn something into `item`. */
export function processedAt(item: ItemId): { building: BuildingType; from: ItemId }[] {
  const out: { building: BuildingType; from: ItemId }[] = [];
  for (const b of Object.values(BUILDINGS)) for (const r of b.process?.recipes ?? []) if (r.out === item) out.push({ building: b.type, from: r.in });
  return out;
}
