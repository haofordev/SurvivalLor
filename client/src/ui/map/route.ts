/** How to get from one zone to another through the layer links: the chain of zones and the first link to take. */
import { LAYERS, LINK_KINDS, LINK_PLANS, WORLD_H, WORLD_W, ZONES, ZONE_ORDER, layerAt, layerOfZone, zoneAt } from '../../../../shared/index';
import type { LayerId, LayerLink, LinkKind, QuestView, ZoneId } from '../../../../shared/index';
import type { ClientAtlas } from '../atlasUi';
import { entryOf } from './layerData';

export interface Pos {
  x: number;
  y: number;
}
export interface RouteStep {
  kind: LinkKind;
  from: ZoneId;
  to: ZoneId;
  /** The link itself when it is known. */
  link: LayerLink | null;
  /** Player level its gate needs. */
  level: number;
}

export const zoneAtPos = (p: Pos): ZoneId => zoneAt(p.x, p.y, WORLD_W, WORLD_H);

/** Zone the other end of a link lies in. */
export function linkZone(l: LayerLink): ZoneId {
  if (l.toZone) return l.toZone;
  const z = zoneAtPos(l);
  const other = knownLinks().find((o) => o.id === l.other);
  if (other) return zoneAtPos(other);
  const fits = LINK_PLANS.filter((p) => p.kind === l.kind && (p.a === z || p.b === z));
  const p = fits.find((q) => !!q.hidden === !!l.hidden) ?? fits[0];
  return p ? (p.a === z ? p.b : p.a) : z;
}

/** Every known link of every layer seen so far. */
export function knownLinks(): LayerLink[] {
  const out: LayerLink[] = [];
  for (const l of Object.keys(LAYERS) as LayerId[]) for (const k of entryOf(l)?.atlas.links?.values() ?? []) out.push(k);
  return out;
}

export interface Way extends Pos {
  /** The way through a layer link: its icon, and x / y are the link. */
  via?: string;
}
const ways = new Map<string, { at: number; to: string; way: Way | null }>();

/** Where an arrow to `to` has to point: the place itself on the same layer, else the first link of the route; null = its place is not known. Cached for a second. */
export function wayTo(key: string, from: Pos, to: Pos): Way | null {
  if (layerAt(from.x, from.y) === layerAt(to.x, to.y)) return to;
  const now = performance.now();
  const id = `${layerAt(from.x, from.y)}>${to.x},${to.y}`;
  const c = ways.get(key);
  if (c && c.to === id && now - c.at < 1000) return c.way;
  const step = route(from, to)?.[0];
  const way = step?.link ? { x: step.link.x, y: step.link.y, via: LINK_KINDS[step.kind].icon } : null;
  ways.set(key, { at: now, to: id, way });
  return way;
}

interface Edge {
  kind: LinkKind;
  a: ZoneId;
  b: ZoneId;
  hidden: boolean;
}

/** Steps from `from` to the zone / position `to`; [] = same layer; null = no way known. Hidden links only count once found. */
export function route(from: Pos, to: Pos): RouteStep[] | null {
  const start = zoneAtPos(from);
  const goal = zoneAtPos(to);
  if (layerOfZone(start) === layerOfZone(goal)) return [];
  const links = knownLinks();
  const ends = links.map((l) => ({ l, a: zoneAtPos(l), b: linkZone(l) }));
  const edges: Edge[] = LINK_PLANS.map((p) => ({ kind: p.kind, a: p.a, b: p.b, hidden: !!p.hidden }));
  const cost = new Map<ZoneId, number>([[start, 0]]);
  const via = new Map<ZoneId, { z: ZoneId; e: Edge | null }>();
  const open = new Set<ZoneId>([start]);
  const done = new Set<ZoneId>();
  while (open.size) {
    let z = [...open][0];
    for (const o of open) if (cost.get(o)! < cost.get(z)!) z = o;
    open.delete(z);
    done.add(z);
    if (z === goal) break;
    const relax = (n: ZoneId, c: number, e: Edge | null) => {
      if (done.has(n) || (cost.get(n) ?? Infinity) <= c) return;
      cost.set(n, c);
      via.set(n, { z, e });
      open.add(n);
    };
    const c = cost.get(z)!;
    // walking to another region of the same layer
    for (const n of ZONE_ORDER) if (n !== z && layerOfZone(n) === layerOfZone(z)) relax(n, c + 0.6, null);
    for (const e of edges) {
      if (e.a !== z && e.b !== z) continue;
      const n = e.a === z ? e.b : e.a;
      const known = ends.some((k) => k.l.kind === e.kind && ((k.a === e.a && k.b === e.b) || (k.a === e.b && k.b === e.a)));
      if (e.hidden && !known) continue;
      relax(n, c + (known ? 1 : 1.3), e);
    }
  }
  if (!done.has(goal)) return null;
  const steps: RouteStep[] = [];
  for (let z = goal; z !== start; ) {
    const v = via.get(z)!;
    if (v.e) {
      const at = v.z;
      const fits = ends.filter((k) => k.l.kind === v.e!.kind && k.a === at && k.b === z);
      steps.unshift({ kind: v.e.kind, from: at, to: z, link: null, level: Math.max(ZONES[at].gate, ZONES[z].gate) });
      steps[0].link = fits.map((k) => k.l).sort((p, q) => Math.hypot(p.x - from.x, p.y - from.y) - Math.hypot(q.x - from.x, q.y - from.y))[0] ?? null;
    }
    z = v.z;
  }
  return steps;
}

/** "🕳️ Cửa hang ở Rừng Xanh Thẳm (120, 300)". */
export function stepText(s: RouteStep): string {
  const k = LINK_KINDS[s.kind];
  return `${k.icon} ${k.name} ở ${ZONES[s.from].name}${s.link ? ` (${s.link.x}, ${s.link.y})` : ' (chưa tìm thấy)'}`;
}

/** Where a quest points: the target, or the giver when it is ready to turn in; also on layers the player is not on. */
export function questSpot(q: QuestView, atlas: ClientAtlas): Pos | null {
  if (q.status === 'ready') {
    const id = q.turnIn?.[0]?.npc ?? q.giver;
    const n = atlas.npcs.get(id) ?? (Object.keys(LAYERS) as LayerId[]).map((l) => entryOf(l)?.atlas.npcs.get(id)).find((v) => !!v);
    if (n) return { x: Math.floor(n.x), y: Math.floor(n.y) };
  } else if (q.status !== 'active') return null;
  return q.tx !== undefined && q.ty !== undefined ? { x: q.tx, y: q.ty } : null;
}

/**
 * The quest marker on the map of `layer`: the target itself, or, on the layer the player stands on, the link that leads towards it.
 */
export function questMarkOn(q: QuestView, atlas: ClientAtlas, layer: LayerId | null, me: Pos): (Pos & { link?: LayerLink }) | null {
  const p = questSpot(q, atlas);
  if (!p || !layer) return p;
  if (layerAt(p.x, p.y) === layer) return p;
  if (layerAt(me.x, me.y) !== layer) return null;
  const s = route(me, p)?.[0];
  return s?.link ? { x: s.link.x, y: s.link.y, link: s.link } : null;
}
