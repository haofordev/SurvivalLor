/*
 * World zones (rework phase 5, 2026-12-22). Contract for mapgen, server and client.
 *
 * The world is one continuous map (MAP_W × MAP_H, constants.ts) cut into 10 zones by position, not by a saved grid:
 * zoneAt(x, y, w, h) below is the single source of truth, so client and server always agree.
 *
 *   - The middle half of the map (START_FRAC) is the starting zone: the old 384 × 384 world (forest, mountains, rivers,
 *     the ruined city, villages, lairs) with levels 1–10.
 *   - Around it a ring of eight zones, one per 45° sector (RING_ORDER, clockwise from west on screen, y grows down).
 *   - Outside CELESTIAL_RADIUS (the four map corners): sea with the Celestial Islands, reached by boat or waystone.
 *
 * Borders: mapgen puts an impassable ridge (Terrain.Mountain, or deep water) on every zone border, broken by a few
 * Terrain.ZoneGate tiles. A ZoneGate tile is walkable only for a player whose level is at least gateLevel(zone of the
 * tile); monsters never cross it (collision.ts tileBlocked), so strong monsters stay in their zone. Gates sit on the
 * side of the zone they open. Every border between two land zones has at least GATES_PER_BORDER gates; the start zone
 * touches all eight ring zones, each border with its own gate level.
 *
 * Inside a zone, monster / lair / dungeon / chest level comes from zoneLevelAt (worldLevel.ts uses it): zone.min at the
 * inner edge rising to zone.max at the outer edge. The start zone keeps its old home-distance curve, clamped to
 * START_LEVEL_CAP.
 *
 * Waystones (🗿 cột dịch chuyển): one per zone at a safe spot near its outpost. Stand within WAYSTONE_RANGE and press
 * E to attune (needs level >= zone.min; attuned zones are saved on the player, lost on permadeath). Near any attuned
 * waystone, C2S waystoneTravel moves you to another attuned one for waystoneCost xu. Not in combat (10 s).
 *
 * Hazards: each zone has one (HAZARDS). A ward consumable (zone material + herbs, made at the Alchemy lab, sold by the
 * zone's outpost trader) gives the ward status for WARD_SEC and cancels it.
 *
 * Materials: each ring / island zone has one resource node and one material. Gear of tier t also needs
 * zoneMatsForTier(t) (see smithing.ts), so moving up in gear means going out into the world.
 */
import type { ItemId, NodeKind } from './types';
import { MAP_H } from './constants';
import { LAYER_REGIONS, layerRegionAt } from './layers';

export type ZoneId =
  | 'start'
  | 'greenwood'
  | 'stonefall'
  | 'swamp'
  | 'frozen'
  | 'desert'
  | 'coast'
  | 'volcano'
  | 'shadow'
  | 'celestial'
  // Regions of the other layers (layers.ts, 2026-12-23).
  | LayerZoneId;
export type LayerZoneId = 'canopy' | 'dragonsky' | 'ironroot' | 'stonehalls' | 'grotto' | 'serpent' | 'crypts' | 'abyss' | 'reef' | 'atlantis' | 'divine' | 'fallen';

export type HazardKind = 'none' | 'rockfall' | 'poison' | 'cold' | 'heat' | 'storm' | 'lava' | 'dark' | 'thin_air' | 'water' | 'corrupt';

export interface ZoneDef {
  id: ZoneId;
  name: string;
  icon: string;
  /** Map color (map UI, zone banner). */
  color: string;
  /** Level range of monsters, lairs, dungeons, chests here. */
  min: number;
  max: number;
  /** Player level needed to walk through this zone's gates and attune its waystone. 0 = open. */
  gate: number;
  /** Added to the ambient temperature (°C); desert: only by day (night −6 instead). */
  temp: number;
  hazard: HazardKind;
  /** Client ground palette for Grass / Forest / Sand / Rocky / Shallow here (terrain.ts picks the colors). */
  palette: 'start' | 'greenwood' | 'stone' | 'swamp' | 'snow' | 'sand' | 'coast' | 'ash' | 'shadow' | 'sky'
    | 'canopy' | 'dragonsky' | 'ironroot' | 'stonehalls' | 'grotto' | 'serpent' | 'crypts' | 'abyss' | 'reef' | 'atlantis' | 'divine' | 'fallen';
  /** The zone's own resource node and the material it gives (null for start). */
  node: NodeKind | null;
  material: ItemId | null;
  /** Regional boss name (server/src/zoneBosses.ts). */
  boss: string | null;
  desc: string;
}

