/**
 * City level of the big map: building footprints colored by what they are for, their icons and names when close, and the directory of a
 * settlement (services and who gives them, open or closed now).
 */
import { FACTIONS, LOCATION_KINDS, NPC_ROLES, PURPOSES, gameHour, scheduleAt } from '../../../../shared/index';
import type { BuildingPurpose, MapLocation, NpcRole, NpcState, SiteBuilding } from '../../../../shared/index';
import { el } from '../../util/dom';
import type { ClientAtlas } from '../atlasUi';
import type { MapScene } from '../minimap';
import { emoji, onCanvas, sx, sy } from './cam';
import type { Cam, G, Hit, Label } from './cam';

type Cat = 'trade' | 'craft' | 'rest' | 'care' | 'rule' | 'guard' | 'lore' | 'store' | 'home' | 'work';
const CATS: Record<Cat, { name: string; icon: string; color: string }> = {
  trade: { name: 'Mua bán', icon: '💰', color: '#e0b040' },
  craft: { name: 'Xưởng', icon: '⚒️', color: '#d07a3c' },
  rest: { name: 'Ăn uống, nghỉ ngơi', icon: '🍲', color: '#c86a8a' },
  care: { name: 'Chữa bệnh, đền thờ', icon: '⚕️', color: '#e8e4d8' },
  rule: { name: 'Cung điện, hội quán', icon: '🏛️', color: '#a884e0' },
  guard: { name: 'Canh gác, luyện tập', icon: '🛡️', color: '#5a9ae0' },
  lore: { name: 'Học hỏi, vui chơi', icon: '📚', color: '#58c0b0' },
  store: { name: 'Kho', icon: '📦', color: '#a08a68' },
  work: { name: 'Nơi làm việc khác', icon: '🏭', color: '#8e9aa6' },
  home: { name: 'Nhà ở', icon: '🏠', color: '#8a7660' },
};
const CAT_ORDER = Object.keys(CATS) as Cat[];
const P: Partial<Record<BuildingPurpose, [Cat, string]>> = {
  market: ['trade', '🧺'], shop: ['trade', '💰'], supermarket: ['trade', '🛒'], mall: ['trade', '🛒'],
  workshop: ['craft', '🔨'], forge_hall: ['craft', '⚒️'], alchemist: ['craft', '⚗️'],
  inn: ['rest', '🍲'], theatre: ['lore', '🎭'], arena: ['lore', '⚔️'], library: ['lore', '📚'], school: ['lore', '🎓'], community: ['lore', '🎪'],
  hospital: ['care', '🏥'], clinic: ['care', '⚕️'], temple: ['care', '🛐'],
  palace: ['rule', '👑'], townhall: ['rule', '🏛️'], guild: ['rule', '📜'],
  barracks: ['guard', '🛡️'], police: ['guard', '🛡️'], training: ['guard', '🎯'],
  storage: ['store', '📦'], warehouse: ['store', '📦'], barn: ['store', '🌾'],
  factory: ['work', '🏭'], power_station: ['work', '⚡'], water_plant: ['work', '🚰'], lab: ['work', '🧪'],
};
/** A small building is what its keeper does. */
const ROLE_CAT: Partial<Record<NpcRole, Cat>> = {
  trader: 'trade', smith: 'craft', carpenter: 'craft', alchemist: 'craft', enchanter: 'craft', engineer: 'craft', innkeeper: 'rest', cook: 'rest', medic: 'care',
  elder: 'rule', guard: 'guard', instructor: 'guard', summoner: 'lore', explorer: 'lore', scout: 'lore', radio: 'lore', captain: 'work',
};
function kindOf(b: SiteBuilding): { cat: Cat; icon: string } {
  const p = P[b.purpose];
  const rc = b.role && ROLE_CAT[b.role];
  if (rc && (!p || p[0] === 'work' || p[0] === 'craft')) return { cat: rc, icon: NPC_ROLES[b.role!].icon };
  return p ? { cat: p[0], icon: p[1] } : { cat: 'home', icon: '🏠' };
}

