/** Outlines of the zones on the grid (zones.ts zoneAt, layers.ts LAYER_REGIONS): territories, borders, labels, region zoom, routes. */
import { CELESTIAL_RADIUS, FACTIONS, LAYER_REGIONS, MAP_H, MAP_W, RING_ORDER, START_FRAC, SURFACE_ZONES, ZONES, factionOfZone } from '../../../../shared/index';
import type { LayerId, ZoneId } from '../../../../shared/index';
import { onCanvas, rgba, sx, sy, tintText } from './cam';
import type { Cam, G, Hit, Label, Rect } from './cam';

type Pt = [number, number];
const CX = MAP_W / 2;
const CY = MAP_H / 2;
const HALF = (MAP_W * START_FRAC) / 2;
const R = CELESTIAL_RADIUS * MAP_W;
const RAD = Math.PI / 180;
const onSquare = (a: number): Pt => {
  const t = HALF / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  return [CX + Math.cos(a) * t, CY + Math.sin(a) * t];
};
const onCircle = (a: number): Pt => [CX + Math.cos(a) * R, CY + (Math.sin(a) * R * MAP_H) / MAP_W];

const shapes = new Map<ZoneId, Pt[][]>();
/** Polygons of a zone (the islands are the four corners). */
export function zoneShape(z: ZoneId): Pt[][] {
  let s = shapes.get(z);
  if (s) return s;
  const lr = LAYER_REGIONS.find((r) => r.zone === z);
  if (lr) s = [[[lr.x, lr.y], [lr.x + lr.w, lr.y], [lr.x + lr.w, lr.y + lr.h], [lr.x, lr.y + lr.h]]];
  else if (z === 'start') s = [[[CX - HALF, CY - HALF], [CX + HALF, CY - HALF], [CX + HALF, CY + HALF], [CX - HALF, CY + HALF]]];
  else if (z === 'celestial') {
    s = [180, 270, 0, 90].map((deg): Pt[] => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 24; i++) pts.push(onCircle((deg + (i / 24) * 90) * RAD));
      // the arc runs between two map sides; walk back along them through the corner
      const right = deg === 270 || deg === 0;
      const low = deg === 0 || deg === 90;
      const corner: Pt = [right ? MAP_W : 0, low ? MAP_H : 0];
      const side = ([x, y]: Pt): Pt => (Math.abs(x - CX) > Math.abs(y - CY) ? [corner[0], y] : [x, corner[1]]);
      return [...pts, side(pts[24]), corner, side(pts[0])];
    });
  } else {
    const from = 157.5 + 45 * RING_ORDER.indexOf(z);
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i++) pts.push(onSquare((from + (i / 24) * 45) * RAD));
    for (let i = 24; i >= 0; i--) pts.push(onCircle((from + (i / 24) * 45) * RAD));
    s = [pts];
  }
  shapes.set(z, s);
  return s;
}

