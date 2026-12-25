/** Navigation of the big map: breadcrumb row, the rail of layers (sky on top, the deep at the bottom), the list of quest targets. */
import { LAYERS, LAYER_ORDER, ZONES, layerAt } from '../../../../shared/index';
import type { LayerId } from '../../../../shared/index';
import { el } from '../../util/dom';
import type { MapScene } from '../minimap';
import { entryOf } from './layerData';
import { mapPrefs } from './prefs';
import { questSpot, route, stepText, zoneAtPos } from './route';
import type { Pos } from './route';

export interface Crumb {
  text: string;
  go: () => void;
}

export class Crumbs {
  readonly root = el('div', { class: 'map-nav' });
  private readonly trail = el('div', { class: 'map-crumbs' });
  private readonly info = el('div', { class: 'map-info muted' });
  private sig = '';
  constructor() {
    this.root.append(this.trail, this.info);
  }
  set(list: Crumb[], info: string): void {
    if (this.info.textContent !== info) {
      this.info.textContent = info;
      this.info.title = info;
    }
    const sig = list.map((c) => c.text).join('>');
    if (sig === this.sig) return;
    this.sig = sig;
    this.trail.replaceChildren(...list.flatMap((c, i) => [i ? el('span', { class: 'map-crumb-sep', text: '›' }) : null, el('button', { class: `map-crumb${i === list.length - 1 ? ' on' : ''}`, text: c.text, onclick: c.go })].filter((n): n is HTMLElement => !!n)));
    this.trail.scrollLeft = this.trail.scrollWidth;
  }
}

export class LayerRail {
  readonly root = el('div', { class: 'map-rail' });
  private sig = '';
  constructor(private readonly go: (l: LayerId | null) => void) {}
  /** on = the layer shown, null = the world overview. */
  set(sc: MapScene, on: LayerId | null): void {
    const mine = layerAt(sc.self.x, sc.self.y);
    const quests = new Set<LayerId>();
    if (sc.atlas && mapPrefs.quests) {
      for (const q of sc.atlas.quests) {
        const p = questSpot(q, sc.atlas);
        const l = p && layerAt(p.x, p.y);
        if (l) quests.add(l);
      }
    }
    const sig = `${on}|${mine}|${[...quests].join()}|${LAYER_ORDER.map((l) => +!!entryOf(l)).join('')}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const order = [...LAYER_ORDER].sort((a, b) => LAYERS[a].depth - LAYERS[b].depth);
    this.root.replaceChildren(
      el('button', { class: `map-tab world${on === null ? ' on' : ''}`, title: 'Toàn thế giới', onclick: () => this.go(null) }, [el('span', { class: 'map-tab-ico', text: '🌐' }), el('span', { class: 'map-tab-name', text: 'Thế giới' })]),
      ...order.map((l) =>
        el('button', { class: `map-tab${l === on ? ' on' : ''}${entryOf(l) ? '' : ' dim'}`, title: `${LAYERS[l].name}${l === mine ? ' (bạn ở đây)' : ''}`, onclick: () => this.go(l) }, [
          el('span', { class: 'map-tab-ico', text: LAYERS[l].icon }),
          el('span', { class: 'map-tab-name', text: LAYERS[l].name }),
          l === mine ? el('i', { class: 'map-tab-me' }) : null,
          quests.has(l) ? el('i', { class: 'map-tab-quest', text: '!' }) : null,
        ]),
      ),
    );
  }
}

/** "📜 Nhiệm vụ": each target with its layer, and which link to take when it is on another one. */
export class QuestList {
  readonly root = el('div', { class: 'map-quests' });
  private open: boolean;
  private sig = '';
  constructor(
    private readonly show: (p: Pos) => void,
    narrow: boolean,
  ) {
    this.open = !narrow;
  }
  set(sc: MapScene, version: string): void {
    const a = sc.atlas;
    const list = a && mapPrefs.quests ? a.quests.flatMap((q) => {
      const p = questSpot(q, a);
      return p ? [{ q, p }] : [];
    }) : [];
    this.root.classList.toggle('hidden', !list.length);
    const here = zoneAtPos(sc.self);
    const sig = `${this.open}|${version}|${here}|${list.map(({ q, p }) => `${q.id}${q.status}${p.x},${p.y}`).join()}`;
    if (sig === this.sig) return;
    this.sig = sig;
    const rows = !this.open
      ? []
      : list.map(({ q, p }) => {
          const l = layerAt(p.x, p.y);
          const steps = route(sc.self, p);
          const first = steps?.[0];
          return el('div', { class: 'mapq-row' }, [
            el('button', { class: 'mapq-title', title: 'Xem trên bản đồ', onclick: () => this.show(p) }, [el('b', { class: q.status, text: q.status === 'ready' ? '?' : '!' }), el('span', { text: q.title }), l ? el('small', { text: `${LAYERS[l].icon} ${ZONES[zoneAtPos(p)].name}` }) : null]),
            first
              ? el('button', { class: 'mapq-way', title: 'Xem lối đi', onclick: () => this.show(first.link ?? { x: p.x, y: p.y }), disabled: !first.link }, [`Lối đi: ${stepText(first)}`, steps.length > 1 ? el('small', { text: ` rồi ${steps.length - 1} lần đổi tầng nữa` }) : null])
              : steps === null
                ? el('div', { class: 'mapq-way', text: 'Chưa biết lối tới đó' })
                : null,
          ]);
        });
    this.root.replaceChildren(
      el('button', {
        class: 'mapq-head',
        onclick: () => {
          this.open = !this.open;
          this.sig = '';
          this.set(sc, version);
        },
      }, [`📜 Nhiệm vụ (${list.length})`, el('span', { text: this.open ? '▾' : '▴' })]),
      ...(this.open ? [el('div', { class: 'mapq-list' }, rows)] : []),
    );
  }
}
