
/*
 * Cities of the civilizations (2026-12-23, agent K). Data for the capital of each faction and a village per race, and the one pure
 * function that turns a template into tiles: cityLayout. The server (cities.ts) stamps it into the map; the client calls cityDecor /
 * cityDistricts on a MapLocation with `city` set, so walls, stalls and lamps are never sent.
 *
 * - Coordinates are tiles from the city centre (0, 0), x to the east, y to the south (doors face S or E, the sides the camera sees).
 *   Everything lies inside the circle CityTemplate.r; the map generator hands over flat free ground there.
 * - `paint`: shapes in order, each with a material (Mat); `mat` says which Terrain a people uses for it (null = the zone's own ground).
 * - `districts`: a rectangle whose lots are packed in rows (doors S) or, with flow 'col', in a column (doors E). A lot is written
 *   "purpose#id:WxH@x,y?": id, size and place are optional, a trailing "?" makes it optional. Any other lot that does not fit throws.
 * - `core`: the guarded part (inCity): guards and entry rules hold inside it. The envoy's lodge and the belt around stay outside.
 * - Solid street furniture and walls (decor.ts) are Terrain.Building tiles. Everything walkable stays connected (checked).
 */
import type { BuildingPurpose, MapLocation, NpcRole } from './atlas';
import { DECOR, type CityDecor, type DecorKind } from './decor';
import type { FactionId } from './factions';
import type { DoorSide } from './interiors';
import { RACES, type RaceId } from './races';
import { Terrain } from './types';

export type DistrictKind = 'palace' | 'homes' | 'market' | 'workshops' | 'inn' | 'guild' | 'government' | 'training' | 'storage' | 'temple' | 'race' | 'gate';
export const DISTRICTS: Record<DistrictKind, string> = {
  palace: 'Cung điện', homes: 'Khu nhà dân', market: 'Khu chợ', workshops: 'Phố nghề', inn: 'Phố quán trọ', guild: 'Khu phường hội', government: 'Khu công đường',
  training: 'Bãi tập', storage: 'Khu kho', temple: 'Khu đền', race: 'Khu lễ hội', gate: 'Trạm sứ giả',
};
/** g ground, s street, q square, b bridge, a accent ground, f fields, v void, w water, x solid rock, r track, o air vent. */
export type Mat = 'g' | 's' | 'q' | 'b' | 'a' | 'f' | 'v' | 'w' | 'x' | 'r' | 'o';
const SOLID_MAT = new Set<Mat>(['v', 'w', 'x']);
/** R rect x y w h; C the same with a crooked edge; D disc x y r; O ring x y r0 r1; L line x y x2 y2 width. */
export type Paint = [Mat, 'R' | 'C' | 'D' | 'O' | 'L', number, number, number, number?, number?];
export interface CityDistrict {
  kind: DistrictKind;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  flow?: 'row' | 'col';
  align?: 'left' | 'center' | 'right';
  lots: string[];
}
export interface CityGate { x: number; y: number; side: 'N' | 'S' | 'E' | 'W'; look?: 'gate' | 'arch' }
type WallShape = ['R', number, number, number, number] | ['O', number, number, number];
export interface CityTemplate {
  id: string;
  faction: FactionId;
  race: RaceId;
  kind: 'capital' | 'village';
  r: number;
  core: { r: number } | { x: number; y: number; w: number; h: number };
  mat: Partial<Record<Mat, Terrain | null>>;
  paint: Paint[];
  walls?: WallShape[];
  /** The first one is the main gate (envoy). */
  gates: CityGate[];
  districts: CityDistrict[];
  decor: [DecorKind, number, number, (0 | 1)?, number?][];
  /** Shown job of a slot (server people). */
  titles?: Record<string, string>;
  desc: string;
}
export interface CityLot {
  id: string;
  p: BuildingPurpose;
  x: number;
  y: number;
  w: number;
  h: number;
  side: DoorSide;
  district: number;
  required: boolean;
  door: { x: number; y: number };
  apron: { x: number; y: number };
}

const SIZE: Partial<Record<BuildingPurpose, [number, number]>> = {
  palace: [13, 8], temple: [8, 6], arena: [11, 8], market: [8, 5], theatre: [8, 6], townhall: [7, 5], barracks: [7, 5], inn: [7, 5], guild: [6, 5], library: [6, 5],
  forge_hall: [7, 5], storage: [6, 4], training: [7, 5],
};
const LOT_ROLE: Partial<Record<BuildingPurpose, NpcRole>> = {
  palace: 'elder', temple: 'summoner', arena: 'instructor', market: 'trader', theatre: 'innkeeper', townhall: 'elder', barracks: 'guard', inn: 'innkeeper', guild: 'quest', library: 'enchanter',
  forge_hall: 'smith', storage: 'carpenter', training: 'instructor', alchemist: 'alchemist', shop: 'trader', clinic: 'medic', workshop: 'carpenter',
};
export const lotRole = (lot: { id: string; p: BuildingPurpose }): NpcRole | undefined => (lot.id === 'envoy' ? 'quest' : lot.id === 'smithy' ? 'smith' : LOT_ROLE[lot.p]);

// ---------------------------------------------------------------- Templates

const D = (kind: DistrictKind, x: number, y: number, w: number, h: number, lots: string, o: Partial<CityDistrict> = {}): CityDistrict => ({ kind, x, y, w, h, lots: lots.split(' '), ...o });
/** The envoy's lodge outside a southern main gate. */
const ENVOY = D('gate', 6, 27, 4, 5, 'house#envoy:4x3@6,27');
const ringOf = (n: number, r: number, from = 90): [number, number][] =>
  Array.from({ length: n }, (_, k) => [Math.round(Math.cos(((from + (k * 360) / n) * Math.PI) / 180) * r), Math.round(Math.sin(((from + (k * 360) / n) * Math.PI) / 180) * r)]);

const T = Terrain;
type Cap = Omit<CityTemplate, 'id' | 'kind' | 'r' | 'race' | 'faction' | 'core'> & Partial<Pick<CityTemplate, 'core'>>;
const cap = (faction: FactionId, race: RaceId, t: Cap): CityTemplate => ({ id: faction, faction, race, kind: 'capital', r: 32, core: { r: 26.5 }, ...t });

/** Elven platforms: seven around the mother tree. */
const EP = ringOf(7, 19.5);
const elfDisc = (k: number, kind: DistrictKind, lots: string): CityDistrict => D(kind, EP[k]![0] - 4, EP[k]![1] - 5, 9, 12, lots, { align: 'center' });

