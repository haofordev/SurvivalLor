/**
 * The whole world (races rework, 2026-12-23; contract shared/layers.ts): the surface of mapgenZones.ts in rows 0 .. MAP_H-1, byte for
 * byte what it was, and below it the twelve regions of LAYER_REGIONS.
 *
 * 1. adopt(): the finished zone world becomes the top of a MAP_W × WORLD_H Gen. Ids (locations, lairs, NPCs, notes, buildings) go on
 *    counting, nothing already placed is renumbered.
 * 2. Every region paints its own ground (layerShapes.ts, own rng stream) and says where things go (anchors). Anchors are levelled, all
 *    walkable parts joined, regions of one layer separated by solid ground with ZoneGate openings (first two columns of the eastern one).
 * 3. Places on the anchors: capital and villages (cities.ts), waystone, boss arena, lairs, landmarks with chests and notes, shrines,
 *    trial grounds, altars, seals; under water air vents so that no tile is far from air; then chests and nodes.
 * 4. Late surface pass: the two surface capitals, villages of the other peoples, link ends, wild shrines and temples, only on free
 *    ground. It is the only thing that touches surface tiles.
 * 5. Links (LINK_PLANS) as pairs; connect(): blocking nodes on the only way to something are removed.
 *
 * Deterministic from the seed: streams 300 + k (regions), 330 + k (places), 360 .. (late pass).
 */
import {
  CITIES,
  FACTIONS,
  GODS,
  LAYER_REGIONS,
  LINK_PLANS,
  LORE,
  MAP_H,
  MAP_W,
  NODES,
  START_MAP,
  Terrain,
  WORLD_H,
  ZONES,
  ZONE_ORDER,
  zoneAt,
  zoneDepth,
  zoneLevelAt,
  type GodId,
  type LairTheme,
  type LayerLink,
  type LayerZoneId,
  type LinkKind,
  type LocationKind,
  type NodeKind,
  type TreasureTier,
  type ZoneId,
} from '../../shared/index';
import type { GeneratedMap, Loc } from './mapgen';
import { DIRS4, Gen, NODE_BLOCKS, OCC_BLD, OCC_KEEP, OCC_LOC, OCC_NOBLOCK, OCC_ROAD, WK_LAKE, WK_RIVER, bfsReach, fbm, groundTerrain, tileDist, walkableTerrain, type Tile } from './mapgen';
import { dangerOfLevel, groundOf, zoneNodeDensity, zoneNodeFits, zoneWorldGen } from './mapgenZones';
import { Area, SHAPES, safeGround, type Anchor, type P } from './layerShapes';

import { cityPlans, stampCity, type CityPlan } from './cities';

/** Water kind marker for lava, bog and layer water: blocks buildings, like on the surface. */
const WK_HAZARD = 4;
const GATE_ROWS = 3;
/** Under water no tile is further than this many steps from an air vent. */
const AIR_VENT_REACH = 34;
/** Common chests in the open and landmarks' chests per region. */
const REGION_CHESTS = 10;
/** Kinds of node that gather in clusters. */
const clumpy = (zone: ZoneId, k: NodeKind) => k.endsWith('vein') || k.endsWith('cluster') || k === ZONES[zone].node;