/** Ring zones clockwise from west (sector k covers angle 180° + 45°·k ± 22.5°, screen angle, y down). */
export const RING_ORDER: ZoneId[] = ['greenwood', 'stonefall', 'frozen', 'desert', 'volcano', 'shadow', 'coast', 'swamp'];
/** Append only: mapgen seeds use the index. */
export const LAYER_ZONES: LayerZoneId[] = ['canopy', 'ironroot', 'stonehalls', 'grotto', 'serpent', 'reef', 'atlantis', 'dragonsky', 'crypts', 'abyss', 'divine', 'fallen'];
export const SURFACE_ZONES: ZoneId[] = ['start', ...RING_ORDER, 'celestial'];
export const ZONE_ORDER: ZoneId[] = [...SURFACE_ZONES, ...LAYER_ZONES];

export const ZONES: Record<ZoneId, ZoneDef> = {
  start: { id: 'start', name: 'Rừng khởi đầu', icon: '🌲', color: '#4c7a36', min: 1, max: 10, gate: 0, temp: 0, hazard: 'none', palette: 'start', node: null, material: null, boss: null, desc: 'Nơi mọi người bắt đầu: rừng, sông, thành phố hoang, làng.' },
  greenwood: { id: 'greenwood', name: 'Rừng Xanh Thẳm', icon: '🌳', color: '#2f6e3a', min: 10, max: 20, gate: 10, temp: -1, hazard: 'none', palette: 'greenwood', node: 'elder_tree', material: 'heartwood', boss: 'Vua Rừng Già', desc: 'Rừng cổ thụ rậm rạp, thú dữ và cây gỗ lõi.' },
  stonefall: { id: 'stonefall', name: 'Núi Đá Lở', icon: '🏔️', color: '#7b7068', min: 20, max: 30, gate: 20, temp: -3, hazard: 'rockfall', palette: 'stone', node: 'silver_vein', material: 'silver_ore', boss: 'Người Khổng Lồ Đá', desc: 'Vách núi, mỏ bạc. Đá lở rơi xuống bất ngờ.' },
  swamp: { id: 'swamp', name: 'Đầm Lầy Thì Thầm', icon: '🐊', color: '#4f6b45', min: 25, max: 40, gate: 25, temp: 2, hazard: 'poison', palette: 'swamp', node: 'bog_lotus', material: 'bog_resin', boss: 'Mẹ Đầm Lầy', desc: 'Bùn độc, sương mù, sen đầm và nhựa đầm.' },
  frozen: { id: 'frozen', name: 'Cao Nguyên Băng Giá', icon: '❄️', color: '#a9c6d8', min: 35, max: 50, gate: 35, temp: -18, hazard: 'cold', palette: 'snow', node: 'frost_crystal', material: 'frost_shard', boss: 'Rồng Băng Cổ', desc: 'Tuyết phủ, rét cắt da, pha lê băng.' },
  desert: { id: 'desert', name: 'Sa Mạc Thiêu Đốt', icon: '🏜️', color: '#d1a75a', min: 40, max: 55, gate: 40, temp: 16, hazard: 'heat', palette: 'sand', node: 'sun_cactus', material: 'sunstone', boss: 'Thần Giữ Sa Mạc', desc: 'Nắng như đổ lửa ban ngày, lạnh ban đêm. Xương rồng nắng, đá mặt trời.' },
  coast: { id: 'coast', name: 'Bờ Biển Vực Thẳm', icon: '🌊', color: '#3f7f99', min: 50, max: 65, gate: 50, temp: 0, hazard: 'storm', palette: 'coast', node: 'coral', material: 'pearl', boss: 'Thủy Quái Vực Sâu', desc: 'Bờ đá, bão biển, san hô và ngọc trai. Bến thuyền ra Quần đảo Thiên Không.' },
  volcano: { id: 'volcano', name: 'Núi Lửa Tro Tàn', icon: '🌋', color: '#8a3a2a', min: 60, max: 75, gate: 60, temp: 10, hazard: 'lava', palette: 'ash', node: 'obsidian_vein', material: 'obsidian', boss: 'Khổng Lồ Dung Nham', desc: 'Dung nham, tro bụi, đá vỏ chai.' },
  shadow: { id: 'shadow', name: 'Vùng Đất Bóng Tối', icon: '🌑', color: '#3b2f4f', min: 70, max: 85, gate: 70, temp: -4, hazard: 'dark', palette: 'shadow', node: 'shadow_bloom', material: 'void_shard', boss: 'Chúa Tể Bóng Đêm', desc: 'Trời luôn tối, chỉ có đuốc và đèn. Hoa bóng tối, mảnh hư không.' },
  celestial: { id: 'celestial', name: 'Quần Đảo Thiên Không', icon: '☁️', color: '#bcd3f2', min: 85, max: 100, gate: 85, temp: -6, hazard: 'thin_air', palette: 'sky', node: 'star_crystal', material: 'starshard', boss: 'Thần Hộ Đảo', desc: 'Đảo giữa biển xa, không khí loãng, pha lê sao.' },
  canopy: { id: 'canopy', name: 'Tán Cây Cổ', icon: '🍃', color: '#5fa84f', min: 12, max: 22, gate: 12, temp: -1, hazard: 'none', palette: 'canopy', node: 'moonleaf_vine', material: 'moonleaf', boss: 'Nữ Hoàng Bướm Đêm', desc: 'Thành phố của tộc Elf trên những thân cây khổng lồ, nối nhau bằng cầu treo.' },
  ironroot: { id: 'ironroot', name: 'Hang Rễ Sắt', icon: '🍄', color: '#8a6a3a', min: 15, max: 26, gate: 15, temp: 0, hazard: 'none', palette: 'ironroot', node: 'glowcap_cluster', material: 'glowcap', boss: 'Đại Vương Gặm Rễ', desc: 'Thành ngầm của yêu tinh: chợ trời, đường ray, rừng nấm phát sáng.' },
  stonehalls: { id: 'stonehalls', name: 'Đại Sảnh Lò Đá', icon: '⚒️', color: '#9a8468', min: 24, max: 36, gate: 24, temp: 6, hazard: 'none', palette: 'stonehalls', node: 'mithril_vein', material: 'mithril_ore', boss: 'Rồng Đá Mù', desc: 'Vương quốc người lùn tạc trong lòng núi, lò rèn không bao giờ tắt.' },
  grotto: { id: 'grotto', name: 'Động Pha Lê', icon: '💎', color: '#5fb8c8', min: 28, max: 42, gate: 28, temp: 0, hazard: 'poison', palette: 'grotto', node: 'prism_cluster', material: 'prism_shard', boss: 'Slime Hoàng Đế', desc: 'Động pha lê phát sáng, quê hương của tộc Slime.' },
  serpent: { id: 'serpent', name: 'Cung Điện Rắn', icon: '🐍', color: '#6f8f3f', min: 44, max: 58, gate: 44, temp: 8, hazard: 'poison', palette: 'serpent', node: 'venom_orchid', material: 'serpent_scale', boss: 'Nữ Hoàng Medusa', desc: 'Cung điện ngầm của tộc Lamia dưới sa mạc: đền cổ, vườn độc dược.' },
  reef: { id: 'reef', name: 'Rạn San Hô', icon: '🐠', color: '#3fa0a8', min: 50, max: 60, gate: 50, temp: 0, hazard: 'water', palette: 'reef', node: 'kelp_forest', material: 'sea_silk', boss: 'Cua Vương Rạn', desc: 'Rạn san hô, rừng tảo và làng người cá.' },
  atlantis: { id: 'atlantis', name: 'Atlantis', icon: '🔱', color: '#2f6fb0', min: 58, max: 74, gate: 58, temp: 0, hazard: 'water', palette: 'atlantis', node: 'orichalcum_vein', material: 'orichalcum', boss: 'Leviathan', desc: 'Kinh thành dưới đáy biển của người Atlantis.' },
  dragonsky: { id: 'dragonsky', name: 'Đỉnh Long Tích', icon: '🐉', color: '#c07a4a', min: 62, max: 78, gate: 62, temp: 0, hazard: 'thin_air', palette: 'dragonsky', node: 'sky_ore_vein', material: 'dragon_ore', boss: 'Long Mẫu Bão Tố', desc: 'Tổ rồng và thành đá của Long tộc trên những đỉnh núi giữa mây.' },
  crypts: { id: 'crypts', name: 'Vương Quốc Hầm Mộ', icon: '⚰️', color: '#6a6f8a', min: 72, max: 86, gate: 72, temp: -4, hazard: 'dark', palette: 'crypts', node: 'soul_bloom', material: 'soul_ash', boss: 'Vua Xương Vĩnh Hằng', desc: 'Vương quốc của người chết còn nhớ mình là ai: đại lộ hài cốt, hầm mộ cổ.' },
  abyss: { id: 'abyss', name: 'Vực Quỷ', icon: '😈', color: '#7a2f5a', min: 78, max: 92, gate: 78, temp: 14, hazard: 'lava', palette: 'abyss', node: 'brimstone_vein', material: 'hellstone', boss: 'Quỷ Vương Asmodai', desc: 'Triều đình của quỷ tộc: quảng trường ấn chú, cầu bắc qua vực lửa.' },
  divine: { id: 'divine', name: 'Thần Giới', icon: '✨', color: '#e8d48a', min: 88, max: 100, gate: 88, temp: 0, hazard: 'none', palette: 'divine', node: 'ambrosia_tree', material: 'ambrosia', boss: 'Người Gác Cổng Trời', desc: 'Đền thờ của các vị thần, nơi thử thách người được chọn.' },
  fallen: { id: 'fallen', name: 'Thần Vực Sa Ngã', icon: '💔', color: '#5a3f6a', min: 92, max: 100, gate: 92, temp: 0, hazard: 'corrupt', palette: 'fallen', node: 'ruin_crystal', material: 'fallen_halo', boss: 'Thần Sa Ngã Morvath', desc: 'Phần Thần giới đã mục ruỗng, nơi các vị thần sa ngã bị giam.' },
};

