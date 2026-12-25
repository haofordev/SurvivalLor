/** Ways between layers on the map: glyph, label "→ where it leads", info card. */
import { LAYERS, LINK_KINDS, ZONES, layerOfZone } from '../../../../shared/index';
import type { LayerLink } from '../../../../shared/index';
import { emoji, onCanvas, sx, sy } from './cam';
import type { Cam, G, Hit, Label } from './cam';
import { linkZone } from './route';

export function linkGlyph(g: G, x: number, y: number, r: number, u: number, l: Pick<LayerLink, 'kind'>, open: boolean): void {
  g.beginPath();
  g.moveTo(x, y - r * 1.15);
  g.lineTo(x + r * 1.15, y);
  g.lineTo(x, y + r * 1.15);
  g.lineTo(x - r * 1.15, y);
  g.closePath();
  g.fillStyle = 'rgba(16,34,44,0.94)';
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.8)';
  g.lineWidth = 3 * u;
  g.stroke();
  g.strokeStyle = open ? '#7fe8d8' : '#ff8a70';
  g.lineWidth = 1.6 * u;
  g.stroke();
  emoji(g, LINK_KINDS[l.kind].icon, x, y, r * 1.15);
}

export function drawLinks(g: G, cam: Cam, u: number, full: boolean, cssPpt: number, links: Iterable<LayerLink>, level: number, labels: Label[], hits: Hit[] | null): void {
  for (const l of links) {
    const x = sx(cam, l.x + 0.5, l.y + 0.5);
    const y = sy(cam, l.x + 0.5, l.y + 0.5);
    if (!onCanvas(cam, x, y, 30 * u)) continue;
    const r = (full ? 9 + Math.min(4, cssPpt * 0.6) : 5.5) * u;
    const open = level >= l.level;
    linkGlyph(g, x, y, r, u, l, open);
    hits?.push({ x, y, r: r + 2 * u, kind: 'link', id: l.id });
    if (full && cssPpt >= 1.3) labels.push({ x, y: y + r + 13 * u, t: `→ ${l.to || ZONES[linkZone(l)].name}${open ? '' : ` 🔒 ${l.level}`}`, color: open ? '#b8f5ea' : '#ffb8a6', size: 11 * u, p: 66 });
  }
}

/** Rows of the info card. */
export function linkRows(l: LayerLink, level: number): { icon: string; name: string; sub: string; rows: [string, string, string?][] } {
  const k = LINK_KINDS[l.kind];
  const z = ZONES[linkZone(l)];
  const L = LAYERS[layerOfZone(z.id)];
  return {
    icon: k.icon,
    name: `${k.name} → ${l.to || z.name}`,
    sub: `${L.icon} ${L.name} · ${z.icon} ${z.name}`,
    rows: [
      ['Dẫn tới', `${z.name}, cấp ${z.min}–${z.max}`],
      ['Đi qua', level >= l.level ? `✔ Tới gần bấm [[interact]] để ${k.verb}` : `🔒 Cần cấp ${l.level} (bạn cấp ${level})`, level >= l.level ? 'good' : 'bad'],
    ],
  };
}