/** Names of the places of a region: lairs in the order of the shape's lair anchors, landmarks likewise. */
interface Names {
  lairs: string[];
  marks: [string, string][];
  shrine?: string;
}
const NAMES: Record<LayerZoneId, Names> = {
  canopy: {
    lairs: ['Tổ Nhện Tơ Bạc', 'Đài Gỗ Mục'],
    marks: [
      ['Sàn Hội Đồng Cũ', 'Chỗ các trưởng lão Elf từng họp trước khi dời về thành. Ghế gỗ vẫn xếp thành vòng.'],
      ['Tổ Đại Bàng Trống', 'Một chiếc tổ lớn hơn ngôi nhà. Chủ của nó đã bay đi từ lâu, bỏ lại những thứ lấp lánh.'],
      ['Vườn Treo Lá Trăng', 'Vườn cây do một người làm vườn vô danh chăm. Lá sáng nhẹ khi trời tối.'],
      ['Chuông Gió Cuối Cành', 'Hàng trăm ống sáo treo ở đầu cành xa nhất. Gió đổi chiều thì tiếng cũng đổi.'],
    ],
  },
  ironroot: {
    lairs: ['Mỏ Số Bảy Sập', 'Hang Gặm Nhấm'],
    marks: [
      ['Ga Goòng Bỏ Hoang', 'Đường ray cụt ở đây. Mấy chiếc goòng còn đầy hàng chưa kịp giao.'],
      ['Rừng Nấm Khổng Lồ', 'Mũ nấm che kín trần hang. Yêu tinh kiêng nói to ở đây vì sợ bào tử tỉnh giấc.'],
      ['Hồ Rễ Khóc', 'Nước nhỏ từ rễ cây xuống, ngọt và lạnh.'],
      ['Kho Phế Liệu Vô Chủ', 'Ai cũng nói kho này của người khác. Không ai chịu nói của ai.'],
    ],
  },
  stonehalls: {
    lairs: ['Mỏ Mithril Sâu', 'Hang Đá Mù'],
    marks: [
      ['Sảnh Tổ Tiên', 'Bốn mươi bức tượng vua lùn đứng nhìn nhau. Một bệ còn trống.'],
      ['Phòng Đo Nhịp Núi', 'Những quả lắc bằng đồng vẫn đung đưa theo nhịp búa dưới lòng núi.'],
      ['Kho Bia Lời Thề', 'Người lùn khắc lời thề lên đá thay vì ký giấy. Có tấm đã bị đục bỏ tên.'],
      ['Hầm Lò Bị Niêm', 'Cửa hầm bị xây kín từ bên trong. Ai đó đã khoét lại một lỗ.'],
    ],
    shrine: 'Đền Lò Lửa Durgrim',
  },
  grotto: {
    lairs: ['Khe Pha Lê Vỡ', 'Tổ Nhầy Cổ'],
    marks: [
      ['Hốc Tím', 'Lòng đá rỗng phủ kín pha lê tím. Tiếng bước chân vang lại thành tiếng nhạc.'],
      ['Ao Soi Mặt', 'Mặt nước phẳng lặng cho thấy người soi già hơn vài tuổi.'],
      ['Vòng Pha Lê Hát', 'Chạm vào từng cột thì mỗi cột kêu một nốt.'],
      ['Lòng Đá Rỗng', 'Tộc Slime nói mỗi người trong số họ bắt đầu từ một giọt ở đây.'],
    ],
  },
  serpent: {
    lairs: ['Đền Chìm Trong Cát', 'Ổ Rắn Hổ Mang'],
    marks: [
      ['Sân Trăm Cột', 'Sân tế cũ. Bóng các cột chụm lại thành hình con rắn vào giữa ngày.'],
      ['Vườn Độc Dược', 'Mỗi luống cây một loại thuốc và một loại độc, trồng cạnh nhau có chủ ý.'],
      ['Phòng Da Lột', 'Những tấm da rắn dài mười thước treo như rèm.'],
    ],
    shrine: 'Đền Mẹ Rắn Ssethis',
  },
  crypts: {
    lairs: ['Hầm Mộ Mất Tên', 'Nhà Mồ Nứt', 'Cống Tro Cốt'],
    marks: [
      ['Quảng Trường Xương Trắng', 'Sàn lát bằng bụi xương mịn như cát. Không ai để lại dấu chân.'],
      ['Mộ Người Đưa Thư', 'Trên bia ghi: vẫn còn một lá thư chưa giao.'],
      ['Thư Viện Bia Đá', 'Người chết ghi hồi ký lên bia của chính mình, đủ dài để kín cả gian nhà.'],
      ['Nghĩa Trang Bỏ Trống', 'Mộ đào sẵn, chưa có tên. Có ngôi vừa mới được quét dọn.'],
    ],
    shrine: 'Đền Người Đưa Lối',
  },
  abyss: {
    lairs: ['Đài Ấn Chú Gãy', 'Hang Lưu Huỳnh', 'Nhà Ngục Tầng Chín'],
    marks: [
      ['Bàn Cân Khế Ước', 'Nơi quỷ tộc cân lời hứa. Đĩa cân bên trái vẫn trĩu xuống.'],
      ['Đài Nhìn Vực', 'Nhìn xuống lâu thì thấy ánh đèn, như thể dưới kia có một thành phố khác.'],
      ['Phòng Xử Vắng', 'Ghế quan tòa phủ bụi, tập hồ sơ mở ở trang cuối.'],
      ['Đảo Người Trốn Nợ', 'Có người đã sống ở đây rất lâu để khỏi phải trả một món nợ.'],
    ],
  },
  reef: {
    lairs: ['Hang San Hô Đen', 'Tổ Cá Chình'],
    marks: [
      ['Xác Tàu Hải Âu', 'Tàu buôn chìm khi chở dân sơ tán. Khoang hàng còn khóa.'],
      ['Xác Tàu Bạch Đằng', 'Tàu gỗ cũ, mũi tàu cắm vào đá ngầm.'],
      ['Xác Tàu Không Tên', 'Tên tàu bị cạo đi. Hàng trong khoang được đóng dấu của phòng thí nghiệm.'],
      ['Vòng San Hô Lặng', 'Bên trong vòng san hô, sóng và cá đều im.'],
      ['Vườn Ngọc Trai', 'Người cá thả trai ở đây từ đời này sang đời khác.'],
    ],
  },
  atlantis: {
    lairs: ['Khải Hoàn Môn Đổ', 'Cống Ngầm Vành Ngoài', 'Hang Rãnh Sâu'],
    marks: [
      ['Đài Thiên Văn Chìm', 'Kính thiên văn vẫn hướng lên, dù trên kia giờ là nước.'],
      ['Nhà Hát Cá Voi', 'Mỗi năm một lần cá voi tới đây hát. Người Atlantis vẫn giữ chỗ ngồi.'],
      ['Kho Hồ Sơ Vành Ngoài', 'Những tấm bảng ghi lại ngày thành phố chìm, từng giờ một.'],
      ['Trạm Gác Rãnh Đông', 'Lính gác cuối cùng để lại mũ sắt trên bệ, quay mặt ra rãnh.'],
    ],
    shrine: 'Đền Thủy Triều Thalor',
  },
  dragonsky: {
    lairs: ['Tổ Phi Long', 'Tổ Rồng Non Hoang'],
    marks: [
      ['Bãi Vảy Rụng', 'Vảy rồng rụng thành đống như lá mùa thu.'],
      ['Tổ Ấp Nguội', 'Quả trứng cuối cùng ở đây không nở. Rồng vẫn thay nhau tới nằm cạnh.'],
      ['Mỏm Tập Bay', 'Vách đá đầy vết cào của những lần đầu nhảy xuống.'],
      ['Bia Người Cưỡi Rồng', 'Khắc tên những người từng được một con rồng cho ngồi trên lưng.'],
    ],
    shrine: 'Đền Bão Vaelor',
  },
  divine: {
    lairs: ['Hành Lang Gương Vỡ', 'Vườn Bỏ Quên'],
    marks: [
      ['Suối Lời Hỏi', 'Người tới đây được hỏi một câu. Không ai nói lại câu đó là gì.'],
      ['Thềm Lông Vũ', 'Lông vũ rơi chậm ở đây và không bao giờ chạm đất.'],
      ['Vườn Bình Minh', 'Hoa luôn nở như lúc mặt trời vừa mọc.'],
      ['Vườn Hoàng Hôn', 'Hoa khép cánh, thơm hơn khi không ai nhìn.'],
      ['Vườn Tên Người', 'Mỗi cây mang tên một người từng vượt qua thử thách.'],
    ],
  },
  fallen: {
    lairs: ['Điện Thờ Lật Ngược', 'Ổ Hào Quang Vỡ', 'Hành Lang Lặng'],
    marks: [
      ['Suối Lời Hỏi Cạn', 'Câu hỏi vẫn còn khắc dưới đáy, nhưng nửa sau đã bị xóa.'],
      ['Thềm Rơi', 'Một mảnh của Thần giới, vẫn đang rơi rất chậm.'],
      ['Vườn Tro', 'Những cái cây vẫn đứng đúng hàng, bằng tro.'],
      ['Ngai Ba Người', 'Ba chiếc ngai đục từ một khối đá, đã bị tách ra bằng tay.'],
    ],
  },
};
const LINK_TO: Partial<Record<LayerZoneId, string>> = {};
const WILD_SHRINES: { zone: ZoneId; god: GodId; temple?: boolean }[] = [
  { zone: 'start', god: 'solara', temple: true },
  { zone: 'greenwood', god: 'sylvara', temple: true },
  { zone: 'shadow', god: 'nyxara', temple: true },
  { zone: 'stonefall', god: 'durgrim' },
  { zone: 'swamp', god: 'ssethis' },
  { zone: 'coast', god: 'thalor' },
  { zone: 'volcano', god: 'vaelor' },
  { zone: 'desert', god: 'solara' },
  { zone: 'frozen', god: 'morrigan' },
  { zone: 'start', god: 'morrigan' },
];

/** The whole world of a seed (mapgen.ts generateMap at MAP_W × WORLD_H). */
export function generateLayeredWorld(seed: number): GeneratedMap {
  const g = new Gen(seed, MAP_W, WORLD_H);
  adopt(zoneWorldGen(seed, MAP_W, MAP_H), g);
  new LayerBuilder(g).run();
  return g.assemble();
}

/** The finished surface becomes the top of the big Gen. */
function adopt(s: Gen, g: Gen): void {
  const n = s.w * s.h;
  g.ter.fill(Terrain.Mountain, n);
  g.ridgeD.fill(999, n);
  for (const k of ['ter', 'wk', 'occ', 'region', 'ridgeD', 'ridgeT', 'nodes'] as const) g[k].set(s[k]);
  for (const k of ['ridge', 'passes', 'city', 'lake', 'island', 'rivers', 'locs', 'homes', 'homeRegions', 'lairs', 'boss', 'spawn', 'noBuild', 'bridges', 'npcs', 'notes', 'chestSpots', 'nextBuilding', 'camps'] as const) (g as unknown as Record<string, unknown>)[k] = s[k];
  for (const [k, v] of s.usedNames) g.usedNames.set(k, v);
  g.boatOnly = (x, y) => y < MAP_H && s.boatOnly(x, y);
}

