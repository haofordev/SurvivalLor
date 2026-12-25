/**
 * Cities and villages of the civilizations on the map (2026-12-23). shared/cities.ts lays a template out; this file writes it into the
 * generated world and moves the people in. Called by mapgenLayers.ts on flat free ground of radius r + 3.
 *
 * - One capital per faction in its first zone; a village in the capital's zone too (not for the kingdom, whose land is full of old
 *   villages, and not in the realm of the gods) and one in every other zone of the faction.
 * - People: ids "np_<key>_<slot>", key = faction id (capital) or "v_<zone>" (village). Whoever works somewhere has that building as `work`;
 *   homes go round over the houses and the inn. Everybody is an adult (shared/races.ts ages).
 */
import {
  FACTIONS,
  PURPOSES,
  RACES,
  Terrain,
  capitalOf,
  cityLayout,
  lotRole,
  npcHash,
  villageOf,
  type CityLayout,
  type FactionId,
  type Mat,
  type NpcAgeGroup,
  type NpcRole,
  type RaceId,
  type SiteBuilding,
  type ZoneId,
} from '../../shared/index';
import type { NpcSite } from './atlasTypes';
import { givenName } from './cityNames';
import { DIRS4, OCC_NOBLOCK, OCC_ROAD, WK_LAKE, tileDist, walkableTerrain, type Gen, type Loc, type Tile } from './mapgen';
import { agesOf } from './npcNames';

/** `id` = CITIES key of the template. */
export interface CityPlan { id: string; name: string; faction: FactionId; kind: 'capital' | 'village'; r: number; zone: ZoneId }

const VILLAGE_NAMES: Partial<Record<ZoneId, string>> = {
  canopy: 'Elowen', greenwood: 'Rìa Lá Bạc', ironroot: 'Trại Đinh Rỉ', stonehalls: 'Dunhold', stonefall: 'Trạm Búa Đôi', grotto: 'Ao Ngọc', swamp: 'Vũng Trăng',
  frozen: 'Xóm Tuyết Đỏ', serpent: 'Suối Ẩn', desert: 'Ốc Đảo Shessa', dragonsky: 'Tổ Mây', volcano: 'Đồn Tro Hồng', crypts: 'Làng Nến Xanh', shadow: 'Nghĩa Trang Cuối',
  abyss: 'Trạm Khế Ước', atlantis: 'Vịnh Vỏ Sò', reef: 'Rạn Hồng', coast: 'Bến Bọt Sóng', celestial: 'Trạm Hành Hương',
};

export function cityPlans(): CityPlan[] {
  const out: CityPlan[] = [];
  for (const f of Object.values(FACTIONS)) {
    const [home, ...others] = f.zones as ZoneId[];
    const cap = capitalOf(f.id);
    out.push({ id: cap.id, name: f.capital, faction: f.id, kind: 'capital', r: cap.r, zone: home! });
    const v = villageOf(f.race);
    for (const zone of [...(f.id === 'kingdom' || f.id === 'divine' ? [] : [home!]), ...others]) {
      out.push({ id: v.id, name: VILLAGE_NAMES[zone]!, faction: f.id, kind: 'village', r: v.r, zone });
    }
  }
  return out;
}

const STREET = new Set<Mat | '' | null>(['s', 'q', 'b', 'r']);

export function stampCity(g: Gen, s: CityPlan & { x: number; y: number; approach: Tile[] }, ground: Terrain, rng: () => number): Loc {
  const lay = cityLayout(s.id);
  const { tpl, r } = lay;
  const n = 2 * r + 1;
  const L = g.addLoc(s.kind, s.name, s.x, s.y, s.r, { faction: s.faction, city: s.id, hidden: false, friendly: true, danger: 0, desc: tpl.desc });
  const each = (fn: (x: number, y: number, i: number, m: Mat | '' | null) => void) => {
    for (let k = 0; k < n * n; k++) {
      const x = s.x - r + (k % n);
      const y = s.y - r + Math.floor(k / n);
      if (lay.mat[k] !== null) fn(x, y, g.idx(x, y), lay.mat[k]!);
    }
  };
  const underwater = s.zone === 'reef' || s.zone === 'atlantis';
  const terrainOf = (m: Mat): Terrain => (m === 'o' && underwater ? Terrain.AirVent : tpl.mat[m] ?? ground);

  // Plain ground, the buildings on it, then streets, water and rock around them.
  each((_x, _y, i, m) => {
    if (m) g.ter[i] = ground;
  });
  const sites = new Map<string, SiteBuilding>();
  for (const lot of lay.lots) {
    const role = lotRole(lot);
    const b = g.site(L, lot.p, s.x + lot.x, s.y + lot.y, lot.w, lot.h, lot.side, role ? { role } : {});
    if (!b) throw new Error(`${s.name}: no room for ${lot.id} at ${s.x + lot.x},${s.y + lot.y}`);
    b.style = RACES[tpl.race].arch;
    sites.set(lot.id, b);
  }
  each((x, y, i, m) => {
    if (g.ter[i] === Terrain.Building) return;
    if (m) g.ter[i] = terrainOf(m);
    if (g.ter[i] === Terrain.Water) g.wk[i] = WK_LAKE;
    if (lay.solid[(y - s.y + r) * n + x - s.x + r]) g.ter[i] = Terrain.Building;
    if (STREET.has(m)) g.occ[i] |= OCC_ROAD | OCC_NOBLOCK;
  });

  for (const a of s.approach) approach(g, s, lay, a, terrainOf('s'));
  g.collectOpen(L);
  settle(g, s, lay, L, sites, rng);
  return L;
}