/** Where the name of a zone goes. */
export function zoneCenters(z: ZoneId): Pt[] {
  const lr = LAYER_REGIONS.find((r) => r.zone === z);
  if (lr) return [[lr.x + lr.w / 2, lr.y + lr.h / 2]];
  if (z === 'start') return [[CX - HALF * 0.72, CY - HALF * 0.72]];
  const e = MAP_W * 0.07;
  if (z === 'celestial') return [[e, e], [MAP_W - e, MAP_H - e], [MAP_W - e, e], [e, MAP_H - e]];
  const a = (180 + 45 * RING_ORDER.indexOf(z)) * RAD;
  const [x0, y0] = onSquare(a);
  const [x1, y1] = onCircle(a);
  return [[(x0 + x1) / 2, (y0 + y1) / 2]];
}
/** What to show when one region is opened. */
export function zoneRect(z: ZoneId): Rect {
  const pts = zoneShape(z).flat();
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
export function zonesOf(layer: LayerId): ZoneId[] {
  return layer === 'surface' ? SURFACE_ZONES : LAYER_REGIONS.filter((r) => r.layer === layer).map((r) => r.zone);
}

export function traceZone(g: G, z: ZoneId, X: (x: number, y: number) => number, Y: (x: number, y: number) => number): void {
  g.beginPath();
  for (const poly of zoneShape(z)) {
    poly.forEach(([x, y], i) => (i ? g.lineTo(X(x, y), Y(x, y)) : g.moveTo(X(x, y), Y(x, y))));
    g.closePath();
  }
}

/**
 * Borders, territories and names of the zones of a layer. Far out the territory of each civilization is tinted and the label tells who
 * holds it; closer in only the borders and names stay.
 */
export function drawZones(g: G, cam: Cam, u: number, full: boolean, cssPpt: number, layer: LayerId, land: boolean, labels: Label[], hits: Hit[] | null): void {
  const X = (x: number, y: number) => sx(cam, x, y);
  const Y = (x: number, y: number) => sy(cam, x, y);
  const far = Math.max(0, Math.min(1, (3 - cssPpt) / 1.6));
  for (const z of zonesOf(layer)) {
    traceZone(g, z, X, Y);
    const f = factionOfZone(z);
    if (full && land && f && far > 0) {
      g.fillStyle = rgba(FACTIONS[f].color, 0.2 * far);
      g.fill();
    }
    g.setLineDash([6 * u, 4 * u]);
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = (full ? 3.2 : 2.6) * u;
    g.stroke();
    g.strokeStyle = z === 'celestial' ? 'rgba(190,215,255,0.7)' : 'rgba(255,236,180,0.62)';
    g.lineWidth = (full ? 1.4 : 1) * u;
    g.stroke();
    g.setLineDash([]);
  }
  if (!full) return;
  const size = Math.max(12, Math.min(17, 10 + cssPpt * 2)) * u;
  for (const z of zonesOf(layer)) {
    const d = ZONES[z];
    const f = factionOfZone(z);
    for (const [wx, wy] of zoneCenters(z)) {
      const lx = X(wx, wy);
      const ly = Y(wx, wy);
      if (!onCanvas(cam, lx, ly, 80 * u)) continue;
      labels.push({ x: lx, y: ly, t: `${d.icon} ${d.name} ${d.min}–${d.max}`, color: tintText(d.color), size, p: 90 });
      if (f && land && cssPpt < 3) labels.push({ x: lx, y: ly + size * 1.15, t: `${FACTIONS[f].icon} ${FACTIONS[f].name}`, color: tintText(FACTIONS[f].color), size: size * 0.74, p: 62 });
      hits?.push({ x: lx, y: ly - size * 0.3, r: size * 1.6, kind: 'zone', id: z });
    }
  }
}

/** Shortest set of lines that joins all points (travel routes between attuned waystones). */
export function spanning(pts: { x: number; y: number }[]): [number, number][] {
  const out: [number, number][] = [];
  if (pts.length < 2) return out;
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const left = new Set(pts.map((_, i) => i).slice(1));
  const best = pts.map((p) => ({ d: dist(pts[0], p), from: 0 }));
  while (left.size) {
    let k = -1;
    for (const i of left) if (k < 0 || best[i].d < best[k].d) k = i;
    left.delete(k);
    out.push([best[k].from, k]);
    for (const i of left) {
      const d = dist(pts[k], pts[i]);
      if (d < best[i].d) best[i] = { d, from: k };
    }
  }
  return out;
}

export function routeLine(g: G, x0: number, y0: number, x1: number, y1: number, u: number): void {
  const bend = Math.min(40 * u, Math.hypot(x1 - x0, y1 - y0) * 0.12);
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - bend, x1, y1);
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(8,20,40,0.5)';
  g.lineWidth = 3.6 * u;
  g.stroke();
  g.setLineDash([2 * u, 5 * u]);
  g.strokeStyle = 'rgba(140,210,255,0.95)';
  g.lineWidth = 2 * u;
  g.stroke();
  g.setLineDash([]);
}