class LayerBuilder {
  readonly areas = new Map<ZoneId, Area>();
  /** Anchors in world tiles. */
  readonly at = new Map<ZoneId, Anchor[]>();
  /** Tiles players arrive on (entries of the layers). */
  readonly entries: number[] = [];
  readonly plans: CityPlan[] = cityPlans();
  readonly notesLeft = new Map<ZoneId, string[]>();
  readonly linkEnds = new Map<ZoneId, { arrive: Anchor[]; far: Anchor[] }>();

  constructor(readonly g: Gen) {}

  run(): void {
    const { g } = this;
    for (const [key, def] of Object.entries(LORE)) if (def.zone) this.notesLeft.set(def.zone, [...(this.notesLeft.get(def.zone) ?? []), key]);
    LAYER_REGIONS.forEach((reg, k) => {
      const A = new Area(g.ter, g.w, reg, (g.seed ^ Math.imul(301 + k, 0x9e3779b1)) >>> 0);
      SHAPES[A.zone](A);
      A.flats();
      A.join();
      this.areas.set(reg.zone, A);
      this.at.set(reg.zone, A.anchors.map((a) => ({ ...a, x: a.x + A.X, y: a.y + A.Y })));
    });
    this.gates();
    this.markWater();
    LAYER_REGIONS.forEach((reg, k) => this.places(this.areas.get(reg.zone)!, g.rng(330 + k)));
    this.surface();
    this.links();
    for (const z of ['reef', 'atlantis'] as const) this.vents(this.areas.get(z)!);
    LAYER_REGIONS.forEach((reg, k) => {
      const rng = g.rng(345 + k);
      this.chests(this.areas.get(reg.zone)!, rng);
      this.nodes(this.areas.get(reg.zone)!, rng);
    });
    this.connect();
  }

  idx(x: number, y: number): number {
    return y * MAP_W + x;
  }

  // ---------------------------------------------------------------- Borders

  /** ZoneGate openings between regions of a layer, where the ground of both sides comes closest. */
  gates(): void {
    const { g } = this;
    for (const east of LAYER_REGIONS) {
      const west = LAYER_REGIONS.find((r) => r.layer === east.layer && r.x + r.w === east.x);
      if (!west) continue;
      const E = this.areas.get(east.zone)!;
      const W = this.areas.get(west.zone)!;
      const x0 = east.x;
      const run = (y: number, dir: 1 | -1): number => {
        let n = 0;
        for (let x = dir > 0 ? x0 : x0 - 1; n < 60; x += dir, n++) if (safeGround(g.ter[this.idx(x, y)]!)) return n;
        return 999;
      };
      const rows: { y: number; c: number }[] = [];
      for (let y = east.y + 8; y < east.y + east.h - 8; y++) rows.push({ y, c: run(y, 1) + run(y, -1) });
      const want = east.h > 200 ? 3 : 2;
      const got: number[] = [];
      for (const r of rows.sort((a, b) => a.c - b.c)) {
        if (got.length >= want) break;
        if (r.c > 200 || got.some((y) => Math.abs(y - r.y) < east.h / (want + 1.4))) continue;
        got.push(r.y);
        const half = GATE_ROWS >> 1;
        const carve = (dir: 1 | -1, A: Area) => {
          const len = run(r.y, dir);
          for (let k = 0; k <= len; k++) {
            const x = (dir > 0 ? x0 : x0 - 1) + dir * k;
            for (let y = r.y - half; y <= r.y + half; y++) {
              const i = this.idx(x, y);
              if (!safeGround(g.ter[i]!)) g.ter[i] = A.carve(g.ter[i] as Terrain);
              g.occ[i]! |= OCC_KEEP | OCC_NOBLOCK;
            }
          }
        };
        carve(1, E);
        carve(-1, W);
        for (let y = r.y - half; y <= r.y + half; y++) for (const x of [x0, x0 + 1]) g.ter[this.idx(x, y)] = Terrain.ZoneGate;
        const L = g.addLoc('zone_gate', `Cổng ${ZONES[east.zone].name}`, x0, r.y, 2, {
          hidden: false,
          danger: 0,
          desc: `Lối từ ${ZONES[west.zone].name} sang ${ZONES[east.zone].name}. Cần cấp ${ZONES[east.zone].gate} để đi qua.`,
        });
        g.collectOpen(L);
      }
    }
  }

  /** Water, lava and bog of the layers: not for buildings; still water counts as a lake. */
  markWater(): void {
    const { g } = this;
    for (let i = this.idx(0, MAP_H); i < g.ter.length; i++) {
      const t = g.ter[i];
      if (t === Terrain.Water || t === Terrain.Shallow) g.wk[i] = WK_LAKE;
      else if (t === Terrain.Lava || t === Terrain.Bog) g.wk[i] = WK_HAZARD;
    }
  }

  // ---------------------------------------------------------------- Places of a region

  /** Free level ground of radius r (nothing blocking, no water marker). */
  level(x: number, y: number, r: number, ground: Terrain, keep: boolean): void {
    const { g } = this;
    for (let yy = y - r; yy <= y + r; yy++) {
      for (let xx = x - r; xx <= x + r; xx++) {
        if (!g.inb(xx, yy) || Math.hypot(xx - x, yy - y) > r + 0.5) continue;
        const i = this.idx(xx, yy);
        if (g.occ[i]! & OCC_BLD) continue;
        const t = g.ter[i]!;
        if (!safeGround(t) || t === Terrain.Bog || t === Terrain.Shallow) g.ter[i] = ground;
        else if (t === Terrain.Forest) g.ter[i] = Terrain.Grass;
        g.wk[i] = 0;
        g.nodes[i] = 0;
        g.occ[i]! |= OCC_NOBLOCK | (keep ? OCC_KEEP : 0);
      }
    }
  }

  levelOf(x: number, y: number): number {
    return zoneLevelAt(x + 0.5, y + 0.5, MAP_W, WORLD_H) ?? 1;
  }