/** A street from the edge of the place to the nearest one inside it. */
function approach(g: Gen, s: { x: number; y: number }, lay: CityLayout, from: Tile, street: Terrain): void {
  const n = 2 * lay.r + 1;
  const matAt = (x: number, y: number) => (Math.abs(x - s.x) > lay.r || Math.abs(y - s.y) > lay.r ? null : lay.mat[(y - s.y + lay.r) * n + x - s.x + lay.r]!);
  const start = g.idx(from.x, from.y);
  const par = new Map<number, number>([[start, -1]]);
  const q = [start];
  let end = -1;
  for (let k = 0; k < q.length && end < 0; k++) {
    const x = q[k]! % g.w;
    const y = (q[k]! - x) / g.w;
    for (const [dx, dy] of DIRS4) {
      const [nx, ny] = [x + dx, y + dy];
      if (!g.inb(nx, ny) || Math.hypot(nx - s.x, ny - s.y) > lay.r + 1.5) continue;
      const j = g.idx(nx, ny);
      if (par.has(j) || !walkableTerrain(g.ter[j] as Terrain)) continue;
      par.set(j, q[k]!);
      if (STREET.has(matAt(nx, ny))) {
        end = j;
        break;
      }
      q.push(j);
    }
  }
  for (let i = end < 0 ? -1 : par.get(end)!; i >= 0; i = par.get(i)!) {
    g.ter[i] = street;
    g.occ[i] |= OCC_ROAD | OCC_NOBLOCK;
    g.nodes[i] = 0;
  }
}

// ---------------------------------------------------------------- People

interface Person { slot: string; role: NpcRole; work?: string; home?: string; title?: string; ruler?: true; envoy?: true }

const RULERS: Record<FactionId, { name: string; title: string; g: 'm' | 'f' }> = {
  kingdom: { name: 'Elinor', title: 'Nữ vương', g: 'f' },
  canopy: { name: 'Sylvane', title: 'Trưởng lão', g: 'f' },
  ironroot: { name: 'Zikka', title: 'Bà trùm', g: 'f' },
  stoneforge: { name: 'Borin Tay Thép', title: 'Vua', g: 'm' },
  marsh: { name: 'Aquelle', title: 'Mẫu Thể', g: 'f' },
  crimson: { name: 'Carmine', title: 'Nữ bá tước', g: 'f' },
  serpent: { name: 'Sethira', title: 'Nữ tư tế', g: 'f' },
  dragonspine: { name: 'Vharok', title: 'Long chủ', g: 'm' },
  forsaken: { name: 'Ossian', title: 'Vua', g: 'm' },
  abyssal: { name: 'Lilivane', title: 'Nữ hoàng', g: 'f' },
  atlantis: { name: 'Thalassa', title: 'Nữ hoàng', g: 'f' },
  divine: { name: 'Aurel', title: 'Người Giữ Cân', g: 'm' },
};
const TITLES: Partial<Record<string, string>> = { townhall: 'Chấp chính', temple: 'Tư tế', arena: 'Chủ đấu trường', theatre: 'Chủ nhà hát', library: 'Thủ thư phép thuật' };
/** Work out of doors although a building carries their sign. */
const OUTDOORS = new Set<NpcRole>(['guard', 'quest']);
const EXTRAS: Record<CityPlan['kind'], [string, NpcRole][]> = {
  capital: [['guard1', 'guard'], ['guard2', 'guard'], ['guard3', 'guard'], ['hunter', 'hunter'], ['farmer1', 'farmer'], ['farmer2', 'farmer'], ['scout', 'scout'], ['engineer', 'engineer'], ['explorer', 'explorer']],
  village: [['guard1', 'guard'], ['farmer1', 'farmer'], ['quest1', 'quest']],
};