const CAPITALS: CityTemplate[] = [
  cap('kingdom', 'human', {
    desc: 'Thành có tường đá bốn cửa, quảng trường chợ ở giữa và cờ của Nữ vương Elinor trên mọi nóc nhà.',
    core: { x: -24, y: -18, w: 49, h: 37 },
    mat: { g: null, s: T.Road, q: T.Pavement, f: T.Farmland },
    paint: [['s', 'R', -1, -17, 3, 35], ['s', 'R', -23, -1, 47, 3], ['q', 'R', -8, -5, 17, 11], ['f', 'R', -17, 21, 12, 5], ['f', 'R', 13, 21, 5, 5]],
    walls: [['R', -24, -18, 49, 37]],
    gates: [{ x: 0, y: 18, side: 'S' }, { x: 0, y: -18, side: 'N' }, { x: -24, y: 0, side: 'W' }, { x: 24, y: 0, side: 'E' }],
    districts: [
      D('palace', -23, -17, 21, 9, 'palace barracks'), D('government', -23, -7, 14, 6, 'townhall library'),
      D('temple', 3, -17, 21, 8, 'temple guild alchemist'), D('training', 10, -7, 14, 6, 'training storage'),
      D('inn', -23, 3, 14, 6, 'inn shop'), D('homes', -23, 10, 21, 6, 'clinic workshop house'),
      D('market', 10, 3, 14, 6, 'market shop'), D('workshops', 3, 10, 21, 6, 'forge_hall house house'), D('gate', 5, 20, 4, 5, 'house#envoy:4x3@5,20'),
    ],
    decor: [['fountain', -1, -4], ['well', 5, 4], ['stall', -7, -4], ['stall', -7, -1], ['stall', 6, -4], ['stall', 6, -1], ['statue', -4, 4], ['stall', -7, 4], ['bench', 3, -4], ['bench', -4, -4], ['tree', -4, 14], ['tree', -5, 16], ['tree', 22, 16], ['tree', 14, 16], ['monument', -6, 11]],
  }),
  cap('canopy', 'elf', {
    desc: 'Bảy sàn gỗ sống quanh Cây Mẹ, nối nhau bằng cầu treo trên tầng lá.',
    mat: { g: T.Platform, s: T.Platform, q: T.Moss, b: T.Bridge, a: T.Moss, v: T.Chasm },
    paint: [
      ['v', 'D', 0, 0, 28.4], ['g', 'O', 0, 0, 28.4, 33], ['g', 'D', 9, 28, 5],
      ...EP.map(([x, y], k): Paint => ['b', 'L', x, y, EP[(k + 1) % 7]![0], EP[(k + 1) % 7]![1], 2]), ...EP.map(([x, y]): Paint => ['b', 'L', 0, 0, x, y, 2]),
      ['b', 'L', 0, 19, 0, 30, 3], ['b', 'L', EP[2]![0], EP[2]![1], -29, EP[2]![1] - 1, 3], ['b', 'L', EP[5]![0], EP[5]![1], 29, EP[5]![1] - 1, 3],
      ...EP.map(([x, y]): Paint => ['g', 'D', x, y, 7.3]), ['g', 'D', 0, 0, 11], ['q', 'O', 0, 4, 2.5, 5],
    ],
    gates: [{ x: 0, y: 27, side: 'S', look: 'arch' }, { x: -27, y: EP[2]![1] - 1, side: 'W', look: 'arch' }, { x: 27, y: EP[5]![1] - 1, side: 'E', look: 'arch' }],
    districts: [
      D('palace', -5, -9, 11, 9, 'palace:11x8@-5,-9'), elfDisc(0, 'market', 'market shop:4x4 house:4x4'), elfDisc(1, 'inn', 'inn house:4x4 house:4x4'), elfDisc(2, 'guild', 'guild house:4x4 alchemist:4x4'),
      elfDisc(3, 'training', 'training forge_hall:4x4 house:4x4'), elfDisc(4, 'temple', 'temple'), elfDisc(5, 'government', 'library house:4x4 clinic:4x4'), elfDisc(6, 'storage', 'barracks storage:4x4 workshop:4x4'), ENVOY,
    ],
    decor: [['monument', -1, 3], ['tree', -8, 2], ['tree', 8, 2], ['planter', -4, 7], ['planter', 4, 7], ['bench', -5, 3, 1], ['bench', 5, 3, 1], ['tree', EP[4]![0], EP[4]![1] + 4], ['planter', EP[4]![0] - 3, EP[4]![1] + 4], ['planter', EP[4]![0] + 3, EP[4]![1] + 4]],
  }),
  cap('ironroot', 'goblin', {
    desc: 'Những đường hầm ngoằn ngoèo quanh khu chợ trời, đường ray chạy xuyên qua giữa các sạp hàng.',
    mat: { g: T.CaveFloor, s: T.CaveFloor, q: T.CaveFloor, a: T.Moss, x: T.RootWall, r: T.Rail },
    paint: [
      ['x', 'D', 0, 0, 26.4], ['g', 'C', -7, -23, 15, 11], ['g', 'C', 10, -18, 9, 9], ['g', 'C', -18, -18, 9, 9], ['g', 'C', 11, -8, 14, 16], ['g', 'C', -24, -8, 14, 16],
      ['g', 'C', -17, 9, 15, 7], ['g', 'C', -12, 16, 10, 7], ['g', 'C', 3, 9, 15, 7], ['g', 'C', 3, 15, 10, 8],
      ['g', 'D', 0, 0, 9], ['g', 'L', -1, -8, 2, -14, 4], ['g', 'L', 6, -5, 14, -11, 3], ['g', 'L', -6, -5, -13, -11, 3], ['g', 'L', 0, 8, -2, 14, 3], ['g', 'L', -2, 14, 1, 20, 3], ['g', 'L', 1, 20, 0, 27, 3],
      ['g', 'L', -22, 0, -28, 2, 3], ['g', 'L', 22, 0, 28, -2, 3],
      ['a', 'D', -6, 4, 2.5], ['a', 'D', 13, 14, 2], ['a', 'D', -9, 21, 2], ['r', 'L', -28, 2, -11, 0, 1], ['r', 'L', -11, 0, 11, 0, 1], ['r', 'L', 11, 0, 28, -2, 1],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: 1, side: 'W', look: 'arch' }, { x: 26, y: -1, side: 'E', look: 'arch' }],
    districts: [
      D('palace', -5, -22, 11, 8, 'palace:11x7'), D('race', 10, -17, 9, 7, 'arena:8x5'), D('training', -18, -17, 9, 7, 'training'), D('market', -4, -7, 8, 6, 'market'),
      D('inn', 12, -7, 13, 6, 'inn shop'), D('workshops', 12, 2, 13, 6, 'workshop forge_hall'), D('government', -24, -7, 13, 6, 'barracks clinic'), D('storage', -24, 2, 13, 6, 'storage guild'),
      D('homes', -17, 10, 14, 5, 'house:4x4 house:4x4 house:4x4'), D('homes', -12, 17, 9, 5, 'house:4x4 house:4x4'), D('homes', 4, 10, 14, 5, 'alchemist house:4x4'), D('temple', 4, 16, 8, 6, 'temple:8x5'), ENVOY,
    ],
    decor: [['stall', -6, 3], ['stall', -2, 5], ['stall', 3, 3], ['stall', 5, -3], ['goods', -7, -2], ['goods', -4, 6], ['goods', 6, 2], ['monument', 1, 5], ['goods', -7, 4], ['tree', -16, -11], ['tree', 16, -11], ['tree', 16, 14]],
  }),
  cap('stoneforge', 'dwarf', {
    desc: 'Đại sảnh thẳng tắp tạc trong đá: trục chính dẫn từ cổng tới ngai vua, hai bên là phố lò rèn.',
    mat: { g: T.CaveFloor, s: T.Pavement, q: T.Pavement, x: T.CarvedWall, a: T.Road },
    paint: [
      ['x', 'D', 0, 0, 26.4], ['g', 'R', -7, -24, 15, 10], ['q', 'R', -7, -15, 15, 9], ['q', 'R', -3, -8, 7, 36],
      ['s', 'R', -23, -7, 47, 3], ['g', 'R', 8, -13, 15, 6], ['g', 'R', -23, -13, 15, 6], ['s', 'R', -28, 2, 57, 3], ['g', 'R', 4, -3, 21, 5], ['g', 'R', -25, -3, 21, 5],
      ['s', 'R', -21, 13, 43, 3], ['g', 'R', 4, 8, 17, 5], ['g', 'R', -21, 8, 17, 5], ['s', 'R', -14, 21, 29, 2], ['g', 'R', 4, 17, 10, 4], ['g', 'R', -14, 17, 11, 4], ['a', 'R', 0, -5, 1, 32],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: 3, side: 'W' }, { x: 26, y: 3, side: 'E' }],
    districts: [
      D('palace', -6, -23, 13, 9, 'palace'), D('workshops', 9, -12, 14, 6, 'forge_hall barracks:6x5'), D('training', -22, -12, 14, 6, 'training:6x5 temple:7x5'), D('inn', 5, -3, 20, 6, 'inn shop alchemist'),
      D('market', -24, -3, 20, 6, 'workshop clinic market', { align: 'right' }), D('guild', 5, 8, 16, 6, 'guild house'), D('storage', -20, 8, 16, 6, 'house storage', { align: 'right' }),
      D('homes', 5, 17, 9, 5, 'house:4x4 house:4x4'), D('homes', -13, 17, 9, 5, 'house:4x4 house:4x4'), ENVOY,
    ],
    decor: [['monument', -1, -13], ['statue', -3, 0], ['statue', 3, 0], ['statue', -3, 8], ['statue', 3, 8], ['brazier', -5, -9], ['brazier', 5, -9], ['statue', -3, 18], ['statue', 3, 18], ['stall', -10, 4], ['stall', 7, 4], ['goods', -19, -4 - 1]],
  }),
  cap('marsh', 'slime', {
    desc: 'Nhà pha lê mọc thành vòng quanh Hồ Ngân. Đêm xuống mặt hồ ngân lên từng tiếng.',
    mat: { g: T.Moss, s: T.CaveFloor, q: T.CaveFloor, b: T.Bridge, a: T.CaveFloor, w: T.Water, x: T.Crystal },
    paint: [
      ['g', 'D', 0, 0, 26.4], ['s', 'O', 0, 1, 9, 11.4], ['w', 'D', 0, 1, 9], ['w', 'D', -7, 5, 4], ['w', 'D', 6, -3, 4.5], ['g', 'D', 0, 1, 3.6], ['b', 'R', -1, -9, 2, 8],
      ['a', 'D', -17, -3, 3], ['a', 'D', 17, 7, 3], ['a', 'D', -13, 22, 2.5], ['x', 'O', 0, 0, 25.6, 26.5], ['s', 'L', 0, 10, 1, 28, 3], ['s', 'L', -11, 5, -28, 7, 3], ['s', 'L', 11, 6, 28, 7, 3],
      ['x', 'D', -22, -11, 1.2], ['x', 'D', 20, -13, 1.6], ['x', 'D', 22, 17, 1.2],
    ],
    gates: [{ x: 1, y: 26, side: 'S', look: 'arch' }, { x: -26, y: 7, side: 'W', look: 'arch' }, { x: 26, y: 7, side: 'E', look: 'arch' }],
    districts: [
      D('palace', -5, -20, 11, 9, 'palace:11x8'), D('temple', -16, -17, 8, 7, 'temple'), D('training', 9, -17, 7, 6, 'training'), D('inn', -24, -8, 13, 6, 'inn clinic'), D('guild', -24, 0, 13, 6, 'barracks alchemist'),
      D('market', 12, -7, 13, 6, 'market house:4x4'), D('guild', 12, 1, 12, 6, 'guild shop'), D('homes', -20, 11, 16, 5, 'house house:4x4 house'), D('homes', -14, 18, 11, 5, 'house house:4x4'),
      D('storage', 5, 12, 16, 5, 'storage house:4x4 workshop:4x4'), D('workshops', 5, 18, 7, 6, 'forge_hall'), ENVOY,
    ],
    decor: [['monument', -1, 1], ['tree', -10, -9], ['tree', 9, -9], ['tree', 14, 21], ['tree', -4, 13], ['planter', -20, 9], ['planter', 14, 9], ['bench', -3, 12], ['bench', 4, 12], ['stall', 9, 9], ['stall', -12, 8]],
  }),
  cap('dragonspine', 'dragonkin', {
    desc: 'Thành ba bậc trên đỉnh núi: chợ và lò rèn ở bậc dưới, các gia tộc ở bậc giữa, sảnh rồng trên cùng.',
    mat: { g: null, s: T.Road, q: T.Pavement, x: T.Mountain },
    paint: [
      ['x', 'O', 0, 0, 25.6, 27], ['s', 'R', -1, -9, 3, 37], ['s', 'R', -23, 6, 47, 1], ['x', 'R', -25, -11, 51, 2], ['x', 'R', -25, 6, 51, 2], ['s', 'R', -2, -12, 5, 4], ['s', 'R', -2, 5, 5, 4], ['s', 'R', -20, -12, 3, 4], ['s', 'R', 18, -12, 3, 4],
      ['s', 'R', -20, 5, 3, 4], ['s', 'R', 18, 5, 3, 4], ['s', 'R', -24, -2, 49, 1], ['q', 'R', -6, -2, 13, 7], ['q', 'R', -7, -14, 15, 3], ['s', 'R', -22, 14, 45, 2], ['s', 'L', -24, -1, -30, -1, 3], ['s', 'L', 24, -1, 30, -1, 3],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: -1, side: 'W' }, { x: 26, y: -1, side: 'E' }],
    districts: [
      D('palace', -6, -23, 13, 9, 'palace'), D('race', -17, -19, 9, 7, 'arena:9x6'), D('temple', 9, -19, 8, 7, 'temple'), D('training', -23, -8, 21, 6, 'barracks training clinic'), D('guild', 3, -8, 21, 6, 'guild inn shop'),
      D('workshops', -23, 0, 16, 5, 'workshop alchemist house:4x4'), D('market', 8, 0, 16, 5, 'market:8x4 house', { align: 'right' }), D('storage', -22, 9, 20, 6, 'forge_hall storage house'), D('homes', 3, 9, 20, 6, 'house house house'),
      D('homes', -16, 17, 13, 5, 'house house', { align: 'right' }), D('homes', 4, 17, 13, 5, 'house house'), ENVOY,
    ],
    decor: [['monument', -1, 1], ['statue', -7, -13], ['statue', 7, -13], ['brazier', -5, -12], ['brazier', 5, -12], ['stall', 4, 3], ['stall', -6, 3], ['brazier', -4, 0], ['brazier', 4, 0], ['goods', -19, 12 + 4]],
  }),
  cap('forsaken', 'undead', {
    desc: 'Ba đại lộ lát đá song song giữa hai hàng lăng mộ. Người chết vẫn đi chợ, vẫn chào nhau.',
    core: { x: -22, y: -20, w: 45, h: 41 },
    mat: { g: null, s: T.Pavement, q: T.Marble, a: T.Moss },
    paint: [['s', 'R', -13, -19, 3, 39], ['q', 'R', -2, -10, 5, 30], ['s', 'R', 11, -19, 3, 39], ['s', 'R', -21, -11, 43, 2], ['s', 'R', -21, 19, 43, 1], ['q', 'R', -7, -11, 15, 2]],
    walls: [['R', -22, -20, 45, 41]],
    gates: [{ x: 0, y: 20, side: 'S' }, { x: -12, y: -20, side: 'N' }, { x: 22, y: -10, side: 'E' }],
    districts: [
      D('palace', -6, -19, 13, 9, 'palace'), D('government', -20, -19, 7, 8, 'barracks', { flow: 'col' }), D('guild', -20, -9, 7, 28, 'library:7x5 guild:6x5 clinic house house', { flow: 'col', align: 'right' }),
      D('temple', -9, -8, 7, 27, 'temple:7x6 inn house house house', { flow: 'col', align: 'right' }), D('market', 4, -8, 7, 27, 'market:7x5 forge_hall shop workshop alchemist', { flow: 'col', align: 'right' }),
      D('training', 15, -19, 6, 8, 'training:6x5', { flow: 'col' }), D('homes', 15, -8, 6, 27, 'storage house house house', { flow: 'col', align: 'right' }), D('gate', 5, 22, 4, 5, 'house#envoy:4x3@5,22'),
    ],
    decor: [['monument', -1, -7], ['statue', 0, 4], ['statue', 0, 9], ['statue', 0, 14], ['goods', 15, -4], ['tree', 8, -18], ['tree', -8, -18], ['statue', 8, -14], ['statue', -8, -14], ['planter', 19, 14], ['planter', 17, 15], ['tree', 16, 17]],
  }),
  cap('crimson', 'vampire', {
    desc: 'Lâu đài với sân trong đầy tượng đá, dưới chân là phố đêm mái nhọn sáng đèn đỏ.',
    mat: { g: null, s: T.Pavement, q: T.Marble, x: T.Mountain },
    paint: [['x', 'R', -14, -26, 29, 4], ['q', 'R', -10, -21, 21, 17], ['s', 'R', -1, -5, 3, 34], ['s', 'R', -25, -3, 51, 3], ['s', 'R', -23, 6, 47, 2], ['s', 'R', -20, 14, 41, 2]],
    walls: [['O', 0, 0, 26], ['R', -11, -22, 23, 19]],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: 0, y: -4, side: 'S' }, { x: -26, y: -2, side: 'W' }, { x: 26, y: -2, side: 'E' }],
    districts: [
      D('palace', -6, -20, 13, 9, 'palace'), D('temple', -21, -11, 9, 7, 'temple'), D('race', 13, -11, 9, 7, 'theatre'), D('government', -24, 1, 21, 6, 'inn barracks shop', { align: 'right' }), D('market', 4, 1, 21, 6, 'market guild clinic'),
      D('training', -21, 9, 18, 6, 'house:4x4 alchemist training', { align: 'right' }), D('workshops', 4, 9, 18, 6, 'forge_hall workshop house:4x4'), D('homes', -15, 17, 12, 5, 'house house', { align: 'right' }), D('storage', 4, 17, 12, 5, 'house storage:5x4'), ENVOY,
    ],
    decor: [['fountain', -1, -10], ['statue', -8, -11], ['statue', 8, -11], ['statue', -8, -6], ['statue', 8, -6], ['monument', -9, -16], ['tree', 8, -17], ['tree', 8, -14], ['planter', -5, -8], ['planter', 5, -8], ['bench', -5, -10, 1], ['bench', 5, -10, 1], ['stall', 14, 7], ['stall', 7, 7]],
  }),
  cap('abyssal', 'demon', {
    desc: 'Vực lửa ôm lấy đấu trường, các dãy phố xếp vòng quanh như khán đài. Mọi hợp đồng đều ký ở đây.',
    mat: { g: T.CaveFloor, s: T.Pavement, q: T.Marble, b: T.Bridge, v: T.Chasm, x: T.CarvedWall },
    paint: [
      ['g', 'D', 0, 0, 26.4], ['x', 'O', 0, 0, 25.6, 26.6], ['s', 'O', 0, 0, 12.4, 14], ['v', 'O', 0, 0, 10.4, 12.4], ['q', 'D', 0, 0, 10.4], ['b', 'R', -1, 9, 3, 5], ['b', 'R', -1, -14, 3, 5], ['b', 'R', -14, 2, 5, 3], ['b', 'R', 10, 2, 5, 3],
      ['s', 'R', -1, 13, 3, 16], ['s', 'R', -24, 5, 11, 2], ['s', 'R', 14, 5, 11, 2], ['s', 'R', -28, 6, 5, 3], ['s', 'R', 24, 6, 5, 3], ['q', 'R', -6, -16, 13, 2], ['x', 'R', -5, -26, 11, 2],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: 7, side: 'W' }, { x: 26, y: 7, side: 'E' }],
    districts: [
      D('palace', -6, -24, 13, 9, 'palace'), D('race', -5, -8, 11, 9, 'arena@-5,-8'), D('workshops', -17, -18, 8, 6, 'forge_hall'), D('guild', 9, -18, 8, 6, 'guild'), D('government', -24, -8, 11, 6, 'storage:4x4 barracks:6x5', { align: 'right' }),
      D('inn', -24, 0, 10, 6, 'shop:4x4 inn:5x5', { align: 'right' }), D('homes', -23, 9, 11, 5, 'clinic:4x4 house', { align: 'right' }), D('homes', -18, 16, 15, 5, 'house:4x4 house:4x4 house:4x4', { align: 'right' }), D('race', 14, -9, 9, 7, 'theatre'),
      D('market', 15, 0, 9, 6, 'market'), D('workshops', 13, 9, 11, 5, 'workshop alchemist:4x4'), D('temple', 4, 15, 13, 6, 'temple:8x5 house:4x4'), ENVOY,
    ],
    decor: [['monument', -1, 5], ['brazier', -8, 2], ['brazier', 8, 2], ['brazier', -4, 7], ['brazier', 4, 7], ['statue', -5, -15], ['statue', 5, -15], ['bench', -5, 4], ['bench', 5, 4]],
  }),
  cap('serpent', 'lamia', {
    desc: 'Đền rắn nằm giữa vòng kênh, nước ngầm chảy qua mọi khu phố và vườn độc dược.',
    mat: { g: T.CaveFloor, s: T.Pavement, q: T.Marble, b: T.Bridge, w: T.Water, a: T.Moss, x: T.CarvedWall },
    paint: [
      ['g', 'D', 0, 0, 26.4], ['x', 'O', 0, 0, 25.6, 26.6], ['w', 'R', -10, -11, 21, 17], ['q', 'R', -8, -9, 17, 13], ['w', 'R', -25, 6, 16, 2], ['w', 'R', 10, 6, 16, 2], ['w', 'R', -10, 4, 2, 4], ['w', 'R', 9, 4, 2, 4],
      ['a', 'D', -13, -20, 3], ['a', 'D', 13, -20, 3], ['s', 'R', -1, 6, 3, 23], ['b', 'R', -1, 4, 3, 2], ['b', 'R', -1, -11, 3, 2], ['b', 'R', -10, 0, 2, 2], ['b', 'R', 9, 0, 2, 2], ['b', 'R', -13, 6, 2, 2], ['b', 'R', 13, 6, 2, 2], ['b', 'R', -22, 6, 2, 2], ['b', 'R', 21, 6, 2, 2],
      ['q', 'R', -6, -15, 13, 4], ['s', 'R', -24, -3, 13, 2], ['s', 'R', 12, -3, 13, 2], ['s', 'R', -22, 13, 45, 2], ['s', 'R', -28, -2, 5, 3], ['s', 'R', 24, -2, 5, 3],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: -1, side: 'W' }, { x: 26, y: -1, side: 'E' }],
    districts: [
      D('palace', -6, -23, 13, 9, 'palace'), D('temple', -5, -7, 10, 8, 'temple:10x7@-5,-7'), D('training', -17, -17, 8, 6, 'training'), D('government', 9, -17, 8, 6, 'library'), D('market', -24, -8, 13, 6, 'market house:4x4'),
      D('inn', -24, 0, 13, 6, 'inn:6x5 shop', { align: 'right' }), D('government', 12, -8, 13, 6, 'barracks house'), D('guild', 12, 0, 13, 6, 'guild workshop'), D('workshops', -23, 9, 12, 5, 'clinic:4x4 alchemist', { align: 'right' }), D('homes', 12, 9, 12, 5, 'house house'),
      D('homes', -18, 16, 15, 5, 'house:4x4 house:4x4 house:4x4', { align: 'right' }), D('storage', 4, 16, 14, 6, 'forge_hall storage:4x4'), ENVOY,
    ],
    decor: [['statue', -7, 2], ['statue', 7, 2], ['statue', -7, -8], ['statue', 7, -8], ['monument', 4, 1 - 0], ['brazier', -3, 2], ['tree', -13, -21], ['tree', 13, -21], ['planter', -15, -20], ['planter', 15, -20], ['statue', -5, -13], ['statue', 5, -13]],
  }),
  cap('atlantis', 'atlantean', {
    desc: 'Ba vòng đất cẩm thạch cách nhau bằng hào nước sâu, cung điện của Nữ hoàng Thalassa ở chính giữa.',
    mat: { g: T.Seabed, s: T.Marble, q: T.Marble, b: T.Bridge, v: T.Chasm, o: T.AirVent, a: T.Seabed },
    paint: [
      ['g', 'D', 0, 0, 33], ['v', 'O', 0, 0, 18.4, 19.5], ['s', 'O', 0, 0, 10.9, 12.3], ['v', 'O', 0, 0, 9, 10.9], ['q', 'D', 0, 0, 9], ['b', 'R', -1, 8, 3, 4], ['b', 'R', -1, -12, 3, 4], ['b', 'R', -12, 0, 4, 2], ['b', 'R', 9, 0, 4, 2],
      ['b', 'R', -1, 18, 3, 4], ['b', 'R', -1, -21, 3, 4], ['b', 'R', -21, 0, 4, 1], ['b', 'R', 18, 0, 4, 1], ['s', 'R', -7, 17, 15, 1], ['s', 'R', -1, 21, 3, 8], ['s', 'R', -28, -1, 4, 3], ['s', 'R', 25, -1, 4, 3],
      ['o', 'D', 5, 5, 0.9], ['o', 'D', -5, 5, 0.9], ['o', 'D', 0, -19, 0.6], ['o', 'D', 11, -13, 0.6], ['o', 'D', -13, 12, 0.6], ['o', 'D', 22, 8, 0.9], ['o', 'D', -22, 8, 0.9], ['o', 'D', 3, 24, 0.9],
    ],
    walls: [['O', 0, 0, 26]],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -26, y: 0, side: 'W' }, { x: 26, y: 0, side: 'E' }],
    districts: [
      D('palace', -5, -7, 11, 8, 'palace:11x7@-5,-7'), D('market', -7, -17, 14, 6, 'market shop'), D('temple', -7, 12, 14, 6, 'temple:8x5 clinic'), D('government', -17, -6, 6, 6, 'barracks:6x5'), D('inn', -17, 1, 6, 6, 'inn:6x5'), D('workshops', 12, -6, 6, 6, 'forge_hall:6x5'),
      D('guild', 12, 1, 6, 6, 'guild:6x5'), D('government', -12, -12, 4, 5, 'library:4x4'), D('workshops', 9, -12, 4, 5, 'alchemist:4x4'), D('workshops', 9, 8, 4, 5, 'workshop:4x4'), D('homes', -12, 8, 4, 5, 'house:4x4'),
      D('storage', -7, -24, 4, 5, 'storage:4x4'), D('homes', 4, -24, 4, 5, 'house:4x4'), D('homes', 14, -18, 4, 5, 'house:4x4'), D('homes', -17, -18, 4, 5, 'house:4x4'), D('training', 21, -5, 4, 5, 'training:4x4'), D('homes', -24, -5, 4, 5, 'house:4x4'),
      D('homes', 15, 14, 4, 5, 'house:4x4'), D('homes', -18, 14, 4, 5, 'house:4x4'), D('homes', -9, 20, 4, 5, 'house:4x4'), ENVOY,
    ],
    decor: [['monument', -1, 4], ['statue', -7, 0 - 2], ['statue', 7, -2], ['statue', -3, 6], ['statue', 3, 6], ['tree', 21, 11], ['tree', -21, 11], ['tree', 11, -21], ['tree', -11, -21], ['tree', 9, 22], ['stall', 5, 23]],
  }),
  cap('divine', 'celestial', {
    desc: 'Thành cẩm thạch đối xứng tuyệt đối giữa trời sao, mọi con đường đều dẫn tới Đài Cân.',
    mat: { g: T.Marble, s: T.Marble, q: T.Pavement, b: T.Bridge, v: T.Chasm },
    paint: [
      ['v', 'D', 0, 0, 28.4], ['g', 'O', 0, 0, 28.4, 33], ['g', 'D', 9, 28, 5], ['b', 'R', -1, -16, 3, 45], ['b', 'R', -29, -2, 59, 3], ['b', 'L', -14, -11, -6, -4, 2], ['b', 'L', 14, -11, 6, -4, 2], ['b', 'L', -11, 12, -5, 5, 2], ['b', 'L', 11, 12, 5, 5, 2],
      ['g', 'R', -9, -25, 19, 13], ['g', 'R', -25, -8, 14, 16], ['g', 'R', 12, -8, 14, 16], ['g', 'R', -19, -18, 10, 9], ['g', 'R', 10, -18, 10, 9], ['g', 'R', -20, 11, 15, 7], ['g', 'R', 6, 11, 15, 7], ['g', 'R', -15, 17, 10, 6], ['g', 'R', 6, 17, 10, 6], ['g', 'D', 0, 0, 8.4], ['q', 'O', 0, 0, 5.5, 7.5],
      ['q', 'R', -25, -2, 14, 2], ['q', 'R', 12, -2, 14, 2],
    ],
    gates: [{ x: 0, y: 26, side: 'S' }, { x: -27, y: -1, side: 'W', look: 'arch' }, { x: 27, y: -1, side: 'E', look: 'arch' }],
    districts: [
      D('palace', -6, -24, 13, 9, 'palace'), D('temple', -18, -17, 8, 7, 'temple'), D('market', 11, -17, 8, 7, 'market:8x6'), D('government', -24, -7, 12, 6, 'barracks:7x5 clinic:4x5'), D('inn', 13, -7, 12, 6, 'shop:4x5 inn:7x5'), D('guild', -24, 1, 12, 6, 'library:5x5 guild:6x5'),
      D('training', 13, 1, 12, 6, 'training:6x5 alchemist:5x5'), D('homes', -19, 12, 14, 5, 'house:4x4 house:4x4 house:4x4'), D('homes', 7, 12, 14, 5, 'house:4x4 house:4x4 house:4x4'), D('workshops', -14, 18, 9, 5, 'workshop:4x4 house:4x4'), D('storage', 7, 18, 9, 5, 'forge_hall:4x4 storage:4x4'), ENVOY,
    ],
    decor: [['monument', -1, 2], ['statue', -5, 0], ['statue', 5, 0], ['brazier', -3, -6], ['brazier', 3, -6], ['statue', -7, -14], ['statue', 7, -14], ['tree', -8, -23], ['tree', 8, -23], ['tree', -8, -20], ['tree', 8, -20]],
  }),
];