/** Footprints from CITY_PPT on; icons and names only when they fit. */
export const CITY_PPT = 3;
export function drawBuildings(g: G, cam: Cam, u: number, cssPpt: number, sites: readonly SiteBuilding[], seen: (x: number, y: number) => boolean, selected: string | null, labels: Label[], hits: Hit[] | null): void {
  if (cssPpt < CITY_PPT) return;
  for (const b of sites) {
    const cx = sx(cam, b.x + b.w / 2, b.y + b.h / 2);
    const cy = sy(cam, b.x + b.w / 2, b.y + b.h / 2);
    if (!onCanvas(cam, cx, cy, 60 * u) || !seen(b.apron.x, b.apron.y)) continue;
    const k = kindOf(b);
    const pt = (x: number, y: number): [number, number] => [sx(cam, x, y), sy(cam, x, y)];
    g.beginPath();
    g.moveTo(...pt(b.x, b.y));
    g.lineTo(...pt(b.x + b.w, b.y));
    g.lineTo(...pt(b.x + b.w, b.y + b.h));
    g.lineTo(...pt(b.x, b.y + b.h));
    g.closePath();
    g.globalAlpha = k.cat === 'home' ? 0.75 : 0.95;
    g.fillStyle = CATS[k.cat].color;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = b.id === selected ? '#ffffff' : 'rgba(24,16,10,0.85)';
    g.lineWidth = (b.id === selected ? 2.6 : 1) * u;
    g.stroke();
    // the door
    const [dx, dy] = pt(b.door.x + 0.5, b.door.y + 0.5);
    g.fillStyle = 'rgba(30,18,10,0.9)';
    g.beginPath();
    g.arc(dx, dy, Math.max(1.2, cssPpt * 0.28) * u, 0, Math.PI * 2);
    g.fill();
    const s = Math.min(18, Math.min(b.w, b.h) * cssPpt * 0.75) * u;
    if (k.cat !== 'home' && s >= 9 * u) emoji(g, k.icon, cx, cy, s);
    hits?.push({ x: cx, y: cy, r: Math.max(6 * u, Math.min(b.w, b.h) * 0.42 * cam.ppt), kind: 'site', id: b.id });
    if (cssPpt >= (k.cat === 'home' ? 11 : 7) || b.id === selected) labels.push({ x: cx, y: cy - Math.max(s * 0.6, 7 * u), t: b.name, color: b.id === selected ? '#ffffff' : '#f3e2c4', size: 10.5 * u, p: b.id === selected ? 99 : k.cat === 'home' ? 3 : 25 });
  }
}

const SETTLED = new Set(['capital', 'city', 'town', 'village', 'outpost', 'camp']);
export const isSettlement = (l: MapLocation): boolean => SETTLED.has(l.kind);
/** The settlement the map is looking at: the smallest one around (x, y). */
export function cityAt(a: ClientAtlas, x: number, y: number): MapLocation | null {
  let best: MapLocation | null = null;
  for (const l of a.locations.values()) if (isSettlement(l) && Math.hypot(l.x - x, l.y - y) <= l.r + 4 && (!best || l.r < best.r)) best = l;
  return best;
}

export function sitesOf(l: MapLocation, a: ClientAtlas, sites: readonly SiteBuilding[]): SiteBuilding[] {
  return sites.filter((b) => b.loc === l.id || a.locations.get(b.loc)?.parent === l.id);
}
/** Who keeps a building: whoever is in it with its role, else the person of that role in the settlement. */
export function keeperOf(b: SiteBuilding, a: ClientAtlas): NpcState | null {
  if (!b.role) return null;
  let near: NpcState | null = null;
  for (const n of a.npcs.values()) {
    if (n.role !== b.role || n.loc !== b.loc) continue;
    if (n.at === b.id) return n;
    if (!near || Math.hypot(n.x - b.x, n.y - b.y) < Math.hypot(near.x - b.x, near.y - b.y)) near = n;
  }
  return near;
}
/** Traders and smiths close at night (server npcAi block); null = not a service with hours. */
export function openNow(role: NpcRole | undefined, npc: NpcState | null, s: MapScene): { open: boolean; note: string } | null {
  if (!role) return null;
  if (role === 'trader' || role === 'smith') {
    const hour = gameHour(s.time.t, s.dayFraction) % 24;
    if (scheduleAt(role, hour, undefined, npc?.race).state !== 'REST') return { open: true, note: 'mở cửa' };
    for (let h = 1; h <= 24; h++) {
      const at = (Math.floor(hour) + h) % 24;
      if (scheduleAt(role, at, undefined, npc?.race).state !== 'REST') return { open: false, note: `mở lúc ${String(at).padStart(2, '0')}:00` };
    }
    return { open: false, note: 'đóng cửa' };
  }
  return ['medic', 'carpenter', 'alchemist', 'cook', 'enchanter', 'summoner', 'instructor', 'captain', 'scout', 'explorer'].includes(role) ? { open: true, note: 'luôn phục vụ' } : null;
}