  places(A: Area, rng: () => number): void {
    const { g } = this;
    const zone = ZONES[A.zone];
    const names = NAMES[A.zone];
    const list = this.at.get(A.zone)!;
    const of = (k: Anchor['kind']) => list.filter((a) => a.kind === k);
    this.linkEnds.set(A.zone, { arrive: of('arrive'), far: of('far') });
    for (const a of [...of('arrive'), ...of('far')]) this.level(a.x, a.y, a.r, A.ground, true);
    for (const kind of ['capital', 'village'] as const) {
      const spots = of(kind);
      for (const plan of this.plans.filter((p) => p.zone === A.zone && p.kind === kind)) {
        const a = spots.shift();
        if (!a) {
          this.debug(`no room for ${plan.kind} of ${plan.faction} in ${A.zone}`);
          continue;
        }
        this.city(plan, a, A.ground, rng);
      }
      // A place nobody claimed stays an open square with a landmark.
      for (const a of spots) list.push({ ...a, kind: 'mark', r: 4 });
    }
    for (const a of of('way')) this.waystone(A.zone, a, A.ground);
    for (const a of of('boss')) {
      this.level(a.x, a.y, 6, A.ground, true);
      g.addLoc('zone_boss', `Hang ${zone.boss ?? 'chúa vùng'}`, a.x, a.y, 6, { hidden: false, hostile: true, danger: dangerOfLevel(this.levelOf(a.x, a.y)), desc: `Nơi ${zone.boss ?? 'chúa vùng'} ngự trị. Chúa vùng của ${zone.name}.` });
    }
    of('lair').forEach((a, k) => {
      const lvl = this.levelOf(a.x, a.y);
      const name = names.lairs[k % names.lairs.length]!;
      const kind: LocationKind = a.theme === 'mine' ? 'mine' : a.theme === 'cave' || a.theme === 'nest' ? 'cave' : 'ruin';
      this.level(a.x, a.y, a.r, A.ground, false);
      const L = g.addLoc(kind, name, a.x, a.y, a.r + 1, { hidden: true, hostile: true, danger: dangerOfLevel(lvl), desc: `Ổ quái trong ${zone.name}.` });
      g.collectOpen(L);
      const lair = g.makeLair(L, { x: a.x, y: a.y, theme: a.theme as LairTheme }, rng);
      lair.name = name;
      lair.danger = dangerOfLevel(lvl);
      this.treasure(L, 'supply', rng);
    });
    of('mark').forEach((a, k) => {
      const [name, desc] = names.marks[k % names.marks.length]!;
      if (k >= names.marks.length) return;
      if (a.r > 1) this.level(a.x, a.y, 2, A.ground, false);
      const L = g.addLoc('ruin', name, a.x, a.y, Math.max(4, a.r + 1), { hidden: true, danger: Math.max(1, dangerOfLevel(this.levelOf(a.x, a.y)) - 1), desc });
      g.collectOpen(L);
      L.open = L.open.filter((o) => safeGround(g.t(o.x, o.y)));
      this.note(A.zone, L, rng);
      this.treasure(L, k % 2 ? 'supply' : 'cache', rng);
      this.treasure(L, 'cache', rng);
    });
    for (const a of of('shrine')) this.shrine(A.zone, a, A.ground, a.r > 4 || A.zone !== 'divine' ? (names.shrine ?? `Miếu ${GODS[a.god!].name}`) : `Đảo Đền ${GODS[a.god!].name}`);
    for (const a of of('trial')) {
      const god = GODS[a.god!];
      this.level(a.x, a.y, a.r, A.ground, true);
      const L = g.addLoc('shrine', `Bãi Thử Thách ${god.name}`, a.x, a.y, a.r, { hidden: false, danger: 0, desc: `Nơi ${god.name}, ${god.title}, thử người được chọn.` });
      this.spot('trial', a, A.zone, L, { god: a.god });
    }
    for (const a of of('altar')) {
      this.level(a.x, a.y, 1, A.ground, true);
      this.spot('altar', a, A.zone, null);
    }
    for (const a of of('seal')) {
      const f = a.fallen!;
      this.level(a.x, a.y, 2, A.ground, true);
      const seal = { morvath: 'Ấn Lời Thề', ishkara: 'Ấn Tro', belthas: 'Ấn Lặng' }[f];
      const L = g.addLoc('shrine', seal, a.x, a.y, a.r, { hidden: false, danger: 5, desc: `Phong ấn vỡ. Khi được dựng lại, đất quanh nó lành lại.` });
      this.spot('seal', a, A.zone, L, { fallen: f });
    }
  }

  debug(s: string): void {
    if (process.env.MAPGEN_DEBUG) console.log(s);
  }

  spot(kind: 'shrine' | 'trial' | 'altar' | 'seal', p: P, zone: ZoneId, L: Loc | null, o: { god?: GodId; fallen?: Anchor['fallen'] } = {}): void {
    this.g.spots.push({ id: `sp${this.g.spots.length + 1}`, kind, x: p.x, y: p.y, zone, loc: L?.loc.id ?? null, ...o });
  }

  shrine(zone: ZoneId, a: Anchor, ground: Terrain, name: string): void {
    const god = GODS[a.god!];
    this.level(a.x, a.y, Math.min(3, a.r), ground, true);
    const L = this.g.addLoc('shrine', name, a.x, a.y, a.r, { hidden: false, danger: 0, desc: `Nơi thờ ${god.name}, ${god.title}. ${god.lore}` });
    this.g.collectOpen(L);
    this.spot('shrine', a, zone, L, { god: a.god });
  }

  waystone(zone: ZoneId, a: P, ground: Terrain): void {
    this.level(a.x, a.y, 2, ground, true);
    const L = this.g.addLoc('waystone', `Cột dịch chuyển ${ZONES[zone].name}`, a.x, a.y, 2, { hidden: false, danger: 0 });
    this.g.collectOpen(L);
  }

  /** A city or village on the flat circle a; streets meet the roads / open ground around it. */
  city(plan: CityPlan, a: P, ground: Terrain, rng: () => number): Loc {
    const { g } = this;
    for (let y = a.y - plan.r - 3; y <= a.y + plan.r + 3; y++) {
      for (let x = a.x - plan.r - 3; x <= a.x + plan.r + 3; x++) {
        if (Math.hypot(x - a.x, y - a.y) > plan.r + 3) continue;
        const i = this.idx(x, y);
        g.nodes[i] = 0;
        g.wk[i] = 0;
        g.occ[i] = OCC_NOBLOCK;
      }
    }
    // Where the outside comes closest: up to four directions, a quarter turn apart.
    const dirs = Array.from({ length: 24 }, (_, k) => {
      const an = (k / 24) * Math.PI * 2;
      let open = 0;
      for (let r = plan.r + 3; r < plan.r + 11; r++) {
        const x = Math.round(a.x + Math.cos(an) * r);
        const y = Math.round(a.y + Math.sin(an) * r);
        if (!g.inb(x, y)) break;
        const t = g.t(x, y);
        if (safeGround(t)) open += t === Terrain.Road || t === Terrain.Pavement || t === Terrain.Bridge || t === Terrain.Rail ? 2 : 1;
        else break;
      }
      return { an, open };
    }).sort((p, q) => q.open - p.open);
    const used: number[] = [];
    for (const d of dirs) if (used.length < 4 && d.open > 2 && used.every((u) => Math.cos(u - d.an) < 0.3)) used.push(d.an);
    if (!used.length) used.push(dirs[0]!.an);
    const approach = used.map((an) => ({ x: Math.round(a.x + Math.cos(an) * plan.r), y: Math.round(a.y + Math.sin(an) * plan.r) }));
    return stampCity(g, { ...plan, x: a.x, y: a.y, approach }, ground, rng);
  }

  /** A chest spot on open ground of a place. */
  treasure(L: Loc, tier: TreasureTier, rng: () => number): void {
    const { g } = this;
    const open = L.open.filter((o) => {
      const i = this.idx(o.x, o.y);
      return !(g.occ[i]! & (OCC_BLD | OCC_KEEP)) && safeGround(g.ter[i]!) && tileDist(o.x, o.y, L.loc.x, L.loc.y) >= 1.5;
    });
    const t = open[Math.floor(rng() * open.length)];
    if (!t) return;
    g.keep(t.x, t.y);
    g.chestSpots[tier].push({ x: t.x, y: t.y });
  }