// ---- Villages

/** Lots of a village in order: hall, inn, shop, clinic, smithy, watch, two homes, the building of its people. */
const VL = (special = 'house:5x4'): string[] => ['townhall:6x5', 'inn:6x5', 'shop:5x4', 'clinic:5x4', 'workshop#smithy:5x4', 'barracks:5x4', 'house:5x4', 'house:5x4', special];
const VK: DistrictKind[] = ['government', 'inn', 'market', 'market', 'workshops', 'government', 'homes', 'homes', 'race'];
type Spot = [number, number, string?];
/** Places for VL (north-west corners); 'E' = door to the east. */
const VILLAGE_PLANS: Record<'cross' | 'ring' | 'axis' | 'crooked', Spot[]> = {
  cross: [[-9, -12], [-2, -12], [-11, -3], [6, -3], [5, -12 + 1], [-9, 5], [-3, 5 + 1], [3, 5], [9, 3]],
  ring: [[-3, -14], [4, -12], [9, -4], [8, 3], [2, 9], [-7, 9], [-12, 4], [-14, -3], [-10, -10]],
  axis: [[-3, -14], [4, -8], [-9, -8, 'E'], [-9, -3, 'E'], [4, -1], [-9, 2, 'E'], [4, 5], [-9, 7, 'E'], [10, 0]],
  crooked: [[-7, -13], [1, -11], [8, -6], [-13, -6], [6, 1], [-5, -5], [-12, 1], [-9, 7], [0, 7]],
};
function village(faction: FactionId, race: RaceId, plan: keyof typeof VILLAGE_PLANS, special: string | undefined, t: Pick<CityTemplate, 'mat' | 'paint' | 'decor' | 'desc'> & Partial<Pick<CityTemplate, 'walls' | 'gates'>>): CityTemplate {
  const size = (l: string) => /:(\d+)x(\d+)/.exec(l)!.slice(1).map(Number) as [number, number];
  return {
    id: `v_${race}`, faction, race, kind: 'village', r: 16, core: { r: 15 }, gates: [], ...t,
    districts: VL(special).map((l, k) => {
      const [x, y, e] = VILLAGE_PLANS[plan][k]!;
      const [w, h] = size(l);
      return { kind: VK[k]!, x, y, w, h: h + 1, lots: [`${l}@${x},${y}`], ...(e ? { flow: 'col' as const } : {}) };
    }),
  };
}
const CROSS: Paint[] = [['s', 'R', -1, -6, 3, 22], ['s', 'R', -15, 2, 31, 2], ['q', 'R', -4, -5, 9, 8]];
const AXIS: Paint[] = [['s', 'R', -3, -8, 7, 24], ['s', 'R', -16, 4, 14, 1]];
const VILLAGES: CityTemplate[] = [
  village('kingdom', 'human', 'cross', undefined, { desc: 'Làng ven đường với giếng nước và vườn rau.', mat: { g: null, s: T.Road, q: T.Road, f: T.Farmland }, paint: [...CROSS, ['f', 'R', -13, 10, 3, 2]], decor: [['well', -3, -2], ['tree', 4, -1], ['bench', 3, -5], ['stall', -4, 0], ['goods', -6, 2 - 1]] }),
  village('canopy', 'elf', 'ring', 'training:5x4', { desc: 'Nhà cây dựng quanh một gốc cổ thụ, đàn hạc treo trên cành.', mat: { g: null, s: T.Moss, q: T.Moss }, paint: [['s', 'O', 0, 0, 3, 6.5], ['s', 'R', -1, 5, 2, 11]], decor: [['monument', -1, -3], ['tree', 6, -5], ['tree', -6, 5], ['planter', 5, 5], ['bench', 3, 2], ['bench', -4, 2], ['tree', 12, 8], ['tree', -5, -8]] }),
  village('stoneforge', 'dwarf', 'axis', 'forge_hall:5x4', { desc: 'Phố thợ mỏ một trục, lò rèn đỏ lửa suốt đêm.', mat: { g: null, s: T.Pavement, q: T.Pavement }, paint: AXIS, decor: [['monument', -1, -6], ['brazier', -2, 1], ['brazier', 2, 1], ['goods', 2, 7], ['statue', -2, 8], ['stall', 10, -4]] }),
  village('ironroot', 'goblin', 'crooked', 'market:7x4', { desc: 'Trại buôn chắp vá, sạp hàng nhiều hơn nhà.', mat: { g: null, s: T.Rail, q: T.Road }, paint: [['q', 'D', 2, 0, 4], ['s', 'L', -16, -1, 2, 0, 1], ['s', 'L', 2, 0, 16, -1, 1], ['q', 'L', 2, 0, -2, 15, 2]], decor: [['stall', 3, 3], ['stall', 1, -4], ['goods', 5, -3], ['goods', -7, 5], ['tree', -13, -1 - 1], ['goods', 5, 5], ['stall', -3, 12 - 0]] }),
  village('marsh', 'slime', 'ring', 'alchemist:5x4', { desc: 'Nhà vòm pha lê quanh một ao trong, đêm phát sáng.', mat: { g: null, s: T.Moss, q: T.Moss, w: T.Water }, paint: [['s', 'O', 0, 0, 2, 7], ['w', 'D', 0, -4, 2.8], ['w', 'D', 2, -4, 2.4]], decor: [['monument', -1, 3], ['tree', 6, 2], ['tree', -6, 2], ['planter', 5, 6], ['planter', -7, -4], ['bench', 4, -1]] }),
  village('dragonspine', 'dragonkin', 'axis', 'training:5x4', { desc: 'Đồn của các gia tộc rồng, tường đá và lửa hiệu.', mat: { g: null, s: T.Road, q: T.Pavement }, paint: AXIS, decor: [['monument', -1, -5], ['brazier', -3, 1], ['brazier', 3, 1], ['banner', -2, 11], ['banner', 2, 11], ['statue', 0, 4], ['goods', 11, -4]] }),
  village('forsaken', 'undead', 'cross', 'temple:5x4', { desc: 'Làng nghĩa trang yên tĩnh, đèn linh hồn cháy cả ngày.', mat: { g: null, s: T.Pavement, q: T.Marble }, paint: CROSS, decor: [['monument', -1, -4], ['statue', -4, 0], ['statue', 4, 0], ['tree', -8, 1], ['tree', 9, 9], ['planter', -4, -5], ['planter', 4, -5], ['bench', 4, -2]] }),
  village('crimson', 'vampire', 'cross', 'theatre:5x4', { desc: 'Xóm mái nhọn dưới bóng lâu đài, cửa sổ thắp đèn đỏ.', mat: { g: null, s: T.Pavement, q: T.Marble }, paint: CROSS, decor: [['fountain', -1, -4], ['statue', -4, 0], ['statue', 4, 0], ['planter', -4, -5], ['planter', 4, -5], ['bench', -4, -2, 1], ['bench', 4, -2, 1], ['tree', -11, 1]] }),
  village('abyssal', 'demon', 'axis', 'theatre:5x4', { desc: 'Trạm khế ước với sân khấu nhỏ và những cột lửa.', mat: { g: null, s: T.Pavement, q: T.Marble }, paint: [...AXIS, ['q', 'D', 0, 0, 3.4]], decor: [['monument', -1, -6], ['brazier', -3, 0], ['brazier', 3, 0], ['brazier', -2, 10], ['brazier', 2, 10], ['statue', 0, 6], ['stall', 10, -4]] }),
  village('serpent', 'lamia', 'crooked', 'temple:7x5', { desc: 'Ốc đảo của tộc Lamia, vườn thuốc bên hồ nước ngầm.', mat: { g: null, s: T.Pavement, q: T.Marble, w: T.Water }, paint: [['q', 'D', 2, 0, 4], ['w', 'D', -4, 4, 2.4], ['w', 'D', -2, 5, 1.4], ['s', 'L', -16, 0, 2, 0, 2], ['s', 'L', 2, 0, 16, 0, 2], ['s', 'L', 2, 3, 3, 6, 2]], decor: [['statue', 4, -3], ['statue', 0, -3], ['planter', -7, 5], ['planter', -4, 7 + 1], ['tree', 9, 7], ['tree', -13, -1 - 1], ['brazier', 3, 3]] }),
  village('atlantis', 'atlantean', 'ring', 'library:5x4', { desc: 'Làng vỏ sò quanh một miệng khí, nơi thợ lặn và người cá đổi hàng.', mat: { g: null, s: T.Marble, q: T.Marble, o: null }, paint: [['s', 'O', 0, 0, 4, 6.5], ['q', 'D', 0, 0, 2.5], ['s', 'R', -6, 0, 13, 1], ['o', 'D', 2, 0, 0.6], ['o', 'D', -2, 0, 0.6]], decor: [['monument', -1, -4], ['statue', -3, 3], ['statue', 3, 3], ['tree', 6, -6], ['tree', -6, 6], ['stall', 5, 6], ['tree', 12, 9]] }),
  village('divine', 'celestial', 'ring', 'temple:5x4', { desc: 'Nơi hành hương dừng chân trước khi bước lên Thần giới.', mat: { g: null, s: T.Marble, q: T.Marble }, paint: [['s', 'O', 0, 0, 0, 6.5], ['s', 'R', -1, 5, 3, 11]], decor: [['monument', -1, -4], ['statue', -4, 0], ['statue', 4, 0], ['brazier', -3, 4], ['brazier', 3, 4], ['tree', 6, -6], ['tree', -6, 6]] }),
];