// ---------------------------------------------------------------- Layout

/** The start zone is the middle square, START_FRAC of the map side. */
export const START_FRAC = 0.5;
/** Outside this distance from the map center (fraction of the map side) is the celestial sea. */
export const CELESTIAL_RADIUS = 0.46;
/** Minimum ZoneGate openings on each border between two land zones. */
export const GATES_PER_BORDER = 2;
/** Start zone monster level never above this (old city / mountain bonus clamped). */
export const START_LEVEL_CAP = 12;

/** Maps taller than MAP_H carry the other layers below row MAP_H (layers.ts); solid space between them counts as the nearest region. */
const surfaceH = (h: number): number => (h > MAP_H ? MAP_H : h);
function layerRegion(x: number, y: number, h: number) {
  if (h <= MAP_H || y < MAP_H) return null;
  const r = layerRegionAt(x, y);
  if (r) return r;
  let best = LAYER_REGIONS[0]!;
  let bd = Infinity;
  for (const q of LAYER_REGIONS) {
    const d = Math.max(q.x - x, 0, x - q.x - q.w) + Math.max(q.y - y, 0, y - q.y - q.h);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

export function zoneAt(x: number, y: number, w: number, h: number): ZoneId {
  const lr = layerRegion(x, y, h);
  if (lr) return lr.zone;
  h = surfaceH(h);
  const cx = w / 2;
  const cy = h / 2;
  const dx = x - cx;
  const dy = y - cy;
  if (Math.abs(dx) < (w * START_FRAC) / 2 && Math.abs(dy) < (h * START_FRAC) / 2) return 'start';
  const r = Math.hypot(dx / w, dy / h);
  if (r > CELESTIAL_RADIUS) return 'celestial';
  return RING_ORDER[ringSector(dx, dy)];
}

/** Ring sector 0..7 (index into RING_ORDER) of an offset from the map center. 0 = west, then clockwise. */
export function ringSector(dx: number, dy: number): number {
  // Screen angle with y down: west = 180°. Clockwise on screen = increasing atan2(dy, dx).
  let a = (Math.atan2(dy, dx) * 180) / Math.PI - 180; // west → 0
  a = ((a % 360) + 360 + 22.5) % 360;
  return Math.floor(a / 45) % 8;
}

/** 0 at the zone's inner edge, 1 at its outer edge (start: distance from center to the start square's edge). */
export function zoneDepth(x: number, y: number, w: number, h: number): number {
  const lr = layerRegion(x, y, h);
  // Layer regions get harder from the west edge to the east edge (mapgen puts links and towns in the west half).
  if (lr) return Math.min(1, Math.max(0, (x - lr.x) / lr.w));
  h = surfaceH(h);
  const z = zoneAt(x, y, w, h);
  const dx = Math.abs(x - w / 2) / w;
  const dy = Math.abs(y - h / 2) / h;
  const half = START_FRAC / 2;
  if (z === 'start') return Math.min(1, Math.max(dx, dy) / half);
  if (z === 'celestial') return Math.min(1, Math.max(0, (Math.hypot(dx, dy) - CELESTIAL_RADIUS) / (0.707 - CELESTIAL_RADIUS)));
  const inner = Math.max(dx, dy) - half; // distance past the start square
  return Math.min(1, Math.max(0, inner / (CELESTIAL_RADIUS - half)));
}

/** Level of the place (x, y) for ring and island zones; the start zone returns null (keep the old home curve). */
export function zoneLevelAt(x: number, y: number, w: number, h: number): number | null {
  const z = ZONES[zoneAt(x, y, w, h)];
  if (z.id === 'start') return null;
  return Math.round(z.min + (z.max - z.min) * zoneDepth(x, y, w, h));
}

/** Player level needed to pass a ZoneGate tile at (tx, ty). */
export function gateLevelAt(tx: number, ty: number, w: number, h: number): number {
  return ZONES[zoneAt(tx + 0.5, ty + 0.5, w, h)].gate;
}

// ---------------------------------------------------------------- Waystones

export const WAYSTONE_RANGE = 3;
export const WAYSTONE_COMBAT_SEC = 10;
export function waystoneCost(to: ZoneId): number {
  return 20 + 2 * ZONES[to].min;
}

// ---------------------------------------------------------------- Hazards

export interface HazardDef {
  kind: HazardKind;
  name: string;
  icon: string;
  /** The consumable that cancels it (null = nothing needed / handled by gear). */
  ward: ItemId | null;
  desc: string;
}
export const WARD_SEC = 600;
/** Lava tile: % of max hp per second while standing on it (ward: ×0.2). */
export const LAVA_DAMAGE_FRAC = 0.08;
/** Bog tile (swamp): poison applied every this many seconds while on it, unwarded. */
export const BOG_POISON_EVERY_SEC = 3;
export const BOG_SPEED = 0.7;
/** Stonefall: a rock falls near a random player in the zone every this many seconds; warned circle, radius, % max hp. */
export const ROCKFALL_EVERY_SEC = 9;
export const ROCKFALL_WARN_SEC = 1.2;
export const ROCKFALL_RADIUS = 1.6;
export const ROCKFALL_DAMAGE_FRAC = 0.18;
/** Shadowlands: light radius in tiles without a torch / lantern / ward (the client draws night darkness all day). */
export const DARK_SIGHT = 4;
/** Celestial Islands: stamina regen multiplier unwarded. */
export const THIN_AIR_STAMINA = 0.6;
/** Coast: weather picks storm / heavy rain this many times more often. */
export const COAST_STORM_BIAS = 3;

export const HAZARDS: Record<HazardKind, HazardDef> = {
  none: { kind: 'none', name: '', icon: '', ward: null, desc: '' },
  rockfall: { kind: 'rockfall', name: 'Đá lở', icon: '☄️', ward: null, desc: 'Đá rơi xuống quanh người chơi; vòng đỏ báo trước, chạy khỏi vòng để né.' },
  poison: { kind: 'poison', name: 'Bùn độc', icon: '☠️', ward: 'ward_bog', desc: 'Đi trên bùn đầm thì chậm và trúng độc. Thuốc chống độc đầm chặn được.' },
  cold: { kind: 'cold', name: 'Rét cắt da', icon: '🥶', ward: 'ward_frost', desc: 'Lạnh −18 °C. Áo lông, lửa trại, Thuốc giữ ấm.' },
  heat: { kind: 'heat', name: 'Nắng thiêu', icon: '🥵', ward: 'ward_sun', desc: 'Ban ngày nóng +16 °C, đêm lạnh. Thuốc giải nhiệt.' },
  storm: { kind: 'storm', name: 'Bão biển', icon: '⛈️', ward: null, desc: 'Bão và mưa to thường xuyên hơn. Áo mưa, mái che.' },
  lava: { kind: 'lava', name: 'Dung nham', icon: '🔥', ward: 'ward_ember', desc: 'Đứng trên dung nham bị bỏng nặng. Thuốc kháng lửa giảm 80%.' },
  dark: { kind: 'dark', name: 'Bóng tối', icon: '🌑', ward: 'ward_light', desc: 'Luôn tối, chỉ thấy quanh mình. Đuốc, đèn hoặc Thuốc soi sáng.' },
  water: { kind: 'water', name: 'Dưới nước', icon: '💧', ward: 'ward_tide', desc: 'Hết không khí thì mất máu. Đồ lặn, bọt khí, Thuốc thở dưới nước.' },
  corrupt: { kind: 'corrupt', name: 'Tha hóa', icon: '💔', ward: 'ward_grace', desc: 'Khí tha hóa ngấm dần; đứng gần đàn thanh tẩy hoặc dùng Nước thánh để xua.' },
  thin_air: { kind: 'thin_air', name: 'Không khí loãng', icon: '💨', ward: 'ward_air', desc: 'Thể lực hồi chậm. Thuốc thở sâu.' },
};

// ---------------------------------------------------------------- Materials in gear

/** Zone materials needed by gear of a tier (smithing recipes add zoneMatQty(tier) of each). */
export function zoneMatsForTier(tier: number): ItemId[] {
  const byTier: Record<number, ZoneId[]> = {
    3: ['greenwood'], 4: ['stonefall'], 5: ['swamp'], 6: ['frozen', 'desert'], 7: ['coast'], 8: ['volcano'], 9: ['shadow'], 10: ['celestial'],
  };
  return (byTier[tier] ?? []).map((z) => ZONES[z].material).filter((m): m is ItemId => !!m);
}
/** Layer materials that may replace a surface material of the tier (same quantity, never both needed): smithing.ts smithCost. */
export function layerMatsForTier(tier: number): ItemId[] {
  const byTier: Record<number, ZoneId[]> = {
    3: ['canopy', 'ironroot'], 4: ['stonehalls'], 5: ['grotto'], 6: ['serpent'], 7: ['reef'], 8: ['atlantis', 'dragonsky'], 9: ['crypts', 'abyss'], 10: ['divine', 'fallen'],
  };
  return (byTier[tier] ?? []).map((z) => ZONES[z].material).filter((m): m is ItemId => !!m);
}
export function zoneMatQty(tier: number): number {
  return Math.ceil(tier / 2);
}
