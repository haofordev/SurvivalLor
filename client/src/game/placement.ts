/**
 * Structure placement ghost (survival 2026-12-18): a DOM / SVG overlay over the canvas that outlines the hovered tile
 * diamond (green = can place, red = cannot) with the structure icon and a short reason. Drawn by the client UI
 * (not the renderer), positioned with Renderer.project each frame while placement mode is on.
 */
import { BUILDINGS } from '../../../shared/index';
import type { BuildingType } from '../../../shared/index';
import { el } from '../util/dom';

const SVG_NS = 'http://www.w3.org/2000/svg';

export class PlacementGhost {
  readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly poly: SVGPolygonElement;
  private readonly icon = el('div', { class: 'place-icon' });
  private readonly label = el('div', { class: 'place-label' });
  private readonly bar = el('div', { class: 'place-bar' });

  constructor() {
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'place-svg');
    this.poly = document.createElementNS(SVG_NS, 'polygon');
    this.svg.append(this.poly);
    this.root = el('div', { class: 'place-layer hidden' }, [this.svg as unknown as HTMLElement, this.icon, this.label, this.bar]);
  }

  show(type: BuildingType): void {
    const d = BUILDINGS[type];
    this.icon.textContent = d.icon;
    this.bar.textContent = `🏗 Đặt ${d.name}: chuột trái đặt · chuột phải / Esc hủy`;
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  /** corners: the tile's 4 ground corners in CSS px (canvas space); null = cursor off the map. */
  update(corners: [number, number][] | null, ok: boolean, reason: string): void {
    if (!corners) {
      this.poly.setAttribute('points', '');
      this.icon.style.display = 'none';
      this.label.style.display = 'none';
      return;
    }
    this.poly.setAttribute('points', corners.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    this.poly.setAttribute('class', ok ? 'ok' : 'bad');
    const cx = (corners[0][0] + corners[2][0]) / 2;
    const cy = (corners[0][1] + corners[2][1]) / 2;
    const h = Math.abs(corners[2][1] - corners[0][1]);
    this.icon.style.display = '';
    this.icon.style.left = `${cx}px`;
    this.icon.style.top = `${cy}px`;
    this.icon.style.fontSize = `${Math.max(14, Math.min(48, h * 0.8))}px`;
    this.icon.classList.toggle('bad', !ok);
    this.label.style.display = reason ? '' : 'none';
    this.label.textContent = reason;
    this.label.style.left = `${cx}px`;
    this.label.style.top = `${cy + h * 0.7}px`;
  }
}