export const CITIES: Record<string, CityTemplate> = Object.fromEntries([...CAPITALS, ...VILLAGES].map((c) => [c.id, c]));
export const capitalOf = (f: FactionId): CityTemplate => CITIES[f]!;
export const villageOf = (r: RaceId): CityTemplate => CITIES[`v_${r}`]!;

// ---------------------------------------------------------------- Layout

export interface CityLayout {
  tpl: CityTemplate;
  r: number;
  /** (2r + 1)² cells, row-major from (-r, -r): the material, '' = leave the ground, null = outside the circle. */
  mat: (Mat | '' | null)[];
  /** 1 = a building or solid decoration stands there. */
  solid: Uint8Array;
  lots: CityLot[];
  decor: CityDecor[];
  gates: CityGate[];
}
const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const noise = (x: number, y: number): number => {
  const n = Math.imul((x + 101) * 374761393 + (y + 57) * 668265263, 1274126177);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};
const numbered = new Set<BuildingPurpose>(['house', 'shop']);
const layouts = new Map<string, CityLayout>();

/** The tiles of a template (made once). Throws when a required lot or a decoration does not fit or ground is cut off. */
export function cityLayout(id: string): CityLayout {
  let l = layouts.get(id);
  if (!l) {
    const problems: string[] = [];
    l = buildCity(CITIES[id]!, problems);
    if (problems.length) throw new Error(`city ${id}: ${problems.join('; ')}`);
    layouts.set(id, l);
  }
  return l;
}