/** The directory of a settlement. pick = a row was chosen. */
export function cityDirectory(l: MapLocation, a: ClientAtlas, s: MapScene, sites: readonly SiteBuilding[], seen: (x: number, y: number) => boolean, selected: string | null, pick: (b: SiteBuilding) => void): HTMLElement[] {
  const all = sitesOf(l, a, sites);
  const known = all.filter((b) => seen(b.apron.x, b.apron.y));
  const f = l.faction ? FACTIONS[l.faction] : null;
  const out: HTMLElement[] = [
    el('div', { class: 'mapc-head' }, [
      el('span', { class: 'mapc-ico', text: LOCATION_KINDS[l.kind].icon }),
      el('div', {}, [el('div', { class: 'mapc-name', text: l.name }), el('div', { class: 'muted', text: `${LOCATION_KINDS[l.kind].name}${f ? ` · ${f.icon} ${f.name}` : ''}` })]),
    ]),
  ];
  const districts = [...a.locations.values()].filter((d) => d.parent === l.id && d.kind === 'district');
  if (districts.length) out.push(el('div', { class: 'mapc-sub', text: `Khu: ${districts.map((d) => d.name).join(', ')}` }));
  if (!known.length) {
    out.push(el('div', { class: 'hint', text: all.length ? 'Đi vào trong để biết có những nhà nào.' : 'Ở đây không có ngôi nhà nào vào được.' }));
    return out;
  }
  const groups = new Map<Cat, SiteBuilding[]>();
  for (const b of known) {
    const c = kindOf(b).cat;
    groups.set(c, [...(groups.get(c) ?? []), b]);
  }
  for (const c of CAT_ORDER) {
    const list = groups.get(c);
    if (!list) continue;
    const head = el('div', { class: 'mapc-cat' }, [el('i', { style: `background:${CATS[c].color}` }), `${CATS[c].name}`, el('span', { class: 'muted', text: ` ${list.length}` })]);
    out.push(head);
    if (c === 'home') continue; // counted, not listed
    for (const b of list.sort((p, q) => p.name.localeCompare(q.name, 'vi'))) {
      const n = keeperOf(b, a);
      const o = openNow(b.role, n, s);
      out.push(
        el('button', { class: `mapc-row${b.id === selected ? ' on' : ''}`, onclick: () => pick(b) }, [
          el('span', { class: 'mapc-ico', text: kindOf(b).icon }),
          el('span', { class: 'mapc-main' }, [el('b', { text: b.name }), n ? el('small', { text: `${n.name} · ${NPC_ROLES[n.role].name}` }) : el('small', { text: PURPOSES[b.purpose].name })]),
          n?.mark ? el('span', { class: 'mapc-mark', text: n.mark === 'offer' ? '❗' : '❓', title: n.mark === 'offer' ? 'Có việc nhờ' : 'Chờ bạn trả nhiệm vụ' }) : null,
          o ? el('span', { class: `mapc-open ${o.open ? 'yes' : 'no'}`, text: o.note }) : null,
        ]),
      );
    }
  }
  if (known.length < all.length) out.push(el('div', { class: 'hint', text: `Còn ${all.length - known.length} ngôi nhà bạn chưa thấy.` }));
  return out;
}