  note(zone: ZoneId, L: Loc, rng: () => number): void {
    const { g } = this;
    const key = this.notesLeft.get(zone)?.shift();
    if (!key) return;
    const open = L.open.filter((o) => !(g.occ[this.idx(o.x, o.y)]! & (OCC_KEEP | OCC_BLD)));
    const t = open[Math.floor(rng() * open.length)];
    if (!t) return this.debug(`note ${key}: no spot`);
    g.keep(t.x, t.y);
    g.notes.push({ id: `nt${g.notes.length + 1}`, loc: L.loc.id, lore: key, x: t.x, y: t.y });
  }

  // ---------------------------------------------------------------- Late surface pass

  /**
   * The start zone has no free circle for its capital on most seeds: the best place gives up what costs least there (a farm, ruin, cabin
   * or camp with its lair, a home site). Nobody else is renumbered. Notes that lay there move to the edge.
   */
  makeRoom(r: number): Tile | null {
    const { g } = this;
    const R = r + 3;
    const COST: Partial<Record<LocationKind, number>> = { farm: 10, ruin: 9, cabin: 8, camp: 12 };
    const peopled = new Set(g.npcs.map((n) => n.loc));
    const lo = (MAP_W - START_MAP) / 2 + R + 2;
    const hi = (MAP_W + START_MAP) / 2 - R - 2;
    let best: Tile | null = null;
    let bs = 45;
    for (let y = lo; y < hi; y += 2) {
      for (let x = lo; x < hi; x += 2) {
        const far = tileDist(x, y, g.spawn.x, g.spawn.y);
        if (far < R + 10 || tileDist(x, y, g.boss.x, g.boss.y) < R + 10) continue;
        let s = Math.abs(far - 110) * 0.03;
        for (const L of g.locs) {
          if (Math.hypot(L.loc.x - x, L.loc.y - y) >= L.loc.r + R) continue;
          s += (COST[L.loc.kind] ?? 999) + 9 * (L.loc.lairs?.length ?? 0) + (peopled.has(L.loc.id) ? 14 : 0);
          if (s >= bs) break;
        }
        if (s >= bs) continue;
        for (const h of g.homes) if (tileDist(h.x, h.y, x, y) < R + 10) s += 13;
        if (s >= bs) continue;
        for (let dy = -R; dy <= R && s < bs; dy++) {
          const hw = Math.floor(Math.sqrt(R * R - dy * dy));
          for (let dx = -hw; dx <= hw; dx++) {
            const i = this.idx(x + dx, y + dy);
            const t = g.ter[i];
            if (g.wk[i] === WK_RIVER || t === Terrain.Bridge || t === Terrain.BrokenBridge || t === Terrain.ZoneGate) s += 99;
            else if (t === Terrain.Water || t === Terrain.Mountain) s += 0.01;
          }
        }
        if (s < bs) [best, bs] = [{ x, y }, s];
      }
    }
    if (!best) return null;
    const { x, y } = best;
    const gone = g.locs.filter((L) => Math.hypot(L.loc.x - x, L.loc.y - y) < L.loc.r + R);
    const ids = new Set(gone.map((L) => L.loc.id));
    const sites = new Set(gone.flatMap((L) => L.sites.map((s) => s.id)));
    this.debug(`kingdom at ${x},${y}: gives up ${gone.map((L) => L.loc.name).join(', ') || 'nothing'}`);
    const ground = groundOf(0);
    for (const L of gone) {
      const { x: cx, y: cy, r: lr } = L.loc;
      for (let yy = cy - lr - 1; yy <= cy + lr + 1; yy++) {
        for (let xx = cx - lr - 1; xx <= cx + lr + 1; xx++) {
          if (Math.hypot(xx - cx, yy - cy) > lr + 1.5) continue;
          const i = this.idx(xx, yy);
          const t = g.ter[i];
          if (t === Terrain.Building || t === Terrain.Wall || t === Terrain.Floor || t === Terrain.Farmland) g.ter[i] = ground;
          g.occ[i]! &= OCC_ROAD;
        }
      }
    }
    g.locs = g.locs.filter((L) => !ids.has(L.loc.id));
    g.gone.locs = gone.length;
    const lairs = g.lairs.length;
    g.lairs = g.lairs.filter((l) => !ids.has(l.loc));
    g.gone.lairs = lairs - g.lairs.length;
    g.npcs = g.npcs.filter((n) => !ids.has(n.loc));
    const homes = g.homes.map((h, k) => ({ h, reg: g.homeRegions[k]! })).filter(({ h }) => tileDist(h.x, h.y, x, y) >= R + 10);
    g.homes = homes.map((o) => o.h);
    g.homeRegions = homes.map((o) => o.reg);
    for (const list of Object.values(g.chestSpots)) for (let i = list.length - 1; i >= 0; i--) if (list[i]!.site && sites.has(list[i]!.site!)) list.splice(i, 1);
    let k = 0;
    for (const n of g.notes) {
      if (n.site ? !sites.has(n.site) : tileDist(n.x, n.y, x, y) > R + 1) continue;
      for (; k < 720; k++) {
        const a = k * 2.4;
        const d = R + 4 + (k % 9);
        const xx = Math.round(x + Math.cos(a) * d);
        const yy = Math.round(y + Math.sin(a) * d);
        const i = this.idx(xx, yy);
        if (!groundTerrain(g.ter[i] as Terrain) || g.nodes[i] || g.occ[i]! & (OCC_LOC | OCC_BLD | OCC_ROAD | OCC_KEEP)) continue;
        n.x = xx;
        n.y = yy;
        n.loc = null;
        delete n.site;
        g.keep(xx, yy);
        k++;
        break;
      }
    }
    return best;
  }

