/**
 * Waystone panel (🗿 cột dịch chuyển, rework phase 5, shared/zones.ts): opened with E at an attuned waystone. Lists
 * every zone: attuned ones have a Travel button (waystoneCost xu, C2S waystoneTravel), the others say what is needed.
 */
import { ZONES, ZONE_ORDER, waystoneCost } from '../../../shared/index';
import type { ZoneId } from '../../../shared/index';
import { el } from '../util/dom';
import { Panel } from './panel';
import './waystone.css';

export interface WaystoneDeps {
  /** Zones attuned (SelfState.waystones). */
  attuned(): readonly ZoneId[];
  coins(): number;
  level(): number;
  travel(to: ZoneId): void;
}

export class WaystonePanel extends Panel {
  /** Zone of the waystone this panel is open at (null when closed). */
  at: ZoneId | null = null;
  /** Tile of that waystone (the game closes the panel when the player walks away). */
  x = 0;
  y = 0;
  private readonly info = el('div', { class: 'ws-info' });
  private readonly list = el('div', { class: 'ws-list' });
  private sig = '';

  constructor(
    private readonly deps: WaystoneDeps,
    onClose: () => void,
  ) {
    super('🗿 Cột dịch chuyển', 'panel-waystone', onClose);
    this.body.append(
      this.info,
      this.list,
      el('div', {
        class: 'hint',
        text: 'Đứng cạnh cột ở một vùng (bấm [[interact]]) để kết nối cột đó. Từ một cột đã kết nối, dịch chuyển tới cột đã kết nối khác, tốn xu. Không dịch chuyển được khi vừa đánh nhau. Chết vĩnh viễn thì mất hết các cột đã kết nối.',
      }),
    );
  }

  openAt(zone: ZoneId, x: number, y: number): void {
    this.at = zone;
    this.x = x;
    this.y = y;
    this.sig = '';
    this.show();
  }

  hide(): void {
    super.hide();
    this.at = null;
  }

  refresh(force = false): void {
    if (!this.isOpen || !this.at) return;
    const att = this.deps.attuned();
    const coins = this.deps.coins();
    const lvl = this.deps.level();
    const sig = `${this.at}|${att.join(',')}|${coins}|${lvl}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    const here = ZONES[this.at];
    this.info.replaceChildren(
      el('div', { class: 'ws-here', style: `--zc:${here.color}` }, [el('b', { text: `${here.icon} ${here.name}` }), ` · cấp ${here.min}–${here.max}`]),
      el('div', { class: 'ws-coins', text: `🟡 ${coins} xu · đã kết nối ${att.length}/${ZONE_ORDER.length} cột` }),
    );
    const set = new Set(att);
    this.list.replaceChildren(
      ...ZONE_ORDER.map((id) => {
        const z = ZONES[id];
        const on = set.has(id);
        const cost = waystoneCost(id);
        let action: HTMLElement;
        if (id === this.at) action = el('span', { class: 'ws-tag', text: '📍 Bạn đang ở đây' });
        else if (!on) action = el('span', { class: 'ws-tag muted', text: lvl < z.gate ? `🔒 Cần cấp ${z.gate}` : 'Chưa kết nối: tới cột ở vùng đó' });
        else {
          const btn = el('button', {
            class: 'btn btn-primary ws-go',
            text: `✨ Dịch chuyển · ${cost} xu`,
            disabled: coins < cost,
            title: coins < cost ? `Cần ${cost} xu` : `Tới cột dịch chuyển ở ${z.name}`,
            onclick: () => this.deps.travel(id),
          });
          btn.dataset.zone = id;
          action = btn;
        }
        return el('div', { class: `ws-row${on ? ' on' : ''}${id === this.at ? ' here' : ''}`, style: `--zc:${z.color}` }, [
          el('span', { class: 'ws-icon', text: z.icon }),
          el('div', { class: 'ws-name' }, [el('b', { text: z.name }), el('small', { text: `cấp ${z.min}–${z.max}${z.gate ? ` · cổng cấp ${z.gate}` : ''}` })]),
          action,
        ]);
      }),
    );
  }
}
