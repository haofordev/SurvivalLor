/**
 * "Quan hệ" (key U): everyone the character has met (S2C social), the partner first, then the closest. Portrait, role, place, level
 * bar, romance, learnt tastes, what is already done today, and a button that shows the NPC's place on the big map.
 */
import { NPC_ROLES, REL_MAX, ZONES, relLevel } from '../../../shared/index';
import type { SocialEntry } from '../../../shared/index';
import { el } from '../util/dom';
import { relBar, romanceBadge, tasteChips } from './npc';
import { Panel } from './panel';
import { npcPortrait } from './portrait';
import './social.css';

export interface SocialDeps {
  list(): Iterable<SocialEntry>;
  /** Where the NPC or its settlement is; null = not known. */
  place(e: SocialEntry): { x: number; y: number } | null;
  /** Name of the building the NPC is in now (null = outdoors or unknown). */
  indoors(e: SocialEntry): string | null;
  showOnMap(x: number, y: number): void;
}

const rankOf = (e: SocialEntry): number => (e.romance ? REL_MAX * 2 : 0) + e.points;

export class SocialPanel extends Panel {
  private readonly count = el('div', { class: 'soc-count' });
  private readonly rows = el('div', { class: 'soc-list' });
  /** Portraits are drawn once per NPC and mood. */
  private readonly faces = new Map<string, HTMLCanvasElement>();
  private sig = '';

  constructor(
    private readonly deps: SocialDeps,
    onClose: () => void,
  ) {
    super('💞 Quan hệ', 'panel-social', onClose);
    this.body.append(this.count, this.rows);
  }

  override refresh(force = false): void {
    if (!this.isOpen) return;
    const list = [...this.deps.list()].sort((a, b) => rankOf(b) - rankOf(a) || a.name.localeCompare(b.name, 'vi'));
    const sig = JSON.stringify(list);
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const friends = list.filter((e) => relLevel(e.points) >= 2).length;
    this.count.textContent = list.length ? `Đã gặp ${list.length} người, ${friends} là bạn. Mỗi ngày trò chuyện và tặng một món quà để thân hơn.` : '';
    this.rows.replaceChildren(
      ...(list.length
        ? list.map((e) => this.row(e))
        : [el('div', { class: 'soc-empty', text: 'Bạn chưa quen ai. Tới làng, trại hoặc thị trấn, lại gần một người và bấm [[interact]] để trò chuyện.' })]),
    );
  }

  private face(e: SocialEntry): HTMLCanvasElement {
    const mood = e.romance ? 'blush' : relLevel(e.points) >= 2 ? 'happy' : 'neutral';
    const key = `${e.npc}|${mood}`;
    let c = this.faces.get(key);
    if (!c) this.faces.set(key, (c = npcPortrait({ id: e.npc, name: e.name, role: e.role, look: e.look, mood, race: e.race, g: e.g, ages: e.ages }, 64)));
    return c;
  }

  private row(e: SocialEntry): HTMLElement {
    const role = NPC_ROLES[e.role];
    const zone = ZONES[e.zone];
    const at = this.deps.place(e);
    const tastes = tasteChips(e);
    const inside = this.deps.indoors(e);
    const today = (done: boolean | undefined, yes: string, no: string): HTMLElement => el('span', { class: done ? 'done' : '', text: done ? `✔ ${yes}` : no });
    return el('div', { class: `soc-row${e.romance ? ' love' : ''}` }, [
      el('div', { class: 'soc-face' }, [this.face(e)]),
      el('div', { class: 'soc-main' }, [
        el('div', { class: 'soc-name' }, [el('b', { text: e.name }), romanceBadge(e)]),
        el('div', { class: 'soc-where', text: `${role?.icon ?? ''} ${role?.name ?? ''} · ${e.locName}${zone ? ` · ${zone.icon} ${zone.name}` : ''}` }),
        inside ? el('div', { class: 'soc-where', text: `🚪 Đang ở trong ${inside}` }) : null,
        relBar(e.points),
        tastes.length ? el('div', { class: 'soc-tastes' }, tastes) : null,
        el('div', { class: 'soc-today' }, [
          today(e.talked, 'Đã trò chuyện', '💬 Chưa trò chuyện hôm nay'),
          today(e.gifted, 'Đã tặng quà', '🎁 Chưa tặng quà hôm nay'),
          e.romance ? el('span', { text: e.dateIn ? `🌹 Hẹn tiếp sau ${e.dateIn} ngày` : '🌹 Hẹn hò được rồi' }) : null,
        ]),
      ]),
      el('button', { class: 'btn btn-small soc-map', type: 'button', text: '🗺️ Bản đồ', disabled: !at, title: at ? 'Xem trên bản đồ' : 'Chưa biết họ ở đâu', onclick: () => at && this.deps.showOnMap(at.x, at.y) }),
    ]);
  }
}
