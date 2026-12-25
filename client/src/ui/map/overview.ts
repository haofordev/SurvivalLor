/**
 * World overview: the layers of the world as a stack of slabs, sky on top and the deep at the bottom, with territories, links, attuned
 * waystones, quest targets, home and the player. Clicking a slab opens that region.
 */
import { EXPLORE_CELL, FACTIONS, LAYERS, LAYER_REGIONS, LINK_PLANS, WORLD_H, WORLD_W, ZONES, ZONE_ORDER, factionOfZone, layerAt, layerOfZone, zoneAt } from '../../../../shared/index';
import type { LayerId, ZoneId } from '../../../../shared/index';
import type { MapScene } from '../minimap';
import { emoji, questGlyph, rgba, text, tintText } from './cam';
import type { G } from './cam';
import { entryOrSketch } from './layerData';
import { mapPrefs } from './prefs';
import { linkZone, questSpot, route, zoneAtPos } from './route';
import type { Pos } from './route';
import { LAYER_BG } from './terrainImage';
import { routeLine, spanning, traceZone, zoneCenters, zonesOf } from './zoneShapes';

/** Rows from top to bottom; the canopy and the sky peaks hang side by side, over the woods and over the volcano. */
const ROWS: LayerId[][] = [['divine'], ['canopy', 'sky'], ['surface'], ['underground'], ['underwater'], ['deep']];

interface Slab {
  layer: LayerId;
  /** Screen = (ox + x·a + (h − y)·s, oy + y·c) for tile offsets x, y inside the layer. */
  ox: number;
  oy: number;
  a: number;
  c: number;
  s: number;
  w: number;
  h: number;
}
export type OverviewHit = { layer: LayerId; zone: ZoneId };

export class Overview {
  private slabs: Slab[] = [];
  hover: OverviewHit | null = null;

  private layout(W: number, H: number, u: number): void {
    const label = 19 * u;
    const thick = 6 * u;
    const pad = 10 * u;
    // Clear of the layer rail on the left and the tools on the right (map.css).
    const left = (W / u < 760 ? 56 : 172) * u;
    const right = 58 * u;
    const room = W - left - right;
    const units = ROWS.reduce((n, r) => n + LAYERS[r[0]].h * (r[0] === 'surface' ? 0.5 : 1), 0);
    const c = Math.min(0.62 * u, (H - pad * 2 - ROWS.length * (label + thick + 4 * u)) / units);
    const skew = 0.5;
    const top = LAYERS.surface.h * c * 0.5 * skew;
    const a = Math.min((room - top) / WORLD_W, c * 3.4);
    const x0 = left + (room - WORLD_W * a - top) / 2;
    const used = units * c + ROWS.length * (label + thick + 4 * u);
    let y = Math.max(pad, (H - used) / 2);
    this.slabs = [];
    for (const row of ROWS) {
      y += label;
      let h = 0;
      for (const l of row) {
        const L = LAYERS[l];
        const k = l === 'surface' ? c * 0.5 : c;
        this.slabs.push({ layer: l, ox: x0 + L.x * a, oy: y, a, c: k, s: k * skew, w: L.w, h: L.h });
        h = L.h * k;
      }
      y += h + thick + 4 * u;
    }
  }

  private slab(l: LayerId): Slab {
    return this.slabs.find((s) => s.layer === l)!;
  }
  private at(p: Pos): { x: number; y: number } | null {
    const l = layerAt(p.x, p.y);
    if (!l) return null;
    const s = this.slab(l);
    const x = p.x - LAYERS[l].x;
    const y = p.y - LAYERS[l].y;
    return { x: s.ox + x * s.a + (s.h - y) * s.s, y: s.oy + y * s.c };
  }

  hit(px: number, py: number): OverviewHit | null {
    for (const s of this.slabs) {
      const y = (py - s.oy) / s.c;
      if (y < -8 || y > s.h + 8) continue;
      const yy = Math.max(0, Math.min(s.h - 1, y));
      const x = (px - s.ox - (s.h - yy) * s.s) / s.a;
      if (x < 0 || x >= s.w) continue;
      const L = LAYERS[s.layer];
      return { layer: s.layer, zone: zoneAt(L.x + x, L.y + yy, WORLD_W, WORLD_H) };
    }
    return null;
  }

  draw(g: G, W: number, H: number, u: number, sc: MapScene): void {
    this.layout(W, H, u);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a2c52');
    bg.addColorStop(0.34, '#22384c');
    bg.addColorStop(0.55, '#1d1a18');
    bg.addColorStop(1, '#0b080d');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const level = sc.zone.level;
    const mine = layerAt(sc.self.x, sc.self.y);
    for (const s of this.slabs) this.drawSlab(g, s, u, sc, s.layer === mine);
    this.drawLinks(g, u, level);
    if (mapPrefs.routes) this.drawRoutes(g, u, sc);
    for (const s of this.slabs) this.drawNames(g, s, u, level);
    this.drawMarks(g, u, sc);
  }