function settle(g: Gen, s: CityPlan & { x: number; y: number }, lay: CityLayout, L: Loc, sites: Map<string, SiteBuilding>, rng: () => number): void {
  const { race } = lay.tpl;
  const key = s.kind === 'capital' ? s.faction : `v_${s.zone}`;
  const people: Person[] = [];
  const palace = sites.get('palace');
  if (s.kind === 'capital') people.push({ slot: 'ruler', role: 'elder', ruler: true, title: RULERS[s.faction].title, work: palace!.id, home: palace!.id });
  // The inn before the theatre: the evening crowd goes to the first innkeeper (settlements.ts).
  for (const lot of [...lay.lots].sort((a, b) => Number(b.p === 'inn') - Number(a.p === 'inn'))) {
    const role = lotRole(lot);
    const id = sites.get(lot.id)!.id;
    if (!role || lot.p === 'palace') continue;
    if (lot.id === 'envoy') people.push({ slot: 'envoy', role, envoy: true, title: 'Sứ giả', home: id });
    else people.push({ slot: lot.id, role, title: TITLES[lot.p], ...(OUTDOORS.has(role) ? { home: id } : { work: id }) });
  }
  for (const [slot, role] of EXTRAS[s.kind]) people.push({ slot, role });

  const barracks = [...sites.values()].find((b) => b.purpose === 'barracks');
  const homes = lay.lots.filter((l) => (l.p === 'house' || l.p === 'inn') && l.id !== 'envoy').map((l) => sites.get(l.id)!);
  let h = 0;
  for (const p of people) p.home ??= p.role === 'guard' && barracks ? barracks.id : homes[h++ % homes.length]!.id;

  const used = new Set(g.npcs.map((q) => q.name));
  for (const r of Object.values(RULERS)) used.add(r.name);
  const aprons = new Set(L.sites.map((b) => g.idx(b.apron.x, b.apron.y)));
  const taken = new Set<number>();
  const turn = new Map<NpcRole, number>();
  const flip = Math.floor(rng() * 2);
  const byId = new Map(L.sites.map((b) => [b.id, b]));
  people.forEach((p, k) => {
    const nth = turn.get(p.role) ?? 0;
    turn.set(p.role, nth + 1);
    const ruler = p.ruler && RULERS[s.faction];
    const gender = ruler ? ruler.g : (k + flip) % 2 ? 'm' : 'f';
    const ages: NpcAgeGroup = p.ruler ? 'middle' : p.role === 'elder' ? 'old' : agesOf(p.role, nth);
    // The spot out of doors: near the door of their work or home, off the doorsteps; farmers and hunters further out.
    const by = byId.get(p.work ?? p.home!)!.apron;
    const anchor = p.role === 'farmer' || p.role === 'hunter' || p.role === 'scout' || p.role === 'quest' && !p.envoy ? L.open[Math.floor(rng() * L.open.length)]! : by;
    let best: Tile | null = null;
    let bd = Infinity;
    for (const t of L.open) {
      const i = g.idx(t.x, t.y);
      if (taken.has(i) || aprons.has(i)) continue;
      const d = tileDist(t.x, t.y, anchor.x, anchor.y);
      if (d >= 1.2 && d < bd) [best, bd] = [t, d];
    }
    if (!best) throw new Error(`${s.name}: no spot for ${p.slot}`);
    taken.add(g.idx(best.x, best.y));
    g.keep(best.x, best.y);
    rng(); // once drew the sprite number; kept so that everything after it stays where it is
    // Fairies live among the elves of the canopy; the voices of the city stay elven.
    const fay = s.zone === 'canopy' && race === 'elf' && !p.ruler && !p.envoy && p.role !== 'guard' && npcHash(`fairy|${key}|${p.slot}`) % 3 === 0;
    const folk: RaceId = fay ? 'fairy' : race;
    const npc: NpcSite = {
      id: `np_${key}_${p.slot}`, loc: L.loc.id, name: ruler ? ruler.name : givenName(folk, gender, used, rng), role: p.role,
      x: best.x + 0.5, y: best.y + 0.5, a: Math.atan2(s.y - best.y, s.x - best.x),
      look: 0, // numberNpcs, at the end of the generation
      race: folk, faction: s.faction, g: gender, ages, home: p.home!,
    };
    if (p.work) npc.work = p.work;
    if (p.title) npc.title = p.title;
    if (p.ruler) npc.ruler = true;
    if (p.envoy) npc.envoy = true;
    g.npcs.push(npc);
  });

  // Signs by the doors.
  const mine = g.npcs.filter((q) => q.loc === L.loc.id);
  const civic = new Set(['palace', 'temple', 'arena', 'market', 'theatre', 'townhall', 'barracks', 'inn', 'guild', 'library', 'forge_hall', 'storage', 'training']);
  for (const [id, b] of sites) {
    const owner = mine.find((q) => q.work === b.id) ?? mine.find((q) => q.home === b.id);
    const kind = PURPOSES[b.purpose].name;
    b.name = id === 'envoy' ? `Nhà sứ giả ${s.name}` : civic.has(b.purpose) || !owner ? `${kind} ${s.name}` : `${kind} của ${owner.name}`;
  }
}