/** Lays a template out and lists what does not fit (cityLayout throws on any). */
export function buildCity(tpl: CityTemplate, problems: string[]): CityLayout {
  const { r } = tpl;
  const n = 2 * r + 1;
  const mat: (Mat | '' | null)[] = new Array(n * n).fill(null);
  const solid = new Uint8Array(n * n);
  const at = (x: number, y: number): number => (Math.abs(x) > r || Math.abs(y) > r ? -1 : (y + r) * n + x + r);
  const each = (fn: (x: number, y: number, i: number) => void) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) fn(x, y, (y + r) * n + x + r);
  };
  each((x, y, i) => {
    if (Math.hypot(x, y) <= r - 0.5) mat[i] = '';
  });
  for (const [m, k, a, b, c, d = 0, e = 1] of tpl.paint) {
    each((x, y, i) => {
      if (mat[i] === null) return;
      let hit: boolean;
      if (k === 'R') hit = x >= a && y >= b && x < a + c && y < b + d;
      else if (k === 'C') {
        const j = noise(x, y) < 0.45 ? 1 : 0;
        hit = x >= a - j && y >= b - j && x < a + c + j && y < b + d + j;
      } else if (k === 'D') hit = Math.hypot(x - a, y - b) <= c;
      else if (k === 'O') hit = Math.hypot(x - a, y - b) > c && Math.hypot(x - a, y - b) <= d;
      else {
        const l2 = (c - a) ** 2 + (d - b) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l2));
        const dx = Math.abs(x - a - t * (c - a));
        const dy = Math.abs(y - b - t * (d - b));
        hit = e === 1 ? Math.max(dx, dy) <= 0.5 : Math.hypot(dx, dy) <= e / 2 + 0.15;
      }
      if (hit) mat[i] = m;
    });
  }
  const fail = (what: string): void => void problems.push(what);
  const walk = (x: number, y: number): boolean => {
    const i = at(x, y);
    return i >= 0 && mat[i] !== null && !solid[i] && !SOLID_MAT.has(mat[i] as Mat);
  };

  // Walls first, broken by the gates.
  const decor: CityDecor[] = [];
  const style = RACES[tpl.race].arch;
  const passes = new Set<number>();
  for (const g of tpl.gates) {
    const along = g.side === 'N' || g.side === 'S';
    const k = g.look ?? 'gate';
    const half = k === 'gate' ? 2 : 1;
    const [x, y] = along ? [g.x - half, g.y] : [g.x, g.y - half];
    // The way through, one tile to each side.
    for (let q = -half + 1; q <= half - 1; q++) {
      for (let o = -2; o <= 2; o++) {
        const [px, py] = along ? [g.x + q, g.y + o] : [g.x + o, g.y + q];
        const i = at(px, py);
        if (i < 0 || mat[i] === null) continue;
        passes.add(i);
        if (SOLID_MAT.has(mat[i] as Mat)) mat[i] = 's';
      }
    }
    for (const q of [-half, half]) {
      const i = along ? at(g.x + q, g.y) : at(g.x, g.y + q);
      if (i < 0 || mat[i] === null) {
        fail(`gate ${g.x},${g.y} off the city`);
        continue;
      }
      if (SOLID_MAT.has(mat[i] as Mat)) mat[i] = 'g';
      solid[i] = 1;
    }
    decor.push({ k, x, y, rot: along ? 0 : 1, style });
  }
  for (const w of tpl.walls ?? []) {
    const line: [number, number][] = [];
    if (w[0] === 'R') {
      for (let x = w[1]; x < w[1] + w[3]; x++) line.push([x, w[2]], [x, w[2] + w[4] - 1]);
      for (let y = w[2] + 1; y < w[2] + w[4] - 1; y++) line.push([w[1], y], [w[1] + w[3] - 1, y]);
    } else {
      each((x, y) => {
        // Outer edge of the disc: joined side by side, without diagonal steps.
        const inside = (a: number, b: number) => Math.hypot(a - w[1], b - w[2]) <= w[3] + 0.3;
        if (inside(x, y) && (!inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1) || !inside(x + 1, y + 1) || !inside(x - 1, y - 1) || !inside(x + 1, y - 1) || !inside(x - 1, y + 1))) line.push([x, y]);
      });
    }
    line.forEach(([x, y]) => {
      const i = at(x, y);
      if (i < 0 || mat[i] === null || solid[i] || passes.has(i)) return;
      solid[i] = 1;
      const corner = w[0] === 'R' ? (x === w[1] || x === w[1] + w[3] - 1 ? (y - w[2]) % 9 === 0 || y === w[2] + w[4] - 1 : (x - w[1]) % 12 === 0) : (Math.round((Math.atan2(y, x) * 180) / Math.PI) + 720) % 24 < 2;
      decor.push({ k: corner ? 'wall_tower' : 'wall', x, y, style });
    });
  }

  // Lots.
  const lots: CityLot[] = [];
  const count: Partial<Record<BuildingPurpose, number>> = {};
  tpl.districts.forEach((d, di) => {
    const specs = d.lots.flatMap((t) => {
      const m = /^([a-z_]+)(?:#(\w+))?(?::(\d+)x(\d+))?(?:@(-?\d+),(-?\d+))?(\?)?$/.exec(t);
      if (!m) {
        fail(`bad lot "${t}"`);
        return [];
      }
      const p = m[1] as BuildingPurpose;
      const k = (count[p] = (count[p] ?? 0) + 1);
      const [w, h] = m[3] ? [Number(m[3]), Number(m[4])] : (SIZE[p] ?? [5, 4]);
      return { id: m[2] ?? (numbered.has(p) || k > 1 ? `${p}${k}` : p), p, w, h, x: m[5] ? Number(m[5]) : NaN, y: Number(m[6]), side: (d.flow === 'col' ? 'E' : 'S') as DoorSide, required: !m[7] };
    });
    // Rows (or one column) inside the rectangle.
    if (d.flow === 'col') {
      let y = d.y;
      for (const s of specs) {
        if (!Number.isNaN(s.x)) continue;
        s.x = d.align === 'right' ? d.x + d.w - s.w : d.x;
        s.y = y;
        y += s.h + 1;
      }
    } else {
      let y = d.y;
      for (let i = 0; i < specs.length; ) {
        const row = [specs[i]!];
        let w = row[0]!.w;
        while (specs[i + row.length] && w + 1 + specs[i + row.length]!.w <= d.w) w += 1 + (row.push(specs[i + row.length]!), row.at(-1)!.w);
        const h = Math.max(...row.map((s) => s.h));
        let x = d.x + (d.align === 'center' ? (d.w - w) >> 1 : d.align === 'right' ? d.w - w : 0);
        for (const s of row) {
          if (Number.isNaN(s.x)) [s.x, s.y] = [x, y + h - s.h];
          x += s.w + 1;
        }
        i += row.length;
        y += h + 2;
      }
    }
    for (const s of specs) {
      const door = s.side === 'S' ? { x: s.x + (s.w >> 1), y: s.y + s.h - 1 } : { x: s.x + s.w - 1, y: s.y + (s.h >> 1) };
      const apron = s.side === 'S' ? { x: door.x, y: door.y + 1 } : { x: door.x + 1, y: door.y };
      let why = '';
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) if (!walk(x, y) || passes.has(at(x, y)) || lots.some((o) => o.apron.x === x && o.apron.y === y)) why ||= `${x},${y} taken`;
      if (!walk(apron.x, apron.y)) why ||= `door step ${apron.x},${apron.y} blocked`;
      for (const o of lots) if (s.x <= o.x + o.w && s.x + s.w >= o.x && s.y <= o.y + o.h && s.y + s.h >= o.y) why ||= `touches ${o.id}`;
      if (why) {
        if (s.required) fail(`lot ${s.id} at ${s.x},${s.y} does not fit (${why})`);
        continue;
      }
      for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) solid[at(x, y)] = 1;
      lots.push({ ...s, district: di, door, apron });
    }
  });

  // A path from every door to the nearest street.
  const doorsteps = new Set(lots.map((l) => at(l.apron.x, l.apron.y)));
  for (const l of lots) {
    const start = at(l.apron.x, l.apron.y);
    const par = new Map<number, number>([[start, -1]]);
    const q = [start];
    let end = -1;
    const street = (i: number) => mat[i] === 's' || mat[i] === 'q' || mat[i] === 'b' || mat[i] === 'r';
    if (street(start)) continue;
    for (let k = 0; k < q.length && end < 0; k++) {
      const x = (q[k]! % n) - r;
      const y = Math.floor(q[k]! / n) - r;
      for (const [dx, dy] of DIR4) {
        const j = at(x + dx, y + dy);
        if (!walk(x + dx, y + dy) || par.has(j)) continue;
        par.set(j, q[k]!);
        if (street(j)) {
          end = j;
          break;
        }
        q.push(j);
      }
    }
    if (end < 0) end = start;
    for (let i = end; i >= 0; i = par.get(i) ?? -1) if (mat[i] === '' || mat[i] === 'g' || mat[i] === 'a' || mat[i] === 'f') mat[i] = 's';
  }

  // Street furniture: the listed pieces, two at every door, lamps along the streets.
  const near = (x: number, y: number, k: number) => lots.some((l) => Math.abs(l.apron.x - x) + Math.abs(l.apron.y - y) <= k);
  /** Closing this tile cuts nobody off: its free neighbours stay joined around it. */
  const harmless = (x: number, y: number): boolean => {
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy]) => walk(x + dx!, y + dy!));
    const sides = [0, 2, 4, 6].filter((k) => ring[k]);
    if (sides.length < 2) return sides.length === 1;
    let breaks = 0;
    for (const k of [0, 2, 4, 6]) if (ring[k] && !(ring[(k + 1) % 8] && ring[(k + 2) % 8])) breaks++;
    return breaks <= 1;
  };
  const put = (k: DecorKind, x: number, y: number, rot: 0 | 1 = 0, v?: number): boolean => {
    const def = DECOR[k];
    const [w, h] = rot && def.turn ? [def.h, def.w] : [def.w, def.h];
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!walk(xx, yy) || doorsteps.has(at(xx, yy)) || passes.has(at(xx, yy)) || (!xx && !yy)) return false;
    if (def.solid) for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) solid[at(xx, yy)] = 1;
    decor.push({ k, x, y, ...(rot ? { rot } : {}), ...(v !== undefined ? { v } : {}), style });
    return true;
  };
  for (const [k, x, y, rot, v] of tpl.decor) if (!put(k, x, y, rot, v ?? Math.floor(noise(x, y) * 4))) fail(`${k} at ${x},${y} does not fit`);
  for (const l of lots) {
    const pair = DOOR_DECOR[l.p] ?? 'planter';
    for (const s of [-1, 1]) {
      const [x, y] = l.side === 'S' ? [l.apron.x + s, l.apron.y] : [l.apron.x, l.apron.y + s];
      const k: DecorKind = s > 0 && l.p === 'house' ? (noise(l.x, l.y) < 0.5 ? 'goods' : 'lamp') : pair;
      if (harmless(x, y)) put(k, x, y, 0, Math.floor(noise(x, y) * 4));
    }
  }
  const lit = decor.filter((d) => DECOR[d.k].light > 0 && d.k !== 'wall_tower').map((d) => [d.x, d.y] as const);
  const most = tpl.kind === 'capital' ? 40 : 12;
  each((x, y, i) => {
    if (lit.length >= most || !walk(x, y) || mat[i] === 'b' || near(x, y, 2) || !harmless(x, y)) return;
    const edge = DIR4.some(([dx, dy]) => walk(x + dx, y + dy) && ['s', 'q'].includes(mat[at(x + dx, y + dy)] ?? '')) && DIR4.some(([dx, dy]) => !walk(x + dx, y + dy) || (mat[at(x + dx, y + dy)] ?? '') !== (mat[i] ?? ''));
    if (!edge || lit.some(([a, b]) => Math.hypot(a - x, b - y) < 6)) return;
    if (put('lamp', x, y)) lit.push([x, y]);
  });
  // Rails along the edges of bridges over a drop or water.
  each((x, y, i) => {
    if (mat[i] !== 'b' || !walk(x, y)) return;
    const drop = (a: number, b: number) => SOLID_MAT.has((mat[at(a, b)] ?? '') as Mat);
    if (drop(x, y + 1)) decor.push({ k: 'rail', x, y, rot: 0, style });
    if (drop(x + 1, y)) decor.push({ k: 'rail', x, y, rot: 1, style });
    if (drop(x, y - 1) && at(x, y - 1) >= 0) decor.push({ k: 'rail', x, y: y - 1, rot: 0, style });
    if (drop(x - 1, y) && at(x - 1, y) >= 0) decor.push({ k: 'rail', x: x - 1, y, rot: 1, style });
  });

  // One connected ground: pockets of a few tiles behind buildings are planted shut, bigger ones are a mistake.
  const seen = new Uint8Array(n * n);
  const flood = (s: number): number[] => {
    const q = [s];
    seen[s] = 1;
    for (let k = 0; k < q.length; k++) {
      const x = (q[k]! % n) - r;
      const y = Math.floor(q[k]! / n) - r;
      for (const [dx, dy] of DIR4) {
        const j = at(x + dx, y + dy);
        if (!walk(x + dx, y + dy) || seen[j]) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    return q;
  };
  if (!walk(0, 0)) fail('the centre is blocked');
  flood(at(0, 0));
  each((x, y, i) => {
    if (seen[i] || !walk(x, y)) return;
    const pocket = flood(i);
    if (pocket.length > 6 || pocket.some((j) => doorsteps.has(j))) fail(`${pocket.length} tiles cut off at ${x},${y}`);
    for (const j of pocket) put('planter', (j % n) - r, Math.floor(j / n) - r);
  });
  return { tpl, r, mat, solid, lots, decor, gates: tpl.gates };
}
const DOOR_DECOR: Partial<Record<BuildingPurpose, DecorKind>> = {
  palace: 'banner', townhall: 'banner', barracks: 'banner', training: 'banner', arena: 'brazier', temple: 'brazier', forge_hall: 'brazier', market: 'goods', shop: 'goods', storage: 'goods', workshop: 'goods', inn: 'lamp',
  theatre: 'lamp', guild: 'lamp', library: 'lamp', clinic: 'planter', alchemist: 'planter',
};

// ---------------------------------------------------------------- On the map (client and server)

const placed = new WeakMap<MapLocation, CityDecor[]>();
/** Street furniture of a known city, world tiles. */
export function cityDecor(loc: MapLocation): CityDecor[] {
  if (!loc.city || !CITIES[loc.city]) return [];
  let l = placed.get(loc);
  if (!l) placed.set(loc, (l = cityLayout(loc.city).decor.map((d) => ({ ...d, x: d.x + loc.x, y: d.y + loc.y }))));
  return l;
}
/** District labels for the city map: centre tiles. */
export function cityDistricts(loc: MapLocation): { kind: DistrictKind; name: string; x: number; y: number }[] {
  const t = loc.city ? CITIES[loc.city] : undefined;
  return (t?.districts ?? []).map((d) => ({ kind: d.kind, name: d.name ?? DISTRICTS[d.kind], x: loc.x + d.x + d.w / 2, y: loc.y + d.y + d.h / 2 }));
}
/** Inside the guarded part of a city (float tiles); false for places without a template. */
export function inCity(loc: MapLocation, x: number, y: number): boolean {
  const c = loc.city ? CITIES[loc.city]?.core : undefined;
  if (!c) return false;
  const dx = x - loc.x;
  const dy = y - loc.y;
  return 'r' in c ? Math.hypot(dx - 0.5, dy - 0.5) <= c.r : dx >= c.x && dy >= c.y && dx < c.x + c.w && dy < c.y + c.h;
}