  private drawSlab(g: G, s: Slab, u: number, sc: MapScene, mine: boolean): void {
    const e = entryOrSketch(s.layer);
    const x1 = s.ox + s.w * s.a;
    const yb = s.oy + s.h * s.c;
    const lean = s.h * s.s;
    const thick = 6 * u;
    const outline = () => {
      g.beginPath();
      g.moveTo(s.ox + lean, s.oy);
      g.lineTo(x1 + lean, s.oy);
      g.lineTo(x1, yb);
      g.lineTo(s.ox, yb);
      g.closePath();
    };
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(s.ox + 4 * u, yb + thick, s.w * s.a, 3 * u);
    g.fillStyle = shade(LAYER_BG[s.layer], 1.5);
    g.fillRect(s.ox, yb, s.w * s.a, thick);
    g.fillStyle = shade(LAYER_BG[s.layer], 1.1);
    g.beginPath();
    g.moveTo(x1, yb);
    g.lineTo(x1 + lean, s.oy);
    g.lineTo(x1 + lean, s.oy + thick);
    g.lineTo(x1, yb + thick);
    g.closePath();
    g.fill();
    g.save();
    outline();
    g.clip();
    g.setTransform(s.a, 0, -s.s, s.c, s.ox + lean, s.oy);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(e.base, 0, 0, s.w, s.h);
    if (e.at > 0) {
      const fog = e.fog.canvas(e.atlas.explored, e.atlas.version);
      g.globalAlpha = 0.72;
      g.drawImage(fog, 0, 0, fog.width * EXPLORE_CELL, fog.height * EXPLORE_CELL);
      g.globalAlpha = 1;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const X = (x: number, y: number) => s.ox + (x - LAYERS[s.layer].x) * s.a + (s.h - (y - LAYERS[s.layer].y)) * s.s;
    const Y = (_x: number, y: number) => s.oy + (y - LAYERS[s.layer].y) * s.c;
    for (const z of zonesOf(s.layer)) {
      const f = factionOfZone(z);
      traceZone(g, z, X, Y);
      if (mapPrefs.land && f) {
        g.fillStyle = rgba(FACTIONS[f].color, 0.3);
        g.fill();
      }
      if (ZONES[z].gate > sc.zone.level) {
        g.fillStyle = 'rgba(8,6,10,0.42)';
        g.fill();
      }
      if (this.hover?.zone === z) {
        g.fillStyle = 'rgba(255,240,200,0.2)';
        g.fill();
      }
      g.strokeStyle = 'rgba(255,236,190,0.45)';
      g.lineWidth = u;
      g.stroke();
    }
    g.restore();
    outline();
    g.strokeStyle = mine ? '#ffd24a' : 'rgba(255,240,210,0.4)';
    g.lineWidth = (mine ? 2.4 : 1) * u;
    g.stroke();
    const L = LAYERS[s.layer];
    text(g, `${L.icon} ${L.name}${mine ? ' · bạn ở đây' : ''}`, s.ox + lean + 2 * u, s.oy - 5 * u, mine ? '#ffe08a' : '#e8dcc0', 12 * u, 800, 'left');
  }

  /** Region names: as much as fits between the borders. */
  private drawNames(g: G, s: Slab, u: number, level: number): void {
    const surface = s.layer === 'surface';
    for (const z of zonesOf(s.layer)) {
      const d = ZONES[z];
      const c = zoneCenters(z);
      for (const [wx, wy] of z === 'start' ? [[WORLD_W / 2, LAYERS.surface.h * 0.4]] : surface ? c.slice(0, 1) : c) {
        const p = this.at({ x: wx, y: wy });
        if (!p) continue;
        const reg = LAYER_REGIONS.find((r) => r.zone === z);
        const room = (reg ? reg.w : z === 'start' ? 330 : 176) * s.a - 6 * u;
        const locked = d.gate > level;
        const col = locked ? '#b8aca0' : tintText(d.color);
        const sub = `${locked ? '🔒 ' : ''}${d.min}–${d.max}`;
        const f = factionOfZone(z);
        let size = 12 * u;
        g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
        const full = `${d.icon} ${d.name}`;
        const w = g.measureText(full).width;
        if (w > room && w * 0.82 <= room) size *= 0.82;
        const name = w * 0.82 <= room ? full : d.icon;
        const tall = s.h * s.c * (surface ? 0.24 : 1) > 27 * u;
        if (tall) {
          text(g, name, p.x, p.y, col, size, 700);
          text(g, `${sub}${f && mapPrefs.land && name !== d.icon ? ` · ${FACTIONS[f].icon}` : ''}`, p.x, p.y + 13 * u, '#efe4cc', 10.5 * u, 600);
        } else text(g, `${d.icon} ${sub}`, p.x, p.y + 4 * u, col, 10.5 * u, 700);
      }
    }
  }

  /** Known links as lines between the slabs; a way nobody showed you yet is only a faint hint. */
  private drawLinks(g: G, u: number, level: number): void {
    const seen = new Set<string>();
    const pairs = new Set<string>();
    for (const layer of Object.keys(LAYERS) as LayerId[]) {
      for (const l of entryOrSketch(layer).atlas.links?.values() ?? []) {
        const zb = linkZone(l);
        const za = zoneAtPos(l);
        pairs.add([l.kind, za, zb].sort().join('|'));
        if (seen.has(l.id)) continue;
        seen.add(l.id).add(l.other);
        const p = this.at(l);
        const other = entryOrSketch(layerOfZone(zb)).atlas.links?.get(l.other);
        const c = zoneCenters(zb)[0];
        const q = this.at(other ?? { x: c[0], y: c[1] });
        if (p && q) wire(g, p, q, u, level >= l.level ? 'rgba(127,232,216,0.9)' : 'rgba(255,138,112,0.75)', false);
      }
    }
    for (const pl of LINK_PLANS) {
      if (pl.hidden || pairs.has([pl.kind, pl.a, pl.b].sort().join('|'))) continue;
      const [a, b] = [zoneCenters(pl.a)[0], zoneCenters(pl.b)[0]];
      const p = this.at({ x: a[0], y: a[1] });
      const q = this.at({ x: b[0], y: b[1] });
      if (p && q) wire(g, p, q, u, 'rgba(230,220,200,0.3)', true);
    }
  }

  private drawRoutes(g: G, u: number, sc: MapScene): void {
    const pts: { x: number; y: number }[] = [];
    for (const z of ZONE_ORDER) {
      if (!sc.zone.attuned.has(z)) continue;
      const e = entryOrSketch(layerOfZone(z));
      const ws = [...e.atlas.locations.values()].find((l) => l.kind === 'waystone' && zoneAtPos(l) === z);
      const c = zoneCenters(z)[0];
      const p = this.at(ws ?? { x: c[0], y: c[1] });
      if (p) pts.push(p);
    }
    for (const [i, j] of spanning(pts)) routeLine(g, pts[i].x, pts[i].y, pts[j].x, pts[j].y, u * 0.8);
    for (const p of pts) {
      g.beginPath();
      g.arc(p.x, p.y, 4 * u, 0, Math.PI * 2);
      g.fillStyle = '#8fd4ff';
      g.fill();
      g.strokeStyle = '#0c2238';
      g.lineWidth = 1.5 * u;
      g.stroke();
    }
  }

  private drawMarks(g: G, u: number, sc: MapScene): void {
    for (const s of this.slabs) {
      for (const b of entryOrSketch(s.layer).cores.values()) {
        if (b.owner !== sc.username) continue;
        const p = this.at({ x: b.x + 0.5, y: b.y + 0.5 });
        if (p) emoji(g, '🏠', p.x, p.y - 5 * u, 15 * u);
      }
    }
    if (!mapPrefs.quests || !sc.atlas) return;
    for (const q of sc.atlas.quests) {
      const t = questSpot(q, sc.atlas);
      const p = t && this.at(t);
      if (p) questGlyph(g, p.x, p.y - 8 * u, 7 * u, u, q.status === 'ready');
    }
  }

  /** The player, every redraw. */
  drawSelf(g: G, u: number, sc: MapScene, now: number): void {
    const p = this.at(sc.self);
    if (!p) return;
    const k = (now % 1300) / 1300;
    g.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - k)).toFixed(3)})`;
    g.lineWidth = 2 * u;
    g.beginPath();
    g.arc(p.x, p.y, (4 + k * 12) * u, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#141414';
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.arc(p.x, p.y, 4.6 * u, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  /** One line about the region under the pointer. */
  describe(h: OverviewHit, sc: MapScene): string {
    const d = ZONES[h.zone];
    const f = factionOfZone(h.zone);
    const c = zoneCenters(h.zone)[0];
    const steps = route(sc.self, { x: c[0], y: c[1] });
    return `${d.icon} ${d.name} · cấp ${d.min}–${d.max}${f ? ` · ${FACTIONS[f].icon} ${FACTIONS[f].name}` : ''}${d.gate > sc.zone.level ? ` · 🔒 cần cấp ${d.gate}` : ''}${steps?.length ? ` · ${steps.length} lần đổi tầng` : ''}`;
  }
}

function wire(g: G, a: { x: number; y: number }, b: { x: number; y: number }, u: number, color: string, faint: boolean): void {
  const my = (a.y + b.y) / 2;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.bezierCurveTo(a.x, my, b.x, my, b.x, b.y);
  g.setLineDash(faint ? [2 * u, 5 * u] : []);
  g.strokeStyle = faint ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.5)';
  g.lineWidth = 3.4 * u;
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 1.5 * u;
  g.stroke();
  g.setLineDash([]);
  if (faint) return;
  for (const p of [a, b]) {
    g.beginPath();
    g.arc(p.x, p.y, 2.8 * u, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
  }
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const v = (x: number) => Math.min(255, Math.round(x * f + 18));
  return `rgb(${v((n >> 16) & 255)},${v((n >> 8) & 255)},${v(n & 255)})`;
}