  surface(): void {
    const { g } = this;
    const S = MAP_H;
    const king = this.plans.find((p) => p.zone === 'start' && p.kind === 'capital');
    const kingAt = king ? this.makeRoom(king.r) : null;
    const start = this.idx(g.spawn.x, g.spawn.y);
    const top = (boat: boolean) => bfsReach(g.ter.subarray(0, S * MAP_W), g.nodes.subarray(0, S * MAP_W), MAP_W, S, [start], boat, true);
    const foot = top(false);
    const boat = top(true);
    // What a new place may never cover.
    const hard = new Uint8Array(S * MAP_W);
    const zone = new Uint8Array(S * MAP_W);
    const zid = new Map<ZoneId, number>(ZONE_ORDER.map((z, k) => [z, k]));
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = this.idx(x, y);
        const t = g.ter[i]!;
        zone[i] = zid.get(zoneAt(x + 0.5, y + 0.5, MAP_W, WORLD_H))!;
        if (g.occ[i]! & (OCC_BLD | OCC_LOC) || g.wk[i] === WK_RIVER || t === Terrain.ZoneGate || t === Terrain.Bridge || t === Terrain.BrokenBridge || t === Terrain.Building || t === Terrain.Wall) hard[i] = 1;
      }
    }
    const ban = (x: number, y: number, r: number) => {
      for (let yy = Math.max(0, y - r); yy <= Math.min(S - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(MAP_W - 1, x + r); xx++) if (Math.hypot(xx - x, yy - y) <= r) hard[this.idx(xx, yy)] = 1;
    };
    for (const h of g.homes) ban(h.x, h.y, 14);
    for (const l of g.lairs) if (l.y < S) ban(l.x, l.y, 5);
    ban(g.spawn.x, g.spawn.y, 10);
    ban(g.boss.x, g.boss.y, 10);
    for (const n of g.npcs) if (n.y < S) ban(Math.floor(n.x), Math.floor(n.y), 4);
    for (const n of g.notes) if (!n.site && n.y < S) ban(n.x, n.y, 1);
    let sum = new Int32Array(0);
    const resum = () => {
      sum = new Int32Array((S + 1) * (MAP_W + 1));
      for (let y = 0; y < S; y++) {
        let row = 0;
        for (let x = 0; x < MAP_W; x++) {
          row += hard[y * MAP_W + x]!;
          sum[(y + 1) * (MAP_W + 1) + x + 1] = sum[y * (MAP_W + 1) + x + 1]! + row;
        }
      }
    };
    resum();
    const hits = (x0: number, y0: number, x1: number, y1: number) => sum[(y1 + 1) * (MAP_W + 1) + x1 + 1]! - sum[y0 * (MAP_W + 1) + x1 + 1]! - sum[(y1 + 1) * (MAP_W + 1) + x0]! + sum[y0 * (MAP_W + 1) + x0]!;
    /** Best free circle of radius r in a zone: nothing hard inside, all of one zone, mostly reachable land. */
    const find = (z: ZoneId, r: number, rng: () => number, o: { land?: number; byBoat?: boolean; score?: (x: number, y: number) => number; pred?: (x: number, y: number) => boolean; tries?: number } = {}): Tile | null => {
      const k = zid.get(z)!;
      const reach = o.byBoat ? boat : foot;
      let best: Tile | null = null;
      let bs = -Infinity;
      let found = 0;
      for (let q = 0; q < (o.tries ?? 60000) && found < 80; q++) {
        const x = r + 3 + Math.floor(rng() * (MAP_W - 2 * r - 6));
        const y = r + 3 + Math.floor(rng() * (S - 2 * r - 6));
        if (zone[this.idx(x, y)] !== k || (o.pred && !o.pred(x, y))) continue;
        // Quick test on the inscribed square, then row by row.
        const s = Math.floor(r * 0.7);
        if (hits(x - s, y - s, x + s, y + s)) continue;
        let bad = false;
        let land = 0;
        let all = 0;
        for (let dy = -r; dy <= r && !bad; dy++) {
          const hw = Math.floor(Math.sqrt(r * r - dy * dy));
          if (hits(x - hw, y + dy, x + hw, y + dy)) bad = true;
          if (r > 6 && dy % 2) continue;
          for (let dx = -hw; dx <= hw && !bad; dx += r > 6 ? 2 : 1) {
            const i = this.idx(x + dx, y + dy);
            if (zone[i] !== k) bad = true;
            all++;
            if (reach[i] && groundTerrain(g.ter[i] as Terrain)) land++;
          }
        }
        if (bad || land < all * (o.land ?? 0.6)) continue;
        found++;
        const sc = (o.score?.(x, y) ?? 0) + (land / all) * 10 + rng();
        if (sc > bs) [best, bs] = [{ x, y }, sc];
      }
      return best;
    };
    const cover = (x: number, y: number, r: number) => {
      const inside = (c: { x: number; y: number; site?: string }) => !c.site && Math.hypot(c.x - x, c.y - y) <= r + 1;
      for (const list of Object.values(g.chestSpots)) for (let i = list.length - 1; i >= 0; i--) if (inside(list[i]!)) list.splice(i, 1);
      ban(x, y, r + 5);
      resum();
    };
    const depth = (x: number, y: number) => zoneDepth(x + 0.5, y + 0.5, MAP_W, WORLD_H);
    // Capitals first, then villages.
    const rng = g.rng(360);
    for (const plan of this.plans.filter((p) => !this.areas.has(p.zone)).sort((a, b) => b.r - a.r)) {
      const score = (x: number, y: number) => (plan.zone === 'start' ? -Math.abs(tileDist(x, y, g.spawn.x, g.spawn.y) - 110) * 0.1 : -Math.abs(depth(x, y) - (plan.kind === 'capital' ? 0.45 : 0.5)) * 12);
      const s = plan === king ? kingAt : find(plan.zone, plan.r + 3, rng, { land: plan.kind === 'capital' ? 0.45 : 0.55, byBoat: plan.zone === 'celestial', score });
      if (!s) {
        this.debug(`no room for ${plan.kind} of ${plan.faction} in ${plan.zone} (r ${plan.r})`);
        continue;
      }
      const ground = groundOf(ZONE_ORDER.indexOf(plan.zone));
      for (let y = s.y - plan.r - 3; y <= s.y + plan.r + 3; y++) {
        for (let x = s.x - plan.r - 3; x <= s.x + plan.r + 3; x++) {
          if (Math.hypot(x - s.x, y - s.y) > plan.r + 3) continue;
          const i = this.idx(x, y);
          const t = g.ter[i]!;
          if (!groundTerrain(t as Terrain) || t === Terrain.Farmland || t === Terrain.Forest) g.ter[i] = t === Terrain.Forest ? Terrain.Grass : t === Terrain.Road && Math.hypot(x - s.x, y - s.y) > plan.r ? t : ground;
        }
      }
      this.city(plan, s, ground, rng);
      cover(s.x, s.y, plan.r + 3);
    }
    // Ends of the links.
    LINK_PLANS.forEach((plan, pi) => {
      for (const z of [plan.a, plan.b]) {
        if (this.areas.has(z)) continue;
        const lr = g.rng(361 + pi);
        const mine: Tile[] = [];
        for (let k = 0; k < plan.count; k++) {
          const byWater = plan.kind === 'dive';
          const sea = (x: number, y: number) => {
            for (let d = 4; d <= 12; d++) for (const [dx, dy] of DIRS4) if (g.inb(x + dx * d, y + dy * d) && g.t(x + dx * d, y + dy * d) === Terrain.Water) return true;
            return false;
          };
          const want = 0.3 + (0.45 * (k + 0.5)) / plan.count;
          const rocky = plan.kind === 'cave' || plan.kind === 'mountain_pass';
          let s: Tile | null = null;
          for (const gap of [60, 35, 12]) s ??= find(z, 3, lr, {
            land: gap > 12 ? 0.95 : 0.8,
            byBoat: z === 'celestial',
            tries: 90000,
            pred: (x, y) => mine.every((m) => tileDist(m.x, m.y, x, y) > (z === 'celestial' ? gap / 2 : gap)) && (!byWater || sea(x, y)) && (z !== 'start' || tileDist(x, y, g.spawn.x, g.spawn.y) > 50),
            // Mouths of caves and passes like a rock face behind them (north), so the way in reads as one.
            score: (x, y) => -Math.abs(depth(x, y) - want) * 10 + (rocky && g.inb(x, y - 5) && [-4, -5, -6].some((d) => g.t(x, y + d) === Terrain.Mountain) ? 6 : 0),
          });
          if (!s) {
            this.debug(`no place for ${plan.kind} in ${z}`);
            continue;
          }
          mine.push(s);
          this.level(s.x, s.y, 3, groundOf(ZONE_ORDER.indexOf(z)), true);
          cover(s.x, s.y, 3);
        }
        const ends = this.linkEnds.get(z) ?? { arrive: [], far: [] };
        this.linkEnds.set(z, ends);
        this.ends.set(`${pi}|${z}`, mine);
      }
    });
    // Shrines.
    const sr = g.rng(380);
    for (const w of WILD_SHRINES) {
      const r = w.temple ? 6 : 3;
      const s = find(w.zone, r + 1, sr, { land: 0.85, score: (x, y) => (w.zone === 'start' ? -Math.abs(tileDist(x, y, g.spawn.x, g.spawn.y) - (w.temple ? 60 : 130)) * 0.1 : -Math.abs(depth(x, y) - 0.45) * 8) });
      if (!s) {
        this.debug(`no place for the shrine of ${w.god} in ${w.zone}`);
        continue;
      }
      this.shrine(w.zone, { ...s, kind: 'shrine', r, god: w.god }, groundOf(ZONE_ORDER.indexOf(w.zone)), `${w.temple ? 'Đền' : 'Miếu'} ${GODS[w.god].name}`);
      cover(s.x, s.y, r + 1);
    }
  }

  /** Surface ends of link plan `pi` in a zone. */
  readonly ends = new Map<string, Tile[]>();

  links(): void {
    const { g } = this;
    const zoneName = (z: ZoneId) => LINK_TO[z as LayerZoneId] ?? ZONES[z].name;
    const take = (pi: number, z: ZoneId, hidden: boolean): Tile | null => {
      const surf = this.ends.get(`${pi}|${z}`);
      if (surf) return surf.shift() ?? null;
      const e = this.linkEnds.get(z)!;
      return (hidden ? (e.far.shift() ?? e.arrive.shift()) : (e.arrive.shift() ?? e.far.shift())) ?? null;
    };
    LINK_PLANS.forEach((plan, pi) => {
      for (let k = 0; k < plan.count; k++) {
        const a = take(pi, plan.a, !!plan.hidden);
        const b = take(pi, plan.b, !!plan.hidden);
        if (!a || !b) {
          this.debug(`link ${plan.kind} ${plan.a} -> ${plan.b}: missing end`);
          continue;
        }
        const n = g.links.length;
        const level = Math.max(ZONES[plan.a].gate, ZONES[plan.b].gate);
        const end = (p: Tile, id: string, other: string, to: ZoneId, kind: LinkKind): LayerLink => ({ id, kind, to: zoneName(to), x: p.x, y: p.y, ax: p.x, ay: p.y + 2, other, toZone: to, level, ...(plan.hidden ? { hidden: true } : {}) });
        g.links.push(end(a, `lk${n + 1}`, `lk${n + 2}`, plan.b, plan.kind), end(b, `lk${n + 2}`, `lk${n + 1}`, plan.a, plan.kind));
        for (const l of g.links.slice(-2)) {
          this.entries.push(this.idx(l.ax, l.ay));
          for (let y = l.y - 1; y <= l.y + 3; y++) for (let x = l.x - 1; x <= l.x + 1; x++) g.keep(x, y);
        }
      }
    });
  }

  // ---------------------------------------------------------------- Air

  /** AirVent tiles until every walkable tile is within AIR_VENT_REACH steps of one. */
  vents(A: Area): void {
    const { g } = this;
    const { W, H } = A;
    const dist = new Int32Array(W * H).fill(1 << 28);
    const q = new Int32Array(W * H * 2);
    const ok = (i: number) => {
      const t = g.ter[this.idx((i % W) + A.X, Math.floor(i / W) + A.Y)]!;
      return safeGround(t) || t === Terrain.ZoneGate;
    };
    const spread = (s: number) => {
      let qt = 1;
      q[0] = s;
      dist[s] = 0;
      for (let qh = 0; qh < qt; qh++) {
        const i = q[qh % q.length]!;
        const x = i % W;
        for (const d of [1, -1, W, -W]) {
          const j = i + d;
          if (j < 0 || j >= W * H || (d === 1 && x === W - 1) || (d === -1 && x === 0) || dist[j]! <= dist[i]! + 1 || !ok(j)) continue;
          dist[j] = dist[i]! + 1;
          q[qt++ % q.length] = j;
        }
      }
    };
    const put = (x: number, y: number): boolean => {
      // The nearest free tile with room around it.
      let best = -1;
      let bd = 99;
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          const d = Math.hypot(dx, dy);
          if (d >= bd || !A.inside(xx - A.X, yy - A.Y)) continue;
          const i = this.idx(xx, yy);
          if (g.occ[i]! & (OCC_KEEP | OCC_BLD | OCC_ROAD) || !safeGround(g.ter[i]!) || g.ter[i] === Terrain.Bridge || g.ter[i] === Terrain.ZoneGate) continue;
          if (DIRS4.some(([ex, ey]) => !safeGround(g.t(xx + ex, yy + ey)))) continue;
          best = i;
          bd = d;
        }
      }
      if (best < 0) return false;
      g.ter[best] = Terrain.AirVent;
      g.keep(best % MAP_W, Math.floor(best / MAP_W));
      spread((Math.floor(best / MAP_W) - A.Y) * W + (best % MAP_W) - A.X);
      return true;
    };
    for (let i = 0; i < W * H; i++) if (g.ter[this.idx((i % W) + A.X, Math.floor(i / W) + A.Y)] === Terrain.AirVent) spread(i);
    for (const a of this.at.get(A.zone)!) if (a.kind !== 'capital' && a.kind !== 'village') put(a.x + a.r + 2, a.y + 1);
    const main = this.reachLayer();
    const cands: number[] = [];
    for (let i = 0; i < W * H; i++) if (main[this.idx(i % W, Math.floor(i / W) + A.Y - MAP_H) + A.X] && ok(i)) cands.push(i);
    for (let k = 0; k < 160; k++) {
      let far = -1;
      let fd = AIR_VENT_REACH;
      for (const i of cands) if (dist[i]! > fd && dist[i]! < 1 << 28) [far, fd] = [i, dist[i]!];
      if (far < 0) break;
      const x = (far % W) + A.X;
      const y = Math.floor(far / W) + A.Y;
      put(x, y);
      // Still far (a pocket behind a wall): leave it to its neighbours.
      if (dist[far]! > AIR_VENT_REACH) dist[far] = 0;
    }
  }

  // ---------------------------------------------------------------- Chests and nodes

  chests(A: Area, rng: () => number): void {
    const { g } = this;
    const mine: Tile[] = [];
    const reach = this.reachLayer();
    for (let k = 0; k < 8000 && mine.length < REGION_CHESTS; k++) {
      const x = A.X + 6 + Math.floor(rng() * (A.W - 12));
      const y = A.Y + 6 + Math.floor(rng() * (A.H - 12));
      const i = this.idx(x, y);
      if (!reach[i - MAP_H * MAP_W] || !groundTerrain(g.ter[i] as Terrain) || g.occ[i]! & (OCC_LOC | OCC_BLD | OCC_ROAD | OCC_KEEP) || g.ter[i] === Terrain.Corrupt) continue;
      if (mine.some((t) => tileDist(t.x, t.y, x, y) < 24)) continue;
      mine.push({ x, y });
      g.keep(x, y);
      g.chestSpots.common.push({ x, y });
    }
    g.siteChests(g.locs.filter((L) => zoneAt(L.loc.x, L.loc.y, MAP_W, WORLD_H) === A.zone && L.loc.y >= MAP_H), 1);
  }

  private layerReach: Uint8Array | null = null;
  /** Tiles of the layers reachable from any arrival, without nodes. Index from row MAP_H. */
  reachLayer(): Uint8Array {
    const off = MAP_H * MAP_W;
    return (this.layerReach ??= bfsReach(this.g.ter.subarray(off), null, MAP_W, WORLD_H - MAP_H, this.entries.filter((i) => i >= off).map((i) => i - off), false, false));
  }

  nodes(A: Area, rng: () => number): void {
    const { g } = this;
    const KINDS = Object.keys(NODES) as NodeKind[];
    const reach = this.reachLayer();
    const tiles: number[] = [];
    for (let y = A.Y + 4; y < A.Y + A.H - 4; y++) {
      for (let x = A.X + 4; x < A.X + A.W - 4; x++) {
        const i = this.idx(x, y);
        if (reach[i - MAP_H * MAP_W] && groundTerrain(g.ter[i] as Terrain) && !(g.occ[i]! & (OCC_KEEP | OCC_ROAD | OCC_BLD))) tiles.push(i);
      }
    }
    if (!tiles.length) return;
    KINDS.forEach((kind, ki) => {
      const dens = zoneNodeDensity(A.zone, 'wild', kind);
      if (dens <= 0) return;
      const fit = tiles.filter((i) => zoneNodeFits(g.view, kind, i % MAP_W, Math.floor(i / MAP_W)));
      if (!fit.length) return;
      // Dense enough for the region, never a carpet on the little ground that suits the kind.
      let need = Math.min(Math.round((dens * tiles.length) / 100), Math.round(fit.length * 0.16));
      const cl = clumpy(A.zone, kind);
      const salt = 1901 + ki * 97;
      for (let guard = need * 40 + 200; need > 0 && guard > 0; guard--) {
        const i = fit[Math.floor(rng() * fit.length)]!;
        if (g.nodes[i] || (NODES[kind].blocks && g.occ[i]! & OCC_NOBLOCK)) continue;
        const x = i % MAP_W;
        const y = Math.floor(i / MAP_W);
        const n = fbm(x / 4.5, y / 4.5, g.seed + salt, 2);
        if (rng() >= (cl ? (n > 0.55 ? 1 : 0.08) : 0.2 + 0.8 * n)) continue;
        // A blocking node never fills a passage: it needs three open sides.
        if (NODES[kind].blocks && DIRS4.filter(([dx, dy]) => walkableTerrain(g.t(x + dx, y + dy)) && !NODE_BLOCKS[g.nodes[this.idx(x + dx, y + dy)]!]).length < 3) continue;
        g.nodes[i] = ki + 1;
        need--;
      }
    });
  }

  // ---------------------------------------------------------------- Checks

  /** Clears blocking nodes on the way to anything cut off; drops chest spots that stay out of reach. */
  connect(): void {
    const { g } = this;
    const off = MAP_H * MAP_W;
    const part = (from: number, rows: number, starts: number[]) => {
      const n = rows * MAP_W;
      const ter = g.ter.subarray(from, from + n);
      const nodes = g.nodes.subarray(from, from + n);
      const pts = g.requiredPoints().filter((p) => !p.island && p.tile >= from && p.tile < from + n);
      for (const l of g.links) pts.push({ tile: this.idx(l.ax, l.ay), island: g.boatOnly(l.ax, l.ay), what: `link ${l.id}` });
      for (const s of g.spots) pts.push({ tile: this.idx(s.x, s.y), island: false, what: `spot ${s.id}` });
      const inPart = pts.filter((p) => !p.island && p.tile >= from && p.tile < from + n);
      for (let pass = 0; pass < 3; pass++) {
        const r = bfsReach(ter, nodes, MAP_W, rows, starts, false, true);
        const miss = inPart.filter((p) => !r[p.tile - from]);
        if (!miss.length) return;
        if (pass === 2) {
          for (const m of miss) this.debug(`cut off: ${m.what} at ${m.tile % MAP_W},${Math.floor(m.tile / MAP_W)}`);
          for (const list of Object.values(g.chestSpots)) for (let i = list.length - 1; i >= 0; i--) if (!list[i]!.site && miss.some((m) => m.tile === this.idx(list[i]!.x, list[i]!.y))) list.splice(i, 1);
          return;
        }
        const par = parents(ter, rows, starts);
        for (const m of miss) {
          for (let i = m.tile - from; i >= 0 && !r[i]; i = par[i]!) {
            if (NODE_BLOCKS[nodes[i]!]) nodes[i] = 0;
            if (par[i] === -2) break;
          }
        }
      }
    };
    part(0, MAP_H, [this.idx(g.spawn.x, g.spawn.y)]);
    const entries = this.entries.filter((i) => i >= off).map((i) => i - off);
    part(off, WORLD_H - MAP_H, entries);
    // No ground of the layers is shut off by nodes either (narrow spans and ledges).
    const rows = WORLD_H - MAP_H;
    const ter = g.ter.subarray(off);
    const nodes = g.nodes.subarray(off);
    const r = bfsReach(ter, nodes, MAP_W, rows, entries, false, true);
    const par = parents(ter, rows, entries);
    for (let i = 0; i < r.length; i++) {
      if (r[i] || par[i] === -2 || NODE_BLOCKS[nodes[i]!]) continue;
      for (let j = i; j >= 0 && !r[j]; j = par[j]!) {
        if (NODE_BLOCKS[nodes[j]!]) nodes[j] = 0;
        r[j] = 1;
      }
    }
  }
}

/** Breadth first tree over passable tiles from several starts (-1 start, -2 not reached), nodes ignored. */
function parents(ter: Uint8Array, rows: number, starts: number[]): Int32Array {
  const par = new Int32Array(MAP_W * rows).fill(-2);
  const q = new Int32Array(MAP_W * rows);
  let qt = 0;
  for (const s of starts) (par[s] = -1), (q[qt++] = s);
  for (let qh = 0; qh < qt; qh++) {
    const i = q[qh]!;
    const x = i % MAP_W;
    for (const d of [1, -1, MAP_W, -MAP_W]) {
      const j = i + d;
      if (j < 0 || j >= par.length || (d === 1 && x === MAP_W - 1) || (d === -1 && x === 0) || par[j] !== -2 || !walkableTerrain(ter[j] as Terrain)) continue;
      par[j] = i;
      q[qt++] = j;
    }
  }
  return par;
}
